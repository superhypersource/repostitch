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

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isDemoSeedingEnabled(options = {}) {
  const env = options.env || process.env;
  if (typeof options.demoMode === 'boolean') {
    return options.demoMode;
  }
  const demoFlag = String(env.REPOSTITCH_DEMO_MODE || '').trim().toLowerCase() === 'true';
  if (demoFlag) return true;
  const nodeEnv = String(env.NODE_ENV || '').trim().toLowerCase();
  return nodeEnv !== 'production';
}

function applyEnvAdminBootstrap(state, env) {
  if (!state || state.users.length > 0 || state.members.some((m) => m.role === 'owner')) {
    return false;
  }
  const email = String(env?.REPOSTITCH_ADMIN_EMAIL || '').trim().toLowerCase();
  const password = String(env?.REPOSTITCH_ADMIN_PASSWORD || '');
  if (!EMAIL_REGEX.test(email) || password.length < 8) {
    return false;
  }
  const name = String(env?.REPOSTITCH_ADMIN_NAME || '').trim() || email.split('@')[0] || 'Workspace Owner';
  const createdAt = nowIso();
  state.users.push({
    id: uid('acct'),
    name,
    email,
    passwordHash: hashPasswordScryptSync(password),
    provider: 'email',
    plan: state.org.plan,
    createdAt,
  });
  state.members.push({
    id: uid('mem'),
    name,
    email,
    role: 'owner',
    status: 'active',
    joinedAt: createdAt,
    lastActiveAt: createdAt,
  });
  return true;
}

export function createSeedState(options = {}) {
  const env = options.env || process.env;
  const demoEnabled = isDemoSeedingEnabled(options);

  const state = {
    version: 1,
    users: demoEnabled
      ? [
          {
            id: 'acct_demo',
            name: 'Demo Builder',
            email: 'demo@repostitch.dev',
            passwordHash: hashPasswordScryptSync('demo1234'),
            provider: 'email',
            plan: 'team',
            createdAt: daysAgo(120),
          },
        ]
      : [],
    sessions: {},
    org: {
      id: 'org_acme',
      name: 'Acme Labs',
      slug: 'acme-labs',
      plan: 'team',
      billingCycle: 'annual',
      seats: 25,
      region: env.REPOSTITCH_REGION || 'us-east-1',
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
    members: demoEnabled
      ? [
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
        ]
      : [],
    projects: demoEnabled
      ? [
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
        ]
      : [],
    builds: [],
    apiKeys: demoEnabled
      ? [
          {
            id: 'key_1',
            name: 'CI / GitHub Actions',
            prefix: 'rsk_live_7f2a',
            tokenHash: hashPasswordScryptSync('rsk_live_demo_ci_token'),
            scopes: ['projects:read', 'projects:write', 'stitch:run', 'audit:read', 'org:read'],
            createdAt: daysAgo(40),
            lastUsedAt: daysAgo(0.5),
            revoked: false,
          },
        ]
      : [],
    audit: demoEnabled
      ? [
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
        ]
      : [],
    contacts: [],
    webhooks: [],
  };

  applyEnvAdminBootstrap(state, env);
  return state;
}

export const DEFAULT_SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
export const DEFAULT_MAX_BUILDS = 500;
export const DEFAULT_MAX_CONTACTS = 500;

function resolvePositiveInt(optionValue, envValue, fallback) {
  const candidate = optionValue ?? envValue;
  if (candidate !== undefined && candidate !== null && candidate !== '') {
    const parsed = Number(candidate);
    if (Number.isFinite(parsed) && Math.floor(parsed) > 0) {
      return Math.floor(parsed);
    }
  }
  return fallback;
}

const DEFAULT_KEY_FLUSH_MS = 60_000;

function resolveFlushIntervalMs(optionValue) {
  const candidate = optionValue ?? process.env.REPOSTITCH_KEY_FLUSH_MS;
  if (candidate !== undefined && candidate !== null && candidate !== '') {
    const parsed = Number(candidate);
    if (Number.isFinite(parsed) && parsed > 0) {
      return Math.floor(parsed);
    }
  }
  return DEFAULT_KEY_FLUSH_MS;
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
    this.seedOptions = {
      env: options.env,
      demoMode: options.demoMode,
    };
    const env = options.env || process.env;
    this.filePath =
      options.filePath ||
      env.REPOSTITCH_DATA_FILE ||
      path.resolve(process.cwd(), 'data', 'repostitch.db.json');
    this.sessionTtlMs = resolvePositiveInt(
      options.sessionTtlMs,
      env.REPOSTITCH_SESSION_TTL_MS,
      DEFAULT_SESSION_TTL_MS
    );
    this.maxBuilds = resolvePositiveInt(
      options.maxBuilds,
      env.REPOSTITCH_MAX_BUILDS,
      DEFAULT_MAX_BUILDS
    );
    this.maxContacts = resolvePositiveInt(
      options.maxContacts,
      env.REPOSTITCH_MAX_CONTACTS,
      DEFAULT_MAX_CONTACTS
    );
    this.flushIntervalMs = resolveFlushIntervalMs(options.flushIntervalMs);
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
        : this.flushIntervalMs;
    this._flushTimer = null;
    this.data = this.#load();
    this.pruneExpiredSessions();
  }

  get dirty() {
    return this.#dirty;
  }

  set dirty(value) {
    this.#dirty = Boolean(value);
  }

  get isDirty() {
    return this.#dirty;
  }

  #writeSync() {
    if (this.inMemory) return;
    const dir = path.dirname(this.filePath);
    fs.mkdirSync(dir, { recursive: true });
    const tmpPath = `${this.filePath}.${process.pid}.${++this.#writeSeq}.${crypto
      .randomBytes(4)
      .toString('hex')}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(this.data, null, 2), 'utf8');
    fs.renameSync(tmpPath, this.filePath);
    this.#dirty = false;
  }

  #load() {
    const env = this.seedOptions.env || process.env;
    if (this.inMemory) {
      return createSeedState(this.seedOptions);
    }
    try {
      if (fs.existsSync(this.filePath)) {
        const raw = fs.readFileSync(this.filePath, 'utf8');
        const parsed = JSON.parse(raw);
        if (parsed && parsed.version === 1) {
          if (applyEnvAdminBootstrap(parsed, env)) {
            this.data = parsed;
            this.#writeSync();
          }
          return parsed;
        }
      }
    } catch {
      // Fall back to clean seed state if file is unreadable/corrupted
    }
    const seed = createSeedState(this.seedOptions);
    this.data = seed;
    this.#writeSync();
    return seed;
  }

  markDirty() {
    if (this.inMemory) return;
    this.#dirty = true;
    if (this._flushTimer || this.#saveTimer || this.#activeWrite) return;
    this._flushTimer = setTimeout(() => {
      this._flushTimer = null;
      void this.flush();
    }, this.flushIntervalMs);
    if (typeof this._flushTimer.unref === 'function') {
      this._flushTimer.unref();
    }
  }

  save() {
    if (this._flushTimer) {
      clearTimeout(this._flushTimer);
      this._flushTimer = null;
    }
    if (this.inMemory) {
      this.#dirty = false;
      return;
    }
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
    if (this._flushTimer) {
      clearTimeout(this._flushTimer);
      this._flushTimer = null;
    }
    if (this.#saveTimer) {
      clearTimeout(this.#saveTimer);
      this.#saveTimer = null;
    }
    if (this.inMemory) {
      this.#dirty = false;
      return;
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

  isSessionExpired(session, nowMs = Date.now()) {
    if (!session || typeof session !== 'object') {
      return true;
    }
    if (session.expiresAt !== undefined && session.expiresAt !== null && session.expiresAt !== '') {
      const expiresAtMs =
        typeof session.expiresAt === 'number' ? session.expiresAt : Date.parse(session.expiresAt);
      if (!Number.isFinite(expiresAtMs)) {
        return true;
      }
      return expiresAtMs <= nowMs;
    }
    const createdAtMs =
      typeof session.createdAt === 'number' ? session.createdAt : Date.parse(session.createdAt);
    if (!Number.isFinite(createdAtMs)) {
      return true;
    }
    return createdAtMs + this.sessionTtlMs <= nowMs;
  }

  pruneExpiredSessions(nowMs = Date.now()) {
    if (!this.data?.sessions || typeof this.data.sessions !== 'object') {
      return 0;
    }
    let pruned = 0;
    for (const [token, session] of Object.entries(this.data.sessions)) {
      if (this.isSessionExpired(session, nowMs)) {
        delete this.data.sessions[token];
        pruned += 1;
      }
    }
    if (pruned > 0) {
      this.save();
    }
    return pruned;
  }

  appendBuild(build) {
    if (!Array.isArray(this.data.builds)) {
      this.data.builds = [];
    }
    const entry = {
      id: uid('bld'),
      created_at: nowIso(),
      ...build,
    };
    this.data.builds.unshift(entry);
    if (this.data.builds.length > this.maxBuilds) {
      this.data.builds.length = this.maxBuilds;
    }
    this.save();
    return entry;
  }

  appendContact(contact) {
    if (!Array.isArray(this.data.contacts)) {
      this.data.contacts = [];
    }
    const entry = {
      id: uid('cnt'),
      createdAt: nowIso(),
      ...contact,
    };
    this.data.contacts.unshift(entry);
    if (this.data.contacts.length > this.maxContacts) {
      this.data.contacts.length = this.maxContacts;
    }
    this.save();
    return entry;
  }

  checkWritable() {
    if (this.inMemory) {
      return { ok: true, mode: 'memory' };
    }
    const dir = path.dirname(this.filePath);
    try {
      const stat = fs.statSync(dir);
      if (!stat.isDirectory()) {
        return { ok: false, mode: 'file', error: `Storage parent path is not a directory: ${dir}` };
      }
      fs.accessSync(dir, fs.constants.W_OK);
      if (fs.existsSync(this.filePath)) {
        fs.accessSync(this.filePath, fs.constants.W_OK);
      }
      return { ok: true, mode: 'file' };
    } catch (err) {
      return {
        ok: false,
        mode: 'file',
        error: err instanceof Error ? err.message : String(err),
      };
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
