import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { LandingPage } from './LandingPage';
import { TemplatesPage } from './TemplatesPage';

describe('Template remix pages', () => {
  it('states that LandingPage template remix launches the studio directly', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/']}>
        <LandingPage />
      </MemoryRouter>
    );

    expect(html).toContain('Remix one to launch the studio directly.');
    expect(html).not.toContain('Remix one to prefill the studio.');
  });

  it('renders template cards with Remix controls on TemplatesPage', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/templates']}>
        <TemplatesPage />
      </MemoryRouter>
    );

    expect(html).toContain('Template gallery');
    expect(html).toContain('Remix');
  });
});
