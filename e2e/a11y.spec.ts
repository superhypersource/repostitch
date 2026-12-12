import fs from 'node:fs';
import path from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const BLOCKING_IMPACTS = new Set(['serious', 'critical']);
const REPORT_DIR = path.resolve(process.cwd(), 'test-results', 'axe-report');

function routeSlug(route: string): string {
  return route === '/' ? 'home' : route.replace(/^\/+/, '').replace(/[^a-z0-9-]+/gi, '-');
}

test.describe('RepoStitch WCAG 2.2 AA accessibility audit (@axe-core/playwright)', () => {
  for (const route of ['/', '/workspace']) {
    test(`route ${route} has zero serious or critical WCAG 2.2 AA violations`, async ({ page }) => {
      await page.goto(route, { waitUntil: 'domcontentloaded' });

      if (route === '/workspace') {
        await expect(page.getByRole('button', { name: /Inspect /i }).first()).toBeVisible();
      } else {
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      }

      const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
      const blocking = results.violations.filter((v) =>
        v.impact ? BLOCKING_IMPACTS.has(v.impact) : true
      );

      fs.mkdirSync(REPORT_DIR, { recursive: true });
      fs.writeFileSync(
        path.join(REPORT_DIR, `repostitch-${routeSlug(route)}.json`),
        JSON.stringify(
          {
            repo: 'repostitch',
            route,
            tags: WCAG_TAGS,
            totalViolations: results.violations.length,
            blockingViolations: blocking.length,
            violations: results.violations.map((v) => ({
              id: v.id,
              impact: v.impact,
              description: v.description,
              helpUrl: v.helpUrl,
              nodes: v.nodes.map((n) => ({
                target: n.target,
                html: n.html,
                failureSummary: n.failureSummary,
              })),
            })),
            timestamp: new Date().toISOString(),
          },
          null,
          2
        ) + '\n',
        'utf8'
      );

      expect(
        blocking,
        `WCAG 2.2 AA violations on ${route}:\n${blocking
          .map((v) => `- [${v.impact}] ${v.id}: ${v.description} (${v.nodes.length} nodes)`)
          .join('\n')}`
      ).toEqual([]);
    });
  }
});
