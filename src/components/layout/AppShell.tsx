import type { ReactNode } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuthStore } from '../../auth/authStore';
import { getLimit, isUnlimited, PLAN_ORDER, PLANS } from '../../business/plans';
import { Badge, Button, Mono } from '../../design-system';
import { useOrgStore } from '../../org/orgStore';
import { ConnectGitHubModal } from '../modals/ConnectGitHubModal';
import { GeminiKeyModal } from '../modals/GeminiKeyModal';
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

function Icon({ name, className = 'w-4 h-4' }: { name: string; className?: string }) {
  const paths: Record<string, ReactNode> = {
    grid: (
      <>
        <rect x="3" y="3" width="7" height="7" rx="1.5" />
        <rect x="14" y="3" width="7" height="7" rx="1.5" />
        <rect x="3" y="14" width="7" height="7" rx="1.5" />
        <rect x="14" y="14" width="7" height="7" rx="1.5" />
      </>
    ),
    canvas: (
      <>
        <path d="M4 6h5l2 4h5l2-4h2" />
        <circle cx="6" cy="17" r="2" />
        <circle cx="18" cy="17" r="2" />
        <path d="M8 17h8" />
      </>
    ),
    layers: (
      <>
        <path d="M12 3l9 5-9 5-9-5 9-5z" />
        <path d="M3 13l9 5 9-5" />
      </>
    ),
    users: (
      <>
        <circle cx="9" cy="8" r="3" />
        <path d="M3 20a6 6 0 0112 0" />
        <circle cx="17" cy="9" r="2.5" />
        <path d="M15 20a5 5 0 015-4" />
      </>
    ),
    card: (
      <>
        <rect x="3" y="5" width="18" height="14" rx="2" />
        <path d="M3 10h18" />
      </>
    ),
    shield: (
      <>
        <path d="M12 3l7 3v5c0 4.5-3 7.5-7 10-4-2.5-7-5.5-7-10V6l7-3z" />
        <path d="M9 12l2 2 4-4" />
      </>
    ),
    list: (
      <>
        <path d="M8 6h13M8 12h13M8 18h13" />
        <circle cx="3.5" cy="6" r="1" />
        <circle cx="3.5" cy="12" r="1" />
        <circle cx="3.5" cy="18" r="1" />
      </>
    ),
    key: (
      <>
        <circle cx="8" cy="15" r="3.5" />
        <path d="M10.5 12.5L20 3M16 7l2 2M13 10l2 2" />
      </>
    ),
    user: (
      <>
        <circle cx="12" cy="8" r="3.5" />
        <path d="M4 21a8 8 0 0116 0" />
      </>
    ),
    book: (
      <>
        <path d="M4 5a2 2 0 012-2h13v18H6a2 2 0 01-2-2V5z" />
        <path d="M8 3v18" />
      </>
    ),
  };
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  );
}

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

function NavLink({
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
      className={`flex items-center gap-2.5 px-3 py-2 rounded text-label-md transition-colors ${
        isActive
          ? 'bg-surface-elevated text-on-surface border border-outline-strong'
          : 'text-on-surface-muted hover:text-on-surface hover:bg-surface border border-transparent'
      } ${compact ? 'shrink-0' : ''}`}
    >
      <Icon name={item.icon} className="w-4 h-4 shrink-0" />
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
        <aside className="hidden lg:flex flex-col w-60 shrink-0 py-6 sticky top-16 h-[calc(100vh-4rem)] overflow-y-auto">
          <nav aria-label="Workspace" className="flex flex-col gap-1">
            <span className="px-3 mb-1 font-mono text-[10px] uppercase tracking-wider text-on-surface-muted">
              Workspace
            </span>
            {WORKSPACE_NAV.map((item) => (
              <NavLink key={item.key} item={item} active={active} />
            ))}
          </nav>

          <nav aria-label="Organization" className="flex flex-col gap-1 mt-6">
            <span className="px-3 mb-1 font-mono text-[10px] uppercase tracking-wider text-on-surface-muted">
              Organization
            </span>
            {ORG_NAV.map((item) => (
              <NavLink key={item.key} item={item} active={active} />
            ))}
          </nav>

          <nav aria-label="Resources" className="flex flex-col gap-1 mt-6">
            <span className="px-3 mb-1 font-mono text-[10px] uppercase tracking-wider text-on-surface-muted">
              Resources
            </span>
            <Link
              to="/docs"
              className="flex items-center gap-2.5 px-3 py-2 rounded text-label-md text-on-surface-muted hover:text-on-surface hover:bg-surface transition-colors"
            >
              <Icon name="book" /> Docs
            </Link>
            <Link
              to="/design"
              className="flex items-center gap-2.5 px-3 py-2 rounded text-label-md text-on-surface-muted hover:text-on-surface hover:bg-surface transition-colors"
            >
              <Icon name="layers" /> Design system
            </Link>
          </nav>

          <div className="mt-6 rounded-md border border-outline bg-surface/70 p-3 flex flex-col gap-3">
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

          <div className="mt-auto pt-6 flex items-center gap-2 min-w-0">
            <span className="w-7 h-7 rounded-full bg-gradient-to-br from-primary to-secondary text-on-primary text-[11px] font-label flex items-center justify-center shrink-0">
              {user?.name?.slice(0, 1).toUpperCase() ?? 'U'}
            </span>
            <div className="min-w-0">
              <div className="font-label text-label-md text-on-surface truncate">{user?.name}</div>
              <Mono className="text-[10px] truncate block">{user?.email}</Mono>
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
              <NavLink key={item.key} item={item} active={active} compact />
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
