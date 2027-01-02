import type { FreehandElement } from "../../../types/element";
import {
  fillPenOutline,
  sampleSmoothPolyline,
  usesPenStroke,
  withPressures,
} from "../geometry/penStroke";
import {
  applyStroke,
  fillPath,
  roughRectPath,
  smoothPolylinePath,
  strokeSmoothPolyline,
  withRotation,
} from "./style";
import { worldPoints } from "./line";

/** Whether a stroke ends where it starts, so it outlines a closed shape. */
export function isClosedStroke(points: { x: number; y: number }[]): boolean {
  if (points.length < 4) return false;
  const first = points[0]!;
  const last = points[points.length - 1]!;
  return Math.hypot(last.x - first.x, last.y - first.y) <= 0.5;
}

export function renderFreehand(
  ctx: CanvasRenderingContext2D,
  element: FreehandElement,
): void {
  withRotation(ctx, element, () => {
    const pts = worldPoints({ x: element.x, y: element.y }, element.points);
    const fillVisible =
      element.fillStyle !== "none" &&
      element.backgroundColor !== "transparent" &&
      pts.length >= 3;
    // Bucket-fill regions are fill only; their edges are other shapes' lines.
    const fillRegion = Boolean(element.fillParentId || element.fillClip);
    // A closed shape (MCP closes filled strokes) is filled and outlined.
    // Open pencil strokes stay open even with an inherited fill colour.
    const closedShape = !fillRegion && fillVisible && isClosedStroke(pts);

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

    if (fillVisible && fillRegion) {
      // Sharp polygon fill — no stroke pass (avoids covering divider lines).
      applyStroke(ctx, element);
      ctx.beginPath();
      ctx.moveTo(pts[0]!.x, pts[0]!.y);
      for (let i = 1; i < pts.length; i += 1) {
        ctx.lineTo(pts[i]!.x, pts[i]!.y);
      }
      ctx.closePath();
      fillPath(ctx, element);
    } else if (usesPenStroke(element)) {
      applyStroke(ctx, element);
      if (closedShape) {
        smoothPolylinePath(ctx, pts);
        ctx.closePath();
        fillPath(ctx, element);
      }
      fillPenOutline(
        ctx,
        sampleSmoothPolyline(withPressures(pts, element.pressures)),
        element.strokeWidth,
        closedShape ? "outline" : "stroke",
        element.strokeColor,
      );
    } else {
      applyStroke(ctx, element);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      if (closedShape) {
        // A filled shape keeps its outline on top of the fill.
        smoothPolylinePath(ctx, pts);
        ctx.closePath();
        fillPath(ctx, element);
      }
      strokeSmoothPolyline(ctx, pts);
    }

    if (clip) ctx.restore();
  });
}
