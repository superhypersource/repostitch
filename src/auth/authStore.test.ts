import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const memory = new Map<string, string>();
const localStorageStub = {
  getItem: (key: string) => memory.get(key) ?? null,
  setItem: (key: string, value: string) => void memory.set(key, String(value)),
  removeItem: (key: string) => void memory.delete(key),
  clear: () => memory.clear(),
  key: (index: number) => [...memory.keys()][index] ?? null,
  get length() {
    return memory.size;
  },
};
vi.stubGlobal('localStorage', localStorageStub);
vi.stubGlobal('window', { localStorage: localStorageStub });

const { useAuthStore, DEMO_CREDENTIALS, hashPassword, isValidEmail } = await import('./authStore');
const { useOrgStore } = await import('../org/orgStore');
const baseline = useAuthStore.getState();

beforeEach(() => {
  memory.clear();
  useAuthStore.setState(baseline, true);
  useOrgStore.getState().resetWorkspace();
  // Default to offline/static-only fallback unless a test mocks a live backend
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('ECONNREFUSED')));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.stubGlobal('localStorage', localStorageStub);
  vi.stubGlobal('window', { localStorage: localStorageStub });
});

describe('credential helpers', () => {
  it('hashes deterministically and never returns the password', () => {
    expect(hashPassword('demo1234')).toBe(hashPassword('demo1234'));
    expect(hashPassword('demo1234')).not.toBe(hashPassword('demo1235'));
    expect(hashPassword('demo1234')).toMatch(/^[0-9a-f]{16}$/);
    expect(hashPassword('demo1234')).not.toContain('demo1234');
  });

  it('validates email addresses', () => {
    expect(isValidEmail('a@b.co')).toBe(true);
    expect(isValidEmail('  a@b.co  ')).toBe(true);
    expect(isValidEmail('nope')).toBe(false);
    expect(isValidEmail('a@b')).toBe(false);
    expect(isValidEmail('a b@c.co')).toBe(false);
  });
});

describe('demo sign-in', () => {
  it('signs in with the documented demo credentials on the Team plan', async () => {
    const result = await useAuthStore.getState().signIn(DEMO_CREDENTIALS);
    expect(result.ok).toBe(true);
    const user = useAuthStore.getState().user;
    expect(user?.email).toBe(DEMO_CREDENTIALS.email);
    expect(user?.plan).toBe('team');
    expect(useAuthStore.getState().isAuthenticated()).toBe(true);
    expect(useOrgStore.getState().org.name).toBe('Acme Labs');
  });

  it('rejects a wrong password and an unknown email', async () => {
    const wrong = await useAuthStore.getState().signIn({ ...DEMO_CREDENTIALS, password: 'wrong-password' });
    expect(wrong.ok).toBe(false);
    expect(wrong.error).toContain('Incorrect password');
    expect(useAuthStore.getState().user).toBeNull();

    const missing = await useAuthStore.getState().signIn({ email: 'ghost@example.com', password: 'whatever' });
    expect(missing.ok).toBe(false);
    expect(missing.error).toContain('No account found');
  });

  it('is case-insensitive on email', async () => {
    const result = await useAuthStore.getState().signIn({
      email: 'DEMO@REPOSTITCH.DEV',
      password: DEMO_CREDENTIALS.password,
    });
    expect(result.ok).toBe(true);
  });
});

describe('sign-up', () => {
  it('validates name, email, password and duplicates', async () => {
    const s = useAuthStore.getState();
    expect((await s.signUp({ name: '', email: 'a@b.co', password: 'longenough' })).ok).toBe(false);
    expect((await s.signUp({ name: 'A', email: 'bad', password: 'longenough' })).ok).toBe(false);
    expect((await s.signUp({ name: 'A', email: 'a@b.co', password: 'short' })).ok).toBe(false);
    expect((await s.signUp({ name: 'A', email: DEMO_CREDENTIALS.email, password: 'longenough' })).ok).toBe(false);
  });

  it('creates a clean Free personal workspace on offline signup', async () => {
    const result = await useAuthStore.getState().signUp({
      name: ' Ada Lovelace ',
      email: 'Ada@Example.com',
      password: 'analytical-engine',
    });
    expect(result.ok).toBe(true);
    const state = useAuthStore.getState();
    expect(state.user?.name).toBe('Ada Lovelace');
    expect(state.user?.email).toBe('ada@example.com');
    expect(state.user?.plan).toBe('free');
    expect(state.accounts.filter((a) => a.email === 'ada@example.com')).toHaveLength(1);
    expect(state.accounts.find((a) => a.email === 'ada@example.com')?.passwordHash).toBe(
      hashPassword('analytical-engine')
    );

    const orgState = useOrgStore.getState();
    expect(orgState.org.plan).toBe('free');
    expect(orgState.projects).toHaveLength(0);
    expect(orgState.members).toHaveLength(1);
    expect(orgState.aiCreditsUsed).toBe(0);
  });

  it('surfaces backend 409 conflict without creating a local session', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 409,
        json: async () => ({
          error: {
            code: 'conflict',
            message: 'An account with this email already exists.',
          },
        }),
      })
    );

    const result = await useAuthStore.getState().signUp({
      name: 'Ada Lovelace',
      email: 'ada@example.com',
      password: 'analytical-engine',
    });
    expect(result.ok).toBe(false);
    expect(result.error).toBe('An account with this email already exists.');
    expect(useAuthStore.getState().user).toBeNull();
  });
});

describe('OAuth-shaped adapter', () => {
  it('creates a provider account once and reuses it', () => {
    const before = useAuthStore.getState().accounts.length;
    useAuthStore.getState().signInOAuth('github', { name: 'Octo', email: 'octo@example.com' });
    expect(useAuthStore.getState().user?.provider).toBe('github');
    expect(useAuthStore.getState().accounts).toHaveLength(before + 1);

    useAuthStore.getState().signInOAuth('github', { name: 'Octo', email: 'octo@example.com' });
    expect(useAuthStore.getState().accounts).toHaveLength(before + 1);
  });
});

describe('profile and session', () => {
  it('updates the profile and keeps the account record in sync', async () => {
    await useAuthStore.getState().signIn(DEMO_CREDENTIALS);
    useAuthStore.getState().updateProfile({ name: 'Renamed Demo' });
    expect(useAuthStore.getState().user?.name).toBe('Renamed Demo');
    expect(useAuthStore.getState().accounts.find((a) => a.id === 'acct_demo')?.name).toBe('Renamed Demo');
  });

  it('signs out without deleting the account and resets org state', async () => {
    await useAuthStore.getState().signIn(DEMO_CREDENTIALS);
    const accounts = useAuthStore.getState().accounts.length;
    useAuthStore.getState().signOut();
    expect(useAuthStore.getState().user).toBeNull();
    expect(useAuthStore.getState().isAuthenticated()).toBe(false);
    expect(useAuthStore.getState().accounts).toHaveLength(accounts);
    expect(useOrgStore.getState().projects).toHaveLength(0);
    expect(useOrgStore.getState().members).toHaveLength(0);
  });
});
