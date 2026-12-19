import type { RectangleElement } from "../../../types/element";
import { usesPenStroke } from "../geometry/penStroke";
import {
  roughRectangleDrawable,
  strokeRoughDrawable,
} from "../geometry/roughjsStroke";
import {
  applyStroke,
  fillAndStroke,
  fillAndStrokePasses,
  fillPath,
  roughRectPath,
  roughShapePasses,
  withRotation,
} from "./style";

export function renderRectangle(
  ctx: CanvasRenderingContext2D,
  element: RectangleElement,
): void {
  withRotation(ctx, element, () => {
    const clip = element.fillClip;
    if (clip) {
      ctx.save();
      roughRectPath(
        ctx,
        clip.x,
        clip.y,
        clip.width,
        clip.height,
        0,
        0,
        clip.roundness ?? "round",
      );
      ctx.clip();
    }
    applyStroke(ctx, element);
    if (usesPenStroke(element)) {
      roughRectPath(
        ctx,
        element.x,
        element.y,
        element.width,
        element.height,
        0,
        0,
        element.roundness ?? "round",
      );
      fillPath(ctx, element);
      strokeRoughDrawable(ctx, roughRectangleDrawable(element));
    } else {
      const passes = roughShapePasses(element);
      if (passes) {
        fillAndStrokePasses(ctx, element, passes);
      } else {
        roughRectPath(
          ctx,
          element.x,
          element.y,
          element.width,
          element.height,
          element.seed,
          0,
          element.roundness ?? "round",
        );
        fillAndStroke(ctx, element);
      }
    }
    if (clip) ctx.restore();
  });
}
