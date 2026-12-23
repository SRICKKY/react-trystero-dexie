import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Crosshair, ExternalLink, LocateFixed, Search, X } from "lucide-react";
import { gooeyToast as toast } from "goey-toast";
import type { CanvasEngine } from "../../features/canvas/engine/CanvasEngine";
import { getAabb } from "../../features/canvas/geometry/bounds";
import type { SketchElement } from "../../types/element";
import {
  useLinkStore,
  type LinkEditorTab,
} from "../../features/links/linkStore";
import {
  elementLabel,
  elementLink,
  elementTypeName,
  linkedElementId,
  normalizeLinkInput,
  parseLink,
} from "../../features/links/linkUtils";

const WIDTH = 340;
/** Enough rows to find something by scrolling; search narrows the rest. */
const MAX_ROWS = 200;

/** Elements someone would link to: not labels, which belong to a shape. */
function linkTargets(engine: CanvasEngine, sourceId: string): SketchElement[] {
  return engine
    .getElements()
    .filter(
      (element) =>
        element.id !== sourceId &&
        !(element.type === "text" && element.containerId) &&
        // An entity is listed once, as its box.
        (!engine.entityBoxOf(element.id) ||
          engine.entityBoxOf(element.id)?.id === element.id),
    )
    .reverse();
}

export function LinkEditorPopover({
  engine,
  element,
  initialTab,
}: {
  engine: CanvasEngine;
  element: SketchElement;
  initialTab: LinkEditorTab;
}) {
  const existing = element.link ?? null;
  const parsed = parseLink(existing);
  const [tab, setTab] = useState<LinkEditorTab>(
    parsed?.kind === "element" ? "element" : initialTab,
  );
  const [url, setUrl] = useState(parsed?.kind === "web" ? parsed.url : "");
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const panelRef = useRef<HTMLDivElement>(null);
  const urlRef = useRef<HTMLInputElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const errorId = useId();
  const close = () => useLinkStore.getState().closeEditor();

  useEffect(() => {
    (tab === "web" ? urlRef : searchRef).current?.focus();
  }, [tab]);

  // Escape closes; so does pressing anywhere outside the panel.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      close();
      engine.canvasElement.focus?.();
    };
    const onDown = (event: PointerEvent) => {
      if (!panelRef.current?.contains(event.target as Node)) close();
    };
    window.addEventListener("keydown", onKey, { capture: true });
    window.addEventListener("pointerdown", onDown, { capture: true });
    return () => {
      window.removeEventListener("keydown", onKey, { capture: true });
      window.removeEventListener("pointerdown", onDown, { capture: true });
    };
  }, [engine]);

  const currentTargetId = linkedElementId(existing);
  const targets = useMemo(() => {
    const all = linkTargets(engine, element.id);
    const needle = query.trim().toLowerCase();
    const rows = all.map((target) => ({
      target,
      label: elementLabel(target, engine.elementMap),
      type: elementTypeName(target),
    }));
    const matches = needle
      ? rows.filter(
          (row) =>
            row.label.toLowerCase().includes(needle) ||
            row.type.toLowerCase().includes(needle),
        )
      : rows;
    return matches.slice(0, MAX_ROWS);
  }, [engine, element.id, query]);

  const save = (link: string) => {
    if (engine.setElementLink(element.id, link) || link === existing) close();
    else toast.error("This element can't take a link. Unlock it first.");
  };
  const saveUrl = () => {
    const result = normalizeLinkInput(url, window.location.href);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    if (linkedElementId(result.link) === element.id) {
      setError("An element can't link to itself.");
      return;
    }
    save(result.link);
  };
  const remove = () => {
    if (engine.setElementLink(element.id, null)) toast.success("Link removed");
    close();
  };

  // Beside the element, on the right if it fits there, else on the left,
  // kept inside the canvas.
  const bounds = getAabb(element);
  const corner = engine.camera.worldToScreen(
    { x: bounds.x + bounds.width, y: bounds.y },
    engine.viewport,
  );
  const leftEdge = engine.camera.worldToScreen(
    { x: bounds.x, y: bounds.y },
    engine.viewport,
  ).x;
  const fitsRight = corner.x + 16 + WIDTH + 8 <= engine.viewport.width;
  const fitsLeft = leftEdge - 16 - WIDTH >= 8;
  const preferred =
    !fitsRight && fitsLeft ? leftEdge - 16 - WIDTH : corner.x + 16;
  const left = Math.max(
    8,
    Math.min(preferred, engine.viewport.width - WIDTH - 8),
  );
  const top = Math.max(8, Math.min(corner.y, engine.viewport.height - 380));

  return (
    <div
      ref={panelRef}
      className="link-editor"
      role="dialog"
      aria-labelledby={titleId}
      style={{ left, top, width: WIDTH }}
      onPointerDown={(event) => event.stopPropagation()}
    >
      <header className="link-editor-header">
        <h2 id={titleId}>{existing ? "Edit link" : "Add link"}</h2>
        <button
          type="button"
          className="link-editor-icon-button"
          aria-label="Close"
          onClick={close}
        >
          <X aria-hidden />
        </button>
      </header>

      <div className="link-editor-tabs" role="tablist" aria-label="Link to">
        {(
          [
            { id: "web", label: "Web address", icon: ExternalLink },
            { id: "element", label: "Board element", icon: LocateFixed },
          ] as const
        ).map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            className="link-editor-tab"
            onClick={() => setTab(id)}
          >
            <Icon aria-hidden />
            {label}
          </button>
        ))}
      </div>

      {tab === "web" ? (
        <form
          className="link-editor-body"
          role="tabpanel"
          onSubmit={(event) => {
            event.preventDefault();
            saveUrl();
          }}
        >
          <label className="link-editor-label" htmlFor={`${titleId}-url`}>
            Address
          </label>
          <input
            ref={urlRef}
            id={`${titleId}-url`}
            className="link-editor-input"
            type="text"
            inputMode="url"
            autoComplete="off"
            spellCheck={false}
            placeholder="https://example.com or #element=…"
            value={url}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? errorId : undefined}
            onChange={(event) => {
              setUrl(event.target.value);
              setError(null);
            }}
          />
          {error ? (
            <p id={errorId} className="link-editor-error" role="alert">
              {error}
            </p>
          ) : null}
          <div className="link-editor-actions">
            {existing ? (
              <button
                type="button"
                className="link-editor-button"
                data-variant="danger"
                onClick={remove}
              >
                Remove link
              </button>
            ) : null}
            <button
              type="submit"
              className="link-editor-button"
              data-variant="primary"
            >
              Save
            </button>
          </div>
        </form>
      ) : (
        <div className="link-editor-body" role="tabpanel">
          <div className="link-editor-search">
            <Search aria-hidden />
            <input
              ref={searchRef}
              className="link-editor-input"
              type="search"
              aria-label="Search elements"
              placeholder="Search elements"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
          <ul className="link-editor-list" aria-label="Elements on this board">
            {targets.length === 0 ? (
              <li className="link-editor-empty">
                {query
                  ? "No elements match."
                  : "Add another element to link to it."}
              </li>
            ) : (
              targets.map(({ target, label, type }) => (
                <li key={target.id}>
                  <button
                    type="button"
                    className="link-editor-row"
                    aria-current={
                      target.id === currentTargetId ? "true" : undefined
                    }
                    onClick={() => save(elementLink(target.id))}
                  >
                    <span className="link-editor-row-type">{type}</span>
                    {label === type ? (
                      // Unlabelled shapes: "Pick on canvas" tells them apart.
                      <span className="link-editor-row-label link-editor-row-label--empty">
                        No label
                      </span>
                    ) : (
                      <span className="link-editor-row-label">{label}</span>
                    )}
                  </button>
                </li>
              ))
            )}
          </ul>
          <div className="link-editor-actions">
            {existing ? (
              <button
                type="button"
                className="link-editor-button"
                data-variant="danger"
                onClick={remove}
              >
                Remove link
              </button>
            ) : null}
            <button
              type="button"
              className="link-editor-button"
              onClick={() => useLinkStore.getState().startPicking(element.id)}
            >
              <Crosshair aria-hidden />
              Pick on canvas
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
