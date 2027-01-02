import {
  DEFAULT_BACKGROUND_COLOR,
  DEFAULT_STROKE_COLOR,
} from "../constants/colors";

export const ELEMENT_TYPES = [
  "rectangle",
  "ellipse",
  "diamond",
  "line",
  "arrow",
  "freehand",
  "text",
  "image",
  "note",
  "frame",
  "embed",
  "svg",
] as const;

export type ElementType = (typeof ELEMENT_TYPES)[number];
export const MERMAID_SOURCE_MAX = 200_000;
export const SVG_ELEMENT_FREE_MAX = 250_000;
export const SVG_ELEMENT_MAX = 1_000_000;

export type FillStyle = "solid" | "hachure" | "cross-hatch" | "none";
export type StrokeStyle = "solid" | "dashed" | "dotted";
export type Roundness = "sharp" | "round" | "soft";
export type Arrowhead = "none" | "arrow" | "triangle" | "dot";
export type ArrowType = "sharp" | "round" | "elbow";
export type ArrowRouting = "straight" | "elbow";
export const FONT_FAMILIES = [
  "sans",
  "serif",
  "mono",
  "sketch",
  "display",
  "script",
  "heading",
] as const;
export type FontFamily = (typeof FONT_FAMILIES)[number];
export const MIN_FONT_SIZE = 8;
export const MAX_FONT_SIZE = 128;
export type TextAlign = "left" | "center" | "right";
export type VerticalAlign = "top" | "middle" | "bottom";
export type FontWeight = "normal" | "bold";
export type FontStyle = "normal" | "italic";

export interface Point {
  x: number;
  y: number;
}

export interface Binding {
  elementId: string;
  /** Normalized focus along the bound edge, 0–1. */
  focus: number;
  /** Side of the bound shape; missing on older boards. */
  side?: "n" | "s" | "e" | "w" | "center";
}

export interface BaseElement {
  id: string;
  type: ElementType;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  strokeColor: string;
  backgroundColor: string;
  strokeWidth: number;
  opacity: number;
  fillStyle: FillStyle;
  strokeStyle: StrokeStyle;
  /** Sharp vs rounded corners. Missing on older boards means round. */
  roundness?: Roundness;
  roughness: number;
  seed: number;
  groupId: string | null;
  /** Parent frame id when this element lives inside a frame. */
  frameId?: string | null;
  zIndex: number;
  locked: boolean;
  /**
   * Where the element's link badge goes: a web address, or `#element=<id>`
   * for another element on this board (see features/links/linkUtils.ts).
   */
  link?: string | null;
}

export interface RectangleElement extends BaseElement {
  type: "rectangle";
  /**
   * Container this partition fill belongs to. Moves/resizes with the parent.
   */
  fillParentId?: string;
  /**
   * When set (bucket partition fills), drawing is clipped to this rounded rect
   * so color meets outer corners without square bleed.
   */
  fillClip?: {
    x: number;
    y: number;
    width: number;
    height: number;
    roundness?: Roundness;
  };
}

export interface EllipseElement extends BaseElement {
  type: "ellipse";
  /**
   * Where an arc (pie slice) starts, in degrees clockwise from 3 o'clock.
   * Missing means 0.
   */
  startAngle?: number;
  /**
   * How far the arc reaches from `startAngle`, in degrees (0 < sweep ≤ 360).
   * Missing or 360 draws the whole ellipse.
   */
  sweepAngle?: number;
}

/** Ellipse arc limits, in degrees. */
export const MIN_ELLIPSE_SWEEP = 1;
export const FULL_ELLIPSE_SWEEP = 360;

/**
 * The arc an ellipse draws, in radians, or null for a whole ellipse. Angles
 * run clockwise from 3 o'clock, as on the canvas.
 */
export function ellipseArc(
  element: Pick<EllipseElement, "startAngle" | "sweepAngle">,
): { start: number; end: number } | null {
  const sweep = element.sweepAngle;
  if (sweep == null || !Number.isFinite(sweep) || sweep >= FULL_ELLIPSE_SWEEP) {
    return null;
  }
  const clamped = Math.max(MIN_ELLIPSE_SWEEP, sweep);
  const start = ((element.startAngle ?? 0) * Math.PI) / 180;
  return { start, end: start + (clamped * Math.PI) / 180 };
}

export interface DiamondElement extends BaseElement {
  type: "diamond";
}

export interface LineElement extends BaseElement {
  type: "line";
  points: Point[];
  /** Set when an end was released on a shape, so the line follows that shape. */
  startBinding?: Binding | null;
  endBinding?: Binding | null;
}

export interface ArrowElement extends BaseElement {
  type: "arrow";
  points: Point[];
  startArrowhead: Arrowhead;
  endArrowhead: Arrowhead;
  startBinding: Binding | null;
  endBinding: Binding | null;
  arrowType?: ArrowType;
  /** Legacy saved route; newer arrows store their style in arrowType. */
  routing?: ArrowRouting;
  /**
   * Set once the user drags one of the arrow's middle points. Moving a bound
   * shape then keeps those bend points instead of re-routing the arrow.
   */
  manualRoute?: boolean;
}

export interface FreehandElement extends BaseElement {
  type: "freehand";
  points: Point[];
  /**
   * Pen pressure for each point, 0 to 1, in the same order as `points`.
   * Only strokes drawn with a pen have it; other strokes simulate pressure.
   */
  pressures?: number[];
  /** Bucket partition fill linked to a container. */
  fillParentId?: string;
  fillClip?: {
    x: number;
    y: number;
    width: number;
    height: number;
    roundness?: Roundness;
  };
}

export interface TextElement extends BaseElement {
  type: "text";
  text: string;
  fontSize: number;
  fontFamily: FontFamily;
  fontWeight: FontWeight;
  fontStyle: FontStyle;
  textAlign: TextAlign;
  /** Vertical placement inside a container (bound text). Defaults to middle. */
  verticalAlign?: VerticalAlign;
  /** When set, this text is laid out inside that shape. */
  containerId?: string | null;
  /**
   * When false, width is fixed and text wraps. Defaults to true (grow with content).
   * Bound text (`containerId`) always wraps to the container regardless.
   */
  autoResize?: boolean;
  /**
   * Pixels between the top of the box and the first line. Set when the box is
   * stretched taller than the text, so the glyphs stay put. Omitted when the
   * text sits on the top edge.
   */
  textOffsetY?: number;
}

export interface ImageElement extends BaseElement {
  type: "image";
  assetId: string;
  mimeType: string;
  naturalWidth: number;
  naturalHeight: number;
}

export interface NoteElement extends BaseElement {
  type: "note";
  text: string;
  fontSize: number;
  fontFamily: FontFamily;
  fontWeight: FontWeight;
  fontStyle: FontStyle;
  textAlign: TextAlign;
  /** Local calendar date the note was created, `YYYY-MM-DD`. */
  createdAt?: string;
}

export interface FrameElement extends BaseElement {
  type: "frame";
  name: string;
}

export interface EmbedElement extends BaseElement {
  type: "embed";
  url: string;
}

/** Where an icon came from, so the library can recognise it later. */
export interface IconRef {
  /** Library id, e.g. "k8s/pod" or "generic/database". */
  id: string;
  pack: string;
  /** "official" keeps the pack's colours; "stroke" follows `strokeColor`. */
  color: "official" | "stroke";
}

export const ICON_ID_MAX = 120;
export const ICON_PACK_MAX = 40;
export const ICON_LABEL_FONT_SIZE = 14;
export const ICON_DEFAULT_SIZE = 64;

export interface SvgElement extends BaseElement {
  type: "svg";
  svg: string;
  /** Set when the SVG is an icon from the shape library. */
  icon?: IconRef;
  mermaidSource?: string;
  mermaidTheme?: "default" | "neutral" | "dark" | "forest" | "base";
}

export type SketchElement =
  | RectangleElement
  | EllipseElement
  | DiamondElement
  | LineElement
  | ArrowElement
  | FreehandElement
  | TextElement
  | ImageElement
  | NoteElement
  | FrameElement
  | EmbedElement
  | SvgElement;

/** An icon from the shape library: an SVG element that remembers its icon. */
export type IconElement = SvgElement & { icon: IconRef };

export function isIconElement(element: SketchElement): element is IconElement {
  return element.type === "svg" && Boolean(element.icon);
}

export type EditableTextElement = TextElement | NoteElement;

export function isEditableText(
  element: SketchElement,
): element is EditableTextElement {
  return element.type === "text" || element.type === "note";
}

export function isFrame(element: SketchElement): element is FrameElement {
  return element.type === "frame";
}

export function isEmbed(element: SketchElement): element is EmbedElement {
  return element.type === "embed";
}

export const NOTE_PADDING = 14;
export const NOTE_DATE_SIZE = 11;
export const NOTE_DATE_RESERVE = 22;
export const NOTE_DEFAULT_WIDTH = 220;
export const NOTE_DEFAULT_HEIGHT = 180;
export const NOTE_DEFAULT_FILL = "#fef08a";
export const NOTE_DEFAULT_STROKE = "#ca8a04";
export const FRAME_DEFAULT_FILL = "rgba(15, 118, 110, 0.08)";
export const FRAME_DEFAULT_STROKE = "#0f766e";
export const FRAME_LABEL_SIZE = 13;
/** Longest frame name the editor accepts. */
export const FRAME_NAME_MAX_LENGTH = 80;
export const EMBED_DEFAULT_WIDTH = 480;
export const EMBED_DEFAULT_HEIGHT = 270;
export const EMBED_CHROME_HEIGHT = 32;
export const EMBED_INSET = 12;
export const EMBED_URL_MAX = 2048;
export const FILL_DEFAULT_COLOR = "#bfdbfe";

export function todayNoteDate(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

const SHORT_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

export function formatNoteDate(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) return isoDate;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const label = SHORT_MONTHS[month - 1];
  if (!label || day < 1 || day > 31) return isoDate;
  return `${day} ${label} ${year}`;
}

export type DrawStyle = Pick<
  BaseElement,
  | "strokeColor"
  | "backgroundColor"
  | "strokeWidth"
  | "opacity"
  | "fillStyle"
  | "strokeStyle"
  | "roundness"
  | "roughness"
> & {
  fontSize: number;
  fontFamily: FontFamily;
  fontWeight: FontWeight;
  fontStyle: FontStyle;
  textAlign: TextAlign;
  verticalAlign: VerticalAlign;
  startArrowhead: Arrowhead;
  endArrowhead: Arrowhead;
  arrowType: ArrowType;
};

export const DEFAULT_STYLE: DrawStyle = {
  strokeColor: DEFAULT_STROKE_COLOR,
  backgroundColor: DEFAULT_BACKGROUND_COLOR,
  strokeWidth: 2,
  opacity: 1,
  fillStyle: "solid",
  strokeStyle: "solid",
  roundness: "soft",
  roughness: 0,
  fontSize: 20,
  // New text looks hand-drawn (Shantell Sans); Sans stays one click away.
  fontFamily: "sketch",
  fontWeight: "normal",
  fontStyle: "normal",
  textAlign: "left",
  verticalAlign: "middle",
  startArrowhead: "none",
  endArrowhead: "arrow",
  arrowType: "elbow",
};

export function styleFromElement(element: SketchElement): Partial<DrawStyle> {
  const next: Partial<DrawStyle> = {
    strokeColor: element.strokeColor,
    backgroundColor: element.backgroundColor,
    strokeWidth: element.strokeWidth,
    opacity: element.opacity,
    fillStyle: element.fillStyle,
    strokeStyle: element.strokeStyle,
    roundness: element.roundness ?? "round",
    roughness: element.roughness,
  };
  if (element.type === "text" || element.type === "note") {
    next.fontSize = element.fontSize;
    next.fontFamily = element.fontFamily;
    next.fontWeight = element.fontWeight;
    next.fontStyle = element.fontStyle;
    next.textAlign = element.textAlign;
    if (element.type === "text" && element.verticalAlign) {
      next.verticalAlign = element.verticalAlign;
    }
  }
  if (element.type === "arrow") {
    next.startArrowhead = element.startArrowhead;
    next.endArrowhead = element.endArrowhead;
    next.arrowType =
      element.arrowType ?? (element.routing === "elbow" ? "elbow" : "round");
  }
  return next;
}

export function isLinearElement(
  element: SketchElement,
): element is LineElement | ArrowElement | FreehandElement {
  return (
    element.type === "line" ||
    element.type === "arrow" ||
    element.type === "freehand"
  );
}

export function cloneElement<T extends SketchElement>(element: T): T {
  return structuredClone(element);
}
