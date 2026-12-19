import type { FontFamily } from "../../types/element";
import { FONT_STACK } from "./renderers/style";

/** Web fonts behind the canvas families; the rest are system fonts. */
const WEB_FONTS: Partial<Record<FontFamily, string>> = {
  sketch: "Shantell Sans Variable",
  display: "Outfit Variable",
  script: "Dancing Script Variable",
  heading: "Lilita One",
};

const FACES = ["400", "700", "italic 400", "italic 700"] as const;
const pending = new Map<FontFamily, Promise<void>>();

/**
 * Downloads a family's web font so canvas text is measured and drawn with the
 * real glyphs. Browsers only fetch an @font-face when something uses it, and a
 * canvas draws with the fallback until the file arrives.
 */
export function loadCanvasFont(family: FontFamily): Promise<void> {
  const name = WEB_FONTS[family];
  if (!name || typeof document === "undefined" || !document.fonts?.load) {
    return Promise.resolve();
  }
  let loading = pending.get(family);
  if (!loading) {
    loading = Promise.all(
      FACES.map((face) => document.fonts.load(`${face} 16px "${name}"`)),
    ).then(
      () => undefined,
      () => undefined,
    );
    pending.set(family, loading);
  }
  return loading;
}

/** Preloads every canvas web font. */
export function loadCanvasFonts(): Promise<void> {
  return Promise.all(
    (Object.keys(FONT_STACK) as FontFamily[]).map(loadCanvasFont),
  ).then(() => undefined);
}
