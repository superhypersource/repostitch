import { BaseEdge, type Edge, type EdgeProps, getBezierPath } from '@xyflow/react';

export type GlowingEdgeData = {
  accent?: 'primary' | 'secondary';
};

export type GlowingFlowEdge = Edge<GlowingEdgeData, 'glowingEdge'>;

export function GlowingEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  data,
}: EdgeProps<GlowingFlowEdge>) {
  const [edgePath] = getBezierPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
  });

  const isSecondary = data?.accent === 'secondary';
  const strokeColor = isSecondary ? '#06B6D4' : '#8B5CF6';

  return (
    <g className="react-flow__edge">
      {/* Diffused neon glow path */}
      <path
        d={edgePath}
        fill="none"
        stroke={strokeColor}
        strokeWidth={6}
        strokeOpacity={0.18}
        strokeLinecap="round"
      />
      {/* Base solid wire */}
      <BaseEdge
        id={id}
        path={edgePath}
        style={{
          stroke: strokeColor,
          strokeWidth: isSecondary ? 2.5 : 2,
          strokeOpacity: 0.75,
        }}
      />
      {/* Animated signal pulse */}
      <path
        d={edgePath}
        fill="none"
        stroke={isSecondary ? '#ACEDFF' : '#E9DDFF'}
        strokeWidth={1.75}
        strokeOpacity={0.9}
        className="stitch-edge-animated"
      />
    </g>
  );
}
