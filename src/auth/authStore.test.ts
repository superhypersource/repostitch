import { beforeEach, describe, expect, it, vi } from 'vitest';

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
const baseline = useAuthStore.getState();

beforeEach(() => {
  useAuthStore.setState(baseline, true);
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
  it('signs in with the documented demo credentials on the Team plan', () => {
    const result = useAuthStore.getState().signIn(DEMO_CREDENTIALS);
    expect(result.ok).toBe(true);
    const user = useAuthStore.getState().user;
    expect(user?.email).toBe(DEMO_CREDENTIALS.email);
    expect(user?.plan).toBe('team');
    expect(useAuthStore.getState().isAuthenticated()).toBe(true);
  });

  it('rejects a wrong password and an unknown email with matching field targets', () => {
    const wrong = useAuthStore.getState().signIn({ ...DEMO_CREDENTIALS, password: 'wrong-password' });
    expect(wrong.ok).toBe(false);
    expect(wrong.field).toBe('password');
    expect(wrong.error).toContain('Incorrect password');
    expect(useAuthStore.getState().user).toBeNull();

    const missing = useAuthStore.getState().signIn({ email: 'ghost@example.com', password: 'whatever' });
    expect(missing.ok).toBe(false);
    expect(missing.field).toBe('email');
    expect(missing.error).toContain('No account found');
  });

  it('is case-insensitive on email', () => {
    const result = useAuthStore.getState().signIn({
      email: 'DEMO@REPOSTITCH.DEV',
      password: DEMO_CREDENTIALS.password,
    });
    expect(result.ok).toBe(true);
  });
});

describe('sign-up', () => {
  it('validates name, email, password and duplicates with matching field targets', () => {
    const s = useAuthStore.getState();
    const emptyName = s.signUp({ name: '', email: 'a@b.co', password: 'longenough' });
    expect(emptyName.ok).toBe(false);
    expect(emptyName.field).toBe('name');

    const badEmail = s.signUp({ name: 'A', email: 'bad', password: 'longenough' });
    expect(badEmail.ok).toBe(false);
    expect(badEmail.field).toBe('email');

    const shortPass = s.signUp({ name: 'A', email: 'a@b.co', password: 'short' });
    expect(shortPass.ok).toBe(false);
    expect(shortPass.field).toBe('password');

    const dupEmail = s.signUp({ name: 'A', email: DEMO_CREDENTIALS.email, password: 'longenough' });
    expect(dupEmail.ok).toBe(false);
    expect(dupEmail.field).toBe('email');
  });

  it('creates a Free account and signs the user in', () => {
    const result = useAuthStore.getState().signUp({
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
  });
});

describe('OAuth-shaped adapter', () => {
  it('rejects OAuth calls without a verified profile and does not create fallback accounts', () => {
    const before = useAuthStore.getState().accounts.length;
    const gh = useAuthStore.getState().signInOAuth('github');
    expect(gh.ok).toBe(false);
    expect(gh.field).toBe('form');
    expect(gh.error).toContain('GitHub');

    const google = useAuthStore.getState().signInOAuth('google');
    expect(google.ok).toBe(false);
    expect(google.field).toBe('form');
    expect(google.error).toContain('Google');

    const invalidProfile = useAuthStore.getState().signInOAuth('github', { name: '  ', email: 'not-an-email' });
    expect(invalidProfile.ok).toBe(false);
    expect(invalidProfile.field).toBe('form');

    expect(useAuthStore.getState().user).toBeNull();
    expect(useAuthStore.getState().accounts).toHaveLength(before);
    expect(useAuthStore.getState().accounts.some((a) => a.email === 'github.user@repostitch.dev')).toBe(false);
    expect(useAuthStore.getState().accounts.some((a) => a.email === 'google.user@repostitch.dev')).toBe(false);
  });

  it('creates a provider account once and reuses it when a verified profile is provided', () => {
    const before = useAuthStore.getState().accounts.length;
    const first = useAuthStore.getState().signInOAuth('github', { name: 'Octo', email: 'octo@example.com' });
    expect(first.ok).toBe(true);
    expect(useAuthStore.getState().user?.provider).toBe('github');
    expect(useAuthStore.getState().accounts).toHaveLength(before + 1);

    const second = useAuthStore.getState().signInOAuth('github', { name: 'Octo', email: 'octo@example.com' });
    expect(second.ok).toBe(true);
    expect(useAuthStore.getState().accounts).toHaveLength(before + 1);
  });
});

describe('profile and session', () => {
  it('updates the profile and keeps the account record in sync', () => {
    useAuthStore.getState().signIn(DEMO_CREDENTIALS);
    useAuthStore.getState().updateProfile({ name: 'Renamed Demo' });
    expect(useAuthStore.getState().user?.name).toBe('Renamed Demo');
    expect(useAuthStore.getState().accounts.find((a) => a.id === 'acct_demo')?.name).toBe('Renamed Demo');
  });

  it('signs out without deleting the account', () => {
    useAuthStore.getState().signIn(DEMO_CREDENTIALS);
    const accounts = useAuthStore.getState().accounts.length;
    useAuthStore.getState().signOut();
    expect(useAuthStore.getState().user).toBeNull();
    expect(useAuthStore.getState().isAuthenticated()).toBe(false);
    expect(useAuthStore.getState().accounts).toHaveLength(accounts);
  });
});
