import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { CanvasEngine } from "../../features/canvas/engine/CanvasEngine";
import {
  FRAME_LABEL_SIZE,
  FRAME_NAME_MAX_LENGTH,
  isFrame,
} from "../../types/element";

/**
 * The text field that replaces a frame's name label while it is renamed.
 * Enter or clicking away saves; Escape keeps the old name.
 */
export function FrameNameOverlay({ engine }: { engine: CanvasEngine | null }) {
  const frameId = engine?.frameRename?.frameId ?? null;
  const frame = frameId ? engine?.elements.get(frameId) : undefined;
  const currentName = frame && isFrame(frame) ? frame.name : "";
  const [draft, setDraft] = useState(currentName);
  const [, setCameraTick] = useState(0);
  const draftRef = useRef(draft);
  const inputRef = useRef<HTMLInputElement>(null);
  draftRef.current = draft;

  const commit = useCallback(() => {
    // Ignore a blur that follows Escape or Enter closing the field.
    if (!engine || !frameId || engine.frameRename?.frameId !== frameId) return;
    engine.renameFrame(frameId, draftRef.current);
    engine.endFrameRename();
  }, [engine, frameId]);

  // Start from the frame's current name each time renaming opens.
  useLayoutEffect(() => {
    if (!frameId) return;
    setDraft(currentName);
    draftRef.current = currentName;
    const input = inputRef.current;
    input?.focus({ preventScroll: true });
    input?.select();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [frameId]);

  useEffect(() => {
    if (!engine || !frameId) return;
    engine.registerFrameRenameCommit(commit);
    return () => engine.registerFrameRenameCommit(null);
  }, [engine, frameId, commit]);

  // Follow the label if the board zooms or pans while the field is open.
  useEffect(() => {
    if (!engine || !frameId) return;
    return engine.on("camera", () => setCameraTick((tick) => tick + 1));
  }, [engine, frameId]);

  // The frame can disappear while renaming, for example if a collaborator
  // deletes it.
  useEffect(() => {
    if (engine && frameId && !frame) engine.endFrameRename();
  }, [engine, frameId, frame]);

  if (!engine || !frameId || !frame) return null;
  const box = engine.frameLabelScreenBox(frameId);
  if (!box) return null;
  const fontSize = Math.max(12, FRAME_LABEL_SIZE * box.zoom);

  return (
    <input
      ref={inputRef}
      className="frame-name-input"
      aria-label="Frame name"
      value={draft}
      maxLength={FRAME_NAME_MAX_LENGTH}
      spellCheck={false}
      style={{
        left: box.x - 4,
        top: box.y - 4,
        width: Math.max(160, Math.min(box.width + 8, 420)),
        fontSize,
      }}
      onChange={(event) => setDraft(event.target.value)}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === "Enter") {
          event.preventDefault();
          commit();
        } else if (event.key === "Escape") {
          event.preventDefault();
          engine.endFrameRename();
        }
      }}
      onBlur={commit}
    />
  );
}
