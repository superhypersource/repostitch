import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { CURRENT_SCHEMA_VERSION, RepoStitchDb, createSeedState } from './db.mjs';

const tempDirs: string[] = [];

function createTempDbPath(prefix: string): { dir: string; filePath: string } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return { dir, filePath: path.join(dir, 'repostitch.db.json') };
}

function listBackups(dir: string): string[] {
  return fs
    .readdirSync(dir)
    .filter((name) => name.startsWith('repostitch.db.json.bak.'));
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('RepoStitchDb schema loading and migrations', () => {
  it('seeds a fresh database file when none exists', () => {
    const { dir, filePath } = createTempDbPath('repostitch-db-fresh-');
    const db = new RepoStitchDb({ filePath });

    expect(db.data.version).toBe(CURRENT_SCHEMA_VERSION);
    expect(fs.existsSync(filePath)).toBe(true);
    expect(listBackups(dir)).toEqual([]);
  });

  it('loads an existing v1 database file without overwriting or creating unnecessary backups', () => {
    const { dir, filePath } = createTempDbPath('repostitch-db-v1-');
    const seed = createSeedState();
    seed.projects.push({
      id: 'proj_custom',
      name: 'User Project',
      slug: 'user-project',
      description: 'Preserved custom project',
      repos: 1,
      repoSlugs: ['superhypersource/repostitch'],
      presetId: 'obsidian',
      status: 'live',
      hue: 260,
      updatedAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
    });
    fs.writeFileSync(filePath, JSON.stringify(seed, null, 2), 'utf8');

    const db = new RepoStitchDb({ filePath });
    expect(db.data.version).toBe(1);
    expect(db.data.projects.some((p: { id: string }) => p.id === 'proj_custom')).toBe(true);
    expect(listBackups(dir)).toEqual([]);
  });

  it('migrates v1 to v2 sequentially, creates a timestamped backup, and preserves user records', () => {
    const { dir, filePath } = createTempDbPath('repostitch-db-v1-to-v2-');
    const v1State = createSeedState();
    v1State.projects.push({
      id: 'proj_preserve',
      name: 'Keep Me',
      slug: 'keep-me',
      description: 'Must survive migration',
      repos: 2,
      repoSlugs: ['a/b', 'c/d'],
      presetId: 'framer',
      status: 'live',
      hue: 210,
      updatedAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
    });
    const originalRaw = JSON.stringify(v1State, null, 2);
    fs.writeFileSync(filePath, originalRaw, 'utf8');

    const migrations = new Map<number, (state: Record<string, unknown>) => Record<string, unknown>>([
      [
        1,
        (state) => ({
          ...state,
          migratedFlag: true,
        }),
      ],
    ]);

    const db = new RepoStitchDb({
      filePath,
      targetVersion: 2,
      migrations,
    });

    expect(db.data.version).toBe(2);
    expect(db.data.migratedFlag).toBe(true);
    expect(db.data.projects.some((p: { id: string }) => p.id === 'proj_preserve')).toBe(true);

    // Persisted file should now be v2 with user data intact
    const persisted = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    expect(persisted.version).toBe(2);
    expect(persisted.migratedFlag).toBe(true);
    expect(persisted.projects.some((p: { id: string }) => p.id === 'proj_preserve')).toBe(true);

    // Timestamped backup must exist beside filePath with exact original v1 content
    const backups = listBackups(dir);
    expect(backups.length).toBe(1);
    expect(fs.readFileSync(path.join(dir, backups[0]), 'utf8')).toBe(originalRaw);
  });

  it('applies multi-step migrations sequentially (v1 -> v2 -> v3)', () => {
    const { dir, filePath } = createTempDbPath('repostitch-db-v1-to-v3-');
    const v1State = createSeedState();
    fs.writeFileSync(filePath, JSON.stringify(v1State, null, 2), 'utf8');

    const steps: string[] = [];
    const migrations = new Map<number, (state: Record<string, unknown>) => Record<string, unknown>>([
      [
        1,
        (state) => {
          steps.push('1->2');
          return { ...state, stepTwo: true };
        },
      ],
      [
        2,
        (state) => {
          steps.push('2->3');
          return { ...state, stepThree: true };
        },
      ],
    ]);

    const db = new RepoStitchDb({
      filePath,
      targetVersion: 3,
      migrations,
    });

    expect(steps).toEqual(['1->2', '2->3']);
    expect(db.data.version).toBe(3);
    expect(db.data.stepTwo).toBe(true);
    expect(db.data.stepThree).toBe(true);
    expect(listBackups(dir).length).toBe(1);
  });

  it('preserves corrupt JSON files without overwriting and writes a timestamped backup', () => {
    const { dir, filePath } = createTempDbPath('repostitch-db-corrupt-');
    const corruptRaw = '{ "version": 1, "projects": [ broken json';
    fs.writeFileSync(filePath, corruptRaw, 'utf8');

    expect(() => new RepoStitchDb({ filePath })).toThrow(/Failed to parse database file/i);

    // Original corrupt file must NOT be overwritten with seed state
    expect(fs.readFileSync(filePath, 'utf8')).toBe(corruptRaw);

    const backups = listBackups(dir);
    expect(backups.length).toBe(1);
    expect(fs.readFileSync(path.join(dir, backups[0]), 'utf8')).toBe(corruptRaw);
  });

  it('refuses future schema versions without overwriting and writes a timestamped backup', () => {
    const { dir, filePath } = createTempDbPath('repostitch-db-future-');
    const futureRaw = JSON.stringify({ version: 99, projects: [{ id: 'future_proj' }] }, null, 2);
    fs.writeFileSync(filePath, futureRaw, 'utf8');

    expect(() => new RepoStitchDb({ filePath })).toThrow(/exceeds supported version/i);

    // Original future-version file must remain untouched
    expect(fs.readFileSync(filePath, 'utf8')).toBe(futureRaw);

    const backups = listBackups(dir);
    expect(backups.length).toBe(1);
    expect(fs.readFileSync(path.join(dir, backups[0]), 'utf8')).toBe(futureRaw);
  });

  it('throws and preserves the original file when a required migration step is missing', () => {
    const { dir, filePath } = createTempDbPath('repostitch-db-missing-step-');
    const originalRaw = JSON.stringify(createSeedState(), null, 2);
    fs.writeFileSync(filePath, originalRaw, 'utf8');

    expect(
      () => new RepoStitchDb({ filePath, targetVersion: 2, migrations: new Map() })
    ).toThrow(/Missing schema migration from v1 to v2/i);

    expect(fs.readFileSync(filePath, 'utf8')).toBe(originalRaw);
    expect(listBackups(dir).length).toBe(1);
  });
});
