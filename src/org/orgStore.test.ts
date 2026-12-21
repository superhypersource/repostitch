import { beforeEach, describe, expect, it, vi } from 'vitest';

// Zustand's persist middleware touches localStorage at import time. Provide a
// tiny in-memory implementation so the store can be unit-tested in Node.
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
// Zustand's default storage is `() => window.localStorage`, so the browser
// global must exist as well as `localStorage`.
vi.stubGlobal('window', { localStorage: localStorageStub });

const {
  buildInvoicesForPlan,
  DEFAULT_AI_CREDITS_USED,
  DEMO_AI_CREDITS_USED,
  getPeakReposPerProject,
  useOrgStore,
} = await import('./orgStore');
const { SESSION_TOKEN_KEY } = await import('../services/apiClient');
const baseline = useOrgStore.getState();

beforeEach(() => {
  memory.clear();
  useOrgStore.setState(baseline, true);
});

describe('clean personal workspace baseline & demo workspace', () => {
  it('starts on a clean Free plan with 0 projects, 0 members, and 0 AI credits', () => {
    const s = useOrgStore.getState();
    expect(s.org.plan).toBe('free');
    expect(s.org.billingCycle).toBe('monthly');
    expect(s.members).toHaveLength(0);
    expect(s.projects).toHaveLength(0);
    expect(s.apiKeys).toHaveLength(0);
    expect(s.audit).toHaveLength(0);
    expect(s.aiCreditsUsed).toBe(0);
    expect(s.invoices).toEqual([]);
  });

  it('loads the Acme Labs demo workspace explicitly via loadDemoWorkspace', () => {
    useOrgStore.getState().loadDemoWorkspace();
    const s = useOrgStore.getState();
    expect(s.org.plan).toBe('team');
    expect(s.members.length).toBe(5);
    expect(s.projects.length).toBe(3);
    expect(s.apiKeys.length).toBe(2);
    expect(s.audit.length).toBeGreaterThan(0);
    expect(s.aiCreditsUsed).toBe(DEMO_AI_CREDITS_USED);
    expect(s.org.sso.enabled).toBe(false);
    expect(s.org.scim.enabled).toBe(false);
  });

  it('reports auth_required when hydrating without a session token', async () => {
    const status = await useOrgStore.getState().hydrateWorkspaceFromServer();
    expect(status).toBe('auth_required');
    expect(useOrgStore.getState().syncStatus).toBe('auth_required');
  });

  it('hydrates org, projects, members, keys, and audit when bearer token is valid', async () => {
    localStorageStub.setItem(SESSION_TOKEN_KEY, 'rs_sess_test');
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (url.endsWith('/projects')) {
        return { ok: true, status: 200, json: async () => ({ data: [] }) };
      }
      if (url.endsWith('/org')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            data: {
              ...baseline.org,
              id: 'org_ada',
              name: "Ada's Workspace",
              plan: 'free',
              billingCycle: 'monthly',
              seats: 1,
              aiCreditsUsed: 0,
            },
          }),
        };
      }
      if (url.endsWith('/org/members')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            data: [
              {
                id: 'mem_ada',
                name: 'Ada Lovelace',
                email: 'ada@example.com',
                role: 'owner',
                status: 'active',
                joinedAt: new Date().toISOString(),
                lastActiveAt: new Date().toISOString(),
              },
            ],
          }),
        };
      }
      return { ok: true, status: 200, json: async () => ({ data: [] }) };
    });
    vi.stubGlobal('fetch', fetchMock);

    const status = await useOrgStore.getState().hydrateWorkspaceFromServer();
    expect(status).toBe('synced');
    const s = useOrgStore.getState();
    expect(s.syncStatus).toBe('synced');
    expect(s.org.name).toBe("Ada's Workspace");
    expect(s.projects).toHaveLength(0);
    expect(s.members).toHaveLength(1);
    expect(s.aiCreditsUsed).toBe(0);
  });
});

describe('member invitations', () => {
  beforeEach(() => {
    useOrgStore.getState().loadDemoWorkspace();
  });

  it('adds a member, bumps seats and writes an audit entry', () => {
    const before = useOrgStore.getState();
    const result = before.inviteMember({ name: 'Ada', email: 'ADA@example.com', role: 'admin' });
    expect(result.ok).toBe(true);

    const after = useOrgStore.getState();
    expect(after.members).toHaveLength(before.members.length + 1);
    const added = after.members.find((m) => m.email === 'ada@example.com');
    expect(added?.role).toBe('admin');
    expect(added?.status).toBe('invited');
    expect(after.org.seats).toBe(after.members.length);
    expect(after.audit[0]?.action).toBe('member.invited');
    expect(after.audit[0]?.target).toBe('ada@example.com');
  });

  it('rejects invalid and duplicate emails', () => {
    const s = useOrgStore.getState();
    expect(s.inviteMember({ name: 'Bad', email: 'nope', role: 'member' }).ok).toBe(false);
    expect(s.inviteMember({ name: 'Dup', email: 'maya@acme.dev', role: 'member' })).toEqual({
      ok: false,
      error: 'That person is already a member.',
    });
  });

  it('enforces the seat entitlement in the store, not just the UI', () => {
    useOrgStore.getState().setPlan('free');
    const result = useOrgStore.getState().inviteMember({
      name: 'Over',
      email: 'over@example.com',
      role: 'member',
    });
    expect(result.ok).toBe(false);
    expect(result.error).toContain('1 seats');
    expect(useOrgStore.getState().members).toHaveLength(5);
  });

  it('updates roles and status with the right audit severity', () => {
    const s = useOrgStore.getState();
    const member = s.members.find((m) => m.role === 'member');
    expect(member).toBeDefined();
    s.updateMemberRole(member!.id, 'admin');
    expect(useOrgStore.getState().members.find((m) => m.id === member!.id)?.role).toBe('admin');
    expect(useOrgStore.getState().audit[0]?.severity).toBe('warning');

    s.setMemberStatus(member!.id, 'suspended');
    expect(useOrgStore.getState().members.find((m) => m.id === member!.id)?.status).toBe('suspended');
    expect(useOrgStore.getState().audit[0]?.severity).toBe('critical');
  });

  it('removes a member and never drops below one seat', () => {
    const s = useOrgStore.getState();
    const first = s.members[0];
    s.removeMember(first.id);
    expect(useOrgStore.getState().members.find((m) => m.id === first.id)).toBeUndefined();
    expect(useOrgStore.getState().org.seats).toBeGreaterThanOrEqual(1);
  });
});

describe('API keys', () => {
  beforeEach(() => {
    useOrgStore.getState().loadDemoWorkspace();
  });

  it('mints a scoped token exactly once and audits it', () => {
    const result = useOrgStore.getState().createApiKey({
      name: 'CI',
      scopes: ['projects:read', 'stitch:run'],
    });
    expect(result.ok).toBe(true);
    expect(result.token).toMatch(/^rsk_live_[a-z0-9]{24}$/);
    const key = useOrgStore.getState().apiKeys[0];
    expect(key.name).toBe('CI');
    expect(key.scopes).toEqual(['projects:read', 'stitch:run']);
    expect(key.revoked).toBe(false);
    expect(useOrgStore.getState().audit[0]?.action).toBe('apikey.created');
  });

  it('rejects keys with no name or no scopes', () => {
    const s = useOrgStore.getState();
    expect(s.createApiKey({ name: '  ', scopes: ['org:read'] }).ok).toBe(false);
    expect(s.createApiKey({ name: 'No scopes', scopes: [] }).ok).toBe(false);
  });

  it('revokes without deleting the record', () => {
    const key = useOrgStore.getState().apiKeys[0];
    useOrgStore.getState().revokeApiKey(key.id);
    const after = useOrgStore.getState().apiKeys.find((k) => k.id === key.id);
    expect(after?.revoked).toBe(true);
    expect(useOrgStore.getState().audit[0]?.action).toBe('apikey.revoked');
  });
});

describe('projects', () => {
  it('creates a slugged project and can delete it', () => {
    const project = useOrgStore.getState().addProject({
      name: 'Billing Portal!',
      description: 'Invoices and seats',
    });
    expect(project.slug).toBe('billing-portal');
    expect(useOrgStore.getState().projects[0]?.id).toBe(project.id);
    expect(useOrgStore.getState().audit[0]?.action).toBe('project.created');

    useOrgStore.getState().deleteProject(project.id);
    expect(useOrgStore.getState().projects.find((p) => p.id === project.id)).toBeUndefined();
    expect(useOrgStore.getState().audit[0]?.action).toBe('project.deleted');
  });

  it('stores repoSlugs and presetId when creating a project', () => {
    const project = useOrgStore.getState().addProject({
      name: 'Studio Mix',
      description: 'Test stitch',
      repoSlugs: ['shadcn/ui', 'open-webui'],
      presetId: 'framer',
    });
    expect(project.repos).toBe(2);
    expect(project.repoSlugs).toEqual(['shadcn/ui', 'open-webui']);
    expect(project.presetId).toBe('framer');
  });
});

describe('enterprise security', () => {
  it('reveals a SCIM token once on enablement and clears it on disable', () => {
    const s = useOrgStore.getState();
    s.setScim(true);
    expect(useOrgStore.getState().org.scim.enabled).toBe(true);
    expect(useOrgStore.getState().org.scim.token).toMatch(/^scim_[a-z0-9]+$/);
    expect(useOrgStore.getState().audit[0]?.action).toBe('security.scim_enabled');

    useOrgStore.getState().setScim(false);
    expect(useOrgStore.getState().org.scim.enabled).toBe(false);
    expect(useOrgStore.getState().org.scim.token).toBeUndefined();
    expect(useOrgStore.getState().audit[0]?.action).toBe('security.scim_disabled');
  });

  it('merges SSO settings and audits the change as critical', () => {
    useOrgStore.getState().updateSso({ enabled: true, domain: 'acme.dev', provider: 'oidc' });
    const sso = useOrgStore.getState().org.sso;
    expect(sso.enabled).toBe(true);
    expect(sso.provider).toBe('oidc');
    expect(useOrgStore.getState().audit[0]?.action).toBe('security.sso_updated');
    expect(useOrgStore.getState().audit[0]?.severity).toBe('critical');
  });
});

describe('plan changes', () => {
  it('records plan and cycle changes in the audit log', () => {
    useOrgStore.getState().setPlan('enterprise');
    expect(useOrgStore.getState().org.plan).toBe('enterprise');
    expect(useOrgStore.getState().audit[0]?.action).toBe('billing.plan_changed');

    useOrgStore.getState().setBillingCycle('monthly');
    expect(useOrgStore.getState().org.billingCycle).toBe('monthly');
    expect(useOrgStore.getState().audit[0]?.action).toBe('billing.cycle_changed');
  });

  it('caps the audit log at 200 entries', () => {
    for (let i = 0; i < 210; i += 1) {
      useOrgStore.getState().appendAudit({ actor: 'test', action: 'noise', target: String(i), severity: 'info' });
    }
    expect(useOrgStore.getState().audit).toHaveLength(200);
  });
});

describe('billing usage and plan-aware invoices', () => {
  beforeEach(() => {
    useOrgStore.getState().loadDemoWorkspace();
  });

  it('seeds demo aiCreditsUsed and derives consistent annual team invoices', () => {
    const s = useOrgStore.getState();
    expect(s.aiCreditsUsed).toBe(DEMO_AI_CREDITS_USED);
    expect(s.invoices).toHaveLength(2);
    expect(s.invoices.every((inv) => inv.amount === '$390.00')).toBe(true);
    expect(s.invoices.every((inv) => inv.plan === 'team' && inv.billingCycle === 'annual')).toBe(true);
  });

  it('updates invoices consistently when toggling billing cycle and switching plans', () => {
    useOrgStore.getState().setBillingCycle('monthly');
    let invoices = useOrgStore.getState().invoices;
    expect(invoices).toHaveLength(3);
    expect(invoices.every((inv) => inv.amount === '$39.00')).toBe(true);

    useOrgStore.getState().setPlan('pro');
    invoices = useOrgStore.getState().invoices;
    expect(invoices).toHaveLength(3);
    expect(invoices.every((inv) => inv.amount === '$19.00')).toBe(true);

    useOrgStore.getState().setBillingCycle('annual');
    invoices = useOrgStore.getState().invoices;
    expect(invoices).toHaveLength(2);
    expect(invoices.every((inv) => inv.amount === '$190.00')).toBe(true);

    useOrgStore.getState().setPlan('free');
    expect(useOrgStore.getState().invoices).toEqual([]);

    useOrgStore.getState().setPlan('enterprise');
    expect(useOrgStore.getState().invoices).toEqual([]);
  });

  it('computes peak repos per project from stored projects', () => {
    expect(getPeakReposPerProject([])).toBe(0);
    expect(getPeakReposPerProject(useOrgStore.getState().projects)).toBe(3);

    useOrgStore.getState().addProject({
      name: 'Mega Stitch',
      description: 'Five repos combined',
      repoSlugs: ['a/1', 'a/2', 'a/3', 'a/4', 'a/5'],
    });
    expect(getPeakReposPerProject(useOrgStore.getState().projects)).toBe(5);
  });

  it('migrates legacy persisted storage without aiCreditsUsed or invoices cleanly', async () => {
    const demoState = useOrgStore.getState();
    const legacyState = {
      state: {
        org: {
          ...demoState.org,
          plan: 'pro',
          billingCycle: 'monthly',
        },
        members: demoState.members,
        apiKeys: demoState.apiKeys,
        projects: demoState.projects,
        audit: demoState.audit,
      },
      version: 0,
    };
    localStorageStub.setItem('repostitch.org.v1', JSON.stringify(legacyState));
    await useOrgStore.persist.rehydrate();

    const migrated = useOrgStore.getState();
    expect(migrated.aiCreditsUsed).toBe(DEFAULT_AI_CREDITS_USED);
    expect(migrated.org.plan).toBe('pro');
    expect(migrated.org.billingCycle).toBe('monthly');
    expect(migrated.invoices).toEqual(buildInvoicesForPlan('pro', 'monthly'));
  });
});
