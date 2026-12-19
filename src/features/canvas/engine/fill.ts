import {
  FILL_DEFAULT_COLOR,
  isLinearElement,
  type DrawStyle,
  type Point,
  type SketchElement,
} from "../../../types/element";
import type { Bounds } from "../geometry/bounds";
import { pointInBounds } from "../geometry/bounds";

/** Axis-aligned boxes that can be subdivided by divider strokes. */
const PARTITIONABLE = new Set(["rectangle", "note", "frame", "embed"]);

/** Boxes whose bucket fill is split by interior divider strokes. */
export function isPartitionContainer(element: SketchElement): boolean {
  return PARTITIONABLE.has(element.type);
}

export function isFillable(element: SketchElement): boolean {
  return (
    element.type === "rectangle" ||
    element.type === "ellipse" ||
    element.type === "diamond" ||
    element.type === "note" ||
    element.type === "frame" ||
    element.type === "embed"
  );
}

export function resolveFillStyle(style: DrawStyle): {
  backgroundColor: string;
  fillStyle: DrawStyle["fillStyle"];
} {
  let backgroundColor = style.backgroundColor;
  let fillStyle = style.fillStyle;
  if (fillStyle === "none" || backgroundColor === "transparent") {
    backgroundColor = FILL_DEFAULT_COLOR;
    fillStyle = "solid";
  }
  return { backgroundColor, fillStyle };
}

export function filledElement(
  element: SketchElement,
  style: DrawStyle,
): SketchElement {
  const { backgroundColor, fillStyle } = resolveFillStyle(style);
  return { ...element, backgroundColor, fillStyle };
}

/**
 * When a box is split by vertical/horizontal lines (partitions), return the
 * cell that contains `point`. Returns null when there are no usable dividers
 * or the click is outside the container.
 */
export function partitionedCellBounds(
  container: SketchElement,
  point: Point,
  elements: readonly SketchElement[],
): Bounds | null {
  if (!PARTITIONABLE.has(container.type) || container.rotation) return null;

  const box: Bounds = {
    x: container.x,
    y: container.y,
    width: Math.max(1, container.width),
    height: Math.max(1, container.height),
  };
  if (!pointInBounds(point, box, 0)) return null;

  const edgeTol = Math.max(8, container.strokeWidth * 2);
  const coverRatio = 0.55;

  const verticalXs: number[] = [];
  const horizontalYs: number[] = [];

  for (const el of elements) {
    if (el.id === container.id) continue;
    if (!isLinearElement(el)) continue;
    if (el.points.length < 2) continue;

    const pts = el.points.map((p) => ({
      x: el.x + p.x,
      y: el.y + p.y,
    }));
    const vx = verticalDividerX(pts, box, edgeTol, coverRatio);
    if (vx != null) {
      verticalXs.push(vx);
      continue;
    }
    const hy = horizontalDividerY(pts, box, edgeTol, coverRatio);
    if (hy != null) {
      horizontalYs.push(hy);
    }
  }

  if (verticalXs.length === 0 && horizontalYs.length === 0) return null;

  const xs = uniqueSorted([box.x, ...verticalXs, box.x + box.width]);
  const ys = uniqueSorted([box.y, ...horizontalYs, box.y + box.height]);

  let cell: Bounds | null = null;
  for (let i = 0; i < xs.length - 1; i += 1) {
    for (let j = 0; j < ys.length - 1; j += 1) {
      const candidate: Bounds = {
        x: xs[i]!,
        y: ys[j]!,
        width: xs[i + 1]! - xs[i]!,
        height: ys[j + 1]! - ys[j]!,
      };
      if (candidate.width < 2 || candidate.height < 2) continue;
      if (pointInBounds(point, candidate, 0)) {
        cell = candidate;
        break;
      }
    }
    if (cell) break;
  }
  if (!cell) return null;

  // Same as the whole box → not a useful partition.
  if (
    nearlyEqual(cell.x, box.x) &&
    nearlyEqual(cell.y, box.y) &&
    nearlyEqual(cell.width, box.width) &&
    nearlyEqual(cell.height, box.height)
  ) {
    return null;
  }

  // Sit under strokes: flush to the outer box edge (covers rounded-corner
  // interiors) and slightly into divider centerlines.
  return flushCellBounds(cell, box);
}

/**
 * Raster flood bounds land a pixel or so inside the container's stroke, and
 * unevenly (rounding differs per side). Snap edges that sit against the
 * container's border onto it exactly; the fill clip handles rounded corners.
 * `whole` is true when every edge snapped, i.e. the cell is the entire box.
 */
export function snapCellToContainer(
  cell: Bounds,
  container: SketchElement,
): { cell: Bounds; whole: boolean } {
  const tol = Math.max(4, container.strokeWidth * 2 + 2);
  const boxRight = container.x + container.width;
  const boxBottom = container.y + container.height;
  let left = cell.x;
  let top = cell.y;
  let right = cell.x + cell.width;
  let bottom = cell.y + cell.height;
  const snapLeft = Math.abs(left - container.x) <= tol;
  const snapTop = Math.abs(top - container.y) <= tol;
  const snapRight = Math.abs(right - boxRight) <= tol;
  const snapBottom = Math.abs(bottom - boxBottom) <= tol;
  if (snapLeft) left = container.x;
  if (snapTop) top = container.y;
  if (snapRight) right = boxRight;
  if (snapBottom) bottom = boxBottom;
  return {
    cell: {
      x: left,
      y: top,
      width: Math.max(1, right - left),
      height: Math.max(1, bottom - top),
    },
    whole: snapLeft && snapTop && snapRight && snapBottom,
  };
}

/** Expand a partition cell so color meets borders without visible gaps. */
export function flushCellBounds(cell: Bounds, box: Bounds): Bounds {
  const intoDivider = 0;
  const intoOuter = 0;

  let left = cell.x;
  let top = cell.y;
  let right = cell.x + cell.width;
  let bottom = cell.y + cell.height;

  if (nearlyEqual(cell.x, box.x)) left = box.x - intoOuter;
  else left -= intoDivider;

  if (nearlyEqual(cell.y, box.y)) top = box.y - intoOuter;
  else top -= intoDivider;

  if (nearlyEqual(cell.x + cell.width, box.x + box.width)) {
    right = box.x + box.width + intoOuter;
  } else {
    right += intoDivider;
  }

  if (nearlyEqual(cell.y + cell.height, box.y + box.height)) {
    bottom = box.y + box.height + intoOuter;
  } else {
    bottom += intoDivider;
  }

  return {
    x: left,
    y: top,
    width: Math.max(1, right - left),
    height: Math.max(1, bottom - top),
  };
}

function verticalDividerX(
  pts: Point[],
  box: Bounds,
  edgeTol: number,
  coverRatio: number,
): number | null {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of pts) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
  }
  const w = maxX - minX;
  const h = maxY - minY;
  if (h < 4) return null;
  // Strictly vertical — slanted strokes must use raster flood fill.
  if (w > Math.max(3, h * 0.08)) return null;
  if (h < w * 4) return null;

  const x = (minX + maxX) / 2;
  if (x <= box.x + edgeTol || x >= box.x + box.width - edgeTol) return null;

  const cover = Math.min(maxY, box.y + box.height) - Math.max(minY, box.y);
  if (cover < box.height * coverRatio) return null;

  // Prefer dividers that reach near the top and bottom of the box.
  const topGap = Math.max(0, minY - box.y);
  const bottomGap = Math.max(0, box.y + box.height - maxY);
  if (topGap > edgeTol * 2 && bottomGap > edgeTol * 2 && cover < box.height * 0.85) {
    return null;
  }

  return x;
}

function horizontalDividerY(
  pts: Point[],
  box: Bounds,
  edgeTol: number,
  coverRatio: number,
): number | null {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of pts) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
  }
  const w = maxX - minX;
  const h = maxY - minY;
  if (w < 4) return null;
  // Strictly horizontal — slanted strokes must use raster flood fill.
  if (h > Math.max(3, w * 0.08)) return null;
  if (w < h * 4) return null;

  const y = (minY + maxY) / 2;
  if (y <= box.y + edgeTol || y >= box.y + box.height - edgeTol) return null;

  const cover = Math.min(maxX, box.x + box.width) - Math.max(minX, box.x);
  if (cover < box.width * coverRatio) return null;

  const leftGap = Math.max(0, minX - box.x);
  const rightGap = Math.max(0, box.x + box.width - maxX);
  if (leftGap > edgeTol * 2 && rightGap > edgeTol * 2 && cover < box.width * 0.85) {
    return null;
  }

  return y;
}

function uniqueSorted(values: number[]): number[] {
  const sorted = [...values].sort((a, b) => a - b);
  const out: number[] = [];
  for (const v of sorted) {
    if (out.length === 0 || Math.abs(out[out.length - 1]! - v) > 2) {
      out.push(v);
    }
  }
  return out;
}

function nearlyEqual(a: number, b: number): boolean {
  return Math.abs(a - b) < 1;
}

/** Linear elements that act as partition dividers for a container. */
export function partitionDividerElements(
  container: SketchElement,
  elements: readonly SketchElement[],
): SketchElement[] {
  if (!PARTITIONABLE.has(container.type) || container.rotation) return [];
  const box: Bounds = {
    x: container.x,
    y: container.y,
    width: Math.max(1, container.width),
    height: Math.max(1, container.height),
  };
  const edgeTol = Math.max(8, container.strokeWidth * 2);
  const coverRatio = 0.55;
  const out: SketchElement[] = [];
  for (const el of elements) {
    if (el.id === container.id) continue;
    if (!isLinearElement(el) || el.points.length < 2) continue;
    const pts = el.points.map((p) => ({
      x: el.x + p.x,
      y: el.y + p.y,
    }));
    if (
      verticalDividerX(pts, box, edgeTol, coverRatio) != null ||
      horizontalDividerY(pts, box, edgeTol, coverRatio) != null
    ) {
      out.push(el);
    }
  }
  return out;
}

/** Include bucket partition fills when their parent is being moved. */
export function idsMovedWithPartitionFills(
  selectedIds: Iterable<string>,
  elements: Map<string, SketchElement>,
): Set<string> {
  const ids = new Set(selectedIds);
  for (const el of elements.values()) {
    if (
      (el.type === "rectangle" || el.type === "freehand") &&
      el.fillParentId &&
      ids.has(el.fillParentId)
    ) {
      ids.add(el.id);
    }
  }
  return ids;
}

/** Keep fillClip aligned with the live parent bounds after transform. */
export function syncPartitionFillClips(
  elements: Map<string, SketchElement>,
  ids: Iterable<string>,
): string[] {
  const dirty: string[] = [];
  for (const id of ids) {
    const el = elements.get(id);
    if (
      !el ||
      (el.type !== "rectangle" && el.type !== "freehand") ||
      !el.fillParentId ||
      // Free-region fills (no clip) follow their own geometry, not a box.
      !el.fillClip
    ) {
      continue;
    }
    const parent = elements.get(el.fillParentId);
    if (!parent) continue;
    const roundness =
      parent.type === "rectangle" ? (parent.roundness ?? "round") : "sharp";
    const nextClip = {
      x: parent.x,
      y: parent.y,
      width: parent.width,
      height: parent.height,
      roundness,
    };
    const prev = el.fillClip;
    if (
      prev &&
      nearlyEqual(prev.x, nextClip.x) &&
      nearlyEqual(prev.y, nextClip.y) &&
      nearlyEqual(prev.width, nextClip.width) &&
      nearlyEqual(prev.height, nextClip.height) &&
      prev.roundness === nextClip.roundness
    ) {
      continue;
    }
    elements.set(id, { ...el, fillClip: nextClip });
    dirty.push(id);
  }
  return dirty;
}

/** zIndex so the fill sits above the container but under every barrier stroke. */
export function partitionFillZIndex(
  container: SketchElement,
  elements: readonly SketchElement[],
): number {
  const box = {
    x: container.x,
    y: container.y,
    width: Math.max(1, container.width),
    height: Math.max(1, container.height),
  };
  let minBarrierZ = Infinity;
  for (const el of elements) {
    if (el.id === container.id) continue;
    if (!isLinearElement(el) || el.points.length < 2) continue;
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const p of el.points) {
      minX = Math.min(minX, el.x + p.x);
      maxX = Math.max(maxX, el.x + p.x);
      minY = Math.min(minY, el.y + p.y);
      maxY = Math.max(maxY, el.y + p.y);
    }
    const overlaps =
      minX < box.x + box.width &&
      maxX > box.x &&
      minY < box.y + box.height &&
      maxY > box.y;
    if (!overlaps) continue;
    minBarrierZ = Math.min(minBarrierZ, el.zIndex);
  }
  if (Number.isFinite(minBarrierZ)) {
    if (minBarrierZ > container.zIndex) {
      return (container.zIndex + minBarrierZ) / 2;
    }
    return minBarrierZ - 1;
  }
  return container.zIndex + 1;
}
