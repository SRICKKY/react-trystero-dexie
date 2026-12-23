import { createRng } from "./seededRandom";

/**
 * Hand-drawn outlines for rectangles, ellipses and diamonds.
 *
 * The true outline is sampled densely (rounded corners included), then every
 * point is nudged by smooth, periodic noise: a sum of a few sine waves with a
 * whole number of cycles around the shape, so the wobble follows the outline
 * and closes without a seam. Each shape is drawn twice with different noise,
 * like a marker going round twice. The server's `render_board`
 * (`routes/mcp/render.rs`) ports this exactly, so keep the two in step.
 */

export interface OutlinePoint {
  x: number;
  y: number;
}

/** Cycles of each noise wave around the outline, and its weight. */
const HARMONICS = [2, 3, 5] as const;
const WEIGHTS = [1, 0.6, 0.35] as const;
const WEIGHT_SUM = 1.95;
/** Pen passes: the first is filled and stroked, the rest only stroked. */
export const ROUGH_PASSES = 2;
/** Spacing of outline samples, and the most samples a shape gets. */
const STEP = 4;
const MAX_SAMPLES = 600;

/** How far the outline may wander, in pixels. */
export function roughAmplitude(
  roughness: number,
  width: number,
  height: number,
): number {
  if (roughness <= 0) return 0;
  const small = Math.min(Math.abs(width), Math.abs(height));
  return Math.min(roughness * 2, Math.max(0.5, small * 0.06));
}

function step(perimeter: number): number {
  return Math.max(STEP, perimeter / MAX_SAMPLES);
}

function sampleLine(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  spacing: number,
  out: OutlinePoint[],
): void {
  const length = Math.hypot(bx - ax, by - ay);
  const count = Math.max(1, Math.ceil(length / spacing));
  for (let i = 0; i < count; i += 1) {
    const t = i / count;
    out.push({ x: ax + (bx - ax) * t, y: ay + (by - ay) * t });
  }
}

function sampleArc(
  cx: number,
  cy: number,
  radius: number,
  from: number,
  to: number,
  spacing: number,
  out: OutlinePoint[],
): void {
  const length = Math.abs(to - from) * radius;
  const count = Math.max(2, Math.ceil(length / spacing));
  for (let i = 0; i < count; i += 1) {
    const angle = from + ((to - from) * i) / count;
    out.push({
      x: cx + Math.cos(angle) * radius,
      y: cy + Math.sin(angle) * radius,
    });
  }
}

/** The outline of a rectangle with rounded corners, clockwise. */
export function roundedRectOutline(
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): OutlinePoint[] {
  const w = Math.abs(width);
  const h = Math.abs(height);
  const left = Math.min(x, x + width);
  const top = Math.min(y, y + height);
  const r = Math.max(0, Math.min(radius, w / 2, h / 2));
  const spacing = step(2 * (w + h));
  const out: OutlinePoint[] = [];
  const right = left + w;
  const bottom = top + h;
  const half = Math.PI / 2;
  sampleLine(left + r, top, right - r, top, spacing, out);
  if (r > 0) sampleArc(right - r, top + r, r, -half, 0, spacing, out);
  sampleLine(right, top + r, right, bottom - r, spacing, out);
  if (r > 0) sampleArc(right - r, bottom - r, r, 0, half, spacing, out);
  sampleLine(right - r, bottom, left + r, bottom, spacing, out);
  if (r > 0) sampleArc(left + r, bottom - r, r, half, Math.PI, spacing, out);
  sampleLine(left, bottom - r, left, top + r, spacing, out);
  if (r > 0) {
    sampleArc(left + r, top + r, r, Math.PI, Math.PI + half, spacing, out);
  }
  return out;
}

/** The outline of an ellipse, clockwise from its rightmost point. */
export function ellipseOutline(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
): OutlinePoint[] {
  const a = Math.abs(rx);
  const b = Math.abs(ry);
  // Ramanujan's approximation of the perimeter.
  const perimeter =
    Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b)));
  const count = Math.min(
    MAX_SAMPLES,
    Math.max(24, Math.ceil(perimeter / STEP)),
  );
  const out: OutlinePoint[] = [];
  for (let i = 0; i < count; i += 1) {
    const angle = (i / count) * Math.PI * 2;
    out.push({ x: cx + Math.cos(angle) * a, y: cy + Math.sin(angle) * b });
  }
  return out;
}

/** The outline of a closed polygon through `corners`. */
/**
 * The corners of an ellipse's pie slice: its centre, then points along the
 * arc from `start` to `end` (radians, clockwise from 3 o'clock).
 */
export function ellipseWedgePoints(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  start: number,
  end: number,
): OutlinePoint[] {
  const a = Math.abs(rx);
  const b = Math.abs(ry);
  const count = Math.max(
    4,
    Math.ceil((Math.abs(end - start) / (Math.PI * 2)) * 96),
  );
  const out: OutlinePoint[] = [{ x: cx, y: cy }];
  for (let i = 0; i <= count; i += 1) {
    const angle = start + ((end - start) * i) / count;
    out.push({ x: cx + Math.cos(angle) * a, y: cy + Math.sin(angle) * b });
  }
  return out;
}

export function polygonOutline(corners: OutlinePoint[]): OutlinePoint[] {
  let perimeter = 0;
  for (let i = 0; i < corners.length; i += 1) {
    const a = corners[i]!;
    const b = corners[(i + 1) % corners.length]!;
    perimeter += Math.hypot(b.x - a.x, b.y - a.y);
  }
  const spacing = step(perimeter);
  const out: OutlinePoint[] = [];
  for (let i = 0; i < corners.length; i += 1) {
    const a = corners[i]!;
    const b = corners[(i + 1) % corners.length]!;
    sampleLine(a.x, a.y, b.x, b.y, spacing, out);
  }
  return out;
}

/**
 * The pen passes of a closed outline, each nudged by its own smooth noise.
 * With no amplitude there is one pass, the outline itself.
 */
export function roughen(
  outline: OutlinePoint[],
  seed: number,
  amplitude: number,
): OutlinePoint[][] {
  if (amplitude <= 0 || outline.length < 3) return [outline];
  // Where each point sits along the outline, from 0 to 1.
  const along: number[] = [0];
  for (let i = 1; i < outline.length; i += 1) {
    const a = outline[i - 1]!;
    const b = outline[i]!;
    along.push(along[i - 1]! + Math.hypot(b.x - a.x, b.y - a.y));
  }
  const last = outline[outline.length - 1]!;
  const total =
    along[along.length - 1]! + Math.hypot(outline[0]!.x - last.x, outline[0]!.y - last.y);
  const rng = createRng(seed);
  const passes: OutlinePoint[][] = [];
  for (let pass = 0; pass < ROUGH_PASSES; pass += 1) {
    const phaseX = HARMONICS.map(() => rng() * Math.PI * 2);
    const phaseY = HARMONICS.map(() => rng() * Math.PI * 2);
    passes.push(
      outline.map((point, i) => {
        const u = total > 0 ? along[i]! / total : 0;
        let dx = 0;
        let dy = 0;
        for (let k = 0; k < HARMONICS.length; k += 1) {
          const turn = Math.PI * 2 * HARMONICS[k]! * u;
          dx += WEIGHTS[k]! * Math.sin(turn + phaseX[k]!);
          dy += WEIGHTS[k]! * Math.sin(turn + phaseY[k]!);
        }
        return {
          x: point.x + (amplitude * dx) / WEIGHT_SUM,
          y: point.y + (amplitude * dy) / WEIGHT_SUM,
        };
      }),
    );
  }
  return passes;
}

/** SVG path data for a closed outline. */
export function outlinePathData(points: OutlinePoint[]): string {
  if (points.length === 0) return "";
  const round = (value: number) => Math.round(value * 100) / 100;
  return `${points
    .map((p, i) => `${i === 0 ? "M" : "L"}${round(p.x)} ${round(p.y)}`)
    .join(" ")} Z`;
}
