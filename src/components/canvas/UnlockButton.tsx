import { useEffect, useState } from "react";
import { LockOpen } from "lucide-react";
import type { CanvasEngine } from "../../features/canvas/engine/CanvasEngine";
import { selectionBounds } from "../../features/canvas/geometry/bounds";

export function UnlockButton({
  engine,
  disabled,
}: {
  engine: CanvasEngine | null;
  disabled?: boolean;
}) {
  const [, setTick] = useState(0);

  useEffect(() => {
    if (!engine) return;
    const bump = () => setTick((n) => n + 1);
    const unsubs = [
      engine.on("camera", bump),
      engine.on("selection", bump),
      engine.on("change", bump),
      engine.on("history", bump),
    ];
    return () => unsubs.forEach((off) => off());
  }, [engine]);

  if (!engine || disabled || !engine.selectionIsLocked()) return null;
  const bounds = selectionBounds(engine.selectedElements());
  if (!bounds) return null;
  const corner = engine.camera.worldToScreen(
    { x: bounds.x + bounds.width, y: bounds.y },
    engine.viewport,
  );

  return (
    <button
      type="button"
      className="selection-unlock-btn"
      style={{
        left: corner.x - 14,
        top: corner.y - 14,
      }}
      aria-label="Unlock"
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => {
        event.stopPropagation();
        engine.lockSelected(false);
      }}
    >
      <LockOpen className="selection-unlock-icon" />
    </button>
  );
}
