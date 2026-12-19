import type { CanvasEngine } from "../canvas/engine/CanvasEngine";
import type { Point } from "../../types/element";
import { loadIconSvg } from "./library";
import { ICON_PACKS } from "./packs";
import { rememberRecentIcon } from "./preferences";
import type { IconEntry } from "./types";

/** Drag-and-drop data type carrying an icon's `{ id, pack, color }`. */
export const ICON_DRAG_TYPE = "application/x-sketchflow-icon";

type IconDragData = Pick<IconEntry, "id" | "pack" | "color">;

export function iconDragData(entry: IconDragData): string {
  return JSON.stringify({ id: entry.id, pack: entry.pack, color: entry.color });
}

export function parseIconDragData(data: string): IconDragData | null {
  try {
    const parsed: unknown = JSON.parse(data);
    if (parsed && typeof parsed === "object") {
      const { id, pack, color } = parsed as Record<string, unknown>;
      if (typeof id === "string" && typeof pack === "string" && Object.hasOwn(ICON_PACKS, pack)) {
        return {
          id,
          pack: pack as IconEntry["pack"],
          ...(color === "official" || color === "stroke" ? { color } : {}),
        };
      }
    }
  } catch {
    // Not ours.
  }
  return null;
}

/**
 * Adds a library icon to the board, centred on `at` or in the middle of the
 * view, and remembers it as recently used. Returns the new element's id.
 */
export async function placeIcon(
  engine: CanvasEngine,
  entry: Pick<IconEntry, "id" | "pack" | "color">,
  userId: string,
  at?: Point,
): Promise<string | null> {
  const svg = await loadIconSvg(entry);
  const id = engine.insertIcon(
    {
      id: entry.id,
      pack: entry.pack,
      color: entry.color ?? ICON_PACKS[entry.pack].color,
      svg,
    },
    at,
  );
  if (id) rememberRecentIcon(userId, entry.id);
  return id;
}
