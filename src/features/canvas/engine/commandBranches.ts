import type { Point } from "../../../types/element";

/** Shapes a selected shape can branch into, besides an entity. */
export type BranchShape = "rectangle" | "ellipse" | "diamond";
export type CommandBranchId = "entity" | BranchShape;

const SHAPE_LABELS: Record<BranchShape, string> = {
  rectangle: "Rectangle",
  ellipse: "Ellipse",
  diamond: "Diamond",
};

/**
 * Entity first, then the two shapes the source isn't: a rectangle offers an
 * ellipse and a diamond, an ellipse a rectangle and a diamond, and so on.
 */
export function commandBranchesFor(
  source: BranchShape,
): Array<{ id: CommandBranchId; label: string }> {
  const shapes = (Object.keys(SHAPE_LABELS) as BranchShape[]).filter(
    (shape) => shape !== source,
  );
  return [
    { id: "entity", label: "Entity" },
    ...shapes.map((shape) => ({ id: shape, label: SHAPE_LABELS[shape] })),
  ];
}

export interface CommandBranchItem {
  id: CommandBranchId;
  label: string;
  center: Point;
  radius: number;
}

export interface CommandBranchLayout {
  origin: Point;
  items: CommandBranchItem[];
}

const RADIUS = 22;
const SPREAD = 78;
const REACH = 112;

/** Three buttons fanning out to the right of a shape, in screen pixels. */
export function layoutCommandBranches(
  origin: Point,
  source: BranchShape,
): CommandBranchLayout {
  return {
    origin,
    items: commandBranchesFor(source).map((branch, index) => ({
      id: branch.id,
      label: branch.label,
      radius: RADIUS,
      center: {
        x: origin.x + REACH,
        y: origin.y + (index - 1) * SPREAD,
      },
    })),
  };
}

export function hitCommandBranch(
  layout: CommandBranchLayout,
  screen: Point,
): CommandBranchId | null {
  for (const item of layout.items) {
    if (
      Math.hypot(screen.x - item.center.x, screen.y - item.center.y) <=
      item.radius + 4
    ) {
      return item.id;
    }
  }
  return null;
}

export function drawCommandBranches(
  ctx: CanvasRenderingContext2D,
  layout: CommandBranchLayout,
): void {
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = "#52525b";
  ctx.lineWidth = 1.5;
  for (const item of layout.items) {
    const dy = item.center.y - layout.origin.y;
    ctx.beginPath();
    ctx.moveTo(layout.origin.x, layout.origin.y);
    ctx.quadraticCurveTo(
      layout.origin.x + 40,
      layout.origin.y + dy * 0.25,
      item.center.x - item.radius,
      item.center.y,
    );
    ctx.stroke();
  }

  ctx.beginPath();
  ctx.arc(layout.origin.x, layout.origin.y, 5, 0, Math.PI * 2);
  ctx.fillStyle = "#2563eb";
  ctx.fill();

  ctx.font = "15px Geist, ui-sans-serif, system-ui, sans-serif";
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  for (const item of layout.items) {
    ctx.beginPath();
    ctx.arc(item.center.x, item.center.y, item.radius, 0, Math.PI * 2);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = "#d4d4d8";
    ctx.stroke();
    drawBranchIcon(ctx, item.id, item.center);
    ctx.fillStyle = "#3f3f46";
    ctx.fillText(item.label, item.center.x + item.radius + 12, item.center.y);
  }
  ctx.restore();
}

function drawBranchIcon(
  ctx: CanvasRenderingContext2D,
  id: CommandBranchId,
  center: Point,
): void {
  ctx.save();
  ctx.translate(center.x, center.y);
  ctx.strokeStyle = "#27272a";
  ctx.fillStyle = "#27272a";
  ctx.lineWidth = 1.4;
  ctx.lineCap = "round";
  if (id === "entity") {
    // A table: a box with a header row and two field lines.
    ctx.strokeRect(-8, -8, 16, 16);
    ctx.beginPath();
    ctx.moveTo(-8, -3);
    ctx.lineTo(8, -3);
    ctx.moveTo(-5, 1.5);
    ctx.lineTo(3, 1.5);
    ctx.moveTo(-5, 5);
    ctx.lineTo(1, 5);
    ctx.stroke();
  } else if (id === "rectangle") {
    ctx.beginPath();
    ctx.roundRect(-8, -7, 16, 14, 3);
    ctx.stroke();
  } else if (id === "ellipse") {
    ctx.beginPath();
    ctx.ellipse(0, 0, 8.5, 7, 0, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(0, -8.5);
    ctx.lineTo(8.5, 0);
    ctx.lineTo(0, 8.5);
    ctx.lineTo(-8.5, 0);
    ctx.closePath();
    ctx.stroke();
  }
  ctx.restore();
}
