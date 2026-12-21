import { type FormEvent } from 'react';
import { Button, Dialog, Input } from '../../design-system';
import { DESIGN_PRESET_LIST } from '../../services/designPresets';
import {
  DEFAULT_GEMINI_MODEL,
  DEFAULT_OPENROUTER_MODEL,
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
      openGeminiModal: s.openGeminiModal,
      isSynthesizing: s.isSynthesizing,
      isGeneratingDesign: s.isGeneratingDesign,
    }))
  );

  const formId = 'product-brief-form';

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
            : DEFAULT_OPENROUTER_MODEL
          : DEFAULT_GEMINI_MODEL,
    });
  };

  const handleBuildAll = async (e: FormEvent) => {
    e.preventDefault();
    closeBriefModal();
    await generateAllSelectedScreens();
  };

  const hasKeyForSelected =
    productBrief.preferredProvider === 'openrouter'
      ? Boolean(openRouterApiKey?.trim())
      : Boolean(geminiApiKey?.trim());

  return (
    <Dialog
      open={isBriefModalOpen}
      onClose={closeBriefModal}
      title="AI Product & Screen Brief"
      description={`Define what to build from ${workspaceRepos.length} stitched repos across multiple screens`}
      maxWidth="680px"
      closeLabel="Close Product Brief modal"
      headerLeading={
        <span
          className="w-8 h-8 rounded bg-surface-elevated border border-outline-strong flex items-center justify-center"
          aria-hidden="true"
        >
          <span className="material-symbols-outlined text-[18px] text-secondary">
            design_services
          </span>
        </span>
      }
      headerSlot={
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={() => proposeBriefFromRepos()}
          className="font-mono text-[11px] text-secondary"
        >
          AI Propose from Repos
        </Button>
      }
      footerSlot={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-mono text-[11px] text-on-surface-muted">
            {hasKeyForSelected
              ? `Using ${productBrief.preferredProvider === 'openrouter' ? productBrief.preferredModel : DEFAULT_GEMINI_MODEL}`
              : 'No API key set — local multi-screen synthesizer ready'}
          </span>
          <div className="flex items-center gap-gutter-sm">
            <Button type="button" variant="outline" size="md" onClick={closeBriefModal}>
              Save Brief
            </Button>
            <Button
              type="submit"
              form={formId}
              variant="primary"
              size="md"
              loading={isSynthesizing || isGeneratingDesign}
            >
              {`Generate All ${productBrief.selectedScreens.length} Selected Screens →`}
            </Button>
          </div>
        </div>
      }
    >
      <form id={formId} onSubmit={(e) => void handleBuildAll(e)} className="flex flex-col gap-4">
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
                <Button
                  key={preset.id}
                  type="button"
                  variant={active ? 'secondary' : 'outline'}
                  size="sm"
                  aria-pressed={active}
                  onClick={() => handleGoalPreset(preset.id)}
                  className={
                    active
                      ? 'rounded-full font-mono text-[11px] bg-primary-soft border-primary text-on-primary-soft'
                      : 'rounded-full font-mono text-[11px] text-on-surface-muted'
                  }
                >
                  {preset.label}
                </Button>
              );
            })}
          </div>
          <Input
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
          />
        </div>

        {/* 2. Target Audience */}
        <Input
          id="brief-audience"
          label="2. Target Audience"
          type="text"
          value={productBrief.targetAudience}
          onChange={(e) => updateProductBrief({ targetAudience: e.target.value })}
          placeholder="e.g., AI builders, SaaS founders, ecommerce operators..."
        />

        {/* 3. Screens to Generate */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="font-label text-label-md text-on-surface">
              3. Screens to Generate ({productBrief.selectedScreens.length} selected)
            </span>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() =>
                  updateProductBrief({
                    selectedScreens: ['landing', 'dashboard', 'mobile', 'onboarding', 'pricing'],
                  })
                }
                className="font-mono text-[11px] text-secondary hover:text-secondary px-2 py-1"
              >
                Select All 5 Screens
              </Button>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {SCREEN_OPTIONS.map((screen) => {
              const checked = productBrief.selectedScreens.includes(screen.id);
              return (
                <Button
                  key={screen.id}
                  type="button"
                  variant={checked ? 'secondary' : 'outline'}
                  size="sm"
                  aria-pressed={checked}
                  onClick={() => toggleScreen(screen.id)}
                  className={
                    checked
                      ? 'h-auto p-2.5 text-left flex-col items-stretch justify-start bg-surface-elevated border-primary/70 text-on-surface'
                      : 'h-auto p-2.5 text-left flex-col items-stretch justify-start bg-surface border-outline text-on-surface-muted'
                  }
                >
                  <span className="flex items-center justify-between gap-2 w-full">
                    <span className="font-label text-label-md">{screen.label}</span>
                    <span
                      className={`w-3.5 h-3.5 rounded-sm border flex items-center justify-center text-[10px] shrink-0 ${
                        checked
                          ? 'bg-primary border-primary text-on-primary'
                          : 'border-outline-strong'
                      }`}
                      aria-hidden="true"
                    >
                      {checked ? '✓' : ''}
                    </span>
                  </span>
                  <span className="font-mono text-[10px] text-on-surface-muted block mt-0.5">
                    {screen.hint}
                  </span>
                </Button>
              );
            })}
          </div>
        </div>

        {/* 4. AI Model + Design Preset */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <span className="font-label text-label-md text-on-surface">
                4. AI Model Provider
              </span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  closeBriefModal();
                  openGeminiModal();
                }}
                className="font-mono text-[10px] text-secondary hover:text-secondary px-1.5 py-0.5"
              >
                {hasKeyForSelected ? 'Key Connected ✓' : 'Add API Key →'}
              </Button>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <Button
                type="button"
                variant={productBrief.preferredProvider === 'openrouter' ? 'secondary' : 'outline'}
                size="sm"
                aria-pressed={productBrief.preferredProvider === 'openrouter'}
                onClick={() => handleProviderChange('openrouter')}
                className={
                  productBrief.preferredProvider === 'openrouter'
                    ? 'font-mono text-[11px] bg-primary-soft border-primary text-on-primary-soft'
                    : 'font-mono text-[11px] text-on-surface-muted'
                }
              >
                OpenRouter
              </Button>
              <Button
                type="button"
                variant={productBrief.preferredProvider === 'gemini' ? 'secondary' : 'outline'}
                size="sm"
                aria-pressed={productBrief.preferredProvider === 'gemini'}
                onClick={() => handleProviderChange('gemini')}
                className={
                  productBrief.preferredProvider === 'gemini'
                    ? 'font-mono text-[11px] bg-primary-soft border-primary text-on-primary-soft'
                    : 'font-mono text-[11px] text-on-surface-muted'
                }
              >
                Gemini Flash
              </Button>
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
                className="w-full px-2.5 py-1.5 rounded bg-background/70 border border-outline font-mono text-[11px] text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                {OPENROUTER_MODEL_PRESETS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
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
              className="w-full px-2.5 py-2 rounded bg-background/70 border border-outline-strong font-mono text-mono-sm text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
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
            className="w-full px-3 py-2 rounded bg-background/70 text-on-surface placeholder-on-surface-muted border border-outline-strong font-mono text-mono-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          />
        </div>
      </form>
    </Dialog>
  );
}
