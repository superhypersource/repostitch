import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { Button } from './Button';
import { CardDescription, CardTitle } from './Card';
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
    function hasNestedInteractive(html: string): boolean {
      let buttonDepth = 0;
      const tagRegex = /<\/?button\b[^>]*>|<input\b[^>]*>/gi;
      for (const match of html.matchAll(tagRegex)) {
        const tag = match[0].toLowerCase();
        if (tag.startsWith('</button')) {
          buttonDepth = Math.max(0, buttonDepth - 1);
        } else if (tag.startsWith('<button')) {
          if (buttonDepth > 0) return true;
          buttonDepth += 1;
        } else if (tag.startsWith('<input') && buttonDepth > 0) {
          return true;
        }
      }
      return false;
    }

    it('emits aria-pressed on native button inside filter chips without role="button" on outer span', () => {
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

      expect(activeHtml).toMatch(/^<span\b(?![^>]*(role="button"|tabindex|aria-pressed))/);
      expect(activeHtml).toContain('<button type="button"');
      expect(activeHtml).toContain('aria-pressed="true"');
      expect(activeHtml).not.toContain('role="button"');
      expect(inactiveHtml).toMatch(/^<span\b(?![^>]*(role="button"|tabindex|aria-pressed))/);
      expect(inactiveHtml).toContain('<button type="button"');
      expect(inactiveHtml).toContain('aria-pressed="false"');
      expect(inactiveHtml).not.toContain('role="button"');
    });

    it('renders sibling native buttons with zero nesting and 24x24px target sizing when both onClick and onRemove are set', () => {
      const html = renderToStaticMarkup(
        <Chip variant="repo" onClick={() => {}} onRemove={() => {}} removeLabel="Remove shadcn/ui">
          shadcn/ui
        </Chip>
      );

      expect(html).toMatch(/^<span\b(?![^>]*(role="button"|tabindex))/);
      expect(html).not.toContain('role="button"');
      expect(hasNestedInteractive(html)).toBe(false);

      const buttonMatches = html.match(/<button type="button"/g) ?? [];
      expect(buttonMatches).toHaveLength(2);
      expect(html).toContain('aria-label="Remove shadcn/ui"');
      expect(html).toContain('w-6 h-6');
      expect(html).toContain('min-h-[24px]');
      expect(html.match(/focus-visible:ring-2/g)).toHaveLength(2);
    });

    it('omits aria-pressed on repo and action chips and enforces min-h-[24px] py-1 on action chips', () => {
      const repoHtml = renderToStaticMarkup(<Chip variant="repo">shadcn/ui</Chip>);
      const actionHtml = renderToStaticMarkup(<Chip variant="action">AI Agent Studio</Chip>);
      const clickableActionHtml = renderToStaticMarkup(
        <Chip variant="action" onClick={() => {}}>
          AI Agent Studio
        </Chip>
      );

      expect(repoHtml).not.toContain('aria-pressed');
      expect(actionHtml).not.toContain('aria-pressed');
      expect(actionHtml).toContain('min-h-[24px]');
      expect(actionHtml).toContain('py-1');
      expect(clickableActionHtml).not.toContain('aria-pressed');
      expect(clickableActionHtml).toContain('<button type="button"');
      expect(clickableActionHtml).toContain('min-h-[24px]');
      expect(clickableActionHtml).toContain('py-1');
    });
  });
});
