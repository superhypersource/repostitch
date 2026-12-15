import { nowTime } from '../lib/format';
import type {
  ConvergenceReason,
  ProductBlueprint,
  RepoItem,
  RubricFinding,
  SurfaceMode,
  SwarmStepEntry,
} from '../types/repostitch';
import type { LlmMessage } from './llmProvider';

export interface EvaluationReport {
  passed: boolean;
  score: number;
  blockingCount: number;
  warningCount: number;
  findings: RubricFinding[];
  summary: string;
}

export interface RecursiveLoopOptions<T> {
  initialCandidate: T;
  maxIterations?: number;
  timeoutMs?: number;
  deadlineMs?: number;
  tokenBudget?: number;
  outputInstruction?: string;
  signal?: AbortSignal;
  surface?: SurfaceMode;
  agentName?: string;
  evaluate: (candidate: T) => EvaluationReport;
  repairWithLlm?: (params: {
    candidate: T;
    report: EvaluationReport;
    iteration: number;
    messages: LlmMessage[];
    signal?: AbortSignal;
    remainingTimeoutMs: number;
  }) => Promise<{
    candidate: T;
    assistantMessage?: string;
    estimatedTokens?: number;
    provider?: 'gemini' | 'openrouter';
    model?: string;
  } | null>;
  deterministicPatch?: (
    candidate: T,
    report: EvaluationReport
  ) => { candidate: T; notes: string[] };
  initialMessages?: LlmMessage[];
  onSwarmStep?: (entry: SwarmStepEntry) => void;
}

export interface RecursiveLoopResult<T> {
  candidate: T;
  report: EvaluationReport;
  iterationsRun: number;
  stopReason: ConvergenceReason;
  retakeNotes: string[];
  swarmSteps: SwarmStepEntry[];
  provider?: 'gemini' | 'openrouter';
  model?: string;
  fallbackReason?: string;
}

export const DEFAULT_MAX_ITERATIONS = 3;
export const HARD_MAX_ITERATIONS = 5;
export const DEFAULT_LOOP_TIMEOUT_MS = 60_000;
export const DEFAULT_TOKEN_BUDGET = 36_000;

const PLACEHOLDER_REGEX =
  /\b(lorem ipsum|dolor sit amet|consectetur adipiscing|placeholder text|insert .* here|todo:)\b/i;

const FORBIDDEN_CDN_HOSTS = [
  'cdn.tailwindcss.com',
  'unpkg.com',
  'cdn.jsdelivr.net',
  'cdnjs.cloudflare.com',
] as const;

const EXTERNAL_CDN_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  {
    label: 'external <script src>',
    regex: /<script\b[^>]*\bsrc\s*=\s*["']https?:\/\/[^"']+["']/i,
  },
  {
    label: 'external <link rel="stylesheet">',
    regex:
      /<link\b[^>]*rel\s*=\s*["'][^"']*stylesheet[^"']*["'][^>]*href\s*=\s*["']https?:\/\/[^"']+["']/i,
  },
  {
    label: 'external <link href="http..."> stylesheet',
    regex:
      /<link\b[^>]*href\s*=\s*["']https?:\/\/[^"']+["'][^>]*rel\s*=\s*["'][^"']*stylesheet[^"']*["']/i,
  },
  {
    label: 'external CSS @import',
    regex: /@import\s+(?:url\()?["']?https?:\/\//i,
  },
];

interface HtmlTagRange {
  start: number;
  end: number;
  openTag: string;
}

function findHtmlTagRanges(html: string, tagName: string): HtmlTagRange[] {
  const ranges: HtmlTagRange[] = [];
  const lower = html.toLowerCase();
  const openNeedle = `<${tagName.toLowerCase()}`;
  const closeNeedle = `</${tagName.toLowerCase()}`;
  let cursor = 0;

  while (cursor < lower.length) {
    const start = lower.indexOf(openNeedle, cursor);
    if (start === -1) break;

    const afterOpen = lower[start + openNeedle.length];
    if (
      afterOpen !== undefined &&
      afterOpen !== '>' &&
      afterOpen !== '/' &&
      !/\s/.test(afterOpen)
    ) {
      cursor = start + openNeedle.length;
      continue;
    }

    const openTagEnd = html.indexOf('>', start + openNeedle.length);
    if (openTagEnd === -1) break;

    let closeSearchFrom = openTagEnd + 1;
    let closeEnd = -1;
    while (closeSearchFrom < lower.length) {
      const closeStart = lower.indexOf(closeNeedle, closeSearchFrom);
      if (closeStart === -1) break;
      const afterClose = lower[closeStart + closeNeedle.length];
      if (afterClose !== undefined && afterClose !== '>' && !/\s/.test(afterClose)) {
        closeSearchFrom = closeStart + closeNeedle.length;
        continue;
      }
      const gtIndex = html.indexOf('>', closeStart + closeNeedle.length);
      if (gtIndex !== -1) {
        closeEnd = gtIndex + 1;
      }
      break;
    }

    if (closeEnd === -1) break;

    ranges.push({
      start,
      end: closeEnd,
      openTag: html.slice(start, openTagEnd + 1),
    });
    cursor = closeEnd;
  }

  return ranges;
}

export function extractHtmlTagBlocks(html: string, tagName: string): string[] {
  return findHtmlTagRanges(html, tagName).map((range) => html.slice(range.start, range.end));
}

export function stripHtmlTagBlocks(
  html: string,
  tagName: string,
  options?: {
    predicate?: (openTag: string) => boolean;
    replacement?: string;
    trimTrailingWhitespace?: boolean;
  }
): string {
  const predicate = options?.predicate;
  const replacement = options?.replacement ?? '';
  const trimTrailingWhitespace = options?.trimTrailingWhitespace ?? false;

  let current = html;
  for (let pass = 0; pass < 8; pass += 1) {
    const ranges = findHtmlTagRanges(current, tagName).filter((range) =>
      predicate ? predicate(range.openTag) : true
    );
    if (ranges.length === 0) break;

    let out = '';
    let lastIndex = 0;
    for (const range of ranges) {
      out += current.slice(lastIndex, range.start);
      out += replacement;
      let nextIndex = range.end;
      if (trimTrailingWhitespace && replacement === '') {
        while (nextIndex < current.length && /\s/.test(current[nextIndex])) {
          nextIndex += 1;
        }
      }
      lastIndex = nextIndex;
    }
    out += current.slice(lastIndex);
    if (out === current) break;
    current = out;
  }

  return current;
}

export function stripScriptElementsById(
  html: string,
  elementId: string,
  trimTrailingWhitespace = false
): string {
  const escapedId = elementId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const idAttrRegex = new RegExp(`\\bid\\s*=\\s*(?:"${escapedId}"|'${escapedId}')`, 'i');
  return stripHtmlTagBlocks(html, 'script', {
    predicate: (openTag) => idAttrRegex.test(openTag),
    trimTrailingWhitespace,
  });
}

function findForbiddenCdnHosts(html: string): string[] {
  const found = new Set<string>();
  const urlMatches = html.match(/https?:\/\/[^\s"'<>()]+/gi) ?? [];
  for (const rawUrl of urlMatches) {
    const cleaned = rawUrl.replace(/[,;.]+$/, '');
    try {
      const hostname = new URL(cleaned).hostname.toLowerCase();
      for (const host of FORBIDDEN_CDN_HOSTS) {
        if (hostname === host) {
          found.add(host);
        }
      }
      if (hostname === 'bootstrapcdn.com' || hostname.endsWith('.bootstrapcdn.com')) {
        found.add('bootstrapcdn');
      }
    } catch {
      // Ignore malformed URL-like substrings
    }
  }
  return Array.from(found);
}

export function estimateTokens(text: string): number {
  if (!text) return 0;
  return Math.ceil(text.length / 4);
}

function buildReport(findings: RubricFinding[]): EvaluationReport {
  const blockingCount = findings.filter((f) => f.severity === 'blocking').length;
  const warningCount = findings.filter((f) => f.severity === 'warning').length;
  const score = blockingCount * 10 + warningCount * 2;
  const passed = blockingCount === 0;
  const summary = passed
    ? warningCount > 0
      ? `Passed (0 blocking, ${warningCount} ${warningCount === 1 ? 'warning' : 'warnings'})`
      : 'Passed (0 defects)'
    : `${blockingCount} blocking ${blockingCount === 1 ? 'defect' : 'defects'}${
        warningCount > 0 ? `, ${warningCount} ${warningCount === 1 ? 'warning' : 'warnings'}` : ''
      } (score ${score})`;

  return {
    passed,
    score,
    blockingCount,
    warningCount,
    findings,
    summary,
  };
}

export function formatFindingsForPrompt(report: EvaluationReport): string {
  if (report.findings.length === 0) return 'No defects found.';
  return report.findings
    .map((f, idx) => `${idx + 1}. [${f.severity.toUpperCase()} · ${f.category}] ${f.message}`)
    .join('\n');
}

export interface BlueprintEvalContext {
  slug: string;
  framework: string;
  architectureLayer: string;
}

/**
 * Deterministic rubric evaluator for ProductBlueprint contracts.
 */
export function evaluateBlueprintRubric(
  blueprint: ProductBlueprint,
  contexts: BlueprintEvalContext[]
): EvaluationReport {
  const findings: RubricFinding[] = [];

  if (!blueprint.productName?.trim()) {
    findings.push({
      id: 'bp-name-missing',
      severity: 'blocking',
      category: 'contract',
      message: 'Blueprint is missing a non-empty productName.',
    });
  }
  if (!blueprint.tagline?.trim()) {
    findings.push({
      id: 'bp-tagline-missing',
      severity: 'blocking',
      category: 'contract',
      message: 'Blueprint is missing a non-empty tagline.',
    });
  }

  // Check placeholder copy across blueprint text fields
  const copyChecks: Array<{ label: string; text: string | undefined }> = [
    { label: 'productName', text: blueprint.productName },
    { label: 'tagline', text: blueprint.tagline },
    { label: 'coreProblemSolved', text: blueprint.coreProblemSolved },
    { label: 'landing.heroHeadline', text: blueprint.landing?.heroHeadline },
    { label: 'landing.heroSubheadline', text: blueprint.landing?.heroSubheadline },
    { label: 'mobile.greeting', text: blueprint.mobile?.greeting },
  ];
  for (const item of copyChecks) {
    if (item.text && PLACEHOLDER_REGEX.test(item.text)) {
      findings.push({
        id: `bp-placeholder-${item.label}`,
        severity: 'blocking',
        category: 'placeholder',
        message: `Placeholder/Lorem Ipsum text detected in ${item.label}.`,
      });
    }
  }

  for (const feat of blueprint.landing?.features ?? []) {
    if (PLACEHOLDER_REGEX.test(`${feat.title} ${feat.description}`)) {
      findings.push({
        id: `bp-placeholder-feature-${feat.sourceRepo || feat.title}`,
        severity: 'blocking',
        category: 'placeholder',
        message: `Placeholder copy detected in landing feature "${feat.title}".`,
      });
    }
  }

  // Repository coverage across landing features, dashboard modules, and repoRoleMap
  const featureRepos = new Set(
    (blueprint.landing?.features ?? []).map((f) => f.sourceRepo.toLowerCase())
  );
  const moduleRepos = new Set(
    (blueprint.dashboard?.modules ?? []).map((m) => m.repoSlug.toLowerCase())
  );
  const roleRepos = new Set(
    (blueprint.repoRoleMap ?? []).map((r) => r.slug.toLowerCase())
  );

  const missingFeatureSlugs: string[] = [];
  const missingModuleSlugs: string[] = [];
  const missingRoleSlugs: string[] = [];

  for (let i = 0; i < contexts.length; i++) {
    const ctx = contexts[i];
    const lower = ctx.slug.toLowerCase();
    if (i < 6 && !featureRepos.has(lower)) {
      missingFeatureSlugs.push(ctx.slug);
    }
    if (!moduleRepos.has(lower)) {
      missingModuleSlugs.push(ctx.slug);
    }
    if (!roleRepos.has(lower)) {
      missingRoleSlugs.push(ctx.slug);
    }
  }

  if (missingFeatureSlugs.length > 0) {
    findings.push({
      id: 'bp-missing-landing-repos',
      severity: 'blocking',
      category: 'repo-coverage',
      message: `Missing landing.features entries for repositories: ${missingFeatureSlugs.join(', ')}.`,
    });
  }
  if (missingModuleSlugs.length > 0) {
    findings.push({
      id: 'bp-missing-dashboard-repos',
      severity: 'blocking',
      category: 'repo-coverage',
      message: `Missing dashboard.modules entries for repositories: ${missingModuleSlugs.join(', ')}.`,
    });
  }
  if (missingRoleSlugs.length > 0) {
    findings.push({
      id: 'bp-missing-role-repos',
      severity: 'warning',
      category: 'repo-coverage',
      message: `Missing repoRoleMap entries for repositories: ${missingRoleSlugs.join(', ')}.`,
    });
  }

  // Mobile navigation & card contract
  const tabs = blueprint.mobile?.tabs ?? [];
  if (tabs.length < 4) {
    findings.push({
      id: 'bp-mobile-tabs',
      severity: 'blocking',
      category: 'contract',
      message: `mobile.tabs must have at least 4 tabs (found ${tabs.length}).`,
    });
  }
  if (contexts.length > 0 && (blueprint.mobile?.cards?.length ?? 0) === 0) {
    findings.push({
      id: 'bp-mobile-cards',
      severity: 'blocking',
      category: 'contract',
      message: 'mobile.cards must contain at least one repository-backed card.',
    });
  }

  return buildReport(findings);
}

function countTagOccurrences(html: string, tagName: string): { open: number; close: number } {
  const openMatches = html.match(new RegExp(`<${tagName}(?:\\s[^>]*)?>`, 'gi'));
  const closeMatches = html.match(new RegExp(`</${tagName}\\s*>`, 'gi'));
  return {
    open: openMatches ? openMatches.length : 0,
    close: closeMatches ? closeMatches.length : 0,
  };
}

function extractVisibleTextFallback(html: string): string {
  const withoutScripts = stripHtmlTagBlocks(html, 'script', { replacement: ' ' });
  const withoutStyles = stripHtmlTagBlocks(withoutScripts, 'style', { replacement: ' ' });
  return withoutStyles
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Deterministic rubric evaluator for generated/refined HTML documents.
 * Uses browser-native DOMParser when available (with deterministic structural checks in Node).
 */
export function evaluateHtmlRubric(params: {
  html: string;
  repos: RepoItem[];
  surface: SurfaceMode;
  blueprint?: ProductBlueprint;
}): EvaluationReport {
  const { html, repos, surface } = params;
  const findings: RubricFinding[] = [];
  const trimmed = html.trim();

  if (!trimmed) {
    findings.push({
      id: 'html-empty',
      severity: 'blocking',
      category: 'dom-structure',
      message: 'HTML document is empty.',
    });
    return buildReport(findings);
  }

  // 1. Closing tags & truncation checks
  if (!/<html[\s>]/i.test(trimmed)) {
    findings.push({
      id: 'html-missing-root',
      severity: 'blocking',
      category: 'dom-structure',
      message: 'Missing <html> root element.',
    });
  }
  if (!/<\/html>\s*$/i.test(trimmed)) {
    findings.push({
      id: 'html-unclosed-html',
      severity: 'blocking',
      category: 'closing-tags',
      message: 'Missing closing </html> tag (document may be truncated).',
    });
  }
  if (!/<body[\s>]/i.test(trimmed) || !/<\/body>/i.test(trimmed)) {
    findings.push({
      id: 'html-unclosed-body',
      severity: 'blocking',
      category: 'closing-tags',
      message: 'Missing complete <body>...</body> structure.',
    });
  }
  if (/<head[\s>]/i.test(trimmed) && !/<\/head>/i.test(trimmed)) {
    findings.push({
      id: 'html-unclosed-head',
      severity: 'blocking',
      category: 'closing-tags',
      message: 'Missing closing </head> tag.',
    });
  }

  const scriptCounts = countTagOccurrences(trimmed, 'script');
  if (scriptCounts.open !== scriptCounts.close) {
    findings.push({
      id: 'html-unbalanced-script',
      severity: 'blocking',
      category: 'closing-tags',
      message: `Unbalanced <script> tags (${scriptCounts.open} open vs ${scriptCounts.close} close).`,
    });
  }
  const styleCounts = countTagOccurrences(trimmed, 'style');
  if (styleCounts.open !== styleCounts.close) {
    findings.push({
      id: 'html-unbalanced-style',
      severity: 'blocking',
      category: 'closing-tags',
      message: `Unbalanced <style> tags (${styleCounts.open} open vs ${styleCounts.close} close).`,
    });
  }

  // Trailing unclosed tag check
  const lastOpenBracket = trimmed.lastIndexOf('<');
  const lastCloseBracket = trimmed.lastIndexOf('>');
  if (lastOpenBracket > lastCloseBracket) {
    findings.push({
      id: 'html-truncated-tag',
      severity: 'blocking',
      category: 'closing-tags',
      message: 'Detected unclosed trailing HTML tag (possible truncation).',
    });
  }

  // 2. Browser-native DOMParser validation when available
  let visibleText = '';
  let interactiveControlCount = 0;

  if (typeof DOMParser !== 'undefined') {
    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(trimmed, 'text/html');
      const parserError = doc.querySelector('parsererror');
      if (parserError) {
        findings.push({
          id: 'html-domparser-error',
          severity: 'blocking',
          category: 'dom-structure',
          message: `DOMParser reported syntax error: ${(parserError.textContent || '').slice(0, 120)}`,
        });
      }
      if (!doc.body || doc.body.children.length === 0) {
        findings.push({
          id: 'html-empty-body',
          severity: 'blocking',
          category: 'dom-structure',
          message: 'Parsed DOM <body> has no child elements.',
        });
      } else {
        // Clone body text without script/style contents
        const bodyClone = doc.body.cloneNode(true) as HTMLElement;
        bodyClone.querySelectorAll('script, style').forEach((el) => el.remove());
        visibleText = (bodyClone.textContent || '').trim();
        interactiveControlCount = doc.body.querySelectorAll(
          'button, input, select, textarea, form, a[href], [role="button"], [role="tab"]'
        ).length;
      }

      // Check DOMParser-discovered external scripts/stylesheets
      const externalScript = doc.querySelector('script[src^="http://"], script[src^="https://"]');
      if (externalScript) {
        findings.push({
          id: 'html-external-script-dom',
          severity: 'blocking',
          category: 'external-cdn',
          message: `External script dependency detected: ${externalScript.getAttribute('src')}`,
        });
      }
      const externalLink = doc.querySelector(
        'link[rel*="stylesheet"][href^="http://"], link[rel*="stylesheet"][href^="https://"]'
      );
      if (externalLink) {
        findings.push({
          id: 'html-external-stylesheet-dom',
          severity: 'blocking',
          category: 'external-cdn',
          message: `External stylesheet dependency detected: ${externalLink.getAttribute('href')}`,
        });
      }
    } catch (err) {
      findings.push({
        id: 'html-domparser-exception',
        severity: 'blocking',
        category: 'dom-structure',
        message: `DOMParser threw an error: ${err instanceof Error ? err.message : 'parse failed'}`,
      });
      visibleText = extractVisibleTextFallback(trimmed);
    }
  } else {
    visibleText = extractVisibleTextFallback(trimmed);
    const controlMatches = trimmed.match(/<(?:button|input|select|textarea|form)\b/gi);
    interactiveControlCount = controlMatches ? controlMatches.length : 0;
  }

  if (visibleText.length < 20) {
    findings.push({
      id: 'html-sparse-content',
      severity: 'blocking',
      category: 'dom-structure',
      message: 'Document renders too little visible text content.',
    });
  }

  // 3. Zero external CDN URLs
  for (const hostLabel of findForbiddenCdnHosts(trimmed)) {
    const alreadyReported = findings.some(
      (f) => f.category === 'external-cdn' && f.message.includes(hostLabel)
    );
    if (!alreadyReported) {
      findings.push({
        id: `html-cdn-${hostLabel.replace(/[^a-z0-9]+/gi, '-')}`,
        severity: 'blocking',
        category: 'external-cdn',
        message: `External CDN or remote asset reference forbidden in self-contained HTML: ${hostLabel}.`,
      });
    }
  }
  for (const pattern of EXTERNAL_CDN_PATTERNS) {
    if (pattern.regex.test(trimmed)) {
      const alreadyReported = findings.some(
        (f) => f.category === 'external-cdn' && f.message.includes(pattern.label)
      );
      if (!alreadyReported) {
        findings.push({
          id: `html-cdn-${pattern.label.replace(/[^a-z0-9]+/gi, '-')}`,
          severity: 'blocking',
          category: 'external-cdn',
          message: `External CDN or remote asset reference forbidden in self-contained HTML: ${pattern.label}.`,
        });
      }
    }
  }

  // 4. Repository coverage
  const lowerHtml = trimmed.toLowerCase();
  const missingRepos = repos.filter((r) => !lowerHtml.includes(r.slug.toLowerCase()));
  if (missingRepos.length > 0) {
    findings.push({
      id: 'html-missing-repos',
      severity: 'blocking',
      category: 'repo-coverage',
      message: `Connected repositories missing from ${surface} UI: ${missingRepos
        .map((r) => r.slug)
        .join(', ')}.`,
    });
  }

  // 5. Interactive event bindings (ignore our own runtime bridge script when checking interactivity)
  const htmlWithoutRuntimeBridge = stripScriptElementsById(trimmed, 'repostitch-runtime-bridge');
  const hasEventBinding =
    /(addEventListener|onclick\s*=|onsubmit\s*=|oninput\s*=|onchange\s*=)/i.test(
      htmlWithoutRuntimeBridge
    );
  if (!hasEventBinding) {
    findings.push({
      id: 'html-missing-interactivity',
      severity: 'blocking',
      category: 'interactivity',
      message: 'No interactive JavaScript event bindings (addEventListener/onclick/onsubmit) detected.',
    });
  }
  if (interactiveControlCount === 0) {
    findings.push({
      id: 'html-missing-controls',
      severity: 'warning',
      category: 'interactivity',
      message: 'No interactive controls (button, input, form) detected in document body.',
    });
  }

  // 6. Placeholder text check
  if (PLACEHOLDER_REGEX.test(visibleText)) {
    findings.push({
      id: 'html-placeholder-text',
      severity: 'blocking',
      category: 'placeholder',
      message: 'Placeholder or Lorem Ipsum text detected in rendered HTML.',
    });
  }

  // 7. Surface-specific contract checks (non-blocking warnings to guide polish)
  if (surface === 'mobile') {
    const buttonCount = (trimmed.match(/<button\b/gi) || []).length;
    if (buttonCount < 4) {
      findings.push({
        id: 'html-mobile-tab-buttons',
        severity: 'warning',
        category: 'contract',
        message: 'Mobile surface should include at least 4 interactive tab/action buttons.',
      });
    }
  }

  return buildReport(findings);
}

/**
 * Bounded recursive refinement orchestrator:
 * Plan/Generate -> Deterministic Evaluate -> Bounded LLM Critique & Repair -> Converge/Stop.
 */
export async function runBoundedRecursiveRefinement<T>(
  options: RecursiveLoopOptions<T>
): Promise<RecursiveLoopResult<T>> {
  const {
    initialCandidate,
    maxIterations = DEFAULT_MAX_ITERATIONS,
    timeoutMs = DEFAULT_LOOP_TIMEOUT_MS,
    deadlineMs,
    tokenBudget = DEFAULT_TOKEN_BUDGET,
    outputInstruction,
    signal,
    surface,
    agentName = 'Tom/Jerry Retaker',
    evaluate,
    repairWithLlm,
    deterministicPatch,
    initialMessages = [],
    onSwarmStep,
  } = options;

  const boundedMaxIterations = Math.min(
    HARD_MAX_ITERATIONS,
    Math.max(1, Math.floor(maxIterations))
  );
  const effectiveDeadlineMs = deadlineMs ?? Date.now() + timeoutMs;
  const swarmSteps: SwarmStepEntry[] = [];
  const retakeNotes: string[] = [];

  const emitStep = (step: Omit<SwarmStepEntry, 'id' | 'timestamp'>) => {
    const entry: SwarmStepEntry = {
      id: `swarm-${step.stage}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: nowTime(),
      surface,
      ...step,
    };
    swarmSteps.push(entry);
    onSwarmStep?.(entry);
  };

  let bestCandidate = initialCandidate;
  let bestReport = evaluate(bestCandidate);
  let currentCandidate = initialCandidate;
  let currentReport = bestReport;
  let iterationsRun = 0;
  let stopReason: ConvergenceReason = bestReport.passed ? 'passed' : 'max_iterations';
  let noImprovementStreak = 0;
  let estimatedTokensUsed = initialMessages.reduce(
    (sum, m) => sum + estimateTokens(m.content),
    0
  );
  let lastProvider: 'gemini' | 'openrouter' | undefined;
  let lastModel: string | undefined;
  let fallbackReason: string | undefined;

  emitStep({
    stage: 'retaker',
    agentName,
    status: bestReport.passed ? 'done' : 'retake',
    iteration: 0,
    maxIterations: boundedMaxIterations,
    defectScore: bestReport.score,
    blockingDefects: bestReport.blockingCount,
    findings: bestReport.findings.map((f) => f.message),
    stopReason: bestReport.passed ? 'passed' : undefined,
    summary: bestReport.passed
      ? `Initial audit passed (${bestReport.summary})`
      : `Initial audit found ${bestReport.summary}`,
  });

  if (bestReport.passed) {
    return {
      candidate: bestCandidate,
      report: bestReport,
      iterationsRun: 0,
      stopReason: 'passed',
      retakeNotes,
      swarmSteps,
    };
  }

  const messages: LlmMessage[] = [...initialMessages];
  const normalizedOutputInstruction = outputInstruction?.trim() ? outputInstruction : undefined;

  if (signal?.aborted) {
    stopReason = 'aborted';
    retakeNotes.push('Stopped before repair: cancelled by user');
    emitStep({
      stage: 'retaker',
      agentName,
      status: 'done',
      iteration: 0,
      maxIterations: boundedMaxIterations,
      defectScore: bestReport.score,
      blockingDefects: bestReport.blockingCount,
      stopReason: 'aborted',
      summary: 'Cancelled before repair pass',
    });
  } else if (repairWithLlm) {
    for (let iteration = 1; iteration <= boundedMaxIterations; iteration += 1) {
      if (signal?.aborted) {
        stopReason = 'aborted';
        retakeNotes.push(`Stopped at pass ${iteration}: cancelled by user`);
        emitStep({
          stage: 'retaker',
          agentName,
          status: 'done',
          iteration,
          maxIterations: boundedMaxIterations,
          defectScore: bestReport.score,
          blockingDefects: bestReport.blockingCount,
          stopReason: 'aborted',
          summary: `Cancelled before pass ${iteration}/${boundedMaxIterations}`,
        });
        break;
      }

      const remainingTimeoutMs = effectiveDeadlineMs - Date.now();
      if (remainingTimeoutMs <= 500) {
        stopReason = 'timeout';
        retakeNotes.push(`Stopped at pass ${iteration}: wall-clock timeout (${timeoutMs}ms) reached`);
        emitStep({
          stage: 'retaker',
          agentName,
          status: 'done',
          iteration,
          maxIterations: boundedMaxIterations,
          defectScore: bestReport.score,
          blockingDefects: bestReport.blockingCount,
          stopReason: 'timeout',
          summary: `Timeout budget reached before pass ${iteration}/${boundedMaxIterations}`,
        });
        break;
      }

      const critiquePrompt = `Pass ${iteration}/${boundedMaxIterations} audit findings (${currentReport.summary}):\n${formatFindingsForPrompt(
        currentReport
      )}\n\nFix ALL blocking defects while preserving existing structure, styling, and user intent.`;
      const outgoingMessages: LlmMessage[] = [
        ...messages,
        { role: 'user', content: critiquePrompt },
        ...(normalizedOutputInstruction
          ? [{ role: 'user' as const, content: normalizedOutputInstruction }]
          : []),
      ];
      const outgoingRequestTokens = outgoingMessages.reduce(
        (sum, m) => sum + estimateTokens(m.content),
        0
      );

      if (estimatedTokensUsed + outgoingRequestTokens > tokenBudget) {
        stopReason = 'token_budget';
        retakeNotes.push(
          `Stopped at pass ${iteration}: token budget (~${tokenBudget} tokens) reached`
        );
        emitStep({
          stage: 'retaker',
          agentName,
          status: 'done',
          iteration,
          maxIterations: boundedMaxIterations,
          defectScore: bestReport.score,
          blockingDefects: bestReport.blockingCount,
          stopReason: 'token_budget',
          summary: `Token budget reached (~${estimatedTokensUsed + outgoingRequestTokens}/${tokenBudget} tokens)`,
        });
        break;
      }

      iterationsRun = iteration;

      try {
        const repair = await repairWithLlm({
          candidate: currentCandidate,
          report: currentReport,
          iteration,
          messages: outgoingMessages,
          signal,
          remainingTimeoutMs,
        });
        estimatedTokensUsed += outgoingRequestTokens;

        if (!repair) {
          stopReason = 'provider_fallback';
          fallbackReason = 'Repair pass returned invalid output';
          emitStep({
            stage: 'retaker',
            agentName,
            status: 'retake',
            iteration,
            maxIterations: boundedMaxIterations,
            defectScore: bestReport.score,
            blockingDefects: bestReport.blockingCount,
            stopReason: 'provider_fallback',
            summary: `Pass ${iteration}/${boundedMaxIterations}: invalid repair output — keeping best version`,
          });
          break;
        }

        lastProvider = repair.provider ?? lastProvider;
        lastModel = repair.model ?? lastModel;

        const responseTokens =
          repair.estimatedTokens ??
          (repair.assistantMessage ? estimateTokens(repair.assistantMessage) : 0);
        estimatedTokensUsed += responseTokens;

        const nextReport = evaluate(repair.candidate);
        const improved =
          nextReport.score < bestReport.score ||
          (nextReport.blockingCount < bestReport.blockingCount &&
            nextReport.score <= bestReport.score);

        if (improved) {
          messages.push({ role: 'user', content: critiquePrompt });
          if (repair.assistantMessage) {
            messages.push({ role: 'assistant', content: repair.assistantMessage });
          }
          retakeNotes.push(
            `Pass ${iteration}: improved defect score ${bestReport.score} → ${nextReport.score} (${nextReport.blockingCount} blocking)`
          );
          bestCandidate = repair.candidate;
          bestReport = nextReport;
          currentCandidate = repair.candidate;
          currentReport = nextReport;
          noImprovementStreak = 0;
        } else {
          noImprovementStreak += 1;
          currentCandidate = bestCandidate;
          currentReport = bestReport;
          retakeNotes.push(
            `Pass ${iteration}: no score improvement (score ${nextReport.score}, best ${bestReport.score})`
          );
        }

        if (bestReport.passed) {
          stopReason = 'passed';
          emitStep({
            stage: 'retaker',
            agentName,
            status: 'done',
            iteration,
            maxIterations: boundedMaxIterations,
            defectScore: bestReport.score,
            blockingDefects: bestReport.blockingCount,
            findings: bestReport.findings.map((f) => f.message),
            stopReason: 'passed',
            summary: `Pass ${iteration}/${boundedMaxIterations}: ${bestReport.summary}`,
          });
          break;
        }

        if (noImprovementStreak >= 2) {
          stopReason = 'converged';
          retakeNotes.push(
            `Converged at pass ${iteration}: 2 consecutive passes without score improvement`
          );
          emitStep({
            stage: 'retaker',
            agentName,
            status: 'done',
            iteration,
            maxIterations: boundedMaxIterations,
            defectScore: bestReport.score,
            blockingDefects: bestReport.blockingCount,
            findings: bestReport.findings.map((f) => f.message),
            stopReason: 'converged',
            summary: `Pass ${iteration}/${boundedMaxIterations}: converged at score ${bestReport.score} (${bestReport.blockingCount} blocking)`,
          });
          break;
        }

        const hitCap = iteration === boundedMaxIterations;
        if (hitCap) {
          stopReason = 'max_iterations';
        }
        emitStep({
          stage: 'retaker',
          agentName,
          status: hitCap ? 'done' : 'retake',
          iteration,
          maxIterations: boundedMaxIterations,
          defectScore: nextReport.score,
          blockingDefects: nextReport.blockingCount,
          findings: nextReport.findings.map((f) => f.message),
          stopReason: hitCap ? 'max_iterations' : undefined,
          summary: hitCap
            ? `Pass ${iteration}/${boundedMaxIterations}: iteration cap reached (${bestReport.summary})`
            : `Pass ${iteration}/${boundedMaxIterations}: ${nextReport.summary}`,
        });
      } catch (err) {
        const isAbort =
          signal?.aborted ||
          (err instanceof Error && (err.name === 'AbortError' || err.name === 'TimeoutError'));
        if (isAbort) {
          stopReason = signal?.aborted ? 'aborted' : 'timeout';
          fallbackReason = signal?.aborted ? 'Cancelled by user' : 'Request timed out';
        } else {
          stopReason = 'provider_fallback';
          fallbackReason = err instanceof Error ? err.message : 'Repair LLM call failed';
        }
        retakeNotes.push(`Pass ${iteration}: ${fallbackReason}`);
        emitStep({
          stage: 'retaker',
          agentName,
          status: 'done',
          iteration,
          maxIterations: boundedMaxIterations,
          defectScore: bestReport.score,
          blockingDefects: bestReport.blockingCount,
          stopReason,
          summary: `Pass ${iteration}/${boundedMaxIterations}: ${fallbackReason} — falling back to best version`,
        });
        break;
      }
    }
  } else {
    stopReason = 'provider_fallback';
  }

  // Final deterministic safety patch if blocking defects remain (and not user-aborted)
  if (
    bestReport.blockingCount > 0 &&
    deterministicPatch &&
    stopReason !== 'aborted' &&
    !signal?.aborted
  ) {
    const patched = deterministicPatch(bestCandidate, bestReport);
    if (patched.notes.length > 0) {
      const patchedReport = evaluate(patched.candidate);
      if (patchedReport.score <= bestReport.score) {
        bestCandidate = patched.candidate;
        bestReport = patchedReport;
        retakeNotes.push(...patched.notes);
        if (bestReport.passed) {
          stopReason = 'passed';
        }
        emitStep({
          stage: 'retaker',
          agentName: 'Deterministic Guard',
          status: bestReport.passed ? 'done' : 'retake',
          iteration: iterationsRun,
          maxIterations: boundedMaxIterations,
          defectScore: bestReport.score,
          blockingDefects: bestReport.blockingCount,
          findings: bestReport.findings.map((f) => f.message),
          stopReason,
          summary: `Applied ${patched.notes.length} deterministic ${
            patched.notes.length === 1 ? 'fix' : 'fixes'
          } → ${bestReport.summary}`,
        });
      }
    }
  }

  return {
    candidate: bestCandidate,
    report: bestReport,
    iterationsRun,
    stopReason,
    retakeNotes,
    swarmSteps,
    provider: lastProvider,
    model: lastModel,
    fallbackReason,
  };
}
