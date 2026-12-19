import type { SketchElement } from "../../../types/element";
import { createGroupId } from "../../../lib/utils/id";

/** Expand a set of ids to include every member of any shared group. */
export function expandSelectionWithGroups(
  ids: Iterable<string>,
  elements: Map<string, SketchElement>,
): Set<string> {
  const next = new Set<string>();
  const pendingGroups = new Set<string>();

  for (const id of ids) {
    const el = elements.get(id);
    if (!el) continue;
    next.add(id);
    if (el.groupId) pendingGroups.add(el.groupId);
  }

  if (pendingGroups.size === 0) return next;

  for (const el of elements.values()) {
    if (el.groupId && pendingGroups.has(el.groupId)) next.add(el.id);
  }
  return next;
}

export function idsInGroup(
  groupId: string,
  elements: Map<string, SketchElement>,
): string[] {
  const ids: string[] = [];
  for (const el of elements.values()) {
    if (el.groupId === groupId) ids.push(el.id);
  }
  return ids;
}

/** Assign one new groupId to every selected element. Needs 2+ items. */
export function applyGroupId(
  selected: SketchElement[],
  groupId: string = createGroupId(),
): SketchElement[] | null {
  if (selected.length < 2) return null;
  return selected.map((el) => ({ ...el, groupId }));
}

/** Clear groupId on selected elements. */
export function clearGroupIds(selected: SketchElement[]): SketchElement[] {
  return selected.map((el) =>
    el.groupId === null ? el : { ...el, groupId: null },
  );
}

/**
 * Remap groupIds for a paste/duplicate so copied groups stay together
 * without sharing ids with the originals. Lone members lose their group.
 */
export function remapGroupIdsForPaste(source: SketchElement[]): SketchElement[] {
  const counts = new Map<string, number>();
  for (const el of source) {
    if (!el.groupId) continue;
    counts.set(el.groupId, (counts.get(el.groupId) ?? 0) + 1);
  }

  const mapped = new Map<string, string>();
  return source.map((el) => {
    if (!el.groupId) return el;
    if ((counts.get(el.groupId) ?? 0) < 2) {
      return { ...el, groupId: null };
    }
    let nextId = mapped.get(el.groupId);
    if (!nextId) {
      nextId = createGroupId();
      mapped.set(el.groupId, nextId);
    }
    return { ...el, groupId: nextId };
  });
}
