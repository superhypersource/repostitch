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

export const CURRENT_SCHEMA_VERSION = 1;

/**
 * Ordered forward-only schema migrations keyed by source version (v -> v + 1).
 * Each entry is a function `(state) => nextState` that returns a state object
 * with `version === fromVersion + 1`.
 */
export const SCHEMA_MIGRATIONS = Object.freeze({});

export const QUARANTINE_ENV_VAR = 'REPOSTITCH_DB_QUARANTINE_ON_CORRUPT';

export class DatabaseLoadError extends Error {
  constructor(code, message, { filePath, cause } = {}) {
    super(message, cause ? { cause } : undefined);
    this.name = 'DatabaseLoadError';
    this.code = code;
    this.filePath = filePath || null;
  }
}

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseEnvBoolean(value) {
  if (typeof value !== 'string') return false;
  const normalized = value.trim().toLowerCase();
  return normalized === '1' || normalized === 'true' || normalized === 'yes';
}

function formatFileTimestamp(date = new Date()) {
  return date.toISOString().replace(/[:.]/g, '-');
}

function resolveUniqueArtifactPath(filePath, tag) {
  const timestamp = formatFileTimestamp();
  const base = `${filePath}.${tag}.${timestamp}`;
  if (!fs.existsSync(base)) {
    return base;
  }
  return `${base}.${crypto.randomBytes(3).toString('hex')}`;
}

function fsyncDirectoryBestEffort(dirPath) {
  let dirFd = null;
  try {
    dirFd = fs.openSync(dirPath, 'r');
    fs.fsyncSync(dirFd);
  } catch {
    // Some platforms/filesystems do not support fsync on directory descriptors.
  } finally {
    if (dirFd !== null) {
      try {
        fs.closeSync(dirFd);
      } catch {
        // Ignore close errors on best-effort directory fsync.
      }
    }
  }
}

/**
 * Write content to a temporary file in the same directory, flush it to disk
 * with fsyncSync, and atomically rename it into place.
 */
function writeFileAtomically(targetPath, content) {
  const dir = path.dirname(targetPath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${targetPath}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  const payload = Buffer.isBuffer(content) ? content : Buffer.from(String(content), 'utf8');
  let fd = null;
  try {
    fd = fs.openSync(tmpPath, 'w', 0o600);
    fs.writeFileSync(fd, payload);
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = null;
    fs.renameSync(tmpPath, targetPath);
    fsyncDirectoryBestEffort(dir);
  } catch (err) {
    if (fd !== null) {
      try {
        fs.closeSync(fd);
      } catch {
        // Ignore close error while handling write/fsync failure.
      }
    }
    try {
      fs.rmSync(tmpPath, { force: true });
    } catch {
      // Ignore cleanup errors.
    }
    throw err;
  }
}

const REQUIRED_ARRAY_FIELDS = [
  'users',
  'members',
  'projects',
  'builds',
  'apiKeys',
  'audit',
  'contacts',
  'webhooks',
];

const REQUIRED_OBJECT_FIELDS = ['sessions', 'org'];

function validateEnvelope(parsed, filePath) {
  if (!isPlainObject(parsed)) {
    throw new DatabaseLoadError(
      'DB_INVALID_STRUCTURE',
      `Database file "${filePath}" has invalid top-level structure: expected a JSON object. Restore a valid backup or set ${QUARANTINE_ENV_VAR}=1 to quarantine the damaged file and re-seed.`,
      { filePath }
    );
  }
  if (typeof parsed.version !== 'number' || !Number.isInteger(parsed.version) || parsed.version < 1) {
    throw new DatabaseLoadError(
      'DB_INVALID_STRUCTURE',
      `Database file "${filePath}" has an invalid or missing schema "version" (expected a positive integer). Restore a valid backup or set ${QUARANTINE_ENV_VAR}=1 to quarantine the damaged file and re-seed.`,
      { filePath }
    );
  }
}

function validateCurrentSchema(data, filePath) {
  if (!isPlainObject(data)) {
    throw new DatabaseLoadError(
      'DB_INVALID_STRUCTURE',
      `Database file "${filePath}" has invalid top-level structure: expected a JSON object. Restore a valid backup or set ${QUARANTINE_ENV_VAR}=1 to quarantine the damaged file and re-seed.`,
      { filePath }
    );
  }
  for (const field of REQUIRED_ARRAY_FIELDS) {
    if (!Array.isArray(data[field])) {
      throw new DatabaseLoadError(
        'DB_INVALID_STRUCTURE',
        `Database file "${filePath}" failed top-level structure validation: expected "${field}" to be an array. Restore a valid backup or set ${QUARANTINE_ENV_VAR}=1 to quarantine the damaged file and re-seed.`,
        { filePath }
      );
    }
  }
  for (const field of REQUIRED_OBJECT_FIELDS) {
    if (!isPlainObject(data[field])) {
      throw new DatabaseLoadError(
        'DB_INVALID_STRUCTURE',
        `Database file "${filePath}" failed top-level structure validation: expected "${field}" to be an object. Restore a valid backup or set ${QUARANTINE_ENV_VAR}=1 to quarantine the damaged file and re-seed.`,
        { filePath }
      );
    }
  }
}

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
  const resolvedOptions = typeof options === 'number' ? { version: options } : options || {};
  const env = resolvedOptions.env || process.env;
  const demoEnabled = isDemoSeedingEnabled(resolvedOptions);
  const version =
    resolvedOptions.version !== undefined ? resolvedOptions.version : CURRENT_SCHEMA_VERSION;

  const state = {
    version,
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
 * File-backed (or in-memory) database store with fail-fast validation,
 * versioned forward-only migrations, quarantine recovery, and durable
 * coalesced atomic disk writes.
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
    this.schemaVersion =
      options.schemaVersion !== undefined ? options.schemaVersion : CURRENT_SCHEMA_VERSION;
    if (!Number.isInteger(this.schemaVersion) || this.schemaVersion < 1) {
      throw new Error(`Invalid schemaVersion: ${String(this.schemaVersion)}`);
    }
    this.migrations = options.migrations || SCHEMA_MIGRATIONS;
    this.quarantineOnCorrupt =
      options.quarantineOnCorrupt !== undefined
        ? Boolean(options.quarantineOnCorrupt)
        : parseEnvBoolean(env[QUARANTINE_ENV_VAR]);
    this.lastBackupPath = null;
    this.lastQuarantinePath = null;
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
    writeFileAtomically(this.filePath, JSON.stringify(this.data, null, 2));
    this.#dirty = false;
  }

  #seedAndSave() {
    const seed = createSeedState({ ...this.seedOptions, version: this.schemaVersion });
    this.data = seed;
    this.#writeSync();
    return seed;
  }

  #quarantineAndSeed(reasonError) {
    const quarantinePath = resolveUniqueArtifactPath(this.filePath, 'quarantine');
    try {
      fs.renameSync(this.filePath, quarantinePath);
      fsyncDirectoryBestEffort(path.dirname(quarantinePath));
    } catch (renameErr) {
      throw new DatabaseLoadError(
        'DB_QUARANTINE_ERROR',
        `Failed to quarantine damaged database file "${this.filePath}" to "${quarantinePath}": ${renameErr.message}`,
        { filePath: this.filePath, cause: renameErr }
      );
    }
    this.lastQuarantinePath = quarantinePath;
    console.warn(
      `[repostitch] Quarantined damaged database file "${this.filePath}" -> "${quarantinePath}" (${reasonError.code}: ${reasonError.message}). Creating fresh seed database.`
    );
    return this.#seedAndSave();
  }

  #migrate(parsed, rawBuffer) {
    const fromVersion = parsed.version;
    const toVersion = this.schemaVersion;

    // Verify all forward-only migration steps exist before writing a backup or modifying state.
    for (let v = fromVersion; v < toVersion; v += 1) {
      if (typeof this.migrations[v] !== 'function') {
        throw new DatabaseLoadError(
          'DB_MIGRATION_ERROR',
          `Cannot migrate database file "${this.filePath}" from schema version ${fromVersion} to ${toVersion}: missing migration step for version ${v} -> ${v + 1}. The existing file was left untouched.`,
          { filePath: this.filePath }
        );
      }
    }

    // Create a timestamped backup copy of the exact existing bytes before applying any migration.
    const backupPath = resolveUniqueArtifactPath(this.filePath, `v${fromVersion}.backup`);
    try {
      writeFileAtomically(backupPath, rawBuffer);
    } catch (backupErr) {
      throw new DatabaseLoadError(
        'DB_BACKUP_ERROR',
        `Failed to create pre-migration backup for "${this.filePath}" at "${backupPath}": ${backupErr.message}. Migration aborted and original file left untouched.`,
        { filePath: this.filePath, cause: backupErr }
      );
    }
    this.lastBackupPath = backupPath;

    // Run ordered migrations on a deep copy so failures never mutate original data.
    let current = structuredClone(parsed);
    for (let v = fromVersion; v < toVersion; v += 1) {
      const migrateStep = this.migrations[v];
      let next;
      try {
        next = migrateStep(current);
      } catch (migrationErr) {
        throw new DatabaseLoadError(
          'DB_MIGRATION_ERROR',
          `Migration step ${v} -> ${v + 1} failed for "${this.filePath}": ${migrationErr.message}. Pre-migration backup preserved at "${backupPath}" and original file was left untouched.`,
          { filePath: this.filePath, cause: migrationErr }
        );
      }
      if (!isPlainObject(next) || next.version !== v + 1) {
        throw new DatabaseLoadError(
          'DB_MIGRATION_ERROR',
          `Migration step ${v} -> ${v + 1} for "${this.filePath}" returned invalid state (expected an object with version ${v + 1}). Pre-migration backup preserved at "${backupPath}" and original file was left untouched.`,
          { filePath: this.filePath }
        );
      }
      current = next;
    }

    validateCurrentSchema(current, this.filePath);
    const env = this.seedOptions.env || process.env;
    applyEnvAdminBootstrap(current, env);
    this.data = current;
    this.#writeSync();
    return current;
  }

  #load() {
    const env = this.seedOptions.env || process.env;
    if (this.inMemory) {
      return createSeedState({ ...this.seedOptions, version: this.schemaVersion });
    }

    let rawBuffer;
    try {
      rawBuffer = fs.readFileSync(this.filePath);
    } catch (readErr) {
      if (readErr && readErr.code === 'ENOENT') {
        return this.#seedAndSave();
      }
      throw new DatabaseLoadError(
        'DB_READ_ERROR',
        `Failed to read database file "${this.filePath}": ${readErr.message}. Refusing to start to prevent data loss.`,
        { filePath: this.filePath, cause: readErr }
      );
    }

    let parsed;
    try {
      parsed = JSON.parse(rawBuffer.toString('utf8'));
    } catch (parseErr) {
      const loadErr = new DatabaseLoadError(
        'DB_PARSE_ERROR',
        `Failed to parse JSON in database file "${this.filePath}": ${parseErr.message}. Refusing to start to preserve the existing file. Restore a valid backup or set ${QUARANTINE_ENV_VAR}=1 to quarantine the damaged file and re-seed.`,
        { filePath: this.filePath, cause: parseErr }
      );
      if (this.quarantineOnCorrupt) {
        return this.#quarantineAndSeed(loadErr);
      }
      throw loadErr;
    }

    try {
      validateEnvelope(parsed, this.filePath);
    } catch (structureErr) {
      if (this.quarantineOnCorrupt) {
        return this.#quarantineAndSeed(structureErr);
      }
      throw structureErr;
    }

    if (parsed.version > this.schemaVersion) {
      throw new DatabaseLoadError(
        'DB_UNSUPPORTED_VERSION',
        `Database file "${this.filePath}" uses schema version ${parsed.version}, which is newer than the maximum supported version ${this.schemaVersion}. Refusing to start without modifying the file. Upgrade RepoStitch to a version supporting schema ${parsed.version}.`,
        { filePath: this.filePath }
      );
    }

    if (parsed.version < this.schemaVersion) {
      return this.#migrate(parsed, rawBuffer);
    }

    try {
      validateCurrentSchema(parsed, this.filePath);
    } catch (structureErr) {
      if (this.quarantineOnCorrupt) {
        return this.#quarantineAndSeed(structureErr);
      }
      throw structureErr;
    }

    if (applyEnvAdminBootstrap(parsed, env)) {
      this.data = parsed;
      this.#writeSync();
    }

    return parsed;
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
    let handle = null;
    try {
      await fs.promises.mkdir(dir, { recursive: true });
      handle = await fs.promises.open(tmpPath, 'w', 0o600);
      await handle.writeFile(payload, 'utf8');
      await handle.sync();
      await handle.close();
      handle = null;
      await fs.promises.rename(tmpPath, this.filePath);
      return true;
    } catch (err) {
      if (handle !== null) {
        await handle.close().catch(() => {});
      }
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
