import { BaseEdge, getBezierPath, type Edge, type EdgeProps } from '@xyflow/react';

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
  const strokeColor = isSecondary ? '#5fed83' : '#08872b';

  return (
    <g className="react-flow__edge">
      {/* Subtle hairline halo */}
      <path
        d={edgePath}
        fill="none"
        stroke={strokeColor}
        strokeWidth={4}
        strokeOpacity={0.14}
        strokeLinecap="round"
      />
      {/* Base solid wire */}
      <BaseEdge
        id={id}
        path={edgePath}
        style={{
          stroke: strokeColor,
          strokeWidth: isSecondary ? 2 : 1.75,
          strokeOpacity: 0.85,
        }}
      />
      {/* Animated signal pulse */}
      <path
        d={edgePath}
        fill="none"
        stroke={isSecondary ? '#23ea57' : '#5fed83'}
        strokeWidth={1.5}
        strokeOpacity={0.9}
        className="stitch-edge-animated"
      />
    </g>
  );
}
