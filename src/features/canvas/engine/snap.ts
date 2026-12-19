import type {
  DiamondElement,
  EllipseElement,
  Point,
  RectangleElement,
  SketchElement,
} from "../../../types/element";
import { getAabb, snapPoints, type Bounds } from "../geometry/bounds";
import { attachPoint } from "../geometry/bind";
import type { SnapSide } from "../geometry/elbow";

const SNAP_MID = 22;
const SNAP_EDGE = 32;

/** How far from an outline a line or arrow still offers to connect, in px. */
export const CONNECT_REACH = SNAP_EDGE;

/** Shapes a line or arrow can drop onto. Bucket fills stay out of the way. */
export function isConnectableShape(
  element: SketchElement,
): element is RectangleElement | DiamondElement | EllipseElement {
  if (element.type === "rectangle") return !element.fillParentId;
  return element.type === "diamond" || element.type === "ellipse";
}

/**
 * Distance from `world` to the shape's outline. Zero when the point is
 * inside. Rotation is taken into account.
 */
export function distanceToOutline(
  element: RectangleElement | DiamondElement | EllipseElement,
  world: Point,
): number {
  const centerX = element.x + element.width / 2;
  const centerY = element.y + element.height / 2;
  const cos = Math.cos(element.rotation);
  const sin = Math.sin(element.rotation);
  const dx = world.x - centerX;
  const dy = world.y - centerY;
  const local = {
    x: dx * cos + dy * sin,
    y: -dx * sin + dy * cos,
  };
  const halfWidth = Math.max(0.5, Math.abs(element.width) / 2);
  const halfHeight = Math.max(0.5, Math.abs(element.height) / 2);
  if (element.type === "ellipse" || element.type === "diamond") {
    const scale =
      element.type === "ellipse"
        ? Math.hypot(local.x / halfWidth, local.y / halfHeight)
        : Math.abs(local.x) / halfWidth + Math.abs(local.y) / halfHeight;
    if (scale <= 1 || scale === 0) return 0;
    return Math.hypot(local.x, local.y) * (1 - 1 / scale);
  }
  const outsideX = Math.max(0, Math.abs(local.x) - halfWidth);
  const outsideY = Math.max(0, Math.abs(local.y) - halfHeight);
  return Math.hypot(outsideX, outsideY);
}

const SIDES: SnapSide[] = ["center", "n", "e", "s", "w"];

export type SnapTarget = {
  point: Point;
  elementId: string;
  side: SnapSide;
  /** Position along the side, 0–1, as stored in the arrow's binding. */
  focus: number;
};

export function findSnapTarget(
  world: Point,
  elements: SketchElement[],
  excludeIds: Set<string>,
  threshold = SNAP_EDGE,
  options: { midpoints?: boolean } = {},
): SnapTarget | null {
  // With midpoint snapping off, an end lands exactly where it meets the edge.
  const midpoints = options.midpoints ?? true;
  let best: (SnapTarget & { dist: number }) | null = null;

  for (const el of elements) {
    if (excludeIds.has(el.id)) continue;
    if (el.type === "line" || el.type === "arrow" || el.type === "freehand") {
      continue;
    }
    const curved = el.type === "diamond" || el.type === "ellipse";
    const box = getAabb(el);
    const mids = snapPoints(el);
    for (const [index, p] of mids.entries()) {
      if (index === 0 || !midpoints) continue;
      const side = SIDES[index] ?? "center";
      const point = curved ? attachPoint(el, side) : p;
      const dist = Math.hypot(point.x - world.x, point.y - world.y);
      if (dist <= SNAP_MID && (!best || dist < best.dist)) {
        best = { point, elementId: el.id, side, focus: 0.5, dist };
      }
    }

    if (curved) {
      const hit = outlineHit(el, box, world);
      if (hit.reach <= threshold && (!best || hit.reach < best.dist - 4)) {
        const mid = attachPoint(el, hit.side);
        const useMid =
          midpoints &&
          Math.hypot(hit.point.x - mid.x, hit.point.y - mid.y) <=
            SNAP_MID * 1.4;
        best = {
          point: useMid ? mid : hit.point,
          elementId: el.id,
          side: hit.side,
          focus: useMid ? 0.5 : hit.focus,
          dist: hit.reach,
        };
      }
      continue;
    }

    const edge = closestEdge(world, box);
    const reach = distanceToAabb(world, box);
    if (reach <= threshold && (!best || reach < best.dist - 4)) {
      const mid = sideMidpoint(box, edge.side);
      const useMid =
        midpoints &&
        Math.hypot(world.x - mid.x, world.y - mid.y) <= SNAP_MID * 1.4;
      best = {
        point: useMid ? mid : edge.point,
        elementId: el.id,
        side: edge.side,
        focus: useMid ? 0.5 : focusAlong(box, edge.side, edge.point),
        dist: reach,
      };
    }
  }

  return best
    ? {
        point: best.point,
        elementId: best.elementId,
        side: best.side,
        focus: best.focus,
      }
    : null;
}

/**
 * The outline point of a diamond or ellipse in the cursor's direction from
 * its centre. `side` and `focus` name where that ray leaves the bounding
 * box, which is how a binding finds the same point again after the shape
 * moves or resizes. `reach` is 0 inside the shape.
 */
function outlineHit(
  element: Extract<SketchElement, { type: "diamond" | "ellipse" }>,
  box: Bounds,
  world: Point,
): { point: Point; side: SnapSide; focus: number; reach: number } {
  const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  let dx = world.x - center.x;
  let dy = world.y - center.y;
  if (Math.hypot(dx, dy) < 1e-6) dy = -1;
  const halfWidth = Math.max(0.5, box.width / 2);
  const halfHeight = Math.max(0.5, box.height / 2);
  const toVertical = dx === 0 ? Infinity : halfWidth / Math.abs(dx);
  const toHorizontal = dy === 0 ? Infinity : halfHeight / Math.abs(dy);
  const exit = Math.min(toVertical, toHorizontal);
  const boxPoint = { x: center.x + dx * exit, y: center.y + dy * exit };
  const side: SnapSide =
    toVertical <= toHorizontal ? (dx > 0 ? "e" : "w") : dy > 0 ? "s" : "n";
  const focus = focusAlong(box, side, boxPoint);
  const point = attachPoint(element, side, focus);
  const outlineDistance = Math.hypot(point.x - center.x, point.y - center.y);
  const cursorDistance = Math.hypot(dx, dy);
  const reach = Math.max(
    0,
    cursorDistance > outlineDistance
      ? Math.hypot(world.x - point.x, world.y - point.y)
      : 0,
  );
  return { point, side, focus, reach };
}

function focusAlong(box: Bounds, side: SnapSide, point: Point): number {
  const t =
    side === "n" || side === "s"
      ? (point.x - box.x) / Math.max(1, box.width)
      : side === "e" || side === "w"
        ? (point.y - box.y) / Math.max(1, box.height)
        : 0.5;
  return clamp(t, 0, 1);
}

function sideMidpoint(box: Bounds, side: SnapSide): Point {
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  switch (side) {
    case "n":
      return { x: cx, y: box.y };
    case "s":
      return { x: cx, y: box.y + box.height };
    case "e":
      return { x: box.x + box.width, y: cy };
    case "w":
      return { x: box.x, y: cy };
    default:
      return { x: cx, y: cy };
  }
}

function distanceToAabb(point: Point, box: Bounds): number {
  const dx = Math.max(box.x - point.x, 0, point.x - (box.x + box.width));
  const dy = Math.max(box.y - point.y, 0, point.y - (box.y + box.height));
  if (dx === 0 && dy === 0) return 0;
  return Math.hypot(dx, dy);
}

function closestEdge(
  point: Point,
  box: Bounds,
): { point: Point; side: SnapSide } {
  const left = box.x;
  const right = box.x + box.width;
  const top = box.y;
  const bottom = box.y + box.height;
  const cx = clamp(point.x, left, right);
  const cy = clamp(point.y, top, bottom);
  const inside =
    point.x >= left && point.x <= right && point.y >= top && point.y <= bottom;

  if (inside) {
    const options = [
      {
        side: "w" as const,
        dist: point.x - left,
        point: { x: left, y: point.y },
      },
      {
        side: "e" as const,
        dist: right - point.x,
        point: { x: right, y: point.y },
      },
      {
        side: "n" as const,
        dist: point.y - top,
        point: { x: point.x, y: top },
      },
      {
        side: "s" as const,
        dist: bottom - point.y,
        point: { x: point.x, y: bottom },
      },
    ];
    options.sort((a, b) => a.dist - b.dist);
    return options[0]!;
  }

  const onVertical = point.x < left || point.x > right;
  const onHorizontal = point.y < top || point.y > bottom;
  if (onVertical && !onHorizontal) {
    return {
      side: point.x < left ? "w" : "e",
      point: { x: point.x < left ? left : right, y: cy },
    };
  }
  if (onHorizontal && !onVertical) {
    return {
      side: point.y < top ? "n" : "s",
      point: { x: cx, y: point.y < top ? top : bottom },
    };
  }
  return {
    side:
      Math.abs(point.x - cx) >= Math.abs(point.y - cy)
        ? point.x < left
          ? "w"
          : "e"
        : point.y < top
          ? "n"
          : "s",
    point: { x: cx, y: cy },
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
