// Shared design tokens: same palette as the desktop app (neutral surfaces, one accent, no glow).
export const C = {
  bg: '#0B0B0F',
  surface: '#121217',
  surface2: '#18181F',
  surface3: '#1F1F28',
  line: 'rgba(255,255,255,0.07)',
  line2: 'rgba(255,255,255,0.12)',
  text: '#EDEDF2',
  text2: '#B9B9C6',
  muted: '#7F7F8E',
  accent: '#FF6B2C',
  ok: '#7AD19A',
  warn: '#E8B45A',
  bad: '#EF7B7B',
} as const;

export const R = { sm: 10, md: 14, lg: 18 } as const;

/** Hex colour with alpha (0..1), e.g. tint(phoneColour, 0.14). */
export function tint(hex: string, a: number): string {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((x) => x + x).join('') : h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
