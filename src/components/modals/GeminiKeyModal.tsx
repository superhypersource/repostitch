import { useEffect, useState, type FormEvent } from 'react';
import { Button, Dialog, IconButton, Input } from '../../design-system';
import {
  DEFAULT_GEMINI_MODEL,
  DEFAULT_OPENROUTER_MODEL,
  OPENROUTER_MODEL_PRESETS,
  type LlmProviderId,
} from '../../services/llmProvider';
import { useShallow } from 'zustand/react/shallow';
import { useStitchStore } from '../../store/useStitchStore';

export function GeminiKeyModal() {
  const {
    isGeminiModalOpen,
    closeGeminiModal,
    llmProvider,
    geminiApiKey,
    openRouterApiKey,
    openRouterModel,
    saveLlmSettings,
  } = useStitchStore(
    useShallow((s) => ({
      isGeminiModalOpen: s.isGeminiModalOpen,
      closeGeminiModal: s.closeGeminiModal,
      llmProvider: s.llmProvider,
      geminiApiKey: s.geminiApiKey,
      openRouterApiKey: s.openRouterApiKey,
      openRouterModel: s.openRouterModel,
      saveLlmSettings: s.saveLlmSettings,
    }))
  );

  const formId = 'gemini-key-form';
  const [provider, setProvider] = useState<LlmProviderId>(llmProvider);
  const [geminiInput, setGeminiInput] = useState(geminiApiKey ?? '');
  const [openRouterInput, setOpenRouterInput] = useState(openRouterApiKey ?? '');
  const [modelInput, setModelInput] = useState(openRouterModel || DEFAULT_OPENROUTER_MODEL);
  const [showKey, setShowKey] = useState(false);

  useEffect(() => {
    if (isGeminiModalOpen) {
      setProvider(llmProvider);
      setGeminiInput(geminiApiKey ?? '');
      setOpenRouterInput(openRouterApiKey ?? '');
      setModelInput(openRouterModel || DEFAULT_OPENROUTER_MODEL);
    }
  }, [isGeminiModalOpen, llmProvider, geminiApiKey, openRouterApiKey, openRouterModel]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    saveLlmSettings({
      provider,
      geminiApiKey: geminiInput.trim() || null,
      openRouterApiKey: openRouterInput.trim() || null,
      openRouterModel: modelInput.trim() || DEFAULT_OPENROUTER_MODEL,
    });
    closeGeminiModal();
  };

  return (
    <Dialog
      open={isGeminiModalOpen}
      onClose={closeGeminiModal}
      title="AI Model & Provider Engine"
      description="Google Gemini or OpenRouter (NVIDIA Nemotron)"
      maxWidth="540px"
      closeLabel="Close AI Provider modal"
      headerLeading={
        <span
          className="w-8 h-8 rounded bg-surface-elevated border border-outline-strong flex items-center justify-center"
          aria-hidden="true"
        >
          <span className="material-symbols-outlined text-[18px] text-primary">
            neurology
          </span>
        </span>
      }
      footerSlot={
        <div className="flex flex-wrap items-center justify-between gap-2">
          {geminiApiKey || openRouterApiKey ? (
            <Button
              type="button"
              variant="danger"
              size="sm"
              onClick={() => {
                setGeminiInput('');
                setOpenRouterInput('');
                saveLlmSettings({
                  provider,
                  geminiApiKey: null,
                  openRouterApiKey: null,
                  openRouterModel: modelInput.trim() || DEFAULT_OPENROUTER_MODEL,
                });
                closeGeminiModal();
              }}
            >
              Clear Keys
            </Button>
          ) : (
            <span className="font-mono text-[11px] text-on-surface-muted">
              Local fallback always available
            </span>
          )}

          <div className="flex items-center gap-gutter-sm">
            <Button type="button" variant="outline" size="md" onClick={closeGeminiModal}>
              Cancel
            </Button>
            <Button type="submit" form={formId} variant="primary" size="md">
              Save Provider Config
            </Button>
          </div>
        </div>
      }
    >
      <form id={formId} onSubmit={handleSubmit} className="flex flex-col gap-4">
        {/* Provider Switcher */}
        <div className="grid grid-cols-2 gap-2 p-1 rounded bg-background/60 border border-outline">
          <Button
            type="button"
            variant={provider === 'openrouter' ? 'primary' : 'ghost'}
            size="sm"
            aria-pressed={provider === 'openrouter'}
            onClick={() => setProvider('openrouter')}
            fullWidth
          >
            OpenRouter (Nemotron)
          </Button>
          <Button
            type="button"
            variant={provider === 'gemini' ? 'primary' : 'ghost'}
            size="sm"
            aria-pressed={provider === 'gemini'}
            onClick={() => setProvider('gemini')}
            fullWidth
          >
            Google Gemini
          </Button>
        </div>

        {provider === 'openrouter' ? (
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-1.5">
              <span className="font-label text-label-md text-on-surface">
                Nemotron &amp; OpenRouter Model Presets
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {OPENROUTER_MODEL_PRESETS.map((preset) => {
                  const active = modelInput.trim() === preset.id;
                  return (
                    <Button
                      key={preset.id}
                      type="button"
                      variant={active ? 'secondary' : 'outline'}
                      size="sm"
                      aria-pressed={active}
                      onClick={() => setModelInput(preset.id)}
                      className="h-auto p-2 justify-start text-left flex-col items-stretch"
                    >
                      <span className="flex items-center justify-between gap-1 w-full">
                        <span className="font-label text-[11px] text-on-surface truncate">
                          {preset.label}
                        </span>
                        <span className="font-mono text-[10px] text-secondary shrink-0">
                          {preset.badge}
                        </span>
                      </span>
                      <span className="font-mono text-[10px] text-on-surface-muted truncate mt-0.5 block">
                        {preset.id}
                      </span>
                    </Button>
                  );
                })}
              </div>
            </div>

            <Input
              id="openrouter-model-id"
              label="Custom OpenRouter Model ID"
              type="text"
              value={modelInput}
              onChange={(e) => setModelInput(e.target.value)}
              placeholder={DEFAULT_OPENROUTER_MODEL}
              className="font-mono text-mono-sm"
            />

            <div className="flex flex-col gap-1.5">
              <label htmlFor="openrouter-api-key-input" className="font-label text-label-md text-on-surface">
                OpenRouter API Key (Browser Direct)
              </label>
              <div className="flex items-center gap-2">
                <Input
                  id="openrouter-api-key-input"
                  type={showKey ? 'text' : 'password'}
                  value={openRouterInput}
                  onChange={(e) => setOpenRouterInput(e.target.value)}
                  placeholder="sk-or-v1-..."
                  wrapperClassName="flex-1 min-w-0"
                  className="font-mono text-mono-sm"
                />
                <IconButton
                  type="button"
                  variant="outline"
                  size="md"
                  onClick={() => setShowKey((v) => !v)}
                  aria-label={showKey ? 'Hide API key' : 'Show API key'}
                  className="shrink-0"
                >
                  <span className="material-symbols-outlined text-[17px]" aria-hidden="true">
                    {showKey ? 'visibility_off' : 'visibility'}
                  </span>
                </IconButton>
              </div>
              <p className="text-body-md text-on-surface-muted">
                Calls <code className="font-mono text-mono-sm text-secondary">openrouter.ai/api/v1/chat/completions</code> directly from your browser with key stored in <code className="font-mono text-mono-sm text-secondary">localStorage</code>.
              </p>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <label htmlFor="gemini-api-key-input" className="font-label text-label-md text-on-surface">
                Google Gemini API Key
              </label>
              <span className="font-mono text-[11px] text-secondary">{DEFAULT_GEMINI_MODEL}</span>
            </div>
            <div className="flex items-center gap-2">
              <Input
                id="gemini-api-key-input"
                type={showKey ? 'text' : 'password'}
                value={geminiInput}
                onChange={(e) => setGeminiInput(e.target.value)}
                placeholder="AIzaSy..."
                wrapperClassName="flex-1 min-w-0"
                className="font-mono text-mono-sm"
              />
              <IconButton
                type="button"
                variant="outline"
                size="md"
                onClick={() => setShowKey((v) => !v)}
                aria-label={showKey ? 'Hide API key' : 'Show API key'}
                className="shrink-0"
              >
                <span className="material-symbols-outlined text-[17px]" aria-hidden="true">
                  {showKey ? 'visibility_off' : 'visibility'}
                </span>
              </IconButton>
            </div>
            <p className="text-body-md text-on-surface-muted">
              Stored locally in <code className="font-mono text-mono-sm text-secondary">localStorage</code>. Uses{' '}
              <code className="font-mono text-mono-sm text-on-primary-soft">{DEFAULT_GEMINI_MODEL}</code> for synthesis and UI generation. Without a key, the built-in local synthesizer runs automatically.
            </p>
          </div>
        )}
      </form>
    </Dialog>
  );
}
