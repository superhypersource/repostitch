import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { Alert } from './Alert';
import { Button } from './Button';
import { CardDescription, CardTitle, InteractiveCard } from './Card';
import { Checkbox } from './Checkbox';
import { Chip } from './Chip';
import { Dialog } from './Dialog';
import { EmptyState } from './EmptyState';
import { Select } from './Select';
import { Skeleton } from './Skeleton';
import { Spinner } from './Spinner';
import { Switch } from './Switch';
import { Textarea } from './Textarea';
import { Toast } from './Toast';
import { Tooltip } from './Tooltip';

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

  describe('Tooltip & InteractiveCard', () => {
    it('links trigger to tooltip via aria-describedby and role="tooltip"', () => {
      const html = renderToStaticMarkup(
        <Tooltip content="Undo (Cmd/Ctrl+Z)" placement="bottom">
          <button type="button">Undo</button>
        </Tooltip>
      );

      const describedBy = html.match(/aria-describedby="([^"]+)"/)?.[1];
      const tooltipId = html.match(/id="([^"]+)" role="tooltip"/)?.[1];

      expect(describedBy).toBeTruthy();
      expect(tooltipId).toBe(describedBy);
      expect(html).toContain('Undo (Cmd/Ctrl+Z)');
      expect(html).not.toContain('title=');
    });

    it('renders InteractiveCard with Tooltip instead of a native HTML title attribute', () => {
      const html = renderToStaticMarkup(
        <InteractiveCard onActivate={() => {}} triggerTitle="Inspect repository">
          <span>shadcn/ui</span>
        </InteractiveCard>
      );

      expect(html).toContain('role="tooltip"');
      expect(html).toContain('Inspect repository');
      expect(html).toContain('aria-describedby=');
      expect(html).not.toMatch(/<button[^>]*\stitle="/);
    });
  });

  describe('Alert & Toast', () => {
    it('assigns role="alert" for error/warning tones and role="status" for info/success tones', () => {
      const errorHtml = renderToStaticMarkup(
        <Alert tone="error" title="Fetch failed" onDismiss={() => {}}>
          Rate limit exceeded
        </Alert>
      );
      const infoHtml = renderToStaticMarkup(
        <Alert tone="info" title="Synced">
          Latest branch loaded
        </Alert>
      );

      expect(errorHtml).toContain('role="alert"');
      expect(errorHtml).toContain('aria-live="assertive"');
      expect(errorHtml).toContain('aria-label="Dismiss alert"');
      expect(infoHtml).toContain('role="status"');
      expect(infoHtml).toContain('aria-live="polite"');
    });

    it('renders Toast with tone-appropriate live role and omits markup when closed', () => {
      const openHtml = renderToStaticMarkup(
        <Toast tone="success" title="Saved" description="Workspace snapshot copied" onDismiss={() => {}} />
      );
      const closedHtml = renderToStaticMarkup(
        <Toast open={false} tone="error" title="Hidden" />
      );

      expect(openHtml).toContain('role="status"');
      expect(openHtml).toContain('aria-atomic="true"');
      expect(openHtml).toContain('Workspace snapshot copied');
      expect(openHtml).toContain('aria-label="Dismiss notification"');
      expect(closedHtml).toBe('');
    });
  });

  describe('Spinner, Skeleton & EmptyState', () => {
    it('renders Spinner with role="status", accessible label, and explicit size classes', () => {
      const html = renderToStaticMarkup(<Spinner size="lg" label="Syncing repository" />);

      expect(html).toContain('role="status"');
      expect(html).toContain('w-8 h-8');
      expect(html).toContain('Syncing repository');
    });

    it('renders Skeleton as decorative aria-hidden placeholders reserving space', () => {
      const textHtml = renderToStaticMarkup(<Skeleton variant="text" lines={3} />);
      const circleHtml = renderToStaticMarkup(<Skeleton variant="circle" size="md" />);

      expect(textHtml).toContain('aria-hidden="true"');
      expect(textHtml.match(/animate-pulse/g)).toHaveLength(3);
      expect(circleHtml).toContain('w-10 h-10 rounded-full');
    });

    it('renders EmptyState with heading, description, and action slot', () => {
      const html = renderToStaticMarkup(
        <EmptyState
          title="No repositories connected"
          description="Add a repository to begin stitching."
          action={<Button size="sm">Add Repo</Button>}
        />
      );

      expect(html).toContain('No repositories connected');
      expect(html).toContain('Add a repository to begin stitching.');
      expect(html).toContain('Add Repo');
    });
  });

  describe('Form primitives: Select, Textarea, Checkbox & Switch', () => {
    it('wires label, hint, error, aria-invalid, and aria-describedby on Select', () => {
      const hintHtml = renderToStaticMarkup(
        <Select
          label="Design preset"
          hint="Controls typography and spacing"
          options={[{ value: 'framer', label: 'Framer Kinetic' }]}
        />
      );
      const errorHtml = renderToStaticMarkup(
        <Select
          label="Design preset"
          error="Please pick a preset"
          options={[{ value: 'framer', label: 'Framer Kinetic' }]}
        />
      );

      const selectId = errorHtml.match(/<select[^>]*\sid="([^"]+)"/)?.[1];
      expect(hintHtml).toContain('aria-describedby=');
      expect(hintHtml).not.toContain('aria-invalid="true"');
      expect(errorHtml).toContain(`for="${selectId}"`);
      expect(errorHtml).toContain('aria-invalid="true"');
      expect(errorHtml).toContain(`aria-describedby="${selectId}-error"`);
      expect(errorHtml).toContain(`id="${selectId}-error"`);
    });

    it('wires label, hint, error, aria-invalid, and aria-describedby on Textarea', () => {
      const html = renderToStaticMarkup(
        <Textarea label="Guidance" error="Notes are too long" rows={3} />
      );
      const textareaId = html.match(/<textarea[^>]*\sid="([^"]+)"/)?.[1];

      expect(html).toContain(`for="${textareaId}"`);
      expect(html).toContain('aria-invalid="true"');
      expect(html).toContain(`aria-describedby="${textareaId}-error"`);
    });

    it('wires label, hint, error, aria-invalid, and aria-describedby on Checkbox', () => {
      const html = renderToStaticMarkup(
        <Checkbox label="Enable strict mode" hint="Validates schemas before export" />
      );
      const checkboxId = html.match(/<input[^>]*\sid="([^"]+)"/)?.[1];

      expect(html).toContain('type="checkbox"');
      expect(html).toContain(`for="${checkboxId}"`);
      expect(html).toContain(`aria-describedby="${checkboxId}-hint"`);
    });

    it('renders Switch with role="switch", aria-checked, and aria-labelledby', () => {
      const onHtml = renderToStaticMarkup(
        <Switch checked label="Auto-sync" hint="Syncs changes automatically" />
      );
      const offHtml = renderToStaticMarkup(
        <Switch checked={false} label="Auto-sync" error="Unavailable offline" />
      );

      expect(onHtml).toContain('role="switch"');
      expect(onHtml).toContain('aria-checked="true"');
      expect(onHtml).toContain('aria-labelledby=');
      expect(offHtml).toContain('aria-checked="false"');
      expect(offHtml).toContain('aria-invalid="true"');
    });
  });
});
