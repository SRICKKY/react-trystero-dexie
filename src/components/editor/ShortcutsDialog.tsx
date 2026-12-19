import { Fragment, useMemo, useRef, useState, type ReactNode } from "react";
import { Dialog } from "@radix-ui/themes";
import {
  Keyboard,
  MousePointer2,
  Pencil,
  Presentation,
  Search,
  Shapes,
  Type,
  X,
  ZoomIn,
} from "lucide-react";
import { useUIStore } from "../../features/canvas/store";
import { displayKey } from "../../lib/keyboard";

/** One way to trigger a shortcut: keys pressed together, plus an action. */
type Combo = { keys?: string[]; then?: string };
type Shortcut = { label: string; combos: Combo[] };
type ShortcutGroup = { title: string; icon: ReactNode; items: Shortcut[] };

const key = (...keys: string[]): Combo => ({ keys });

export const SHORTCUT_GROUPS: ShortcutGroup[] = [
  {
    title: "Tools",
    icon: <Shapes aria-hidden />,
    items: [
      { label: "Select", combos: [key("V")] },
      { label: "Hand (pan)", combos: [key("H")] },
      { label: "Rectangle", combos: [key("R")] },
      { label: "Diamond", combos: [key("D")] },
      { label: "Ellipse", combos: [key("O")] },
      { label: "Arrow", combos: [key("A")] },
      { label: "Line", combos: [key("L")] },
      { label: "Draw", combos: [key("P")] },
      { label: "Text", combos: [key("T")] },
      {
        label: "Insert images",
        combos: [key("N"), { then: "drop" }, { then: "paste" }],
      },
      { label: "Icon library", combos: [key("I")] },
      { label: "Eraser", combos: [key("E")] },
      { label: "Frame", combos: [key("F")] },
      { label: "Laser pointer", combos: [key("K")] },
      { label: "Fill", combos: [key("B")] },
      { label: "Draw to shape", combos: [key("⇧", "X")] },
    ],
  },
  {
    title: "Edit",
    icon: <Pencil aria-hidden />,
    items: [
      { label: "Undo", combos: [key("⌘", "Z")] },
      { label: "Redo", combos: [key("⌘", "⇧", "Z")] },
      { label: "Select all", combos: [key("⌘", "A")] },
      { label: "Copy", combos: [key("⌘", "C")] },
      { label: "Cut", combos: [key("⌘", "X")] },
      { label: "Paste", combos: [key("⌘", "V")] },
      { label: "Duplicate", combos: [key("⌘", "D")] },
      { label: "Delete", combos: [key("⌫")] },
      { label: "Cancel", combos: [key("Esc")] },
    ],
  },
  {
    title: "Arrange",
    icon: <MousePointer2 aria-hidden />,
    items: [
      { label: "Group", combos: [key("⌘", "G")] },
      { label: "Ungroup", combos: [key("⌘", "⇧", "G")] },
      { label: "Lock / unlock", combos: [key("⌘", "⇧", "L")] },
      { label: "Switch shape type", combos: [key("Tab")] },
      {
        label: "Lasso select",
        combos: [{ keys: ["⌥"], then: "drag" }, { then: "More tools" }],
      },
    ],
  },
  {
    title: "Text",
    icon: <Type aria-hidden />,
    items: [
      { label: "Bold", combos: [key("⌘", "B")] },
      { label: "Italic", combos: [key("⌘", "I")] },
      { label: "Larger font", combos: [key("⌘", "⇧", ">")] },
      { label: "Smaller font", combos: [key("⌘", "⇧", "<")] },
    ],
  },
  {
    title: "View",
    icon: <ZoomIn aria-hidden />,
    items: [
      {
        label: "Pan",
        combos: [{ keys: ["Space"], then: "drag" }, { then: "middle mouse" }],
      },
      {
        label: "Zoom",
        combos: [{ keys: ["⌘"], then: "scroll" }, { then: "pinch" }],
      },
      { label: "Command palette", combos: [key("⌘", "/")] },
      { label: "Keyboard shortcuts", combos: [key("?")] },
    ],
  },
  {
    title: "Presentation",
    icon: <Presentation aria-hidden />,
    items: [
      { label: "Next slide", combos: [key("→"), key("Space")] },
      { label: "Previous slide", combos: [key("←")] },
      { label: "First / last slide", combos: [key("Home"), key("End")] },
      { label: "Slide overview", combos: [key("O")] },
      { label: "Exit", combos: [key("Esc")] },
    ],
  },
];

function ComboKeys({ combo }: { combo: Combo }) {
  return (
    <span className="shortcuts-combo">
      {combo.keys?.map((value, index) => (
        <kbd key={`${value}-${index}`}>{displayKey(value)}</kbd>
      ))}
      {combo.then ? (
        <span className="shortcuts-combo-text">
          {combo.keys?.length ? `+ ${combo.then}` : combo.then}
        </span>
      ) : null}
    </span>
  );
}

function ShortcutKeys({ combos }: { combos: Combo[] }) {
  return (
    <span className="shortcuts-keys">
      {combos.map((combo, index) => (
        <Fragment key={index}>
          {index > 0 ? <span className="shortcuts-or">or</span> : null}
          <ComboKeys combo={combo} />
        </Fragment>
      ))}
    </span>
  );
}

export function ShortcutsDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [query, setQuery] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  const quickCreateEnabled = useUIStore((state) => state.quickCreateEnabled);
  const quickCreateKeys = useUIStore((state) => state.quickCreateKeys);

  const groups = useMemo(() => {
    const quickCreate: Shortcut = {
      label: "Quick-create connected shapes",
      combos: quickCreateEnabled
        ? [{ keys: ["⌘"], then: quickCreateLabel(quickCreateKeys) }]
        : [{ then: "Off" }],
    };
    const all = SHORTCUT_GROUPS.map((group) =>
      group.title === "Arrange"
        ? { ...group, items: [...group.items, quickCreate] }
        : group,
    );
    const needle = query.trim().toLowerCase();
    if (!needle) return all;
    return all
      .map((group) => ({
        ...group,
        items: group.title.toLowerCase().includes(needle)
          ? group.items
          : group.items.filter((item) =>
              [
                item.label,
                ...item.combos.flatMap((combo) => [
                  ...(combo.keys ?? []).map((value) => displayKey(value)),
                  combo.then ?? "",
                ]),
              ]
                .join(" ")
                .toLowerCase()
                .includes(needle),
            ),
      }))
      .filter((group) => group.items.length > 0);
  }, [query, quickCreateEnabled, quickCreateKeys]);

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) setQuery("");
        onOpenChange(next);
      }}
    >
      <Dialog.Content
        className="shortcuts-dialog"
        aria-describedby={undefined}
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          searchRef.current?.focus();
        }}
      >
        <header className="shortcuts-header">
          <span className="shortcuts-header-icon" aria-hidden>
            <Keyboard />
          </span>
          <div className="shortcuts-header-text">
            <Dialog.Title className="shortcuts-title">
              Keyboard shortcuts
            </Dialog.Title>
            <p className="shortcuts-subtitle">
              Press <kbd>?</kbd> any time to open this list.
            </p>
          </div>
          <Dialog.Close>
            <button
              className="shortcuts-close"
              type="button"
              aria-label="Close"
            >
              <X aria-hidden />
            </button>
          </Dialog.Close>
        </header>
        <label className="shortcuts-search">
          <Search aria-hidden />
          <input
            ref={searchRef}
            type="search"
            value={query}
            placeholder="Search shortcuts"
            aria-label="Search shortcuts"
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <div className="shortcuts-body">
          {groups.length > 0 ? (
            <div className="shortcuts-grid">
              {groups.map((group) => (
                <section
                  key={group.title}
                  className="shortcuts-group"
                  aria-label={group.title}
                >
                  <h3 className="shortcuts-group-title">
                    {group.icon}
                    {group.title}
                  </h3>
                  <dl>
                    {group.items.map((item) => (
                      <div className="shortcuts-row" key={item.label}>
                        <dt>{item.label}</dt>
                        <dd>
                          <ShortcutKeys combos={item.combos} />
                        </dd>
                      </div>
                    ))}
                  </dl>
                </section>
              ))}
            </div>
          ) : (
            <p className="shortcuts-empty" role="status">
              No shortcuts match “{query.trim()}”.
            </p>
          )}
        </div>
        <footer className="shortcuts-footer">
          Remap quick-create keys in Quick-create settings from the board menu.
          Press <kbd>{displayKey("⌘")}</kbd>
          <kbd>/</kbd> to search every command.
        </footer>
      </Dialog.Content>
    </Dialog.Root>
  );
}

const DIRECTIONS = ["up", "right", "down", "left"] as const;

/** "arrow keys" for the default mapping, otherwise the four remapped keys. */
export function quickCreateLabel(
  keys: Record<(typeof DIRECTIONS)[number], string>,
): string {
  if (DIRECTIONS.every((direction) => keys[direction].startsWith("Arrow"))) {
    return "arrow keys";
  }
  return DIRECTIONS.map((direction) => keyLabel(keys[direction])).join(" / ");
}

function keyLabel(code: string): string {
  if (code.startsWith("Arrow")) {
    return { Up: "↑", Down: "↓", Left: "←", Right: "→" }[code.slice(5)] ?? code;
  }
  if (code.startsWith("Key")) return code.slice(3);
  if (code.startsWith("Digit")) return code.slice(5);
  if (code.startsWith("Numpad")) return `Numpad ${code.slice(6)}`;
  return code;
}
