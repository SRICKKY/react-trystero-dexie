import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { BookPlus, Pencil, Trash2 } from "lucide-react";
import { Button } from "@radix-ui/themes";
import { gooeyToast as toast } from "goey-toast";
import type { SketchElement } from "../../../types/element";
import type { CanvasEngine } from "../../../features/canvas/engine/CanvasEngine";
import { renderElement } from "../../../features/canvas/renderers";
import { selectionBounds } from "../../../features/canvas/geometry/bounds";
import { addSelectionToLibrary } from "../../../features/library/addSelection";
import {
  LIBRARY_MAX_NAME,
  type LibraryItem,
} from "../../../features/library/libraryStore";
import type { DrawingLibrary } from "../../../features/library/useDrawingLibrary";

const THUMB_WIDTH = 240;
const THUMB_HEIGHT = 150;
const THUMB_PADDING = 14;

/** A small picture of a library item, scaled to fit its card. */
function LibraryThumbnail({ elements }: { elements: SketchElement[] }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const bounds = selectionBounds(elements);
    const context = canvas?.getContext("2d");
    if (!canvas || !bounds || !context) return;
    const ratio = window.devicePixelRatio || 1;
    canvas.width = THUMB_WIDTH * ratio;
    canvas.height = THUMB_HEIGHT * ratio;
    const scale = Math.min(
      (THUMB_WIDTH - THUMB_PADDING * 2) / Math.max(bounds.width, 1),
      (THUMB_HEIGHT - THUMB_PADDING * 2) / Math.max(bounds.height, 1),
      2,
    );
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, THUMB_WIDTH, THUMB_HEIGHT);
    context.translate(
      THUMB_WIDTH / 2 - (bounds.x + bounds.width / 2) * scale,
      THUMB_HEIGHT / 2 - (bounds.y + bounds.height / 2) * scale,
    );
    context.scale(scale, scale);
    const byId = new Map(elements.map((element) => [element.id, element]));
    for (const element of [...elements].sort((a, b) => a.zIndex - b.zIndex)) {
      renderElement(context, element, new Map(), {
        elements: byId,
        vector: true,
      });
    }
  }, [elements]);

  return (
    <canvas ref={canvasRef} className="library-thumb" aria-hidden="true" />
  );
}

function LibraryCard({
  item,
  canInsert,
  onInsert,
  onRename,
  onDelete,
}: {
  item: LibraryItem;
  canInsert: boolean;
  onInsert: () => void;
  onRename: (name: string) => Promise<void>;
  onDelete: () => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(item.name);
  const finish = async (save: boolean) => {
    setEditing(false);
    const name = draft.trim();
    if (!save || !name || name === item.name) {
      setDraft(item.name);
      return;
    }
    try {
      await onRename(name);
    } catch (error) {
      setDraft(item.name);
      toast.error(
        error instanceof Error ? error.message : "Couldn't rename it.",
      );
    }
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") void finish(true);
    if (event.key === "Escape") void finish(false);
  };

  return (
    <li className="library-card">
      <button
        type="button"
        className="library-pick"
        aria-label={`Add to board: ${item.name}`}
        title="Add to board"
        disabled={!canInsert}
        onClick={onInsert}
      >
        <LibraryThumbnail elements={item.elements} />
      </button>
      <div className="library-card-foot">
        {editing ? (
          <input
            className="library-name-input"
            aria-label="Library item name"
            value={draft}
            maxLength={LIBRARY_MAX_NAME}
            autoFocus
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={onKeyDown}
            onBlur={() => void finish(true)}
          />
        ) : (
          <span className="library-name" title={item.name}>
            {item.name}
          </span>
        )}
        <span className="library-card-actions">
          <button
            type="button"
            className="library-icon-button"
            aria-label={`Rename ${item.name}`}
            title="Rename"
            onClick={() => {
              setDraft(item.name);
              setEditing(true);
            }}
          >
            <Pencil aria-hidden="true" />
          </button>
          <button
            type="button"
            className="library-icon-button library-delete"
            aria-label={`Delete ${item.name}`}
            title="Delete"
            onClick={() => {
              onDelete().catch((error: unknown) =>
                toast.error(
                  error instanceof Error
                    ? error.message
                    : "Couldn't delete it.",
                ),
              );
            }}
          >
            <Trash2 aria-hidden="true" />
          </button>
        </span>
      </div>
    </li>
  );
}

/**
 * The board sidebar's Library tab: shapes saved in this browser to reuse.
 * Pick one to add a copy to the middle of the view.
 */
export function LibraryPanel({
  container,
  engine,
  library,
  hasSelection,
}: {
  container: HTMLDivElement | null;
  engine: CanvasEngine | null;
  library: DrawingLibrary;
  hasSelection: boolean;
}) {
  const [adding, setAdding] = useState(false);
  if (!container) return null;

  const { items, loading, error } = library;
  const add = async () => {
    if (!engine || adding) return;
    setAdding(true);
    await addSelectionToLibrary(engine, library);
    setAdding(false);
  };
  const insert = (item: LibraryItem) => {
    if (!engine) return;
    engine.insertElements(item.elements, "Add from library");
  };

  return createPortal(
    <section className="library-panel board-sidebar-pane" aria-label="Library">
      <header className="library-panel-head">
        <div>
          <h2 className="library-title">Library</h2>
          <p className="library-where">
            Saved in this browser. Resetting the board keeps your library.
          </p>
        </div>
        <Button
          size="2"
          onClick={() => void add()}
          disabled={!hasSelection || adding || !engine}
          title={
            hasSelection
              ? "Add the selected shapes"
              : "Select shapes on the board first"
          }
        >
          <BookPlus aria-hidden="true" width={16} height={16} />
          Add selection
        </Button>
      </header>
      <div className="library-body">
        {error ? (
          <p className="library-error" role="alert">
            {error}
          </p>
        ) : null}
        {items.length > 0 ? (
          <ul className="library-grid">
            {items.map((item) => (
              <LibraryCard
                key={item.id}
                item={item}
                canInsert={Boolean(engine)}
                onInsert={() => insert(item)}
                onRename={(name) => library.rename(item.id, name)}
                onDelete={() => library.remove(item.id)}
              />
            ))}
          </ul>
        ) : loading ? (
          <p className="library-empty">Loading your library…</p>
        ) : error ? null : (
          <div className="library-empty">
            <p className="library-empty-title">Your library is empty</p>
            <p>
              Select shapes on the board, then choose Add selection, or
              right-click them and choose Add to library. Pick a saved item to
              add it to the board.
            </p>
          </div>
        )}
      </div>
    </section>,
    container,
  );
}
