import type { QuickCreateDirection } from "./layout";

export interface QuickCreatePreferences {
  enabled: boolean;
  keys: Record<QuickCreateDirection, string>;
}

export const QUICK_CREATE_DEFAULT_PREFERENCES: QuickCreatePreferences = {
  enabled: true,
  keys: {
    up: "ArrowUp",
    right: "ArrowRight",
    down: "ArrowDown",
    left: "ArrowLeft",
  },
};

const STORAGE_KEY = "sketchflow-quick-create";
const DIRECTIONS: QuickCreateDirection[] = ["up", "right", "down", "left"];

export function readQuickCreatePreferences(): QuickCreatePreferences {
  const storage = getStorage();
  if (!storage) return cloneDefaults();
  let stored: string | null;
  try {
    stored = storage.getItem(STORAGE_KEY);
  } catch (error) {
    console.warn("Quick-create preferences could not be loaded.", error);
    return cloneDefaults();
  }
  if (!stored) return cloneDefaults();

  let value: unknown;
  try {
    value = JSON.parse(stored);
  } catch (error) {
    console.warn("Quick-create preferences could not be parsed.", error);
    return cloneDefaults();
  }
  if (!isRecord(value)) return cloneDefaults();
  const keys = { ...QUICK_CREATE_DEFAULT_PREFERENCES.keys };
  const candidateKeys = value.keys;
  if (isRecord(candidateKeys)) {
    for (const direction of DIRECTIONS) {
      const code = candidateKeys[direction];
      if (typeof code === "string" && isValidCode(code)) {
        keys[direction] = code;
      }
    }
  }
  if (new Set(Object.values(keys)).size !== DIRECTIONS.length) {
    console.warn("Quick-create preferences contain duplicate shortcuts.");
    return cloneDefaults();
  }
  return {
    enabled:
      typeof value.enabled === "boolean" ? value.enabled : true,
    keys,
  };
}

export function writeQuickCreatePreferences(
  preferences: QuickCreatePreferences,
): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(preferences));
  } catch (error) {
    console.warn("Quick-create preferences could not be saved.", error);
  }
}

export function isValidQuickCreateKeyCode(code: string): boolean {
  return isValidCode(code);
}

function isValidCode(code: string): boolean {
  return (
    /^(Arrow(Up|Right|Down|Left)|Key[A-Z]|Digit[0-9]|Numpad[A-Za-z0-9]+|F([1-9]|1[0-2]))$/.test(
      code,
    ) && !["KeyQ", "KeyW", "KeyN", "KeyR", "KeyT"].includes(code)
  );
}

function cloneDefaults(): QuickCreatePreferences {
  return {
    enabled: QUICK_CREATE_DEFAULT_PREFERENCES.enabled,
    keys: { ...QUICK_CREATE_DEFAULT_PREFERENCES.keys },
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function getStorage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch (error) {
    console.warn("Quick-create preferences storage is unavailable.", error);
    return null;
  }
}
