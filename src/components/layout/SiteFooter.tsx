import { Link } from 'react-router';
import { RepoStitchLogo, GitHubIcon } from '../Logo';
import { Container, Badge, StatusDot } from '../../design-system';
import { SITE_LINKS, summarizeSystemStatus } from '../../business/siteConfig';

const COLUMNS: Array<{ title: string; links: Array<{ label: string; to: string; external?: boolean }> }> = [
  {
    title: 'Product',
    links: [
      { label: 'Templates', to: '/templates' },
      { label: 'Pricing', to: '/pricing' },
      { label: 'Enterprise', to: '/enterprise' },
      { label: 'Changelog', to: '/changelog' },
      { label: 'Design system', to: '/design' },
    ],
  },
  {
    title: 'Resources',
    links: [
      { label: 'Documentation', to: '/docs' },
      { label: 'Self-hosting', to: '/docs/self-hosting' },
      { label: 'API reference', to: '/docs/api' },
      { label: 'Security', to: '/security' },
      { label: 'Status', to: '/status' },
    ],
  },
  {
    title: 'Company',
    links: [
      { label: 'About', to: '/about' },
      { label: 'Contact', to: '/contact' },
      { label: 'Careers', to: '/careers' },
      { label: 'Blog', to: '/blog' },
      { label: 'Open source', to: '/open-source' },
    ],
  },
  {
    title: 'Legal',
    links: [
      { label: 'Terms', to: '/terms' },
      { label: 'Privacy', to: '/privacy' },
      { label: 'License (MIT)', to: '/licensing' },
      { label: 'Roadmap', to: '/roadmap' },
      { label: 'Contributing', to: '/contributing' },
    ],
  },
];

export function SiteFooter() {
  const year = new Date().getFullYear();
  const statusSummary = summarizeSystemStatus();

  return (
    <footer className="border-t border-outline bg-background/90 relative z-10">
      <Container className="py-12 lg:py-16">
        <div className="grid grid-cols-1 lg:grid-cols-[1.4fr_repeat(4,1fr)] gap-10 lg:gap-8">
          <div className="flex flex-col gap-4 max-w-xs">
            <Link to="/" className="inline-flex items-center gap-2.5" aria-label="RepoStitch home">
              <span className="w-8 h-8 rounded bg-surface border border-outline-strong flex items-center justify-center shadow-[0_0_16px_rgba(139,92,246,0.28)]">
                <RepoStitchLogo size={18} />
              </span>
              <span className="font-headline text-title-md text-on-background tracking-tight">RepoStitch</span>
            </Link>
            <p className="text-body-md text-on-surface-muted">
              Stitch open-source repos into one live, playable frontend — in the browser, in the open.
            </p>
            <div className="flex items-center gap-2">
              <Link to="/status" className="inline-flex">
                <Badge variant="soft" tone={statusSummary.tone} className="whitespace-nowrap hover:opacity-90 transition-opacity">
                  <StatusDot tone={statusSummary.tone} className="mr-1" /> {statusSummary.footerLabel}
                </Badge>
              </Link>
            </div>
            <div className="flex items-center gap-2">
              <a
                href={SITE_LINKS.githubRepoUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-surface border border-outline text-on-surface-muted hover:text-on-surface hover:border-outline-strong transition-colors font-label text-label-md"
              >
                <GitHubIcon className="w-4 h-4" /> Star on GitHub
              </a>
              <span className="font-mono text-mono-sm text-on-surface-muted">MIT</span>
            </div>
          </div>

          {COLUMNS.map((col) => (
            <nav key={col.title} aria-label={col.title} className="flex flex-col gap-2.5">
              <h3 className="font-mono text-[11px] uppercase tracking-wider text-on-surface-muted">
                {col.title}
              </h3>
              {col.links.map((link) =>
                link.external ? (
                  <a
                    key={link.label}
                    href={link.to}
                    target="_blank"
                    rel="noreferrer"
                    className="text-label-md text-on-surface hover:text-secondary transition-colors"
                  >
                    {link.label}
                  </a>
                ) : (
                  <Link
                    key={link.label}
                    to={link.to}
                    className="text-label-md text-on-surface hover:text-secondary transition-colors"
                  >
                    {link.label}
                  </Link>
                )
              )}
            </nav>
          ))}
        </div>

        <div className="mt-12 pt-6 border-t border-outline flex flex-col sm:flex-row items-center justify-between gap-3">
          <span className="font-mono text-mono-sm text-on-surface-muted">
            © {year} RepoStitch Contributors · MIT licensed
          </span>
          <span className="font-mono text-[11px] text-on-surface-muted">
            Built with React · Vite · Tailwind · WebContainers
          </span>
        </div>
      </Container>
    </footer>
  );
}