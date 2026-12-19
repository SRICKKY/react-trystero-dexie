import type { FreehandElement, Point, SketchElement } from "../../../types/element";
import { distanceToSegment } from "../geometry/hitTest";

export type RecognizedShape =
  | { kind: "line"; start: Point; end: Point }
  | {
      kind: "rectangle" | "ellipse" | "diamond";
      x: number;
      y: number;
      width: number;
      height: number;
    };

function dist(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function pathLength(points: Point[]): number {
  let length = 0;
  for (let i = 1; i < points.length; i++) {
    length += dist(points[i - 1]!, points[i]!);
  }
  return length;
}

function bbox(points: Point[]): {
  x: number;
  y: number;
  width: number;
  height: number;
} {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }
  return {
    x: minX,
    y: minY,
    width: Math.max(1, maxX - minX),
    height: Math.max(1, maxY - minY),
  };
}

function maxDeviationFromLine(points: Point[], a: Point, b: Point): number {
  let max = 0;
  for (const p of points) {
    max = Math.max(max, distanceToSegment(p, a, b));
  }
  return max;
}

function meanDistanceToRect(
  points: Point[],
  box: { x: number; y: number; width: number; height: number },
): number {
  const left = box.x;
  const right = box.x + box.width;
  const top = box.y;
  const bottom = box.y + box.height;
  let total = 0;
  for (const p of points) {
    const dx = p.x < left ? left - p.x : p.x > right ? p.x - right : 0;
    const dy = p.y < top ? top - p.y : p.y > bottom ? p.y - bottom : 0;
    if (dx !== 0 || dy !== 0) {
      total += Math.hypot(dx, dy);
      continue;
    }
    total += Math.min(p.x - left, right - p.x, p.y - top, bottom - p.y);
  }
  return total / points.length;
}

function diamondVertices(box: {
  x: number;
  y: number;
  width: number;
  height: number;
}): Point[] {
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  return [
    { x: cx, y: box.y },
    { x: box.x + box.width, y: cy },
    { x: cx, y: box.y + box.height },
    { x: box.x, y: cy },
  ];
}

function meanDistanceToDiamond(
  points: Point[],
  box: { x: number; y: number; width: number; height: number },
): number {
  const verts = diamondVertices(box);
  let total = 0;
  for (const p of points) {
    let min = Infinity;
    for (let i = 0; i < verts.length; i++) {
      min = Math.min(
        min,
        distanceToSegment(p, verts[i]!, verts[(i + 1) % verts.length]!),
      );
    }
    total += min;
  }
  return total / points.length;
}

function ellipseResidual(
  points: Point[],
  box: { x: number; y: number; width: number; height: number },
): number {
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const rx = Math.max(1, box.width / 2);
  const ry = Math.max(1, box.height / 2);
  let err = 0;
  for (const p of points) {
    err += Math.abs(Math.hypot((p.x - cx) / rx, (p.y - cy) / ry) - 1);
  }
  return err / points.length;
}

export function recognizeDrawnShape(points: Point[]): RecognizedShape | null {
  if (points.length < 2) return null;
  const box = bbox(points);
  const length = pathLength(points);
  if (length < 12) return null;
  const first = points[0]!;
  const last = points[points.length - 1]!;
  const closeGap = dist(first, last);
  const diag = Math.hypot(box.width, box.height);
  const closed = closeGap < Math.max(16, Math.min(diag * 0.28, length * 0.22));
  const lineDev = maxDeviationFromLine(points, first, last);

  if (!closed && lineDev < Math.max(6, length * 0.06) && dist(first, last) > 16) {
    return { kind: "line", start: first, end: last };
  }

  const treatClosed = closed || closeGap < diag * 0.4;
  if (!treatClosed) {
    if (dist(first, last) > 16) return { kind: "line", start: first, end: last };
    return null;
  }

  const ellipseErr = ellipseResidual(points, box);
  const rectErr = meanDistanceToRect(points, box) / Math.max(1, diag);
  const diamondErr = meanDistanceToDiamond(points, box) / Math.max(1, diag);

  if (
    ellipseErr < 0.18 &&
    ellipseErr <= rectErr * 1.45 &&
    ellipseErr <= diamondErr * 1.45
  ) {
    return { kind: "ellipse", ...box };
  }
  if (diamondErr < rectErr * 0.85) {
    return { kind: "diamond", ...box };
  }
  return { kind: "rectangle", ...box };
}

export function freehandToShape(element: FreehandElement): SketchElement | null {
  const world = element.points.map((p) => ({
    x: element.x + p.x,
    y: element.y + p.y,
  }));
  const recognized = recognizeDrawnShape(world);
  if (!recognized) return null;
  if (recognized.kind === "line") {
    const { points: _points, ...rest } = element;
    void _points;
    return {
      ...rest,
      type: "line",
      x: recognized.start.x,
      y: recognized.start.y,
      width: Math.max(1, Math.abs(recognized.end.x - recognized.start.x)),
      height: Math.max(1, Math.abs(recognized.end.y - recognized.start.y)),
      points: [
        { x: 0, y: 0 },
        {
          x: recognized.end.x - recognized.start.x,
          y: recognized.end.y - recognized.start.y,
        },
      ],
      backgroundColor: "transparent",
      fillStyle: "none",
    };
  }
  const { points: _points, ...rest } = element;
  void _points;
  return {
    ...rest,
    type: recognized.kind,
    x: recognized.x,
    y: recognized.y,
    width: recognized.width,
    height: recognized.height,
  };
}
