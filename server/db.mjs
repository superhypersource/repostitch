import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { promisify } from 'node:util';

const scryptAsync = promisify(crypto.scrypt);

// Precomputed scrypt hash for the default seeded demo account ("demo1234").
const DEMO_PASSWORD_HASH =
  'a1b2c3d4e5f60718293a4b5c6d7e8f90:1fdcdf88d81885b426406b133f9994fe3b73d6e13842deee2cedb1cb2469844aeb1f67ba4104f659f451eb3b69b7f255c6c416a57e07b8e900c057bc40ad58d0';

// Precomputed scrypt hash for the default seeded demo API key ("rsk_live_demo_ci_token").
const DEMO_API_KEY_HASH =
  'f0e1d2c3b4a5968778695a4b3c2d1e0f:e20732511a13e0ef9e3c72e0bd48420d4bc79ac3d42a1a000587a3b3759738125f39e22a8c0cd2e7234eaa8dcc034db885023ed06ec49eeeb8fba48f7fbeeb09';

const AUDIT_RETENTION_LIMIT = 500;

/**
 * Hash a password asynchronously with Node's built-in scrypt KDF and a random 16-byte salt.
 */
export async function hashPasswordScrypt(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = await scryptAsync(password, salt, 64);
  return `${salt}:${Buffer.from(derived).toString('hex')}`;
}

/**
 * Asynchronous constant-time verification of a password against a stored scrypt hash.
 */
export async function verifyPasswordScrypt(password, storedHash) {
  const [salt, keyHex] = String(storedHash || '').split(':');
  if (!salt || !keyHex) return false;
  const expected = Buffer.from(keyHex, 'hex');
  const actual = Buffer.from(await scryptAsync(password, salt, 64));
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

function hashBootstrapPasswordSync(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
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
    passwordHash: hashBootstrapPasswordSync(password),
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
            passwordHash: DEMO_PASSWORD_HASH,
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
            prefix: 'rsk_live_demo_…',
            tokenHash: DEMO_API_KEY_HASH,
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

const DEFAULT_KEY_FLUSH_MS = 60_000;

function resolveFlushIntervalMs(optionValue, env = process.env) {
  const candidate = optionValue ?? env.REPOSTITCH_KEY_FLUSH_MS;
  if (candidate !== undefined && candidate !== null && candidate !== '') {
    const parsed = Number(candidate);
    if (Number.isFinite(parsed) && parsed > 0) {
      return Math.floor(parsed);
    }
  }
  return DEFAULT_KEY_FLUSH_MS;
}

function safeJsonParse(raw, fallback) {
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function resolveStoragePaths(filePathOption, legacyJsonPathOption, env = process.env) {
  const rawPath =
    filePathOption ||
    env.REPOSTITCH_DATA_FILE ||
    path.resolve(process.cwd(), 'data', 'repostitch.sqlite');

  if (rawPath.toLowerCase().endsWith('.json')) {
    return {
      sqlitePath: rawPath.replace(/\.json$/i, '.sqlite'),
      legacyJsonPath: legacyJsonPathOption || rawPath,
    };
  }

  let legacyJsonPath = legacyJsonPathOption || null;
  if (!legacyJsonPath) {
    const candidates = [
      rawPath.replace(/\.(sqlite3?|db)$/i, '.json'),
      path.join(path.dirname(rawPath), 'repostitch.db.json'),
    ];
    for (const candidate of candidates) {
      if (candidate !== rawPath && fs.existsSync(candidate)) {
        legacyJsonPath = candidate;
        break;
      }
    }
    if (!legacyJsonPath) {
      legacyJsonPath = path.join(path.dirname(rawPath), 'repostitch.db.json');
    }
  }

  return { sqlitePath: rawPath, legacyJsonPath };
}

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

function mapSessionRow(row) {
  if (!row) return null;
  return {
    token: row.token,
    userId: row.user_id,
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
    sso: safeJsonParse(row.sso_json, {
      enabled: false,
      enforced: false,
      provider: 'saml',
      domain: '',
      metadataUrl: '',
    }),
    scim: safeJsonParse(row.scim_json, {
      enabled: false,
      endpoint: '/api/v1/scim/v2',
    }),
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

function mapApiKeyRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    prefix: row.prefix,
    tokenHash: row.token_hash,
    scopes: safeJsonParse(row.scopes_json, []),
    createdAt: row.created_at,
    lastUsedAt: row.last_used_at ?? null,
    revoked: Boolean(row.revoked),
  };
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

function mapWebhookRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    url: row.url,
    events: safeJsonParse(row.events_json, []),
    secret: row.secret,
    dryRun: Boolean(row.dry_run),
    createdAt: row.created_at,
    lastDeliveryAt: row.last_delivery_at ?? null,
    lastSignature: row.last_signature ?? null,
  };
}

/**
 * Embedded SQLite (WAL mode) database store with :memory: mode and automatic
 * one-time migration from legacy version 1 JSON files.
 */
export class RepoStitchDb {
  #txDepth = 0;
  #apiKeyLastTouchMs = new Map();
  #pendingApiKeyTouches = new Map();
  #stmts = {};

  constructor(options = {}) {
    this.inMemory = Boolean(options.inMemory);
    this.seedOptions = {
      env: options.env,
      demoMode: options.demoMode,
    };
    const env = options.env || process.env;
    this.flushIntervalMs = resolveFlushIntervalMs(options.flushIntervalMs, env);
    this.apiKeyTouchIntervalMs =
      typeof options.apiKeyTouchIntervalMs === 'number'
        ? options.apiKeyTouchIntervalMs
        : this.flushIntervalMs;
    this.dirty = false;
    this._flushTimer = null;

    if (this.inMemory) {
      this.filePath = ':memory:';
      this.legacyJsonPath = null;
      this.storageMode = 'memory';
      this.db = new DatabaseSync(':memory:');
    } else {
      const { sqlitePath, legacyJsonPath } = resolveStoragePaths(
        options.filePath,
        options.legacyJsonPath,
        env
      );
      fs.mkdirSync(path.dirname(sqlitePath), { recursive: true });
      this.filePath = sqlitePath;
      this.legacyJsonPath = legacyJsonPath;
      this.storageMode = 'sqlite';
      this.db = new DatabaseSync(sqlitePath);
    }

    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA synchronous = NORMAL;');
    this.db.exec('PRAGMA busy_timeout = 5000;');

    this.#initSchema();
    this.#prepareStatements();
    this.#initData();
  }

  #initSchema() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        provider TEXT NOT NULL DEFAULT 'email',
        plan TEXT NOT NULL DEFAULT 'free',
        created_at TEXT NOT NULL
      );
      CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email ON users(email);

      CREATE TABLE IF NOT EXISTS sessions (
        token TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);

      CREATE TABLE IF NOT EXISTS org (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        slug TEXT NOT NULL,
        plan TEXT NOT NULL,
        billing_cycle TEXT NOT NULL,
        seats INTEGER NOT NULL,
        region TEXT NOT NULL,
        created_at TEXT NOT NULL,
        sso_json TEXT NOT NULL,
        scim_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS members (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        role TEXT NOT NULL,
        status TEXT NOT NULL,
        joined_at TEXT NOT NULL,
        last_active_at TEXT NOT NULL
      );
      CREATE UNIQUE INDEX IF NOT EXISTS idx_members_email ON members(email);

      CREATE TABLE IF NOT EXISTS projects (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        slug TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        repos INTEGER NOT NULL DEFAULT 0,
        repo_slugs_json TEXT NOT NULL DEFAULT '[]',
        preset_id TEXT NOT NULL DEFAULT 'framer',
        status TEXT NOT NULL DEFAULT 'draft',
        hue INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL,
        created_at TEXT NOT NULL,
        sort_order INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS idx_projects_slug ON projects(slug);
      CREATE INDEX IF NOT EXISTS idx_projects_sort_order ON projects(sort_order DESC);

      CREATE TABLE IF NOT EXISTS builds (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        status TEXT NOT NULL,
        repos_json TEXT NOT NULL,
        preset TEXT NOT NULL,
        preview_url TEXT NOT NULL,
        duration_ms INTEGER NOT NULL,
        created_at TEXT NOT NULL,
        sort_order INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS idx_builds_project_id ON builds(project_id);

      CREATE TABLE IF NOT EXISTS api_keys (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        prefix TEXT NOT NULL,
        token_hash TEXT NOT NULL,
        scopes_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        last_used_at TEXT,
        revoked INTEGER NOT NULL DEFAULT 0,
        sort_order INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS idx_api_keys_token_hash ON api_keys(token_hash);
      CREATE INDEX IF NOT EXISTS idx_api_keys_prefix ON api_keys(prefix);

      CREATE TABLE IF NOT EXISTS audit (
        seq INTEGER PRIMARY KEY AUTOINCREMENT,
        id TEXT NOT NULL UNIQUE,
        actor TEXT NOT NULL,
        action TEXT NOT NULL,
        target TEXT NOT NULL,
        ip TEXT NOT NULL,
        severity TEXT NOT NULL,
        at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_audit_at ON audit(at DESC);
      CREATE INDEX IF NOT EXISTS idx_audit_severity_seq ON audit(severity, seq DESC);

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

      CREATE TABLE IF NOT EXISTS webhooks (
        seq INTEGER PRIMARY KEY AUTOINCREMENT,
        id TEXT NOT NULL UNIQUE,
        url TEXT NOT NULL,
        events_json TEXT NOT NULL,
        secret TEXT NOT NULL,
        dry_run INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        last_delivery_at TEXT,
        last_signature TEXT
      );
    `);
  }

  #prepareStatements() {
    this.#stmts = {
      countUsers: this.db.prepare('SELECT COUNT(*) AS cnt FROM users'),
      hasOwnerMember: this.db.prepare("SELECT 1 AS ok FROM members WHERE role = 'owner' LIMIT 1"),
      countProjects: this.db.prepare('SELECT COUNT(*) AS cnt FROM projects'),
      countBuilds: this.db.prepare('SELECT COUNT(*) AS cnt FROM builds'),
      countMembers: this.db.prepare('SELECT COUNT(*) AS cnt FROM members'),
      countAudit: this.db.prepare('SELECT COUNT(*) AS cnt FROM audit'),

      findUserByEmail: this.db.prepare('SELECT * FROM users WHERE LOWER(email) = LOWER(?)'),
      findUserById: this.db.prepare('SELECT * FROM users WHERE id = ?'),
      getPrimaryUser: this.db.prepare('SELECT * FROM users ORDER BY rowid ASC LIMIT 1'),
      insertUser: this.db.prepare(`
        INSERT OR REPLACE INTO users (id, name, email, password_hash, provider, plan, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `),

      getSession: this.db.prepare('SELECT * FROM sessions WHERE token = ?'),
      insertSession: this.db.prepare(`
        INSERT OR REPLACE INTO sessions (token, user_id, created_at)
        VALUES (?, ?, ?)
      `),
      deleteSession: this.db.prepare('DELETE FROM sessions WHERE token = ?'),

      getOrg: this.db.prepare('SELECT * FROM org ORDER BY rowid ASC LIMIT 1'),
      upsertOrg: this.db.prepare(`
        INSERT OR REPLACE INTO org (
          id, name, slug, plan, billing_cycle, seats, region, created_at, sso_json, scim_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `),

      listMembers: this.db.prepare('SELECT * FROM members ORDER BY rowid ASC'),
      findMemberByEmail: this.db.prepare('SELECT * FROM members WHERE LOWER(email) = LOWER(?)'),
      findMemberById: this.db.prepare('SELECT * FROM members WHERE id = ?'),
      insertMember: this.db.prepare(`
        INSERT OR REPLACE INTO members (id, name, email, role, status, joined_at, last_active_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `),
      updateMember: this.db.prepare(`
        UPDATE members SET name = ?, role = ?, status = ?, last_active_at = ? WHERE id = ?
      `),
      deleteMember: this.db.prepare('DELETE FROM members WHERE id = ?'),

      listProjects: this.db.prepare('SELECT * FROM projects ORDER BY sort_order DESC, rowid ASC'),
      findProjectById: this.db.prepare('SELECT * FROM projects WHERE id = ?'),
      findProjectByIdOrSlug: this.db.prepare(
        'SELECT * FROM projects WHERE id = ? OR slug = ? ORDER BY sort_order DESC, rowid ASC LIMIT 1'
      ),
      nextProjectSortOrder: this.db.prepare(
        'SELECT COALESCE(MAX(sort_order), 0) + 1 AS next_order FROM projects'
      ),
      insertProject: this.db.prepare(`
        INSERT OR REPLACE INTO projects (
          id, name, slug, description, repos, repo_slugs_json, preset_id, status, hue,
          updated_at, created_at, sort_order
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `),
      updateProject: this.db.prepare(`
        UPDATE projects
        SET name = ?, description = ?, status = ?, preset_id = ?,
            repo_slugs_json = ?, repos = ?, updated_at = ?
        WHERE id = ?
      `),
      deleteProject: this.db.prepare('DELETE FROM projects WHERE id = ?'),

      nextBuildSortOrder: this.db.prepare(
        'SELECT COALESCE(MAX(sort_order), 0) + 1 AS next_order FROM builds'
      ),
      insertBuild: this.db.prepare(`
        INSERT OR REPLACE INTO builds (
          id, project_id, status, repos_json, preset, preview_url, duration_ms, created_at, sort_order
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `),
      findBuildById: this.db.prepare('SELECT * FROM builds WHERE id = ?'),
      listBuilds: this.db.prepare('SELECT * FROM builds ORDER BY sort_order DESC, rowid ASC'),

      nextApiKeySortOrder: this.db.prepare(
        'SELECT COALESCE(MAX(sort_order), 0) + 1 AS next_order FROM api_keys'
      ),
      listApiKeys: this.db.prepare('SELECT * FROM api_keys ORDER BY sort_order DESC, rowid ASC'),
      findActiveApiKeyByTokenHash: this.db.prepare(
        'SELECT * FROM api_keys WHERE revoked = 0 AND token_hash = ? LIMIT 1'
      ),
      findActiveApiKeysByPrefix: this.db.prepare(
        'SELECT * FROM api_keys WHERE revoked = 0 AND prefix = ? ORDER BY sort_order DESC, rowid ASC'
      ),
      findApiKeyById: this.db.prepare('SELECT * FROM api_keys WHERE id = ?'),
      insertApiKey: this.db.prepare(`
        INSERT OR REPLACE INTO api_keys (
          id, name, prefix, token_hash, scopes_json, created_at, last_used_at, revoked, sort_order
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `),
      revokeApiKey: this.db.prepare('UPDATE api_keys SET revoked = 1 WHERE id = ?'),
      touchApiKeyLastUsed: this.db.prepare('UPDATE api_keys SET last_used_at = ? WHERE id = ?'),

      insertAudit: this.db.prepare(`
        INSERT INTO audit (id, actor, action, target, ip, severity, at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `),
      pruneAudit: this.db.prepare(`
        DELETE FROM audit
        WHERE seq <= (
          SELECT seq FROM audit ORDER BY seq DESC LIMIT 1 OFFSET ?
        )
      `),
      listAuditAll: this.db.prepare('SELECT * FROM audit ORDER BY seq DESC LIMIT ?'),
      listAuditBySeverity: this.db.prepare(
        'SELECT * FROM audit WHERE severity = ? ORDER BY seq DESC LIMIT ?'
      ),

      insertContact: this.db.prepare(`
        INSERT INTO contacts (id, reference, name, email, company, team_size, intent, message, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `),
      listContacts: this.db.prepare('SELECT * FROM contacts ORDER BY seq DESC'),

      insertWebhook: this.db.prepare(`
        INSERT INTO webhooks (id, url, events_json, secret, dry_run, created_at, last_delivery_at, last_signature)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `),
      listWebhooks: this.db.prepare('SELECT * FROM webhooks ORDER BY seq ASC'),
      updateWebhookDelivery: this.db.prepare(`
        UPDATE webhooks SET last_delivery_at = ?, last_signature = ? WHERE id = ?
      `),
    };
  }

  #initData() {
    const env = this.seedOptions.env || process.env;
    const versionRow = this.db.prepare('PRAGMA user_version').get();
    if (versionRow && Number(versionRow.user_version) >= 1) {
      this.#applyEnvAdminBootstrapToDb(env);
      return;
    }

    let initialState = null;
    if (!this.inMemory && this.legacyJsonPath && fs.existsSync(this.legacyJsonPath)) {
      try {
        const raw = fs.readFileSync(this.legacyJsonPath, 'utf8');
        const parsed = JSON.parse(raw);
        if (parsed && parsed.version === 1) {
          applyEnvAdminBootstrap(parsed, env);
          initialState = parsed;
        }
      } catch {
        // Fall back to clean seed state if legacy JSON is unreadable/corrupted
      }
    }

    const state = initialState || createSeedState(this.seedOptions);
    this.#importState(state);
  }

  #applyEnvAdminBootstrapToDb(env) {
    if (this.countUsers() > 0 || this.hasOwnerMember()) {
      return false;
    }
    const email = String(env?.REPOSTITCH_ADMIN_EMAIL || '').trim().toLowerCase();
    const password = String(env?.REPOSTITCH_ADMIN_PASSWORD || '');
    if (!EMAIL_REGEX.test(email) || password.length < 8) {
      return false;
    }
    const name =
      String(env?.REPOSTITCH_ADMIN_NAME || '').trim() || email.split('@')[0] || 'Workspace Owner';
    const createdAt = nowIso();
    const org = this.getOrg();
    const passwordHash = hashBootstrapPasswordSync(password);
    this.transaction(() => {
      this.createUser({
        id: uid('acct'),
        name,
        email,
        passwordHash,
        provider: 'email',
        plan: org?.plan || 'team',
        createdAt,
      });
      this.createMember({
        id: uid('mem'),
        name,
        email,
        role: 'owner',
        status: 'active',
        joinedAt: createdAt,
        lastActiveAt: createdAt,
      });
    });
    return true;
  }

  #importState(state) {
    const defaults = createSeedState({ ...this.seedOptions, demoMode: false });
    const users = Array.isArray(state.users) ? state.users : defaults.users;
    const sessions = state.sessions && typeof state.sessions === 'object' ? state.sessions : {};
    const org = state.org && typeof state.org === 'object' ? { ...defaults.org, ...state.org } : defaults.org;
    const members = Array.isArray(state.members) ? state.members : defaults.members;
    const projects = Array.isArray(state.projects) ? state.projects : defaults.projects;
    const builds = Array.isArray(state.builds) ? state.builds : [];
    const apiKeys = Array.isArray(state.apiKeys) ? state.apiKeys : defaults.apiKeys;
    const audit = Array.isArray(state.audit) ? state.audit : defaults.audit;
    const contacts = Array.isArray(state.contacts) ? state.contacts : [];
    const webhooks = Array.isArray(state.webhooks) ? state.webhooks : [];

    this.transaction(() => {
      for (const u of users) {
        this.#stmts.insertUser.run(
          u.id,
          u.name,
          u.email,
          u.passwordHash,
          u.provider || 'email',
          u.plan || 'free',
          u.createdAt || nowIso()
        );
      }

      for (const [token, sess] of Object.entries(sessions)) {
        if (!sess || !sess.userId) continue;
        this.#stmts.insertSession.run(token, sess.userId, sess.createdAt || nowIso());
      }

      this.#stmts.upsertOrg.run(
        org.id || defaults.org.id,
        org.name || defaults.org.name,
        org.slug || defaults.org.slug,
        org.plan || defaults.org.plan,
        org.billingCycle || defaults.org.billingCycle,
        Number.isFinite(org.seats) ? org.seats : defaults.org.seats,
        org.region || defaults.org.region,
        org.createdAt || defaults.org.createdAt,
        JSON.stringify(org.sso || defaults.org.sso),
        JSON.stringify(org.scim || defaults.org.scim)
      );

      for (const m of members) {
        this.#stmts.insertMember.run(
          m.id,
          m.name,
          m.email,
          m.role || 'member',
          m.status || 'active',
          m.joinedAt || nowIso(),
          m.lastActiveAt || nowIso()
        );
      }

      // Preserve exact array order (index 0 has highest sort_order)
      for (let i = 0; i < projects.length; i += 1) {
        const p = projects[i];
        const repoSlugs = Array.isArray(p.repoSlugs) ? p.repoSlugs : [];
        this.#stmts.insertProject.run(
          p.id,
          p.name,
          p.slug || slugify(p.name),
          p.description || '',
          Number.isFinite(p.repos) ? p.repos : repoSlugs.length,
          JSON.stringify(repoSlugs),
          p.presetId || 'framer',
          p.status || 'draft',
          Number.isFinite(p.hue) ? p.hue : 0,
          p.updatedAt || nowIso(),
          p.createdAt || nowIso(),
          projects.length - i
        );
      }

      for (let i = 0; i < builds.length; i += 1) {
        const b = builds[i];
        const repos = Array.isArray(b.repos) ? b.repos : [];
        this.#stmts.insertBuild.run(
          b.id,
          b.project_id,
          b.status || 'ready',
          JSON.stringify(repos),
          b.preset || 'framer',
          b.preview_url || '',
          Number.isFinite(b.duration_ms) ? b.duration_ms : 0,
          b.created_at || nowIso(),
          builds.length - i
        );
      }

      for (let i = 0; i < apiKeys.length; i += 1) {
        const k = apiKeys[i];
        const scopes = Array.isArray(k.scopes) ? k.scopes : [];
        this.#stmts.insertApiKey.run(
          k.id,
          k.name,
          k.prefix,
          k.tokenHash,
          JSON.stringify(scopes),
          k.createdAt || nowIso(),
          k.lastUsedAt ?? null,
          k.revoked ? 1 : 0,
          apiKeys.length - i
        );
      }

      // Insert audit entries in reverse so index 0 (newest) gets highest seq
      for (let i = audit.length - 1; i >= 0; i -= 1) {
        const a = audit[i];
        this.#stmts.insertAudit.run(
          a.id,
          a.actor,
          a.action,
          a.target,
          a.ip || '127.0.0.1',
          a.severity || 'info',
          a.at || nowIso()
        );
      }

      // Insert contacts in reverse so index 0 (newest) gets highest seq
      for (let i = contacts.length - 1; i >= 0; i -= 1) {
        const c = contacts[i];
        this.#stmts.insertContact.run(
          c.id,
          c.reference,
          c.name,
          c.email,
          c.company || '',
          c.teamSize || '1-10',
          c.intent || 'default',
          c.message,
          c.createdAt || nowIso()
        );
      }

      for (const w of webhooks) {
        const events = Array.isArray(w.events) ? w.events : [];
        this.#stmts.insertWebhook.run(
          w.id,
          w.url,
          JSON.stringify(events),
          w.secret,
          w.dryRun ? 1 : 0,
          w.createdAt || nowIso(),
          w.lastDeliveryAt ?? null,
          w.lastSignature ?? null
        );
      }

      this.db.exec('PRAGMA user_version = 1;');
    });
  }

  checkWritable() {
    if (this.inMemory) {
      return { ok: true, mode: 'memory' };
    }
    const dir = path.dirname(this.filePath);
    try {
      const stat = fs.statSync(dir);
      if (!stat.isDirectory()) {
        return {
          ok: false,
          mode: this.storageMode || 'sqlite',
          error: `Storage parent path is not a directory: ${dir}`,
        };
      }
      fs.accessSync(dir, fs.constants.W_OK);
      if (fs.existsSync(this.filePath)) {
        fs.accessSync(this.filePath, fs.constants.W_OK);
      }
      return { ok: true, mode: this.storageMode || 'sqlite' };
    } catch (err) {
      return {
        ok: false,
        mode: this.storageMode || 'sqlite',
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  markDirty() {
    if (this.inMemory) return;
    this.dirty = true;
    if (this._flushTimer) return;
    this._flushTimer = setTimeout(() => {
      this._flushTimer = null;
      void this.flush();
    }, this.flushIntervalMs);
    if (typeof this._flushTimer.unref === 'function') {
      this._flushTimer.unref();
    }
  }

  async flush() {
    if (this._flushTimer) {
      clearTimeout(this._flushTimer);
      this._flushTimer = null;
    }
    if (this.#pendingApiKeyTouches.size > 0) {
      const pending = Array.from(this.#pendingApiKeyTouches.entries());
      this.#pendingApiKeyTouches.clear();
      this.transaction(() => {
        for (const [id, tsMs] of pending) {
          this.#apiKeyLastTouchMs.set(id, tsMs);
          this.#stmts.touchApiKeyLastUsed.run(new Date(tsMs).toISOString(), id);
        }
      });
    }
    this.dirty = false;
  }

  transaction(fn) {
    if (this.#txDepth > 0) {
      return fn();
    }
    this.db.exec('BEGIN IMMEDIATE');
    this.#txDepth += 1;
    try {
      const result = fn();
      this.#txDepth -= 1;
      this.db.exec('COMMIT');
      return result;
    } catch (err) {
      this.#txDepth -= 1;
      try {
        this.db.exec('ROLLBACK');
      } catch {
        // Ignore rollback failure if connection already rolled back
      }
      throw err;
    }
  }

  close() {
    this.flush();
    this.db.close();
  }

  getJournalMode() {
    const row = this.db.prepare('PRAGMA journal_mode').get();
    return row ? String(row.journal_mode) : '';
  }

  getCounts() {
    return {
      projects: Number(this.#stmts.countProjects.get().cnt),
      builds: Number(this.#stmts.countBuilds.get().cnt),
      members: Number(this.#stmts.countMembers.get().cnt),
      audit: Number(this.#stmts.countAudit.get().cnt),
    };
  }

  // Users
  countUsers() {
    return Number(this.#stmts.countUsers.get().cnt);
  }

  hasOwnerMember() {
    return Boolean(this.#stmts.hasOwnerMember.get());
  }

  findUserByEmail(email) {
    return mapUserRow(this.#stmts.findUserByEmail.get(email));
  }

  findUserById(id) {
    return mapUserRow(this.#stmts.findUserById.get(id));
  }

  getPrimaryUser() {
    return mapUserRow(this.#stmts.getPrimaryUser.get());
  }

  createUser(user) {
    this.#stmts.insertUser.run(
      user.id,
      user.name,
      user.email,
      user.passwordHash,
      user.provider || 'email',
      user.plan || 'free',
      user.createdAt || nowIso()
    );
    return user;
  }

  // Sessions
  getSession(token) {
    return mapSessionRow(this.#stmts.getSession.get(token));
  }

  createSession(token, userId, createdAt = nowIso()) {
    this.#stmts.insertSession.run(token, userId, createdAt);
    return { token, userId, createdAt };
  }

  deleteSession(token) {
    const info = this.#stmts.deleteSession.run(token);
    return Number(info.changes) > 0;
  }

  // Organization
  getOrg() {
    return mapOrgRow(this.#stmts.getOrg.get());
  }

  updateOrg(patch) {
    const current = this.getOrg();
    const next = {
      ...current,
      ...patch,
      sso: patch.sso ? { ...current.sso, ...patch.sso } : current.sso,
      scim: patch.scim ? { ...current.scim, ...patch.scim } : current.scim,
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
      JSON.stringify(next.sso),
      JSON.stringify(next.scim)
    );
    return next;
  }

  // Members
  listMembers() {
    return this.#stmts.listMembers.all().map(mapMemberRow);
  }

  findMemberByEmail(email) {
    return mapMemberRow(this.#stmts.findMemberByEmail.get(email));
  }

  findMemberById(id) {
    return mapMemberRow(this.#stmts.findMemberById.get(id));
  }

  createMember(member) {
    this.#stmts.insertMember.run(
      member.id,
      member.name,
      member.email,
      member.role,
      member.status,
      member.joinedAt,
      member.lastActiveAt
    );
    return member;
  }

  updateMember(id, patch) {
    const existing = this.findMemberById(id);
    if (!existing) return null;
    const next = {
      ...existing,
      ...(patch.name !== undefined ? { name: patch.name } : {}),
      ...(patch.role ? { role: patch.role } : {}),
      ...(patch.status ? { status: patch.status } : {}),
      ...(patch.lastActiveAt ? { lastActiveAt: patch.lastActiveAt } : {}),
    };
    this.#stmts.updateMember.run(next.name, next.role, next.status, next.lastActiveAt, id);
    return next;
  }

  deleteMember(id) {
    const existing = this.findMemberById(id);
    if (!existing) return null;
    this.#stmts.deleteMember.run(id);
    return existing;
  }

  // Projects
  listProjects() {
    return this.#stmts.listProjects.all().map(mapProjectRow);
  }

  findProjectById(id) {
    return mapProjectRow(this.#stmts.findProjectById.get(id));
  }

  findProjectByIdOrSlug(idOrSlug) {
    return mapProjectRow(this.#stmts.findProjectByIdOrSlug.get(idOrSlug, idOrSlug));
  }

  createProject(project) {
    const { next_order: nextOrder } = this.#stmts.nextProjectSortOrder.get();
    this.#stmts.insertProject.run(
      project.id,
      project.name,
      project.slug,
      project.description || '',
      project.repos,
      JSON.stringify(project.repoSlugs || []),
      project.presetId,
      project.status,
      project.hue,
      project.updatedAt,
      project.createdAt,
      Number(nextOrder)
    );
    return project;
  }

  updateProject(id, patch) {
    const existing = this.findProjectById(id);
    if (!existing) return null;
    const nextSlugs = Array.isArray(patch.repoSlugs) ? patch.repoSlugs : existing.repoSlugs;
    const next = {
      ...existing,
      ...(patch.name !== undefined ? { name: patch.name } : {}),
      ...(patch.description !== undefined ? { description: patch.description } : {}),
      ...(patch.status !== undefined ? { status: patch.status } : {}),
      ...(patch.presetId !== undefined ? { presetId: patch.presetId } : {}),
      repoSlugs: nextSlugs,
      repos: patch.repos !== undefined ? patch.repos : nextSlugs ? nextSlugs.length : existing.repos,
      updatedAt: patch.updatedAt || nowIso(),
    };
    this.#stmts.updateProject.run(
      next.name,
      next.description,
      next.status,
      next.presetId,
      JSON.stringify(next.repoSlugs),
      next.repos,
      next.updatedAt,
      id
    );
    return next;
  }

  deleteProject(id) {
    const existing = this.findProjectById(id);
    if (!existing) return null;
    this.#stmts.deleteProject.run(id);
    return existing;
  }

  // Builds
  createBuild(build) {
    const { next_order: nextOrder } = this.#stmts.nextBuildSortOrder.get();
    this.#stmts.insertBuild.run(
      build.id,
      build.project_id,
      build.status,
      JSON.stringify(build.repos || []),
      build.preset,
      build.preview_url,
      build.duration_ms,
      build.created_at,
      Number(nextOrder)
    );
    return build;
  }

  findBuildById(id) {
    return mapBuildRow(this.#stmts.findBuildById.get(id));
  }

  listBuilds() {
    return this.#stmts.listBuilds.all().map(mapBuildRow);
  }

  // API keys
  listApiKeys() {
    return this.#stmts.listApiKeys.all().map(mapApiKeyRow);
  }

  findActiveApiKeyByTokenHash(tokenHash) {
    return mapApiKeyRow(this.#stmts.findActiveApiKeyByTokenHash.get(tokenHash));
  }

  findActiveApiKeysByPrefix(prefix) {
    return this.#stmts.findActiveApiKeysByPrefix.all(prefix).map(mapApiKeyRow);
  }

  findApiKeyById(id) {
    return mapApiKeyRow(this.#stmts.findApiKeyById.get(id));
  }

  createApiKey(record) {
    const { next_order: nextOrder } = this.#stmts.nextApiKeySortOrder.get();
    this.#stmts.insertApiKey.run(
      record.id,
      record.name,
      record.prefix,
      record.tokenHash,
      JSON.stringify(record.scopes || []),
      record.createdAt,
      record.lastUsedAt ?? null,
      record.revoked ? 1 : 0,
      Number(nextOrder)
    );
    return record;
  }

  revokeApiKey(id) {
    const existing = this.findApiKeyById(id);
    if (!existing) return null;
    this.#stmts.revokeApiKey.run(id);
    this.#apiKeyLastTouchMs.delete(id);
    return { ...existing, revoked: true };
  }

  touchApiKeyLastUsed(id, nowMs = Date.now()) {
    const prev = this.#apiKeyLastTouchMs.get(id);
    if (prev !== undefined && nowMs - prev < this.apiKeyTouchIntervalMs) {
      this.#pendingApiKeyTouches.set(id, nowMs);
      this.markDirty();
      return false;
    }
    this.#pendingApiKeyTouches.delete(id);
    this.#apiKeyLastTouchMs.set(id, nowMs);
    this.#stmts.touchApiKeyLastUsed.run(new Date(nowMs).toISOString(), id);
    return true;
  }

  // Audit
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

  listAudit({ severity = null, limit = 50 } = {}) {
    if (severity) {
      return this.#stmts.listAuditBySeverity.all(severity, limit).map(mapAuditRow);
    }
    return this.#stmts.listAuditAll.all(limit).map(mapAuditRow);
  }

  // Contacts
  createContact(contact) {
    this.#stmts.insertContact.run(
      contact.id,
      contact.reference,
      contact.name,
      contact.email,
      contact.company || '',
      contact.teamSize || '1-10',
      contact.intent || 'default',
      contact.message,
      contact.createdAt
    );
    return contact;
  }

  listContacts() {
    return this.#stmts.listContacts.all().map(mapContactRow);
  }

  // Webhooks
  listWebhooks() {
    return this.#stmts.listWebhooks.all().map(mapWebhookRow);
  }

  createWebhook(hook) {
    this.#stmts.insertWebhook.run(
      hook.id,
      hook.url,
      JSON.stringify(hook.events || []),
      hook.secret,
      hook.dryRun ? 1 : 0,
      hook.createdAt,
      hook.lastDeliveryAt ?? null,
      hook.lastSignature ?? null
    );
    return hook;
  }

  recordWebhookDelivery(id, { lastDeliveryAt, lastSignature }) {
    this.#stmts.updateWebhookDelivery.run(lastDeliveryAt, lastSignature, id);
  }
}
