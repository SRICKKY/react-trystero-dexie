import type { EllipseElement } from "../../../types/element";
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
    if (usesPenStroke(element)) {
      ctx.beginPath();
      ctx.ellipse(
        element.x + element.width / 2,
        element.y + element.height / 2,
        rx,
        ry,
        0,
        0,
        Math.PI * 2,
      );
      fillPath(ctx, element);
      strokeRoughDrawable(ctx, roughEllipseDrawable(element));
      return;
    }
    const passes = roughShapePasses(element);
    if (passes) {
      fillAndStrokePasses(ctx, element, passes);
      return;
    }
    ctx.beginPath();
    ctx.ellipse(
      element.x + element.width / 2,
      element.y + element.height / 2,
      rx,
      ry,
      0,
      0,
      Math.PI * 2,
    );
    fillAndStroke(ctx, element);
  });
}
