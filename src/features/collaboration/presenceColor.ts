import {
  COLLABORATOR_COLORS,
  type CollaboratorColor,
} from "../../constants/colors";

/**
 * A stable colour per collaborator, so the same person reads the same way in
 * the avatar stack, the presence menu, the follow frame and their cursor.
 * Every `solid` carries white text at 4.5:1 or better.
 */
export type PresenceColor = CollaboratorColor;

/** Open Color hues, one per collaborator (see constants/colors.ts). */
export const PRESENCE_COLORS: readonly PresenceColor[] = COLLABORATOR_COLORS;

/** FNV-1a over the user ID, so a person keeps their colour across sessions. */
export function presenceColor(userId: string): PresenceColor {
  let hash = 0x811c9dc5;
  for (let index = 0; index < userId.length; index += 1) {
    hash ^= userId.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return PRESENCE_COLORS[(hash >>> 0) % PRESENCE_COLORS.length];
}

export function presenceInitials(name: string): string {
  return name
    .split(/[\s@]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}
