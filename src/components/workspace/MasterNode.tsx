import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import { useStitchStore } from '../../store/useStitchStore';
import { StatusDot } from '../../design-system';

export type MasterNodeData = {
  linkedCount: number;
  selectedComponentsCount: number;
  hmrLatencyMs: number;
};

export type MasterFlowNode = Node<MasterNodeData, 'masterNode'>;

export function MasterNode({ data }: NodeProps<MasterFlowNode>) {
  const designPresetId = useStitchStore((s) => s.designPresetId);
  const surfaceMode = useStitchStore((s) => s.surfaceMode);

  return (
    <article className="min-w-[220px] p-3.5 rounded-md bg-surface-elevated border border-secondary shadow-[0_0_28px_rgba(6,182,212,0.18)] flex flex-col gap-2.5 relative">
      <Handle
        type="target"
        position={Position.Left}
        className="!w-3 !h-3 !rounded-full !bg-secondary !border-2 !border-background"
      />
      <header className="flex items-center justify-between gap-2">
        <span className="font-label text-label-md text-on-background">Stitched Frontend</span>
        <StatusDot tone="success" label="Stitched frontend ready" />
      </header>
      <p className="font-mono text-mono-sm text-on-surface-muted">
        Vite + React · {designPresetId} · {surfaceMode}
      </p>
      <div className="pt-2 border-t border-outline flex flex-col gap-1">
        <span className="font-mono text-mono-sm text-secondary tabular-nums">
          {data.linkedCount} {data.linkedCount === 1 ? 'repo' : 'repos'} wired ·{' '}
          {data.selectedComponentsCount} modules
        </span>
        <span className="font-mono text-mono-sm text-on-surface-muted tabular-nums">
          Sync {data.hmrLatencyMs}ms
        </span>
      </div>
    </article>
  );
}
