import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { AppShell } from '../../components/layout/AppShell';
import { CheckoutConfirmationModal } from '../../components/modals/CheckoutConfirmationModal';
import { Icon } from '../../components/ui/Icon';
import { useAuthStore } from '../../auth/authStore';
import { getApiSessionToken } from '../../services/apiClient';
import {
  ALL_SCOPES,
  getPeakReposPerProject,
  useOrgStore,
  type ApiKey,
  type Invoice,
  type Member,
  type Role,
} from '../../org/orgStore';
import {
  checkSeatLimit,
  formatLimit,
  formatPrice,
  formatPriceSuffix,
  getLimit,
  isUnlimited,
  PLANS,
  PLAN_ORDER,
  planHasFeature,
  type BillingCycle,
  type PlanId,
} from '../../business/plans';
import { downloadInvoiceReceipt } from '../../business/receiptPdf';
import {
  Badge,
  Button,
  Card,
  Dialog,
  Input,
  Mono,
  StatusDot,
  Title,
} from '../../design-system';
import { relativeTime } from '../../lib/format';

type TabKey = 'account' | 'team' | 'billing' | 'sso' | 'audit' | 'api';

const TABS: Array<{ key: TabKey; label: string; description: string }> = [
  { key: 'account', label: 'Account', description: 'Your profile and session.' },
  { key: 'team', label: 'Team', description: 'Members, roles and invitations.' },
  { key: 'billing', label: 'Billing & plan', description: 'Plan, cycle, usage and invoices.' },
  { key: 'sso', label: 'SSO & SCIM', description: 'Enterprise identity and provisioning.' },
  { key: 'audit', label: 'Audit log', description: 'Immutable security and billing events.' },
  { key: 'api', label: 'API keys', description: 'Machine access for automation and CI.' },
];

const ROLES: Role[] = ['owner', 'admin', 'member', 'viewer'];

function Select({
  label,
  value,
  onChange,
  options,
  disabled,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: Array<{ value: string; label: string }>;
  disabled?: boolean;
}) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="font-label text-label-md text-on-surface-muted">{label}</span>
      <select
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        className="rounded bg-background/70 border border-outline text-body-md text-on-surface px-3 py-2 focus:outline-none focus:border-outline-strong focus:ring-2 focus:ring-primary/30 disabled:opacity-50"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function SectionCard({
  title,
  description,
  children,
  actions,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <Card variant="minimal" padding="lg" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Title className="text-title-md text-on-surface">{title}</Title>
          {description && <p className="text-body-md text-on-surface-muted mt-0.5">{description}</p>}
        </div>
        {actions && <div className="flex items-center gap-2 shrink-0">{actions}</div>}
      </div>
      {children}
    </Card>
  );
}

/* --------------------------------- Account -------------------------------- */
function AccountTab() {
  const navigate = useNavigate();
  const { user, updateProfile, signOut } = useAuthStore();
  const { org } = useOrgStore();
  const [name, setName] = useState(user?.name ?? '');
  const [email, setEmail] = useState(user?.email ?? '');
  const [saved, setSaved] = useState(false);

  if (!user) return null;

  const save = () => {
    updateProfile({ name, email });
    setSaved(true);
    window.setTimeout(() => setSaved(false), 2000);
  };

  return (
    <div className="flex flex-col gap-gutter-md">
      <SectionCard title="Profile" description="This information appears on your projects and in the audit log.">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-w-2xl">
          <Input label="Full name" value={name} onChange={(e) => setName(e.target.value)} />
          <Input label="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div className="flex items-center gap-2">
          <Button variant="primary" size="sm" onClick={save} disabled={!name.trim() || !email.trim()}>
            Save changes
          </Button>
          {saved && (
            <span className="inline-flex items-center gap-1 font-label text-label-md text-success">
              <Icon name="check" className="w-3.5 h-3.5" /> Saved
            </span>
          )}
        </div>
      </SectionCard>

      <SectionCard title="Session" description="Local-first demo adapter. Swap for OIDC in production.">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="soft" tone="secondary" className="capitalize">
            {user.provider} sign-in
          </Badge>
          <Badge variant="outline" tone="neutral">{org.name}</Badge>
          <Badge variant="soft" tone="primary">{PLANS[org.plan].name} plan</Badge>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              signOut();
              navigate('/login');
            }}
          >
            Sign out
          </Button>
          <Button
            variant="danger"
            size="sm"
            onClick={() => {
              signOut();
              navigate('/');
            }}
          >
            Clear session &amp; return home
          </Button>
        </div>
      </SectionCard>

      <SectionCard title="Danger zone" description="Reset the local demo data on this device.">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="danger"
            size="sm"
            onClick={() => {
              try {
                localStorage.removeItem('repostitch.auth.v1');
                localStorage.removeItem('repostitch.org.v1');
              } catch {
                /* ignore */
              }
              window.location.href = '/';
            }}
          >
            Reset demo data
          </Button>
          <Mono className="text-[11px]">Removes local account, org and audit data.</Mono>
        </div>
      </SectionCard>
    </div>
  );
}

/* ---------------------------------- Team ---------------------------------- */
function TeamTab() {
  const { org, members, inviteMember, updateMemberRole, setMemberStatus, removeMember } = useOrgStore();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<Role>('member');
  const [error, setError] = useState<string | null>(null);

  const seatLimit = getLimit(org.plan, 'seats');
  const seatBlock = checkSeatLimit(org.plan, members.length);

  const submit = () => {
    const result = inviteMember({ name, email, role });
    if (!result.ok) {
      setError(result.error ?? 'Unable to invite.');
      return;
    }
    setOpen(false);
    setName('');
    setEmail('');
    setRole('member');
    setError(null);
  };

  const toneForStatus = (m: Member) =>
    m.status === 'active' ? 'success' : m.status === 'invited' ? 'warning' : 'error';

  return (
    <div className="flex flex-col gap-gutter-md">
      <SectionCard
        title="Members"
        description={`${members.length} of ${formatLimit(seatLimit)} seats used.`}
        actions={
          <Button variant="primary" size="sm" onClick={() => setOpen(true)} startIcon={<Icon name="plus" className="w-3.5 h-3.5" />}>
            Invite member
          </Button>
        }
      >
        {seatBlock && (
          <div className="rounded border border-warning/40 bg-warning/10 px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 text-body-md text-warning">
            <span>{seatBlock}</span>
            <Link
              to="/settings?tab=billing"
              className="inline-flex items-center justify-center rounded px-3 py-1.5 font-label text-label-md bg-primary text-on-primary hover:bg-primary/90 transition-colors shrink-0"
            >
              Upgrade plan
            </Link>
          </div>
        )}
        <div className="overflow-x-auto -mx-2">
          <table className="w-full min-w-[640px] border-collapse">
            <thead>
              <tr className="text-left">
                {['Member', 'Role', 'Status', 'Last active', ''].map((h) => (
                  <th key={h} className="px-2 py-2 font-mono text-[11px] uppercase tracking-wider text-on-surface-muted border-b border-outline">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {members.map((m) => (
                <tr key={m.id} className="border-b border-outline/60 last:border-0">
                  <td className="px-2 py-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-7 h-7 rounded-full bg-gradient-to-br from-primary to-secondary text-on-primary text-[11px] font-label flex items-center justify-center shrink-0">
                        {m.name.slice(0, 1).toUpperCase()}
                      </span>
                      <div className="min-w-0">
                        <div className="font-label text-label-md text-on-surface truncate">{m.name}</div>
                        <div className="font-mono text-[11px] text-on-surface-muted truncate">{m.email}</div>
                      </div>
                    </div>
                  </td>
                  <td className="px-2 py-3">
                    <select
                      value={m.role}
                      onChange={(e) => updateMemberRole(m.id, e.target.value as Role)}
                      className="bg-background/70 border border-outline rounded px-2 py-1 text-label-md text-on-surface focus:outline-none focus:border-outline-strong"
                    >
                      {ROLES.map((r) => (
                        <option key={r} value={r}>{r}</option>
                      ))}
                    </select>
                  </td>
                  <td className="px-2 py-3">
                    <Badge variant="soft" tone={toneForStatus(m)} className="capitalize">
                      <StatusDot tone={toneForStatus(m)} className="mr-1" />
                      {m.status}
                    </Badge>
                  </td>
                  <td className="px-2 py-3 font-mono text-[11px] text-on-surface-muted">
                    {relativeTime(m.lastActiveAt)}
                  </td>
                  <td className="px-2 py-3">
                    <div className="flex items-center justify-end gap-1">
                      {m.status === 'suspended' ? (
                        <Button variant="ghost" size="sm" onClick={() => setMemberStatus(m.id, 'active')}>
                          Reactivate
                        </Button>
                      ) : (
                        <Button variant="ghost" size="sm" onClick={() => setMemberStatus(m.id, 'suspended')}>
                          Suspend
                        </Button>
                      )}
                      <Button variant="ghost" size="sm" onClick={() => removeMember(m.id)}>
                        Remove
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SectionCard>

      <SectionCard title="Roles & permissions" description="Four scopes cover the full org surface.">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
          {[
            { role: 'owner', desc: 'Full control, billing and deletion.' },
            { role: 'admin', desc: 'Manage members, projects and security.' },
            { role: 'member', desc: 'Create and edit projects.' },
            { role: 'viewer', desc: 'Read-only access to projects.' },
          ].map((r) => (
            <div key={r.role} className="rounded border border-outline bg-surface/60 p-3">
              <Mono className="text-[11px] uppercase tracking-wider text-secondary">{r.role}</Mono>
              <p className="text-body-md text-on-surface-muted mt-1">{r.desc}</p>
            </div>
          ))}
        </div>
      </SectionCard>

      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Invite a member"
        description="They receive an email invitation. Seats count immediately."
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
            <Button variant="primary" onClick={submit} disabled={!email.trim() || Boolean(seatBlock)}>
              Send invite
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          {seatBlock && (
            <div className="rounded border border-warning/40 bg-warning/10 px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 text-body-md text-warning">
              <span>{seatBlock}</span>
              <Link
                to="/settings?tab=billing"
                onClick={() => setOpen(false)}
                className="inline-flex items-center justify-center rounded px-3 py-1.5 font-label text-label-md bg-primary text-on-primary hover:bg-primary/90 transition-colors shrink-0"
              >
                Upgrade plan
              </Link>
            </div>
          )}
          <Input label="Name" placeholder="Ada Lovelace" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
          <Input label="Email" type="email" placeholder="ada@company.com" value={email} onChange={(e) => setEmail(e.target.value)} error={error ?? undefined} />
          <Select
            label="Role"
            value={role}
            onChange={(v) => setRole(v as Role)}
            options={ROLES.map((r) => ({ value: r, label: r }))}
          />
        </div>
      </Dialog>
    </div>
  );
}

/* --------------------------------- Billing -------------------------------- */
function formatBillingDate(iso?: string): string {
  if (!iso) return 'the end of your billing period';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso.slice(0, 10);
  return parsed.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function BillingTab() {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const org = useOrgStore((s) => s.org);
  const members = useOrgStore((s) => s.members);
  const projects = useOrgStore((s) => s.projects);
  const aiCreditsUsed = useOrgStore((s) => s.aiCreditsUsed);
  const invoices = useOrgStore((s) => s.invoices);
  const commitBillingChange = useOrgStore((s) => s.commitBillingChange);
  const cancelPendingDowngrade = useOrgStore((s) => s.cancelPendingDowngrade);
  const hydrateOrgFromServer = useOrgStore((s) => s.hydrateOrgFromServer);
  const appendAudit = useOrgStore((s) => s.appendAudit);

  const [checkoutTarget, setCheckoutTarget] = useState<{
    plan: PlanId;
    billingCycle: BillingCycle;
  } | null>(null);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [cancelingDowngrade, setCancelingDowngrade] = useState(false);
  const [downloadedIds, setDownloadedIds] = useState<Record<string, boolean>>({});
  const timersRef = useRef<Record<string, number>>({});

  useEffect(() => {
    void hydrateOrgFromServer();
  }, [hydrateOrgFromServer]);

  useEffect(() => {
    return () => {
      Object.values(timersRef.current).forEach((timerId) => window.clearTimeout(timerId));
    };
  }, []);

  const seatLimit = getLimit(org.plan, 'seats');
  const projectLimit = getLimit(org.plan, 'projects');
  const aiLimit = getLimit(org.plan, 'aiGenerationsPerMonth');
  const peakReposPerProject = getPeakReposPerProject(projects);

  const invoiceKey = (invoice: Invoice) => `${invoice.id}:${invoice.plan}:${invoice.billingCycle}`;

  const handleDownloadInvoice = (invoice: Invoice) => {
    downloadInvoiceReceipt(invoice, org);
    appendAudit({
      actor: user?.email ?? 'demo@repostitch.dev',
      action: 'billing.invoice_downloaded',
      target: invoice.id,
      severity: 'info',
    });

    const key = invoiceKey(invoice);
    setDownloadedIds((prev) => ({ ...prev, [key]: true }));
    if (timersRef.current[key]) {
      window.clearTimeout(timersRef.current[key]);
    }
    timersRef.current[key] = window.setTimeout(() => {
      setDownloadedIds((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
      delete timersRef.current[key];
    }, 3000);
  };

  const handleCancelDowngrade = async () => {
    setCancelError(null);
    setCancelingDowngrade(true);
    const res = await cancelPendingDowngrade();
    setCancelingDowngrade(false);
    if (!res.ok) {
      setCancelError(res.error ?? 'Unable to cancel scheduled downgrade.');
    }
  };

  return (
    <div className="flex flex-col gap-gutter-md">
      {org.pendingPlan && (
        <div
          role="status"
          className="rounded-md border border-warning/40 bg-warning/10 p-4 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="min-w-0">
            <div className="font-label text-label-lg text-on-surface">
              Scheduled downgrade to {PLANS[org.pendingPlan].name}
            </div>
            <p className="text-body-md text-on-surface-muted mt-0.5">
              Your {PLANS[org.plan].name} entitlements stay active until{' '}
              <span className="text-on-surface font-medium">{formatBillingDate(org.currentPeriodEnd)}</span>,
              when your workspace switches to {PLANS[org.pendingPlan].name} ({org.pendingBillingCycle ?? org.billingCycle} billing).
            </p>
            {cancelError && (
              <p role="alert" className="text-body-md text-error mt-1">
                {cancelError}
              </p>
            )}
          </div>
          <Button
            variant="outline"
            size="sm"
            disabled={cancelingDowngrade}
            onClick={() => void handleCancelDowngrade()}
          >
            {cancelingDowngrade ? 'Canceling…' : 'Cancel downgrade'}
          </Button>
        </div>
      )}

      <SectionCard
        title="Current plan"
        description={`${PLANS[org.plan].name} · ${org.billingCycle} billing`}
        actions={
          <div role="group" aria-label="Billing cycle" className="inline-flex rounded border border-outline overflow-hidden">
            {(['monthly', 'annual'] as BillingCycle[]).map((cycle) => (
              <button
                key={cycle}
                type="button"
                aria-pressed={org.billingCycle === cycle}
                onClick={() => {
                  if (cycle === org.billingCycle) return;
                  if (org.plan === 'enterprise') {
                    navigate('/contact?intent=enterprise');
                    return;
                  }
                  setCheckoutTarget({ plan: org.plan, billingCycle: cycle });
                }}
                className={`px-3 py-1.5 font-label text-label-md capitalize transition-colors ${
                  org.billingCycle === cycle ? 'bg-surface-elevated text-on-surface' : 'text-on-surface-muted hover:text-on-surface'
                }`}
              >
                {cycle}
              </button>
            ))}
          </div>
        }
      >
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[
            { label: 'Projects', used: projects.length, limit: projectLimit },
            { label: 'Seats', used: members.length, limit: seatLimit },
            { label: 'AI credits', used: aiCreditsUsed, limit: aiLimit },
            { label: 'Repos / stitch', used: peakReposPerProject, limit: getLimit(org.plan, 'reposPerProject') },
          ].map((u) => (
            <div key={u.label} className="rounded border border-outline bg-surface/60 p-3">
              <Mono className="text-[11px] uppercase tracking-wider">{u.label}</Mono>
              <div className="font-display text-title-md text-on-background mt-1 tabular-nums">
                {u.used}/{isUnlimited(u.limit) ? '∞' : u.limit}
              </div>
            </div>
          ))}
        </div>
      </SectionCard>

      <SectionCard title="Change plan" description="Upgrades apply immediately. Downgrades at period end.">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
          {PLAN_ORDER.map((id: PlanId) => {
            const plan = PLANS[id];
            const current = org.plan === id;
            const pending = org.pendingPlan === id;
            const isEnterprise = id === 'enterprise';
            return (
              <div
                key={id}
                className={`rounded border p-4 flex flex-col gap-3 ${
                  current ? 'border-primary/60 bg-primary/5' : pending ? 'border-warning/50 bg-warning/5' : 'border-outline bg-surface/60'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-label text-label-lg text-on-surface">{plan.name}</span>
                  {current && <Badge variant="soft" tone="primary">Current</Badge>}
                  {!current && pending && <Badge variant="soft" tone="warning">Scheduled</Badge>}
                </div>
                <div className="font-mono text-mono-sm text-on-surface-muted">
                  <span className="text-on-surface">{formatPrice(plan, org.billingCycle)}</span>{' '}
                  <span>{formatPriceSuffix(plan, org.billingCycle)}</span>
                </div>
                {isEnterprise && !current ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    fullWidth
                    onClick={() => navigate('/contact?intent=enterprise')}
                    className="mt-auto whitespace-nowrap"
                  >
                    Talk to sales
                  </Button>
                ) : (
                  <Button
                    variant={current ? 'outline' : plan.highlighted ? 'primary' : 'secondary'}
                    size="sm"
                    fullWidth
                    disabled={current}
                    onClick={() => setCheckoutTarget({ plan: id, billingCycle: org.billingCycle })}
                    className="mt-auto whitespace-nowrap"
                  >
                    {current ? 'Current plan' : pending ? `Scheduled (${plan.name})` : `Switch to ${plan.name}`}
                  </Button>
                )}
              </div>
            );
          })}
        </div>
      </SectionCard>

      <SectionCard title="Invoices" description="Downloadable receipts for your finance team.">
        {org.plan === 'free' && invoices.length === 0 ? (
          <div className="rounded border border-outline bg-surface/60 p-6 text-center">
            <p className="font-label text-label-md text-on-surface">No invoices on the Free plan</p>
            <p className="text-body-md text-on-surface-muted mt-1">
              Upgrade to Pro or Team to view billing history and download PDF receipts.
            </p>
          </div>
        ) : org.plan === 'enterprise' ? (
          <div className="rounded border border-outline bg-surface/60 p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-label text-label-md text-on-surface">Contract billing</p>
              <p className="text-body-md text-on-surface-muted mt-0.5">
                Enterprise plans are billed directly via annual agreement and purchase order. Contact your dedicated account manager for invoice copies.
              </p>
            </div>
            <Badge variant="soft" tone="primary">Custom contract</Badge>
          </div>
        ) : invoices.length === 0 ? (
          <div className="rounded border border-outline bg-surface/60 p-6 text-center">
            <p className="font-label text-label-md text-on-surface">No invoices yet</p>
            <p className="text-body-md text-on-surface-muted mt-1">
              Receipts appear here after your first confirmed paid transaction.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] border-collapse">
              <thead>
                <tr className="text-left">
                  {['Invoice', 'Date', 'Amount', 'Status', ''].map((h) => (
                    <th key={h} className="px-2 py-2 font-mono text-[11px] uppercase tracking-wider text-on-surface-muted border-b border-outline">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {invoices.map((inv) => (
                  <tr key={inv.id} className="border-b border-outline/60 last:border-0">
                    <td className="px-2 py-3 font-mono text-[11px] text-on-surface">{inv.id}</td>
                    <td className="px-2 py-3 font-mono text-[11px] text-on-surface-muted">{inv.date}</td>
                    <td className="px-2 py-3 font-mono text-[11px] text-on-surface tabular-nums">{inv.amount}</td>
                    <td className="px-2 py-3">
                      <Badge variant="soft" tone="success">{inv.status}</Badge>
                    </td>
                    <td className="px-2 py-3 text-right">
                      <div className="inline-flex items-center justify-end gap-3">
                        {downloadedIds[invoiceKey(inv)] && (
                          <span
                            role="status"
                            className="inline-flex items-center gap-1 font-label text-label-md text-success"
                          >
                            <Icon name="check" className="w-3.5 h-3.5" />
                            Downloaded
                          </span>
                        )}
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleDownloadInvoice(inv)}
                          startIcon={<Icon name="download" className="w-3.5 h-3.5" />}
                          aria-label={`Download PDF receipt for ${inv.id}`}
                        >
                          PDF
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>

      {checkoutTarget && (
        <CheckoutConfirmationModal
          open={Boolean(checkoutTarget)}
          onClose={() => setCheckoutTarget(null)}
          currentPlan={org.plan}
          currentBillingCycle={org.billingCycle}
          currentPeriodEnd={org.currentPeriodEnd}
          targetPlan={checkoutTarget.plan}
          targetBillingCycle={checkoutTarget.billingCycle}
          isSimulated={!getApiSessionToken()}
          onConfirm={(payload) => commitBillingChange(payload)}
        />
      )}
    </div>
  );
}

/* ---------------------------------- SSO ----------------------------------- */
function SsoTab() {
  const navigate = useNavigate();
  const { org, updateSso, setScim } = useOrgStore();
  const canSso = planHasFeature(org.plan, 'ssoSaml');
  const canScim = planHasFeature(org.plan, 'scim');
  const [domain, setDomain] = useState(org.sso.domain);
  const [metadataUrl, setMetadataUrl] = useState(org.sso.metadataUrl);
  const [provider, setProvider] = useState(org.sso.provider);
  const [copied, setCopied] = useState(false);

  const copyScimToken = async () => {
    if (!org.scim.token) return;
    try {
      await navigator.clipboard.writeText(org.scim.token);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      /* Clipboard is unavailable (e.g. insecure context); the token stays selectable. */
    }
  };

  return (
    <div className="flex flex-col gap-gutter-md">
      {!canSso && (
        <div className="rounded-md border border-primary/40 bg-primary/5 p-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="font-label text-label-lg text-on-surface">SSO &amp; SCIM are Enterprise features</div>
            <p className="text-body-md text-on-surface-muted mt-0.5">
              Start an Enterprise trial to configure SAML/OIDC and SCIM provisioning.
            </p>
          </div>
          <Button variant="primary" size="sm" onClick={() => navigate('/contact?intent=enterprise')}>
            Talk to sales
          </Button>
        </div>
      )}

      <SectionCard
        title="Single sign-on"
        description="SAML 2.0 or OIDC through your identity provider."
        actions={
          <Badge variant="soft" tone={org.sso.enabled ? 'success' : 'neutral'}>
            {org.sso.enabled ? 'Enabled' : 'Disabled'}
          </Badge>
        }
      >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <Select
            label="Provider"
            value={provider}
            disabled={!canSso}
            onChange={(v) => setProvider(v as 'saml' | 'oidc')}
            options={[
              { value: 'saml', label: 'SAML 2.0' },
              { value: 'oidc', label: 'OIDC' },
            ]}
          />
          <Input
            label="Email domain"
            placeholder="acme.dev"
            value={domain}
            disabled={!canSso}
            onChange={(e) => setDomain(e.target.value)}
          />
          <Input
            label={provider === 'saml' ? 'IdP metadata URL' : 'OIDC discovery URL'}
            placeholder="https://idp.example.com/metadata"
            value={metadataUrl}
            disabled={!canSso}
            onChange={(e) => setMetadataUrl(e.target.value)}
            wrapperClassName="md:col-span-2"
          />
        </div>
        <label className={`flex items-center gap-2 text-body-md ${canSso ? 'text-on-surface-muted cursor-pointer' : 'text-on-surface-muted/60'}`}>
          <input
            type="checkbox"
            checked={org.sso.enforced}
            disabled={!canSso}
            onChange={(e) => updateSso({ enforced: e.target.checked })}
            className="w-4 h-4 rounded border-outline bg-surface text-primary focus:ring-primary"
          />
          Enforce SSO org-wide (disable password login for this domain)
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="primary"
            size="sm"
            disabled={!canSso || !domain.trim()}
            onClick={() => updateSso({ provider, domain, metadataUrl, enabled: true })}
          >
            Save &amp; enable
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={!canSso || !org.sso.enabled}
            onClick={() => updateSso({ enabled: false })}
          >
            Disable
          </Button>
        </div>
      </SectionCard>

      <SectionCard
        title="SCIM provisioning"
        description="Sync users and groups from your IdP. Deactivation is immediate."
        actions={
          <Badge variant="soft" tone={org.scim.enabled ? 'success' : 'neutral'}>
            {org.scim.enabled ? 'Enabled' : 'Disabled'}
          </Badge>
        }
      >
        <div className="flex flex-col gap-1.5">
          <span className="font-label text-label-md text-on-surface-muted">SCIM endpoint</span>
          <div className="flex items-center gap-2 rounded bg-background/70 border border-outline px-3 py-2 overflow-x-auto">
            <Mono className="text-[12px] whitespace-nowrap">{org.scim.endpoint}</Mono>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant={org.scim.enabled ? 'outline' : 'primary'}
            size="sm"
            disabled={!canScim}
            onClick={() => setScim(!org.scim.enabled)}
          >
            {org.scim.enabled ? 'Disable SCIM' : 'Enable SCIM'}
          </Button>
          <Mono className="text-[11px]">Bearer token is shown once on enablement.</Mono>
        </div>
        {org.scim.token && (
          <div className="flex flex-col gap-2 rounded-md border border-success/40 bg-success/5 p-3">
            <span className="font-label text-label-md text-on-surface">SCIM bearer token</span>
            <div className="flex items-center gap-2 rounded bg-background/70 border border-outline px-3 py-2 overflow-x-auto">
              <Mono className="text-[12px] whitespace-nowrap text-on-surface">{org.scim.token}</Mono>
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={copyScimToken}
                startIcon={<Icon name="copy" className="w-3.5 h-3.5" />}
              >
                {copied ? 'Copied' : 'Copy token'}
              </Button>
              <Mono className="text-[11px]">Store it securely and rotate with your IdP.</Mono>
            </div>
          </div>
        )}
      </SectionCard>
    </div>
  );
}

/* --------------------------------- Audit ---------------------------------- */
function AuditTab() {
  const { audit, clearAudit } = useOrgStore();
  const [severity, setSeverity] = useState<'all' | 'info' | 'warning' | 'critical'>('all');
  const [query, setQuery] = useState('');

  const filtered = audit.filter((e) => {
    if (severity !== 'all' && e.severity !== severity) return false;
    if (!query.trim()) return true;
    const q = query.toLowerCase();
    return e.action.toLowerCase().includes(q) || e.target.toLowerCase().includes(q) || e.actor.toLowerCase().includes(q);
  });

  const toneFor = (s: string) => (s === 'critical' ? 'error' : s === 'warning' ? 'warning' : 'secondary');

  return (
    <div className="flex flex-col gap-gutter-md">
      <SectionCard
        title="Audit log"
        description="Retained for 90 days on Team, unlimited on Enterprise."
        actions={
          <Button variant="danger" size="sm" onClick={clearAudit} disabled={audit.length === 0}>
            Clear log
          </Button>
        }
      >
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded border border-outline overflow-hidden">
            {(['all', 'info', 'warning', 'critical'] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setSeverity(s)}
                className={`px-3 py-1.5 font-label text-label-md capitalize transition-colors ${
                  severity === s ? 'bg-surface-elevated text-on-surface' : 'text-on-surface-muted hover:text-on-surface'
                }`}
              >
                {s}
              </button>
            ))}
          </div>
          <Input
            aria-label="Search audit log"
            placeholder="Search actor, action or target…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            wrapperClassName="flex-1 min-w-[200px]"
            startIcon={<Icon name="search" className="w-4 h-4" />}
          />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] border-collapse">
            <thead>
              <tr className="text-left">
                {['Severity', 'Action', 'Target', 'Actor', 'IP', 'When'].map((h) => (
                  <th key={h} className="px-2 py-2 font-mono text-[11px] uppercase tracking-wider text-on-surface-muted border-b border-outline">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.map((e) => (
                <tr key={e.id} className="border-b border-outline/60 last:border-0">
                  <td className="px-2 py-2.5">
                    <Badge variant="soft" tone={toneFor(e.severity)} className="capitalize">
                      <StatusDot tone={toneFor(e.severity)} className="mr-1" />
                      {e.severity}
                    </Badge>
                  </td>
                  <td className="px-2 py-2.5 font-mono text-[11px] text-on-surface">{e.action}</td>
                  <td className="px-2 py-2.5 text-body-md text-on-surface-muted">{e.target}</td>
                  <td className="px-2 py-2.5 font-mono text-[11px] text-on-surface-muted">{e.actor}</td>
                  <td className="px-2 py-2.5 font-mono text-[11px] text-on-surface-muted">{e.ip}</td>
                  <td className="px-2 py-2.5 font-mono text-[11px] text-on-surface-muted whitespace-nowrap">{relativeTime(e.at)}</td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-2 py-8 text-center text-body-md text-on-surface-muted">
                    No events match your filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </SectionCard>
    </div>
  );
}

/* ---------------------------------- API ----------------------------------- */
function ApiTab() {
  const { apiKeys, createApiKey, revokeApiKey } = useOrgStore();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [scopes, setScopes] = useState<string[]>(['projects:read']);
  const [token, setToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const toggleScope = (scope: string) =>
    setScopes((prev) => (prev.includes(scope) ? prev.filter((s) => s !== scope) : [...prev, scope]));

  const submit = () => {
    const result = createApiKey({ name, scopes });
    if (!result.ok) {
      setError(result.error ?? 'Unable to create key.');
      return;
    }
    setToken(result.token ?? null);
    setError(null);
  };

  const close = () => {
    setOpen(false);
    setName('');
    setScopes(['projects:read']);
    setToken(null);
    setError(null);
    setCopied(false);
  };

  const copy = async () => {
    if (!token) return;
    try {
      await navigator.clipboard.writeText(token);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard unavailable */
    }
  };

  return (
    <div className="flex flex-col gap-gutter-md">
      <SectionCard
        title="API keys"
        description="Scoped bearer tokens for the HTTP API and CLI."
        actions={
          <Button variant="primary" size="sm" onClick={() => setOpen(true)} startIcon={<Icon name="plus" className="w-3.5 h-3.5" />}>
            New key
          </Button>
        }
      >
        <div className="flex flex-col gap-2">
          {apiKeys.map((key: ApiKey) => (
            <div key={key.id} className="rounded border border-outline bg-surface/60 p-3 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-label text-label-md text-on-surface">{key.name}</span>
                  {key.revoked ? (
                    <Badge variant="soft" tone="error">Revoked</Badge>
                  ) : (
                    <Badge variant="soft" tone="success">Active</Badge>
                  )}
                </div>
                <Mono className="text-[11px] block mt-0.5">{key.prefix} · {key.scopes.join(', ')}</Mono>
                <Mono className="text-[10px] block">
                  created {relativeTime(key.createdAt)} · last used {key.lastUsedAt ? relativeTime(key.lastUsedAt) : 'never'}
                </Mono>
              </div>
              <Button variant="ghost" size="sm" disabled={key.revoked} onClick={() => revokeApiKey(key.id)}>
                Revoke
              </Button>
            </div>
          ))}
          {apiKeys.length === 0 && (
            <p className="text-body-md text-on-surface-muted">No API keys yet. Create one for CI or the CLI.</p>
          )}
        </div>
      </SectionCard>

      <SectionCard title="Quickstart" description="The API mirrors the workspace operations.">
        <pre className="rounded bg-background/80 border border-outline p-4 overflow-x-auto font-mono text-[12px] text-on-surface-muted leading-relaxed">
{`curl https://api.repostitch.dev/v1/projects \\
  -H "Authorization: Bearer $REPOSTITCH_TOKEN" \\
  -H "Content-Type: application/json"`}
        </pre>
        <Mono className="text-[11px]">See <a href="/docs/api" className="text-secondary hover:underline">/docs/api</a> for the full reference.</Mono>
      </SectionCard>

      <Dialog
        open={open}
        onClose={close}
        title={token ? 'Copy your new key' : 'Create an API key'}
        description={token ? 'This token is shown once. Store it securely.' : 'Choose the smallest scope set you need.'}
        footer={
          token ? (
            <Button variant="primary" onClick={close}>Done</Button>
          ) : (
            <>
              <Button variant="ghost" onClick={close}>Cancel</Button>
              <Button variant="primary" onClick={submit} disabled={!name.trim() || scopes.length === 0}>
                Create key
              </Button>
            </>
          )
        }
      >
        {token ? (
          <div className="flex flex-col gap-3">
            <div className="flex items-center gap-2 rounded bg-background/70 border border-outline px-3 py-2 overflow-x-auto">
              <Mono className="text-[12px] whitespace-nowrap text-on-surface">{token}</Mono>
            </div>
            <Button variant="outline" size="sm" onClick={copy} startIcon={<Icon name="copy" className="w-3.5 h-3.5" />}>
              {copied ? 'Copied' : 'Copy token'}
            </Button>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <Input label="Key name" placeholder="CI / GitHub Actions" value={name} onChange={(e) => setName(e.target.value)} autoFocus error={error ?? undefined} />
            <div className="flex flex-col gap-1.5">
              <span className="font-label text-label-md text-on-surface-muted">Scopes</span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {ALL_SCOPES.map((scope) => (
                  <label key={scope} className="flex items-center gap-2 text-body-md text-on-surface-muted cursor-pointer">
                    <input
                      type="checkbox"
                      checked={scopes.includes(scope)}
                      onChange={() => toggleScope(scope)}
                      className="w-4 h-4 rounded border-outline bg-surface text-primary focus:ring-primary"
                    />
                    <Mono className="text-[11px]">{scope}</Mono>
                  </label>
                ))}
              </div>
            </div>
          </div>
        )}
      </Dialog>
    </div>
  );
}

/* -------------------------------- Shell ---------------------------------- */
export function SettingsPage() {
  const [params] = useSearchParams();
  const tabParam = params.get('tab') as TabKey | null;
  const tab: TabKey = TABS.some((t) => t.key === tabParam) ? (tabParam as TabKey) : 'account';
  const current = TABS.find((t) => t.key === tab)!;

  return (
    <AppShell title={current.label} subtitle={current.description}>
      <div className="min-w-0">
        {tab === 'account' && <AccountTab />}
        {tab === 'team' && <TeamTab />}
        {tab === 'billing' && <BillingTab />}
        {tab === 'sso' && <SsoTab />}
        {tab === 'audit' && <AuditTab />}
        {tab === 'api' && <ApiTab />}
      </div>
    </AppShell>
  );
}
