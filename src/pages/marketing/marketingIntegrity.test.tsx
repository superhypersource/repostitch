import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import type { ReactElement } from 'react';
import { ContributingPage, OpenSourcePage } from './OpenSourcePages';
import { SecurityPage, StatusPage } from './TrustPages';
import { BlogPage } from './CompanyPages';
import { EnterprisePage } from '../EnterprisePage';
import { ContactPage } from '../ContactPage';
import { LogoCloud } from '../../components/marketing/Marketing';
import { SiteFooter } from '../../components/layout/SiteFooter';

function renderRoute(element: ReactElement, initialPath = '/'): string {
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={[initialPath]}>{element}</MemoryRouter>
  );
}

describe('Marketing & trust page CTA and link integrity', () => {
  it('renders canonical GitHub links and interactive contribution cards on /open-source', () => {
    const html = renderRoute(<OpenSourcePage />, '/open-source');
    expect(html).toContain('href="https://github.com/superhypersource/repostitch"');
    expect(html).not.toContain('href="https://github.com"');
    expect(html).not.toContain('repostitch/design-system');
    expect(html).not.toContain('repostitch/cli');
    expect(html).not.toContain('repostitch/templates');
    expect(html).toContain('https://github.com/superhypersource/repostitch/tree/main/src/design-system');
    expect(html).toContain('https://github.com/superhypersource/repostitch/issues?q=');
  });

  it('uses canonical clone URL and clickable mailto links on /contributing', () => {
    const html = renderRoute(<ContributingPage />, '/contributing');
    expect(html).toContain('git clone https://github.com/superhypersource/repostitch.git');
    expect(html).not.toContain('https://github.com/repostitch/repostitch.git');
    expect(html).toContain('href="mailto:conduct@repostitch.dev"');
    expect(html).toContain('href="mailto:security@repostitch.dev"');
  });

  it('uses canonical container image and ecosystem LogoCloud on /enterprise', () => {
    const html = renderRoute(<EnterprisePage />, '/enterprise');
    expect(html).toContain('ghcr.io/superhypersource/repostitch:1.0');
    expect(html).not.toContain('ghcr.io/repostitch/repostitch:1.0');
    expect(html).toContain('Built on proven open-source infrastructure');
    expect(html).not.toContain('Deployed behind the firewalls of');
    expect(html).toContain('WebContainers');
  });

  it('reports degraded status dynamically on /status and in SiteFooter', () => {
    const statusHtml = renderRoute(<StatusPage />, '/status');
    expect(statusHtml).toContain('Degraded performance.');
    expect(statusHtml).not.toContain('All systems normal.');

    const footerHtml = renderRoute(<SiteFooter />, '/');
    expect(footerHtml).toContain('Degraded performance');
    expect(footerHtml).not.toContain('All systems normal');
    expect(footerHtml).toContain('href="/status"');
  });

  it('renders clickable security email on /security and clickable channels on /contact', () => {
    const securityHtml = renderRoute(<SecurityPage />, '/security');
    const mailtoMatches = securityHtml.match(/href="mailto:security@repostitch\.dev"/g) ?? [];
    expect(mailtoMatches.length).toBeGreaterThanOrEqual(2);

    const contactHtml = renderRoute(<ContactPage />, '/contact');
    expect(contactHtml).toContain('href="mailto:hello@repostitch.dev"');
    expect(contactHtml).toContain('href="mailto:security@repostitch.dev"');
    expect(contactHtml).toContain('href="mailto:careers@repostitch.dev"');
    expect(contactHtml).toContain('href="https://github.com/superhypersource/repostitch"');
  });

  it('does not render fictional company names in LogoCloud', () => {
    const html = renderToStaticMarkup(<LogoCloud />);
    for (const fictional of ['Acme Labs', 'Northwind', 'Globex', 'Initech', 'Umbrella', 'Vertex Health']) {
      expect(html).not.toContain(fictional);
    }
    expect(html).toContain('React');
    expect(html).toContain('WebContainers');
  });

  it('aligns /blog bottom CTA with changelog and open-source routes without inbox promises', () => {
    const html = renderRoute(<BlogPage />, '/blog');
    expect(html).not.toContain('Get the next post in your inbox.');
    expect(html).toContain('href="/changelog"');
    expect(html).toContain('href="/open-source"');
  });
});
