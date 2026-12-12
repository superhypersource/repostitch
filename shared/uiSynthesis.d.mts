export const HEADLESS_SURFACES: readonly ['landing', 'dashboard', 'mobile', 'onboarding', 'pricing'];
export const CANONICAL_SHS_TOKENS_CSS: string;

export interface HeadlessRepoSummary {
  slug: string;
  framework: string;
  layer: string;
  description: string;
}

export interface HeadlessSynthesisResult {
  projectName: string;
  tagline: string;
  presetId: string;
  repos: HeadlessRepoSummary[];
  screens: Record<'landing' | 'dashboard' | 'mobile' | 'onboarding' | 'pricing', string>;
  surfaceCount: number;
  durationMs: number;
}

export function synthesizeHeadlessScreens(params?: {
  projectName?: string;
  repos?: Array<string | { slug?: string; framework?: string; architectureLayer?: string; layer?: string; description?: string }>;
  presetId?: string;
  description?: string;
  tokensCss?: string;
}): HeadlessSynthesisResult;
