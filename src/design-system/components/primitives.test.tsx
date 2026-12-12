import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  Button,
  CardDescription,
  CardTitle,
  Chip,
  Dialog,
  Icon,
  ICON_NAMES,
  Select,
  Tabs,
  Textarea,
} from '../index';
import { Icon as LegacyUiIcon } from '../../components/ui/Icon';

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

  describe('Icon', () => {
    it('renders every catalog glyph as an accessible 24x24 svg', () => {
      expect(ICON_NAMES.length).toBeGreaterThanOrEqual(60);
      for (const name of ICON_NAMES) {
        const html = renderToStaticMarkup(<Icon name={name} className="w-4 h-4" />);
        expect(html).toContain('<svg');
        expect(html).toContain('viewBox="0 0 24 24"');
        expect(html).toContain('aria-hidden="true"');
      }
    });

    it('keeps src/components/ui/Icon.tsx as a thin re-export of the same Icon component', () => {
      expect(LegacyUiIcon).toBe(Icon);
    });
  });

  describe('Tabs', () => {
    it('renders WAI-ARIA tablist with roving tabindex and focus-visible rings', () => {
      const html = renderToStaticMarkup(
        <Tabs
          aria-label="Workspace view mode"
          value="split"
          onChange={() => {}}
          options={[
            { value: 'canvas', label: 'Canvas' },
            { value: 'split', label: 'Split View' },
            { value: 'preview', label: 'Full Preview' },
          ]}
        />
      );

      expect(html).toContain('role="tablist"');
      expect(html).toContain('aria-label="Workspace view mode"');
      expect(html).toContain('role="tab"');
      expect(html).toContain('aria-selected="true"');
      expect(html).toContain('tabindex="0"');
      expect(html).toContain('tabindex="-1"');
      expect(html).toContain('focus-visible:ring-2');
    });
  });

  describe('Select', () => {
    it('associates label, options, hint/error, and focus-visible styles via useId', () => {
      const html = renderToStaticMarkup(
        <Select
          label="Design System Preset"
          value="linear"
          onChange={() => {}}
          error="Select a valid preset"
          options={[
            { value: 'linear', label: 'Linear Dark' },
            { value: 'vercel', label: 'Vercel Minimal' },
          ]}
        />
      );

      const idMatch = html.match(/for="([^"]+)"/);
      expect(idMatch).not.toBeNull();
      const selectId = idMatch![1];
      expect(html).toContain(`id="${selectId}"`);
      expect(html).toContain(`aria-describedby="${selectId}-error"`);
      expect(html).toContain('aria-invalid="true"');
      expect(html).toContain('focus-visible:ring-2');
      expect(html).toContain('Linear Dark');
    });
  });

  describe('Textarea', () => {
    it('associates label, hint, and focus-visible styles via useId', () => {
      const html = renderToStaticMarkup(
        <Textarea
          label="Extra Guidance"
          hint="Optional domain notes"
          rows={3}
          value="Keep borders hairline"
          onChange={() => {}}
        />
      );

      const idMatch = html.match(/for="([^"]+)"/);
      expect(idMatch).not.toBeNull();
      const textareaId = idMatch![1];
      expect(html).toContain(`id="${textareaId}"`);
      expect(html).toContain(`aria-describedby="${textareaId}-hint"`);
      expect(html).toContain('focus-visible:ring-2');
      expect(html).toContain('Optional domain notes');
    });
  });

  describe('Dialog', () => {
    it('generates unique ARIA title and description IDs across mounted instances and renders optional headerActions', () => {
      const html = renderToStaticMarkup(
        <>
          <Dialog
            open
            onClose={() => {}}
            title="First"
            description="First description"
            headerActions={<span data-testid="header-action">Sync</span>}
          >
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
      expect(html).toContain('data-testid="header-action"');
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

    it('renders nothing when closed', () => {
      const html = renderToStaticMarkup(
        <Dialog open={false} onClose={() => {}} title="Hidden">
          Secret
        </Dialog>
      );
      expect(html).toBe('');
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
