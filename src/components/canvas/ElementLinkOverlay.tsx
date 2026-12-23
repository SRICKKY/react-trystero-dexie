import { useEffect, useRef, useState, type CSSProperties } from "react";
import { ExternalLink, LocateFixed, Pencil, Unlink } from "lucide-react";
import { gooeyToast as toast } from "goey-toast";
import type { CanvasEngine } from "../../features/canvas/engine/CanvasEngine";
import { getAabb, type Bounds } from "../../features/canvas/geometry/bounds";
import type { SketchElement } from "../../types/element";
import { useLinkStore } from "../../features/links/linkStore";
import {
  elementLabel,
  elementLink,
  linkDestinationLabel,
  parseLink,
} from "../../features/links/linkUtils";
import { followLink } from "../../features/links/useElementLinks";
import { LinkEditorPopover } from "./LinkEditorPopover";
import "./ElementLinks.css";

const BADGE = 24;
/** Badges sit just beyond the top-right corner, clear of the resize handle. */
const BADGE_OFFSET = { x: 10, y: -10 - BADGE };
/** How long a preview lingers after the pointer leaves, so it can be reached. */
const HIDE_DELAY_MS = 280;
const HIGHLIGHT_MS = 1600;

type ScreenBox = { left: number; top: number; width: number; height: number };

function screenBox(engine: CanvasEngine, bounds: Bounds): ScreenBox {
  const a = engine.camera.worldToScreen(
    { x: bounds.x, y: bounds.y },
    engine.viewport,
  );
  const b = engine.camera.worldToScreen(
    { x: bounds.x + bounds.width, y: bounds.y + bounds.height },
    engine.viewport,
  );
  return { left: a.x, top: a.y, width: b.x - a.x, height: b.y - a.y };
}

function badgePosition(engine: CanvasEngine, element: SketchElement) {
  const box = screenBox(engine, getAabb(element));
  return {
    left: box.left + box.width + BADGE_OFFSET.x,
    top: box.top + BADGE_OFFSET.y,
  };
}

/** Re-render on whatever moves elements or the camera, once per frame. */
function useEngineTick(engine: CanvasEngine): void {
  const [, setTick] = useState(0);
  useEffect(() => {
    let frame = 0;
    const bump = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        setTick((n) => n + 1);
      });
    };
    const offs = (
      [
        "camera",
        "change",
        "selection",
        "viewport",
        "remote",
        "history",
      ] as const
    ).map((event) => engine.on(event, bump));
    return () => {
      offs.forEach((off) => off());
      window.cancelAnimationFrame(frame);
    };
  }, [engine]);
}

/** The element with a link the pointer rests on, from moves over the canvas. */
function useHoveredLink(engine: CanvasEngine, enabled: boolean) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  useEffect(() => {
    if (!enabled) {
      setHoveredId(null);
      return;
    }
    const canvas = engine.canvasElement;
    let frame = 0;
    let last: PointerEvent | null = null;
    const check = () => {
      frame = 0;
      const event = last;
      if (!event) return;
      // Dragging, drawing or panning: no previews.
      if (event.buttons !== 0) {
        setHoveredId(null);
        return;
      }
      const rect = canvas.getBoundingClientRect();
      const hit = engine.linkableElementAt({
        x: event.clientX - rect.left,
        y: event.clientY - rect.top,
      });
      setHoveredId(hit?.link ? hit.id : null);
    };
    const onMove = (event: PointerEvent) => {
      last = event;
      if (!frame) frame = window.requestAnimationFrame(check);
    };
    const onLeave = () => {
      last = null;
      setHoveredId(null);
    };
    canvas.addEventListener("pointermove", onMove, { passive: true });
    canvas.addEventListener("pointerleave", onLeave);
    return () => {
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerleave", onLeave);
      window.cancelAnimationFrame(frame);
    };
  }, [engine, enabled]);
  return hoveredId;
}

/**
 * Link badges on elements that have a link, the preview shown on hover,
 * the pulse after jumping to an element, "pick on canvas" and the editor.
 * Used by workspace boards and the free canvas alike.
 */
export function ElementLinkOverlay({
  engine,
  readOnly,
}: {
  engine: CanvasEngine;
  readOnly: boolean;
}) {
  useEngineTick(engine);
  const activeBadgeId = useLinkStore((s) => s.activeBadgeId);
  const picking = useLinkStore((s) => s.picking);
  const editor = useLinkStore((s) => s.editor);
  const highlight = useLinkStore((s) => s.highlight);
  const hoveredOnCanvas = useHoveredLink(engine, !picking);
  // The preview follows the canvas hover, but lingers on the badge or pill.
  const [previewId, setPreviewId] = useState<string | null>(null);
  const hideTimer = useRef<number | null>(null);

  const cancelHide = () => {
    if (hideTimer.current !== null) {
      window.clearTimeout(hideTimer.current);
      hideTimer.current = null;
    }
  };
  const show = (id: string) => {
    cancelHide();
    setPreviewId(id);
  };
  const hideSoon = () => {
    cancelHide();
    hideTimer.current = window.setTimeout(() => {
      hideTimer.current = null;
      setPreviewId(null);
    }, HIDE_DELAY_MS);
  };

  useEffect(() => {
    if (hoveredOnCanvas) show(hoveredOnCanvas);
    else hideSoon();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hoveredOnCanvas]);
  useEffect(() => cancelHide, []);

  // Clicking anywhere on the canvas lets go of a selected badge.
  useEffect(() => {
    if (!activeBadgeId) return;
    const canvas = engine.canvasElement;
    const release = () => useLinkStore.getState().setActiveBadge(null);
    canvas.addEventListener("pointerdown", release, { capture: true });
    return () =>
      canvas.removeEventListener("pointerdown", release, { capture: true });
  }, [engine, activeBadgeId]);

  // A pulse lasts a moment; a new jump restarts it.
  const [pulse, setPulse] = useState<{ id: string; nonce: number } | null>(
    null,
  );
  useEffect(() => {
    if (!highlight) return;
    setPulse({ id: highlight.elementId, nonce: highlight.nonce });
    const timer = window.setTimeout(() => setPulse(null), HIGHLIGHT_MS);
    return () => window.clearTimeout(timer);
  }, [highlight]);

  if (engine.presentationMode) return null;

  const elements = engine.elementMap;
  const linked = engine.getElements().filter((element) => element.link);
  const viewport = engine.viewport;
  const visible = (left: number, top: number) =>
    left > -BADGE &&
    top > -BADGE &&
    left < viewport.width &&
    top < viewport.height;

  const previewElement =
    (activeBadgeId && elements.get(activeBadgeId)) ||
    (previewId && elements.get(previewId)) ||
    null;
  const pulseElement = pulse ? elements.get(pulse.id) : undefined;
  const editorElement = editor ? elements.get(editor.elementId) : undefined;

  return (
    <div className="element-links-layer" aria-label="Element links">
      {linked.map((element) => {
        const parsed = parseLink(element.link);
        const { left, top } = badgePosition(engine, element);
        if (!visible(left, top)) return null;
        const Icon = parsed?.kind === "element" ? LocateFixed : ExternalLink;
        const destination = linkDestinationLabel(element.link!, elements);
        return (
          <button
            key={element.id}
            type="button"
            className="element-link-badge"
            data-kind={parsed?.kind ?? "invalid"}
            data-active={activeBadgeId === element.id ? "" : undefined}
            style={{ left, top, width: BADGE, height: BADGE }}
            aria-label={
              parsed?.kind === "element"
                ? `Go to ${destination}`
                : `Open ${destination} in a new tab`
            }
            onPointerDown={(event) => event.stopPropagation()}
            onPointerEnter={() => show(element.id)}
            onPointerLeave={hideSoon}
            onFocus={() => show(element.id)}
            onBlur={hideSoon}
            onKeyDown={(event) => {
              if (
                !readOnly &&
                (event.key === "Delete" || event.key === "Backspace")
              ) {
                event.preventDefault();
                event.stopPropagation();
                unlink(engine, element.id);
              }
            }}
            onClick={(event) => {
              event.stopPropagation();
              useLinkStore.getState().setActiveBadge(element.id);
              followLink(engine, element.link!);
            }}
          >
            <Icon aria-hidden />
          </button>
        );
      })}

      {previewElement?.link && !editor && !picking ? (
        <LinkPreview
          engine={engine}
          element={previewElement}
          readOnly={readOnly}
          onEnter={() => show(previewElement.id)}
          onLeave={hideSoon}
        />
      ) : null}

      {pulseElement ? (
        <div
          key={pulse!.nonce}
          className="element-link-pulse"
          aria-hidden="true"
          style={pulseStyle(engine, pulseElement)}
        />
      ) : null}

      {picking ? (
        <PickOnCanvas engine={engine} sourceId={picking.sourceId} />
      ) : null}

      {editor && editorElement && !readOnly ? (
        <LinkEditorPopover
          engine={engine}
          element={editorElement}
          initialTab={editor.tab}
        />
      ) : null}
    </div>
  );
}

function pulseStyle(
  engine: CanvasEngine,
  element: SketchElement,
): CSSProperties {
  const box = screenBox(engine, getAabb(element));
  const pad = 8;
  return {
    left: box.left - pad,
    top: box.top - pad,
    width: box.width + pad * 2,
    height: box.height + pad * 2,
  };
}

function unlink(engine: CanvasEngine, elementId: string): void {
  if (engine.setElementLink(elementId, null)) {
    useLinkStore.getState().setActiveBadge(null);
    toast.success("Link removed");
  }
}

function LinkPreview({
  engine,
  element,
  readOnly,
  onEnter,
  onLeave,
}: {
  engine: CanvasEngine;
  element: SketchElement;
  readOnly: boolean;
  onEnter: () => void;
  onLeave: () => void;
}) {
  const link = element.link!;
  const parsed = parseLink(link);
  const destination = linkDestinationLabel(link, engine.elementMap);
  const badge = badgePosition(engine, element);
  const editable = !readOnly && !element.locked;
  const width = 300;
  const left = Math.max(
    8,
    Math.min(badge.left + BADGE + 6, engine.viewport.width - width - 8),
  );
  const top = Math.max(8, badge.top - 4);
  const Icon = parsed?.kind === "element" ? LocateFixed : ExternalLink;

  return (
    <div
      className="element-link-preview"
      role="group"
      aria-label="Link"
      style={{ left, top, maxWidth: width }}
      onPointerDown={(event) => event.stopPropagation()}
      onPointerEnter={onEnter}
      onPointerLeave={onLeave}
      onKeyDown={(event) => {
        if (editable && (event.key === "Delete" || event.key === "Backspace")) {
          event.preventDefault();
          event.stopPropagation();
          unlink(engine, element.id);
        }
      }}
    >
      <button
        type="button"
        className="element-link-preview-destination"
        title={parsed?.kind === "web" ? parsed.url : destination}
        onClick={() => followLink(engine, link)}
      >
        <Icon aria-hidden />
        <span>{destination}</span>
      </button>
      {editable ? (
        <>
          <button
            type="button"
            className="element-link-preview-action"
            aria-label="Edit link"
            title="Edit link (⌘K)"
            onClick={() =>
              useLinkStore
                .getState()
                .openEditor(
                  element.id,
                  parsed?.kind === "element" ? "element" : "web",
                )
            }
          >
            <Pencil aria-hidden />
          </button>
          <button
            type="button"
            className="element-link-preview-action"
            aria-label="Remove link"
            title="Remove link"
            onClick={() => unlink(engine, element.id)}
          >
            <Unlink aria-hidden />
          </button>
        </>
      ) : null}
    </div>
  );
}

/** Crosshair mode: the next element clicked becomes the source's link. */
function PickOnCanvas({
  engine,
  sourceId,
}: {
  engine: CanvasEngine;
  sourceId: string;
}) {
  const [hover, setHover] = useState<SketchElement | null>(null);
  const layerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      useLinkStore.getState().stopPicking();
      useLinkStore.getState().openEditor(sourceId, "element");
    };
    window.addEventListener("keydown", onKey, { capture: true });
    return () =>
      window.removeEventListener("keydown", onKey, { capture: true });
  }, [sourceId]);

  const at = (event: { clientX: number; clientY: number }) => {
    const rect = engine.canvasElement.getBoundingClientRect();
    return engine.linkableElementAt({
      x: event.clientX - rect.left,
      y: event.clientY - rect.top,
    });
  };

  return (
    <div
      ref={layerRef}
      className="element-link-picker"
      onPointerMove={(event) => setHover(at(event))}
      onPointerLeave={() => setHover(null)}
      onPointerDown={(event) => {
        event.preventDefault();
        event.stopPropagation();
      }}
      onClick={(event) => {
        const target = at(event);
        if (!target) return;
        if (target.id === sourceId) {
          toast.error("Pick a different element to link to.");
          return;
        }
        useLinkStore.getState().stopPicking();
        if (engine.setElementLink(sourceId, elementLink(target.id))) {
          toast.success(`Linked to ${elementLabel(target, engine.elementMap)}`);
        }
      }}
    >
      <div className="element-link-picker-hint" role="status">
        Click an element to link to. Press Esc to cancel.
      </div>
      {hover && hover.id !== sourceId ? (
        <div
          className="element-link-picker-target"
          aria-hidden="true"
          style={pulseStyle(engine, hover)}
        />
      ) : null}
    </div>
  );
}
