/**
 * ElevationSpark — a tiny elevation profile drawn from a normalised 0..1 series.
 *
 * It exists because "how hard does this climb?" is the question a photo cannot answer,
 * and it is legible at thumbnail size in a way a number is not. Decorative only: the
 * numeric gain sits next to it in text, so this is hidden from screen readers.
 */
import Svg, { Path } from 'react-native-svg';

interface ElevationSparkProps {
  /** normalised heights, 0..1, sampled start -> end */
  profile: number[];
  width: number;
  height: number;
  /** stroke colour — pass the active palette's accent */
  color: string;
  /** area fill under the line */
  fill: string;
  strokeWidth?: number;
}

export function ElevationSpark({
  profile,
  width,
  height,
  color,
  fill,
  strokeWidth = 1.6,
}: ElevationSparkProps) {
  if (profile.length < 2) return null;

  // Inset by the stroke so the peak and the baseline are not clipped.
  const pad = strokeWidth;
  const usableH = height - pad * 2;
  const step = width / (profile.length - 1);

  const points = profile.map((v, i) => {
    const clamped = Math.min(Math.max(v, 0), 1);
    return [i * step, pad + (1 - clamped) * usableH] as const;
  });

  const line = points.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(2)} ${y.toFixed(2)}`).join(' ');
  const area = `${line} L${width} ${height} L0 ${height} Z`;

  return (
    <Svg width={width} height={height} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Path d={area} fill={fill} />
      <Path d={line} stroke={color} strokeWidth={strokeWidth} fill="none" strokeLinejoin="round" strokeLinecap="round" />
    </Svg>
  );
}
