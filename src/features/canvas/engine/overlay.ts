import type { Handle } from "../../../types/canvas";
import type { Point, SketchElement } from "../../../types/element";
import type { Camera, Viewport } from "../geometry/coordinates";
import { worldToScreen } from "../geometry/coordinates";
import {
  elementCenter,
  getAabb,
  getRotatedCorners,
  rotatePoint,
  type Bounds,
} from "../geometry/bounds";

const SELECTION_GAP = 6;
/** How far either side of the frame line still grabs that edge, in px. */
const EDGE_GRAB_TOLERANCE = 6;

interface SelectionFrame {
  bounds: Bounds;
  center: Point;
  rotation: number;
}

export interface HandleLayout {
  handle: Handle;
  world: Point;
  screen: Point;
}

export interface LinearPointLayout {
  elementId: string;
  pointIndex: number;
  world: Point;
  screen: Point;
}

export function getHandleLayout(
  selected: SketchElement[],
  camera: Camera,
  viewport: Viewport,
  frameRotation?: number,
): HandleLayout[] {
  const frame = getSelectionFrame(selected, frameRotation);
  if (!frame) return [];

  const { bounds, center, rotation } = frame;
  const gap = SELECTION_GAP / camera.zoom;
  const framePoint = (x: number, y: number) =>
    rotatePoint({ x: center.x + x, y: center.y + y }, center, rotation);

  const points: Array<{
    handle: Handle;
    world: Point;
    screen: Point;
  }> = [
    {
      handle: "nw",
      world: framePoint(-bounds.width / 2, -bounds.height / 2),
      screen: worldToScreen(
        framePoint(-bounds.width / 2 - gap, -bounds.height / 2 - gap),
        camera,
        viewport,
      ),
    },
    {
      handle: "ne",
      world: framePoint(bounds.width / 2, -bounds.height / 2),
      screen: worldToScreen(
        framePoint(bounds.width / 2 + gap, -bounds.height / 2 - gap),
        camera,
        viewport,
      ),
    },
    {
      handle: "se",
      world: framePoint(bounds.width / 2, bounds.height / 2),
      screen: worldToScreen(
        framePoint(bounds.width / 2 + gap, bounds.height / 2 + gap),
        camera,
        viewport,
      ),
    },
    {
      handle: "sw",
      world: framePoint(-bounds.width / 2, bounds.height / 2),
      screen: worldToScreen(
        framePoint(-bounds.width / 2 - gap, bounds.height / 2 + gap),
        camera,
        viewport,
      ),
    },
    {
      handle: "rotate",
      world: framePoint(0, -bounds.height / 2 - gap - 28 / camera.zoom),
      screen: worldToScreen(
        framePoint(0, -bounds.height / 2 - gap - 28 / camera.zoom),
        camera,
        viewport,
      ),
    },
  ];

  return points;
}

/**
 * Which side of the selection frame a screen point is on, if any. The whole
 * length of each side resizes in its own direction (n, e, s, w), so a box
 * can be stretched from anywhere along an edge, not only from a handle.
 * Corner handles are checked before this, so they keep the corners.
 */
export function hitSelectionEdge(
  selected: SketchElement[],
  camera: Camera,
  viewport: Viewport,
  screen: Point,
  frameRotation?: number,
): HandleLayout | null {
  const frame = getSelectionFrame(selected, frameRotation);
  if (!frame) return null;
  const { bounds, center, rotation } = frame;
  const screenCenter = worldToScreen(center, camera, viewport);
  // The pointer in the frame's own unrotated space, in screen pixels.
  const local = rotatePoint(screen, screenCenter, -rotation);
  const dx = local.x - screenCenter.x;
  const dy = local.y - screenCenter.y;
  const halfW = (bounds.width * camera.zoom) / 2 + SELECTION_GAP;
  const halfH = (bounds.height * camera.zoom) / 2 + SELECTION_GAP;
  const near = (value: number, line: number) =>
    Math.abs(value - line) <= EDGE_GRAB_TOLERANCE;
  const withinX = Math.abs(dx) <= halfW;
  const withinY = Math.abs(dy) <= halfH;

  let handle: Handle | null = null;
  if (withinX && near(dy, -halfH)) handle = "n";
  else if (withinX && near(dy, halfH)) handle = "s";
  else if (withinY && near(dx, halfW)) handle = "e";
  else if (withinY && near(dx, -halfW)) handle = "w";
  if (!handle) return null;

  const framePoint = (x: number, y: number) =>
    rotatePoint({ x: center.x + x, y: center.y + y }, center, rotation);
  const world =
    handle === "n"
      ? framePoint(0, -bounds.height / 2)
      : handle === "s"
        ? framePoint(0, bounds.height / 2)
        : handle === "e"
          ? framePoint(bounds.width / 2, 0)
          : framePoint(-bounds.width / 2, 0);
  return { handle, world, screen };
}

export function getLinearPointLayout(
  selected: SketchElement[],
  camera: Camera,
  viewport: Viewport,
): LinearPointLayout[] {
  // Points are edited one line at a time. In a group or multi-selection
  // (an entity box's divider, say) they'd only clutter the frame and let a
  // stray drag bend the line.
  if (selected.length !== 1) return [];
  return selected.flatMap((element) => {
    if (element.type !== "arrow" && element.type !== "line") return [];
    const center = elementCenter(element);
    return element.points.map((point, pointIndex) => {
      const world = rotatePoint(
        { x: element.x + point.x, y: element.y + point.y },
        center,
        element.rotation,
      );
      return {
        elementId: element.id,
        pointIndex,
        world,
        screen: worldToScreen(world, camera, viewport),
      };
    });
  });
}

export function renderSelectionOverlay(
  ctx: CanvasRenderingContext2D,
  selected: SketchElement[],
  camera: Camera,
  viewport: Viewport,
  options?: { handles?: boolean; frameRotation?: number },
): void {
  const frame = getSelectionFrame(selected, options?.frameRotation);
  if (!frame) return;
  const { bounds, center, rotation } = frame;
  const screenCenter = worldToScreen(center, camera, viewport);
  const w = bounds.width * camera.zoom;
  const h = bounds.height * camera.zoom;

  ctx.save();
  ctx.strokeStyle = "#0d9488";
  ctx.lineWidth = 1.5;
  ctx.setLineDash(options?.handles === false ? [5, 4] : []);
  ctx.translate(screenCenter.x, screenCenter.y);
  ctx.rotate(rotation);
  ctx.strokeRect(
    -w / 2 - SELECTION_GAP,
    -h / 2 - SELECTION_GAP,
    w + SELECTION_GAP * 2,
    h + SELECTION_GAP * 2,
  );
  ctx.setLineDash([]);

  if (options?.handles === false) {
    ctx.restore();
    return;
  }

  ctx.restore();

  const handles = getHandleLayout(
    selected,
    camera,
    viewport,
    options?.frameRotation,
  );
  for (const handle of handles) {
    if (handle.handle === "rotate") {
      ctx.save();
      ctx.fillStyle = "#fffcf7";
      ctx.strokeStyle = "#0d9488";
      ctx.beginPath();
      ctx.arc(handle.screen.x, handle.screen.y, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      continue;
    }
    ctx.save();
    ctx.fillStyle = "#fffcf7";
    ctx.strokeStyle = "#0d9488";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(handle.screen.x - 5, handle.screen.y - 5, 10, 10, 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  for (const point of getLinearPointLayout(selected, camera, viewport)) {
    ctx.save();
    ctx.fillStyle = "#fffcf7";
    ctx.strokeStyle = "#0d9488";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(point.screen.x, point.screen.y, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}

function getSelectionFrame(
  selected: SketchElement[],
  frameRotation?: number,
): SelectionFrame | null {
  if (selected.length === 0) return null;
  if (selected.length === 1) {
    const element = selected[0]!;
    if (element.type === "arrow" || element.type === "line") {
      if (element.points.length === 0) return null;
      const padding = element.strokeWidth / 2;
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const point of element.points) {
        const x = element.x + point.x;
        const y = element.y + point.y;
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
        minY = Math.min(minY, y);
        maxY = Math.max(maxY, y);
      }
      const bounds = {
        x: minX - padding,
        y: minY - padding,
        width: Math.max(1, maxX - minX + padding * 2),
        height: Math.max(1, maxY - minY + padding * 2),
      };
      const localCenter = {
        x: bounds.x + bounds.width / 2,
        y: bounds.y + bounds.height / 2,
      };
      return {
        bounds,
        center: rotatePoint(
          localCenter,
          elementCenter(element),
          element.rotation,
        ),
        rotation: element.rotation,
      };
    }
    const bounds = getAabb(element);
    return {
      bounds,
      center: {
        x: bounds.x + bounds.width / 2,
        y: bounds.y + bounds.height / 2,
      },
      rotation: element.rotation,
    };
  }

  const sharedRotation = selected[0]!.rotation;
  const rotation =
    frameRotation ??
    (selected.every((element) => element.rotation === sharedRotation)
      ? sharedRotation
      : 0);
  const origin = { x: 0, y: 0 };
  const points = selected
    .flatMap(getRotatedCorners)
    .map((point) => rotatePoint(point, origin, -rotation));
  const bounds = boundsFromPoints(points);
  if (!bounds) return null;
  const center = rotatePoint(
    {
      x: bounds.x + bounds.width / 2,
      y: bounds.y + bounds.height / 2,
    },
    origin,
    rotation,
  );
  return {
    bounds: {
      x: center.x - bounds.width / 2,
      y: center.y - bounds.height / 2,
      width: bounds.width,
      height: bounds.height,
    },
    center,
    rotation,
  };
}

function boundsFromPoints(points: Point[]): Bounds | null {
  if (points.length === 0) return null;
  let x = Infinity;
  let y = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const point of points) {
    x = Math.min(x, point.x);
    y = Math.min(y, point.y);
    right = Math.max(right, point.x);
    bottom = Math.max(bottom, point.y);
  }
  return { x, y, width: right - x, height: bottom - y };
}

export function renderMarquee(
  ctx: CanvasRenderingContext2D,
  start: Point,
  current: Point,
  camera: Camera,
  viewport: Viewport,
): void {
  const a = worldToScreen(start, camera, viewport);
  const b = worldToScreen(current, camera, viewport);
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  const w = Math.abs(b.x - a.x);
  const h = Math.abs(b.y - a.y);
  ctx.save();
  ctx.fillStyle = "rgba(15, 118, 110, 0.08)";
  ctx.strokeStyle = "#0f766e";
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 3]);
  ctx.fillRect(x, y, w, h);
  ctx.strokeRect(x, y, w, h);
  ctx.restore();
}

export function renderLasso(
  ctx: CanvasRenderingContext2D,
  points: Point[],
  camera: Camera,
  viewport: Viewport,
): void {
  if (points.length === 0) return;
  ctx.save();
  ctx.fillStyle = "rgba(15, 118, 110, 0.08)";
  ctx.strokeStyle = "#0f766e";
  ctx.lineWidth = 1.5;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.setLineDash([5, 4]);
  ctx.beginPath();
  const first = worldToScreen(points[0]!, camera, viewport);
  ctx.moveTo(first.x, first.y);
  for (let i = 1; i < points.length; i++) {
    const p = worldToScreen(points[i]!, camera, viewport);
    ctx.lineTo(p.x, p.y);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

export type LaserPoint = { x: number; y: number; t: number };
export const LASER_FADE_MS = 900;

export function pruneLaserTrail(
  points: LaserPoint[],
  now: number,
): LaserPoint[] {
  return points.filter((p) => now - p.t < LASER_FADE_MS);
}

export function renderLaserTrail(
  ctx: CanvasRenderingContext2D,
  points: LaserPoint[],
  camera: Camera,
  viewport: Viewport,
  now: number,
): void {
  if (points.length < 2) return;
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    const alpha = Math.max(0, 1 - (now - b.t) / LASER_FADE_MS);
    if (alpha <= 0) continue;
    const sa = worldToScreen(a, camera, viewport);
    const sb = worldToScreen(b, camera, viewport);
    ctx.strokeStyle = `rgba(225, 29, 72, ${alpha * 0.92})`;
    ctx.lineWidth = 3 + 7 * alpha;
    ctx.beginPath();
    ctx.moveTo(sa.x, sa.y);
    ctx.lineTo(sb.x, sb.y);
    ctx.stroke();
  }
  ctx.restore();
}
