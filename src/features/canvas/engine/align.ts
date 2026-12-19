import type { Bounds } from "../geometry/bounds";

/** World units between grid lines. Every fifth line is drawn stronger. */
export const GRID_SIZE = 20;
export const GRID_MAJOR_EVERY = 5;

/** Screen pixels within which a moved edge or centre snaps to another. */
export const ALIGN_THRESHOLD_PX = 8;

/** A guide line drawn while an edge or centre is aligned, in world units. */
export type AlignGuide =
  | { axis: "x"; x: number; y1: number; y2: number }
  | { axis: "y"; y: number; x1: number; x2: number };

export function snapToGrid(value: number, size = GRID_SIZE): number {
  return Math.round(value / size) * size;
}

function xLines(box: Bounds): number[] {
  return [box.x, box.x + box.width / 2, box.x + box.width];
}

function yLines(box: Bounds): number[] {
  return [box.y, box.y + box.height / 2, box.y + box.height];
}

type AxisMatch = { offset: number; target: number; others: Bounds[] };

/**
 * The smallest shift that lines one of `lines` (left, centre, right or top,
 * middle, bottom) up with the same lines on another shape, within
 * `threshold`. Every shape sharing that line is kept, for the guide.
 */
function closestOnAxis(
  lines: number[],
  targets: Bounds[],
  targetLines: (box: Bounds) => number[],
  threshold: number,
): AxisMatch | null {
  let best: AxisMatch | null = null;
  for (const target of targets) {
    for (const value of targetLines(target)) {
      for (const line of lines) {
        const offset = value - line;
        if (Math.abs(offset) > threshold) continue;
        if (!best || Math.abs(offset) < Math.abs(best.offset) - 0.01) {
          best = { offset, target: value, others: [target] };
        } else if (Math.abs(offset - best.offset) <= 0.01) {
          best.others.push(target);
        }
      }
    }
  }
  return best;
}

/**
 * Where a selection being moved should sit so its edges or centre line up
 * with other shapes: the corrected offset per axis, or null for an axis that
 * found nothing within `threshold`, plus guide lines through the matches.
 */
export function alignMovingBounds(
  moving: Bounds,
  others: Bounds[],
  threshold: number,
): { dx: number | null; dy: number | null; guides: AlignGuide[] } {
  const x = closestOnAxis(xLines(moving), others, xLines, threshold);
  const y = closestOnAxis(yLines(moving), others, yLines, threshold);
  const placed: Bounds = {
    ...moving,
    x: moving.x + (x?.offset ?? 0),
    y: moving.y + (y?.offset ?? 0),
  };
  const guides: AlignGuide[] = [];
  if (x) {
    const boxes = [placed, ...x.others];
    guides.push({
      axis: "x",
      x: x.target,
      y1: Math.min(...boxes.map((box) => box.y)),
      y2: Math.max(...boxes.map((box) => box.y + box.height)),
    });
  }
  if (y) {
    const boxes = [placed, ...y.others];
    guides.push({
      axis: "y",
      y: y.target,
      x1: Math.min(...boxes.map((box) => box.x)),
      x2: Math.max(...boxes.map((box) => box.x + box.width)),
    });
  }
  return { dx: x ? x.offset : null, dy: y ? y.offset : null, guides };
}
