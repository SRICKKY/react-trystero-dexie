/** True on macOS and iOS, where shortcuts use ⌘ instead of Ctrl. */
export const IS_APPLE_PLATFORM =
  typeof navigator !== "undefined" &&
  /Mac|iPhone|iPad|iPod/i.test(
    (navigator as Navigator & { userAgentData?: { platform?: string } })
      .userAgentData?.platform ||
      navigator.platform ||
      navigator.userAgent,
  );

const NON_APPLE_KEYS: Record<string, string> = {
  "⌘": "Ctrl",
  "⇧": "Shift",
  "⌥": "Alt",
  "⌫": "Backspace",
};

/**
 * Shortcut keys are written with Mac symbols (⌘ ⇧ ⌥ ⌫). Elsewhere they are
 * shown as the names printed on the keyboard.
 */
export function displayKey(key: string, apple = IS_APPLE_PLATFORM): string {
  return apple ? key : (NON_APPLE_KEYS[key] ?? key);
}
