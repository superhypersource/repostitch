/**
 * Organization store: team, roles, SSO, SCIM, API keys, projects, audit log.
 * This models the multi-tenant / enterprise surface of the product.
 * Persisted locally so the app is fully demoable without a backend.
 */

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { BillingCycle, PlanId } from '../business/plans';
import { checkSeatLimit, PLANS } from '../business/plans';
import {
  createBackendProject,
  deleteBackendProject,
  fetchBackendProjects,
  updateBackendProject,
} from '../services/apiClient';
import type { DesignPresetId } from '../types/repostitch';

export type Role = 'owner' | 'admin' | 'member' | 'viewer';
export type MemberStatus = 'active' | 'invited' | 'suspended';
export type ProjectStatus = 'draft' | 'live' | 'archived';
export type AuditSeverity = 'info' | 'warning' | 'critical';
export type SsoProvider = 'saml' | 'oidc';

export interface Member {
  id: string;
  name: string;
  email: string;
  role: Role;
  status: MemberStatus;
  avatarUrl?: string;
  joinedAt: string;
  lastActiveAt: string;
}

export interface ApiKey {
  id: string;
  name: string;
  prefix: string;
  scopes: string[];
  createdAt: string;
  lastUsedAt: string | null;
  revoked: boolean;
}

export interface Project {
  id: string;
  name: string;
  slug: string;
  description: string;
  repos: number;
  repoSlugs?: string[];
  presetId?: DesignPresetId;
  status: ProjectStatus;
  hue: number;
  updatedAt: string;
  createdAt: string;
}

export interface AuditEntry {
  id: string;
  actor: string;
  action: string;
  target: string;
  ip: string;
  severity: AuditSeverity;
  at: string;
}

export interface Invoice {
  id: string;
  date: string;
  amount: string;
  status: 'Paid';
  plan: PlanId;
  billingCycle: BillingCycle;
}

export interface SsoConfig {
  enabled: boolean;
  enforced: boolean;
  provider: SsoProvider;
  domain: string;
  metadataUrl: string;
}

export interface ScimConfig {
  enabled: boolean;
  endpoint: string;
  /** One-time bearer token generated on enablement; cleared from the UI after reveal. */
  token?: string;
}

export interface Organization {
  id: string;
  name: string;
  slug: string;
  plan: PlanId;
  billingCycle: BillingCycle;
  seats: number;
  region: string;
  createdAt: string;
  sso: SsoConfig;
  scim: ScimConfig;
}

interface OrgState {
  org: Organization;
  members: Member[];
  apiKeys: ApiKey[];
  projects: Project[];
  audit: AuditEntry[];
  aiCreditsUsed: number;
  invoices: Invoice[];

  // Org & billing
  setPlan: (plan: PlanId) => void;
  setBillingCycle: (cycle: BillingCycle) => void;

  // Members
  inviteMember: (input: { name: string; email: string; role: Role }) => { ok: boolean; error?: string };
  updateMemberRole: (id: string, role: Role) => void;
  setMemberStatus: (id: string, status: MemberStatus) => void;
  removeMember: (id: string) => void;

  // API keys
  createApiKey: (input: { name: string; scopes: string[] }) => { ok: boolean; token?: string; error?: string };
  revokeApiKey: (id: string) => void;

  // Projects
  addProject: (input: {
    name: string;
    description: string;
    status?: ProjectStatus;
    repoSlugs?: string[];
    presetId?: DesignPresetId;
    repos?: number;
  }) => Project;
  updateProject: (
    id: string,
    updates: Partial<Pick<Project, 'name' | 'description' | 'status' | 'repoSlugs' | 'presetId' | 'repos'>>
  ) => void;
  deleteProject: (id: string) => void;
  hydrateProjectsFromServer: () => Promise<boolean>;

  // Enterprise security
  updateSso: (updates: Partial<SsoConfig>) => void;
  setScim: (enabled: boolean) => void;

  // Audit
  appendAudit: (entry: Omit<AuditEntry, 'id' | 'at' | 'ip'> & { ip?: string }) => void;
  clearAudit: () => void;
}

const nowIso = () => new Date().toISOString();
const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();

function slugify(name: string): string {
  return (
    name
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '') || 'project'
  );
}

function uid(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

const SEED_ORG: Organization = {
  id: 'org_acme',
  name: 'Acme Labs',
  slug: 'acme-labs',
  plan: 'team',
  billingCycle: 'annual',
  seats: 25,
  region: 'us-east-1',
  createdAt: daysAgo(210),
  sso: {
    enabled: false,
    enforced: false,
    provider: 'saml',
    domain: 'acme.dev',
    metadataUrl: '',
  },
  scim: { enabled: false, endpoint: 'https://api.repostitch.dev/scim/v2' },
};

const SEED_MEMBERS: Member[] = [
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
  {
    id: 'mem_4',
    name: 'Noah Patel',
    email: 'noah@acme.dev',
    role: 'member',
    status: 'active',
    joinedAt: daysAgo(64),
    lastActiveAt: daysAgo(2),
  },
  {
    id: 'mem_5',
    name: 'Liam Okafor',
    email: 'liam@acme.dev',
    role: 'viewer',
    status: 'invited',
    joinedAt: daysAgo(3),
    lastActiveAt: daysAgo(3),
  },
];

const SEED_PROJECTS: Project[] = [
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
];

const SEED_API_KEYS: ApiKey[] = [
  {
    id: 'key_1',
    name: 'CI / GitHub Actions',
    prefix: 'rsk_live_7f2a',
    scopes: ['projects:read', 'stitch:run'],
    createdAt: daysAgo(40),
    lastUsedAt: daysAgo(0.5),
    revoked: false,
  },
  {
    id: 'key_2',
    name: 'Local CLI',
    prefix: 'rsk_live_c91b',
    scopes: ['projects:read', 'projects:write', 'stitch:run'],
    createdAt: daysAgo(12),
    lastUsedAt: daysAgo(1),
    revoked: false,
  },
];

const SEED_AUDIT: AuditEntry[] = [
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
];

export const DEFAULT_AI_CREDITS_USED = 18;

export function buildInvoicesForPlan(plan: PlanId, billingCycle: BillingCycle): Invoice[] {
  const catalogPlan = PLANS[plan];
  const price = billingCycle === 'monthly' ? catalogPlan.priceMonthly : catalogPlan.priceAnnual;
  if (price === null || price <= 0) {
    return [];
  }

  const amount = `$${price.toFixed(2)}`;
  const dates =
    billingCycle === 'annual'
      ? [
          { id: 'INV-2026-012', date: '2026-12-01' },
          { id: 'INV-2026-011', date: '2025-12-01' },
        ]
      : [
          { id: 'INV-2026-012', date: '2026-12-01' },
          { id: 'INV-2026-011', date: '2026-11-01' },
          { id: 'INV-2026-010', date: '2026-10-01' },
        ];

  return dates.map((entry) => ({
    id: entry.id,
    date: entry.date,
    amount,
    status: 'Paid',
    plan,
    billingCycle,
  }));
}

export function getPeakReposPerProject(projects: Project[]): number {
  return projects.reduce((max, project) => Math.max(max, project.repos), 0);
}

export const ALL_SCOPES = [
  'projects:read',
  'projects:write',
  'stitch:run',
  'org:read',
  'org:write',
  'audit:read',
] as const;

export const useOrgStore = create<OrgState>()(
  persist(
    (set, get) => ({
      org: SEED_ORG,
      members: SEED_MEMBERS,
      apiKeys: SEED_API_KEYS,
      projects: SEED_PROJECTS,
      audit: SEED_AUDIT,
      aiCreditsUsed: DEFAULT_AI_CREDITS_USED,
      invoices: buildInvoicesForPlan(SEED_ORG.plan, SEED_ORG.billingCycle),

      setPlan: (plan) => {
        set((state) => ({
          org: { ...state.org, plan },
          invoices: buildInvoicesForPlan(plan, state.org.billingCycle),
        }));
        get().appendAudit({
          actor: 'demo@repostitch.dev',
          action: 'billing.plan_changed',
          target: plan,
          severity: 'warning',
        });
      },

      setBillingCycle: (billingCycle) => {
        set((state) => ({
          org: { ...state.org, billingCycle },
          invoices: buildInvoicesForPlan(state.org.plan, billingCycle),
        }));
        get().appendAudit({
          actor: 'demo@repostitch.dev',
          action: 'billing.cycle_changed',
          target: billingCycle,
          severity: 'info',
        });
      },

      inviteMember: ({ name, email, role }) => {
        const normalized = email.trim().toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
          return { ok: false, error: 'Enter a valid email address.' };
        }
        if (get().members.some((m) => m.email === normalized)) {
          return { ok: false, error: 'That person is already a member.' };
        }
        const seatBlock = checkSeatLimit(get().org.plan, get().members.length);
        if (seatBlock) {
          return { ok: false, error: seatBlock };
        }
        const member: Member = {
          id: uid('mem'),
          name: name.trim() || normalized.split('@')[0],
          email: normalized,
          role,
          status: 'invited',
          joinedAt: nowIso(),
          lastActiveAt: nowIso(),
        };
        set((state) => ({
          members: [...state.members, member],
          org: { ...state.org, seats: state.members.length + 1 },
        }));
        get().appendAudit({
          actor: 'demo@repostitch.dev',
          action: 'member.invited',
          target: normalized,
          severity: 'info',
        });
        return { ok: true };
      },

      updateMemberRole: (id, role) => {
        set((state) => ({
          members: state.members.map((m) => (m.id === id ? { ...m, role } : m)),
        }));
        const member = get().members.find((m) => m.id === id);
        get().appendAudit({
          actor: 'demo@repostitch.dev',
          action: 'member.role_changed',
          target: `${member?.email ?? id} → ${role}`,
          severity: role === 'admin' || role === 'owner' ? 'warning' : 'info',
        });
      },

      setMemberStatus: (id, status) => {
        set((state) => ({
          members: state.members.map((m) => (m.id === id ? { ...m, status } : m)),
        }));
        const member = get().members.find((m) => m.id === id);
        get().appendAudit({
          actor: 'demo@repostitch.dev',
          action: `member.${status}`,
          target: member?.email ?? id,
          severity: status === 'suspended' ? 'critical' : 'info',
        });
      },

      removeMember: (id) => {
        const member = get().members.find((m) => m.id === id);
        set((state) => ({
          members: state.members.filter((m) => m.id !== id),
          org: { ...state.org, seats: Math.max(1, state.members.length - 1) },
        }));
        get().appendAudit({
          actor: 'demo@repostitch.dev',
          action: 'member.removed',
          target: member?.email ?? id,
          severity: 'warning',
        });
      },

      createApiKey: ({ name, scopes }) => {
        if (!name.trim()) return { ok: false, error: 'Give the key a name.' };
        if (scopes.length === 0) return { ok: false, error: 'Select at least one scope.' };
        const raw = Array.from({ length: 24 }, () =>
          'abcdefghijklmnopqrstuvwxyz0123456789'.charAt(Math.floor(Math.random() * 36))
        ).join('');
        const token = `rsk_live_${raw}`;
        const key: ApiKey = {
          id: uid('key'),
          name: name.trim(),
          prefix: `${token.slice(0, 14)}…`,
          scopes,
          createdAt: nowIso(),
          lastUsedAt: null,
          revoked: false,
        };
        set((state) => ({ apiKeys: [key, ...state.apiKeys] }));
        get().appendAudit({
          actor: 'demo@repostitch.dev',
          action: 'apikey.created',
          target: key.name,
          severity: 'info',
        });
        return { ok: true, token };
      },

      revokeApiKey: (id) => {
        set((state) => ({
          apiKeys: state.apiKeys.map((k) => (k.id === id ? { ...k, revoked: true } : k)),
        }));
        const key = get().apiKeys.find((k) => k.id === id);
        get().appendAudit({
          actor: 'demo@repostitch.dev',
          action: 'apikey.revoked',
          target: key?.name ?? id,
          severity: 'warning',
        });
      },

      addProject: ({ name, description, status = 'draft', repoSlugs, presetId, repos }) => {
        const cleanSlugs = repoSlugs?.map((s) => s.trim()).filter(Boolean);
        const project: Project = {
          id: uid('proj'),
          name: name.trim() || 'Untitled project',
          slug: slugify(name),
          description: description.trim(),
          repos: cleanSlugs ? cleanSlugs.length : (repos ?? 0),
          ...(cleanSlugs && cleanSlugs.length > 0 ? { repoSlugs: cleanSlugs } : {}),
          ...(presetId ? { presetId } : {}),
          status,
          hue: Math.floor(Math.random() * 360),
          updatedAt: nowIso(),
          createdAt: nowIso(),
        };
        set((state) => ({ projects: [project, ...state.projects] }));
        get().appendAudit({
          actor: 'demo@repostitch.dev',
          action: 'project.created',
          target: project.slug,
          severity: 'info',
        });
        void createBackendProject<Project>({
          name: project.name,
          description: project.description,
          repoSlugs: project.repoSlugs,
          presetId: project.presetId,
          status: project.status,
        }).then((remote) => {
          if (remote && remote.id && remote.id !== project.id) {
            set((state) => ({
              projects: state.projects.map((p) => (p.id === project.id ? { ...p, id: remote.id } : p)),
            }));
          }
        });
        return project;
      },

      updateProject: (id, updates) => {
        const cleanSlugs = updates.repoSlugs?.map((s) => s.trim()).filter(Boolean);
        const nextName =
          updates.name !== undefined ? updates.name.trim() || 'Untitled project' : undefined;
        const nextDescription =
          updates.description !== undefined ? updates.description.trim() : undefined;
        const normalizedUpdates: Partial<Project> = {
          ...updates,
          ...(nextName !== undefined ? { name: nextName, slug: slugify(nextName) } : {}),
          ...(nextDescription !== undefined ? { description: nextDescription } : {}),
          ...(cleanSlugs !== undefined ? { repoSlugs: cleanSlugs, repos: cleanSlugs.length } : {}),
        };
        set((state) => ({
          projects: state.projects.map((p) =>
            p.id === id ? { ...p, ...normalizedUpdates, updatedAt: nowIso() } : p
          ),
        }));
        void updateBackendProject<Project>(id, {
          ...(nextName !== undefined ? { name: nextName } : {}),
          ...(nextDescription !== undefined ? { description: nextDescription } : {}),
          ...(cleanSlugs !== undefined ? { repoSlugs: cleanSlugs } : {}),
          ...(updates.presetId !== undefined ? { presetId: updates.presetId } : {}),
          ...(updates.status !== undefined ? { status: updates.status } : {}),
        }).then((remote) => {
          if (remote && remote.id) {
            set((state) => ({
              projects: state.projects.map((p) => (p.id === id ? { ...p, ...remote } : p)),
            }));
          }
        });
      },

      deleteProject: (id) => {
        const project = get().projects.find((p) => p.id === id);
        set((state) => ({ projects: state.projects.filter((p) => p.id !== id) }));
        get().appendAudit({
          actor: 'demo@repostitch.dev',
          action: 'project.deleted',
          target: project?.slug ?? id,
          severity: 'warning',
        });
        void deleteBackendProject(id);
      },

      hydrateProjectsFromServer: async () => {
        const remoteProjects = await fetchBackendProjects<Project>();
        if (!remoteProjects) return false;
        set({ projects: remoteProjects });
        return true;
      },

      updateSso: (updates) => {
        set((state) => ({ org: { ...state.org, sso: { ...state.org.sso, ...updates } } }));
        get().appendAudit({
          actor: 'demo@repostitch.dev',
          action: 'security.sso_updated',
          target: Object.keys(updates).join(', '),
          severity: 'critical',
        });
      },

      setScim: (enabled) => {
        const token = enabled
          ? `scim_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`
          : undefined;
        set((state) => ({
          org: { ...state.org, scim: { ...state.org.scim, enabled, token } },
        }));
        get().appendAudit({
          actor: 'demo@repostitch.dev',
          action: `security.scim_${enabled ? 'enabled' : 'disabled'}`,
          target: 'SCIM',
          severity: 'critical',
        });
      },

      appendAudit: (entry) =>
        set((state) => ({
          audit: [
            {
              id: uid('aud'),
              at: nowIso(),
              ip: entry.ip ?? '198.51.100.7',
              ...entry,
            },
            ...state.audit,
          ].slice(0, 200),
        })),

      clearAudit: () => set({ audit: [] }),
    }),
    {
      name: 'repostitch.org.v1',
      merge: (persistedState, currentState) => {
        const persisted = (persistedState ?? {}) as Partial<OrgState>;
        const mergedOrg: Organization = {
          ...currentState.org,
          ...(persisted.org ?? {}),
          sso: {
            ...currentState.org.sso,
            ...(persisted.org?.sso ?? {}),
          },
          scim: {
            ...currentState.org.scim,
            ...(persisted.org?.scim ?? {}),
          },
        };
        const aiCreditsUsed =
          typeof persisted.aiCreditsUsed === 'number' && Number.isFinite(persisted.aiCreditsUsed)
            ? persisted.aiCreditsUsed
            : DEFAULT_AI_CREDITS_USED;
        const invoices = buildInvoicesForPlan(mergedOrg.plan, mergedOrg.billingCycle);

        return {
          ...currentState,
          ...persisted,
          org: mergedOrg,
          aiCreditsUsed,
          invoices,
        };
      },
    }
  )
);

export { slugify };