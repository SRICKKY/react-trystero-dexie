import rough from "roughjs";
import type { Drawable, OpSet } from "roughjs/bin/core";
import type { Point } from "roughjs/bin/geometry";

import { ellipseArc, type SketchElement } from "../../../types/element";
import { diamondPoints } from "./bounds";
import { ellipseWedgePoints } from "./roughOutline";
import { cornerRadius } from "../renderers/style";

const generator = rough.generator();

/** Architect, Artist, and Cartoonist, on rough.js's roughness scale. */
function roughnessLevel(roughness: number): number {
  if (roughness >= 2) return 2.2;
  if (roughness >= 1) return 1.4;
  return 0.8;
}

function options(element: SketchElement) {
  return {
    seed: Math.abs(Math.trunc(element.seed)) || 1,
    roughness: roughnessLevel(element.roughness),
    bowing: element.roughness >= 2 ? 2 : 1,
    strokeWidth: Math.max(1, element.strokeWidth),
    stroke: element.strokeColor,
    disableMultiStroke: false,
    preserveVertices: true,
  };
}

function pairs(points: { x: number; y: number }[]): Point[] {
  return points.map((point) => [point.x, point.y]);
}

function roundedRectPath(
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): string {
  const r = Math.max(0, Math.min(radius, Math.abs(width) / 2, Math.abs(height) / 2));
  if (r <= 0) {
    return `M ${x} ${y} H ${x + width} V ${y + height} H ${x} Z`;
  }
  return [
    `M ${x + r} ${y}`,
    `H ${x + width - r}`,
    `A ${r} ${r} 0 0 1 ${x + width} ${y + r}`,
    `V ${y + height - r}`,
    `A ${r} ${r} 0 0 1 ${x + width - r} ${y + height}`,
    `H ${x + r}`,
    `A ${r} ${r} 0 0 1 ${x} ${y + height - r}`,
    `V ${y + r}`,
    `A ${r} ${r} 0 0 1 ${x + r} ${y}`,
    "Z",
  ].join(" ");
}

/** A solid rectangle stroke. Rounded corners stay rounded. */
export function roughRectangleDrawable(element: SketchElement): Drawable {
  const radius = cornerRadius(
    element.width,
    element.height,
    element.roundness ?? "round",
  );
  if (radius <= 0) {
    return generator.rectangle(
      element.x,
      element.y,
      element.width,
      element.height,
      options(element),
    );
  }
  return generator.path(
    roundedRectPath(element.x, element.y, element.width, element.height, radius),
    options(element),
  );
}

/**
 * A solid ellipse stroke.
 * rough.js `ellipse(x, y, width, height)` takes the center, and its curve
 * does not meet itself, which leaves a gap. A closed curve around the real
 * center stays on the shape and joins up.
 */
export function roughEllipseDrawable(element: SketchElement): Drawable {
  const cx = element.x + element.width / 2;
  const cy = element.y + element.height / 2;
  const rx = Math.max(0.5, Math.abs(element.width) / 2);
  const ry = Math.max(0.5, Math.abs(element.height) / 2);
  const arc = element.type === "ellipse" ? ellipseArc(element) : null;
  if (arc) {
    return generator.polygon(
      ellipseWedgePoints(cx, cy, rx, ry, arc.start, arc.end).map(
        (p): Point => [p.x, p.y],
      ),
      options(element),
    );
  }
  const count = 32;
  const points: Point[] = [];
  for (let i = 0; i < count; i += 1) {
    const angle = (i / count) * Math.PI * 2;
    points.push([cx + Math.cos(angle) * rx, cy + Math.sin(angle) * ry]);
  }
  const first = points[0]!;
  points.push([first[0], first[1]]);
  return generator.curve(points, {
    ...options(element),
    preserveVertices: false,
  });
}

/** A solid diamond stroke. */
export function roughDiamondDrawable(element: SketchElement): Drawable {
  return generator.polygon(pairs(diamondPoints(element)), options(element));
}

/** A solid line or pencil stroke through world points. */
export function roughOpenDrawable(
  points: { x: number; y: number }[],
  element: SketchElement,
  closed = false,
): Drawable {
  const sampled = thin(points, 64);
  const stroke = options(element);
  if (sampled.length === 0) {
    return generator.line(0, 0, 0, 0, stroke);
  }
  const first = sampled[0]!;
  if (sampled.length === 1) {
    return generator.line(first.x, first.y, first.x + 0.1, first.y, stroke);
  }
  if (closed) {
    return generator.polygon(pairs(sampled), stroke);
  }
  if (sampled.length === 2) {
    const last = sampled[1]!;
    return generator.line(first.x, first.y, last.x, last.y, stroke);
  }
  return generator.curve(pairs(sampled), stroke);
}

function thin(
  points: { x: number; y: number }[],
  max: number,
): { x: number; y: number }[] {
  if (points.length <= max) return points;
  const step = (points.length - 1) / (max - 1);
  const sampled: { x: number; y: number }[] = [];
  for (let i = 0; i < max; i += 1) {
    sampled.push(points[Math.round(i * step)]!);
  }
  return sampled;
}

function strokeSets(drawable: Drawable): OpSet[] {
  return drawable.sets.filter((set) => set.type === "path" && set.ops.length > 0);
}

/** Strokes a rough.js drawable with the context's current pen. */
export function strokeRoughDrawable(
  ctx: CanvasRenderingContext2D,
  drawable: Drawable,
): void {
  ctx.save();
  ctx.setLineDash([]);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const set of strokeSets(drawable)) {
    ctx.beginPath();
    for (const op of set.ops) {
      const data = op.data;
      if (op.op === "move") ctx.moveTo(data[0]!, data[1]!);
      else if (op.op === "lineTo") ctx.lineTo(data[0]!, data[1]!);
      else if (op.op === "bcurveTo") {
        ctx.bezierCurveTo(
          data[0]!,
          data[1]!,
          data[2]!,
          data[3]!,
          data[4]!,
          data[5]!,
        );
      }
    }
    ctx.stroke();
  }
  ctx.restore();
}

/** SVG path data for each rough.js stroke pass. */
export function roughStrokePathData(drawable: Drawable): string[] {
  return strokeSets(drawable)
    .map((set) => generator.opsToPath(set))
    .filter((path) => path.length > 0);
}
