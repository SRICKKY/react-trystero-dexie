import { useSyncExternalStore } from "react";
import type { Point } from "../../types/element";

/**
 * Who else is on a board right now, shared by the live room (which writes
 * it) and the canvas cursors and avatar stack (which read it).
 */

export type SceneBounds = {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
};

export type CollaborationPresence = {
  connectionId: string;
  userId: string;
  name: string | null;
  image: string | null;
  cursor: Point | null;
  selectedIds: string[];
  followingUserId: string | null;
  bounds: SceneBounds | null;
};

const EMPTY_PRESENCE: CollaborationPresence[] = [];

const presenceByBoard = new Map<string, CollaborationPresence[]>();
const presenceListeners = new Map<string, Set<() => void>>();

function updateBoardPresence(
  boardId: string,
  update: (participants: CollaborationPresence[]) => CollaborationPresence[],
): void {
  const current = presenceByBoard.get(boardId) ?? EMPTY_PRESENCE;
  const next = update(current);
  if (next === current) return;
  presenceByBoard.set(boardId, next);
  presenceListeners.get(boardId)?.forEach((listener) => listener());
}

/** Sets who else is on a board: the live room reports its peers here. */
export function setExternalBoardPresence(
  boardId: string,
  participants: CollaborationPresence[],
): void {
  updateBoardPresence(boardId, () => participants);
}

export function useBoardPresence(
  boardId: string,
  userId: string,
): CollaborationPresence[] {
  const participants = useSyncExternalStore(
    (listener) => {
      const listeners = presenceListeners.get(boardId) ?? new Set();
      listeners.add(listener);
      presenceListeners.set(boardId, listeners);
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) presenceListeners.delete(boardId);
      };
    },
    () => presenceByBoard.get(boardId) ?? EMPTY_PRESENCE,
    () => EMPTY_PRESENCE,
  );
  return participants.filter((participant) => participant.userId !== userId);
}
