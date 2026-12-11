import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { FaqItem, TemplateGalleryItem, Testimonial } from '../../business/content';
import {
  annualSavingsPercent,
  type BillingCycle,
  formatPrice,
  formatPriceSuffix,
  type Plan,
} from '../../business/plans';
import {
  Badge,
  Body,
  Button,
  Card,
  Chip,
  Container,
  Display,
  Mono,
  StatusDot,
  Title,
} from '../../design-system';

/* ------------------------------- Page hero -------------------------------- */
export interface PageHeroProps {
  eyebrow?: string;
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  align?: 'center' | 'left';
  children?: ReactNode;
}

export function PageHero({
  eyebrow,
  title,
  description,
  actions,
  align = 'center',
  children,
}: PageHeroProps) {
  const centered = align === 'center';
  return (
    <section className={`relative pt-14 pb-10 ${centered ? 'text-center' : ''}`}>
      <Container>
        <div
          className={`flex flex-col gap-gutter-md ${centered ? 'items-center' : 'items-start'} max-w-4xl ${centered ? 'mx-auto' : ''}`}
        >
          {eyebrow && (
            <Badge variant="outline" tone="secondary" icon={<StatusDot tone="secondary" pulse />}>
              {eyebrow}
            </Badge>
          )}
          <Display className="text-display-lg-mobile md:text-[48px] md:leading-[56px]">
            {title}
          </Display>
          {description && (
            <Body
              className={`text-body-lg max-w-2xl ${centered ? 'mx-auto text-pretty' : 'text-pretty'}`}
            >
              {description}
            </Body>
          )}
          {actions && (
            <div
              className={`flex flex-wrap items-center gap-2.5 ${centered ? 'justify-center' : ''}`}
            >
              {actions}
            </div>
          )}
          {children}
        </div>
      </Container>
    </section>
  );
}

/* ------------------------------- Stat grid -------------------------------- */
export function StatGrid({ stats }: { stats: Array<{ value: string; label: string }> }) {
  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-gutter-md">
      {stats.map((s) => (
        <div key={s.label} className="rounded-md border border-outline bg-surface/60 p-5">
          <div className="font-display text-headline-lg text-on-background">{s.value}</div>
          <div className="font-mono text-mono-sm text-on-surface-muted mt-1">{s.label}</div>
        </div>
      ))}
    </div>
  );
}

/* ------------------------------ Logo cloud -------------------------------- */
const LOGOS = ['Acme Labs', 'Northwind', 'Globex', 'Initech', 'Umbrella', 'Vertex Health'];

export function LogoCloud({ label = 'Trusted by fast-moving product teams' }: { label?: string }) {
  return (
    <div className="flex flex-col items-center gap-4 py-8">
      <Mono className="text-[11px] uppercase tracking-wider">{label}</Mono>
      <div className="flex flex-wrap items-center justify-center gap-x-8 gap-y-3">
        {LOGOS.map((name) => (
          <span key={name} className="font-headline text-title-md text-on-surface-muted/70">
            {name}
          </span>
        ))}
      </div>
    </div>
  );
}

/* ------------------------------ Testimonials ------------------------------ */
export function TestimonialCard({ t }: { t: Testimonial }) {
  return (
    <Card variant="minimal" padding="lg" className="h-full flex flex-col gap-4">
      <blockquote className="text-body-md text-on-surface leading-relaxed">“{t.quote}”</blockquote>
      <figcaption className="mt-auto flex items-center gap-3">
        <span
          className="w-9 h-9 rounded-full flex items-center justify-center font-label text-label-md text-on-primary shrink-0"
          style={{
            background: `linear-gradient(135deg, hsl(${t.hue} 70% 60%), hsl(${(t.hue + 40) % 360} 70% 55%))`,
          }}
          aria-hidden="true"
        >
          {t.name.slice(0, 1)}
        </span>
        <div className="min-w-0">
          <div className="font-label text-label-md text-on-surface truncate">{t.name}</div>
          <div className="font-mono text-[11px] text-on-surface-muted truncate">
            {t.role} · {t.company}
          </div>
        </div>
      </figcaption>
    </Card>
  );
}

export function TestimonialGrid({ items }: { items: Testimonial[] }) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-gutter-md">
      {items.map((t) => (
        <TestimonialCard key={t.name} t={t} />
      ))}
    </div>
  );
}

/* --------------------------------- FAQ ------------------------------------ */
export function FaqAccordion({ items }: { items: FaqItem[] }) {
  return (
    <div className="flex flex-col gap-2">
      {items.map((item) => (
        <details
          key={item.question}
          className="group rounded-md border border-outline bg-surface/60 open:bg-surface/80 open:border-outline-strong transition-colors"
        >
          <summary className="flex items-center justify-between gap-3 px-4 py-3 cursor-pointer list-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-md">
            <span className="font-label text-label-lg text-on-surface">{item.question}</span>
            <span
              className="shrink-0 text-on-surface-muted group-open:rotate-45 transition-transform"
              aria-hidden="true"
            >
              <svg
                aria-hidden="true"
                className="w-4 h-4"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="M12 5v14M5 12h14" strokeLinecap="round" />
              </svg>
            </span>
          </summary>
          <div className="px-4 pb-4 -mt-1">
            <p className="text-body-md text-on-surface-muted">{item.answer}</p>
          </div>
        </details>
      ))}
    </div>
  );
}

/* ------------------------------ Pricing card ------------------------------ */
export interface PricingCardProps {
  plan: Plan;
  cycle: BillingCycle;
  current?: boolean;
  onSelect: (plan: Plan) => void;
}

export function PricingCard({ plan, cycle, current = false, onSelect }: PricingCardProps) {
  const savings = annualSavingsPercent(plan);
  return (
    <div
      className={`relative flex flex-col rounded-lg border p-6 bg-surface/70 transition-colors ${
        plan.highlighted
          ? 'border-primary/60 shadow-[0_0_40px_rgba(139,92,246,0.18)]'
          : 'border-outline hover:border-outline-strong'
      }`}
    >
      {plan.badge && (
        <span className="absolute -top-2.5 left-6">
          <Badge
            variant="soft"
            tone={plan.highlighted ? 'primary' : 'secondary'}
            className="whitespace-nowrap"
          >
            {plan.badge}
          </Badge>
        </span>
      )}
      <div className="flex flex-col gap-1.5">
        <Title className="text-title-md text-on-surface">{plan.name}</Title>
        <p className="text-body-md text-on-surface-muted min-h-[48px]">{plan.tagline}</p>
      </div>

      <div className="mt-5 flex items-end gap-1.5">
        <span className="font-display text-display-lg text-on-background leading-none">
          {formatPrice(plan, cycle)}
        </span>
        <span className="font-mono text-mono-sm text-on-surface-muted mb-1">
          {formatPriceSuffix(plan, cycle)}
        </span>
      </div>
      {cycle === 'annual' && savings > 0 && (
        <span className="mt-1.5 font-mono text-[11px] text-success">
          Save {savings}% vs monthly
        </span>
      )}

      <ul className="mt-5 flex flex-col gap-2 flex-1">
        {plan.features.map((f) => (
          <li key={f} className="flex items-start gap-2 text-body-md text-on-surface-muted">
            <svg
              className="w-4 h-4 shrink-0 mt-0.5 text-success"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
            >
              <path d="M20 6L9 17l-5-5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <span>{f}</span>
          </li>
        ))}
      </ul>

      <div className="mt-6">
        {current ? (
          <Button variant="outline" size="md" fullWidth disabled>
            Current plan
          </Button>
        ) : (
          <Button
            variant={plan.highlighted ? 'primary' : 'secondary'}
            size="md"
            fullWidth
            onClick={() => onSelect(plan)}
          >
            {plan.cta}
          </Button>
        )}
      </div>
    </div>
  );
}

/* ----------------------------- Template card ------------------------------ */
export function TemplateCard({
  template,
  onRemix,
}: {
  template: TemplateGalleryItem;
  onRemix: (t: TemplateGalleryItem) => void;
}) {
  return (
    <Card
      variant="action"
      padding="lg"
      className="framer-card-hover h-full justify-between gap-3"
      footer={
        <div className="flex items-center justify-between">
          <Mono className="tabular-nums">
            {template.repos.length} repos · {template.bootMs}ms
          </Mono>
          <Button variant="outline" size="sm" onClick={() => onRemix(template)}>
            Remix
          </Button>
        </div>
      }
    >
      <header className="flex items-start justify-between gap-2">
        <div className="flex flex-col gap-1 min-w-0">
          <Title className="text-title-md text-on-surface truncate">{template.name}</Title>
          <span className="font-mono text-mono-sm text-secondary truncate">{template.tagline}</span>
        </div>
        <Badge variant="soft" tone="secondary" className="shrink-0">
          {template.category}
        </Badge>
      </header>
      <p className="text-body-md text-on-surface-muted line-clamp-3">{template.description}</p>
      <div className="flex flex-wrap gap-1.5">
        {template.repos.slice(0, 3).map((repo) => (
          <Chip
            key={repo}
            variant="repo"
            dot={repo.length % 2 === 0 ? 'primary' : 'secondary'}
            className="text-[11px]"
          >
            {repo}
          </Chip>
        ))}
      </div>
    </Card>
  );
}

/* -------------------------------- CTA band -------------------------------- */
export interface CtasectionProps {
  title: ReactNode;
  description?: ReactNode;
  primary?: { label: string; to?: string; onClick?: () => void };
  secondary?: { label: string; to?: string; onClick?: () => void };
  note?: string;
}

export function CtaSection({ title, description, primary, secondary, note }: CtasectionProps) {
  return (
    <section className="pb-20">
      <Container>
        <div className="relative rounded-lg border border-outline-strong bg-surface/80 overflow-hidden p-8 lg:p-12 text-center flex flex-col items-center gap-gutter-md">
          <div
            className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-[560px] h-[260px] rounded-full bg-primary/20 blur-[100px]"
            aria-hidden="true"
          />
          <h2 className="relative font-headline text-headline-lg-mobile md:text-headline-lg text-on-background text-balance max-w-2xl">
            {title}
          </h2>
          {description && <Body className="relative text-body-lg max-w-xl">{description}</Body>}
          <div className="relative flex flex-wrap items-center justify-center gap-2">
            {primary &&
              (primary.to ? (
                <Link
                  to={primary.to}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded bg-gradient-to-r from-primary to-secondary text-on-primary font-label text-label-lg hover:opacity-90 transition-opacity shadow-[0_0_24px_rgba(139,92,246,0.45)]"
                >
                  {primary.label}
                </Link>
              ) : (
                <Button variant="primary" size="lg" onClick={primary.onClick}>
                  {primary.label}
                </Button>
              ))}
            {secondary &&
              (secondary.to ? (
                <Link
                  to={secondary.to}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded bg-surface-elevated text-on-surface border border-outline-strong font-label text-label-lg hover:border-primary transition-colors"
                >
                  {secondary.label}
                </Link>
              ) : (
                <Button variant="outline" size="lg" onClick={secondary.onClick}>
                  {secondary.label}
                </Button>
              ))}
          </div>
          {note && <Mono className="relative text-[11px]">{note}</Mono>}
        </div>
      </Container>
    </section>
  );
}
