import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { GitHubIcon, RepoStitchLogo } from '../Logo';
import { useShallow } from 'zustand/react/shallow';
import { useStitchStore } from '../../store/useStitchStore';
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

function SearchIcon({ className = 'w-3.5 h-3.5' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
      <circle cx="11" cy="11" r="7" />
      <path d="M20 20l-3.5-3.5" strokeLinecap="round" />
    </svg>
  );
}

function SunIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" strokeLinecap="round" />
    </svg>
  );
}

function MoonIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
      <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function SiteHeader() {
  const navigate = useNavigate();
  const location = useLocation();
  const { githubUser, geminiApiKey, openRouterApiKey, llmProvider, openGitHubModal, openGeminiModal, hydrateGitHubSession } =
    useStitchStore(
      useShallow((s) => ({
        githubUser: s.githubUser,
        geminiApiKey: s.geminiApiKey,
        openRouterApiKey: s.openRouterApiKey,
        llmProvider: s.llmProvider,
        openGitHubModal: s.openGitHubModal,
        openGeminiModal: s.openGeminiModal,
        hydrateGitHubSession: s.hydrateGitHubSession,
      }))
    );
  const { user, signOut } = useAuthStore();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [isDark, setIsDark] = useState(() =>
    typeof document !== 'undefined' ? document.documentElement.classList.contains('dark') : true
  );
  const menuRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const hasActiveAiKey =
    llmProvider === 'openrouter' ? Boolean(openRouterApiKey) : Boolean(geminiApiKey);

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

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      e.preventDefault();
      searchInputRef.current?.focus();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  const toggleTheme = () => {
    const nextDark = !isDark;
    setIsDark(nextDark);
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('dark', nextDark);
    }
    try {
      localStorage.setItem('repostitch-theme', nextDark ? 'dark' : 'light');
    } catch {
      // ignore storage errors
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    if (!q) {
      navigate('/templates');
      return;
    }
    if (q.includes('/')) {
      navigate('/workspace');
      return;
    }
    navigate(`/templates?q=${encodeURIComponent(q)}`);
    setSearchQuery('');
  };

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
    <header className="sticky top-0 z-40 border-b border-hairline-soft bg-background/95 backdrop-blur-sm">
      <Container className="h-[68px] flex items-center justify-between gap-2 sm:gap-4">
        <div className="flex items-center gap-6 min-w-0">
          <Link
            to="/"
            className="inline-flex items-center gap-2.5 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary shrink-0"
            aria-label="RepoStitch home"
          >
            <span className="w-8 h-8 rounded-md bg-surface border border-outline-strong flex items-center justify-center text-on-background">
              <RepoStitchLogo size={18} />
            </span>
            <span className="font-headline text-title-md text-on-background tracking-tight">RepoStitch</span>
          </Link>

          <nav aria-label="Primary" className="hidden lg:flex items-center gap-5">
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
                  className="font-label text-label-md text-on-surface-muted hover:text-on-background transition-colors whitespace-nowrap"
                >
                  {link.label}
                </a>
              ) : (
                <Link
                  key={link.label}
                  to={link.to}
                  className={`font-label text-label-md transition-colors whitespace-nowrap py-1 ${
                    active
                      ? 'text-on-background border-b-2 border-rule-green'
                      : 'text-on-surface-muted hover:text-on-background'
                  }`}
                >
                  {link.label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {/* Search input with / kbd chip */}
          <form onSubmit={handleSearchSubmit} className="hidden xl:flex items-center">
            <div className="flex items-center gap-2 h-8 w-52 px-2.5 rounded-sm bg-surface-elevated border border-outline-strong focus-within:border-primary transition-colors">
              <SearchIcon className="w-3.5 h-3.5 text-on-surface-muted shrink-0" />
              <input
                ref={searchInputRef}
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Search templates or jump to repo"
                placeholder="Search or jump to..."
                className="flex-1 min-w-0 bg-transparent border-none p-0 text-[13px] font-body text-on-surface placeholder-on-surface-muted focus:ring-0 focus:outline-none"
              />
              <kbd className="inline-flex items-center justify-center min-w-[20px] h-5 px-1 rounded-kbd bg-background border border-outline-strong font-mono text-[11px] text-on-surface-muted leading-none">
                /
              </kbd>
            </div>
          </form>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
            title={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
            className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-surface-elevated text-on-surface border border-outline-strong hover:border-on-surface-muted transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            {isDark ? <SunIcon className="w-4 h-4" /> : <MoonIcon className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={openGeminiModal}
            aria-label="Configure AI provider"
            title="Configure OpenRouter or Google Gemini API key"
            className="hidden sm:inline-flex items-center justify-center w-8 h-8 rounded-full bg-surface-elevated text-on-surface border border-outline-strong hover:border-on-surface-muted transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <span className={`w-2 h-2 rounded-full ${hasActiveAiKey ? 'bg-success' : 'bg-on-surface-muted'}`} aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={openGitHubModal}
            aria-label={githubUser ? `Connected as @${githubUser.login}` : 'Connect GitHub'}
            title={githubUser ? `@${githubUser.login}` : 'Connect GitHub'}
            className="hidden sm:inline-flex items-center justify-center w-8 h-8 rounded-full bg-surface-elevated text-on-surface border border-outline-strong hover:border-on-surface-muted transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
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
                className="inline-flex items-center gap-2 h-8 px-2 rounded-sm bg-surface-elevated border border-outline-strong hover:border-on-surface-muted transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <span className="w-5 h-5 rounded-full bg-primary text-on-primary text-[11px] font-label flex items-center justify-center">
                  {user.name.slice(0, 1).toUpperCase()}
                </span>
                <span className="hidden sm:inline font-label text-label-md text-on-background max-w-[100px] truncate">
                  {user.name}
                </span>
              </button>
              {menuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-2 w-56 rounded bg-surface border border-outline-strong p-1.5"
                >
                  <div className="px-2.5 py-2 border-b border-outline mb-1">
                    <div className="font-label text-label-md text-on-background truncate">{user.name}</div>
                    <div className="font-mono text-[11px] text-on-surface-muted truncate">{user.email}</div>
                  </div>
                  <Link role="menuitem" to="/dashboard" className="block px-2.5 py-1.5 rounded-sm text-label-md text-on-surface hover:bg-surface-elevated">
                    Dashboard
                  </Link>
                  <Link role="menuitem" to="/settings" className="block px-2.5 py-1.5 rounded-sm text-label-md text-on-surface hover:bg-surface-elevated">
                    Settings
                  </Link>
                  <Link role="menuitem" to="/settings?tab=billing" className="block px-2.5 py-1.5 rounded-sm text-label-md text-on-surface hover:bg-surface-elevated">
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
                    className="w-full text-left px-2.5 py-1.5 rounded-sm text-label-md text-error hover:bg-error/10"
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
              <Button variant="primary" size="sm" onClick={() => navigate('/workspace')}>
                <span className="hidden sm:inline">Launch Canvas →</span>
                <span className="sm:hidden">Canvas →</span>
              </Button>
            </>
          )}

          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label={mobileOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={mobileOpen}
            className="lg:hidden inline-flex items-center justify-center w-8 h-8 rounded-sm bg-surface-elevated border border-outline-strong text-on-background"
          >
            {mobileOpen ? <CloseIcon /> : <MenuIcon />}
          </button>
        </div>
      </Container>

      {mobileOpen && (
        <div className="lg:hidden border-t border-outline bg-background">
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
                  className="px-3 py-2 rounded-sm text-label-lg text-on-surface-muted hover:text-on-background hover:bg-surface-elevated"
                >
                  {link.label}
                </a>
              ) : (
                <Link
                  key={link.label}
                  to={link.to}
                  className="px-3 py-2 rounded-sm text-label-lg text-on-surface-muted hover:text-on-background hover:bg-surface-elevated"
                >
                  {link.label}
                </Link>
              )
            )}
            <Link to="/design" className="px-3 py-2 rounded-sm text-label-lg text-on-surface-muted hover:text-on-background hover:bg-surface-elevated">
              Design system
            </Link>
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                openGeminiModal();
              }}
              className="px-3 py-2 rounded-sm text-left text-label-lg text-on-surface-muted hover:text-on-background hover:bg-surface-elevated"
            >
              AI key {hasActiveAiKey ? '(Set)' : ''}
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                openGitHubModal();
              }}
              className="px-3 py-2 rounded-sm text-left text-label-lg text-on-surface-muted hover:text-on-background hover:bg-surface-elevated"
            >
              {githubUser ? `@${githubUser.login}` : 'Connect GitHub'}
            </button>
          </Container>
        </div>
      )}
    </header>
  );
}
