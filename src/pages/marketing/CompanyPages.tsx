import { Link, useParams } from 'react-router-dom';
import { BLOG_POSTS, CAREERS, getBlogPost, STATS, TEAM, VALUES } from '../../business/content';
import { MarketingLayout } from '../../components/layout/MarketingLayout';
import { CtaSection, LogoCloud, PageHero, StatGrid } from '../../components/marketing/Marketing';
import { Icon } from '../../components/ui/Icon';
import { Badge, Body, Card, Container, Mono, SectionHeader, Title } from '../../design-system';

export function AboutPage() {
  return (
    <MarketingLayout>
      <PageHero
        eyebrow="About RepoStitch"
        title="We think the demo should be the product."
        description="RepoStitch started as a weekend prototype: paste three repos, get one running frontend. It became an open-core company because the browser runtime and the design system are too useful to lock away."
      >
        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
          <Badge
            variant="outline"
            tone="secondary"
            icon={<Icon name="code" className="w-3.5 h-3.5" />}
          >
            MIT core
          </Badge>
          <Badge
            variant="outline"
            tone="secondary"
            icon={<Icon name="globe" className="w-3.5 h-3.5" />}
          >
            Remote-first
          </Badge>
          <Badge
            variant="outline"
            tone="secondary"
            icon={<Icon name="lock" className="w-3.5 h-3.5" />}
          >
            Local-first
          </Badge>
        </div>
      </PageHero>

      <Container className="pb-12">
        <StatGrid stats={STATS} />
      </Container>

      <Container className="pb-16">
        <SectionHeader eyebrow="What we believe" title="Four principles we refuse to compromise." />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
          {VALUES.map((v, i) => (
            <Card key={v.title} variant="minimal" padding="lg" className="flex flex-col gap-2">
              <Mono className="text-[11px] text-secondary">0{i + 1}</Mono>
              <Title className="text-title-md text-on-surface">{v.title}</Title>
              <Body>{v.description}</Body>
            </Card>
          ))}
        </div>
      </Container>

      <Container className="pb-16">
        <SectionHeader
          eyebrow="Team"
          title="Small team, shipped product."
          description="Operators who have built developer tools, runtimes, and design systems before."
        />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-md">
          {TEAM.map((m) => (
            <Card key={m.name} variant="minimal" padding="lg" className="flex flex-col gap-3">
              <span
                className="w-12 h-12 rounded-full flex items-center justify-center font-headline text-title-md text-on-primary"
                style={{
                  background: `linear-gradient(135deg, hsl(${m.hue} 70% 60%), hsl(${(m.hue + 40) % 360} 70% 55%))`,
                }}
                aria-hidden="true"
              >
                {m.name.slice(0, 1)}
              </span>
              <div>
                <Title className="text-title-md text-on-surface">{m.name}</Title>
                <Mono className="text-[11px]">{m.role}</Mono>
              </div>
              <Body className="text-body-md">{m.bio}</Body>
            </Card>
          ))}
        </div>
      </Container>

      <Container className="pb-8">
        <LogoCloud label="Backed by builders from" />
      </Container>

      <CtaSection
        title="We’re building in the open."
        description="Read the roadmap, file an issue, or ship a pull request. The repo is the company."
        primary={{ label: 'Open source', to: '/open-source' }}
        secondary={{ label: 'Join the team', to: '/careers' }}
      />
    </MarketingLayout>
  );
}

export function CareersPage() {
  return (
    <MarketingLayout>
      <PageHero
        eyebrow="Careers"
        title="Work on the part of developer tools that actually ships."
        description="Remote-first, open by default, and allergic to slideware. We hire senior people and give them the product."
        actions={
          <Link
            to="/contact?intent=careers"
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded bg-gradient-to-r from-primary to-secondary text-on-primary font-label text-label-lg hover:opacity-90 transition-opacity shadow-[0_0_24px_rgba(139,92,246,0.45)]"
          >
            Say hello <Icon name="arrowRight" className="w-4 h-4" />
          </Link>
        }
      />

      <Container className="pb-16 max-w-4xl">
        <SectionHeader
          eyebrow="Open roles"
          title="Current openings"
          description="No leetcode gauntlet. We pair on a real slice of the product."
        />
        <div className="flex flex-col gap-2">
          {CAREERS.map((role) => (
            <div
              key={role.title}
              className="rounded-md border border-outline bg-surface/60 p-4 flex flex-wrap items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <Title className="text-title-md text-on-surface">{role.title}</Title>
                  <Badge variant="soft" tone="secondary">
                    {role.team}
                  </Badge>
                </div>
                <Mono className="text-[11px] block mt-1">
                  {role.location} · {role.type}
                </Mono>
              </div>
              <Link
                to={`/contact?intent=careers&role=${encodeURIComponent(role.title)}`}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-surface-elevated border border-outline-strong font-label text-label-md text-on-surface hover:border-primary transition-colors"
              >
                Apply <Icon name="arrowRight" className="w-3.5 h-3.5" />
              </Link>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md mt-10">
          {[
            {
              title: 'Remote-first',
              body: 'Work from anywhere with 4h overlap with EU or US East.',
            },
            {
              title: 'Open by default',
              body: 'Your work happens in public repos with a real spec and review.',
            },
            {
              title: 'Ship weekly',
              body: 'Every Friday, something a user can click lands in production.',
            },
          ].map((b) => (
            <Card key={b.title} variant="minimal" padding="lg" className="flex flex-col gap-2">
              <Title className="text-title-md text-on-surface">{b.title}</Title>
              <Body>{b.body}</Body>
            </Card>
          ))}
        </div>
      </Container>

      <CtaSection
        title="Don’t see your role?"
        description="Send us the thing you built that you’re proudest of. We read every message."
        primary={{ label: 'Contact us', to: '/contact?intent=careers' }}
        secondary={{ label: 'Read about the team', to: '/about' }}
      />
    </MarketingLayout>
  );
}

export function BlogPage() {
  return (
    <MarketingLayout>
      <PageHero
        eyebrow="Blog"
        title="Engineering, design, and the business of open core."
        description="Long-form notes from the people building RepoStitch. No growth-hacked listicles."
      />

      <Container className="pb-16 max-w-4xl">
        <div className="flex flex-col gap-3">
          {BLOG_POSTS.map((post) => (
            <article key={post.slug} id={post.slug}>
              <Link to={`/blog/${post.slug}`} className="block group">
                <Card variant="action" padding="lg" className="framer-card-hover gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="soft" tone="secondary">
                      {post.tag}
                    </Badge>
                    <Mono className="text-[11px]">{post.date}</Mono>
                    <Mono className="text-[11px] text-on-surface-muted">
                      {post.readMinutes} min read
                    </Mono>
                  </div>
                  <Title
                    as="h2"
                    className="text-title-lg text-on-surface group-hover:text-primary transition-colors"
                  >
                    {post.title}
                  </Title>
                  <Body>{post.excerpt}</Body>
                  <Mono className="text-[11px] text-secondary inline-flex items-center gap-1">
                    Read article <Icon name="arrowRight" className="w-3 h-3" />
                  </Mono>
                </Card>
              </Link>
            </article>
          ))}
        </div>
      </Container>

      <CtaSection
        title="Get the next post in your inbox."
        description="One email when we publish something worth reading. No drip campaigns."
        primary={{ label: 'Contact us', to: '/contact' }}
        secondary={{ label: 'View changelog', to: '/changelog' }}
      />
    </MarketingLayout>
  );
}

export function BlogPostPage() {
  const { slug } = useParams<{ slug: string }>();
  const post = slug ? getBlogPost(slug) : undefined;

  if (!post) {
    return (
      <MarketingLayout>
        <PageHero
          eyebrow="Blog"
          title="That article doesn’t exist."
          description="The link may be outdated. Browse every post instead."
        />
        <Container className="pb-16 max-w-3xl">
          <Link
            to="/blog"
            className="inline-flex items-center gap-2 font-label text-label-lg text-secondary hover:underline"
          >
            <Icon name="arrowRight" className="w-4 h-4 rotate-180" /> Back to the blog
          </Link>
        </Container>
      </MarketingLayout>
    );
  }

  return (
    <MarketingLayout>
      <Container className="pt-14 pb-16 max-w-3xl">
        <Link
          to="/blog"
          className="inline-flex items-center gap-2 font-label text-label-md text-on-surface-muted hover:text-on-surface transition-colors"
        >
          <Icon name="arrowRight" className="w-4 h-4 rotate-180" /> All posts
        </Link>

        <article className="mt-6">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="soft" tone="secondary">
              {post.tag}
            </Badge>
            <Mono className="text-[11px]">{post.date}</Mono>
            <Mono className="text-[11px] text-on-surface-muted">{post.readMinutes} min read</Mono>
          </div>
          <h1 className="mt-4 font-headline text-headline-lg text-on-background text-balance">
            {post.title}
          </h1>
          <p className="mt-3 text-body-lg text-on-surface-muted">{post.excerpt}</p>

          <div className="mt-10 flex flex-col gap-8">
            {post.content.map((section, index) => (
              <section key={section.heading ?? index} className="flex flex-col gap-4">
                {section.heading && (
                  <h2 className="font-headline text-title-lg text-on-surface">{section.heading}</h2>
                )}
                {section.paragraphs.map((paragraph) => (
                  <p key={paragraph} className="text-body-lg text-on-surface-muted leading-relaxed">
                    {paragraph}
                  </p>
                ))}
              </section>
            ))}
          </div>
        </article>

        <div className="mt-12 rounded-md border border-outline bg-surface/60 p-5 flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="font-label text-label-lg text-on-surface">
              Try the thing this post is about.
            </div>
            <p className="text-body-md text-on-surface-muted mt-1">
              Stitch real repositories in the browser — no install.
            </p>
          </div>
          <Link
            to="/workspace"
            className="inline-flex items-center gap-2 rounded bg-gradient-to-r from-primary to-secondary px-4 py-2 font-label text-label-lg text-on-primary hover:opacity-90 transition-opacity"
          >
            Open the canvas <Icon name="arrowRight" className="w-4 h-4" />
          </Link>
        </div>
      </Container>
    </MarketingLayout>
  );
}
