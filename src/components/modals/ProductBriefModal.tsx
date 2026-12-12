import { useEffect, type FormEvent } from 'react';
import { DESIGN_PRESET_LIST } from '../../services/designPresets';
import {
  DEFAULT_CUSTOM_MODEL,
  DEFAULT_GEMINI_MODEL,
  DEFAULT_OPENROUTER_MODEL,
  formatProviderModelBadge,
  hasActiveLlmKey,
  OPENROUTER_MODEL_PRESETS,
  type LlmProviderId,
} from '../../services/llmProvider';
import { useShallow } from 'zustand/react/shallow';
import { useStitchStore } from '../../store/useStitchStore';
import type {
  DesignPresetId,
  ProductGoalPreset,
  SurfaceMode,
} from '../../types/repostitch';

const GOAL_PRESETS: Array<{
  id: ProductGoalPreset;
  label: string;
  defaultGoal: string;
  defaultAudience: string;
}> = [
  {
    id: 'ai-workspace',
    label: 'AI Agent Workspace',
    defaultGoal: 'Browser-native multi-agent AI workspace & tool execution studio',
    defaultAudience: 'AI builders, engineering teams, and technical operators',
  },
  {
    id: 'saas',
    label: 'Real-World SaaS',
    defaultGoal: 'Production SaaS web app with onboarding, live dashboard, and billing workflow',
    defaultAudience: 'B2B teams, startup founders, and SaaS customers',
  },
  {
    id: 'marketplace',
    label: 'Marketplace / Portal',
    defaultGoal: 'Curated discovery marketplace & operator command portal',
    defaultAudience: 'Creators, buyers, and marketplace operators',
  },
  {
    id: 'creator-tool',
    label: 'Creator / Visual Studio',
    defaultGoal: 'Interactive browser creator tool with live canvas & instant export',
    defaultAudience: 'Designers, developers, and indie makers',
  },
];

const SCREEN_OPTIONS: Array<{
  id: SurfaceMode;
  label: string;
  hint: string;
}> = [
  { id: 'landing', label: 'Landing Page', hint: '.com marketing & live demo' },
  { id: 'dashboard', label: 'Dashboard', hint: 'Multi-tab workspace & metrics' },
  { id: 'mobile', label: 'Mobile App', hint: '360px interactive companion' },
  { id: 'onboarding', label: 'Onboarding / Auth', hint: 'Guided SSO, repo & API setup' },
  { id: 'pricing', label: 'Pricing / Workflow', hint: 'Billing tiers & stack pipeline' },
];

export function ProductBriefModal() {
  const {
    isBriefModalOpen,
    closeBriefModal,
    productBrief,
    updateProductBrief,
    proposeBriefFromRepos,
    generateAllSelectedScreens,
    workspaceRepos,
    geminiApiKey,
    openRouterApiKey,
    openRouterModel,
    customBaseUrl,
    customModel,
    customApiKey,
    openGeminiModal,
    isSynthesizing,
    isGeneratingDesign,
  } = useStitchStore(
    useShallow((s) => ({
      isBriefModalOpen: s.isBriefModalOpen,
      closeBriefModal: s.closeBriefModal,
      productBrief: s.productBrief,
      updateProductBrief: s.updateProductBrief,
      proposeBriefFromRepos: s.proposeBriefFromRepos,
      generateAllSelectedScreens: s.generateAllSelectedScreens,
      workspaceRepos: s.workspaceRepos,
      geminiApiKey: s.geminiApiKey,
      openRouterApiKey: s.openRouterApiKey,
      openRouterModel: s.openRouterModel,
      customBaseUrl: s.customBaseUrl,
      customModel: s.customModel,
      customApiKey: s.customApiKey,
      openGeminiModal: s.openGeminiModal,
      isSynthesizing: s.isSynthesizing,
      isGeneratingDesign: s.isGeneratingDesign,
    }))
  );

  useEffect(() => {
    if (!isBriefModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeBriefModal();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isBriefModalOpen, closeBriefModal]);

  if (!isBriefModalOpen) return null;

  const toggleScreen = (screen: SurfaceMode) => {
    const exists = productBrief.selectedScreens.includes(screen);
    if (exists && productBrief.selectedScreens.length === 1) return;
    const next = exists
      ? productBrief.selectedScreens.filter((s) => s !== screen)
      : [...productBrief.selectedScreens, screen];
    updateProductBrief({ selectedScreens: next });
  };

  const handleGoalPreset = (presetId: ProductGoalPreset) => {
    const found = GOAL_PRESETS.find((g) => g.id === presetId);
    if (!found) return;
    updateProductBrief({
      productGoalPreset: presetId,
      productGoal: `${found.defaultGoal} built from ${workspaceRepos.map((r) => r.repo).slice(0, 3).join(' + ')}`,
      targetAudience: found.defaultAudience,
    });
  };

  const handleProviderChange = (provider: LlmProviderId) => {
    updateProductBrief({
      preferredProvider: provider,
      preferredModel:
        provider === 'openrouter'
          ? productBrief.preferredModel.includes('/')
            ? productBrief.preferredModel
            : openRouterModel || DEFAULT_OPENROUTER_MODEL
          : provider === 'openai-compatible'
            ? customModel || DEFAULT_CUSTOM_MODEL
            : DEFAULT_GEMINI_MODEL,
    });
  };

  const handleBuildAll = async (e: FormEvent) => {
    e.preventDefault();
    closeBriefModal();
    await generateAllSelectedScreens();
  };

  const effectiveCustomModel =
    productBrief.preferredProvider === 'openai-compatible'
      ? productBrief.preferredModel.trim() || customModel
      : customModel;

  const hasKeyForSelected = hasActiveLlmKey({
    provider: productBrief.preferredProvider,
    geminiApiKey,
    openRouterApiKey,
    openRouterModel: productBrief.preferredModel || openRouterModel,
    customBaseUrl,
    customModel: effectiveCustomModel,
    customApiKey,
  });

  return (
    <div
      className="fixed inset-0 z-50 bg-background/70 backdrop-blur-sm flex items-center justify-center p-gutter-md sm:p-gutter-lg"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeBriefModal();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="product-brief-title"
        className="w-full max-w-[680px] max-h-[90vh] rounded-lg bg-surface-muted/95 backdrop-blur-xl border border-outline shadow-[0_24px_80px_rgba(0,0,0,0.8),0_0_48px_rgba(139,92,246,0.18)] flex flex-col overflow-hidden"
      >
        <header className="px-gutter-lg py-4 border-b border-outline bg-surface/60 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded bg-surface-elevated border border-outline-strong flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[18px] text-secondary" aria-hidden="true">
                design_services
              </span>
            </span>
            <div className="min-w-0">
              <h1 id="product-brief-title" className="font-headline text-title-md text-on-background truncate">
                AI Product &amp; Screen Brief
              </h1>
              <p className="font-mono text-mono-sm text-on-surface-muted truncate">
                Define what to build from {workspaceRepos.length} stitched repos across multiple screens
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => proposeBriefFromRepos()}
              className="px-2.5 py-1.5 rounded bg-surface border border-outline-strong font-mono text-[11px] text-secondary hover:border-secondary"
            >
              AI Propose from Repos
            </button>
            <button
              type="button"
              onClick={closeBriefModal}
              aria-label="Close Product Brief modal"
              className="inline-flex items-center justify-center w-8 h-8 rounded bg-surface text-on-surface-muted border border-outline hover:text-on-surface hover:border-outline-strong"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                close
              </span>
            </button>
          </div>
        </header>

        <form onSubmit={(e) => void handleBuildAll(e)} className="p-gutter-lg overflow-y-auto flex flex-col gap-4">
          {/* 1. Product Idea / Goal */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="brief-product-goal" className="font-label text-label-md text-on-surface">
                1. What are we building? (Product Idea / Goal)
              </label>
              <span className="font-mono text-[11px] text-on-surface-muted">
                Quick templates
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {GOAL_PRESETS.map((preset) => {
                const active = productBrief.productGoalPreset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleGoalPreset(preset.id)}
                    className={`px-2.5 py-1 rounded-full font-mono text-[11px] border transition-colors ${
                      active
                        ? 'bg-primary-soft border-primary text-on-primary-soft'
                        : 'bg-surface border-outline text-on-surface-muted hover:text-on-surface'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
            <input
              id="brief-product-goal"
              type="text"
              value={productBrief.productGoal}
              onChange={(e) =>
                updateProductBrief({
                  productGoalPreset: 'custom',
                  productGoal: e.target.value,
                })
              }
              placeholder="Describe the real-world .com product you want to invent from these repos..."
              className="w-full px-3 py-2 rounded bg-surface text-on-surface placeholder-on-surface-muted border border-outline-strong font-body text-body-md focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none"
            />
          </div>

          {/* 2. Target Audience */}
          <div className="flex flex-col gap-1.5">
            <label htmlFor="brief-audience" className="font-label text-label-md text-on-surface">
              2. Target Audience
            </label>
            <input
              id="brief-audience"
              type="text"
              value={productBrief.targetAudience}
              onChange={(e) => updateProductBrief({ targetAudience: e.target.value })}
              placeholder="e.g., AI builders, SaaS founders, ecommerce operators..."
              className="w-full px-3 py-2 rounded bg-surface text-on-surface placeholder-on-surface-muted border border-outline-strong font-body text-body-md focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none"
            />
          </div>

          {/* 3. Screens to Generate */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="font-label text-label-md text-on-surface">
                3. Screens to Generate ({productBrief.selectedScreens.length} selected)
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    updateProductBrief({
                      selectedScreens: ['landing', 'dashboard', 'mobile', 'onboarding', 'pricing'],
                    })
                  }
                  className="font-mono text-[11px] text-secondary hover:underline"
                >
                  Select All 5 Screens
                </button>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {SCREEN_OPTIONS.map((screen) => {
                const checked = productBrief.selectedScreens.includes(screen.id);
                return (
                  <button
                    key={screen.id}
                    type="button"
                    onClick={() => toggleScreen(screen.id)}
                    className={`p-2.5 rounded border text-left transition-colors flex flex-col gap-0.5 ${
                      checked
                        ? 'bg-surface-elevated border-primary/70 text-on-surface'
                        : 'bg-surface border-outline text-on-surface-muted hover:border-outline-strong'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-label text-label-md">{screen.label}</span>
                      <span
                        className={`w-3.5 h-3.5 rounded-sm border flex items-center justify-center text-[10px] ${
                          checked
                            ? 'bg-primary border-primary text-on-primary'
                            : 'border-outline-strong'
                        }`}
                      >
                        {checked ? '✓' : ''}
                      </span>
                    </div>
                    <span className="font-mono text-[10px] text-on-surface-muted">
                      {screen.hint}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 4. AI Model + Design Preset */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <label className="font-label text-label-md text-on-surface">
                  4. AI Model Provider
                </label>
                <button
                  type="button"
                  onClick={() => {
                    closeBriefModal();
                    openGeminiModal();
                  }}
                  className="font-mono text-[10px] text-secondary hover:underline"
                >
                  {hasKeyForSelected
                    ? productBrief.preferredProvider === 'openai-compatible'
                      ? 'Local Ready ✓'
                      : 'Key Connected ✓'
                    : productBrief.preferredProvider === 'openai-compatible'
                      ? 'Configure URL →'
                      : 'Add API Key →'}
                </button>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => handleProviderChange('openrouter')}
                  className={`px-2 py-1.5 rounded border font-mono text-[11px] ${
                    productBrief.preferredProvider === 'openrouter'
                      ? 'bg-primary-soft border-primary text-on-primary-soft'
                      : 'bg-surface border-outline text-on-surface-muted'
                  }`}
                >
                  OpenRouter
                </button>
                <button
                  type="button"
                  onClick={() => handleProviderChange('gemini')}
                  className={`px-2 py-1.5 rounded border font-mono text-[11px] ${
                    productBrief.preferredProvider === 'gemini'
                      ? 'bg-primary-soft border-primary text-on-primary-soft'
                      : 'bg-surface border-outline text-on-surface-muted'
                  }`}
                >
                  Gemini Flash
                </button>
                <button
                  type="button"
                  onClick={() => handleProviderChange('openai-compatible')}
                  className={`px-2 py-1.5 rounded border font-mono text-[11px] ${
                    productBrief.preferredProvider === 'openai-compatible'
                      ? 'bg-primary-soft border-primary text-on-primary-soft'
                      : 'bg-surface border-outline text-on-surface-muted'
                  }`}
                >
                  Local / Ollama
                </button>
              </div>
              {productBrief.preferredProvider === 'openrouter' && (
                <select
                  aria-label="Select OpenRouter Nemotron model"
                  value={
                    OPENROUTER_MODEL_PRESETS.some((p) => p.id === productBrief.preferredModel)
                      ? productBrief.preferredModel
                      : 'custom'
                  }
                  onChange={(e) => {
                    if (e.target.value !== 'custom') {
                      updateProductBrief({ preferredModel: e.target.value });
                    }
                  }}
                  className="w-full px-2.5 py-1.5 rounded bg-surface border border-outline font-mono text-[11px] text-on-surface"
                >
                  {OPENROUTER_MODEL_PRESETS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              )}
              {productBrief.preferredProvider === 'openai-compatible' && (
                <input
                  type="text"
                  aria-label="Local or OpenAI-compatible model ID"
                  value={effectiveCustomModel}
                  onChange={(e) => updateProductBrief({ preferredModel: e.target.value })}
                  placeholder={DEFAULT_CUSTOM_MODEL}
                  className="w-full px-2.5 py-1.5 rounded bg-surface border border-outline font-mono text-[11px] text-on-surface placeholder-on-surface-muted"
                />
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="brief-design-preset" className="font-label text-label-md text-on-surface">
                5. Design System Preset
              </label>
              <select
                id="brief-design-preset"
                value={productBrief.designPresetId}
                onChange={(e) =>
                  updateProductBrief({ designPresetId: e.target.value as DesignPresetId })
                }
                className="w-full px-2.5 py-2 rounded bg-surface border border-outline-strong font-mono text-mono-sm text-on-surface focus:border-primary focus:outline-none"
              >
                {DESIGN_PRESET_LIST.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.reference})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* 6. Extra Guidance */}
          <div className="flex flex-col gap-1.5">
            <label htmlFor="brief-notes" className="font-label text-label-md text-on-surface">
              Extra Prompt / Domain Guidance (Optional)
            </label>
            <textarea
              id="brief-notes"
              rows={2}
              value={productBrief.additionalNotes}
              onChange={(e) => updateProductBrief({ additionalNotes: e.target.value })}
              placeholder="e.g., Make it feel like Vercel + Linear, include INR/USD toggle, interactive workflow inspector..."
              className="w-full px-3 py-2 rounded bg-surface text-on-surface placeholder-on-surface-muted border border-outline-strong font-mono text-mono-sm focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none"
            />
          </div>

          <footer className="pt-3 border-t border-outline flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-[11px] text-on-surface-muted">
              {hasKeyForSelected
                ? `Using ${formatProviderModelBadge(
                    productBrief.preferredProvider,
                    productBrief.preferredProvider === 'openrouter'
                      ? productBrief.preferredModel
                      : productBrief.preferredProvider === 'openai-compatible'
                        ? effectiveCustomModel
                        : DEFAULT_GEMINI_MODEL
                  )}`
                : productBrief.preferredProvider === 'openai-compatible'
                  ? 'Set a valid base URL & model ID — local synthesizer ready'
                  : 'No API key set — local multi-screen synthesizer ready'}
            </span>
            <div className="flex items-center gap-gutter-sm">
              <button
                type="button"
                onClick={closeBriefModal}
                className="px-4 py-2 rounded bg-surface text-on-surface border border-outline font-label text-label-md hover:border-outline-strong"
              >
                Save Brief
              </button>
              <button
                type="submit"
                disabled={isSynthesizing || isGeneratingDesign}
                className="px-5 py-2 rounded bg-gradient-to-r from-primary to-secondary text-on-primary font-label text-label-md hover:opacity-90 shadow-[0_0_20px_rgba(139,92,246,0.45)] disabled:opacity-60"
              >
                {`Generate All ${productBrief.selectedScreens.length} Selected Screens →`}
              </button>
            </div>
          </footer>
        </form>
      </section>
    </div>
  );
}
