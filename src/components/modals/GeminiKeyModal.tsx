import { useEffect, useState, type FormEvent } from 'react';
import {
  DEFAULT_GEMINI_MODEL,
  DEFAULT_OPENROUTER_MODEL,
  OPENROUTER_MODEL_PRESETS,
  type LlmProviderId,
} from '../../services/llmProvider';
import { useShallow } from 'zustand/react/shallow';
import { useStitchStore } from '../../store/useStitchStore';
import {
  Badge,
  Button,
  Card,
  Dialog,
  Icon,
  IconButton,
  Input,
  Tabs,
} from '../../design-system';

const FORM_ID = 'gemini-key-form';

export function GeminiKeyModal() {
  const formId = FORM_ID;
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
      size="md"
      closeLabel="Close AI Provider modal"
      headerIcon={
        <span className="w-8 h-8 rounded bg-surface-elevated border border-outline-strong flex items-center justify-center">
          <Icon name="brain" className="w-4 h-4 text-primary" />
        </span>
      }
      title="AI Model & Provider Engine"
      description={
        <span className="font-mono text-mono-sm text-on-surface-muted">
          Google Gemini or OpenRouter (NVIDIA Nemotron)
        </span>
      }
      footerClassName="justify-between"
      footer={
        <>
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
        </>
      }
    >
      <form id={formId} onSubmit={handleSubmit} className="flex flex-col gap-4">
        <Tabs<LlmProviderId>
          aria-label="AI model provider"
          value={provider}
          onChange={setProvider}
          variant="subtle"
          fullWidth
          options={[
            { value: 'openrouter', label: 'OpenRouter (Nemotron)' },
            { value: 'gemini', label: 'Google Gemini' },
          ]}
        />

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
                    <Card
                      key={preset.id}
                      variant="interactive"
                      padding="none"
                      aria-pressed={active}
                      onClick={() => setModelInput(preset.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setModelInput(preset.id);
                        }
                      }}
                      className={`p-2 rounded text-left ${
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
                    </Card>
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
              <Input
                id="openrouter-api-key-input"
                label="OpenRouter API Key (Browser Direct)"
                type={showKey ? 'text' : 'password'}
                value={openRouterInput}
                onChange={(e) => setOpenRouterInput(e.target.value)}
                placeholder="sk-or-v1-..."
                className="font-mono text-mono-sm"
                endIcon={
                  <IconButton
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setShowKey((v) => !v)}
                    aria-label={showKey ? 'Hide API key' : 'Show API key'}
                    className="w-6 h-6"
                  >
                    <Icon name={showKey ? 'eyeOff' : 'eye'} className="w-4 h-4" />
                  </IconButton>
                }
              />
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
              <span className="font-label text-label-md text-on-surface">
                Google Gemini API Key
              </span>
              <Badge variant="soft" tone="secondary">
                {DEFAULT_GEMINI_MODEL}
              </Badge>
            </div>
            <Input
              id="gemini-api-key-input"
              aria-label="Google Gemini API Key"
              type={showKey ? 'text' : 'password'}
              value={geminiInput}
              onChange={(e) => setGeminiInput(e.target.value)}
              placeholder="AIzaSy..."
              className="font-mono text-mono-sm"
              endIcon={
                <IconButton
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowKey((v) => !v)}
                  aria-label={showKey ? 'Hide API key' : 'Show API key'}
                  className="w-6 h-6"
                >
                  <Icon name={showKey ? 'eyeOff' : 'eye'} className="w-4 h-4" />
                </IconButton>
              }
            />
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
      </form>
    </Dialog>
  );
}
