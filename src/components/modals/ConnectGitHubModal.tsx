import { useEffect, useState, type FormEvent } from 'react';
import { Button, Dialog, IconButton, Input } from '../../design-system';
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

  const formId = 'connect-github-form';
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
    <Dialog
      open={isGitHubModalOpen}
      onClose={closeGitHubModal}
      title="Connect GitHub"
      description="Private repos · 5,000 req/hr API quota"
      maxWidth="520px"
      closeLabel="Close Connect GitHub modal"
      headerLeading={
        <span
          className="w-8 h-8 rounded bg-surface-elevated border border-outline-strong flex items-center justify-center"
          aria-hidden="true"
        >
          <GitHubIcon className="w-4 h-4 text-on-surface" />
        </span>
      }
      footerSlot={
        <div className="flex items-center justify-end gap-gutter-sm">
          <Button type="button" variant="outline" size="md" onClick={closeGitHubModal}>
            Cancel
          </Button>
          <Button
            type="submit"
            form={formId}
            variant="primary"
            size="md"
            loading={submitting}
            disabled={!tokenInput.trim()}
          >
            {submitting ? 'Verifying...' : 'Save & Connect'}
          </Button>
        </div>
      }
    >
      <form id={formId} onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-4">
        {githubUser && (
          <div className="p-3 rounded-md bg-surface-elevated/60 border border-success/40 flex items-center justify-between gap-3">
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
            <Button type="button" variant="danger" size="sm" onClick={handleDisconnect}>
              Disconnect
            </Button>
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
              className="inline-flex items-center gap-1 font-mono text-[11px] text-secondary hover:underline rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <span>Create token on GitHub</span>
              <span className="material-symbols-outlined text-[13px]" aria-hidden="true">
                open_in_new
              </span>
            </a>
          </div>
          <div className="flex items-center gap-2">
            <Input
              id="github-pat-input"
              type={showToken ? 'text' : 'password'}
              value={tokenInput}
              onChange={(e) => setTokenInput(e.target.value)}
              placeholder="ghp_... or github_pat_..."
              wrapperClassName="flex-1 min-w-0"
              className="font-mono text-mono-sm"
            />
            <IconButton
              type="button"
              variant="outline"
              size="md"
              onClick={() => setShowToken((v) => !v)}
              aria-label={showToken ? 'Hide token' : 'Show token'}
              className="shrink-0"
            >
              <span className="material-symbols-outlined text-[17px]" aria-hidden="true">
                {showToken ? 'visibility_off' : 'visibility'}
              </span>
            </IconButton>
          </div>
          <p className="text-body-md text-on-surface-muted">
            Stored locally in your browser (<code className="font-mono text-mono-sm text-secondary">localStorage</code>) and sent only to{' '}
            <code className="font-mono text-mono-sm text-on-surface">api.github.com</code>. Use{' '}
            <span className="font-mono text-mono-sm text-on-surface">repo</span> scope to inspect private repositories.
          </p>
          <p className="px-2.5 py-2 rounded bg-background/60 border border-outline font-mono text-[11px] text-on-surface-muted">
            Note: Signing in with GitHub on RepoStitch creates a local workspace session and does not grant GitHub API access. Paste a PAT above to inspect private repos and automatically retry failed canvas cards.
          </p>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="px-3 py-2 rounded bg-background/60 border border-error/50 font-mono text-mono-sm text-error"
          >
            {errorMsg}
          </div>
        )}
      </form>
    </Dialog>
  );
}
