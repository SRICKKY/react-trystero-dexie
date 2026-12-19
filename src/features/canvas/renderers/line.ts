import type { LineElement, Point } from "../../../types/element";
import { usesPenStroke } from "../geometry/penStroke";
import { roughOpenDrawable, strokeRoughDrawable } from "../geometry/roughjsStroke";
import { applyStroke, strokeSmoothPolyline, withRotation } from "./style";

export function worldPoints(
  origin: Point,
  points: Point[],
): Point[] {
  return points.map((p) => ({ x: origin.x + p.x, y: origin.y + p.y }));
}

export function renderLine(
  ctx: CanvasRenderingContext2D,
  element: LineElement,
): void {
  withRotation(ctx, element, () => {
    applyStroke(ctx, element);
    const pts = worldPoints({ x: element.x, y: element.y }, element.points);
    if (usesPenStroke(element)) {
      strokeRoughDrawable(ctx, roughOpenDrawable(pts, element));
      return;
    }
    strokeSmoothPolyline(ctx, pts);
  });
}
