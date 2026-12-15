import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { Icon, ICON_NAMES } from '../index';
import { Icon as LegacyIcon } from '../../components/ui/Icon';

describe('Icon primitive', () => {
  it('defaults decorative icons to aria-hidden="true" without role or aria-label', () => {
    const html = renderToStaticMarkup(<Icon name="sparkles" />);
    expect(html).toContain('aria-hidden="true"');
    expect(html).not.toContain('role="img"');
    expect(html).not.toContain('aria-label=');
    expect(html).toContain('stroke-width="1.7"');
  });

  it('renders role="img" and aria-label when label prop is provided', () => {
    const html = renderToStaticMarkup(<Icon name="shield" label="Verified open design" />);
    expect(html).toContain('role="img"');
    expect(html).toContain('aria-label="Verified open design"');
    expect(html).not.toContain('aria-hidden="true"');
  });

  it('preserves backward-compatible re-export from components/ui/Icon', () => {
    expect(LegacyIcon).toBe(Icon);
  });

  it('renders every registered glyph name without falling back unexpectedly', () => {
    expect(ICON_NAMES.length).toBeGreaterThanOrEqual(90);
    for (const name of ICON_NAMES) {
      const html = renderToStaticMarkup(<Icon name={name} />);
      expect(html).toContain('<svg');
      expect(html).toContain('aria-hidden="true"');
    }
  });
});
