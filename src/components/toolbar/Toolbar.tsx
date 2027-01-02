import { useSyncExternalStore, type ReactNode } from "react";
import {
  ArrowRight,
  Circle,
  Diamond,
  Eraser,
  Frame,
  Globe,
  Hand,
  ImageIcon,
  Lasso,
  Lock,
  LockOpen,
  Minus,
  MoreHorizontal,
  MousePointer2,
  PaintBucket,
  Pencil,
  Shapes,
  Sparkles,
  Spline,
  Square,
  StickyNote,
  Type,
  Workflow,
} from "lucide-react";
import { Flex, IconButton, Separator, Tooltip } from "@radix-ui/themes";
import type { Tool } from "../../types/canvas";
import { TOOL_SHORTCUTS } from "../../types/canvas";
import { useUIStore } from "../../features/canvas/store";
import "./Toolbar.css";
import {
  ActionMenu,
  ActionMenuCheckItem,
  ActionMenuDivider,
  ActionMenuItem,
  ActionMenuLabel,
  radixIconButtonClass,
} from "../ActionMenu";

const TOOLS: Array<{
  id: Tool;
  label: string;
  icon: typeof Square;
  key?: string;
  hint?: string;
}> = [
  { id: "hand", label: "Hand (pan)", icon: Hand, key: "h" },
  { id: "select", label: "Selection", icon: MousePointer2, key: "v" },
  { id: "rectangle", label: "Rectangle", icon: Square, key: "r" },
  { id: "diamond", label: "Diamond", icon: Diamond, key: "d" },
  { id: "ellipse", label: "Ellipse", icon: Circle, key: "o" },
  {
    id: "arrow",
    label: "Arrow",
    icon: ArrowRight,
    key: "a",
    hint: "Click to add points, drag for a single segment. Double-click or press Enter to finish. Press A again to cycle arrow type.",
  },
  {
    id: "line",
    label: "Line",
    icon: Minus,
    key: "l",
    hint: "Click to add points, drag for a single segment. Double-click or press Enter to finish.",
  },
  { id: "freehand", label: "Draw", icon: Pencil, key: "p" },
  { id: "text", label: "Text", icon: Type, key: "t" },
  { id: "image", label: "Insert images", icon: ImageIcon, key: "n" },
  { id: "eraser", label: "Eraser", icon: Eraser, key: "e" },
];

/**
 * On phones the tools that fit stay in the dock, most used first; the rest
 * move into the More menu, one at a time as the screen narrows.
 */
const DOCK_PRIORITY: Array<Tool | "icons"> = [
  "select",
  "hand",
  "rectangle",
  "freehand",
  "arrow",
  "text",
  "eraser",
  "ellipse",
  "icons",
  "diamond",
  "line",
  "image",
];

/** Matches the editor CSS that docks the toolbar along the bottom. */
const COMPACT_QUERY = "(max-width: 812px)";
/** The editor's narrowest layout; it stops shrinking below this. */
const MIN_EDITOR_WIDTH = 350;
/** The dock's margins, padding and border. */
const DOCK_CHROME = 38;
/** The narrowest a docked button gets. */
const DOCK_SLOT = 40;

function subscribeResize(onChange: () => void) {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("resize", onChange);
  return () => window.removeEventListener("resize", onChange);
}

/** How many buttons the phone dock has room for; 0 when not docked. */
function dockSlots(): number {
  if (
    typeof window === "undefined" ||
    !window.matchMedia ||
    !window.matchMedia(COMPACT_QUERY).matches
  ) {
    return 0;
  }
  const width = Math.max(MIN_EDITOR_WIDTH, window.innerWidth);
  return Math.floor((width - DOCK_CHROME) / DOCK_SLOT);
}

const NUMBER_TOOLS: Record<string, Tool> = {
  "1": "select",
  "2": "hand",
  "3": "rectangle",
  "4": "diamond",
  "5": "ellipse",
  "6": "arrow",
  "7": "line",
  "8": "freehand",
  "9": "text",
  "0": "image",
};

const MORE_ITEMS = [
  { id: "note", label: "Notes", icon: StickyNote, ready: true },
  { id: "frame", label: "Frame tool", icon: Frame, shortcut: "F", ready: true },
  { id: "embed", label: "Web Embed", icon: Globe, ready: true },
  {
    id: "draw-shape",
    label: "Draw to shape",
    icon: Spline,
    shortcut: "⇧X",
    ready: true,
  },
  {
    id: "laser",
    label: "Laser pointer",
    icon: Sparkles,
    shortcut: "K",
    ready: true,
  },
  {
    id: "fill",
    label: "Bucket fill",
    icon: PaintBucket,
    shortcut: "B",
    ready: true,
  },
  {
    id: "lasso",
    label: "Lasso selection",
    icon: Lasso,
    shortcut: "⌥ drag",
    ready: true,
  },
] as const;

const GENERATE_ITEMS = [
  {
    id: "mermaid",
    label: "Mermaid to SketchFlow",
    icon: Workflow,
    ready: true,
  },
] as const;

/** Phones and tablets, where pen mode is worth offering. */
function touchScreen(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(any-pointer: coarse)").matches
  );
}

export function Toolbar({
  disabled,
  onTool,
  onGenerate,
}: {
  disabled?: boolean;
  onTool?: (tool: Tool) => void;
  onGenerate?: (id: "mermaid") => void;
}) {
  const tool = useUIStore((s) => s.tool);
  const toolLocked = useUIStore((s) => s.toolLocked);
  const slots = useSyncExternalStore(subscribeResize, dockSlots, () => 0);
  const compact = slots > 0;
  // One slot is the More button itself.
  const shown = new Set(DOCK_PRIORITY.slice(0, Math.max(0, slots - 1)));
  const docked = compact ? TOOLS.filter((item) => shown.has(item.id)) : TOOLS;
  const overflow = compact ? TOOLS.filter((item) => !shown.has(item.id)) : [];
  const iconsDocked = !compact || shown.has("icons");
  const moreActive =
    MORE_ITEMS.some((item) => item.ready && item.id === tool) ||
    overflow.some((item) => item.id === tool);
  const setTool = useUIStore((s) => s.setTool);
  const toggleToolLocked = useUIStore((s) => s.toggleToolLocked);
  const penMode = useUIStore((s) => s.penMode);
  const setPenMode = useUIStore((s) => s.setPenMode);
  const showPenMode = penMode || touchScreen();
  const iconLibraryOpen = useUIStore((s) => s.iconLibraryOpen);
  const setIconLibraryOpen = useUIStore((s) => s.setIconLibraryOpen);

  function pickTool(id: Tool) {
    if (id === "image") {
      onTool?.(id);
      return;
    }
    setTool(id);
    onTool?.(id);
  }

  return (
    <Flex
      className="editor-toolbar"
      align="center"
      gap="1"
      px="2"
      py="1"
      style={{ height: 44 }}
    >
      {compact ? null : (
        <>
          <ToolbarButton
            label={toolLocked ? "Unlock tool" : "Keep selected tool"}
            active={toolLocked}
            disabled={disabled}
            onClick={toggleToolLocked}
          >
            {toolLocked ? (
              <Lock className="h-4 w-4" />
            ) : (
              <LockOpen className="h-4 w-4" />
            )}
          </ToolbarButton>

          <Separator orientation="vertical" size="1" mx="1" />
        </>
      )}

      {docked.map((item) => {
        const Icon = item.icon;
        const active = tool === item.id;
        return (
          <ToolbarButton
            key={item.id}
            label={`${item.label}${item.key ? ` · ${item.key.toUpperCase()}` : ""}${item.hint ? `. ${item.hint}` : ""}`}
            active={active}
            disabled={disabled && item.id !== "select" && item.id !== "hand"}
            onClick={() => pickTool(item.id)}
          >
            <Icon className="h-4 w-4" />
          </ToolbarButton>
        );
      })}

      {iconsDocked ? (
        <ToolbarButton
          label="Icons · I"
          active={iconLibraryOpen}
          disabled={disabled}
          onClick={() => setIconLibraryOpen(!iconLibraryOpen)}
        >
          <Shapes className="h-4 w-4" />
        </ToolbarButton>
      ) : null}

      {compact ? null : <Separator orientation="vertical" size="1" mx="1" />}

      <ActionMenu
        label="More tools"
        triggerLabel="More tools"
        triggerClassName={`${radixIconButtonClass({ size: "2", variant: moreActive ? "soft" : "ghost" })} editor-toolbar-btn`}
        triggerAttributes={{
          "data-accent-color": moreActive ? "teal" : "gray",
          "aria-pressed": moreActive,
        }}
        disabled={disabled}
        trigger={<MoreHorizontal className="h-4 w-4" />}
        className="editor-tools-menu"
      >
        {compact ? (
          <>
            <ActionMenuCheckItem
              checked={toolLocked}
              onChange={toggleToolLocked}
            >
              Keep selected tool
            </ActionMenuCheckItem>
            {overflow.map((item) => {
              const Icon = item.icon;
              return (
                <ActionMenuItem
                  key={item.id}
                  icon={<Icon />}
                  disabled={disabled}
                  onSelect={() => pickTool(item.id)}
                >
                  {item.label}
                </ActionMenuItem>
              );
            })}
            {iconsDocked ? null : (
              <ActionMenuItem
                icon={<Shapes />}
                disabled={disabled}
                onSelect={() => setIconLibraryOpen(!iconLibraryOpen)}
              >
                Icons
              </ActionMenuItem>
            )}
            <ActionMenuDivider />
          </>
        ) : null}
        {showPenMode ? (
          <>
            <ActionMenuCheckItem
              checked={penMode}
              onChange={() => setPenMode(!penMode)}
            >
              Pen mode: draw with the pen, pan with a finger
            </ActionMenuCheckItem>
            <ActionMenuDivider />
          </>
        ) : null}
        {MORE_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <ActionMenuItem
              key={item.id}
              icon={<Icon />}
              disabled={!item.ready}
              shortcut={"shortcut" in item ? item.shortcut : undefined}
              onSelect={() => {
                if (item.ready) pickTool(item.id);
              }}
            >
              {item.label}
            </ActionMenuItem>
          );
        })}
        <ActionMenuDivider />
        <ActionMenuLabel>Generate</ActionMenuLabel>
        {GENERATE_ITEMS.map((item) => {
          const Icon = item.icon;
          const ready = "ready" in item && item.ready;
          return (
            <ActionMenuItem
              key={item.id}
              icon={<Icon />}
              disabled={!ready}
              onSelect={() => {
                if (item.id === "mermaid") onGenerate?.("mermaid");
              }}
            >
              {item.label}
            </ActionMenuItem>
          );
        })}
      </ActionMenu>
    </Flex>
  );
}

function ToolbarButton({
  label,
  active,
  disabled,
  onClick,
  children,
}: {
  label: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <Tooltip content={label}>
      <IconButton
        type="button"
        size="2"
        variant={active ? "soft" : "ghost"}
        color={active ? "teal" : "gray"}
        disabled={disabled}
        aria-label={label}
        aria-pressed={active}
        onClick={onClick}
        className="editor-toolbar-btn"
      >
        {children}
      </IconButton>
    </Tooltip>
  );
}

export function shortcutTool(event: KeyboardEvent): Tool | undefined {
  if (event.shiftKey && event.key.toLowerCase() === "x") return "draw-shape";
  return NUMBER_TOOLS[event.key] ?? TOOL_SHORTCUTS[event.key.toLowerCase()];
}
