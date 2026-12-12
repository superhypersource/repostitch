import type {
  ConvergenceReason,
  DesignPresetId,
  ExternalContextUrl,
  LlmTokenUsage,
  ProductBlueprint,
  ProductScreenBrief,
  RefinementTurn,
  RepoItem,
  SurfaceMode,
  SwarmStepEntry,
} from '../types/repostitch';
import { buildDesignContract, DESIGN_PRESETS, type DesignSystemPreset } from './designPresets';
import {
  callLlmCompletion,
  DEFAULT_GEMINI_MODEL,
  getStoredLlmConfig,
  hasActiveLlmKey,
  isAbortError,
  type LlmConfig,
  type LlmMessage,
} from './llmProvider';
import { buildLiveProjectArchitecture } from './productSynthesizer';
import {
  DEFAULT_LOOP_TIMEOUT_MS,
  DEFAULT_MAX_ITERATIONS,
  evaluateHtmlRubric,
  extractHtmlTagBlocks,
  runBoundedRecursiveRefinement,
  stripHtmlTagBlocks,
  stripScriptElementsById,
} from './recursiveRefinementEngine';
import { getOrBuildRepoDossier } from './slashGraphDossier';
import { escapeHtml, nowTime } from '../lib/format';

export interface GeneratedDesignResult {
  html: string;
  source: 'gemini' | 'openrouter' | 'local';
  modelId?: string;
  fallbackReason?: string;
  retakeCount?: number;
  retakeNotes?: string[];
  durationMs?: number;
  usage?: LlmTokenUsage;
  swarmSteps?: SwarmStepEntry[];
  stopReason?: ConvergenceReason;
  iterationsRun?: number;
  defectScore?: number;
  swarmLog?: SwarmStepEntry[];
  budgetWarning?: string;
}

function nowMs(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

function createAbortError(signal?: AbortSignal): Error {
  if (signal?.reason instanceof Error) return signal.reason;
  return new DOMException('UI generation cancelled', 'AbortError');
}

function mergeTokenUsage(
  base?: LlmTokenUsage,
  extra?: LlmTokenUsage
): LlmTokenUsage | undefined {
  if (!base) return extra;
  if (!extra) return base;
  return {
    promptTokens: base.promptTokens + extra.promptTokens,
    completionTokens: base.completionTokens + extra.completionTokens,
    totalTokens: base.totalTokens + extra.totalTokens,
  };
}

const FULL_DOC_REFINEMENT_BUDGET_CHARS = 80_000;

/**
 * Idempotently injects a lightweight runtime error bridge into preview iframe HTML
 * so unhandled errors and rejected promises post `repostitch:runtime-error` to the host.
 */
export function injectPreviewRuntimeBridge(html: string, surface: SurfaceMode): string {
  const stripped = stripScriptElementsById(html, 'repostitch-runtime-bridge', true);
  const safeSurface = surface.replace(/[^a-z0-9_-]/gi, '');
  const bridgeScript = `<script id="repostitch-runtime-bridge">
(function () {
  var reported = Object.create(null);
  function postRuntimeError(message, stack) {
    try {
      var msg = String(message || 'Runtime preview error').slice(0, 400);
      var key = msg.slice(0, 120);
      if (reported[key]) return;
      reported[key] = true;
      window.parent.postMessage({
        type: 'repostitch:runtime-error',
        source: 'iframe',
        surface: '${safeSurface}',
        message: msg,
        stack: stack ? String(stack).slice(0, 1200) : undefined
      }, '*');
    } catch (_) {}
  }
  window.onerror = function (msg, _src, _line, _col, err) {
    postRuntimeError(err && err.message ? err.message : msg, err && err.stack);
  };
  window.addEventListener('error', function (ev) {
    if (ev && (ev.error || ev.message)) {
      postRuntimeError(
        ev.error && ev.error.message ? ev.error.message : ev.message,
        ev.error && ev.error.stack
      );
    }
  });
  window.addEventListener('unhandledrejection', function (ev) {
    var reason = ev && ev.reason;
    postRuntimeError(
      reason && reason.message ? reason.message : String(reason || 'Unhandled promise rejection'),
      reason && reason.stack
    );
  });
})();
</script>`;

  if (/<head[\s>]/i.test(stripped)) {
    return stripped.replace(/<head([^>]*)>/i, `<head$1>\n${bridgeScript}`);
  }
  if (/<\/body>/i.test(stripped)) {
    return stripped.replace(/<\/body>/i, `${bridgeScript}\n</body>`);
  }
  return `${bridgeScript}\n${stripped}`;
}

function extractCleanHtmlDocument(rawText: string): string | null {
  let cleaned = rawText.trim();
  const fenceMatch = cleaned.match(/```(?:html)?\s*([\s\S]*?)```/i);
  if (fenceMatch) {
    cleaned = fenceMatch[1].trim();
  }
  const doctypeIdx = cleaned.search(/<!doctype\s+html/i);
  const htmlIdx = cleaned.search(/<html[\s>]/i);
  const startIdx = doctypeIdx !== -1 ? doctypeIdx : htmlIdx;
  if (startIdx === -1) return null;

  cleaned = cleaned.slice(startIdx);
  if (!/<\/html>/i.test(cleaned)) {
    cleaned += '\n</html>';
  }
  return cleaned;
}

export function resolveEffectivePreset(
  presetId: DesignPresetId,
  repos: RepoItem[] = []
): DesignSystemPreset {
  if (presetId !== 'auto') return DESIGN_PRESETS[presetId];
  const combined = repos
    .map((r) => `${r.slug} ${r.framework} ${r.architectureLayer} ${r.description}`)
    .join(' ')
    .toLowerCase();

  if (/framer|motion|animate|ui|canvas|design|draw/.test(combined)) return DESIGN_PRESETS.framer;
  if (/docs|notion|cms|blog|stripe|commerce|saas/.test(combined)) return DESIGN_PRESETS.webflow;
  if (/rust|go|telemetry|osint|security|mcp|cli/.test(combined)) return DESIGN_PRESETS['dark-ops'];
  return DESIGN_PRESETS.obsidian;
}

/**
 * Guarantees every generated HTML document (Gemini or local) has complete base
 * typography, dark/light surface tokens, button/input/nav/card defaults, and
 * utility layout classes injected before </head> so an iframe never renders unstyled.
 */
export function injectGuaranteedBaseStyles(
  html: string,
  presetId: DesignPresetId,
  repos: RepoItem[] = []
): string {
  const preset = resolveEffectivePreset(presetId, repos);
  const t = preset.paletteTokens;
  const isLight = preset.themeMode === 'light';
  const onPrimary = isLight ? '#FFFFFF' : '#09090B';
  const radiusBtn = preset.id === 'tactile' ? '9999px' : '8px';
  const radiusCard = preset.id === 'tactile' ? '16px' : '12px';

  const stripped = html.replace(
    /<style\s+id=["']repostitch-guaranteed-base["'][\s\S]*?<\/style>\s*/gi,
    ''
  );

  const styleBlock = `<style id="repostitch-guaranteed-base">
  :root {
    --rs-bg: ${t.background};
    --rs-surface: ${t.surface};
    --rs-surface-muted: ${t.surfaceMuted};
    --rs-text: ${t.text};
    --rs-muted: ${t.mutedText};
    --rs-border: ${t.border};
    --rs-primary: ${t.primary};
    --rs-secondary: ${t.secondary};
    --rs-on-primary: ${onPrimary};
  }
  *, *::before, *::after { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    min-height: 100%;
    background-color: var(--rs-bg);
    color: var(--rs-text);
    font-family: Inter, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    line-height: 1.5;
    -webkit-font-smoothing: antialiased;
  }
  h1, h2, h3, h4 { margin: 0; font-weight: 600; letter-spacing: -0.02em; color: var(--rs-text); }
  p { margin: 0; color: var(--rs-muted); }
  a { color: var(--rs-secondary); text-decoration: none; }
  a:hover { text-decoration: underline; }
  code, pre, .font-mono, .mono {
    font-family: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  }
  button {
    font-family: inherit;
    font-size: 13px;
    font-weight: 500;
    color: var(--rs-text);
    background-color: var(--rs-surface);
    border: 1px solid var(--rs-border);
    border-radius: ${radiusBtn};
    padding: 7px 12px;
    cursor: pointer;
    transition: border-color 180ms cubic-bezier(0.22, 1, 0.36, 1), transform 220ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease-out, background-color 180ms ease-out, box-shadow 220ms ease-out;
  }
  button:hover { border-color: var(--rs-primary); transform: translateY(-1px); }
  button:focus-visible, input:focus-visible, select:focus-visible, textarea:focus-visible {
    outline: 2px solid var(--rs-primary);
    outline-offset: 2px;
  }
  input, textarea, select {
    font-family: inherit;
    font-size: 13px;
    color: var(--rs-text);
    background-color: var(--rs-bg);
    border: 1px solid var(--rs-border);
    border-radius: ${radiusBtn};
    padding: 8px 12px;
    outline: none;
  }
  input:focus, textarea:focus, select:focus { border-color: var(--rs-primary); }
  header, nav {
    background-color: var(--rs-surface-muted);
    border-color: var(--rs-border);
  }
  article, .card {
    background-color: var(--rs-surface);
    border: 1px solid var(--rs-border);
    border-radius: ${radiusCard};
    transition: transform 240ms cubic-bezier(0.22, 1, 0.36, 1), border-color 200ms ease-out, box-shadow 240ms ease-out;
  }
  article:hover, .card:hover {
    border-color: color-mix(in srgb, var(--rs-primary) 45%, var(--rs-border));
    transform: translateY(-2px);
  }
  @keyframes rsFadeSlideUp {
    from { opacity: 0; transform: translateY(10px); }
    to { opacity: 1; transform: translateY(0); }
  }
  .hero, main > section, .dash-main > section, .phone-card {
    animation: rsFadeSlideUp 420ms cubic-bezier(0.22, 1, 0.36, 1) both;
  }
  .bento-grid {
    display: grid;
    grid-template-columns: repeat(12, minmax(0, 1fr));
    gap: 14px;
  }
  .bento-wide { grid-column: span 8; }
  .bento-narrow { grid-column: span 4; }
  @media (max-width: 760px) {
    .bento-wide, .bento-narrow { grid-column: span 12; }
  }
  @media (prefers-reduced-motion: reduce) {
    *, *::before, *::after { animation: none !important; transition: none !important; }
  }
  table { width: 100%; border-collapse: collapse; }
  th, td { padding: 8px 12px; border-bottom: 1px solid var(--rs-border); text-align: left; font-size: 13px; }
  pre {
    background-color: var(--rs-bg);
    border: 1px solid var(--rs-border);
    border-radius: 8px;
    padding: 12px;
    overflow-x: auto;
    font-size: 12px;
  }
  .hidden { display: none !important; }
  .flex { display: flex; }
  .inline-flex { display: inline-flex; }
  .flex-col { flex-direction: column; }
  .flex-wrap { flex-wrap: wrap; }
  .items-center { align-items: center; }
  .justify-between { justify-content: space-between; }
  .justify-center { justify-content: center; }
  .grid { display: grid; }
  .gap-2 { gap: 8px; }
  .gap-3 { gap: 12px; }
  .gap-4 { gap: 16px; }
  .p-2 { padding: 8px; }
  .p-3 { padding: 12px; }
  .p-4 { padding: 16px; }
  .p-6 { padding: 24px; }
  .w-full { width: 100%; }
  .mx-auto { margin-left: auto; margin-right: auto; }
  .rounded { border-radius: 8px; }
  .rounded-lg { border-radius: 12px; }
  .rounded-xl { border-radius: 16px; }
  .rounded-2xl { border-radius: 20px; }
  .rounded-full { border-radius: 9999px; }
  .border { border: 1px solid var(--rs-border); }
  .text-xs { font-size: 12px; }
  .text-sm { font-size: 13px; }
  .text-base { font-size: 15px; }
  .text-lg { font-size: 18px; }
  .text-xl { font-size: 20px; }
  .text-2xl { font-size: 24px; }
  .font-semibold { font-weight: 600; }
  .font-bold { font-weight: 700; }
  .truncate { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
</style>`;

  if (/<\/head>/i.test(stripped)) {
    return stripped.replace(/<\/head>/i, `${styleBlock}\n</head>`);
  }
  if (/<head[^>]*>/i.test(stripped)) {
    return stripped.replace(/<head[^>]*>/i, (m) => `${m}\n${styleBlock}`);
  }
  if (/<body[^>]*>/i.test(stripped)) {
    return stripped.replace(/<body[^>]*>/i, (m) => `<head>${styleBlock}</head>\n${m}`);
  }
  return `${styleBlock}\n${stripped}`;
}

const SVG_ICONS = {
  play: '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><polygon points="6 4 20 12 6 20 6 4"/></svg>',
  sparkles:
    '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l1.9 5.8a2 2 0 0 0 1.3 1.3L21 12l-5.8 1.9a2 2 0 0 0-1.3 1.3L12 21l-1.9-5.8a2 2 0 0 0-1.3-1.3L3 12l5.8-1.9a2 2 0 0 0 1.3-1.3L12 3z"/></svg>',
  terminal:
    '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/></svg>',
  chevronRight:
    '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 18 15 12 9 6"/></svg>',
  home:
    '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>',
  layers:
    '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg>',
  activity:
    '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>',
  user:
    '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>',
};

function getMobileTabIcon(tab: string, index: number): string {
  const lower = tab.toLowerCase();
  if (lower.includes('home') || index === 0) return SVG_ICONS.home;
  if (lower.includes('work') || lower.includes('studio') || index === 1) return SVG_ICONS.layers;
  if (lower.includes('act') || lower.includes('feed') || index === 2) return SVG_ICONS.activity;
  return SVG_ICONS.user;
}

export function buildLocalStitchHtml(params: {
  blueprint: ProductBlueprint;
  repos: RepoItem[];
  surface: SurfaceMode;
  presetId: DesignPresetId;
}): string {
  const { blueprint, repos, surface, presetId } = params;
  const preset = resolveEffectivePreset(presetId, repos);
  const t = preset.paletteTokens;
  const isLight = preset.themeMode === 'light';
  const radiusCard = preset.id === 'tactile' ? '16px' : '12px';
  const radiusBtn = preset.id === 'tactile' ? '9999px' : '8px';
  const primaryText = isLight ? '#FFFFFF' : '#09090B';

  const repoPayload = repos.map((r) => {
    const dossier = getOrBuildRepoDossier(r);
    return {
      slug: r.slug,
      stack: r.framework,
      layer: r.architectureLayer,
      description: r.description,
      readmeSummary: r.readmeSummary || '',
      routes: dossier.routes,
      schemas: dossier.schemas,
      envVars: dossier.envVars,
      modules: r.components
        .filter((c) => c.selected && !c.isPlaceholder)
        .map((c) => ({ name: c.name, kind: c.category, filePath: c.filePath })),
    };
  });

  const safeProduct = escapeHtml(blueprint.productName);
  const safeTagline = escapeHtml(blueprint.tagline);
  const safeHero = escapeHtml(blueprint.landing.heroHeadline);
  const safeSubHero = escapeHtml(blueprint.landing.heroSubheadline);
  const allRoutes = repoPayload.flatMap((r) => r.routes).slice(0, 6);
  const allEnvVars = Array.from(new Set(repoPayload.flatMap((r) => r.envVars))).slice(0, 6);
  const onboardingSteps =
    blueprint.onboarding?.steps && blueprint.onboarding.steps.length > 0
      ? blueprint.onboarding.steps
      : repos.slice(0, 3).map((r) => ({
          title: `Connect ${r.repo}`,
          description: r.description,
          repoSlug: r.slug,
        }));
  const onboardingRoles =
    blueprint.onboarding?.roles && blueprint.onboarding.roles.length > 0
      ? blueprint.onboarding.roles
      : ['Builder / Engineer', 'AI Agent Operator', 'Product Designer', 'Team Admin'];
  const workflowSteps =
    blueprint.pricing?.workflowSteps && blueprint.pricing.workflowSteps.length > 0
      ? blueprint.pricing.workflowSteps
      : repos.slice(0, 4).map((r, idx) => ({
          stage: `Stage ${idx + 1} · ${r.architectureLayer}`,
          repoSlug: r.slug,
          action: r.components.find((c) => c.selected && !c.isPlaceholder)?.name || r.framework,
        }));

  const sparklineSvg = (color: string) =>
    `<svg width="72" height="22" viewBox="0 0 72 22" fill="none" aria-hidden="true"><polyline points="2,18 14,13 26,16 38,8 50,11 62,4 70,6" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

  const liveArch =
    blueprint.liveProjectArchitecture ??
    buildLiveProjectArchitecture(blueprint.productName, repos);

  const surfaceBody =
    surface === 'landing'
      ? `
    <main class="landing-main">
      <section class="hero bento-grid" style="text-align:left;align-items:stretch;padding:26px 24px;">
        <div class="bento-wide" style="display:flex;flex-direction:column;justify-content:center;gap:14px;">
          <span class="pill mono" style="color:var(--primary);align-self:flex-start;">
            ${SVG_ICONS.sparkles}
            <span>${escapeHtml(blueprint.targetAudience)}</span>
          </span>
          <h1 style="margin:0;">${safeHero}</h1>
          <p style="margin:0;max-width:560px;">${safeSubHero}</p>
          <form id="waitlist-form" class="waitlist-form" style="justify-content:flex-start;">
            <input id="waitlist-email" class="input mono" type="email" required placeholder="engineer@company.dev" style="width:230px" />
            <button type="submit" class="btn btn-primary">
              <span id="waitlist-cta">${escapeHtml(blueprint.landing.primaryCta)}</span>
            </button>
            <button id="landing-demo-btn" type="button" class="btn btn-ghost">
              ${SVG_ICONS.play}
              <span>${escapeHtml(blueprint.landing.secondaryCta)}</span>
            </button>
          </form>
          <div id="waitlist-status" class="mono hidden" style="font-size:12px;color:var(--secondary)"></div>
        </div>

        <div class="bento-narrow stack-item" style="display:flex;flex-direction:column;justify-content:space-between;gap:10px;background:var(--bg);padding:14px;">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
            <span class="mono" style="font-size:11px;color:var(--secondary)">LIVE ARCHITECTURE TREE</span>
            <span class="badge-tag mono">${liveArch.fileTree.length} files</span>
          </div>
          <div style="display:flex;flex-direction:column;gap:5px;">
            ${liveArch.fileTree
              .slice(0, 5)
              .map(
                (fn) => `
            <div class="mono" style="font-size:10px;display:flex;justify-content:space-between;gap:6px;padding:4px 6px;border-radius:6px;background:var(--surface);border:1px solid var(--border);">
              <span style="color:var(--text);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(fn.path)}</span>
              <span style="color:var(--primary);flex-shrink:0;">${escapeHtml(fn.ownerRepo.split('/').pop() || fn.ownerRepo)}</span>
            </div>`
              )
              .join('')}
          </div>
          <div class="mono" style="font-size:10px;color:var(--muted);border-top:1px solid var(--border);padding-top:8px;">
            ${escapeHtml(liveArch.summary)}
          </div>
        </div>
      </section>

      <section class="bento-grid" id="architecture-interactive">
        <div class="card bento-wide">
          <div class="section-head" style="margin-bottom:10px;">
            <div>
              <h2 style="font-size:15px;">Interactive Product Sandbox</h2>
              <p style="font-size:12px;color:var(--muted);margin-top:2px;">Click any stitched repository layer to inspect live routes, schemas &amp; components</p>
            </div>
            <span class="badge-tag mono" style="color:var(--secondary)">${repos.length} modules wired</span>
          </div>
          <div id="landing-repo-tabs" class="toolbar-row" style="justify-content:flex-start;gap:6px;margin-bottom:12px;">
            ${repoPayload
              .map(
                (r, idx) => `
            <button type="button" data-landing-repo="${idx}" class="landing-repo-tab btn ${idx === 0 ? 'btn-primary' : 'btn-ghost'} mono" style="padding:5px 10px;font-size:11px;">
              ${escapeHtml(r.slug)}
            </button>`
              )
              .join('')}
          </div>
          <div id="landing-repo-detail" class="console-box mono" style="max-height:none;"></div>
        </div>

        <aside class="card bento-narrow" style="display:flex;flex-direction:column;justify-content:space-between;gap:12px;">
          <div>
            <span class="badge-tag mono" style="color:var(--primary)">Design System Contract</span>
            <h3 style="margin:10px 0 6px;font-size:14px;">${escapeHtml(preset.name)}</h3>
            <p style="font-size:12px;line-height:1.5;color:var(--muted)">${escapeHtml(preset.reference)} · ${escapeHtml(preset.typographyHint)}</p>
          </div>
          <div style="display:flex;flex-direction:column;gap:6px;">
            <div class="stack-item mono" style="font-size:11px;display:flex;justify-content:space-between;">
              <span style="color:var(--muted)">Motion</span>
              <span style="color:var(--secondary)">Spring · Staggered</span>
            </div>
            <div class="stack-item mono" style="font-size:11px;display:flex;justify-content:space-between;">
              <span style="color:var(--muted)">Grid</span>
              <span style="color:var(--text)">12-Col Bento</span>
            </div>
            <div class="stack-item mono" style="font-size:11px;display:flex;justify-content:space-between;">
              <span style="color:var(--muted)">Routes</span>
              <span style="color:var(--primary)">${allRoutes.length || 3} live</span>
            </div>
          </div>
        </aside>
      </section>

      <section id="capabilities-section">
        <div class="section-head">
          <h2>Synthesized Multi-Stack Capabilities</h2>
          <input id="landing-cap-filter" class="input mono" type="search" placeholder="Filter capabilities..." style="width:210px;padding:6px 10px;" />
        </div>
        <div id="landing-cap-grid" class="grid-2">
          ${blueprint.landing.features
            .map(
              (f, idx) => `
          <article class="card landing-cap-card" data-cap-text="${escapeHtml(`${f.title} ${f.description} ${f.sourceRepo}`.toLowerCase())}">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;">
              <span class="mono" style="font-size:11px;color:var(--secondary)">${escapeHtml(f.sourceRepo)}</span>
              <span class="badge-tag mono">Module #${idx + 1}</span>
            </div>
            <h3 style="margin:0 0 6px;font-size:15px;">${escapeHtml(f.title)}</h3>
            <p style="margin:0;font-size:12px;line-height:1.5;color:var(--muted)">${escapeHtml(f.description)}</p>
          </article>`
            )
            .join('')}
        </div>
      </section>

      <section id="pricing-section">
        <div class="section-head">
          <h2>Plans &amp; Deployment Tiers</h2>
          <button id="landing-billing-toggle" type="button" class="btn btn-ghost mono" style="padding:5px 10px;font-size:11px;">Billing: Monthly</button>
        </div>
        <div class="grid-3">
          ${blueprint.landing.pricingTiers
            .map(
              (tier, idx) => `
          <button type="button" data-tier="${escapeHtml(tier.name)}" class="card tier-btn" style="border-color:${idx === 1 ? 'var(--primary)' : 'var(--border)'}">
            <span class="mono" style="font-size:11px;color:var(--muted)">${escapeHtml(tier.name)}</span>
            <span class="tier-price" data-base-price="${escapeHtml(tier.price)}">${escapeHtml(tier.price)}</span>
            <span style="font-size:12px;color:var(--muted);font-weight:400">${escapeHtml(tier.summary)}</span>
          </button>`
            )
            .join('')}
        </div>
      </section>
    </main>`
      : surface === 'mobile'
        ? `
    <main class="mobile-stage">
      <div class="phone-frame">
        <div class="phone-notch mono">
          <span>9:41</span>
          <span class="notch-bar"></span>
          <span style="color:var(--secondary)">LIVE</span>
        </div>

        <div class="phone-body">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
            <div style="min-width:0">
              <div id="mobile-tab-title" class="mono" style="font-size:11px;color:var(--secondary);text-transform:uppercase">${escapeHtml(blueprint.mobile.tabs[0] || 'Home')}</div>
              <div style="font-size:15px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(blueprint.mobile.greeting)}</div>
            </div>
            <span class="brand-icon mono" style="border-radius:9999px">${safeProduct.charAt(0).toUpperCase()}</span>
          </div>

          <div id="mobile-toast" class="phone-card mono hidden" style="padding:8px 10px;border-color:var(--secondary);color:var(--secondary);font-size:11px"></div>

          <!-- Tab 0: Home -->
          <div class="mobile-panel" data-mobile-panel="0" style="display:flex;flex-direction:column;gap:10px;">
            <div style="display:flex;flex-wrap:wrap;gap:6px;">
              ${blueprint.mobile.quickActions
                .map(
                  (act) => `
              <button type="button" data-action="${escapeHtml(act)}" class="mobile-action-btn btn btn-ghost mono" style="padding:5px 10px;border-radius:9999px;font-size:11px">
                ${escapeHtml(act)}
              </button>`
                )
                .join('')}
            </div>
            <div style="display:flex;flex-direction:column;gap:8px;">
              ${blueprint.mobile.cards
                .map(
                  (card) => `
              <div class="phone-card">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
                  <strong style="font-size:12px;color:var(--text)">${escapeHtml(card.title)}</strong>
                  <span class="badge-tag mono" style="color:var(--primary)">${escapeHtml(card.badge)}</span>
                </div>
                <p style="margin:0;font-size:11px;line-height:1.45;color:var(--muted)">${escapeHtml(card.subtitle)}</p>
                <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-top:4px;">
                  <span class="mono" style="font-size:10px;color:var(--muted)">${escapeHtml(card.repoSlug)}</span>
                  <button type="button" data-action="Open ${escapeHtml(card.title)}" class="mobile-action-btn btn btn-ghost mono" style="padding:3px 8px;font-size:10px;">Open →</button>
                </div>
              </div>`
                )
                .join('')}
            </div>
          </div>

          <!-- Tab 1: Workspace -->
          <div class="mobile-panel hidden" data-mobile-panel="1" style="display:flex;flex-direction:column;gap:8px;">
            <input id="mobile-mod-search" class="input mono" type="search" placeholder="Search stitched modules..." style="width:100%;" />
            <div id="mobile-mod-list" style="display:flex;flex-direction:column;gap:8px;">
              ${repoPayload
                .map(
                  (r) => `
              <div class="phone-card">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
                  <strong class="mono" style="font-size:11px;color:var(--text)">${escapeHtml(r.slug)}</strong>
                  <span class="mono" style="font-size:10px;color:var(--secondary)">${escapeHtml(r.stack)}</span>
                </div>
                <div class="mono" style="font-size:10px;color:var(--muted)">${escapeHtml(r.layer)} · ${r.modules.length || 1} active</div>
                <button type="button" data-action="Run ${escapeHtml(r.slug)}" class="mobile-action-btn btn btn-primary mono" style="padding:5px 8px;font-size:10px;margin-top:4px;">Trigger Module</button>
              </div>`
                )
                .join('')}
            </div>
          </div>

          <!-- Tab 2: Activity -->
          <div class="mobile-panel hidden" data-mobile-panel="2" style="display:flex;flex-direction:column;gap:8px;">
            <div class="phone-card">
              <div style="display:flex;align-items:center;justify-content:space-between;">
                <span class="mono" style="font-size:11px;color:var(--secondary)">Live Telemetry Pulse</span>
                ${sparklineSvg(t.secondary)}
              </div>
              <p style="font-size:11px;color:var(--muted);margin-top:4px;">All ${repos.length} repositories synced at 38ms HMR latency.</p>
            </div>
            ${(allRoutes.length > 0 ? allRoutes : ['/api/health', '/workspace', '/stitch/run'])
              .map(
                (rt) => `
            <div class="phone-card mono" style="font-size:11px;">
              <div style="display:flex;justify-content:space-between;">
                <span style="color:var(--text)">200 OK · ${escapeHtml(rt)}</span>
                <span style="color:var(--secondary)">24ms</span>
              </div>
            </div>`
              )
              .join('')}
          </div>

          <!-- Tab 3: Profile -->
          <div class="mobile-panel hidden" data-mobile-panel="3" style="display:flex;flex-direction:column;gap:8px;">
            <div class="phone-card">
              <strong style="font-size:13px;">${safeProduct} Workspace</strong>
              <p style="font-size:11px;color:var(--muted);margin-top:2px;">${escapeHtml(blueprint.targetAudience)}</p>
              <div class="mono" style="font-size:10px;color:var(--primary);margin-top:6px;">${repos.length} connected repos · Browser Runtime Ready</div>
            </div>
            <button type="button" data-action="Export Mobile Bundle" class="mobile-action-btn btn btn-primary mono" style="width:100%;">Sync Cloud Session</button>
          </div>
        </div>

        <nav class="phone-tabs" aria-label="Mobile bottom navigation">
          ${blueprint.mobile.tabs
            .slice(0, 4)
            .map(
              (tab, idx) => `
          <button type="button" data-mobile-tab="${escapeHtml(tab)}" data-mobile-idx="${idx}" class="mobile-tab-btn mono ${idx === 0 ? 'active' : ''}">
            ${getMobileTabIcon(tab, idx)}
            <span>${escapeHtml(tab)}</span>
          </button>`
            )
            .join('')}
        </nav>
      </div>
    </main>`
        : surface === 'onboarding'
          ? `
    <main class="landing-main" style="max-width:760px;">
      <section class="hero" style="padding:26px 24px;text-align:left;align-items:stretch;">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;">
          <span class="pill mono" style="color:var(--secondary)">Guided Workspace Setup</span>
          <span id="onboard-progress-label" class="mono" style="font-size:11px;color:var(--muted)">Step 1 of 3</span>
        </div>
        <h1 style="font-size:clamp(22px,3vw,30px);margin-top:4px;">${escapeHtml(
          blueprint.onboarding?.welcomeHeadline || `Provision ${blueprint.productName} in 3 steps`
        )}</h1>
        <p style="max-width:none;">Configure authentication, verify connected repositories (${repos.length}), and launch your live ${safeProduct} workspace.</p>

        <div class="grid-3" style="margin-top:8px;">
          ${['1. Role & Auth', '2. Connect Stack', '3. Launch Ready']
            .map(
              (lbl, idx) => `
          <button type="button" data-onboard-step="${idx}" class="onboard-step-btn btn ${idx === 0 ? 'btn-primary' : 'btn-ghost'} mono" style="justify-content:flex-start;">
            ${lbl}
          </button>`
            )
            .join('')}
        </div>

        <div id="onboard-step-0" class="onboard-panel card" style="margin-top:8px;display:flex;flex-direction:column;gap:12px;">
          <strong style="font-size:13px;">Choose your primary workspace role</strong>
          <div style="display:flex;flex-wrap:wrap;gap:8px;">
            ${onboardingRoles
              .map(
                (role, idx) => `
            <button type="button" class="onboard-role-btn btn ${idx === 0 ? 'btn-secondary' : 'btn-ghost'}" data-role="${escapeHtml(role)}">
              ${escapeHtml(role)}
            </button>`
              )
              .join('')}
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:8px;">
            <input id="onboard-org-input" class="input" type="text" value="${safeProduct} Team" style="flex:1;min-width:200px;" aria-label="Workspace Name" />
            <button type="button" data-goto-step="1" class="onboard-next-btn btn btn-primary">Continue to Stack →</button>
          </div>
        </div>

        <div id="onboard-step-1" class="onboard-panel card hidden" style="margin-top:8px;display:flex;flex-direction:column;gap:10px;">
          <strong style="font-size:13px;">Verify Stitched Repository Integrations</strong>
          ${onboardingSteps
            .map(
              (st, idx) => `
          <label class="stack-item" style="display:flex;align-items:flex-start;justify-content:space-between;gap:10px;cursor:pointer;">
            <div>
              <div style="font-size:12px;font-weight:600;">${idx + 1}. ${escapeHtml(st.title)}</div>
              <div class="mono" style="font-size:10px;color:var(--secondary);margin-top:2px;">${escapeHtml(st.repoSlug)}</div>
              <div style="font-size:11px;color:var(--muted);margin-top:2px;">${escapeHtml(st.description)}</div>
            </div>
            <input type="checkbox" checked style="width:16px;height:16px;margin-top:2px;" />
          </label>`
            )
            .join('')}
          <div style="display:flex;justify-content:space-between;gap:8px;margin-top:4px;">
            <button type="button" data-goto-step="0" class="onboard-next-btn btn btn-ghost">← Back</button>
            <button type="button" data-goto-step="2" class="onboard-next-btn btn btn-primary">Provision Environment →</button>
          </div>
        </div>

        <div id="onboard-step-2" class="onboard-panel card hidden" style="margin-top:8px;display:flex;flex-direction:column;gap:10px;">
          <strong style="font-size:13px;color:var(--secondary)">✓ Environment Ready for Launch</strong>
          <div class="console-box mono">
            <div>✓ Authenticated role: <span id="onboard-selected-role">${escapeHtml(onboardingRoles[0])}</span></div>
            <div>✓ Mounted ${repos.length} repositories (${repos.map((r) => escapeHtml(r.framework)).join(', ')})</div>
            <div>✓ Required env keys detected: ${allEnvVars.length > 0 ? allEnvVars.map(escapeHtml).join(', ') : 'ZERO_CONFIG_BROWSER_MODE'}</div>
          </div>
          <div style="display:flex;justify-content:space-between;gap:8px;">
            <button type="button" data-goto-step="1" class="onboard-next-btn btn btn-ghost">← Back</button>
            <button id="onboard-finish-btn" type="button" class="btn btn-primary">Finish &amp; Open Workspace ✓</button>
          </div>
          <div id="onboard-done-msg" class="mono hidden" style="font-size:11px;color:var(--secondary)"></div>
        </div>
      </section>
    </main>`
          : surface === 'pricing'
            ? `
    <main class="landing-main">
      <section class="hero" style="padding:28px 24px;">
        <span class="pill mono" style="color:var(--primary)">Pricing &amp; Stitched Workflow Studio</span>
        <h1 style="font-size:clamp(22px,3vw,32px);">${escapeHtml(
          blueprint.pricing?.billingHeadline || `Scale ${blueprint.productName} across your team`
        )}</h1>
        <p>${safeTagline}</p>
        <div style="display:flex;align-items:center;gap:8px;margin-top:4px;">
          <button id="pricing-monthly-btn" type="button" class="btn btn-primary mono">Monthly</button>
          <button id="pricing-annual-btn" type="button" class="btn btn-ghost mono">Annual (Save 20%)</button>
        </div>
      </section>

      <section class="grid-3">
        ${blueprint.landing.pricingTiers
          .map(
            (tier, idx) => `
        <button type="button" data-tier="${escapeHtml(tier.name)}" class="card tier-btn" style="border-color:${idx === 1 ? 'var(--primary)' : 'var(--border)'}">
          <span class="mono" style="font-size:11px;color:var(--secondary)">${escapeHtml(tier.name)}</span>
          <span class="tier-price" data-base-price="${escapeHtml(tier.price)}">${escapeHtml(tier.price)}</span>
          <span style="font-size:12px;color:var(--muted);font-weight:400">${escapeHtml(tier.summary)}</span>
          <span class="mono" style="font-size:11px;color:var(--primary);margin-top:8px;">Select ${escapeHtml(tier.name)} →</span>
        </button>`
          )
          .join('')}
      </section>

      <section class="card" style="display:flex;flex-direction:column;gap:12px;">
        <div class="section-head" style="margin-bottom:0;">
          <div>
            <h2 style="font-size:15px;">Interactive Workflow Pipeline &amp; Usage Estimator</h2>
            <p style="font-size:12px;color:var(--muted);margin-top:2px;">Toggle stitched workflow stages and adjust team seats to estimate monthly throughput</p>
          </div>
          <span id="workflow-estimate-badge" class="pill mono">5 seats · 125k runs/mo</span>
        </div>
        <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;">
          <label class="mono" style="font-size:11px;color:var(--muted);">Team Seats:</label>
          <input id="workflow-seats-range" type="range" min="1" max="50" value="5" style="flex:1;min-width:180px;padding:0;" />
        </div>
        <div class="grid-2">
          ${workflowSteps
            .map(
              (wf) => `
          <label class="stack-item" style="display:flex;align-items:center;justify-content:space-between;gap:10px;cursor:pointer;">
            <div style="min-width:0;">
              <div class="mono" style="font-size:10px;color:var(--secondary)">${escapeHtml(wf.stage)}</div>
              <div style="font-size:12px;font-weight:600;margin-top:2px;">${escapeHtml(wf.action)}</div>
              <div class="mono" style="font-size:10px;color:var(--muted)">${escapeHtml(wf.repoSlug)}</div>
            </div>
            <input type="checkbox" checked class="workflow-stage-toggle" style="width:16px;height:16px;" />
          </label>`
            )
            .join('')}
        </div>
        <div id="pricing-selected-status" class="mono" style="font-size:11px;color:var(--secondary)"></div>
      </section>
    </main>`
            : `
    <div class="dash-layout">
      <aside class="dash-sidebar">
        <div class="nav-list">
          ${['Overview', 'Modules & APIs', 'Telemetry & Runs', 'Settings / Env']
            .map(
              (nav, idx) => `
          <button type="button" data-nav="${escapeHtml(nav)}" data-dash-panel-idx="${idx}" class="dash-nav-btn ${idx === 0 ? 'active' : ''}">
            <span>${escapeHtml(nav)}</span>
            ${SVG_ICONS.chevronRight}
          </button>`
            )
            .join('')}
        </div>

        <div class="stack-list">
          <div class="mono" style="font-size:10px;text-transform:uppercase;letter-spacing:0.06em;color:var(--muted);padding:0 4px;">
            Architecture Stack
          </div>
          ${repos
            .map(
              (r) => `
          <div class="stack-item">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
              <span class="mono" style="font-size:11px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escapeHtml(r.slug)}</span>
              <span class="mono" style="font-size:10px;color:var(--secondary);flex-shrink:0">${escapeHtml(r.framework)}</span>
            </div>
            <div class="mono" style="font-size:10px;color:var(--muted);margin-top:2px">${escapeHtml(r.architectureLayer)}</div>
          </div>`
            )
            .join('')}
        </div>
      </aside>

      <main class="dash-main">
        <section class="grid-3">
          ${blueprint.dashboard.kpis
            .map(
              (kpi, idx) => `
          <div class="card kpi-card">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
              <span class="mono" style="font-size:11px;color:var(--muted)">${escapeHtml(kpi.label)}</span>
              ${sparklineSvg(idx % 2 === 0 ? t.primary : t.secondary)}
            </div>
            <span class="kpi-val">${escapeHtml(kpi.value)}</span>
            <span class="mono" style="font-size:11px;color:var(--secondary)">${escapeHtml(kpi.delta)}</span>
          </div>`
            )
            .join('')}
        </section>

        <!-- Panel 0: Overview -->
        <div class="dash-panel" data-dash-panel="0" style="display:flex;flex-direction:column;gap:14px;">
          <section class="toolbar-row">
            <input id="module-search" class="input mono" type="search" placeholder="Filter stitched modules, APIs, or agents..." style="flex:1;min-width:200px" />
            <div style="display:flex;flex-wrap:wrap;gap:5px;">
              ${['All', ...Array.from(new Set(repos.map((r) => r.architectureLayer)))]
                .map(
                  (layer, idx) => `
              <button type="button" data-layer-filter="${escapeHtml(layer)}" class="dash-layer-pill btn ${idx === 0 ? 'btn-primary' : 'btn-ghost'} mono" style="padding:4px 9px;font-size:10px;">
                ${escapeHtml(layer)}
              </button>`
                )
                .join('')}
            </div>
            <span id="active-section-label" class="mono" style="font-size:11px;color:var(--muted)">
              View: Overview
            </span>
          </section>

          <section id="modules-grid" class="grid-2"></section>

          <section id="dash-inspector-drawer" class="card hidden" style="border-color:var(--secondary);display:flex;flex-direction:column;gap:8px;">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
              <strong id="inspector-drawer-title" class="mono" style="font-size:12px;color:var(--secondary)">Module Wiring Inspector</strong>
              <button id="close-inspector-drawer" type="button" class="btn btn-ghost mono" style="padding:3px 8px;font-size:10px;">Close</button>
            </div>
            <div id="inspector-drawer-body" class="mono" style="font-size:11px;color:var(--muted);line-height:1.6;"></div>
          </section>

          <section class="card" style="display:flex;flex-direction:column;gap:10px;">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
              <span style="display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:600;color:var(--text)">
                <span style="color:var(--primary);display:inline-flex">${SVG_ICONS.terminal}</span>
                <span>Interactive Runtime Bridge</span>
              </span>
              <span class="mono" style="font-size:11px;color:var(--muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:280px">${safeTagline}</span>
            </div>
            <div id="bridge-log" class="console-box mono">
              <div>✓ ${safeProduct} initialized with ${repos.length} polyglot repositories.</div>
            </div>
            <form id="bridge-form" class="bridge-form">
              <input id="bridge-input" class="input mono" type="text" placeholder="Run a prompt, API probe, or agent command..." />
              <button type="submit" class="btn btn-secondary">Execute</button>
            </form>
          </section>
        </div>

        <!-- Panel 1: Project Tree & Wiring -->
        <div class="dash-panel hidden" data-dash-panel="1" style="display:flex;flex-direction:column;gap:12px;">
          <div class="card">
            <div class="section-head">
              <h2>Repo-to-Role Architecture &amp; Wiring Flows</h2>
              <span class="badge-tag mono">${liveArch.wiringFlows.length} wired layers</span>
            </div>
            <div style="display:flex;flex-direction:column;gap:8px;">
              ${liveArch.wiringFlows
                .map(
                  (wf) => `
              <div class="stack-item" style="display:flex;flex-direction:column;gap:4px;">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
                  <strong class="mono" style="font-size:11px;color:var(--text)">${escapeHtml(wf.sourceRepo)}</strong>
                  <span class="badge-tag mono" style="color:var(--secondary)">${escapeHtml(wf.targetLayer)}</span>
                </div>
                <div style="font-size:12px;color:var(--text)">${escapeHtml(wf.ownership)}</div>
                <div class="mono" style="font-size:10px;color:var(--muted)">Flow: ${escapeHtml(wf.dataFlow)}</div>
              </div>`
                )
                .join('')}
            </div>
          </div>

          <div class="card">
            <div class="section-head">
              <h2>Generated Project File Tree</h2>
              <span class="badge-tag mono">${liveArch.fileTree.length} files</span>
            </div>
            <div style="display:flex;flex-direction:column;gap:6px;">
              ${liveArch.fileTree
                .map(
                  (ft) => `
              <div class="stack-item mono" style="display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:11px;">
                <span style="color:var(--secondary)">${escapeHtml(ft.path)}</span>
                <span style="color:var(--muted);font-size:10px;">${escapeHtml(ft.ownerRepo)}</span>
              </div>`
                )
                .join('')}
            </div>
          </div>
        </div>

        <!-- Panel 2: API & Telemetry -->
        <div class="dash-panel hidden" data-dash-panel="2" style="display:flex;flex-direction:column;gap:12px;">
          <div class="card">
            <div class="section-head">
              <h2>Detected Routes &amp; API Surface</h2>
              <span class="badge-tag mono">${allRoutes.length || 3} endpoints</span>
            </div>
            <table>
              <thead>
                <tr>
                  <th>Endpoint / Route</th>
                  <th>Source Stack</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                ${(allRoutes.length > 0 ? allRoutes : ['/api/stitch', '/api/agents/run', '/workspace'])
                  .map(
                    (rt, idx) => `
                <tr>
                  <td class="mono" style="color:var(--secondary)">${escapeHtml(rt)}</td>
                  <td class="mono">${escapeHtml(repoPayload[idx % Math.max(1, repoPayload.length)]?.slug || 'workspace')}</td>
                  <td class="mono">200 READY</td>
                  <td><button type="button" data-probe-route="${escapeHtml(rt)}" class="probe-route-btn btn btn-ghost mono" style="padding:4px 8px;font-size:11px;">Probe</button></td>
                </tr>`
                  )
                  .join('')}
              </tbody>
            </table>
            <div id="probe-output" class="mono hidden" style="margin-top:10px;font-size:11px;color:var(--secondary)"></div>
          </div>

          <div class="card">
            <div class="section-head">
              <h2>Swarm &amp; Module Execution Telemetry</h2>
              ${sparklineSvg(t.primary)}
            </div>
            <div class="console-box mono" style="max-height:180px;">
              <div>[Scout] Indexed ${repos.length} repositories across ${Array.from(new Set(repos.map((r) => r.architectureLayer))).join(', ')}</div>
              <div>[Architect] Built live project tree (${liveArch.fileTree.length} files, ${liveArch.dependencies.length} deps)</div>
              <div>[Inventor] Synthesized ${safeProduct} multi-screen product blueprint</div>
              <div>[Runtime] Ready for browser interactive execution</div>
            </div>
          </div>
        </div>

        <!-- Panel 3: Env & Ship -->
        <div class="dash-panel hidden" data-dash-panel="3" style="display:flex;flex-direction:column;gap:12px;">
          <div class="card">
            <div class="section-head">
              <h2>Environment &amp; Dependencies Checklist</h2>
              <span class="badge-tag mono">${liveArch.envChecklist.length} env keys</span>
            </div>
            <div style="display:flex;flex-direction:column;gap:8px;margin-bottom:12px;">
              ${liveArch.envChecklist
                .map(
                  (ev) => `
              <div class="stack-item" style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
                <div>
                  <div class="mono" style="font-size:11px;color:var(--text)">${escapeHtml(ev.key)}</div>
                  <div style="font-size:10px;color:var(--muted)">${escapeHtml(ev.description)}</div>
                </div>
                <span class="badge-tag mono" style="color:${ev.required ? 'var(--primary)' : 'var(--secondary)'}">${ev.required ? 'REQUIRED' : 'OPTIONAL'}</span>
              </div>`
                )
                .join('')}
            </div>
            <div style="display:flex;flex-wrap:wrap;gap:6px;">
              ${liveArch.dependencies
                .map((dep) => `<span class="badge-tag mono">${escapeHtml(dep)}</span>`)
                .join('')}
            </div>
          </div>

          <div class="card">
            <div class="section-head">
              <h2>Shipping Commands</h2>
              <span class="badge-tag mono">Ready to Deploy</span>
            </div>
            <div style="display:flex;flex-direction:column;gap:6px;">
              ${liveArch.shippingSteps
                .map(
                  (step) => `
              <div class="stack-item mono" style="display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:11px;">
                <span style="color:var(--muted)">${escapeHtml(step.title)}</span>
                <code style="color:var(--secondary)">${escapeHtml(step.commandOrAction)}</code>
              </div>`
                )
                .join('')}
            </div>
          </div>
        </div>
      </main>
    </div>`;

  const rawHtml = `<!DOCTYPE html>
<html lang="en" class="${isLight ? '' : 'dark'}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeProduct}</title>
  <style>
    :root {
      --bg: ${t.background};
      --surface: ${t.surface};
      --surface-muted: ${t.surfaceMuted};
      --text: ${t.text};
      --muted: ${t.mutedText};
      --border: ${t.border};
      --primary: ${t.primary};
      --secondary: ${t.secondary};
      --on-primary: ${primaryText};
      --r-card: ${radiusCard};
      --r-btn: ${radiusBtn};
    }
    .shell { min-height: 100vh; display: flex; flex-direction: column; background: var(--bg); color: var(--text); }
    .topbar {
      position: sticky; top: 0; z-index: 20;
      display: flex; align-items: center; justify-content: space-between; gap: 12px;
      padding: 10px 18px; background: var(--surface-muted); border-bottom: 1px solid var(--border);
    }
    .brand { display: flex; align-items: center; gap: 10px; min-width: 0; }
    .brand-icon {
      width: 28px; height: 28px; border-radius: var(--r-btn);
      background: var(--primary); color: var(--on-primary);
      display: inline-flex; align-items: center; justify-content: center;
      font-weight: 700; font-size: 13px; flex-shrink: 0;
    }
    .brand-title { font-size: 14px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .brand-sub { font-size: 11px; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .topbar-actions { display: flex; align-items: center; gap: 8px; flex-shrink: 0; }
    .pill {
      display: inline-flex; align-items: center; gap: 6px;
      padding: 4px 10px; border-radius: 9999px;
      background: var(--surface); border: 1px solid var(--border);
      color: var(--secondary); font-size: 11px;
    }
    .dot { width: 6px; height: 6px; border-radius: 9999px; background: var(--secondary); display: inline-block; }
    .btn {
      display: inline-flex; align-items: center; justify-content: center; gap: 6px;
      padding: 7px 13px; border-radius: var(--r-btn); border: 1px solid transparent;
      font-size: 12px; font-weight: 600; cursor: pointer;
    }
    .btn-primary { background: var(--primary); color: var(--on-primary); border-color: var(--primary); }
    .btn-secondary { background: var(--secondary); color: var(--on-primary); border-color: var(--secondary); }
    .btn-ghost { background: var(--surface); color: var(--text); border-color: var(--border); }
    .btn-ghost:hover { border-color: var(--primary); }
    .input {
      background: var(--bg); color: var(--text); border: 1px solid var(--border);
      border-radius: var(--r-btn); padding: 8px 12px; font-size: 12px; outline: none;
    }
    .input:focus { border-color: var(--primary); }
    .card {
      background: var(--surface); border: 1px solid var(--border);
      border-radius: var(--r-card); padding: 16px;
      transition: transform 240ms cubic-bezier(0.22, 1, 0.36, 1), border-color 200ms ease-out;
    }
    .card:hover { transform: translateY(-2px); }
    .bento-grid { display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); gap: 14px; }
    .bento-wide { grid-column: span 8; }
    .bento-narrow { grid-column: span 4; }
    @media (max-width: 760px) { .bento-wide, .bento-narrow { grid-column: span 12; } }

    /* Landing Surface */
    .landing-main { max-width: 980px; width: 100%; margin: 0 auto; padding: 24px 18px 40px; display: flex; flex-direction: column; gap: 24px; }
    .hero {
      background: var(--surface); border: 1px solid var(--border); border-radius: var(--r-card);
      padding: 36px 24px; text-align: center; display: flex; flex-direction: column; align-items: center; gap: 14px;
      box-shadow: 0 18px 50px rgba(0, 0, 0, ${isLight ? '0.06' : '0.35'});
    }
    .hero h1 { font-size: clamp(24px, 3.5vw, 36px); line-height: 1.15; max-width: 720px; }
    .hero p { font-size: 14px; line-height: 1.55; color: var(--muted); max-width: 600px; }
    .waitlist-form { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; margin-top: 4px; }
    .grid-2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 14px; }
    .grid-3 { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 12px; }
    .section-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 12px; flex-wrap: wrap; }
    .section-head h2 { font-size: 16px; font-weight: 600; }
    .badge-tag {
      display: inline-block; padding: 2px 8px; border-radius: 6px;
      background: var(--surface-muted); border: 1px solid var(--border);
      color: var(--muted); font-size: 11px;
    }
    .tier-btn { text-align: left; cursor: pointer; width: 100%; display: flex; flex-direction: column; gap: 4px; }
    .tier-price { font-size: 24px; font-weight: 700; margin: 4px 0; color: var(--text); }

    /* Dashboard Surface */
    .dash-layout { flex: 1; display: grid; grid-template-columns: 230px 1fr; min-height: 0; }
    @media (max-width: 760px) { .dash-layout { grid-template-columns: 1fr; } }
    .dash-sidebar {
      background: var(--surface-muted); border-right: 1px solid var(--border);
      padding: 14px; display: flex; flex-direction: column; gap: 16px;
    }
    .nav-list { display: flex; flex-direction: column; gap: 4px; }
    .dash-nav-btn {
      width: 100%; display: flex; align-items: center; justify-content: space-between;
      padding: 8px 10px; border-radius: var(--r-btn); border: 1px solid transparent;
      background: transparent; color: var(--muted); font-size: 12px; font-weight: 500; cursor: pointer;
    }
    .dash-nav-btn.active { background: var(--surface); border-color: var(--border); color: var(--text); }
    .stack-list { border-top: 1px solid var(--border); padding-top: 12px; display: flex; flex-direction: column; gap: 8px; }
    .stack-item { background: var(--surface); border: 1px solid var(--border); border-radius: var(--r-btn); padding: 9px 10px; }
    .dash-main { padding: 18px; display: flex; flex-direction: column; gap: 16px; overflow-y: auto; }
    .kpi-card { display: flex; flex-direction: column; gap: 4px; }
    .kpi-val { font-size: 22px; font-weight: 700; letter-spacing: -0.02em; color: var(--text); }
    .toolbar-row { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; }
    .mod-pills { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; }
    .mod-pill {
      display: inline-flex; align-items: center; gap: 5px;
      padding: 4px 8px; border-radius: 6px; border: 1px solid var(--border);
      background: var(--surface-muted); color: var(--text); font-size: 11px; cursor: pointer;
    }
    .mod-pill:hover { border-color: var(--secondary); }
    .console-box {
      background: var(--bg); border: 1px solid var(--border); border-radius: var(--r-btn);
      padding: 10px 12px; font-size: 11px; color: var(--muted);
      max-height: 140px; overflow-y: auto; display: flex; flex-direction: column; gap: 4px;
    }
    .bridge-form { display: flex; gap: 8px; }
    .bridge-form .input { flex: 1; min-width: 0; }

    /* Mobile Surface */
    .mobile-stage {
      flex: 1; display: flex; align-items: center; justify-content: center; padding: 20px;
      background: radial-gradient(circle at top, rgba(139, 92, 246, 0.14), transparent 55%), var(--bg);
    }
    .phone-frame {
      width: 100%; max-width: 356px; min-height: 560px;
      background: var(--surface-muted); border: 3px solid var(--border); border-radius: 30px;
      overflow: hidden; display: flex; flex-direction: column;
      box-shadow: 0 24px 64px rgba(0, 0, 0, ${isLight ? '0.14' : '0.68'});
    }
    .phone-notch {
      height: 28px; background: var(--bg); padding: 0 18px;
      display: flex; align-items: center; justify-content: space-between; font-size: 10px;
      border-bottom: 1px solid var(--border);
    }
    .notch-bar { width: 58px; height: 5px; border-radius: 9999px; background: var(--border); }
    .phone-body { flex: 1; padding: 14px; display: flex; flex-direction: column; gap: 12px; overflow-y: auto; }
    .phone-card {
      background: var(--surface); border: 1px solid var(--border); border-radius: 14px;
      padding: 12px; display: flex; flex-direction: column; gap: 6px;
    }
    .phone-tabs {
      height: 56px; background: var(--bg); border-top: 1px solid var(--border);
      display: grid; grid-template-columns: repeat(4, 1fr); align-items: center; padding: 4px 6px; gap: 4px;
    }
    .mobile-tab-btn {
      background: transparent; border: 1px solid transparent; border-radius: 10px;
      padding: 6px 4px; cursor: pointer; display: flex; flex-direction: column;
      align-items: center; justify-content: center; gap: 3px; font-size: 10px; color: var(--muted);
    }
    .mobile-tab-btn.active {
      background: var(--surface); border-color: var(--border); color: var(--secondary); font-weight: 600;
    }
  </style>
</head>
<body>
  <div class="shell">
    <header class="topbar">
      <div class="brand">
        <span class="brand-icon mono">${safeProduct.charAt(0).toUpperCase()}</span>
        <div style="min-width:0">
          <div class="brand-title">${safeProduct}</div>
          <div class="brand-sub mono">${escapeHtml(preset.name)} · ${repos.length} repos stitched</div>
        </div>
      </div>

      <nav aria-label="App routes" style="display:flex;align-items:center;gap:4px;flex-wrap:wrap;background:transparent;">
        ${(
          [
            { key: 'landing', label: 'Overview' },
            { key: 'dashboard', label: 'Workspace' },
            { key: 'onboarding', label: 'Setup' },
            { key: 'pricing', label: 'Pricing' },
            { key: 'mobile', label: 'Mobile' },
          ] as const
        )
          .map(
            (route) => `
        <button type="button" data-route-surface="${route.key}" class="top-route-btn btn ${
              surface === route.key ? 'btn-primary' : 'btn-ghost'
            } mono" style="padding:4px 9px;font-size:11px;">
          ${route.label}
        </button>`
          )
          .join('')}
      </nav>

      <div class="topbar-actions">
        <span class="pill mono">
          <span class="dot"></span>
          <span>${escapeHtml(surface.toUpperCase())}</span>
        </span>
        <button id="open-runner-btn" type="button" class="btn btn-primary">
          ${SVG_ICONS.play}
          <span>${escapeHtml(blueprint.dashboard.primaryActionLabel)}</span>
        </button>
      </div>
    </header>

    ${surfaceBody}
  </div>

  <script>
    const REPOS = ${JSON.stringify(repoPayload)};
    const TOKENS = ${JSON.stringify(t)};
    const WIRING_FLOWS = ${JSON.stringify(liveArch.wiringFlows)};
    let activeLayerFilter = 'All';

    function renderModules(query = '') {
      const grid = document.getElementById('modules-grid');
      if (!grid) return;
      const q = query.trim().toLowerCase();
      const filtered = REPOS.filter((r) => {
        const layerMatch = activeLayerFilter === 'All' || r.layer === activeLayerFilter;
        const textMatch =
          !q ||
          r.slug.toLowerCase().includes(q) ||
          r.stack.toLowerCase().includes(q) ||
          r.layer.toLowerCase().includes(q) ||
          r.modules.some((m) => m.name.toLowerCase().includes(q));
        return layerMatch && textMatch;
      });

      grid.innerHTML = filtered.map((repo, idx) => {
        const pills = repo.modules.slice(0, 4).map((m) =>
          '<button type="button" data-run-mod="' + repo.slug + '::' + m.name + '" class="mod-pill mono">' +
            '<span style="color:' + TOKENS.secondary + '">[' + m.kind.toUpperCase() + ']</span> ' + m.name +
          '</button>'
        ).join('');

        return '<article class="card">' +
          '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;">' +
            '<span class="mono" style="font-size:12px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + repo.slug + '</span>' +
            '<span class="badge-tag mono" style="color:' + TOKENS.primary + '">' + repo.stack + ' · ' + repo.layer + '</span>' +
          '</div>' +
          '<p style="margin:0;font-size:12px;line-height:1.5;color:' + TOKENS.mutedText + '">' + (repo.description || 'Connected repository module') + '</p>' +
          '<div class="mod-pills">' + (pills || '<span class="mono" style="font-size:11px;color:' + TOKENS.mutedText + '">Core repository linked</span>') + '</div>' +
          '<div style="display:flex;justify-content:flex-end;margin-top:10px;padding-top:8px;border-top:1px solid ' + TOKENS.border + ';">' +
            '<button type="button" data-inspect-repo="' + repo.slug + '" class="inspect-mod-btn btn btn-ghost mono" style="padding:4px 9px;font-size:10px;">Inspect Wiring #' + (idx + 1) + ' →</button>' +
          '</div>' +
        '</article>';
      }).join('');

      document.querySelectorAll('.mod-pill').forEach((btn) => {
        btn.addEventListener('click', () => {
          const log = document.getElementById('bridge-log');
          if (log) {
            const line = document.createElement('div');
            line.style.color = TOKENS.secondary;
            line.textContent = '▶ Executed ' + btn.getAttribute('data-run-mod') + ' (200 OK · 24ms)';
            log.appendChild(line);
            log.scrollTop = log.scrollHeight;
          }
        });
      });

      document.querySelectorAll('.inspect-mod-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const slug = btn.getAttribute('data-inspect-repo');
          const drawer = document.getElementById('dash-inspector-drawer');
          const title = document.getElementById('inspector-drawer-title');
          const body = document.getElementById('inspector-drawer-body');
          const repo = REPOS.find((r) => r.slug === slug);
          const flow = WIRING_FLOWS.find((w) => w.sourceRepo === slug);
          if (drawer && title && body && repo) {
            title.textContent = 'Wiring Inspector · ' + repo.slug;
            body.innerHTML =
              '<div><strong style="color:' + TOKENS.text + '">Ownership:</strong> ' + (flow ? flow.ownership : repo.layer) + '</div>' +
              '<div><strong style="color:' + TOKENS.text + '">Data Flow:</strong> ' + (flow ? flow.dataFlow : 'Zustand state adapter') + '</div>' +
              '<div><strong style="color:' + TOKENS.text + '">Routes:</strong> ' + (repo.routes.length ? repo.routes.join(', ') : '/workspace') + '</div>' +
              '<div><strong style="color:' + TOKENS.text + '">Schemas:</strong> ' + (repo.schemas.length ? repo.schemas.join(', ') : 'CoreConfig') + '</div>';
            drawer.classList.remove('hidden');
          }
        });
      });
    }

    renderModules();

    document.querySelectorAll('.dash-layer-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeLayerFilter = btn.getAttribute('data-layer-filter') || 'All';
        document.querySelectorAll('.dash-layer-pill').forEach((b) => {
          b.classList.remove('btn-primary');
          b.classList.add('btn-ghost');
        });
        btn.classList.remove('btn-ghost');
        btn.classList.add('btn-primary');
        const q = (document.getElementById('module-search') && document.getElementById('module-search').value) || '';
        renderModules(q);
      });
    });

    const closeDrawerBtn = document.getElementById('close-inspector-drawer');
    if (closeDrawerBtn) {
      closeDrawerBtn.addEventListener('click', () => {
        const drawer = document.getElementById('dash-inspector-drawer');
        if (drawer) drawer.classList.add('hidden');
      });
    }

    function renderLandingRepoDetail(idx) {
      const box = document.getElementById('landing-repo-detail');
      const r = REPOS[idx];
      if (!box || !r) return;
      box.innerHTML =
        '<div><strong style="color:' + TOKENS.text + '">' + r.slug + '</strong> · <span style="color:' + TOKENS.secondary + '">' + r.stack + ' (' + r.layer + ')</span></div>' +
        '<div>Routes: ' + (r.routes.length ? r.routes.join(', ') : '/workspace') + '</div>' +
        '<div>Schemas: ' + (r.schemas.length ? r.schemas.join(', ') : 'CoreConfig') + '</div>' +
        '<div>Selected Modules: ' + (r.modules.length ? r.modules.map((m) => m.name).join(', ') : 'Default Adapter') + '</div>';
    }
    renderLandingRepoDetail(0);

    document.querySelectorAll('.landing-repo-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.landing-repo-tab').forEach((b) => {
          b.classList.remove('btn-primary');
          b.classList.add('btn-ghost');
        });
        btn.classList.remove('btn-ghost');
        btn.classList.add('btn-primary');
        renderLandingRepoDetail(Number(btn.getAttribute('data-landing-repo') || 0));
      });
    });

    const landingFilter = document.getElementById('landing-cap-filter');
    if (landingFilter) {
      landingFilter.addEventListener('input', (e) => {
        const q = (e.target.value || '').trim().toLowerCase();
        document.querySelectorAll('.landing-cap-card').forEach((card) => {
          const text = card.getAttribute('data-cap-text') || '';
          card.classList.toggle('hidden', Boolean(q && !text.includes(q)));
        });
      });
    }

    const landingDemoBtn = document.getElementById('landing-demo-btn');
    if (landingDemoBtn) {
      landingDemoBtn.addEventListener('click', () => {
        const target = document.getElementById('architecture-interactive');
        if (target) target.scrollIntoView({ behavior: 'smooth' });
      });
    }

    let isAnnual = false;
    function updateBilling(annual) {
      isAnnual = annual;
      document.querySelectorAll('.tier-price').forEach((el) => {
        const base = el.getAttribute('data-base-price') || '';
        const match = base.match(/\\$(\\d+)/);
        if (match && Number(match[1]) > 0) {
          const discounted = Math.max(1, Math.round(Number(match[1]) * 0.8));
          el.textContent = annual ? '$' + discounted + '/mo (annual)' : base;
        }
      });
      const lbl = document.getElementById('landing-billing-toggle');
      if (lbl) lbl.textContent = annual ? 'Billing: Annual (-20%)' : 'Billing: Monthly';
    }

    const landingBillingToggle = document.getElementById('landing-billing-toggle');
    if (landingBillingToggle) {
      landingBillingToggle.addEventListener('click', () => updateBilling(!isAnnual));
    }
    const pmBtn = document.getElementById('pricing-monthly-btn');
    const paBtn = document.getElementById('pricing-annual-btn');
    if (pmBtn && paBtn) {
      pmBtn.addEventListener('click', () => {
        pmBtn.className = 'btn btn-primary mono';
        paBtn.className = 'btn btn-ghost mono';
        updateBilling(false);
      });
      paBtn.addEventListener('click', () => {
        paBtn.className = 'btn btn-primary mono';
        pmBtn.className = 'btn btn-ghost mono';
        updateBilling(true);
      });
    }

    const seatsRange = document.getElementById('workflow-seats-range');
    const estBadge = document.getElementById('workflow-estimate-badge');
    function updateWorkflowEst() {
      if (!seatsRange || !estBadge) return;
      const seats = Number(seatsRange.value || 5);
      const activeStages = document.querySelectorAll('.workflow-stage-toggle:checked').length;
      estBadge.textContent = seats + ' seats · ' + (seats * Math.max(1, activeStages) * 25) + 'k runs/mo';
    }
    if (seatsRange) seatsRange.addEventListener('input', updateWorkflowEst);
    document.querySelectorAll('.workflow-stage-toggle').forEach((cb) => {
      cb.addEventListener('change', updateWorkflowEst);
    });

    const searchEl = document.getElementById('module-search');
    if (searchEl) {
      searchEl.addEventListener('input', (e) => renderModules(e.target.value));
    }

    document.querySelectorAll('.dash-nav-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.dash-nav-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        const idx = btn.getAttribute('data-dash-panel-idx');
        document.querySelectorAll('.dash-panel').forEach((panel) => {
          panel.classList.toggle('hidden', panel.getAttribute('data-dash-panel') !== idx);
        });
        const lbl = document.getElementById('active-section-label');
        if (lbl) lbl.textContent = 'View: ' + btn.getAttribute('data-nav');
      });
    });

    document.querySelectorAll('.probe-route-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const out = document.getElementById('probe-output');
        if (out) {
          out.classList.remove('hidden');
          out.textContent = '✓ GET ' + btn.getAttribute('data-probe-route') + ' -> 200 OK (19ms · browser mock active)';
        }
      });
    });

    const bridgeForm = document.getElementById('bridge-form');
    if (bridgeForm) {
      bridgeForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const input = document.getElementById('bridge-input');
        const log = document.getElementById('bridge-log');
        if (input && input.value.trim() && log) {
          const line = document.createElement('div');
          line.style.color = TOKENS.text;
          line.textContent = '→ ' + input.value.trim() + ' — dispatched across ' + REPOS.length + ' stitched modules';
          log.appendChild(line);
          log.scrollTop = log.scrollHeight;
          input.value = '';
        }
      });
    }

    const openRunnerBtn = document.getElementById('open-runner-btn');
    if (openRunnerBtn) {
      openRunnerBtn.addEventListener('click', () => {
        const log = document.getElementById('bridge-log');
        if (log) {
          const line = document.createElement('div');
          line.style.color = TOKENS.secondary;
          line.textContent = '✓ Workflow pulse completed across ' + REPOS.map((r) => r.slug).join(', ');
          log.appendChild(line);
          log.scrollTop = log.scrollHeight;
        }
      });
    }

    const waitlistForm = document.getElementById('waitlist-form');
    if (waitlistForm) {
      waitlistForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const cta = document.getElementById('waitlist-cta');
        const status = document.getElementById('waitlist-status');
        if (cta) cta.textContent = 'Access Requested ✓';
        if (status) {
          status.textContent = '✓ Added to ${safeProduct} early access queue.';
          status.classList.remove('hidden');
        }
      });
    }

    document.querySelectorAll('.tier-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.tier-btn').forEach((b) => (b.style.borderColor = TOKENS.border));
        btn.style.borderColor = TOKENS.primary;
        const pStatus = document.getElementById('pricing-selected-status');
        if (pStatus) pStatus.textContent = '✓ Selected ' + btn.getAttribute('data-tier') + ' plan';
      });
    });

    document.querySelectorAll('.mobile-tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.mobile-tab-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        const idx = btn.getAttribute('data-mobile-idx');
        document.querySelectorAll('.mobile-panel').forEach((panel) => {
          panel.classList.toggle('hidden', panel.getAttribute('data-mobile-panel') !== idx);
        });
        const title = document.getElementById('mobile-tab-title');
        if (title) title.textContent = btn.getAttribute('data-mobile-tab');
      });
    });

    const mobileSearch = document.getElementById('mobile-mod-search');
    if (mobileSearch) {
      mobileSearch.addEventListener('input', (e) => {
        const q = (e.target.value || '').trim().toLowerCase();
        document.querySelectorAll('#mobile-mod-list > .phone-card').forEach((card) => {
          card.classList.toggle('hidden', Boolean(q && !card.textContent.toLowerCase().includes(q)));
        });
      });
    }

    document.querySelectorAll('.top-route-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const targetSurface = btn.getAttribute('data-route-surface');
        if (!targetSurface) return;
        if (window.parent && window.parent !== window) {
          window.parent.postMessage({ type: 'repostitch:navigate', surface: targetSurface }, '*');
        } else {
          window.location.href = targetSurface + '.html';
        }
      });
    });

    document.querySelectorAll('.mobile-action-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const toast = document.getElementById('mobile-toast');
        if (toast) {
          toast.textContent = '✓ Executed ' + btn.getAttribute('data-action');
          toast.classList.remove('hidden');
        }
      });
    });

    function setOnboardStep(stepIdx) {
      const lbl = document.getElementById('onboard-progress-label');
      if (lbl) lbl.textContent = 'Step ' + (Number(stepIdx) + 1) + ' of 3';
      document.querySelectorAll('.onboard-panel').forEach((p, idx) => {
        p.classList.toggle('hidden', idx !== Number(stepIdx));
      });
      document.querySelectorAll('.onboard-step-btn').forEach((b, idx) => {
        b.className = 'onboard-step-btn btn ' + (idx === Number(stepIdx) ? 'btn-primary' : 'btn-ghost') + ' mono';
      });
    }
    document.querySelectorAll('.onboard-step-btn').forEach((btn) => {
      btn.addEventListener('click', () => setOnboardStep(btn.getAttribute('data-onboard-step') || '0'));
    });
    document.querySelectorAll('.onboard-next-btn').forEach((btn) => {
      btn.addEventListener('click', () => setOnboardStep(btn.getAttribute('data-goto-step') || '0'));
    });
    document.querySelectorAll('.onboard-role-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.onboard-role-btn').forEach((b) => (b.className = 'onboard-role-btn btn btn-ghost'));
        btn.className = 'onboard-role-btn btn btn-secondary';
        const out = document.getElementById('onboard-selected-role');
        if (out) out.textContent = btn.getAttribute('data-role') || '';
      });
    });
    const finishBtn = document.getElementById('onboard-finish-btn');
    if (finishBtn) {
      finishBtn.addEventListener('click', () => {
        const msg = document.getElementById('onboard-done-msg');
        if (msg) {
          msg.classList.remove('hidden');
          msg.textContent = '✓ ${safeProduct} provisioned and ready. Switch to Dashboard tab to start!';
        }
      });
    }
  </script>
</body>
</html>`;

  return injectGuaranteedBaseStyles(rawHtml, presetId, repos);
}

function applyDeterministicHtmlPatch(params: {
  html: string;
  blueprint: ProductBlueprint;
  repos: RepoItem[];
  surface: SurfaceMode;
  presetId: DesignPresetId;
}): { candidate: string; notes: string[] } {
  let current = params.html;
  const notes: string[] = [];

  // 1. Strip forbidden external CDN script/stylesheet references
  const withoutExternalScripts = stripHtmlTagBlocks(current, 'script', {
    predicate: (openTag) => /\bsrc\s*=\s*["']https?:\/\/[^"']+["']/i.test(openTag),
  });
  if (withoutExternalScripts !== current) {
    current = withoutExternalScripts;
    notes.push('Deterministic Guard: Removed external CDN <script> dependency');
  }
  const withoutExternalLinks = current.replace(
    /<link\b[^>]*rel\s*=\s*["'][^"']*stylesheet[^"']*["'][^>]*href\s*=\s*["']https?:\/\/[^"']+["'][^>]*\/?>/gi,
    ''
  );
  if (withoutExternalLinks !== current) {
    current = withoutExternalLinks;
    notes.push('Deterministic Guard: Removed external CDN stylesheet <link>');
  }

  // 2. Ensure closing </body> and </html> tags
  if (!/<\/body>/i.test(current)) {
    current = `${current}\n</body>`;
    notes.push('Deterministic Guard: Restored missing closing </body> tag');
  }
  if (!/<\/html>\s*$/i.test(current)) {
    current = `${current}\n</html>`;
    notes.push('Deterministic Guard: Restored missing closing </html> tag');
  }

  // 3. Missing interactive JS / event handlers
  const htmlWithoutBridge = stripScriptElementsById(current, 'repostitch-runtime-bridge');
  if (
    !/(addEventListener|onclick\s*=|onsubmit\s*=|oninput\s*=|onchange\s*=)/i.test(htmlWithoutBridge)
  ) {
    const interactiveScript = `<script>
  document.querySelectorAll('button').forEach(function (btn) {
    if (!btn.dataset.rsBound) {
      btn.dataset.rsBound = '1';
      btn.addEventListener('click', function () {
        btn.style.borderColor = 'var(--rs-secondary, #06B6D4)';
      });
    }
  });
</script>`;
    current = /<\/body>/i.test(current)
      ? current.replace(/<\/body>/i, `${interactiveScript}\n</body>`)
      : `${current}\n${interactiveScript}`;
    notes.push('Deterministic Guard: Attached interactive fallback event bindings');
  }

  // 4. Strip accidental Lorem ipsum / placeholder copy
  if (/\b(lorem ipsum|dolor sit amet|placeholder text)\b/i.test(current)) {
    current = current.replace(
      /\b(lorem ipsum|dolor sit amet|placeholder text)[^.<]*/gi,
      params.blueprint.tagline
    );
    notes.push('Deterministic Guard: Replaced placeholder copy with synthesized product tagline');
  }

  // 5. Verify every connected repo is surfaced in the UI
  const missingRepos = params.repos.filter(
    (r) => !current.toLowerCase().includes(r.slug.toLowerCase())
  );
  if (missingRepos.length > 0) {
    const coverageStrip = `<section style="margin:12px auto;max-width:960px;padding:12px 16px;border-radius:10px;border:1px solid var(--rs-border,#27272A);background:var(--rs-surface,#18181B);display:flex;flex-wrap:wrap;gap:8px;align-items:center;">
  <span style="font-size:11px;color:var(--rs-muted,#A1A1AA);font-family:ui-monospace,monospace;">Synced Stack:</span>
  ${missingRepos
    .map(
      (r) =>
        `<span style="padding:3px 8px;border-radius:6px;border:1px solid var(--rs-border,#27272A);font-size:11px;font-family:ui-monospace,monospace;color:var(--rs-secondary,#06B6D4);">${escapeHtml(
          r.slug
        )} (${escapeHtml(r.framework)})</span>`
    )
    .join('')}
</section>`;
    current = /<\/main>/i.test(current)
      ? current.replace(/<\/main>/i, `${coverageStrip}\n</main>`)
      : /<\/body>/i.test(current)
        ? current.replace(/<\/body>/i, `${coverageStrip}\n</body>`)
        : `${current}\n${coverageStrip}`;
    notes.push(
      `Deterministic Guard: Surfaced ${missingRepos.map((r) => r.slug).join(', ')} in ${params.surface} UI`
    );
  }

  // 6. Always enforce guaranteed base styles + preview runtime error bridge
  current = injectPreviewRuntimeBridge(
    injectGuaranteedBaseStyles(current, params.presetId, params.repos),
    params.surface
  );

  return {
    candidate: current,
    notes,
  };
}

export async function generateStitchHtml(params: {
  blueprint: ProductBlueprint;
  repos: RepoItem[];
  externalContextUrls?: ExternalContextUrl[];
  surface: SurfaceMode;
  presetId: DesignPresetId;
  geminiApiKey?: string | null;
  llmConfig?: LlmConfig;
  productBrief?: ProductScreenBrief;
  signal?: AbortSignal;
  onChunk?: (chunk: string) => void;
  maxIterations?: number;
  timeoutMs?: number;
  onSwarmStep?: (entry: SwarmStepEntry) => void;
}): Promise<GeneratedDesignResult> {
  const {
    blueprint,
    repos,
    externalContextUrls = [],
    surface,
    presetId,
    geminiApiKey,
    llmConfig,
    productBrief,
    signal,
    onChunk,
    maxIterations = DEFAULT_MAX_ITERATIONS,
    timeoutMs = DEFAULT_LOOP_TIMEOUT_MS,
    onSwarmStep,
  } = params;
  const resolvedConfig: LlmConfig = llmConfig ?? {
    ...getStoredLlmConfig(),
    geminiApiKey: geminiApiKey ?? getStoredLlmConfig().geminiApiKey,
  };
  const totalStartedAt = nowMs();
  const swarmSteps: SwarmStepEntry[] = [];
  const upsertStep = (entry: SwarmStepEntry) => {
    const idx = swarmSteps.findIndex((item) => item.id === entry.id);
    if (idx >= 0) swarmSteps[idx] = entry;
    else swarmSteps.push(entry);
    onSwarmStep?.(entry);
  };

  if (signal?.aborted) {
    throw createAbortError(signal);
  }

  const preset = resolveEffectivePreset(presetId, repos);
  const contract = buildDesignContract(presetId, repos);
  const useRemoteLlm = hasActiveLlmKey(resolvedConfig);
  const plannedProvider: 'gemini' | 'openrouter' | 'local' = useRemoteLlm
    ? resolvedConfig.provider
    : 'local';
  const plannedModel = useRemoteLlm
    ? resolvedConfig.provider === 'openrouter'
      ? resolvedConfig.openRouterModel
      : DEFAULT_GEMINI_MODEL
    : 'local-stitch-renderer';

  const genStepStartedAt = nowMs();
  let genStep: SwarmStepEntry = {
    id: `swarm-ui-${surface}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    stage: 'inventor',
    agentName: `UI Synthesizer (${surface})`,
    status: 'running',
    summary: useRemoteLlm
      ? `Streaming ${surface} HTML via ${plannedProvider === 'openrouter' ? 'OpenRouter' : 'Gemini'} (${plannedModel})...`
      : `Generating ${surface} HTML with Local Stitch Renderer (${preset.name})...`,
    timestamp: nowTime(),
    provider: plannedProvider,
    model: plannedModel,
    iteration: 1,
    surface,
  };
  upsertStep(genStep);

  if (!useRemoteLlm) {
    const localHtml = buildLocalStitchHtml({ blueprint, repos, surface, presetId });
    const loop = await runBoundedRecursiveRefinement<string>({
      initialCandidate: localHtml,
      maxIterations,
      timeoutMs,
      signal,
      surface,
      agentName: 'UI Retaker',
      evaluate: (html) => evaluateHtmlRubric({ html, repos, surface, blueprint }),
      deterministicPatch: (html) =>
        applyDeterministicHtmlPatch({ html, blueprint, repos, surface, presetId }),
      onSwarmStep: upsertStep,
    });
    const durationMs = Math.max(0, Math.round(nowMs() - genStepStartedAt));
    genStep = {
      ...genStep,
      status: loop.retakeNotes.length > 0 ? 'retake' : 'done',
      summary: `Rendered ${surface} UI via Local Engine (${preset.name})${loop.retakeNotes.length ? ` · ${loop.retakeNotes.length} retake${loop.retakeNotes.length === 1 ? '' : 's'}` : ''}`,
      durationMs,
      iteration: Math.max(1, loop.iterationsRun),
      rubricScore: Math.max(65, 100 - loop.retakeNotes.length * 8),
      defectScore: loop.report.score,
      stopReason: loop.stopReason,
      timestamp: nowTime(),
    };
    upsertStep(genStep);
    const finalHtml = injectPreviewRuntimeBridge(
      injectGuaranteedBaseStyles(loop.candidate, presetId, repos),
      surface
    );
    return {
      html: finalHtml,
      source: 'local',
      retakeCount: loop.retakeNotes.length,
      retakeNotes: loop.retakeNotes,
      durationMs,
      swarmSteps,
      stopReason: loop.stopReason,
      iterationsRun: loop.iterationsRun,
      defectScore: loop.report.score,
      swarmLog: loop.swarmSteps,
    };
  }

  const repoSummaries = repos.map((r) => {
    const dossier = getOrBuildRepoDossier(r);
    return {
      slug: r.slug,
      stackBadge: r.framework,
      architectureLayer: r.architectureLayer,
      detectedStacks: r.detectedStacks,
      description: r.description,
      readmeSummary: r.readmeSummary || '',
      dossier: {
        routes: dossier.routes,
        schemas: dossier.schemas,
        envVars: dossier.envVars,
        compactSummary: dossier.compactSummary,
      },
      selectedModules: r.components
        .filter((c) => c.selected && !c.isPlaceholder)
        .map((c) => ({ name: c.name, kind: c.category, path: c.filePath })),
    };
  });

  const surfaceInstruction =
    surface === 'landing'
      ? 'Design a conversion-grade real-world .com SaaS / Developer Product LANDING PAGE with sticky navbar, hero with interactive email capture, interactive multi-repo architecture sandbox/tabs, filterable capability showcase derived from every stitched repo, and monthly/annual pricing toggle.'
      : surface === 'mobile'
        ? 'Design a sleek MOBILE APP wrapped inside a centered 360px phone viewport frame with status bar, interactive quick actions, gesture-friendly cards driven by the repos, and a clickable 4-tab bottom navigation bar (`Home`, `Workspace`, `Activity`, `Profile`) that genuinely switches between 4 distinct views inside the phone body.'
        : surface === 'onboarding'
          ? 'Design a sleek 3-step ONBOARDING & AUTH flow for this product: SSO/workspace setup, role selection pills, interactive stitched repo connection checklist + detected .env validation, and a provisioning completion screen.'
          : surface === 'pricing'
            ? 'Design a complete PRICING & WORKFLOW STUDIO page: Monthly/Annual discount toggle, 3 interactive tier comparison cards, and an interactive Stitched Workflow Pipeline Builder with team seats / monthly runs estimator.'
            : 'Design a rich, human-usable interactive WEB APPLICATION DASHBOARD combining all stitched repos into a cohesive workspace: sidebar navigation switching real views (`Overview`, `Modules & APIs`, `Telemetry`, `Settings`), KPI metrics with SVG sparklines, interactive controls/filters, live simulated API/Agent/Tool execution outputs, and a working command bridge.';

  const briefPromptContext = productBrief
    ? `\nUser Product & Screen Brief:\n- Product Goal: ${productBrief.productGoal}\n- Target Audience: ${productBrief.targetAudience}\n- Extra Notes: ${productBrief.additionalNotes || 'None'}\n`
    : '';

  const systemPrompt =
    'You are a Principal UI/UX Engineer and Frontend Architect (Google Stitch + OpenDesign quality). Output ONLY complete, self-contained HTML5 documents starting with <!DOCTYPE html> and ending with </html>. Zero external CDN dependencies, zero placeholder text, full Vanilla JS interactivity.';

  const prompt = `Generate a COMPLETE, 100% SELF-CONTAINED, interactive HTML5 document for the following invented software product:
Product Name: ${blueprint.productName}
Tagline: ${blueprint.tagline}
Target Audience: ${blueprint.targetAudience}
Core Problem Solved: ${blueprint.coreProblemSolved}
${briefPromptContext}
Stitched Repositories & SlashGraph Dossiers:
${JSON.stringify(repoSummaries, null, 2)}

${
  externalContextUrls.length > 0
    ? `Bridged Web / OpenAPI / Spec URLs:\n${JSON.stringify(externalContextUrls, null, 2)}\n`
    : ''
}${
  blueprint.fourZoneArchitecture
    ? `4-Zone Business Architecture:\n${JSON.stringify(blueprint.fourZoneArchitecture, null, 2)}\n`
    : ''
}Target Surface: ${surface.toUpperCase()}
${surfaceInstruction}

OpenDesign Contract (FOLLOW STRICTLY):
${JSON.stringify(contract, null, 2)}

Theme Directives: ${preset.promptDirectives}

CRITICAL Self-Containment & Styling Requirements:
1. Output ONLY raw valid HTML starting with <!DOCTYPE html> and ending with </html> (NO markdown fences, NO commentary).
2. ZERO EXTERNAL CDN DEPENDENCIES: Do NOT rely on cdn.tailwindcss.com, unpkg.com, Bootstrap, or external CSS/JS CDNs for layout, styling, or icons—they may be blocked by strict iframe/COEP policies.
3. Write COMPLETE, modern, responsive inline <style> CSS using CSS Custom Properties (:root tokens), Framer-inspired smooth motion keyframes & spring hover transitions (cubic-bezier(0.22, 1, 0.36, 1)), Webflow-inspired 12-column Bento grid sections, crisp 1px borders, glassmorphism/card elevation, typography scale (system-ui + monospace), pill badges, styled inputs/buttons, and focus-visible rings.
4. Use crisp inline <svg> icons (and inline SVG charts/diagrams where helpful) — never external icon fonts or scripts.
5. Make the UI genuinely interactive with Vanilla JavaScript inside a <script> tag: working top navigation route bar (Overview, Workspace, Setup, Pricing, Mobile) that posts window.parent.postMessage({ type: 'repostitch:navigate', surface }, '*'), working tab switches, live search/filters, clickable action buttons that update DOM state realistically, interactive forms/drawers, and realistic domain-specific data derived from every stitched repo (ZERO "Lorem ipsum" or empty placeholders).`;

  let streamBuffer = '';
  const initialMessages: LlmMessage[] = [
    { role: 'system', content: systemPrompt },
    { role: 'user', content: prompt },
  ];

  try {
    const completion = await callLlmCompletion({
      config: resolvedConfig,
      messages: initialMessages,
      temperature: 0.75,
      signal,
      timeoutMs: Math.min(timeoutMs, 45_000),
      onChunk: (chunk) => {
        streamBuffer = (streamBuffer + chunk).slice(-320);
        onChunk?.(chunk);
        genStep = {
          ...genStep,
          streamPreview: streamBuffer,
        };
        upsertStep(genStep);
      },
    });
    const extracted = extractCleanHtmlDocument(completion.text);
    if (!extracted) {
      throw new Error('LLM output did not contain valid HTML');
    }

    initialMessages.push({ role: 'assistant', content: extracted });

    let accumulatedUsage: LlmTokenUsage | undefined = completion.usage;
    const loop = await runBoundedRecursiveRefinement<string>({
      initialCandidate: extracted,
      maxIterations,
      timeoutMs,
      signal,
      surface,
      agentName: 'UI Retaker',
      initialMessages,
      evaluate: (html) => evaluateHtmlRubric({ html, repos, surface, blueprint }),
      repairWithLlm: async ({ messages, signal: iterSignal, remainingTimeoutMs }) => {
        const repairCompletion = await callLlmCompletion({
          config: resolvedConfig,
          messages: [
            ...messages,
            {
              role: 'user',
              content:
                'Return ONLY the complete corrected HTML5 document starting with <!DOCTYPE html> and ending with </html> (NO markdown fences).',
            },
          ],
          temperature: 0.45,
          signal: iterSignal,
          timeoutMs: Math.min(remainingTimeoutMs, 35_000),
        });
        accumulatedUsage = mergeTokenUsage(accumulatedUsage, repairCompletion.usage);
        const repairedHtml = extractCleanHtmlDocument(repairCompletion.text);
        if (!repairedHtml) return null;
        return {
          candidate: repairedHtml,
          assistantMessage: repairedHtml,
          provider: repairCompletion.provider,
          model: repairCompletion.model,
        };
      },
      deterministicPatch: (html) =>
        applyDeterministicHtmlPatch({ html, blueprint, repos, surface, presetId }),
      onSwarmStep: upsertStep,
    });

    if (signal?.aborted) {
      throw createAbortError(signal);
    }

    const durationMs = Math.max(0, Math.round(nowMs() - totalStartedAt));
    const finalProvider = loop.provider ?? completion.provider;
    const finalModel = loop.model ?? completion.model;
    genStep = {
      ...genStep,
      status: loop.retakeNotes.length > 0 ? 'retake' : 'done',
      summary: `Generated ${surface} UI (${finalProvider === 'openrouter' ? `OpenRouter · ${finalModel}` : `Gemini · ${finalModel}`})${loop.retakeNotes.length ? ` · ${loop.retakeNotes.length} retake${loop.retakeNotes.length === 1 ? '' : 's'}` : ''}`,
      durationMs,
      tokenUsage: accumulatedUsage,
      provider: finalProvider,
      model: finalModel,
      iteration: Math.max(1, loop.iterationsRun),
      rubricScore: Math.max(65, 100 - loop.retakeNotes.length * 8),
      defectScore: loop.report.score,
      stopReason: loop.stopReason,
      streamPreview: undefined,
      timestamp: nowTime(),
    };
    upsertStep(genStep);

    const finalHtml = injectPreviewRuntimeBridge(
      injectGuaranteedBaseStyles(loop.candidate, presetId, repos),
      surface
    );

    return {
      html: finalHtml,
      source: finalProvider,
      modelId: finalModel,
      fallbackReason: loop.fallbackReason,
      retakeCount: loop.retakeNotes.length,
      retakeNotes: loop.retakeNotes,
      durationMs,
      usage: accumulatedUsage,
      swarmSteps,
      stopReason: loop.stopReason,
      iterationsRun: loop.iterationsRun,
      defectScore: loop.report.score,
      swarmLog: loop.swarmSteps,
    };
  } catch (err) {
    if (isAbortError(err) || signal?.aborted) {
      genStep = {
        ...genStep,
        status: 'cancelled',
        summary: `${surface} UI generation cancelled by user`,
        durationMs: Math.max(0, Math.round(nowMs() - totalStartedAt)),
        errorMessage: 'Cancelled by user',
        streamPreview: undefined,
        timestamp: nowTime(),
      };
      upsertStep(genStep);
      throw err;
    }
    const reason = err instanceof Error ? err.message : 'LLM UI generation failed';
    const localHtml = buildLocalStitchHtml({ blueprint, repos, surface, presetId });
    const patched = applyDeterministicHtmlPatch({
      html: localHtml,
      blueprint,
      repos,
      surface,
      presetId,
    });
    const durationMs = Math.max(0, Math.round(nowMs() - totalStartedAt));
    const report = evaluateHtmlRubric({ html: patched.candidate, repos, surface, blueprint });
    genStep = {
      ...genStep,
      status: 'failed',
      summary: `LLM UI call failed (${reason}) — rendered Local Synthesizer fallback for ${surface}`,
      durationMs,
      errorMessage: reason,
      rubricScore: 70,
      defectScore: report.score,
      stopReason: signal?.aborted ? 'aborted' : 'provider_fallback',
      streamPreview: undefined,
      timestamp: nowTime(),
    };
    upsertStep(genStep);
    return {
      html: patched.candidate,
      source: 'local',
      fallbackReason: reason,
      retakeCount: patched.notes.length,
      retakeNotes: patched.notes,
      durationMs,
      swarmSteps,
      stopReason: signal?.aborted ? 'aborted' : 'provider_fallback',
      iterationsRun: 0,
      defectScore: report.score,
    };
  }
}

function buildLocalFeatureWidget(
  instruction: string,
  repos: RepoItem[],
  blueprint: ProductBlueprint
): string {
  const lower = instruction.toLowerCase();
  const safeProduct = escapeHtml(blueprint.productName);
  const primarySlug = escapeHtml(repos[0]?.slug || 'repostitch/core');

  if (/\b(pricing|plan|tier|billing|subscription)\b/.test(lower)) {
    return `
  <section id="refined-pricing" style="margin:20px auto;max-width:1040px;padding:24px;border-radius:14px;border:1px solid var(--rs-border,#27272A);background:var(--rs-surface,#18181B);">
    <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;margin-bottom:18px;">
      <div>
        <div style="font-family:ui-monospace,monospace;font-size:11px;color:var(--rs-secondary,#06B6D4);text-transform:uppercase;letter-spacing:.08em;">Pricing</div>
        <h3 style="font-size:18px;margin-top:2px;">Simple plans for ${safeProduct}</h3>
      </div>
      <button type="button" onclick="var el=this;var yr=el.dataset.yr==='1';el.dataset.yr=yr?'0':'1';el.textContent=yr?'Switch to Annual (-20%)':'Switch to Monthly';document.querySelectorAll('[data-rs-price]').forEach(function(p){p.textContent=yr?p.dataset.mo:p.dataset.yrPrice;});" style="font-family:ui-monospace,monospace;font-size:11px;">Switch to Annual (-20%)</button>
    </div>
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:12px;">
      <div style="padding:16px;border-radius:10px;border:1px solid var(--rs-border,#27272A);background:var(--rs-bg,#09090B);">
        <div style="font-weight:600;">Starter</div>
        <div data-rs-price data-mo="$0/mo" data-yr-price="$0/mo" style="font-size:24px;font-weight:700;margin:8px 0;">$0/mo</div>
        <p style="font-size:12px;margin-bottom:12px;">Up to 3 projects powered by ${primarySlug}.</p>
        <button type="button" onclick="this.textContent='Current Plan ✓';" style="width:100%;">Start Free</button>
      </div>
      <div style="padding:16px;border-radius:10px;border:1px solid var(--rs-primary,#8B5CF6);background:var(--rs-bg,#09090B);">
        <div style="font-weight:600;color:var(--rs-primary,#8B5CF6);">Pro</div>
        <div data-rs-price data-mo="$19/mo" data-yr-price="$15/mo" style="font-size:24px;font-weight:700;margin:8px 0;">$19/mo</div>
        <p style="font-size:12px;margin-bottom:12px;">Unlimited stitches, private repos &amp; custom exports.</p>
        <button type="button" onclick="this.textContent='Selected Pro ✓';" style="width:100%;background:var(--rs-primary,#8B5CF6);color:var(--rs-on-primary,#09090B);border-color:var(--rs-primary,#8B5CF6);">Choose Pro</button>
      </div>
      <div style="padding:16px;border-radius:10px;border:1px solid var(--rs-border,#27272A);background:var(--rs-bg,#09090B);">
        <div style="font-weight:600;">Team</div>
        <div data-rs-price data-mo="$39/mo" data-yr-price="$31/mo" style="font-size:24px;font-weight:700;margin:8px 0;">$39/mo</div>
        <p style="font-size:12px;margin-bottom:12px;">25 seats, audit log, RBAC &amp; priority runner.</p>
        <button type="button" onclick="this.textContent='Selected Team ✓';" style="width:100%;">Choose Team</button>
      </div>
    </div>
  </section>`;
  }

  if (/\b(agent|console|terminal|chat|prompt|cli)\b/.test(lower)) {
    return `
  <section id="refined-console" style="margin:20px auto;max-width:1040px;padding:18px;border-radius:14px;border:1px solid var(--rs-border,#27272A);background:var(--rs-surface,#18181B);">
    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:12px;">
      <strong style="font-size:14px;">Interactive Agent Console · ${safeProduct}</strong>
      <span style="font-family:ui-monospace,monospace;font-size:11px;color:var(--rs-secondary,#06B6D4);">Ready · ${repos.length} modules</span>
    </div>
    <div id="rs-console-feed" style="font-family:ui-monospace,monospace;font-size:12px;background:var(--rs-bg,#09090B);border:1px solid var(--rs-border,#27272A);border-radius:8px;padding:12px;min-height:84px;max-height:160px;overflow:auto;margin-bottom:10px;color:var(--rs-muted,#A1A1AA);">
      <div>[system] Mounted ${repos.map((r) => escapeHtml(r.slug)).join(', ')}</div>
    </div>
    <form onsubmit="event.preventDefault();var inp=this.querySelector('input');var feed=document.getElementById('rs-console-feed');if(inp&&inp.value.trim()&&feed){var d=document.createElement('div');d.style.color='var(--rs-secondary,#06B6D4)';d.textContent='▶ '+inp.value.trim()+' — executed across ${primarySlug} (200 OK)';feed.appendChild(d);feed.scrollTop=feed.scrollHeight;inp.value='';}" style="display:flex;gap:8px;">
      <input type="text" placeholder="Run command or prompt ${primarySlug}..." style="flex:1;" />
      <button type="submit" style="background:var(--rs-primary,#8B5CF6);color:var(--rs-on-primary,#09090B);border-color:var(--rs-primary,#8B5CF6);">Execute</button>
    </form>
  </section>`;
  }

  if (/\b(chart|analytics|metric|telemetry|kpi|graph|stats)\b/.test(lower)) {
    return `
  <section id="refined-analytics" style="margin:20px auto;max-width:1040px;padding:20px;border-radius:14px;border:1px solid var(--rs-border,#27272A);background:var(--rs-surface,#18181B);">
    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px;">
      <strong style="font-size:15px;">Live Telemetry &amp; Throughput · ${safeProduct}</strong>
      <span style="font-family:ui-monospace,monospace;font-size:11px;color:#22C55E;">99.98% Healthy</span>
    </div>
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px;">
      <div style="padding:12px;border-radius:10px;border:1px solid var(--rs-border,#27272A);background:var(--rs-bg,#09090B);">
        <div style="font-size:11px;color:var(--rs-muted,#A1A1AA);">Requests / min</div>
        <div style="font-size:22px;font-weight:700;margin-top:4px;">14,820</div>
      </div>
      <div style="padding:12px;border-radius:10px;border:1px solid var(--rs-border,#27272A);background:var(--rs-bg,#09090B);">
        <div style="font-size:11px;color:var(--rs-muted,#A1A1AA);">Median Latency</div>
        <div style="font-size:22px;font-weight:700;color:var(--rs-secondary,#06B6D4);margin-top:4px;">24 ms</div>
      </div>
      <div style="padding:12px;border-radius:10px;border:1px solid var(--rs-border,#27272A);background:var(--rs-bg,#09090B);">
        <div style="font-size:11px;color:var(--rs-muted,#A1A1AA);">Active Repos</div>
        <div style="font-size:22px;font-weight:700;color:var(--rs-primary,#8B5CF6);margin-top:4px;">${repos.length}</div>
      </div>
    </div>
    <svg viewBox="0 0 600 72" style="width:100%;height:72px;margin-top:14px;border-radius:8px;background:var(--rs-bg,#09090B);border:1px solid var(--rs-border,#27272A);" aria-hidden="true">
      <polyline fill="none" stroke="var(--rs-secondary,#06B6D4)" stroke-width="2.5" points="12,56 90,48 168,52 246,32 324,38 402,18 480,24 588,12" />
    </svg>
  </section>`;
  }

  return `
  <section style="margin:20px auto;max-width:1040px;padding:18px;border-radius:14px;border:1px solid var(--rs-primary,#8B5CF6);background:var(--rs-surface,#18181B);">
    <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:10px;">
      <strong style="font-size:14px;">${escapeHtml(instruction)}</strong>
      <span style="font-family:ui-monospace,monospace;font-size:11px;color:var(--rs-secondary,#06B6D4);">${repos.length} repos wired</span>
    </div>
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px;">
      ${repos
        .slice(0, 4)
        .map(
          (r) =>
            `<div style="padding:10px 12px;border-radius:8px;border:1px solid var(--rs-border,#27272A);background:var(--rs-bg,#09090B);">
              <div style="font-family:ui-monospace,monospace;font-size:12px;color:var(--rs-text,#FAFAFA);">${escapeHtml(r.slug)}</div>
              <div style="font-size:11px;color:var(--rs-muted,#A1A1AA);margin-top:4px;">${escapeHtml(r.framework)} · ${escapeHtml(r.architectureLayer)}</div>
            </div>`
        )
        .join('')}
    </div>
  </section>`;
}

function applyLocalRefinement(
  currentHtml: string,
  instruction: string,
  repos: RepoItem[],
  surface: SurfaceMode,
  blueprint: ProductBlueprint,
  presetId: DesignPresetId
): string {
  const lower = instruction.toLowerCase();

  if (/\b(light mode|light theme|crisp|stripe|notion)\b/.test(lower)) {
    return buildLocalStitchHtml({
      blueprint,
      repos,
      surface,
      presetId: 'crisp-saas',
    });
  }
  if (/\b(dark mode|obsidian|vercel|linear)\b/.test(lower)) {
    return buildLocalStitchHtml({
      blueprint,
      repos,
      surface,
      presetId: 'obsidian',
    });
  }
  if (/\b(hud|cyber|osint|telemetry|terminal)\b/.test(lower) && !/\badd\b/.test(lower)) {
    return buildLocalStitchHtml({
      blueprint,
      repos,
      surface,
      presetId: 'dark-ops',
    });
  }
  if (/\b(tactile|vibrant|consumer|playful)\b/.test(lower)) {
    return buildLocalStitchHtml({
      blueprint,
      repos,
      surface,
      presetId: 'tactile',
    });
  }

  const injectedWidget = buildLocalFeatureWidget(instruction, repos, blueprint);

  let updated = currentHtml;
  if (/<\/main>/i.test(updated)) {
    updated = updated.replace(/<\/main>/i, `${injectedWidget}\n</main>`);
  } else if (/<\/body>/i.test(updated)) {
    updated = updated.replace(/<\/body>/i, `${injectedWidget}\n</body>`);
  } else {
    updated = updated + injectedWidget;
  }
  return injectGuaranteedBaseStyles(updated, presetId, repos);
}

function prepareHtmlForRefinement(
  currentHtml: string,
  maxBudgetChars = FULL_DOC_REFINEMENT_BUDGET_CHARS
): { htmlForPrompt: string; budgetWarning?: string; sectionAware: boolean } {
  if (currentHtml.length <= maxBudgetChars) {
    return { htmlForPrompt: currentHtml, sectionAware: false };
  }

  // Section-aware extraction for extraordinarily large documents (>80KB) instead of blind slicing
  const headMatch = currentHtml.match(/<head[\s\S]*?<\/head>/i);
  const mainMatch = currentHtml.match(/<main[\s\S]*?<\/main>/i);
  const scriptMatches = extractHtmlTagBlocks(currentHtml, 'script');
  const headPart = headMatch ? headMatch[0] : '';
  const mainPart = mainMatch ? mainMatch[0] : '';
  const scriptsPart = scriptMatches.slice(-2).join('\n');

  const assembled = `<!DOCTYPE html>\n<html lang="en">\n${headPart}\n<body>\n${
    mainPart || currentHtml.slice(0, Math.floor(maxBudgetChars * 0.7))
  }\n${scriptsPart}\n</body>\n</html>`;

  return {
    htmlForPrompt: assembled,
    sectionAware: true,
    budgetWarning: `Document (${currentHtml.length.toLocaleString()} chars) exceeded ${maxBudgetChars.toLocaleString()}-char single-turn budget; switched to section-aware patching.`,
  };
}

export async function refineStitchHtml(params: {
  currentHtml: string;
  instruction: string;
  surface: SurfaceMode;
  presetId: DesignPresetId;
  blueprint: ProductBlueprint;
  repos: RepoItem[];
  geminiApiKey?: string | null;
  llmConfig?: LlmConfig;
  history?: RefinementTurn[];
  signal?: AbortSignal;
  onChunk?: (chunk: string) => void;
  maxIterations?: number;
  timeoutMs?: number;
  onSwarmStep?: (entry: SwarmStepEntry) => void;
}): Promise<GeneratedDesignResult> {
  const {
    currentHtml,
    instruction,
    surface,
    presetId,
    blueprint,
    repos,
    geminiApiKey,
    llmConfig,
    history = [],
    signal,
    onChunk,
    maxIterations = DEFAULT_MAX_ITERATIONS,
    timeoutMs = DEFAULT_LOOP_TIMEOUT_MS,
    onSwarmStep,
  } = params;
  const resolvedConfig: LlmConfig = llmConfig ?? {
    ...getStoredLlmConfig(),
    geminiApiKey: geminiApiKey ?? getStoredLlmConfig().geminiApiKey,
  };
  const totalStartedAt = nowMs();
  const swarmSteps: SwarmStepEntry[] = [];
  const upsertStep = (entry: SwarmStepEntry) => {
    const idx = swarmSteps.findIndex((item) => item.id === entry.id);
    if (idx >= 0) swarmSteps[idx] = entry;
    else swarmSteps.push(entry);
    onSwarmStep?.(entry);
  };

  if (signal?.aborted) {
    throw createAbortError(signal);
  }

  const useRemoteLlm = hasActiveLlmKey(resolvedConfig);
  const plannedProvider: 'gemini' | 'openrouter' | 'local' = useRemoteLlm
    ? resolvedConfig.provider
    : 'local';
  const plannedModel = useRemoteLlm
    ? resolvedConfig.provider === 'openrouter'
      ? resolvedConfig.openRouterModel
      : DEFAULT_GEMINI_MODEL
    : 'local-refiner';

  let refineStep: SwarmStepEntry = {
    id: `swarm-refine-${surface}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    stage: 'retaker',
    agentName: `UI Refiner (${surface})`,
    status: 'running',
    summary: `Refining ${surface} UI: "${instruction}"...`,
    timestamp: nowTime(),
    provider: plannedProvider,
    model: plannedModel,
    iteration: 1,
    surface,
  };
  upsertStep(refineStep);

  if (!useRemoteLlm) {
    const locallyRefined = applyLocalRefinement(
      currentHtml,
      instruction,
      repos,
      surface,
      blueprint,
      presetId
    );
    const loop = await runBoundedRecursiveRefinement<string>({
      initialCandidate: locallyRefined,
      maxIterations,
      timeoutMs,
      signal,
      surface,
      agentName: 'Refine Retaker',
      evaluate: (html) => evaluateHtmlRubric({ html, repos, surface, blueprint }),
      deterministicPatch: (html) =>
        applyDeterministicHtmlPatch({ html, blueprint, repos, surface, presetId }),
      onSwarmStep: upsertStep,
    });
    const durationMs = Math.max(0, Math.round(nowMs() - totalStartedAt));
    refineStep = {
      ...refineStep,
      status: loop.retakeNotes.length > 0 ? 'retake' : 'done',
      summary: `Applied local refinement "${instruction}" to ${surface}`,
      durationMs,
      iteration: Math.max(1, loop.iterationsRun),
      rubricScore: 90,
      defectScore: loop.report.score,
      stopReason: loop.stopReason,
      timestamp: nowTime(),
    };
    upsertStep(refineStep);
    const finalHtml = injectPreviewRuntimeBridge(
      injectGuaranteedBaseStyles(loop.candidate, presetId, repos),
      surface
    );
    return {
      html: finalHtml,
      source: 'local',
      retakeCount: loop.retakeNotes.length,
      retakeNotes: loop.retakeNotes,
      durationMs,
      swarmSteps,
      stopReason: loop.stopReason,
      iterationsRun: loop.iterationsRun,
      defectScore: loop.report.score,
      swarmLog: loop.swarmSteps,
    };
  }

  const activeContract = buildDesignContract(presetId, repos);
  const prepared = prepareHtmlForRefinement(currentHtml);

  const systemPrompt = `You are a Principal UI/UX Engineer refining an existing self-contained interactive HTML5 web application.
OpenDesign Contract:
${JSON.stringify(activeContract, null, 2)}

Stitched Repositories Available:
${repos.map((r) => `- ${r.slug} (${r.framework} / ${r.architectureLayer}): ${r.description}`).join('\n')}

Rules:
- Preserve all prior user refinements and existing sections unless explicitly asked to replace them.
- Keep 100% self-contained inline <style> CSS, inline <svg> icons, and Vanilla JS (NO external CDNs like cdn.tailwindcss.com or unpkg.com).
- Output ONLY the complete updated HTML5 document starting with <!DOCTYPE html> and ending with </html> (NO markdown fences, NO commentary).`;

  let streamBuffer = '';
  const messages: LlmMessage[] = [{ role: 'system', content: systemPrompt }];

  // Replay prior refinement turns so follow-up instructions retain earlier user decisions
  const recentHistory = history.slice(-8);
  for (const turn of recentHistory) {
    messages.push({
      role: 'user',
      content: `Previous refinement instruction (${turn.versionLabel || turn.timestamp}): "${turn.instruction}"`,
    });
    messages.push({
      role: 'assistant',
      content: `Applied refinement: ${turn.summary}`,
    });
  }

  const currentUserPrompt = `Current HTML Document (${currentHtml.length} chars${
    prepared.sectionAware ? ', section-aware extract' : ', full document'
  }):
${prepared.htmlForPrompt}

New User Refinement Instruction:
"${instruction}"

Apply the user's requested changes cleanly to the complete HTML document while keeping all previous refinements intact. Output ONLY raw HTML starting with <!DOCTYPE html> and ending with </html>.`;

  messages.push({ role: 'user', content: currentUserPrompt });

  try {
    const completion = await callLlmCompletion({
      config: resolvedConfig,
      messages,
      temperature: 0.65,
      signal,
      timeoutMs: Math.min(timeoutMs, 45_000),
      onChunk: (chunk) => {
        streamBuffer = (streamBuffer + chunk).slice(-320);
        onChunk?.(chunk);
        refineStep = {
          ...refineStep,
          streamPreview: streamBuffer,
        };
        upsertStep(refineStep);
      },
    });
    const extracted = extractCleanHtmlDocument(completion.text);
    if (!extracted) {
      throw new Error('Refined HTML invalid');
    }
    let accumulatedUsage: LlmTokenUsage | undefined = completion.usage;
    const loopMessages: LlmMessage[] = [
      ...messages,
      { role: 'assistant', content: extracted },
    ];

    const loop = await runBoundedRecursiveRefinement<string>({
      initialCandidate: extracted,
      maxIterations,
      timeoutMs,
      signal,
      surface,
      agentName: 'Refine Retaker',
      initialMessages: loopMessages,
      evaluate: (html) => evaluateHtmlRubric({ html, repos, surface, blueprint }),
      repairWithLlm: async ({ messages: iterMessages, signal: iterSignal, remainingTimeoutMs }) => {
        const repairCompletion = await callLlmCompletion({
          config: resolvedConfig,
          messages: [
            ...iterMessages,
            {
              role: 'user',
              content:
                'Return ONLY the complete corrected HTML5 document starting with <!DOCTYPE html> and ending with </html> (NO markdown fences).',
            },
          ],
          temperature: 0.45,
          signal: iterSignal,
          timeoutMs: Math.min(remainingTimeoutMs, 35_000),
        });
        accumulatedUsage = mergeTokenUsage(accumulatedUsage, repairCompletion.usage);
        const repairedHtml = extractCleanHtmlDocument(repairCompletion.text);
        if (!repairedHtml) return null;
        return {
          candidate: repairedHtml,
          assistantMessage: repairedHtml,
          provider: repairCompletion.provider,
          model: repairCompletion.model,
        };
      },
      deterministicPatch: (html) =>
        applyDeterministicHtmlPatch({ html, blueprint, repos, surface, presetId }),
      onSwarmStep: upsertStep,
    });

    if (signal?.aborted) {
      throw createAbortError(signal);
    }

    const durationMs = Math.max(0, Math.round(nowMs() - totalStartedAt));
    const finalProvider = loop.provider ?? completion.provider;
    const finalModel = loop.model ?? completion.model;
    refineStep = {
      ...refineStep,
      status: loop.retakeNotes.length > 0 ? 'retake' : 'done',
      summary: `Refined ${surface} UI via ${finalProvider === 'openrouter' ? `OpenRouter · ${finalModel}` : `Gemini · ${finalModel}`}`,
      durationMs,
      tokenUsage: accumulatedUsage,
      provider: finalProvider,
      model: finalModel,
      iteration: Math.max(1, loop.iterationsRun),
      rubricScore: 95,
      defectScore: loop.report.score,
      stopReason: loop.stopReason,
      streamPreview: undefined,
      timestamp: nowTime(),
    };
    upsertStep(refineStep);

    const finalHtml = injectPreviewRuntimeBridge(
      injectGuaranteedBaseStyles(loop.candidate, presetId, repos),
      surface
    );

    return {
      html: finalHtml,
      source: finalProvider,
      modelId: finalModel,
      fallbackReason: loop.fallbackReason,
      retakeCount: loop.retakeNotes.length,
      retakeNotes: loop.retakeNotes,
      durationMs,
      usage: accumulatedUsage,
      swarmSteps,
      stopReason: loop.stopReason,
      iterationsRun: loop.iterationsRun,
      defectScore: loop.report.score,
      swarmLog: loop.swarmSteps,
      budgetWarning: prepared.budgetWarning,
    };
  } catch (err) {
    if (isAbortError(err) || signal?.aborted) {
      refineStep = {
        ...refineStep,
        status: 'cancelled',
        summary: `Refinement "${instruction}" cancelled by user`,
        durationMs: Math.max(0, Math.round(nowMs() - totalStartedAt)),
        errorMessage: 'Cancelled by user',
        streamPreview: undefined,
        timestamp: nowTime(),
      };
      upsertStep(refineStep);
      throw err;
    }
    const reason = err instanceof Error ? err.message : 'LLM refinement failed';
    const durationMs = Math.max(0, Math.round(nowMs() - totalStartedAt));
    const locallyRefined = applyLocalRefinement(
      currentHtml,
      instruction,
      repos,
      surface,
      blueprint,
      presetId
    );
    const patched = applyDeterministicHtmlPatch({
      html: locallyRefined,
      blueprint,
      repos,
      surface,
      presetId,
    });
    const report = evaluateHtmlRubric({ html: patched.candidate, repos, surface, blueprint });
    refineStep = {
      ...refineStep,
      status: 'failed',
      summary: `LLM refinement failed (${reason}) — applied local refinement`,
      durationMs,
      errorMessage: reason,
      rubricScore: 72,
      defectScore: report.score,
      stopReason: signal?.aborted ? 'aborted' : 'provider_fallback',
      streamPreview: undefined,
      timestamp: nowTime(),
    };
    upsertStep(refineStep);
    return {
      html: patched.candidate,
      source: 'local',
      fallbackReason: reason,
      retakeCount: patched.notes.length,
      retakeNotes: patched.notes,
      durationMs,
      swarmSteps,
      stopReason: signal?.aborted ? 'aborted' : 'provider_fallback',
      iterationsRun: 0,
      defectScore: report.score,
      budgetWarning: prepared.budgetWarning,
    };
  }
}
