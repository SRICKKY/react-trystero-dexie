import type {
  ArrowElement,
  ArrowType,
  LineElement,
  SketchElement,
} from "../../../types/element";
import { routeArrow } from "../geometry/elbow";

export const CLOSED_SHAPE_CYCLE = ["rectangle", "diamond", "ellipse"] as const;
export const LINEAR_SHAPE_CYCLE = ["line", "arrow"] as const;

type ClosedShape = (typeof CLOSED_SHAPE_CYCLE)[number];
type LinearShape = (typeof LINEAR_SHAPE_CYCLE)[number];

function nextIn<T extends string>(cycle: readonly T[], type: string): T | null {
  const index = cycle.indexOf(type as T);
  if (index < 0) return null;
  return cycle[(index + 1) % cycle.length]!;
}

export function nextClosedShapeTool(tool: string): ClosedShape | null {
  return nextIn(CLOSED_SHAPE_CYCLE, tool);
}

export function nextLinearTool(tool: string): LinearShape | null {
  return nextIn(LINEAR_SHAPE_CYCLE, tool);
}

export function cycleArrowType(arrowType: ArrowType): ArrowType {
  if (arrowType === "sharp") return "round";
  if (arrowType === "round") return "elbow";
  return "sharp";
}

export function cycleElementType(element: SketchElement): SketchElement | null {
  const closed = nextIn(CLOSED_SHAPE_CYCLE, element.type);
  if (closed) {
    return { ...element, type: closed };
  }

  const linear = nextIn(LINEAR_SHAPE_CYCLE, element.type);
  if (!linear) return null;

  if (linear === "arrow") {
    const line = element as LineElement;
    return routeArrow(
      {
        ...line,
        type: "arrow",
        startArrowhead: "none",
        endArrowhead: "arrow",
        startBinding: null,
        endBinding: null,
      },
      "elbow",
    );
  }

  const arrow = element as ArrowElement;
  return {
    id: arrow.id,
    type: "line",
    x: arrow.x,
    y: arrow.y,
    width: arrow.width,
    height: arrow.height,
    rotation: arrow.rotation,
    strokeColor: arrow.strokeColor,
    backgroundColor: arrow.backgroundColor,
    strokeWidth: arrow.strokeWidth,
    opacity: arrow.opacity,
    fillStyle: arrow.fillStyle,
    strokeStyle: arrow.strokeStyle,
    roughness: arrow.roughness,
    seed: arrow.seed,
    groupId: arrow.groupId,
    frameId: arrow.frameId,
    zIndex: arrow.zIndex,
    locked: arrow.locked,
    points: arrow.points,
  } satisfies LineElement;
}
