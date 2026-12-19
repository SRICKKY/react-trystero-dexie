import {
  isLinearElement,
  type Point,
  type SketchElement,
} from "../../../types/element";
import type { Bounds } from "../geometry/bounds";
import { pointInBounds } from "../geometry/bounds";

const PARTITIONABLE = new Set(["rectangle", "note", "frame", "embed"]);

export type FloodRegion = {
  bounds: Bounds;
  /** Closed polygon in world coordinates. */
  points: Point[];
  isRectangular: boolean;
};

/**
 * Raster flood-fill inside a container, treating strokes as barriers.
 * Handles slanted dividers that axis-aligned cell math cannot.
 */
export function floodFillInsideContainer(
  click: Point,
  container: SketchElement,
  elements: readonly SketchElement[],
): FloodRegion | null {
  if (!PARTITIONABLE.has(container.type) || container.rotation) return null;

  const box: Bounds = {
    x: container.x,
    y: container.y,
    width: Math.max(1, container.width),
    height: Math.max(1, container.height),
  };
  if (!pointInBounds(click, box, -1)) return null;

  const maxDim = Math.max(box.width, box.height);
  const scale = Math.min(3, Math.max(1, 720 / maxDim));
  const pad = Math.ceil(Math.max(3, container.strokeWidth * scale + 2));
  const edgeTolWorld = Math.max(10, container.strokeWidth * 3);
  const w = Math.max(4, Math.ceil(box.width * scale) + pad * 2);
  const h = Math.max(4, Math.ceil(box.height * scale) + pad * 2);
  if (w * h > 1_200_000) return null;

  const walls = new Uint8Array(w * h);
  const filled = new Uint8Array(w * h);

  const toPx = (wx: number, wy: number) => ({
    x: Math.round((wx - box.x) * scale) + pad,
    y: Math.round((wy - box.y) * scale) + pad,
  });

  let maxStroke = Math.max(1, container.strokeWidth);
  // Thin centerline barriers — topology only. Fill is grown to the stroke's
  // inner edge, then drawn under the strokes so color touches but does not cover.
  const coreThick = Math.max(2, Math.round(1.5 * scale));

  drawRectOutline(walls, w, h, pad, pad, w - pad - 1, h - pad - 1, coreThick);

  for (const el of elements) {
    if (el.id === container.id) continue;
    if (!isLinearElement(el) || el.points.length < 2) continue;
    maxStroke = Math.max(maxStroke, el.strokeWidth);
    const worldPts = el.points.map((p) => ({
      x: el.x + p.x,
      y: el.y + p.y,
    }));
    const sealed = sealStrokeToBox(worldPts, box, edgeTolWorld);
    const pts = sealed.map((p) => toPx(p.x, p.y));
    drawPolyline(walls, w, h, pts, coreThick);
  }

  const seed = toPx(click.x, click.y);
  if (
    seed.x < 0 ||
    seed.y < 0 ||
    seed.x >= w ||
    seed.y >= h ||
    walls[seed.y * w + seed.x]
  ) {
    return null;
  }

  const count = flood(walls, filled, w, h, seed.x, seed.y);
  if (count < 8) return null;

  // Grow to the visual stroke's inner edge (half stroke − core radius).
  const halfStrokePx = Math.max(1, Math.round((maxStroke * scale) / 2));
  const coreR = Math.max(1, Math.ceil(coreThick / 2));
  const dilateR = Math.max(1, halfStrokePx - coreR);
  dilateFilled(filled, w, h, dilateR);

  let minX = w;
  let minY = h;
  let maxX = 0;
  let maxY = 0;
  let filledCount = 0;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      if (!filled[y * w + x]) continue;
      filledCount += 1;
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
    }
  }

  const area = (maxX - minX + 1) * (maxY - minY + 1);
  const isRectangular = filledCount >= area * 0.92;

  const contour = traceContour(filled, w, h, minX, minY);
  // Keep the contour dense so slanted edges stay tight to the stroke.
  const simplified =
    contour.length > 2500
      ? simplifyPolyline(contour, 0.35)
      : simplifyPolyline(contour, 0.15);
  if (simplified.length < 3) return null;

  const toWorld = (p: Point): Point => ({
    x: box.x + (p.x - pad) / scale,
    y: box.y + (p.y - pad) / scale,
  });

  const worldPts = simplified.map(toWorld);
  let bx = Infinity;
  let by = Infinity;
  let br = -Infinity;
  let bb = -Infinity;
  for (const p of worldPts) {
    bx = Math.min(bx, p.x);
    by = Math.min(by, p.y);
    br = Math.max(br, p.x);
    bb = Math.max(bb, p.y);
  }

  return {
    bounds: {
      x: bx,
      y: by,
      width: Math.max(1, br - bx),
      height: Math.max(1, bb - by),
    },
    points: worldPts,
    isRectangular,
  };
}

/** True when an interior stroke is too slanted for axis-aligned cell fill. */
export function hasSlantedInteriorStroke(
  container: SketchElement,
  elements: readonly SketchElement[],
): boolean {
  if (!PARTITIONABLE.has(container.type) || container.rotation) return false;
  const box: Bounds = {
    x: container.x,
    y: container.y,
    width: Math.max(1, container.width),
    height: Math.max(1, container.height),
  };
  const edgeTol = Math.max(8, container.strokeWidth * 2);

  for (const el of elements) {
    if (el.id === container.id) continue;
    if (!isLinearElement(el) || el.points.length < 2) continue;
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const p of el.points) {
      const wx = el.x + p.x;
      const wy = el.y + p.y;
      minX = Math.min(minX, wx);
      maxX = Math.max(maxX, wx);
      minY = Math.min(minY, wy);
      maxY = Math.max(maxY, wy);
    }
    const midX = (minX + maxX) / 2;
    const midY = (minY + maxY) / 2;
    if (
      midX <= box.x + edgeTol ||
      midX >= box.x + box.width - edgeTol ||
      midY <= box.y + edgeTol ||
      midY >= box.y + box.height - edgeTol
    ) {
      // May still cross interior — check overlap with box.
    }
    const overlapW =
      Math.min(maxX, box.x + box.width) - Math.max(minX, box.x);
    const overlapH =
      Math.min(maxY, box.y + box.height) - Math.max(minY, box.y);
    if (overlapW < 2 || overlapH < 2) continue;

    const w = maxX - minX;
    const h = maxY - minY;
    const axisAligned =
      (w <= Math.max(3, h * 0.08) && h >= w * 4) ||
      (h <= Math.max(3, w * 0.08) && w >= h * 4);
    if (!axisAligned && (w > 6 || h > 6)) return true;
  }
  return false;
}

/** Stretch stroke endpoints that nearly touch a box edge so flood fill cannot leak. */
function sealStrokeToBox(
  pts: Point[],
  box: Bounds,
  edgeTol: number,
): Point[] {
  if (pts.length < 2) return pts;
  const out = pts.map((p) => ({ ...p }));
  const ends = [0, out.length - 1] as const;
  for (const i of ends) {
    const p = out[i]!;
    const left = p.x - box.x;
    const right = box.x + box.width - p.x;
    const top = p.y - box.y;
    const bottom = box.y + box.height - p.y;
    const nearest = Math.min(left, right, top, bottom);
    if (nearest > edgeTol) continue;
    if (nearest === left) p.x = box.x;
    else if (nearest === right) p.x = box.x + box.width;
    else if (nearest === top) p.y = box.y;
    else p.y = box.y + box.height;
  }
  return out;
}

function drawRectOutline(
  walls: Uint8Array,
  w: number,
  h: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  thick: number,
): void {
  drawLine(walls, w, h, x0, y0, x1, y0, thick);
  drawLine(walls, w, h, x1, y0, x1, y1, thick);
  drawLine(walls, w, h, x1, y1, x0, y1, thick);
  drawLine(walls, w, h, x0, y1, x0, y0, thick);
}

function drawPolyline(
  walls: Uint8Array,
  w: number,
  h: number,
  pts: Point[],
  thick: number,
): void {
  for (let i = 0; i < pts.length - 1; i += 1) {
    drawLine(
      walls,
      w,
      h,
      pts[i]!.x,
      pts[i]!.y,
      pts[i + 1]!.x,
      pts[i + 1]!.y,
      thick,
    );
  }
}

function drawLine(
  walls: Uint8Array,
  w: number,
  h: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  thick: number,
): void {
  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;
  let x = Math.round(x0);
  let y = Math.round(y0);
  const r = Math.max(1, Math.ceil(thick / 2));
  for (;;) {
    stamp(walls, w, h, x, y, r);
    if (x === Math.round(x1) && y === Math.round(y1)) break;
    const e2 = 2 * err;
    if (e2 > -dy) {
      err -= dy;
      x += sx;
    }
    if (e2 < dx) {
      err += dx;
      y += sy;
    }
  }
}

function stamp(
  walls: Uint8Array,
  w: number,
  h: number,
  cx: number,
  cy: number,
  r: number,
): void {
  for (let y = cy - r; y <= cy + r; y += 1) {
    if (y < 0 || y >= h) continue;
    for (let x = cx - r; x <= cx + r; x += 1) {
      if (x < 0 || x >= w) continue;
      if ((x - cx) * (x - cx) + (y - cy) * (y - cy) <= r * r) {
        walls[y * w + x] = 1;
      }
    }
  }
}

function flood(
  walls: Uint8Array,
  filled: Uint8Array,
  w: number,
  h: number,
  sx: number,
  sy: number,
): number {
  const stack: number[] = [sx, sy];
  let count = 0;
  while (stack.length) {
    const y = stack.pop()!;
    const x = stack.pop()!;
    if (x < 0 || y < 0 || x >= w || y >= h) continue;
    const i = y * w + x;
    if (walls[i] || filled[i]) continue;
    filled[i] = 1;
    count += 1;
    stack.push(x + 1, y, x - 1, y, x, y + 1, x, y - 1);
  }
  return count;
}

/** Grow the filled region so the polygon sits under stroke antialiasing. */
export function dilateFilled(
  filled: Uint8Array,
  w: number,
  h: number,
  radius: number,
): void {
  if (radius <= 0) return;
  const next = new Uint8Array(filled);
  const r2 = radius * radius;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      if (!filled[y * w + x]) continue;
      for (let dy = -radius; dy <= radius; dy += 1) {
        const ny = y + dy;
        if (ny < 0 || ny >= h) continue;
        for (let dx = -radius; dx <= radius; dx += 1) {
          if (dx * dx + dy * dy > r2) continue;
          const nx = x + dx;
          if (nx < 0 || nx >= w) continue;
          next[ny * w + nx] = 1;
        }
      }
    }
  }
  filled.set(next);
}

/** Moore-neighborhood contour starting at top-left filled pixel of the region. */
export function traceContour(
  filled: Uint8Array,
  w: number,
  h: number,
  startX: number,
  startY: number,
): Point[] {
  let sx = startX;
  let sy = startY;
  outer: for (let y = startY; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      if (filled[y * w + x]) {
        sx = x;
        sy = y;
        break outer;
      }
    }
  }

  const dirs = [
    [1, 0],
    [1, 1],
    [0, 1],
    [-1, 1],
    [-1, 0],
    [-1, -1],
    [0, -1],
    [1, -1],
  ] as const;

  const points: Point[] = [];
  let x = sx;
  let y = sy;
  let dir = 0;
  const limit = w * h * 2;
  for (let step = 0; step < limit; step += 1) {
    points.push({ x, y });
    let found = false;
    for (let k = 0; k < 8; k += 1) {
      const nd = (dir + 6 + k) % 8;
      const nx = x + dirs[nd]![0];
      const ny = y + dirs[nd]![1];
      if (
        nx >= 0 &&
        ny >= 0 &&
        nx < w &&
        ny < h &&
        filled[ny * w + nx]
      ) {
        x = nx;
        y = ny;
        dir = nd;
        found = true;
        break;
      }
    }
    if (!found) break;
    if (x === sx && y === sy && points.length > 3) break;
  }
  return points;
}

export function simplifyPolyline(points: Point[], epsilon: number): Point[] {
  if (points.length <= 3) return points;
  const first = points[0]!;
  const last = points[points.length - 1]!;
  let maxDist = 0;
  let index = 0;
  for (let i = 1; i < points.length - 1; i += 1) {
    const d = perpDist(points[i]!, first, last);
    if (d > maxDist) {
      maxDist = d;
      index = i;
    }
  }
  if (maxDist > epsilon) {
    const left = simplifyPolyline(points.slice(0, index + 1), epsilon);
    const right = simplifyPolyline(points.slice(index), epsilon);
    return [...left.slice(0, -1), ...right];
  }
  return [first, last];
}

function perpDist(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq;
  const proj = { x: a.x + t * dx, y: a.y + t * dy };
  return Math.hypot(p.x - proj.x, p.y - proj.y);
}
