import type { Point, SketchElement } from "../../../types/element";
import { isLinearElement } from "../../../types/element";

export interface Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function rotatePoint(
  point: Point,
  center: Point,
  radians: number,
): Point {
  const dx = point.x - center.x;
  const dy = point.y - center.y;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  return {
    x: center.x + dx * cos - dy * sin,
    y: center.y + dx * sin + dy * cos,
  };
}

export function elementCenter(element: SketchElement): Point {
  return {
    x: element.x + element.width / 2,
    y: element.y + element.height / 2,
  };
}

export function getAabb(element: SketchElement): Bounds {
  if (isLinearElement(element) && element.points.length > 0) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of element.points) {
      const wx = element.x + p.x;
      const wy = element.y + p.y;
      minX = Math.min(minX, wx);
      minY = Math.min(minY, wy);
      maxX = Math.max(maxX, wx);
      maxY = Math.max(maxY, wy);
    }
    const pad = element.strokeWidth / 2;
    return {
      x: minX - pad,
      y: minY - pad,
      width: Math.max(1, maxX - minX + pad * 2),
      height: Math.max(1, maxY - minY + pad * 2),
    };
  }

  return {
    x: element.x,
    y: element.y,
    width: Math.max(1, element.width),
    height: Math.max(1, element.height),
  };
}

export function getRotatedCorners(element: SketchElement): Point[] {
  const box = getAabb(element);
  const center = {
    x: box.x + box.width / 2,
    y: box.y + box.height / 2,
  };
  const corners = [
    { x: box.x, y: box.y },
    { x: box.x + box.width, y: box.y },
    { x: box.x + box.width, y: box.y + box.height },
    { x: box.x, y: box.y + box.height },
  ];
  if (!element.rotation) return corners;
  return corners.map((c) => rotatePoint(c, center, element.rotation));
}

export function unionBounds(bounds: Bounds[]): Bounds | null {
  if (bounds.length === 0) return null;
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
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

export function selectionBounds(elements: SketchElement[]): Bounds | null {
  if (elements.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const el of elements) {
    for (const c of getRotatedCorners(el)) {
      minX = Math.min(minX, c.x);
      minY = Math.min(minY, c.y);
      maxX = Math.max(maxX, c.x);
      maxY = Math.max(maxY, c.y);
    }
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

export function boundsIntersect(a: Bounds, b: Bounds): boolean {
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  );
}

export function boundsContained(inner: Bounds, outer: Bounds): boolean {
  return (
    inner.x >= outer.x &&
    inner.y >= outer.y &&
    inner.x + inner.width <= outer.x + outer.width &&
    inner.y + inner.height <= outer.y + outer.height
  );
}

export function pointInBounds(point: Point, bounds: Bounds, padding = 0): boolean {
  return (
    point.x >= bounds.x - padding &&
    point.x <= bounds.x + bounds.width + padding &&
    point.y >= bounds.y - padding &&
    point.y <= bounds.y + bounds.height + padding
  );
}

export function normalizeRect(
  start: Point,
  end: Point,
  square = false,
): Bounds {
  let width = end.x - start.x;
  let height = end.y - start.y;
  if (square) {
    const size = Math.max(Math.abs(width), Math.abs(height));
    width = Math.sign(width || 1) * size;
    height = Math.sign(height || 1) * size;
  }
  const x = width < 0 ? start.x + width : start.x;
  const y = height < 0 ? start.y + height : start.y;
  return { x, y, width: Math.abs(width), height: Math.abs(height) };
}

export function diamondPoints(element: SketchElement): Point[] {
  const cx = element.x + element.width / 2;
  const cy = element.y + element.height / 2;
  return [
    { x: cx, y: element.y },
    { x: element.x + element.width, y: cy },
    { x: cx, y: element.y + element.height },
    { x: element.x, y: cy },
  ];
}

export function snapPoints(element: SketchElement): Point[] {
  const box = getAabb(element);
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  return [
    { x: cx, y: cy },
    { x: cx, y: box.y },
    { x: box.x + box.width, y: cy },
    { x: cx, y: box.y + box.height },
    { x: box.x, y: cy },
  ];
}
