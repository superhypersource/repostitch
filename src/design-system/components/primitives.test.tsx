import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { Button } from './Button';
import { CardDescription, CardTitle } from './Card';
import { Chip } from './Chip';
import { Dialog } from './Dialog';
import { Icon, ICON_SIZES, type IconName, type IconProps } from '../index';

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

  describe('Icon', () => {
    it('renders aria-hidden="true" and focusable="false" by default when label is omitted or blank', () => {
      const name: IconName = 'plus';
      const props: IconProps = { name };
      const html = renderToStaticMarkup(<Icon {...props} />);
      const blankLabelHtml = renderToStaticMarkup(<Icon name="check" label="   " />);

      expect(html).toContain('aria-hidden="true"');
      expect(html).toContain('focusable="false"');
      expect(html).not.toContain('role="img"');
      expect(html).not.toContain('aria-label=');
      expect(html).toContain('stroke-width="1.75"');
      expect(html).toContain('viewBox="0 0 24 24"');

      expect(blankLabelHtml).toContain('aria-hidden="true"');
      expect(blankLabelHtml).not.toContain('role="img"');
    });

    it('renders role="img" and aria-label instead of aria-hidden when label is provided', () => {
      const html = renderToStaticMarkup(<Icon name="shield" label="Verified security" />);

      expect(html).toContain('role="img"');
      expect(html).toContain('aria-label="Verified security"');
      expect(html).toContain('focusable="false"');
      expect(html).not.toContain('aria-hidden="true"');
    });

    it('applies standardized sm (14px), md (16px), and lg (20px) size scale tokens', () => {
      const smHtml = renderToStaticMarkup(<Icon name="plus" size="sm" />);
      const mdHtml = renderToStaticMarkup(<Icon name="plus" size="md" />);
      const lgHtml = renderToStaticMarkup(<Icon name="plus" size="lg" />);
      const defaultHtml = renderToStaticMarkup(<Icon name="plus" />);

      expect(ICON_SIZES).toEqual({ sm: 14, md: 16, lg: 20 });
      expect(smHtml).toContain('width="14" height="14"');
      expect(smHtml).toContain('w-3.5 h-3.5');
      expect(mdHtml).toContain('width="16" height="16"');
      expect(mdHtml).toContain('w-4 h-4');
      expect(lgHtml).toContain('width="20" height="20"');
      expect(lgHtml).toContain('w-5 h-5');
      expect(defaultHtml).toContain('width="16" height="16"');
      expect(defaultHtml).toContain('w-4 h-4');
    });
  });
});
