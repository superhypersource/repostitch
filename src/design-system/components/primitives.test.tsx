import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { Badge, StatusDot } from './Badge';
import { Button } from './Button';
import { Card, CardDescription, CardTitle } from './Card';
import { Chip } from './Chip';
import { Dialog } from './Dialog';

describe('Design system primitives', () => {
  describe('Button', () => {
    it('applies Tailwind icon size classes on spinner SVG without inline style dimensions', () => {
      const smHtml = renderToStaticMarkup(<Button size="sm" loading>Save</Button>);
      const mdHtml = renderToStaticMarkup(<Button size="md" loading>Save</Button>);
      const lgHtml = renderToStaticMarkup(<Button size="lg" loading>Save</Button>);

      expect(smHtml).toContain('animate-spin w-3.5 h-3.5');
      expect(mdHtml).toContain('animate-spin w-4 h-4');
      expect(lgHtml).toContain('animate-spin w-5 h-5');
      expect(smHtml).not.toContain('style=');
      expect(mdHtml).not.toContain('style=');
      expect(lgHtml).not.toContain('style=');
    });

    it('applies centered flex and Tailwind icon size classes on startIcon and endIcon wrappers', () => {
      const html = renderToStaticMarkup(
        <Button
          size="lg"
          startIcon={<svg data-testid="start" />}
          endIcon={<svg data-testid="end" />}
        >
          Launch
        </Button>
      );

      expect(html).toContain('inline-flex items-center justify-center shrink-0 w-5 h-5');
      expect(html).not.toContain('style=');
    });
  });

  describe('CardTitle & CardDescription', () => {
    it('renders distinct typography classes for sm, md, and lg CardTitle sizes', () => {
      const smHtml = renderToStaticMarkup(<CardTitle size="sm">Small</CardTitle>);
      const mdHtml = renderToStaticMarkup(<CardTitle size="md">Medium</CardTitle>);
      const lgHtml = renderToStaticMarkup(<CardTitle size="lg">Large</CardTitle>);

      expect(smHtml).toContain('text-label-lg');
      expect(mdHtml).toContain('text-title-md');
      expect(lgHtml).toContain('text-headline-md');
      expect(smHtml).not.toContain('text-title-md');
    });

    it('renders static line-clamp classes for lines 1 through 6 and handles fallbacks', () => {
      for (let lines = 1; lines <= 6; lines += 1) {
        const html = renderToStaticMarkup(
          <CardDescription lines={lines}>Clamped text</CardDescription>
        );
        expect(html).toContain(`line-clamp-${lines}`);
      }

      const overflowHtml = renderToStaticMarkup(
        <CardDescription lines={10}>Overflow clamped text</CardDescription>
      );
      expect(overflowHtml).toContain('line-clamp-6');

      const unclampedHtml = renderToStaticMarkup(
        <CardDescription>Unclamped text</CardDescription>
      );
      expect(unclampedHtml).not.toContain('line-clamp-');
    });
  });

  describe('Dialog', () => {
    it('generates unique ARIA title and description IDs across mounted instances', () => {
      const html = renderToStaticMarkup(
        <>
          <Dialog open onClose={() => {}} title="First" description="First description">
            Body 1
          </Dialog>
          <Dialog open onClose={() => {}} title="Second" description="Second description">
            Body 2
          </Dialog>
        </>
      );

      expect(html).not.toContain('id="dialog-title"');
      expect(html).not.toContain('id="dialog-description"');

      const labelledByMatches = Array.from(html.matchAll(/aria-labelledby="([^"]+)"/g), (m) => m[1]);
      const describedByMatches = Array.from(html.matchAll(/aria-describedby="([^"]+)"/g), (m) => m[1]);
      const headingIdMatches = Array.from(html.matchAll(/<h2 id="([^"]+)"/g), (m) => m[1]);
      const descIdMatches = Array.from(html.matchAll(/<p id="([^"]+)"/g), (m) => m[1]);

      expect(labelledByMatches).toHaveLength(2);
      expect(describedByMatches).toHaveLength(2);
      expect(labelledByMatches[0]).not.toBe(labelledByMatches[1]);
      expect(describedByMatches[0]).not.toBe(describedByMatches[1]);
      expect(headingIdMatches).toEqual(labelledByMatches);
      expect(descIdMatches).toEqual(describedByMatches);
    });

    it('omits aria-labelledby and aria-describedby when title and description are omitted', () => {
      const html = renderToStaticMarkup(
        <Dialog open onClose={() => {}}>
          Body only
        </Dialog>
      );

      expect(html).not.toContain('aria-labelledby');
      expect(html).not.toContain('aria-describedby');
    });
  });

  describe('Chip', () => {
    it('emits aria-pressed on filter chips reflecting active state', () => {
      const activeHtml = renderToStaticMarkup(
        <Chip variant="filter" active onClick={() => {}}>
          Framer Kinetic
        </Chip>
      );
      const inactiveHtml = renderToStaticMarkup(
        <Chip variant="filter" active={false} onClick={() => {}}>
          Webflow Editorial
        </Chip>
      );

      expect(activeHtml).toContain('aria-pressed="true"');
      expect(activeHtml).toContain('role="button"');
      expect(inactiveHtml).toContain('aria-pressed="false"');
      expect(inactiveHtml).toContain('role="button"');
    });

    it('omits aria-pressed on repo and action chips', () => {
      const repoHtml = renderToStaticMarkup(<Chip variant="repo">shadcn/ui</Chip>);
      const actionHtml = renderToStaticMarkup(<Chip variant="action">AI Agent Studio</Chip>);

      expect(repoHtml).not.toContain('aria-pressed');
      expect(actionHtml).not.toContain('aria-pressed');
    });
  });

  describe('Semantic shadow and motion tokens', () => {
    it('emits semantic shadow-* and duration-state-change classes without arbitrary shadow-[ or duration-[150ms]', () => {
      const buttonHtml = renderToStaticMarkup(<Button variant="primary">Launch</Button>);
      const elevatedCardHtml = renderToStaticMarkup(<Card variant="elevated">Elevated</Card>);
      const interactiveCardHtml = renderToStaticMarkup(<Card variant="interactive">Interactive</Card>);
      const previewCardHtml = renderToStaticMarkup(<Card variant="preview">Preview</Card>);
      const badgeDotHtml = renderToStaticMarkup(<Badge variant="dot" tone="secondary">Live</Badge>);
      const statusDotHtml = renderToStaticMarkup(<StatusDot tone="secondary" label="Live" />);
      const activeChipHtml = renderToStaticMarkup(
        <Chip variant="filter" active onClick={() => {}}>
          Framer Kinetic
        </Chip>
      );
      const dialogHtml = renderToStaticMarkup(
        <Dialog open onClose={() => {}} title="Dialog">
          Body
        </Dialog>
      );

      expect(buttonHtml).toContain('shadow-glow-primary');
      expect(buttonHtml).toContain('duration-state-change');
      expect(buttonHtml).toContain('ease-state-change');

      expect(elevatedCardHtml).toContain('shadow-card');
      expect(elevatedCardHtml).toContain('duration-state-change');
      expect(elevatedCardHtml).toContain('ease-state-change');

      expect(interactiveCardHtml).toContain('hover:shadow-card-hover');
      expect(previewCardHtml).toContain('shadow-dialog');

      expect(badgeDotHtml).toContain('shadow-glow-accent');
      expect(statusDotHtml).toContain('shadow-glow-accent');

      expect(activeChipHtml).toContain('shadow-card-hover');
      expect(activeChipHtml).toContain('duration-state-change');
      expect(activeChipHtml).toContain('ease-state-change');

      expect(dialogHtml).toContain('shadow-dialog');

      for (const html of [
        buttonHtml,
        elevatedCardHtml,
        interactiveCardHtml,
        previewCardHtml,
        badgeDotHtml,
        statusDotHtml,
        activeChipHtml,
        dialogHtml,
      ]) {
        expect(html).not.toContain('shadow-[');
        expect(html).not.toContain('duration-[150ms]');
      }
    });
  });
});
