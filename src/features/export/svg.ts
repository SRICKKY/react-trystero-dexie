import type { SketchElement, TextElement } from "../../types/element";
import {
  DEFAULT_STYLE,
  ellipseArc,
  formatNoteDate,
  NOTE_PADDING,
} from "../../types/element";
import {
  selectionBounds,
  diamondPoints,
} from "../canvas/geometry/bounds";
import { FONT_STACK, cornerRadius, roughShapePasses } from "../canvas/renderers/style";
import { clippingFrame } from "../canvas/renderers/frame";
import { isClosedStroke } from "../canvas/renderers/freehand";
import { outlinePathData } from "../canvas/geometry/roughOutline";
import {
  penOutline,
  penPathData,
  sampleSmoothPolyline,
  withPressures,
  usesPenStroke,
  type PenKind,
  type PenPoint,
} from "../canvas/geometry/penStroke";
import {
  roughDiamondDrawable,
  roughEllipseDrawable,
  roughOpenDrawable,
  roughRectangleDrawable,
  roughStrokePathData,
} from "../canvas/geometry/roughjsStroke";
import { svgMarkup } from "../canvas/renderers/svg";
import { measureWrappedText } from "../canvas/geometry/boundText";
import {
  TEXT_BACKGROUND_PADDING,
  hasTextBackground,
  textBlockOffset,
  textWrapWidth,
} from "../canvas/renderers/text";
import {
  arrowTypeOf,
  elbowCornerRadius,
  elbowPathD,
  isElbowArrow,
} from "../canvas/geometry/elbow";
import { downloadBlob } from "./json";
import { parseLink } from "../links/linkUtils";
import type { Bounds } from "../canvas/geometry/bounds";

const PAD = 48;

export interface SvgExportOptions {
  bounds?: Bounds;
  transparent?: boolean;
  backgroundColor?: string;
  metadata?: string;
  padding?: number;
}

function esc(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function dash(style: SketchElement["strokeStyle"], width: number): string {
  if (style === "dashed") return `${width * 5} ${width * 3.5}`;
  if (style === "dotted") return `0.1 ${width * 2.4}`;
  return "none";
}

/** Uniform stroke, the same geometry the canvas strokes for an arrow. */
function strokeAttrs(el: SketchElement): string {
  return `fill="none" stroke="${esc(el.strokeColor)}" stroke-width="${el.strokeWidth}" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="${dash(el.strokeStyle, el.strokeWidth)}" opacity="${el.opacity}"${transform(el)}`;
}

/** SVG `d` matching `smoothPolylinePath`. */
function smoothPathD(points: { x: number; y: number }[]): string {
  if (points.length === 0) return "";
  const start = points[0]!;
  if (points.length === 1) {
    return `M ${start.x} ${start.y} L ${start.x + 0.1} ${start.y}`;
  }
  if (points.length === 2) {
    return `M ${start.x} ${start.y} L ${points[1]!.x} ${points[1]!.y}`;
  }
  const parts = [`M ${start.x} ${start.y}`];
  for (let i = 1; i < points.length - 1; i += 1) {
    const midX = (points[i]!.x + points[i + 1]!.x) / 2;
    const midY = (points[i]!.y + points[i + 1]!.y) / 2;
    parts.push(`Q ${points[i]!.x} ${points[i]!.y} ${midX} ${midY}`);
  }
  const last = points[points.length - 1]!;
  parts.push(`L ${last.x} ${last.y}`);
  return parts.join(" ");
}

function transform(el: SketchElement): string {
  if (!el.rotation) return "";
  const cx = el.x + el.width / 2;
  const cy = el.y + el.height / 2;
  return ` transform="rotate(${(el.rotation * 180) / Math.PI} ${cx} ${cy})"`;
}

function fill(el: SketchElement, patternId: string): string {
  if (el.fillStyle === "none" || el.backgroundColor === "transparent") {
    return "none";
  }
  if (el.fillStyle === "hachure" || el.fillStyle === "cross-hatch") {
    return `url(#${patternId})`;
  }
  return esc(el.backgroundColor);
}

function fillPattern(el: SketchElement, id: string): string {
  if (
    (el.fillStyle !== "hachure" && el.fillStyle !== "cross-hatch") ||
    el.backgroundColor === "transparent" ||
    el.type === "line" ||
    el.type === "arrow"
  ) {
    return "";
  }
  const crossHatch =
    el.fillStyle === "cross-hatch" ? " M-2 5 5 -2 M2 9 9 2" : "";
  return `<pattern id="${id}" width="7" height="7" patternUnits="userSpaceOnUse"><path d="M-2 2 5 9 M2 -2 9 5${crossHatch}" fill="none" stroke="${esc(el.backgroundColor)}" stroke-width="${Math.max(1, el.strokeWidth * 0.45)}" /></pattern>`;
}

function rectRadius(el: SketchElement): number {
  if (el.roundness === "sharp") return 0;
  if (el.type === "note" || el.type === "frame" || el.type === "embed") {
    return el.roundness === "soft" ? 16 : 10;
  }
  return el.roundness === "soft" ? 14 : 8;
}

function common(el: SketchElement, patternId: string): string {
  return `fill="${fill(el, patternId)}" stroke="${esc(el.strokeColor)}" stroke-width="${el.strokeWidth}" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="${dash(el.strokeStyle, el.strokeWidth)}" opacity="${el.opacity}"${transform(el)}`;
}

/** Pencil ink from perfect-freehand. The path is the ink, so it is filled. */
function penInkSvg(
  points: PenPoint[],
  size: number,
  kind: PenKind,
  el: SketchElement,
): string {
  const d = penPathData(penOutline(points, size, kind));
  if (!d) return "";
  return `<path d="${d}" fill="${esc(el.strokeColor)}" stroke="none" opacity="${el.opacity}"${transform(el)} />`;
}

function penInteriorSvg(
  points: PenPoint[],
  el: SketchElement,
  patternId: string,
): string {
  const painted = fill(el, patternId);
  if (painted === "none" || points.length === 0) return "";
  return `<path d="${outlinePathData(points)}" fill="${painted}" stroke="none" opacity="${el.opacity}"${transform(el)} />`;
}

/** Solid strokes as rough.js paths. The fill stays the geometric shape. */
function roughInkSvg(el: SketchElement, paths: string[]): string {
  return paths
    .map(
      (d) =>
        `<path d="${d}" fill="none" stroke="${esc(el.strokeColor)}" stroke-width="${el.strokeWidth}" stroke-linecap="round" stroke-linejoin="round" opacity="${el.opacity}"${transform(el)} />`,
    )
    .join("");
}

function filledShape(markup: string, el: SketchElement, patternId: string): string {
  const painted = fill(el, patternId);
  if (painted === "none") return "";
  return markup.replace('fill="__FILL__"', `fill="${painted}"`);
}

/** Dashed rough shapes keep the sine-wave passes. Solid strokes use rough.js. */
function roughSvg(el: SketchElement, patternId: string): string | null {
  if (usesPenStroke(el)) return null;
  const passes = roughShapePasses(el);
  if (!passes) return null;
  return passes
    .map((pass, i) => {
      const attrs = common(el, patternId);
      return `<path d="${outlinePathData(pass)}" ${i === 0 ? attrs : attrs.replace(/^fill="[^"]*"/, 'fill="none"')} />`;
    })
    .join("");
}

/** The canvas's `drawArrowhead`: an open chevron, a filled triangle or a dot. */
function arrowheadSvg(
  el: SketchElement,
  from: { x: number; y: number },
  to: { x: number; y: number },
  kind: string,
): string {
  if (kind === "none") return "";
  const size = Math.max(10, el.strokeWidth * 4);
  const color = esc(el.strokeColor);
  if (kind === "dot") {
    return `<circle cx="${to.x}" cy="${to.y}" r="${Math.max(2, size / 3)}" fill="${color}" stroke="none" />`;
  }
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  const ax = to.x - size * Math.cos(angle - Math.PI / 7);
  const ay = to.y - size * Math.sin(angle - Math.PI / 7);
  const bx = to.x - size * Math.cos(angle + Math.PI / 7);
  const by = to.y - size * Math.sin(angle + Math.PI / 7);
  if (kind === "triangle") {
    return `<path d="M${to.x} ${to.y} L${ax} ${ay} L${bx} ${by} Z" fill="${color}" stroke="${color}" stroke-width="${el.strokeWidth}" stroke-linejoin="round" />`;
  }
  return `<path d="M${to.x} ${to.y} L${ax} ${ay} M${to.x} ${to.y} L${bx} ${by}" fill="none" stroke="${color}" stroke-width="${el.strokeWidth}" stroke-linecap="round" />`;
}

function elementToSvg(el: SketchElement, patternId: string): string {
  const rough = roughSvg(el, patternId);
  if (rough) return rough;
  switch (el.type) {
    case "rectangle":
      if (usesPenStroke(el)) {
        const radius = cornerRadius(el.width, el.height, el.roundness ?? "round");
        return (
          filledShape(
            `<rect x="${el.x}" y="${el.y}" width="${el.width}" height="${el.height}" rx="${radius}" fill="__FILL__" stroke="none" opacity="${el.opacity}"${transform(el)} />`,
            el,
            patternId,
          ) + roughInkSvg(el, roughStrokePathData(roughRectangleDrawable(el)))
        );
      }
      return `<rect x="${el.x}" y="${el.y}" width="${el.width}" height="${el.height}" rx="${rectRadius(el)}" ${common(el, patternId)} />`;
    case "ellipse": {
      const arc = ellipseArc(el);
      if (arc) {
        const d = ellipseArcPath(el, arc);
        if (usesPenStroke(el)) {
          return (
            filledShape(
              `<path d="${d}" fill="__FILL__" stroke="none" opacity="${el.opacity}"${transform(el)} />`,
              el,
              patternId,
            ) + roughInkSvg(el, roughStrokePathData(roughEllipseDrawable(el)))
          );
        }
        return `<path d="${d}" ${common(el, patternId)} />`;
      }
      if (usesPenStroke(el)) {
        return (
          filledShape(
            `<ellipse cx="${el.x + el.width / 2}" cy="${el.y + el.height / 2}" rx="${el.width / 2}" ry="${el.height / 2}" fill="__FILL__" stroke="none" opacity="${el.opacity}"${transform(el)} />`,
            el,
            patternId,
          ) + roughInkSvg(el, roughStrokePathData(roughEllipseDrawable(el)))
        );
      }
      return `<ellipse cx="${el.x + el.width / 2}" cy="${el.y + el.height / 2}" rx="${el.width / 2}" ry="${el.height / 2}" ${common(el, patternId)} />`;
    }
    case "diamond": {
      const pts = diamondPoints(el)
        .map((p) => `${p.x},${p.y}`)
        .join(" ");
      if (usesPenStroke(el)) {
        return (
          filledShape(
            `<polygon points="${pts}" fill="__FILL__" stroke="none" opacity="${el.opacity}"${transform(el)} />`,
            el,
            patternId,
          ) + roughInkSvg(el, roughStrokePathData(roughDiamondDrawable(el)))
        );
      }
      return `<polygon points="${pts}" ${common(el, patternId)} />`;
    }
    case "line": {
      const world = el.points.map((p) => ({ x: el.x + p.x, y: el.y + p.y }));
      if (usesPenStroke(el)) {
        return roughInkSvg(el, roughStrokePathData(roughOpenDrawable(world, el)));
      }
      const pts = el.points.map((p) => `${el.x + p.x},${el.y + p.y}`).join(" ");
      return `<polyline points="${pts}" ${strokeAttrs(el)} />`;
    }
    case "arrow": {
      const world = el.points.map((p) => ({ x: el.x + p.x, y: el.y + p.y }));
      const heads =
        world.length >= 2
          ? `<g opacity="${el.opacity}"${transform(el)}>${arrowheadSvg(
              el,
              world[world.length - 2]!,
              world[world.length - 1]!,
              el.endArrowhead,
            )}${arrowheadSvg(el, world[1]!, world[0]!, el.startArrowhead)}</g>`
          : "";
      if (isElbowArrow(el)) {
        const d = elbowPathD(world, elbowCornerRadius(el));
        return `<path d="${d}" ${strokeAttrs(el)} />${heads}`;
      }
      if (arrowTypeOf(el) === "sharp") {
        const pts = el.points.map((p) => `${el.x + p.x},${el.y + p.y}`).join(" ");
        return `<polyline points="${pts}" ${strokeAttrs(el)} />${heads}`;
      }
      return `<path d="${smoothPathD(world)}" ${strokeAttrs(el)} />${heads}`;
    }
    case "freehand": {
      const world = el.points.map((p) => ({ x: el.x + p.x, y: el.y + p.y }));
      const pts = world.map((p) => `${p.x},${p.y}`).join(" ");
      const region = Boolean(el.fillParentId || el.fillClip);
      const filled =
        el.points.length >= 3 &&
        el.fillStyle !== "none" &&
        el.backgroundColor !== "transparent";
      if (filled && region) {
        return `<polygon points="${pts}" fill="${fill(el, patternId)}" stroke="none" opacity="${el.opacity}"${transform(el)} />`;
      }
      if (usesPenStroke(el)) {
        const sampled = sampleSmoothPolyline(withPressures(world, el.pressures));
        const closed = filled && isClosedStroke(el.points);
        return (
          (closed ? penInteriorSvg(sampled, el, patternId) : "") +
          penInkSvg(sampled, el.strokeWidth, closed ? "outline" : "stroke", el)
        );
      }
      if (filled && isClosedStroke(el.points)) {
        const outline = `<polyline points="${pts}" fill="none" stroke="${esc(el.strokeColor)}" stroke-width="${el.strokeWidth}" stroke-linecap="round" stroke-linejoin="round" opacity="${el.opacity}"${transform(el)} />`;
        return `<polygon points="${pts}" fill="${fill(el, patternId)}" stroke="none" opacity="${el.opacity}"${transform(el)} />${outline}`;
      }
      return `<polyline points="${pts}" fill="none" stroke="${esc(el.strokeColor)}" stroke-width="${el.strokeWidth}" stroke-linecap="round" stroke-linejoin="round" opacity="${el.opacity}"${transform(el)} />`;
    }
    case "text":
      return textSvg(el);
    case "note": {
      const body = textSvg({
        ...el,
        type: "text",
        x: el.x + NOTE_PADDING,
        y: el.y + NOTE_PADDING,
        strokeColor: "#1c1917",
        fillStyle: "none",
      });
      const date = el.createdAt
        ? `<text x="${el.x + el.width - NOTE_PADDING}" y="${el.y + el.height - 10}" font-family="ui-sans-serif, system-ui, sans-serif" font-size="11" fill="#1c1917" fill-opacity="0.55" text-anchor="end"${transform(el)}>${esc(formatNoteDate(el.createdAt))}</text>`
        : "";
      return `<rect x="${el.x}" y="${el.y}" width="${el.width}" height="${el.height}" rx="${rectRadius(el)}" ${common(el, patternId)} />${body}${date}`;
    }
    case "frame":
      return `<rect x="${el.x}" y="${el.y}" width="${el.width}" height="${el.height}" rx="${rectRadius(el)}" ${common(el, patternId)} /><text x="${el.x}" y="${el.y - 6}" font-family="ui-sans-serif, system-ui, sans-serif" font-size="13" font-weight="500" fill="${esc(el.strokeColor)}"${transform(el)}>${esc(el.name)}</text>`;
    case "embed":
      return `<rect x="${el.x}" y="${el.y}" width="${el.width}" height="${el.height}" rx="${rectRadius(el)}" ${common(el, patternId)} /><text x="${el.x + 8}" y="${el.y + 18}" font-family="ui-sans-serif, system-ui, sans-serif" font-size="12" font-weight="500" fill="${esc(el.strokeColor)}"${transform(el)}>${esc(el.url || "Web embed")}</text>`;
    case "image":
      return `<rect x="${el.x}" y="${el.y}" width="${el.width}" height="${el.height}" fill="#e7e5e4" ${transform(el)} />`;
    case "svg":
      return `<image x="${el.x}" y="${el.y}" width="${el.width}" height="${el.height}" href="data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgMarkup(el))}" opacity="${el.opacity}"${el.icon ? ` data-icon="${esc(el.icon.id)}"` : ""}${transform(el)} />`;
    default:
      return "";
  }
}

function textSvg(el: TextElement): string {
  const fontFamily = FONT_STACK[el.fontFamily] ?? FONT_STACK.sans;
  const fontStyle = el.fontStyle === "italic" ? "italic" : "normal";
  const maxWidth = textWrapWidth(el);
  const { lines } = measureWrappedText(el, maxWidth);
  const lineHeight = el.fontSize * 1.3;
  let x = el.x;
  let anchor = "start";
  if (el.textAlign === "center") {
    x = el.x + el.width / 2;
    anchor = "middle";
  }
  if (el.textAlign === "right") {
    x = el.x + el.width;
    anchor = "end";
  }
  // Half-leading centres each line in its line box, as the canvas does.
  const contentTop = el.y + textBlockOffset(el);
  const baseline = contentTop + (lineHeight - el.fontSize) / 2 + el.fontSize;
  // Each line gets its own y: an empty tspan loses a relative dy, which
  // dropped blank lines.
  const tspans = lines
    .map((line, i) =>
      line
        ? `<tspan x="${x}" y="${baseline + i * lineHeight}">${esc(line)}</tspan>`
        : "",
    )
    .join("");
  const pad = TEXT_BACKGROUND_PADDING;
  const background = hasTextBackground(el)
    ? `<rect x="${el.x - pad}" y="${el.y - pad / 2}" width="${el.width + pad * 2}" height="${el.height + pad}" rx="3" fill="${esc(el.backgroundColor)}" opacity="${el.opacity}"${transform(el)} />`
    : "";
  return `${background}<text x="${x}" y="${baseline}" font-family="${esc(fontFamily)}" font-size="${el.fontSize}" font-weight="${el.fontWeight === "bold" ? 700 : 400}" font-style="${fontStyle}" fill="${esc(el.strokeColor)}" text-anchor="${anchor}" opacity="${el.opacity}"${transform(el)}>${tspans}</text>`;
}

export function createSvg(
  elements: SketchElement[],
  options: SvgExportOptions = {},
): string {
  const bounds = options.bounds ??
    selectionBounds(elements) ?? {
      x: 0,
      y: 0,
      width: 800,
      height: 600,
    };
  const padding = options.padding ?? PAD;
  const x = bounds.x - padding;
  const y = bounds.y - padding;
  const w = bounds.width + padding * 2;
  const h = bounds.height + padding * 2;
  const ordered = [...elements].sort((a, b) => a.zIndex - b.zIndex);
  const byId = new Map(elements.map((element) => [element.id, element]));
  const clips = new Map<string, string>();
  const body = ordered
    .map((element, index) => {
      const svg = withWebLink(
        element,
        elementToSvg(element, `fill-pattern-${index}`),
      );
      const frame = clippingFrame(element, byId);
      if (!frame || !svg) return svg;
      const id = `frame-clip-${frame.id.replace(/[^\w-]/g, "")}`;
      if (!clips.has(frame.id)) {
        clips.set(
          frame.id,
          `<clipPath id="${id}"><rect x="${frame.x}" y="${frame.y}" width="${frame.width}" height="${frame.height}" rx="${rectRadius(frame)}"${transform(frame)} /></clipPath>`,
        );
      }
      return `<g clip-path="url(#${id})">${svg}</g>`;
    })
    .join("\n");
  const patterns = ordered
    .map((element, index) => fillPattern(element, `fill-pattern-${index}`))
    .filter(Boolean)
    .join("\n");

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} ${y} ${w} ${h}" width="${w}" height="${h}">
  ${options.metadata ? `<metadata>${esc(options.metadata)}</metadata>` : ""}
  ${options.transparent ? "" : `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${esc(options.backgroundColor ?? "#f3efe7")}"/>`}
  <defs>
    ${patterns}
    ${[...clips.values()].join("\n    ")}
    <marker id="arrowhead" markerWidth="10" markerHeight="7" refX="9" refY="3.5" orient="auto">
      <polygon points="0 0, 10 3.5, 0 7" fill="${DEFAULT_STYLE.strokeColor}" />
    </marker>
  </defs>
  ${body}
</svg>`;
  return svg;
}

/** Elements with a web link stay clickable in the SVG. */
function withWebLink(element: SketchElement, svg: string): string {
  const parsed = svg ? parseLink(element.link) : null;
  if (parsed?.kind !== "web") return svg;
  return `<a href="${esc(parsed.url)}" target="_blank" rel="noopener noreferrer">${svg}</a>`;
}

export function exportSvg(
  elements: SketchElement[],
  filename: string,
  options: SvgExportOptions = {},
): void {
  downloadBlob(
    filename,
    new Blob([createSvg(elements, options)], { type: "image/svg+xml" }),
  );
}

/** An ellipse's pie slice as SVG path data: centre, out along the arc, back. */
function ellipseArcPath(
  el: { x: number; y: number; width: number; height: number },
  arc: { start: number; end: number },
): string {
  const cx = el.x + el.width / 2;
  const cy = el.y + el.height / 2;
  const rx = Math.abs(el.width / 2);
  const ry = Math.abs(el.height / 2);
  const point = (angle: number) =>
    `${cx + Math.cos(angle) * rx} ${cy + Math.sin(angle) * ry}`;
  const large = arc.end - arc.start > Math.PI ? 1 : 0;
  return `M ${cx} ${cy} L ${point(arc.start)} A ${rx} ${ry} 0 ${large} 1 ${point(arc.end)} Z`;
}
