import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";
import { ArrowDown, ArrowUp, CornerDownLeft, Search } from "lucide-react";
import { Dialog } from "@radix-ui/themes";
import { displayKey } from "../../lib/keyboard";

export type CommandPaletteCommand = {
  id: string;
  section: string;
  label: string;
  icon: ReactNode;
  keys?: string[];
  keywords?: string[];
  onSelect: () => void;
};

/**
 * Lower is better: label prefix, then a word in the label, then anywhere in
 * the label, then only in the section, keywords or keys. null hides it.
 */
function matchRank(command: CommandPaletteCommand, query: string) {
  const label = command.label.toLowerCase();
  if (label.startsWith(query)) return 0;
  if (label.split(/[\s(/-]+/).some((word) => word.startsWith(query))) return 1;
  if (label.includes(query)) return 2;
  const extra = [
    command.section,
    ...(command.keywords ?? []),
    ...(command.keys ?? []),
  ]
    .join(" ")
    .toLowerCase();
  return extra.includes(query) ? 3 : null;
}

export function rankCommands(
  commands: CommandPaletteCommand[],
  rawQuery: string,
): CommandPaletteCommand[] {
  const query = rawQuery.trim().toLowerCase();
  if (!query) return commands;
  return commands
    .map((command, index) => ({
      command,
      index,
      rank: matchRank(command, query),
    }))
    .filter(
      (entry): entry is typeof entry & { rank: number } => entry.rank !== null,
    )
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map((entry) => entry.command);
}

function highlight(label: string, rawQuery: string): ReactNode {
  const query = rawQuery.trim();
  if (!query) return label;
  const start = label.toLowerCase().indexOf(query.toLowerCase());
  if (start < 0) return label;
  const end = start + query.length;
  return (
    <>
      {label.slice(0, start)}
      <mark>{label.slice(start, end)}</mark>
      {label.slice(end)}
    </>
  );
}

export function CommandPalette({
  open,
  enabled = true,
  onOpenChange,
  commands,
}: {
  open: boolean;
  enabled?: boolean;
  onOpenChange: (open: boolean) => void;
  commands: CommandPaletteCommand[];
}) {
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const matchingCommands = useMemo(
    () => rankCommands(commands, query),
    [commands, query],
  );

  // While searching, the best match leads, so sections follow match order.
  const sections = useMemo(
    () => [...new Set(matchingCommands.map((command) => command.section))],
    [matchingCommands],
  );
  const orderedCommands = useMemo(
    () =>
      sections.flatMap((section) =>
        matchingCommands.filter((command) => command.section === section),
      ),
    [matchingCommands, sections],
  );

  const handleOpenChange = useCallback(
    (next: boolean) => {
      if (!next) {
        setQuery("");
        setActiveIndex(0);
      }
      onOpenChange(next);
    },
    [onOpenChange],
  );

  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.repeat ||
        !(event.metaKey || event.ctrlKey) ||
        (event.key !== "/" && event.code !== "Slash")
      ) {
        return;
      }
      event.preventDefault();
      handleOpenChange(!open);
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [enabled, handleOpenChange, open]);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  useEffect(() => {
    if (!open || orderedCommands.length === 0) return;
    listRef.current
      ?.querySelector<HTMLElement>(`[data-command-index="${activeIndex}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, orderedCommands.length, open, query]);

  function runCommand(command: CommandPaletteCommand) {
    command.onSelect();
    handleOpenChange(false);
  }

  function handleSearchKeyDown(event: ReactKeyboardEvent<HTMLInputElement>) {
    const count = orderedCommands.length;
    if (event.key === "ArrowDown" && count > 0) {
      event.preventDefault();
      setActiveIndex((index) => (index + 1) % count);
    } else if (event.key === "ArrowUp" && count > 0) {
      event.preventDefault();
      setActiveIndex((index) => (index - 1 + count) % count);
    } else if (event.key === "Home" && count > 0 && !query) {
      event.preventDefault();
      setActiveIndex(0);
    } else if (event.key === "End" && count > 0 && !query) {
      event.preventDefault();
      setActiveIndex(count - 1);
    } else if (event.key === "Enter") {
      event.preventDefault();
      const command = orderedCommands[activeIndex];
      if (command) runCommand(command);
    }
  }

  const activeCommand = orderedCommands[activeIndex];

  return (
    <Dialog.Root open={open} onOpenChange={handleOpenChange}>
      <Dialog.Content
        align="start"
        className="command-palette-dialog"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          inputRef.current?.focus();
        }}
      >
        <Dialog.Title className="sr-only">Command palette</Dialog.Title>
        <Dialog.Description className="sr-only">
          Search and run board commands.
        </Dialog.Description>
        <div className="command-palette-search-row">
          <Search className="command-palette-search-icon" aria-hidden />
          <input
            ref={inputRef}
            className="command-palette-search"
            type="text"
            value={query}
            placeholder="Search commands, tools, and settings…"
            role="combobox"
            aria-label="Search commands"
            aria-expanded={open}
            aria-autocomplete="list"
            aria-haspopup="listbox"
            aria-controls="command-palette-list"
            aria-activedescendant={
              activeCommand
                ? `command-palette-option-${activeCommand.id}`
                : undefined
            }
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => {
              setQuery(event.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={handleSearchKeyDown}
          />
          <kbd className="command-palette-esc" aria-hidden>
            Esc
          </kbd>
        </div>
        <div
          ref={listRef}
          id="command-palette-list"
          className="command-palette-list"
          role="listbox"
          aria-label="Commands"
        >
          {orderedCommands.length > 0 ? (
            sections.map((section) => (
              <div
                key={section}
                className="command-palette-section"
                role="group"
                aria-label={section}
              >
                <h3 className="command-palette-section-title" aria-hidden>
                  {section}
                </h3>
                {orderedCommands
                  .filter((command) => command.section === section)
                  .map((command) => {
                    const commandIndex = orderedCommands.indexOf(command);
                    return (
                      <div
                        key={command.id}
                        id={`command-palette-option-${command.id}`}
                        className="command-palette-item"
                        data-command-index={commandIndex}
                        role="option"
                        aria-selected={commandIndex === activeIndex}
                        onMouseMove={() => setActiveIndex(commandIndex)}
                        onClick={() => runCommand(command)}
                      >
                        <span className="command-palette-item-icon" aria-hidden>
                          {command.icon}
                        </span>
                        <span className="command-palette-item-name">
                          {highlight(command.label, query)}
                        </span>
                        {command.keys ? (
                          <span className="command-palette-keys" aria-hidden>
                            {command.keys.map((key, index) => (
                              <kbd key={`${key}-${index}`}>
                                {displayKey(key)}
                              </kbd>
                            ))}
                          </span>
                        ) : null}
                      </div>
                    );
                  })}
              </div>
            ))
          ) : (
            <div className="command-palette-empty" role="status">
              <Search aria-hidden />
              <strong>No commands match “{query.trim()}”</strong>
              <span>Try a tool name, an action, or a key like “R”.</span>
            </div>
          )}
        </div>
        <div className="command-palette-footer" aria-hidden="true">
          <span className="command-palette-hint">
            <kbd>
              <ArrowUp />
            </kbd>
            <kbd>
              <ArrowDown />
            </kbd>
            Navigate
          </span>
          <span className="command-palette-hint">
            <kbd>
              <CornerDownLeft />
            </kbd>
            Run
          </span>
          <span className="command-palette-hint">
            <kbd>Esc</kbd>
            Close
          </span>
          <span className="command-palette-count">
            {orderedCommands.length}{" "}
            {orderedCommands.length === 1 ? "command" : "commands"}
          </span>
        </div>
      </Dialog.Content>
    </Dialog.Root>
  );
}
