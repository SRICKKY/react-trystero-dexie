import type {
  ArrowElement,
  DrawStyle,
  ElementType,
  EmbedElement,
  FrameElement,
  FreehandElement,
  ImageElement,
  LineElement,
  NoteElement,
  SketchElement,
  TextElement,
} from "../../../types/element";
import {
  DEFAULT_STYLE,
  EMBED_DEFAULT_HEIGHT,
  EMBED_DEFAULT_WIDTH,
  FRAME_DEFAULT_FILL,
  FRAME_DEFAULT_STROKE,
  NOTE_DEFAULT_FILL,
  NOTE_DEFAULT_HEIGHT,
  NOTE_DEFAULT_STROKE,
  NOTE_DEFAULT_WIDTH,
  todayNoteDate,
} from "../../../types/element";
import { createElementId } from "../../../lib/utils/id";

function baseFromStyle(
  type: ElementType,
  x: number,
  y: number,
  style: DrawStyle,
  zIndex: number,
): Omit<SketchElement, "type"> & { type: ElementType } {
  return {
    id: createElementId(),
    type,
    x,
    y,
    width: 0,
    height: 0,
    rotation: 0,
    strokeColor: style.strokeColor,
    backgroundColor: style.backgroundColor,
    strokeWidth: style.strokeWidth,
    opacity: style.opacity,
    fillStyle: style.fillStyle,
    strokeStyle: style.strokeStyle,
    roundness: style.roundness ?? "round",
    roughness: style.roughness,
    seed: Math.floor(Math.random() * 2 ** 31),
    groupId: null,
    frameId: null,
    zIndex,
    locked: false,
  };
}

export function createShape(
  type: "rectangle" | "ellipse" | "diamond",
  x: number,
  y: number,
  style: DrawStyle,
  zIndex: number,
): SketchElement {
  return baseFromStyle(type, x, y, style, zIndex) as SketchElement;
}

export function createLine(
  x: number,
  y: number,
  style: DrawStyle,
  zIndex: number,
): LineElement {
  return {
    ...(baseFromStyle("line", x, y, style, zIndex) as LineElement),
    type: "line",
    points: [
      { x: 0, y: 0 },
      { x: 0, y: 0 },
    ],
    startBinding: null,
    endBinding: null,
  };
}

export function createArrow(
  x: number,
  y: number,
  style: DrawStyle,
  zIndex: number,
): ArrowElement {
  return {
    ...(baseFromStyle("arrow", x, y, style, zIndex) as ArrowElement),
    type: "arrow",
    points: [
      { x: 0, y: 0 },
      { x: 0, y: 0 },
    ],
    startArrowhead: style.startArrowhead,
    endArrowhead: style.endArrowhead,
    startBinding: null,
    endBinding: null,
    arrowType: style.arrowType,
    routing: style.arrowType === "elbow" ? "elbow" : "straight",
  };
}

export function createFreehand(
  x: number,
  y: number,
  style: DrawStyle,
  zIndex: number,
): FreehandElement {
  return {
    ...(baseFromStyle("freehand", x, y, style, zIndex) as FreehandElement),
    type: "freehand",
    points: [{ x: 0, y: 0 }],
  };
}

export function createText(
  x: number,
  y: number,
  style: DrawStyle,
  zIndex: number,
  text = "",
): TextElement {
  return {
    ...(baseFromStyle("text", x, y, style, zIndex) as TextElement),
    type: "text",
    text,
    fontSize: style.fontSize,
    fontFamily: style.fontFamily,
    fontWeight: style.fontWeight,
    fontStyle: style.fontStyle,
    textAlign: style.textAlign,
    verticalAlign: style.verticalAlign ?? "top",
    width: 120,
    height: style.fontSize * 1.4,
    backgroundColor: "transparent",
    fillStyle: "none",
    autoResize: true,
  };
}

export function createNote(
  x: number,
  y: number,
  style: DrawStyle,
  zIndex: number,
): NoteElement {
  const fill =
    style.backgroundColor === "transparent"
      ? NOTE_DEFAULT_FILL
      : style.backgroundColor;
  return {
    ...(baseFromStyle("note", x, y, style, zIndex) as NoteElement),
    type: "note",
    text: "",
    width: NOTE_DEFAULT_WIDTH,
    height: NOTE_DEFAULT_HEIGHT,
    fontSize: 16,
    fontFamily: style.fontFamily,
    fontWeight: style.fontWeight,
    fontStyle: style.fontStyle,
    textAlign: "left",
    backgroundColor: fill,
    fillStyle: "solid",
    strokeColor:
      style.strokeColor === DEFAULT_STYLE.strokeColor ? NOTE_DEFAULT_STROKE : style.strokeColor,
    strokeWidth: 1,
    createdAt: todayNoteDate(),
  };
}

export function createFrame(
  x: number,
  y: number,
  style: DrawStyle,
  zIndex: number,
  name = "Frame",
): FrameElement {
  return {
    ...(baseFromStyle("frame", x, y, style, zIndex) as FrameElement),
    type: "frame",
    name,
    width: 0,
    height: 0,
    backgroundColor: FRAME_DEFAULT_FILL,
    fillStyle: "solid",
    strokeColor: FRAME_DEFAULT_STROKE,
    strokeWidth: 1.5,
    strokeStyle: "solid",
    roughness: 0,
    frameId: null,
  };
}

export function createEmbed(
  x: number,
  y: number,
  style: DrawStyle,
  zIndex: number,
): EmbedElement {
  return {
    ...(baseFromStyle("embed", x, y, style, zIndex) as EmbedElement),
    type: "embed",
    url: "",
    width: EMBED_DEFAULT_WIDTH,
    height: EMBED_DEFAULT_HEIGHT,
    backgroundColor: "#ffffff",
    fillStyle: "solid",
    strokeWidth: 1.5,
    roughness: 0,
  };
}

export function createImageElement(
  x: number,
  y: number,
  width: number,
  height: number,
  asset: {
    assetId: string;
    mimeType: string;
    naturalWidth: number;
    naturalHeight: number;
  },
  zIndex: number,
): ImageElement {
  const style = DEFAULT_STYLE;
  return {
    ...(baseFromStyle("image", x, y, style, zIndex) as ImageElement),
    type: "image",
    width,
    height,
    assetId: asset.assetId,
    mimeType: asset.mimeType,
    naturalWidth: asset.naturalWidth,
    naturalHeight: asset.naturalHeight,
    backgroundColor: "transparent",
    fillStyle: "none",
    strokeWidth: 0,
  };
}
