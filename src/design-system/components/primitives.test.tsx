import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  Dialog,
  Icon,
  ICON_NAMES,
  Select,
  Tabs,
  Textarea,
} from '../index';
import { Icon as LegacyUiIcon } from '../../components/ui/Icon';

describe('design-system primitives', () => {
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
    it('uses unique useId-based ARIA IDs and renders optional headerActions', () => {
      const html = renderToStaticMarkup(
        <>
          <Dialog
            open
            onClose={() => {}}
            title="First Dialog"
            description="First description"
            headerActions={<span data-testid="header-action">Sync</span>}
          >
            Body 1
          </Dialog>
          <Dialog open onClose={() => {}} title="Second Dialog">
            Body 2
          </Dialog>
        </>
      );

      const labelledByIds = [...html.matchAll(/aria-labelledby="([^"]+)"/g)].map((m) => m[1]);
      expect(labelledByIds).toHaveLength(2);
      expect(labelledByIds[0]).not.toBe(labelledByIds[1]);
      expect(labelledByIds[0]).not.toBe('dialog-title');
      expect(html).toContain('data-testid="header-action"');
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
});
