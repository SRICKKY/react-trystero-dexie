import type { NoteElement } from "../../../types/element";
import {
  formatNoteDate,
  NOTE_DATE_RESERVE,
  NOTE_DATE_SIZE,
  NOTE_PADDING,
} from "../../../types/element";
import { applyStroke, fillAndStroke, withRotation } from "./style";
import { fontString } from "./text";

export function wrapNoteLines(
  ctx: CanvasRenderingContext2D,
  element: NoteElement,
  maxWidth: number,
): string[] {
  ctx.save();
  ctx.font = fontString(element);
  const paragraphs = element.text.length ? element.text.split("\n") : [""];
  const lines: string[] = [];
  for (const paragraph of paragraphs) {
    if (!paragraph) {
      lines.push("");
      continue;
    }
    const words = paragraph.split(" ");
    let current = "";
    for (const word of words) {
      const next = current ? `${current} ${word}` : word;
      if (ctx.measureText(next).width <= maxWidth || !current) {
        current = next;
      } else {
        lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
  }
  ctx.restore();
  return lines;
}

function drawNoteDate(
  ctx: CanvasRenderingContext2D,
  element: NoteElement,
): void {
  if (!element.createdAt) return;
  ctx.font = `${NOTE_DATE_SIZE}px ui-sans-serif, system-ui, sans-serif`;
  ctx.fillStyle = "rgba(28, 25, 23, 0.55)";
  ctx.textBaseline = "bottom";
  ctx.textAlign = "right";
  ctx.fillText(
    formatNoteDate(element.createdAt),
    element.x + element.width - NOTE_PADDING,
    element.y + element.height - 10,
    Math.max(8, element.width - NOTE_PADDING * 2),
  );
}

export function renderNote(
  ctx: CanvasRenderingContext2D,
  element: NoteElement,
  options?: { hideText?: boolean },
): void {
  withRotation(ctx, element, () => {
    applyStroke(ctx, element);
    ctx.beginPath();
    const radius =
      element.roundness === "sharp"
        ? 0
        : element.roundness === "soft"
          ? 16
          : 10;
    ctx.roundRect(element.x, element.y, element.width, element.height, radius);
    fillAndStroke(ctx, element);
    drawNoteDate(ctx, element);

    if (options?.hideText) return;

    const maxWidth = Math.max(8, element.width - NOTE_PADDING * 2);
    ctx.font = fontString(element);
    ctx.fillStyle = "#1c1917";
    ctx.textBaseline = "top";
    ctx.textAlign = "left";
    const lines = wrapNoteLines(ctx, element, maxWidth);
    const lineHeight = element.fontSize * 1.35;
    const textHeight = Math.max(
      8,
      element.height - NOTE_PADDING - NOTE_DATE_RESERVE,
    );
    const maxLines = Math.max(1, Math.floor(textHeight / lineHeight));
    lines.slice(0, maxLines).forEach((line, i) => {
      ctx.fillText(
        line,
        element.x + NOTE_PADDING,
        element.y +
          NOTE_PADDING +
          (lineHeight - element.fontSize) / 2 +
          i * lineHeight,
        maxWidth,
      );
    });
  });
}
