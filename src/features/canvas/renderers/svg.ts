import type { SvgElement } from "../../../types/element";
import { withRotation } from "./style";

export function svgImageKey(elementId: string): string {
  return `svg:${elementId}`;
}

export function svgImageUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function escapeAttribute(value: string): string {
  return value.replace(/[&"<>]/g, (char) => `&#${char.charCodeAt(0)};`);
}

/**
 * The SVG an element draws. Icons that follow the stroke colour use
 * `currentColor`, which resolves to the `color` set on their root here.
 */
export function svgMarkup(element: SvgElement): string {
  if (element.icon?.color !== "stroke") return element.svg;
  return element.svg.replace(
    /^<svg\b/,
    `<svg color="${escapeAttribute(element.strokeColor)}"`,
  );
}

export function createSvgImage(
  element: SvgElement,
  onLoad?: () => void,
): HTMLImageElement {
  if (element.icon) {
    const entry = iconEntry(element);
    if (onLoad) {
      if (entry.ready) queueMicrotask(onLoad);
      else entry.image.addEventListener("load", onLoad, { once: true });
    }
    return entry.image;
  }
  const image = new Image();
  if (onLoad) image.onload = onLoad;
  image.decoding = "async";
  image.src = svgImageUrl(element.svg);
  return image;
}

/* Icons: one image per distinct SVG and colour, shared by every element that
 * draws it, plus bitmaps at power-of-two sizes so zooming does not make the
 * browser re-rasterise hundreds of SVGs every frame. */

/** Icons drawn larger than this on screen use the SVG directly. */
const MAX_BITMAP = 1024;
const MIN_BITMAP = 32;
/** Bitmap sizes kept per icon: the current one and its neighbour. */
const BITMAPS_PER_ICON = 2;

interface IconEntry {
  image: HTMLImageElement;
  ready: boolean;
  bitmaps: Map<number, HTMLCanvasElement>;
}

// Keyed by the element's SVG string, then colour, so lookups reuse the
// string's cached hash instead of hashing a new tinted string every frame.
const icons = new Map<string, Map<string, IconEntry>>();
const readyListeners = new Set<() => void>();

/** Called whenever an icon image finishes loading, so canvases can redraw. */
export function onIconImageReady(listener: () => void): () => void {
  readyListeners.add(listener);
  return () => readyListeners.delete(listener);
}

function iconEntry(element: SvgElement): IconEntry {
  const color = element.icon?.color === "stroke" ? element.strokeColor : "";
  let byColor = icons.get(element.svg);
  if (!byColor) {
    byColor = new Map();
    icons.set(element.svg, byColor);
  }
  let entry = byColor.get(color);
  if (!entry) {
    const image = new Image();
    image.decoding = "async";
    const created: IconEntry = { image, ready: false, bitmaps: new Map() };
    image.addEventListener(
      "load",
      () => {
        created.ready = true;
        for (const listener of readyListeners) listener();
      },
      { once: true },
    );
    image.src = svgImageUrl(svgMarkup(element));
    byColor.set(color, created);
    entry = created;
  }
  return entry;
}

/** Starts loading an icon's image; resolves once it can be drawn. */
export function loadIconImage(element: SvgElement): Promise<void> {
  const entry = iconEntry(element);
  if (entry.ready) return Promise.resolve();
  return new Promise((resolve) => {
    entry.image.addEventListener("load", () => resolve(), { once: true });
    entry.image.addEventListener("error", () => resolve(), { once: true });
  });
}

function bitmapSize(pixels: number): number | null {
  if (pixels > MAX_BITMAP) return null;
  return Math.max(MIN_BITMAP, 2 ** Math.ceil(Math.log2(Math.max(1, pixels))));
}

function iconBitmap(entry: IconEntry, size: number): HTMLCanvasElement | null {
  const cached = entry.bitmaps.get(size);
  if (cached) {
    // Most recently used last.
    entry.bitmaps.delete(size);
    entry.bitmaps.set(size, cached);
    return cached;
  }
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.drawImage(entry.image, 0, 0, size, size);
  entry.bitmaps.set(size, canvas);
  while (entry.bitmaps.size > BITMAPS_PER_ICON) {
    const oldest = entry.bitmaps.keys().next().value;
    if (oldest === undefined) break;
    entry.bitmaps.delete(oldest);
  }
  return canvas;
}

function drawIcon(
  ctx: CanvasRenderingContext2D,
  element: SvgElement,
  vector: boolean,
): void {
  const entry = iconEntry(element);
  if (!entry.ready) return;
  const { x, y, width, height } = element;
  if (!vector) {
    const transform = ctx.getTransform();
    const scale = Math.hypot(transform.a, transform.b);
    const size = bitmapSize(Math.max(width, height) * scale);
    const bitmap = size ? iconBitmap(entry, size) : null;
    if (bitmap) {
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(bitmap, x, y, width, height);
      return;
    }
  }
  ctx.drawImage(entry.image, x, y, width, height);
}

export function renderSvg(
  ctx: CanvasRenderingContext2D,
  element: SvgElement,
  image: CanvasImageSource | null,
  options?: { vector?: boolean },
): void {
  withRotation(ctx, element, () => {
    ctx.globalAlpha = element.opacity;
    if (element.icon) {
      drawIcon(ctx, element, options?.vector ?? false);
    } else if (image) {
      ctx.drawImage(image, element.x, element.y, element.width, element.height);
    }
  });
}

/** For tests: forget every cached icon image. */
export function resetIconImages(): void {
  icons.clear();
}
