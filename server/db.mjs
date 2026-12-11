import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';

const scryptAsync = promisify(crypto.scrypt);

/**
 * Synchronous scrypt helper reserved strictly for startup seed initialization.
 */
function hashPasswordScryptSync(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

/**
 * Hash a password asynchronously with Node's built-in scrypt KDF on the libuv thread pool.
 */
export async function hashPasswordScrypt(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = (await scryptAsync(password, salt, 64)).toString('hex');
  return `${salt}:${derived}`;
}

/**
 * Asynchronous constant-time verification of a password against a stored scrypt hash.
 */
export async function verifyPasswordScrypt(password, storedHash) {
  const [salt, keyHex] = String(storedHash || '').split(':');
  if (!salt || !keyHex) return false;
  const expected = Buffer.from(keyHex, 'hex');
  const actual = await scryptAsync(password, salt, 64);
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

/**
 * Sign a webhook payload body using HMAC-SHA256.
 */
export function signWebhookPayload(secret, rawBody) {
  return 'sha256=' + crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
}

export function slugify(text) {
  return (
    String(text || '')
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '') || 'project'
  );
}

export function uid(prefix) {
  return `${prefix}_${Date.now().toString(36)}${crypto.randomBytes(3).toString('hex')}`;
}

const nowIso = () => new Date().toISOString();
const daysAgo = (n) => new Date(Date.now() - n * 86_400_000).toISOString();

export const TEMPLATE_LIST = [
  {
    id: 'ai-agent-studio',
    name: 'AI Agent Studio',
    category: 'AI & Agents',
    repos: ['shadcn/ui', 'open-webui', 'excalidraw'],
    preset: 'framer',
    bootMs: 1420,
    surfaces: 3,
  },
  {
    id: 'saas-billing-portal',
    name: 'SaaS Billing Portal',
    category: 'SaaS & Auth',
    repos: ['shadcn/ui', 'better-auth'],
    preset: 'webflow',
    bootMs: 1180,
    surfaces: 3,
  },
  {
    id: 'docs-playground',
    name: 'Design System & Docs',
    category: 'Developer Tools',
    repos: ['radix-ui', 'fumadocs'],
    preset: 'obsidian',
    bootMs: 980,
    surfaces: 3,
  },
];

export function createSeedState() {
  return {
    version: 1,
    users: [
      {
        id: 'acct_demo',
        name: 'Demo Builder',
        email: 'demo@repostitch.dev',
        passwordHash: hashPasswordScryptSync('demo1234'),
        provider: 'email',
        plan: 'team',
        createdAt: daysAgo(120),
      },
    ],
    sessions: {},
    org: {
      id: 'org_acme',
      name: 'Acme Labs',
      slug: 'acme-labs',
      plan: 'team',
      billingCycle: 'annual',
      seats: 25,
      region: process.env.REPOSTITCH_REGION || 'us-east-1',
      createdAt: daysAgo(210),
      sso: {
        enabled: false,
        enforced: false,
        provider: 'saml',
        domain: 'acme.dev',
        metadataUrl: '',
      },
      scim: {
        enabled: false,
        endpoint: '/api/v1/scim/v2',
      },
    },
    members: [
      {
        id: 'mem_1',
        name: 'Demo Builder',
        email: 'demo@repostitch.dev',
        role: 'owner',
        status: 'active',
        joinedAt: daysAgo(210),
        lastActiveAt: nowIso(),
      },
      {
        id: 'mem_2',
        name: 'Maya Chen',
        email: 'maya@acme.dev',
        role: 'admin',
        status: 'active',
        joinedAt: daysAgo(140),
        lastActiveAt: daysAgo(0.2),
      },
      {
        id: 'mem_3',
        name: 'Sofia Ramos',
        email: 'sofia@acme.dev',
        role: 'member',
        status: 'active',
        joinedAt: daysAgo(96),
        lastActiveAt: daysAgo(1),
      },
    ],
    projects: [
      {
        id: 'proj_1',
        name: 'AI Agent Studio',
        slug: 'ai-agent-studio',
        description: 'Streaming chat, tool calls and a visual canvas stitched from 3 repos.',
        repos: 3,
        repoSlugs: ['shadcn/ui', 'open-webui', 'excalidraw'],
        presetId: 'framer',
        status: 'live',
        hue: 258,
        updatedAt: daysAgo(0.3),
        createdAt: daysAgo(52),
      },
      {
        id: 'proj_2',
        name: 'Billing Portal',
        slug: 'billing-portal',
        description: 'Customer-facing billing portal with role-based access and invoices.',
        repos: 2,
        repoSlugs: ['shadcn/ui', 'better-auth'],
        presetId: 'webflow',
        status: 'live',
        hue: 189,
        updatedAt: daysAgo(2),
        createdAt: daysAgo(30),
      },
      {
        id: 'proj_3',
        name: 'Docs Playground',
        slug: 'docs-playground',
        description: 'MDX documentation with an interactive component playground.',
        repos: 2,
        repoSlugs: ['radix-ui', 'fumadocs'],
        presetId: 'obsidian',
        status: 'draft',
        hue: 142,
        updatedAt: daysAgo(6),
        createdAt: daysAgo(14),
      },
    ],
    builds: [],
    apiKeys: [
      {
        id: 'key_1',
        name: 'CI / GitHub Actions',
        prefix: 'rsk_live_7f2a',
        tokenHash: crypto.createHash('sha256').update('rsk_live_demo_ci_token').digest('hex'),
        scopes: ['projects:read', 'projects:write', 'stitch:run', 'audit:read', 'org:read'],
        createdAt: daysAgo(40),
        lastUsedAt: daysAgo(0.5),
        revoked: false,
      },
    ],
    audit: [
      {
        id: 'aud_1',
        actor: 'maya@acme.dev',
        action: 'project.created',
        target: 'billing-portal',
        ip: '203.0.113.24',
        severity: 'info',
        at: daysAgo(2),
      },
      {
        id: 'aud_2',
        actor: 'demo@repostitch.dev',
        action: 'apikey.created',
        target: 'CI / GitHub Actions',
        ip: '198.51.100.7',
        severity: 'info',
        at: daysAgo(0.5),
      },
      {
        id: 'aud_3',
        actor: 'system',
        action: 'stitch.completed',
        target: 'ai-agent-studio',
        ip: '10.0.0.12',
        severity: 'info',
        at: daysAgo(0.3),
      },
    ],
    contacts: [],
    webhooks: [],
  };
}

/**
 * File-backed (or in-memory) database store with coalesced async atomic disk writes.
 */
export class RepoStitchDb {
  #dirty = false;
  #saveTimer = null;
  #activeWrite = null;
  #writeSeq = 0;
  #lastPersistedApiKeyUse = new Map();

  constructor(options = {}) {
    this.inMemory = Boolean(options.inMemory);
    this.filePath =
      options.filePath ||
      process.env.REPOSTITCH_DATA_FILE ||
      path.resolve(process.cwd(), 'data', 'repostitch.db.json');
    this.saveDebounceMs = Number.isFinite(options.saveDebounceMs)
      ? Math.max(0, options.saveDebounceMs)
      : 10;
    const envThrottle =
      process.env.REPOSTITCH_LAST_USED_THROTTLE_MS !== undefined
        ? Number(process.env.REPOSTITCH_LAST_USED_THROTTLE_MS)
        : NaN;
    this.lastUsedAtThrottleMs = Number.isFinite(options.lastUsedAtThrottleMs)
      ? Math.max(0, options.lastUsedAtThrottleMs)
      : Number.isFinite(envThrottle) && envThrottle >= 0
        ? envThrottle
        : 60_000;
    this.data = this.#load();
  }

  get isDirty() {
    return this.#dirty;
  }

  #load() {
    if (this.inMemory) {
      return createSeedState();
    }
    try {
      if (fs.existsSync(this.filePath)) {
        const raw = fs.readFileSync(this.filePath, 'utf8');
        const parsed = JSON.parse(raw);
        if (parsed && parsed.version === 1) {
          return parsed;
        }
      }
    } catch {
      // Fall back to clean seed state if file is unreadable/corrupted
    }
    const seed = createSeedState();
    this.data = seed;
    this.save();
    return seed;
  }

  save() {
    if (this.inMemory) return;
    this.#dirty = true;
    if (this.#activeWrite || this.#saveTimer) {
      return;
    }
    this.#saveTimer = setTimeout(() => {
      this.#saveTimer = null;
      void this.#drain();
    }, this.saveDebounceMs);
    this.#saveTimer.unref?.();
  }

  async #writeOnce() {
    this.#dirty = false;
    const dir = path.dirname(this.filePath);
    const payload = JSON.stringify(this.data, null, 2);
    const tmpPath = `${this.filePath}.${process.pid}.${++this.#writeSeq}.${crypto
      .randomBytes(4)
      .toString('hex')}.tmp`;
    try {
      await fs.promises.mkdir(dir, { recursive: true });
      await fs.promises.writeFile(tmpPath, payload, 'utf8');
      await fs.promises.rename(tmpPath, this.filePath);
      return true;
    } catch (err) {
      this.#dirty = true;
      await fs.promises.unlink(tmpPath).catch(() => {});
      console.error('[RepoStitchDb] Failed to persist database:', err);
      return false;
    }
  }

  #drain() {
    if (this.#activeWrite) {
      return this.#activeWrite;
    }
    const promise = (async () => {
      try {
        while (this.#dirty) {
          const ok = await this.#writeOnce();
          if (!ok) {
            break;
          }
        }
      } finally {
        this.#activeWrite = null;
      }
    })();
    this.#activeWrite = promise;
    return promise;
  }

  async flush() {
    if (this.inMemory) return;
    if (this.#saveTimer) {
      clearTimeout(this.#saveTimer);
      this.#saveTimer = null;
    }
    if (this.#activeWrite) {
      await this.#activeWrite;
      return;
    }
    if (this.#dirty) {
      await this.#drain();
    }
  }

  touchApiKey(apiKey, nowMs = Date.now()) {
    let lastPersistedMs = this.#lastPersistedApiKeyUse.get(apiKey.id);
    if (lastPersistedMs === undefined) {
      const parsed = apiKey.lastUsedAt ? Date.parse(apiKey.lastUsedAt) : NaN;
      lastPersistedMs = Number.isFinite(parsed) ? parsed : 0;
    }
    apiKey.lastUsedAt = new Date(nowMs).toISOString();
    if (nowMs - lastPersistedMs >= this.lastUsedAtThrottleMs) {
      this.#lastPersistedApiKeyUse.set(apiKey.id, nowMs);
      this.save();
    } else {
      this.#lastPersistedApiKeyUse.set(apiKey.id, lastPersistedMs);
    }
  }

  appendAudit({ actor, action, target, ip = '127.0.0.1', severity = 'info' }) {
    const entry = {
      id: uid('aud'),
      actor,
      action,
      target,
      ip,
      severity,
      at: nowIso(),
    };
    this.data.audit.unshift(entry);
    if (this.data.audit.length > 500) {
      this.data.audit.length = 500;
    }
    this.save();
    return entry;
  }
}
