import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { ContactPage } from './ContactPage';

describe('ContactPage', () => {
  it('renders all four Direct channels as clickable mailto and external GitHub anchors', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/contact?intent=enterprise']}>
        <ContactPage />
      </MemoryRouter>
    );

    expect(html).toContain('href="mailto:hello@repostitch.dev"');
    expect(html).toContain('href="mailto:security@repostitch.dev"');
    expect(html).toContain('href="mailto:careers@repostitch.dev"');
    expect(html).toContain('href="https://github.com/superhypersource/repostitch"');
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).toContain('Enterprise sales');
    expect(html).not.toContain('Message received');
  });
});
