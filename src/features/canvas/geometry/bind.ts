import type {
  ArrowElement,
  Binding,
  LineElement,
  Point,
  SketchElement,
} from "../../../types/element";
import { cloneElement } from "../../../types/element";
import { getAabb } from "./bounds";
import {
  arrowTypeOf,
  applyArrowRoute,
  headingFromSide,
  sideOfPoint,
  type SnapSide,
} from "./elbow";

export function attachPoint(
  element: SketchElement,
  side: SnapSide,
  focus = 0.5,
): Point {
  const box = getAabb(element);
  const t = Math.min(1, Math.max(0, focus));
  let edge: Point;
  switch (side) {
    case "n":
      edge = { x: box.x + box.width * t, y: box.y };
      break;
    case "s":
      edge = { x: box.x + box.width * t, y: box.y + box.height };
      break;
    case "e":
      edge = { x: box.x + box.width, y: box.y + box.height * t };
      break;
    case "w":
      edge = { x: box.x, y: box.y + box.height * t };
      break;
    default:
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  }
  if (
    element.type === "rectangle" ||
    element.type === "diamond" ||
    element.type === "ellipse"
  ) {
    // The point on the shape's own outline in the direction of the
    // bounding-box point, so diamonds and ellipses connect on their edge.
    const center = {
      x: element.x + element.width / 2,
      y: element.y + element.height / 2,
    };
    return outlinePointToward(element, {
      x: edge.x - center.x,
      y: edge.y - center.y,
    });
  }
  return edge;
}

/**
 * Where a ray from the shape's centre in `direction` (world space) leaves
 * its outline, taking the shape's rotation into account.
 */
export function outlinePointToward(
  element: Extract<
    SketchElement,
    { type: "rectangle" | "diamond" | "ellipse" }
  >,
  direction: Point,
): Point {
  const center = {
    x: element.x + element.width / 2,
    y: element.y + element.height / 2,
  };
  if (Math.hypot(direction.x, direction.y) < 1e-9) return center;
  const halfWidth = Math.max(0.5, element.width / 2);
  const halfHeight = Math.max(0.5, element.height / 2);
  const cos = Math.cos(element.rotation);
  const sin = Math.sin(element.rotation);
  const local = {
    x: direction.x * cos + direction.y * sin,
    y: -direction.x * sin + direction.y * cos,
  };
  const scale =
    element.type === "ellipse"
      ? 1 / Math.sqrt((local.x / halfWidth) ** 2 + (local.y / halfHeight) ** 2)
      : element.type === "diamond"
        ? 1 / (Math.abs(local.x) / halfWidth + Math.abs(local.y) / halfHeight)
        : Math.min(
            local.x === 0 ? Infinity : halfWidth / Math.abs(local.x),
            local.y === 0 ? Infinity : halfHeight / Math.abs(local.y),
          );
  const localPoint = { x: local.x * scale, y: local.y * scale };
  return {
    x: center.x + localPoint.x * cos - localPoint.y * sin,
    y: center.y + localPoint.x * sin + localPoint.y * cos,
  };
}

export function inferBindingSide(
  element: SketchElement,
  point: Point,
): SnapSide {
  return sideOfPoint(getAabb(element), point);
}

export function resolvedBinding(
  binding: Binding | null,
  fallback: Point,
  elements: Map<string, SketchElement> | Iterable<SketchElement>,
): { point: Point; side?: SnapSide } {
  if (!binding) return { point: fallback };
  const target = getElement(elements, binding.elementId);
  if (!target) return { point: fallback };
  const side =
    headingFromSide(binding.side) ?? inferBindingSide(target, fallback);
  return { point: attachPoint(target, side, binding.focus), side };
}

export function findArrowsBoundTo(
  elements: Iterable<SketchElement>,
  targetIds: Set<string>,
): ArrowElement[] {
  const out: ArrowElement[] = [];
  for (const el of elements) {
    if (el.type !== "arrow") continue;
    if (
      (el.startBinding && targetIds.has(el.startBinding.elementId)) ||
      (el.endBinding && targetIds.has(el.endBinding.elementId))
    ) {
      out.push(el);
    }
  }
  return out;
}

/** Re-attach and re-route arrows whose start/end shapes moved. */
export function rerouteBoundArrows(
  elements: Map<string, SketchElement>,
  movedIds: Set<string>,
): string[] {
  const dirty: string[] = [];
  for (const arrow of findArrowsBoundTo(elements.values(), movedIds)) {
    const startWorld = {
      x: arrow.x + (arrow.points[0]?.x ?? 0),
      y: arrow.y + (arrow.points[0]?.y ?? 0),
    };
    const last = arrow.points[arrow.points.length - 1] ?? arrow.points[0];
    const endWorld = {
      x: arrow.x + (last?.x ?? 0),
      y: arrow.y + (last?.y ?? 0),
    };
    const start = resolvedBinding(arrow.startBinding, startWorld, elements);
    const end = resolvedBinding(arrow.endBinding, endWorld, elements);
    const bindings = {
      ...arrow,
      startBinding: withSide(arrow.startBinding, start.side),
      endBinding: withSide(arrow.endBinding, end.side),
    };
    const next = arrow.manualRoute
      ? keepBendPoints(bindings, start.point, end.point)
      : arrowTypeOf(arrow) === "elbow"
        ? applyArrowRoute(bindings, start.point, end.point, {
            start: clearanceToBox(arrow.startBinding, start, elements),
            end: clearanceToBox(arrow.endBinding, end, elements),
          })
        : stretchArrowEndpoints(bindings, start.point, end.point);
    elements.set(next.id, next);
    dirty.push(next.id);
  }
  for (const element of elements.values()) {
    if (element.type !== "line") continue;
    if (
      !(
        (element.startBinding && movedIds.has(element.startBinding.elementId)) ||
        (element.endBinding && movedIds.has(element.endBinding.elementId))
      )
    ) {
      continue;
    }
    const next = rerouteBoundLine(element, elements);
    elements.set(next.id, next);
    dirty.push(next.id);
  }
  return dirty;
}

/** Moves a line's bound ends onto the shapes they were released on. */
function rerouteBoundLine(
  line: LineElement,
  elements: Map<string, SketchElement>,
): LineElement {
  const startWorld = {
    x: line.x + (line.points[0]?.x ?? 0),
    y: line.y + (line.points[0]?.y ?? 0),
  };
  const last = line.points[line.points.length - 1] ?? line.points[0];
  const endWorld = {
    x: line.x + (last?.x ?? 0),
    y: line.y + (last?.y ?? 0),
  };
  const start = resolvedBinding(line.startBinding ?? null, startWorld, elements);
  const end = resolvedBinding(line.endBinding ?? null, endWorld, elements);
  const world = line.points.map((point) => ({
    x: line.x + point.x,
    y: line.y + point.y,
  }));
  if (world.length === 0) world.push(start.point, end.point);
  world[0] = start.point;
  world[world.length - 1] = end.point;
  const origin = world[0]!;
  const points = world.map((point) => ({
    x: point.x - origin.x,
    y: point.y - origin.y,
  }));
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const point of points) {
    minX = Math.min(minX, point.x);
    maxX = Math.max(maxX, point.x);
    minY = Math.min(minY, point.y);
    maxY = Math.max(maxY, point.y);
  }
  return {
    ...line,
    x: origin.x,
    y: origin.y,
    points,
    width: Math.max(1, maxX - minX),
    height: Math.max(1, maxY - minY),
    startBinding: withSide(line.startBinding ?? null, start.side),
    endBinding: withSide(line.endBinding ?? null, end.side),
  };
}

/** How far `end` sits inside its bound shape's box along the side's heading. */
function clearanceToBox(
  binding: Binding | null,
  end: { point: Point; side?: SnapSide },
  elements: Map<string, SketchElement>,
): number {
  const target = binding ? elements.get(binding.elementId) : undefined;
  if (!target) return 0;
  const box = getAabb(target);
  const { point } = end;
  switch (end.side) {
    case "n":
      return Math.max(0, point.y - box.y);
    case "s":
      return Math.max(0, box.y + box.height - point.y);
    case "e":
      return Math.max(0, box.x + box.width - point.x);
    case "w":
      return Math.max(0, point.x - box.x);
    default:
      return 0;
  }
}

/** Points closer than this on one axis count as a straight run. */
const AXIS_ALIGN = 2;

/**
 * Moves only the arrow's ends and leaves the user's bend points where they
 * are. On an elbow arrow, a first or last run that was horizontal or
 * vertical stays so: the bend next to the moved end slides along with it.
 */
function keepBendPoints(
  arrow: ArrowElement,
  start: Point,
  end: Point,
): ArrowElement {
  const before = arrow.points.map((point) => ({
    x: arrow.x + point.x,
    y: arrow.y + point.y,
  }));
  if (before.length < 3) return stretchArrowEndpoints(arrow, start, end);
  const after = before.map((point) => ({ ...point }));
  const last = after.length - 1;
  after[0] = start;
  after[last] = end;
  if (arrowTypeOf(arrow) === "elbow") {
    keepRunStraight(before[0]!, before[1]!, start, after[1]!);
    keepRunStraight(before[last]!, before[last - 1]!, end, after[last - 1]!);
  }
  return withWorldPoints(arrow, after);
}

function keepRunStraight(
  endBefore: Point,
  bendBefore: Point,
  endAfter: Point,
  bend: Point,
): void {
  if (Math.abs(endBefore.y - bendBefore.y) < AXIS_ALIGN) bend.y = endAfter.y;
  else if (Math.abs(endBefore.x - bendBefore.x) < AXIS_ALIGN)
    bend.x = endAfter.x;
}

function stretchArrowEndpoints(
  arrow: ArrowElement,
  start: Point,
  end: Point,
): ArrowElement {
  const currentPoints = arrow.points.map((point) => ({
    x: arrow.x + point.x,
    y: arrow.y + point.y,
  }));
  const previousStart = currentPoints[0] ?? start;
  const previousEnd = currentPoints[currentPoints.length - 1] ?? previousStart;
  const startDelta = {
    x: start.x - previousStart.x,
    y: start.y - previousStart.y,
  };
  const endDelta = {
    x: end.x - previousEnd.x,
    y: end.y - previousEnd.y,
  };
  const lastIndex = Math.max(1, currentPoints.length - 1);
  const stretchedPoints = currentPoints.map((point, index) => {
    const progress = index / lastIndex;
    return {
      x: point.x + startDelta.x * (1 - progress) + endDelta.x * progress,
      y: point.y + startDelta.y * (1 - progress) + endDelta.y * progress,
    };
  });
  if (stretchedPoints.length === 0) {
    stretchedPoints.push(start, end);
  } else {
    stretchedPoints[0] = start;
    stretchedPoints[stretchedPoints.length - 1] = end;
  }
  return withWorldPoints(arrow, stretchedPoints);
}

/** The arrow placed at its first point, with `world` as its points. */
function withWorldPoints(arrow: ArrowElement, world: Point[]): ArrowElement {
  const start = world[0]!;
  const points = world.map((point) => ({
    x: point.x - start.x,
    y: point.y - start.y,
  }));
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const point of points) {
    minX = Math.min(minX, point.x);
    maxX = Math.max(maxX, point.x);
    minY = Math.min(minY, point.y);
    maxY = Math.max(maxY, point.y);
  }
  return {
    ...arrow,
    x: start.x,
    y: start.y,
    width: Math.max(1, maxX - minX),
    height: Math.max(1, maxY - minY),
    points,
  };
}

export function snapshotBoundArrows(
  elements: Map<string, SketchElement>,
  movedIds: Set<string>,
): SketchElement[] {
  const lines = [...elements.values()].filter(
    (element): element is LineElement =>
      element.type === "line" &&
      ((element.startBinding != null &&
        movedIds.has(element.startBinding.elementId)) ||
        (element.endBinding != null &&
          movedIds.has(element.endBinding.elementId))),
  );
  return [...findArrowsBoundTo(elements.values(), movedIds), ...lines].map(
    cloneElement,
  );
}

function withSide(
  binding: Binding | null,
  side: SnapSide | undefined,
): Binding | null {
  if (!binding) return null;
  return side ? { ...binding, side } : binding;
}

function getElement(
  elements: Map<string, SketchElement> | Iterable<SketchElement>,
  id: string,
): SketchElement | undefined {
  if (elements instanceof Map) return elements.get(id);
  for (const el of elements) {
    if (el.id === id) return el;
  }
  return undefined;
}
