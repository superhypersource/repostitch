import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { GitHubIcon, RepoStitchLogo } from '../Logo';
import { useShallow } from 'zustand/react/shallow';
import { useStitchStore } from '../../store/useStitchStore';
import {
  formatProviderModelBadge,
  getActiveModelLabel,
  hasActiveLlmKey,
} from '../../services/llmProvider';
import { useAuthStore } from '../../auth/authStore';
import { Button, Container } from '../../design-system';

const NAV_LINKS = [
  { label: 'Product', to: '/#preview' },
  { label: 'Studio', to: '/workspace' },
  { label: 'Templates', to: '/templates' },
  { label: 'Pricing', to: '/pricing' },
  { label: 'Enterprise', to: '/enterprise' },
  { label: 'Docs', to: '/docs' },
] as const;

function MenuIcon({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
      <path d="M4 7h16M4 12h16M4 17h16" strokeLinecap="round" />
    </svg>
  );
}

function CloseIcon({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
      <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
    </svg>
  );
}

export function SiteHeader() {
  const navigate = useNavigate();
  const location = useLocation();
  const {
    githubUser,
    geminiApiKey,
    openRouterApiKey,
    openRouterModel,
    customBaseUrl,
    customModel,
    customApiKey,
    llmProvider,
    openGitHubModal,
    openGeminiModal,
    hydrateGitHubSession,
  } = useStitchStore(
    useShallow((s) => ({
      githubUser: s.githubUser,
      geminiApiKey: s.geminiApiKey,
      openRouterApiKey: s.openRouterApiKey,
      openRouterModel: s.openRouterModel,
      customBaseUrl: s.customBaseUrl,
      customModel: s.customModel,
      customApiKey: s.customApiKey,
      llmProvider: s.llmProvider,
      openGitHubModal: s.openGitHubModal,
      openGeminiModal: s.openGeminiModal,
      hydrateGitHubSession: s.hydrateGitHubSession,
    }))
  );
  const { user, signOut } = useAuthStore();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const llmConfig = {
    provider: llmProvider,
    geminiApiKey,
    openRouterApiKey,
    openRouterModel,
    customBaseUrl,
    customModel,
    customApiKey,
  };
  const hasActiveAiKey = hasActiveLlmKey(llmConfig);
  const activeProviderBadge = hasActiveAiKey
    ? formatProviderModelBadge(llmProvider, getActiveModelLabel(llmConfig))
    : null;

  useEffect(() => {
    void hydrateGitHubSession();
  }, [hydrateGitHubSession]);

  useEffect(() => {
    setMobileOpen(false);
    setMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!menuOpen) return;
    const onClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, [menuOpen]);

  const isHashLink = (to: string) => to.includes('#');

  const handleNav = (to: string) => {
    if (isHashLink(to)) {
      const [path, hash] = to.split('#');
      if (location.pathname === path || (path === '/' && location.pathname === '/')) {
        document.getElementById(hash)?.scrollIntoView({ behavior: 'smooth' });
      } else {
        navigate(path || '/');
        window.setTimeout(() => document.getElementById(hash)?.scrollIntoView({ behavior: 'smooth' }), 120);
      }
    }
  };

  return (
    <header className="sticky top-0 z-40 border-b border-outline bg-surface/85 backdrop-blur-md">
      <Container className="h-16 flex items-center justify-between gap-gutter-md">
        <Link
          to="/"
          className="inline-flex items-center gap-2.5 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          aria-label="RepoStitch home"
        >
          <span className="w-8 h-8 rounded-lg bg-surface-elevated border border-outline-strong flex items-center justify-center shadow-[0_0_16px_rgba(139,92,246,0.28)] relative overflow-hidden">
            <span className="pointer-events-none absolute inset-0 bg-gradient-to-br from-primary/20 to-secondary/15" aria-hidden="true" />
            <RepoStitchLogo size={18} />
          </span>
          <span className="font-headline text-title-md text-on-background tracking-tight font-bold">RepoStitch</span>
        </Link>

        <nav aria-label="Primary" className="hidden lg:flex items-center gap-gutter-lg">
          {NAV_LINKS.map((link) => {
            const active =
              !isHashLink(link.to) &&
              (location.pathname === link.to || location.pathname.startsWith(`${link.to}/`));
            return isHashLink(link.to) ? (
              <a
                key={link.label}
                href={link.to}
                onClick={(e) => {
                  e.preventDefault();
                  handleNav(link.to);
                }}
                className="font-label text-label-lg text-on-surface-muted hover:text-on-background transition-colors whitespace-nowrap"
              >
                {link.label}
              </a>
            ) : (
              <Link
                key={link.label}
                to={link.to}
                className={`font-label text-label-lg transition-colors whitespace-nowrap pb-0.5 ${
                  active
                    ? 'text-primary border-b-2 border-primary'
                    : 'text-on-surface-muted hover:text-on-background'
                }`}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={openGeminiModal}
            aria-label="Configure AI provider"
            title={
              activeProviderBadge
                ? `Active AI provider: ${activeProviderBadge}`
                : 'Configure Gemini, OpenRouter, or Local / Ollama provider'
            }
            className="hidden sm:inline-flex items-center justify-center w-9 h-9 rounded bg-surface text-on-surface border border-outline hover:border-secondary transition-colors"
          >
            <span className={`w-1.5 h-1.5 rounded-full ${hasActiveAiKey ? 'bg-success' : 'bg-on-surface-muted'}`} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={openGitHubModal}
            aria-label={githubUser ? `Connected as @${githubUser.login}` : 'Connect GitHub'}
            title={githubUser ? `@${githubUser.login}` : 'Connect GitHub'}
            className="hidden sm:inline-flex items-center justify-center w-9 h-9 rounded bg-surface text-on-surface border border-outline hover:border-primary transition-colors"
          >
            {githubUser ? (
              <img src={githubUser.avatarUrl} alt="" className="w-4 h-4 rounded-full" />
            ) : (
              <GitHubIcon className="w-4 h-4" />
            )}
          </button>

          {user ? (
            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={() => setMenuOpen((v) => !v)}
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                className="inline-flex items-center gap-2 px-2 py-1.5 rounded bg-surface border border-outline-strong hover:border-primary transition-colors"
              >
                <span className="w-6 h-6 rounded-full bg-gradient-to-br from-primary to-secondary text-on-primary text-[11px] font-label flex items-center justify-center">
                  {user.name.slice(0, 1).toUpperCase()}
                </span>
                <span className="hidden sm:inline font-label text-label-md text-on-surface max-w-[100px] truncate">
                  {user.name}
                </span>
              </button>
              {menuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-2 w-56 rounded-md bg-surface border border-outline-strong shadow-[0_24px_60px_rgba(0,0,0,0.6)] p-1.5"
                >
                  <div className="px-2.5 py-2 border-b border-outline mb-1">
                    <div className="font-label text-label-md text-on-surface truncate">{user.name}</div>
                    <div className="font-mono text-[11px] text-on-surface-muted truncate">{user.email}</div>
                  </div>
                  <Link role="menuitem" to="/dashboard" className="block px-2.5 py-1.5 rounded text-label-md text-on-surface hover:bg-surface-elevated">
                    Dashboard
                  </Link>
                  <Link role="menuitem" to="/settings" className="block px-2.5 py-1.5 rounded text-label-md text-on-surface hover:bg-surface-elevated">
                    Settings
                  </Link>
                  <Link role="menuitem" to="/settings?tab=billing" className="block px-2.5 py-1.5 rounded text-label-md text-on-surface hover:bg-surface-elevated">
                    Billing &amp; plan
                  </Link>
                  <button
                    role="menuitem"
                    type="button"
                    onClick={() => {
                      signOut();
                      setMenuOpen(false);
                      navigate('/');
                    }}
                    className="w-full text-left px-2.5 py-1.5 rounded text-label-md text-error hover:bg-error/10"
                  >
                    Sign out
                  </button>
                </div>
              )}
            </div>
          ) : (
            <>
              <Button variant="ghost" size="sm" onClick={() => navigate('/login')} className="hidden sm:inline-flex">
                Sign in
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={() => navigate('/workspace')}
                className="shadow-[0_0_20px_rgba(139,92,246,0.35)]"
              >
                Launch Canvas →
              </Button>
            </>
          )}

          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label={mobileOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={mobileOpen}
            className="lg:hidden inline-flex items-center justify-center w-9 h-9 rounded bg-surface border border-outline text-on-surface"
          >
            {mobileOpen ? <CloseIcon /> : <MenuIcon />}
          </button>
        </div>
      </Container>

      {mobileOpen && (
        <div className="lg:hidden border-t border-outline bg-background/95 backdrop-blur-md">
          <Container className="py-3 grid grid-cols-2 gap-1.5">
            {NAV_LINKS.map((link) =>
              isHashLink(link.to) ? (
                <a
                  key={link.label}
                  href={link.to}
                  onClick={(e) => {
                    e.preventDefault();
                    handleNav(link.to);
                  }}
                  className="px-3 py-2 rounded text-label-lg text-on-surface-muted hover:text-on-surface hover:bg-surface"
                >
                  {link.label}
                </a>
              ) : (
                <Link
                  key={link.label}
                  to={link.to}
                  className="px-3 py-2 rounded text-label-lg text-on-surface-muted hover:text-on-surface hover:bg-surface"
                >
                  {link.label}
                </Link>
              )
            )}
            <Link to="/docs" className="px-3 py-2 rounded text-label-lg text-on-surface-muted hover:text-on-surface hover:bg-surface">
              Docs
            </Link>
            <Link to="/design" className="px-3 py-2 rounded text-label-lg text-on-surface-muted hover:text-on-surface hover:bg-surface">
              Design system
            </Link>
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                openGeminiModal();
              }}
              className="px-3 py-2 rounded text-left text-label-lg text-on-surface-muted hover:text-on-surface hover:bg-surface"
            >
              {activeProviderBadge ? `AI: ${activeProviderBadge}` : 'AI provider'}
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                openGitHubModal();
              }}
              className="px-3 py-2 rounded text-left text-label-lg text-on-surface-muted hover:text-on-surface hover:bg-surface"
            >
              {githubUser ? `@${githubUser.login}` : 'Connect GitHub'}
            </button>
          </Container>
        </div>
      )}
    </header>
  );
}