import { useEffect, useState } from "react";
import Image from "../../editor/Image";
import {
  Braces,
  CodeXml,
  Copy,
  Download,
  FileText,
  Image as ImageIcon,
  Network,
  X,
} from "lucide-react";
import { PDFDocument } from "pdf-lib";
import { gooeyToast as toast } from "goey-toast";
import { Button, Dialog } from "@radix-ui/themes";
import type { CanvasEngine } from "../../features/canvas/engine/CanvasEngine";
import { SketchFlowInlineLoader } from "../ui/SketchFlowInlineLoader";
import {
  boundsIntersect,
  getAabb,
  selectionBounds,
  type Bounds,
} from "../../features/canvas/geometry/bounds";
import { createPngBlob } from "../../features/export/png";
import { createSvg } from "../../features/export/svg";
import { boardToMermaid } from "../../features/export/mermaid";
import {
  downloadBlob,
  downloadJson,
  serializeBoard,
} from "../../features/export/json";
import type { SketchElement } from "../../types/element";
import type { PresentationConfig } from "../../types/board";
import { ChoiceSelect } from "../ChoiceSelect";
import { BoardUiLayer } from "../boardui/portal";

type ExportFormat = "png" | "svg" | "pdf" | "json" | "mermaid";
type ExportScope = "canvas" | "selected" | "frame";
type ExportBackground = "transparent" | "white";

const FORMATS: Array<{
  id: ExportFormat;
  label: string;
  hint: string;
  icon: typeof ImageIcon;
  extension: string;
}> = [
  { id: "png", label: "PNG", hint: "Image", icon: ImageIcon, extension: "png" },
  { id: "svg", label: "SVG", hint: "Vector", icon: Network, extension: "svg" },
  {
    id: "pdf",
    label: "PDF",
    hint: "Document",
    icon: FileText,
    extension: "pdf",
  },
  {
    id: "json",
    label: "JSON",
    hint: "SketchFlow file",
    icon: Braces,
    extension: "json",
  },
  {
    id: "mermaid",
    label: "Mermaid",
    hint: "Diagram as text",
    icon: CodeXml,
    extension: "md",
  },
];

const BACKGROUNDS: Array<{ id: ExportBackground; label: string }> = [
  { id: "transparent", label: "Transparent" },
  { id: "white", label: "White" },
];

function slug(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "board";
}

function isInside(inner: Bounds, outer: Bounds): boolean {
  return (
    inner.x >= outer.x &&
    inner.y >= outer.y &&
    inner.x + inner.width <= outer.x + outer.width &&
    inner.y + inner.height <= outer.y + outer.height
  );
}

export function ExportDialog({
  open,
  onOpenChange,
  boardName,
  engine,
  presentation,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  boardName: string;
  engine: CanvasEngine | null;
  presentation: PresentationConfig;
}) {
  const [format, setFormat] = useState<ExportFormat>("png");
  const [scope, setScope] = useState<ExportScope>(() =>
    engine?.selectedElements().length ? "selected" : "canvas",
  );
  const [frameId, setFrameId] = useState(
    () =>
      engine?.getElements().find((element) => element.type === "frame")?.id ??
      "",
  );
  const [scale, setScale] = useState(2);
  const [background, setBackground] = useState<ExportBackground>("transparent");
  const [includeMetadata, setIncludeMetadata] = useState(true);
  const [busy, setBusy] = useState(false);
  const [selectionRevision, setSelectionRevision] = useState(0);

  useEffect(() => {
    if (!engine || !open) return;
    return engine.on("selection", () =>
      setSelectionRevision((revision) => revision + 1),
    );
  }, [engine, open]);

  const allElements = engine?.getElements() ?? [];
  const selectedElements = engine?.selectedElements() ?? [];
  const frames = allElements.filter(
    (element): element is Extract<SketchElement, { type: "frame" }> =>
      element.type === "frame",
  );
  const selectedFrame =
    frames.find((frame) => frame.id === frameId) ?? frames[0] ?? null;
  const selectedFrameBounds: Bounds | null = selectedFrame
    ? {
        x: selectedFrame.x,
        y: selectedFrame.y,
        width: selectedFrame.width,
        height: selectedFrame.height,
      }
    : null;
  const frameElements =
    selectedFrame && selectedFrameBounds
      ? allElements.filter(
          (element) =>
            element.id !== selectedFrame.id &&
            (element.frameId === selectedFrame.id ||
              (isInside(getAabb(element), selectedFrameBounds) &&
                boundsIntersect(getAabb(element), selectedFrameBounds))),
        )
      : [];
  const exportElements =
    scope === "selected"
      ? selectedElements
      : scope === "frame"
        ? frameElements
        : allElements;
  const exportBounds =
    scope === "frame" && selectedFrameBounds
      ? selectedFrameBounds
      : selectionBounds(exportElements);
  const padding = scope === "frame" ? 0 : 48;
  const dimensions = exportBounds
    ? {
        width: Math.max(1, Math.ceil(exportBounds.width + padding * 2)),
        height: Math.max(1, Math.ceil(exportBounds.height + padding * 2)),
      }
    : { width: 800, height: 600 };
  const raster = format === "png" || format === "pdf";
  const visual = raster || format === "svg";
  const transparent = background === "transparent";
  const backgroundColor = "#ffffff";
  const outputSize = raster
    ? `${Math.ceil(dimensions.width * scale)} × ${Math.ceil(dimensions.height * scale)} px`
    : `${dimensions.width} × ${dimensions.height}`;
  const svgPreview = createSvg(exportElements, {
    bounds: exportBounds ?? undefined,
    padding,
    backgroundColor,
    transparent: visual ? transparent : false,
  });
  const previewSrc = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgPreview)}`;
  const nothingToExport = exportElements.length === 0;

  void selectionRevision;

  const currentFormat =
    FORMATS.find((item) => item.id === format) ?? FORMATS[0];
  const svgOptions = {
    bounds: exportBounds ?? undefined,
    padding,
    transparent,
    backgroundColor,
    metadata: includeMetadata
      ? JSON.stringify({ boardName, elementCount: exportElements.length })
      : undefined,
  };
  const pngOptions = {
    bounds: exportBounds ?? undefined,
    padding,
    scale,
    transparent,
    backgroundColor,
  };

  async function makePng(): Promise<Blob> {
    if (!engine) throw new Error("The board is not ready to export.");
    return createPngBlob(exportElements, engine.getImageSources(), pngOptions);
  }

  async function download() {
    if (!engine) {
      toast.error("The board is not ready to export.");
      return;
    }
    setBusy(true);
    try {
      const filename = `${slug(boardName)}.${currentFormat.extension}`;
      if (format === "png") {
        downloadBlob(filename, await makePng());
      } else if (format === "svg") {
        downloadBlob(
          filename,
          new Blob([createSvg(exportElements, svgOptions)], {
            type: "image/svg+xml",
          }),
        );
      } else if (format === "json") {
        downloadJson(
          filename,
          serializeBoard(exportElements, boardName, presentation),
        );
      } else if (format === "mermaid") {
        downloadBlob(
          filename,
          new Blob([boardToMermaid(exportElements, boardName)], {
            type: "text/markdown",
          }),
        );
      } else {
        const png = await makePng();
        const pdf = await PDFDocument.create();
        if (includeMetadata) {
          pdf.setTitle(boardName);
          pdf.setSubject(
            `SketchFlow board export (${exportElements.length} elements)`,
          );
          pdf.setCreator("SketchFlow");
        }
        const image = await pdf.embedPng(
          new Uint8Array(await png.arrayBuffer()),
        );
        const page = pdf.addPage([image.width * 0.75, image.height * 0.75]);
        page.drawImage(image, {
          x: 0,
          y: 0,
          width: page.getWidth(),
          height: page.getHeight(),
        });
        const pdfBytes = await pdf.save();
        const pdfBuffer = new ArrayBuffer(pdfBytes.byteLength);
        new Uint8Array(pdfBuffer).set(pdfBytes);
        downloadBlob(
          filename,
          new Blob([pdfBuffer], { type: "application/pdf" }),
        );
      }

      toast.success(`${currentFormat.label} downloaded`);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Could not export board",
      );
    } finally {
      setBusy(false);
    }
  }

  async function copyImage() {
    try {
      const blob = await makePng();
      await navigator.clipboard.write([
        new ClipboardItem({ "image/png": blob }),
      ]);

      toast.success("Image copied to clipboard");
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Could not copy image",
      );
    }
  }

  const scopeOptions: Array<{
    id: ExportScope;
    label: string;
    count: number;
    disabled: boolean;
  }> = [
    {
      id: "canvas",
      label: "Whole board",
      count: allElements.length,
      disabled: false,
    },
    {
      id: "selected",
      label: "Selection",
      count: selectedElements.length,
      disabled: selectedElements.length === 0,
    },
    {
      id: "frame",
      label: "Frame",
      count: frameElements.length,
      disabled: frames.length === 0,
    },
  ];

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Content
        className="export-dialog"
        onOpenAutoFocus={(event) => {
          // Start on the main action rather than ringing the first format card.
          event.preventDefault();
          (event.currentTarget as HTMLElement)
            .querySelector<HTMLElement>(".export-download-button")
            ?.focus({ preventScroll: true });
        }}
        aria-describedby="export-description"
        onKeyDown={(event) => {
          const modifier = event.metaKey || event.ctrlKey;
          if (modifier && event.key.toLowerCase() === "c" && format === "png") {
            event.preventDefault();
            void copyImage();
          } else if (modifier && event.key === "Enter") {
            event.preventDefault();
            void download();
          }
        }}
      >
        <BoardUiLayer>
          <header className="export-dialog-header">
            <div>
              <Dialog.Title>Export</Dialog.Title>
              <Dialog.Description id="export-description">
                Download “{boardName || "Untitled board"}” as an image, a
                document or data.
              </Dialog.Description>
            </div>
            <Dialog.Close
              className="export-dialog-close"
              aria-label="Close export dialog"
            >
              <X size={18} aria-hidden />
            </Dialog.Close>
          </header>

          <div className="export-dialog-body">
            <section className="export-preview" aria-label="Export preview">
              <div
                className="export-preview-stage"
                data-background={visual ? background : "white"}
              >
                <Image
                  src={previewSrc}
                  alt={`Preview of ${boardName}`}
                  width={800}
                  height={600}
                  unoptimized
                />
                {nothingToExport ? (
                  <span className="export-preview-empty">
                    {scope === "selected"
                      ? "Nothing is selected"
                      : scope === "frame"
                        ? "This frame is empty"
                        : "Your board is empty"}
                  </span>
                ) : null}
              </div>
              <p className="export-preview-caption">
                <span>{outputSize}</span>
                <span aria-hidden="true">·</span>
                <span>
                  {exportElements.length}{" "}
                  {exportElements.length === 1 ? "element" : "elements"}
                </span>
              </p>
            </section>

            <div className="export-options">
              <fieldset className="export-field">
                <legend>Format</legend>
                <div className="export-format-grid">
                  {FORMATS.map(({ id, label, hint, icon: Icon }) => (
                    <button
                      key={id}
                      type="button"
                      className="export-format-card"
                      aria-pressed={format === id}
                      onClick={() => setFormat(id)}
                    >
                      <Icon size={18} aria-hidden />
                      <strong>{label}</strong>
                      <small>{hint}</small>
                    </button>
                  ))}
                </div>
              </fieldset>

              <fieldset className="export-field">
                <legend>Include</legend>
                <div className="export-segmented" role="radiogroup">
                  {scopeOptions.map((option) => (
                    <label
                      key={option.id}
                      className="export-segment"
                      data-disabled={option.disabled || undefined}
                    >
                      <input
                        type="radio"
                        name="export-scope"
                        checked={scope === option.id}
                        disabled={option.disabled}
                        onChange={() => setScope(option.id)}
                      />
                      <span>{option.label}</span>
                      <em>{option.count}</em>
                    </label>
                  ))}
                </div>
                {scope === "frame" && frames.length > 0 ? (
                  <ChoiceSelect
                    aria-label="Frame to export"
                    className="export-select"
                    options={frames.map((frame, index) => ({
                      value: frame.id,
                      label: frame.name || `Frame ${index + 1}`,
                    }))}
                    value={selectedFrame?.id ?? null}
                    onChange={setFrameId}
                  />
                ) : null}
              </fieldset>

              {visual ? (
                <fieldset className="export-field">
                  <legend>Background</legend>
                  <div className="export-segmented">
                    {BACKGROUNDS.map((option) => (
                      <label key={option.id} className="export-segment">
                        <input
                          type="radio"
                          name="export-background"
                          checked={background === option.id}
                          onChange={() => setBackground(option.id)}
                        />
                        <i
                          className="export-swatch"
                          data-background={option.id}
                          aria-hidden="true"
                        />
                        <span>{option.label}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>
              ) : null}

              {raster ? (
                <fieldset className="export-field">
                  <legend>Scale</legend>
                  <div className="export-segmented">
                    {[0.5, 1, 2, 3].map((value) => (
                      <label key={value} className="export-segment">
                        <input
                          type="radio"
                          name="export-scale"
                          checked={scale === value}
                          onChange={() => setScale(value)}
                        />
                        <span>{value}×</span>
                      </label>
                    ))}
                  </div>
                </fieldset>
              ) : null}

              {format === "svg" || format === "pdf" ? (
                <label className="export-toggle">
                  <span>
                    <strong>Embed board details</strong>
                    <small>Board name and element count in the file</small>
                  </span>
                  <input
                    type="checkbox"
                    role="switch"
                    checked={includeMetadata}
                    onChange={(event) =>
                      setIncludeMetadata(event.target.checked)
                    }
                  />
                </label>
              ) : null}
            </div>
          </div>

          <footer className="export-dialog-footer">
            {format === "png" ? (
              <Button
                type="button"
                variant="soft"
                color="gray"
                className="export-copy-button"
                disabled={busy || !engine || nothingToExport}
                onClick={() => void copyImage()}
              >
                <Copy size={15} aria-hidden />
                Copy
              </Button>
            ) : null}
            <Button
              type="button"
              className="export-download-button"
              disabled={busy || !engine || nothingToExport}
              aria-busy={busy}
              onClick={() => void download()}
            >
              {busy ? (
                <SketchFlowInlineLoader size={18} decorative />
              ) : (
                <Download size={15} aria-hidden />
              )}
              {busy ? "Preparing…" : `Download ${currentFormat.label}`}
              <kbd aria-label="Command or Control plus Enter">⌘↵</kbd>
            </Button>
          </footer>
        </BoardUiLayer>
      </Dialog.Content>
    </Dialog.Root>
  );
}
