import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useShallow } from 'zustand/react/shallow';
import { useAuthStore } from '../../auth/authStore';
import { getUserInitials, HEADER_COPY } from '../../content/uiCopy';
import { useStitchStore } from '../../store/useStitchStore';
import { GitHubIcon } from '../Logo';

export interface AccountAvatarControlProps {
  variant?: 'global' | 'workspace';
}

export function AccountAvatarControl({ variant = 'workspace' }: AccountAvatarControlProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, signOut } = useAuthStore();
  const { githubUser, openGitHubModal } = useStitchStore(
    useShallow((s) => ({
      githubUser: s.githubUser,
      openGitHubModal: s.openGitHubModal,
    }))
  );

  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!menuOpen) return;
    const onMouseDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  // Signed out and disconnected from GitHub: render an explicit Connect GitHub button
  if (!user && !githubUser) {
    return (
      <button
        type="button"
        onClick={openGitHubModal}
        title={HEADER_COPY.connectGitHub}
        className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded bg-surface text-on-surface border border-outline font-label text-label-md whitespace-nowrap hover:border-primary hover:bg-surface-elevated transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <GitHubIcon className="w-3.5 h-3.5 shrink-0" />
        <span>{HEADER_COPY.connectGitHub}</span>
      </button>
    );
  }

  const avatarUrl = githubUser?.avatarUrl || user?.avatarUrl;
  const initials = getUserInitials(user?.name, githubUser?.login);
  const displayName = user?.name ?? (githubUser ? `@${githubUser.login}` : 'Account');
  const secondaryText =
    user?.email ?? (githubUser ? `GitHub · @${githubUser.login}` : 'Connected');

  const triggerClass =
    variant === 'global'
      ? 'inline-flex items-center gap-2 px-2 py-1.5 rounded bg-surface border border-outline-strong hover:border-primary transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary'
      : 'inline-flex items-center gap-1.5 px-1.5 py-1 rounded-full bg-surface-elevated border border-outline-strong hover:border-primary transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary';

  return (
    <div className="relative" ref={menuRef}>
      <button
        type="button"
        onClick={() => setMenuOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        aria-label={`${HEADER_COPY.accountMenuAriaLabel} (${displayName})`}
        title={displayName}
        className={triggerClass}
      >
        {avatarUrl ? (
          <img
            src={avatarUrl}
            alt=""
            className="w-6 h-6 rounded-full object-cover shrink-0"
          />
        ) : (
          <span className="w-6 h-6 rounded-full bg-gradient-to-br from-primary to-secondary text-on-primary text-[11px] font-label flex items-center justify-center shrink-0">
            {initials}
          </span>
        )}
        {variant === 'global' && (
          <span className="hidden sm:inline font-label text-label-md text-on-surface max-w-[100px] truncate">
            {displayName}
          </span>
        )}
      </button>

      {menuOpen && (
        <div
          role="menu"
          className="absolute right-0 mt-2 w-56 z-50 rounded-md bg-surface border border-outline-strong shadow-[0_24px_60px_rgba(0,0,0,0.6)] p-1.5"
        >
          <div className="px-2.5 py-2 border-b border-outline mb-1">
            <div className="font-label text-label-md text-on-surface truncate">{displayName}</div>
            <div className="font-mono text-[11px] text-on-surface-muted truncate">
              {secondaryText}
            </div>
          </div>

          <Link
            role="menuitem"
            to="/dashboard"
            onClick={() => setMenuOpen(false)}
            className="block px-2.5 py-1.5 rounded text-label-md text-on-surface hover:bg-surface-elevated"
          >
            {HEADER_COPY.menuItems.dashboard}
          </Link>
          <Link
            role="menuitem"
            to="/settings"
            onClick={() => setMenuOpen(false)}
            className="block px-2.5 py-1.5 rounded text-label-md text-on-surface hover:bg-surface-elevated"
          >
            {HEADER_COPY.menuItems.settings}
          </Link>
          {variant === 'global' && (
            <Link
              role="menuitem"
              to="/settings?tab=billing"
              onClick={() => setMenuOpen(false)}
              className="block px-2.5 py-1.5 rounded text-label-md text-on-surface hover:bg-surface-elevated"
            >
              {HEADER_COPY.menuItems.billing}
            </Link>
          )}
          <button
            role="menuitem"
            type="button"
            onClick={() => {
              setMenuOpen(false);
              openGitHubModal();
            }}
            className="w-full text-left px-2.5 py-1.5 rounded text-label-md text-on-surface hover:bg-surface-elevated"
          >
            {githubUser
              ? `${HEADER_COPY.githubShort}: @${githubUser.login}`
              : HEADER_COPY.menuItems.connectGitHub}
          </button>
          {user && (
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
              {HEADER_COPY.menuItems.signOut}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
