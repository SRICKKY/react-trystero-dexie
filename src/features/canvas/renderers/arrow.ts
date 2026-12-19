import type { ArrowElement, Point } from "../../../types/element";
import {
  arrowTypeOf,
  elbowCornerRadius,
  isElbowArrow,
} from "../geometry/elbow";
import {
  applyStroke,
  strokeElbowPolyline,
  strokeSmoothPolyline,
  withRotation,
} from "./style";
import { worldPoints } from "./line";

function strokeSharpPolyline(
  ctx: CanvasRenderingContext2D,
  points: Point[],
): void {
  if (points.length === 0) return;
  ctx.save();
  ctx.lineJoin = "miter";
  ctx.beginPath();
  ctx.moveTo(points[0]!.x, points[0]!.y);
  for (const point of points.slice(1)) ctx.lineTo(point.x, point.y);
  ctx.stroke();
  ctx.restore();
}

function drawArrowhead(
  ctx: CanvasRenderingContext2D,
  from: Point,
  to: Point,
  size: number,
  kind: "arrow" | "triangle" | "dot",
): void {
  if (kind === "triangle") {
    // A filled head, as in Excalidraw.
    const angle = Math.atan2(to.y - from.y, to.x - from.x);
    ctx.beginPath();
    ctx.moveTo(to.x, to.y);
    ctx.lineTo(
      to.x - size * Math.cos(angle - Math.PI / 7),
      to.y - size * Math.sin(angle - Math.PI / 7),
    );
    ctx.lineTo(
      to.x - size * Math.cos(angle + Math.PI / 7),
      to.y - size * Math.sin(angle + Math.PI / 7),
    );
    ctx.closePath();
    ctx.save();
    ctx.setLineDash([]);
    ctx.lineJoin = "round";
    ctx.fillStyle = ctx.strokeStyle;
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    return;
  }
  if (kind === "dot") {
    ctx.beginPath();
    ctx.arc(to.x, to.y, Math.max(2, size / 3), 0, Math.PI * 2);
    ctx.fillStyle = ctx.strokeStyle;
    ctx.fill();
    return;
  }
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  ctx.beginPath();
  ctx.moveTo(to.x, to.y);
  ctx.lineTo(
    to.x - size * Math.cos(angle - Math.PI / 7),
    to.y - size * Math.sin(angle - Math.PI / 7),
  );
  ctx.moveTo(to.x, to.y);
  ctx.lineTo(
    to.x - size * Math.cos(angle + Math.PI / 7),
    to.y - size * Math.sin(angle + Math.PI / 7),
  );
  ctx.stroke();
}

export function renderArrow(
  ctx: CanvasRenderingContext2D,
  element: ArrowElement,
): void {
  withRotation(ctx, element, () => {
    applyStroke(ctx, element);
    const pts = worldPoints({ x: element.x, y: element.y }, element.points);
    // Same stroke as the quick-create ghost. Pen ink would thicken and
    // streamline the shaft, so the committed arrow would not match the preview.
    if (isElbowArrow(element)) {
      strokeElbowPolyline(ctx, pts, elbowCornerRadius(element));
    } else if (arrowTypeOf(element) === "sharp") {
      strokeSharpPolyline(ctx, pts);
    } else {
      strokeSmoothPolyline(ctx, pts);
    }
    if (pts.length < 2) return;
    const size = Math.max(10, element.strokeWidth * 4);
    if (element.endArrowhead !== "none") {
      drawArrowhead(
        ctx,
        pts[pts.length - 2]!,
        pts[pts.length - 1]!,
        size,
        element.endArrowhead,
      );
    }
    if (element.startArrowhead !== "none") {
      drawArrowhead(ctx, pts[1]!, pts[0]!, size, element.startArrowhead);
    }
  });
}
