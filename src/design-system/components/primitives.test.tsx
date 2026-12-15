import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { Button } from './Button';
import { CardDescription, CardTitle } from './Card';
import { Checkbox } from './Checkbox';
import { Chip } from './Chip';
import { Dialog } from './Dialog';
import { FieldError } from './FieldError';
import { FormField } from './FormField';
import { Input } from './Input';
import { Select } from './Select';
import { Textarea } from './Textarea';
import { mergeDescribedBy } from '../formContract';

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

  describe('Form primitives & validation contract', () => {
    it('mergeDescribedBy preserves caller tokens and deduplicates IDs', () => {
      expect(mergeDescribedBy('caller-a caller-b', 'field-error', 'caller-a', undefined, 'field-hint')).toBe(
        'caller-a caller-b field-error field-hint'
      );
      expect(mergeDescribedBy(undefined, false, null, '   ')).toBeUndefined();
    });

    it('Input merges caller aria-describedby with errorId and hintId and renders role="alert"', () => {
      const html = renderToStaticMarkup(
        <Input
          id="work-email"
          label="Work email"
          hint="Use your company domain."
          error="Enter a valid work email address."
          aria-describedby="external-help"
        />
      );

      expect(html).toContain('for="work-email"');
      expect(html).toContain('aria-invalid="true"');
      expect(html).toContain('aria-describedby="external-help work-email-error work-email-hint"');
      expect(html).toContain('id="work-email-error"');
      expect(html).toContain('id="work-email-hint"');
      expect(html).toContain('role="alert"');
    });

    it('Select, Textarea, Checkbox, FormField, and FieldError wire labels, aria-invalid, and aria-describedby', () => {
      const selectHtml = renderToStaticMarkup(
        <Select id="env" label="Environment" error="Required" aria-describedby="env-note">
          <option value="prod">Production</option>
        </Select>
      );
      expect(selectHtml).toContain('for="env"');
      expect(selectHtml).toContain('aria-invalid="true"');
      expect(selectHtml).toContain('aria-describedby="env-note env-error"');
      expect(selectHtml).toContain('role="alert"');

      const textareaHtml = renderToStaticMarkup(
        <Textarea id="msg" label="Message" hint="Max 500 chars" error="Message is required" />
      );
      expect(textareaHtml).toContain('for="msg"');
      expect(textareaHtml).toContain('aria-invalid="true"');
      expect(textareaHtml).toContain('aria-describedby="msg-error msg-hint"');

      const checkboxHtml = renderToStaticMarkup(
        <Checkbox id="terms" label="Accept terms" error="Please accept terms." />
      );
      expect(checkboxHtml).toContain('for="terms"');
      expect(checkboxHtml).toContain('type="checkbox"');
      expect(checkboxHtml).toContain('aria-invalid="true"');
      expect(checkboxHtml).toContain('aria-describedby="terms-error"');
      expect(checkboxHtml).toContain('role="alert"');

      const formFieldHtml = renderToStaticMarkup(
        <FormField htmlFor="custom-ctl" label="Custom" hint="Hint text" hintId="custom-hint">
          <input id="custom-ctl" aria-describedby="custom-hint" />
        </FormField>
      );
      expect(formFieldHtml).toContain('for="custom-ctl"');
      expect(formFieldHtml).toContain('id="custom-hint"');

      const fieldErrorHtml = renderToStaticMarkup(
        <FieldError id="standalone-err" message="Invalid value" />
      );
      expect(fieldErrorHtml).toContain('id="standalone-err"');
      expect(fieldErrorHtml).toContain('role="alert"');
      expect(fieldErrorHtml).toContain('Invalid value');
    });
  });
});
