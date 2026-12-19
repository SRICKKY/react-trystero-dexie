import type {
  ArrowElement,
  IconElement,
  Point,
  SketchElement,
  TextElement,
} from "../../../types/element";
import { isIconElement } from "../../../types/element";
import { fontString } from "../renderers/text";

export const BOUND_TEXT_PADDING = 16;
/** Soft wrap cap for labels on arrows (arrows themselves have no fill box). */
export const ARROW_LABEL_MAX_WIDTH = 320;

export type ShapeTextContainer = Extract<
  SketchElement,
  { type: "rectangle" | "ellipse" | "diamond" }
>;

export type TextContainer = ShapeTextContainer | ArrowElement | IconElement;

/** Gap between an icon and the label underneath it. */
export const ICON_LABEL_GAP = 8;

export function isShapeTextContainer(
  element: SketchElement,
): element is ShapeTextContainer {
  return (
    element.type === "rectangle" ||
    element.type === "ellipse" ||
    element.type === "diamond"
  );
}

export function isTextContainer(
  element: SketchElement,
): element is TextContainer {
  return (
    isShapeTextContainer(element) ||
    element.type === "arrow" ||
    isIconElement(element)
  );
}

export function findBoundText(
  containerId: string,
  elements: Iterable<SketchElement>,
): TextElement | null {
  for (const el of elements) {
    if (el.type === "text" && el.containerId === containerId) return el;
  }
  return null;
}

export function getBoundTextMaxWidth(container: TextContainer): number {
  if (container.type === "arrow") {
    return ARROW_LABEL_MAX_WIDTH;
  }
  if (container.type === "svg") {
    // Icon labels sit underneath, so they may be wider than the icon.
    return Math.max(160, Math.round(container.width * 2.5));
  }
  const { width } = container;
  if (container.type === "ellipse") {
    return Math.max(24, Math.round((width / 2) * Math.SQRT2) - BOUND_TEXT_PADDING * 2);
  }
  if (container.type === "diamond") {
    return Math.max(24, Math.round(width / 2) - BOUND_TEXT_PADDING * 2);
  }
  return Math.max(24, width - BOUND_TEXT_PADDING * 2);
}

export function getBoundTextMaxHeight(container: TextContainer): number {
  if (container.type === "arrow" || container.type === "svg") {
    return Number.POSITIVE_INFINITY;
  }
  const { height } = container;
  if (container.type === "ellipse") {
    return Math.max(24, Math.round((height / 2) * Math.SQRT2) - BOUND_TEXT_PADDING * 2);
  }
  if (container.type === "diamond") {
    return Math.max(24, Math.round(height / 2) - BOUND_TEXT_PADDING * 2);
  }
  return Math.max(24, height - BOUND_TEXT_PADDING * 2);
}

/** Absolute polyline for an arrow (element origin + local points). */
export function arrowGlobalPoints(arrow: ArrowElement): Point[] {
  return arrow.points.map((p) => ({ x: arrow.x + p.x, y: arrow.y + p.y }));
}

/** Midpoint of the arrow path (center vertex or mid of central segment). */
export function arrowLabelAnchor(arrow: ArrowElement): Point {
  const points = arrowGlobalPoints(arrow);
  if (points.length === 0) {
    return { x: arrow.x, y: arrow.y };
  }
  if (points.length === 1) return points[0]!;
  if (points.length % 2 === 1) {
    return points[Math.floor(points.length / 2)]!;
  }
  const i = points.length / 2 - 1;
  const a = points[i]!;
  const b = points[i + 1]!;
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

/** Drag farther than this (world px) when placing text → fixed wrap width. */
export const TEXT_AUTOWRAP_THRESHOLD = 36;

export function wrapText(
  text: string,
  font: string,
  maxWidth: number,
  measure: (line: string) => number = defaultMeasure(font),
): string {
  if (maxWidth <= 0) return text;
  const paragraphs = text.split("\n");
  const out: string[] = [];
  for (const paragraph of paragraphs) {
    if (!paragraph) {
      out.push("");
      continue;
    }
    const words = paragraph.split(/(\s+)/);
    let line = "";
    for (const word of words) {
      const next = line + word;
      if (line && measure(next) > maxWidth) {
        out.push(line.replace(/\s+$/, ""));
        line = word.replace(/^\s+/, "");
      } else {
        line = next;
      }
    }
    out.push(line.replace(/\s+$/, ""));
  }
  return out.join("\n");
}

function defaultMeasure(font: string): (line: string) => number {
  if (typeof document === "undefined") {
    return (line) => Math.max(1, line.length) * 10;
  }
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) return (line) => Math.max(1, line.length) * 10;
  ctx.font = font;
  return (line) => ctx.measureText(line.length ? line : " ").width;
}

export function measureWrappedText(
  element: Pick<
    TextElement,
    "text" | "fontSize" | "fontFamily" | "fontWeight" | "fontStyle"
  >,
  maxWidth: number | null,
  measureLine?: (line: string) => number,
): { text: string; width: number; height: number; lines: string[] } {
  const font = fontString(element as TextElement);
  const measure = measureLine ?? defaultMeasure(font);
  const wrapped =
    maxWidth != null && maxWidth > 0
      ? wrapText(element.text, font, maxWidth, measure)
      : element.text;
  const lines = wrapped.length ? wrapped.split("\n") : [""];
  let width = 0;
  for (const line of lines) {
    width = Math.max(width, measure(line.length ? line : " "));
  }
  const height = Math.max(element.fontSize, lines.length * element.fontSize * 1.3);
  return {
    text: wrapped,
    width: Math.max(width, 12),
    height,
    lines,
  };
}

/** Position and size a text element inside its container. */
export function layoutBoundText(
  container: TextContainer,
  text: TextElement,
  measureLine?: (line: string) => number,
): TextElement {
  if (container.type === "arrow") {
    return layoutArrowBoundText(container, text, measureLine);
  }
  if (container.type === "svg") {
    return layoutIconLabel(container, text, measureLine);
  }
  const maxWidth = getBoundTextMaxWidth(container);
  const maxHeight = getBoundTextMaxHeight(container);
  const metrics = measureWrappedText(text, maxWidth, measureLine);
  const width = Math.min(metrics.width, maxWidth);
  const height = Math.min(Math.max(metrics.height, text.fontSize * 1.3), maxHeight);
  const box = contentBox(container);
  const align = text.verticalAlign ?? "middle";
  let y = box.y + (box.height - height) / 2;
  if (align === "top") y = box.y;
  if (align === "bottom") y = box.y + box.height - height;
  return {
    ...text,
    containerId: container.id,
    textAlign: text.textAlign || "center",
    verticalAlign: align,
    width,
    height,
    x: box.x + (box.width - width) / 2,
    y,
    rotation: container.rotation,
    frameId: container.frameId ?? text.frameId,
  };
}

function layoutArrowBoundText(
  arrow: ArrowElement,
  text: TextElement,
  measureLine?: (line: string) => number,
): TextElement {
  const maxWidth = getBoundTextMaxWidth(arrow);
  const metrics = measureWrappedText(text, maxWidth, measureLine);
  const width = Math.min(metrics.width, maxWidth);
  const height = Math.max(metrics.height, text.fontSize * 1.3);
  const anchor = arrowLabelAnchor(arrow);
  return {
    ...text,
    containerId: arrow.id,
    textAlign: text.textAlign || "center",
    verticalAlign: text.verticalAlign ?? "middle",
    autoResize: true,
    width,
    height,
    x: anchor.x - width / 2,
    y: anchor.y - height / 2,
    rotation: 0,
    frameId: arrow.frameId ?? text.frameId,
  };
}

/** Centres an icon's label just below the icon. */
function layoutIconLabel(
  icon: IconElement,
  text: TextElement,
  measureLine?: (line: string) => number,
): TextElement {
  const maxWidth = getBoundTextMaxWidth(icon);
  const metrics = measureWrappedText(text, maxWidth, measureLine);
  const width = Math.min(metrics.width, maxWidth);
  const height = Math.max(metrics.height, text.fontSize * 1.3);
  return {
    ...text,
    containerId: icon.id,
    textAlign: "center",
    verticalAlign: "top",
    autoResize: true,
    width,
    height,
    x: icon.x + icon.width / 2 - width / 2,
    y: icon.y + icon.height + ICON_LABEL_GAP,
    rotation: 0,
    frameId: icon.frameId ?? text.frameId,
  };
}

function contentBox(container: ShapeTextContainer): {
  x: number;
  y: number;
  width: number;
  height: number;
} {
  const width = getBoundTextMaxWidth(container);
  const height = getBoundTextMaxHeight(container);
  return {
    x: container.x + (container.width - width) / 2,
    y: container.y + (container.height - height) / 2,
    width,
    height,
  };
}

export function syncBoundTextInMap(
  elements: Map<string, SketchElement>,
  containerIds: Iterable<string>,
): string[] {
  const dirty: string[] = [];
  for (const containerId of containerIds) {
    const container = elements.get(containerId);
    if (!container || !isTextContainer(container)) continue;
    const bound = findBoundText(containerId, elements.values());
    if (!bound) continue;
    const next = layoutBoundText(container, bound);
    elements.set(bound.id, next);
    dirty.push(bound.id);
  }
  return dirty;
}

export function boundTextIdsFor(
  elements: Iterable<SketchElement>,
  containerIds: Set<string>,
): string[] {
  const ids: string[] = [];
  for (const el of elements) {
    if (el.type === "text" && el.containerId && containerIds.has(el.containerId)) {
      ids.push(el.id);
    }
  }
  return ids;
}

export function containerCenter(container: TextContainer): Point {
  if (container.type === "arrow") return arrowLabelAnchor(container);
  return {
    x: container.x + container.width / 2,
    y: container.y + container.height / 2,
  };
}
