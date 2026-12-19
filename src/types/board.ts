import type { SketchElement } from "./element";

export type PresentationTransition = "none" | "fade" | "slide";
export type PresentationAnimation =
  "smooth-pan-zoom" | "smart-animate" | "linear-slide" | "dissolve";
export type PresentationEasing =
  "ease-in-out" | "ease-in" | "ease-out" | "linear" | "custom";
export interface PresentationEasingCurve {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}
export type PresentationFramingStrategy =
  "dynamic-zoom" | "fit-bounds" | "center-frame";
export type PresentationNavigationMode = "click-keys" | "timed-auto";

export interface PresentationFlowSettings {
  animation?: PresentationAnimation;
  easing?: PresentationEasing;
  easingCurve?: PresentationEasingCurve;
  transitionDurationSeconds?: number;
  delaySeconds?: number;
  framingStrategy?: PresentationFramingStrategy;
  parallaxDepth?: boolean;
  motionBlur?: boolean;
  motionBlurIntensity?: "low" | "medium" | "high";
  navigationMode?: PresentationNavigationMode;
  navigationIntervalSeconds?: number;
}

export type SlideAnimationEffect =
  | "fade-in"
  | "slide-up"
  | "slide-down"
  | "slide-left"
  | "slide-right";

/** One build step on a slide: these elements appear together, with this effect. */
export interface SlideAnimation {
  id: string;
  elementIds: string[];
  effect: SlideAnimationEffect;
}

export interface PresentationFrame {
  id: string;
  name: string;
  order: number;
  x: number;
  y: number;
  width: number;
  height: number;
  background?: string;
  transition?: PresentationTransition;
  durationSeconds?: number;
  speakerNotes?: string;
  /** The canvas frame this slide follows; its position, size and name come from the frame. */
  elementId?: string;
  /** Build steps, played in order: each click reveals the next one. */
  animations?: SlideAnimation[];
}

export interface PresentationConfig {
  frames: PresentationFrame[];
  autoPlay?: boolean;
  flow?: PresentationFlowSettings;
}

export interface ElementBatch {
  upserts: SketchElement[];
  deletedIds: string[];
}

export const BOARD_JSON_VERSION = 1;

export interface BoardDocument {
  version: number;
  name?: string;
  elements: SketchElement[];
  presentation?: PresentationConfig;
}
