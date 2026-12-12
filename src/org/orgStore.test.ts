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
  getPeakReposPerProject,
  useOrgStore,
} = await import('./orgStore');
const { useAuthStore } = await import('../auth/authStore');
const baseline = useOrgStore.getState();
const authBaseline = useAuthStore.getState();

beforeEach(() => {
  useOrgStore.setState(baseline, true);
  useAuthStore.setState(authBaseline, true);
});

describe('seeded organization', () => {
  it('starts on a Team plan with members, projects and keys', () => {
    const s = useOrgStore.getState();
    expect(s.org.plan).toBe('team');
    expect(s.members.length).toBe(5);
    expect(s.projects.length).toBe(3);
    expect(s.apiKeys.length).toBe(2);
    expect(s.audit.length).toBeGreaterThan(0);
    expect(s.org.sso.enabled).toBe(false);
    expect(s.org.scim.enabled).toBe(false);
  });
});

describe('member invitations', () => {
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
    expect(project).not.toBeNull();
    expect(project!.slug).toBe('billing-portal');
    expect(useOrgStore.getState().projects[0]?.id).toBe(project!.id);
    expect(useOrgStore.getState().audit[0]?.action).toBe('project.created');

    useOrgStore.getState().deleteProject(project!.id);
    expect(useOrgStore.getState().projects.find((p) => p.id === project!.id)).toBeUndefined();
    expect(useOrgStore.getState().audit[0]?.action).toBe('project.deleted');
  });

  it('stores repoSlugs and presetId when creating a project', () => {
    const project = useOrgStore.getState().addProject({
      name: 'Studio Mix',
      description: 'Test stitch',
      repoSlugs: ['shadcn/ui', 'open-webui'],
      presetId: 'framer',
    });
    expect(project).not.toBeNull();
    expect(project!.repos).toBe(2);
    expect(project!.repoSlugs).toEqual(['shadcn/ui', 'open-webui']);
    expect(project!.presetId).toBe('framer');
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
  it('seeds aiCreditsUsed and derives consistent annual team invoices', () => {
    const s = useOrgStore.getState();
    expect(s.aiCreditsUsed).toBe(DEFAULT_AI_CREDITS_USED);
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
    const legacyState = {
      state: {
        org: {
          ...baseline.org,
          plan: 'pro',
          billingCycle: 'monthly',
        },
        members: baseline.members,
        apiKeys: baseline.apiKeys,
        projects: baseline.projects,
        audit: baseline.audit,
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

describe('RBAC guardrails, auth actor attribution, and complete audit logging', () => {
  function signInAs(email: string, name = 'Test User') {
    useAuthStore.setState({
      user: {
        id: `usr_${email}`,
        name,
        email,
        provider: 'email',
        plan: 'team',
        createdAt: new Date().toISOString(),
      },
    });
  }

  it('blocks a viewer from all 14 mutating actions without modifying state', () => {
    signInAs('liam@acme.dev', 'Liam Okafor');
    const before = useOrgStore.getState();
    const initialPlan = before.org.plan;
    const initialCycle = before.org.billingCycle;
    const initialMembers = before.members.length;
    const initialKeys = before.apiKeys.length;
    const initialProjects = before.projects.length;
    const initialAudit = before.audit.length;

    expect(before.setPlan('enterprise').ok).toBe(false);
    expect(before.setBillingCycle('monthly').ok).toBe(false);
    expect(before.inviteMember({ name: 'New', email: 'new@acme.dev', role: 'viewer' }).ok).toBe(false);
    expect(before.updateMemberRole('mem_3', 'admin').ok).toBe(false);
    expect(before.setMemberStatus('mem_3', 'suspended').ok).toBe(false);
    expect(before.removeMember('mem_3').ok).toBe(false);
    expect(before.createApiKey({ name: 'Viewer Key', scopes: ['projects:read'] }).ok).toBe(false);
    expect(before.revokeApiKey('key_1').ok).toBe(false);
    expect(before.addProject({ name: 'Denied', description: 'Nope' })).toBeNull();
    expect(before.updateProject('proj_1', { name: 'Hacked' }).ok).toBe(false);
    expect(before.deleteProject('proj_1').ok).toBe(false);
    expect(before.updateSso({ enabled: true }).ok).toBe(false);
    expect(before.setScim(true).ok).toBe(false);
    expect(before.clearAudit().ok).toBe(false);

    const after = useOrgStore.getState();
    expect(after.org.plan).toBe(initialPlan);
    expect(after.org.billingCycle).toBe(initialCycle);
    expect(after.members).toHaveLength(initialMembers);
    expect(after.apiKeys).toHaveLength(initialKeys);
    expect(after.projects).toHaveLength(initialProjects);
    expect(after.audit).toHaveLength(initialAudit);
    expect(after.lastPermissionError?.code).toBe('FORBIDDEN');
  });

  it('allows a member to mutate projects with their own actor email, but blocks org/admin/audit actions', () => {
    signInAs('sofia@acme.dev', 'Sofia Ramos');
    const s = useOrgStore.getState();

    // Blocked org/security/billing/member/key/audit actions
    expect(s.setPlan('pro').ok).toBe(false);
    expect(s.setBillingCycle('monthly').ok).toBe(false);
    expect(s.inviteMember({ name: 'X', email: 'x@acme.dev', role: 'viewer' }).ok).toBe(false);
    expect(s.updateMemberRole('mem_4', 'admin').ok).toBe(false);
    expect(s.setMemberStatus('mem_4', 'suspended').ok).toBe(false);
    expect(s.removeMember('mem_4').ok).toBe(false);
    expect(s.createApiKey({ name: 'Key', scopes: ['projects:read'] }).ok).toBe(false);
    expect(s.revokeApiKey('key_1').ok).toBe(false);
    expect(s.updateSso({ enabled: true }).ok).toBe(false);
    expect(s.setScim(true).ok).toBe(false);
    expect(s.clearAudit().ok).toBe(false);

    // Allowed project mutations with active auth email attribution
    const created = useOrgStore.getState().addProject({
      name: 'Member App',
      description: 'Created by Sofia',
    });
    expect(created).not.toBeNull();
    expect(useOrgStore.getState().audit[0]?.actor).toBe('sofia@acme.dev');
    expect(useOrgStore.getState().audit[0]?.action).toBe('project.created');

    const updated = useOrgStore.getState().updateProject(created!.id, {
      description: 'Updated description',
      status: 'live',
    });
    expect(updated.ok).toBe(true);
    expect(useOrgStore.getState().audit[0]?.actor).toBe('sofia@acme.dev');
    expect(useOrgStore.getState().audit[0]?.action).toBe('project.updated');

    const deleted = useOrgStore.getState().deleteProject(created!.id);
    expect(deleted.ok).toBe(true);
    expect(useOrgStore.getState().audit[0]?.actor).toBe('sofia@acme.dev');
    expect(useOrgStore.getState().audit[0]?.action).toBe('project.deleted');
  });

  it('allows admin org mutations attributed to admin email, blocks admin clearAudit, and records reset event for owner clearAudit', () => {
    signInAs('maya@acme.dev', 'Maya Chen');

    expect(useOrgStore.getState().setPlan('pro').ok).toBe(true);
    expect(useOrgStore.getState().audit[0]?.actor).toBe('maya@acme.dev');
    expect(useOrgStore.getState().audit[0]?.action).toBe('billing.plan_changed');

    // Admin cannot clearAudit (owner-only)
    const adminClear = useOrgStore.getState().clearAudit();
    expect(adminClear.ok).toBe(false);
    expect(useOrgStore.getState().audit.length).toBeGreaterThan(1);

    // Owner can clearAudit and leaves a recorded critical reset event
    signInAs('demo@repostitch.dev', 'Demo Builder');
    const ownerClear = useOrgStore.getState().clearAudit();
    expect(ownerClear.ok).toBe(true);
    expect(useOrgStore.getState().audit).toHaveLength(1);
    expect(useOrgStore.getState().audit[0]?.action).toBe('audit.cleared');
    expect(useOrgStore.getState().audit[0]?.actor).toBe('demo@repostitch.dev');
    expect(useOrgStore.getState().audit[0]?.severity).toBe('critical');
  });
});
