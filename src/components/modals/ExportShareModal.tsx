import { useEffect, useMemo, useState } from 'react';
import { Button, Dialog, IconButton, Input } from '../../design-system';
import { GitHubIcon } from '../Logo';
import { useShallow } from 'zustand/react/shallow';
import { useStitchStore } from '../../store/useStitchStore';
import {
  fetchUserRepos,
  parseGitHubRepoUrl,
  pushProjectAsPullRequest,
  pushProjectToNewGitHubRepo,
  type UserGitHubRepoOption,
} from '../../services/github';
import {
  buildGitDeployHandoffUrl,
  clearStoredDeployToken,
  deployToNetlify,
  deployToVercel,
  getStoredDeployToken,
  normalizeExternalUrl,
  setStoredDeployToken,
  type DeployProvider,
  type DeployResult,
} from '../../services/deployProvider';
import {
  analyzeStitchPossibilities,
  buildContainerBundleFiles,
} from '../../services/containerBundler';
import { loadWebContainerModule } from '../../services/webcontainerLoader';

const importJSZip = () => import('jszip');
let jsZipModulePromise: ReturnType<typeof importJSZip> | null = null;
function loadJSZip() {
  if (!jsZipModulePromise) {
    jsZipModulePromise = importJSZip().catch((err) => {
      jsZipModulePromise = null;
      throw err;
    });
  }
  return jsZipModulePromise;
}

let productSynthesizerModulePromise: Promise<typeof import('../../services/productSynthesizer')> | null =
  null;
function loadProductSynthesizerModule() {
  if (!productSynthesizerModulePromise) {
    productSynthesizerModulePromise = import('../../services/productSynthesizer').catch((err) => {
      productSynthesizerModulePromise = null;
      throw err;
    });
  }
  return productSynthesizerModulePromise;
}

export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildExportIndexHtml(productName: unknown): string {
  return `<!doctype html><html lang="en" class="dark"><head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" /><title>${escapeHtml(productName)}</title></head><body class="bg-[#09090B] text-[#FAFAFA]"><div id="root"></div><script type="module" src="/src/main.tsx"></script></body></html>`;
}

export function ExportShareModal() {
  const {
    isExportModalOpen,
    closeExportModal,
    workspaceRepos,
    projectTitle,
    productBlueprint,
    surfaceMode,
    htmlVersions,
    activeHtmlVersionIndex,
    allowRemix,
    setAllowRemix,
    appendLog,
    buildShareableUrl,
    githubUser,
    githubToken,
    openGitHubModal,
  } = useStitchStore(
    useShallow((s) => ({
      isExportModalOpen: s.isExportModalOpen,
      closeExportModal: s.closeExportModal,
      workspaceRepos: s.workspaceRepos,
      projectTitle: s.projectTitle,
      productBlueprint: s.productBlueprint,
      surfaceMode: s.surfaceMode,
      htmlVersions: s.htmlVersions,
      activeHtmlVersionIndex: s.activeHtmlVersionIndex,
      allowRemix: s.allowRemix,
      setAllowRemix: s.setAllowRemix,
      appendLog: s.appendLog,
      buildShareableUrl: s.buildShareableUrl,
      githubUser: s.githubUser,
      githubToken: s.githubToken,
      openGitHubModal: s.openGitHubModal,
    }))
  );

  const [copiedLink, setCopiedLink] = useState(false);
  const [generatedShareUrl, setGeneratedShareUrl] = useState<string | null>(null);
  const [liveDeployUrl, setLiveDeployUrl] = useState<string | null>(null);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);
  const [activeExportPanel, setActiveExportPanel] = useState<'none' | 'deploy' | 'github'>('none');

  // GitHub New Repo & Pull Request state
  const [githubMode, setGithubMode] = useState<'new-repo' | 'pull-request'>('new-repo');
  const [repoNameInput, setRepoNameInput] = useState('');
  const [isPrivateRepo, setIsPrivateRepo] = useState(false);
  const [pushingGitHub, setPushingGitHub] = useState(false);
  const [pushedRepoUrl, setPushedRepoUrl] = useState<string | null>(null);
  const [pushError, setPushError] = useState<string | null>(null);

  const [userRepos, setUserRepos] = useState<UserGitHubRepoOption[]>([]);
  const [loadingUserRepos, setLoadingUserRepos] = useState(false);
  const [prTargetRepoInput, setPrTargetRepoInput] = useState('');
  const [prBaseBranchInput, setPrBaseBranchInput] = useState('main');
  const [prBranchNameInput, setPrBranchNameInput] = useState('');
  const [prTitleInput, setPrTitleInput] = useState('');
  const [creatingPr, setCreatingPr] = useState(false);
  const [createdPrResult, setCreatedPrResult] = useState<{
    prUrl: string;
    prNumber: number;
    branchName: string;
    fullName: string;
  } | null>(null);
  const [prError, setPrError] = useState<string | null>(null);

  // Cloud Deploy Live state (Vercel / Netlify)
  const [deployProvider, setDeployProvider] = useState<DeployProvider>('vercel');
  const [deployTokenInput, setDeployTokenInput] = useState('');
  const [hasSavedDeployToken, setHasSavedDeployToken] = useState(false);
  const [showDeployToken, setShowDeployToken] = useState(false);
  const [deploying, setDeploying] = useState(false);
  const [deployStatusMessage, setDeployStatusMessage] = useState<string | null>(null);
  const [deployResult, setDeployResult] = useState<DeployResult | null>(null);
  const [deployError, setDeployError] = useState<string | null>(null);
  const [handoffRepoUrlInput, setHandoffRepoUrlInput] = useState('');

  const [includeDockerBundle, setIncludeDockerBundle] = useState(true);

  const slugifiedTitle =
    projectTitle
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'ai-canvas-mix';

  const prRepoCandidates = useMemo(() => {
    const map = new Map<string, { fullName: string; defaultBranch: string; source: 'workspace' | 'account' }>();
    for (const r of workspaceRepos) {
      const fullName = `${r.owner}/${r.repo}`;
      if (r.owner && r.repo && !map.has(fullName)) {
        map.set(fullName, {
          fullName,
          defaultBranch: r.selectedBranch || r.defaultBranch || 'main',
          source: 'workspace',
        });
      }
    }
    for (const r of userRepos) {
      if (!map.has(r.fullName)) {
        map.set(r.fullName, {
          fullName: r.fullName,
          defaultBranch: r.defaultBranch || 'main',
          source: 'account',
        });
      }
    }
    return Array.from(map.values());
  }, [workspaceRepos, userRepos]);

  useEffect(() => {
    if (isExportModalOpen) {
      const initialShareUrl = buildShareableUrl();
      setGeneratedShareUrl(initialShareUrl);
      setRepoNameInput(slugifiedTitle);
      setPrBranchNameInput(`repostitch/${slugifiedTitle}`);
      setPrTitleInput(`feat: stitch ${productBlueprint.productName || projectTitle} via RepoStitch`);
      if (workspaceRepos.length > 0) {
        const first = workspaceRepos[0];
        setPrTargetRepoInput(`${first.owner}/${first.repo}`);
        setPrBaseBranchInput(first.selectedBranch || first.defaultBranch || 'main');
      }
      setPushError(null);
      setPushedRepoUrl(null);
      setPrError(null);
      setCreatedPrResult(null);
      setDeployError(null);
      setDeployStatusMessage(null);
      setFeedbackMessage(null);
    }
  }, [isExportModalOpen, slugifiedTitle, buildShareableUrl, productBlueprint.productName, projectTitle, workspaceRepos]);

  useEffect(() => {
    if (!isExportModalOpen) return;
    const saved = getStoredDeployToken(deployProvider);
    setDeployTokenInput(saved ?? '');
    setHasSavedDeployToken(Boolean(saved));
    setDeployError(null);
  }, [isExportModalOpen, deployProvider]);

  useEffect(() => {
    if (!isExportModalOpen || activeExportPanel !== 'github' || githubMode !== 'pull-request' || !githubToken) {
      return;
    }
    let cancelled = false;
    setLoadingUserRepos(true);
    fetchUserRepos(githubToken)
      .then((repos) => {
        if (!cancelled) {
          setUserRepos(repos);
        }
      })
      .catch(() => {
        // Non-fatal: users can still pick workspace repos or enter owner/repo manually
      })
      .finally(() => {
        if (!cancelled) setLoadingUserRepos(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isExportModalOpen, activeExportPanel, githubMode, githubToken]);

  const shareUrl = liveDeployUrl || generatedShareUrl || '';

  const buildProjectFiles = async (): Promise<Array<{ path: string; content: string }>> => {
    const pkg = {
      name: slugifiedTitle,
      private: true,
      version: '0.1.0',
      type: 'module',
      scripts: { dev: 'vite', build: 'vite build' },
      dependencies: {
        'lucide-react': '^0.468.0',
        react: '^18.3.1',
        'react-dom': '^18.3.1',
      },
      devDependencies: {
        '@vitejs/plugin-react': '^4.3.4',
        autoprefixer: '^10.4.20',
        postcss: '^8.4.49',
        tailwindcss: '^3.4.17',
        vite: '^6.0.11',
      },
      repostitch: {
        productName: productBlueprint.productName,
        repos: workspaceRepos.map((r) => ({
          slug: r.slug,
          branch: r.selectedBranch,
          components: r.components.filter((c) => c.selected && !c.isPlaceholder).map((c) => c.filePath),
        })),
      },
    };

    const [{ generateStandaloneThreeSurfaceAppTsx }, { buildLiveProjectArchitecture }] =
      await Promise.all([loadWebContainerModule(), loadProductSynthesizerModule()]);

    const appSource = generateStandaloneThreeSurfaceAppTsx(
      projectTitle,
      workspaceRepos,
      productBlueprint
    );

    const liveArch =
      productBlueprint.liveProjectArchitecture ??
      buildLiveProjectArchitecture(productBlueprint.productName, workspaceRepos);

    const archMarkdown = [
      `# ${productBlueprint.productName} — Architecture & Shipping Guide`,
      '',
      productBlueprint.tagline,
      '',
      '## Project Structure & File Tree',
      ...liveArch.fileTree.map((n) => `- \`${n.path}\` (${n.ownerRepo}) — ${n.purpose}`),
      '',
      '## Repo-to-Role Wiring, DDD & Git Reuse Strategy',
      ...liveArch.wiringFlows.map(
        (w) =>
          `- **${w.sourceRepo}** → \`${w.dddLayer || w.targetLayer}\` (${w.reuseMethod || 'Subtree'}): ${w.ownership} — Flow: ${w.dataFlow}${w.cliCommand ? ` | CLI: \`${w.cliCommand}\`` : ''}${w.licenseNote ? ` | Rule: ${w.licenseNote}` : ''}`
      ),
      '',
      '## Environment Variables',
      ...liveArch.envChecklist.map(
        (e) => `- \`${e.key}\` (${e.required ? 'required' : 'optional'}) — ${e.description}`
      ),
      '',
      '## Shipping Steps',
      ...liveArch.shippingSteps.map((s) => `- ${s.title}: \`${s.commandOrAction}\``),
    ].join('\n');

    const readmeMd = [
      `# ${productBlueprint.productName}`,
      '',
      productBlueprint.tagline,
      '',
      `Stitched with [RepoStitch](https://repostitch.dev) from: ${workspaceRepos.map((r) => `\`${r.slug}\``).join(', ')}.`,
      '',
      '## Quick Start',
      '```bash',
      'npm install',
      'npm run dev',
      '```',
    ].join('\n');

    const files: Array<{ path: string; content: string }> = [
      { path: 'package.json', content: JSON.stringify(pkg, null, 2) },
      {
        path: 'vite.config.js',
        content:
          "import { defineConfig } from 'vite';\nimport react from '@vitejs/plugin-react';\nexport default defineConfig({ plugins: [react()] });\n",
      },
      {
        path: 'tailwind.config.js',
        content:
          "export default { darkMode: 'class', content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'], theme: { extend: {} }, plugins: [] };\n",
      },
      {
        path: 'postcss.config.js',
        content: 'export default { plugins: { tailwindcss: {}, autoprefixer: {} } };\n',
      },
      {
        path: 'index.html',
        content: buildExportIndexHtml(productBlueprint.productName),
      },
      { path: 'src/index.css', content: '@tailwind base;\n@tailwind components;\n@tailwind utilities;\n' },
      {
        path: 'src/main.tsx',
        content:
          "import React from 'react';\nimport { createRoot } from 'react-dom/client';\nimport App from './App';\nimport './index.css';\ncreateRoot(document.getElementById('root')!).render(<React.StrictMode><App /></React.StrictMode>);\n",
      },
      { path: 'src/App.tsx', content: appSource },
      { path: 'README.md', content: readmeMd },
      { path: 'ARCHITECTURE.md', content: archMarkdown },
      {
        path: '.env.example',
        content: liveArch.envChecklist.map((e) => `# ${e.description}\n${e.key}=`).join('\n\n') + '\n',
      },
      {
        path: 'repostitch.architecture.json',
        content: JSON.stringify(
          {
            productName: productBlueprint.productName,
            tagline: productBlueprint.tagline,
            liveProjectArchitecture: liveArch,
            fourZoneArchitecture: productBlueprint.fourZoneArchitecture ?? null,
          },
          null,
          2
        ),
      },
    ];

    const activeSurfaceVersions = htmlVersions[surfaceMode] ?? [];
    const activeSurfaceIdx = activeHtmlVersionIndex[surfaceMode] ?? 0;
    const activeStitchHtml = activeSurfaceVersions[activeSurfaceIdx]?.html;
    if (activeStitchHtml) {
      files.push({ path: 'stitched-design.html', content: activeStitchHtml });
    }

    (['landing', 'dashboard', 'mobile', 'onboarding', 'pricing'] as const).forEach((surfaceKey) => {
      const list = htmlVersions[surfaceKey] ?? [];
      const idx = activeHtmlVersionIndex[surfaceKey] ?? Math.max(0, list.length - 1);
      const html = list[idx]?.html;
      if (html) {
        files.push({ path: `screens/${surfaceKey}.html`, content: html });
      }
    });

    if (includeDockerBundle) {
      files.push(
        ...buildContainerBundleFiles({
          projectName: productBlueprint.productName || projectTitle,
          slugifiedTitle,
          repos: workspaceRepos,
        })
      );
    }

    return files;
  };

  const possibilities = useMemo(
    () => (isExportModalOpen ? analyzeStitchPossibilities(workspaceRepos) : []),
    [isExportModalOpen, workspaceRepos]
  );

  const handleCopyLink = async () => {
    const targetUrl = liveDeployUrl || buildShareableUrl();
    if (!liveDeployUrl) {
      setGeneratedShareUrl(targetUrl);
    }
    try {
      await navigator.clipboard.writeText(targetUrl);
    } catch {
      // Fallback silent if clipboard blocked
    }
    setCopiedLink(true);
    setFeedbackMessage(
      liveDeployUrl
        ? `Live deployment URL (${liveDeployUrl}) copied to clipboard`
        : 'Shareable workspace URL (#s=...) copied to clipboard'
    );
    appendLog(
      'success',
      liveDeployUrl
        ? `✓ Copied live deployment URL: ${liveDeployUrl}`
        : '✓ Generated shareable browser-state URL (#s=...)'
    );
    setTimeout(() => setCopiedLink(false), 1800);
  };

  const handleDownloadZip = async () => {
    setFeedbackMessage('Bundling 3-Surface Vite/React archive...');
    const [{ default: JSZip }, files] = await Promise.all([loadJSZip(), buildProjectFiles()]);
    const zip = new JSZip();
    for (const file of files) {
      zip.file(file.path, file.content);
    }

    const blob = await zip.generateAsync({ type: 'blob' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slugifiedTitle}.zip`;
    a.click();
    URL.revokeObjectURL(url);

    setFeedbackMessage(
      `Downloaded ${slugifiedTitle}.zip (Landing + Dashboard + Mobile prototype)`
    );
    appendLog('success', `✓ Exported 3-surface archive ${slugifiedTitle}.zip`);
  };

  const handleCopyIframe = async () => {
    const liveUrl = generatedShareUrl || buildShareableUrl();
    setGeneratedShareUrl(liveUrl);
    const [base, hashPart] = liveUrl.split('#');
    const sep = base.includes('?') ? '&' : '?';
    const embedSrc = `${base}${sep}embed=1${hashPart ? `#${hashPart}` : ''}`;
    const snippet = `<iframe src="${embedSrc}" width="100%" height="640" style="border:1px solid #27272A;border-radius:12px;" allow="cross-origin-isolated"></iframe>`;
    try {
      await navigator.clipboard.writeText(snippet);
    } catch {
      // ignore
    }
    setFeedbackMessage('Iframe embed snippet copied');
  };

  const handleConfirmGitHubPush = async () => {
    if (!githubToken || !githubUser) {
      closeExportModal();
      openGitHubModal();
      return;
    }
    setPushError(null);
    setPushingGitHub(true);
    try {
      const files = await buildProjectFiles();
      const result = await pushProjectToNewGitHubRepo({
        token: githubToken,
        repoName: repoNameInput || slugifiedTitle,
        description: productBlueprint.tagline || `Stitched with RepoStitch: ${projectTitle}`,
        isPrivate: isPrivateRepo,
        files,
      });
      setPushedRepoUrl(result.htmlUrl);
      setHandoffRepoUrlInput(result.htmlUrl);
      setFeedbackMessage(`Pushed ${files.length} files to ${result.fullName}`);
      appendLog('success', `✓ Pushed stitched project to https://github.com/${result.fullName}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to push repository to GitHub.';
      setPushError(msg);
      appendLog('error', `✗ GitHub push failed: ${msg}`);
    } finally {
      setPushingGitHub(false);
    }
  };

  const handleSelectPrRepo = (fullName: string) => {
    setPrTargetRepoInput(fullName);
    const match = prRepoCandidates.find((c) => c.fullName === fullName);
    if (match) {
      setPrBaseBranchInput(match.defaultBranch);
    }
  };

  const handleCreatePullRequest = async () => {
    if (!githubToken || !githubUser) {
      closeExportModal();
      openGitHubModal();
      return;
    }
    setPrError(null);
    setCreatedPrResult(null);

    const parsed = parseGitHubRepoUrl(prTargetRepoInput);
    if (!parsed) {
      setPrError('Enter a valid target repository in "owner/repo" format.');
      return;
    }

    setCreatingPr(true);
    try {
      const files = await buildProjectFiles();
      const result = await pushProjectAsPullRequest({
        token: githubToken,
        owner: parsed.owner,
        repo: parsed.repo,
        baseBranch: prBaseBranchInput.trim() || 'main',
        branchName: prBranchNameInput.trim() || `repostitch/${slugifiedTitle}`,
        title:
          prTitleInput.trim() ||
          `feat: stitch ${productBlueprint.productName || projectTitle} via RepoStitch`,
        body: [
          `Stitched in RepoStitch from: ${workspaceRepos.map((r) => `\`${r.slug}\``).join(', ')}.`,
          '',
          productBlueprint.tagline || '',
          '',
          `- Files added/updated: ${files.length}`,
          `- Feature branch: \`${prBranchNameInput.trim() || `repostitch/${slugifiedTitle}`}\``,
        ]
          .filter(Boolean)
          .join('\n'),
        files,
      });
      setCreatedPrResult({
        prUrl: result.prUrl,
        prNumber: result.prNumber,
        branchName: result.branchName,
        fullName: result.fullName,
      });
      setFeedbackMessage(
        `Opened PR #${result.prNumber} on ${result.fullName} (${result.branchName})`
      );
      appendLog('success', `✓ Opened GitHub PR #${result.prNumber}: ${result.prUrl}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to create pull request on GitHub.';
      setPrError(msg);
      appendLog('error', `✗ GitHub PR creation failed: ${msg}`);
    } finally {
      setCreatingPr(false);
    }
  };

  const handleDirectDeploy = async () => {
    const trimmedToken = deployTokenInput.trim();
    if (!trimmedToken) {
      setDeployError(
        `Enter a ${deployProvider === 'vercel' ? 'Vercel' : 'Netlify'} API token for direct browser upload, or use the zero-token Git handoff below.`
      );
      return;
    }

    setDeployError(null);
    setDeploying(true);
    setDeployStatusMessage('Generating stitched Vite/React bundle...');
    setStoredDeployToken(deployProvider, trimmedToken);
    setHasSavedDeployToken(true);

    try {
      const files = await buildProjectFiles();
      const onStatus = (update: { message: string }) => {
        setDeployStatusMessage(update.message);
      };

      const result =
        deployProvider === 'vercel'
          ? await deployToVercel({
              token: trimmedToken,
              projectName: slugifiedTitle,
              files,
              onStatus,
            })
          : await deployToNetlify({
              token: trimmedToken,
              projectName: slugifiedTitle,
              files,
              onStatus,
            });

      setDeployResult(result);
      setLiveDeployUrl(result.url);
      setDeployStatusMessage(
        `Deployed to ${deployProvider === 'vercel' ? 'Vercel' : 'Netlify'} (${result.readyState})`
      );
      setFeedbackMessage(`Live at ${result.url} — share bar and Post to X updated`);
      appendLog(
        'success',
        `✓ Deployed stitched app to ${deployProvider === 'vercel' ? 'Vercel' : 'Netlify'}: ${result.url}`
      );
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : `Failed to deploy to ${deployProvider === 'vercel' ? 'Vercel' : 'Netlify'}.`;
      setDeployError(msg);
      setDeployStatusMessage(null);
      appendLog('error', `✗ Cloud deploy failed: ${msg}`);
    } finally {
      setDeploying(false);
    }
  };

  const handleDisconnectDeployProvider = () => {
    clearStoredDeployToken(deployProvider);
    setDeployTokenInput('');
    setHasSavedDeployToken(false);
    setDeployError(null);
    setFeedbackMessage(
      `Disconnected ${deployProvider === 'vercel' ? 'Vercel' : 'Netlify'} token from local storage`
    );
  };

  const handleGitDeployHandoff = () => {
    const repoUrl = (handoffRepoUrlInput || pushedRepoUrl || '').trim();
    if (!repoUrl) {
      setDeployError(
        'Push to a GitHub repository first (or paste an existing GitHub repository URL) to launch a zero-token deploy.'
      );
      return;
    }
    try {
      const handoffUrl = buildGitDeployHandoffUrl(deployProvider, repoUrl, slugifiedTitle);
      setDeployError(null);
      window.open(handoffUrl, '_blank', 'noopener,noreferrer');
      setFeedbackMessage(
        `Opened ${deployProvider === 'vercel' ? 'Vercel' : 'Netlify'} Git deploy handoff`
      );
      appendLog(
        'info',
        `↗ Launched ${deployProvider === 'vercel' ? 'Vercel' : 'Netlify'} Git handoff for ${repoUrl}`
      );
    } catch (err) {
      setDeployError(err instanceof Error ? err.message : 'Invalid GitHub repository URL.');
    }
  };

  const handlePostToX = () => {
    const rawTarget = liveDeployUrl || generatedShareUrl || buildShareableUrl();
    const normalizedTarget = normalizeExternalUrl(rawTarget);
    const text = encodeURIComponent(
      `Just stitched ${workspaceRepos.map((r) => r.slug).join(' + ')} into one live frontend with @RepoStitch: ${normalizedTarget}`
    );
    window.open(`https://twitter.com/intent/tweet?text=${text}`, '_blank', 'noopener,noreferrer');
  };

  return (
    <Dialog
      open={isExportModalOpen}
      onClose={closeExportModal}
      title="Export & Share Your Stitch"
      description="Share a live link, deploy to cloud hosting, or push to GitHub"
      maxWidth="760px"
      closeLabel="Close export modal"
      headerSlot={
        <span
          role="status"
          className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-background/70 border border-outline font-mono text-mono-sm text-on-surface"
        >
          <span
            className="w-2 h-2 rounded-full bg-secondary shadow-[0_0_8px_rgba(6,182,212,0.8)] shrink-0"
            aria-hidden="true"
          />
          <span>{workspaceRepos.length} Repos Merged · Live</span>
        </span>
      }
    >
      <div className="flex flex-col gap-6">
        {/* 1. Instant Live Link */}
        <section className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h3 className="font-label text-label-md text-on-surface">
              {liveDeployUrl ? 'Live Deployment URL' : 'Shareable Zero-DB Workspace Link'}
            </h3>
            <span className="font-mono text-mono-sm text-secondary">
              {liveDeployUrl
                ? `Live · ${deployResult?.provider === 'netlify' ? 'Netlify' : 'Vercel'}`
                : 'Browser State (#s=...)'}
            </span>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <div className="flex-1 flex items-center gap-2.5 px-3.5 py-2.5 rounded bg-background/70 border border-outline-strong min-w-0">
              <span className="material-symbols-outlined text-[16px] text-secondary shrink-0" aria-hidden="true">
                {liveDeployUrl ? 'public' : 'link'}
              </span>
              <span className="font-mono text-mono-md text-on-surface truncate">{shareUrl}</span>
            </div>

            <Button
              type="button"
              variant="primary"
              size="md"
              onClick={() => void handleCopyLink()}
              startIcon={
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  content_copy
                </span>
              }
              className="shrink-0"
            >
              {copiedLink ? 'Copied!' : liveDeployUrl ? 'Copy Live URL' : 'Copy Shareable Link'}
            </Button>
          </div>

          <div className="flex items-center justify-between gap-3 pt-1">
            <span className="text-body-md text-on-surface-muted">
              Allow others to Remix this Canvas
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={allowRemix}
              aria-label="Allow others to Remix this Canvas"
              onClick={() => setAllowRemix(!allowRemix)}
              className={`relative inline-flex items-center p-0.5 h-6 w-11 shrink-0 cursor-pointer rounded-full border border-outline-strong transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary ${
                allowRemix ? 'bg-primary' : 'bg-surface-elevated'
              }`}
            >
              <span
                className={`${
                  allowRemix ? 'translate-x-5' : 'translate-x-0'
                } pointer-events-none inline-block h-4 w-4 transform rounded-full bg-on-primary shadow transition-transform duration-state-change ease-state-change`}
              />
            </button>
          </div>
        </section>

        {/* 2. Social Launch Card Preview */}
        <section className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h3 className="font-label text-label-md text-on-surface">
              Social Launch Card Preview
            </h3>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handlePostToX}
              startIcon={
                <svg className="w-3.5 h-3.5 text-on-surface shrink-0" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                </svg>
              }
            >
              Post to X
            </Button>
          </div>

          <div className="rounded-md bg-background border border-outline-strong p-4 canvas-dot-grid grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
            <div className="sm:col-span-5 flex flex-col gap-2">
              {workspaceRepos.slice(0, 4).map((repo, idx) => (
                <div key={repo.id} className="flex items-center gap-2">
                  <span
                    className={`w-5 h-5 rounded bg-surface border border-outline-strong flex items-center justify-center font-mono text-mono-sm ${
                      idx % 2 === 0 ? 'text-on-primary-soft' : 'text-secondary'
                    }`}
                    aria-hidden="true"
                  >
                    {repo.slug.charAt(0).toUpperCase()}
                  </span>
                  <span className="px-2.5 py-1 rounded bg-surface border border-outline font-mono text-mono-sm text-on-surface flex-1 truncate">
                    {repo.slug}
                  </span>
                </div>
              ))}
            </div>

            <div className="hidden sm:flex sm:col-span-2 items-center justify-center" aria-hidden="true">
              <svg className="w-full h-24 overflow-visible" viewBox="0 0 80 96" fill="none">
                <path d="M 0 12 C 40 12, 40 48, 80 48" stroke="#8B5CF6" strokeWidth="1.75" />
                <path d="M 0 36 C 40 36, 40 48, 80 48" stroke="#06B6D4" strokeWidth="1.75" />
                <path d="M 0 60 C 40 60, 40 48, 80 48" stroke="#8B5CF6" strokeWidth="1.75" />
                <path d="M 0 84 C 40 84, 40 48, 80 48" stroke="#06B6D4" strokeWidth="1.75" />
                <circle cx="80" cy="48" r="4" fill="#06B6D4" />
              </svg>
            </div>

            <div className="sm:col-span-5 rounded bg-surface border border-outline-strong p-3 flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-label text-label-md text-on-background truncate">
                  {projectTitle}
                </span>
                <span className="font-mono text-mono-sm text-secondary shrink-0">Live</span>
              </div>
              <div className="h-20 rounded bg-background border border-outline p-2 grid grid-cols-12 gap-1.5">
                <div className="col-span-4 rounded-sm bg-surface-elevated border border-outline" />
                <div className="col-span-8 rounded-sm bg-surface-muted border border-outline flex items-end p-1.5">
                  <div className="w-full h-3 rounded-sm bg-primary-soft border border-primary/40" />
                </div>
              </div>
              <span className="font-mono text-mono-sm text-on-surface-muted truncate">
                {shareUrl}
              </span>
            </div>
          </div>
        </section>

        {/* 3. Developer Export Options */}
        <section className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-label text-label-md text-on-surface">Developer Export Options</h3>
            <label className="inline-flex items-center gap-2 cursor-pointer font-mono text-mono-sm text-on-surface-muted hover:text-on-surface">
              <input
                type="checkbox"
                checked={includeDockerBundle}
                onChange={(e) => setIncludeDockerBundle(e.target.checked)}
                className="rounded border-outline-strong bg-surface text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              />
              <span>Include Docker + DevContainer Bundle</span>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-stretch">
            <button
              type="button"
              onClick={() =>
                setActiveExportPanel((prev) => (prev === 'deploy' ? 'none' : 'deploy'))
              }
              aria-expanded={activeExportPanel === 'deploy'}
              className={`h-full text-left p-4 rounded-md bg-background/60 border transition-colors duration-state-change ease-state-change flex flex-col justify-between gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary ${
                activeExportPanel === 'deploy'
                  ? 'border-secondary bg-surface-elevated'
                  : 'border-outline hover:border-secondary hover:bg-surface-elevated'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="w-8 h-8 rounded bg-surface-elevated border border-outline-strong flex items-center justify-center">
                  <span className="material-symbols-outlined text-[18px] text-secondary" aria-hidden="true">
                    rocket_launch
                  </span>
                </div>
                <span className="px-2 py-0.5 rounded bg-surface-elevated border border-outline font-mono text-[10px] text-secondary">
                  Vercel · Netlify
                </span>
              </div>
              <div className="flex flex-col gap-1">
                <h4 className="font-label text-label-lg text-on-surface">Deploy Live</h4>
                <p className="text-body-md text-on-surface-muted">
                  One-click browser deploy or zero-token Git handoff to a live HTTPS URL.
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() =>
                setActiveExportPanel((prev) => (prev === 'github' ? 'none' : 'github'))
              }
              aria-expanded={activeExportPanel === 'github'}
              className={`h-full text-left p-4 rounded-md bg-background/60 border transition-colors duration-state-change ease-state-change flex flex-col justify-between gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                activeExportPanel === 'github'
                  ? 'border-primary bg-surface-elevated'
                  : 'border-outline hover:border-primary hover:bg-surface-elevated'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="w-8 h-8 rounded bg-surface-elevated border border-outline-strong flex items-center justify-center">
                  <GitHubIcon className="w-4 h-4 text-on-surface" />
                </div>
                <span className="px-2 py-0.5 rounded bg-surface-elevated border border-outline font-mono text-[10px] text-on-primary-soft">
                  New Repo · PR
                </span>
              </div>
              <div className="flex flex-col gap-1">
                <h4 className="font-label text-label-lg text-on-surface">
                  Push to GitHub
                </h4>
                <p className="text-body-md text-on-surface-muted">
                  Create a new repository or open a Pull Request on an existing repo.
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => void handleDownloadZip()}
              className="h-full text-left p-4 rounded-md bg-background/60 border border-outline hover:border-secondary hover:bg-surface-elevated transition-colors duration-state-change ease-state-change flex flex-col justify-between gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary"
            >
              <div className="w-8 h-8 rounded bg-surface-elevated border border-outline-strong flex items-center justify-center">
                <span className="material-symbols-outlined text-[18px] text-secondary" aria-hidden="true">
                  folder_zip
                </span>
              </div>
              <div className="flex flex-col gap-1">
                <h4 className="font-label text-label-lg text-on-surface">
                  Download Standalone ZIP
                </h4>
                <p className="text-body-md text-on-surface-muted">
                  Ready-to-run Vite + React bundle with lockfile.
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => void handleCopyIframe()}
              className="h-full text-left p-4 rounded-md bg-background/60 border border-outline hover:border-primary hover:bg-surface-elevated transition-colors duration-state-change ease-state-change flex flex-col justify-between gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <div className="w-8 h-8 rounded bg-surface-elevated border border-outline-strong flex items-center justify-center">
                <span className="material-symbols-outlined text-[18px] text-on-primary-soft" aria-hidden="true">
                  code
                </span>
              </div>
              <div className="flex flex-col gap-1">
                <h4 className="font-label text-label-lg text-on-surface">Embed Iframe</h4>
                <p className="text-body-md text-on-surface-muted">
                  Copy embed code for docs or portfolios.
                </p>
              </div>
            </button>
          </div>

          {activeExportPanel === 'deploy' && (
            <div className="p-4 rounded-md bg-background/60 border border-secondary/40 flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-label text-label-md text-on-surface">
                  Deploy Live to Cloud Hosting
                </span>
                <div
                  role="tablist"
                  aria-label="Cloud hosting provider"
                  className="inline-flex rounded bg-surface border border-outline p-0.5 gap-0.5"
                >
                  {(['vercel', 'netlify'] as const).map((provider) => (
                    <Button
                      key={provider}
                      type="button"
                      role="tab"
                      aria-selected={deployProvider === provider}
                      variant={deployProvider === provider ? 'secondary' : 'ghost'}
                      size="sm"
                      onClick={() => setDeployProvider(provider)}
                      className={
                        deployProvider === provider
                          ? 'bg-secondary text-background border-secondary font-mono text-mono-sm font-semibold px-3 py-1'
                          : 'font-mono text-mono-sm px-3 py-1'
                      }
                    >
                      {provider === 'vercel' ? 'Vercel' : 'Netlify'}
                    </Button>
                  ))}
                </div>
              </div>

              {/* Path A: Direct browser upload with user-supplied provider API token */}
              <div className="flex flex-col gap-2.5 p-3 rounded bg-surface/60 border border-outline">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-label text-label-md text-on-surface">
                    Direct Browser Upload ({deployProvider === 'vercel' ? 'Vercel' : 'Netlify'} API Token)
                  </span>
                  {hasSavedDeployToken && (
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-mono-sm text-success">Token saved locally</span>
                      <Button
                        type="button"
                        variant="danger"
                        size="sm"
                        onClick={handleDisconnectDeployProvider}
                        className="px-2 py-0.5 font-mono text-mono-sm"
                      >
                        Disconnect
                      </Button>
                    </div>
                  )}
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <div className="flex items-center gap-2 flex-1 min-w-0">
                    <Input
                      type={showDeployToken ? 'text' : 'password'}
                      value={deployTokenInput}
                      onChange={(e) => setDeployTokenInput(e.target.value)}
                      aria-label={`${deployProvider === 'vercel' ? 'Vercel' : 'Netlify'} API token`}
                      placeholder={
                        deployProvider === 'vercel'
                          ? 'Vercel API token (stored in localStorage)'
                          : 'Netlify Personal Access Token (stored in localStorage)'
                      }
                      wrapperClassName="flex-1 min-w-0"
                      className="font-mono text-mono-sm"
                    />
                    <IconButton
                      type="button"
                      variant="outline"
                      size="md"
                      onClick={() => setShowDeployToken((v) => !v)}
                      aria-label={showDeployToken ? 'Hide provider token' : 'Show provider token'}
                      className="shrink-0"
                    >
                      <span className="material-symbols-outlined text-[17px]" aria-hidden="true">
                        {showDeployToken ? 'visibility_off' : 'visibility'}
                      </span>
                    </IconButton>
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    size="md"
                    loading={deploying}
                    disabled={!deployTokenInput.trim()}
                    onClick={() => void handleDirectDeploy()}
                    className="shrink-0"
                  >
                    {deploying
                      ? 'Deploying...'
                      : `Deploy to ${deployProvider === 'vercel' ? 'Vercel' : 'Netlify'}`}
                  </Button>
                </div>

                <p className="text-body-sm text-on-surface-muted">
                  Stored only in browser <code className="font-mono text-secondary">localStorage</code> and sent exclusively to{' '}
                  <code className="font-mono text-on-surface">
                    {deployProvider === 'vercel' ? 'api.vercel.com' : 'api.netlify.com'}
                  </code>.
                </p>

                {deployStatusMessage && (
                  <p role="status" className="font-mono text-mono-sm text-secondary">
                    {deploying ? '⏳ ' : '✓ '}
                    {deployStatusMessage}
                  </p>
                )}

                {deployResult && (
                  <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded bg-surface border border-success/40">
                    <a
                      href={deployResult.url}
                      target="_blank"
                      rel="noreferrer"
                      className="font-mono text-mono-sm text-success hover:underline truncate rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      ↗ Live URL: {deployResult.url}
                    </a>
                    {deployResult.inspectorUrl && (
                      <a
                        href={deployResult.inspectorUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="font-mono text-mono-sm text-on-surface-muted hover:text-on-surface hover:underline shrink-0 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                      >
                        Build Logs ↗
                      </a>
                    )}
                  </div>
                )}
              </div>

              {/* Path B: Zero-token Git deploy handoff */}
              <div className="flex flex-col gap-2.5 p-3 rounded bg-surface/60 border border-outline">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-label text-label-md text-on-surface">
                    Zero-Token Git Deploy Handoff
                  </span>
                  {!pushedRepoUrl && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setGithubMode('new-repo');
                        setActiveExportPanel('github');
                      }}
                      className="font-mono text-mono-sm text-on-primary-soft px-2 py-0.5"
                    >
                      Push to GitHub first →
                    </Button>
                  )}
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <Input
                    type="url"
                    value={handoffRepoUrlInput}
                    onChange={(e) => setHandoffRepoUrlInput(e.target.value)}
                    aria-label="GitHub repository URL for zero-token deploy"
                    placeholder="https://github.com/owner/repo"
                    wrapperClassName="flex-1 min-w-0"
                    className="font-mono text-mono-sm"
                  />
                  <Button
                    type="button"
                    variant="secondary"
                    size="md"
                    onClick={handleGitDeployHandoff}
                    className="shrink-0"
                  >
                    Open in {deployProvider === 'vercel' ? 'Vercel' : 'Netlify'} ↗
                  </Button>
                </div>
                <p className="text-body-sm text-on-surface-muted">
                  No API token needed — opens {deployProvider === 'vercel' ? 'Vercel' : 'Netlify'} prefilled with your pushed GitHub repository.
                </p>
              </div>

              {deployError && (
                <p role="alert" className="font-mono text-mono-sm text-error">
                  {deployError}
                </p>
              )}
            </div>
          )}

          {activeExportPanel === 'github' && (
            <div className="p-4 rounded-md bg-background/60 border border-primary/40 flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div
                  role="tablist"
                  aria-label="GitHub export mode"
                  className="inline-flex rounded bg-surface border border-outline p-0.5 gap-0.5"
                >
                  <Button
                    type="button"
                    role="tab"
                    aria-selected={githubMode === 'new-repo'}
                    variant={githubMode === 'new-repo' ? 'primary' : 'ghost'}
                    size="sm"
                    onClick={() => setGithubMode('new-repo')}
                    className="font-mono text-mono-sm px-3 py-1"
                  >
                    New Repository
                  </Button>
                  <Button
                    type="button"
                    role="tab"
                    aria-selected={githubMode === 'pull-request'}
                    variant={githubMode === 'pull-request' ? 'primary' : 'ghost'}
                    size="sm"
                    onClick={() => setGithubMode('pull-request')}
                    className="font-mono text-mono-sm px-3 py-1"
                  >
                    Pull Request
                  </Button>
                </div>

                {githubUser ? (
                  <span className="font-mono text-mono-sm text-secondary">
                    @{githubUser.login}
                  </span>
                ) : (
                  <span className="font-mono text-mono-sm text-warning">
                    GitHub PAT required
                  </span>
                )}
              </div>

              {githubUser && githubToken ? (
                githubMode === 'new-repo' ? (
                  <>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <Input
                        type="text"
                        value={repoNameInput}
                        onChange={(e) => setRepoNameInput(e.target.value)}
                        aria-label="New GitHub repository name"
                        placeholder="my-stitched-app"
                        wrapperClassName="flex-1 min-w-0"
                        className="font-mono text-mono-sm"
                      />
                      <Button
                        type="button"
                        variant="outline"
                        size="md"
                        aria-pressed={isPrivateRepo}
                        onClick={() => setIsPrivateRepo((v) => !v)}
                        className="font-mono text-mono-sm shrink-0"
                      >
                        {isPrivateRepo ? 'Private' : 'Public'}
                      </Button>
                      <Button
                        type="button"
                        variant="primary"
                        size="md"
                        loading={pushingGitHub}
                        disabled={!repoNameInput.trim()}
                        onClick={() => void handleConfirmGitHubPush()}
                        className="shrink-0"
                      >
                        {pushingGitHub ? 'Pushing...' : 'Push Repo'}
                      </Button>
                    </div>
                    {pushedRepoUrl && (
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <a
                          href={pushedRepoUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="font-mono text-mono-sm text-secondary hover:underline rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        >
                          ↗ Open {pushedRepoUrl}
                        </a>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setActiveExportPanel('deploy')}
                          className="font-mono text-mono-sm text-on-primary-soft px-2 py-0.5"
                        >
                          Deploy this repo live →
                        </Button>
                      </div>
                    )}
                    {pushError && (
                      <p role="alert" className="font-mono text-mono-sm text-error">
                        {pushError}
                      </p>
                    )}
                  </>
                ) : (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                      <div className="sm:col-span-8 flex flex-col gap-1">
                        <Input
                          id="pr-target-repo"
                          label="Target Repository (owner/repo)"
                          type="text"
                          list="pr-repo-candidates"
                          value={prTargetRepoInput}
                          onChange={(e) => handleSelectPrRepo(e.target.value)}
                          placeholder="owner/repository"
                          className="font-mono text-mono-sm"
                        />
                        <datalist id="pr-repo-candidates">
                          {prRepoCandidates.map((candidate) => (
                            <option key={candidate.fullName} value={candidate.fullName}>
                              {candidate.fullName} ({candidate.source})
                            </option>
                          ))}
                        </datalist>
                      </div>

                      <div className="sm:col-span-4 flex flex-col gap-1">
                        <Input
                          id="pr-base-branch"
                          label="Base Branch"
                          type="text"
                          value={prBaseBranchInput}
                          onChange={(e) => setPrBaseBranchInput(e.target.value)}
                          placeholder="main"
                          className="font-mono text-mono-sm"
                        />
                      </div>
                    </div>

                    {prRepoCandidates.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-[11px] text-on-surface-muted">
                          {loadingUserRepos ? 'Loading repos...' : 'Quick pick:'}
                        </span>
                        {prRepoCandidates.slice(0, 5).map((candidate) => (
                          <Button
                            key={candidate.fullName}
                            type="button"
                            variant={prTargetRepoInput === candidate.fullName ? 'secondary' : 'outline'}
                            size="sm"
                            aria-pressed={prTargetRepoInput === candidate.fullName}
                            onClick={() => handleSelectPrRepo(candidate.fullName)}
                            className="px-2 py-0.5 font-mono text-[11px]"
                          >
                            {candidate.fullName}
                          </Button>
                        ))}
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                      <div className="sm:col-span-5 flex flex-col gap-1">
                        <Input
                          id="pr-feature-branch"
                          label="New Feature Branch"
                          type="text"
                          value={prBranchNameInput}
                          onChange={(e) => setPrBranchNameInput(e.target.value)}
                          placeholder="repostitch/my-feature"
                          className="font-mono text-mono-sm"
                        />
                      </div>

                      <div className="sm:col-span-7 flex flex-col gap-1">
                        <Input
                          id="pr-title-input"
                          label="Pull Request Title"
                          type="text"
                          value={prTitleInput}
                          onChange={(e) => setPrTitleInput(e.target.value)}
                          placeholder="feat: add stitched app from RepoStitch"
                          className="font-mono text-mono-sm"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <span className="text-body-sm text-on-surface-muted">
                        Creates a new branch with one atomic commit — never writes directly to{' '}
                        <code className="font-mono text-on-surface">{prBaseBranchInput || 'main'}</code>.
                      </span>
                      <Button
                        type="button"
                        variant="primary"
                        size="md"
                        loading={creatingPr}
                        disabled={
                          !prTargetRepoInput.trim() ||
                          !prBranchNameInput.trim() ||
                          !prTitleInput.trim()
                        }
                        onClick={() => void handleCreatePullRequest()}
                        className="shrink-0"
                      >
                        {creatingPr ? 'Creating PR...' : 'Create PR'}
                      </Button>
                    </div>

                    {createdPrResult && (
                      <a
                        href={createdPrResult.prUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="font-mono text-mono-sm text-success hover:underline rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                      >
                        ↗ Open PR #{createdPrResult.prNumber} on {createdPrResult.fullName} (
                        {createdPrResult.branchName})
                      </a>
                    )}
                    {prError && (
                      <p role="alert" className="font-mono text-mono-sm text-error">
                        {prError}
                      </p>
                    )}
                  </>
                )
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-body-md text-on-surface-muted">
                    Connect a GitHub Personal Access Token with{' '}
                    <code className="font-mono text-on-surface">repo</code> scope to publish repositories or open pull requests.
                  </span>
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    onClick={() => {
                      closeExportModal();
                      openGitHubModal();
                    }}
                  >
                    Connect GitHub PAT
                  </Button>
                </div>
              )}
            </div>
          )}

          {feedbackMessage && (
            <div
              role="status"
              className="px-3 py-2 rounded bg-background/60 border border-outline font-mono text-mono-sm text-secondary"
            >
              ✓ {feedbackMessage}
            </div>
          )}
        </section>

        {/* 4. Possibility Engine */}
        {possibilities.length > 0 && (
          <section className="flex flex-col gap-2.5 pt-2 border-t border-outline">
            <div className="flex items-center justify-between">
              <h3 className="font-label text-label-md text-on-surface">
                Possibility Engine · Next Builds
              </h3>
              <span className="font-mono text-mono-sm text-secondary">Auto-Detected</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {possibilities.map((item) => (
                <div
                  key={item.id}
                  className="p-3 rounded bg-background/60 border border-outline flex flex-col gap-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-label text-label-md text-on-surface truncate">
                      {item.title}
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-surface-elevated border border-outline font-mono text-[10px] text-secondary shrink-0">
                      {item.recommendedStack}
                    </span>
                  </div>
                  <p className="text-body-sm text-on-surface-muted">{item.description}</p>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </Dialog>
  );
}
