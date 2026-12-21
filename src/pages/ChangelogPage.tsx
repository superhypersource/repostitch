import { CHANGELOG, type ChangelogEntry } from '../business/content';
import { MarketingLayout } from '../components/layout/MarketingLayout';
import { CtaSection, PageHero } from '../components/marketing/Marketing';
import { Icon } from '../components/ui/Icon';
import { Badge, Body, Card, Container, Mono } from '../design-system';

function kindTone(kind: ChangelogEntry['kind']) {
  switch (kind) {
    case 'major':
      return 'primary' as const;
    case 'minor':
      return 'secondary' as const;
    case 'security':
      return 'error' as const;
    default:
      return 'neutral' as const;
  }
}

export function ChangelogPage() {
  return (
    <MarketingLayout>
      <PageHero
        eyebrow="Changelog"
        title="Every release ships with a working demo."
        description="We publish what changed, why it matters, and the security notes — no vague “performance improvements”."
        actions={
          <a
            href="https://github.com/superhypersource/repostitch"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-2 px-4 py-2 rounded bg-surface-elevated text-on-surface border border-outline-strong font-label text-label-md hover:border-primary transition-colors"
          >
            <Icon name="star" className="w-4 h-4" /> Watch on GitHub
          </a>
        }
      />

      <Container className="pb-16 max-w-4xl">
        <ol className="relative flex flex-col gap-4">
          {CHANGELOG.map((entry, i) => (
            <li key={entry.version} className="relative pl-8">
              <span
                className="absolute left-2.5 top-5 bottom-0 w-px bg-outline"
                aria-hidden="true"
              />
              <span
                className="absolute left-0 top-5 w-5 h-5 rounded-full border border-outline-strong bg-surface flex items-center justify-center"
                aria-hidden="true"
              >
                <span
                  className={`w-2 h-2 rounded-full ${i === 0 ? 'bg-primary' : 'bg-on-surface-muted'}`}
                />
              </span>
              <Card variant="minimal" padding="lg" className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Mono className="text-title-md text-on-background">v{entry.version}</Mono>
                  <Badge variant="soft" tone={kindTone(entry.kind)} className="capitalize">
                    {entry.kind}
                  </Badge>
                  <Mono className="text-[11px]">{entry.date}</Mono>
                </div>
                <h2 className="font-headline text-title-lg text-on-surface">{entry.title}</h2>
                <ul className="flex flex-col gap-1.5">
                  {entry.items.map((item) => (
                    <li
                      key={item}
                      className="flex items-start gap-2 text-body-md text-on-surface-muted"
                    >
                      <Icon name="check" className="w-3.5 h-3.5 text-success mt-1 shrink-0" />
                      {item}
                    </li>
                  ))}
                </ul>
              </Card>
            </li>
          ))}
        </ol>
        <div className="mt-8 text-center">
          <Body>
            Looking for a longer history? Every release is tagged in the GitHub repository.
          </Body>
        </div>
      </Container>

      <CtaSection
        title="Want to shape the next release?"
        description="The roadmap is public and issues are triaged weekly. Contributions of every size are welcome."
        primary={{ label: 'View the roadmap', to: '/roadmap' }}
        secondary={{ label: 'Contributing guide', to: '/contributing' }}
      />
    </MarketingLayout>
  );
}
