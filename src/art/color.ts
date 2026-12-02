/** Small colour helpers used by the procedural art and the material painters. */

export interface RGB { r: number; g: number; b: number }

export function hexToRgb(hex: string): RGB {
  let h = hex.replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h.slice(0, 6), 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

export function rgbToHex({ r, g, b }: RGB): string {
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}

export function mix(a: string, b: string, t: number): string {
  const x = hexToRgb(a);
  const y = hexToRgb(b);
  return rgbToHex({ r: x.r + (y.r - x.r) * t, g: x.g + (y.g - x.g) * t, b: x.b + (y.b - x.b) * t });
}

/** Warm highlight: lighten toward a creamy white. */
export function lighten(c: string, t: number): string {
  return mix(c, '#fffaf0', t);
}

/** Cool, slightly purple shadow (keeps shadows lively instead of grey). */
export function shade(c: string, t: number): string {
  const s = mix(c, '#3b2a4a', t * 0.85);
  return mix(s, '#000000', t * 0.12);
}

/** Line-art colour derived from the fill so outlines stay soft and coloured. */
export function outlineOf(c: string): string {
  return mix(shade(c, 0.62), '#4a2f2a', 0.35);
}

export function rgba(c: string, a: number): string {
  const { r, g, b } = hexToRgb(c);
  return `rgba(${r},${g},${b},${a})`;
}
