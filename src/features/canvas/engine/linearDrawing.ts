import type { Point } from "../../../types/element";

export interface LinearGeometry {
  points: Point[];
  width: number;
  height: number;
}

export function appendLinearPoint(points: Point[], point: Point): Point[] {
  const previous = points[points.length - 1];
  if (
    previous &&
    Math.abs(previous.x - point.x) < 0.01 &&
    Math.abs(previous.y - point.y) < 0.01
  ) {
    return points;
  }
  return [...points, point];
}

export function linearGeometry(
  origin: Point,
  absolutePoints: Point[],
): LinearGeometry {
  const points = absolutePoints.map((point) => ({
    x: point.x - origin.x,
    y: point.y - origin.y,
  }));
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  return {
    points,
    width: Math.max(1, Math.max(...xs) - Math.min(...xs)),
    height: Math.max(1, Math.max(...ys) - Math.min(...ys)),
  };
}
