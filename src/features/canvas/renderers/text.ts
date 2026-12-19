import type { EditableTextElement, TextElement } from "../../../types/element";
import { FONT_STACK, applyStroke, withRotation } from "./style";
import { measureWrappedText } from "../geometry/boundText";

export function fontString(element: EditableTextElement): string {
  const italic = element.fontStyle === "italic" ? "italic " : "";
  const weight = element.fontWeight === "bold" ? "700" : "400";
  const fontFamily = FONT_STACK[element.fontFamily] ?? FONT_STACK.sans;
  return `${italic}${weight} ${element.fontSize}px ${fontFamily}`;
}

/** Empty space above the glyphs inside a free-text box. Bound text has none. */
export function textBlockOffset(
  element: Pick<TextElement, "textOffsetY" | "containerId">,
): number {
  if (element.containerId) return 0;
  const offset = element.textOffsetY ?? 0;
  return Number.isFinite(offset) && offset > 0 ? offset : 0;
}

const TEXT_BOX_SLACK = 1;

/**
 * Keep a free-text box the user stretched taller than its glyphs.
 * A box that already hugs the text shrinks and grows with the content.
 * `previousContentHeight` is the glyph height before this edit; without it
 * the current box is compared to the new metrics.
 */
export function fitFreeTextBox(
  element: TextElement,
  measured: { width: number; height: number },
  previousContentHeight?: number,
): TextElement {
  const offset = textBlockOffset(element);
  const previousNatural = (previousContentHeight ?? measured.height) + offset;
  const hugging = element.height - previousNatural < TEXT_BOX_SLACK;
  const natural = measured.height + offset;
  const height = hugging ? natural : Math.max(element.height, natural);
  const width = element.autoResize === false ? element.width : measured.width;
  const next: TextElement = { ...element, width, height };
  if (offset > 0.5) next.textOffsetY = offset;
  else delete next.textOffsetY;
  return next;
}

/** Max wrap width, or null when the text should grow with its content. */
export function textWrapWidth(
  element: Pick<TextElement, "containerId" | "autoResize" | "width">,
): number | null {
  if (element.containerId) {
    return element.width > 0 ? element.width : null;
  }
  if (element.autoResize === false && element.width > 0) {
    return element.width;
  }
  return null;
}

export function measureText(
  ctx: CanvasRenderingContext2D,
  element: Pick<
    TextElement,
    "text" | "fontSize" | "fontFamily" | "fontWeight" | "fontStyle"
  > &
    Partial<Pick<TextElement, "containerId" | "width" | "autoResize">>,
): { width: number; height: number } {
  ctx.save();
  ctx.font = fontString(element as TextElement);
  const maxWidth = textWrapWidth({
    containerId: element.containerId,
    autoResize: element.autoResize,
    width: element.width ?? 0,
  });
  const metrics = measureWrappedText(element, maxWidth, (line) =>
    ctx.measureText(line).width,
  );
  ctx.restore();
  return {
    width: maxWidth != null ? Math.max(maxWidth, 12) : metrics.width,
    height: metrics.height,
  };
}

/** Space around a text background, such as a connector label's. */
export const TEXT_BACKGROUND_PADDING = 4;

/** Whether text draws a background behind itself. */
export function hasTextBackground(
  element: Pick<TextElement, "fillStyle" | "backgroundColor">,
): boolean {
  return (
    element.fillStyle !== "none" &&
    !!element.backgroundColor &&
    element.backgroundColor !== "transparent"
  );
}

export function renderText(
  ctx: CanvasRenderingContext2D,
  element: TextElement,
): void {
  withRotation(ctx, element, () => {
    if (hasTextBackground(element)) {
      const pad = TEXT_BACKGROUND_PADDING;
      ctx.fillStyle = element.backgroundColor;
      ctx.beginPath();
      ctx.roundRect(
        element.x - pad,
        element.y - pad / 2,
        element.width + pad * 2,
        element.height + pad,
        3,
      );
      ctx.fill();
    }
    applyStroke(ctx, element);
    ctx.font = fontString(element);
    ctx.fillStyle = element.strokeColor;
    ctx.textBaseline = "top";
    ctx.textAlign = element.textAlign;
    const maxWidth = textWrapWidth(element);
    const { lines } = measureWrappedText(element, maxWidth, (line) =>
      ctx.measureText(line).width,
    );
    const lineHeight = element.fontSize * 1.3;
    let x = element.x;
    if (element.textAlign === "center") x = element.x + element.width / 2;
    if (element.textAlign === "right") x = element.x + element.width;
    // Centre each line in its line box (half-leading), as the text editor
    // and server renders do, so labels sit in the middle of their shape.
    const leading = (lineHeight - element.fontSize) / 2;
    const contentTop = element.y + textBlockOffset(element);
    lines.forEach((line, i) => {
      ctx.fillText(line, x, contentTop + leading + i * lineHeight);
    });
  });
}
