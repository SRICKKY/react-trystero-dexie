import {
  isLinearElement,
  type Point,
  type SketchElement,
} from "../../../types/element";
import {
  diamondPoints,
  elementCenter,
  rotatePoint,
  type Bounds,
} from "../geometry/bounds";
import { cornerRadius } from "../renderers/style";
import { simplifyPolyline, traceContour } from "./floodFill";

/** A closed area bounded by arbitrary strokes, found by raster flood fill. */
export type EnclosedRegion = {
  bounds: Bounds;
  /**
   * Closed polygon in world coordinates. Holes (e.g. a closed shape inside the
   * region) are joined to the outline with zero-width bridges and wound in the
   * opposite direction, so a nonzero fill leaves them empty.
   */
  points: Point[];
  /** Elements whose strokes border the region, most contact first. */
  boundaryIds: string[];
};

const MAX_PIXELS = 2_500_000;
const MAX_SCALE = 2;
const MIN_SCALE = 0.2;
const WINDOW_PAD_PX = 4;
const ELLIPSE_SEGMENTS = 72;
const CORNER_SEGMENTS = 6;

/** Bucket fills themselves never act as walls. */
export function isRegionBarrier(element: SketchElement): boolean {
  if (element.type === "text") return false;
  if (
    (element.type === "freehand" || element.type === "rectangle") &&
    element.fillParentId
  ) {
    return false;
  }
  return true;
}

/** True for fills created by {@link findEnclosedRegion} (no container clip). */
export function isRegionFill(element: SketchElement): boolean {
  return (
    element.type === "freehand" &&
    Boolean(element.fillParentId) &&
    !element.fillClip
  );
}

type Barrier = {
  id: string;
  pts: Point[];
  closed: boolean;
  strokeWidth: number;
  bounds: Bounds;
};

/**
 * Find the closed region around `click`, treating every visible stroke as a
 * wall. Returns null when the click is on a stroke or the area leaks out
 * (not enclosed).
 *
 * `focus` (usually the visible viewport) limits the search when the whole
 * scene is too large to rasterize at a useful resolution.
 */
export function findEnclosedRegion(
  click: Point,
  elements: readonly SketchElement[],
  focus?: Bounds,
): EnclosedRegion | null {
  let barriers = elements
    .filter(isRegionBarrier)
    .map(barrierFor)
    .filter((b): b is Barrier => b !== null);
  if (barriers.length === 0) return null;

  let window = unionOf(barriers.map((b) => b.bounds));
  let scale = scaleFor(window);
  if (scale < MIN_SCALE && focus) {
    barriers = barriers.filter((b) => intersects(b.bounds, focus));
    if (barriers.length === 0) return null;
    window = unionOf(barriers.map((b) => b.bounds));
    scale = scaleFor(window);
  }
  if (scale < MIN_SCALE) return null;
  if (!contains(window, click)) return null;

  const pad = WINDOW_PAD_PX;
  const w = Math.ceil(window.width * scale) + pad * 2;
  const h = Math.ceil(window.height * scale) + pad * 2;
  const toPx = (p: Point): Point => ({
    x: Math.round((p.x - window.x) * scale) + pad,
    y: Math.round((p.y - window.y) * scale) + pad,
  });
  const toWorld = (p: Point): Point => ({
    x: window.x + (p.x - pad) / scale,
    y: window.y + (p.y - pad) / scale,
  });

  // walls[i] = barrier index + 1, 0 = open.
  const walls = new Int32Array(w * h);
  barriers.forEach((barrier, index) => {
    const r = Math.max(1, Math.round((barrier.strokeWidth * scale) / 2));
    const px = barrier.pts.map(toPx);
    if (barrier.closed && px.length > 2) px.push(px[0]!);
    for (let i = 0; i < px.length - 1; i += 1) {
      rasterLine(walls, w, h, px[i]!, px[i + 1]!, r, index + 1);
    }
    if (px.length === 1) rasterLine(walls, w, h, px[0]!, px[0]!, r, index + 1);
  });

  const seed = toPx(click);
  if (walls[seed.y * w + seed.x]) return null;

  const filled = new Uint8Array(w * h);
  const count = floodOpen(walls, filled, w, h, seed.x, seed.y);
  if (count < 16) return null; // leaked (-1) or a speck

  // Which strokes touch the region, and how much.
  const contact = new Map<number, number>();
  let maxStroke = 1;
  for (let i = 0; i < filled.length; i += 1) {
    if (!filled[i]) continue;
    const x = i % w;
    for (const n of [i - 1, i + 1, i - w, i + w]) {
      if (n < 0 || n >= filled.length) continue;
      if ((n === i - 1 && x === 0) || (n === i + 1 && x === w - 1)) continue;
      const owner = walls[n]!;
      if (owner) contact.set(owner, (contact.get(owner) ?? 0) + 1);
    }
  }
  const boundaryIds = [...contact.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([owner]) => {
      const barrier = barriers[owner - 1]!;
      maxStroke = Math.max(maxStroke, barrier.strokeWidth);
      return barrier.id;
    });
  if (boundaryIds.length === 0) return null;

  // Grow under the strokes up to their centerline so color meets the line.
  dilateEdges(filled, w, h, Math.max(1, Math.round((maxStroke * scale) / 2)));

  const outer = contourOf(filled, w, h, scale);
  if (outer.length < 3) return null;
  const outerWorld = outer.map(toWorld);
  const points = [...outerWorld];

  for (const hole of holeContours(filled, w, h, scale)) {
    const holeWorld = hole.map(toWorld).reverse();
    points.push(outerWorld[0]!, ...holeWorld, holeWorld[0]!);
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of outerWorld) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }

  return {
    bounds: {
      x: minX,
      y: minY,
      width: Math.max(1, maxX - minX),
      height: Math.max(1, maxY - minY),
    },
    points,
    boundaryIds,
  };
}

/** Signed-area magnitude of a polygon (holes bridged in reverse subtract). */
export function polygonArea(points: readonly Point[]): number {
  let sum = 0;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    sum += (points[j]!.x + points[i]!.x) * (points[j]!.y - points[i]!.y);
  }
  return Math.abs(sum / 2);
}

/** Interior area of a closed shape, for comparing against a region. */
export function shapeArea(element: SketchElement): number {
  const w = Math.abs(element.width);
  const h = Math.abs(element.height);
  if (element.type === "ellipse") return (Math.PI * w * h) / 4;
  if (element.type === "diamond") return (w * h) / 2;
  return w * h;
}

function scaleFor(window: Bounds): number {
  const area = Math.max(1, window.width * window.height);
  return Math.min(MAX_SCALE, Math.sqrt(MAX_PIXELS / area));
}

function barrierFor(element: SketchElement): Barrier | null {
  let pts: Point[];
  let closed = true;

  if (isLinearElement(element)) {
    if (element.points.length === 0) return null;
    pts = element.points.map((p) => ({ x: element.x + p.x, y: element.y + p.y }));
    closed = false;
    // Hand-drawn loops rarely meet exactly: close a small end-to-end gap.
    if (element.type !== "arrow" && pts.length > 2) {
      const first = pts[0]!;
      const last = pts[pts.length - 1]!;
      const gap = Math.hypot(first.x - last.x, first.y - last.y);
      if (gap <= Math.max(16, element.strokeWidth * 4)) closed = true;
    }
  } else if (element.type === "ellipse") {
    const cx = element.x + element.width / 2;
    const cy = element.y + element.height / 2;
    const rx = Math.abs(element.width) / 2;
    const ry = Math.abs(element.height) / 2;
    pts = [];
    for (let i = 0; i < ELLIPSE_SEGMENTS; i += 1) {
      const t = (i / ELLIPSE_SEGMENTS) * Math.PI * 2;
      pts.push({ x: cx + rx * Math.cos(t), y: cy + ry * Math.sin(t) });
    }
  } else if (element.type === "diamond") {
    pts = diamondPoints(element);
  } else {
    const roundness = element.type === "rectangle" ? (element.roundness ?? "round") : "sharp";
    pts = roundedRectPoints(element.x, element.y, element.width, element.height, roundness);
  }

  if (element.rotation) {
    const center = elementCenter(element);
    pts = pts.map((p) => rotatePoint(p, center, element.rotation));
  }

  const strokeWidth = Math.max(1, element.strokeWidth || 0);
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of pts) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }
  const half = strokeWidth / 2;
  return {
    id: element.id,
    pts,
    closed,
    strokeWidth,
    bounds: {
      x: minX - half,
      y: minY - half,
      width: maxX - minX + strokeWidth,
      height: maxY - minY + strokeWidth,
    },
  };
}

function roundedRectPoints(
  x: number,
  y: number,
  width: number,
  height: number,
  roundness: SketchElement["roundness"],
): Point[] {
  const left = Math.min(x, x + width);
  const top = Math.min(y, y + height);
  const w = Math.abs(width);
  const h = Math.abs(height);
  const r = cornerRadius(w, h, roundness);
  if (r <= 0) {
    return [
      { x: left, y: top },
      { x: left + w, y: top },
      { x: left + w, y: top + h },
      { x: left, y: top + h },
    ];
  }
  const corners = [
    { cx: left + w - r, cy: top + r, start: -Math.PI / 2 },
    { cx: left + w - r, cy: top + h - r, start: 0 },
    { cx: left + r, cy: top + h - r, start: Math.PI / 2 },
    { cx: left + r, cy: top + r, start: Math.PI },
  ];
  const pts: Point[] = [];
  for (const c of corners) {
    for (let i = 0; i <= CORNER_SEGMENTS; i += 1) {
      const t = c.start + (i / CORNER_SEGMENTS) * (Math.PI / 2);
      pts.push({ x: c.cx + r * Math.cos(t), y: c.cy + r * Math.sin(t) });
    }
  }
  return pts;
}

function unionOf(bounds: Bounds[]): Bounds {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const b of bounds) {
    minX = Math.min(minX, b.x);
    minY = Math.min(minY, b.y);
    maxX = Math.max(maxX, b.x + b.width);
    maxY = Math.max(maxY, b.y + b.height);
  }
  return { x: minX, y: minY, width: Math.max(1, maxX - minX), height: Math.max(1, maxY - minY) };
}

function intersects(a: Bounds, b: Bounds): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

function contains(b: Bounds, p: Point): boolean {
  return p.x > b.x && p.x < b.x + b.width && p.y > b.y && p.y < b.y + b.height;
}

/** Grow the mask by `radius`, stamping only from its edge pixels. */
function dilateEdges(mask: Uint8Array, w: number, h: number, radius: number): void {
  const edges: number[] = [];
  for (let i = 0; i < mask.length; i += 1) {
    if (!mask[i]) continue;
    const x = i % w;
    if (
      (x > 0 && !mask[i - 1]) ||
      (x < w - 1 && !mask[i + 1]) ||
      (i >= w && !mask[i - w]) ||
      (i < w * (h - 1) && !mask[i + w])
    ) {
      edges.push(i);
    }
  }
  const r2 = radius * radius;
  for (const i of edges) {
    const cx = i % w;
    const cy = (i - cx) / w;
    for (let y = Math.max(0, cy - radius); y <= Math.min(h - 1, cy + radius); y += 1) {
      for (let x = Math.max(0, cx - radius); x <= Math.min(w - 1, cx + radius); x += 1) {
        if ((x - cx) * (x - cx) + (y - cy) * (y - cy) <= r2) mask[y * w + x] = 1;
      }
    }
  }
}

/** Thick Bresenham line: stamps a disc of radius r at every step. */
function rasterLine(
  walls: Int32Array,
  w: number,
  h: number,
  a: Point,
  b: Point,
  r: number,
  value: number,
): void {
  let x = a.x;
  let y = a.y;
  const dx = Math.abs(b.x - a.x);
  const dy = Math.abs(b.y - a.y);
  const sx = a.x < b.x ? 1 : -1;
  const sy = a.y < b.y ? 1 : -1;
  let err = dx - dy;
  const r2 = r * r;
  for (;;) {
    for (let yy = y - r; yy <= y + r; yy += 1) {
      if (yy < 0 || yy >= h) continue;
      for (let xx = x - r; xx <= x + r; xx += 1) {
        if (xx < 0 || xx >= w) continue;
        if ((xx - x) * (xx - x) + (yy - y) * (yy - y) > r2) continue;
        const i = yy * w + xx;
        if (!walls[i]) walls[i] = value;
      }
    }
    if (x === b.x && y === b.y) break;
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

/**
 * 4-connected flood over open pixels. Returns the pixel count, or -1 as soon
 * as the fill reaches the raster border (the region is not enclosed).
 */
function floodOpen(
  walls: Int32Array,
  filled: Uint8Array,
  w: number,
  h: number,
  sx: number,
  sy: number,
): number {
  const stack = new Int32Array(w * h);
  let top = 0;
  const start = sy * w + sx;
  filled[start] = 1;
  stack[top++] = start;
  let count = 0;
  while (top > 0) {
    const i = stack[--top]!;
    count += 1;
    const x = i % w;
    const y = (i - x) / w;
    if (x === 0 || y === 0 || x === w - 1 || y === h - 1) return -1;
    const next = [i - 1, i + 1, i - w, i + w];
    for (const n of next) {
      if (walls[n] || filled[n]) continue;
      filled[n] = 1;
      stack[top++] = n;
    }
  }
  return count;
}

function contourOf(mask: Uint8Array, w: number, h: number, scale: number): Point[] {
  let startY = -1;
  for (let i = 0; i < mask.length; i += 1) {
    if (mask[i]) {
      startY = Math.floor(i / w);
      break;
    }
  }
  if (startY < 0) return [];
  const contour = traceContour(mask, w, h, 0, startY);
  // ~0.3 world units of tolerance keeps curves smooth without bloating points.
  const epsilon = Math.max(0.15, 0.3 * scale);
  return simplifyPolyline(contour, contour.length > 4000 ? epsilon * 2 : epsilon);
}

/** Outlines of unfilled pockets fully surrounded by the filled region. */
function holeContours(filled: Uint8Array, w: number, h: number, scale: number): Point[][] {
  // Mark everything open that is reachable from the border: that is outside.
  const outside = new Uint8Array(w * h);
  const stack = new Int32Array(w * h);
  let top = 0;
  const push = (i: number) => {
    if (filled[i] || outside[i]) return;
    outside[i] = 1;
    stack[top++] = i;
  };
  for (let x = 0; x < w; x += 1) {
    push(x);
    push((h - 1) * w + x);
  }
  for (let y = 0; y < h; y += 1) {
    push(y * w);
    push(y * w + w - 1);
  }
  while (top > 0) {
    const i = stack[--top]!;
    const x = i % w;
    if (x > 0) push(i - 1);
    if (x < w - 1) push(i + 1);
    if (i >= w) push(i - w);
    if (i < w * (h - 1)) push(i + w);
  }

  // Skip pinholes: they are covered by the stroke drawn on top anyway.
  const minHolePixels = Math.max(24, Math.round(36 * scale * scale));
  const holes: Point[][] = [];
  const component = new Uint8Array(w * h);
  for (let start = 0; start < filled.length; start += 1) {
    if (filled[start] || outside[start]) continue;
    // Collect this pocket (mark visited through `outside`).
    const members: number[] = [];
    outside[start] = 1;
    stack[0] = start;
    top = 1;
    while (top > 0) {
      const i = stack[--top]!;
      members.push(i);
      const x = i % w;
      for (const n of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) {
        if (n < 0 || n >= filled.length || filled[n] || outside[n]) continue;
        outside[n] = 1;
        stack[top++] = n;
      }
    }
    if (members.length < minHolePixels) continue;
    for (const i of members) component[i] = 1;
    const contour = contourOf(component, w, h, scale);
    for (const i of members) component[i] = 0;
    if (contour.length >= 3) holes.push(contour);
  }
  return holes;
}
