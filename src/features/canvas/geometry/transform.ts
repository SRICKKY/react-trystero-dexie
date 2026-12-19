import type {
  ArrowElement,
  LineElement,
  Point,
  SketchElement,
} from "../../../types/element";
import { cloneElement, isEditableText, isLinearElement } from "../../../types/element";
import type { Handle } from "../../../types/canvas";
import {
  type Bounds,
  elementCenter,
  getAabb,
  rotatePoint,
  selectionBounds,
} from "./bounds";

export function moveElement(
  element: SketchElement,
  dx: number,
  dy: number,
): SketchElement {
  const next = cloneElement(element);
  next.x += dx;
  next.y += dy;
  return next;
}

export function resizeElement(
  original: SketchElement,
  handle: Exclude<Handle, "rotate">,
  world: Point,
  keepAspect = false,
): SketchElement {
  const next = cloneElement(original);
  const center = elementCenter(original);
  const local = original.rotation
    ? rotatePoint(world, center, -original.rotation)
    : world;

  const box = getAabb(original);
  let { x, y, width, height } = box;

  const right = x + width;
  const bottom = y + height;

  if (handle.includes("e")) width = Math.max(4, local.x - x);
  if (handle.includes("s")) height = Math.max(4, local.y - y);
  if (handle.includes("w")) {
    const newX = Math.min(local.x, right - 4);
    width = right - newX;
    x = newX;
  }
  if (handle.includes("n")) {
    const newY = Math.min(local.y, bottom - 4);
    height = bottom - newY;
    y = newY;
  }

  if (keepAspect && box.width > 0 && box.height > 0) {
    // Scale by whichever side the handle changed most, from the opposite edge.
    const horizontal = handle.includes("e") || handle.includes("w");
    const vertical = handle.includes("n") || handle.includes("s");
    const scale =
      horizontal && vertical
        ? Math.max(width / box.width, height / box.height)
        : horizontal
          ? width / box.width
          : height / box.height;
    width = Math.max(4, box.width * scale);
    height = Math.max(4, box.height * scale);
    x = handle.includes("w") ? right - width : box.x;
    y = handle.includes("n") ? bottom - height : box.y;
    if (!vertical) y = box.y + (box.height - height) / 2;
    if (!horizontal) x = box.x + (box.width - width) / 2;
  }

  const sx = width / Math.max(1, box.width);
  const sy = height / Math.max(1, box.height);

  if (
    original.type === "line" ||
    original.type === "arrow" ||
    original.type === "freehand"
  ) {
    const linear = cloneElement(original);
    linear.points = original.points.map((p) => ({
      x: (original.x + p.x - box.x) * sx,
      y: (original.y + p.y - box.y) * sy,
    }));
    linear.x = x;
    linear.y = y;
    linear.width = width;
    linear.height = height;
    return linear;
  }

  next.x = x;
  next.y = y;
  next.width = width;
  next.height = height;

  if (original.rotation) {
    const newCenter = { x: x + width / 2, y: y + height / 2 };
    const rotatedCenter = rotatePoint(newCenter, center, original.rotation);
    next.x += rotatedCenter.x - newCenter.x;
    next.y += rotatedCenter.y - newCenter.y;
  }

  return next;
}

/** Stretch every selected element together so grouped text stays in its box. */
export function resizeSelection(
  originals: SketchElement[],
  handle: Exclude<Handle, "rotate">,
  world: Point,
  options: { keepAspect?: boolean } = {},
): SketchElement[] {
  if (originals.length === 1) {
    return [resizeElement(originals[0]!, handle, world, options.keepAspect)];
  }
  const box = selectionBounds(originals);
  if (!box || box.width < 1 || box.height < 1)
    return originals.map(cloneElement);
  const nextBox = resizeBounds(box, handle, world);
  const sx = nextBox.width / box.width;
  const sy = nextBox.height / box.height;
  return originals.map((el) => scaleElement(el, box, nextBox, sx, sy));
}

function resizeBounds(
  box: Bounds,
  handle: Exclude<Handle, "rotate">,
  world: Point,
  min = 4,
): Bounds {
  let { x, y, width, height } = box;
  const right = x + width;
  const bottom = y + height;
  if (handle.includes("e")) width = Math.max(min, world.x - x);
  if (handle.includes("s")) height = Math.max(min, world.y - y);
  if (handle.includes("w")) {
    const newX = Math.min(world.x, right - min);
    width = right - newX;
    x = newX;
  }
  if (handle.includes("n")) {
    const newY = Math.min(world.y, bottom - min);
    height = bottom - newY;
    y = newY;
  }
  return { x, y, width, height };
}

function scaleElement(
  original: SketchElement,
  from: Bounds,
  to: Bounds,
  sx: number,
  sy: number,
): SketchElement {
  const next = cloneElement(original);
  next.x = to.x + (original.x - from.x) * sx;
  next.y = to.y + (original.y - from.y) * sy;
  next.width = original.width * sx;
  next.height = original.height * sy;
  if (isLinearElement(original) && isLinearElement(next)) {
    next.points = original.points.map((p) => ({ x: p.x * sx, y: p.y * sy }));
  }
  if (isEditableText(next) && isEditableText(original)) {
    next.fontSize = Math.max(8, original.fontSize * Math.min(sx, sy));
  }
  return next;
}

export function rotateElements(
  originals: Map<string, SketchElement>,
  elements: Map<string, SketchElement>,
  center: Point,
  angleDelta: number,
): void {
  for (const [id, original] of originals) {
    const next = cloneElement(original);
    next.rotation = original.rotation + angleDelta;
    const elCenter = elementCenter(original);
    const rotated = rotatePoint(elCenter, center, angleDelta);
    next.x += rotated.x - elCenter.x;
    next.y += rotated.y - elCenter.y;
    elements.set(id, next);
  }
}

export function moveLinearPoint(
  original: ArrowElement,
  pointIndex: number,
  world: Point,
): ArrowElement;
export function moveLinearPoint(
  original: LineElement,
  pointIndex: number,
  world: Point,
): LineElement;
export function moveLinearPoint(
  original: ArrowElement | LineElement,
  pointIndex: number,
  world: Point,
): ArrowElement | LineElement;
export function moveLinearPoint(
  original: ArrowElement | LineElement,
  pointIndex: number,
  world: Point,
): ArrowElement | LineElement {
  if (pointIndex < 0 || pointIndex >= original.points.length) {
    return cloneElement(original);
  }

  const center = elementCenter(original);
  const localWorld = original.rotation
    ? rotatePoint(world, center, -original.rotation)
    : world;
  const currentPoint = original.points[pointIndex]!;
  const currentWorld = rotatePoint(
    { x: original.x + currentPoint.x, y: original.y + currentPoint.y },
    center,
    original.rotation,
  );
  if (Math.hypot(currentWorld.x - world.x, currentWorld.y - world.y) < 0.01) {
    return cloneElement(original);
  }

  const absolutePoints = original.points.map((point, index) =>
    index === pointIndex
      ? { x: localWorld.x, y: localWorld.y }
      : { x: original.x + point.x, y: original.y + point.y },
  );
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const point of absolutePoints) {
    minX = Math.min(minX, point.x);
    maxX = Math.max(maxX, point.x);
    minY = Math.min(minY, point.y);
    maxY = Math.max(maxY, point.y);
  }
  const next = cloneElement(original);
  next.width = Math.max(1, maxX - minX);
  next.height = Math.max(1, maxY - minY);
  next.x = center.x - next.width / 2;
  next.y = center.y - next.height / 2;
  next.points = absolutePoints.map((point) => ({
    x: point.x - next.x,
    y: point.y - next.y,
  }));
  if (next.type === "arrow" || next.type === "line") {
    if (pointIndex === 0) next.startBinding = null;
    if (pointIndex === original.points.length - 1) next.endBinding = null;
    if (
      next.type === "arrow" &&
      pointIndex > 0 &&
      pointIndex < original.points.length - 1
    ) {
      next.manualRoute = true;
    }
  }
  return next;
}

export function angleFrom(center: Point, point: Point): number {
  return Math.atan2(point.y - center.y, point.x - center.x);
}
