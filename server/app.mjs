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

export const ALLOWED_TELEMETRY_EVENTS = new Set([
  'page_view',
  'landing_cta_click',
  'template_remix',
  'workspace_launched',
  'pricing_plan_selected',
  'signup_completed',
  'login_completed',
  'project_created',
  'billing_plan_upgraded',
  'contact_submitted',
  'render_error',
]);

const MAX_TELEMETRY_BATCH_SIZE = 50;
const MAX_TELEMETRY_BATCH_BYTES = 64 * 1024; // 64 KiB
const MAX_TELEMETRY_PROPS_KEYS = 20;
const MAX_TELEMETRY_PROPS_BYTES = 4096;
const MAX_TELEMETRY_STRING_LEN = 256;
const MAX_TELEMETRY_REFERRER_LEN = 512;
const MAX_TELEMETRY_SESSION_LEN = 128;
const DEFAULT_TELEMETRY_RATE_LIMIT = 120;
const DEFAULT_TELEMETRY_RATE_WINDOW_MS = 60_000;

const FORBIDDEN_PII_KEYS = new Set([
  'email',
  'password',
  'passwd',
  'secret',
  'token',
  'auth',
  'authorization',
  'apikey',
  'api_key',
  'cookie',
  'message',
  'free_text',
  'phone',
  'ssn',
  'credit_card',
  'card_number',
  'address',
  'fullname',
  'full_name',
]);

const UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'];
const EMAIL_PATTERN = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const SECRET_TOKEN_PATTERN = /\b(?:rsk_[a-z0-9_]+|rs_sess_[a-z0-9_]+|gh[pous]_[A-Za-z0-9_]+|sk-[A-Za-z0-9_-]{12,}|Bearer\s+[A-Za-z0-9._~+/-]+=*)/gi;

const telemetryRateLimitStore = new WeakMap();

function getTelemetryRateLimitMap(db) {
  let map = telemetryRateLimitStore.get(db);
  if (!map) {
    map = new Map();
    telemetryRateLimitStore.set(db, map);
  }
  return map;
}

function resolveTelemetryRateLimit(optionValue) {
  const candidate = optionValue ?? process.env.REPOSTITCH_TELEMETRY_RATE_LIMIT;
  if (candidate !== undefined && candidate !== null && candidate !== '') {
    const parsed = Number(candidate);
    if (Number.isFinite(parsed) && parsed > 0) {
      return Math.floor(parsed);
    }
  }
  return DEFAULT_TELEMETRY_RATE_LIMIT;
}

function checkTelemetryRateLimit(db, clientIp, context = {}) {
  const maxRequests = resolveTelemetryRateLimit(context.telemetryRateLimit);
  const windowMs =
    Number.isFinite(context.telemetryRateWindowMs) && context.telemetryRateWindowMs > 0
      ? context.telemetryRateWindowMs
      : DEFAULT_TELEMETRY_RATE_WINDOW_MS;
  const now = Date.now();
  const map = getTelemetryRateLimitMap(db);
  const key = String(clientIp || '127.0.0.1');

  let entry = map.get(key);
  if (!entry || now - entry.windowStart >= windowMs) {
    if (map.size >= 4096) {
      map.clear();
    }
    entry = { count: 0, windowStart: now };
    map.set(key, entry);
  }

  entry.count += 1;
  if (entry.count > maxRequests) {
    const retryAfterSec = Math.max(1, Math.ceil((entry.windowStart + windowMs - now) / 1000));
    return { allowed: false, retryAfterSec };
  }
  return { allowed: true, retryAfterSec: 0 };
}

function redactPiiString(value, maxLen = MAX_TELEMETRY_STRING_LEN) {
  const cleaned = String(value ?? '')
    .replace(EMAIL_PATTERN, '[redacted-email]')
    .replace(SECRET_TOKEN_PATTERN, '[redacted-token]')
    .trim();
  return cleaned.length > maxLen ? cleaned.slice(0, maxLen) : cleaned;
}

function sanitizeSessionId(raw, fallback = 'anonymous') {
  const candidate = String(raw ?? '').trim();
  if (!candidate) return fallback;
  const safe = candidate.replace(/[^a-zA-Z0-9._:-]/g, '').slice(0, MAX_TELEMETRY_SESSION_LEN);
  return safe || fallback;
}

function sanitizePath(raw) {
  const str = String(raw ?? '/').trim();
  if (!str) return '/';
  const withoutQuery = str.split('?')[0].split('#')[0];
  const normalized = withoutQuery.startsWith('/') ? withoutQuery : `/${withoutQuery}`;
  return redactPiiString(normalized, MAX_TELEMETRY_STRING_LEN) || '/';
}

function sanitizeReferrer(raw) {
  const str = String(raw ?? '').trim();
  if (!str) return '';
  try {
    const parsed = new URL(str);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    return redactPiiString(`${parsed.origin}${parsed.pathname}`, MAX_TELEMETRY_REFERRER_LEN);
  } catch {
    return redactPiiString(str.split('?')[0].split('#')[0], MAX_TELEMETRY_REFERRER_LEN);
  }
}

function sanitizeUtm(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const utm = {};
  for (const key of UTM_KEYS) {
    const val = raw[key];
    if (typeof val === 'string' && val.trim()) {
      utm[key] = redactPiiString(val, 128);
    }
  }
  return utm;
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function validateAndSanitizeProperties(raw) {
  if (raw === undefined || raw === null) {
    return { ok: true, properties: {} };
  }
  if (!isPlainObject(raw)) {
    return { ok: false, reason: 'Event properties must be a JSON object.' };
  }
  const entries = Object.entries(raw);
  if (entries.length > MAX_TELEMETRY_PROPS_KEYS) {
    return {
      ok: false,
      reason: `Event properties may contain at most ${MAX_TELEMETRY_PROPS_KEYS} keys.`,
    };
  }
  const serializedSize = Buffer.byteLength(JSON.stringify(raw), 'utf8');
  if (serializedSize > MAX_TELEMETRY_PROPS_BYTES) {
    return {
      ok: false,
      reason: `Event properties exceed the ${MAX_TELEMETRY_PROPS_BYTES}-byte limit.`,
    };
  }
  const properties = {};
  for (const [rawKey, value] of entries) {
    const key = String(rawKey).trim().slice(0, 64);
    if (!key) continue;
    const lowerKey = key.toLowerCase();
    if (FORBIDDEN_PII_KEYS.has(lowerKey) || lowerKey.includes('password') || lowerKey.includes('secret')) {
      continue;
    }
    if (typeof value === 'string') {
      properties[key] = redactPiiString(value, MAX_TELEMETRY_STRING_LEN);
    } else if (typeof value === 'number' && Number.isFinite(value)) {
      properties[key] = value;
    } else if (typeof value === 'boolean') {
      properties[key] = value;
    }
  }
  return { ok: true, properties };
}

function getHeaderCaseInsensitive(headers, name) {
  if (!headers || typeof headers !== 'object') return '';
  const target = name.toLowerCase();
  for (const [key, val] of Object.entries(headers)) {
    if (key.toLowerCase() === target) {
      return Array.isArray(val) ? String(val[0] || '') : String(val || '');
    }
  }
  return '';
}

function validateTelemetryEvent(rawEvent, fallbackSessionId) {
  if (!isPlainObject(rawEvent)) {
    return { ok: false, reason: 'Each telemetry event must be a JSON object.' };
  }
  const name = String(rawEvent.name || '').trim();
  if (!ALLOWED_TELEMETRY_EVENTS.has(name)) {
    return { ok: false, reason: `Unsupported telemetry event name: "${name || 'missing'}".` };
  }
  let timestamp;
  if (rawEvent.timestamp !== undefined && rawEvent.timestamp !== null && rawEvent.timestamp !== '') {
    const parsedMs = Date.parse(String(rawEvent.timestamp));
    if (!Number.isFinite(parsedMs)) {
      return { ok: false, reason: 'Event timestamp must be a valid ISO-8601 date string.' };
    }
    timestamp = new Date(parsedMs).toISOString();
  } else {
    timestamp = new Date().toISOString();
  }
  const propsCheck = validateAndSanitizeProperties(rawEvent.properties);
  if (!propsCheck.ok) {
    return propsCheck;
  }
  const sessionId = sanitizeSessionId(rawEvent.sessionId || fallbackSessionId, 'anonymous');
  const pathVal = sanitizePath(rawEvent.path);
  const referrer = sanitizeReferrer(rawEvent.referrer);
  const utm = sanitizeUtm(rawEvent.utm);
  return {
    ok: true,
    event: {
      name,
      source: 'client',
      sessionId,
      path: pathVal,
      ...(referrer ? { referrer } : {}),
      ...(Object.keys(utm).length > 0 ? { utm } : {}),
      properties: propsCheck.properties,
      timestamp,
    },
  };
}

function recordServerFunnelEvent(db, headers, jsonBody, name, pathVal, properties = {}) {
  const headerSession = getHeaderCaseInsensitive(headers, 'x-repostitch-session-id');
  const sessionId = sanitizeSessionId(jsonBody?.sessionId || headerSession, 'server_anon');
  const utm = sanitizeUtm(jsonBody?.utm);
  const propsCheck = validateAndSanitizeProperties(properties);
  db.appendTelemetryEvent({
    name,
    source: 'server',
    sessionId,
    path: sanitizePath(pathVal),
    ...(Object.keys(utm).length > 0 ? { utm } : {}),
    properties: propsCheck.ok ? propsCheck.properties : {},
    timestamp: new Date().toISOString(),
  });
}

const FUNNEL_STAGE_DEFINITIONS = [
  {
    stage: 'landing_visit',
    label: 'Landing Visit',
    matches: (evt) => (evt.name === 'page_view' && evt.path === '/') || evt.name === 'landing_cta_click',
  },
  {
    stage: 'workspace_launched',
    label: 'Workspace Launched',
    matches: (evt) => evt.name === 'workspace_launched' || evt.name === 'template_remix',
  },
  {
    stage: 'pricing_selected',
    label: 'Pricing Selected',
    matches: (evt) => evt.name === 'pricing_plan_selected',
  },
  {
    stage: 'signup_completed',
    label: 'Signup Completed',
    matches: (evt) => evt.name === 'signup_completed',
  },
  {
    stage: 'project_created',
    label: 'Project Created',
    matches: (evt) => evt.name === 'project_created',
  },
  {
    stage: 'billing_plan_upgraded',
    label: 'Billing Upgraded',
    matches: (evt) => evt.name === 'billing_plan_upgraded',
  },
  {
    stage: 'contact_submitted',
    label: 'Enterprise Contact',
    matches: (evt) => evt.name === 'contact_submitted',
  },
];

const WINDOW_DURATION_MS = {
  '24h': 24 * 60 * 60 * 1000,
  '7d': 7 * 24 * 60 * 60 * 1000,
  '30d': 30 * 24 * 60 * 60 * 1000,
  '90d': 90 * 24 * 60 * 60 * 1000,
};

function roundRatio(numerator, denominator) {
  if (!denominator) return null;
  return Math.round((numerator / denominator) * 10000) / 10000;
}

function buildFunnelMetrics(events, filters) {
  const allSessions = new Set();
  let clientEvents = 0;
  let serverEvents = 0;
  let renderErrors = 0;

  const eventStats = new Map();
  const utmBuckets = new Map();

  for (const evt of events) {
    allSessions.add(evt.sessionId);
    if (evt.source === 'server') serverEvents += 1;
    else clientEvents += 1;
    if (evt.name === 'render_error') renderErrors += 1;

    let stat = eventStats.get(evt.name);
    if (!stat) {
      stat = { events: 0, sessions: new Set() };
      eventStats.set(evt.name, stat);
    }
    stat.events += 1;
    stat.sessions.add(evt.sessionId);

    const utmSource = evt.utm?.utm_source || '(direct)';
    const utmMedium = evt.utm?.utm_medium || '(none)';
    const utmCampaign = evt.utm?.utm_campaign || '(none)';
    const bucketKey = `${utmSource}|${utmMedium}|${utmCampaign}`;
    let bucket = utmBuckets.get(bucketKey);
    if (!bucket) {
      bucket = {
        utm_source: utmSource,
        utm_medium: utmMedium,
        utm_campaign: utmCampaign,
        events: 0,
        sessions: new Set(),
        signups: new Set(),
        upgrades: new Set(),
        contacts: new Set(),
      };
      utmBuckets.set(bucketKey, bucket);
    }
    bucket.events += 1;
    bucket.sessions.add(evt.sessionId);
    if (evt.name === 'signup_completed') bucket.signups.add(evt.sessionId);
    if (evt.name === 'billing_plan_upgraded') bucket.upgrades.add(evt.sessionId);
    if (evt.name === 'contact_submitted') bucket.contacts.add(evt.sessionId);
  }

  let prevUnique = null;
  let firstUnique = null;
  const stages = FUNNEL_STAGE_DEFINITIONS.map((def, idx) => {
    let count = 0;
    const sessions = new Set();
    for (const evt of events) {
      if (def.matches(evt)) {
        count += 1;
        sessions.add(evt.sessionId);
      }
    }
    const uniqueSessions = sessions.size;
    if (idx === 0) firstUnique = uniqueSessions;
    const conversionFromPrevious = idx === 0 ? null : roundRatio(uniqueSessions, prevUnique);
    const conversionFromStart = idx === 0 ? (uniqueSessions > 0 ? 1 : null) : roundRatio(uniqueSessions, firstUnique);
    prevUnique = uniqueSessions;
    return {
      stage: def.stage,
      label: def.label,
      events: count,
      uniqueSessions,
      conversionFromPrevious,
      conversionFromStart,
    };
  });

  const eventCounts = {};
  for (const [name, stat] of eventStats.entries()) {
    eventCounts[name] = {
      events: stat.events,
      uniqueSessions: stat.sessions.size,
    };
  }

  const utmBreakdown = Array.from(utmBuckets.values())
    .map((b) => ({
      utm_source: b.utm_source,
      utm_medium: b.utm_medium,
      utm_campaign: b.utm_campaign,
      events: b.events,
      uniqueSessions: b.sessions.size,
      signups: b.signups.size,
      upgrades: b.upgrades.size,
      contacts: b.contacts.size,
    }))
    .sort((a, b) => b.uniqueSessions - a.uniqueSessions || b.events - a.events);

  return {
    filters,
    totals: {
      events: events.length,
      uniqueSessions: allSessions.size,
      clientEvents,
      serverEvents,
      renderErrors,
    },
    stages,
    eventCounts,
    utmBreakdown,
  };
}

function resolveMaxBodyBytes(optionValue) {
  const candidate = optionValue ?? process.env.REPOSTITCH_MAX_BODY_BYTES;
  if (candidate !== undefined && candidate !== null && candidate !== '') {
    const parsed = Number(candidate);
    if (Number.isFinite(parsed) && parsed > 0) {
      return Math.floor(parsed);
    }
  }
  return DEFAULT_MAX_BODY_BYTES;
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

export async function emitWebhookEvent(db, type, data, options = {}) {
  if (!db.data.webhooks || db.data.webhooks.length === 0) return [];
  const fetchImpl = options.fetchImpl ?? (typeof fetch === 'function' ? fetch : null);
  const timeoutMs = options.timeoutMs ?? WEBHOOK_FETCH_TIMEOUT_MS;
  const payload = JSON.stringify({
    id: uid('evt'),
    type,
    created_at: new Date().toISOString(),
    data,
  });
  const results = [];

  for (const hook of db.data.webhooks) {
    if (!hook.events.includes(type)) continue;
    const signature = signWebhookPayload(hook.secret, payload);

    if (hook.dryRun) {
      hook.lastDeliveryAt = new Date().toISOString();
      hook.lastSignature = signature;
      results.push({ id: hook.id, status: 'dry_run' });
      continue;
    }

    const validation = await validateWebhookTarget(hook.url, {
      lookup: options.lookup,
      allowInsecureHttp: options.allowInsecureHttp,
      allowUnresolved: false,
    });
    if (!validation.ok) {
      db.appendAudit({
        actor: 'system',
        action: 'webhook.delivery_blocked',
        target: hook.url,
        severity: 'warning',
      });
      results.push({ id: hook.id, status: 'blocked', reason: validation.reason });
      continue;
    }

    hook.lastDeliveryAt = new Date().toISOString();
    hook.lastSignature = signature;

    if (typeof fetchImpl === 'function') {
      try {
        await fetchImpl(hook.url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-RepoStitch-Signature': signature,
          },
          body: payload,
          redirect: 'error',
          signal: AbortSignal.timeout(timeoutMs),
        });
        results.push({ id: hook.id, status: 'delivered' });
      } catch (err) {
        db.appendAudit({
          actor: 'system',
          action: 'webhook.delivery_failed',
          target: hook.url,
          severity: 'warning',
        });
        results.push({
          id: hook.id,
          status: 'failed',
          error: err instanceof Error ? err.message : String(err),
          errorName: err instanceof Error ? err.name : 'Error',
        });
      }
    }
  }
  db.save();
  return results;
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
        telemetryEvents: Array.isArray(db.data.telemetryEvents) ? db.data.telemetryEvents.length : 0,
      },
    };
    return apiJson(ready ? 200 : 503, payload, draining ? { Connection: 'close' } : {});
  }

  // First-party telemetry event ingestion (anonymous or authenticated)
  if (upperMethod === 'POST' && pathname === '/v1/events') {
    const rawBodyBytes =
      typeof body === 'string'
        ? Buffer.byteLength(body, 'utf8')
        : Buffer.byteLength(JSON.stringify(jsonBody), 'utf8');
    if (rawBodyBytes > MAX_TELEMETRY_BATCH_BYTES) {
      return apiError(
        422,
        'payload_too_large',
        `Telemetry batch exceeds the ${MAX_TELEMETRY_BATCH_BYTES}-byte limit.`
      );
    }

    const forwardedFor = getHeaderCaseInsensitive(headers, 'x-forwarded-for');
    const clientIp = context?.clientIp || forwardedFor.split(',')[0].trim() || '127.0.0.1';
    const rateCheck = checkTelemetryRateLimit(db, clientIp, context);
    if (!rateCheck.allowed) {
      return {
        status: 429,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Retry-After': String(rateCheck.retryAfterSec),
        },
        body: JSON.stringify({
          error: {
            code: 'rate_limited',
            message: 'Telemetry event rate limit exceeded. Please retry later.',
            request_id: uid('req'),
          },
        }),
      };
    }

    let rawEvents;
    if (Array.isArray(jsonBody?.events)) {
      rawEvents = jsonBody.events;
    } else if (isPlainObject(jsonBody) && typeof jsonBody.name === 'string') {
      rawEvents = [jsonBody];
    } else {
      return apiError(
        422,
        'validation_error',
        'Payload must be a telemetry event object or { events: [...] }.'
      );
    }

    if (rawEvents.length === 0) {
      return apiError(422, 'validation_error', 'Telemetry events array must not be empty.');
    }
    if (rawEvents.length > MAX_TELEMETRY_BATCH_SIZE) {
      return apiError(
        422,
        'validation_error',
        `Telemetry batch may contain at most ${MAX_TELEMETRY_BATCH_SIZE} events.`
      );
    }

    const headerSession = getHeaderCaseInsensitive(headers, 'x-repostitch-session-id');
    const validated = [];
    for (const rawEvent of rawEvents) {
      const check = validateTelemetryEvent(rawEvent, headerSession);
      if (!check.ok) {
        return apiError(422, 'validation_error', check.reason);
      }
      validated.push(check.event);
    }

    db.appendTelemetryEvents(validated);
    return apiJson(202, {
      accepted: validated.length,
      stored: db.data.telemetryEvents.length,
    });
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
    recordServerFunnelEvent(db, headers, jsonBody, 'contact_submitted', '/contact', {
      intent: String(jsonBody.intent || 'default'),
      teamSize: String(jsonBody.teamSize || '1-10'),
      hasCompany: Boolean(String(jsonBody.company || '').trim()),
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
    db.data.sessions[token] = { userId: user.id, createdAt: now };
    db.appendAudit({
      actor: email,
      action: isBootstrap ? 'owner.bootstrapped' : 'user.signed_up',
      target: email,
      severity: 'info',
    });
    recordServerFunnelEvent(db, headers, jsonBody, 'signup_completed', '/signup', {
      method: 'email',
      plan: user.plan,
      isBootstrap,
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
    db.data.sessions[token] = { userId: user.id, createdAt: new Date().toISOString() };
    member.lastActiveAt = new Date().toISOString();
    db.appendAudit({ actor: email, action: 'user.signed_in', target: email, severity: 'info' });
    recordServerFunnelEvent(db, headers, jsonBody, 'login_completed', '/login', {
      method: 'email',
      role: member.role,
    });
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
    recordServerFunnelEvent(db, headers, jsonBody, 'project_created', '/dashboard', {
      presetId: project.presetId,
      repoCount: project.repos,
      status: project.status,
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
    db.appendAudit({
      actor: auth.actor,
      action: 'stitch.completed',
      target: project.slug,
      severity: 'info',
    });
    await emitWebhookEvent(db, 'build.ready', { build_id: build.id, project_id: project.id });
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
    const previousPlan = db.data.org.plan;
    const previousBillingCycle = db.data.org.billingCycle;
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
    if (
      (jsonBody.plan && db.data.org.plan !== previousPlan) ||
      (jsonBody.billingCycle && db.data.org.billingCycle !== previousBillingCycle)
    ) {
      recordServerFunnelEvent(db, headers, jsonBody, 'billing_plan_upgraded', '/settings', {
        fromPlan: previousPlan,
        toPlan: db.data.org.plan,
        billingCycle: db.data.org.billingCycle,
      });
    }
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

  // Funnel Metrics (protected by audit:read scope)
  if (upperMethod === 'GET' && pathname === '/v1/metrics/funnel') {
    const denied = requireScope(auth, 'audit:read');
    if (denied) return denied;

    const fromParam = parsedUrl.searchParams.get('from');
    const toParam = parsedUrl.searchParams.get('to');
    const windowParam = (parsedUrl.searchParams.get('window') || '').trim().toLowerCase();
    const utmSource = (parsedUrl.searchParams.get('utm_source') || '').trim().toLowerCase();
    const utmCampaign = (parsedUrl.searchParams.get('utm_campaign') || '').trim().toLowerCase();
    const sourceFilter = (parsedUrl.searchParams.get('source') || 'all').trim().toLowerCase();

    if (!['all', 'client', 'server'].includes(sourceFilter)) {
      return apiError(422, 'validation_error', 'source filter must be one of: all, client, server.');
    }

    let fromMs = null;
    let toMs = null;
    if (fromParam) {
      const parsed = Date.parse(fromParam);
      if (!Number.isFinite(parsed)) {
        return apiError(422, 'validation_error', 'Query parameter "from" must be a valid ISO date.');
      }
      fromMs = parsed;
    } else if (windowParam && windowParam !== 'all') {
      const duration = WINDOW_DURATION_MS[windowParam];
      if (!duration) {
        return apiError(422, 'validation_error', 'Query parameter "window" must be one of: 24h, 7d, 30d, 90d, all.');
      }
      fromMs = Date.now() - duration;
    }

    if (toParam) {
      const parsed = Date.parse(toParam);
      if (!Number.isFinite(parsed)) {
        return apiError(422, 'validation_error', 'Query parameter "to" must be a valid ISO date.');
      }
      toMs = parsed;
    }

    const allEvents = Array.isArray(db.data.telemetryEvents) ? db.data.telemetryEvents : [];
    const filtered = allEvents.filter((evt) => {
      if (sourceFilter !== 'all' && evt.source !== sourceFilter) return false;
      const evtMs = Date.parse(evt.timestamp || evt.receivedAt || '');
      if (fromMs !== null && (!Number.isFinite(evtMs) || evtMs < fromMs)) return false;
      if (toMs !== null && (!Number.isFinite(evtMs) || evtMs > toMs)) return false;
      if (utmSource && String(evt.utm?.utm_source || '').toLowerCase() !== utmSource) return false;
      if (utmCampaign && String(evt.utm?.utm_campaign || '').toLowerCase() !== utmCampaign) return false;
      return true;
    });

    return apiJson(
      200,
      buildFunnelMetrics(filtered, {
        from: fromMs !== null ? new Date(fromMs).toISOString() : null,
        to: toMs !== null ? new Date(toMs).toISOString() : null,
        window: windowParam || null,
        utm_source: utmSource || null,
        utm_campaign: utmCampaign || null,
        source: sourceFilter,
      })
    );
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
        res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, X-RepoStitch-Session-Id');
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
          {
            isDraining,
            clientIp: req.socket?.remoteAddress || '127.0.0.1',
            telemetryRateLimit: options.telemetryRateLimit,
            telemetryRateWindowMs: options.telemetryRateWindowMs,
          }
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
