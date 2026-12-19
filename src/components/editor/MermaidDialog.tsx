import { useEffect, useMemo, useRef, useState } from "react";
import { Button, Dialog, Flex, Text, TextArea } from "@radix-ui/themes";
import { gooeyToast as toast } from "goey-toast";
import "./MermaidDialog.css";
import type { CanvasEngine } from "../../features/canvas/engine/CanvasEngine";
import {
  MermaidRenderError,
  renderMermaid,
  type MermaidRenderResult,
  type MermaidTheme,
} from "../../features/mermaid/renderMermaid";
import { createMermaidSvgElement } from "../../features/mermaid/svgElement";
import {
  SvgConversionError,
  svgToCanvasElements,
} from "../../features/mermaid/svgToCanvasElements";
import { MERMAID_SOURCE_MAX, SVG_ELEMENT_MAX } from "../../types/element";
import { ChoiceSelect } from "../ChoiceSelect";
import { BoardUiLayer } from "../boardui/portal";

const THEMES: MermaidTheme[] = [
  "default",
  "neutral",
  "dark",
  "forest",
  "base",
];

export function MermaidDialog({
  open,
  engine,
  onOpenChange,
  initialSource,
  initialTheme,
  editingElementId,
}: {
  open: boolean;
  engine: CanvasEngine | null;
  onOpenChange: (open: boolean) => void;
  initialSource?: string;
  initialTheme?: MermaidTheme;
  editingElementId?: string | null;
}) {
  const [source, setSource] = useState(initialSource ?? "");
  const [theme, setTheme] = useState<MermaidTheme>(initialTheme ?? "default");
  const [mode, setMode] = useState<"faithful" | "editable">("faithful");
  const [preview, setPreview] = useState<MermaidRenderResult | null>(null);
  const [error, setError] = useState<MermaidRenderError | null>(null);
  const [rendering, setRendering] = useState(false);
  const lineNumbersRef = useRef<HTMLPreElement>(null);

  useEffect(() => {
    if (!open) return;
    setSource(initialSource ?? "");
    setTheme(initialTheme ?? "default");
    setMode("faithful");
    setPreview(null);
    setError(null);
  }, [open, initialSource, initialTheme]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setRendering(true);
    setError(null);
    const timer = window.setTimeout(() => {
      void renderMermaid(source, { theme })
        .then((result) => {
          if (cancelled) return;
          setPreview(result);
          const importError = svgTooLarge(result.svg.length);
          if (importError) {
            setError(new MermaidRenderError(importError));
          }
        })
        .catch((caught: unknown) => {
          if (cancelled) return;
          setPreview(null);
          setError(
            caught instanceof MermaidRenderError
              ? caught
              : new MermaidRenderError("Could not render this Mermaid diagram."),
          );
        })
        .finally(() => {
          if (!cancelled) setRendering(false);
        });
    }, 300);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, source, theme]);

  const lineNumbers = useMemo(
    () => Array.from({ length: Math.max(12, source.split("\n").length) }, (_, i) => i + 1),
    [source],
  );

  async function convert() {
    if (!engine) return;
    try {
      const result = await renderMermaid(source, { theme });
      const importError = svgTooLarge(result.svg.length);
      if (importError) {
        throw new MermaidRenderError(importError);
      }
      if (editingElementId) {
        const element = engine.getElements().find((item) => item.id === editingElementId);
        if (element?.type !== "svg") {
          throw new Error("The selected Mermaid diagram is no longer available.");
        }
        if (!engine.updateMermaidSvg(element.id, result.svg, source, theme)) {
          throw new Error("Could not update this Mermaid diagram.");
        }
      } else if (mode === "editable") {
        try {
          const elements = svgToCanvasElements(result.svg);
          engine.insertElements(elements, "Mermaid");
        } catch (caught) {
          const element = createMermaidSvgElement(result.svg, source, theme);
          engine.insertElements([element], "Mermaid");
          const reason =
            caught instanceof SvgConversionError
              ? caught.message
              : "The SVG geometry could not be converted safely.";
          toast.success(
            `This diagram was inserted as a vector image. ${reason}`,
          );
          onOpenChange(false);
          return;
        }
      } else {
        const element = createMermaidSvgElement(result.svg, source, theme);
        engine.insertElements([element], "Mermaid");
      }

      toast.success(
        editingElementId
          ? "Mermaid diagram updated"
          : mode === "editable"
            ? "Diagram converted to editable shapes"
            : "Diagram added as a vector image",
      );
      onOpenChange(false);
    } catch (caught) {
      setError(
        caught instanceof MermaidRenderError
          ? caught
          : new MermaidRenderError(
              caught instanceof Error
                ? caught.message
                : "Could not import this Mermaid diagram.",
            ),
      );
    }
  }

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          setError(null);
        }
        onOpenChange(next);
      }}
    >
      <Dialog.Content
        className="mermaid-dialog-content"
        maxWidth="72rem"
        style={{
          maxHeight: "calc(100dvh - 2rem)",
          overflowY: "auto",
        }}
      >
        <BoardUiLayer>
        <Dialog.Title>
          {editingElementId ? "Edit Mermaid source" : "Mermaid to SketchFlow"}
        </Dialog.Title>
        <Dialog.Description>
          Paste Mermaid code or a fenced Mermaid block. Faithful mode keeps the
          rendered diagram as a scalable vector image; editable conversion is
          available for flowcharts and ER diagrams where supported.
        </Dialog.Description>

        <div className="mermaid-dialog-controls">
          <div className="mermaid-dialog-control">
            <Text as="span" size="1" className="mermaid-dialog-control-label">
              Import mode
            </Text>
            <ChoiceSelect
              aria-label="Import mode"
              className="mermaid-dialog-select"
              disabled={Boolean(editingElementId)}
              options={[
                { value: "faithful", label: "Faithful vector" },
                { value: "editable", label: "Editable shapes" },
              ]}
              value={mode}
              onChange={setMode}
            />
            <Text as="p" size="1" color="gray" className="mermaid-dialog-control-help">
              {editingElementId
                ? "Import mode is fixed while editing an existing diagram."
                : mode === "faithful"
                  ? "Preserves the rendered diagram as a scalable vector."
                  : "Creates editable shapes where supported; otherwise uses a vector."}
            </Text>
          </div>
          <div className="mermaid-dialog-control">
            <Text as="span" size="1" className="mermaid-dialog-control-label">
              Theme
            </Text>
            <ChoiceSelect
              aria-label="Mermaid theme"
              className="mermaid-dialog-select"
              options={THEMES.map((item) => ({
                value: item,
                label: item[0].toUpperCase() + item.slice(1),
              }))}
              value={theme}
              onChange={setTheme}
            />
            <Text as="p" size="1" color="gray" className="mermaid-dialog-control-help">
              Changes the diagram colors in the preview and imported result.
            </Text>
          </div>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)",
            gap: 16,
            marginTop: 16,
            height: "min(55vh, 440px)",
            minHeight: 0,
            overflow: "hidden",
          }}
        >
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "auto minmax(0, 1fr)",
              gridTemplateRows: "minmax(0, 1fr)",
              overflow: "hidden",
              border: "1px solid var(--gray-a6)",
              borderRadius: 8,
              minHeight: 0,
            }}
          >
            <pre
              ref={lineNumbersRef}
              aria-hidden="true"
              style={{
                margin: 0,
                padding: "10px 8px",
                minHeight: 0,
                overflow: "hidden",
                textAlign: "right",
                color: "var(--gray-9)",
                background: "var(--gray-a2)",
                font: "12px/1.5 var(--font-geist-mono), ui-monospace, monospace",
                userSelect: "none",
              }}
            >
              {lineNumbers.join("\n")}
            </pre>
            <TextArea
              className="mermaid-dialog-source"
              rows={16}
              resize="none"
              value={source}
              onChange={(event) => setSource(event.target.value)}
              onScroll={(event) => {
                if (lineNumbersRef.current) {
                  lineNumbersRef.current.scrollTop = event.currentTarget.scrollTop;
                }
              }}
              placeholder="flowchart LR&#10;  A[Start] --> B[Finish]"
              aria-label="Mermaid diagram source"
              wrap="off"
              style={{
                minHeight: 0,
                height: "100%",
                border: 0,
                borderRadius: 0,
                fontFamily: "var(--font-geist-mono), ui-monospace, monospace",
                fontSize: 12,
                lineHeight: 1.5,
                whiteSpace: "pre",
                overflow: "auto",
              }}
            />
          </div>
          <div
            className="mermaid-dialog-preview"
            aria-label="Mermaid live preview"
            style={{
              display: "grid",
              placeItems: "center",
              minWidth: 0,
              minHeight: 0,
              height: "100%",
              padding: 12,
              overflow: "auto",
              border: "1px solid var(--gray-a6)",
              borderRadius: 8,
              background: "var(--color-panel)",
            }}
          >
            {error ? (
              <Text color="red" size="2" role="alert">
                {error.line ? `Line ${error.line}: ` : ""}
                {error.message}
              </Text>
            ) : preview ? (
              <div
                style={{ width: "100%", height: "100%" }}
                dangerouslySetInnerHTML={{ __html: preview.svg }}
              />
            ) : (
              <Text color="gray" size="2">
                {rendering ? "Rendering preview…" : "Enter Mermaid code to preview it."}
              </Text>
            )}
          </div>
        </div>

        {mode === "editable" && preview ? (
          <Text as="p" size="2" color="gray" mt="2" role="status">
            Editable conversion uses rendered SVG geometry. Diagrams without
            selectable node geometry will be inserted as a vector image.
          </Text>
        ) : null}
        <Flex gap="3" mt="4" justify="end">
          <Dialog.Close>
            <Button type="button" variant="soft" color="gray">Cancel</Button>
          </Dialog.Close>
          <Button
            type="button"
            className="mermaid-insert-button"
            onClick={() => void convert()}
            disabled={!engine || !preview || rendering || Boolean(error) || source.length > MERMAID_SOURCE_MAX}
          >
            {editingElementId ? "Update diagram" : mode === "faithful" ? "Insert vector diagram" : "Convert to canvas"}
          </Button>
        </Flex>
        </BoardUiLayer>
      </Dialog.Content>
    </Dialog.Root>
  );
}

function svgTooLarge(svgLength: number): string | null {
  return svgLength > SVG_ELEMENT_MAX
    ? "This diagram is too large to place on the board. Try splitting it into smaller diagrams."
    : null;
}
