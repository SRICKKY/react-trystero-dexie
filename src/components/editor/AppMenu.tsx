import { useRef, useState } from "react";
import { COLOR_PALETTE } from "../../constants/colors";
import {
  ArrowRight,
  Circle,
  ClipboardPaste,
  Command as CommandIcon,
  Copy,
  Diamond,
  Eraser,
  Frame,
  FolderOpen,
  Hand,
  HelpCircle,
  Image as ImageIcon,
  Minus,
  Menu as MenuIcon,
  MousePointer2,
  Monitor,
  Moon,
  Pencil,
  Redo2,
  Scissors,
  Square,
  Sun,
  Trash2,
  Type,
  Undo2,
  Zap,
} from "lucide-react";
import { gooeyToast as toast } from "goey-toast";
import {
  Box,
  Button,
  Dialog,
  Flex,
} from "@radix-ui/themes";
import type { CanvasEngine } from "../../features/canvas/engine/CanvasEngine";
import {
  PAPER_COLORS,
  PAPER_COLORS_DARK,
  type CanvasTheme,
  type ResolvedCanvasTheme,
  useUIStore,
} from "../../features/canvas/store";
import { deserializeBoard } from "../../features/export/json";
import { ExportDialog } from "./ExportDialog";
import { canvasPaletteCommands } from "./canvasPaletteCommands";
import { QuickCreateSettingsDialog } from "./QuickCreateSettingsDialog";
import {
  CommandPalette,
  type CommandPaletteCommand,
} from "./CommandPalette";
import type { PresentationConfig } from "../../types/board";
import type { SketchElement } from "../../types/element";
import {
  ActionMenu,
  ActionMenuDivider,
  ActionMenuItem,
  radixIconButtonClass,
} from "../ActionMenu";

export function AppMenu({
  boardName,
  canvasTheme,
  resolvedCanvasTheme,
  onCanvasThemeChange,
  engine,
  presentation,
  onImportBoard,
  onHelp,
  commandPaletteEnabled = true,
}: {
  boardName: string;
  canvasTheme: CanvasTheme;
  resolvedCanvasTheme: ResolvedCanvasTheme;
  onCanvasThemeChange: (theme: CanvasTheme) => void;
  engine: CanvasEngine | null;
  presentation: PresentationConfig;
  onImportBoard: (
    elements: SketchElement[],
    presentation: PresentationConfig,
  ) => Promise<void>;
  onHelp: () => void;
  commandPaletteEnabled?: boolean;
}) {
  const canEdit = true;
  const canvasBackground = useUIStore((s) => s.canvasBackground);
  const setCanvasBackground = useUIStore((s) => s.setCanvasBackground);
  const quickCreateEnabled = useUIStore((s) => s.quickCreateEnabled);
  const quickCreateKeys = useUIStore((s) => s.quickCreateKeys);
  const autoAdjustView = useUIStore((s) => s.autoAdjustView);
  const setQuickCreateEnabled = useUIStore((s) => s.setQuickCreateEnabled);
  const setQuickCreateKey = useUIStore((s) => s.setQuickCreateKey);
  const setAutoAdjustView = useUIStore((s) => s.setAutoAdjustView);
  const papers =
    resolvedCanvasTheme === "dark" ? PAPER_COLORS_DARK : PAPER_COLORS;
  const [confirmClear, setConfirmClear] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [exportSession, setExportSession] = useState(0);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [quickCreateOpen, setQuickCreateOpen] = useState(false);
  const customColorInput = useRef<HTMLInputElement>(null);

  function pickJsonFile(onFile: (file: File) => void) {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "application/json";
    input.onchange = () => {
      const file = input.files?.[0];
      if (file) onFile(file);
    };
    input.click();
  }

  function openExport() {
    setExportSession((session) => session + 1);
    setExportOpen(true);
  }

  function importBoardFile() {
    pickJsonFile(async (file) => {
      try {
        const doc = deserializeBoard(JSON.parse(await file.text()));
        const presentation = doc.presentation ?? { frames: [] };
        await onImportBoard(doc.elements, presentation);
        toast.success("Board imported");
      } catch (error) {
        toast.error(
          error instanceof Error ? error.message : "That file isn't a board.",
        );
      }
    });
  }

  function setPaperColor(color: string) {
    setCanvasBackground(color);
    engine?.setPaperColor(color);
  }

  const toolCommands: CommandPaletteCommand[] = [
    {
      id: "select-tool",
      section: "Tools",
      label: "Selection tool",
      icon: <MousePointer2 />,
      keys: ["V"],
      onSelect: () => engine?.setTool("select"),
    },
    {
      id: "hand-tool",
      section: "Tools",
      label: "Hand (pan)",
      icon: <Hand />,
      keys: ["H"],
      onSelect: () => engine?.setTool("hand"),
    },
    ...(canEdit
      ? [
          {
            id: "rectangle-tool",
            section: "Tools",
            label: "Rectangle",
            icon: <Square />,
            keys: ["R"],
            onSelect: () => engine?.setTool("rectangle"),
          },
          {
            id: "diamond-tool",
            section: "Tools",
            label: "Diamond",
            icon: <Diamond />,
            keys: ["D"],
            onSelect: () => engine?.setTool("diamond"),
          },
          {
            id: "ellipse-tool",
            section: "Tools",
            label: "Ellipse",
            icon: <Circle />,
            keys: ["O"],
            onSelect: () => engine?.setTool("ellipse"),
          },
          {
            id: "arrow-tool",
            section: "Tools",
            label: "Arrow",
            icon: <ArrowRight />,
            keys: ["A"],
            onSelect: () => engine?.setTool("arrow"),
          },
          {
            id: "line-tool",
            section: "Tools",
            label: "Line",
            icon: <Minus />,
            keys: ["L"],
            onSelect: () => engine?.setTool("line"),
          },
          {
            id: "draw-tool",
            section: "Tools",
            label: "Draw",
            icon: <Pencil />,
            keys: ["P"],
            onSelect: () => engine?.setTool("freehand"),
          },
          {
            id: "text-tool",
            section: "Tools",
            label: "Text",
            icon: <Type />,
            keys: ["T"],
            onSelect: () => engine?.setTool("text"),
          },
          {
            id: "image-tool",
            section: "Tools",
            label: "Insert images",
            icon: <ImageIcon />,
            keys: ["N"],
            onSelect: () => engine?.openImagePicker(),
          },
          {
            id: "eraser-tool",
            section: "Tools",
            label: "Eraser",
            icon: <Eraser />,
            keys: ["E"],
            onSelect: () => engine?.setTool("eraser"),
          },
          {
            id: "frame-tool",
            section: "Tools",
            label: "Frame",
            icon: <Frame />,
            keys: ["F"],
            onSelect: () => engine?.setTool("frame"),
          },
        ]
      : []),
  ];

  const commandPaletteCommands: CommandPaletteCommand[] = [
    {
      id: "dark-mode",
      section: "App",
      label: resolvedCanvasTheme === "dark" ? "Light mode" : "Dark mode",
      icon: <Moon />,
      keywords: ["theme", "appearance"],
      onSelect: () =>
        onCanvasThemeChange(
          resolvedCanvasTheme === "dark" ? "light" : "dark",
        ),
    },
    ...(canEdit
      ? [
          {
            id: "import-board",
            section: "App",
            label: "Import file…",
            icon: <FolderOpen />,
            keywords: ["json", "upload"],
            onSelect: importBoardFile,
          },
        ]
      : []),
    {
      id: "export",
      section: "Export",
      label: "Export…",
      icon: <ImageIcon />,
      keywords: ["image", "download"],
      onSelect: openExport,
    },
    ...(engine
      ? [
          ...(canEdit
            ? [
                {
                  id: "undo",
                  section: "Editor",
                  label: "Undo",
                  icon: <Undo2 />,
                  keys: ["⌘", "Z"],
                  onSelect: () => engine.undo(),
                },
                {
                  id: "redo",
                  section: "Editor",
                  label: "Redo",
                  icon: <Redo2 />,
                  keys: ["⌘", "⇧", "Z"],
                  onSelect: () => engine.redo(),
                },
              ]
            : []),
          {
            id: "select-all",
            section: "Editor",
            label: "Select all",
            icon: <MousePointer2 />,
            keys: ["⌘", "A"],
            onSelect: () => engine.selectAll(),
          },
          {
            id: "copy",
            section: "Editor",
            label: "Copy",
            icon: <Copy />,
            keys: ["⌘", "C"],
            onSelect: () => engine.copySelected(),
          },
          ...(canEdit
            ? [
                {
                  id: "cut",
                  section: "Editor",
                  label: "Cut",
                  icon: <Scissors />,
                  keys: ["⌘", "X"],
                  onSelect: () => engine.cutSelected(),
                },
                {
                  id: "paste",
                  section: "Editor",
                  label: "Paste",
                  icon: <ClipboardPaste />,
                  keys: ["⌘", "V"],
                  onSelect: () => engine.pasteClipboard(),
                },
                {
                  id: "duplicate",
                  section: "Editor",
                  label: "Duplicate",
                  icon: <Copy />,
                  keys: ["⌘", "D"],
                  onSelect: () => engine.duplicateSelected(),
                },
                {
                  id: "delete",
                  section: "Editor",
                  label: "Delete selected",
                  icon: <Trash2 />,
                  keys: ["⌫"],
                  onSelect: () => engine.deleteSelected(),
                },
              ]
            : []),
        ]
      : []),
    // Built only while the palette is open, from the current selection.
    ...(engine && commandPaletteOpen
      ? canvasPaletteCommands(engine, { canEdit })
      : []),
    ...toolCommands,
    ...(canEdit
      ? [
          {
            id: "reset-canvas",
            section: "Help",
            label: "Reset the canvas",
            icon: <Trash2 />,
            keywords: ["clear"],
            onSelect: () => setConfirmClear(true),
          },
        ]
      : []),
    {
      id: "help",
      section: "Help",
      label: "Keyboard shortcuts",
      icon: <HelpCircle />,
      keys: ["?"],
      keywords: ["help"],
      onSelect: onHelp,
    },
  ];

  return (
    <>
      <ActionMenu
        label="Board menu"
        triggerLabel="Menu"
        triggerClassName={`${radixIconButtonClass({ size: "1", variant: "ghost" })} board-menu-trigger`}
        triggerAttributes={{ "data-accent-color": "gray" }}
        trigger={<MenuIcon className="board-menu-trigger-icon" aria-hidden />}
        placement="bottom start"
        offset={9}
        className="board-app-menu"
      >
        <ActionMenuItem
          disabled={!commandPaletteEnabled}
          shortcut="⌘/"
          onSelect={() => setCommandPaletteOpen(true)}
          icon={<CommandIcon />}
        >
          Command palette
        </ActionMenuItem>
        <ActionMenuDivider />
        <ActionMenuItem
          disabled={!canEdit}
          shortcut="⌘O"
          onSelect={importBoardFile}
          icon={<FolderOpen />}
        >
          Import file…
        </ActionMenuItem>
        <ActionMenuItem shortcut="⌘⇧E" onSelect={openExport} icon={<ImageIcon />}>
          Export…
        </ActionMenuItem>
        <ActionMenuDivider />
        <ActionMenuItem
          disabled={!canEdit}
          onSelect={() => setQuickCreateOpen(true)}
          icon={<Zap />}
        >
          Quick-create settings
        </ActionMenuItem>
        <ActionMenuItem shortcut="?" onSelect={onHelp} icon={<HelpCircle />}>
          Help & shortcuts
        </ActionMenuItem>
        <ActionMenuDivider />
        <div className="board-menu-group-label">Appearance</div>
        <div className="board-menu-theme-control">
          <span className="board-menu-theme-label">Theme</span>
          <div className="board-menu-theme-switch" role="group" aria-label="Theme">
            <button
              type="button"
              className="board-menu-theme-option"
              aria-label="Light"
              aria-pressed={canvasTheme === "light"}
              title="Light"
              onClick={() => onCanvasThemeChange("light")}
            >
              <Sun aria-hidden />
            </button>
            <button
              type="button"
              className="board-menu-theme-option"
              aria-label="Dark"
              aria-pressed={canvasTheme === "dark"}
              title="Dark"
              onClick={() => onCanvasThemeChange("dark")}
            >
              <Moon aria-hidden />
            </button>
            <button
              type="button"
              className="board-menu-theme-option"
              aria-label="System"
              aria-pressed={canvasTheme === "system"}
              title="System"
              onClick={() => onCanvasThemeChange("system")}
            >
              <Monitor aria-hidden />
            </button>
          </div>
        </div>
        <div className="board-menu-section-heading">
          <span className="board-menu-background-label">Canvas</span>
        </div>
        <Box
          className="board-menu-palette"
          onPointerDown={(e) => e.preventDefault()}
        >
          <div className="board-menu-background-swatches">
            {papers.map((color) => (
              <button
                key={color}
                type="button"
                onClick={() => setPaperColor(color)}
                className="board-canvas-swatch"
                style={{ background: color }}
                aria-label={color}
                aria-pressed={canvasBackground === color}
                title={color}
              />
            ))}
          </div>
          <span className="board-menu-background-divider" aria-hidden="true" />
          <button
            type="button"
            className="board-canvas-swatch board-custom-color-swatch"
            onClick={() => customColorInput.current?.click()}
            aria-label="Choose a custom canvas background"
            title={`Custom background: ${canvasBackground}`}
            style={{ background: canvasBackground }}
          />
          <input
            ref={customColorInput}
            className="board-custom-color-input"
            type="color"
            value={canvasBackground}
            onChange={(event) => setPaperColor(event.target.value)}
            aria-label="Custom canvas background color"
            tabIndex={-1}
          />
        </Box>
        {resolvedCanvasTheme === "dark" ? null : (
          <div
            className="board-menu-paper-tints"
            role="group"
            aria-label="More canvas colors"
          >
            {COLOR_PALETTE.canvasBackground.columns.map(({ hue, shades }) => {
              const color = shades[0]!;
              return (
                <button
                  key={hue}
                  type="button"
                  onClick={() => setPaperColor(color)}
                  className="board-canvas-tint"
                  style={{ background: color }}
                  aria-label={`${hue[0]!.toUpperCase()}${hue.slice(1)}: ${color}`}
                  aria-pressed={canvasBackground === color}
                  title={color}
                />
              );
            })}
          </div>
        )}
        <ActionMenuDivider />
        <ActionMenuItem
          danger
          disabled={!canEdit}
          onSelect={() => setConfirmClear(true)}
          icon={<Trash2 />}
        >
          Reset the canvas
        </ActionMenuItem>
      </ActionMenu>
      <Dialog.Root open={confirmClear} onOpenChange={setConfirmClear}>
        <Dialog.Content maxWidth="22rem">
          <Dialog.Title>Reset the canvas?</Dialog.Title>
          <Dialog.Description>
            This will clear everything on this board. You can undo afterwards.
          </Dialog.Description>
          <Flex gap="3" mt="4" justify="end">
            <Button
              type="button"
              variant="soft"
              color="gray"
              onClick={() => setConfirmClear(false)}
            >
              Cancel
            </Button>
            <Button
              color="red"
              onClick={() => {
                engine?.clearCanvas();
                setConfirmClear(false);
              }}
            >
              Reset canvas
            </Button>
          </Flex>
        </Dialog.Content>
      </Dialog.Root>
      <QuickCreateSettingsDialog
        open={quickCreateOpen}
        onOpenChange={setQuickCreateOpen}
        preferences={{
          enabled: quickCreateEnabled,
          keys: quickCreateKeys,
        }}
        autoAdjustView={autoAdjustView}
        onEnabledChange={(enabled) => {
          engine?.cancelQuickCreate();
          setQuickCreateEnabled(enabled);
        }}
        onAutoAdjustViewChange={(enabled) => {
          engine?.interruptCameraAnimation(false);
          setAutoAdjustView(enabled);
        }}
        onKeyChange={setQuickCreateKey}
      />
      <CommandPalette
        open={commandPaletteOpen}
        enabled={commandPaletteEnabled}
        onOpenChange={setCommandPaletteOpen}
        commands={commandPaletteCommands}
      />
      <ExportDialog
        key={exportSession}
        open={exportOpen}
        onOpenChange={setExportOpen}
        boardName={boardName}
        engine={engine}
        presentation={presentation}
      />
    </>
  );
}
