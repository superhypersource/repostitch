import { describe, expect, it } from 'vitest';
import { extractRepoDossierSignals } from './slashGraphDossier';

describe('extractRepoDossierSignals', () => {
  it('extracts routes, schemas, env vars, and compactSummary across mixed paths and text', () => {
    const dossier = extractRepoDossierSignals({
      slug: 'acme/fullstack',
      framework: 'Next.js',
      layer: 'UI / Edge',
      detectedStacks: ['Next.js', 'React', 'Tailwind CSS'],
      treePaths: [
        'src/app/api/users/route.ts',
        'src/app/api/users/route.ts', // duplicate
        'src/pages/dashboard/index.tsx',
        'src/pages/settings.tsx',
        'prisma/schema.prisma',
        'docs/openapi.yaml',
        'README.md',
      ],
      envExampleText: 'DATABASE_URL=postgres://localhost/app\nexport OPENAI_API_KEY=sk-test',
      schemaText: [
        'model Account { id String @id }',
        'export interface SessionPayload { userId: string }',
        'class BillingRecord(BaseModel): pass',
        'fetch("/api/health")',
        '@app.get("/v1/status")',
      ].join('\n'),
      readmeText: 'Requires process.env.STRIPE_SECRET_KEY and "/api/billing"',
    });

    expect(dossier.slug).toBe('acme/fullstack');
    expect(dossier.stack).toBe('Next.js');
    expect(dossier.layer).toBe('UI / Edge');
    expect(dossier.routes).toEqual([
      '/api/users',
      '/dashboard',
      '/settings',
      '/api/health',
      '/api/billing',
      '/v1/status',
    ]);
    expect(dossier.schemas).toEqual([
      'schema.prisma',
      'openapi.yaml',
      'Account',
      'SessionPayload',
      'BillingRecord',
    ]);
    expect(dossier.envVars).toEqual(['DATABASE_URL', 'OPENAI_API_KEY', 'STRIPE_SECRET_KEY']);
    expect(dossier.stackSignals).toEqual(['Next.js', 'React', 'Tailwind CSS']);
    expect(dossier.compactSummary).toBe(
      '[acme/fullstack] Stack: Next.js, React, Tailwind CSS (UI / Edge) | Routes: /api/users, /dashboard, /settings, /api/health, /api/billing, /v1/status | Schemas: schema.prisma, openapi.yaml, Account, SessionPayload, BillingRecord | Env: DATABASE_URL, OPENAI_API_KEY, STRIPE_SECRET_KEY',
    );
  });

  it('caps routes and schemas at 8 with case-insensitive deduplication and does not leak regex state across calls', () => {
    const params = {
      slug: 'acme/capped',
      framework: 'Python' as const,
      layer: 'API & Routing' as const,
      detectedStacks: ['FastAPI'],
      treePaths: [
        'routes/a.py',
        'routes/A.py', // case-insensitive duplicate
        'routes/b.py',
        'routes/c.py',
        'routes/d.py',
        'routes/e.py',
        'routes/f.py',
        'routes/g.py',
        'routes/h.py',
        'routes/i.py', // beyond cap 8
        'db/schema.sql',
        'db/SCHEMA.sql', // case-insensitive duplicate
        'db/models.py',
        'api/openapi.json',
        'api/swagger.yaml',
        'core/entities.ts',
        'core/types.ts',
        'prisma/schema.prisma',
        'extra/model.py',
        'extra/openapi.yml', // beyond cap 8
      ],
      envExampleText: 'API_KEY=123',
      schemaText: 'model ShouldNotAppear { id Int }\n@app.get("/ignored")',
      readmeText: 'fetch("/api/ignored")',
    };

    const first = extractRepoDossierSignals(params);
    const second = extractRepoDossierSignals(params);

    expect(first.routes).toHaveLength(8);
    expect(first.routes).toEqual([
      '/routes/a',
      '/routes/b',
      '/routes/c',
      '/routes/d',
      '/routes/e',
      '/routes/f',
      '/routes/g',
      '/routes/h',
    ]);
    expect(first.schemas).toHaveLength(8);
    expect(first.schemas).toEqual([
      'schema.sql',
      'models.py',
      'openapi.json',
      'swagger.yaml',
      'entities.ts',
      'types.ts',
      'schema.prisma',
      'model.py',
    ]);
    expect(second).toEqual(first);
  });

  it('handles a 20,000-path synthetic monorepo tree quickly with early exit', () => {
    const treePaths = Array.from({ length: 20_000 }, (_, i) => {
      if (i < 10) return `src/app/api/route-${i}/route.ts`;
      if (i === 10) return 'prisma/schema.prisma';
      if (i === 11) return 'db/schema.sql';
      if (i === 12) return 'db/models.py';
      if (i === 13) return 'api/openapi.json';
      if (i === 14) return 'api/swagger.yaml';
      if (i === 15) return 'core/entities.ts';
      if (i === 16) return 'core/types.ts';
      if (i === 17) return 'extra/model.py';
      return `packages/pkg-${i % 40}/docs/file-${i}.md`;
    });

    const start = performance.now();
    const dossier = extractRepoDossierSignals({
      slug: 'acme/mega-monorepo',
      framework: 'Next.js',
      layer: 'UI / Edge',
      detectedStacks: ['Next.js', 'React'],
      treePaths,
    });
    const elapsedMs = performance.now() - start;

    expect(dossier.routes).toHaveLength(8);
    expect(dossier.schemas).toHaveLength(8);
    expect(elapsedMs).toBeLessThan(100);
  });
});
