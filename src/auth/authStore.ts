/**
 * Authentication store (client-side adapter).
 *
 * This is a local-first reference adapter: accounts and sessions persist to
 * localStorage so the product is fully demoable with zero backend. Swap the
 * `signIn`/`signUp` bodies for your API or OIDC flow to go live.
 */

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { PlanId } from '../business/plans';
import { loginWithBackend, logoutBackend, signupWithBackend } from '../services/apiClient';

export type AuthProvider = 'email' | 'github' | 'google';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  avatarUrl?: string;
  provider: AuthProvider;
  plan: PlanId;
  createdAt: string;
}

interface AccountRecord {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  provider: AuthProvider;
  createdAt: string;
}

export interface AuthResult {
  ok: boolean;
  error?: string;
}

interface AuthState {
  user: AuthUser | null;
  accounts: AccountRecord[];
  signUp: (input: { name: string; email: string; password: string }) => AuthResult;
  signIn: (input: { email: string; password: string; provider?: AuthProvider }) => AuthResult;
  signInOAuth: (
    provider: Exclude<AuthProvider, 'email'>,
    profile?: { name: string; email: string },
  ) => void;
  signOut: () => void;
  updateProfile: (
    updates: Partial<Pick<AuthUser, 'name' | 'email' | 'avatarUrl' | 'plan'>>,
  ) => void;
  isAuthenticated: () => boolean;
}

/** Deterministic non-cryptographic hash — demo only, never use for real auth. */
export function hashPassword(password: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < password.length; i++) {
    const ch = password.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

const SEED_EMAIL = 'demo@repostitch.dev';
const SEED_PASSWORD = 'demo1234';

const SEED_ACCOUNT: AccountRecord = {
  id: 'acct_demo',
  name: 'Demo Builder',
  email: SEED_EMAIL,
  passwordHash: hashPassword(SEED_PASSWORD),
  provider: 'email',
  createdAt: new Date('2026-01-05T09:00:00Z').toISOString(),
};

export const DEMO_CREDENTIALS = { email: SEED_EMAIL, password: SEED_PASSWORD };

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      user: null,
      accounts: [SEED_ACCOUNT],

      signUp: ({ name, email, password }) => {
        const normalized = normalizeEmail(email);
        if (!name.trim()) return { ok: false, error: 'Please enter your name.' };
        if (!isValidEmail(normalized)) return { ok: false, error: 'Enter a valid email address.' };
        if (password.length < 8)
          return { ok: false, error: 'Password must be at least 8 characters.' };
        if (get().accounts.some((a) => a.email === normalized)) {
          return {
            ok: false,
            error: 'An account with this email already exists. Sign in instead.',
          };
        }

        const account: AccountRecord = {
          id: `acct_${Date.now().toString(36)}`,
          name: name.trim(),
          email: normalized,
          passwordHash: hashPassword(password),
          provider: 'email',
          createdAt: new Date().toISOString(),
        };
        const user: AuthUser = {
          id: account.id,
          name: account.name,
          email: account.email,
          provider: 'email',
          plan: 'free',
          createdAt: account.createdAt,
        };
        set((state) => ({ accounts: [...state.accounts, account], user }));
        void signupWithBackend({ name: account.name, email: account.email, password });
        return { ok: true };
      },

      signIn: ({ email, password }) => {
        const normalized = normalizeEmail(email);
        const account = get().accounts.find((a) => a.email === normalized);
        if (!account) {
          return {
            ok: false,
            error: 'No account found for that email. Create one to get started.',
          };
        }
        if (account.passwordHash !== hashPassword(password)) {
          return { ok: false, error: 'Incorrect password. Try again.' };
        }
        const user: AuthUser = {
          id: account.id,
          name: account.name,
          email: account.email,
          provider: account.provider,
          plan: account.email === SEED_EMAIL ? 'team' : 'free',
          createdAt: account.createdAt,
        };
        set({ user });
        void loginWithBackend({ email: account.email, password });
        return { ok: true };
      },

      signInOAuth: (provider, profile) => {
        const email = normalizeEmail(profile?.email ?? `${provider}.user@repostitch.dev`);
        const existing = get().accounts.find((a) => a.email === email);
        const account: AccountRecord = existing ?? {
          id: `acct_${provider}_${Date.now().toString(36)}`,
          name: profile?.name ?? (provider === 'github' ? 'GitHub User' : 'Google User'),
          email,
          passwordHash: hashPassword(`${provider}:${email}`),
          provider,
          createdAt: new Date().toISOString(),
        };
        const user: AuthUser = {
          id: account.id,
          name: account.name,
          email: account.email,
          provider,
          plan: email === SEED_EMAIL ? 'team' : 'free',
          createdAt: account.createdAt,
        };
        set((state) => ({
          accounts: state.accounts.some((a) => a.email === email)
            ? state.accounts
            : [...state.accounts, account],
          user,
        }));
      },

      signOut: () => {
        set({ user: null });
        void logoutBackend();
      },

      updateProfile: (updates) =>
        set((state) => {
          if (!state.user) return state;
          const nextUser = { ...state.user, ...updates };
          return {
            user: nextUser,
            accounts: state.accounts.map((a) =>
              a.id === nextUser.id
                ? { ...a, name: nextUser.name, email: normalizeEmail(nextUser.email) }
                : a,
            ),
          };
        }),

      isAuthenticated: () => Boolean(get().user),
    }),
    {
      name: 'repostitch.auth.v1',
      partialize: (state) => ({ user: state.user, accounts: state.accounts }),
    },
  ),
);

export const AUTH_STORAGE_KEY = 'repostitch.auth.v1';
