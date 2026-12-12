import { describe, expect, it } from 'vitest';
import {
  CONTACT_EMAILS,
  ECOSYSTEM_TECHNOLOGIES,
  MONOREPO_MODULES,
  SERVICE_STATUS_ITEMS,
  SITE_LINKS,
  STATUS_INCIDENTS,
  githubIssuesByLabelUrl,
  githubTreeUrl,
  mailto,
  summarizeSystemStatus,
  type ServiceComponentStatus,
  type StatusIncident,
} from './siteConfig';

describe('siteConfig canonical links & contacts', () => {
  it('points all repository, clone, and container references to superhypersource/repostitch', () => {
    expect(SITE_LINKS.githubOrg).toBe('superhypersource');
    expect(SITE_LINKS.githubRepoSlug).toBe('superhypersource/repostitch');
    expect(SITE_LINKS.githubRepoUrl).toBe('https://github.com/superhypersource/repostitch');
    expect(SITE_LINKS.githubCloneUrl).toBe('https://github.com/superhypersource/repostitch.git');
    expect(SITE_LINKS.containerImage).toBe('ghcr.io/superhypersource/repostitch:1.0');
  });

  it('builds valid tree and filtered issue URLs under the canonical repository', () => {
    expect(githubTreeUrl('src/design-system')).toBe(
      'https://github.com/superhypersource/repostitch/tree/main/src/design-system'
    );
    expect(githubTreeUrl('')).toBe('https://github.com/superhypersource/repostitch');

    const issueUrl = githubIssuesByLabelUrl('good first issue');
    expect(issueUrl.startsWith('https://github.com/superhypersource/repostitch/issues?q=')).toBe(true);
    expect(decodeURIComponent(issueUrl)).toContain('label:"good first issue"');
  });

  it('lists monorepo modules under the canonical superhypersource/repostitch tree', () => {
    expect(MONOREPO_MODULES.length).toBeGreaterThanOrEqual(4);
    for (const mod of MONOREPO_MODULES) {
      expect(mod.label.startsWith('superhypersource/repostitch/')).toBe(true);
      expect(mod.url.startsWith('https://github.com/superhypersource/repostitch/tree/main/')).toBe(true);
    }
  });

  it('formats mailto links for all contact channels', () => {
    for (const email of Object.values(CONTACT_EMAILS)) {
      expect(email).toMatch(/^[^@\s]+@repostitch\.dev$/);
      expect(mailto(email)).toBe(`mailto:${email}`);
    }
  });

  it('excludes fictional company names from ecosystem technologies', () => {
    const fictional = ['Acme Labs', 'Northwind', 'Globex', 'Initech', 'Umbrella', 'Vertex Health'];
    for (const name of fictional) {
      expect(ECOSYSTEM_TECHNOLOGIES).not.toContain(name);
    }
    expect(ECOSYSTEM_TECHNOLOGIES.length).toBeGreaterThanOrEqual(4);
  });
});

describe('summarizeSystemStatus', () => {
  it('reports degraded status for the default service/incident list containing a degraded AI queue', () => {
    const summary = summarizeSystemStatus(SERVICE_STATUS_ITEMS, STATUS_INCIDENTS);
    expect(summary.state).toBe('degraded');
    expect(summary.tone).toBe('warning');
    expect(summary.headline).not.toBe('All systems normal.');
    expect(summary.footerLabel).not.toBe('All systems normal');
    expect(summary.degradedCount).toBeGreaterThan(0);
  });

  it('reports operational when all services are operational and all incidents are resolved', () => {
    const services: ServiceComponentStatus[] = [
      { name: 'Web app', status: 'operational', uptime: '99.99%' },
      { name: 'API', status: 'operational', uptime: '99.99%' },
    ];
    const incidents: StatusIncident[] = [
      { date: '2026-11-27', title: 'Past incident', status: 'Resolved', body: 'Fixed.' },
      { date: '2026-11-12', title: 'Maintenance', status: 'Completed', body: 'Done.' },
    ];

    const summary = summarizeSystemStatus(services, incidents);
    expect(summary.state).toBe('operational');
    expect(summary.tone).toBe('success');
    expect(summary.headline).toBe('All systems normal.');
    expect(summary.badgeLabel).toBe('Operational');
    expect(summary.footerLabel).toBe('All systems normal');
  });

  it('reports degraded when all services are operational but an incident is still Monitoring', () => {
    const services: ServiceComponentStatus[] = [
      { name: 'Web app', status: 'operational', uptime: '99.99%' },
    ];
    const incidents: StatusIncident[] = [
      { date: '2026-12-08', title: 'Latency spike', status: 'Monitoring', body: 'Watching metrics.' },
    ];

    const summary = summarizeSystemStatus(services, incidents);
    expect(summary.state).toBe('degraded');
    expect(summary.tone).toBe('warning');
    expect(summary.activeIncidentCount).toBe(1);
  });

  it('reports outage with error tone when any service has an outage', () => {
    const services: ServiceComponentStatus[] = [
      { name: 'Web app', status: 'operational', uptime: '99.99%' },
      { name: 'AI queue', status: 'degraded', uptime: '99.50%' },
      { name: 'HTTP API', status: 'outage', uptime: '98.00%' },
    ];

    const summary = summarizeSystemStatus(services, []);
    expect(summary.state).toBe('outage');
    expect(summary.tone).toBe('error');
    expect(summary.outageCount).toBe(1);
    expect(summary.degradedCount).toBe(1);
  });
});
