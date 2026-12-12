import { useShallow } from 'zustand/react/shallow';
import { getAiProviderLabel, HEADER_COPY } from '../../content/uiCopy';
import { useStitchStore } from '../../store/useStitchStore';
import { Icon } from '../ui/Icon';

export interface AiProviderButtonProps {
  variant?: 'global' | 'workspace';
  className?: string;
}

export function AiProviderButton({
  variant = 'global',
  className = '',
}: AiProviderButtonProps) {
  const { geminiApiKey, openRouterApiKey, llmProvider, openGeminiModal } = useStitchStore(
    useShallow((s) => ({
      geminiApiKey: s.geminiApiKey,
      openRouterApiKey: s.openRouterApiKey,
      llmProvider: s.llmProvider,
      openGeminiModal: s.openGeminiModal,
    }))
  );

  const hasActiveAiKey =
    llmProvider === 'openrouter' ? Boolean(openRouterApiKey) : Boolean(geminiApiKey);
  const label = getAiProviderLabel(llmProvider, hasActiveAiKey);

  const sizingClass =
    variant === 'global'
      ? 'hidden sm:inline-flex h-9 px-2.5 text-[11px] hover:border-secondary focus-visible:ring-secondary'
      : 'inline-flex py-1.5 px-2.5 text-mono-sm hover:border-primary hover:bg-surface-elevated focus-visible:ring-primary';

  return (
    <button
      type="button"
      onClick={openGeminiModal}
      aria-label={`${HEADER_COPY.aiProviderAriaLabel} (${label})`}
      title={HEADER_COPY.aiProviderTitle}
      className={`items-center justify-center gap-1.5 rounded bg-surface text-on-surface border border-outline font-mono whitespace-nowrap transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 ${sizingClass} ${className}`.trim()}
    >
      <span
        className={`w-1.5 h-1.5 rounded-full shrink-0 ${
          hasActiveAiKey ? 'bg-success' : 'bg-on-surface-muted'
        }`}
        aria-hidden="true"
      />
      <Icon
        name="sparkles"
        className={`w-3.5 h-3.5 shrink-0 ${
          hasActiveAiKey ? 'text-secondary' : 'text-on-surface-muted'
        }`}
      />
      <span>{label}</span>
    </button>
  );
}
