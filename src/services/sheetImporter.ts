import type { ExternalContextUrl } from '../types/repostitch';

import { fetchWithResilience } from './httpResilience';

export interface ExtractedRepoEntry {
  slug: string;
  sourceUrl: string;
  contextNote?: string;
}

const IGNORED_OWNER_PREFIXES = new Set([
  'src',
  'app',
  'pages',
  'components',
  'lib',
  'utils',
  'hooks',
  'public',
  'assets',
  'styles',
  'node_modules',
  'dist',
  'build',
  'application',
  'text',
  'image',
  'video',
  'audio',
  'font',
  'multipart',
  'docs',
  'spreadsheets',
  'd',
  'http',
  'https',
  'v1',
  'v2',
  'v3',
  'api',
]);

const IGNORED_REPO_WORDS = new Set([
  'issues',
  'pulls',
  'discussions',
  'actions',
  'wiki',
  'releases',
  'settings',
  'edit',
  'view',
  'blob',
  'tree',
  'commit',
  'commits',
]);

const GENERIC_SLASH_PAIRS = new Set([
  'ios/android',
  'android/ios',
  'ui/ux',
  'ux/ui',
  'web/mobile',
  'mobile/web',
  'ai/ml',
  'ml/ai',
  'ci/cd',
  'cd/ci',
  'b2b/b2c',
  'b2c/b2b',
  'a/b',
  'n/a',
  'l1/l2',
  'l2/l3',
  'l3/l4',
  'q1/q2',
  'q2/q3',
  'q3/q4',
  'yes/no',
  'true/false',
  'on/off',
  'read/write',
  'input/output',
  'frontend/backend',
  'backend/frontend',
  'client/server',
  'html/css',
  'js/ts',
  'ts/js',
  'mac/windows',
  'macos/linux',
  'pass/fail',
  'dark/light',
]);

const GENERIC_SLASH_WORDS = new Set([
  'ios',
  'android',
  'ui',
  'ux',
  'web',
  'mobile',
  'ai',
  'ml',
  'dl',
  'llm',
  'api',
  'sdk',
  'cli',
  'saas',
  'b2b',
  'b2c',
  'ci',
  'cd',
  'qa',
  'pm',
  'hr',
  'os',
  'mac',
  'macos',
  'windows',
  'linux',
  'desktop',
  'frontend',
  'backend',
  'fullstack',
  'html',
  'css',
  'js',
  'ts',
  'json',
  'csv',
  'txt',
  'pdf',
  'yes',
  'no',
  'true',
  'false',
  'on',
  'off',
  'read',
  'write',
  'pass',
  'fail',
  'dark',
  'light',
  'client',
  'server',
  'input',
  'output',
  'l1',
  'l2',
  'l3',
  'l4',
  'p0',
  'p1',
  'p2',
  'q1',
  'q2',
  'q3',
  'q4',
  'v1',
  'v2',
  'v3',
]);

function isValidGitHubOwner(owner: string): boolean {
  // GitHub usernames/orgs: 1-39 chars, alphanumeric or single hyphens, cannot start/end with hyphen
  return /^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/.test(owner);
}

function isValidStandaloneSlug(owner: string, repo: string): boolean {
  const lowerOwner = owner.toLowerCase();
  const lowerRepo = repo.toLowerCase();
  const pair = `${lowerOwner}/${lowerRepo}`;

  // Reject purely numeric halves (e.g. 102/104, 2024/2025, 1/2)
  if (/^\d+$/.test(owner) || /^\d+$/.test(repo)) return false;

  // Reject single-character halves (e.g. A/B, Y/N, I/O)
  if (owner.length < 2 || repo.length < 2) return false;

  // Reject short level/tier/quarter codes like L2/L3, Q1/Q2, P0/P1, V1/V2
  if (/^[A-Za-z]\d{1,2}$/i.test(owner) && /^[A-Za-z]\d{1,2}$/i.test(repo)) return false;

  // Reject explicit non-repo pairs and pairs where BOTH halves are generic buzzwords
  if (GENERIC_SLASH_PAIRS.has(pair)) return false;
  if (GENERIC_SLASH_WORDS.has(lowerOwner) && GENERIC_SLASH_WORDS.has(lowerRepo)) return false;

  // Reject domain-looking owners (e.g. docs.google.com/..., example.com/...)
  if (owner.includes('.')) return false;

  return isValidGitHubOwner(owner);
}

export function parseGoogleSheetId(input: string): string | null {
  const trimmed = input.trim();
  const urlMatch = trimmed.match(/docs\.google\.com\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/i);
  if (urlMatch) return urlMatch[1];
  if (/^[a-zA-Z0-9_-]{25,}$/.test(trimmed)) return trimmed;
  return null;
}

export async function fetchGoogleSheetCsv(sheetUrl: string): Promise<string> {
  const sheetId = parseGoogleSheetId(sheetUrl);
  if (!sheetId) {
    throw new Error(
      'Could not find a Google Sheet ID. Paste a URL like https://docs.google.com/spreadsheets/d/{ID}/edit'
    );
  }

  const csvUrl = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(
    sheetId
  )}/gviz/tq?tqx=out:csv`;

  let res: Response;
  try {
    res = await fetchWithResilience(csvUrl);
  } catch {
    throw new Error(
      'Unable to reach Google Sheets directly. Make sure the sheet is shared as "Anyone with the link can view", or File → Download → CSV and use the Upload CSV tab.'
    );
  }

  const contentType = res.headers.get('content-type') || '';
  const body = await res.text();

  if (!res.ok || contentType.includes('text/html') || /^\s*<!doctype\s+html/i.test(body)) {
    throw new Error(
      'This Google Sheet appears private or returned a sign-in page. Set Share → "Anyone with the link" (Viewer), or export it as .csv and upload via the Upload CSV / TXT tab.'
    );
  }

  return body;
}

export function extractGitHubReposFromText(rawText: string): ExtractedRepoEntry[] {
  const seen = new Map<string, ExtractedRepoEntry>();
  const lines = rawText.split(/\r?\n/);

  const addEntry = (
    owner: string,
    repo: string,
    fromExplicitGitHubUrl: boolean,
    contextLine?: string
  ) => {
    const cleanOwner = owner.trim();
    const cleanRepo = repo.trim().replace(/\.git$/i, '').replace(/[),.;:'"!?]+$/, '');
    if (!cleanOwner || !cleanRepo) return;
    if (IGNORED_OWNER_PREFIXES.has(cleanOwner.toLowerCase())) return;
    if (IGNORED_REPO_WORDS.has(cleanRepo.toLowerCase())) return;
    if (/\.(tsx|ts|jsx|js|css|scss|json|md|png|jpg|svg|csv|txt|html)$/i.test(cleanRepo)) return;
    if (!/^[A-Za-z0-9_.-]+$/.test(cleanRepo)) return;

    if (fromExplicitGitHubUrl) {
      if (!isValidGitHubOwner(cleanOwner)) return;
    } else {
      if (!isValidStandaloneSlug(cleanOwner, cleanRepo)) return;
    }

    const slug = `${cleanOwner}/${cleanRepo}`;
    const key = slug.toLowerCase();
    if (seen.has(key)) return;

    let note: string | undefined;
    if (contextLine) {
      const stripped = contextLine
        .replace(/https?:\/\/[^\s,"']+/gi, '')
        .replace(slug, '')
        .replace(/["',;|]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (stripped.length > 2) {
        note = stripped.slice(0, 64);
      }
    }

    seen.set(key, {
      slug,
      sourceUrl: `https://github.com/${slug}`,
      contextNote: note,
    });
  };

  for (const line of lines) {
    // 1. Match explicit github.com/owner/repo URLs first
    const urlRegex = /(?:https?:\/\/)?(?:www\.)?github\.com\/([A-Za-z0-9-]+)\/([A-Za-z0-9_.-]+)/gi;
    let urlMatch: RegExpExecArray | null;
    while ((urlMatch = urlRegex.exec(line)) !== null) {
      addEntry(urlMatch[1], urlMatch[2], true, line);
    }

    // 2. Strip all http(s)://... URLs (so non-GitHub URLs never leak path segments)
    //    then match standalone owner/repo cells strictly
    const lineWithoutUrls = line.replace(/https?:\/\/[^\s,"']+/gi, ' ');
    const slugRegex = /(?:^|[\s,;"'|([])([A-Za-z0-9][A-Za-z0-9-]{0,38})\/([A-Za-z0-9_.-]{2,80})(?=$|[\s,;"'|)\]])/g;
    let slugMatch: RegExpExecArray | null;
    while ((slugMatch = slugRegex.exec(lineWithoutUrls)) !== null) {
      addEntry(slugMatch[1], slugMatch[2], false, line);
    }
  }

  return Array.from(seen.values());
}

export function extractWebContextUrlsFromText(rawText: string): ExternalContextUrl[] {
  const seen = new Map<string, ExternalContextUrl>();
  const urlRegex = /https?:\/\/[^\s,"'<>)]+/gi;
  const lines = rawText.split(/\r?\n/);

  for (const line of lines) {
    let match: RegExpExecArray | null;
    while ((match = urlRegex.exec(line)) !== null) {
      const cleanUrl = match[0].replace(/[),.;:'"!?]+$/, '');
      const lower = cleanUrl.toLowerCase();
      if (lower.includes('github.com/')) continue;
      if (lower.includes('docs.google.com/spreadsheets')) continue;

      try {
        const parsed = new URL(cleanUrl);
        if (seen.has(cleanUrl)) continue;
        let kind: ExternalContextUrl['kind'] = 'webapp';
        if (/openapi|swagger|\.ya?ml$|\.json$/i.test(lower)) kind = 'openapi';
        else if (/\/docs\b|readme|guide|wiki|mintlify|fumadocs/i.test(lower)) kind = 'docs';
        else if (/spec|api|reference/i.test(lower)) kind = 'spec';

        const note = line
          .replace(cleanUrl, '')
          .replace(/["',;|]+/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 64);

        seen.set(cleanUrl, {
          url: cleanUrl,
          hostname: parsed.hostname,
          kind,
          note: note.length > 2 ? note : undefined,
        });
      } catch {
        // Ignore malformed URLs
      }
    }
  }

  return Array.from(seen.values());
}
