import type { SketchElement } from "../../../types/element";
import { renderRectangle } from "./rectangle";
import { renderEllipse } from "./ellipse";
import { renderDiamond } from "./diamond";
import { renderLine } from "./line";
import { renderArrow } from "./arrow";
import { renderFreehand } from "./freehand";
import { renderText } from "./text";
import { renderImage } from "./image";
import { renderNote } from "./note";
import { clippingFrame, clipToFrame, renderFrame } from "./frame";
import { renderEmbed } from "./embed";
import { renderSvg } from "./svg";
import { resetStyle } from "./style";
import { inkOnPaper } from "./ink";
export function renderElement(
  ctx: CanvasRenderingContext2D,
  element: SketchElement,
  images: Map<string, CanvasImageSource>,
  options?: {
    hideText?: boolean;
    /** Draw icons from their SVG rather than a cached bitmap (exports). */
    vector?: boolean;
    /** The paper underneath; default ink turns light on dark paper. */
    paper?: string;
    /** Every element by id, so frame contents clip to their frame. */
    elements?: ReadonlyMap<string, SketchElement>;
  },
): void {
  if (options?.paper) {
    const ink = inkOnPaper(element.strokeColor, options.paper);
    if (ink !== element.strokeColor) {
      element = { ...element, strokeColor: ink } as SketchElement;
    }
  }
  ctx.save();
  const frame = options?.elements
    ? clippingFrame(element, options.elements)
    : null;
  if (frame) clipToFrame(ctx, frame);
  switch (element.type) {
    case "rectangle":
      renderRectangle(ctx, element);
      break;
    case "ellipse":
      renderEllipse(ctx, element);
      break;
    case "diamond":
      renderDiamond(ctx, element);
      break;
    case "line":
      renderLine(ctx, element);
      break;
    case "arrow":
      renderArrow(ctx, element);
      break;
    case "freehand":
      renderFreehand(ctx, element);
      break;
    case "text":
      renderText(ctx, element);
      break;
    case "image":
      renderImage(ctx, element, images.get(element.assetId) ?? null);
      break;
    case "note":
      renderNote(ctx, element, options);
      break;
    case "frame":
      renderFrame(ctx, element, options);
      break;
    case "embed":
      renderEmbed(ctx, element);
      break;
    case "svg":
      renderSvg(ctx, element, images.get(`svg:${element.id}`) ?? null, options);
      break;
    default: {
      const _never: never = element;
      void _never;
    }
  }
  ctx.restore();
  resetStyle(ctx);
}

export {
  measureText,
  fontString,
  textWrapWidth,
  textBlockOffset,
  fitFreeTextBox,
} from "./text";
export { clippingFrame } from "./frame";
export {
  createSvgImage,
  loadIconImage,
  onIconImageReady,
  svgImageKey,
  svgImageUrl,
  svgMarkup,
} from "./svg";
