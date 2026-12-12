/**
 * Centralized canonical links, contact channels, ecosystem technologies,
 * and system status configuration shared across marketing and trust surfaces.
 */

export const GITHUB_ORG = 'superhypersource';
export const GITHUB_REPO = 'repostitch';
export const GITHUB_REPO_SLUG = `${GITHUB_ORG}/${GITHUB_REPO}`;
export const GITHUB_REPO_URL = `https://github.com/${GITHUB_REPO_SLUG}`;

export const SITE_LINKS = {
  githubOrg: GITHUB_ORG,
  githubRepo: GITHUB_REPO,
  githubRepoSlug: GITHUB_REPO_SLUG,
  githubRepoUrl: GITHUB_REPO_URL,
  githubCloneUrl: `${GITHUB_REPO_URL}.git`,
  githubIssuesUrl: `${GITHUB_REPO_URL}/issues`,
  githubDiscussionsUrl: `${GITHUB_REPO_URL}/discussions`,
  containerImage: `ghcr.io/${GITHUB_ORG}/${GITHUB_REPO}:1.0`,
} as const;

export function githubTreeUrl(path: string): string {
  const normalized = path.replace(/^\/+/, '');
  return normalized ? `${GITHUB_REPO_URL}/tree/main/${normalized}` : GITHUB_REPO_URL;
}

export function githubIssuesByLabelUrl(label: string): string {
  const query = `is:issue is:open label:"${label}"`;
  return `${SITE_LINKS.githubIssuesUrl}?q=${encodeURIComponent(query)}`;
}

export const CONTACT_EMAILS = {
  hello: 'hello@repostitch.dev',
  security: 'security@repostitch.dev',
  careers: 'careers@repostitch.dev',
  conduct: 'conduct@repostitch.dev',
  legal: 'legal@repostitch.dev',
  privacy: 'privacy@repostitch.dev',
} as const;

export function mailto(email: string): string {
  return `mailto:${email}`;
}

export interface MonorepoModule {
  path: string;
  label: string;
  desc: string;
  lang: string;
  url: string;
}

export const MONOREPO_MODULES: readonly MonorepoModule[] = [
  {
    path: 'src',
    label: `${GITHUB_REPO_SLUG}/src`,
    desc: 'The web app, stitch canvas and browser runtime.',
    lang: 'TypeScript',
    url: githubTreeUrl('src'),
  },
  {
    path: 'src/design-system',
    label: `${GITHUB_REPO_SLUG}/src/design-system`,
    desc: 'Tokens, primitives and the living style guide.',
    lang: 'TypeScript',
    url: githubTreeUrl('src/design-system'),
  },
  {
    path: 'bin',
    label: `${GITHUB_REPO_SLUG}/bin`,
    desc: 'CLI and MCP entrypoints for deterministic stitching.',
    lang: 'JavaScript',
    url: githubTreeUrl('bin'),
  },
  {
    path: 'server',
    label: `${GITHUB_REPO_SLUG}/server`,
    desc: 'Optional self-hosted API server and persistence layer.',
    lang: 'JavaScript',
    url: githubTreeUrl('server'),
  },
];

export const ECOSYSTEM_TECHNOLOGIES: readonly string[] = [
  'React',
  'Vite',
  'TypeScript',
  'Tailwind CSS',
  'WebContainers',
  'GitHub API',
];

export type ComponentHealthState = 'operational' | 'degraded' | 'outage';

export interface ServiceComponentStatus {
  name: string;
  status: ComponentHealthState;
  uptime: string;
}

export type IncidentState = 'Investigating' | 'Identified' | 'Monitoring' | 'Resolved' | 'Completed';

export interface StatusIncident {
  date: string;
  title: string;
  status: IncidentState;
  body: string;
}

export const SERVICE_STATUS_ITEMS: readonly ServiceComponentStatus[] = [
  { name: 'Web app & previews', status: 'operational', uptime: '99.98%' },
  { name: 'WebContainer runtime', status: 'operational', uptime: '99.96%' },
  { name: 'GitHub API bridge', status: 'operational', uptime: '99.91%' },
  { name: 'AI generation queue', status: 'degraded', uptime: '99.72%' },
  { name: 'HTTP API & CLI', status: 'operational', uptime: '99.99%' },
  { name: 'SSO & SCIM', status: 'operational', uptime: '99.99%' },
];

export const STATUS_INCIDENTS: readonly StatusIncident[] = [
  {
    date: '2026-12-08',
    title: 'Elevated AI queue latency',
    status: 'Monitoring',
    body: 'Generation latency increased for ~40 minutes during a provider incident. Requests were queued, not dropped.',
  },
  {
    date: '2026-11-27',
    title: 'Preview cold-start slowdown',
    status: 'Resolved',
    body: 'A CDN cache purge caused slower first previews in EU. Resolved after 18 minutes.',
  },
  {
    date: '2026-11-12',
    title: 'Scheduled database maintenance',
    status: 'Completed',
    body: 'Enterprise audit exports were paused for 12 minutes during a planned migration. No data loss.',
  },
];

export interface SystemStatusSummary {
  state: ComponentHealthState;
  tone: 'success' | 'warning' | 'error';
  headline: string;
  badgeLabel: string;
  footerLabel: string;
  degradedCount: number;
  outageCount: number;
  activeIncidentCount: number;
}

export function serviceStatusTone(status: ComponentHealthState): 'success' | 'warning' | 'error' {
  switch (status) {
    case 'operational':
      return 'success';
    case 'outage':
      return 'error';
    case 'degraded':
      return 'warning';
  }
}

export function isIncidentActive(status: IncidentState): boolean {
  return status !== 'Resolved' && status !== 'Completed';
}

export function summarizeSystemStatus(
  services: readonly ServiceComponentStatus[] = SERVICE_STATUS_ITEMS,
  incidents: readonly StatusIncident[] = STATUS_INCIDENTS
): SystemStatusSummary {
  const outageCount = services.filter((s) => s.status === 'outage').length;
  const degradedCount = services.filter((s) => s.status === 'degraded').length;
  const activeIncidentCount = incidents.filter((inc) => isIncidentActive(inc.status)).length;

  if (outageCount > 0) {
    return {
      state: 'outage',
      tone: 'error',
      headline: 'Service disruption.',
      badgeLabel: 'Service disruption',
      footerLabel: 'Service disruption',
      degradedCount,
      outageCount,
      activeIncidentCount,
    };
  }

  if (degradedCount > 0 || activeIncidentCount > 0) {
    return {
      state: 'degraded',
      tone: 'warning',
      headline: 'Degraded performance.',
      badgeLabel: 'Degraded performance',
      footerLabel: 'Degraded performance',
      degradedCount,
      outageCount,
      activeIncidentCount,
    };
  }

  return {
    state: 'operational',
    tone: 'success',
    headline: 'All systems normal.',
    badgeLabel: 'Operational',
    footerLabel: 'All systems normal',
    degradedCount,
    outageCount,
    activeIncidentCount,
  };
}
