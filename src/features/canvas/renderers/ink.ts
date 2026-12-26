import { DEFAULT_STYLE } from "../../../types/element";

/** The ink new elements start with, here and in the MCP tools. */
export const DEFAULT_INK = DEFAULT_STYLE.strokeColor;
/** Black inks saved before Open Color: the old default and palette ink. */
const LEGACY_INKS = ["#1c1917", "#273449"];
const INKS = new Set([DEFAULT_INK, ...LEGACY_INKS]);
/** What the inks show as on dark paper. Saved boards keep their own colour. */
export const DARK_PAPER_INK = "#e7e5e4";

function luminance(hex: string): number | null {
  const match = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!match) return null;
  const digits =
    match[1]!.length === 3
      ? [...match[1]!].map((c) => c + c).join("")
      : match[1]!;
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(digits.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

/** True for paper dark enough that default ink would disappear on it. */
export function isDarkPaper(paper: string): boolean {
  const value = luminance(paper);
  return value !== null && value < 0.18;
}

/**
 * The ink to draw with on `paper`: the black inks become light on dark paper;
 * every other colour stays as chosen.
 */
export function inkOnPaper(color: string, paper: string): string {
  return INKS.has(color.toLowerCase()) && isDarkPaper(paper)
    ? DARK_PAPER_INK
    : color;
}
