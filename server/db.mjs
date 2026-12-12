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

export const CURRENT_SCHEMA_VERSION = 1;

/**
 * Registry of sequential schema migrations keyed by source version (e.g., 1 -> v1-to-v2).
 * @type {Map<number, (state: Record<string, any>) => Record<string, any>>}
 */
export const SCHEMA_MIGRATIONS = new Map();

export function createSeedState() {
  return {
    version: CURRENT_SCHEMA_VERSION,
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

/**
 * File-backed (or in-memory) database store with atomic disk writes.
 */
export class RepoStitchDb {
  constructor(options = {}) {
    this.inMemory = Boolean(options.inMemory);
    this.filePath =
      options.filePath ||
      process.env.REPOSTITCH_DATA_FILE ||
      path.resolve(process.cwd(), 'data', 'repostitch.db.json');
    this.targetVersion =
      Number.isInteger(options.targetVersion) && options.targetVersion >= 1
        ? options.targetVersion
        : CURRENT_SCHEMA_VERSION;
    this.migrations =
      options.migrations instanceof Map ? options.migrations : SCHEMA_MIGRATIONS;
    this.lastBackupPath = null;
    this.data = this.#load();
  }

  #createBackup() {
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    let backupPath = `${this.filePath}.bak.${timestamp}`;
    let attempt = 1;
    while (fs.existsSync(backupPath)) {
      backupPath = `${this.filePath}.bak.${timestamp}-${attempt}`;
      attempt += 1;
    }
    fs.copyFileSync(this.filePath, backupPath);
    this.lastBackupPath = backupPath;
    return backupPath;
  }

  #load() {
    if (this.inMemory) {
      return createSeedState();
    }
    if (!fs.existsSync(this.filePath)) {
      const seed = createSeedState();
      this.data = seed;
      this.save();
      return seed;
    }

    const raw = fs.readFileSync(this.filePath, 'utf8');
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch (err) {
      const backupPath = this.#createBackup();
      const reason = err instanceof Error ? err.message : String(err);
      throw new Error(
        `Failed to parse database file "${this.filePath}": ${reason}. Original file preserved and backup written to "${backupPath}".`
      );
    }

    if (
      !parsed ||
      typeof parsed !== 'object' ||
      Array.isArray(parsed) ||
      !Number.isInteger(parsed.version) ||
      parsed.version < 1
    ) {
      const backupPath = this.#createBackup();
      throw new Error(
        `Invalid database schema in "${this.filePath}": missing or invalid integer version. Original file preserved and backup written to "${backupPath}".`
      );
    }

    if (parsed.version > this.targetVersion) {
      const backupPath = this.#createBackup();
      throw new Error(
        `Database schema version ${parsed.version} in "${this.filePath}" exceeds supported version ${this.targetVersion}. Original file preserved and backup written to "${backupPath}".`
      );
    }

    if (parsed.version === this.targetVersion) {
      return parsed;
    }

    const backupPath = this.#createBackup();
    let state = parsed;
    for (let v = parsed.version; v < this.targetVersion; v += 1) {
      const migrate = this.migrations.get(v);
      if (typeof migrate !== 'function') {
        throw new Error(
          `Missing schema migration from v${v} to v${v + 1} for "${this.filePath}". Original file preserved and backup written to "${backupPath}".`
        );
      }
      const next = migrate(state);
      if (!next || typeof next !== 'object' || Array.isArray(next)) {
        throw new Error(
          `Schema migration from v${v} to v${v + 1} returned an invalid state object. Original file preserved and backup written to "${backupPath}".`
        );
      }
      state = { ...next, version: v + 1 };
    }

    this.data = state;
    this.save();
    return state;
  }

  save() {
    if (this.inMemory) return;
    const dir = path.dirname(this.filePath);
    fs.mkdirSync(dir, { recursive: true });
    const tmpPath = `${this.filePath}.${process.pid}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(this.data, null, 2), 'utf8');
    fs.renameSync(tmpPath, this.filePath);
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
