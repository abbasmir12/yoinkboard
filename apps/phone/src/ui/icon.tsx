// Same 24px line-icon set as the desktop app (apps/desktop/renderer/icons.js), via react-native-svg.
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { C } from './theme';

type Shape =
  | { p: string }
  | { r: [x: number, y: number, w: number, h: number, rx: number] }
  | { c: [cx: number, cy: number, r: number] };

const ICONS: Record<string, Shape[]> = {
  mic: [{ r: [9, 3, 6, 11, 3] }, { p: 'M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7' }],
  clipboard: [{ r: [6, 4.5, 12, 16.5, 2.25] }, { p: 'M9 4.5h6v2.5H9zM9 11.5h6M9 15h4' }],
  image: [{ r: [3.5, 4.5, 17, 15, 2.5] }, { c: [9, 10, 1.5] }, { p: 'm20.5 15.5-4.5-4.5-8.5 8.5' }],
  text: [{ p: 'M5 6.5h14M5 11h14M5 15.5h9' }],
  wifi: [{ p: 'M2.5 9a14 14 0 0 1 19 0M5.75 12.5a9.5 9.5 0 0 1 12.5 0M9 16a4.6 4.6 0 0 1 6 0M12 19.5h.01' }],
  wifiOff: [{ p: 'M2.5 9a14 14 0 0 1 4.6-2.9M10.6 5.1A14 14 0 0 1 21.5 9M5.75 12.5a9.5 9.5 0 0 1 4-2.1M16 11a9.5 9.5 0 0 1 2.25 1.5M9 16a4.6 4.6 0 0 1 6 0M12 19.5h.01M3.5 3.5l17 17' }],
  laptop: [{ r: [4.5, 5, 15, 10.5, 1.75] }, { p: 'M2.5 18.5h19' }],
  qr: [{ r: [3.5, 3.5, 6.5, 6.5, 1.25] }, { r: [14, 3.5, 6.5, 6.5, 1.25] }, { r: [3.5, 14, 6.5, 6.5, 1.25] }, { p: 'M14 14h2.75v2.75H14zM20.5 14v.01M14 20.5h.01M17.5 20.5h3v-3' }],
  check: [{ p: 'M5 12.5 9.8 17 19 7.5' }],
  x: [{ p: 'M6.5 6.5l11 11M17.5 6.5l-11 11' }],
  alert: [{ p: 'M10.3 4.3 2.8 17.5A2 2 0 0 0 4.5 20.5h15a2 2 0 0 0 1.7-3L13.7 4.3a2 2 0 0 0-3.4 0zM12 9.5v4M12 17h.01' }],
  shield: [{ p: 'M12 3.5 5 6v5.5c0 4.2 3 7.8 7 9 4-1.2 7-4.8 7-9V6z' }, { p: 'm9 12 2.2 2.2L15.5 10' }],
  bolt: [{ p: 'M13 3 5 13.5h6L10 21l8-10.5h-6z' }],
  camera: [{ p: 'M4 8.5A2 2 0 0 1 6 6.5h1.5L9 4.5h6l1.5 2H18a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z' }, { c: [12, 13, 3.5] }],
  refresh: [{ p: 'M19.5 12a7.5 7.5 0 1 1-2.2-5.3M19.5 4.5V8h-3.5' }],
  chevronRight: [{ p: 'm9.5 6 6 6-6 6' }],
  chevronDown: [{ p: 'm6 9.5 6 6 6-6' }],
  copy: [{ r: [8.5, 8.5, 11.5, 11.5, 2.25] }, { p: 'M15.5 8.5V6.25A2.25 2.25 0 0 0 13.25 4h-7A2.25 2.25 0 0 0 4 6.25v7a2.25 2.25 0 0 0 2.25 2.25H8.5' }],
  share: [{ p: 'M12 15V3.5M7.5 8 12 3.5 16.5 8M5 12.5v6A2 2 0 0 0 7 20.5h10a2 2 0 0 0 2-2v-6' }],
  grid: [{ r: [4, 4, 6.5, 6.5, 1.5] }, { r: [13.5, 4, 6.5, 6.5, 1.5] }, { r: [4, 13.5, 6.5, 6.5, 1.5] }, { r: [13.5, 13.5, 6.5, 6.5, 1.5] }],
  unlink: [{ p: 'M9.5 14.5 7.7 16.3a3 3 0 0 1-4.2-4.2l2.8-2.8a3 3 0 0 1 4.2 0M14.5 9.5l1.8-1.8a3 3 0 0 1 4.2 4.2l-2.8 2.8a3 3 0 0 1-4.2 0M4 4l2 2M18 18l2 2' }],
  terminal: [{ r: [3, 4.5, 18, 15, 2.5] }, { p: 'm7 10 3 2.5L7 15M12.5 15h4.5' }],
  lock: [{ r: [5, 10.5, 14, 10, 2.25] }, { p: 'M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5' }],
  send: [{ p: 'M12 19V5.5M6.5 11 12 5.5l5.5 5.5' }],
};

export type IconName = keyof typeof ICONS;

export function Icon({ name, size = 18, color = C.text2, strokeWidth = 1.75 }: { name: IconName; size?: number; color?: string; strokeWidth?: number }) {
  const shapes = ICONS[name] ?? [];
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
      {shapes.map((s, i) =>
        'p' in s ? <Path key={i} d={s.p} /> : 'r' in s ? <Rect key={i} x={s.r[0]} y={s.r[1]} width={s.r[2]} height={s.r[3]} rx={s.r[4]} /> : <Circle key={i} cx={s.c[0]} cy={s.c[1]} r={s.c[2]} />,
      )}
    </Svg>
  );
}

/** Brand mark (same geometry as assets/brand/brand.mjs and the desktop logo). */
export function Logo({ size = 28, color = C.accent }: { size?: number; color?: string }) {
  const ink = C.bg; // cut-outs use the app background colour
  return (
    <Svg width={size} height={size} viewBox="262 228 532 532">
      <Rect x={296} y={255} width={329} height={480} rx={72} fill="none" stroke={color} strokeWidth={36} />
      <Rect x={410} y={294} width={102} height={35} rx={17.5} fill={color} />
      <Rect x={440} y={353} width={329} height={304} rx={62} fill={ink} />
      <Rect x={544} y={321} width={129} height={96} rx={46} fill={ink} />
      <Rect x={456} y={369} width={297} height={272} rx={46} fill={color} />
      <Rect x={560} y={337} width={97} height={64} rx={30} fill={color} />
      <Rect x={510} y={449} width={190} height={36} rx={18} fill={ink} />
      <Rect x={510} y={521} width={190} height={36} rx={18} fill={ink} />
    </Svg>
  );
}
