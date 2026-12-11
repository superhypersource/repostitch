import { useState, type ChangeEvent } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  extractGitHubReposFromText,
  extractWebContextUrlsFromText,
  fetchGoogleSheetCsv,
  type ExtractedRepoEntry,
} from '../../services/sheetImporter';
import type { ExternalContextUrl } from '../../types/repostitch';
import { useShallow } from 'zustand/react/shallow';
import { useStitchStore } from '../../store/useStitchStore';
import {
  Badge,
  Button,
  Chip,
  Dialog,
  Icon,
  Input,
  Tabs,
  Textarea,
  type IconName,
} from '../../design-system';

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

  const tabs: { value: ImportTab; label: string; icon: IconName }[] = [
    { value: 'sheet', label: 'Google Sheet URL', icon: 'table' },
    { value: 'csv', label: 'Upload CSV / TXT', icon: 'upload' },
    { value: 'bulk', label: 'Paste Bulk Links', icon: 'fileText' },
  ];

  return (
    <Dialog
      open={isImportSheetModalOpen}
      onClose={closeImportSheetModal}
      size="lg"
      closeLabel="Close import modal"
      headerIcon={
        <span className="w-8 h-8 rounded bg-surface-elevated border border-outline-strong flex items-center justify-center shrink-0">
          <Icon name="database" className="w-4 h-4 text-secondary" />
        </span>
      }
      title="Import Sheet / CSV Repo Extractor"
      description={
        <span className="font-mono text-mono-sm text-on-surface-muted">
          Extract GitHub repos from spreadsheets, CSV exports, or messy notes
        </span>
      }
      footerClassName="justify-between"
      footer={
        <>
          <span className="font-mono text-mono-sm text-on-surface-muted">
            {selectedSlugs.size} {selectedSlugs.size === 1 ? 'repo' : 'repos'}
            {selectedWebUrls.size > 0
              ? ` + ${selectedWebUrls.size} web URL${selectedWebUrls.size === 1 ? '' : 's'}`
              : ''}{' '}
            ready to stitch
          </span>
          <div className="flex items-center gap-gutter-sm">
            <Button type="button" variant="outline" size="md" onClick={closeImportSheetModal}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="primary"
              size="md"
              disabled={selectedSlugs.size === 0 && selectedWebUrls.size === 0}
              onClick={() => void handleLoadRepos()}
            >
              {location.pathname === '/workspace' ? 'Load into Canvas' : 'Launch Canvas →'}
            </Button>
          </div>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        {/* Curated Sheet Starter Packs */}
        <div className="p-2.5 rounded bg-surface-muted border border-outline flex flex-wrap items-center justify-between gap-2">
          <span className="font-mono text-[11px] text-on-surface-muted">
            Sheet Starter Packs:
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {SHEET_STARTER_PACKS.map((pack) => (
              <Chip
                key={pack.label}
                variant="action"
                onClick={() => {
                  setActiveTab('bulk');
                  setBulkText(pack.csvText);
                  applyExtraction(pack.csvText);
                }}
              >
                {pack.label} <span className="text-secondary">({pack.badge})</span>
              </Chip>
            ))}
          </div>
        </div>

        {/* Source Mode Tabs */}
        <Tabs<ImportTab>
          aria-label="Import source type"
          value={activeTab}
          onChange={(tab) => {
            setActiveTab(tab);
            setErrorMsg(null);
          }}
          fullWidth
          options={tabs.map((tab) => ({
            value: tab.value,
            label: tab.label,
            icon: <Icon name={tab.icon} className="w-4 h-4" />,
          }))}
        />

        {/* Tab 1: Google Sheet URL */}
        {activeTab === 'sheet' && (
          <div className="flex flex-col gap-2.5">
            <div className="flex flex-col sm:flex-row sm:items-end gap-2">
              <Input
                id="google-sheet-url"
                label="Public Google Sheet URL"
                type="url"
                value={sheetUrl}
                onChange={(e) => setSheetUrl(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && sheetUrl.trim()) void handleFetchGoogleSheet();
                }}
                placeholder="https://docs.google.com/spreadsheets/d/1BxiMVs0.../edit"
                wrapperClassName="flex-1 min-w-0"
                className="font-mono text-mono-sm"
              />
              <Button
                type="button"
                variant="secondary"
                size="md"
                loading={loading}
                disabled={!sheetUrl.trim()}
                onClick={() => void handleFetchGoogleSheet()}
                className="shrink-0"
              >
                {loading ? 'Fetching CSV...' : 'Extract Repos'}
              </Button>
            </div>
            <p className="font-mono text-mono-sm text-on-surface-muted">
              Requires Share → <span className="text-on-surface">&quot;Anyone with the link can view&quot;</span>. Private sheets? Export <code className="text-secondary">File → Download → .csv</code> and use the Upload CSV tab.
            </p>
          </div>
        )}

        {/* Tab 2: Upload CSV / TXT */}
        {activeTab === 'csv' && (
          <label className="p-6 rounded-md bg-surface-muted border border-dashed border-outline-strong hover:border-secondary transition-colors cursor-pointer flex flex-col items-center justify-center gap-2 text-center">
            <Icon name="upload" className="w-7 h-7 text-secondary" />
            <span className="font-label text-label-lg text-on-surface">
              {uploadedFileName ? `Loaded: ${uploadedFileName}` : 'Choose a .csv or .txt file'}
            </span>
            <span className="font-mono text-mono-sm text-on-surface-muted">
              Parsed 100% locally in your browser—no upload to any server
            </span>
            <input
              type="file"
              accept=".csv,.txt,.tsv,.md"
              onChange={(e) => void handleFileUpload(e)}
              className="sr-only"
            />
          </label>
        )}

        {/* Tab 3: Paste Bulk Links */}
        {activeTab === 'bulk' && (
          <div className="flex flex-col gap-2.5">
            <Textarea
              id="bulk-links-textarea"
              label="Paste rows, bookmarks, or social reel notes"
              labelAction={
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setBulkText(SAMPLE_BULK_TEXT);
                    applyExtraction(SAMPLE_BULK_TEXT);
                  }}
                  className="font-mono text-mono-sm text-secondary px-2 py-0.5"
                >
                  Load sample sheet rows
                </Button>
              }
              rows={4}
              value={bulkText}
              onChange={(e) => setBulkText(e.target.value)}
              placeholder="Paste messy lines containing github.com/owner/repo URLs, owner/repo slugs, or public website / OpenAPI spec URLs..."
            />
            <div className="flex justify-end">
              <Button
                type="button"
                variant="primary"
                size="sm"
                disabled={!bulkText.trim()}
                onClick={() => applyExtraction(bulkText)}
              >
                Extract Repos
              </Button>
            </div>
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="px-3 py-2.5 rounded bg-surface-muted border border-warning/50 font-mono text-mono-sm text-warning"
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
                <Button type="button" variant="secondary" size="sm" onClick={pickTop5}>
                  Pick Top 5
                </Button>
                <Button type="button" variant="outline" size="sm" onClick={selectAll}>
                  Select All
                </Button>
                <Button type="button" variant="ghost" size="sm" onClick={clearSelection}>
                  Clear
                </Button>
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
                        : 'bg-surface-muted border-outline hover:border-outline-strong'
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
              <Badge variant="soft" tone="secondary">
                SLASH URL Bridge
              </Badge>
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
                        : 'bg-surface-muted border-outline hover:border-outline-strong'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleWebUrl(item.url)}
                        className="w-4 h-4 rounded-sm bg-surface border-outline-strong text-secondary focus:ring-secondary"
                      />
                      <Badge variant="outline" tone="secondary" className="uppercase text-[10px] py-0 px-1.5">
                        {item.kind}
                      </Badge>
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
    </Dialog>
  );
}
