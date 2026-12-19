import type {
  DrawStyle,
  LineElement,
  SketchElement,
  TextElement,
} from "../../../types/element";
import { createLine, createText } from "./createElement";

/** Smallest box an entity needs for its title row and a few fields. */
export const ENTITY_MIN_WIDTH = 200;
export const ENTITY_MIN_HEIGHT = 160;
/** Height of the title row above the divider. */
export const ENTITY_HEADER = 48;
const PADDING = 16;
/** Space kept between the last field and the bottom of the box. */
export const ENTITY_BOTTOM_PADDING = PADDING / 2;

type Box = { x: number; y: number; width: number; height: number };

/**
 * What turns a box into a data-modelling entity: a bold title row, a
 * divider, and a list of fields underneath. The caller groups them with
 * the box so it moves as one. The title and the field list are ordinary
 * text, so double-clicking either edits it; the field list fills the body,
 * so a double-click anywhere below the divider adds or changes fields.
 */
export function createEntityParts(
  box: Box,
  style: DrawStyle,
  zIndex: number,
  title: string,
): SketchElement[] {
  let z = zIndex;
  const lineHeight = style.fontSize * 1.3;
  const heading: TextElement = {
    ...createText(
      box.x + PADDING,
      box.y + (ENTITY_HEADER - lineHeight) / 2,
      { ...style, textAlign: "center", verticalAlign: "top", fontWeight: "bold" },
      z++,
      title,
    ),
    width: box.width - PADDING * 2,
    height: lineHeight,
    autoResize: false,
  };

  const divider: LineElement = createLine(box.x, box.y + ENTITY_HEADER, style, z++);
  divider.points = [
    { x: 0, y: 0 },
    { x: box.width, y: 0 },
  ];
  divider.width = box.width;
  divider.height = 0;

  const fields: TextElement = {
    ...createText(
      box.x + PADDING,
      box.y + ENTITY_HEADER + PADDING / 2,
      { ...style, textAlign: "left", verticalAlign: "top", fontWeight: "normal" },
      z++,
      "- id",
    ),
    width: box.width - PADDING * 2,
    height: box.height - ENTITY_HEADER - PADDING,
    autoResize: false,
  };

  return [heading, divider, fields];
}
