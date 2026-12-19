import type { PresentationConfig, PresentationFrame } from "../../types/board";
import type { FrameElement, SketchElement } from "../../types/element";
import { boundsIntersect, getAabb } from "../canvas/geometry/bounds";

export interface PresentationViewport {
  scale: number;
  left: number;
  top: number;
  width: number;
  height: number;
  centerX: number;
  centerY: number;
}

export function orderedPresentationFrames(
  frames: PresentationFrame[],
): PresentationFrame[] {
  return [...frames].sort(
    (left, right) =>
      left.order - right.order || left.id.localeCompare(right.id),
  );
}

export function getPresentationViewport(
  frame: PresentationFrame,
  viewportWidth: number,
  viewportHeight: number,
): PresentationViewport {
  const safeWidth = Math.max(1, viewportWidth);
  const safeHeight = Math.max(1, viewportHeight);
  const scale = Math.min(safeWidth / frame.width, safeHeight / frame.height);
  const width = frame.width * scale;
  const height = frame.height * scale;
  return {
    scale,
    left: (safeWidth - width) / 2,
    top: (safeHeight - height) / 2,
    width,
    height,
    centerX: frame.x + frame.width / 2,
    centerY: frame.y + frame.height / 2,
  };
}

export function elementsInPresentationFrame(
  frame: PresentationFrame,
  elements: SketchElement[],
): SketchElement[] {
  return elements.filter((element) => boundsIntersect(getAabb(element), frame));
}

export function nextPresentationFrameName(config: PresentationConfig): string {
  const existingNames = new Set(
    config.frames.map((frame) => frame.name.trim().toLowerCase()),
  );
  let index = 1;
  while (existingNames.has(`slide ${index}`)) index += 1;
  return `Slide ${index}`;
}

/** Most slides a presentation can hold. */
export const MAX_PRESENTATION_SLIDES = 100;
/** How far apart, in board units, an older slide and a frame can be and still count as the same. */
const LEGACY_MATCH_TOLERANCE = 2;

function sameRect(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
): boolean {
  return (
    Math.abs(a.x - b.x) <= LEGACY_MATCH_TOLERANCE &&
    Math.abs(a.y - b.y) <= LEGACY_MATCH_TOLERANCE &&
    Math.abs(a.width - b.width) <= LEGACY_MATCH_TOLERANCE &&
    Math.abs(a.height - b.height) <= LEGACY_MATCH_TOLERANCE
  );
}

/**
 * The board's slides: every frame on the canvas is a slide. Stored slide
 * settings (order, transition, notes) apply to the frame they point at, and
 * the frame supplies the position, size and name. A stored slide whose frame
 * was deleted is dropped. Slides saved before frames became slides (no
 * `elementId`) attach to a frame drawn at the same spot, and otherwise stay
 * as they are. Frames no slide points at yet come last, in drawing order.
 */

/** Whether a CSS colour fully covers what is under it. */
export function isOpaqueColor(color: string | undefined): color is string {
  if (!color) return false;
  const value = color.trim().toLowerCase();
  if (value === "" || value === "transparent") return false;
  const hex = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(value);
  if (hex) {
    const digits = hex[1];
    if (digits.length === 4) return digits[3] === "f";
    if (digits.length === 8) return digits.slice(6) === "ff";
    return true;
  }
  const fn = /^(rgba?|hsla?)\((.*)\)$/.exec(value);
  if (fn) {
    const parts = fn[2].split(/[\s,/]+/).filter(Boolean);
    if (parts.length < 4) return true;
    const alpha = parts[3];
    const amount = alpha.endsWith("%")
      ? Number.parseFloat(alpha) / 100
      : Number.parseFloat(alpha);
    return Number.isFinite(amount) && amount >= 1;
  }
  return true;
}

/** `next`, with each slide that hasn't changed kept as its previous object. */
export function reuseUnchangedSlides(
  previous: PresentationFrame[],
  next: PresentationFrame[],
): PresentationFrame[] {
  const previousById = new Map(previous.map((slide) => [slide.id, slide]));
  return next.map((slide) => {
    const before = previousById.get(slide.id);
    return before && JSON.stringify(before) === JSON.stringify(slide)
      ? before
      : slide;
  });
}

export function resolvePresentationSlides(
  stored: PresentationFrame[],
  elements: SketchElement[],
): PresentationFrame[] {
  const frames = elements
    .filter((element): element is FrameElement => element.type === "frame")
    .sort(
      (left, right) =>
        left.zIndex - right.zIndex || left.id.localeCompare(right.id),
    );
  const byId = new Map(frames.map((frame) => [frame.id, frame]));
  const claimed = new Set<string>();
  const fromFrame = (
    slide: PresentationFrame,
    frame: FrameElement,
  ): PresentationFrame => {
    claimed.add(frame.id);
    // Only a solid, opaque fill can stand in for the slide's background. A
    // see-through fill (like the default frame tint) would let whatever is
    // behind the slide show through, so the theme's paper shows instead and
    // the frame's tint is drawn on top of it with the rest of the slide.
    const fill =
      frame.fillStyle === "solid" && isOpaqueColor(frame.backgroundColor)
        ? frame.backgroundColor
        : undefined;
    return {
      ...slide,
      // A filled frame's colour is the slide's background unless one is set.
      background: slide.background ?? fill,
      elementId: frame.id,
      name: frame.name.trim() || slide.name.trim() || "Slide",
      x: frame.x,
      y: frame.y,
      width: frame.width,
      height: frame.height,
    };
  };

  const slides: PresentationFrame[] = [];
  for (const slide of orderedPresentationFrames(stored)) {
    if (slide.elementId) {
      const frame = byId.get(slide.elementId);
      if (frame && !claimed.has(frame.id)) slides.push(fromFrame(slide, frame));
      continue;
    }
    const match = frames.find(
      (frame) => !claimed.has(frame.id) && sameRect(frame, slide),
    );
    slides.push(match ? fromFrame(slide, match) : slide);
  }
  for (const frame of frames) {
    if (claimed.has(frame.id)) continue;
    slides.push(
      fromFrame(
        {
          id: frame.id,
          name: frame.name,
          order: 0,
          x: 0,
          y: 0,
          width: 1,
          height: 1,
          transition: "fade",
        },
        frame,
      ),
    );
  }
  return slides
    .slice(0, MAX_PRESENTATION_SLIDES)
    .map((slide, order) => ({ ...slide, order }));
}

/** The slide to stay on after a deck reloads: the same one, or the first if it's gone. */
export function keepCurrentSlide(
  currentId: string | null,
  stored: PresentationFrame[],
  elements: SketchElement[],
): string | null {
  const slides = resolvePresentationSlides(stored, elements);
  return slides.some((slide) => slide.id === currentId)
    ? currentId
    : (slides[0]?.id ?? null);
}
