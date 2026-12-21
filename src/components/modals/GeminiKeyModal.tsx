import { type FormEvent, useEffect, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import {
  DEFAULT_GEMINI_MODEL,
  DEFAULT_OPENROUTER_MODEL,
  type LlmProviderId,
  OPENROUTER_MODEL_PRESETS,
} from '../../services/llmProvider';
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
    })),
  );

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

  useEffect(() => {
    if (!isGeminiModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeGeminiModal();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isGeminiModalOpen, closeGeminiModal]);

  if (!isGeminiModalOpen) return null;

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
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="ai-provider-key-title"
      className="fixed inset-0 z-50 bg-background/70 backdrop-blur-sm flex items-center justify-center p-gutter-md sm:p-gutter-lg"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeGeminiModal();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') closeGeminiModal();
      }}
    >
      <section className="w-full max-w-[540px] rounded-lg bg-surface-muted/95 backdrop-blur-xl border border-outline shadow-[0_24px_80px_rgba(0,0,0,0.8),0_0_48px_rgba(139,92,246,0.16)] flex flex-col overflow-hidden">
        <header className="px-gutter-lg py-4 border-b border-outline bg-surface/60 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded bg-surface-elevated border border-outline-strong flex items-center justify-center">
              <span
                className="material-symbols-outlined text-[18px] text-primary"
                aria-hidden="true"
              >
                neurology
              </span>
            </span>
            <div>
              <h1
                id="ai-provider-key-title"
                className="font-headline text-title-md text-on-background"
              >
                AI Model &amp; Provider Engine
              </h1>
              <p className="font-mono text-mono-sm text-on-surface-muted">
                Google Gemini or OpenRouter (NVIDIA Nemotron)
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={closeGeminiModal}
            aria-label="Close AI Provider modal"
            className="inline-flex items-center justify-center w-8 h-8 rounded bg-surface text-on-surface-muted border border-outline hover:text-on-surface hover:border-outline-strong"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              close
            </span>
          </button>
        </header>

        <form onSubmit={handleSubmit} className="p-gutter-lg flex flex-col gap-4">
          {/* Provider Switcher */}
          <div className="grid grid-cols-2 gap-2 p-1 rounded bg-surface border border-outline">
            <button
              type="button"
              onClick={() => setProvider('openrouter')}
              className={`px-3 py-2 rounded-sm font-label text-label-md flex items-center justify-center gap-1.5 transition-colors ${
                provider === 'openrouter'
                  ? 'bg-primary text-on-primary shadow-[0_0_16px_rgba(139,92,246,0.35)]'
                  : 'text-on-surface-muted hover:text-on-surface'
              }`}
            >
              <span>OpenRouter (Nemotron)</span>
            </button>
            <button
              type="button"
              onClick={() => setProvider('gemini')}
              className={`px-3 py-2 rounded-sm font-label text-label-md flex items-center justify-center gap-1.5 transition-colors ${
                provider === 'gemini'
                  ? 'bg-primary text-on-primary shadow-[0_0_16px_rgba(139,92,246,0.35)]'
                  : 'text-on-surface-muted hover:text-on-surface'
              }`}
            >
              <span>Google Gemini</span>
            </button>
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
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => setModelInput(preset.id)}
                        className={`p-2 rounded border text-left transition-colors ${
                          active
                            ? 'bg-surface-elevated border-secondary text-on-surface'
                            : 'bg-surface border-outline text-on-surface-muted hover:border-outline-strong'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-label text-[11px] text-on-surface truncate">
                            {preset.label}
                          </span>
                          <span className="font-mono text-[10px] text-secondary shrink-0">
                            {preset.badge}
                          </span>
                        </div>
                        <div className="font-mono text-[10px] text-on-surface-muted truncate mt-0.5">
                          {preset.id}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="openrouter-model-id"
                  className="font-label text-label-md text-on-surface"
                >
                  Custom OpenRouter Model ID
                </label>
                <input
                  id="openrouter-model-id"
                  type="text"
                  value={modelInput}
                  onChange={(e) => setModelInput(e.target.value)}
                  placeholder={DEFAULT_OPENROUTER_MODEL}
                  className="w-full px-3 py-2 rounded bg-surface text-on-surface placeholder-on-surface-muted border border-outline-strong font-mono text-mono-sm focus:border-secondary focus:ring-1 focus:ring-secondary focus:outline-none"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="openrouter-api-key-input"
                  className="font-label text-label-md text-on-surface"
                >
                  OpenRouter API Key (Browser Direct)
                </label>
                <div className="relative flex items-center">
                  <input
                    id="openrouter-api-key-input"
                    type={showKey ? 'text' : 'password'}
                    value={openRouterInput}
                    onChange={(e) => setOpenRouterInput(e.target.value)}
                    placeholder="sk-or-v1-..."
                    className="w-full pl-3 pr-10 py-2 rounded bg-surface text-on-surface placeholder-on-surface-muted border border-outline-strong font-mono text-mono-sm focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey((v) => !v)}
                    aria-label={showKey ? 'Hide API key' : 'Show API key'}
                    className="absolute right-2.5 text-on-surface-muted hover:text-on-surface"
                  >
                    <span className="material-symbols-outlined text-[17px]">
                      {showKey ? 'visibility_off' : 'visibility'}
                    </span>
                  </button>
                </div>
                <p className="text-body-md text-on-surface-muted">
                  Calls{' '}
                  <code className="font-mono text-mono-sm text-secondary">
                    openrouter.ai/api/v1/chat/completions
                  </code>{' '}
                  directly from your browser with key stored in{' '}
                  <code className="font-mono text-mono-sm text-secondary">localStorage</code>.
                </p>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="gemini-api-key-input"
                  className="font-label text-label-md text-on-surface"
                >
                  Google Gemini API Key
                </label>
                <span className="font-mono text-[11px] text-secondary">{DEFAULT_GEMINI_MODEL}</span>
              </div>
              <div className="relative flex items-center">
                <input
                  id="gemini-api-key-input"
                  type={showKey ? 'text' : 'password'}
                  value={geminiInput}
                  onChange={(e) => setGeminiInput(e.target.value)}
                  placeholder="AIzaSy..."
                  className="w-full pl-3 pr-10 py-2 rounded bg-surface text-on-surface placeholder-on-surface-muted border border-outline-strong font-mono text-mono-sm focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowKey((v) => !v)}
                  aria-label={showKey ? 'Hide API key' : 'Show API key'}
                  className="absolute right-2.5 text-on-surface-muted hover:text-on-surface"
                >
                  <span className="material-symbols-outlined text-[17px]">
                    {showKey ? 'visibility_off' : 'visibility'}
                  </span>
                </button>
              </div>
              <p className="text-body-md text-on-surface-muted">
                Stored locally in{' '}
                <code className="font-mono text-mono-sm text-secondary">localStorage</code>. Uses{' '}
                <code className="font-mono text-mono-sm text-on-primary-soft">
                  {DEFAULT_GEMINI_MODEL}
                </code>{' '}
                for synthesis and UI generation. Without a key, the built-in local synthesizer runs
                automatically.
              </p>
            </div>
          )}

          <div className="flex items-center justify-between pt-2 border-t border-outline">
            {geminiApiKey || openRouterApiKey ? (
              <button
                type="button"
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
                className="px-3 py-1.5 rounded bg-surface border border-outline font-label text-label-md text-error hover:border-error/50"
              >
                Clear Keys
              </button>
            ) : (
              <span className="font-mono text-[11px] text-on-surface-muted">
                Local fallback always available
              </span>
            )}

            <div className="flex items-center gap-gutter-sm">
              <button
                type="button"
                onClick={closeGeminiModal}
                className="px-4 py-2 rounded bg-surface text-on-surface border border-outline font-label text-label-md hover:border-outline-strong hover:bg-surface-elevated"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded bg-primary text-on-primary font-label text-label-md hover:bg-on-primary-soft shadow-[0_0_20px_rgba(139,92,246,0.45)]"
              >
                Save Provider Config
              </button>
            </div>
          </div>
        </form>
      </section>
    </div>
  );
}
