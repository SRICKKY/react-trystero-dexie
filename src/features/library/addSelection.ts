import { gooeyToast as toast } from "goey-toast";
import type { SketchElement } from "../../types/element";
import type { CanvasEngine } from "../canvas/engine/CanvasEngine";
import { LIBRARY_MAX_ELEMENTS, LIBRARY_MAX_NAME } from "./libraryStore";
import type { DrawingLibrary } from "./useDrawingLibrary";

const TYPE_NAMES: Record<SketchElement["type"], string> = {
  rectangle: "Rectangle",
  ellipse: "Ellipse",
  diamond: "Diamond",
  arrow: "Arrow",
  line: "Line",
  freehand: "Drawing",
  text: "Text",
  note: "Sticky note",
  frame: "Frame",
  svg: "Icon",
  embed: "Embed",
  image: "Image",
};

/** A starting name: a frame's name, the first words written, or the shape. */
export function suggestLibraryName(elements: SketchElement[]): string {
  const clip = (value: string) => {
    const line = value.trim().split(/\s*\n\s*/)[0] ?? "";
    return line.length > 40 ? `${line.slice(0, 39).trimEnd()}…` : line;
  };
  const frame = elements.find(
    (element): element is Extract<SketchElement, { type: "frame" }> =>
      element.type === "frame" &&
      !element.frameId &&
      Boolean(element.name.trim()),
  );
  if (frame) return clip(frame.name);
  const written = elements.find(
    (element): element is Extract<SketchElement, { type: "text" | "note" }> =>
      (element.type === "text" || element.type === "note") &&
      Boolean(element.text.trim()),
  );
  if (written) return clip(written.text);
  // Labels inside shapes don't count as shapes of their own.
  const shapes = elements.filter(
    (element) => !(element.type === "text" && element.containerId),
  );
  if (shapes.length === 1) return TYPE_NAMES[shapes[0].type];
  return `${shapes.length} shapes`;
}

/**
 * Save the board's selection to the drawing library, telling the person
 * what happened. Returns whether something was saved.
 */
export async function addSelectionToLibrary(
  engine: CanvasEngine,
  library: Pick<DrawingLibrary, "add">,
): Promise<boolean> {
  const copy = engine.libraryElements();
  if (!copy) {
    toast.info("Select shapes on the board to add them to your library.");
    return false;
  }
  if (copy.elements.length === 0) {
    toast.error("Images can't be added to your library yet.");
    return false;
  }
  if (copy.elements.length > LIBRARY_MAX_ELEMENTS) {
    toast.error(
      `A library item holds up to ${LIBRARY_MAX_ELEMENTS} elements. Select fewer shapes.`,
    );
    return false;
  }
  try {
    const name =
      suggestLibraryName(copy.elements).slice(0, LIBRARY_MAX_NAME) || "Shape";
    await library.add({ name, elements: copy.elements });
    toast.success(
      copy.droppedImages > 0
        ? "Added to your library, without the images"
        : "Added to your library",
    );
    return true;
  } catch (error) {
    toast.error(
      error instanceof Error && error.message
        ? error.message
        : "Couldn't add to your library. Try again.",
    );
    return false;
  }
}
