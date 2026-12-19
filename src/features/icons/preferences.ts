/** Recently used and favourite icons, kept per user on this device. */
export interface IconPreferences {
  recent: string[];
  favourites: string[];
}

export const RECENT_ICONS_MAX = 12;
const FAVOURITES_MAX = 60;
const STORAGE_PREFIX = "sketchflow-icons:";

function storageKey(userId: string): string {
  return `${STORAGE_PREFIX}${userId}`;
}

function ids(value: unknown, max: number): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string").slice(0, max)
    : [];
}

export function readIconPreferences(userId: string): IconPreferences {
  try {
    const raw = window.localStorage.getItem(storageKey(userId));
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (parsed && typeof parsed === "object") {
      const record = parsed as Record<string, unknown>;
      return {
        recent: ids(record.recent, RECENT_ICONS_MAX),
        favourites: ids(record.favourites, FAVOURITES_MAX),
      };
    }
  } catch {
    // Storage can be unavailable or hold something unreadable; start empty.
  }
  return { recent: [], favourites: [] };
}

function write(userId: string, preferences: IconPreferences): IconPreferences {
  try {
    window.localStorage.setItem(storageKey(userId), JSON.stringify(preferences));
  } catch {
    // Not being able to remember is fine; the panel still works.
  }
  return preferences;
}

export function rememberRecentIcon(userId: string, iconId: string): IconPreferences {
  const current = readIconPreferences(userId);
  return write(userId, {
    ...current,
    recent: [iconId, ...current.recent.filter((id) => id !== iconId)].slice(
      0,
      RECENT_ICONS_MAX,
    ),
  });
}

export function toggleFavouriteIcon(userId: string, iconId: string): IconPreferences {
  const current = readIconPreferences(userId);
  const favourites = current.favourites.includes(iconId)
    ? current.favourites.filter((id) => id !== iconId)
    : [...current.favourites, iconId].slice(-FAVOURITES_MAX);
  return write(userId, { ...current, favourites });
}
