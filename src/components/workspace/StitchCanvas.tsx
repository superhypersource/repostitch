import { useCallback, useEffect, useMemo, useState, type DragEvent } from 'react';
import {
  Background,
  BackgroundVariant,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Connection,
  type OnEdgesChange,
  type OnNodesChange,
  type Viewport,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { useShallow } from 'zustand/react/shallow';
import { useStitchStore } from '../../store/useStitchStore';
import { RepoNode, type RepoFlowNode } from './RepoNode';
import { MasterNode, type MasterFlowNode } from './MasterNode';
import { GlowingEdge, type GlowingFlowEdge } from './GlowingEdge';

const nodeTypes = {
  repoNode: RepoNode,
  masterNode: MasterNode,
};

const edgeTypes = {
  glowingEdge: GlowingEdge,
};

type StitchFlowNode = RepoFlowNode | MasterFlowNode;

export function StitchCanvasInner() {
  const {
    workspaceRepos,
    connections,
    nodePositions,
    hmrLatencyMs,
    canUndo,
    canRedo,
    isSharedReadOnly,
    canvasUndoToast,
    updateNodePosition,
    connectRepoToMaster,
    removeConnection,
    addRepoToCanvas,
    autoLayout,
    runStitch,
    undoCanvas,
    redoCanvas,
    dismissCanvasUndoToast,
  } = useStitchStore(
    useShallow((s) => ({
      workspaceRepos: s.workspaceRepos,
      connections: s.connections,
      nodePositions: s.nodePositions,
      hmrLatencyMs: s.hmrLatencyMs,
      canUndo: s.canvasUndoStack.length > 0,
      canRedo: s.canvasRedoStack.length > 0,
      isSharedReadOnly: s.isSharedReadOnly,
      canvasUndoToast: s.canvasUndoToast,
      updateNodePosition: s.updateNodePosition,
      connectRepoToMaster: s.connectRepoToMaster,
      removeConnection: s.removeConnection,
      addRepoToCanvas: s.addRepoToCanvas,
      autoLayout: s.autoLayout,
      runStitch: s.runStitch,
      undoCanvas: s.undoCanvas,
      redoCanvas: s.redoCanvas,
      dismissCanvasUndoToast: s.dismissCanvasUndoToast,
    }))
  );

  const { zoomIn, zoomOut, fitView } = useReactFlow();
  const [zoomPercent, setZoomPercent] = useState(100);
  const [showAddPopover, setShowAddPopover] = useState(false);
  const [repoInput, setRepoInput] = useState('');

  const nodes: StitchFlowNode[] = useMemo(() => {
    const repoNodes: RepoFlowNode[] = workspaceRepos.map((repo, idx) => ({
      id: repo.id,
      type: 'repoNode',
      position: nodePositions[repo.id] ?? { x: 24, y: 40 + idx * 128 },
      data: { repo },
    }));

    const selectedComponentsCount = workspaceRepos.reduce(
      (sum, r) => sum + r.components.filter((c) => c.selected && !c.isPlaceholder).length,
      0
    );

    const masterNode: MasterFlowNode = {
      id: 'stitched-frontend',
      type: 'masterNode',
      position: nodePositions['stitched-frontend'] ?? { x: 410, y: 156 },
      data: {
        linkedCount: connections.length,
        selectedComponentsCount,
        hmrLatencyMs,
      },
    };

    return [...repoNodes, masterNode];
  }, [workspaceRepos, nodePositions, connections.length, hmrLatencyMs]);

  const edges: GlowingFlowEdge[] = useMemo(
    () =>
      connections.map((conn) => ({
        id: conn.id,
        source: conn.source,
        target: conn.target,
        type: 'glowingEdge',
        data: { accent: conn.accent },
      })),
    [connections]
  );

  const onNodesChange: OnNodesChange<StitchFlowNode> = useCallback(
    (changes) => {
      if (isSharedReadOnly) return;
      for (const change of changes.getByType('position')) {
        if (change.position) {
          updateNodePosition(change.id, change.position);
        }
      }
    },
    [isSharedReadOnly, updateNodePosition]
  );

  const onEdgesChange: OnEdgesChange<GlowingFlowEdge> = useCallback(
    (changes) => {
      if (isSharedReadOnly) return;
      for (const change of changes.getByType('remove')) {
        removeConnection(change.id);
      }
    },
    [isSharedReadOnly, removeConnection]
  );

  const onConnect = useCallback(
    (connection: Connection) => {
      if (isSharedReadOnly) return;
      if (connection.source && connection.target === 'stitched-frontend') {
        connectRepoToMaster(connection.source);
      }
    },
    [isSharedReadOnly, connectRepoToMaster]
  );

  const onViewportChange = useCallback((viewport: Viewport) => {
    setZoomPercent(Math.round(viewport.zoom * 100));
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void fitView({ padding: 0.2, duration: 250 });
    }, 60);
    return () => clearTimeout(timer);
  }, [workspaceRepos.length, fitView]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (isSharedReadOnly) return;
      if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
      const key = e.key.toLowerCase();
      if (key === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          redoCanvas();
        } else {
          undoCanvas();
        }
      } else if (key === 'y' && !e.shiftKey) {
        e.preventDefault();
        redoCanvas();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isSharedReadOnly, undoCanvas, redoCanvas]);

  useEffect(() => {
    if (!canvasUndoToast) return;
    const timer = setTimeout(() => {
      dismissCanvasUndoToast();
    }, 6000);
    return () => clearTimeout(timer);
  }, [canvasUndoToast, dismissCanvasUndoToast]);

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    if (isSharedReadOnly) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    if (isSharedReadOnly) return;
    e.preventDefault();
    const repoSlug = e.dataTransfer.getData('application/repostitch-repo');
    if (repoSlug) {
      void addRepoToCanvas(repoSlug);
    }
  };

  const handleAddRepoSubmit = () => {
    if (!repoInput.trim()) return;
    void addRepoToCanvas(repoInput);
    setRepoInput('');
    setShowAddPopover(false);
  };

  return (
    <div
      className="relative flex-1 flex flex-col min-h-[460px] lg:min-h-0 bg-background"
      onDragOver={handleDragOver}
      onDrop={handleDrop}
    >
      <div className="flex-1 relative min-h-0">
        <div className="absolute inset-0">
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            edgeTypes={edgeTypes}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            onViewportChange={onViewportChange}
            nodesDraggable={!isSharedReadOnly}
            nodesConnectable={!isSharedReadOnly}
            elementsSelectable={!isSharedReadOnly}
            fitView
            fitViewOptions={{ padding: 0.2 }}
            minZoom={0.4}
            maxZoom={1.75}
            className="bg-background w-full h-full"
          >
            <Background
              variant={BackgroundVariant.Dots}
              gap={20}
              size={1}
              color="rgba(161, 161, 170, 0.22)"
            />
          </ReactFlow>
        </div>
      </div>

      {/* Inline Add Repo Popover */}
      {showAddPopover && (
        <div className="absolute bottom-16 right-4 z-30 w-80 p-3 rounded-md bg-surface/95 backdrop-blur-md border border-outline-strong shadow-[0_16px_40px_rgba(0,0,0,0.65)] flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="font-label text-label-md text-on-surface">Link GitHub Repository</span>
            <button
              type="button"
              aria-label="Close add repo popover"
              onClick={() => setShowAddPopover(false)}
              className="text-on-surface-muted hover:text-on-surface"
            >
              <span className="material-symbols-outlined text-[16px]">close</span>
            </button>
          </div>
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              autoFocus
              value={repoInput}
              onChange={(e) => setRepoInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleAddRepoSubmit();
                if (e.key === 'Escape') setShowAddPopover(false);
              }}
              placeholder="owner/repo or github.com/..."
              className="flex-1 min-w-0 px-2.5 py-1.5 rounded bg-surface-muted border border-outline font-mono text-mono-sm text-on-surface placeholder-on-surface-muted focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none"
            />
            <button
              type="button"
              onClick={handleAddRepoSubmit}
              className="px-3 py-1.5 rounded bg-primary text-on-primary font-label text-label-md hover:bg-on-primary-soft transition-colors duration-state-change ease-state-change"
            >
              Add
            </button>
          </div>
        </div>
      )}

      {/* Dismissible Undo Toast */}
      {canvasUndoToast && (
        <div
          role="status"
          aria-live="polite"
          className="absolute bottom-16 left-4 z-30 inline-flex items-center gap-2.5 px-3 py-2 rounded-md bg-surface/95 backdrop-blur-md border border-outline-strong shadow-[0_12px_32px_rgba(0,0,0,0.65)]"
        >
          <span className="font-mono text-mono-sm text-on-surface">{canvasUndoToast.message}</span>
          <button
            type="button"
            onClick={undoCanvas}
            className="px-2 py-0.5 rounded-sm bg-primary/20 border border-primary/50 font-label text-label-md text-on-primary-soft hover:bg-primary/30 transition-colors"
          >
            Undo
          </button>
          <button
            type="button"
            aria-label="Dismiss undo notification"
            onClick={dismissCanvasUndoToast}
            className="text-on-surface-muted hover:text-on-surface flex items-center"
          >
            <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
              close
            </span>
          </button>
        </div>
      )}

      {/* Bottom Bar: Zoom/Pan Controls (Left) + Floating Action Bar (Right) */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-gutter-md py-3 relative z-20 pointer-events-none">
        <div className="inline-flex items-center gap-1 p-1 rounded bg-surface border border-outline pointer-events-auto">
          <button
            type="button"
            aria-label="Zoom out"
            onClick={() => void zoomOut({ duration: 150 })}
            className="w-7 h-7 rounded-sm flex items-center justify-center text-on-surface-muted hover:text-on-surface hover:bg-surface-elevated"
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
              remove
            </span>
          </button>
          <span className="px-2 font-mono text-mono-sm text-on-surface tabular-nums">
            {zoomPercent}%
          </span>
          <button
            type="button"
            aria-label="Zoom in"
            onClick={() => void zoomIn({ duration: 150 })}
            className="w-7 h-7 rounded-sm flex items-center justify-center text-on-surface-muted hover:text-on-surface hover:bg-surface-elevated"
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
              add
            </span>
          </button>
          <button
            type="button"
            aria-label="Fit canvas"
            onClick={() => void fitView({ padding: 0.2, duration: 200 })}
            className="w-7 h-7 rounded-sm flex items-center justify-center text-on-surface-muted hover:text-on-surface hover:bg-surface-elevated"
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
              fit_screen
            </span>
          </button>
          <span className="w-px h-4 bg-outline mx-0.5" aria-hidden="true" />
          <button
            type="button"
            aria-label="Undo canvas change"
            title="Undo (Cmd/Ctrl+Z)"
            disabled={!canUndo || isSharedReadOnly}
            onClick={undoCanvas}
            className="w-7 h-7 rounded-sm flex items-center justify-center text-on-surface-muted hover:text-on-surface hover:bg-surface-elevated disabled:opacity-35 disabled:pointer-events-none"
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
              undo
            </span>
          </button>
          <button
            type="button"
            aria-label="Redo canvas change"
            title="Redo (Cmd/Ctrl+Shift+Z)"
            disabled={!canRedo || isSharedReadOnly}
            onClick={redoCanvas}
            className="w-7 h-7 rounded-sm flex items-center justify-center text-on-surface-muted hover:text-on-surface hover:bg-surface-elevated disabled:opacity-35 disabled:pointer-events-none"
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
              redo
            </span>
          </button>
        </div>

        <div className="inline-flex items-center gap-1.5 p-1.5 rounded-md bg-surface/95 border border-outline-strong shadow-[0_8px_24px_rgba(0,0,0,0.5)] pointer-events-auto">
          <button
            type="button"
            disabled={isSharedReadOnly}
            onClick={() => setShowAddPopover((v) => !v)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-surface-elevated text-on-surface border border-outline font-label text-label-md hover:border-outline-strong transition-colors duration-state-change ease-state-change disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <span>+ Add Repo</span>
          </button>
          <button
            type="button"
            disabled={isSharedReadOnly}
            onClick={() => {
              autoLayout();
              setTimeout(() => void fitView({ padding: 0.2, duration: 250 }), 40);
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-surface-elevated text-on-surface border border-outline font-label text-label-md hover:border-outline-strong transition-colors duration-state-change ease-state-change disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <span className="material-symbols-outlined text-[15px] text-on-surface-muted" aria-hidden="true">
              account_tree
            </span>
            <span>Auto-Layout</span>
          </button>
          <button
            type="button"
            disabled={isSharedReadOnly}
            onClick={runStitch}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-primary text-on-primary font-label text-label-md hover:bg-on-primary-soft transition-colors duration-state-change ease-state-change shadow-[0_0_16px_rgba(139,92,246,0.4)] disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
              play_arrow
            </span>
            <span>Run Stitch</span>
          </button>
        </div>
      </div>
    </div>
  );
}

export function StitchCanvas() {
  return (
    <ReactFlowProvider>
      <StitchCanvasInner />
    </ReactFlowProvider>
  );
}
