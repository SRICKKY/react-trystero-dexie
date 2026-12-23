import {
  ellipseArc,
  FRAME_LABEL_SIZE,
  type Point,
  type SketchElement,
} from "../../../types/element";
import {
  diamondPoints,
  elementCenter,
  getAabb,
  pointInBounds,
  rotatePoint,
} from "./bounds";
import { ellipseWedgePoints } from "./roughOutline";

/** How far above a frame its name label reaches (drawn at y - 6, 13 high). */
const FRAME_LABEL_REACH = FRAME_LABEL_SIZE + 8;

function distance(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

export function distanceToSegment(point: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSq = dx * dx + dy * dy;
  if (lengthSq === 0) return distance(point, a);
  let t = ((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSq;
  t = Math.max(0, Math.min(1, t));
  return distance(point, { x: a.x + t * dx, y: a.y + t * dy });
}

function distanceToPolyline(point: Point, points: Point[]): number {
  if (points.length === 0) return Infinity;
  if (points.length === 1) return distance(point, points[0]!);
  let min = Infinity;
  for (let i = 0; i < points.length - 1; i++) {
    min = Math.min(min, distanceToSegment(point, points[i]!, points[i + 1]!));
  }
  return min;
}

function toLocal(point: Point, element: SketchElement): Point {
  if (!element.rotation) return point;
  return rotatePoint(point, elementCenter(element), -element.rotation);
}

export function hitTestElement(
  element: SketchElement,
  world: Point,
  padding: number,
): boolean {
  const local = toLocal(world, element);
  const box = getAabb(element);
  // A frame's name sits above its box, so the quick bounds check must reach it.
  const reach =
    element.type === "frame"
      ? { ...box, y: box.y - FRAME_LABEL_REACH, height: box.height + FRAME_LABEL_REACH }
      : box;
  if (!pointInBounds(local, reach, padding + 4)) return false;

  switch (element.type) {
    case "line":
    case "arrow":
    case "freehand": {
      const pts = element.points.map((p) => ({
        x: element.x + p.x,
        y: element.y + p.y,
      }));
      return distanceToPolyline(local, pts) <= padding + element.strokeWidth;
    }
    case "ellipse": {
      const cx = element.x + element.width / 2;
      const cy = element.y + element.height / 2;
      const rx = element.width / 2;
      const ry = element.height / 2;
      if (rx <= 0 || ry <= 0) return false;
      // Anywhere inside counts, filled or not, as for rectangles and
      // diamonds: an unfilled ellipse used to respond only on its outline.
      const nx = (local.x - cx) / (rx + padding);
      const ny = (local.y - cy) / (ry + padding);
      if (nx * nx + ny * ny > 1) return false;
      const arc = ellipseArc(element);
      if (!arc) return true;
      // A pie slice: inside its wedge, or within reach of its straight edges.
      const wedge = ellipseWedgePoints(cx, cy, rx, ry, arc.start, arc.end);
      return (
        pointInPolygon(local, wedge) ||
        distanceToPolyline(local, [...wedge, wedge[0]!]) <=
          padding + element.strokeWidth
      );
    }
    case "diamond": {
      const pts = diamondPoints(element);
      return pointInPolygon(local, pts);
    }
    case "frame": {
      const label = {
        x: element.x,
        y: element.y - FRAME_LABEL_REACH,
        width: element.width,
        height: FRAME_LABEL_REACH,
      };
      return pointInBounds(local, box, padding) || pointInBounds(local, label, padding);
    }
    default:
      return true;
  }
}

export function pointInPolygon(point: Point, polygon: Point[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const pi = polygon[i]!;
    const pj = polygon[j]!;
    const intersect =
      (pi.y > point.y) !== (pj.y > point.y) &&
      point.x < ((pj.x - pi.x) * (point.y - pi.y)) / (pj.y - pi.y + Number.EPSILON) + pi.x;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function hitTestHandle(
  screen: Point,
  handleScreen: Point,
  size = 8,
): boolean {
  return (
    Math.abs(screen.x - handleScreen.x) <= size &&
    Math.abs(screen.y - handleScreen.y) <= size
  );
}
