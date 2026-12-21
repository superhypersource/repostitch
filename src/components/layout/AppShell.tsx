import type { ReactNode } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import { useAuthStore } from '../../auth/authStore';
import { getLimit, isUnlimited, PLAN_ORDER, PLANS } from '../../business/plans';
import { Badge, Button, Mono } from '../../design-system';
import { useOrgStore } from '../../org/orgStore';
import { ConnectGitHubModal } from '../modals/ConnectGitHubModal';
import { GeminiKeyModal } from '../modals/GeminiKeyModal';
import { Icon } from '../ui/Icon';
import { SiteHeader } from './SiteHeader';
import { SkipLink } from './SkipLink';

type NavKey =
  | 'overview'
  | 'canvas'
  | 'templates'
  | 'team'
  | 'billing'
  | 'sso'
  | 'audit'
  | 'api'
  | 'account';

const WORKSPACE_NAV: Array<{ key: NavKey; label: string; to: string; icon: string }> = [
  { key: 'overview', label: 'Overview', to: '/dashboard', icon: 'grid' },
  { key: 'canvas', label: 'Stitch canvas', to: '/workspace', icon: 'canvas' },
  { key: 'templates', label: 'Templates', to: '/templates', icon: 'layers' },
];

const ORG_NAV: Array<{ key: NavKey; label: string; to: string; icon: string }> = [
  { key: 'team', label: 'Team', to: '/settings?tab=team', icon: 'users' },
  { key: 'billing', label: 'Billing & plan', to: '/settings?tab=billing', icon: 'card' },
  { key: 'sso', label: 'SSO & SCIM', to: '/settings?tab=sso', icon: 'shield' },
  { key: 'audit', label: 'Audit log', to: '/settings?tab=audit', icon: 'list' },
  { key: 'api', label: 'API keys', to: '/settings?tab=api', icon: 'key' },
  { key: 'account', label: 'Account', to: '/settings', icon: 'user' },
];

function resolveActive(pathname: string, tab: string | null): NavKey {
  if (pathname === '/dashboard') return 'overview';
  if (pathname === '/workspace') return 'canvas';
  if (pathname === '/templates') return 'templates';
  if (pathname === '/settings') {
    if (tab === 'team') return 'team';
    if (tab === 'billing') return 'billing';
    if (tab === 'sso') return 'sso';
    if (tab === 'audit') return 'audit';
    if (tab === 'api') return 'api';
    return 'account';
  }
  return 'overview';
}

function UsageBar({ label, used, limit }: { label: string; used: number; limit: number }) {
  const pct = isUnlimited(limit)
    ? Math.min(100, used * 4)
    : Math.min(100, Math.round((used / limit) * 100));
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between text-[11px] font-mono">
        <span className="text-on-surface-muted">{label}</span>
        <span className="text-on-surface">
          {used}/{isUnlimited(limit) ? '∞' : limit}
        </span>
      </div>
      <div className="h-1.5 rounded-full bg-surface-elevated overflow-hidden">
        <div
          className="h-full rounded-full bg-gradient-to-r from-primary to-secondary"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

export interface AppShellProps {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  children: ReactNode;
}

function ShellNavLink({
  item,
  active,
  compact = false,
}: {
  item: (typeof WORKSPACE_NAV)[number];
  active: string;
  compact?: boolean;
}) {
  const isActive = active === item.key;
  return (
    <Link
      to={item.to}
      aria-current={isActive ? 'page' : undefined}
      className={`flex items-center gap-2.5 px-3 rounded text-label-md transition-colors ${
        isActive
          ? 'bg-surface-elevated text-on-surface border border-outline-strong'
          : 'text-on-surface-muted hover:text-on-surface hover:bg-surface border border-transparent'
      } ${compact ? 'py-2 shrink-0' : 'py-1.5'}`}
    >
      <Icon name={item.icon} className="w-4 h-4 shrink-0" strokeWidth={1.6} />
      <span className="whitespace-nowrap">{item.label}</span>
    </Link>
  );
}

export function AppShell({ title, subtitle, actions, children }: AppShellProps) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [params] = useSearchParams();
  const active = resolveActive(pathname, params.get('tab'));
  const user = useAuthStore((s) => s.user);
  const { org, members, projects } = useOrgStore();
  const plan = PLANS[org.plan].name;
  const seatsUsed = members.length;
  const seatLimit = getLimit(org.plan, 'seats');
  const projectLimit = getLimit(org.plan, 'projects');
  const canUpgrade = PLAN_ORDER.indexOf(org.plan) < PLAN_ORDER.length - 1;

  return (
    <div className="min-h-screen bg-background text-on-background">
      <SkipLink />
      <SiteHeader />
      <div className="mx-auto w-full max-w-[1440px] px-gutter-md lg:px-gutter-lg flex gap-6">
        {/* Sidebar */}
        <aside className="hidden lg:flex flex-col w-60 shrink-0 sticky top-[65px] h-[calc(100vh-65px)] overflow-hidden">
          <div className="flex-1 min-h-0 overflow-y-auto py-4 pr-1">
            <nav aria-label="Workspace" className="flex flex-col gap-0.5">
              <span className="px-3 mb-1 font-mono text-[10px] uppercase tracking-wider text-on-surface-muted">
                Workspace
              </span>
              {WORKSPACE_NAV.map((item) => (
                <ShellNavLink key={item.key} item={item} active={active} />
              ))}
            </nav>

            <nav aria-label="Organization" className="flex flex-col gap-0.5 mt-4">
              <span className="px-3 mb-1 font-mono text-[10px] uppercase tracking-wider text-on-surface-muted">
                Organization
              </span>
              {ORG_NAV.map((item) => (
                <ShellNavLink key={item.key} item={item} active={active} />
              ))}
            </nav>

            <nav aria-label="Resources" className="flex flex-col gap-0.5 mt-4">
              <span className="px-3 mb-1 font-mono text-[10px] uppercase tracking-wider text-on-surface-muted">
                Resources
              </span>
              <Link
                to="/docs"
                className="flex items-center gap-2.5 px-3 py-1.5 rounded text-label-md text-on-surface-muted hover:text-on-surface hover:bg-surface border border-transparent transition-colors"
              >
                <Icon name="book" strokeWidth={1.6} /> Docs
              </Link>
              <Link
                to="/design"
                className="flex items-center gap-2.5 px-3 py-1.5 rounded text-label-md text-on-surface-muted hover:text-on-surface hover:bg-surface border border-transparent transition-colors"
              >
                <Icon name="layers" strokeWidth={1.6} /> Design system
              </Link>
            </nav>
          </div>

          <div className="shrink-0 border-t border-outline/80 pt-3 pb-4 flex flex-col gap-3 bg-background">
            <div className="rounded-md border border-outline bg-surface/70 p-2.5 flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="font-label text-label-md text-on-surface">{plan} plan</span>
                <Badge variant="soft" tone={org.plan === 'enterprise' ? 'primary' : 'secondary'}>
                  {org.billingCycle}
                </Badge>
              </div>
              <UsageBar label="Seats" used={seatsUsed} limit={seatLimit} />
              <UsageBar label="Projects" used={projects.length} limit={projectLimit} />
              {canUpgrade && (
                <Button variant="primary" size="sm" fullWidth onClick={() => navigate('/pricing')}>
                  Upgrade
                </Button>
              )}
            </div>

            <div className="flex items-center gap-2 min-w-0 px-0.5">
              <span className="w-7 h-7 rounded-full bg-gradient-to-br from-primary to-secondary text-on-primary text-[11px] font-label flex items-center justify-center shrink-0">
                {user?.name?.slice(0, 1).toUpperCase() ?? 'U'}
              </span>
              <div className="min-w-0">
                <div className="font-label text-label-md text-on-surface truncate">
                  {user?.name}
                </div>
                <Mono className="text-[10px] truncate block">{user?.email}</Mono>
              </div>
            </div>
          </div>
        </aside>

        {/* Main */}
        <main
          id="main-content"
          tabIndex={-1}
          className="flex-1 min-w-0 py-6 pb-16 focus:outline-none"
        >
          {/* Mobile nav */}
          <div className="lg:hidden flex gap-1.5 overflow-x-auto pb-3 mb-4 border-b border-outline">
            {[...WORKSPACE_NAV, ...ORG_NAV].map((item) => (
              <ShellNavLink key={item.key} item={item} active={active} compact />
            ))}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-6">
            <div className="min-w-0">
              <h1 className="font-headline text-headline-md text-on-background">{title}</h1>
              {subtitle && <p className="text-body-md text-on-surface-muted mt-1">{subtitle}</p>}
            </div>
            {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
          </div>

          {children}
        </main>
      </div>
      <ConnectGitHubModal />
      <GeminiKeyModal />
    </div>
  );
}
