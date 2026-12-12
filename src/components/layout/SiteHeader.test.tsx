import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { MobileNavDrawer, SiteHeader } from './SiteHeader';

describe('SiteHeader mobile drawer', () => {
  it('renders Sign in and Create account links without duplicate Docs when signed out', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/']}>
        <MobileNavDrawer
          user={null}
          githubUser={null}
          hasActiveAiKey={false}
          onNavigateHash={() => {}}
          onClose={() => {}}
          onOpenGemini={() => {}}
          onOpenGitHub={() => {}}
        />
      </MemoryRouter>
    );

    const docsMatches = html.match(/href="\/docs"/g) ?? [];
    expect(docsMatches).toHaveLength(1);
    expect(html).toContain('href="/login"');
    expect(html).toContain('Sign in');
    expect(html).toContain('href="/signup"');
    expect(html).toContain('Create account');
    expect(html).toContain('role="separator"');
  });

  it('omits Sign in and Create account links when signed in and still avoids duplicate Docs', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/']}>
        <MobileNavDrawer
          user={{
            id: 'acct_demo',
            name: 'Demo Builder',
            email: 'demo@repostitch.dev',
            provider: 'email',
            plan: 'team',
            createdAt: '2026-01-05T09:00:00.000Z',
          }}
          githubUser={null}
          hasActiveAiKey={true}
          onNavigateHash={() => {}}
          onClose={() => {}}
          onOpenGemini={() => {}}
          onOpenGitHub={() => {}}
        />
      </MemoryRouter>
    );

    const docsMatches = html.match(/href="\/docs"/g) ?? [];
    expect(docsMatches).toHaveLength(1);
    expect(html).not.toContain('href="/login"');
    expect(html).not.toContain('href="/signup"');
  });

  it('keeps Launch Canvas in the top bar when signed out', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/']}>
        <SiteHeader />
      </MemoryRouter>
    );

    expect(html).toContain('Launch Canvas');
    expect(html).toContain('Open menu');
  });
});
