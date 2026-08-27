/**
 * Icon — faithful port of the prototype's inline SVG icon map (the `I` object) to
 * react-native-svg. Each icon keeps the original 24x24 viewBox paths so the RN app
 * matches the HTML pixel-for-pixel. Stroke icons inherit `color`; per-primitive
 * `fill: true` handles the mixed/filled glyphs (star, more, filter dots).
 */
import Svg, { Circle, Line, Path, Polygon, Polyline, Rect } from 'react-native-svg';

import { useColors } from '@/state/ThemeContext';

type Prim =
  | { t: 'path'; d: string; fill?: boolean }
  | { t: 'circle'; cx: number; cy: number; r: number; fill?: boolean }
  | { t: 'line'; x1: number; y1: number; x2: number; y2: number }
  | { t: 'polyline'; points: string }
  | { t: 'polygon'; points: string; fill?: boolean }
  | { t: 'rect'; x: number; y: number; width: number; height: number; rx?: number };

interface IconDef {
  sw?: number; // default stroke width for this glyph
  prims: Prim[];
}

const ICONS = {
  bell: { prims: [{ t: 'path', d: 'M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9' }, { t: 'path', d: 'M13.7 21a2 2 0 0 1-3.4 0' }] },
  search: { prims: [{ t: 'circle', cx: 11, cy: 11, r: 7 }, { t: 'line', x1: 21, y1: 21, x2: 16.65, y2: 16.65 }] },
  compass: { prims: [{ t: 'circle', cx: 12, cy: 12, r: 9 }, { t: 'polygon', points: '16 8 13.5 13.5 8 16 10.5 10.5' }] },
  home: { prims: [{ t: 'path', d: 'M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z' }, { t: 'path', d: 'M9 22V12h6v10' }] },
  camera: { prims: [{ t: 'path', d: 'M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z' }, { t: 'circle', cx: 12, cy: 13, r: 4 }] },
  book: { prims: [{ t: 'path', d: 'M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z' }, { t: 'path', d: 'M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z' }] },
  user: { prims: [{ t: 'path', d: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2' }, { t: 'circle', cx: 12, cy: 7, r: 4 }] },
  heart: { prims: [{ t: 'path', d: 'M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 1 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8z' }] },
  comment: { prims: [{ t: 'path', d: 'M21 11.5a8.4 8.4 0 0 1-9 8.5 8.4 8.4 0 0 1-4-1L3 21l1.9-5.4a8.4 8.4 0 0 1-1-4 8.5 8.5 0 0 1 8.6-8.6h.5a8.48 8.48 0 0 1 8 8z' }] },
  bookmark: { prims: [{ t: 'path', d: 'M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z' }] },
  more: { prims: [{ t: 'circle', cx: 5, cy: 12, r: 1.6, fill: true }, { t: 'circle', cx: 12, cy: 12, r: 1.6, fill: true }, { t: 'circle', cx: 19, cy: 12, r: 1.6, fill: true }] },
  settings: { prims: [{ t: 'circle', cx: 12, cy: 12, r: 3 }, { t: 'path', d: 'M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z' }] },
  pin: { prims: [{ t: 'path', d: 'M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z' }, { t: 'circle', cx: 12, cy: 10, r: 3 }] },
  back: { prims: [{ t: 'line', x1: 19, y1: 12, x2: 5, y2: 12 }, { t: 'polyline', points: '12 19 5 12 12 5' }] },
  filter: { prims: [{ t: 'line', x1: 3, y1: 8, x2: 21, y2: 8 }, { t: 'line', x1: 3, y1: 16, x2: 21, y2: 16 }, { t: 'circle', cx: 9, cy: 8, r: 2.6, fill: true }, { t: 'circle', cx: 15, cy: 16, r: 2.6, fill: true }] },
  locate: { prims: [{ t: 'circle', cx: 12, cy: 12, r: 8 }, { t: 'line', x1: 12, y1: 1.5, x2: 12, y2: 5 }, { t: 'line', x1: 12, y1: 19, x2: 12, y2: 22.5 }, { t: 'line', x1: 1.5, y1: 12, x2: 5, y2: 12 }, { t: 'line', x1: 19, y1: 12, x2: 22.5, y2: 12 }, { t: 'circle', cx: 12, cy: 12, r: 2.3, fill: true }] },
  x: { prims: [{ t: 'line', x1: 18, y1: 6, x2: 6, y2: 18 }, { t: 'line', x1: 6, y1: 6, x2: 18, y2: 18 }] },
  star: { prims: [{ t: 'path', d: 'M12 2l2.9 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77 5.82 21l1.18-6.86-5-4.87 7.1-1.01z', fill: true }] },
  chevronRight: { prims: [{ t: 'polyline', points: '9 6 15 12 9 18' }] },
  sort: { prims: [{ t: 'polyline', points: '7 9 12 4 17 9' }, { t: 'polyline', points: '7 15 12 20 17 15' }] },
  plus: { sw: 2.4, prims: [{ t: 'line', x1: 12, y1: 5, x2: 12, y2: 19 }, { t: 'line', x1: 5, y1: 12, x2: 19, y2: 12 }] },
  check: { sw: 2.6, prims: [{ t: 'polyline', points: '20 6 9 17 4 12' }] },
  file: { prims: [{ t: 'path', d: 'M14 3v5h5' }, { t: 'path', d: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z' }, { t: 'path', d: 'M9 13h6M9 17h4' }] },
  expand: { prims: [{ t: 'polyline', points: '15 3 21 3 21 9' }, { t: 'polyline', points: '9 21 3 21 3 15' }, { t: 'line', x1: 21, y1: 3, x2: 14, y2: 10 }, { t: 'line', x1: 3, y1: 21, x2: 10, y2: 14 }] },
  calendar: { prims: [{ t: 'rect', x: 3, y: 4, width: 18, height: 18, rx: 2 }, { t: 'line', x1: 16, y1: 2, x2: 16, y2: 6 }, { t: 'line', x1: 8, y1: 2, x2: 8, y2: 6 }, { t: 'line', x1: 3, y1: 10, x2: 21, y2: 10 }] },
  users: { prims: [{ t: 'path', d: 'M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2' }, { t: 'circle', cx: 9, cy: 7, r: 4 }, { t: 'path', d: 'M23 21v-2a4 4 0 0 0-3-3.87' }, { t: 'path', d: 'M16 3.13a4 4 0 0 1 0 7.75' }] },
  clock: { prims: [{ t: 'circle', cx: 12, cy: 12, r: 9 }, { t: 'polyline', points: '12 7.5 12 12 15 13.5' }] },
  layers: { prims: [{ t: 'polygon', points: '12 2 2 7 12 12 22 7 12 2' }, { t: 'polyline', points: '2 17 12 22 22 17' }, { t: 'polyline', points: '2 12 12 17 22 12' }] },
  leaf: { prims: [{ t: 'path', d: 'M11 20A7 7 0 0 1 4 13C4 6 11 2 20 2c0 9-4 18-9 18z' }, { t: 'path', d: 'M4 20c3.5-4 5.5-6.5 8-11' }] },
  cloud: { prims: [{ t: 'path', d: 'M18 10h-1.26A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z' }] },
  waves: { prims: [{ t: 'path', d: 'M2 7c2 2 4 2 6 0s4-2 6 0 4 2 6 0M2 13c2 2 4 2 6 0s4-2 6 0 4 2 6 0M2 19c2 2 4 2 6 0s4-2 6 0 4 2 6 0' }] },
  firstAid: { prims: [{ t: 'rect', x: 3, y: 6, width: 18, height: 15, rx: 2 }, { t: 'line', x1: 12, y1: 11, x2: 12, y2: 17 }, { t: 'line', x1: 9, y1: 14, x2: 15, y2: 14 }, { t: 'path', d: 'M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2' }] },
  shield: { prims: [{ t: 'path', d: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z' }] },
  mail: { prims: [{ t: 'rect', x: 3, y: 5, width: 18, height: 14, rx: 2 }, { t: 'path', d: 'M3 7l9 6 9-6' }] },
  userPlus: { prims: [{ t: 'path', d: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2' }, { t: 'circle', cx: 9, cy: 7, r: 4 }, { t: 'line', x1: 19, y1: 8, x2: 19, y2: 14 }, { t: 'line', x1: 22, y1: 11, x2: 16, y2: 11 }] },
  download: { sw: 2.2, prims: [{ t: 'path', d: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4' }, { t: 'polyline', points: '7 10 12 15 17 10' }, { t: 'line', x1: 12, y1: 15, x2: 12, y2: 3 }] },
  shelter: { sw: 2.4, prims: [{ t: 'path', d: 'M3 10l9-7 9 7v10a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z' }] },
  alertTriangle: { sw: 2.4, prims: [{ t: 'path', d: 'M10.3 3.3 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.3a2 2 0 0 0-3.4 0z' }, { t: 'line', x1: 12, y1: 9, x2: 12, y2: 13.5 }, { t: 'line', x1: 12, y1: 17, x2: 12.01, y2: 17 }] },
  checkpoint: { sw: 2.4, prims: [{ t: 'path', d: 'M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z' }, { t: 'line', x1: 4, y1: 22, x2: 4, y2: 15 }] },
  clipboard: { prims: [{ t: 'path', d: 'M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2' }, { t: 'rect', x: 8, y: 2, width: 8, height: 4, rx: 1 }] },
  broadcast: { prims: [{ t: 'circle', cx: 12, cy: 12, r: 2 }, { t: 'path', d: 'M16.24 7.76a6 6 0 0 1 0 8.49M7.76 16.24a6 6 0 0 1 0-8.49M19.07 4.93a10 10 0 0 1 0 14.14M4.93 19.07a10 10 0 0 1 0-14.14' }] },
  copy: { prims: [{ t: 'rect', x: 9, y: 9, width: 13, height: 13, rx: 2 }, { t: 'path', d: 'M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1' }] },
  share: { prims: [{ t: 'circle', cx: 18, cy: 5, r: 3 }, { t: 'circle', cx: 6, cy: 12, r: 3 }, { t: 'circle', cx: 18, cy: 19, r: 3 }, { t: 'line', x1: 8.6, y1: 13.5, x2: 15.4, y2: 17.5 }, { t: 'line', x1: 15.4, y1: 6.5, x2: 8.6, y2: 10.5 }] },
  fileText: { prims: [{ t: 'path', d: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z' }, { t: 'polyline', points: '14 2 14 8 20 8' }] },
  info: { prims: [{ t: 'circle', cx: 12, cy: 12, r: 10 }, { t: 'line', x1: 12, y1: 16, x2: 12, y2: 12 }, { t: 'line', x1: 12, y1: 8, x2: 12.01, y2: 8 }] },
  lock: { prims: [{ t: 'rect', x: 3, y: 11, width: 18, height: 11, rx: 2 }, { t: 'path', d: 'M7 11V7a5 5 0 0 1 10 0v4' }] },
  qr: { prims: [{ t: 'rect', x: 3, y: 3, width: 7, height: 7, rx: 1 }, { t: 'rect', x: 14, y: 3, width: 7, height: 7, rx: 1 }, { t: 'rect', x: 3, y: 14, width: 7, height: 7, rx: 1 }, { t: 'path', d: 'M14 14h3v3M21 14v4h-4M17 21h.01' }] },
  arrowRight: { prims: [{ t: 'line', x1: 5, y1: 12, x2: 19, y2: 12 }, { t: 'polyline', points: '12 5 19 12 12 19' }] },
} satisfies Record<string, IconDef>;

export type IconName = keyof typeof ICONS;

interface IconProps {
  name: IconName;
  size?: number;
  color?: string;
  strokeWidth?: number;
}

export function Icon({ name, size = 24, color, strokeWidth }: IconProps) {
  // Defaulting inside the component rather than in the signature keeps the fallback
  // on the *active* palette — a default parameter would freeze it to one theme.
  const palette = useColors();
  const tint = color ?? palette.tprim;
  const def: IconDef = ICONS[name];
  const sw = strokeWidth ?? def.sw ?? 2;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      {def.prims.map((p, i) => {
        const strokeProps = { stroke: tint, strokeWidth: sw, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
        const filled = 'fill' in p && p.fill;
        const fillProps = filled ? { fill: tint, stroke: 'none' as const } : { fill: 'none' as const };
        switch (p.t) {
          case 'path':
            return <Path key={i} d={p.d} {...strokeProps} {...fillProps} />;
          case 'circle':
            return <Circle key={i} cx={p.cx} cy={p.cy} r={p.r} {...strokeProps} {...fillProps} />;
          case 'line':
            return <Line key={i} x1={p.x1} y1={p.y1} x2={p.x2} y2={p.y2} {...strokeProps} />;
          case 'polyline':
            return <Polyline key={i} points={p.points} {...strokeProps} fill="none" />;
          case 'polygon':
            return <Polygon key={i} points={p.points} {...strokeProps} {...fillProps} />;
          case 'rect':
            return <Rect key={i} x={p.x} y={p.y} width={p.width} height={p.height} rx={p.rx} {...strokeProps} {...fillProps} />;
        }
      })}
    </Svg>
  );
}
