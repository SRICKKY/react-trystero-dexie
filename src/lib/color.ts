export function normalizeHex(value: string): string | null {
  const raw = value.trim().toLowerCase();
  const short = /^#([0-9a-f]{3})$/.exec(raw);
  if (short) {
    const [r, g, b] = short[1]!;
    return `#${r}${r}${g}${g}${b}${b}`;
  }
  const full = /^#([0-9a-f]{6})$/.exec(raw);
  return full ? `#${full[1]}` : null;
}

export function colorsMatch(a: string, b: string): boolean {
  if (a === b) return true;
  const left = normalizeHex(a);
  const right = normalizeHex(b);
  return left !== null && left === right;
}

function parseHex(value: string): { r: number; g: number; b: number } | null {
  const hex = normalizeHex(value);
  if (!hex) return null;
  const n = Number.parseInt(hex.slice(1), 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function rgbToHsl(
  r: number,
  g: number,
  b: number,
): { h: number; s: number; l: number } {
  const nr = r / 255;
  const ng = g / 255;
  const nb = b / 255;
  const max = Math.max(nr, ng, nb);
  const min = Math.min(nr, ng, nb);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === nr) h = (ng - nb) / d + (ng < nb ? 6 : 0);
  else if (max === ng) h = (nb - nr) / d + 2;
  else h = (nr - ng) / d + 4;
  return { h: h / 6, s, l };
}

function hueToRgb(p: number, q: number, t: number): number {
  let tone = t;
  if (tone < 0) tone += 1;
  if (tone > 1) tone -= 1;
  if (tone < 1 / 6) return p + (q - p) * 6 * tone;
  if (tone < 1 / 2) return q;
  if (tone < 2 / 3) return p + (q - p) * (2 / 3 - tone) * 6;
  return p;
}

function hslToRgb(
  h: number,
  s: number,
  l: number,
): { r: number; g: number; b: number } {
  if (s === 0) {
    const v = Math.round(l * 255);
    return { r: v, g: v, b: v };
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return {
    r: Math.round(hueToRgb(p, q, h + 1 / 3) * 255),
    g: Math.round(hueToRgb(p, q, h) * 255),
    b: Math.round(hueToRgb(p, q, h - 1 / 3) * 255),
  };
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.min(255, Math.max(0, Math.round(n)));
  return `#${[clamp(r), clamp(g), clamp(b)]
    .map((n) => n.toString(16).padStart(2, "0"))
    .join("")}`;
}

const SHADE_LIGHTNESS = [0.94, 0.82, 0.7, 0.58, 0.46, 0.34] as const;

/** Six tints/shades of a hex color, light → dark, for the color picker. */
export function shadesOf(
  hex: string,
  steps = SHADE_LIGHTNESS.length,
): string[] {
  const rgb = parseHex(hex);
  if (!rgb) return [];
  const hsl = rgbToHsl(rgb.r, rgb.g, rgb.b);
  const levels = SHADE_LIGHTNESS.slice(0, Math.max(2, steps));
  const saturation = hsl.s < 0.08 ? 0 : Math.max(hsl.s, 0.42);
  const unique: string[] = [];
  for (const lightness of levels) {
    const nextRgb = hslToRgb(hsl.h, saturation, lightness);
    const next = rgbToHex(nextRgb.r, nextRgb.g, nextRgb.b);
    if (!unique.some((color) => colorsMatch(color, next))) unique.push(next);
  }
  const current = normalizeHex(hex);
  if (current && !unique.some((color) => colorsMatch(color, current))) {
    const closest = levels.reduce(
      (best, lightness, index) => {
        const delta = Math.abs(lightness - hsl.l);
        return delta < best.delta ? { index, delta } : best;
      },
      { index: 0, delta: Infinity },
    );
    unique[closest.index] = current;
  }
  return unique;
}

export function pickerHex(value: string, fallback = "#fef08a"): string {
  return normalizeHex(value) ?? fallback;
}
