import { useEffect, useState, type ChangeEvent } from 'react';
import { useNavigate, useLocation } from 'react-router';
import {
  extractGitHubReposFromText,
  extractWebContextUrlsFromText,
  fetchGoogleSheetCsv,
  type ExtractedRepoEntry,
} from '../../services/sheetImporter';
import type { ExternalContextUrl } from '../../types/repostitch';
import { useShallow } from 'zustand/react/shallow';
import { useStitchStore } from '../../store/useStitchStore';

type ImportTab = 'sheet' | 'csv' | 'bulk';

const SAMPLE_BULK_TEXT = `AI Workspace Stack, https://github.com/shadcn-ui/ui, UI components & sidebar
Streaming Chat, https://github.com/vercel/ai-chatbot, Next.js chat stream
Visual Canvas, https://github.com/tldraw/tldraw, Whiteboard diagramming
Docs Viewer, fuma-nama/fumadocs, MDX docs sidebar
Auth Layer, better-auth/better-auth, Session & role switcher
API Spec, https://petstore3.swagger.io/api/v3/openapi.json, OpenAPI schema reference`;

const SHEET_STARTER_PACKS: Array<{
  label: string;
  badge: string;
  csvText: string;
}> = [
  {
    label: 'AI Agents & MCP',
    badge: '6 repos',
    csvText: `wrong-nebula/sculta, AI Agents / 3D MCP Engine
RinDig/icm-architect, Context Engineering Skills
openclaw/openclaw, Personal AI Assistant
firecrawl/firecrawl, Web-to-LLM Markdown Crawler
langgenius/dify, Agentic Workflow & RAG
infiniflow/ragflow, Document RAG Engine`,
  },
  {
    label: 'Local AI & Systems',
    badge: '5 repos',
    csvText: `magnitudedev/magnitude, Tiered VRAM-RAM-SSD Inference
jesdga95/basalt, Single-File Inference Engine
EL4CTEO/fast-anything, Rust AI Porting + MCP
scanopy/scanopy, Network Topology Map
xyc999-ai/go-bot, Go Self-Hosted Agent`,
  },
  {
    label: 'Full-Stack & Security',
    badge: '5 repos',
    csvText: `shadcn-ui/ui, Accessible UI Primitives
vercel/ai-chatbot, Next.js Streaming AI Shell
open-webui/open-webui, Self-Hosted AI Web UI
BigBodyCobain/Shadowbroker, OSINT + FastAPI Feeds
BitterSecurity/Decepticon, Multi-Agent Security Sandbox`,
  },
];

export function ImportSheetModal() {
  const {
    isImportSheetModalOpen,
    closeImportSheetModal,
    importReposFromSheet,
    launchWorkspaceWithRepos,
  } = useStitchStore(
    useShallow((s) => ({
      isImportSheetModalOpen: s.isImportSheetModalOpen,
      closeImportSheetModal: s.closeImportSheetModal,
      importReposFromSheet: s.importReposFromSheet,
      launchWorkspaceWithRepos: s.launchWorkspaceWithRepos,
    }))
  );

  const navigate = useNavigate();
  const location = useLocation();

  const [activeTab, setActiveTab] = useState<ImportTab>('sheet');
  const [sheetUrl, setSheetUrl] = useState('');
  const [bulkText, setBulkText] = useState('');
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const [extracted, setExtracted] = useState<ExtractedRepoEntry[]>([]);
  const [selectedSlugs, setSelectedSlugs] = useState<Set<string>>(new Set());
  const [extractedWebUrls, setExtractedWebUrls] = useState<ExternalContextUrl[]>([]);
  const [selectedWebUrls, setSelectedWebUrls] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isImportSheetModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeImportSheetModal();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isImportSheetModalOpen, closeImportSheetModal]);

  if (!isImportSheetModalOpen) return null;

  const applyExtraction = (text: string) => {
    const entries = extractGitHubReposFromText(text);
    const webUrls = extractWebContextUrlsFromText(text);
    setExtracted(entries);
    setExtractedWebUrls(webUrls);
    if (entries.length === 0 && webUrls.length === 0) {
      setErrorMsg(
        'No GitHub repositories (owner/repo) or web/OpenAPI URLs found in the input.'
      );
      setSelectedSlugs(new Set());
      setSelectedWebUrls(new Set());
    } else {
      setErrorMsg(null);
      // Pre-select up to top 5 repos + up to 6 web URLs for fast canvas loading
      setSelectedSlugs(new Set(entries.slice(0, 5).map((e) => e.slug)));
      setSelectedWebUrls(new Set(webUrls.slice(0, 6).map((w) => w.url)));
    }
  };

  const handleFetchGoogleSheet = async () => {
    setErrorMsg(null);
    setLoading(true);
    try {
      const csvText = await fetchGoogleSheetCsv(sheetUrl);
      applyExtraction(csvText);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to fetch Google Sheet.');
    } finally {
      setLoading(false);
    }
  };

  const handleFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadedFileName(file.name);
    setErrorMsg(null);
    const text = await file.text();
    applyExtraction(text);
  };

  const toggleSlug = (slug: string) => {
    setSelectedSlugs((prev) => {
      const next = new Set(prev);
      if (next.has(slug)) {
        next.delete(slug);
      } else {
        next.add(slug);
      }
      return next;
    });
  };

  const toggleWebUrl = (url: string) => {
    setSelectedWebUrls((prev) => {
      const next = new Set(prev);
      if (next.has(url)) {
        next.delete(url);
      } else {
        next.add(url);
      }
      return next;
    });
  };

  const selectAll = () => {
    setSelectedSlugs(new Set(extracted.map((e) => e.slug)));
    setSelectedWebUrls(new Set(extractedWebUrls.map((w) => w.url)));
  };

  const pickTop5 = () => {
    setSelectedSlugs(new Set(extracted.slice(0, 5).map((e) => e.slug)));
  };

  const clearSelection = () => {
    setSelectedSlugs(new Set());
    setSelectedWebUrls(new Set());
  };

  const handleLoadRepos = async () => {
    const chosen = Array.from(selectedSlugs);
    const chosenWebUrls = extractedWebUrls.filter((w) => selectedWebUrls.has(w.url));
    if (chosen.length === 0 && chosenWebUrls.length === 0) return;

    closeImportSheetModal();
    if (location.pathname === '/workspace') {
      await importReposFromSheet(chosen, chosenWebUrls);
    } else {
      await launchWorkspaceWithRepos(chosen, chosenWebUrls);
      navigate('/workspace');
    }
  };

  const tabs: { key: ImportTab; label: string; icon: string }[] = [
    { key: 'sheet', label: 'Google Sheet URL', icon: 'table_view' },
    { key: 'csv', label: 'Upload CSV / TXT', icon: 'upload_file' },
    { key: 'bulk', label: 'Paste Bulk Links', icon: 'notes' },
  ];

  return (
    <div
      className="fixed inset-0 z-50 bg-background/70 backdrop-blur-sm flex items-center justify-center p-gutter-md sm:p-gutter-lg"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeImportSheetModal();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="import-sheet-title"
        className="w-full max-w-[760px] max-h-[92vh] rounded-lg bg-surface-muted/95 backdrop-blur-xl border border-outline shadow-[0_24px_80px_rgba(0,0,0,0.8),0_0_48px_rgba(6,182,212,0.14)] flex flex-col overflow-hidden"
      >
        <header className="px-gutter-lg py-4 border-b border-outline bg-surface/60 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-8 h-8 rounded bg-surface-elevated border border-outline-strong flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[18px] text-secondary" aria-hidden="true">
                dataset
              </span>
            </span>
            <div className="min-w-0">
              <h1 id="import-sheet-title" className="font-headline text-title-md text-on-background truncate">
                Import Sheet / CSV Repo Extractor
              </h1>
              <p className="font-mono text-mono-sm text-on-surface-muted truncate">
                Extract GitHub repos from spreadsheets, CSV exports, or messy notes
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={closeImportSheetModal}
            aria-label="Close import modal"
            className="inline-flex items-center justify-center w-8 h-8 rounded bg-surface text-on-surface-muted border border-outline hover:text-on-surface hover:border-outline-strong"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              close
            </span>
          </button>
        </header>

        <div className="p-gutter-lg flex flex-col gap-5 overflow-y-auto">
          {/* Curated Sheet Starter Packs */}
          <div className="p-2.5 rounded bg-surface border border-outline flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-[11px] text-on-surface-muted">
              Sheet Starter Packs:
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {SHEET_STARTER_PACKS.map((pack) => (
                <button
                  key={pack.label}
                  type="button"
                  onClick={() => {
                    setActiveTab('bulk');
                    setBulkText(pack.csvText);
                    applyExtraction(pack.csvText);
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-surface-elevated border border-outline font-mono text-[11px] text-on-surface hover:border-secondary transition-colors"
                >
                  <span>{pack.label}</span>
                  <span className="text-secondary text-[10px]">({pack.badge})</span>
                </button>
              ))}
            </div>
          </div>

          {/* Source Mode Tabs */}
          <div role="tablist" aria-label="Import source type" className="grid grid-cols-3 gap-1 p-1 rounded bg-surface border border-outline">
            {tabs.map((tab) => {
              const active = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setActiveTab(tab.key);
                    setErrorMsg(null);
                  }}
                  className={`inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-sm font-label text-label-md transition-colors ${
                    active
                      ? 'bg-surface-elevated text-on-surface border border-outline-strong'
                      : 'text-on-surface-muted hover:text-on-surface'
                  }`}
                >
                  <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                    {tab.icon}
                  </span>
                  <span className="truncate">{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* Tab 1: Google Sheet URL */}
          {activeTab === 'sheet' && (
            <div className="flex flex-col gap-2.5">
              <label htmlFor="google-sheet-url" className="font-label text-label-md text-on-surface">
                Public Google Sheet URL
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  id="google-sheet-url"
                  type="url"
                  value={sheetUrl}
                  onChange={(e) => setSheetUrl(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && sheetUrl.trim()) void handleFetchGoogleSheet();
                  }}
                  aria-invalid={errorMsg ? true : undefined}
                  aria-describedby={errorMsg ? 'import-sheet-error google-sheet-url-hint' : 'google-sheet-url-hint'}
                  placeholder="https://docs.google.com/spreadsheets/d/1BxiMVs0.../edit"
                  className={`flex-1 min-w-0 px-3 py-2 rounded bg-surface text-on-surface placeholder-on-surface-muted border font-mono text-mono-sm focus:ring-1 focus:outline-none ${
                    errorMsg
                      ? 'border-error focus:border-error focus:ring-error'
                      : 'border-outline-strong focus:border-secondary focus:ring-secondary'
                  }`}
                />
                <button
                  type="button"
                  disabled={loading || !sheetUrl.trim()}
                  onClick={() => void handleFetchGoogleSheet()}
                  className="px-4 py-2 rounded bg-secondary text-on-secondary font-label text-label-md hover:opacity-90 disabled:opacity-50 shrink-0"
                >
                  {loading ? 'Fetching CSV...' : 'Extract Repos'}
                </button>
              </div>
              <p id="google-sheet-url-hint" className="font-mono text-mono-sm text-on-surface-muted">
                Requires Share → <span className="text-on-surface">&quot;Anyone with the link can view&quot;</span>. Private sheets? Export <code className="text-secondary">File → Download → .csv</code> and use the Upload CSV tab.
              </p>
            </div>
          )}

          {/* Tab 2: Upload CSV / TXT */}
          {activeTab === 'csv' && (
            <label className="p-6 rounded-md bg-surface border border-dashed border-outline-strong hover:border-secondary transition-colors cursor-pointer flex flex-col items-center justify-center gap-2 text-center">
              <span className="material-symbols-outlined text-[28px] text-secondary" aria-hidden="true">
                upload_file
              </span>
              <span className="font-label text-label-lg text-on-surface">
                {uploadedFileName ? `Loaded: ${uploadedFileName}` : 'Choose a .csv or .txt file'}
              </span>
              <span className="font-mono text-mono-sm text-on-surface-muted">
                Parsed 100% locally in your browser—no upload to any server
              </span>
              <input
                type="file"
                accept=".csv,.txt,.tsv,.md"
                aria-invalid={errorMsg ? true : undefined}
                aria-describedby={errorMsg ? 'import-sheet-error' : undefined}
                onChange={(e) => void handleFileUpload(e)}
                className="sr-only"
              />
            </label>
          )}

          {/* Tab 3: Paste Bulk Links */}
          {activeTab === 'bulk' && (
            <div className="flex flex-col gap-2.5">
              <div className="flex items-center justify-between">
                <label htmlFor="bulk-links-textarea" className="font-label text-label-md text-on-surface">
                  Paste rows, bookmarks, or social reel notes
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setBulkText(SAMPLE_BULK_TEXT);
                    applyExtraction(SAMPLE_BULK_TEXT);
                  }}
                  className="font-mono text-mono-sm text-secondary hover:underline"
                >
                  Load sample sheet rows
                </button>
              </div>
              <textarea
                id="bulk-links-textarea"
                rows={4}
                value={bulkText}
                onChange={(e) => setBulkText(e.target.value)}
                aria-invalid={errorMsg ? true : undefined}
                aria-describedby={errorMsg ? 'import-sheet-error' : undefined}
                placeholder="Paste messy lines containing github.com/owner/repo URLs, owner/repo slugs, or public website / OpenAPI spec URLs..."
                className={`w-full px-3 py-2 rounded bg-surface text-on-surface placeholder-on-surface-muted border font-mono text-mono-sm focus:ring-1 focus:outline-none ${
                  errorMsg
                    ? 'border-error focus:border-error focus:ring-error'
                    : 'border-outline-strong focus:border-primary focus:ring-primary'
                }`}
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={!bulkText.trim()}
                  onClick={() => applyExtraction(bulkText)}
                  className="px-4 py-1.5 rounded bg-primary text-on-primary font-label text-label-md hover:bg-on-primary-soft disabled:opacity-50"
                >
                  Extract Repos
                </button>
              </div>
            </div>
          )}

          {errorMsg && (
            <div
              id="import-sheet-error"
              role="alert"
              className="px-3 py-2.5 rounded bg-surface border border-warning/50 font-mono text-mono-sm text-warning"
            >
              {errorMsg}
            </div>
          )}

          {/* Extracted Repo Results */}
          {extracted.length > 0 && (
            <div className="flex flex-col gap-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-label text-label-md text-on-surface">
                  Detected Repositories ({selectedSlugs.size} of {extracted.length} selected)
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={pickTop5}
                    className="px-2.5 py-1 rounded bg-surface border border-outline font-mono text-mono-sm text-secondary hover:border-secondary"
                  >
                    Pick Top 5
                  </button>
                  <button
                    type="button"
                    onClick={selectAll}
                    className="px-2.5 py-1 rounded bg-surface border border-outline font-mono text-mono-sm text-on-surface hover:border-outline-strong"
                  >
                    Select All
                  </button>
                  <button
                    type="button"
                    onClick={clearSelection}
                    className="px-2.5 py-1 rounded bg-surface border border-outline font-mono text-mono-sm text-on-surface-muted hover:text-on-surface"
                  >
                    Clear
                  </button>
                </div>
              </div>

              <div className="max-h-56 overflow-y-auto flex flex-col gap-1.5 pr-0.5">
                {extracted.map((item) => {
                  const checked = selectedSlugs.has(item.slug);
                  return (
                    <label
                      key={item.slug}
                      className={`flex items-center justify-between gap-3 px-3 py-2 rounded border cursor-pointer transition-colors ${
                        checked
                          ? 'bg-surface-elevated border-primary/60'
                          : 'bg-surface border-outline hover:border-outline-strong'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleSlug(item.slug)}
                          className="w-4 h-4 rounded-sm bg-surface border-outline-strong text-primary focus:ring-primary"
                        />
                        <span className="font-mono text-mono-sm text-on-surface truncate">
                          {item.slug}
                        </span>
                      </span>
                      {item.contextNote && (
                        <span className="font-mono text-[11px] text-on-surface-muted truncate max-w-[260px]">
                          {item.contextNote}
                        </span>
                      )}
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          {/* Extracted Web / OpenAPI / Spec Context URLs */}
          {extractedWebUrls.length > 0 && (
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-label text-label-md text-on-surface">
                  Detected Web / OpenAPI / Spec URLs ({selectedWebUrls.size} of{' '}
                  {extractedWebUrls.length} bridged)
                </span>
                <span className="font-mono text-[11px] text-secondary">
                  SLASH URL Bridge
                </span>
              </div>
              <div className="max-h-36 overflow-y-auto flex flex-col gap-1.5 pr-0.5">
                {extractedWebUrls.map((item) => {
                  const checked = selectedWebUrls.has(item.url);
                  return (
                    <label
                      key={item.url}
                      className={`flex items-center justify-between gap-3 px-3 py-2 rounded border cursor-pointer transition-colors ${
                        checked
                          ? 'bg-surface-elevated border-secondary/60'
                          : 'bg-surface border-outline hover:border-outline-strong'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleWebUrl(item.url)}
                          className="w-4 h-4 rounded-sm bg-surface border-outline-strong text-secondary focus:ring-secondary"
                        />
                        <span className="px-1.5 py-0.5 rounded bg-surface border border-outline font-mono text-[10px] uppercase text-secondary shrink-0">
                          {item.kind}
                        </span>
                        <span className="font-mono text-mono-sm text-on-surface truncate">
                          {item.url}
                        </span>
                      </span>
                      {item.note && (
                        <span className="font-mono text-[11px] text-on-surface-muted truncate max-w-[200px]">
                          {item.note}
                        </span>
                      )}
                    </label>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <footer className="px-gutter-lg py-3.5 border-t border-outline bg-surface/60 flex items-center justify-between gap-3 shrink-0">
          <span className="font-mono text-mono-sm text-on-surface-muted">
            {selectedSlugs.size} {selectedSlugs.size === 1 ? 'repo' : 'repos'}
            {selectedWebUrls.size > 0
              ? ` + ${selectedWebUrls.size} web URL${selectedWebUrls.size === 1 ? '' : 's'}`
              : ''}{' '}
            ready to stitch
          </span>
          <div className="flex items-center gap-gutter-sm">
            <button
              type="button"
              onClick={closeImportSheetModal}
              className="px-4 py-2 rounded bg-surface text-on-surface border border-outline font-label text-label-md hover:border-outline-strong hover:bg-surface-elevated"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={selectedSlugs.size === 0 && selectedWebUrls.size === 0}
              onClick={() => void handleLoadRepos()}
              className="px-5 py-2 rounded bg-primary text-on-primary font-label text-label-md hover:bg-on-primary-soft shadow-[0_0_20px_rgba(139,92,246,0.45)] disabled:opacity-50"
            >
              {location.pathname === '/workspace' ? 'Load into Canvas' : 'Launch Canvas →'}
            </button>
          </div>
        </footer>
      </section>
    </div>
  );
}
