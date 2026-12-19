import { useState, type ComponentProps, type ReactNode } from "react";
import { gooeyToast as toast } from "goey-toast";
import {
  ArrowDown,
  ArrowRightToLine,
  ArrowUp,
  BringToFront,
  ClipboardPaste,
  Coffee,
  Eye,
  FileCode2,
  FileImage,
  GitCommitVertical,
  Grid3x3,
  Group,
  Lock,
  LockOpen,
  Magnet,
  Map as MapIcon,
  MousePointer2,
  PencilLine,
  SendToBack,
  SlidersHorizontal,
  Ungroup,
  type LucideIcon,
} from "lucide-react";
import type { Key, Selection } from "react-aria-components";
import type { CanvasEngine } from "../../features/canvas/engine/CanvasEngine";
import { createPngBlob } from "../../features/export/png";
import { createSvg } from "../../features/export/svg";
import { useUIStore } from "../../features/canvas/store";
import {
  ContextMenu,
  ContextMenuItem,
  ContextMenuSection,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "../boardui/context-menu";
import { cx } from "../boardui/cx";
import { MENU_PANEL, MENU_ROW, MENU_SEPARATOR } from "../menuStyle";

export function toastGrouped(): void {
  toast.success("Items have been grouped");
}

export function toastUngrouped(): void {
  toast.success("Items have been ungrouped");
}

const EXPORT_BACKGROUND = "#ffffff";

/**
 * BoardUI's context menu sizes icons for Remix's 20px line set. Lucide's
 * heavier strokes read better at 16px, the size the editor's other menus use.
 */
function menuIcon(Icon: LucideIcon) {
  return function MenuIcon({
    className,
    ...props
  }: ComponentProps<LucideIcon>) {
    return <Icon {...props} className={cx(className, "size-4")} />;
  };
}

const PasteIcon = menuIcon(ClipboardPaste);
const SelectAllIcon = menuIcon(MousePointer2);
const PngIcon = menuIcon(FileImage);
const SvgIcon = menuIcon(FileCode2);
const MinimapIcon = menuIcon(MapIcon);
const GridIcon = menuIcon(Grid3x3);
const SnapObjectsIcon = menuIcon(Magnet);
const ArrowBindingIcon = menuIcon(ArrowRightToLine);
const MidpointsIcon = menuIcon(GitCommitVertical);
const ZenIcon = menuIcon(Coffee);
const ViewModeIcon = menuIcon(Eye);
const PropertiesIcon = menuIcon(SlidersHorizontal);
const RenameIcon = menuIcon(PencilLine);
const GroupIcon = menuIcon(Group);
const UngroupIcon = menuIcon(Ungroup);
const LockIcon = menuIcon(Lock);
const FrontIcon = menuIcon(BringToFront);
const ForwardIcon = menuIcon(ArrowUp);
const BackwardIcon = menuIcon(ArrowDown);
const BackIcon = menuIcon(SendToBack);
const UnlockIcon = menuIcon(LockOpen);

/**
 * BoardUI's dark disabled text (neutral-800) almost matches the dark menu
 * panel, so greyed-out rows use the tertiary text colour there instead.
 */
const DISABLED_ROW = "dark:data-[disabled]:text-text-tertiary";

/**
 * Compact rows in the style of Excalidraw's canvas menu: 28px tall, 13px
 * regular text, 10px between icon and label, 6px corners, and a slightly
 * smaller shortcut.
 */
const ROW = cx(MENU_ROW, DISABLED_ROW, "canvas-menu-row");
const PANEL = MENU_PANEL;
const SEPARATOR = MENU_SEPARATOR;

/** Copy the whole board to the clipboard as a PNG image. */
export async function copyBoardAsPng(engine: CanvasEngine): Promise<void> {
  const elements = engine.getElements();
  if (elements.length === 0) return;
  try {
    // Hand the clipboard a promise so the copy still counts as part of the
    // click in browsers that require that (Safari).
    const blob = createPngBlob(elements, engine.getImageSources(), {
      scale: 2,
      backgroundColor: EXPORT_BACKGROUND,
    });
    await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
    toast.success("Board copied as PNG");
  } catch {
    toast.error("Couldn't copy the board. Try Export instead.");
  }
}

/** Copy the whole board to the clipboard as SVG markup. */
export async function copyBoardAsSvg(engine: CanvasEngine): Promise<void> {
  const elements = engine.getElements();
  if (elements.length === 0) return;
  try {
    await navigator.clipboard.writeText(
      createSvg(elements, { backgroundColor: EXPORT_BACKGROUND }),
    );
    toast.success("Board copied as SVG");
  } catch {
    toast.error("Couldn't copy the board. Try Export instead.");
  }
}

/**
 * Wraps the canvas in BoardUI's context menu. The engine records what a
 * right-click landed on (empty canvas or a shape, which it selects); this
 * shows shape actions and the canvas actions in the same menu.
 */
/** What a menu was opened on, kept until it next opens. */
type MenuTarget = {
  onCanvas: boolean;
  world: { x: number; y: number } | null;
  renamableFrameId: string | null;
  canGroup: boolean;
  canUngroup: boolean;
  locked: boolean;
};

export function CanvasContextMenu({
  engine,
  disabled,
  children,
}: {
  engine: CanvasEngine | null;
  disabled?: boolean;
  children: ReactNode;
}) {
  // Snapshot the target when the menu opens. The board re-renders while the
  // menu is open or fading out (Select all changes the selection, for one);
  // re-reading the engine then would swap the canvas rows for shape rows
  // under React Aria, which refuses an item whose id changes.
  const [target, setTarget] = useState<MenuTarget>({
    onCanvas: true,
    world: null,
    renamableFrameId: null,
    canGroup: false,
    canUngroup: false,
    locked: false,
  });
  return (
    <ContextMenuTrigger
      // The engine sizes the canvas from its parent, so the trigger (normally
      // `display: contents`) needs a box that fills the canvas area.
      className="absolute inset-0 block"
      isDisabled={disabled || !engine}
      onOpenChange={(open) => {
        if (!engine) return;
        if (!open) {
          engine.closeContextMenu();
          return;
        }
        const record = engine.contextMenu;
        // Keyboard and long-press openings carry no engine record: offer the
        // shape actions for a selection, otherwise the canvas actions.
        const onCanvas = record ? record.onCanvas : engine.selection.size === 0;
        setTarget({
          onCanvas,
          world: record?.world ?? null,
          renamableFrameId: onCanvas ? null : engine.renamableFrameId(),
          canGroup: !onCanvas && engine.canGroupSelection(),
          canUngroup: !onCanvas && engine.canUngroupSelection(),
          locked: !onCanvas && engine.selectionIsLocked(),
        });
      }}
    >
      {children}
      {engine ? <CanvasMenu engine={engine} target={target} /> : null}
    </ContextMenuTrigger>
  );
}

function CanvasMenu({
  engine,
  target,
}: {
  engine: CanvasEngine;
  target: MenuTarget;
}) {
  const view = useViewSettings();
  const editable = !engine.readOnly;
  const { onCanvas, renamableFrameId, canGroup, canUngroup, locked } = target;
  const showShapeActions = !onCanvas && editable;
  const empty = engine.getElements().length === 0;
  // An editor in View mode can switch it off; a viewer has nothing to leave.
  const viewItems = VIEW_ITEMS.filter(
    (item) =>
      (editable || !item.editOnly) &&
      (item.id !== "view-mode" || editable || view.state["view-mode"]),
  );
  const onAction = (key: Key) => {
    switch (key) {
      case "paste":
        engine.pasteClipboardAt(target.world ?? engine.viewportCenter());
        break;
      case "copy-png":
        void copyBoardAsPng(engine);
        break;
      case "copy-svg":
        void copyBoardAsSvg(engine);
        break;
      case "select-all":
        engine.selectAll();
        break;
      case "rename-frame":
        if (renamableFrameId) engine.beginFrameRename(renamableFrameId);
        break;
      case "group":
        if (engine.groupSelected()) toastGrouped();
        break;
      case "ungroup":
        if (engine.ungroupSelected()) toastUngrouped();
        break;
      case "lock":
        engine.toggleLockSelected();
        break;
      case "bring-to-front":
        engine.nudgeSelected("front");
        break;
      case "bring-forward":
        engine.nudgeSelected("forward");
        break;
      case "send-backward":
        engine.nudgeSelected("backward");
        break;
      case "send-to-back":
        engine.nudgeSelected("back");
        break;
    }
  };

  return (
    <ContextMenu key="canvas" aria-label="Canvas actions" className={PANEL} onAction={onAction}>
      {showShapeActions && renamableFrameId ? (
        <ContextMenuItem
          key="rename-frame"
          className={ROW}
          id="rename-frame"
          icon={RenameIcon}
        >
          Rename frame
        </ContextMenuItem>
      ) : null}
      {showShapeActions && canGroup ? (
        <ContextMenuItem
          key="group"
          className={ROW}
          id="group"
          icon={GroupIcon}
          shortcut="⌘G"
        >
          Group
        </ContextMenuItem>
      ) : null}
      {showShapeActions && canUngroup ? (
        <ContextMenuItem
          key="ungroup"
          className={ROW}
          id="ungroup"
          icon={UngroupIcon}
          shortcut="⌘⇧G"
        >
          Ungroup
        </ContextMenuItem>
      ) : null}
      {showShapeActions ? (
        <ContextMenuItem
          key="lock"
          className={ROW}
          id="lock"
          icon={locked ? UnlockIcon : LockIcon}
          shortcut="⌘⇧L"
        >
          {locked ? "Unlock" : "Lock"}
        </ContextMenuItem>
      ) : null}
      {showShapeActions ? <ContextMenuSeparator className={SEPARATOR} /> : null}
      {showShapeActions
        ? LAYER_ITEMS.map((item) => (
            <ContextMenuItem
              key={item.id}
              id={item.id}
              className={ROW}
              icon={item.icon}
            >
              {item.label}
            </ContextMenuItem>
          ))
        : null}
      {showShapeActions ? <ContextMenuSeparator className={SEPARATOR} /> : null}
      <ContextMenuItem
        key="paste"
        id="paste"
        className={ROW}
        icon={PasteIcon}
        shortcut="⌘V"
        isDisabled={!editable || !engine.canPaste()}
      >
        Paste
      </ContextMenuItem>
      <ContextMenuSeparator className={SEPARATOR} />
      <ContextMenuItem
        key="copy-png"
        id="copy-png"
        className={ROW}
        icon={PngIcon}
        isDisabled={empty}
      >
        Copy as PNG
      </ContextMenuItem>
      <ContextMenuItem
        key="copy-svg"
        id="copy-svg"
        className={ROW}
        icon={SvgIcon}
        isDisabled={empty}
      >
        Copy as SVG
      </ContextMenuItem>
      <ContextMenuSeparator className={SEPARATOR} />
      <ContextMenuItem
        key="select-all"
        id="select-all"
        className={ROW}
        icon={SelectAllIcon}
        shortcut="⌘A"
        isDisabled={!editable || empty}
      >
        Select all
      </ContextMenuItem>
      <ContextMenuSeparator className={SEPARATOR} />
      <ContextMenuSection
        aria-label="View"
        selectionMode="multiple"
        selectedKeys={viewItems
          .filter((item) => view.state[item.id])
          .map((item) => item.id)}
        onSelectionChange={(keys: Selection) => {
          for (const item of viewItems) {
            const on = keys === "all" || keys.has(item.id);
            if (on !== view.state[item.id]) view.set(item.id, on);
          }
        }}
      >
        {viewItems.map((item) => (
          <ContextMenuItem
            key={item.id}
            id={item.id}
            className={ROW}
            icon={item.icon}
            shortcut={item.shortcut}
            shouldCloseOnSelect
          >
            {item.label}
          </ContextMenuItem>
        ))}
      </ContextMenuSection>
    </ContextMenu>
  );
}

/** Layer order for the selection, the same four moves as the Layers panel. */
const LAYER_ITEMS = [
  { id: "bring-to-front", label: "Bring to front", icon: FrontIcon },
  { id: "bring-forward", label: "Bring forward", icon: ForwardIcon },
  { id: "send-backward", label: "Send backward", icon: BackwardIcon },
  { id: "send-to-back", label: "Send to back", icon: BackIcon },
] as const;

type ViewItemId =
  | "grid"
  | "snap-objects"
  | "arrow-binding"
  | "snap-midpoints"
  | "zen"
  | "view-mode"
  | "minimap"
  | "properties";

/** The menu's on/off view settings, in Excalidraw's order. */
const VIEW_ITEMS: {
  id: ViewItemId;
  label: string;
  icon: ComponentProps<typeof ContextMenuItem>["icon"];
  shortcut?: string;
  /** Only meaningful while the board can be edited. */
  editOnly?: boolean;
}[] = [
  { id: "grid", label: "Toggle grid", icon: GridIcon, shortcut: "⌘'" },
  {
    id: "snap-objects",
    label: "Snap to objects",
    icon: SnapObjectsIcon,
    shortcut: "⌥S",
    editOnly: true,
  },
  {
    id: "arrow-binding",
    label: "Arrow binding",
    icon: ArrowBindingIcon,
    editOnly: true,
  },
  {
    id: "snap-midpoints",
    label: "Snap to midpoints",
    icon: MidpointsIcon,
    editOnly: true,
  },
  { id: "zen", label: "Zen mode", icon: ZenIcon, shortcut: "⌥Z" },
  { id: "view-mode", label: "View mode", icon: ViewModeIcon, shortcut: "⌥R" },
  { id: "minimap", label: "Minimap", icon: MinimapIcon },
  {
    id: "properties",
    label: "Canvas & Shape properties",
    icon: PropertiesIcon,
    shortcut: "⌥/",
    editOnly: true,
  },
];

/** Current view settings, and a setter, keyed by menu item. */
function useViewSettings() {
  const state: Record<ViewItemId, boolean> = {
    grid: useUIStore((s) => s.gridEnabled),
    "snap-objects": useUIStore((s) => s.snapToObjects),
    "arrow-binding": useUIStore((s) => s.arrowBinding),
    "snap-midpoints": useUIStore((s) => s.snapToMidpoints),
    zen: useUIStore((s) => s.zenMode),
    "view-mode": useUIStore((s) => s.viewMode),
    minimap: !useUIStore((s) => s.minimapCollapsed),
    properties: useUIStore((s) => s.propertiesVisible),
  };
  const set = (id: ViewItemId, on: boolean) => {
    const ui = useUIStore.getState();
    switch (id) {
      case "grid":
        return ui.setCanvasPreference("gridEnabled", on);
      case "snap-objects":
        return ui.setCanvasPreference("snapToObjects", on);
      case "arrow-binding":
        return ui.setCanvasPreference("arrowBinding", on);
      case "snap-midpoints":
        return ui.setCanvasPreference("snapToMidpoints", on);
      case "zen":
        return ui.setZenMode(on);
      case "view-mode":
        return ui.setViewMode(on);
      case "minimap":
        return ui.setMinimapCollapsed(!on);
      case "properties":
        return ui.setCanvasPreference("propertiesVisible", on);
    }
  };
  return { state, set };
}
