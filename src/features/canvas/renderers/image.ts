import type { ImageElement } from "../../../types/element";
import { applyStroke, withRotation } from "./style";

export function renderImage(
  ctx: CanvasRenderingContext2D,
  element: ImageElement,
  image: CanvasImageSource | null,
): void {
  withRotation(ctx, element, () => {
    applyStroke(ctx, element);
    if (image) {
      ctx.drawImage(image, element.x, element.y, element.width, element.height);
    } else {
      ctx.fillStyle = "rgba(28, 25, 23, 0.06)";
      ctx.fillRect(element.x, element.y, element.width, element.height);
      ctx.strokeStyle = "rgba(28, 25, 23, 0.25)";
      ctx.strokeRect(element.x, element.y, element.width, element.height);
    }
  });
}
