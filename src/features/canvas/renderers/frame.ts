import type { FrameElement, SketchElement } from "../../../types/element";
import { FRAME_LABEL_SIZE } from "../../../types/element";
import { applyStroke, fillAndStroke, withRotation } from "./style";

export function renderFrame(
  ctx: CanvasRenderingContext2D,
  element: FrameElement,
  options?: { hideText?: boolean },
): void {
  withRotation(ctx, element, () => {
    applyStroke(ctx, element);
    ctx.beginPath();
    const radius = frameRadius(element);
    if (typeof ctx.roundRect === "function") {
      ctx.roundRect(
        element.x,
        element.y,
        element.width,
        element.height,
        radius,
      );
    } else {
      ctx.rect(element.x, element.y, element.width, element.height);
    }
    fillAndStroke(ctx, element);
    // The name field covers the label while the frame is being renamed.
    if (options?.hideText) return;

    ctx.save();
    ctx.setLineDash([]);
    ctx.globalAlpha = element.opacity;
    ctx.fillStyle = element.strokeColor;
    ctx.font = `500 ${FRAME_LABEL_SIZE}px ui-sans-serif, system-ui, sans-serif`;
    ctx.textAlign = "left";
    ctx.textBaseline = "bottom";
    ctx.fillText(
      element.name,
      element.x,
      element.y - 6,
      Math.max(0, element.width),
    );
    ctx.restore();
  });
}

/** The corner radius a frame draws with. */
export function frameRadius(frame: FrameElement): number {
  return frame.roundness === "sharp" ? 0 : frame.roundness === "soft" ? 16 : 10;
}

/**
 * The frame that clips `element`, as in Excalidraw: its contents are cut off
 * at its edge. An arrow bound to something outside its frame is left whole,
 * so connectors between frames still reach both ends.
 */
export function clippingFrame(
  element: SketchElement,
  elements: ReadonlyMap<string, SketchElement>,
): FrameElement | null {
  if (element.type === "frame" || !element.frameId) return null;
  const frame = elements.get(element.frameId);
  if (!frame || frame.type !== "frame") return null;
  if (element.type === "arrow") {
    for (const binding of [element.startBinding, element.endBinding]) {
      if (!binding) continue;
      const target = elements.get(binding.elementId);
      if (target && (target.frameId ?? null) !== frame.id) return null;
    }
  }
  return frame;
}

/** Clips everything drawn after this to the inside of `frame`. */
export function clipToFrame(
  ctx: CanvasRenderingContext2D,
  frame: FrameElement,
): void {
  const cx = frame.x + frame.width / 2;
  const cy = frame.y + frame.height / 2;
  if (frame.rotation) {
    ctx.translate(cx, cy);
    ctx.rotate(frame.rotation);
    ctx.translate(-cx, -cy);
  }
  ctx.beginPath();
  if (typeof ctx.roundRect === "function") {
    ctx.roundRect(frame.x, frame.y, frame.width, frame.height, frameRadius(frame));
  } else {
    ctx.rect(frame.x, frame.y, frame.width, frame.height);
  }
  ctx.clip();
  if (frame.rotation) {
    ctx.translate(cx, cy);
    ctx.rotate(-frame.rotation);
    ctx.translate(-cx, -cy);
  }
}
