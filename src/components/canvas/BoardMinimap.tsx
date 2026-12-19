import {
  useEffect,
  useRef,
  useState,
  type MouseEvent,
  type PointerEvent,
} from "react";
import { Map as MapIcon } from "lucide-react";
import { useUIStore } from "../../features/canvas/store";
import type { CanvasEngine, EngineEvent } from "../../features/canvas/engine/CanvasEngine";
import { getAabb, unionBounds } from "../../features/canvas/geometry/bounds";
import type { Bounds } from "../../features/canvas/geometry/bounds";
import type { Camera, Viewport } from "../../features/canvas/geometry/coordinates";
import type { SketchElement } from "../../types/element";

const MAP_WIDTH = 184;
const MAP_HEIGHT = 116;
const MAP_PADDING = 10;

type MinimapEngine = Pick<
  CanvasEngine,
  "camera" | "emit" | "getElements" | "on" | "requestRender" | "viewport"
> &
  Partial<Pick<CanvasEngine, "interruptCameraAnimation" | "inkFor">>;

type MinimapLayout = {
  bounds: Bounds;
  scale: number;
  offsetX: number;
  offsetY: number;
};

function getViewportBounds(camera: Camera, viewport: Viewport): Bounds {
  const zoom = Math.max(camera.zoom, 0.001);
  const width = Math.max(1, viewport.width / zoom);
  const height = Math.max(1, viewport.height / zoom);
  return {
    x: camera.x - width / 2,
    y: camera.y - height / 2,
    width,
    height,
  };
}

function createLayout(
  elements: SketchElement[],
  camera: Camera,
  viewport: Viewport,
): MinimapLayout {
  const bounds = unionBounds([
    ...elements.map(getAabb),
    getViewportBounds(camera, viewport),
  ]) ?? { x: 0, y: 0, width: 1, height: 1 };
  const padding = Math.max(bounds.width, bounds.height) * 0.06;
  const padded = {
    x: bounds.x - padding,
    y: bounds.y - padding,
    width: bounds.width + padding * 2,
    height: bounds.height + padding * 2,
  };
  const scale = Math.min(
    (MAP_WIDTH - MAP_PADDING * 2) / padded.width,
    (MAP_HEIGHT - MAP_PADDING * 2) / padded.height,
  );
  return {
    bounds: padded,
    scale,
    offsetX: (MAP_WIDTH - padded.width * scale) / 2,
    offsetY: (MAP_HEIGHT - padded.height * scale) / 2,
  };
}

function subscribeToEngine(engine: MinimapEngine, listener: () => void) {
  const events: EngineEvent[] = ["camera", "change", "remote"];
  const unsubscribers = events.map((event) => engine.on(event, listener));
  return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
}

export function BoardMinimap({ engine }: { engine: MinimapEngine }) {
  const collapsed = useUIStore((state) => state.minimapCollapsed);
  const setCollapsed = useUIStore((state) => state.setMinimapCollapsed);
  // A button in the bottom-right corner; the map opens above it.
  return (
    <div className="board-minimap-dock" data-camera-inset="">
      {collapsed ? null : <MinimapView engine={engine} />}
      <button
        type="button"
        className="board-minimap-toggle"
        aria-label={collapsed ? "Show minimap" : "Hide minimap"}
        title={collapsed ? "Show minimap" : "Hide minimap"}
        aria-expanded={!collapsed}
        onClick={() => setCollapsed(!collapsed)}
      >
        <MapIcon aria-hidden="true" />
      </button>
    </div>
  );
}

function MinimapView({ engine }: { engine: MinimapEngine }) {
  const [, setRevision] = useState(0);
  useEffect(() => {
    let frame: number | null = null;
    const unsubscribe = subscribeToEngine(engine, () => {
      if (frame !== null) return;
      frame = requestAnimationFrame(() => {
        frame = null;
        setRevision((value) => value + 1);
      });
    });
    return () => {
      unsubscribe();
      if (frame !== null) cancelAnimationFrame(frame);
    };
  }, [engine]);

  const camera = engine.camera.snapshot;
  const elements = engine.getElements();
  const viewportBounds = getViewportBounds(camera, engine.viewport);
  // While dragging, keep the map still (the scale it had when the drag
  // began) so the viewport box stays under the pointer; it re-fits on release.
  const dragLayout = useRef<MinimapLayout | null>(null);
  const layout =
    dragLayout.current ?? createLayout(elements, camera, engine.viewport);
  const mapX = (value: number) =>
    (value - layout.bounds.x) * layout.scale + layout.offsetX;
  const mapY = (value: number) =>
    (value - layout.bounds.y) * layout.scale + layout.offsetY;

  // The map's scale follows the camera, so a drag uses the layout from when
  // it began; otherwise the box would slide under the pointer as it moves.
  const drag = useRef<{
    pointerId: number;
    layout: MinimapLayout;
    grabX: number;
    grabY: number;
  } | null>(null);
  const [dragging, setDragging] = useState(false);
  // A press already moved the view; the click that follows must not.
  const pressed = useRef(false);

  function toWorld(
    element: HTMLElement,
    clientX: number,
    clientY: number,
    using: MinimapLayout,
  ) {
    const rect = element.getBoundingClientRect();
    const localX = ((clientX - rect.left) / Math.max(1, rect.width)) * MAP_WIDTH;
    const localY = ((clientY - rect.top) / Math.max(1, rect.height)) * MAP_HEIGHT;
    return {
      x: using.bounds.x + (localX - using.offsetX) / using.scale,
      y: using.bounds.y + (localY - using.offsetY) / using.scale,
    };
  }

  function moveCameraTo(x: number, y: number) {
    engine.interruptCameraAnimation?.();
    engine.emit("camera_input");
    engine.camera.restore({ ...engine.camera.snapshot, x, y });
    engine.emit("camera");
    engine.requestRender();
  }

  /**
   * Press on the viewport box to drag it, or anywhere else to jump there
   * and keep dragging from the box's centre.
   */
  function startDrag(event: PointerEvent<HTMLButtonElement>) {
    if (event.button !== 0) return;
    pressed.current = true;
    const world = toWorld(event.currentTarget, event.clientX, event.clientY, layout);
    const inside =
      world.x >= viewportBounds.x &&
      world.x <= viewportBounds.x + viewportBounds.width &&
      world.y >= viewportBounds.y &&
      world.y <= viewportBounds.y + viewportBounds.height;
    const grabX = inside ? world.x - camera.x : 0;
    const grabY = inside ? world.y - camera.y : 0;
    if (!inside) moveCameraTo(world.x, world.y);
    drag.current = { pointerId: event.pointerId, layout, grabX, grabY };
    dragLayout.current = layout;
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      /* the pointer may already be gone */
    }
    setDragging(true);
  }

  function continueDrag(event: PointerEvent<HTMLButtonElement>) {
    const state = drag.current;
    if (!state || state.pointerId !== event.pointerId) return;
    const world = toWorld(
      event.currentTarget,
      event.clientX,
      event.clientY,
      state.layout,
    );
    moveCameraTo(world.x - state.grabX, world.y - state.grabY);
  }

  function endDrag(event: PointerEvent<HTMLButtonElement>) {
    if (drag.current?.pointerId !== event.pointerId) return;
    drag.current = null;
    dragLayout.current = null;
    setDragging(false);
  }

  /** Keyboard (or any click without a press first) centres on the spot. */
  function centerAt(event: MouseEvent<HTMLButtonElement>) {
    if (pressed.current) {
      pressed.current = false;
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    // A keyboard press has no position; use the middle of the map.
    const keyboard = event.detail === 0;
    const world = toWorld(
      event.currentTarget,
      keyboard ? rect.left + rect.width / 2 : event.clientX,
      keyboard ? rect.top + rect.height / 2 : event.clientY,
      layout,
    );
    moveCameraTo(world.x, world.y);
  }

  return (
    <button
      type="button"
      className="board-minimap"
      aria-label="Canvas minimap. Activate to center the canvas here."
      title="Canvas minimap"
      data-dragging={dragging ? "" : undefined}
      onClick={centerAt}
      onPointerDown={startDrag}
      onPointerMove={continueDrag}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onLostPointerCapture={endDrag}
    >
      <svg
        viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`}
        role="img"
        aria-label={`${elements.length} board objects`}
      >
        <rect
          className="board-minimap-background"
          x="0"
          y="0"
          width={MAP_WIDTH}
          height={MAP_HEIGHT}
          rx="8"
        />
        {elements.map((element) => {
          const bounds = getAabb(element);
          const x = mapX(bounds.x);
          const y = mapY(bounds.y);
          const width = Math.max(1, bounds.width * layout.scale);
          const height = Math.max(1, bounds.height * layout.scale);
          const centerX = x + width / 2;
          const centerY = y + height / 2;
          const filled =
            element.backgroundColor !== "transparent" &&
            element.backgroundColor !== "none";
          return (
            <rect
              key={element.id}
              className={
                element.type === "frame"
                  ? "board-minimap-frame"
                  : "board-minimap-element"
              }
              x={x}
              y={y}
              width={width}
              height={height}
              fill={filled ? element.backgroundColor : "none"}
              stroke={engine.inkFor?.(element.strokeColor) ?? element.strokeColor}
              transform={
                element.rotation
                  ? `rotate(${(element.rotation * 180) / Math.PI} ${centerX} ${centerY})`
                  : undefined
              }
            />
          );
        })}
        <rect
          className="board-minimap-viewport"
          x={mapX(viewportBounds.x)}
          y={mapY(viewportBounds.y)}
          width={Math.max(1, viewportBounds.width * layout.scale)}
          height={Math.max(1, viewportBounds.height * layout.scale)}
        />
      </svg>
    </button>
  );
}
