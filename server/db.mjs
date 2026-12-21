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

/**
 * Generate a Stripe-compatible `Stripe-Signature` header (`t=<ts>,v1=<hmac>`).
 * Uses HMAC-SHA256 as required by Stripe's webhook MAC specification (not password hashing;
 * user passwords use scryptSync in hashPasswordScrypt).
 */
export function signStripeWebhookPayload(signingKey, rawBody, timestamp = Math.floor(Date.now() / 1000)) {
  const payloadToSign = `${timestamp}.${rawBody}`;
  const sig = crypto.createHmac('sha256', signingKey).update(payloadToSign).digest('hex');
  return `t=${timestamp},v1=${sig}`;
}

/**
 * Verify a Stripe-compatible `Stripe-Signature` header using HMAC-SHA256 and timingSafeEqual.
 * Uses HMAC-SHA256 as required by Stripe's webhook MAC specification (not password hashing).
 */
export function verifyStripeWebhookSignature(
  signingKey,
  rawBody,
  signatureHeader,
  toleranceSeconds = 300
) {
  if (!signingKey || typeof signingKey !== 'string') {
    return { ok: false, reason: 'Webhook signing secret is not configured.' };
  }
  if (!signatureHeader || typeof signatureHeader !== 'string') {
    return { ok: false, reason: 'Missing Stripe-Signature header.' };
  }

  let timestamp = null;
  const signatures = [];
  for (const part of signatureHeader.split(',')) {
    const [k, v] = part.trim().split('=');
    if (k === 't') timestamp = Number(v);
    if (k === 'v1' && v) signatures.push(v);
  }

  if (!Number.isFinite(timestamp) || signatures.length === 0) {
    return { ok: false, reason: 'Malformed Stripe-Signature header.' };
  }

  if (toleranceSeconds > 0) {
    const nowSec = Math.floor(Date.now() / 1000);
    if (Math.abs(nowSec - timestamp) > toleranceSeconds) {
      return { ok: false, reason: 'Stripe-Signature timestamp is outside the allowed tolerance.' };
    }
  }

  const expectedHex = crypto
    .createHmac('sha256', signingKey)
    .update(`${timestamp}.${rawBody}`)
    .digest('hex');
  const expectedBuf = Buffer.from(expectedHex, 'hex');

  for (const candidate of signatures) {
    if (!/^[0-9a-f]+$/i.test(candidate)) continue;
    const candidateBuf = Buffer.from(candidate, 'hex');
    if (
      candidateBuf.length === expectedBuf.length &&
      crypto.timingSafeEqual(expectedBuf, candidateBuf)
    ) {
      return { ok: true, timestamp };
    }
  }

  return { ok: false, reason: 'Invalid Stripe webhook signature.' };
}

export const PLAN_ORDER = ['free', 'pro', 'team', 'enterprise'];

export const PLAN_LIMITS = {
  free: {
    name: 'Free',
    projects: 3,
    seats: 1,
    reposPerProject: 3,
    aiGenerationsPerMonth: 25,
    priceMonthly: 0,
    priceAnnual: 0,
  },
  pro: {
    name: 'Pro',
    projects: Infinity,
    seats: 1,
    reposPerProject: 10,
    aiGenerationsPerMonth: 500,
    priceMonthly: 19,
    priceAnnual: 190,
  },
  team: {
    name: 'Team',
    projects: Infinity,
    seats: 25,
    reposPerProject: 25,
    aiGenerationsPerMonth: 2000,
    priceMonthly: 39,
    priceAnnual: 390,
  },
  enterprise: {
    name: 'Enterprise',
    projects: Infinity,
    seats: Infinity,
    reposPerProject: 50,
    aiGenerationsPerMonth: Infinity,
    priceMonthly: null,
    priceAnnual: null,
  },
};

export function getPlanConfig(planId) {
  return PLAN_LIMITS[planId] || PLAN_LIMITS.free;
}

export function checkPlanLimit(planId, feature, currentCount, adding = 1) {
  const cfg = getPlanConfig(planId);
  const limit = cfg[feature];
  if (!Number.isFinite(limit)) return null;

  if (feature === 'projects' && currentCount >= limit) {
    return {
      feature,
      limit,
      current: currentCount,
      message: `Your ${cfg.name} plan allows ${limit} projects. Upgrade to add more.`,
    };
  }
  if (feature === 'seats' && currentCount + adding > limit) {
    return {
      feature,
      limit,
      current: currentCount,
      message: `Your ${cfg.name} plan allows ${limit} seats. Upgrade to add more.`,
    };
  }
  if (feature === 'reposPerProject' && currentCount > limit) {
    return {
      feature,
      limit,
      current: currentCount,
      message: `Your ${cfg.name} plan allows up to ${limit} repos per stitch. Upgrade to add more.`,
    };
  }
  if (feature === 'aiGenerationsPerMonth' && currentCount + adding > limit) {
    return {
      feature,
      limit,
      current: currentCount,
      message: `Your ${cfg.name} plan allows ${limit} AI generations per month. Upgrade for more.`,
    };
  }
  return null;
}

export function computeProratedUpgradeCents(currentPlan, targetPlan, billingCycle) {
  const target = getPlanConfig(targetPlan);
  const current = getPlanConfig(currentPlan);
  const targetPrice = billingCycle === 'annual' ? target.priceAnnual : target.priceMonthly;
  const currentPrice = billingCycle === 'annual' ? current.priceAnnual : current.priceMonthly;
  const baseCents = Math.max(0, Math.round((targetPrice ?? 0) * 100));
  const currentCents = Math.max(0, Math.round((currentPrice ?? 0) * 100));
  const proratedCreditCents =
    currentPlan !== targetPlan && currentCents > 0 && baseCents > currentCents
      ? Math.round(currentCents * 0.5)
      : 0;
  const dueTodayCents = Math.max(0, baseCents - proratedCreditCents);
  return { baseCents, proratedCreditCents, dueTodayCents };
}

export function currentYearMonth() {
  const now = new Date();
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
}

function escapePdfText(text) {
  return String(text)
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function formatCents(cents, currency = 'usd') {
  const amount = (Number(cents || 0) / 100).toFixed(2);
  return String(currency).toLowerCase() === 'usd'
    ? `$${amount}`
    : `${amount} ${String(currency).toUpperCase()}`;
}

/**
 * Generate a valid, self-contained PDF-1.4 receipt buffer for a billing invoice.
 */
export function buildReceiptPdfBuffer(invoice) {
  const invoiceNo = invoice.number || invoice.id;
  const amount = formatCents(invoice.amountCents, invoice.currency || 'usd');
  const spendCap =
    typeof invoice.spendLimitCents === 'number'
      ? `${formatCents(invoice.spendLimitCents, invoice.currency || 'usd')}/month`
      : 'Not configured';

  const lines = [
    'REPOSTITCH BILLING RECEIPT',
    '------------------------------------------------------------',
    `Invoice ID:      ${invoiceNo}`,
    `Date:            ${invoice.date}`,
    `Status:          ${String(invoice.status || 'paid').toUpperCase()}`,
    `Organization:    ${invoice.orgName || 'Acme Labs'}`,
    ...(invoice.customerEmail ? [`Customer Email:  ${invoice.customerEmail}`] : []),
    `Plan:            ${String(invoice.plan || 'pro').toUpperCase()} (${invoice.billingCycle || 'monthly'})`,
    `Monthly Cap:     ${spendCap}`,
    '------------------------------------------------------------',
    `Amount Paid:     ${amount}`,
    '------------------------------------------------------------',
    'Thank you for building with RepoStitch.',
    'Support: billing@repostitch.dev',
  ];

  const streamCommands = [
    'BT',
    '/F1 12 Tf',
    '54 740 Td',
    '18 TL',
    ...lines.map((line, index) => `${index === 0 ? '' : 'T* '}(${escapePdfText(line)}) Tj`),
    'ET',
  ].join('\n');

  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n',
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>\nendobj\n',
    `5 0 obj\n<< /Length ${streamCommands.length} >>\nstream\n${streamCommands}\nendstream\nendobj\n`,
  ];

  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj;
  }

  const xrefStart = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;

  return Buffer.from(pdf, 'utf8');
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
      spendLimitCents: 10000,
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
    usage: {
      period: currentYearMonth(),
      aiGenerations: 0,
      peakReposPerStitch: 3,
    },
    invoices: [
      {
        id: 'INV-2026-012',
        number: 'INV-2026-012',
        date: '2026-12-01',
        amountCents: 39000,
        currency: 'usd',
        status: 'paid',
        plan: 'team',
        billingCycle: 'annual',
        spendLimitCents: 10000,
        orgName: 'Acme Labs',
        customerEmail: 'demo@repostitch.dev',
      },
      {
        id: 'INV-2026-011',
        number: 'INV-2026-011',
        date: '2026-11-01',
        amountCents: 3900,
        currency: 'usd',
        status: 'paid',
        plan: 'team',
        billingCycle: 'monthly',
        spendLimitCents: 10000,
        orgName: 'Acme Labs',
        customerEmail: 'demo@repostitch.dev',
      },
      {
        id: 'INV-2026-010',
        number: 'INV-2026-010',
        date: '2026-10-01',
        amountCents: 3900,
        currency: 'usd',
        status: 'paid',
        plan: 'team',
        billingCycle: 'monthly',
        spendLimitCents: 10000,
        orgName: 'Acme Labs',
        customerEmail: 'demo@repostitch.dev',
      },
    ],
    checkoutSessions: [],
    processedWebhookEvents: [],
  };

  applyEnvAdminBootstrap(state, env);
  return state;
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
          const normalized = this.#ensureSchema(parsed);
          if (applyEnvAdminBootstrap(normalized, env)) {
            this.data = normalized;
            this.#writeSync();
          }
          return normalized;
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

  #ensureSchema(data) {
    if (data.org && data.org.spendLimitCents === undefined) {
      data.org.spendLimitCents = data.org.plan === 'free' ? null : 10000;
    }
    if (!data.usage) {
      const peak = Math.max(0, ...(data.projects || []).map((p) => Number(p.repos) || 0));
      data.usage = {
        period: currentYearMonth(),
        aiGenerations: (data.builds || []).length,
        peakReposPerStitch: peak,
      };
    }
    if (!Array.isArray(data.invoices)) {
      data.invoices = createSeedState().invoices;
    }
    if (!Array.isArray(data.checkoutSessions)) {
      data.checkoutSessions = [];
    }
    if (!Array.isArray(data.processedWebhookEvents)) {
      data.processedWebhookEvents = [];
    }
    return data;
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
