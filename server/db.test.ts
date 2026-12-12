import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CURRENT_SCHEMA_VERSION,
  DatabaseLoadError,
  QUARANTINE_ENV_VAR,
  RepoStitchDb,
  createSeedState,
} from './db.mjs';

const tempDirs: string[] = [];
const originalQuarantineEnv = process.env[QUARANTINE_ENV_VAR];

function makeTempDir(prefix = 'repostitch-db-test-') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  vi.restoreAllMocks();
  if (originalQuarantineEnv === undefined) {
    delete process.env[QUARANTINE_ENV_VAR];
  } else {
    process.env[QUARANTINE_ENV_VAR] = originalQuarantineEnv;
  }
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('RepoStitchDb fail-fast loading, migrations, quarantine, and durable saves', () => {
  it('seeds a new database file only when the target file does not exist and reloads persisted state', async () => {
    const dir = makeTempDir();
    const filePath = path.join(dir, 'nested', 'repostitch.db.json');
    expect(fs.existsSync(filePath)).toBe(false);

    const db = new RepoStitchDb({ filePath });
    expect(fs.existsSync(filePath)).toBe(true);
    expect(db.data.version).toBe(CURRENT_SCHEMA_VERSION);
    expect(db.data.projects).toHaveLength(3);

    db.data.projects.push({
      id: 'proj_custom',
      name: 'Persisted Workspace',
      slug: 'persisted-workspace',
      description: 'Survives restart',
      repos: 1,
      repoSlugs: ['acme/app'],
      presetId: 'framer',
      status: 'live',
      hue: 210,
      updatedAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
    });
    db.save();
    await db.flush();

    const reloaded = new RepoStitchDb({ filePath });
    expect(reloaded.data.projects.some((p: { id: string }) => p.id === 'proj_custom')).toBe(true);
  });

  it('keeps in-memory mode isolated without writing to disk', () => {
    const dir = makeTempDir();
    const filePath = path.join(dir, 'should-not-exist.json');

    const db = new RepoStitchDb({ inMemory: true, filePath });
    db.data.contacts.push({ id: 'c_1', name: 'Test' });
    db.save();

    expect(fs.existsSync(filePath)).toBe(false);
    expect(db.data.version).toBe(CURRENT_SCHEMA_VERSION);
  });

  it('fails fast on truncated/corrupted JSON and leaves the original file byte-for-byte intact', () => {
    const dir = makeTempDir();
    const filePath = path.join(dir, 'repostitch.db.json');
    const truncated = '{"version": 1, "projects": [{"id": "proj_important"';
    fs.writeFileSync(filePath, truncated, 'utf8');

    let caught: unknown;
    try {
      new RepoStitchDb({ filePath });
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(DatabaseLoadError);
    expect((caught as DatabaseLoadError).code).toBe('DB_PARSE_ERROR');
    expect((caught as DatabaseLoadError).message).toContain(filePath);
    expect(fs.readFileSync(filePath, 'utf8')).toBe(truncated);
  });

  it('fails fast on unreadable files without overwriting them', () => {
    const dir = makeTempDir();
    // Directory at target path triggers EISDIR regardless of process UID.
    const dirAsFile = path.join(dir, 'db-dir');
    fs.mkdirSync(dirAsFile);

    let dirErr: unknown;
    try {
      new RepoStitchDb({ filePath: dirAsFile });
    } catch (err) {
      dirErr = err;
    }
    expect(dirErr).toBeInstanceOf(DatabaseLoadError);
    expect((dirErr as DatabaseLoadError).code).toBe('DB_READ_ERROR');
    expect((dirErr as DatabaseLoadError).message).toContain(dirAsFile);

    // Permission error check when running as a non-root user.
    if (typeof process.getuid === 'function' && process.getuid() !== 0) {
      const unreadablePath = path.join(dir, 'unreadable.json');
      const original = JSON.stringify(createSeedState(), null, 2);
      fs.writeFileSync(unreadablePath, original, 'utf8');
      fs.chmodSync(unreadablePath, 0o000);

      let permErr: unknown;
      try {
        try {
          new RepoStitchDb({ filePath: unreadablePath });
        } catch (err) {
          permErr = err;
        }
      } finally {
        fs.chmodSync(unreadablePath, 0o600);
      }
      expect(permErr).toBeInstanceOf(DatabaseLoadError);
      expect((permErr as DatabaseLoadError).code).toBe('DB_READ_ERROR');
      expect((permErr as DatabaseLoadError).message).toContain(unreadablePath);
      expect(fs.readFileSync(unreadablePath, 'utf8')).toBe(original);
    }
  });

  it('fails fast on invalid top-level structure and preserves the file byte-for-byte', () => {
    const dir = makeTempDir();
    const invalidPayloads = [
      'null',
      '[]',
      '{"projects": []}',
      '{"version": 0, "projects": []}',
      JSON.stringify({ ...createSeedState(), projects: 'not-an-array' }),
      JSON.stringify({ ...createSeedState(), org: null }),
    ];

    for (const [idx, payload] of invalidPayloads.entries()) {
      const filePath = path.join(dir, `invalid-${idx}.json`);
      fs.writeFileSync(filePath, payload, 'utf8');

      let caught: unknown;
      try {
        new RepoStitchDb({ filePath });
      } catch (err) {
        caught = err;
      }

      expect(caught).toBeInstanceOf(DatabaseLoadError);
      expect((caught as DatabaseLoadError).code).toBe('DB_INVALID_STRUCTURE');
      expect((caught as DatabaseLoadError).message).toContain(filePath);
      expect(fs.readFileSync(filePath, 'utf8')).toBe(payload);
    }
  });

  it('refuses to start on a newer schema version and preserves the file even when quarantine is enabled', () => {
    const dir = makeTempDir();
    const filePath = path.join(dir, 'repostitch.db.json');
    const futurePayload = JSON.stringify(
      {
        ...createSeedState(2),
        futureField: { enabled: true },
      },
      null,
      2
    );
    fs.writeFileSync(filePath, futurePayload, 'utf8');

    let caught: unknown;
    try {
      new RepoStitchDb({ filePath, quarantineOnCorrupt: true });
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(DatabaseLoadError);
    expect((caught as DatabaseLoadError).code).toBe('DB_UNSUPPORTED_VERSION');
    expect((caught as DatabaseLoadError).message).toContain('version 2');
    expect((caught as DatabaseLoadError).message).toContain(filePath);
    expect(fs.readFileSync(filePath, 'utf8')).toBe(futurePayload);
    // No quarantine or backup files should have been created.
    expect(fs.readdirSync(dir)).toEqual(['repostitch.db.json']);
  });

  it('creates a timestamped backup and runs ordered forward-only migrations for older schema versions', () => {
    const dir = makeTempDir();
    const filePath = path.join(dir, 'repostitch.db.json');
    const v1State = createSeedState(1);
    v1State.projects.push({
      id: 'proj_legacy',
      name: 'Legacy Project',
      slug: 'legacy-project',
      description: 'Must survive migration',
      repos: 1,
      repoSlugs: ['acme/legacy'],
      presetId: 'obsidian',
      status: 'live',
      hue: 120,
      updatedAt: '2026-01-01T00:00:00.000Z',
      createdAt: '2026-01-01T00:00:00.000Z',
    });
    const originalRaw = JSON.stringify(v1State, null, 2);
    fs.writeFileSync(filePath, originalRaw, 'utf8');

    const executedSteps: number[] = [];
    const migrations = {
      1: (state: Record<string, unknown>) => {
        executedSteps.push(1);
        return { ...state, version: 2, migratedAtV2: true };
      },
      2: (state: Record<string, unknown>) => {
        executedSteps.push(2);
        return { ...state, version: 3, migratedAtV3: true };
      },
    };

    const db = new RepoStitchDb({ filePath, schemaVersion: 3, migrations });

    expect(executedSteps).toEqual([1, 2]);
    expect(db.data.version).toBe(3);
    expect(db.data.migratedAtV2).toBe(true);
    expect(db.data.migratedAtV3).toBe(true);
    expect(db.data.projects.some((p: { id: string }) => p.id === 'proj_legacy')).toBe(true);

    // Pre-migration backup exists and matches original v1 bytes byte-for-byte.
    expect(db.lastBackupPath).toBeTruthy();
    expect(fs.existsSync(db.lastBackupPath!)).toBe(true);
    expect(fs.readFileSync(db.lastBackupPath!, 'utf8')).toBe(originalRaw);

    // Active file on disk is persisted at version 3.
    const onDisk = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    expect(onDisk.version).toBe(3);
    expect(onDisk.migratedAtV3).toBe(true);

    // Subsequent load at version 3 does not re-run migrations or create another backup.
    const reloaded = new RepoStitchDb({ filePath, schemaVersion: 3, migrations });
    expect(executedSteps).toEqual([1, 2]);
    expect(reloaded.lastBackupPath).toBeNull();
  });

  it('aborts migration without modifying the original file when a step is missing or throws', () => {
    const dir = makeTempDir();
    const filePath = path.join(dir, 'repostitch.db.json');
    const originalRaw = JSON.stringify(createSeedState(1), null, 2);
    fs.writeFileSync(filePath, originalRaw, 'utf8');

    // Missing migration step
    let missingErr: unknown;
    try {
      new RepoStitchDb({ filePath, schemaVersion: 2, migrations: {} });
    } catch (err) {
      missingErr = err;
    }
    expect(missingErr).toBeInstanceOf(DatabaseLoadError);
    expect((missingErr as DatabaseLoadError).code).toBe('DB_MIGRATION_ERROR');
    expect(fs.readFileSync(filePath, 'utf8')).toBe(originalRaw);
    expect(fs.readdirSync(dir)).toEqual(['repostitch.db.json']);

    // Throwing migration step preserves original file and backup
    let throwErr: unknown;
    try {
      new RepoStitchDb({
        filePath,
        schemaVersion: 2,
        migrations: {
          1: () => {
            throw new Error('simulated migration crash');
          },
        },
      });
    } catch (err) {
      throwErr = err;
    }
    expect(throwErr).toBeInstanceOf(DatabaseLoadError);
    expect((throwErr as DatabaseLoadError).code).toBe('DB_MIGRATION_ERROR');
    expect(fs.readFileSync(filePath, 'utf8')).toBe(originalRaw);
  });

  it('quarantines a damaged file to a timestamped path before seeding when explicit recovery is enabled', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const dir = makeTempDir();
    const filePath = path.join(dir, 'repostitch.db.json');
    const brokenContent = '{"version": 1, "projects": [BROKEN';
    fs.writeFileSync(filePath, brokenContent, 'utf8');

    const db = new RepoStitchDb({ filePath, quarantineOnCorrupt: true });

    expect(db.lastQuarantinePath).toBeTruthy();
    expect(fs.existsSync(db.lastQuarantinePath!)).toBe(true);
    expect(fs.readFileSync(db.lastQuarantinePath!, 'utf8')).toBe(brokenContent);
    expect(db.data.version).toBe(CURRENT_SCHEMA_VERSION);
    expect(db.data.projects).toHaveLength(3);
    expect(JSON.parse(fs.readFileSync(filePath, 'utf8')).version).toBe(CURRENT_SCHEMA_VERSION);
    expect(warnSpy).toHaveBeenCalledOnce();

    // Also verify env-var opt-in works on invalid structure.
    const envFilePath = path.join(dir, 'env-corrupt.db.json');
    const invalidStructure = '{"version": 1, "projects": "oops"}';
    fs.writeFileSync(envFilePath, invalidStructure, 'utf8');
    process.env[QUARANTINE_ENV_VAR] = 'true';

    const dbFromEnv = new RepoStitchDb({ filePath: envFilePath });
    expect(dbFromEnv.lastQuarantinePath).toBeTruthy();
    expect(fs.readFileSync(dbFromEnv.lastQuarantinePath!, 'utf8')).toBe(invalidStructure);
    expect(dbFromEnv.data.projects).toHaveLength(3);
  });

  it('flushes temporary file descriptors with fsync before renaming on sync and async writes', async () => {
    const dir = makeTempDir();
    const filePath = path.join(dir, 'repostitch.db.json');

    // 1. Synchronous startup seed write: fsyncSync before renameSync
    const syncCallOrder: string[] = [];
    const origFsync = fs.fsyncSync.bind(fs);
    const origRename = fs.renameSync.bind(fs);

    vi.spyOn(fs, 'fsyncSync').mockImplementation((fd) => {
      syncCallOrder.push('fsync');
      return origFsync(fd);
    });
    vi.spyOn(fs, 'renameSync').mockImplementation((oldPath, newPath) => {
      syncCallOrder.push('rename');
      return origRename(oldPath, newPath);
    });

    const db = new RepoStitchDb({ filePath });

    const firstFsyncIndex = syncCallOrder.indexOf('fsync');
    const renameIndex = syncCallOrder.indexOf('rename');
    expect(firstFsyncIndex).toBeGreaterThanOrEqual(0);
    expect(renameIndex).toBeGreaterThan(firstFsyncIndex);

    // Ensure sync temp file is cleaned up and target file stays intact if fsyncSync fails during seed.
    vi.restoreAllMocks();
    const failedSeedPath = path.join(dir, 'failed-seed.db.json');
    vi.spyOn(fs, 'fsyncSync').mockImplementation(() => {
      throw new Error('EIO: simulated disk flush failure');
    });

    expect(() => new RepoStitchDb({ filePath: failedSeedPath })).toThrow('simulated disk flush failure');
    expect(fs.existsSync(failedSeedPath)).toBe(false);
    expect(fs.readdirSync(dir).filter((name) => name.endsWith('.tmp'))).toHaveLength(0);

    // 2. Async coalesced runtime write: handle.sync() before fs.promises.rename()
    vi.restoreAllMocks();
    const asyncCallOrder: string[] = [];
    const origOpen = fs.promises.open.bind(fs.promises);
    const origAsyncRename = fs.promises.rename.bind(fs.promises);

    vi.spyOn(fs.promises, 'open').mockImplementation(async (...args) => {
      const handle = await origOpen(...args);
      const origHandleSync = handle.sync.bind(handle);
      vi.spyOn(handle, 'sync').mockImplementation(async () => {
        asyncCallOrder.push('sync');
        return origHandleSync();
      });
      return handle;
    });
    vi.spyOn(fs.promises, 'rename').mockImplementation(async (oldPath, newPath) => {
      asyncCallOrder.push('rename');
      return origAsyncRename(oldPath, newPath);
    });

    db.save();
    await db.flush();

    expect(asyncCallOrder).toEqual(['sync', 'rename']);

    // Ensure async temp file is cleaned up and target file stays intact if handle.sync() fails.
    vi.restoreAllMocks();
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const beforeFailure = fs.readFileSync(filePath, 'utf8');
    vi.spyOn(fs.promises, 'open').mockImplementation(async (...args) => {
      const handle = await origOpen(...args);
      vi.spyOn(handle, 'sync').mockRejectedValue(new Error('EIO: simulated async flush failure'));
      return handle;
    });

    db.save();
    await db.flush();

    expect(errorSpy).toHaveBeenCalled();
    expect(db.dirty).toBe(true);
    expect(fs.readFileSync(filePath, 'utf8')).toBe(beforeFailure);
    expect(fs.readdirSync(dir).filter((name) => name.endsWith('.tmp'))).toHaveLength(0);
  });

  it('exits non-zero in server/index.mjs when starting against a corrupted database file', () => {
    const dir = makeTempDir();
    const filePath = path.join(dir, 'corrupt.db.json');
    const truncated = '{"version": 1, "users": [';
    fs.writeFileSync(filePath, truncated, 'utf8');

    const result = spawnSync(process.execPath, [path.resolve(process.cwd(), 'server/index.mjs')], {
      env: {
        ...process.env,
        PORT: '0',
        REPOSTITCH_DATA_FILE: filePath,
      },
      encoding: 'utf8',
      timeout: 10_000,
    });

    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain(filePath);
    expect(result.stderr).toMatch(/parse|JSON/i);
    expect(fs.readFileSync(filePath, 'utf8')).toBe(truncated);
  });
});
