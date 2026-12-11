import { Link } from 'react-router-dom';
import { MarketingLayout } from '../components/layout/MarketingLayout';
import { Icon } from '../components/ui/Icon';
import { Badge, Body, Container, Mono } from '../design-system';

const SUGGESTIONS = [
  { label: 'Landing page', to: '/', icon: 'grid' },
  { label: 'Templates', to: '/templates', icon: 'layers' },
  { label: 'Pricing', to: '/pricing', icon: 'card' },
  { label: 'Docs', to: '/docs', icon: 'book' },
  { label: 'Design system', to: '/design', icon: 'sparkles' },
  { label: 'Contact', to: '/contact', icon: 'mail' },
];

export function NotFoundPage() {
  return (
    <MarketingLayout>
      <Container className="py-20 lg:py-28">
        <div className="flex flex-col items-center text-center gap-gutter-md max-w-xl mx-auto">
          <Badge variant="soft" tone="warning" icon={<Icon name="alert" className="w-3.5 h-3.5" />}>
            404 · route not found
          </Badge>
          <h1 className="font-display text-[72px] leading-none md:text-[112px] text-on-background tracking-tight">
            4<span className="text-secondary">0</span>4
          </h1>
          <h2 className="font-headline text-headline-md text-on-background">
            This stitch didn’t resolve.
          </h2>
          <Body className="text-body-lg">
            The page you’re looking for moved, was renamed, or never existed. Try one of these
            routes instead.
          </Body>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 w-full pt-2">
            {SUGGESTIONS.map((s) => (
              <Link
                key={s.to}
                to={s.to}
                className="flex items-center gap-2 px-3 py-2 rounded bg-surface border border-outline text-on-surface-muted hover:text-on-surface hover:border-outline-strong transition-colors font-label text-label-md"
              >
                <Icon name={s.icon} className="w-4 h-4 shrink-0" />
                <span className="truncate">{s.label}</span>
              </Link>
            ))}
          </div>
          <Mono className="text-[11px] pt-2">
            Error ref: ROUTE_404 · If this is a bug, please open an issue.
          </Mono>
        </div>
      </Container>
    </MarketingLayout>
  );
}
