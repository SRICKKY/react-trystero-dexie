import type { DiamondElement } from "../../../types/element";
import { diamondPoints } from "../geometry/bounds";
import { usesPenStroke } from "../geometry/penStroke";
import {
  roughDiamondDrawable,
  strokeRoughDrawable,
} from "../geometry/roughjsStroke";
import {
  applyStroke,
  fillAndStroke,
  fillAndStrokePasses,
  fillPath,
  roughShapePasses,
  traceOutline,
  withRotation,
} from "./style";

export function renderDiamond(
  ctx: CanvasRenderingContext2D,
  element: DiamondElement,
): void {
  withRotation(ctx, element, () => {
    applyStroke(ctx, element);
    const corners = diamondPoints(element);
    if (usesPenStroke(element)) {
      traceOutline(ctx, corners);
      fillPath(ctx, element);
      strokeRoughDrawable(ctx, roughDiamondDrawable(element));
      return;
    }
    const passes = roughShapePasses(element);
    if (passes) {
      fillAndStrokePasses(ctx, element, passes);
      return;
    }
    traceOutline(ctx, corners);
    fillAndStroke(ctx, element);
  });
}
