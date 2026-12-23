import { ellipseArc, type EllipseElement } from "../../../types/element";
import { usesPenStroke } from "../geometry/penStroke";
import {
  roughEllipseDrawable,
  strokeRoughDrawable,
} from "../geometry/roughjsStroke";
import {
  applyStroke,
  fillAndStroke,
  fillAndStrokePasses,
  fillPath,
  roughShapePasses,
  withRotation,
} from "./style";

export function renderEllipse(
  ctx: CanvasRenderingContext2D,
  element: EllipseElement,
): void {
  withRotation(ctx, element, () => {
    applyStroke(ctx, element);
    const rx = Math.max(0.5, element.width / 2);
    const ry = Math.max(0.5, element.height / 2);
    const cx = element.x + element.width / 2;
    const cy = element.y + element.height / 2;
    const arc = ellipseArc(element);
    // A whole ellipse, or a pie slice: centre, along the arc, and back.
    const outline = () => {
      ctx.beginPath();
      if (arc) {
        ctx.moveTo(cx, cy);
        ctx.ellipse(cx, cy, rx, ry, 0, arc.start, arc.end);
        ctx.closePath();
      } else {
        ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      }
    };
    if (usesPenStroke(element)) {
      outline();
      fillPath(ctx, element);
      strokeRoughDrawable(ctx, roughEllipseDrawable(element));
      return;
    }
    const passes = roughShapePasses(element);
    if (passes) {
      fillAndStrokePasses(ctx, element, passes);
      return;
    }
    outline();
    fillAndStroke(ctx, element);
  });
}
