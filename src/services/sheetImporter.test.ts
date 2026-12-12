import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  extractGitHubReposFromText,
  extractWebContextUrlsFromText,
  fetchGoogleSheetCsv,
  parseGoogleSheetId,
} from './sheetImporter';

describe('sheetImporter', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('parseGoogleSheetId', () => {
    it('extracts sheet IDs from Google Sheets URLs and raw IDs', () => {
      const id = '1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms';
      expect(
        parseGoogleSheetId(`https://docs.google.com/spreadsheets/d/${id}/edit#gid=0`)
      ).toBe(id);
      expect(parseGoogleSheetId(`  ${id}  `)).toBe(id);
    });

    it('returns null for invalid URLs or short strings', () => {
      expect(parseGoogleSheetId('https://example.com/sheet')).toBeNull();
      expect(parseGoogleSheetId('short-id')).toBeNull();
      expect(parseGoogleSheetId('')).toBeNull();
    });
  });

  describe('extractGitHubReposFromText', () => {
    it('extracts explicit GitHub URLs and standalone slugs, deduplicating case-insensitively', () => {
      const text = [
        'Primary UI, https://github.com/shadcn-ui/ui.git, Design system',
        'Duplicate, https://github.com/SHADCN-UI/UI',
        'Agent runtime, open-webui/open-webui, Chat interface',
        'Invalid pairs: ui/ux, iOS/Android, 2024/2025, L1/L2, A/B, src/components, docs.google.com/spreadsheets',
        'File path: acme/Button.tsx and acme/issues',
      ].join('\n');

      const repos = extractGitHubReposFromText(text);
      expect(repos.map((r) => r.slug)).toEqual(['shadcn-ui/ui', 'open-webui/open-webui']);
      expect(repos[0].sourceUrl).toBe('https://github.com/shadcn-ui/ui');
      expect(repos[0].contextNote).toContain('Primary UI');
      expect(repos[1].contextNote).toContain('Agent runtime');
    });

    it('does not leak non-GitHub URL path segments as standalone slugs', () => {
      const text = 'Visit https://stripe.com/docs/payments for details';
      expect(extractGitHubReposFromText(text)).toEqual([]);
    });
  });

  describe('extractWebContextUrlsFromText', () => {
    it('extracts and classifies non-GitHub, non-Sheet context URLs', () => {
      const text = [
        'https://github.com/shadcn-ui/ui',
        'https://docs.google.com/spreadsheets/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit',
        'API schema, https://api.acme.dev/openapi.json',
        'Guide, https://mintlify.acme.dev/docs/getting-started',
        'Spec, https://acme.dev/reference/v2',
        'App, https://app.acme.dev/workspace',
        'Duplicate App, https://app.acme.dev/workspace',
      ].join('\n');

      const urls = extractWebContextUrlsFromText(text);
      expect(urls).toHaveLength(4);
      expect(urls.map((u) => ({ host: u.hostname, kind: u.kind }))).toEqual([
        { host: 'api.acme.dev', kind: 'openapi' },
        { host: 'mintlify.acme.dev', kind: 'docs' },
        { host: 'acme.dev', kind: 'spec' },
        { host: 'app.acme.dev', kind: 'webapp' },
      ]);
    });
  });

  describe('fetchGoogleSheetCsv', () => {
    const validUrl =
      'https://docs.google.com/spreadsheets/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit';

    it('rejects invalid sheet URLs before calling fetch', async () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch');
      await expect(fetchGoogleSheetCsv('not-a-sheet')).rejects.toThrow(
        /Could not find a Google Sheet ID/i
      );
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('returns CSV text when Google Sheets responds with 200 text/csv', async () => {
      vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        new Response('repo,note\nshadcn-ui/ui,components\n', {
          status: 200,
          headers: { 'content-type': 'text/csv; charset=utf-8' },
        })
      );

      const csv = await fetchGoogleSheetCsv(validUrl);
      expect(csv).toContain('shadcn-ui/ui');
    });

    it('throws a helpful error on network failure', async () => {
      vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));
      await expect(fetchGoogleSheetCsv(validUrl)).rejects.toThrow(
        /Unable to reach Google Sheets directly/i
      );
    });

    it('throws a private-sheet error when response is HTML or non-OK', async () => {
      vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        new Response('<!DOCTYPE html><html>Sign in</html>', {
          status: 200,
          headers: { 'content-type': 'text/html' },
        })
      );

      await expect(fetchGoogleSheetCsv(validUrl)).rejects.toThrow(
        /appears private or returned a sign-in page/i
      );
    });
  });
});
