import {
  ICON_DEFAULT_SIZE,
  SVG_ELEMENT_FREE_MAX,
  type IconElement,
  type IconRef,
} from "../../types/element";
import { createElementId } from "../../lib/utils/id";
import { sanitizeSvg } from "../mermaid/sanitizeSvg";

/** What a placed icon needs: its library details and SVG. */
export interface IconSource extends IconRef {
  svg: string;
}

/**
 * Cleans an icon's SVG before it goes on a board. The library's SVGs are
 * cleaned when they are built; this catches anything that arrives another way.
 */
export function sanitizeIconSvg(svg: string): string {
  let clean: string;
  try {
    clean = sanitizeSvg(svg);
  } catch {
    throw new Error("This icon's SVG could not be read.");
  }
  if (clean.length > SVG_ELEMENT_FREE_MAX) {
    throw new Error("This icon's SVG is too large.");
  }
  return clean;
}

/** An icon element centred on `center`. */
export function createIconElement(
  source: IconSource,
  center: { x: number; y: number },
  strokeColor: string,
  zIndex: number,
  size = ICON_DEFAULT_SIZE,
): IconElement {
  return {
    id: createElementId(),
    type: "svg",
    x: center.x - size / 2,
    y: center.y - size / 2,
    width: size,
    height: size,
    rotation: 0,
    strokeColor,
    backgroundColor: "transparent",
    strokeWidth: 0,
    opacity: 1,
    fillStyle: "none",
    strokeStyle: "solid",
    roundness: "sharp",
    roughness: 0,
    seed: Math.floor(Math.random() * 2 ** 31),
    groupId: null,
    frameId: null,
    zIndex,
    locked: false,
    svg: sanitizeIconSvg(source.svg),
    icon: { id: source.id, pack: source.pack, color: source.color },
  };
}
