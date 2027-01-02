import { getStroke } from "perfect-freehand";
import type { StrokeOptions } from "perfect-freehand";

/**
 * Pen outlines from perfect-freehand (https://www.perfectfreehand.com/).
 * The returned polygon is the ink itself: fill it, don't stroke it.
 */

export interface PenPoint {
  x: number;
  y: number;
  /** Pen pressure, 0 to 1. Without it the stroke simulates pressure. */
  pressure?: number;
}

/**
 * Attaches recorded pen pressure to points. Pressures that don't line up
 * with the points (an older edit changed the stroke) are ignored.
 */
export function withPressures(
  points: PenPoint[],
  pressures: number[] | undefined,
): PenPoint[] {
  if (!pressures || pressures.length !== points.length) return points;
  return points.map((point, index) => ({
    x: point.x,
    y: point.y,
    pressure: pressures[index]!,
  }));
}

function hasPressure(points: PenPoint[]): boolean {
  return points.length > 0 && points.every((p) => p.pressure !== undefined);
}

/** Solid strokes with a width become pen ink. Dashes stay geometric. */
export function usesPenStroke(element: {
  strokeStyle: string;
  strokeWidth: number;
}): boolean {
  return element.strokeStyle === "solid" && element.strokeWidth > 0;
}

/** Open pencil, a closed shape outline, or an arrow shaft that meets its head. */
export type PenKind = "stroke" | "outline" | "shaft";

function easing(pressure: number): number {
  return Math.sin((pressure * Math.PI) / 2);
}

function strokeOptions(
  size: number,
  kind: PenKind,
  realPressure: boolean,
): StrokeOptions {
  const diameter = Math.max(1, size);
  // A real pen already thins its own ends, so it needs a shorter taper.
  const taper = kind === "stroke" ? diameter * (realPressure ? 1.5 : 3) : 0;
  return {
    size: diameter,
    thinning: realPressure
      ? 0.5
      : kind === "outline"
        ? 0.4
        : kind === "shaft"
          ? 0.45
          : 0.62,
    smoothing: 0.5,
    streamline: kind === "stroke" ? 0.5 : 0.2,
    simulatePressure: !realPressure,
    easing,
    start: { cap: true, taper },
    end: { cap: true, taper },
    last: true,
  };
}

const outlineCache = new Map<string, Array<[number, number]>>();

function outlineCacheKey(
  points: PenPoint[],
  size: number,
  kind: PenKind,
  realPressure: boolean,
): string {
  const step = Math.max(1, Math.floor(points.length / 24));
  let key = `${kind}:${size}:${points.length}:${realPressure ? "p" : "s"}`;
  for (let i = 0; i < points.length; i += step) {
    const point = points[i]!;
    key += `|${Math.round(point.x * 10)}:${Math.round(point.y * 10)}`;
    if (realPressure) key += `:${Math.round(point.pressure! * 100)}`;
  }
  const last = points[points.length - 1]!;
  key += `|${Math.round(last.x * 10)}:${Math.round(last.y * 10)}`;
  return key;
}

/** Outline of the ink around `points`. Closed outlines join without a gap. */
export function penOutline(
  points: PenPoint[],
  size: number,
  kind: PenKind,
): Array<[number, number]> {
  if (points.length === 0) return [];
  const realPressure = hasPressure(points);
  const key = outlineCacheKey(points, size, kind, realPressure);
  const cached = outlineCache.get(key);
  if (cached) return cached;
  const input: number[][] = points.map((point) =>
    realPressure ? [point.x, point.y, point.pressure!] : [point.x, point.y],
  );
  if (kind === "outline" && input.length > 2) {
    const first = input[0]!;
    const last = input[input.length - 1]!;
    if (Math.hypot(first[0]! - last[0]!, first[1]! - last[1]!) < 1) {
      input.pop();
    }
    if (input.length > 2) input.push(input[0]!, input[1]!);
  }
  const outline = getStroke(input, strokeOptions(size, kind, realPressure));
  if (outlineCache.size > 2000) outlineCache.clear();
  outlineCache.set(key, outline);
  return outline;
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}

/** SVG path for a pen outline, matching `tracePenOutline`. */
export function penPathData(outline: Array<[number, number]>): string {
  if (outline.length === 0) return "";
  const [sx, sy] = outline[0]!;
  const parts = [`M${round(sx)} ${round(sy)} Q`];
  for (let i = 0; i < outline.length; i += 1) {
    const [x0, y0] = outline[i]!;
    const [x1, y1] = outline[(i + 1) % outline.length]!;
    parts.push(
      `${round(x0)} ${round(y0)} ${round((x0 + x1) / 2)} ${round((y0 + y1) / 2)}`,
    );
  }
  parts.push("Z");
  return parts.join(" ");
}

export function tracePenOutline(
  ctx: CanvasRenderingContext2D,
  outline: Array<[number, number]>,
): void {
  if (outline.length === 0) return;
  const [sx, sy] = outline[0]!;
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  for (let i = 0; i < outline.length; i += 1) {
    const [x0, y0] = outline[i]!;
    const [x1, y1] = outline[(i + 1) % outline.length]!;
    ctx.quadraticCurveTo(x0, y0, (x0 + x1) / 2, (y0 + y1) / 2);
  }
  ctx.closePath();
}

/** Fills the pen ink. Call after the shape's own fill, so the ink sits on top. */
export function fillPenOutline(
  ctx: CanvasRenderingContext2D,
  points: PenPoint[],
  size: number,
  kind: PenKind,
  color: string,
): void {
  const outline = penOutline(points, size, kind);
  if (outline.length < 3) return;
  ctx.save();
  ctx.fillStyle = color;
  ctx.setLineDash([]);
  tracePenOutline(ctx, outline);
  ctx.fill();
  ctx.restore();
}

function sampleQuadratic(
  from: PenPoint,
  control: PenPoint,
  to: PenPoint,
  out: PenPoint[],
): void {
  const steps = 6;
  const pressured =
    from.pressure !== undefined &&
    control.pressure !== undefined &&
    to.pressure !== undefined;
  for (let i = 1; i <= steps; i += 1) {
    const t = i / steps;
    const mt = 1 - t;
    const point: PenPoint = {
      x: mt * mt * from.x + 2 * mt * t * control.x + t * t * to.x,
      y: mt * mt * from.y + 2 * mt * t * control.y + t * t * to.y,
    };
    if (pressured) {
      point.pressure =
        mt * mt * from.pressure! +
        2 * mt * t * control.pressure! +
        t * t * to.pressure!;
    }
    out.push(point);
  }
}

/** Points along the same midpoint curves `strokeSmoothPolyline` draws. */
export function sampleSmoothPolyline(points: PenPoint[]): PenPoint[] {
  const copy = (point: PenPoint): PenPoint =>
    point.pressure === undefined
      ? { x: point.x, y: point.y }
      : { x: point.x, y: point.y, pressure: point.pressure };
  if (points.length < 3) return points.map(copy);
  const out: PenPoint[] = [copy(points[0]!)];
  for (let i = 1; i < points.length - 1; i += 1) {
    const a = points[i]!;
    const b = points[i + 1]!;
    const mid: PenPoint = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    if (a.pressure !== undefined && b.pressure !== undefined) {
      mid.pressure = (a.pressure + b.pressure) / 2;
    }
    const cursor = out[out.length - 1]!;
    sampleQuadratic(cursor, a, mid, out);
  }
  out.push(copy(points[points.length - 1]!));
  return out;
}

/** Points along an orthogonal polyline with the same quadratic elbows. */
export function sampleElbowPolyline(
  points: PenPoint[],
  radius: number,
): PenPoint[] {
  if (points.length < 3 || radius <= 0) {
    return points.map((point) => ({ x: point.x, y: point.y }));
  }
  const out: PenPoint[] = [{ x: points[0]!.x, y: points[0]!.y }];
  for (let i = 1; i < points.length - 1; i += 1) {
    const prev = points[i - 1]!;
    const curr = points[i]!;
    const next = points[i + 1]!;
    const inLen = Math.hypot(curr.x - prev.x, curr.y - prev.y);
    const outLen = Math.hypot(next.x - curr.x, next.y - curr.y);
    const corner = Math.min(radius, inLen / 2, outLen / 2);
    if (corner <= 0.5 || inLen === 0 || outLen === 0) {
      out.push({ x: curr.x, y: curr.y });
      continue;
    }
    const start = {
      x: curr.x - ((curr.x - prev.x) / inLen) * corner,
      y: curr.y - ((curr.y - prev.y) / inLen) * corner,
    };
    const end = {
      x: curr.x + ((next.x - curr.x) / outLen) * corner,
      y: curr.y + ((next.y - curr.y) / outLen) * corner,
    };
    out.push(start);
    sampleQuadratic(start, curr, end, out);
  }
  const last = points[points.length - 1]!;
  out.push({ x: last.x, y: last.y });
  return out;
}
