import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { SignupPage } from './SignupPage';
import { LoginPage } from './LoginPage';

describe('Auth pages initial render', () => {
  it('renders SignupPage with selected plan badge and clean field state', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/signup?plan=pro']}>
        <SignupPage />
      </MemoryRouter>
    );

    expect(html).toContain('Selected plan: Pro');
    expect(html).toContain('Full name');
    expect(html).toContain('Work email');
    expect(html).toContain('Password');
    expect(html).not.toContain('aria-invalid="true"');
    expect(html).not.toContain('role="alert"');
  });

  it('renders LoginPage with email, password, demo account, and clean field state', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/login']}>
        <LoginPage />
      </MemoryRouter>
    );

    expect(html).toContain('Email');
    expect(html).toContain('Password');
    expect(html).toContain('Use the demo account');
    expect(html).not.toContain('aria-invalid="true"');
    expect(html).not.toContain('role="alert"');
  });
});
