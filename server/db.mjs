import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Hash a password with Node's built-in scrypt KDF and a random 16-byte salt.
 */
export function hashPasswordScrypt(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

/**
 * Constant-time verification of a password against a stored scrypt hash.
 */
export function verifyPasswordScrypt(password, storedHash) {
  const [salt, keyHex] = String(storedHash || '').split(':');
  if (!salt || !keyHex) return false;
  const expected = Buffer.from(keyHex, 'hex');
  const actual = crypto.scryptSync(password, salt, 64);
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

export function createEmptyState() {
  return {
    version: 1,
    users: [],
    sessions: {},
    org: {
      id: 'org_default',
      name: 'RepoStitch Workspace',
      slug: 'repostitch',
      plan: 'free',
      billingCycle: 'monthly',
      seats: 1,
      region: process.env.REPOSTITCH_REGION || 'us-east-1',
      createdAt: nowIso(),
      sso: {
        enabled: false,
        enforced: false,
        provider: 'saml',
        domain: '',
        metadataUrl: '',
      },
      scim: {
        enabled: false,
        endpoint: '/api/v1/scim/v2',
      },
    },
    members: [],
    projects: [],
    builds: [],
    apiKeys: [],
    audit: [],
    contacts: [],
    webhooks: [],
  };
}

export function isDemoSeedEnabled(options = {}) {
  const nodeEnv = String(options.nodeEnv ?? process.env.NODE_ENV ?? '')
    .trim()
    .toLowerCase();
  if (nodeEnv === 'production') {
    return false;
  }
  if (typeof options.seedDemo === 'boolean') {
    return options.seedDemo;
  }
  return String(process.env.REPOSTITCH_ENABLE_DEMO_SEED || '').trim().toLowerCase() === 'true';
}

function resolveBootstrapAdmin(options = {}) {
  const explicit = options.bootstrapAdmin;
  const rawEmail =
    explicit?.email ?? process.env.REPOSTITCH_BOOTSTRAP_ADMIN_EMAIL ?? '';
  const rawPassword =
    explicit?.password ?? process.env.REPOSTITCH_BOOTSTRAP_ADMIN_PASSWORD ?? '';
  const rawName =
    explicit?.name ?? process.env.REPOSTITCH_BOOTSTRAP_ADMIN_NAME ?? '';

  const email = String(rawEmail).trim().toLowerCase();
  const password = String(rawPassword);
  const name = String(rawName).trim();

  if (!email && !password) {
    return null;
  }
  if (!email || !EMAIL_REGEX.test(email)) {
    throw new Error(
      'Invalid bootstrap admin configuration: REPOSTITCH_BOOTSTRAP_ADMIN_EMAIL must be a valid email address.'
    );
  }
  if (password.length < 8) {
    throw new Error(
      'Invalid bootstrap admin configuration: REPOSTITCH_BOOTSTRAP_ADMIN_PASSWORD must be at least 8 characters.'
    );
  }

  return {
    email,
    password,
    name: name || email.split('@')[0] || 'Admin',
  };
}

function applyBootstrapAdmin(state, bootstrapAdmin) {
  if (!bootstrapAdmin || state.users.length > 0) {
    return state;
  }
  const createdAt = nowIso();
  state.users.push({
    id: uid('acct'),
    name: bootstrapAdmin.name,
    email: bootstrapAdmin.email,
    passwordHash: hashPasswordScrypt(bootstrapAdmin.password),
    provider: 'email',
    plan: state.org.plan || 'free',
    role: 'owner',
    createdAt,
  });
  state.members.push({
    id: uid('mem'),
    name: bootstrapAdmin.name,
    email: bootstrapAdmin.email,
    role: 'owner',
    status: 'active',
    joinedAt: createdAt,
    lastActiveAt: createdAt,
  });
  state.audit.unshift({
    id: uid('aud'),
    actor: 'system',
    action: 'admin.bootstrapped',
    target: bootstrapAdmin.email,
    ip: '127.0.0.1',
    severity: 'info',
    at: createdAt,
  });
  return state;
}

export function createSeedState() {
  return {
    version: 1,
    users: [
      {
        id: 'acct_demo',
        name: 'Demo Builder',
        email: 'demo@repostitch.dev',
        passwordHash: hashPasswordScrypt('demo1234'),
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
 * File-backed (or in-memory) database store with atomic disk writes.
 */
export class RepoStitchDb {
  constructor(options = {}) {
    this.inMemory = Boolean(options.inMemory);
    this.seedDemo = isDemoSeedEnabled(options);
    this.bootstrapAdmin = resolveBootstrapAdmin(options);
    this.filePath =
      options.filePath ||
      process.env.REPOSTITCH_DATA_FILE ||
      path.resolve(process.cwd(), 'data', 'repostitch.db.json');
    this.flushIntervalMs = resolveFlushIntervalMs(options.flushIntervalMs);
    this.dirty = false;
    this._flushTimer = null;
    this.data = this.#load();
  }

  #createInitialState() {
    if (this.seedDemo) {
      return createSeedState();
    }
    return applyBootstrapAdmin(createEmptyState(), this.bootstrapAdmin);
  }

  #load() {
    if (this.inMemory) {
      return this.#createInitialState();
    }
    if (fs.existsSync(this.filePath)) {
      let raw;
      try {
        raw = fs.readFileSync(this.filePath, 'utf8');
      } catch (err) {
        throw new Error(
          `Failed to read RepoStitch database file at ${this.filePath}: ${err instanceof Error ? err.message : String(err)}`
        );
      }
      let parsed;
      try {
        parsed = JSON.parse(raw);
      } catch (err) {
        throw new Error(
          `Corrupted RepoStitch database file at ${this.filePath}: invalid JSON (${err instanceof Error ? err.message : String(err)}).`
        );
      }
      if (!parsed || typeof parsed !== 'object' || parsed.version !== 1) {
        throw new Error(
          `Corrupted or unsupported RepoStitch database file at ${this.filePath}: expected schema version 1.`
        );
      }
      return parsed;
    }
    const initial = this.#createInitialState();
    this.data = initial;
    this.save();
    return initial;
  }

  markDirty() {
    if (this.inMemory) return;
    this.dirty = true;
    if (this._flushTimer) return;
    this._flushTimer = setTimeout(() => {
      this._flushTimer = null;
      this.flush();
    }, this.flushIntervalMs);
    if (typeof this._flushTimer.unref === 'function') {
      this._flushTimer.unref();
    }
  }

  flush() {
    if (this._flushTimer) {
      clearTimeout(this._flushTimer);
      this._flushTimer = null;
    }
    if (this.inMemory || !this.dirty) return;
    this.save();
  }

  save() {
    if (this._flushTimer) {
      clearTimeout(this._flushTimer);
      this._flushTimer = null;
    }
    if (this.inMemory) {
      this.dirty = false;
      return;
    }
    const dir = path.dirname(this.filePath);
    fs.mkdirSync(dir, { recursive: true });
    const tmpPath = `${this.filePath}.${process.pid}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(this.data, null, 2), 'utf8');
    fs.renameSync(tmpPath, this.filePath);
    this.dirty = false;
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
