import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import JSZip from 'jszip';
import {
  RepoStitchDb,
  TEMPLATE_LIST,
  hashPasswordScrypt,
  signWebhookPayload,
  slugify,
  uid,
  verifyPasswordScrypt,
} from './db.mjs';

const startedAt = Date.now();
const DEFAULT_MAX_BODY_BYTES = 1024 * 1024; // 1 MiB
const DEFAULT_SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const DEFAULT_WEBHOOK_MAX_ATTEMPTS = 5;
const DEFAULT_WEBHOOK_BACKOFF_MS = 1000;
const DEFAULT_WEBHOOK_MAX_BACKOFF_MS = 60_000;
const DEFAULT_MAX_BUILDS = 500;
const DEFAULT_MAX_CONTACTS = 500;
const DEFAULT_MAX_WEBHOOK_DEAD_LETTERS = 200;
const DEFAULT_WEBHOOK_POLL_INTERVAL_MS = 2_000;
const DEFAULT_RETENTION_INTERVAL_MS = 60_000;

function resolvePositiveInt(optionValue, envValue, fallback) {
  const candidate = optionValue ?? envValue;
  if (candidate !== undefined && candidate !== null && candidate !== '') {
    const parsed = Number(candidate);
    if (Number.isFinite(parsed) && parsed > 0) {
      return Math.floor(parsed);
    }
  }
  return fallback;
}

function resolveMaxBodyBytes(optionValue) {
  return resolvePositiveInt(optionValue, process.env.REPOSTITCH_MAX_BODY_BYTES, DEFAULT_MAX_BODY_BYTES);
}

function decodePathParam(raw) {
  try {
    return { value: decodeURIComponent(raw), error: null };
  } catch (err) {
    if (err instanceof URIError) {
      return {
        value: null,
        error: apiError(400, 'invalid_uri', 'Malformed percent-encoding in URL path parameter.'),
      };
    }
    throw err;
  }
}

function readRequestBody(req, maxBodyBytes) {
  return new Promise((resolve, reject) => {
    const contentLength = Number(req.headers?.['content-length']);
    if (Number.isFinite(contentLength) && contentLength > maxBodyBytes) {
      req.pause();
      resolve({ tooLarge: true, body: '' });
      return;
    }

    const chunks = [];
    let totalBytes = 0;
    let settled = false;

    const cleanup = () => {
      req.off('data', onData);
      req.off('end', onEnd);
      req.off('error', onError);
      req.off('aborted', onAborted);
    };

    const onData = (chunk) => {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      totalBytes += buf.length;
      if (totalBytes > maxBodyBytes) {
        settled = true;
        cleanup();
        chunks.length = 0;
        req.pause();
        resolve({ tooLarge: true, body: '' });
        return;
      }
      chunks.push(buf);
    };

    const onEnd = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve({ tooLarge: false, body: Buffer.concat(chunks, totalBytes).toString('utf8') });
    };

    const onError = (err) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err);
    };

    const onAborted = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error('Request aborted by client.'));
    };

    req.on('data', onData);
    req.on('end', onEnd);
    req.on('error', onError);
    req.on('aborted', onAborted);
  });
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
};

function apiError(status, code, message) {
  return {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify({
      error: {
        code,
        message,
        request_id: uid('req'),
      },
    }),
  };
}

function apiJson(status, payload, extraHeaders = {}) {
  return {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...extraHeaders,
    },
    body: JSON.stringify(payload),
  };
}

function publicUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    provider: user.provider,
    plan: user.plan,
    createdAt: user.createdAt,
  };
}

const ROLE_SCOPES = {
  owner: ['projects:read', 'projects:write', 'stitch:run', 'org:read', 'org:write', 'audit:read'],
  admin: ['projects:read', 'projects:write', 'stitch:run', 'org:read', 'org:write', 'audit:read'],
  member: ['projects:read', 'projects:write', 'stitch:run'],
  viewer: ['projects:read'],
};

function parseAllowedOrigins(raw) {
  if (Array.isArray(raw)) {
    return new Set(raw.map((item) => String(item).trim()).filter((item) => item && item !== '*'));
  }
  return new Set(
    String(raw || '')
      .split(',')
      .map((item) => item.trim())
      .filter((item) => item && item !== '*')
  );
}

const verifiedApiKeyCache = new WeakMap();

function getVerifiedApiKeyCache(db) {
  let cache = verifiedApiKeyCache.get(db);
  if (!cache) {
    cache = new Map();
    verifiedApiKeyCache.set(db, cache);
  }
  return cache;
}

async function resolveAuth(headers, db) {
  const rawAuth = headers?.authorization || headers?.Authorization || '';
  const match = String(rawAuth).match(/^Bearer\s+(.+)$/i);
  if (!match) return null;
  const token = match[1].trim();
  if (!token) return null;

  if (token.startsWith('rsk_')) {
    const cache = getVerifiedApiKeyCache(db);
    let apiKey = null;
    const cached = cache.get(token);
    if (cached) {
      apiKey = db.data.apiKeys.find(
        (k) => !k.revoked && k.id === cached.id && k.tokenHash === cached.tokenHash
      );
      if (!apiKey) {
        cache.delete(token);
      }
    }
    if (!apiKey) {
      for (const candidate of db.data.apiKeys) {
        if (candidate.revoked) continue;
        if (await verifyPasswordScrypt(token, candidate.tokenHash)) {
          apiKey = candidate;
          if (cache.size >= 512) {
            cache.clear();
          }
          cache.set(token, { id: candidate.id, tokenHash: candidate.tokenHash });
          break;
        }
      }
    }
    if (!apiKey) return null;
    apiKey.lastUsedAt = new Date().toISOString();
    db.markDirty();
    return {
      kind: 'apiKey',
      actor: `key:${apiKey.name}`,
      scopes: new Set(apiKey.scopes),
      user: db.data.users[0] ? publicUser(db.data.users[0]) : null,
    };
  }

  const session = db.data.sessions[token];
  if (!session) return null;
  if (session.expiresAt !== undefined && session.expiresAt !== null) {
    const expiresAtMs = Date.parse(session.expiresAt);
    if (!Number.isFinite(expiresAtMs) || expiresAtMs <= Date.now()) {
      return null;
    }
  }
  const user = db.data.users.find((u) => u.id === session.userId);
  if (!user) return null;
  const normalizedEmail = String(user.email || '').trim().toLowerCase();
  const member = db.data.members.find(
    (m) => String(m.email || '').trim().toLowerCase() === normalizedEmail
  );
  if (!member || member.status !== 'active') return null;
  const roleScopes = ROLE_SCOPES[member.role];
  if (!roleScopes) return null;
  return {
    kind: 'session',
    actor: user.email,
    role: member.role,
    scopes: new Set(roleScopes),
    token,
    user: publicUser(user),
  };
}

function requireScope(auth, scope) {
  if (!auth) {
    return apiError(401, 'unauthorized', 'Missing or invalid bearer token.');
  }
  if (!auth.scopes.has(scope)) {
    return apiError(403, 'insufficient_scope', `This token needs ${scope}.`);
  }
  return null;
}

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function serializeJsValue(value) {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

export function generateStitchZipFiles(project, build) {
  const title = String(project?.name ?? '') || 'RepoStitch App';
  const repos =
    Array.isArray(build?.repos) && build.repos.length > 0
      ? build.repos.map((r) => String(r ?? ''))
      : Array.isArray(project?.repoSlugs) && project.repoSlugs.length > 0
        ? project.repoSlugs.map((r) => String(r ?? ''))
        : ['shadcn/ui'];
  const preset = String(build?.preset ?? project?.presetId ?? '') || 'framer';
  const buildId = String(build?.id ?? '');
  const pkg = {
    name: slugify(title),
    private: true,
    version: '0.1.0',
    type: 'module',
    scripts: { dev: 'vite', build: 'vite build' },
    dependencies: { react: '^18.3.1', 'react-dom': '^18.3.1' },
    devDependencies: { '@vitejs/plugin-react': '^4.3.4', vite: '^6.0.11' },
    repostitch: { buildId, projectId: project?.id, preset, repos },
  };

  const appCode = `import React from 'react';

export default function App() {
  const title = ${serializeJsValue(title)};
  const preset = ${serializeJsValue(preset)};
  const buildId = ${serializeJsValue(buildId)};
  const repos = ${serializeJsValue(repos)};
  return (
    <main style={{ minHeight: '100vh', background: '#09090B', color: '#FAFAFA', padding: '48px', fontFamily: 'Inter, system-ui, sans-serif' }}>
      <h1 style={{ fontSize: '2rem', marginBottom: '0.5rem' }}>{title}</h1>
      <p style={{ color: '#A1A1AA', marginBottom: '24px' }}>Preset: {preset} · Build {buildId}</p>
      <section style={{ display: 'grid', gap: '12px', maxWidth: '680px' }}>
        {repos.map((slug) => (
          <div key={slug} style={{ padding: '16px', border: '1px solid #27272A', borderRadius: '8px', background: '#18181B' }}>
            <strong style={{ color: '#8B5CF6' }}>{slug}</strong>
          </div>
        ))}
      </section>
    </main>
  );
}
`;

  return [
    { path: 'package.json', content: JSON.stringify(pkg, null, 2) },
    {
      path: 'vite.config.js',
      content:
        "import { defineConfig } from 'vite';\nimport react from '@vitejs/plugin-react';\nexport default defineConfig({ plugins: [react()] });\n",
    },
    {
      path: 'index.html',
      content: `<!doctype html><html lang="en" class="dark"><head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" /><title>${escapeHtml(title)}</title></head><body><div id="root"></div><script type="module" src="/src/main.tsx"></script></body></html>`,
    },
    {
      path: 'src/main.tsx',
      content:
        "import React from 'react';\nimport { createRoot } from 'react-dom/client';\nimport App from './App';\ncreateRoot(document.getElementById('root')!).render(<React.StrictMode><App /></React.StrictMode>);\n",
    },
    { path: 'src/App.tsx', content: appCode },
    {
      path: 'README.md',
      content: `# ${title}\n\nGenerated by RepoStitch (${buildId}) with preset \`${preset}\`.\n\nRepos:\n${repos.map((r) => `- ${r}`).join('\n')}\n`,
    },
  ];
}

const WEBHOOK_FETCH_TIMEOUT_MS = 5000;

function parseIpv4Octets(ip) {
  const parts = String(ip).split('.');
  if (parts.length !== 4) return null;
  const octets = [];
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const num = Number(part);
    if (!Number.isInteger(num) || num < 0 || num > 255) return null;
    octets.push(num);
  }
  return octets;
}

function isBlockedIpv4Octets(octets) {
  if (!octets || octets.length !== 4) return true;
  const [a, b, c] = octets;
  if (a === 0) return true; // 0.0.0.0/8 unspecified
  if (a === 10) return true; // 10.0.0.0/8 RFC1918
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local & cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 RFC1918
  if (a === 192 && b === 0 && c === 0) return true; // 192.0.0.0/24 IETF protocol assignments
  if (a === 192 && b === 168) return true; // 192.168.0.0/16 RFC1918
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15 benchmarking
  if (a >= 224) return true; // 224.0.0.0/4 multicast + 240.0.0.0/4 reserved/broadcast
  return false;
}

function parseIpv6Groups(ip) {
  let clean = String(ip).trim().toLowerCase();
  const zoneIdx = clean.indexOf('%');
  if (zoneIdx !== -1) clean = clean.slice(0, zoneIdx);

  const lastColon = clean.lastIndexOf(':');
  if (lastColon !== -1 && clean.slice(lastColon + 1).includes('.')) {
    const v4Octets = parseIpv4Octets(clean.slice(lastColon + 1));
    if (!v4Octets) return null;
    const hi = ((v4Octets[0] << 8) | v4Octets[1]).toString(16);
    const lo = ((v4Octets[2] << 8) | v4Octets[3]).toString(16);
    clean = `${clean.slice(0, lastColon)}:${hi}:${lo}`;
  }

  const halves = clean.split('::');
  if (halves.length > 2) return null;

  const left = halves[0] ? halves[0].split(':') : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(':') : [];

  let parts;
  if (halves.length === 1) {
    if (left.length !== 8) return null;
    parts = left;
  } else {
    const missing = 8 - (left.length + right.length);
    if (missing < 1) return null;
    parts = [...left, ...Array(missing).fill('0'), ...right];
  }

  const groups = [];
  for (const part of parts) {
    if (!/^[0-9a-f]{1,4}$/.test(part)) return null;
    groups.push(parseInt(part, 16));
  }
  return groups.length === 8 ? groups : null;
}

export function isBlockedIp(rawIp) {
  const ip = String(rawIp || '').trim().replace(/^\[|\]$/g, '');
  const zoneIdx = ip.indexOf('%');
  const withoutZone = zoneIdx === -1 ? ip : ip.slice(0, zoneIdx);
  const family = net.isIP(withoutZone);

  if (family === 4) {
    return isBlockedIpv4Octets(parseIpv4Octets(withoutZone));
  }

  if (family === 6) {
    const g = parseIpv6Groups(withoutZone);
    if (!g) return true;

    if (g.every((v) => v === 0)) return true; // ::/128 unspecified
    if (g.slice(0, 7).every((v) => v === 0) && g[7] === 1) return true; // ::1/128 loopback

    // ::ffff:0:0/96 IPv4-mapped IPv6
    if (g[0] === 0 && g[1] === 0 && g[2] === 0 && g[3] === 0 && g[4] === 0 && g[5] === 0xffff) {
      return true;
    }

    // ::/96 deprecated IPv4-compatible IPv6
    if (g[0] === 0 && g[1] === 0 && g[2] === 0 && g[3] === 0 && g[4] === 0 && g[5] === 0) {
      return true;
    }

    // 100::/64 discard-only
    if (g[0] === 0x0100 && g[1] === 0 && g[2] === 0 && g[3] === 0) {
      return true;
    }

    // 64:ff9b::/96 NAT64 well-known prefix
    if (g[0] === 0x0064 && g[1] === 0xff9b && g[2] === 0 && g[3] === 0 && g[4] === 0 && g[5] === 0) {
      const embedded = [(g[6] >> 8) & 0xff, g[6] & 0xff, (g[7] >> 8) & 0xff, g[7] & 0xff];
      if (isBlockedIpv4Octets(embedded)) return true;
    }

    // 2002::/16 6to4
    if (g[0] === 0x2002) {
      const embedded = [(g[1] >> 8) & 0xff, g[1] & 0xff, (g[2] >> 8) & 0xff, g[2] & 0xff];
      if (isBlockedIpv4Octets(embedded)) return true;
    }

    if ((g[0] & 0xfe00) === 0xfc00) return true; // fc00::/7 ULA
    if ((g[0] & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
    if ((g[0] & 0xffc0) === 0xfec0) return true; // fec0::/10 site-local
    if ((g[0] & 0xff00) === 0xff00) return true; // ff00::/8 multicast

    return false;
  }

  return true;
}

export async function validateWebhookTarget(targetUrl, options = {}) {
  const allowInsecureHttp =
    options.allowInsecureHttp ?? process.env.REPOSTITCH_ALLOW_HTTP_WEBHOOKS === 'true';
  const lookup = options.lookup || dns.lookup;
  const allowUnresolved = Boolean(options.allowUnresolved);

  let parsed;
  try {
    parsed = new URL(String(targetUrl || '').trim());
  } catch {
    return { ok: false, reason: 'Valid https webhook URL is required.' };
  }

  if (parsed.username || parsed.password) {
    return { ok: false, reason: 'Webhook URL must not contain embedded credentials.' };
  }

  const allowedProtocols = allowInsecureHttp ? ['https:', 'http:'] : ['https:'];
  if (!allowedProtocols.includes(parsed.protocol)) {
    return {
      ok: false,
      reason: allowInsecureHttp
        ? 'Webhook URL must use https:// or http://.'
        : 'Webhook URL must use https://.',
    };
  }

  const rawHost = parsed.hostname.replace(/^\[|\]$/g, '').replace(/\.+$/, '').toLowerCase();
  if (!rawHost) {
    return { ok: false, reason: 'Webhook URL must include a valid hostname.' };
  }

  if (
    rawHost === 'localhost' ||
    rawHost.endsWith('.localhost') ||
    rawHost.endsWith('.local') ||
    rawHost.endsWith('.internal')
  ) {
    return { ok: false, reason: 'Webhook URL must not target local or internal hosts.' };
  }

  if (net.isIP(rawHost) !== 0) {
    if (isBlockedIp(rawHost)) {
      return { ok: false, reason: 'Webhook URL must not target private, loopback, or reserved IP ranges.' };
    }
    return { ok: true, url: parsed, addresses: [rawHost] };
  }

  let records;
  try {
    records = await lookup(rawHost, { all: true });
  } catch {
    if (allowUnresolved) {
      return { ok: true, url: parsed, addresses: [] };
    }
    return { ok: false, reason: 'Webhook hostname could not be resolved.' };
  }

  if (!Array.isArray(records) || records.length === 0) {
    if (allowUnresolved) {
      return { ok: true, url: parsed, addresses: [] };
    }
    return { ok: false, reason: 'Webhook hostname resolved to no IP addresses.' };
  }

  const addresses = [];
  for (const record of records) {
    const addr = typeof record === 'string' ? record : record?.address;
    if (!addr || isBlockedIp(addr)) {
      return {
        ok: false,
        reason: 'Webhook hostname resolves to a blocked private, loopback, or reserved IP address.',
      };
    }
    addresses.push(addr);
  }

  return { ok: true, url: parsed, addresses };
}

const inFlightDeliveriesByDb = new WeakMap();

function getInFlightSet(db) {
  let set = inFlightDeliveriesByDb.get(db);
  if (!set) {
    set = new Set();
    inFlightDeliveriesByDb.set(db, set);
  }
  return set;
}

function ensureWebhookCollections(db) {
  if (!Array.isArray(db.data.webhookDeliveries)) {
    db.data.webhookDeliveries = [];
  }
  if (!Array.isArray(db.data.webhookDeadLetters)) {
    db.data.webhookDeadLetters = [];
  }
}

function recordDeadLetter(db, entry, maxDeadLetters) {
  ensureWebhookCollections(db);
  db.data.webhookDeadLetters.unshift(entry);
  if (db.data.webhookDeadLetters.length > maxDeadLetters) {
    db.data.webhookDeadLetters.length = maxDeadLetters;
  }
}

export function enqueueWebhookDeliveries(db, type, data, options = {}) {
  if (!db.data.webhooks || db.data.webhooks.length === 0) {
    return { dryRunResults: [], enqueued: [] };
  }
  ensureWebhookCollections(db);

  const nowMs = options.now ?? Date.now();
  const createdAt = new Date(nowMs).toISOString();
  const eventId = uid('evt');
  const maxAttempts = resolvePositiveInt(
    options.maxAttempts,
    process.env.REPOSTITCH_WEBHOOK_MAX_ATTEMPTS,
    DEFAULT_WEBHOOK_MAX_ATTEMPTS
  );
  const payload = JSON.stringify({
    id: eventId,
    type,
    created_at: createdAt,
    data,
  });

  const dryRunResults = [];
  const enqueued = [];

  for (const hook of db.data.webhooks) {
    if (!hook.events.includes(type)) continue;

    if (hook.dryRun) {
      const signature = signWebhookPayload(hook.secret, payload);
      hook.lastDeliveryAt = createdAt;
      hook.lastSignature = signature;
      dryRunResults.push({ id: hook.id, eventId, status: 'dry_run' });
      continue;
    }

    const delivery = {
      id: uid('whd'),
      eventId,
      webhookId: hook.id,
      type,
      payload,
      attempts: 0,
      maxAttempts,
      nextAttemptAt: createdAt,
      createdAt,
      lastError: null,
      lastStatus: null,
    };
    db.data.webhookDeliveries.push(delivery);
    enqueued.push(delivery);
  }

  if (options.save !== false && (dryRunResults.length > 0 || enqueued.length > 0)) {
    db.save();
  }

  return { dryRunResults, enqueued };
}

export async function processWebhookOutbox(db, options = {}) {
  ensureWebhookCollections(db);
  if (db.data.webhookDeliveries.length === 0) return [];

  const fetchImpl = options.fetchImpl ?? (typeof fetch === 'function' ? fetch : null);
  const timeoutMs = options.timeoutMs ?? WEBHOOK_FETCH_TIMEOUT_MS;
  const baseBackoffMs = resolvePositiveInt(
    options.baseBackoffMs,
    process.env.REPOSTITCH_WEBHOOK_BACKOFF_MS,
    DEFAULT_WEBHOOK_BACKOFF_MS
  );
  const maxBackoffMs = resolvePositiveInt(
    options.maxBackoffMs,
    process.env.REPOSTITCH_WEBHOOK_MAX_BACKOFF_MS,
    DEFAULT_WEBHOOK_MAX_BACKOFF_MS
  );
  const maxDeadLetters = resolvePositiveInt(
    options.maxDeadLetters,
    process.env.REPOSTITCH_MAX_WEBHOOK_DEAD_LETTERS,
    DEFAULT_MAX_WEBHOOK_DEAD_LETTERS
  );
  const nowMs = options.now ?? Date.now();
  const deliveryIdFilter = Array.isArray(options.deliveryIds) ? new Set(options.deliveryIds) : null;
  const inFlight = getInFlightSet(db);

  const dueDeliveries = db.data.webhookDeliveries.filter((delivery) => {
    if (deliveryIdFilter && !deliveryIdFilter.has(delivery.id)) return false;
    if (inFlight.has(delivery.id)) return false;
    const dueAtMs = Date.parse(delivery.nextAttemptAt);
    return !Number.isFinite(dueAtMs) || dueAtMs <= nowMs;
  });

  if (dueDeliveries.length === 0) return [];

  const results = [];
  let mutated = false;

  const removeDelivery = (deliveryId) => {
    const before = db.data.webhookDeliveries.length;
    db.data.webhookDeliveries = db.data.webhookDeliveries.filter((d) => d.id !== deliveryId);
    if (db.data.webhookDeliveries.length !== before) {
      mutated = true;
    }
  };

  for (const delivery of dueDeliveries) {
    if (inFlight.has(delivery.id)) continue;
    inFlight.add(delivery.id);
    try {
      const hook = (db.data.webhooks || []).find((h) => h.id === delivery.webhookId);
      if (!hook) {
        removeDelivery(delivery.id);
        continue;
      }

      const validation = await validateWebhookTarget(hook.url, {
        lookup: options.lookup,
        allowInsecureHttp: options.allowInsecureHttp,
        allowUnresolved: false,
      });
      if (!validation.ok) {
        removeDelivery(delivery.id);
        recordDeadLetter(
          db,
          {
            id: delivery.id,
            eventId: delivery.eventId,
            webhookId: hook.id,
            url: hook.url,
            type: delivery.type,
            attempts: delivery.attempts,
            httpStatus: null,
            error: validation.reason,
            failedAt: new Date(options.now ?? Date.now()).toISOString(),
          },
          maxDeadLetters
        );
        mutated = true;
        db.appendAudit({
          actor: 'system',
          action: 'webhook.delivery_blocked',
          target: hook.url,
          severity: 'warning',
        });
        results.push({
          id: hook.id,
          deliveryId: delivery.id,
          eventId: delivery.eventId,
          status: 'blocked',
          reason: validation.reason,
        });
        continue;
      }

      if (typeof fetchImpl !== 'function') {
        continue;
      }

      const signature = signWebhookPayload(hook.secret, delivery.payload);
      delivery.attempts = (delivery.attempts || 0) + 1;
      mutated = true;

      const attemptNowMs = options.now ?? Date.now();
      const computeBackoffDelay = (attempts) =>
        Math.min(maxBackoffMs, baseBackoffMs * Math.pow(2, Math.max(0, attempts - 1)));

      try {
        const res = await fetchImpl(hook.url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-RepoStitch-Signature': signature,
          },
          body: delivery.payload,
          redirect: 'error',
          signal: AbortSignal.timeout(timeoutMs),
        });

        const stillExists = (db.data.webhooks || []).some((h) => h.id === hook.id);
        if (!stillExists) {
          removeDelivery(delivery.id);
          continue;
        }

        const httpStatus = typeof res?.status === 'number' ? res.status : 0;
        const isOk = Boolean(res?.ok) || (httpStatus >= 200 && httpStatus < 300);

        if (isOk) {
          hook.lastDeliveryAt = new Date(options.now ?? Date.now()).toISOString();
          hook.lastSignature = signature;
          removeDelivery(delivery.id);
          mutated = true;
          results.push({
            id: hook.id,
            deliveryId: delivery.id,
            eventId: delivery.eventId,
            status: 'delivered',
            httpStatus: httpStatus || 200,
          });
          continue;
        }

        delivery.lastStatus = httpStatus;
        delivery.lastError = `HTTP ${httpStatus}`;
        const retryable = httpStatus >= 500 || httpStatus === 429;
        const exhausted = delivery.attempts >= (delivery.maxAttempts || DEFAULT_WEBHOOK_MAX_ATTEMPTS);

        if (!retryable || exhausted) {
          removeDelivery(delivery.id);
          recordDeadLetter(
            db,
            {
              id: delivery.id,
              eventId: delivery.eventId,
              webhookId: hook.id,
              url: hook.url,
              type: delivery.type,
              attempts: delivery.attempts,
              httpStatus,
              error: delivery.lastError,
              failedAt: new Date(options.now ?? Date.now()).toISOString(),
            },
            maxDeadLetters
          );
          db.appendAudit({
            actor: 'system',
            action: 'webhook.delivery_dead_lettered',
            target: hook.url,
            severity: 'warning',
          });
          results.push({
            id: hook.id,
            deliveryId: delivery.id,
            eventId: delivery.eventId,
            status: 'dead_lettered',
            httpStatus,
            error: delivery.lastError,
          });
        } else {
          const delayMs = computeBackoffDelay(delivery.attempts);
          delivery.nextAttemptAt = new Date(attemptNowMs + delayMs).toISOString();
          db.appendAudit({
            actor: 'system',
            action: 'webhook.delivery_failed',
            target: hook.url,
            severity: 'warning',
          });
          results.push({
            id: hook.id,
            deliveryId: delivery.id,
            eventId: delivery.eventId,
            status: 'retry_scheduled',
            httpStatus,
            nextAttemptAt: delivery.nextAttemptAt,
            error: delivery.lastError,
          });
        }
      } catch (err) {
        const stillExists = (db.data.webhooks || []).some((h) => h.id === hook.id);
        if (!stillExists) {
          removeDelivery(delivery.id);
          continue;
        }

        const errorMessage = err instanceof Error ? err.message : String(err);
        const errorName = err instanceof Error ? err.name : 'Error';
        delivery.lastStatus = null;
        delivery.lastError = errorMessage;

        db.appendAudit({
          actor: 'system',
          action: 'webhook.delivery_failed',
          target: hook.url,
          severity: 'warning',
        });

        const exhausted = delivery.attempts >= (delivery.maxAttempts || DEFAULT_WEBHOOK_MAX_ATTEMPTS);
        if (exhausted) {
          removeDelivery(delivery.id);
          recordDeadLetter(
            db,
            {
              id: delivery.id,
              eventId: delivery.eventId,
              webhookId: hook.id,
              url: hook.url,
              type: delivery.type,
              attempts: delivery.attempts,
              httpStatus: null,
              error: errorMessage,
              failedAt: new Date(options.now ?? Date.now()).toISOString(),
            },
            maxDeadLetters
          );
          db.appendAudit({
            actor: 'system',
            action: 'webhook.delivery_dead_lettered',
            target: hook.url,
            severity: 'warning',
          });
          results.push({
            id: hook.id,
            deliveryId: delivery.id,
            eventId: delivery.eventId,
            status: 'failed',
            deadLettered: true,
            error: errorMessage,
            errorName,
          });
        } else {
          const delayMs = computeBackoffDelay(delivery.attempts);
          delivery.nextAttemptAt = new Date(attemptNowMs + delayMs).toISOString();
          results.push({
            id: hook.id,
            deliveryId: delivery.id,
            eventId: delivery.eventId,
            status: 'failed',
            retryScheduled: true,
            nextAttemptAt: delivery.nextAttemptAt,
            error: errorMessage,
            errorName,
          });
        }
      }
    } finally {
      inFlight.delete(delivery.id);
    }
  }

  if (mutated) {
    db.save();
  }
  return results;
}

export async function emitWebhookEvent(db, type, data, options = {}) {
  const { dryRunResults, enqueued } = enqueueWebhookDeliveries(db, type, data, options);
  if (enqueued.length === 0) {
    return dryRunResults;
  }
  const deliveryResults = await processWebhookOutbox(db, {
    ...options,
    deliveryIds: enqueued.map((d) => d.id),
  });
  return [...dryRunResults, ...deliveryResults];
}

export function runRetentionSweep(db, options = {}) {
  const nowMs = options.now ?? Date.now();
  const maxBuilds = resolvePositiveInt(
    options.maxBuilds,
    process.env.REPOSTITCH_MAX_BUILDS,
    DEFAULT_MAX_BUILDS
  );
  const maxContacts = resolvePositiveInt(
    options.maxContacts,
    process.env.REPOSTITCH_MAX_CONTACTS,
    DEFAULT_MAX_CONTACTS
  );
  const maxDeadLetters = resolvePositiveInt(
    options.maxDeadLetters,
    process.env.REPOSTITCH_MAX_WEBHOOK_DEAD_LETTERS,
    DEFAULT_MAX_WEBHOOK_DEAD_LETTERS
  );

  let prunedSessions = 0;
  let trimmedBuilds = 0;
  let trimmedContacts = 0;
  let trimmedDeadLetters = 0;

  if (db.data.sessions && typeof db.data.sessions === 'object') {
    for (const [token, session] of Object.entries(db.data.sessions)) {
      if (session?.expiresAt !== undefined && session?.expiresAt !== null) {
        const expiresAtMs = Date.parse(session.expiresAt);
        if (!Number.isFinite(expiresAtMs) || expiresAtMs <= nowMs) {
          delete db.data.sessions[token];
          prunedSessions += 1;
        }
      }
    }
  }

  if (Array.isArray(db.data.builds) && db.data.builds.length > maxBuilds) {
    trimmedBuilds = db.data.builds.length - maxBuilds;
    db.data.builds.length = maxBuilds;
  }

  if (Array.isArray(db.data.contacts) && db.data.contacts.length > maxContacts) {
    trimmedContacts = db.data.contacts.length - maxContacts;
    db.data.contacts.length = maxContacts;
  }

  if (Array.isArray(db.data.webhookDeadLetters) && db.data.webhookDeadLetters.length > maxDeadLetters) {
    trimmedDeadLetters = db.data.webhookDeadLetters.length - maxDeadLetters;
    db.data.webhookDeadLetters.length = maxDeadLetters;
  }

  if (prunedSessions > 0 || trimmedBuilds > 0 || trimmedContacts > 0 || trimmedDeadLetters > 0) {
    db.save();
  }

  return { prunedSessions, trimmedBuilds, trimmedContacts, trimmedDeadLetters };
}

export function startMaintenanceScheduler(db, options = {}) {
  const outboxIntervalMs = resolvePositiveInt(
    options.outboxIntervalMs,
    process.env.REPOSTITCH_WEBHOOK_POLL_INTERVAL_MS,
    DEFAULT_WEBHOOK_POLL_INTERVAL_MS
  );
  const retentionIntervalMs = resolvePositiveInt(
    options.retentionIntervalMs,
    process.env.REPOSTITCH_RETENTION_INTERVAL_MS,
    DEFAULT_RETENTION_INTERVAL_MS
  );

  let activeOutboxPromise = null;
  let stopped = false;

  const runOutboxOnce = () => {
    if (stopped || activeOutboxPromise) {
      return activeOutboxPromise || Promise.resolve([]);
    }
    const p = processWebhookOutbox(db, options.outboxOptions)
      .catch((err) => {
        console.error('[repostitch] Webhook outbox processing error:', err);
        return [];
      })
      .finally(() => {
        if (activeOutboxPromise === p) {
          activeOutboxPromise = null;
        }
      });
    activeOutboxPromise = p;
    return p;
  };

  const runRetentionOnce = () => {
    if (stopped) return null;
    try {
      return runRetentionSweep(db, options.retentionOptions);
    } catch (err) {
      console.error('[repostitch] Retention sweep error:', err);
      return null;
    }
  };

  const outboxTimer = setInterval(() => {
    void runOutboxOnce();
  }, outboxIntervalMs);
  outboxTimer.unref?.();

  const retentionTimer = setInterval(() => {
    runRetentionOnce();
  }, retentionIntervalMs);
  retentionTimer.unref?.();

  return {
    runOutboxOnce,
    runRetentionOnce,
    async stop() {
      stopped = true;
      clearInterval(outboxTimer);
      clearInterval(retentionTimer);
      if (activeOutboxPromise) {
        await activeOutboxPromise;
      }
    },
  };
}

/**
 * Pure request dispatcher for the RepoStitch HTTP API (/api/v1/*).
 */
export async function dispatchApiRequest({ method, url, headers = {}, body = '' }, db, context = {}) {
  const parsedUrl = new URL(url, 'http://localhost');
  const pathname = parsedUrl.pathname.replace(/^\/api(?=\/v1)/, '');
  const upperMethod = String(method || 'GET').toUpperCase();

  let jsonBody = {};
  if (body && typeof body === 'string') {
    try {
      jsonBody = JSON.parse(body);
    } catch {
      return apiError(400, 'invalid_json', 'Request body must be valid JSON.');
    }
  } else if (body && typeof body === 'object') {
    jsonBody = body;
  }

  // Health (public)
  if (upperMethod === 'GET' && pathname === '/v1/health') {
    const draining =
      typeof context?.isDraining === 'function'
        ? Boolean(context.isDraining())
        : Boolean(context?.draining);
    const dbHealth =
      typeof db?.checkWritable === 'function'
        ? db.checkWritable()
        : { ok: true, mode: db?.inMemory ? 'memory' : 'file' };
    const ready = !draining && Boolean(dbHealth.ok);
    const status = draining ? 'draining' : dbHealth.ok ? 'ok' : 'unhealthy';
    const payload = {
      status,
      ready,
      draining,
      service: 'repostitch-api',
      version: '1.0.0',
      storage: db.inMemory ? 'memory' : 'file',
      storage_writable: Boolean(dbHealth.ok),
      ...(dbHealth.ok ? {} : { storage_error: dbHealth.error || 'Storage path is not writable.' }),
      uptime_s: Math.round((Date.now() - startedAt) / 1000),
      counts: {
        projects: db.data.projects.length,
        builds: db.data.builds.length,
        members: db.data.members.length,
        audit: db.data.audit.length,
      },
    };
    return apiJson(ready ? 200 : 503, payload, draining ? { Connection: 'close' } : {});
  }

  // Public templates
  if (upperMethod === 'GET' && pathname === '/v1/templates') {
    return apiJson(200, { data: TEMPLATE_LIST });
  }

  // Public contact endpoint
  if (upperMethod === 'POST' && pathname === '/v1/contact') {
    const name = String(jsonBody.name || '').trim();
    const email = String(jsonBody.email || '').trim().toLowerCase();
    const message = String(jsonBody.message || '').trim();
    if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !message) {
      return apiError(422, 'validation_error', 'Name, valid email, and message are required.');
    }
    const refId = `RS-${Date.now().toString(36).toUpperCase().slice(-6)}`;
    db.data.contacts.unshift({
      id: uid('cnt'),
      reference: refId,
      name,
      email,
      company: String(jsonBody.company || '').trim(),
      teamSize: String(jsonBody.teamSize || '1-10'),
      intent: String(jsonBody.intent || 'default'),
      message,
      createdAt: new Date().toISOString(),
    });
    db.appendAudit({
      actor: email,
      action: 'contact.submitted',
      target: refId,
      severity: 'info',
    });
    return apiJson(201, { reference: refId, status: 'received' });
  }

  // Auth endpoints
  if (upperMethod === 'POST' && pathname === '/v1/auth/signup') {
    const name = String(jsonBody.name || '').trim();
    const email = String(jsonBody.email || '').trim().toLowerCase();
    const password = String(jsonBody.password || '');
    if (!name) return apiError(422, 'validation_error', 'Please enter your name.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return apiError(422, 'validation_error', 'Enter a valid email address.');
    }
    if (password.length < 8) {
      return apiError(422, 'validation_error', 'Password must be at least 8 characters.');
    }
    if (db.data.users.some((u) => String(u.email || '').trim().toLowerCase() === email)) {
      return apiError(409, 'conflict', 'An account with this email already exists.');
    }
    const isBootstrap =
      db.data.users.length === 0 && !db.data.members.some((m) => m.role === 'owner');
    const invitation = isBootstrap
      ? null
      : db.data.members.find(
          (m) =>
            String(m.email || '').trim().toLowerCase() === email && m.status === 'invited'
        );

    if (!isBootstrap && !invitation) {
      return apiError(
        403,
        'invite_required',
        'An active workspace invitation is required to sign up.'
      );
    }

    const passwordHash = await hashPasswordScrypt(password);
    if (db.data.users.some((u) => String(u.email || '').trim().toLowerCase() === email)) {
      return apiError(409, 'conflict', 'An account with this email already exists.');
    }

    const now = new Date().toISOString();
    const user = {
      id: uid('acct'),
      name,
      email,
      passwordHash,
      provider: 'email',
      plan: db.data.org.plan,
      createdAt: now,
    };
    db.data.users.push(user);
    if (isBootstrap) {
      db.data.members.push({
        id: uid('mem'),
        name,
        email,
        role: 'owner',
        status: 'active',
        joinedAt: now,
        lastActiveAt: now,
      });
    } else if (invitation) {
      invitation.name = name || invitation.name;
      invitation.status = 'active';
      invitation.lastActiveAt = now;
    }

    const token = `rs_sess_${crypto.randomBytes(24).toString('hex')}`;
    const sessionNowMs = Date.now();
    const sessionTtlMs = resolvePositiveInt(
      undefined,
      process.env.REPOSTITCH_SESSION_TTL_MS,
      DEFAULT_SESSION_TTL_MS
    );
    db.data.sessions[token] = {
      userId: user.id,
      createdAt: new Date(sessionNowMs).toISOString(),
      expiresAt: new Date(sessionNowMs + sessionTtlMs).toISOString(),
    };
    db.appendAudit({
      actor: email,
      action: isBootstrap ? 'owner.bootstrapped' : 'user.signed_up',
      target: email,
      severity: 'info',
    });
    return apiJson(201, { token, user: publicUser(user) });
  }

  if (upperMethod === 'POST' && pathname === '/v1/auth/login') {
    const email = String(jsonBody.email || '').trim().toLowerCase();
    const password = String(jsonBody.password || '');
    const user = db.data.users.find((u) => String(u.email || '').trim().toLowerCase() === email);
    if (!user || !(await verifyPasswordScrypt(password, user.passwordHash))) {
      return apiError(401, 'invalid_credentials', 'Invalid email or password.');
    }
    const member = db.data.members.find(
      (m) => String(m.email || '').trim().toLowerCase() === email
    );
    if (!member || member.status !== 'active') {
      return apiError(403, 'account_suspended', 'This workspace membership is not active.');
    }
    const token = `rs_sess_${crypto.randomBytes(24).toString('hex')}`;
    const sessionNowMs = Date.now();
    const sessionTtlMs = resolvePositiveInt(
      undefined,
      process.env.REPOSTITCH_SESSION_TTL_MS,
      DEFAULT_SESSION_TTL_MS
    );
    const sessionNowIso = new Date(sessionNowMs).toISOString();
    db.data.sessions[token] = {
      userId: user.id,
      createdAt: sessionNowIso,
      expiresAt: new Date(sessionNowMs + sessionTtlMs).toISOString(),
    };
    member.lastActiveAt = sessionNowIso;
    db.appendAudit({ actor: email, action: 'user.signed_in', target: email, severity: 'info' });
    return apiJson(200, { token, user: publicUser(user) });
  }

  const auth = await resolveAuth(headers, db);

  if (upperMethod === 'GET' && pathname === '/v1/auth/me') {
    if (!auth) return apiError(401, 'unauthorized', 'Not signed in.');
    return apiJson(200, {
      user: auth.user,
      kind: auth.kind,
      ...(auth.role ? { role: auth.role } : {}),
    });
  }

  if (upperMethod === 'POST' && pathname === '/v1/auth/logout') {
    if (auth?.token) {
      delete db.data.sessions[auth.token];
      db.save();
    }
    return apiJson(200, { ok: true });
  }

  // Projects CRUD
  if (upperMethod === 'GET' && pathname === '/v1/projects') {
    const denied = requireScope(auth, 'projects:read');
    if (denied) return denied;
    return apiJson(200, { data: db.data.projects, next_cursor: null });
  }

  if (upperMethod === 'POST' && pathname === '/v1/projects') {
    const denied = requireScope(auth, 'projects:write');
    if (denied) return denied;
    const name = String(jsonBody.name || '').trim();
    if (!name) return apiError(422, 'validation_error', 'Project name is required.');
    const rawRepos = Array.isArray(jsonBody.repos)
      ? jsonBody.repos
      : Array.isArray(jsonBody.repoSlugs)
        ? jsonBody.repoSlugs
        : [];
    const repoSlugs = rawRepos.map((s) => String(s).trim()).filter(Boolean);
    const project = {
      id: uid('proj'),
      name,
      slug: slugify(name),
      description: String(jsonBody.description || '').trim(),
      repos: repoSlugs.length,
      repoSlugs,
      presetId: String(jsonBody.preset || jsonBody.presetId || 'framer'),
      status: ['draft', 'live', 'archived'].includes(jsonBody.status) ? jsonBody.status : 'draft',
      hue: Math.floor(Math.random() * 360),
      updatedAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
    };
    db.data.projects.unshift(project);
    db.appendAudit({
      actor: auth.actor,
      action: 'project.created',
      target: project.slug,
      severity: 'info',
    });
    return apiJson(201, { data: project });
  }

  const projectMatch = pathname.match(/^\/v1\/projects\/([^/]+)$/);
  if (projectMatch) {
    if (upperMethod === 'GET') {
      const denied = requireScope(auth, 'projects:read');
      if (denied) return denied;
      const decoded = decodePathParam(projectMatch[1]);
      if (decoded.error) return decoded.error;
      const projectId = decoded.value;
      const idx = db.data.projects.findIndex((p) => p.id === projectId || p.slug === projectId);
      if (idx === -1) return apiError(404, 'not_found', 'Project not found.');
      return apiJson(200, { data: db.data.projects[idx] });
    }
    if (upperMethod === 'PATCH') {
      const denied = requireScope(auth, 'projects:write');
      if (denied) return denied;
      const decoded = decodePathParam(projectMatch[1]);
      if (decoded.error) return decoded.error;
      const projectId = decoded.value;
      const idx = db.data.projects.findIndex((p) => p.id === projectId || p.slug === projectId);
      if (idx === -1) return apiError(404, 'not_found', 'Project not found.');
      const existing = db.data.projects[idx];
      const nextSlugs = Array.isArray(jsonBody.repoSlugs)
        ? jsonBody.repoSlugs.map(String)
        : existing.repoSlugs;
      db.data.projects[idx] = {
        ...existing,
        ...(jsonBody.name ? { name: String(jsonBody.name).trim() } : {}),
        ...(jsonBody.description !== undefined
          ? { description: String(jsonBody.description).trim() }
          : {}),
        ...(jsonBody.status ? { status: jsonBody.status } : {}),
        ...(jsonBody.presetId ? { presetId: jsonBody.presetId } : {}),
        repoSlugs: nextSlugs,
        repos: nextSlugs ? nextSlugs.length : existing.repos,
        updatedAt: new Date().toISOString(),
      };
      db.save();
      return apiJson(200, { data: db.data.projects[idx] });
    }
    if (upperMethod === 'DELETE') {
      const denied = requireScope(auth, 'projects:write');
      if (denied) return denied;
      const decoded = decodePathParam(projectMatch[1]);
      if (decoded.error) return decoded.error;
      const projectId = decoded.value;
      const idx = db.data.projects.findIndex((p) => p.id === projectId || p.slug === projectId);
      if (idx === -1) return apiError(404, 'not_found', 'Project not found.');
      const [removed] = db.data.projects.splice(idx, 1);
      db.appendAudit({
        actor: auth.actor,
        action: 'project.deleted',
        target: removed.slug,
        severity: 'warning',
      });
      return apiJson(200, { deleted: true, id: removed.id });
    }
  }

  // Queue & inspect stitch builds
  const stitchMatch = pathname.match(/^\/v1\/projects\/([^/]+)\/stitch$/);
  if (upperMethod === 'POST' && stitchMatch) {
    const denied = requireScope(auth, 'stitch:run');
    if (denied) return denied;
    const decoded = decodePathParam(stitchMatch[1]);
    if (decoded.error) return decoded.error;
    const projectId = decoded.value;
    const project = db.data.projects.find((p) => p.id === projectId || p.slug === projectId);
    if (!project) return apiError(404, 'not_found', 'Project not found.');
    const repos = Array.isArray(jsonBody.repos) && jsonBody.repos.length > 0
      ? jsonBody.repos.map(String)
      : project.repoSlugs || ['shadcn/ui'];
    const preset = String(jsonBody.preset || project.presetId || 'framer');
    const build = {
      id: uid('bld'),
      project_id: project.id,
      status: 'ready',
      repos,
      preset,
      preview_url: `/workspace?project=${encodeURIComponent(project.id)}`,
      duration_ms: 420 + repos.length * 140,
      created_at: new Date().toISOString(),
    };
    db.data.builds.unshift(build);
    project.status = 'live';
    project.repoSlugs = repos;
    project.repos = repos.length;
    project.presetId = preset;
    project.updatedAt = new Date().toISOString();
    enqueueWebhookDeliveries(
      db,
      'build.ready',
      { build_id: build.id, project_id: project.id },
      { save: false }
    );
    db.appendAudit({
      actor: auth.actor,
      action: 'stitch.completed',
      target: project.slug,
      severity: 'info',
    });
    return apiJson(201, build);
  }

  const buildMatch = pathname.match(/^\/v1\/builds\/([^/]+)$/);
  if (upperMethod === 'GET' && buildMatch) {
    const denied = requireScope(auth, 'projects:read');
    if (denied) return denied;
    const decoded = decodePathParam(buildMatch[1]);
    if (decoded.error) return decoded.error;
    const build = db.data.builds.find((b) => b.id === decoded.value);
    if (!build) return apiError(404, 'not_found', 'Build not found.');
    return apiJson(200, build);
  }

  const buildExportMatch = pathname.match(/^\/v1\/builds\/([^/]+)\/export$/);
  if (upperMethod === 'GET' && buildExportMatch) {
    const denied = requireScope(auth, 'projects:read');
    if (denied) return denied;
    const decoded = decodePathParam(buildExportMatch[1]);
    if (decoded.error) return decoded.error;
    const build = db.data.builds.find((b) => b.id === decoded.value);
    if (!build) return apiError(404, 'not_found', 'Build not found.');
    const project = db.data.projects.find((p) => p.id === build.project_id) || {
      id: build.project_id,
      name: 'RepoStitch Export',
      repoSlugs: build.repos,
      presetId: build.preset,
    };
    const zip = new JSZip();
    for (const file of generateStitchZipFiles(project, build)) {
      zip.file(file.path, file.content);
    }
    const buf = await zip.generateAsync({ type: 'nodebuffer' });
    return {
      status: 200,
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="${slugify(project.name)}.zip"`,
      },
      body: buf,
    };
  }

  // Organization & Members
  if (upperMethod === 'GET' && pathname === '/v1/org') {
    const denied = requireScope(auth, 'org:read');
    if (denied) return denied;
    return apiJson(200, { data: db.data.org });
  }

  if (upperMethod === 'PATCH' && pathname === '/v1/org') {
    const denied = requireScope(auth, 'org:write');
    if (denied) return denied;
    db.data.org = {
      ...db.data.org,
      ...(jsonBody.name ? { name: String(jsonBody.name) } : {}),
      ...(jsonBody.slug ? { slug: slugify(jsonBody.slug) } : {}),
      ...(jsonBody.region ? { region: String(jsonBody.region) } : {}),
      ...(jsonBody.plan ? { plan: jsonBody.plan } : {}),
      ...(jsonBody.billingCycle ? { billingCycle: jsonBody.billingCycle } : {}),
    };
    db.appendAudit({
      actor: auth.actor,
      action: 'org.updated',
      target: db.data.org.slug,
      severity: 'info',
    });
    return apiJson(200, { data: db.data.org });
  }

  if (upperMethod === 'GET' && pathname === '/v1/org/members') {
    const denied = requireScope(auth, 'org:read');
    if (denied) return denied;
    return apiJson(200, { data: db.data.members });
  }

  if (upperMethod === 'POST' && pathname === '/v1/org/members') {
    const denied = requireScope(auth, 'org:write');
    if (denied) return denied;
    const email = String(jsonBody.email || '').trim().toLowerCase();
    const name = String(jsonBody.name || email.split('@')[0]).trim();
    const role = ['owner', 'admin', 'member', 'viewer'].includes(jsonBody.role) ? jsonBody.role : 'member';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return apiError(422, 'validation_error', 'Enter a valid email address.');
    }
    if (db.data.members.some((m) => m.email === email)) {
      return apiError(409, 'conflict', 'That person is already a member.');
    }
    const member = {
      id: uid('mem'),
      name,
      email,
      role,
      status: 'invited',
      joinedAt: new Date().toISOString(),
      lastActiveAt: new Date().toISOString(),
    };
    db.data.members.push(member);
    db.appendAudit({ actor: auth.actor, action: 'member.invited', target: email, severity: 'info' });
    return apiJson(201, { data: member });
  }

  const memberMatch = pathname.match(/^\/v1\/org\/members\/([^/]+)$/);
  if (memberMatch) {
    if (upperMethod === 'PATCH') {
      const denied = requireScope(auth, 'org:write');
      if (denied) return denied;
      const decoded = decodePathParam(memberMatch[1]);
      if (decoded.error) return decoded.error;
      const idx = db.data.members.findIndex((m) => m.id === decoded.value);
      if (idx === -1) return apiError(404, 'not_found', 'Member not found.');
      db.data.members[idx] = {
        ...db.data.members[idx],
        ...(['owner', 'admin', 'member', 'viewer'].includes(jsonBody.role)
          ? { role: jsonBody.role }
          : {}),
        ...(['active', 'invited', 'suspended'].includes(jsonBody.status)
          ? { status: jsonBody.status }
          : {}),
      };
      db.save();
      return apiJson(200, { data: db.data.members[idx] });
    }
    if (upperMethod === 'DELETE') {
      const denied = requireScope(auth, 'org:write');
      if (denied) return denied;
      const decoded = decodePathParam(memberMatch[1]);
      if (decoded.error) return decoded.error;
      const idx = db.data.members.findIndex((m) => m.id === decoded.value);
      if (idx === -1) return apiError(404, 'not_found', 'Member not found.');
      const [removed] = db.data.members.splice(idx, 1);
      db.appendAudit({ actor: auth.actor, action: 'member.removed', target: removed.email, severity: 'warning' });
      return apiJson(200, { deleted: true, id: removed.id });
    }
  }

  // API keys
  if (upperMethod === 'GET' && pathname === '/v1/api-keys') {
    const denied = requireScope(auth, 'org:read');
    if (denied) return denied;
    return apiJson(200, {
      data: db.data.apiKeys.map(({ tokenHash: _hash, ...rest }) => rest),
    });
  }

  if (upperMethod === 'POST' && pathname === '/v1/api-keys') {
    const denied = requireScope(auth, 'org:write');
    if (denied) return denied;
    const name = String(jsonBody.name || '').trim();
    const scopes = Array.isArray(jsonBody.scopes) && jsonBody.scopes.length > 0
      ? jsonBody.scopes.map(String)
      : ['projects:read', 'stitch:run'];
    if (!name) return apiError(422, 'validation_error', 'Key name is required.');
    const rawToken = `rsk_live_${crypto.randomBytes(18).toString('hex')}`;
    const record = {
      id: uid('key'),
      name,
      prefix: `${rawToken.slice(0, 14)}…`,
      tokenHash: await hashPasswordScrypt(rawToken),
      scopes,
      createdAt: new Date().toISOString(),
      lastUsedAt: null,
      revoked: false,
    };
    db.data.apiKeys.unshift(record);
    db.appendAudit({ actor: auth.actor, action: 'apikey.created', target: name, severity: 'info' });
    const { tokenHash: _hash, ...safe } = record;
    return apiJson(201, { data: safe, token: rawToken });
  }

  const apiKeyMatch = pathname.match(/^\/v1\/api-keys\/([^/]+)$/);
  if (upperMethod === 'DELETE' && apiKeyMatch) {
    const denied = requireScope(auth, 'org:write');
    if (denied) return denied;
    const decoded = decodePathParam(apiKeyMatch[1]);
    if (decoded.error) return decoded.error;
    const key = db.data.apiKeys.find((k) => k.id === decoded.value);
    if (!key) return apiError(404, 'not_found', 'API key not found.');
    key.revoked = true;
    db.appendAudit({ actor: auth.actor, action: 'apikey.revoked', target: key.name, severity: 'warning' });
    return apiJson(200, { revoked: true, id: key.id });
  }

  // Audit
  if (upperMethod === 'GET' && pathname === '/v1/audit') {
    const denied = requireScope(auth, 'audit:read');
    if (denied) return denied;
    const severity = parsedUrl.searchParams.get('severity');
    const limit = Math.min(200, Math.max(1, Number(parsedUrl.searchParams.get('limit') || 50)));
    const items = db.data.audit
      .filter((entry) => !severity || entry.severity === severity)
      .slice(0, limit);
    return apiJson(200, { data: items });
  }

  // Webhooks
  if (upperMethod === 'GET' && pathname === '/v1/webhooks') {
    const denied = requireScope(auth, 'org:read');
    if (denied) return denied;
    return apiJson(200, {
      data: db.data.webhooks.map(({ secret: _secret, ...rest }) => rest),
    });
  }

  if (upperMethod === 'POST' && pathname === '/v1/webhooks') {
    const denied = requireScope(auth, 'org:write');
    if (denied) return denied;
    const targetUrl = String(jsonBody.url || '').trim();
    const events = Array.isArray(jsonBody.events) && jsonBody.events.length > 0
      ? jsonBody.events.map(String)
      : ['build.ready', 'build.failed'];
    const dryRun = Boolean(jsonBody.dryRun);
    const validation = await validateWebhookTarget(targetUrl, { allowUnresolved: dryRun });
    if (!validation.ok) {
      return apiError(422, 'validation_error', validation.reason);
    }
    const secret = `whsec_${crypto.randomBytes(16).toString('hex')}`;
    const hook = {
      id: uid('wh'),
      url: targetUrl,
      events,
      secret,
      dryRun,
      createdAt: new Date().toISOString(),
      lastDeliveryAt: null,
      lastSignature: null,
    };
    db.data.webhooks.push(hook);
    db.appendAudit({ actor: auth.actor, action: 'webhook.created', target: targetUrl, severity: 'warning' });
    return apiJson(201, { data: hook });
  }

  const webhookMatch = pathname.match(/^\/v1\/webhooks\/([^/]+)$/);
  if (upperMethod === 'DELETE' && webhookMatch) {
    const denied = requireScope(auth, 'org:write');
    if (denied) return denied;
    const decoded = decodePathParam(webhookMatch[1]);
    if (decoded.error) return decoded.error;
    const idx = db.data.webhooks.findIndex((w) => w.id === decoded.value);
    if (idx === -1) return apiError(404, 'not_found', 'Webhook not found.');
    const [removed] = db.data.webhooks.splice(idx, 1);
    let cancelledDeliveries = 0;
    if (Array.isArray(db.data.webhookDeliveries)) {
      const before = db.data.webhookDeliveries.length;
      db.data.webhookDeliveries = db.data.webhookDeliveries.filter(
        (d) => d.webhookId !== removed.id
      );
      cancelledDeliveries = before - db.data.webhookDeliveries.length;
    }
    db.appendAudit({
      actor: auth.actor,
      action: 'webhook.deleted',
      target: removed.url,
      severity: 'warning',
    });
    return apiJson(200, { deleted: true, id: removed.id, cancelledDeliveries });
  }

  return apiError(404, 'not_found', `Unknown endpoint: ${upperMethod} ${pathname}`);
}

/**
 * Create a Node HTTP request listener serving both /api/v1/* and (optionally) built static files.
 */
export function createRequestListener(options = {}) {
  const db =
    options.db ||
    new RepoStitchDb({
      inMemory: options.inMemory,
      filePath: options.filePath,
      flushIntervalMs: options.flushIntervalMs,
    });
  const distDir = options.distDir || path.resolve(process.cwd(), 'dist');
  const serveStatic = options.serveStatic ?? fs.existsSync(path.join(distDir, 'index.html'));
  const getAllowedOrigins = () =>
    parseAllowedOrigins(
      options.allowedOrigins !== undefined
        ? options.allowedOrigins
        : process.env.REPOSTITCH_ALLOWED_ORIGINS
    );
  const maxBodyBytes = resolveMaxBodyBytes(options.maxBodyBytes);
  const isDraining = typeof options.isDraining === 'function' ? options.isDraining : () => false;

  return async (req, res) => {
    try {
      const reqUrl = req.url || '/';
      const origin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
      const allowedOrigins = getAllowedOrigins();
      res.setHeader('Vary', 'Origin');
      if (origin && allowedOrigins.has(origin)) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
      }
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');

      if (req.method === 'OPTIONS') {
        res.writeHead(204);
        res.end();
        return;
      }

      if (reqUrl.startsWith('/api/v1') || reqUrl.startsWith('/v1/')) {
        const { tooLarge, body: rawBody } = await readRequestBody(req, maxBodyBytes);
        if (tooLarge) {
          const payloadTooLarge = apiError(
            413,
            'payload_too_large',
            `Request body exceeds the ${maxBodyBytes}-byte limit.`
          );
          res.writeHead(payloadTooLarge.status, {
            ...payloadTooLarge.headers,
            Connection: 'close',
          });
          // Let Node flush the 413 response and close the socket gracefully.
          // Calling req.destroy() here can send a TCP RST before the client reads
          // the response when the unread body is still in flight (notably on Windows).
          res.end(payloadTooLarge.body);
          return;
        }
        const result = await dispatchApiRequest(
          { method: req.method, url: reqUrl, headers: req.headers, body: rawBody },
          db,
          { isDraining }
        );
        res.writeHead(result.status, result.headers);
        res.end(result.body);
        return;
      }

      if (serveStatic) {
        res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
        res.setHeader('Cross-Origin-Embedder-Policy', 'credentialless');
        const urlPath = new URL(reqUrl, 'http://localhost').pathname;
        const safeRel = path.normalize(urlPath).replace(/^(\.\.[/\\])+/, '');
        let filePath = path.join(distDir, safeRel === '/' ? 'index.html' : safeRel);
        try {
          const stats = await fs.promises.stat(filePath);
          if (stats.isDirectory()) {
            filePath = path.join(distDir, 'index.html');
          }
        } catch {
          filePath = path.join(distDir, 'index.html');
        }
        const ext = path.extname(filePath).toLowerCase();
        const stream = fs.createReadStream(filePath);
        stream.on('error', (err) => {
          console.error('[repostitch] Static file read error:', err);
          if (!res.headersSent && !res.writableEnded && !res.destroyed) {
            const internal = apiError(500, 'internal_error', 'An unexpected error occurred.');
            res.writeHead(internal.status, internal.headers);
            res.end(internal.body);
          } else if (!res.writableEnded && !res.destroyed) {
            res.end();
          }
        });
        res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
        stream.pipe(res);
        return;
      }

      const notFound = apiError(404, 'not_found', 'Static bundle not built; run npm run build or use Vite dev server.');
      res.writeHead(notFound.status, notFound.headers);
      res.end(notFound.body);
    } catch (err) {
      console.error('[repostitch] Unhandled request error:', err);
      if (!res.headersSent && !res.writableEnded && !res.destroyed) {
        const internal = apiError(500, 'internal_error', 'An unexpected error occurred.');
        res.writeHead(internal.status, internal.headers);
        res.end(internal.body);
      } else if (!res.writableEnded && !res.destroyed) {
        res.end();
      }
    }
  };
}
