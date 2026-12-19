import type { FrameElement, SketchElement } from "../../../types/element";
import { isFrame } from "../../../types/element";
import { boundsContained, elementCenter, getAabb } from "../geometry/bounds";

export function nextFrameName(elements: Iterable<SketchElement>): string {
  let max = 0;
  for (const el of elements) {
    if (!isFrame(el)) continue;
    const match = /^Frame\s+(\d+)$/i.exec(el.name.trim());
    if (match) max = Math.max(max, Number(match[1]));
  }
  return `Frame ${max + 1}`;
}

export function childrenOfFrame(
  frameId: string,
  elements: Iterable<SketchElement>,
): SketchElement[] {
  const kids: SketchElement[] = [];
  for (const el of elements) {
    if (el.frameId === frameId) kids.push(el);
  }
  return kids;
}

export function idsMovedWithFrames(
  selectedIds: Iterable<string>,
  elements: Map<string, SketchElement>,
): Set<string> {
  const ids = new Set(selectedIds);
  for (const id of selectedIds) {
    const el = elements.get(id);
    if (!el || !isFrame(el)) continue;
    for (const child of elements.values()) {
      if (child.frameId === el.id) ids.add(child.id);
    }
  }
  return ids;
}

export function captureFrameChildren(
  frame: FrameElement,
  elements: Iterable<SketchElement>,
): SketchElement[] {
  const box = getAabb(frame);
  const captured: SketchElement[] = [];
  for (const el of elements) {
    if (el.id === frame.id || isFrame(el)) continue;
    if (boundsContained(getAabb(el), box)) captured.push(el);
  }
  return captured;
}

export function innermostFrameAt(
  point: { x: number; y: number },
  elements: Iterable<SketchElement>,
  exceptId?: string,
): FrameElement | null {
  let best: FrameElement | null = null;
  let bestArea = Infinity;
  for (const el of elements) {
    if (!isFrame(el) || el.id === exceptId) continue;
    const box = getAabb(el);
    if (
      point.x < box.x ||
      point.y < box.y ||
      point.x > box.x + box.width ||
      point.y > box.y + box.height
    ) {
      continue;
    }
    const area = box.width * box.height;
    if (area < bestArea) {
      best = el;
      bestArea = area;
    }
  }
  return best;
}

export function attachToContainingFrame(
  element: SketchElement,
  elements: Iterable<SketchElement>,
): SketchElement {
  if (isFrame(element)) return { ...element, frameId: null };
  const frame = innermostFrameAt(elementCenter(element), elements, element.id);
  const frameId = frame?.id ?? null;
  if ((element.frameId ?? null) === frameId) return element;
  return { ...element, frameId };
}

export function detachFromDeletedFrames(
  remaining: Iterable<SketchElement>,
  deletedIds: Set<string>,
): SketchElement[] {
  const updates: SketchElement[] = [];
  for (const el of remaining) {
    if (!el.frameId || !deletedIds.has(el.frameId)) continue;
    updates.push({ ...el, frameId: null });
  }
  return updates;
}
