import type {
  SlideAnimation,
  SlideAnimationEffect,
  PresentationFrame,
} from "../../types/board";
import type { SketchElement } from "../../types/element";

export const ANIMATION_EFFECTS: Array<{
  value: SlideAnimationEffect | "none";
  label: string;
}> = [
  { value: "none", label: "None" },
  { value: "slide-up", label: "Slide up" },
  { value: "fade-in", label: "Fade in" },
  { value: "slide-left", label: "Slide left" },
  { value: "slide-down", label: "Slide down" },
  { value: "slide-right", label: "Slide right" },
];

/** How long one build step takes to play, in milliseconds. */
export const ANIMATION_DURATION_MS = 520;
/** How far a sliding element travels, in board units. */
const SLIDE_DISTANCE = 60;

export function effectLabel(effect: SlideAnimationEffect): string {
  return (
    ANIMATION_EFFECTS.find((item) => item.value === effect)?.label ?? effect
  );
}

/** The slide's build steps that still point at elements on the board. */
export function liveAnimations(
  slide: PresentationFrame,
  elements: SketchElement[],
): SlideAnimation[] {
  const ids = new Set(elements.map((element) => element.id));
  return (slide.animations ?? [])
    .map((step) => ({
      ...step,
      elementIds: step.elementIds.filter((id) => ids.has(id)),
    }))
    .filter((step) => step.elementIds.length > 0);
}

/**
 * The effect on these elements: the step that animates exactly these
 * elements, or `"none"`, or `null` when they are spread over several steps.
 */
export function effectFor(
  slide: PresentationFrame,
  elementIds: string[],
): SlideAnimationEffect | "none" | null {
  const wanted = new Set(elementIds);
  const steps = (slide.animations ?? []).filter((step) =>
    step.elementIds.some((id) => wanted.has(id)),
  );
  if (steps.length === 0) return "none";
  if (steps.length > 1) return null;
  return steps[0]!.effect;
}

/**
 * Give these elements one build step with this effect (or remove their
 * animation with `"none"`). An existing step for exactly these elements
 * keeps its place in the order; otherwise the new step goes last.
 */
export function setAnimation(
  slide: PresentationFrame,
  elementIds: string[],
  effect: SlideAnimationEffect | "none",
  createId: () => string,
): SlideAnimation[] {
  const wanted = new Set(elementIds);
  const steps = slide.animations ?? [];
  const sameStep = steps.findIndex(
    (step) =>
      step.elementIds.length === wanted.size &&
      step.elementIds.every((id) => wanted.has(id)),
  );
  if (sameStep >= 0) {
    if (effect === "none")
      return steps.filter((_, index) => index !== sameStep);
    return steps.map((step, index) =>
      index === sameStep ? { ...step, effect } : step,
    );
  }
  const rest = steps
    .map((step) => ({
      ...step,
      elementIds: step.elementIds.filter((id) => !wanted.has(id)),
    }))
    .filter((step) => step.elementIds.length > 0);
  if (effect === "none" || elementIds.length === 0) return rest;
  return [...rest, { id: createId(), elementIds: [...wanted], effect }];
}

export function moveAnimation(
  steps: SlideAnimation[],
  index: number,
  direction: -1 | 1,
): SlideAnimation[] {
  const destination = index + direction;
  if (destination < 0 || destination >= steps.length) return steps;
  const next = [...steps];
  [next[index], next[destination]] = [next[destination]!, next[index]!];
  return next;
}

/** How a step looks partway through: opacity and offset in board units. */
export function animationFrame(
  effect: SlideAnimationEffect,
  progress: number,
): { opacity: number; dx: number; dy: number } {
  const t = Math.min(1, Math.max(0, progress));
  const eased = 1 - Math.pow(1 - t, 3);
  const travel = (1 - eased) * SLIDE_DISTANCE;
  switch (effect) {
    case "slide-up":
      return { opacity: eased, dx: 0, dy: travel };
    case "slide-down":
      return { opacity: eased, dx: 0, dy: -travel };
    case "slide-left":
      return { opacity: eased, dx: travel, dy: 0 };
    case "slide-right":
      return { opacity: eased, dx: -travel, dy: 0 };
    default:
      return { opacity: eased, dx: 0, dy: 0 };
  }
}

/**
 * Elements a step shows, with the text bound inside them, so a box and its
 * label appear together.
 */
export function stepElementIds(
  step: SlideAnimation,
  elements: SketchElement[],
): string[] {
  const ids = new Set(step.elementIds);
  for (const element of elements) {
    if (
      element.type === "text" &&
      element.containerId &&
      ids.has(element.containerId)
    ) {
      ids.add(element.id);
    }
  }
  return [...ids];
}
