import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { MarketingLayout } from '../components/layout/MarketingLayout';
import { PageHero, TemplateCard, CtaSection } from '../components/marketing/Marketing';
import { Container } from '../design-system';
import { Icon } from '../components/ui/Icon';
import { TEMPLATE_CATEGORIES, TEMPLATE_GALLERY, type TemplateGalleryItem } from '../business/content';
import { useStitchStore } from '../store/useStitchStore';
import { TELEMETRY_EVENTS, trackEvent } from '../services/telemetry';

export function TemplatesPage() {
  const navigate = useNavigate();
  const launchWorkspaceWithRepos = useStitchStore((s) => s.launchWorkspaceWithRepos);
  const [category, setCategory] = useState<(typeof TEMPLATE_CATEGORIES)[number]>('All');
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    return TEMPLATE_GALLERY.filter((t) => {
      if (category !== 'All' && t.category !== category) return false;
      if (!query.trim()) return true;
      const q = query.toLowerCase();
      return (
        t.name.toLowerCase().includes(q) ||
        t.tagline.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        t.repos.some((r) => r.toLowerCase().includes(q))
      );
    });
  }, [category, query]);

  const remix = (template: TemplateGalleryItem) => {
    trackEvent(TELEMETRY_EVENTS.TEMPLATE_REMIX, {
      templateId: template.id,
      category: template.category,
      presetId: template.presetId,
      repoCount: template.repos.length,
    });
    void launchWorkspaceWithRepos(template.repos, [], {
      prompt: template.prompt,
      presetId: template.presetId,
    });
    navigate('/workspace');
  };

  return (
    <MarketingLayout>
      <PageHero
        eyebrow="Template gallery"
        title="Start from a running product, not a blank canvas."
        description="Every template stitches real open-source repositories into a live frontend. Remix one, swap repos, and export your own."
        actions={
          <label className="relative w-full max-w-md">
            <span className="sr-only">Search templates</span>
            <Icon name="search" className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-muted" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search templates, repos or categories…"
              className="w-full rounded bg-background/70 border border-outline text-body-md text-on-surface pl-9 pr-3 py-2.5 focus:outline-none focus:border-outline-strong focus:ring-2 focus:ring-primary/30 placeholder-on-surface-muted"
            />
          </label>
        }
      />

      <Container className="pb-16">
        <div className="flex flex-wrap items-center justify-center gap-1.5 mb-8">
          {TEMPLATE_CATEGORIES.map((c) => {
            const active = category === c;
            return (
              <button
                key={c}
                type="button"
                onClick={() => setCategory(c)}
                aria-pressed={active}
                className={`px-3 py-1.5 rounded-full border font-label text-label-md transition-colors ${
                  active
                    ? 'bg-primary-soft text-on-primary-soft border-primary/40'
                    : 'bg-surface text-on-surface-muted border-outline hover:border-outline-strong hover:text-on-surface'
                }`}
              >
                {c}
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-gutter-md">
          {filtered.map((t) => (
            <TemplateCard key={t.id} template={t} onRemix={remix} />
          ))}
        </div>

        {filtered.length === 0 && (
          <div className="rounded-md border border-outline bg-surface/60 p-10 text-center">
            <p className="text-body-lg text-on-surface">No templates match “{query}”.</p>
            <p className="text-body-md text-on-surface-muted mt-1">Try a different keyword or category.</p>
          </div>
        )}
      </Container>

      <CtaSection
        title="Have a repo worth turning into a template?"
        description="Templates are just a manifest. Open a PR and add yours to the gallery."
        primary={{ label: 'Contribute a template', to: '/contributing' }}
        secondary={{ label: 'Read the docs', to: '/docs' }}
      />
    </MarketingLayout>
  );
}
