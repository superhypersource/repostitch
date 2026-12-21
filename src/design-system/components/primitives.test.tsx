import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { Button } from './Button';
import { CardDescription, CardTitle } from './Card';
import { Chip } from './Chip';
import { Dialog } from './Dialog';
import { LiveRegion } from './LiveRegion';
import { Tab, TabList, TabPanel, Tabs, getNextTabIndex } from './Tabs';
import { ToggleButton } from './ToggleButton';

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

  describe('Tabs', () => {
    it('wires role="tablist", role="tab", role="tabpanel", aria-selected, aria-controls, aria-labelledby, and roving tabIndex', () => {
      const html = renderToStaticMarkup(
        <Tabs value="source" idPrefix="preview">
          <TabList aria-label="Preview mode">
            <Tab value="render">Live Render</Tab>
            <Tab value="source">Source</Tab>
          </TabList>
          <TabPanel value="render">Render content</TabPanel>
          <TabPanel value="source">Source content</TabPanel>
        </Tabs>
      );

      expect(html).toContain('role="tablist"');
      expect(html).toContain('aria-label="Preview mode"');
      expect(html).toContain('id="preview-tab-render"');
      expect(html).toContain('id="preview-tab-source"');
      expect(html).toContain('aria-controls="preview-panel-render"');
      expect(html).toContain('aria-controls="preview-panel-source"');
      expect(html).toContain('aria-selected="false"');
      expect(html).toContain('aria-selected="true"');
      expect(html).toContain('tabindex="-1"');
      expect(html).toContain('tabindex="0"');
      expect(html).toContain('role="tabpanel"');
      expect(html).toContain('id="preview-panel-source"');
      expect(html).toContain('aria-labelledby="preview-tab-source"');
      expect(html).toContain('Source content');
      expect(html).not.toContain('Render content');
    });

    it('resolves ArrowLeft, ArrowRight, Home, and End keyboard navigation with wrap-around', () => {
      expect(getNextTabIndex(0, 3, 'ArrowRight')).toBe(1);
      expect(getNextTabIndex(2, 3, 'ArrowRight')).toBe(0);
      expect(getNextTabIndex(0, 3, 'ArrowLeft')).toBe(2);
      expect(getNextTabIndex(1, 3, 'Home')).toBe(0);
      expect(getNextTabIndex(0, 3, 'End')).toBe(2);
      expect(getNextTabIndex(0, 3, 'Enter')).toBeNull();
      expect(getNextTabIndex(0, 3, 'ArrowDown', 'vertical')).toBe(1);
      expect(getNextTabIndex(0, 3, 'ArrowUp', 'vertical')).toBe(2);
    });
  });

  describe('ToggleButton', () => {
    it('maps required pressed prop to aria-pressed while preserving Button styling props', () => {
      const pressedHtml = renderToStaticMarkup(
        <ToggleButton pressed={true} variant="secondary" size="sm">
          TUI
        </ToggleButton>
      );
      const unpressedHtml = renderToStaticMarkup(
        <ToggleButton pressed={false} variant="outline" size="sm">
          TUI
        </ToggleButton>
      );

      expect(pressedHtml).toContain('aria-pressed="true"');
      expect(pressedHtml).toContain('type="button"');
      expect(unpressedHtml).toContain('aria-pressed="false"');
    });
  });

  describe('LiveRegion', () => {
    it('renders a mounted role="status" region with polite aria-live and aria-atomic defaults', () => {
      const defaultHtml = renderToStaticMarkup(<LiveRegion>Ready</LiveRegion>);
      const assertiveHtml = renderToStaticMarkup(
        <LiveRegion politeness="assertive" atomic={false} visuallyHidden>
          Error
        </LiveRegion>
      );

      expect(defaultHtml).toContain('role="status"');
      expect(defaultHtml).toContain('aria-live="polite"');
      expect(defaultHtml).toContain('aria-atomic="true"');
      expect(defaultHtml).toContain('Ready');

      expect(assertiveHtml).toContain('role="status"');
      expect(assertiveHtml).toContain('aria-live="assertive"');
      expect(assertiveHtml).toContain('aria-atomic="false"');
      expect(assertiveHtml).toContain('sr-only');
    });
  });
});
