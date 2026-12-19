import { clampZoom, type Camera, type Viewport } from "../canvas/geometry/coordinates";
import type { CollaborationPresence, SceneBounds } from "./presence";

const FIT_PADDING = 48;

export function fitSceneBoundsToViewport(
  bounds: SceneBounds,
  viewport: Viewport,
): Camera | null {
  if (
    !Number.isFinite(bounds.x1) ||
    !Number.isFinite(bounds.y1) ||
    !Number.isFinite(bounds.x2) ||
    !Number.isFinite(bounds.y2) ||
    bounds.x1 >= bounds.x2 ||
    bounds.y1 >= bounds.y2 ||
    viewport.width <= FIT_PADDING * 2 ||
    viewport.height <= FIT_PADDING * 2
  ) {
    return null;
  }

  const width = bounds.x2 - bounds.x1;
  const height = bounds.y2 - bounds.y1;
  const zoom = clampZoom(
    Math.min(
      (viewport.width - FIT_PADDING * 2) / width,
      (viewport.height - FIT_PADDING * 2) / height,
    ),
  );
  return {
    x: (bounds.x1 + bounds.x2) / 2,
    y: (bounds.y1 + bounds.y2) / 2,
    zoom,
  };
}

export function wouldCreateFollowCycle(
  followerUserId: string,
  leaderUserId: string,
  participants: CollaborationPresence[],
): boolean {
  if (followerUserId === leaderUserId) return true;

  const followingByUser = new Map<string, Set<string>>();
  for (const participant of participants) {
    if (participant.followingUserId) {
      const targets = followingByUser.get(participant.userId) ?? new Set();
      targets.add(participant.followingUserId);
      followingByUser.set(participant.userId, targets);
    }
  }

  const visited = new Set<string>();
  const pending = [leaderUserId];
  while (pending.length > 0) {
    const currentUserId = pending.pop()!;
    if (currentUserId === followerUserId) return true;
    if (visited.has(currentUserId)) continue;
    visited.add(currentUserId);
    pending.push(...(followingByUser.get(currentUserId) ?? []));
  }
  return false;
}
