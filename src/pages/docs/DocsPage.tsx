import { Link, useParams } from 'react-router-dom';
import { DOCS, DOCS_BY_CATEGORY, getDoc } from '../../business/docs';
import { MarketingLayout } from '../../components/layout/MarketingLayout';
import { Icon } from '../../components/ui/Icon';
import { Badge, Body, Card, Container, Mono, Title } from '../../design-system';

export function DocsSidebar({ activeSlug }: { activeSlug?: string }) {
  return (
    <nav aria-label="Documentation" className="flex flex-col gap-5">
      {DOCS_BY_CATEGORY.map((group) => (
        <div key={group.category} className="flex flex-col gap-1">
          <span className="px-2 font-mono text-[10px] uppercase tracking-wider text-on-surface-muted">
            {group.category}
          </span>
          {group.docs.map((doc) => {
            const active = doc.slug === activeSlug;
            return (
              <Link
                key={doc.slug}
                to={`/docs/${doc.slug}`}
                aria-current={active ? 'page' : undefined}
                className={`px-2 py-1.5 rounded text-label-md transition-colors ${
                  active
                    ? 'bg-surface-elevated text-on-surface border border-outline-strong'
                    : 'text-on-surface-muted hover:text-on-surface hover:bg-surface border border-transparent'
                }`}
              >
                {doc.title}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}

export function DocsPage() {
  return (
    <MarketingLayout>
      <Container className="py-12">
        <div className="flex flex-col gap-2 mb-8">
          <Badge variant="outline" tone="secondary" className="self-start">
            Documentation
          </Badge>
          <Title
            as="h1"
            className="font-display text-display-lg-mobile md:text-display-lg text-on-background"
          >
            Build with RepoStitch
          </Title>
          <Body className="text-body-lg max-w-2xl">
            Guides for stitching repos, self-hosting, the HTTP API, and enterprise identity.
            Everything here is open source and versioned with the product.
          </Body>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-[200px_1fr] gap-8">
          <aside className="hidden lg:block">
            <DocsSidebar />
          </aside>

          <div className="flex flex-col gap-8 min-w-0">
            {DOCS_BY_CATEGORY.map((group) => (
              <section key={group.category} aria-labelledby={`docs-${group.category}`}>
                <h2
                  id={`docs-${group.category}`}
                  className="font-headline text-headline-md text-on-background mb-3"
                >
                  {group.category}
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
                  {group.docs.map((doc) => (
                    <Link key={doc.slug} to={`/docs/${doc.slug}`} className="group">
                      <Card
                        variant="action"
                        padding="lg"
                        className="h-full framer-card-hover gap-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <Title className="text-title-md text-on-surface group-hover:text-secondary transition-colors">
                            {doc.title}
                          </Title>
                          <Icon
                            name="arrowRight"
                            className="w-4 h-4 text-on-surface-muted group-hover:text-secondary transition-colors shrink-0"
                          />
                        </div>
                        <p className="text-body-md text-on-surface-muted">{doc.description}</p>
                        <Mono className="text-[11px] mt-auto">
                          {doc.readMinutes} min read · updated {doc.updated}
                        </Mono>
                      </Card>
                    </Link>
                  ))}
                </div>
              </section>
            ))}
          </div>
        </div>
      </Container>
    </MarketingLayout>
  );
}

export function DocDetailPage() {
  const { slug } = useParams();
  const doc = slug ? getDoc(slug) : undefined;

  if (!doc) {
    return (
      <MarketingLayout>
        <Container className="py-20 text-center flex flex-col items-center gap-4">
          <Badge variant="soft" tone="warning">
            404
          </Badge>
          <Title as="h1" className="font-display text-display-lg-mobile text-on-background">
            Doc not found
          </Title>
          <Body>That page may have moved. Browse the documentation index instead.</Body>
          <Link to="/docs" className="font-label text-label-md text-secondary hover:underline">
            ← Back to docs
          </Link>
        </Container>
      </MarketingLayout>
    );
  }

  const index = DOCS.findIndex((d) => d.slug === doc.slug);
  const prev = index > 0 ? DOCS[index - 1] : undefined;
  const next = index < DOCS.length - 1 ? DOCS[index + 1] : undefined;

  return (
    <MarketingLayout>
      <Container className="py-10">
        <div className="grid grid-cols-1 lg:grid-cols-[200px_1fr] gap-8">
          <aside className="hidden lg:block">
            <DocsSidebar activeSlug={doc.slug} />
          </aside>

          <article className="min-w-0 max-w-3xl">
            <Link
              to="/docs"
              className="font-label text-label-md text-on-surface-muted hover:text-secondary inline-flex items-center gap-1.5"
            >
              <Icon name="arrowRight" className="w-3.5 h-3.5 rotate-180" /> All docs
            </Link>
            <div className="flex flex-col gap-2 mt-3 mb-6">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="soft" tone="secondary">
                  {doc.category}
                </Badge>
                <Mono className="text-[11px]">
                  {doc.readMinutes} min read · updated {doc.updated}
                </Mono>
              </div>
              <h1 className="font-headline text-headline-lg-mobile md:text-headline-lg text-on-background">
                {doc.title}
              </h1>
              <p className="text-body-lg text-on-surface-muted">{doc.description}</p>
            </div>

            <div className="flex flex-col gap-7">
              {doc.sections.map((section) => (
                <section key={section.heading} className="flex flex-col gap-2.5">
                  <h2 className="font-headline text-title-lg text-on-background">
                    {section.heading}
                  </h2>
                  {section.body && (
                    <p className="text-body-md text-on-surface-muted leading-relaxed">
                      {section.body}
                    </p>
                  )}
                  {section.bullets && (
                    <ul className="flex flex-col gap-1.5">
                      {section.bullets.map((b) => (
                        <li
                          key={b}
                          className="flex items-start gap-2 text-body-md text-on-surface-muted"
                        >
                          <span
                            className="w-1.5 h-1.5 rounded-full bg-secondary mt-2 shrink-0"
                            aria-hidden="true"
                          />
                          <span className="[&>code]:font-mono [&>code]:text-[12px] [&>code]:text-on-surface [&>code]:bg-surface [&>code]:px-1 [&>code]:rounded">
                            {b}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                  {section.code && (
                    <div className="rounded-md border border-outline bg-background/80 overflow-hidden">
                      <div className="flex items-center justify-between px-3 py-1.5 border-b border-outline">
                        <Mono className="text-[10px] uppercase tracking-wider">
                          {section.code.lang}
                        </Mono>
                      </div>
                      <pre className="p-4 overflow-x-auto font-mono text-[12px] text-on-surface-muted leading-relaxed">
                        {section.code.content}
                      </pre>
                    </div>
                  )}
                  {section.note && (
                    <div className="rounded border border-secondary/40 bg-secondary/5 px-3 py-2 text-body-md text-on-surface-muted">
                      <span className="font-label text-secondary">Note · </span>
                      {section.note}
                    </div>
                  )}
                </section>
              ))}
            </div>

            <div className="mt-10 pt-5 border-t border-outline flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2">
              {prev ? (
                <Link to={`/docs/${prev.slug}`} className="group flex flex-col">
                  <Mono className="text-[10px] uppercase tracking-wider">Previous</Mono>
                  <span className="font-label text-label-lg text-on-surface group-hover:text-secondary">
                    ← {prev.title}
                  </span>
                </Link>
              ) : (
                <span />
              )}
              {next ? (
                <Link to={`/docs/${next.slug}`} className="group flex flex-col sm:text-right">
                  <Mono className="text-[10px] uppercase tracking-wider">Next</Mono>
                  <span className="font-label text-label-lg text-on-surface group-hover:text-secondary">
                    {next.title} →
                  </span>
                </Link>
              ) : (
                <span />
              )}
            </div>
          </article>
        </div>
      </Container>
    </MarketingLayout>
  );
}
