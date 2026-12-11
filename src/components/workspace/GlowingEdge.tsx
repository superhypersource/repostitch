import { BaseEdge, getBezierPath, type Edge, type EdgeProps } from '@xyflow/react';
import { colors } from '../../design-system';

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
  const strokeColor = isSecondary ? colors.secondary.value : colors.primary.value;
  const pulseColor = isSecondary ? colors.onSecondarySoft.value : colors.onPrimarySoft.value;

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
        stroke={pulseColor}
        strokeWidth={1.75}
        strokeOpacity={0.9}
        className="stitch-edge-animated"
      />
    </g>
  );
}
