import { useEffect, useState } from "react";
import { Button, Dialog, Switch } from "@radix-ui/themes";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  RotateCcw,
  X,
  Zap,
} from "lucide-react";
import type { QuickCreateDirection } from "../../features/canvas/quickCreate/layout";
import {
  QUICK_CREATE_DEFAULT_PREFERENCES,
  isValidQuickCreateKeyCode,
} from "../../features/canvas/quickCreate/preferences";
import type { QuickCreatePreferences } from "../../features/canvas/quickCreate/preferences";
import { displayKey } from "../../lib/keyboard";

const DIRECTIONS: QuickCreateDirection[] = ["up", "right", "down", "left"];

const MODIFIER_CODES = /^(Meta|Control|Shift|Alt|OS)(Left|Right)?$/;

const DIRECTION_ICON = {
  up: ArrowUp,
  right: ArrowRight,
  down: ArrowDown,
  left: ArrowLeft,
} as const;

const ARROW_SYMBOL: Record<string, string> = {
  ArrowUp: "↑",
  ArrowRight: "→",
  ArrowDown: "↓",
  ArrowLeft: "←",
};

function keyLabel(code: string): string {
  if (ARROW_SYMBOL[code]) return ARROW_SYMBOL[code]!;
  if (code.startsWith("Key")) return code.slice(3);
  if (code.startsWith("Digit")) return code.slice(5);
  if (code.startsWith("Numpad")) return `Num ${code.slice(6)}`;
  return code;
}

export function QuickCreateSettingsDialog({
  open,
  onOpenChange,
  preferences,
  autoAdjustView,
  onEnabledChange,
  onAutoAdjustViewChange,
  onKeyChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  preferences: QuickCreatePreferences;
  autoAdjustView: boolean;
  onEnabledChange: (enabled: boolean) => void;
  onAutoAdjustViewChange: (enabled: boolean) => void;
  onKeyChange: (direction: QuickCreateDirection, code: string) => void;
}) {
  const [recordingDirection, setRecordingDirection] =
    useState<QuickCreateDirection | null>(null);
  const [rejectedKey, setRejectedKey] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !recordingDirection) return;
    const onKeyDown = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (event.code === "Escape") {
        setRecordingDirection(null);
        setRejectedKey(null);
        return;
      }
      if (!isValidQuickCreateKeyCode(event.code)) {
        if (!MODIFIER_CODES.test(event.code)) setRejectedKey(event.code);
        return;
      }
      onKeyChange(recordingDirection, event.code);
      setRecordingDirection(null);
      setRejectedKey(null);
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [open, recordingDirection, onKeyChange]);

  const defaults = QUICK_CREATE_DEFAULT_PREFERENCES.keys;
  const customised = DIRECTIONS.some(
    (direction) => preferences.keys[direction] !== defaults[direction],
  );
  const modifier = displayKey("⌘");

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          setRecordingDirection(null);
          setRejectedKey(null);
        }
        onOpenChange(next);
      }}
    >
      <Dialog.Content className="quick-create-dialog" maxWidth="30rem">
        <header className="quick-create-header">
          <span className="quick-create-header-icon" aria-hidden="true">
            <Zap size={18} />
          </span>
          <div>
            <Dialog.Title>Quick-create</Dialog.Title>
            <Dialog.Description>
              Add a connected shape next to the selected rectangle, diamond or
              ellipse with one keystroke.
            </Dialog.Description>
          </div>
          <Dialog.Close className="quick-create-close" aria-label="Close">
            <X size={18} aria-hidden />
          </Dialog.Close>
        </header>

        <div className="quick-create-settings">
          <label className="quick-create-setting">
            <span>
              <strong>Enable quick-create</strong>
              <small>Also shows touch handles around a selected shape.</small>
            </span>
            <Switch
              checked={preferences.enabled}
              onCheckedChange={onEnabledChange}
              aria-label="Enable quick-create"
            />
          </label>
          <label className="quick-create-setting">
            <span>
              <strong>Keep new shapes in view</strong>
              <small>Pans or zooms out only when a new shape is hidden.</small>
            </span>
            <Switch
              checked={autoAdjustView}
              onCheckedChange={onAutoAdjustViewChange}
              aria-label="Auto-adjust view when creating shapes"
            />
          </label>
        </div>

        <section
          className="quick-create-keys"
          data-disabled={preferences.enabled ? undefined : "true"}
          aria-labelledby="quick-create-keys-heading"
        >
          <div className="quick-create-keys-heading">
            <h3 id="quick-create-keys-heading">Direction keys</h3>
            {customised ? (
              <button
                type="button"
                className="quick-create-reset"
                onClick={() => {
                  setRecordingDirection(null);
                  for (const direction of DIRECTIONS) {
                    if (preferences.keys[direction] !== defaults[direction]) {
                      onKeyChange(direction, defaults[direction]);
                    }
                  }
                }}
              >
                <RotateCcw size={12} aria-hidden />
                Reset
              </button>
            ) : null}
          </div>
          <p className="quick-create-keys-hint">
            Hold <kbd>{modifier}</kbd> and press a key. Click a key to change
            it.
          </p>
          <div className="quick-create-pad">
            <span className="quick-create-pad-shape" aria-hidden="true" />
            {DIRECTIONS.map((direction) => {
              const Icon = DIRECTION_ICON[direction];
              const recording = recordingDirection === direction;
              return (
                <button
                  key={direction}
                  type="button"
                  className="quick-create-key"
                  data-direction={direction}
                  data-recording={recording ? "true" : undefined}
                  disabled={!preferences.enabled}
                  aria-pressed={recording}
                  aria-label={
                    recording
                      ? `Press a key for ${direction}, or Escape to cancel`
                      : `Set ${direction} quick-create key, currently ${modifier} ${keyLabel(preferences.keys[direction])}`
                  }
                  onClick={() => {
                    setRecordingDirection(recording ? null : direction);
                    setRejectedKey(null);
                  }}
                >
                  <Icon size={13} aria-hidden />
                  {recording ? (
                    <span className="quick-create-key-recording">
                      Press a key
                    </span>
                  ) : (
                    <span className="quick-create-key-combo">
                      <kbd>{modifier}</kbd>
                      <kbd>{keyLabel(preferences.keys[direction])}</kbd>
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          <p className="quick-create-keys-status" role="status">
            {recordingDirection && rejectedKey
              ? `${keyLabel(rejectedKey)} can't be used. Try a letter, number, arrow or F-key. Esc cancels.`
              : recordingDirection
                ? `Press the new key for ${recordingDirection}. Esc cancels.`
                : ""}
          </p>
        </section>

        <footer className="quick-create-footer">
          <Dialog.Close>
            <Button type="button">Done</Button>
          </Dialog.Close>
        </footer>
      </Dialog.Content>
    </Dialog.Root>
  );
}
