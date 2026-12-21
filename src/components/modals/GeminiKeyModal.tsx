import { useEffect, useState, type FormEvent } from 'react';
import {
  DEFAULT_CUSTOM_BASE_URL,
  DEFAULT_CUSTOM_MODEL,
  DEFAULT_GEMINI_MODEL,
  DEFAULT_OPENROUTER_MODEL,
  OPENAI_COMPATIBLE_PRESETS,
  OPENROUTER_MODEL_PRESETS,
  testOpenAiCompatibleConnection,
  validateCustomBaseUrl,
  type LlmProviderId,
  type OpenAiCompatibleConnectionResult,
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
    customBaseUrl,
    customModel,
    customApiKey,
    saveLlmSettings,
  } = useStitchStore(
    useShallow((s) => ({
      isGeminiModalOpen: s.isGeminiModalOpen,
      closeGeminiModal: s.closeGeminiModal,
      llmProvider: s.llmProvider,
      geminiApiKey: s.geminiApiKey,
      openRouterApiKey: s.openRouterApiKey,
      openRouterModel: s.openRouterModel,
      customBaseUrl: s.customBaseUrl,
      customModel: s.customModel,
      customApiKey: s.customApiKey,
      saveLlmSettings: s.saveLlmSettings,
    }))
  );

  const [provider, setProvider] = useState<LlmProviderId>(llmProvider);
  const [geminiInput, setGeminiInput] = useState(geminiApiKey ?? '');
  const [openRouterInput, setOpenRouterInput] = useState(openRouterApiKey ?? '');
  const [modelInput, setModelInput] = useState(openRouterModel || DEFAULT_OPENROUTER_MODEL);
  const [customBaseUrlInput, setCustomBaseUrlInput] = useState(
    customBaseUrl || DEFAULT_CUSTOM_BASE_URL
  );
  const [customModelInput, setCustomModelInput] = useState(customModel || '');
  const [customApiKeyInput, setCustomApiKeyInput] = useState(customApiKey ?? '');
  const [showKey, setShowKey] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [isTestingConnection, setIsTestingConnection] = useState(false);
  const [connectionResult, setConnectionResult] =
    useState<OpenAiCompatibleConnectionResult | null>(null);

  useEffect(() => {
    if (isGeminiModalOpen) {
      setProvider(llmProvider);
      setGeminiInput(geminiApiKey ?? '');
      setOpenRouterInput(openRouterApiKey ?? '');
      setModelInput(openRouterModel || DEFAULT_OPENROUTER_MODEL);
      setCustomBaseUrlInput(customBaseUrl || DEFAULT_CUSTOM_BASE_URL);
      setCustomModelInput(customModel || '');
      setCustomApiKeyInput(customApiKey ?? '');
      setValidationError(null);
      setConnectionResult(null);
    }
  }, [
    isGeminiModalOpen,
    llmProvider,
    geminiApiKey,
    openRouterApiKey,
    openRouterModel,
    customBaseUrl,
    customModel,
    customApiKey,
  ]);

  useEffect(() => {
    if (!isGeminiModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeGeminiModal();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isGeminiModalOpen, closeGeminiModal]);

  if (!isGeminiModalOpen) return null;

  const handleTestConnection = async () => {
    setValidationError(null);
    setConnectionResult(null);
    setIsTestingConnection(true);
    try {
      const result = await testOpenAiCompatibleConnection({
        baseUrl: customBaseUrlInput,
        apiKey: customApiKeyInput,
      });
      setConnectionResult(result);
      if (result.ok && result.normalizedBaseUrl) {
        setCustomBaseUrlInput(result.normalizedBaseUrl);
        if (!customModelInput.trim() && result.models.length > 0) {
          setCustomModelInput(result.models[0]);
        }
      }
    } finally {
      setIsTestingConnection(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setValidationError(null);

    let normalizedCustomUrl = customBaseUrl || DEFAULT_CUSTOM_BASE_URL;
    if (provider === 'openai-compatible') {
      const validated = validateCustomBaseUrl(customBaseUrlInput);
      if (!validated.ok) {
        setValidationError(validated.error);
        return;
      }
      if (!customModelInput.trim()) {
        setValidationError(
          `Enter a model ID (for example: ${DEFAULT_CUSTOM_MODEL}) before saving.`
        );
        return;
      }
      normalizedCustomUrl = validated.url;
    } else if (customBaseUrlInput.trim()) {
      const validated = validateCustomBaseUrl(customBaseUrlInput);
      if (validated.ok) {
        normalizedCustomUrl = validated.url;
      }
    }

    saveLlmSettings({
      provider,
      geminiApiKey: geminiInput.trim() || null,
      openRouterApiKey: openRouterInput.trim() || null,
      openRouterModel: modelInput.trim() || DEFAULT_OPENROUTER_MODEL,
      customBaseUrl: normalizedCustomUrl,
      customModel: customModelInput.trim(),
      customApiKey: customApiKeyInput.trim() || null,
    });
    closeGeminiModal();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-background/70 backdrop-blur-sm flex items-center justify-center p-gutter-md sm:p-gutter-lg"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeGeminiModal();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="ai-provider-key-title"
        className="w-full max-w-[580px] max-h-[90vh] rounded-lg bg-surface-muted/95 backdrop-blur-xl border border-outline shadow-[0_24px_80px_rgba(0,0,0,0.8),0_0_48px_rgba(139,92,246,0.16)] flex flex-col overflow-hidden"
      >
        <header className="px-gutter-lg py-4 border-b border-outline bg-surface/60 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded bg-surface-elevated border border-outline-strong flex items-center justify-center">
              <span className="material-symbols-outlined text-[18px] text-primary" aria-hidden="true">
                neurology
              </span>
            </span>
            <div>
              <h1 id="ai-provider-key-title" className="font-headline text-title-md text-on-background">
                AI Model &amp; Provider Engine
              </h1>
              <p className="font-mono text-mono-sm text-on-surface-muted">
                Google Gemini, OpenRouter, or Local / OpenAI-Compatible (Ollama)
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

        <form onSubmit={handleSubmit} className="p-gutter-lg overflow-y-auto flex flex-col gap-4">
          {/* Provider Switcher */}
          <div className="grid grid-cols-3 gap-1.5 p-1 rounded bg-surface border border-outline">
            <button
              type="button"
              onClick={() => {
                setProvider('openrouter');
                setValidationError(null);
              }}
              className={`px-2.5 py-2 rounded-sm font-label text-label-md flex items-center justify-center gap-1.5 transition-colors ${
                provider === 'openrouter'
                  ? 'bg-primary text-on-primary shadow-[0_0_16px_rgba(139,92,246,0.35)]'
                  : 'text-on-surface-muted hover:text-on-surface'
              }`}
            >
              <span>OpenRouter</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setProvider('gemini');
                setValidationError(null);
              }}
              className={`px-2.5 py-2 rounded-sm font-label text-label-md flex items-center justify-center gap-1.5 transition-colors ${
                provider === 'gemini'
                  ? 'bg-primary text-on-primary shadow-[0_0_16px_rgba(139,92,246,0.35)]'
                  : 'text-on-surface-muted hover:text-on-surface'
              }`}
            >
              <span>Google Gemini</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setProvider('openai-compatible');
                setValidationError(null);
              }}
              className={`px-2.5 py-2 rounded-sm font-label text-label-md flex items-center justify-center gap-1.5 transition-colors ${
                provider === 'openai-compatible'
                  ? 'bg-primary text-on-primary shadow-[0_0_16px_rgba(139,92,246,0.35)]'
                  : 'text-on-surface-muted hover:text-on-surface'
              }`}
            >
              <span>Local / Ollama</span>
            </button>
          </div>

          {provider === 'openrouter' ? (
            <div className="flex flex-col gap-3">
              <div className="flex flex-col gap-1.5">
                <label className="font-label text-label-md text-on-surface">
                  Nemotron &amp; OpenRouter Model Presets
                </label>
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
                <label htmlFor="openrouter-model-id" className="font-label text-label-md text-on-surface">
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
                <label htmlFor="openrouter-api-key-input" className="font-label text-label-md text-on-surface">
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
                  Calls <code className="font-mono text-mono-sm text-secondary">openrouter.ai/api/v1/chat/completions</code> directly from your browser with key stored in <code className="font-mono text-mono-sm text-secondary">localStorage</code>.
                </p>
              </div>
            </div>
          ) : provider === 'openai-compatible' ? (
            <div className="flex flex-col gap-3">
              <div className="flex flex-col gap-1.5">
                <label className="font-label text-label-md text-on-surface">
                  Local &amp; OpenAI-Compatible Server Presets
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                  {OPENAI_COMPATIBLE_PRESETS.map((preset) => {
                    const active = customBaseUrlInput.trim().replace(/\/+$/, '') === preset.baseUrl;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          setCustomBaseUrlInput(preset.baseUrl);
                          const matchesExistingPreset = OPENAI_COMPATIBLE_PRESETS.some(
                            (p) => p.defaultModel === customModelInput.trim()
                          );
                          if (!customModelInput.trim() || matchesExistingPreset) {
                            setCustomModelInput(preset.defaultModel);
                          }
                          setValidationError(null);
                          setConnectionResult(null);
                        }}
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
                        </div>
                        <div className="font-mono text-[10px] text-secondary truncate mt-0.5">
                          {preset.badge}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="custom-base-url-input" className="font-label text-label-md text-on-surface">
                    OpenAI-Compatible Base URL
                  </label>
                  <button
                    type="button"
                    disabled={isTestingConnection}
                    onClick={() => void handleTestConnection()}
                    className="px-2.5 py-1 rounded bg-surface border border-outline-strong font-mono text-[11px] text-secondary hover:border-secondary disabled:opacity-60"
                  >
                    {isTestingConnection ? 'Testing /models...' : 'Test Connection'}
                  </button>
                </div>
                <input
                  id="custom-base-url-input"
                  type="url"
                  value={customBaseUrlInput}
                  onChange={(e) => {
                    setCustomBaseUrlInput(e.target.value);
                    setValidationError(null);
                  }}
                  placeholder={DEFAULT_CUSTOM_BASE_URL}
                  className="w-full px-3 py-2 rounded bg-surface text-on-surface placeholder-on-surface-muted border border-outline-strong font-mono text-mono-sm focus:border-secondary focus:ring-1 focus:ring-secondary focus:outline-none"
                />
              </div>

              {connectionResult && (
                <div
                  role="status"
                  className={`p-2.5 rounded border font-mono text-[11px] flex flex-col gap-1.5 ${
                    connectionResult.ok
                      ? 'bg-success/10 border-success/40 text-success'
                      : 'bg-error/10 border-error/40 text-error'
                  }`}
                >
                  {connectionResult.ok ? (
                    <>
                      <span>
                        ✓ Connected to {connectionResult.normalizedBaseUrl}
                        {connectionResult.models.length > 0
                          ? ` (${connectionResult.models.length} model${connectionResult.models.length === 1 ? '' : 's'} found)`
                          : ' (reachable)'}
                      </span>
                      {connectionResult.models.length > 0 && (
                        <div className="flex flex-wrap gap-1 pt-0.5">
                          {connectionResult.models.slice(0, 8).map((m) => (
                            <button
                              key={m}
                              type="button"
                              onClick={() => {
                                setCustomModelInput(m);
                                setValidationError(null);
                              }}
                              className="px-2 py-0.5 rounded bg-surface border border-outline text-on-surface hover:border-secondary text-[10px]"
                            >
                              {m}
                            </button>
                          ))}
                        </div>
                      )}
                    </>
                  ) : (
                    <span>{connectionResult.error}</span>
                  )}
                </div>
              )}

              <div className="flex flex-col gap-1.5">
                <label htmlFor="custom-model-id-input" className="font-label text-label-md text-on-surface">
                  Model ID
                </label>
                <input
                  id="custom-model-id-input"
                  type="text"
                  value={customModelInput}
                  onChange={(e) => {
                    setCustomModelInput(e.target.value);
                    setValidationError(null);
                  }}
                  placeholder={DEFAULT_CUSTOM_MODEL}
                  className="w-full px-3 py-2 rounded bg-surface text-on-surface placeholder-on-surface-muted border border-outline-strong font-mono text-mono-sm focus:border-secondary focus:ring-1 focus:ring-secondary focus:outline-none"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="custom-api-key-input" className="font-label text-label-md text-on-surface">
                  Bearer Token / API Key (Optional)
                </label>
                <div className="relative flex items-center">
                  <input
                    id="custom-api-key-input"
                    type={showKey ? 'text' : 'password'}
                    value={customApiKeyInput}
                    onChange={(e) => setCustomApiKeyInput(e.target.value)}
                    placeholder="Leave blank for local Ollama / LM Studio"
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
                  Calls <code className="font-mono text-mono-sm text-secondary">&lt;baseUrl&gt;/chat/completions</code> directly from your browser with no API key required for local servers. For Ollama, start with{' '}
                  <code className="font-mono text-mono-sm text-secondary">OLLAMA_ORIGINS=&quot;*&quot;</code> so browser requests pass CORS.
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
                Stored locally in <code className="font-mono text-mono-sm text-secondary">localStorage</code>. Uses{' '}
                <code className="font-mono text-mono-sm text-on-primary-soft">{DEFAULT_GEMINI_MODEL}</code> for synthesis and UI generation. Without a key, the built-in local synthesizer runs automatically.
              </p>
            </div>
          )}

          {validationError && (
            <div
              role="alert"
              className="p-2.5 rounded bg-error/10 border border-error/40 font-mono text-[11px] text-error"
            >
              {validationError}
            </div>
          )}

          <div className="flex items-center justify-between pt-2 border-t border-outline">
            {(geminiApiKey || openRouterApiKey || customApiKey) ? (
              <button
                type="button"
                onClick={() => {
                  setGeminiInput('');
                  setOpenRouterInput('');
                  setCustomApiKeyInput('');
                  saveLlmSettings({
                    provider,
                    geminiApiKey: null,
                    openRouterApiKey: null,
                    openRouterModel: modelInput.trim() || DEFAULT_OPENROUTER_MODEL,
                    customBaseUrl: customBaseUrl || DEFAULT_CUSTOM_BASE_URL,
                    customModel: customModelInput.trim(),
                    customApiKey: null,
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
