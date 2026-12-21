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

export const PROJECT_STATUSES = Object.freeze(['draft', 'live', 'archived']);
export const PROJECT_PRESET_IDS = Object.freeze([
  'auto',
  'framer',
  'webflow',
  'obsidian',
  'crisp-saas',
  'dark-ops',
  'tactile',
]);
export const MEMBER_ROLES = Object.freeze(['owner', 'admin', 'member', 'viewer']);
export const MEMBER_STATUSES = Object.freeze(['active', 'invited', 'suspended']);
export const ORG_PLANS = Object.freeze(['free', 'pro', 'team']);
export const ORG_BILLING_CYCLES = Object.freeze(['monthly', 'annual']);

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export class DbError extends Error {
  constructor(code, message, status = 422) {
    super(message);
    this.name = 'DbError';
    this.code = code;
    this.status = status;
  }
}

export function isValidEmail(email) {
  return typeof email === 'string' && EMAIL_RE.test(email.trim().toLowerCase());
}

function validateEnum(value, allowed, fieldName) {
  if (typeof value !== 'string' || !allowed.includes(value)) {
    throw new DbError(
      'validation_error',
      `Invalid ${fieldName}. Expected one of: ${allowed.join(', ')}.`,
      422
    );
  }
  return value;
}

export function validateProjectStatus(status) {
  return validateEnum(status, PROJECT_STATUSES, 'status');
}

export function validateProjectPresetId(presetId) {
  return validateEnum(presetId, PROJECT_PRESET_IDS, 'presetId');
}

export function validateMemberRole(role) {
  return validateEnum(role, MEMBER_ROLES, 'role');
}

export function validateMemberStatus(status) {
  return validateEnum(status, MEMBER_STATUSES, 'status');
}

export function validateOrgPlan(plan) {
  return validateEnum(plan, ORG_PLANS, 'plan');
}

export function validateOrgBillingCycle(billingCycle) {
  return validateEnum(billingCycle, ORG_BILLING_CYCLES, 'billingCycle');
}

function deepFreeze(value) {
  if (!value || typeof value !== 'object') return value;
  Object.freeze(value);
  for (const prop of Object.values(value)) {
    if (prop && typeof prop === 'object' && !Object.isFrozen(prop)) {
      deepFreeze(prop);
    }
  }
  return value;
}

function stripTokenHash({ tokenHash: _hash, ...rest }) {
  return structuredClone(rest);
}

function stripWebhookSecret({ secret: _secret, ...rest }) {
  return structuredClone(rest);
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
  #data;
  #dirty = false;
  #saveTimer = null;
  #activeWrite = null;
  #writeSeq = 0;
  #lastPersistedApiKeyUse = new Map();
  #verifiedApiKeyCache = new Map();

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
    this.#data = this.#load();
  }

  /**
   * @deprecated Use typed repository methods or getSnapshot() instead.
   * Returns a deeply frozen snapshot so direct writes fail loudly.
   */
  get data() {
    return deepFreeze(this.getSnapshot());
  }

  getSnapshot() {
    return structuredClone(this.#data);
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
    fs.writeFileSync(tmpPath, JSON.stringify(this.#data, null, 2), 'utf8');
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
            this.#data = parsed;
            this.#writeSync();
          }
          return parsed;
        }
      }
    } catch {
      // Fall back to clean seed state if file is unreadable/corrupted
    }
    const seed = createSeedState(this.seedOptions);
    this.#data = seed;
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
    const payload = JSON.stringify(this.#data, null, 2);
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

  // ---- Counts & Health ----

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

  getCounts() {
    return {
      projects: this.#data.projects.length,
      builds: this.#data.builds.length,
      members: this.#data.members.length,
      audit: this.#data.audit.length,
    };
  }

  // ---- Users ----

  listUsers() {
    return structuredClone(this.#data.users);
  }

  getPrimaryUser() {
    return this.#data.users[0] ? structuredClone(this.#data.users[0]) : null;
  }

  findUserById(id) {
    const user = this.#data.users.find((u) => u.id === id);
    return user ? structuredClone(user) : null;
  }

  findUserByEmail(email) {
    const normalized = String(email || '').trim().toLowerCase();
    const user = this.#data.users.find((u) => u.email.toLowerCase() === normalized);
    return user ? structuredClone(user) : null;
  }

  createUser({ name, email, passwordHash, provider = 'email', plan }) {
    const cleanName = String(name || '').trim();
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!cleanName) {
      throw new DbError('validation_error', 'Please enter your name.', 422);
    }
    if (!isValidEmail(cleanEmail)) {
      throw new DbError('validation_error', 'Enter a valid email address.', 422);
    }
    const resolvedPlan = plan === undefined ? 'free' : validateOrgPlan(plan);
    if (this.#data.users.some((u) => u.email.toLowerCase() === cleanEmail)) {
      throw new DbError('conflict', 'An account with this email already exists.', 409);
    }
    const user = {
      id: uid('acct'),
      name: cleanName,
      email: cleanEmail,
      passwordHash,
      provider,
      plan: resolvedPlan,
      createdAt: nowIso(),
    };
    this.#data.users.push(user);
    this.save();
    return structuredClone(user);
  }

  // ---- Sessions ----

  createSession(userId) {
    const token = `rs_sess_${crypto.randomBytes(24).toString('hex')}`;
    const session = { userId, createdAt: nowIso() };
    this.#data.sessions[token] = session;
    this.save();
    return { token, ...session };
  }

  findSession(token) {
    const session = this.#data.sessions[token];
    return session ? structuredClone(session) : null;
  }

  deleteSession(token) {
    if (!token || !Object.prototype.hasOwnProperty.call(this.#data.sessions, token)) {
      return false;
    }
    delete this.#data.sessions[token];
    this.save();
    return true;
  }

  // ---- Organization ----

  getOrg() {
    return structuredClone(this.#data.org);
  }

  updateOrg(patch = {}) {
    const next = { ...this.#data.org };
    if (patch.name !== undefined) {
      const cleanName = String(patch.name || '').trim();
      if (!cleanName) {
        throw new DbError('validation_error', 'Organization name cannot be empty.', 422);
      }
      next.name = cleanName;
    }
    if (patch.slug !== undefined) {
      next.slug = slugify(patch.slug);
    }
    if (patch.region !== undefined) {
      const cleanRegion = String(patch.region || '').trim();
      if (!cleanRegion) {
        throw new DbError('validation_error', 'Organization region cannot be empty.', 422);
      }
      next.region = cleanRegion;
    }
    if (patch.plan !== undefined) {
      next.plan = validateOrgPlan(patch.plan);
    }
    if (patch.billingCycle !== undefined) {
      next.billingCycle = validateOrgBillingCycle(patch.billingCycle);
    }
    this.#data.org = next;
    this.save();
    return structuredClone(this.#data.org);
  }

  // ---- Members ----

  listMembers() {
    return structuredClone(this.#data.members);
  }

  findMemberById(id) {
    const member = this.#data.members.find((m) => m.id === id);
    return member ? structuredClone(member) : null;
  }

  findMemberByEmail(email) {
    const normalized = String(email || '').trim().toLowerCase();
    const member = this.#data.members.find(
      (m) => String(m.email || '').trim().toLowerCase() === normalized
    );
    return member ? structuredClone(member) : null;
  }

  createMember({ name, email, role, status }) {
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!isValidEmail(cleanEmail)) {
      throw new DbError('validation_error', 'Enter a valid email address.', 422);
    }
    const cleanName = String(name || cleanEmail.split('@')[0]).trim();
    const resolvedRole = role === undefined ? 'member' : validateMemberRole(role);
    const resolvedStatus = status === undefined ? 'invited' : validateMemberStatus(status);
    if (this.#data.members.some((m) => m.email.toLowerCase() === cleanEmail)) {
      throw new DbError('conflict', 'That person is already a member.', 409);
    }
    const member = {
      id: uid('mem'),
      name: cleanName,
      email: cleanEmail,
      role: resolvedRole,
      status: resolvedStatus,
      joinedAt: nowIso(),
      lastActiveAt: nowIso(),
    };
    this.#data.members.push(member);
    this.save();
    return structuredClone(member);
  }

  updateMember(id, patch = {}) {
    const idx = this.#data.members.findIndex((m) => m.id === id);
    if (idx === -1) return null;
    const existing = this.#data.members[idx];
    const next = { ...existing };
    if (patch.name !== undefined) {
      const cleanName = String(patch.name || '').trim();
      if (cleanName) {
        next.name = cleanName;
      }
    }
    if (patch.role !== undefined) {
      next.role = validateMemberRole(patch.role);
    }
    if (patch.status !== undefined) {
      next.status = validateMemberStatus(patch.status);
    }
    if (patch.lastActiveAt !== undefined) {
      next.lastActiveAt = String(patch.lastActiveAt);
    }
    this.#data.members[idx] = next;
    this.save();
    return structuredClone(next);
  }

  deleteMember(id) {
    const idx = this.#data.members.findIndex((m) => m.id === id);
    if (idx === -1) return null;
    const [removed] = this.#data.members.splice(idx, 1);
    this.save();
    return structuredClone(removed);
  }

  // ---- Projects ----

  #uniqueProjectSlug(name, excludeProjectId = null) {
    const base = slugify(name);
    const existingSlugs = new Set(
      this.#data.projects
        .filter((p) => p.id !== excludeProjectId)
        .map((p) => p.slug)
    );
    if (!existingSlugs.has(base)) {
      return base;
    }
    let suffix = 2;
    while (existingSlugs.has(`${base}-${suffix}`)) {
      suffix += 1;
    }
    return `${base}-${suffix}`;
  }

  listProjects() {
    return structuredClone(this.#data.projects);
  }

  findProject(idOrSlug) {
    const project = this.#data.projects.find((p) => p.id === idOrSlug || p.slug === idOrSlug);
    return project ? structuredClone(project) : null;
  }

  createProject({ name, description = '', repoSlugs = [], presetId, status, hue }) {
    const cleanName = String(name || '').trim();
    if (!cleanName) {
      throw new DbError('validation_error', 'Project name is required.', 422);
    }
    const resolvedPresetId = presetId === undefined ? 'framer' : validateProjectPresetId(presetId);
    const resolvedStatus = status === undefined ? 'draft' : validateProjectStatus(status);
    const cleanSlugs = Array.isArray(repoSlugs)
      ? repoSlugs.map((s) => String(s).trim()).filter(Boolean)
      : [];
    const now = nowIso();
    const project = {
      id: uid('proj'),
      name: cleanName,
      slug: this.#uniqueProjectSlug(cleanName),
      description: String(description || '').trim(),
      repos: cleanSlugs.length,
      repoSlugs: cleanSlugs,
      presetId: resolvedPresetId,
      status: resolvedStatus,
      hue: typeof hue === 'number' ? hue : Math.floor(Math.random() * 360),
      updatedAt: now,
      createdAt: now,
    };
    this.#data.projects.unshift(project);
    this.save();
    return structuredClone(project);
  }

  updateProject(idOrSlug, patch = {}) {
    const idx = this.#data.projects.findIndex((p) => p.id === idOrSlug || p.slug === idOrSlug);
    if (idx === -1) return null;
    const existing = this.#data.projects[idx];
    const next = { ...existing };

    if (patch.name !== undefined) {
      const cleanName = String(patch.name || '').trim();
      if (!cleanName) {
        throw new DbError('validation_error', 'Project name cannot be empty.', 422);
      }
      next.name = cleanName;
      if (cleanName !== existing.name) {
        next.slug = this.#uniqueProjectSlug(cleanName, existing.id);
      }
    }
    if (patch.description !== undefined) {
      next.description = String(patch.description).trim();
    }
    if (patch.status !== undefined) {
      next.status = validateProjectStatus(patch.status);
    }
    if (patch.presetId !== undefined) {
      next.presetId = validateProjectPresetId(patch.presetId);
    }
    if (Array.isArray(patch.repoSlugs)) {
      next.repoSlugs = patch.repoSlugs.map(String);
      next.repos = next.repoSlugs.length;
    }

    next.updatedAt = nowIso();
    this.#data.projects[idx] = next;
    this.save();
    return structuredClone(next);
  }

  deleteProject(idOrSlug) {
    const idx = this.#data.projects.findIndex((p) => p.id === idOrSlug || p.slug === idOrSlug);
    if (idx === -1) return null;
    const [removed] = this.#data.projects.splice(idx, 1);
    this.save();
    return structuredClone(removed);
  }

  // ---- Builds ----

  listBuilds() {
    return structuredClone(this.#data.builds);
  }

  findBuildById(id) {
    const build = this.#data.builds.find((b) => b.id === id);
    return build ? structuredClone(build) : null;
  }

  createBuild({ projectId, repos, preset }) {
    const project = this.#data.projects.find((p) => p.id === projectId || p.slug === projectId);
    if (!project) return null;
    const resolvedRepos =
      Array.isArray(repos) && repos.length > 0
        ? repos.map(String)
        : project.repoSlugs || ['shadcn/ui'];
    const resolvedPreset =
      preset === undefined
        ? project.presetId || 'framer'
        : validateProjectPresetId(preset);
    const now = nowIso();
    const build = {
      id: uid('bld'),
      project_id: project.id,
      status: 'ready',
      repos: resolvedRepos,
      preset: resolvedPreset,
      preview_url: `/workspace?project=${encodeURIComponent(project.id)}`,
      duration_ms: 420 + resolvedRepos.length * 140,
      created_at: now,
    };
    this.#data.builds.unshift(build);
    project.status = 'live';
    project.repoSlugs = resolvedRepos;
    project.repos = resolvedRepos.length;
    project.presetId = resolvedPreset;
    project.updatedAt = now;
    this.save();
    return { build: structuredClone(build), project: structuredClone(project) };
  }

  // ---- API Keys ----

  listApiKeys() {
    return this.#data.apiKeys.map(stripTokenHash);
  }

  async authenticateApiKey(rawToken) {
    const token = String(rawToken || '');
    if (!token) return null;
    let apiKey = null;
    const cached = this.#verifiedApiKeyCache.get(token);
    if (cached) {
      apiKey = this.#data.apiKeys.find(
        (k) => !k.revoked && k.id === cached.id && k.tokenHash === cached.tokenHash
      );
      if (!apiKey) {
        this.#verifiedApiKeyCache.delete(token);
      }
    }
    if (!apiKey) {
      for (const candidate of this.#data.apiKeys) {
        if (candidate.revoked) continue;
        if (await verifyPasswordScrypt(token, candidate.tokenHash)) {
          apiKey = candidate;
          if (this.#verifiedApiKeyCache.size >= 512) {
            this.#verifiedApiKeyCache.clear();
          }
          this.#verifiedApiKeyCache.set(token, {
            id: candidate.id,
            tokenHash: candidate.tokenHash,
          });
          break;
        }
      }
    }
    if (!apiKey) return null;
    apiKey.lastUsedAt = nowIso();
    this.markDirty();
    return stripTokenHash(apiKey);
  }

  async createApiKey({ name, scopes }) {
    const cleanName = String(name || '').trim();
    if (!cleanName) {
      throw new DbError('validation_error', 'Key name is required.', 422);
    }
    const resolvedScopes =
      Array.isArray(scopes) && scopes.length > 0
        ? scopes.map(String)
        : ['projects:read', 'stitch:run'];
    const rawToken = `rsk_live_${crypto.randomBytes(18).toString('hex')}`;
    const record = {
      id: uid('key'),
      name: cleanName,
      prefix: `${rawToken.slice(0, 14)}…`,
      tokenHash: await hashPasswordScrypt(rawToken),
      scopes: resolvedScopes,
      createdAt: nowIso(),
      lastUsedAt: null,
      revoked: false,
    };
    this.#data.apiKeys.unshift(record);
    this.save();
    return { data: stripTokenHash(record), token: rawToken };
  }

  revokeApiKey(id) {
    const key = this.#data.apiKeys.find((k) => k.id === id);
    if (!key) return null;
    key.revoked = true;
    for (const [token, entry] of this.#verifiedApiKeyCache.entries()) {
      if (entry.id === key.id) {
        this.#verifiedApiKeyCache.delete(token);
      }
    }
    this.save();
    return stripTokenHash(key);
  }

  // ---- Contacts ----

  listContacts() {
    return structuredClone(this.#data.contacts);
  }

  createContact({ name, email, company = '', teamSize = '1-10', intent = 'default', message }) {
    const cleanName = String(name || '').trim();
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanMessage = String(message || '').trim();
    if (!cleanName || !isValidEmail(cleanEmail) || !cleanMessage) {
      throw new DbError('validation_error', 'Name, valid email, and message are required.', 422);
    }
    const contact = {
      id: uid('cnt'),
      reference: `RS-${Date.now().toString(36).toUpperCase().slice(-6)}`,
      name: cleanName,
      email: cleanEmail,
      company: String(company || '').trim(),
      teamSize: String(teamSize || '1-10'),
      intent: String(intent || 'default'),
      message: cleanMessage,
      createdAt: nowIso(),
    };
    this.#data.contacts.unshift(contact);
    this.save();
    return structuredClone(contact);
  }

  // ---- Webhooks ----

  listWebhooks({ includeSecrets = false } = {}) {
    if (includeSecrets) {
      return structuredClone(this.#data.webhooks);
    }
    return this.#data.webhooks.map(stripWebhookSecret);
  }

  createWebhook({ url, events, secret, dryRun = false }) {
    const cleanUrl = String(url || '').trim();
    const resolvedEvents =
      Array.isArray(events) && events.length > 0
        ? events.map(String)
        : ['build.ready', 'build.failed'];
    const hook = {
      id: uid('wh'),
      url: cleanUrl,
      events: resolvedEvents,
      secret: secret || `whsec_${crypto.randomBytes(16).toString('hex')}`,
      dryRun: Boolean(dryRun),
      createdAt: nowIso(),
      lastDeliveryAt: null,
      lastSignature: null,
    };
    this.#data.webhooks.push(hook);
    this.save();
    return structuredClone(hook);
  }

  recordWebhookDelivery(id, { lastDeliveryAt, lastSignature }) {
    const hook = this.#data.webhooks.find((w) => w.id === id);
    if (!hook) return null;
    hook.lastDeliveryAt = lastDeliveryAt ?? nowIso();
    hook.lastSignature = lastSignature ?? null;
    this.save();
    return structuredClone(hook);
  }

  // ---- Audit ----

  listAudit({ severity, limit } = {}) {
    const resolvedLimit =
      limit === undefined || limit === null || limit === ''
        ? 50
        : Math.min(200, Math.max(1, Number(limit) || 50));
    return structuredClone(
      this.#data.audit
        .filter((entry) => !severity || entry.severity === severity)
        .slice(0, resolvedLimit)
    );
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
    this.#data.audit.unshift(entry);
    if (this.#data.audit.length > 500) {
      this.#data.audit.length = 500;
    }
    this.save();
    return structuredClone(entry);
  }
}
