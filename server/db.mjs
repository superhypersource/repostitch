import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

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

const API_KEY_KDF_SALT = process.env.REPOSTITCH_API_KEY_SALT || 'repostitch:api-key:v1';
const SESSION_TOKEN_KDF_SALT = process.env.REPOSTITCH_SESSION_SALT || 'repostitch:session:v1';

/**
 * Hash an API key using Node's built-in scrypt KDF for indexed storage and verification.
 */
export function hashApiKey(apiKey) {
  return crypto.scryptSync(String(apiKey), API_KEY_KDF_SALT, 32).toString('hex');
}

let demoCiTokenHashCache = null;
function getDemoCiTokenHash() {
  if (!demoCiTokenHashCache) {
    demoCiTokenHashCache = hashApiKey('rsk_live_demo_ci_token');
  }
  return demoCiTokenHashCache;
}

/**
 * Hash an ephemeral session bearer token using Node's built-in scrypt KDF.
 */
export function hashToken(token) {
  return crypto
    .scryptSync(String(token), SESSION_TOKEN_KDF_SALT, 32, { N: 1024, r: 8, p: 1 })
    .toString('hex');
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

export function encodeCursor(seq) {
  return Buffer.from(JSON.stringify({ s: seq }), 'utf8').toString('base64url');
}

export function decodeCursor(cursor) {
  if (cursor === undefined || cursor === null || cursor === '') {
    return { seq: null, valid: true };
  }
  try {
    const raw = Buffer.from(String(cursor), 'base64url').toString('utf8');
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed === 'object' &&
      Number.isInteger(parsed.s) &&
      parsed.s > 0
    ) {
      return { seq: parsed.s, valid: true };
    }
    return { seq: null, valid: false };
  } catch {
    return { seq: null, valid: false };
  }
}

const nowIso = () => new Date().toISOString();
const daysAgo = (n) => new Date(Date.now() - n * 86_400_000).toISOString();

const AUDIT_RETENTION_LIMIT = 500;
const DEFAULT_PAGE_LIMIT = 50;
const MAX_PAGE_LIMIT = 200;

function clampLimit(limit) {
  const n = Number(limit);
  if (!Number.isFinite(n) || n <= 0) return DEFAULT_PAGE_LIMIT;
  return Math.min(MAX_PAGE_LIMIT, Math.max(1, Math.floor(n)));
}

function isUniqueConstraintError(err) {
  if (!err) return false;
  if (err.errcode === 2067 || err.errcode === 1555) return true;
  return /UNIQUE constraint failed/i.test(String(err.message || ''));
}

function safeJsonParse(raw, fallback) {
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function resolvePaths(options = {}) {
  const env = options.env || process.env;
  const configured =
    options.filePath ||
    env.REPOSTITCH_DATA_FILE ||
    path.resolve(process.cwd(), 'data', 'repostitch.db');

  let filePath = configured;
  let legacyJsonPath = options.legacyJsonPath ?? null;

  if (/\.json$/i.test(configured)) {
    if (!legacyJsonPath) {
      legacyJsonPath = configured;
    }
    if (/\.db\.json$/i.test(configured)) {
      filePath = configured.replace(/\.json$/i, '');
    } else {
      filePath = configured.replace(/\.json$/i, '.db');
    }
  } else if (!legacyJsonPath) {
    legacyJsonPath = `${configured}.json`;
  }

  return { filePath, legacyJsonPath };
}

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
    passwordHash: hashPasswordScrypt(password),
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
            passwordHash: hashPasswordScrypt('demo1234'),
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
            tokenHash: getDemoCiTokenHash(),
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

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  id TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  provider TEXT NOT NULL DEFAULT 'email',
  plan TEXT NOT NULL DEFAULT 'free',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_users_created_at ON users (created_at);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions (user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_created_at ON sessions (created_at);

CREATE TABLE IF NOT EXISTS org_settings (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  slug TEXT NOT NULL,
  plan TEXT NOT NULL,
  billing_cycle TEXT NOT NULL,
  seats INTEGER NOT NULL,
  region TEXT NOT NULL,
  created_at TEXT NOT NULL,
  sso_enabled INTEGER NOT NULL DEFAULT 0,
  sso_enforced INTEGER NOT NULL DEFAULT 0,
  sso_provider TEXT NOT NULL DEFAULT 'saml',
  sso_domain TEXT NOT NULL DEFAULT '',
  sso_metadata_url TEXT NOT NULL DEFAULT '',
  scim_enabled INTEGER NOT NULL DEFAULT 0,
  scim_endpoint TEXT NOT NULL DEFAULT '/api/v1/scim/v2'
);

CREATE TABLE IF NOT EXISTS members (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  id TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL,
  status TEXT NOT NULL,
  joined_at TEXT NOT NULL,
  last_active_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_members_joined_at ON members (joined_at);

CREATE TABLE IF NOT EXISTS projects (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  id TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL DEFAULT '',
  repos INTEGER NOT NULL DEFAULT 0,
  repo_slugs_json TEXT NOT NULL DEFAULT '[]',
  preset_id TEXT NOT NULL DEFAULT 'framer',
  status TEXT NOT NULL DEFAULT 'draft',
  hue INTEGER NOT NULL DEFAULT 258,
  updated_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_projects_created_at ON projects (created_at DESC, seq DESC);
CREATE INDEX IF NOT EXISTS idx_projects_updated_at ON projects (updated_at DESC);

CREATE TABLE IF NOT EXISTS builds (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  id TEXT NOT NULL UNIQUE,
  project_id TEXT NOT NULL,
  status TEXT NOT NULL,
  repos_json TEXT NOT NULL DEFAULT '[]',
  preset TEXT NOT NULL,
  preview_url TEXT NOT NULL,
  duration_ms INTEGER NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_builds_project_id ON builds (project_id);
CREATE INDEX IF NOT EXISTS idx_builds_created_at ON builds (created_at DESC);

CREATE TABLE IF NOT EXISTS api_keys (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  id TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  prefix TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  scopes_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL,
  last_used_at TEXT,
  revoked INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_api_keys_created_at ON api_keys (created_at DESC);

CREATE TABLE IF NOT EXISTS audit_entries (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  id TEXT NOT NULL UNIQUE,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  target TEXT NOT NULL,
  ip TEXT NOT NULL DEFAULT '127.0.0.1',
  severity TEXT NOT NULL DEFAULT 'info',
  at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_audit_at ON audit_entries (at DESC, seq DESC);
CREATE INDEX IF NOT EXISTS idx_audit_severity_seq ON audit_entries (severity, seq DESC);

CREATE TABLE IF NOT EXISTS contacts (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  id TEXT NOT NULL UNIQUE,
  reference TEXT NOT NULL,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  company TEXT NOT NULL DEFAULT '',
  team_size TEXT NOT NULL DEFAULT '1-10',
  intent TEXT NOT NULL DEFAULT 'default',
  message TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_contacts_created_at ON contacts (created_at DESC);

CREATE TABLE IF NOT EXISTS webhooks (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  id TEXT NOT NULL UNIQUE,
  url TEXT NOT NULL,
  events_json TEXT NOT NULL DEFAULT '[]',
  secret TEXT NOT NULL,
  dry_run INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  last_delivery_at TEXT,
  last_signature TEXT
);
CREATE INDEX IF NOT EXISTS idx_webhooks_created_at ON webhooks (created_at DESC);
`;

function mapUserRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    passwordHash: row.password_hash,
    provider: row.provider,
    plan: row.plan,
    createdAt: row.created_at,
  };
}

function mapOrgRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    plan: row.plan,
    billingCycle: row.billing_cycle,
    seats: row.seats,
    region: row.region,
    createdAt: row.created_at,
    sso: {
      enabled: Boolean(row.sso_enabled),
      enforced: Boolean(row.sso_enforced),
      provider: row.sso_provider,
      domain: row.sso_domain,
      metadataUrl: row.sso_metadata_url,
    },
    scim: {
      enabled: Boolean(row.scim_enabled),
      endpoint: row.scim_endpoint,
    },
  };
}

function mapMemberRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    status: row.status,
    joinedAt: row.joined_at,
    lastActiveAt: row.last_active_at,
  };
}

function mapProjectRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description,
    repos: row.repos,
    repoSlugs: safeJsonParse(row.repo_slugs_json, []),
    presetId: row.preset_id,
    status: row.status,
    hue: row.hue,
    updatedAt: row.updated_at,
    createdAt: row.created_at,
  };
}

function mapBuildRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    project_id: row.project_id,
    status: row.status,
    repos: safeJsonParse(row.repos_json, []),
    preset: row.preset,
    preview_url: row.preview_url,
    duration_ms: row.duration_ms,
    created_at: row.created_at,
  };
}

function mapApiKeyRow(row, includeHash = false) {
  if (!row) return null;
  const result = {
    id: row.id,
    name: row.name,
    prefix: row.prefix,
    scopes: safeJsonParse(row.scopes_json, []),
    createdAt: row.created_at,
    lastUsedAt: row.last_used_at ?? null,
    revoked: Boolean(row.revoked),
  };
  if (includeHash) {
    result.tokenHash = row.token_hash;
  }
  return result;
}

function mapAuditRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    actor: row.actor,
    action: row.action,
    target: row.target,
    ip: row.ip,
    severity: row.severity,
    at: row.at,
  };
}

function mapContactRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    reference: row.reference,
    name: row.name,
    email: row.email,
    company: row.company,
    teamSize: row.team_size,
    intent: row.intent,
    message: row.message,
    createdAt: row.created_at,
  };
}

function mapWebhookRow(row, includeSecret = false) {
  if (!row) return null;
  const result = {
    id: row.id,
    url: row.url,
    events: safeJsonParse(row.events_json, []),
    dryRun: Boolean(row.dry_run),
    createdAt: row.created_at,
    lastDeliveryAt: row.last_delivery_at ?? null,
    lastSignature: row.last_signature ?? null,
  };
  if (includeSecret) {
    result.secret = row.secret;
  }
  return result;
}

/**
 * Embedded SQLite WAL (or :memory:) database store with indexed repository methods.
 */
export class RepoStitchDb {
  #db;
  #txDepth = 0;
  #stmts;
  #apiKeyHashCache = new Map();
  #sessionHashCache = new Map();

  constructor(options = {}) {
    this.inMemory = Boolean(options.inMemory);
    this.seedOptions = {
      env: options.env,
      demoMode: options.demoMode,
    };
    this.migratedFromLegacyJson = false;
    this.legacyBackupPath = null;

    if (this.inMemory) {
      this.filePath = ':memory:';
      this.legacyJsonPath = null;
      this.#db = new DatabaseSync(':memory:');
      this.#db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
    } else {
      const { filePath, legacyJsonPath } = resolvePaths(options);
      this.filePath = filePath;
      this.legacyJsonPath = legacyJsonPath;
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      const syncMode = ['OFF', 'NORMAL', 'FULL', 'EXTRA'].includes(
        String(options.synchronous || '').toUpperCase()
      )
        ? String(options.synchronous).toUpperCase()
        : 'NORMAL';
      this.#db = new DatabaseSync(this.filePath);
      this.#db.exec(`
        PRAGMA journal_mode = WAL;
        PRAGMA synchronous = ${syncMode};
        PRAGMA busy_timeout = 5000;
        PRAGMA foreign_keys = ON;
        PRAGMA temp_store = MEMORY;
      `);
    }

    this.#db.exec(SCHEMA_SQL);
    this.#stmts = this.#prepareStatements();
    this.#initialize();
  }

  get storageBackend() {
    return this.inMemory ? 'sqlite-memory' : 'sqlite-wal';
  }

  getJournalMode() {
    const row = this.#db.prepare('PRAGMA journal_mode').get();
    return row ? String(Object.values(row)[0]).toLowerCase() : '';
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

  flush() {
    // SQLite WAL persists every transaction directly; no deferred buffer to flush.
  }

  close() {
    this.#apiKeyHashCache.clear();
    this.#sessionHashCache.clear();
    if (this.#db) {
      this.#db.close();
      this.#db = null;
    }
  }

  transaction(fn) {
    if (this.#txDepth > 0) {
      return fn();
    }
    this.#db.exec('BEGIN IMMEDIATE');
    this.#txDepth += 1;
    try {
      const result = fn();
      this.#db.exec('COMMIT');
      return result;
    } catch (err) {
      try {
        this.#db.exec('ROLLBACK');
      } catch {
        // Ignore rollback error if transaction already rolled back
      }
      throw err;
    } finally {
      this.#txDepth -= 1;
    }
  }

  #prepareStatements() {
    const db = this.#db;
    return {
      getMeta: db.prepare('SELECT value FROM meta WHERE key = ?'),
      setMeta: db.prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)'),

      // Counts
      countProjects: db.prepare('SELECT COUNT(*) AS count FROM projects'),
      countBuilds: db.prepare('SELECT COUNT(*) AS count FROM builds'),
      countMembers: db.prepare('SELECT COUNT(*) AS count FROM members'),
      countAudit: db.prepare('SELECT COUNT(*) AS count FROM audit_entries'),
      countUsers: db.prepare('SELECT COUNT(*) AS count FROM users'),
      countOwnerMembers: db.prepare("SELECT COUNT(*) AS count FROM members WHERE role = 'owner'"),

      // Users
      insertUser: db.prepare(
        `INSERT INTO users (id, name, email, password_hash, provider, plan, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ),
      getUserById: db.prepare('SELECT * FROM users WHERE id = ?'),
      getUserByEmail: db.prepare('SELECT * FROM users WHERE email = ?'),
      getPrimaryUser: db.prepare('SELECT * FROM users ORDER BY seq ASC LIMIT 1'),

      // Sessions
      insertSession: db.prepare(
        'INSERT OR REPLACE INTO sessions (token_hash, user_id, created_at) VALUES (?, ?, ?)'
      ),
      getSessionWithUser: db.prepare(
        `SELECT u.* FROM sessions s
         INNER JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = ?`
      ),
      deleteSession: db.prepare('DELETE FROM sessions WHERE token_hash = ?'),

      // Org
      upsertOrg: db.prepare(
        `INSERT OR REPLACE INTO org_settings (
          id, name, slug, plan, billing_cycle, seats, region, created_at,
          sso_enabled, sso_enforced, sso_provider, sso_domain, sso_metadata_url,
          scim_enabled, scim_endpoint
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ),
      getOrg: db.prepare('SELECT * FROM org_settings LIMIT 1'),
      updateOrgPlan: db.prepare('UPDATE org_settings SET plan = ?'),

      // Members
      insertMember: db.prepare(
        `INSERT INTO members (id, name, email, role, status, joined_at, last_active_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ),
      getMemberById: db.prepare('SELECT * FROM members WHERE id = ?'),
      getMemberByEmail: db.prepare('SELECT * FROM members WHERE email = ?'),
      updateMember: db.prepare('UPDATE members SET role = ?, status = ? WHERE id = ?'),
      activateInvitedMember: db.prepare(
        "UPDATE members SET name = ?, status = 'active', last_active_at = ? WHERE id = ?"
      ),
      touchMemberLastActive: db.prepare('UPDATE members SET last_active_at = ? WHERE id = ?'),
      deleteMember: db.prepare('DELETE FROM members WHERE id = ?'),
      listMembersFirst: db.prepare('SELECT * FROM members ORDER BY seq ASC LIMIT ?'),
      listMembersAfter: db.prepare('SELECT * FROM members WHERE seq > ? ORDER BY seq ASC LIMIT ?'),

      // Projects
      insertProject: db.prepare(
        `INSERT INTO projects (
          id, name, slug, description, repos, repo_slugs_json,
          preset_id, status, hue, updated_at, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ),
      getProjectById: db.prepare('SELECT * FROM projects WHERE id = ?'),
      getProjectBySlug: db.prepare('SELECT * FROM projects WHERE slug = ?'),
      updateProject: db.prepare(
        `UPDATE projects
         SET name = ?, description = ?, repos = ?, repo_slugs_json = ?,
             preset_id = ?, status = ?, updated_at = ?
         WHERE id = ?`
      ),
      deleteProject: db.prepare('DELETE FROM projects WHERE id = ?'),
      listProjectsFirst: db.prepare('SELECT * FROM projects ORDER BY seq DESC LIMIT ?'),
      listProjectsAfter: db.prepare('SELECT * FROM projects WHERE seq < ? ORDER BY seq DESC LIMIT ?'),

      // Builds
      insertBuild: db.prepare(
        `INSERT INTO builds (
          id, project_id, status, repos_json, preset, preview_url, duration_ms, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ),
      getBuildById: db.prepare('SELECT * FROM builds WHERE id = ?'),

      // API keys
      insertApiKey: db.prepare(
        `INSERT INTO api_keys (
          id, name, prefix, token_hash, scopes_json, created_at, last_used_at, revoked
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ),
      getApiKeyById: db.prepare('SELECT * FROM api_keys WHERE id = ?'),
      getActiveApiKeyByHash: db.prepare(
        'SELECT * FROM api_keys WHERE token_hash = ? AND revoked = 0'
      ),
      touchApiKeyLastUsed: db.prepare('UPDATE api_keys SET last_used_at = ? WHERE id = ?'),
      revokeApiKey: db.prepare('UPDATE api_keys SET revoked = 1 WHERE id = ?'),
      listApiKeysFirst: db.prepare('SELECT * FROM api_keys ORDER BY seq DESC LIMIT ?'),
      listApiKeysAfter: db.prepare('SELECT * FROM api_keys WHERE seq < ? ORDER BY seq DESC LIMIT ?'),

      // Audit
      insertAudit: db.prepare(
        `INSERT INTO audit_entries (id, actor, action, target, ip, severity, at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ),
      pruneAudit: db.prepare(
        `DELETE FROM audit_entries
         WHERE seq <= (
           SELECT seq FROM audit_entries
           ORDER BY seq DESC
           LIMIT 1 OFFSET ?
         )`
      ),
      listAuditFirst: db.prepare('SELECT * FROM audit_entries ORDER BY seq DESC LIMIT ?'),
      listAuditAfter: db.prepare(
        'SELECT * FROM audit_entries WHERE seq < ? ORDER BY seq DESC LIMIT ?'
      ),
      listAuditBySeverityFirst: db.prepare(
        'SELECT * FROM audit_entries WHERE severity = ? ORDER BY seq DESC LIMIT ?'
      ),
      listAuditBySeverityAfter: db.prepare(
        'SELECT * FROM audit_entries WHERE severity = ? AND seq < ? ORDER BY seq DESC LIMIT ?'
      ),

      // Contacts
      insertContact: db.prepare(
        `INSERT INTO contacts (
          id, reference, name, email, company, team_size, intent, message, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ),
      listContacts: db.prepare('SELECT * FROM contacts ORDER BY seq DESC'),

      // Webhooks
      insertWebhook: db.prepare(
        `INSERT INTO webhooks (
          id, url, events_json, secret, dry_run, created_at, last_delivery_at, last_signature
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ),
      listAllWebhooks: db.prepare('SELECT * FROM webhooks ORDER BY seq ASC'),
      listWebhooksFirst: db.prepare('SELECT * FROM webhooks ORDER BY seq ASC LIMIT ?'),
      listWebhooksAfter: db.prepare('SELECT * FROM webhooks WHERE seq > ? ORDER BY seq ASC LIMIT ?'),
      updateWebhookDelivery: db.prepare(
        'UPDATE webhooks SET last_delivery_at = ?, last_signature = ? WHERE id = ?'
      ),
    };
  }

  #initialize() {
    const env = this.seedOptions.env || process.env;
    if (this.#stmts.getMeta.get('initialized')?.value === '1') {
      this.#applyEnvAdminBootstrapIfNeeded(env);
      return;
    }

    let legacyParsed = null;
    if (!this.inMemory && this.legacyJsonPath && fs.existsSync(this.legacyJsonPath)) {
      try {
        const raw = fs.readFileSync(this.legacyJsonPath, 'utf8');
        const parsed = JSON.parse(raw);
        if (parsed && parsed.version === 1) {
          applyEnvAdminBootstrap(parsed, env);
          legacyParsed = parsed;
        }
      } catch {
        // Fall back to clean seed state if legacy JSON is unreadable/corrupted
      }
    }

    const didMigrate = this.transaction(() => {
      if (this.#stmts.getMeta.get('initialized')?.value === '1') {
        return false;
      }
      if (legacyParsed) {
        this.#importState(legacyParsed);
        this.#stmts.setMeta.run('schema_version', '1');
        this.#stmts.setMeta.run('initialized', '1');
        this.#stmts.setMeta.run('migrated_from_json_at', nowIso());
        return true;
      }
      this.#importState(createSeedState(this.seedOptions));
      this.#stmts.setMeta.run('schema_version', '1');
      this.#stmts.setMeta.run('initialized', '1');
      return false;
    });

    if (didMigrate && this.legacyJsonPath) {
      this.migratedFromLegacyJson = true;
      const backupPath = fs.existsSync(`${this.legacyJsonPath}.bak`)
        ? `${this.legacyJsonPath}.bak.${Date.now()}`
        : `${this.legacyJsonPath}.bak`;
      try {
        fs.renameSync(this.legacyJsonPath, backupPath);
        this.legacyBackupPath = backupPath;
      } catch (err) {
        if (err && err.code !== 'ENOENT') {
          throw err;
        }
      }
    }
  }

  #applyEnvAdminBootstrapIfNeeded(env) {
    const email = String(env?.REPOSTITCH_ADMIN_EMAIL || '').trim().toLowerCase();
    const password = String(env?.REPOSTITCH_ADMIN_PASSWORD || '');
    if (!EMAIL_REGEX.test(email) || password.length < 8) {
      return false;
    }
    return this.transaction(() => {
      const userCount = Number(this.#stmts.countUsers.get().count);
      const ownerCount = Number(this.#stmts.countOwnerMembers.get().count);
      if (userCount > 0 || ownerCount > 0) {
        return false;
      }
      const org = this.getOrg();
      const name =
        String(env?.REPOSTITCH_ADMIN_NAME || '').trim() || email.split('@')[0] || 'Workspace Owner';
      const createdAt = nowIso();
      this.#stmts.insertUser.run(
        uid('acct'),
        name,
        email,
        hashPasswordScrypt(password),
        'email',
        org?.plan || 'team',
        createdAt
      );
      this.#stmts.insertMember.run(
        uid('mem'),
        name,
        email,
        'owner',
        'active',
        createdAt,
        createdAt
      );
      return true;
    });
  }

  #importState(state) {
    const seedFallback = createSeedState(this.seedOptions);

    // Users
    const users = Array.isArray(state.users) ? state.users : [];
    const seenUserEmails = new Set();
    for (const u of users) {
      const email = String(u.email || '').trim().toLowerCase();
      if (!email || seenUserEmails.has(email)) continue;
      seenUserEmails.add(email);
      this.#stmts.insertUser.run(
        String(u.id || uid('acct')),
        String(u.name || ''),
        email,
        String(u.passwordHash || ''),
        String(u.provider || 'email'),
        String(u.plan || 'free'),
        String(u.createdAt || nowIso())
      );
    }

    // Sessions (hash raw tokens on import)
    if (state.sessions && typeof state.sessions === 'object') {
      for (const [token, sess] of Object.entries(state.sessions)) {
        if (!token || !sess || !sess.userId) continue;
        this.#stmts.insertSession.run(
          hashToken(token),
          String(sess.userId),
          String(sess.createdAt || nowIso())
        );
      }
    }

    // Org settings
    const org = state.org && typeof state.org === 'object' ? state.org : seedFallback.org;
    this.#stmts.upsertOrg.run(
      String(org.id || 'org_acme'),
      String(org.name || 'Acme Labs'),
      String(org.slug || 'acme-labs'),
      String(org.plan || 'team'),
      String(org.billingCycle || 'annual'),
      Number.isFinite(Number(org.seats)) ? Number(org.seats) : 25,
      String(org.region || process.env.REPOSTITCH_REGION || 'us-east-1'),
      String(org.createdAt || nowIso()),
      org.sso?.enabled ? 1 : 0,
      org.sso?.enforced ? 1 : 0,
      String(org.sso?.provider || 'saml'),
      String(org.sso?.domain || ''),
      String(org.sso?.metadataUrl || ''),
      org.scim?.enabled ? 1 : 0,
      String(org.scim?.endpoint || '/api/v1/scim/v2')
    );

    // Members (oldest first -> seq ASC)
    const members = Array.isArray(state.members) ? state.members : [];
    const seenMemberEmails = new Set();
    for (const m of members) {
      const email = String(m.email || '').trim().toLowerCase();
      if (!email || seenMemberEmails.has(email)) continue;
      seenMemberEmails.add(email);
      this.#stmts.insertMember.run(
        String(m.id || uid('mem')),
        String(m.name || ''),
        email,
        String(m.role || 'member'),
        String(m.status || 'active'),
        String(m.joinedAt || nowIso()),
        String(m.lastActiveAt || nowIso())
      );
    }

    // Projects (newest first -> insert in reverse so seq DESC matches original array order)
    const projects = Array.isArray(state.projects) ? [...state.projects].reverse() : [];
    const seenProjectSlugs = new Set();
    for (const p of projects) {
      const id = String(p.id || uid('proj'));
      let slug = String(p.slug || slugify(p.name || id));
      if (seenProjectSlugs.has(slug)) {
        slug = `${slug}-${id}`;
      }
      seenProjectSlugs.add(slug);
      const repoSlugs = Array.isArray(p.repoSlugs) ? p.repoSlugs.map(String) : [];
      this.#stmts.insertProject.run(
        id,
        String(p.name || 'Untitled Project'),
        slug,
        String(p.description || ''),
        Number.isFinite(Number(p.repos)) ? Number(p.repos) : repoSlugs.length,
        JSON.stringify(repoSlugs),
        String(p.presetId || 'framer'),
        String(p.status || 'draft'),
        Number.isFinite(Number(p.hue)) ? Number(p.hue) : 258,
        String(p.updatedAt || nowIso()),
        String(p.createdAt || nowIso())
      );
    }

    // Builds (newest first -> insert in reverse)
    const builds = Array.isArray(state.builds) ? [...state.builds].reverse() : [];
    for (const b of builds) {
      const repos = Array.isArray(b.repos) ? b.repos.map(String) : [];
      this.#stmts.insertBuild.run(
        String(b.id || uid('bld')),
        String(b.project_id || ''),
        String(b.status || 'ready'),
        JSON.stringify(repos),
        String(b.preset || 'framer'),
        String(b.preview_url || ''),
        Number.isFinite(Number(b.duration_ms)) ? Number(b.duration_ms) : 0,
        String(b.created_at || nowIso())
      );
    }

    // API keys (newest first -> insert in reverse)
    const apiKeys = Array.isArray(state.apiKeys) ? [...state.apiKeys].reverse() : [];
    for (const k of apiKeys) {
      const scopes = Array.isArray(k.scopes) ? k.scopes.map(String) : [];
      this.#stmts.insertApiKey.run(
        String(k.id || uid('key')),
        String(k.name || ''),
        String(k.prefix || ''),
        String(k.tokenHash || ''),
        JSON.stringify(scopes),
        String(k.createdAt || nowIso()),
        k.lastUsedAt ? String(k.lastUsedAt) : null,
        k.revoked ? 1 : 0
      );
    }

    // Audit entries (newest first -> slice to 500, insert in reverse so seq DESC preserves order)
    const audit = Array.isArray(state.audit)
      ? state.audit.slice(0, AUDIT_RETENTION_LIMIT).reverse()
      : [];
    for (const a of audit) {
      this.#stmts.insertAudit.run(
        String(a.id || uid('aud')),
        String(a.actor || 'system'),
        String(a.action || ''),
        String(a.target || ''),
        String(a.ip || '127.0.0.1'),
        String(a.severity || 'info'),
        String(a.at || nowIso())
      );
    }

    // Contacts (newest first -> insert in reverse)
    const contacts = Array.isArray(state.contacts) ? [...state.contacts].reverse() : [];
    for (const c of contacts) {
      this.#stmts.insertContact.run(
        String(c.id || uid('cnt')),
        String(c.reference || ''),
        String(c.name || ''),
        String(c.email || ''),
        String(c.company || ''),
        String(c.teamSize || '1-10'),
        String(c.intent || 'default'),
        String(c.message || ''),
        String(c.createdAt || nowIso())
      );
    }

    // Webhooks (oldest first -> seq ASC)
    const webhooks = Array.isArray(state.webhooks) ? state.webhooks : [];
    for (const w of webhooks) {
      const events = Array.isArray(w.events) ? w.events.map(String) : [];
      this.#stmts.insertWebhook.run(
        String(w.id || uid('wh')),
        String(w.url || ''),
        JSON.stringify(events),
        String(w.secret || ''),
        w.dryRun ? 1 : 0,
        String(w.createdAt || nowIso()),
        w.lastDeliveryAt ? String(w.lastDeliveryAt) : null,
        w.lastSignature ? String(w.lastSignature) : null
      );
    }
  }

  // ── Health / Counts ────────────────────────────────────────────────────────

  getCounts() {
    return {
      projects: Number(this.#stmts.countProjects.get().count),
      builds: Number(this.#stmts.countBuilds.get().count),
      members: Number(this.#stmts.countMembers.get().count),
      audit: Number(this.#stmts.countAudit.get().count),
    };
  }

  // ── Users & Sessions ───────────────────────────────────────────────────────

  getUserById(id) {
    return mapUserRow(this.#stmts.getUserById.get(id));
  }

  getUserByEmail(email) {
    return mapUserRow(this.#stmts.getUserByEmail.get(String(email || '').trim().toLowerCase()));
  }

  getPrimaryUser() {
    return mapUserRow(this.#stmts.getPrimaryUser.get());
  }

  getSessionWithUser(rawToken) {
    if (!rawToken) return null;
    const tokenStr = String(rawToken);
    let tokenHash = this.#sessionHashCache.get(tokenStr);
    const wasCached = Boolean(tokenHash);
    if (!tokenHash) {
      tokenHash = hashToken(tokenStr);
    }
    const row = this.#stmts.getSessionWithUser.get(tokenHash);
    if (!row) {
      if (wasCached) this.#sessionHashCache.delete(tokenStr);
      return null;
    }
    if (!wasCached) {
      if (this.#sessionHashCache.size >= 512) {
        const oldestKey = this.#sessionHashCache.keys().next().value;
        this.#sessionHashCache.delete(oldestKey);
      }
      this.#sessionHashCache.set(tokenStr, tokenHash);
    }
    return mapUserRow(row);
  }

  deleteSession(rawToken) {
    if (!rawToken) return;
    const tokenStr = String(rawToken);
    const tokenHash = this.#sessionHashCache.get(tokenStr) || hashToken(tokenStr);
    this.#sessionHashCache.delete(tokenStr);
    this.#stmts.deleteSession.run(tokenHash);
  }

  signupUser({ name, email, passwordHash, ip = '127.0.0.1' }) {
    const normalizedEmail = String(email).trim().toLowerCase();
    const createdAt = nowIso();
    const token = `rs_sess_${crypto.randomBytes(24).toString('hex')}`;

    try {
      return this.transaction(() => {
        if (this.#stmts.getUserByEmail.get(normalizedEmail)) {
          return { conflict: true, inviteRequired: false, token: null, user: null };
        }

        const isBootstrap =
          Number(this.#stmts.countUsers.get().count) === 0 &&
          Number(this.#stmts.countOwnerMembers.get().count) === 0;
        const invitation = isBootstrap
          ? null
          : mapMemberRow(this.#stmts.getMemberByEmail.get(normalizedEmail));

        if (!isBootstrap && (!invitation || invitation.status !== 'invited')) {
          return { conflict: false, inviteRequired: true, token: null, user: null };
        }

        const org = this.getOrg();
        const user = {
          id: uid('acct'),
          name,
          email: normalizedEmail,
          passwordHash,
          provider: 'email',
          plan: org?.plan || 'team',
          createdAt,
        };

        this.#stmts.insertUser.run(
          user.id,
          user.name,
          user.email,
          user.passwordHash,
          user.provider,
          user.plan,
          user.createdAt
        );

        if (isBootstrap) {
          this.#stmts.insertMember.run(
            uid('mem'),
            name,
            normalizedEmail,
            'owner',
            'active',
            createdAt,
            createdAt
          );
        } else if (invitation) {
          this.#stmts.activateInvitedMember.run(name || invitation.name, createdAt, invitation.id);
        }

        this.#stmts.insertSession.run(hashToken(token), user.id, createdAt);
        this.appendAudit({
          actor: normalizedEmail,
          action: isBootstrap ? 'owner.bootstrapped' : 'user.signed_up',
          target: normalizedEmail,
          ip,
          severity: 'info',
        });
        return { conflict: false, inviteRequired: false, token, user };
      });
    } catch (err) {
      if (isUniqueConstraintError(err)) {
        return { conflict: true, inviteRequired: false, token: null, user: null };
      }
      throw err;
    }
  }

  loginSession({ user, memberId = null, ip = '127.0.0.1' }) {
    const token = `rs_sess_${crypto.randomBytes(24).toString('hex')}`;
    const createdAt = nowIso();
    this.transaction(() => {
      this.#stmts.insertSession.run(hashToken(token), user.id, createdAt);
      if (memberId) {
        this.#stmts.touchMemberLastActive.run(createdAt, memberId);
      }
      this.appendAudit({
        actor: user.email,
        action: 'user.signed_in',
        target: user.email,
        ip,
        severity: 'info',
      });
    });
    return token;
  }

  // ── Organization ───────────────────────────────────────────────────────────

  getOrg() {
    return mapOrgRow(this.#stmts.getOrg.get());
  }

  updateOrg(patch, { actor = 'system', ip = '127.0.0.1' } = {}) {
    return this.transaction(() => {
      const current = this.getOrg();
      const next = {
        ...current,
        ...(patch.name ? { name: String(patch.name) } : {}),
        ...(patch.slug ? { slug: slugify(patch.slug) } : {}),
        ...(patch.region ? { region: String(patch.region) } : {}),
        ...(patch.plan ? { plan: patch.plan } : {}),
        ...(patch.billingCycle ? { billingCycle: patch.billingCycle } : {}),
      };
      this.#stmts.upsertOrg.run(
        next.id,
        next.name,
        next.slug,
        next.plan,
        next.billingCycle,
        next.seats,
        next.region,
        next.createdAt,
        next.sso.enabled ? 1 : 0,
        next.sso.enforced ? 1 : 0,
        next.sso.provider,
        next.sso.domain,
        next.sso.metadataUrl,
        next.scim.enabled ? 1 : 0,
        next.scim.endpoint
      );
      this.appendAudit({
        actor,
        action: 'org.updated',
        target: next.slug,
        ip,
        severity: 'info',
      });
      return next;
    });
  }

  // ── Members ────────────────────────────────────────────────────────────────

  listMembers({ limit = DEFAULT_PAGE_LIMIT, cursor = null } = {}) {
    const pageLimit = clampLimit(limit);
    const { seq, valid } = decodeCursor(cursor);
    if (!valid) return { invalidCursor: true, data: [], next_cursor: null };

    const rows =
      seq !== null
        ? this.#stmts.listMembersAfter.all(seq, pageLimit + 1)
        : this.#stmts.listMembersFirst.all(pageLimit + 1);

    const hasMore = rows.length > pageLimit;
    const pageRows = hasMore ? rows.slice(0, pageLimit) : rows;
    const next_cursor = hasMore ? encodeCursor(pageRows[pageRows.length - 1].seq) : null;
    return { invalidCursor: false, data: pageRows.map(mapMemberRow), next_cursor };
  }

  getMemberById(id) {
    return mapMemberRow(this.#stmts.getMemberById.get(id));
  }

  getMemberByEmail(email) {
    return mapMemberRow(
      this.#stmts.getMemberByEmail.get(String(email || '').trim().toLowerCase())
    );
  }

  createMember({ name, email, role = 'member', status = 'invited' }, { actor = 'system', ip = '127.0.0.1' } = {}) {
    const normalizedEmail = String(email).trim().toLowerCase();
    const now = nowIso();
    const member = {
      id: uid('mem'),
      name,
      email: normalizedEmail,
      role,
      status,
      joinedAt: now,
      lastActiveAt: now,
    };

    try {
      return this.transaction(() => {
        this.#stmts.insertMember.run(
          member.id,
          member.name,
          member.email,
          member.role,
          member.status,
          member.joinedAt,
          member.lastActiveAt
        );
        this.appendAudit({
          actor,
          action: 'member.invited',
          target: normalizedEmail,
          ip,
          severity: 'info',
        });
        return { conflict: false, member };
      });
    } catch (err) {
      if (isUniqueConstraintError(err)) {
        return { conflict: true, member: null };
      }
      throw err;
    }
  }

  updateMember(id, { role, status } = {}) {
    return this.transaction(() => {
      const existing = this.getMemberById(id);
      if (!existing) return null;
      const next = {
        ...existing,
        ...(role ? { role } : {}),
        ...(status ? { status } : {}),
      };
      this.#stmts.updateMember.run(next.role, next.status, id);
      return next;
    });
  }

  deleteMember(id, { actor = 'system', ip = '127.0.0.1' } = {}) {
    return this.transaction(() => {
      const existing = this.getMemberById(id);
      if (!existing) return null;
      this.#stmts.deleteMember.run(id);
      this.appendAudit({
        actor,
        action: 'member.removed',
        target: existing.email,
        ip,
        severity: 'warning',
      });
      return existing;
    });
  }

  // ── Projects ───────────────────────────────────────────────────────────────

  listProjects({ limit = DEFAULT_PAGE_LIMIT, cursor = null } = {}) {
    const pageLimit = clampLimit(limit);
    const { seq, valid } = decodeCursor(cursor);
    if (!valid) return { invalidCursor: true, data: [], next_cursor: null };

    const rows =
      seq !== null
        ? this.#stmts.listProjectsAfter.all(seq, pageLimit + 1)
        : this.#stmts.listProjectsFirst.all(pageLimit + 1);

    const hasMore = rows.length > pageLimit;
    const pageRows = hasMore ? rows.slice(0, pageLimit) : rows;
    const next_cursor = hasMore ? encodeCursor(pageRows[pageRows.length - 1].seq) : null;
    return { invalidCursor: false, data: pageRows.map(mapProjectRow), next_cursor };
  }

  getProjectById(id) {
    return mapProjectRow(this.#stmts.getProjectById.get(id));
  }

  getProjectBySlug(slug) {
    return mapProjectRow(this.#stmts.getProjectBySlug.get(slug));
  }

  getProjectByIdOrSlug(idOrSlug) {
    const byId = this.#stmts.getProjectById.get(idOrSlug);
    if (byId) return mapProjectRow(byId);
    return mapProjectRow(this.#stmts.getProjectBySlug.get(idOrSlug));
  }

  createProject(
    { name, slug, description = '', repoSlugs = [], presetId = 'framer', status = 'draft', hue },
    { actor = 'system', ip = '127.0.0.1' } = {}
  ) {
    const now = nowIso();
    const project = {
      id: uid('proj'),
      name,
      slug: slug || slugify(name),
      description,
      repos: repoSlugs.length,
      repoSlugs,
      presetId,
      status,
      hue: Number.isFinite(Number(hue)) ? Number(hue) : Math.floor(Math.random() * 360),
      updatedAt: now,
      createdAt: now,
    };

    try {
      return this.transaction(() => {
        this.#stmts.insertProject.run(
          project.id,
          project.name,
          project.slug,
          project.description,
          project.repos,
          JSON.stringify(project.repoSlugs),
          project.presetId,
          project.status,
          project.hue,
          project.updatedAt,
          project.createdAt
        );
        this.appendAudit({
          actor,
          action: 'project.created',
          target: project.slug,
          ip,
          severity: 'info',
        });
        return { conflict: false, project };
      });
    } catch (err) {
      if (isUniqueConstraintError(err)) {
        return { conflict: true, project: null };
      }
      throw err;
    }
  }

  updateProject(idOrSlug, patch = {}) {
    return this.transaction(() => {
      const existing = this.getProjectByIdOrSlug(idOrSlug);
      if (!existing) return null;
      const nextSlugs = Array.isArray(patch.repoSlugs)
        ? patch.repoSlugs.map(String)
        : existing.repoSlugs;
      const next = {
        ...existing,
        ...(patch.name ? { name: String(patch.name).trim() } : {}),
        ...(patch.description !== undefined
          ? { description: String(patch.description).trim() }
          : {}),
        ...(patch.status ? { status: patch.status } : {}),
        ...(patch.presetId ? { presetId: patch.presetId } : {}),
        repoSlugs: nextSlugs,
        repos: nextSlugs ? nextSlugs.length : existing.repos,
        updatedAt: nowIso(),
      };
      this.#stmts.updateProject.run(
        next.name,
        next.description,
        next.repos,
        JSON.stringify(next.repoSlugs),
        next.presetId,
        next.status,
        next.updatedAt,
        existing.id
      );
      return next;
    });
  }

  deleteProject(idOrSlug, { actor = 'system', ip = '127.0.0.1' } = {}) {
    return this.transaction(() => {
      const existing = this.getProjectByIdOrSlug(idOrSlug);
      if (!existing) return null;
      this.#stmts.deleteProject.run(existing.id);
      this.appendAudit({
        actor,
        action: 'project.deleted',
        target: existing.slug,
        ip,
        severity: 'warning',
      });
      return existing;
    });
  }

  // ── Builds ─────────────────────────────────────────────────────────────────

  createStitchBuild(projectIdOrSlug, { repos, preset } = {}, { actor = 'system', ip = '127.0.0.1' } = {}) {
    return this.transaction(() => {
      const project = this.getProjectByIdOrSlug(projectIdOrSlug);
      if (!project) return null;

      const resolvedRepos =
        Array.isArray(repos) && repos.length > 0
          ? repos.map(String)
          : project.repoSlugs.length > 0
            ? project.repoSlugs
            : ['shadcn/ui'];
      const resolvedPreset = String(preset || project.presetId || 'framer');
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

      this.#stmts.insertBuild.run(
        build.id,
        build.project_id,
        build.status,
        JSON.stringify(build.repos),
        build.preset,
        build.preview_url,
        build.duration_ms,
        build.created_at
      );

      this.#stmts.updateProject.run(
        project.name,
        project.description,
        resolvedRepos.length,
        JSON.stringify(resolvedRepos),
        resolvedPreset,
        'live',
        now,
        project.id
      );

      this.appendAudit({
        actor,
        action: 'stitch.completed',
        target: project.slug,
        ip,
        severity: 'info',
      });

      return { build, project };
    });
  }

  getBuildById(id) {
    return mapBuildRow(this.#stmts.getBuildById.get(id));
  }

  // ── API Keys ───────────────────────────────────────────────────────────────

  listApiKeys({ limit = DEFAULT_PAGE_LIMIT, cursor = null } = {}) {
    const pageLimit = clampLimit(limit);
    const { seq, valid } = decodeCursor(cursor);
    if (!valid) return { invalidCursor: true, data: [], next_cursor: null };

    const rows =
      seq !== null
        ? this.#stmts.listApiKeysAfter.all(seq, pageLimit + 1)
        : this.#stmts.listApiKeysFirst.all(pageLimit + 1);

    const hasMore = rows.length > pageLimit;
    const pageRows = hasMore ? rows.slice(0, pageLimit) : rows;
    const next_cursor = hasMore ? encodeCursor(pageRows[pageRows.length - 1].seq) : null;
    return {
      invalidCursor: false,
      data: pageRows.map((row) => mapApiKeyRow(row, false)),
      next_cursor,
    };
  }

  authenticateApiKey(rawToken) {
    if (!rawToken) return null;
    const tokenStr = String(rawToken);
    let tokenHash = this.#apiKeyHashCache.get(tokenStr);
    const wasCached = Boolean(tokenHash);
    if (!tokenHash) {
      tokenHash = hashApiKey(tokenStr);
    }
    const row = this.#stmts.getActiveApiKeyByHash.get(tokenHash);
    if (!row) {
      if (wasCached) this.#apiKeyHashCache.delete(tokenStr);
      return null;
    }
    if (!wasCached) {
      if (this.#apiKeyHashCache.size >= 256) {
        const oldestKey = this.#apiKeyHashCache.keys().next().value;
        this.#apiKeyHashCache.delete(oldestKey);
      }
      this.#apiKeyHashCache.set(tokenStr, tokenHash);
    }
    const lastUsedAt = nowIso();
    this.#stmts.touchApiKeyLastUsed.run(lastUsedAt, row.id);
    const apiKey = mapApiKeyRow({ ...row, last_used_at: lastUsedAt }, false);
    const primaryUser = this.getPrimaryUser();
    return { apiKey, primaryUser };
  }

  createApiKey(
    { name, prefix, tokenHash, scopes },
    { actor = 'system', ip = '127.0.0.1' } = {}
  ) {
    const record = {
      id: uid('key'),
      name,
      prefix,
      scopes,
      createdAt: nowIso(),
      lastUsedAt: null,
      revoked: false,
    };
    this.transaction(() => {
      this.#stmts.insertApiKey.run(
        record.id,
        record.name,
        record.prefix,
        tokenHash,
        JSON.stringify(record.scopes),
        record.createdAt,
        null,
        0
      );
      this.appendAudit({
        actor,
        action: 'apikey.created',
        target: name,
        ip,
        severity: 'info',
      });
    });
    return record;
  }

  revokeApiKey(id, { actor = 'system', ip = '127.0.0.1' } = {}) {
    return this.transaction(() => {
      const row = this.#stmts.getApiKeyById.get(id);
      if (!row) return null;
      this.#stmts.revokeApiKey.run(id);
      this.appendAudit({
        actor,
        action: 'apikey.revoked',
        target: row.name,
        ip,
        severity: 'warning',
      });
      return mapApiKeyRow({ ...row, revoked: 1 }, false);
    });
  }

  // ── Audit ──────────────────────────────────────────────────────────────────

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
    this.transaction(() => {
      this.#stmts.insertAudit.run(
        entry.id,
        entry.actor,
        entry.action,
        entry.target,
        entry.ip,
        entry.severity,
        entry.at
      );
      this.#stmts.pruneAudit.run(AUDIT_RETENTION_LIMIT);
    });
    return entry;
  }

  listAudit({ severity = null, limit = DEFAULT_PAGE_LIMIT, cursor = null } = {}) {
    const pageLimit = clampLimit(limit);
    const { seq, valid } = decodeCursor(cursor);
    if (!valid) return { invalidCursor: true, data: [], next_cursor: null };

    let rows;
    if (severity) {
      rows =
        seq !== null
          ? this.#stmts.listAuditBySeverityAfter.all(severity, seq, pageLimit + 1)
          : this.#stmts.listAuditBySeverityFirst.all(severity, pageLimit + 1);
    } else {
      rows =
        seq !== null
          ? this.#stmts.listAuditAfter.all(seq, pageLimit + 1)
          : this.#stmts.listAuditFirst.all(pageLimit + 1);
    }

    const hasMore = rows.length > pageLimit;
    const pageRows = hasMore ? rows.slice(0, pageLimit) : rows;
    const next_cursor = hasMore ? encodeCursor(pageRows[pageRows.length - 1].seq) : null;
    return { invalidCursor: false, data: pageRows.map(mapAuditRow), next_cursor };
  }

  // ── Contacts ───────────────────────────────────────────────────────────────

  createContact(
    { reference, name, email, company = '', teamSize = '1-10', intent = 'default', message },
    { ip = '127.0.0.1' } = {}
  ) {
    const contact = {
      id: uid('cnt'),
      reference,
      name,
      email,
      company,
      teamSize,
      intent,
      message,
      createdAt: nowIso(),
    };
    this.transaction(() => {
      this.#stmts.insertContact.run(
        contact.id,
        contact.reference,
        contact.name,
        contact.email,
        contact.company,
        contact.teamSize,
        contact.intent,
        contact.message,
        contact.createdAt
      );
      this.appendAudit({
        actor: email,
        action: 'contact.submitted',
        target: reference,
        ip,
        severity: 'info',
      });
    });
    return contact;
  }

  listContacts() {
    return this.#stmts.listContacts.all().map(mapContactRow);
  }

  // ── Webhooks ───────────────────────────────────────────────────────────────

  listWebhooks({ limit = DEFAULT_PAGE_LIMIT, cursor = null, includeSecret = false } = {}) {
    const pageLimit = clampLimit(limit);
    const { seq, valid } = decodeCursor(cursor);
    if (!valid) return { invalidCursor: true, data: [], next_cursor: null };

    const rows =
      seq !== null
        ? this.#stmts.listWebhooksAfter.all(seq, pageLimit + 1)
        : this.#stmts.listWebhooksFirst.all(pageLimit + 1);

    const hasMore = rows.length > pageLimit;
    const pageRows = hasMore ? rows.slice(0, pageLimit) : rows;
    const next_cursor = hasMore ? encodeCursor(pageRows[pageRows.length - 1].seq) : null;
    return {
      invalidCursor: false,
      data: pageRows.map((row) => mapWebhookRow(row, includeSecret)),
      next_cursor,
    };
  }

  listWebhooksForEvent(eventType) {
    const rows = this.#stmts.listAllWebhooks.all();
    const matched = [];
    for (const row of rows) {
      const hook = mapWebhookRow(row, true);
      if (hook.events.includes(eventType)) {
        matched.push(hook);
      }
    }
    return matched;
  }

  insertWebhook({ id, url, events, secret, dryRun = false, createdAt, lastDeliveryAt = null, lastSignature = null }) {
    const hook = {
      id: id || uid('wh'),
      url,
      events,
      secret,
      dryRun: Boolean(dryRun),
      createdAt: createdAt || nowIso(),
      lastDeliveryAt,
      lastSignature,
    };
    this.#stmts.insertWebhook.run(
      hook.id,
      hook.url,
      JSON.stringify(hook.events),
      hook.secret,
      hook.dryRun ? 1 : 0,
      hook.createdAt,
      hook.lastDeliveryAt,
      hook.lastSignature
    );
    return hook;
  }

  createWebhook(
    { url, events, secret, dryRun = false },
    { actor = 'system', ip = '127.0.0.1' } = {}
  ) {
    return this.transaction(() => {
      const hook = this.insertWebhook({ url, events, secret, dryRun });
      this.appendAudit({
        actor,
        action: 'webhook.created',
        target: url,
        ip,
        severity: 'warning',
      });
      return hook;
    });
  }

  recordWebhookDelivery(id, { lastDeliveryAt, lastSignature }) {
    this.#stmts.updateWebhookDelivery.run(lastDeliveryAt, lastSignature, id);
  }
}
