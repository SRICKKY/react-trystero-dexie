import type { BoardDocument, PresentationConfig } from "../../types/board";
import { BOARD_JSON_VERSION } from "../../types/board";
import type { SketchElement } from "../../types/element";
import { parseBoardDocument } from "../../lib/validation";

export function serializeBoard(
  elements: SketchElement[],
  name?: string,
  presentation?: PresentationConfig,
): BoardDocument {
  return {
    version: BOARD_JSON_VERSION,
    name,
    elements,
    ...(presentation ? { presentation } : {}),
  };
}

export function deserializeBoard(json: unknown): BoardDocument {
  return parseBoardDocument(json);
}

export function downloadJson(filename: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], {
    type: "application/json",
  });
  downloadBlob(filename, blob);
}

export function downloadBlob(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
