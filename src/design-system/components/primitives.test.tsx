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

    it('applies size presets and custom maxWidth overrides (Tailwind class or CSS length)', () => {
      const expectedSizes: Array<[NonNullable<Parameters<typeof Dialog>[0]['size']>, string]> = [
        ['sm', 'max-w-sm'],
        ['md', 'max-w-lg'],
        ['lg', 'max-w-2xl'],
        ['xl', 'max-w-4xl'],
        ['2xl', 'max-w-5xl'],
        ['full', 'max-w-full'],
      ];

      for (const [size, expectedClass] of expectedSizes) {
        const html = renderToStaticMarkup(
          <Dialog open onClose={() => {}} title="Sized" size={size}>
            Body
          </Dialog>
        );
        expect(html).toContain(expectedClass);
        expect(html).toContain('z-50');
      }

      const tailwindMaxWidthHtml = renderToStaticMarkup(
        <Dialog open onClose={() => {}} title="Custom TW" maxWidth="max-w-3xl">
          Body
        </Dialog>
      );
      expect(tailwindMaxWidthHtml).toContain('max-w-3xl');
      expect(tailwindMaxWidthHtml).not.toContain('max-w-lg');
      expect(tailwindMaxWidthHtml).not.toContain('style=');

      const cssMaxWidthHtml = renderToStaticMarkup(
        <Dialog open onClose={() => {}} title="Custom CSS" maxWidth="760px">
          Body
        </Dialog>
      );
      expect(cssMaxWidthHtml).toContain('style="max-width:760px"');
      expect(cssMaxWidthHtml).not.toContain('max-w-lg');
    });

    it('supports modal, fullscreen, and drawer presentation modes', () => {
      const modalHtml = renderToStaticMarkup(
        <Dialog open onClose={() => {}} title="Modal" presentation="modal">
          Body
        </Dialog>
      );
      expect(modalHtml).toContain('data-presentation="modal"');
      expect(modalHtml).toContain('items-center justify-center');

      const fullscreenHtml = renderToStaticMarkup(
        <Dialog open onClose={() => {}} title="Fullscreen" presentation="fullscreen" maxWidth="760px">
          Body
        </Dialog>
      );
      expect(fullscreenHtml).toContain('data-presentation="fullscreen"');
      expect(fullscreenHtml).toContain('w-screen h-screen max-h-screen max-w-none rounded-none');
      expect(fullscreenHtml).not.toContain('max-width:760px');

      const drawerHtml = renderToStaticMarkup(
        <Dialog open onClose={() => {}} title="Drawer" presentation="drawer" size="lg">
          Body
        </Dialog>
      );
      expect(drawerHtml).toContain('data-presentation="drawer"');
      expect(drawerHtml).toContain('items-stretch justify-end');
      expect(drawerHtml).toContain('rounded-l-lg');
      expect(drawerHtml).toContain('max-w-2xl');
    });

    it('renders headerLeading, headerSlot, footer, footerSlot, bodyClassName, and closeLabel', () => {
      const slottedHtml = renderToStaticMarkup(
        <Dialog
          open
          onClose={() => {}}
          title="Inspector"
          description="Inspect components"
          headerLeading={<span data-testid="leading">ICON</span>}
          headerSlot={<span data-testid="header-slot">BADGE</span>}
          footer={<button type="button">Ignored Footer</button>}
          footerSlot={<div data-testid="footer-slot">Sticky Footer</div>}
          bodyClassName="p-0 custom-body"
          closeLabel="Close inspector"
        >
          Body content
        </Dialog>
      );

      expect(slottedHtml).toContain('data-testid="leading"');
      expect(slottedHtml).toContain('data-testid="header-slot"');
      expect(slottedHtml).toContain('data-testid="footer-slot"');
      expect(slottedHtml).not.toContain('Ignored Footer');
      expect(slottedHtml).toContain('custom-body');
      expect(slottedHtml).toContain('aria-label="Close inspector"');

      const standardFooterHtml = renderToStaticMarkup(
        <Dialog
          open
          onClose={() => {}}
          title="Standard"
          footer={<button type="button">Confirm</button>}
          showClose={false}
        >
          Body
        </Dialog>
      );

      expect(standardFooterHtml).toContain('Confirm');
      expect(standardFooterHtml).not.toContain('aria-label="Close dialog"');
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
});
