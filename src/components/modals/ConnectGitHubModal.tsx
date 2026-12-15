import { useEffect, useState, type FormEvent } from 'react';
import { GitHubIcon } from '../Logo';
import { useShallow } from 'zustand/react/shallow';
import { useStitchStore } from '../../store/useStitchStore';

export function ConnectGitHubModal() {
  const {
    isGitHubModalOpen,
    closeGitHubModal,
    githubUser,
    githubToken,
    connectGitHubToken,
    disconnectGitHub,
  } = useStitchStore(
    useShallow((s) => ({
      isGitHubModalOpen: s.isGitHubModalOpen,
      closeGitHubModal: s.closeGitHubModal,
      githubUser: s.githubUser,
      githubToken: s.githubToken,
      connectGitHubToken: s.connectGitHubToken,
      disconnectGitHub: s.disconnectGitHub,
    }))
  );

  const [tokenInput, setTokenInput] = useState(githubToken ?? '');
  const [showToken, setShowToken] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isGitHubModalOpen) {
      setTokenInput(githubToken ?? '');
      setErrorMsg(null);
    }
  }, [isGitHubModalOpen, githubToken]);

  useEffect(() => {
    if (!isGitHubModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeGitHubModal();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isGitHubModalOpen, closeGitHubModal]);

  if (!isGitHubModalOpen) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      await connectGitHubToken(tokenInput);
      closeGitHubModal();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to connect GitHub token.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDisconnect = () => {
    disconnectGitHub();
    setTokenInput('');
    setErrorMsg(null);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-background/70 backdrop-blur-sm flex items-center justify-center p-gutter-md sm:p-gutter-lg"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeGitHubModal();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="connect-github-title"
        className="w-full max-w-[520px] rounded-lg bg-surface-muted/95 backdrop-blur-xl border border-outline shadow-[0_24px_80px_rgba(0,0,0,0.8),0_0_48px_rgba(139,92,246,0.16)] flex flex-col overflow-hidden"
      >
        <header className="px-gutter-lg py-4 border-b border-outline bg-surface/60 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded bg-surface-elevated border border-outline-strong flex items-center justify-center">
              <GitHubIcon className="w-4 h-4 text-on-surface" />
            </span>
            <div>
              <h1 id="connect-github-title" className="font-headline text-title-md text-on-background">
                Connect GitHub
              </h1>
              <p className="font-mono text-mono-sm text-on-surface-muted">
                Private repos · 5,000 req/hr API quota
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={closeGitHubModal}
            aria-label="Close Connect GitHub modal"
            className="inline-flex items-center justify-center w-8 h-8 rounded bg-surface text-on-surface-muted border border-outline transition-colors duration-state-change ease-state-change hover:text-on-surface hover:border-outline-strong"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              close
            </span>
          </button>
        </header>

        <form onSubmit={(e) => void handleSubmit(e)} className="p-gutter-lg flex flex-col gap-4">
          {githubUser && (
            <div className="p-3 rounded-md bg-surface border border-success/40 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <img
                  src={githubUser.avatarUrl}
                  alt={githubUser.login}
                  className="w-8 h-8 rounded-full border border-outline-strong shrink-0"
                />
                <div className="flex flex-col min-w-0">
                  <span className="font-label text-label-md text-on-surface truncate">
                    @{githubUser.login}
                    {githubUser.name ? ` · ${githubUser.name}` : ''}
                  </span>
                  <span className="font-mono text-mono-sm text-success">
                    Authenticated
                    {githubUser.rateLimitRemaining !== undefined
                      ? ` · ${githubUser.rateLimitRemaining} req remaining`
                      : ''}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={handleDisconnect}
                className="px-2.5 py-1 rounded bg-surface-elevated border border-outline font-label text-label-md text-on-surface-muted hover:text-error hover:border-error/60 transition-colors"
              >
                Disconnect
              </button>
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="github-pat-input" className="font-label text-label-md text-on-surface">
                GitHub Personal Access Token (PAT)
              </label>
              <a
                href="https://github.com/settings/tokens/new?description=RepoStitch&scopes=repo"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-mono text-[11px] text-secondary hover:underline"
              >
                <span>Create token on GitHub</span>
                <span className="material-symbols-outlined text-[13px]" aria-hidden="true">
                  open_in_new
                </span>
              </a>
            </div>
            <div className="relative flex items-center">
              <input
                id="github-pat-input"
                type={showToken ? 'text' : 'password'}
                value={tokenInput}
                onChange={(e) => setTokenInput(e.target.value)}
                aria-invalid={errorMsg ? true : undefined}
                aria-describedby={errorMsg ? 'github-pat-error github-pat-hint' : 'github-pat-hint'}
                placeholder="ghp_... or github_pat_..."
                className={`w-full pl-3 pr-10 py-2 rounded bg-surface text-on-surface placeholder-on-surface-muted border font-mono text-mono-sm focus:outline-none focus:ring-1 ${
                  errorMsg
                    ? 'border-error focus:border-error focus:ring-error'
                    : 'border-outline-strong focus:border-primary focus:ring-primary'
                }`}
              />
              <button
                type="button"
                onClick={() => setShowToken((v) => !v)}
                aria-label={showToken ? 'Hide token' : 'Show token'}
                className="absolute right-2.5 text-on-surface-muted hover:text-on-surface"
              >
                <span className="material-symbols-outlined text-[17px]">
                  {showToken ? 'visibility_off' : 'visibility'}
                </span>
              </button>
            </div>
            <p id="github-pat-hint" className="text-body-md text-on-surface-muted">
              Stored locally in your browser (<code className="font-mono text-mono-sm text-secondary">localStorage</code>) and sent only to{' '}
              <code className="font-mono text-mono-sm text-on-surface">api.github.com</code>. Use{' '}
              <span className="font-mono text-mono-sm text-on-surface">repo</span> scope to inspect private repositories.
            </p>
            <p className="px-2.5 py-2 rounded bg-surface border border-outline font-mono text-[11px] text-on-surface-muted">
              Note: Signing in with GitHub on RepoStitch creates a local workspace session and does not grant GitHub API access. Paste a PAT above to inspect private repos and automatically retry failed canvas cards.
            </p>
          </div>

          {errorMsg && (
            <div
              id="github-pat-error"
              role="alert"
              className="px-3 py-2 rounded bg-surface border border-error/50 font-mono text-mono-sm text-error"
            >
              {errorMsg}
            </div>
          )}

          <div className="flex items-center justify-end gap-gutter-sm pt-2 border-t border-outline">
            <button
              type="button"
              onClick={closeGitHubModal}
              className="px-4 py-2 rounded bg-surface text-on-surface border border-outline font-label text-label-md hover:border-outline-strong hover:bg-surface-elevated transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !tokenInput.trim()}
              className="inline-flex items-center gap-2 px-5 py-2 rounded bg-primary text-on-primary font-label text-label-md hover:bg-on-primary-soft transition-colors shadow-[0_0_20px_rgba(139,92,246,0.45)] disabled:opacity-50"
            >
              <span>{submitting ? 'Verifying...' : 'Save & Connect'}</span>
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
