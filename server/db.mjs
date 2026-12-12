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

export const DEFAULT_ORG_ID = 'org_acme';

export function createSeedState() {
  return {
    version: 2,
    users: [
      {
        id: 'acct_demo',
        orgId: DEFAULT_ORG_ID,
        name: 'Demo Builder',
        email: 'demo@repostitch.dev',
        passwordHash: hashPasswordScrypt('demo1234'),
        provider: 'email',
        plan: 'team',
        createdAt: daysAgo(120),
      },
    ],
    sessions: {},
    orgs: [
      {
        id: DEFAULT_ORG_ID,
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
    ],
    members: [
      {
        id: 'mem_1',
        orgId: DEFAULT_ORG_ID,
        userId: 'acct_demo',
        name: 'Demo Builder',
        email: 'demo@repostitch.dev',
        role: 'owner',
        status: 'active',
        joinedAt: daysAgo(210),
        lastActiveAt: nowIso(),
      },
      {
        id: 'mem_2',
        orgId: DEFAULT_ORG_ID,
        name: 'Maya Chen',
        email: 'maya@acme.dev',
        role: 'admin',
        status: 'active',
        joinedAt: daysAgo(140),
        lastActiveAt: daysAgo(0.2),
      },
      {
        id: 'mem_3',
        orgId: DEFAULT_ORG_ID,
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
        orgId: DEFAULT_ORG_ID,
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
        orgId: DEFAULT_ORG_ID,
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
        orgId: DEFAULT_ORG_ID,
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
        orgId: DEFAULT_ORG_ID,
        name: 'CI / GitHub Actions',
        prefix: 'rsk_live_7f2a',
        tokenHash: hashPasswordScrypt('rsk_live_demo_ci_token'),
        scopes: ['projects:read', 'projects:write', 'stitch:run', 'audit:read', 'org:read'],
        createdAt: daysAgo(40),
        lastUsedAt: daysAgo(0.5),
        revoked: false,
      },
    ],
    audit: [
      {
        id: 'aud_1',
        orgId: DEFAULT_ORG_ID,
        actor: 'maya@acme.dev',
        action: 'project.created',
        target: 'billing-portal',
        ip: '203.0.113.24',
        severity: 'info',
        at: daysAgo(2),
      },
      {
        id: 'aud_2',
        orgId: DEFAULT_ORG_ID,
        actor: 'demo@repostitch.dev',
        action: 'apikey.created',
        target: 'CI / GitHub Actions',
        ip: '198.51.100.7',
        severity: 'info',
        at: daysAgo(0.5),
      },
      {
        id: 'aud_3',
        orgId: DEFAULT_ORG_ID,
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
 * Migrate legacy version 1 single-org database JSON to version 2 multi-tenant schema.
 */
export function migrateDbState(parsed) {
  if (!parsed || typeof parsed !== 'object') return null;

  if (parsed.version === 2 && Array.isArray(parsed.orgs)) {
    return {
      ...parsed,
      users: Array.isArray(parsed.users) ? parsed.users : [],
      sessions: parsed.sessions && typeof parsed.sessions === 'object' ? parsed.sessions : {},
      orgs: parsed.orgs,
      members: Array.isArray(parsed.members) ? parsed.members : [],
      projects: Array.isArray(parsed.projects) ? parsed.projects : [],
      builds: Array.isArray(parsed.builds) ? parsed.builds : [],
      apiKeys: Array.isArray(parsed.apiKeys) ? parsed.apiKeys : [],
      audit: Array.isArray(parsed.audit) ? parsed.audit : [],
      contacts: Array.isArray(parsed.contacts) ? parsed.contacts : [],
      webhooks: Array.isArray(parsed.webhooks) ? parsed.webhooks : [],
    };
  }

  if (parsed.version !== 1) return null;

  const seed = createSeedState();
  const legacyOrg =
    parsed.org && typeof parsed.org === 'object'
      ? { ...seed.orgs[0], ...parsed.org, id: parsed.org.id || DEFAULT_ORG_ID }
      : seed.orgs[0];
  const defaultOrgId = legacyOrg.id || DEFAULT_ORG_ID;

  const orgs = Array.isArray(parsed.orgs) && parsed.orgs.length > 0 ? parsed.orgs : [legacyOrg];
  const users = (Array.isArray(parsed.users) ? parsed.users : []).map((u) => ({
    ...u,
    orgId: u.orgId || defaultOrgId,
  }));
  const userOrgMap = new Map(users.map((u) => [u.id, u.orgId]));

  const sessions = {};
  if (parsed.sessions && typeof parsed.sessions === 'object') {
    for (const [token, session] of Object.entries(parsed.sessions)) {
      if (session && typeof session === 'object') {
        sessions[token] = {
          ...session,
          orgId: session.orgId || userOrgMap.get(session.userId) || defaultOrgId,
        };
      }
    }
  }

  const members = (Array.isArray(parsed.members) ? parsed.members : []).map((m) => ({
    ...m,
    orgId: m.orgId || defaultOrgId,
  }));

  const projects = (Array.isArray(parsed.projects) ? parsed.projects : []).map((p) => ({
    ...p,
    orgId: p.orgId || defaultOrgId,
  }));
  const projectOrgMap = new Map(projects.map((p) => [p.id, p.orgId]));

  const builds = (Array.isArray(parsed.builds) ? parsed.builds : []).map((b) => ({
    ...b,
    orgId: b.orgId || projectOrgMap.get(b.project_id) || defaultOrgId,
  }));

  const apiKeys = (Array.isArray(parsed.apiKeys) ? parsed.apiKeys : []).map((k) => ({
    ...k,
    orgId: k.orgId || defaultOrgId,
  }));

  const audit = (Array.isArray(parsed.audit) ? parsed.audit : []).map((a) => ({
    ...a,
    orgId: a.orgId !== undefined ? a.orgId : defaultOrgId,
  }));

  const webhooks = (Array.isArray(parsed.webhooks) ? parsed.webhooks : []).map((w) => ({
    ...w,
    orgId: w.orgId || defaultOrgId,
  }));

  return {
    version: 2,
    users,
    sessions,
    orgs,
    members,
    projects,
    builds,
    apiKeys,
    audit,
    contacts: Array.isArray(parsed.contacts) ? parsed.contacts : [],
    webhooks,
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
    this.flushIntervalMs = resolveFlushIntervalMs(options.flushIntervalMs);
    this.dirty = false;
    this._flushTimer = null;
    this.data = this.#load();
  }

  #load() {
    if (this.inMemory) {
      return createSeedState();
    }
    try {
      if (fs.existsSync(this.filePath)) {
        const raw = fs.readFileSync(this.filePath, 'utf8');
        const parsed = JSON.parse(raw);
        const migrated = migrateDbState(parsed);
        if (migrated) {
          if (parsed.version !== 2) {
            this.data = migrated;
            this.save();
          }
          return migrated;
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

  appendAudit({ orgId = null, actor, action, target, ip = '127.0.0.1', severity = 'info' }) {
    const entry = {
      id: uid('aud'),
      orgId,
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
