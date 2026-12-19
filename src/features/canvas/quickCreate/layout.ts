import type {
  DiamondElement,
  EllipseElement,
  RectangleElement,
  SketchElement,
} from "../../../types/element";
import { getRotatedCorners } from "../geometry/bounds";
import type { Bounds } from "../geometry/bounds";

export type QuickCreateDirection = "up" | "right" | "down" | "left";
export type QuickCreateShape =
  | RectangleElement
  | DiamondElement
  | EllipseElement;

export interface QuickCreatePlacement {
  direction: QuickCreateDirection;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
}

export interface QuickCreateLayoutConfig {
  gap: number;
  siblingSpacing?: number;
  gridSize?: number;
  maxAttempts?: number;
}

interface LayoutInput {
  source: QuickCreateShape;
  direction: QuickCreateDirection;
  existingElements: readonly SketchElement[];
  pendingGhosts: readonly QuickCreatePlacement[];
  successorCounts?: Record<QuickCreateDirection, number>;
  config?: Partial<QuickCreateLayoutConfig>;
  collisionIndex?: QuickCreateCollisionIndex;
}

export interface QuickCreateCollisionIndex {
  intersects(bounds: Bounds, additionalBounds?: readonly Bounds[]): boolean;
}

const DEFAULT_GAP = 88;
const DEFAULT_MAX_ATTEMPTS = 32;
const COLLISION_CELL_SIZE = 256;
const MAX_INDEXED_CELLS = 4096;

class CollisionIndex {
  private readonly cells = new Map<string, Bounds[]>();
  private readonly oversized: Bounds[] = [];

  insert(bounds: Bounds): void {
    const range = this.cellRange(bounds);
    if (
      (range.maxX - range.minX + 1) * (range.maxY - range.minY + 1) >
      MAX_INDEXED_CELLS
    ) {
      this.oversized.push(bounds);
      return;
    }

    for (let x = range.minX; x <= range.maxX; x++) {
      for (let y = range.minY; y <= range.maxY; y++) {
        const key = `${x},${y}`;
        const bucket = this.cells.get(key);
        if (bucket) bucket.push(bounds);
        else this.cells.set(key, [bounds]);
      }
    }
  }

  intersects(
    bounds: Bounds,
    additionalBounds: readonly Bounds[] = [],
  ): boolean {
    for (const candidate of additionalBounds) {
      if (boundsOverlap(bounds, candidate)) return true;
    }
    const range = this.cellRange(bounds);
    const candidates = new Set(this.oversized);
    if (
      (range.maxX - range.minX + 1) * (range.maxY - range.minY + 1) >
      MAX_INDEXED_CELLS
    ) {
      for (const bucket of this.cells.values()) {
        for (const candidate of bucket) candidates.add(candidate);
      }
    } else {
      for (let x = range.minX; x <= range.maxX; x++) {
        for (let y = range.minY; y <= range.maxY; y++) {
          for (const candidate of this.cells.get(`${x},${y}`) ?? []) {
            candidates.add(candidate);
          }
        }
      }
    }
    for (const candidate of candidates) {
      if (boundsOverlap(bounds, candidate)) return true;
    }
    return false;
  }

  private cellRange(bounds: Bounds) {
    return {
      minX: Math.floor(bounds.x / COLLISION_CELL_SIZE),
      minY: Math.floor(bounds.y / COLLISION_CELL_SIZE),
      maxX: Math.floor((bounds.x + bounds.width) / COLLISION_CELL_SIZE),
      maxY: Math.floor((bounds.y + bounds.height) / COLLISION_CELL_SIZE),
    };
  }
}

export function computeGhostPlacements({
  source,
  direction,
  existingElements,
  pendingGhosts,
  successorCounts,
  config,
  collisionIndex,
}: LayoutInput): QuickCreatePlacement[] {
  const sameDirection = pendingGhosts.filter(
    (ghost) => ghost.direction === direction,
  );
  const otherDirection = pendingGhosts.filter(
    (ghost) => ghost.direction !== direction,
  );
  const sourceBounds = elementBounds(source);
  const sourceCenter = centerOf(sourceBounds);
  const horizontal = direction === "left" || direction === "right";
  const perpendicularSize = horizontal ? source.height : source.width;
  const spacing = Math.max(
    config?.siblingSpacing ?? 0,
    perpendicularSize + 24,
  );
  const gap = Math.max(0, config?.gap ?? DEFAULT_GAP);
  const maxAttempts = Math.max(1, config?.maxAttempts ?? DEFAULT_MAX_ATTEMPTS);
  const successorCount =
    successorCounts?.[direction] ??
    connectedSuccessors(source, direction, existingElements).length;
  const offsets = centeredOffsets(
    sameDirection.length + successorCount + 1,
    spacing,
  );

  const obstacles =
    collisionIndex ?? createQuickCreateCollisionIndex(source, existingElements);
  const additionalBounds = otherDirection.map(placementBounds);

  const placements: QuickCreatePlacement[] = [];
  for (let index = 0; index < sameDirection.length + 1; index++) {
    const preferredOffset = offsets[index] ?? 0;
    let placed: QuickCreatePlacement | null = null;
    for (let gapStep = 0; !placed; gapStep++) {
      for (let attempt = 0; attempt < maxAttempts && !placed; attempt++) {
        const offset =
          preferredOffset + alternatingOffset(attempt) * (spacing / 2);
        const candidate = makePlacement(
          source,
          direction,
          sourceCenter,
          gap + gapStep * (spacing / 2),
          horizontal ? 0 : offset,
          horizontal ? offset : 0,
          config?.gridSize,
        );
        const bounds = placementBounds(candidate);
        if (obstacles.intersects(bounds, additionalBounds)) continue;
        additionalBounds.push(bounds);
        placed = candidate;
      }
    }
    placements.push(placed);
  }

  return placements;
}

export function createQuickCreateCollisionIndex(
  source: QuickCreateShape,
  existingElements: readonly SketchElement[],
): QuickCreateCollisionIndex {
  const index = new CollisionIndex();
  for (const element of existingElements) {
    if (!isLayoutObstacle(element, source)) continue;
    index.insert(elementBounds(element));
  }
  return index;
}

export function countConnectedSuccessors(
  source: QuickCreateShape,
  elements: readonly SketchElement[],
): Record<QuickCreateDirection, number> {
  const byId = new Map(elements.map((element) => [element.id, element]));
  const sourceCenter = centerOf(elementBounds(source));
  const successors: Record<QuickCreateDirection, Set<string>> = {
    up: new Set(),
    right: new Set(),
    down: new Set(),
    left: new Set(),
  };
  for (const element of elements) {
    if (element.type !== "arrow") continue;
    let targetId: string | null = null;
    if (element.startBinding?.elementId === source.id) {
      targetId = element.endBinding?.elementId ?? null;
    } else if (element.endBinding?.elementId === source.id) {
      targetId = element.startBinding?.elementId ?? null;
    }
    if (!targetId) continue;
    const target = byId.get(targetId);
    if (!target || !isQuickCreateShape(target)) continue;
    const direction = directionBetween(
      sourceCenter,
      centerOf(elementBounds(target)),
    );
    successors[direction].add(target.id);
  }
  return {
    up: successors.up.size,
    right: successors.right.size,
    down: successors.down.size,
    left: successors.left.size,
  };
}

function makePlacement(
  source: QuickCreateShape,
  direction: QuickCreateDirection,
  sourceCenter: { x: number; y: number },
  gap: number,
  offsetX: number,
  offsetY: number,
  gridSize?: number,
): QuickCreatePlacement {
  const sourceBounds = elementBounds(source);
  const targetBoundsWidth =
    Math.abs(Math.cos(source.rotation)) * source.width +
    Math.abs(Math.sin(source.rotation)) * source.height;
  const targetBoundsHeight =
    Math.abs(Math.sin(source.rotation)) * source.width +
    Math.abs(Math.cos(source.rotation)) * source.height;
  let centerX = sourceCenter.x + offsetX;
  let centerY = sourceCenter.y + offsetY;
  if (direction === "right") {
    centerX = sourceBounds.x + sourceBounds.width + gap + targetBoundsWidth / 2;
  } else if (direction === "left") {
    centerX = sourceBounds.x - gap - targetBoundsWidth / 2;
  } else if (direction === "down") {
    centerY = sourceBounds.y + sourceBounds.height + gap + targetBoundsHeight / 2;
  } else {
    centerY = sourceBounds.y - gap - targetBoundsHeight / 2;
  }
  centerX += offsetX;
  centerY += offsetY;
  if (gridSize && gridSize > 0) {
    centerX = Math.round(centerX / gridSize) * gridSize;
    centerY = Math.round(centerY / gridSize) * gridSize;
  }

  return {
    direction,
    x: centerX - source.width / 2,
    y: centerY - source.height / 2,
    width: source.width,
    height: source.height,
    rotation: source.rotation,
  };
}

function centeredOffsets(count: number, spacing: number): number[] {
  return Array.from(
    { length: count },
    (_, index) => (index - (count - 1) / 2) * spacing,
  );
}

function alternatingOffset(index: number): number {
  if (index === 0) return 0;
  const magnitude = Math.ceil(index / 2);
  return index % 2 === 1 ? magnitude : -magnitude;
}

function connectedSuccessors(
  source: QuickCreateShape,
  direction: QuickCreateDirection,
  elements: readonly SketchElement[],
): SketchElement[] {
  const byId = new Map(elements.map((element) => [element.id, element]));
  const sourceCenter = centerOf(elementBounds(source));
  const successors = new Map<string, SketchElement>();
  for (const element of elements) {
    if (element.type !== "arrow") continue;
    let targetId: string | null = null;
    if (element.startBinding?.elementId === source.id) {
      targetId = element.endBinding?.elementId ?? null;
    } else if (element.endBinding?.elementId === source.id) {
      targetId = element.startBinding?.elementId ?? null;
    }
    if (!targetId) continue;
    const target = byId.get(targetId);
    if (
      !target ||
      (target.type !== "rectangle" &&
        target.type !== "diamond" &&
        target.type !== "ellipse")
    ) {
      continue;
    }
    if (
      directionBetween(sourceCenter, centerOf(elementBounds(target))) ===
      direction
    ) {
      successors.set(target.id, target);
    }
  }
  return [...successors.values()];
}

function isQuickCreateShape(
  element: SketchElement,
): element is QuickCreateShape {
  return (
    element.type === "rectangle" ||
    element.type === "diamond" ||
    element.type === "ellipse"
  );
}

function directionBetween(
  from: { x: number; y: number },
  to: { x: number; y: number },
): QuickCreateDirection {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? "right" : "left";
  return dy >= 0 ? "down" : "up";
}

function isLayoutObstacle(
  element: SketchElement,
  source: QuickCreateShape,
): boolean {
  if (element.id === source.id || element.type === "frame") return false;
  if (
    element.type === "line" ||
    element.type === "arrow" ||
    element.type === "freehand"
  ) {
    return false;
  }
  if (element.type === "text" && element.containerId === source.id) return false;
  return true;
}

function placementBounds(placement: QuickCreatePlacement): Bounds {
  const rotated = getRotatedCorners({
    ...placement,
    id: "",
    type: "rectangle",
    strokeColor: "",
    backgroundColor: "",
    strokeWidth: 0,
    opacity: 1,
    fillStyle: "none",
    strokeStyle: "solid",
    roughness: 0,
    seed: 0,
    groupId: null,
    zIndex: 0,
    locked: false,
  });
  return boundsFromPoints(rotated);
}

function elementBounds(element: SketchElement): Bounds {
  return boundsFromPoints(getRotatedCorners(element));
}

function boundsFromPoints(points: { x: number; y: number }[]): Bounds {
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  return {
    x: minX,
    y: minY,
    width: Math.max(1, Math.max(...xs) - minX),
    height: Math.max(1, Math.max(...ys) - minY),
  };
}

function centerOf(bounds: Bounds): { x: number; y: number } {
  return {
    x: bounds.x + bounds.width / 2,
    y: bounds.y + bounds.height / 2,
  };
}

function boundsOverlap(a: Bounds, b: Bounds): boolean {
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  );
}
