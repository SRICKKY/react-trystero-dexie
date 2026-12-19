/**
 * A stable colour per collaborator, so the same person reads the same way in
 * the avatar stack, the presence menu, the follow frame and their cursor.
 * Every `solid` carries white text at 4.5:1 or better.
 */
export type PresenceColor = {
  /** Rings, cursor, follow frame; white text sits on it. */
  solid: string;
  /** Avatar background behind initials. */
  soft: string;
  /** Initials on `soft`. */
  text: string;
};

export const PRESENCE_COLORS: readonly PresenceColor[] = [
  { solid: "#047857", soft: "#d1fae5", text: "#065f46" }, // emerald
  { solid: "#2563eb", soft: "#dbeafe", text: "#1e40af" }, // blue
  { solid: "#7c3aed", soft: "#ede9fe", text: "#5b21b6" }, // violet
  { solid: "#db2777", soft: "#fce7f3", text: "#9d174d" }, // pink
  { solid: "#c2410c", soft: "#ffedd5", text: "#9a3412" }, // orange
  { solid: "#0e7490", soft: "#cffafe", text: "#155e75" }, // cyan
  { solid: "#4f46e5", soft: "#e0e7ff", text: "#3730a3" }, // indigo
  { solid: "#dc2626", soft: "#fee2e2", text: "#991b1b" }, // red
  { solid: "#a16207", soft: "#fef9c3", text: "#854d0e" }, // amber
  { solid: "#0f766e", soft: "#ccfbf1", text: "#115e59" }, // teal
];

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
