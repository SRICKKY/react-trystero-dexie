import type {
  ArrowElement,
  LineElement,
  Point,
  SketchElement,
} from "./element";

export const TOOLS = [
  "select",
  "hand",
  "rectangle",
  "ellipse",
  "diamond",
  "line",
  "arrow",
  "freehand",
  "text",
  "image",
  "eraser",
  "note",
  "frame",
  "embed",
  "draw-shape",
  "laser",
  "fill",
  "lasso",
] as const;

export type Tool = (typeof TOOLS)[number];

export const DRAW_TOOLS: Tool[] = [
  "rectangle",
  "ellipse",
  "diamond",
  "line",
  "arrow",
  "freehand",
  "text",
];

/**
 * Stay on these tools after a stroke until the user switches. Every other
 * drawing tool (rectangle, diamond, ellipse, text, arrow, line, sticky note)
 * goes back to Select after one use unless "Keep selected tool" is on.
 */
export const STICKY_DRAW_TOOLS: ReadonlySet<Tool> = new Set([
  "freehand",
  "frame",
  "draw-shape",
]);

/** Stay selected after a click, like eraser. */
export const STICKY_POINTER_TOOLS: ReadonlySet<Tool> = new Set([
  "select",
  "hand",
  "eraser",
  "laser",
  "fill",
]);

export const TOOL_SHORTCUTS: Record<string, Tool> = {
  v: "select",
  h: "hand",
  r: "rectangle",
  o: "ellipse",
  d: "diamond",
  l: "line",
  a: "arrow",
  p: "freehand",
  t: "text",
  n: "image",
  e: "eraser",
  f: "frame",
  k: "laser",
  b: "fill",
};

export type Handle =
  "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w" | "rotate";

export type InteractionState =
  | { type: "idle" }
  | { type: "panning"; lastX: number; lastY: number }
  | { type: "drawing"; elementId: string; start: { x: number; y: number } }
  | {
      type: "drawing_linear";
      elementId: string;
      points: { x: number; y: number }[];
      current: { x: number; y: number };
      pointerDown: { x: number; y: number } | null;
      downScreen: { x: number; y: number } | null;
      dragging: boolean;
    }
  | {
      type: "selecting";
      start: { x: number; y: number };
      current: { x: number; y: number };
    }
  | {
      type: "moving";
      start: { x: number; y: number };
      originals: Map<
        string,
        {
          x: number;
          y: number;
          fillClip?: {
            x: number;
            y: number;
            width: number;
            height: number;
            roundness?: "sharp" | "round" | "soft";
          };
        }
      >;
      boundBefore: SketchElement[];
      /** Where the moved shapes sat together, for grid and shape snapping. */
      startBounds?: { x: number; y: number; width: number; height: number } | null;
    }
  | {
      type: "resizing";
      handle: Handle;
      start: { x: number; y: number };
      handleWorld: Point;
      originals: Map<string, SketchElement>;
      boundBefore: SketchElement[];
    }
  | {
      type: "rotating";
      center: { x: number; y: number };
      startAngle: number;
      frameRotationStart: number;
      originals: Map<string, SketchElement>;
    }
  | {
      type: "moving_linear_point";
      elementId: string;
      pointIndex: number;
      original: ArrowElement | LineElement;
      changed: boolean;
    }
  | { type: "editing_text"; elementId: string }
  | { type: "lassoing"; points: Array<{ x: number; y: number }> }
  | { type: "laser" };

export type SaveStatus = "saved" | "saving" | "offline" | "error";
