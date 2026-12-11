import { useEffect, useState } from 'react';
import { GitHubIcon } from '../Logo';
import { useShallow } from 'zustand/react/shallow';
import { useStitchStore } from '../../store/useStitchStore';
import { pushProjectToNewGitHubRepo } from '../../services/github';
import { copyTextToClipboard } from '../../lib/clipboard';
import {
  analyzeStitchPossibilities,
  buildContainerBundleFiles,
} from '../../services/containerBundler';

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

let webContainerModulePromise: Promise<typeof import('../../services/webcontainer')> | null = null;
function loadWebContainerModule() {
  if (!webContainerModulePromise) {
    webContainerModulePromise = import('../../services/webcontainer').catch((err) => {
      webContainerModulePromise = null;
      throw err;
    });
  }
  return webContainerModulePromise;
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
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);
  const [clipboardFallback, setClipboardFallback] = useState<{
    label: string;
    text: string;
    error: string;
  } | null>(null);
  const [showGitHubPush, setShowGitHubPush] = useState(false);
  const [repoNameInput, setRepoNameInput] = useState('');
  const [isPrivateRepo, setIsPrivateRepo] = useState(false);
  const [pushingGitHub, setPushingGitHub] = useState(false);
  const [pushedRepoUrl, setPushedRepoUrl] = useState<string | null>(null);
  const [pushError, setPushError] = useState<string | null>(null);
  const [includeDockerBundle, setIncludeDockerBundle] = useState(true);

  const slugifiedTitle =
    projectTitle
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'ai-canvas-mix';

  useEffect(() => {
    if (isExportModalOpen) {
      setRepoNameInput(slugifiedTitle);
      setPushError(null);
      setPushedRepoUrl(null);
      setFeedbackMessage(null);
      setClipboardFallback(null);
      setCopiedLink(false);
    }
  }, [isExportModalOpen, slugifiedTitle]);

  useEffect(() => {
    if (!isExportModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeExportModal();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isExportModalOpen, closeExportModal]);

  if (!isExportModalOpen) return null;

  const shareUrl = generatedShareUrl || `repostitch.dev/run/${slugifiedTitle}`;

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
        content: `<!doctype html><html lang="en" class="dark"><head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" /><title>${productBlueprint.productName}</title></head><body class="bg-[#09090B] text-[#FAFAFA]"><div id="root"></div><script type="module" src="/src/main.tsx"></script></body></html>`,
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

  const possibilities = analyzeStitchPossibilities(workspaceRepos);

  const handleCopyLink = async () => {
    const liveUrl = buildShareableUrl();
    setGeneratedShareUrl(liveUrl);
    const result = await copyTextToClipboard(liveUrl);
    if (!result.ok) {
      setCopiedLink(false);
      setFeedbackMessage(null);
      setClipboardFallback({
        label: 'Shareable workspace URL',
        text: liveUrl,
        error: result.error ?? 'Could not copy to clipboard. Copy the link below manually.',
      });
      return;
    }
    setClipboardFallback(null);
    setCopiedLink(true);
    setFeedbackMessage('Shareable workspace URL (#s=...) copied to clipboard');
    appendLog('success', '✓ Generated shareable browser-state URL (#s=...)');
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
    const result = await copyTextToClipboard(snippet);
    if (!result.ok) {
      setFeedbackMessage(null);
      setClipboardFallback({
        label: 'Iframe embed snippet',
        text: snippet,
        error: result.error ?? 'Could not copy to clipboard. Copy the embed code below manually.',
      });
      return;
    }
    setClipboardFallback(null);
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

  const handlePostToX = () => {
    const text = encodeURIComponent(
      `Just stitched ${workspaceRepos.map((r) => r.slug).join(' + ')} into one live frontend with @RepoStitch: https://${shareUrl}`
    );
    window.open(`https://twitter.com/intent/tweet?text=${text}`, '_blank', 'noopener,noreferrer');
  };

  return (
    <div
      className="fixed inset-0 z-40 bg-background/70 backdrop-blur-sm flex items-center justify-center p-gutter-md sm:p-gutter-lg"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeExportModal();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="export-modal-title"
        className="w-full max-w-[760px] max-h-[92vh] rounded-lg bg-surface-muted/95 backdrop-blur-xl border border-outline shadow-[0_24px_80px_rgba(0,0,0,0.8),0_0_48px_rgba(6,182,212,0.12)] flex flex-col overflow-hidden"
      >
        {/* Header */}
        <header className="px-gutter-lg py-4 border-b border-outline bg-surface/60 flex flex-wrap items-center justify-between gap-gutter-md shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <h1 id="export-modal-title" className="font-headline text-title-md text-on-background">
              Export &amp; Share Your Stitch
            </h1>

            <span
              role="status"
              className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-surface border border-outline font-mono text-mono-sm text-on-surface"
            >
              <span
                className="w-2 h-2 rounded-full bg-secondary shadow-[0_0_8px_rgba(6,182,212,0.8)] shrink-0"
                aria-hidden="true"
              />
              <span>{workspaceRepos.length} Repos Merged · Live</span>
            </span>
          </div>

          <button
            type="button"
            onClick={closeExportModal}
            aria-label="Close export modal"
            className="inline-flex items-center justify-center w-8 h-8 rounded bg-surface text-on-surface-muted border border-outline transition-colors duration-state-change ease-state-change hover:text-on-surface hover:border-outline-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              close
            </span>
          </button>
        </header>

        {/* Body */}
        <div className="p-gutter-lg flex flex-col gap-6 overflow-y-auto">
          {/* 1. Instant Live Link */}
          <section className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h2 className="font-label text-label-md text-on-surface">
                Shareable Zero-DB Workspace Link
              </h2>
              <span className="font-mono text-mono-sm text-secondary">
                Browser State (#s=...)
              </span>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <div className="flex-1 flex items-center gap-2.5 px-3.5 py-2.5 rounded bg-surface border border-outline-strong min-w-0">
                <span className="material-symbols-outlined text-[16px] text-secondary shrink-0" aria-hidden="true">
                  link
                </span>
                <span className="font-mono text-mono-md text-on-surface truncate">{shareUrl}</span>
              </div>

              <button
                type="button"
                onClick={() => void handleCopyLink()}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded bg-primary text-on-primary font-label text-label-md transition-colors duration-state-change ease-state-change hover:bg-on-primary-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary shadow-[0_0_20px_rgba(139,92,246,0.4)] shrink-0"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  content_copy
                </span>
                <span>{copiedLink ? 'Copied!' : 'Generate Shareable Link'}</span>
              </button>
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
              <h2 className="font-label text-label-md text-on-surface">
                Social Launch Card Preview
              </h2>
              <button
                type="button"
                onClick={handlePostToX}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded bg-surface text-on-surface border border-outline font-label text-label-md transition-colors duration-state-change ease-state-change hover:border-outline-strong hover:bg-surface-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <svg className="w-3.5 h-3.5 text-on-surface shrink-0" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                </svg>
                <span>Post to X</span>
              </button>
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
              <h2 className="font-label text-label-md text-on-surface">Developer Export Options</h2>
              <label className="inline-flex items-center gap-2 cursor-pointer font-mono text-mono-sm text-on-surface-muted hover:text-on-surface">
                <input
                  type="checkbox"
                  checked={includeDockerBundle}
                  onChange={(e) => setIncludeDockerBundle(e.target.checked)}
                  className="rounded border-outline-strong bg-surface text-primary focus:ring-primary"
                />
                <span>Include Docker + DevContainer Bundle</span>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-stretch">
              <button
                type="button"
                onClick={() => setShowGitHubPush((v) => !v)}
                className={`h-full text-left p-4 rounded-md bg-surface border transition-colors duration-state-change ease-state-change flex flex-col justify-between gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                  showGitHubPush ? 'border-primary bg-surface-elevated' : 'border-outline hover:border-primary hover:bg-surface-elevated'
                }`}
              >
                <div className="w-8 h-8 rounded bg-surface-elevated border border-outline-strong flex items-center justify-center">
                  <GitHubIcon className="w-4 h-4 text-on-surface" />
                </div>
                <div className="flex flex-col gap-1">
                  <h3 className="font-label text-label-lg text-on-surface">
                    Push to New GitHub Repo
                  </h3>
                  <p className="text-body-md text-on-surface-muted">
                    Creates a clean unified repo with resolved imports.
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => void handleDownloadZip()}
                className="h-full text-left p-4 rounded-md bg-surface border border-outline hover:border-secondary hover:bg-surface-elevated transition-colors duration-state-change ease-state-change flex flex-col justify-between gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary"
              >
                <div className="w-8 h-8 rounded bg-surface-elevated border border-outline-strong flex items-center justify-center">
                  <span className="material-symbols-outlined text-[18px] text-secondary">
                    folder_zip
                  </span>
                </div>
                <div className="flex flex-col gap-1">
                  <h3 className="font-label text-label-lg text-on-surface">
                    Download Standalone ZIP
                  </h3>
                  <p className="text-body-md text-on-surface-muted">
                    Ready-to-run Vite + React bundle with lockfile.
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => void handleCopyIframe()}
                className="h-full text-left p-4 rounded-md bg-surface border border-outline hover:border-primary hover:bg-surface-elevated transition-colors duration-state-change ease-state-change flex flex-col justify-between gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <div className="w-8 h-8 rounded bg-surface-elevated border border-outline-strong flex items-center justify-center">
                  <span className="material-symbols-outlined text-[18px] text-on-primary-soft">
                    code
                  </span>
                </div>
                <div className="flex flex-col gap-1">
                  <h3 className="font-label text-label-lg text-on-surface">Embed Iframe</h3>
                  <p className="text-body-md text-on-surface-muted">
                    Copy embed code for docs or portfolios.
                  </p>
                </div>
              </button>
            </div>

            {showGitHubPush && (
              <div className="p-4 rounded-md bg-surface border border-primary/40 flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-label text-label-md text-on-surface">
                    Create &amp; Push Unified GitHub Repository
                  </span>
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
                  <>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={repoNameInput}
                        onChange={(e) => setRepoNameInput(e.target.value)}
                        aria-label="New GitHub repository name"
                        placeholder="my-stitched-app"
                        className="flex-1 min-w-0 px-3 py-2 rounded bg-background border border-outline-strong font-mono text-mono-sm text-on-surface focus:border-primary focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setIsPrivateRepo((v) => !v)}
                        className="px-3 py-2 rounded bg-background border border-outline-strong font-mono text-mono-sm text-on-surface hover:border-primary shrink-0"
                      >
                        {isPrivateRepo ? 'Private' : 'Public'}
                      </button>
                      <button
                        type="button"
                        disabled={pushingGitHub || !repoNameInput.trim()}
                        onClick={() => void handleConfirmGitHubPush()}
                        className="px-4 py-2 rounded bg-primary text-on-primary font-label text-label-md hover:bg-on-primary-soft disabled:opacity-50 shrink-0"
                      >
                        {pushingGitHub ? 'Pushing...' : 'Push Repo'}
                      </button>
                    </div>
                    {pushedRepoUrl && (
                      <a
                        href={pushedRepoUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="font-mono text-mono-sm text-secondary hover:underline"
                      >
                        ↗ Open {pushedRepoUrl}
                      </a>
                    )}
                    {pushError && (
                      <p className="font-mono text-mono-sm text-error">{pushError}</p>
                    )}
                  </>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-body-md text-on-surface-muted">
                      Connect a GitHub Personal Access Token with <code className="font-mono text-on-surface">repo</code> scope to publish directly.
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        closeExportModal();
                        openGitHubModal();
                      }}
                      className="px-3 py-1.5 rounded bg-primary text-on-primary font-label text-label-md hover:bg-on-primary-soft"
                    >
                      Connect GitHub PAT
                    </button>
                  </div>
                )}
              </div>
            )}

            {clipboardFallback && (
              <div
                role="alert"
                className="p-3 rounded-md bg-error/10 border border-error/50 flex flex-col gap-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex flex-col gap-0.5 min-w-0">
                    <span className="font-label text-label-md text-on-surface">
                      Copy failed — {clipboardFallback.label}
                    </span>
                    <span className="text-body-sm text-on-surface-muted">
                      {clipboardFallback.error}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setClipboardFallback(null)}
                    aria-label="Dismiss copy notice"
                    className="inline-flex items-center justify-center w-6 h-6 rounded text-on-surface-muted hover:text-on-surface shrink-0"
                  >
                    <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                      close
                    </span>
                  </button>
                </div>
                <textarea
                  readOnly
                  rows={2}
                  aria-label={`Manual copy: ${clipboardFallback.label}`}
                  value={clipboardFallback.text}
                  onFocus={(e) => e.currentTarget.select()}
                  className="w-full rounded bg-background border border-outline-strong px-2.5 py-1.5 font-mono text-mono-sm text-on-surface select-all focus:outline-none focus:border-primary resize-none"
                />
              </div>
            )}

            {feedbackMessage && (
              <div
                role="status"
                className="px-3 py-2 rounded bg-surface border border-outline font-mono text-mono-sm text-secondary"
              >
                ✓ {feedbackMessage}
              </div>
            )}
          </section>

          {/* 4. Possibility Engine */}
          {possibilities.length > 0 && (
            <section className="flex flex-col gap-2.5 pt-2 border-t border-outline">
              <div className="flex items-center justify-between">
                <h2 className="font-label text-label-md text-on-surface">
                  Possibility Engine · Next Builds
                </h2>
                <span className="font-mono text-mono-sm text-secondary">Auto-Detected</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {possibilities.map((item) => (
                  <div
                    key={item.id}
                    className="p-3 rounded bg-surface border border-outline flex flex-col gap-1"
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
      </section>
    </div>
  );
}
