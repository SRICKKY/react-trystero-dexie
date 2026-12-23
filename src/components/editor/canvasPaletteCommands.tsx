import {
  ArrowDown,
  ArrowRightToLine,
  ArrowUp,
  BringToFront,
  Coffee,
  Eye,
  FileCode2,
  FileImage,
  GitCommitVertical,
  Grid3x3,
  Group,
  Link,
  Link2,
  Lock,
  LockOpen,
  Magnet,
  Map as MapIcon,
  PencilLine,
  Ruler,
  SendToBack,
  SlidersHorizontal,
  Ungroup,
  Unlink,
  type LucideIcon,
} from "lucide-react";
import { gooeyToast as toast } from "goey-toast";
import type { CanvasEngine } from "../../features/canvas/engine/CanvasEngine";
import { useLinkStore } from "../../features/links/linkStore";
import { copyElementAddress } from "../../features/links/useElementLinks";
import {
  copyBoardAsPng,
  copyBoardAsSvg,
  setViewSetting,
  toastGrouped,
  toastUngrouped,
  VIEW_ITEMS,
  viewSettingOn,
  type ViewItemId,
} from "../canvas/CanvasContextMenu";
import type { CommandPaletteCommand } from "./CommandPalette";

const VIEW_ICONS: Record<ViewItemId, LucideIcon> = {
  grid: Grid3x3,
  "snap-objects": Magnet,
  "arrow-binding": ArrowRightToLine,
  "snap-midpoints": GitCommitVertical,
  zen: Coffee,
  "view-mode": Eye,
  minimap: MapIcon,
  "style-panel": SlidersHorizontal,
  properties: Ruler,
};

/** Palette names for the view settings, read as "Turn on …". */
const VIEW_NAMES: Record<ViewItemId, string> = {
  grid: "grid",
  "snap-objects": "snap to objects",
  "arrow-binding": "arrow binding",
  "snap-midpoints": "snap to midpoints",
  zen: "zen mode",
  "view-mode": "view mode",
  minimap: "minimap",
  "style-panel": "style panel",
  properties: "canvas & shape properties",
};

/** Turn "⌘⇧L" into palette keys: ["⌘", "⇧", "L"]. */
function keysOf(shortcut: string | undefined): string[] | undefined {
  return shortcut ? [...shortcut] : undefined;
}

/**
 * The right-click menu's actions that the palette doesn't already have
 * (selection, links, layer order, copy as image and the view settings).
 * Built when the palette opens, so the selection actions only appear when
 * they apply, as in the menu.
 */
export function canvasPaletteCommands(
  engine: CanvasEngine,
  { canEdit }: { canEdit: boolean },
): CommandPaletteCommand[] {
  const commands: CommandPaletteCommand[] = [];
  const hasSelection = engine.selection.size > 0;
  const locked = hasSelection && engine.selectionIsLocked();

  if (canEdit && hasSelection) {
    const frameId = engine.renamableFrameId();
    if (frameId) {
      commands.push({
        id: "rename-frame",
        section: "Selection",
        label: "Rename frame",
        icon: <PencilLine />,
        onSelect: () => engine.beginFrameRename(frameId),
      });
    }
    if (engine.canGroupSelection()) {
      commands.push({
        id: "group",
        section: "Selection",
        label: "Group",
        icon: <Group />,
        keys: ["⌘", "G"],
        onSelect: () => {
          if (engine.groupSelected()) toastGrouped();
        },
      });
    }
    if (engine.canUngroupSelection()) {
      commands.push({
        id: "ungroup",
        section: "Selection",
        label: "Ungroup",
        icon: <Ungroup />,
        keys: ["⌘", "⇧", "G"],
        onSelect: () => {
          if (engine.ungroupSelected()) toastUngrouped();
        },
      });
    }
    commands.push({
      id: "lock",
      section: "Selection",
      label: locked ? "Unlock" : "Lock",
      icon: locked ? <LockOpen /> : <Lock />,
      keys: ["⌘", "⇧", "L"],
      onSelect: () => engine.toggleLockSelected(),
    });
  }

  const host = engine.selectedLinkHost();
  if (host) {
    const tab = host.link?.startsWith("#") ? "element" : "web";
    if (canEdit && !host.locked) {
      commands.push({
        id: "edit-link",
        section: "Links",
        label: host.link ? "Edit link" : "Add link",
        icon: <Link />,
        keys: ["⌘", "K"],
        keywords: ["url", "hyperlink"],
        onSelect: () => useLinkStore.getState().openEditor(host.id, tab),
      });
    }
    commands.push({
      id: "copy-element-link",
      section: "Links",
      label: "Copy link to object",
      icon: <Link2 />,
      keywords: ["share", "url"],
      onSelect: () => void copyElementAddress(host.id),
    });
    if (canEdit && !host.locked && host.link) {
      commands.push({
        id: "remove-link",
        section: "Links",
        label: "Remove link",
        icon: <Unlink />,
        keywords: ["unlink"],
        onSelect: () => {
          if (engine.setElementLink(host.id, null)) {
            toast.success("Link removed");
          }
        },
      });
    }
  }

  if (canEdit && hasSelection) {
    commands.push(
      {
        id: "bring-to-front",
        section: "Arrange",
        label: "Bring to front",
        icon: <BringToFront />,
        keywords: ["layer", "order"],
        onSelect: () => engine.nudgeSelected("front"),
      },
      {
        id: "bring-forward",
        section: "Arrange",
        label: "Bring forward",
        icon: <ArrowUp />,
        keywords: ["layer", "order"],
        onSelect: () => engine.nudgeSelected("forward"),
      },
      {
        id: "send-backward",
        section: "Arrange",
        label: "Send backward",
        icon: <ArrowDown />,
        keywords: ["layer", "order"],
        onSelect: () => engine.nudgeSelected("backward"),
      },
      {
        id: "send-to-back",
        section: "Arrange",
        label: "Send to back",
        icon: <SendToBack />,
        keywords: ["layer", "order"],
        onSelect: () => engine.nudgeSelected("back"),
      },
    );
  }

  if (engine.getElements().length > 0) {
    commands.push(
      {
        id: "copy-png",
        section: "Export",
        label: "Copy as PNG",
        icon: <FileImage />,
        keywords: ["image", "clipboard"],
        onSelect: () => void copyBoardAsPng(engine),
      },
      {
        id: "copy-svg",
        section: "Export",
        label: "Copy as SVG",
        icon: <FileCode2 />,
        keywords: ["vector", "clipboard"],
        onSelect: () => void copyBoardAsSvg(engine),
      },
    );
  }

  for (const item of VIEW_ITEMS) {
    const on = viewSettingOn(item.id);
    // Same rule as the menu: an editor in View mode can switch it off.
    if (item.editOnly && !canEdit) continue;
    if (item.id === "view-mode" && !canEdit && !on) continue;
    const Icon = VIEW_ICONS[item.id];
    commands.push({
      id: `view-${item.id}`,
      section: "View",
      label: `Turn ${on ? "off" : "on"} ${VIEW_NAMES[item.id]}`,
      icon: <Icon />,
      keys: keysOf(item.shortcut),
      keywords: ["toggle", "show", "hide", item.label.toLowerCase()],
      onSelect: () => setViewSetting(item.id, !on),
    });
  }

  return commands;
}
