import type { EmbedElement } from "../../../types/element";
import { EMBED_CHROME_HEIGHT, EMBED_INSET } from "../../../types/element";
import { embedHostname } from "../../../lib/embedUrl";
import { applyStroke, fillAndStroke, withRotation } from "./style";

export function renderEmbed(
  ctx: CanvasRenderingContext2D,
  element: EmbedElement,
): void {
  withRotation(ctx, element, () => {
    applyStroke(ctx, element);
    ctx.lineWidth = Math.max(2, element.strokeWidth);
    ctx.beginPath();
    if (typeof ctx.roundRect === "function") {
      ctx.roundRect(element.x, element.y, element.width, element.height, 10);
    } else {
      ctx.rect(element.x, element.y, element.width, element.height);
    }
    fillAndStroke(ctx, element);

    const chrome = Math.min(EMBED_CHROME_HEIGHT, Math.max(24, element.height * 0.18));
    ctx.save();
    ctx.globalAlpha = element.opacity;
    ctx.fillStyle = "rgba(28, 25, 23, 0.08)";
    if (typeof ctx.roundRect === "function") {
      ctx.beginPath();
      ctx.roundRect(element.x, element.y, element.width, chrome, [10, 10, 0, 0]);
      ctx.fill();
    } else {
      ctx.fillRect(element.x, element.y, element.width, chrome);
    }

    const gripY = element.y + chrome / 2;
    const gripX = element.x + element.width - EMBED_INSET - 12;
    ctx.fillStyle = "rgba(28, 25, 23, 0.35)";
    for (const dx of [-6, 0, 6]) {
      ctx.beginPath();
      ctx.arc(gripX + dx, gripY, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = element.strokeColor;
    ctx.font = `500 12px ui-sans-serif, system-ui, sans-serif`;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(
      embedHostname(element.url),
      element.x + EMBED_INSET,
      gripY,
      Math.max(0, element.width - EMBED_INSET * 2 - 28),
    );
    ctx.restore();
  });
}
