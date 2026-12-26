import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  useCallback,
  type CSSProperties,
  type ReactNode,
} from "react";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  AlignVerticalJustifyCenter,
  AlignVerticalJustifyEnd,
  AlignVerticalJustifyStart,
  ArrowDown,
  ALargeSmall,
  ArrowUp,
  Baseline,
  Check,
  Code,
  Heading,
  Heading1,
  Minus,
  Pencil,
  PenLine,
  Plus,
  Search,
  SlidersHorizontal,
  Type,
  Copy,
  FileCode2,
  Link as LinkIcon,
  LockKeyhole,
  Trash2,
  UnlockKeyhole,
} from "lucide-react";
import { Button, Card, Flex, Popover, Slider } from "@radix-ui/themes";
import type { LucideIcon } from "lucide-react";
import type { CanvasEngine } from "../../features/canvas/engine/CanvasEngine";
import { inkOnPaper } from "../../features/canvas/renderers/ink";
import type { MermaidTheme } from "../../features/mermaid/renderMermaid";
import { useUIStore } from "../../features/canvas/store";
import { useLinkStore } from "../../features/links/linkStore";
import { colorsMatch, normalizeHex, pickerHex, shadesOf } from "../../lib/color";
import {
  COLOR_PALETTE,
  isTransparent,
  openColorShadesOf,
  PICKER_COLORS,
  prefersDarkText,
  type PaletteRole,
} from "../../constants/colors";
import { loadCanvasFont } from "../../features/canvas/fonts";
import { FONT_STACK } from "../../features/canvas/renderers/style";
import {
  isEditableText,
  MAX_FONT_SIZE,
  MIN_FONT_SIZE,
  type ArrowType,
  type DrawStyle,
  type FontFamily,
  type Roundness,
  type TextAlign,
  type VerticalAlign,
} from "../../types/element";

const STROKES = COLOR_PALETTE.elementStroke.quickPicks;
const FILLS = COLOR_PALETTE.elementBackground.quickPicks;
const WIDTHS = [2, 4, 6, 8];
const STROKE_STYLES = [
  { id: "solid" as const, label: "Solid" },
  { id: "dashed" as const, label: "Dashed" },
  { id: "dotted" as const, label: "Dotted" },
];
const SLOP_LEVELS = [
  { value: 0, label: "Architect" },
  { value: 1, label: "Artist" },
  { value: 2, label: "Cartoonist" },
] as const;
const FILL_STYLES = [
  { id: "hachure" as const, label: "Hachure" },
  { id: "cross-hatch" as const, label: "Cross-hatch" },
  { id: "solid" as const, label: "Solid" },
];
const HIDE_STROKE_STYLE = new Set([
  "eraser",
  "hand",
  "laser",
  "lasso",
  "fill",
  "image",
  "text",
]);
const HIDE_SLOP = new Set([
  "eraser",
  "hand",
  "laser",
  "lasso",
  "fill",
  "image",
  "text",
  "embed",
]);
const HIDE_EDGES = new Set([
  "line",
  "freehand",
  "eraser",
  "hand",
  "laser",
  "lasso",
  "ellipse",
  "diamond",
  "text",
  "image",
  "embed",
  "fill",
]);
const FONT_SIZES = [
  { id: "S", value: 16 },
  { id: "M", value: 20 },
  { id: "L", value: 28 },
  { id: "XL", value: 40 },
] as const;
const FONT_FAMILY_OPTIONS: {
  id: FontFamily;
  label: string;
  icon: LucideIcon;
}[] = [
  { id: "sketch", label: "Sketch", icon: Pencil },
  { id: "sans", label: "Sans", icon: Type },
  { id: "mono", label: "Mono", icon: Code },
  { id: "serif", label: "Serif", icon: Baseline },
  { id: "display", label: "Display", icon: Heading },
  { id: "script", label: "Script", icon: PenLine },
  { id: "heading", label: "Heading", icon: Heading1 },
];
/** Families with their own button; the rest live in the font picker. */
const QUICK_FONT_FAMILIES: FontFamily[] = ["sketch", "sans", "mono"];
function clampFontSize(value: number): number {
  return Math.round(Math.min(MAX_FONT_SIZE, Math.max(MIN_FONT_SIZE, value)));
}

/** Whether text is selected or being edited on the canvas. */
function useTextSelected(engine: CanvasEngine | null): boolean {
  const getTextSelected = useCallback(
    () =>
      engine?.interaction.type === "editing_text" ||
      (engine?.selectedElements().some(isEditableText) ?? false),
    [engine],
  );
  const subscribeTextSelection = useCallback(
    (onChange: () => void) => {
      if (!engine) return () => {};
      const offSelection = engine.on("selection", onChange);
      const offTextEdit = engine.on("textedit", onChange);
      return () => {
        offSelection();
        offTextEdit();
      };
    },
    [engine],
  );
  return useSyncExternalStore(
    subscribeTextSelection,
    getTextSelected,
    () => false,
  );
}

/** The element a click selected, if any. The panel follows this on the Select tool. */
function useSelectedElementType(engine: CanvasEngine | null): string | null {
  const getType = useCallback(
    () => engine?.selectedElements()[0]?.type ?? null,
    [engine],
  );
  const subscribe = useCallback(
    (onChange: () => void) => engine?.on("selection", onChange) ?? (() => {}),
    [engine],
  );
  return useSyncExternalStore(subscribe, getType, () => null);
}

export function useHasCanvasSelection(engine: CanvasEngine | null): boolean {
  return useSelectedElementType(engine) !== null;
}

/**
 * Whether the panel has style controls to show: the same rule the panel
 * uses, so a toggle for it (the phone's Style button) appears with it.
 */
export function useStyleControlsAvailable(
  engine: CanvasEngine | null,
): boolean {
  const tool = useUIStore((s) => s.tool);
  const selectedType = useSelectedElementType(engine);
  return !hidesStyleControls(styleTool(tool, selectedType), selectedType !== null);
}

/** While selecting, style the panel for the element that was clicked. */
function styleTool(tool: string, selectedType: string | null): string {
  if (tool !== "select" || !selectedType || selectedType === "svg") return tool;
  return selectedType;
}

function hidesStyleControls(tool: string, hasSelection: boolean): boolean {
  return tool === "hand" || (tool === "select" && !hasSelection);
}

function showsFill(tool: string, textMode: boolean): boolean {
  return (
    !textMode &&
    !["line", "arrow", "freehand", "eraser", "hand", "laser", "lasso"].includes(
      tool,
    )
  );
}

/** The parts of the panel a phone opens one at a time. */
export type StyleGroup = "stroke" | "background" | "more";

/**
 * On phones: a stroke swatch, a background swatch and a button for the
 * rest, each opening its part of the panel above them.
 */
export function StyleGroupButtons({
  engine,
  open,
  onOpenChange,
}: {
  engine: CanvasEngine | null;
  open: StyleGroup | null;
  onOpenChange: (group: StyleGroup | null) => void;
}) {
  const tool = useUIStore((s) => s.tool);
  const style = useUIStore((s) => s.style);
  const paper = useUIStore((s) => s.canvasBackground);
  const textSelected = useTextSelected(engine);
  const selectedType = useSelectedElementType(engine);
  const panelTool = styleTool(tool, selectedType);
  const textSelection = tool === "select" && textSelected;
  if (hidesStyleControls(panelTool, selectedType !== null)) return null;
  const textMode = panelTool === "text" || panelTool === "note" || textSelection;
  const toggle = (group: StyleGroup) =>
    onOpenChange(open === group ? null : group);
  const transparent = style.backgroundColor === "transparent";

  return (
    <div className="board-style-buttons" role="group" aria-label="Style">
      <button
        type="button"
        className="board-style-button"
        aria-label={textMode ? "Text colour" : "Stroke colour"}
        aria-pressed={open === "stroke"}
        onClick={() => toggle("stroke")}
      >
        <span
          className="board-style-swatch"
          style={{ background: inkOnPaper(style.strokeColor, paper) }}
        />
      </button>
      {showsFill(panelTool, textMode) ? (
        <button
          type="button"
          className="board-style-button"
          aria-label="Background colour"
          aria-pressed={open === "background"}
          onClick={() => toggle("background")}
        >
          <span
            className="board-style-swatch"
            data-transparent={transparent ? "" : undefined}
            style={
              transparent ? undefined : { background: style.backgroundColor }
            }
          />
        </button>
      ) : null}
      <button
        type="button"
        className="board-style-button"
        aria-label="More style options"
        aria-pressed={open === "more"}
        onClick={() => toggle("more")}
      >
        <SlidersHorizontal className="h-5 w-5" aria-hidden="true" />
      </button>
    </div>
  );
}

export function PropertiesPanel({
  disabled,
  engine,
  group,
  onEditMermaid,
}: {
  disabled?: boolean;
  engine: CanvasEngine | null;
  /** On phones, only this part of the panel shows. */
  group?: StyleGroup | null;
  onEditMermaid?: (id: string, source: string, theme: MermaidTheme) => void;
}) {
  const tool = useUIStore((s) => s.tool);
  const style = useUIStore((s) => s.style);
  const setStyle = useUIStore((s) => s.setStyle);
  const paper = useUIStore((s) => s.canvasBackground);
  const subscribeSelection = useCallback(
    (onChange: () => void) => engine?.on("selection", onChange) ?? (() => {}),
    [engine],
  );
  const getHasSelection = useCallback(
    () => (engine?.selectedElements().length ?? 0) > 0,
    [engine],
  );
  const hasSelection = useSyncExternalStore(
    subscribeSelection,
    getHasSelection,
    () => false,
  );
  const getSelectedMermaidId = useCallback(
    () =>
      engine
        ?.selectedElements()
        .find(
          (element) =>
            element.type === "svg" && element.mermaidSource !== undefined,
        )?.id ?? "",
    [engine],
  );
  const selectedMermaidId = useSyncExternalStore(
    subscribeSelection,
    getSelectedMermaidId,
    () => "",
  );
  const selectedMermaid = engine?.getElements().find(
    (element) => element.id === selectedMermaidId && element.type === "svg",
  );

  const textSelected = useTextSelected(engine);
  const selectedType = useSelectedElementType(engine);
  const panelTool = styleTool(tool, selectedType);
  // Selected text gets its own font panel; other selections keep the toolbar.
  const textSelection = tool === "select" && textSelected;

  // Text has no fill or stroke width: show only what styles the glyphs.
  const textMode = panelTool === "text" || panelTool === "note" || textSelection;
  const showText = textMode || panelTool === "note";
  const showFill = showsFill(panelTool, textMode);
  const showStrokeWidth = !textMode;
  const showStrokeStyle = !textMode && !HIDE_STROKE_STYLE.has(panelTool);
  const showSloppiness = !textMode && !HIDE_SLOP.has(panelTool);
  const showEdges = !textMode && !HIDE_EDGES.has(panelTool);
  const showArrowType = panelTool === "arrow";
  const slop = Math.min(2, Math.max(0, Math.round(style.roughness)));
  const roundness: Roundness = style.roundness ?? "round";
  const arrowType: ArrowType = style.arrowType ?? "elbow";

  function update(partial: Partial<DrawStyle>) {
    setStyle(partial);
    // Bucket fill only paints on canvas click — never push color into the selection.
    if (tool === "fill") return;
    engine?.applyStyleToSelected(partial);
  }

  function applyFill(backgroundColor: string) {
    update({
      backgroundColor,
      fillStyle:
        backgroundColor === "transparent"
          ? "none"
          : style.fillStyle === "hachure" || style.fillStyle === "cross-hatch"
            ? style.fillStyle
            : "solid",
    });
  }

  function applyFontFamily(fontFamily: FontFamily) {
    // Measure with the real font, not the fallback it replaces.
    void loadCanvasFont(fontFamily).then(() => update({ fontFamily }));
  }

  function applyFontSize(fontSize: number) {
    if (!Number.isFinite(fontSize)) return;
    update({ fontSize: clampFontSize(fontSize) });
  }

  if (hidesStyleControls(panelTool, selectedType !== null)) {
    if (
      !selectedMermaid ||
      selectedMermaid.type !== "svg" ||
      selectedMermaid.mermaidSource === undefined ||
      !onEditMermaid
    ) {
      return null;
    }

    return (
      <div className="properties-panel pointer-events-auto">
        <Button
          size="1"
          variant="soft"
          disabled={disabled}
          onClick={() => {
            const current = engine?.getElements().find(
              (element) =>
                element.id === selectedMermaid.id && element.type === "svg",
            );
            if (current?.type === "svg" && current.mermaidSource !== undefined) {
              onEditMermaid(
                current.id,
                current.mermaidSource,
                current.mermaidTheme ?? "default",
              );
            }
          }}
        >
          <FileCode2 aria-hidden />
          Edit Mermaid source
        </Button>
      </div>
    );
  }

  return (
    <Card
      size="1"
      className="properties-panel pointer-events-auto"
      data-group={group ?? undefined}
      role="group"
      aria-label="Shape properties"
      style={{
        maxWidth: "100%",
        maxHeight: "100%",
        minHeight: 0,
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
      }}
    >
      <div className="properties-panel-scroll overscroll-contain">
        <Flex direction="column" className="properties-panel-body">
          {selectedMermaid?.type === "svg" &&
          selectedMermaid.mermaidSource !== undefined &&
          onEditMermaid ? (
            <Button
              size="1"
              variant="soft"
              disabled={disabled}
              onClick={() => {
                const current = engine?.getElements().find(
                  (element) =>
                    element.id === selectedMermaid.id && element.type === "svg",
                );
                if (
                  current?.type === "svg" &&
                  current.mermaidSource !== undefined
                ) {
                  onEditMermaid(
                    current.id,
                    current.mermaidSource,
                    current.mermaidTheme ?? "default",
                  );
                }
              }}
            >
              <FileCode2 aria-hidden />
              Edit Mermaid source
            </Button>
          ) : null}
          <Section label="Stroke" group="stroke">
            <Swatches
              colors={STROKES}
              value={style.strokeColor}
              disabled={disabled}
              picker
              pickerLabel="Custom stroke color"
              role="elementStroke"
              // Black ink draws light on dark paper; show it as it draws.
              shown={(color) => inkOnPaper(color, paper)}
              onPick={(strokeColor) => update({ strokeColor })}
            />
            {group === "stroke" ? (
              <div className="properties-panel-inline-picker">
                <ColorPickerBody
                  value={style.strokeColor}
                  disabled={disabled}
                  label="Stroke color"
                  role="elementStroke"
                  keys
                  shown={(color) => inkOnPaper(color, paper)}
                  onPick={(strokeColor) => update({ strokeColor })}
                />
              </div>
            ) : null}
          </Section>

          {showFill && (
            <Section label="Background" group="background">
              <Swatches
                colors={FILLS}
                value={style.backgroundColor}
                disabled={disabled}
                picker
                pickerLabel="Custom fill color"
                role="elementBackground"
                onPick={(backgroundColor) => applyFill(backgroundColor)}
              />
              {group === "background" ? (
                <div className="properties-panel-inline-picker">
                  <ColorPickerBody
                    value={style.backgroundColor}
                    disabled={disabled}
                    label="Background color"
                    role="elementBackground"
                    keys
                    allowTransparent
                    shown={(color) => inkOnPaper(color, paper)}
                    onPick={(backgroundColor) => applyFill(backgroundColor)}
                  />
                </div>
              ) : null}
            </Section>
          )}

          {showFill && (
            <Section label="Fill">
              <OptionRow>
                {FILL_STYLES.map((item) => (
                  <OptionButton
                    key={item.id}
                    active={
                      style.backgroundColor !== "transparent" &&
                      style.fillStyle === item.id
                    }
                    disabled={disabled}
                    ariaLabel={item.label}
                    onClick={() =>
                      update({
                        fillStyle: item.id,
                        backgroundColor:
                          style.backgroundColor === "transparent"
                            ? "#c9f5f2"
                            : style.backgroundColor,
                      })
                    }
                  >
                    <FillStyleIcon kind={item.id} />
                  </OptionButton>
                ))}
              </OptionRow>
            </Section>
          )}

          {showStrokeWidth && (
            <Section label="Stroke width">
              <OptionRow>
                {WIDTHS.map((w) => (
                  <OptionButton
                    key={w}
                    active={style.strokeWidth === w}
                    disabled={disabled}
                    ariaLabel={`Stroke ${w}`}
                    onClick={() => update({ strokeWidth: w })}
                  >
                    <span
                      className="properties-panel-stroke-width"
                      style={{ height: w }}
                    />
                  </OptionButton>
                ))}
              </OptionRow>
            </Section>
          )}

          {showStrokeStyle && (
            <Section label="Stroke style">
              <OptionRow>
                {STROKE_STYLES.map((item) => (
                  <OptionButton
                    key={item.id}
                    active={style.strokeStyle === item.id}
                    disabled={disabled}
                    ariaLabel={item.label}
                    onClick={() => update({ strokeStyle: item.id })}
                  >
                    <StrokeStyleIcon kind={item.id} />
                  </OptionButton>
                ))}
              </OptionRow>
            </Section>
          )}

          {showSloppiness && (
            <Section label="Sloppiness">
              <OptionRow>
                {SLOP_LEVELS.map((item) => (
                  <OptionButton
                    key={item.value}
                    active={slop === item.value}
                    disabled={disabled}
                    ariaLabel={item.label}
                    title={item.label}
                    onClick={() => update({ roughness: item.value })}
                  >
                    <SlopIcon level={item.value} />
                  </OptionButton>
                ))}
              </OptionRow>
            </Section>
          )}

          {showArrowType && (
            <Section label="Arrow type">
              <OptionRow>
                <OptionButton
                  active={arrowType === "sharp"}
                  disabled={disabled}
                  ariaLabel="Sharp arrow"
                  title="Sharp"
                  onClick={() => update({ arrowType: "sharp" })}
                >
                  <ArrowTypeIcon kind="sharp" />
                </OptionButton>
                <OptionButton
                  active={arrowType === "round"}
                  disabled={disabled}
                  ariaLabel="Round arrow"
                  title="Round"
                  onClick={() => update({ arrowType: "round" })}
                >
                  <ArrowTypeIcon kind="round" />
                </OptionButton>
                <OptionButton
                  active={arrowType === "elbow"}
                  disabled={disabled}
                  ariaLabel="Elbow arrow"
                  title="Elbow"
                  onClick={() => update({ arrowType: "elbow" })}
                >
                  <ArrowTypeIcon kind="elbow" />
                </OptionButton>
              </OptionRow>
            </Section>
          )}

          {showEdges && (
            <Section label={showArrowType ? "Corners" : "Edges"}>
              <OptionRow>
                <OptionButton
                  active={roundness === "sharp"}
                  disabled={disabled}
                  ariaLabel="Sharp corners"
                  onClick={() => update({ roundness: "sharp" })}
                >
                  <EdgeIcon kind="sharp" elbow={showArrowType} />
                </OptionButton>
                <OptionButton
                  active={roundness !== "sharp"}
                  disabled={disabled}
                  ariaLabel="Round corners"
                  onClick={() => update({ roundness: "round" })}
                >
                  <EdgeIcon kind="round" elbow={showArrowType} />
                </OptionButton>
              </OptionRow>
            </Section>
          )}

          {showText && (
            <>
              <Section label="Font family">
                <FontFamilyPicker
                  value={style.fontFamily}
                  disabled={disabled}
                  sceneFamilies={() =>
                    engine
                      ?.getElements()
                      .filter(isEditableText)
                      .map((element) => element.fontFamily) ?? []
                  }
                  onPick={applyFontFamily}
                />
              </Section>
              <Section label="Font size">
                <OptionRow>
                  {FONT_SIZES.map((size) => (
                    <OptionButton
                      key={size.id}
                      active={style.fontSize === size.value}
                      disabled={disabled}
                      ariaLabel={`${size.id} (${size.value}px)`}
                      title={`${size.value}px`}
                      onClick={() => applyFontSize(size.value)}
                    >
                      {size.id}
                    </OptionButton>
                  ))}
                </OptionRow>
                <FontSizeInput
                  value={style.fontSize}
                  disabled={disabled}
                  onChange={applyFontSize}
                />
              </Section>
              {!textMode && (
                <Section label="Style">
                  <OptionRow>
                    <OptionButton
                      active={style.fontWeight === "bold"}
                      disabled={disabled}
                      ariaLabel="Bold"
                      title="Bold (⌘B)"
                      onClick={() =>
                        update({
                          fontWeight:
                            style.fontWeight === "bold" ? "normal" : "bold",
                        })
                      }
                    >
                      <span className="font-bold">B</span>
                    </OptionButton>
                    <OptionButton
                      active={style.fontStyle === "italic"}
                      disabled={disabled}
                      ariaLabel="Italic"
                      title="Italic (⌘I)"
                      onClick={() =>
                        update({
                          fontStyle:
                            style.fontStyle === "italic" ? "normal" : "italic",
                        })
                      }
                    >
                      <span className="italic">I</span>
                    </OptionButton>
                  </OptionRow>
                </Section>
              )}
              <Section label={textMode ? "Text align" : "Align"}>
                <OptionRow>
                  {(
                    [
                      ["left", AlignLeft],
                      ["center", AlignCenter],
                      ["right", AlignRight],
                    ] as const
                  ).map(([id, Icon]) => (
                    <OptionButton
                      key={id}
                      active={style.textAlign === id}
                      disabled={disabled}
                      ariaLabel={id}
                      onClick={() => update({ textAlign: id as TextAlign })}
                    >
                      <Icon className="h-4 w-4" />
                    </OptionButton>
                  ))}
                </OptionRow>
                {!textMode && (
                  <OptionRow>
                    {(
                      [
                        ["top", AlignVerticalJustifyStart],
                        ["middle", AlignVerticalJustifyCenter],
                        ["bottom", AlignVerticalJustifyEnd],
                      ] as const
                    ).map(([id, Icon]) => (
                      <OptionButton
                        key={id}
                        active={(style.verticalAlign ?? "middle") === id}
                        disabled={disabled}
                        ariaLabel={`Vertical ${id}`}
                        onClick={() =>
                          update({ verticalAlign: id as VerticalAlign })
                        }
                      >
                        <Icon className="h-4 w-4" />
                      </OptionButton>
                    ))}
                  </OptionRow>
                )}
              </Section>
            </>
          )}

          <Section
            label="Opacity"
            value={`${Math.round(style.opacity * 100)}%`}
          >
            <div className="properties-panel-opacity">
              <Slider
                className="properties-panel-opacity-slider"
                min={0}
                max={1}
                step={0.05}
                disabled={disabled}
                value={[style.opacity]}
                onValueChange={(value) =>
                  update({ opacity: value[0] ?? style.opacity })
                }
              />
            </div>
          </Section>

          <Section label="Layers">
            <OptionRow>
              <OptionButton
                disabled={disabled}
                ariaLabel="Send to back"
                onClick={() => engine?.nudgeSelected("back")}
              >
                <SendToBackIcon />
              </OptionButton>
              <OptionButton
                disabled={disabled}
                ariaLabel="Send backward"
                onClick={() => engine?.nudgeSelected("backward")}
              >
                <ArrowDown className="h-4 w-4" />
              </OptionButton>
              <OptionButton
                disabled={disabled}
                ariaLabel="Bring forward"
                onClick={() => engine?.nudgeSelected("forward")}
              >
                <ArrowUp className="h-4 w-4" />
              </OptionButton>
              <OptionButton
                disabled={disabled}
                ariaLabel="Bring to front"
                onClick={() => engine?.nudgeSelected("front")}
              >
                <BringToFrontIcon />
              </OptionButton>
            </OptionRow>
          </Section>

          {hasSelection ? (
            <Section label="Actions">
              <OptionRow>
              <OptionButton
                disabled={disabled}
                ariaLabel="Duplicate selected"
                title="Duplicate"
                onClick={() => engine?.duplicateSelected()}
              >
                <Copy className="h-4 w-4" />
              </OptionButton>
              <OptionButton
                disabled={disabled}
                ariaLabel={
                  engine?.selectionIsLocked() ? "Unlock selected" : "Lock selected"
                }
                title={engine?.selectionIsLocked() ? "Unlock" : "Lock"}
                onClick={() => engine?.toggleLockSelected()}
              >
                {engine?.selectionIsLocked() ? (
                  <UnlockKeyhole className="h-4 w-4" />
                ) : (
                  <LockKeyhole className="h-4 w-4" />
                )}
              </OptionButton>
              <LinkButton engine={engine} disabled={disabled} />
              <OptionButton
                disabled={disabled}
                ariaLabel="Delete selected"
                title="Delete"
                onClick={() => engine?.deleteSelected()}
              >
                <Trash2 className="h-4 w-4" />
              </OptionButton>
              </OptionRow>
            </Section>
          ) : null}
        </Flex>
      </div>
    </Card>
  );
}

function FontFamilyPicker({
  value,
  disabled,
  sceneFamilies,
  onPick,
}: {
  value: FontFamily;
  disabled?: boolean;
  sceneFamilies: () => FontFamily[];
  onPick: (family: FontFamily) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [inScene, setInScene] = useState<Set<FontFamily>>(new Set());
  const listRef = useRef<HTMLDivElement>(null);
  const current = FONT_FAMILY_OPTIONS.find((family) => family.id === value);
  const moreActive = !QUICK_FONT_FAMILIES.includes(value);
  const MoreIcon = moreActive && current ? current.icon : ALargeSmall;

  const needle = query.trim().toLowerCase();
  const matches = FONT_FAMILY_OPTIONS.filter((family) =>
    family.label.toLowerCase().includes(needle),
  );
  const groups = [
    {
      label: "In this scene",
      fonts: matches.filter((family) => inScene.has(family.id)),
    },
    {
      label: "Available fonts",
      fonts: matches.filter((family) => !inScene.has(family.id)),
    },
  ].filter((group) => group.fonts.length > 0);

  function pick(family: FontFamily) {
    onPick(family);
    setOpen(false);
  }

  function onListKeyDown(event: { key: string; preventDefault(): void }) {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    const items = Array.from(
      listRef.current?.querySelectorAll<HTMLButtonElement>(
        ".properties-panel-font-item",
      ) ?? [],
    );
    if (items.length === 0) return;
    event.preventDefault();
    const index = items.indexOf(document.activeElement as HTMLButtonElement);
    const step = event.key === "ArrowDown" ? 1 : -1;
    const next =
      index === -1
        ? step === 1
          ? 0
          : items.length - 1
        : (index + step + items.length) % items.length;
    items[next]?.focus();
  }

  return (
    <OptionRow>
      {QUICK_FONT_FAMILIES.map((id) => {
        const family = FONT_FAMILY_OPTIONS.find((option) => option.id === id)!;
        const Icon = family.icon;
        return (
          <OptionButton
            key={id}
            active={value === id}
            disabled={disabled}
            ariaLabel={family.label}
            title={family.label}
            onClick={() => onPick(id)}
          >
            <Icon className="h-4 w-4" />
          </OptionButton>
        );
      })}
      <span className="properties-panel-divider" aria-hidden="true" />
      <Popover.Root
        open={open}
        onOpenChange={(next) => {
          if (next) {
            setQuery("");
            setInScene(new Set(sceneFamilies()));
          }
          setOpen(next);
        }}
      >
        <Popover.Trigger>
          <button
            type="button"
            disabled={disabled}
            aria-pressed={moreActive}
            aria-label={
              moreActive && current
                ? `More fonts (${current.label})`
                : "More fonts"
            }
            title={moreActive && current ? current.label : "More fonts"}
            className="properties-panel-option"
          >
            <MoreIcon className="h-4 w-4" />
          </button>
        </Popover.Trigger>
        <Popover.Content
          className="properties-panel-font-popover"
          side="right"
          align="start"
          sideOffset={12}
          collisionPadding={12}
        >
          <label className="properties-panel-font-search">
            <Search className="h-4 w-4" aria-hidden="true" />
            <input
              type="text"
              autoFocus
              value={query}
              placeholder="Quick search"
              aria-label="Search fonts"
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && matches[0]) {
                  event.preventDefault();
                  pick(matches[0].id);
                } else if (event.key === "ArrowDown") {
                  onListKeyDown(event);
                }
              }}
            />
          </label>
          <div
            ref={listRef}
            className="properties-panel-font-list"
            onKeyDown={onListKeyDown}
          >
            {groups.length === 0 ? (
              <p className="properties-panel-font-empty">No fonts match</p>
            ) : (
              groups.map((group) => (
                <div
                  key={group.label}
                  role="group"
                  aria-label={group.label}
                  className="properties-panel-font-group"
                >
                  <h4>{group.label}</h4>
                  {group.fonts.map((family) => {
                    const Icon = family.icon;
                    return (
                      <button
                        key={family.id}
                        type="button"
                        aria-pressed={value === family.id}
                        className="properties-panel-font-item"
                        onClick={() => pick(family.id)}
                      >
                        <Icon className="h-4 w-4" aria-hidden="true" />
                        <span style={{ fontFamily: FONT_STACK[family.id] }}>
                          {family.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ))
            )}
          </div>
        </Popover.Content>
      </Popover.Root>
    </OptionRow>
  );
}

function FontSizeInput({
  value,
  disabled,
  onChange,
}: {
  value: number;
  disabled?: boolean;
  onChange: (size: number) => void;
}) {
  const [draft, setDraft] = useState(String(value));
  useEffect(() => setDraft(String(value)), [value]);

  function commit() {
    const next = Number.parseFloat(draft);
    if (Number.isFinite(next)) {
      onChange(next);
      setDraft(String(clampFontSize(next)));
    } else {
      setDraft(String(value));
    }
  }

  return (
    <div className="properties-panel-size">
      <button
        type="button"
        className="properties-panel-option"
        disabled={disabled || value <= MIN_FONT_SIZE}
        aria-label="Decrease font size"
        title="Decrease font size"
        onClick={() => onChange(value - 1)}
      >
        <Minus className="h-3.5 w-3.5" />
      </button>
      <label className="properties-panel-size-field">
        <input
          type="number"
          inputMode="numeric"
          min={MIN_FONT_SIZE}
          max={MAX_FONT_SIZE}
          step={1}
          value={draft}
          disabled={disabled}
          aria-label="Font size in pixels"
          onFocus={(event) => event.currentTarget.select()}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              commit();
            } else if (event.key === "Escape") {
              setDraft(String(value));
              event.currentTarget.blur();
            }
          }}
        />
        <span aria-hidden="true">px</span>
      </label>
      <button
        type="button"
        className="properties-panel-option"
        disabled={disabled || value >= MAX_FONT_SIZE}
        aria-label="Increase font size"
        title="Increase font size"
        onClick={() => onChange(value + 1)}
      >
        <Plus className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

function Section({
  label,
  value,
  group = "more",
  children,
}: {
  label: string;
  /** Shown beside the label, such as a slider's current value. */
  value?: ReactNode;
  group?: StyleGroup;
  children: ReactNode;
}) {
  return (
    <section className="properties-panel-section" data-group={group}>
      <div className="properties-panel-section-head">
        <h3 className="properties-panel-section-label">{label}</h3>
        {value !== undefined ? (
          <span className="properties-panel-section-value">{value}</span>
        ) : null}
      </div>
      <div className="properties-panel-section-content">{children}</div>
    </section>
  );
}

function OptionRow({ children }: { children: ReactNode }) {
  return <div className="properties-panel-options">{children}</div>;
}

/** Add or edit the link of the selected element (or entity), like ⌘K. */
function LinkButton({
  engine,
  disabled,
}: {
  engine: CanvasEngine | null | undefined;
  disabled?: boolean;
}) {
  // Re-read when the selection or the elements change, so the button
  // shows a link as soon as one is added.
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!engine) return;
    const bump = () => setTick((n) => n + 1);
    const offs = (["selection", "change", "history", "remote"] as const).map(
      (event) => engine.on(event, bump),
    );
    return () => offs.forEach((off) => off());
  }, [engine]);
  const host = engine?.selectedLinkHost() ?? null;
  const hasLink = Boolean(host?.link);
  return (
    <OptionButton
      disabled={disabled || !host || host.locked}
      active={hasLink}
      ariaLabel={hasLink ? "Edit link" : "Add link"}
      title={hasLink ? "Edit link (⌘K)" : "Add link (⌘K)"}
      onClick={() => {
        if (!host) return;
        useLinkStore
          .getState()
          .openEditor(host.id, host.link?.startsWith("#") ? "element" : "web");
      }}
    >
      <LinkIcon className="h-4 w-4" />
    </OptionButton>
  );
}

function OptionButton({
  active,
  disabled,
  ariaLabel,
  title,
  onClick,
  style,
  children,
}: {
  active?: boolean;
  disabled?: boolean;
  ariaLabel: string;
  title?: string;
  onClick: () => void;
  style?: CSSProperties;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      aria-label={ariaLabel}
      aria-pressed={active}
      title={title}
      onClick={onClick}
      className="properties-panel-option"
      style={style}
    >
      {children}
    </button>
  );
}

function ArrowTypeIcon({ kind }: { kind: ArrowType }) {
  const path =
    kind === "sharp"
      ? "M3 12 L8 4 L13 12"
      : kind === "round"
        ? "M3 12 Q8 3 13 12"
        : "M3 4 H8 Q10 4 10 6 V12 H13";
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
      <path
        d={path}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin={kind === "sharp" ? "miter" : "round"}
      />
    </svg>
  );
}

function EdgeIcon({ kind, elbow }: { kind: Roundness; elbow?: boolean }) {
  if (elbow) {
    const d =
      kind === "sharp" ? "M3 4 H9 V12 H13" : "M3 4 H8 Q10 4 10 6 V12 H13";
    return (
      <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
        <path
          d={d}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
      <rect
        x="2.5"
        y="2.5"
        width="11"
        height="11"
        rx={kind === "round" ? 3 : 0}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeDasharray="2.2 1.6"
      />
    </svg>
  );
}

function StrokeStyleIcon({ kind }: { kind: "solid" | "dashed" | "dotted" }) {
  return (
    <span
      aria-hidden
      className="properties-panel-stroke-style"
      data-kind={kind}
    />
  );
}

function FillStyleIcon({
  kind,
}: {
  kind: "solid" | "hachure" | "cross-hatch";
}) {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
      <rect
        x="1"
        y="1"
        width="12"
        height="12"
        rx="3"
        fill={kind === "solid" ? "currentColor" : "none"}
        stroke="currentColor"
        strokeWidth="1.5"
      />
      {kind !== "solid" && (
        <path
          d={
            kind === "hachure"
              ? "M2 11.5 11.5 2 M2 7 7 2 M6.5 12 12 6.5"
              : "M2 11.5 11.5 2 M2 7 7 2 M6.5 12 12 6.5 M2 2.5 11.5 12 M2 6.5 7.5 12 M6.5 2 12 7.5"
          }
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      )}
    </svg>
  );
}

function SlopIcon({ level }: { level: 0 | 1 | 2 }) {
  const d =
    level === 0
      ? "M1 8 C4 7.4 5 8.4 7.5 8 S11 7.6 15 8"
      : level === 1
        ? "M1 8 C3.5 3 5 12.5 8 7.5 S12 3 15 8"
        : "M1 5 C3 2 3 12 6 8 S8 3 9 7 S12 12 13 6 S15 3 15 9";
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden>
      <path
        d={d}
        fill="none"
        stroke="currentColor"
        strokeWidth={level === 1 ? 2.2 : 1.5}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function SendToBackIcon() {
  return (
    <svg
      className="properties-panel-layer-icon"
      width="16"
      height="16"
      viewBox="0 0 16 16"
      aria-hidden
    >
      <path
        d="M8 2v8m-3-3 3 3 3-3M3 13h10"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function BringToFrontIcon() {
  return (
    <svg
      className="properties-panel-layer-icon"
      width="16"
      height="16"
      viewBox="0 0 16 16"
      aria-hidden
    >
      <path
        d="M3 3h10M8 14V6m-3 3 3-3 3 3"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function Swatches({
  colors,
  value,
  disabled,
  picker,
  pickerLabel,
  role,
  shown = (color) => color,
  onPick,
}: {
  colors: readonly string[];
  value: string;
  disabled?: boolean;
  picker?: boolean;
  pickerLabel?: string;
  /** Which Open Color grid the custom picker offers. */
  role: Exclude<PaletteRole, "canvasBackground">;
  /** The colour a swatch is painted in, when the canvas draws it differently. */
  shown?: (color: string) => string;
  onPick: (color: string) => void;
}) {
  return (
    <div className="properties-panel-color-row">
      <div className="properties-panel-swatches">
        {colors.map((color) => (
          <button
            key={color}
            type="button"
            disabled={disabled}
            onClick={() => onPick(color)}
            className="properties-panel-swatch"
            data-transparent={isTransparent(color) || undefined}
            style={
              isTransparent(color) ? undefined : { background: shown(color) }
            }
            aria-label={color}
            aria-pressed={colorsMatch(value, color)}
            title={color}
          />
        ))}
      </div>
      {picker ? (
        <>
          <span className="properties-panel-color-divider" aria-hidden="true" />
          <ColorPickerPopover
            value={value}
            disabled={disabled}
            label={pickerLabel ?? "Custom color"}
            role={role}
            shown={shown}
            onPick={onPick}
          />
        </>
      ) : null}
    </div>
  );
}

function ColorPickerPopover({
  value,
  disabled,
  label,
  role,
  shown = (color) => color,
  onPick,
}: {
  value: string;
  disabled?: boolean;
  label: string;
  role: Exclude<PaletteRole, "canvasBackground">;
  shown?: (color: string) => string;
  onPick: (color: string) => void;
}) {
  const [open, setOpen] = useState(false);

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger>
        <button
          type="button"
          disabled={disabled}
          className="properties-panel-current-color"
          data-transparent={isTransparent(value) || undefined}
          style={isTransparent(value) ? undefined : { background: shown(value) }}
          aria-label={`${label}: ${value}`}
          title={`${label}: ${value}`}
        ></button>
      </Popover.Trigger>
      <Popover.Content
        className="properties-panel-color-popover"
        side="right"
        align="start"
        sideOffset={10}
        collisionPadding={12}
      >
        <ColorPickerBody
          value={value}
          disabled={disabled}
          label={label}
          role={role}
          keys={open}
          allowTransparent={role === "elementBackground"}
          shown={shown}
          onPick={onPick}
        />
      </Popover.Content>
    </Popover.Root>
  );
}

const SPECTRUM_KEYS = [
  "q",
  "w",
  "e",
  "r",
  "t",
  "a",
  "s",
  "d",
  "f",
  "g",
  "z",
  "x",
  "c",
  "v",
  "b",
];

/**
 * Open Color swatches, shades and hex entry: in a popover beside the
 * swatches, or on its own where a phone opens the stroke or background
 * colour directly.
 */
function ColorPickerBody({
  value,
  disabled,
  label,
  role,
  keys,
  allowTransparent,
  shown = (color) => color,
  onPick,
}: {
  value: string;
  disabled?: boolean;
  label: string;
  role: Exclude<PaletteRole, "canvasBackground">;
  /** Whether the letter keys pick colours from the grid. */
  keys: boolean;
  /** Offer "none" as well, for backgrounds. */
  allowTransparent?: boolean;
  /** The colour a swatch is painted in, when the canvas draws it differently. */
  shown?: (color: string) => string;
  onPick: (color: string) => void;
}) {
  const hexInputRef = useRef<HTMLInputElement>(null);
  const colors = PICKER_COLORS[role];
  // The current colour's Open Color hue; a colour saved before Open Color
  // gets the hue it's nearest. Far-off custom colours get generated steps.
  const shades = openColorShadesOf(value) ?? shadesOf(pickerHex(value));
  const themed = shown("#000000") !== "#000000";

  useEffect(() => {
    if (!keys) return;
    function onKeyDown(event: KeyboardEvent) {
      if (
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        event.target instanceof HTMLInputElement ||
        event.target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      const color = colors[SPECTRUM_KEYS.indexOf(event.key.toLowerCase())];
      if (!color) return;
      event.preventDefault();
      onPick(color);
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onPick, keys, colors]);

  useEffect(() => {
    const input = hexInputRef.current;
    if (input && document.activeElement !== input) {
      input.value = pickerHex(value).slice(1).toUpperCase();
    }
  }, [value]);

  function updateHex(next: string) {
    const normalized = normalizeHex(next.startsWith("#") ? next : `#${next}`);
    if (normalized) onPick(normalized);
  }

  return (
    <>
      <div className="properties-panel-color-section-heading">
        <span>Colors</span>
        {allowTransparent ? (
          <button
            type="button"
            disabled={disabled}
            className="properties-panel-no-color"
            aria-pressed={isTransparent(value)}
            onClick={() => onPick("transparent")}
          >
            <span className="properties-panel-no-color-swatch" aria-hidden />
            None
          </button>
        ) : (
          <span className="properties-panel-key-hint">
            Press a key to select
          </span>
        )}
      </div>
      <div className="properties-panel-spectrum-grid">
        {colors.map((color, index) => (
          <button
            key={color}
            type="button"
            disabled={disabled}
            className="properties-panel-spectrum-swatch"
            data-light={prefersDarkText(shown(color)) || undefined}
            style={{ background: shown(color) }}
            aria-label={`Color ${color}`}
            aria-pressed={colorsMatch(value, color)}
            title={`${color} · ${SPECTRUM_KEYS[index]}`}
            onClick={() => onPick(color)}
          >
            {colorsMatch(value, color) ? (
              <Check aria-hidden />
            ) : (
              <span>{SPECTRUM_KEYS[index]}</span>
            )}
          </button>
        ))}
      </div>

      <div className="properties-panel-color-section-heading properties-panel-shades-heading">
        <span>Shades</span>
        <span>{shades.length} tonal steps</span>
      </div>
      <div className="properties-panel-shade-grid">
        {shades.map((color, index) => (
          <button
            key={color}
            type="button"
            disabled={disabled}
            className="properties-panel-shade"
            style={{ background: shown(color) }}
            aria-label={`Shade ${index + 1}: ${color}`}
            aria-pressed={colorsMatch(value, color)}
            title={color}
            onClick={() => onPick(color)}
          >
            {colorsMatch(value, color) ? <Check aria-hidden /> : null}
          </button>
        ))}
      </div>

      <label className="properties-panel-hex-label">
        Hex code
        <div className="properties-panel-hex-field">
          <span>#</span>
          <input
            ref={hexInputRef}
            defaultValue={pickerHex(value).slice(1).toUpperCase()}
            maxLength={6}
            spellCheck={false}
            disabled={disabled}
            onChange={(event) => updateHex(event.target.value)}
            onBlur={(event) => {
              event.currentTarget.value = pickerHex(value)
                .slice(1)
                .toUpperCase();
            }}
            aria-label={`${label} hex code`}
          />
          <span
            className="properties-panel-hex-preview"
            style={{ background: pickerHex(value) }}
            aria-hidden
          />
        </div>
      </label>
      <p className="properties-panel-color-tip">
        {themed
          ? "Colors are shown as they draw on dark paper; boards keep the light one."
          : "Pick a swatch, shade, or enter a six-digit hex color."}
      </p>
    </>
  );
}

