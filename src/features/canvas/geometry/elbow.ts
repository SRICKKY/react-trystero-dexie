import type {
  ArrowElement,
  ArrowType,
  ArrowRouting,
  Binding,
  Point,
  Roundness,
} from "../../../types/element";

export type ElbowHeading = "n" | "s" | "e" | "w";
export type SnapSide = ElbowHeading | "center";

export function arrowTypeOf(element: {
  arrowType?: ArrowType;
  routing?: ArrowRouting;
}): ArrowType {
  return element.arrowType ?? (element.routing === "elbow" ? "elbow" : "round");
}

/** Same idea as Excalidraw `BASE_PADDING`: leave/enter perpendicular by this much. */
export const ELBOW_STUB = 36;

const ALIGN = 2;

export function isElbowArrow(element: {
  type: string;
  arrowType?: ArrowType;
  routing?: ArrowRouting;
}): boolean {
  return element.type === "arrow" && arrowTypeOf(element) === "elbow";
}

export function elbowCornerRadius(element: {
  roundness?: Roundness;
  strokeWidth: number;
}): number {
  const kind = element.roundness ?? "round";
  if (kind === "sharp") return 0;
  if (kind === "soft") return Math.max(36, element.strokeWidth * 14);
  return Math.max(22, element.strokeWidth * 9);
}

/** SVG `d` for an orthogonal polyline with quadratic elbow corners. */
export function elbowPathD(points: Point[], radius: number): string {
  if (points.length === 0) return "";
  const start = points[0]!;
  if (points.length === 1) {
    return `M ${start.x} ${start.y} L ${start.x + 0.1} ${start.y}`;
  }
  if (points.length === 2 || radius <= 0) {
    return `M ${start.x} ${start.y} ${points
      .slice(1)
      .map((p) => `L ${p.x} ${p.y}`)
      .join(" ")}`;
  }
  const parts = [`M ${start.x} ${start.y}`];
  for (let i = 1; i < points.length - 1; i++) {
    const prev = points[i - 1]!;
    const curr = points[i]!;
    const next = points[i + 1]!;
    const inLen = Math.hypot(curr.x - prev.x, curr.y - prev.y);
    const outLen = Math.hypot(next.x - curr.x, next.y - curr.y);
    const r = Math.min(radius, inLen / 2, outLen / 2);
    if (r <= 0.5) {
      parts.push(`L ${curr.x} ${curr.y}`);
      continue;
    }
    parts.push(
      `L ${curr.x - ((curr.x - prev.x) / inLen) * r} ${curr.y - ((curr.y - prev.y) / inLen) * r}`,
    );
    parts.push(
      `Q ${curr.x} ${curr.y} ${curr.x + ((next.x - curr.x) / outLen) * r} ${curr.y + ((next.y - curr.y) / outLen) * r}`,
    );
  }
  const end = points[points.length - 1]!;
  parts.push(`L ${end.x} ${end.y}`);
  return parts.join(" ");
}

export function headingFromSide(
  side: SnapSide | undefined,
): ElbowHeading | undefined {
  if (side === "n" || side === "s" || side === "e" || side === "w") return side;
  return undefined;
}

export function sideOfPoint(
  box: { x: number; y: number; width: number; height: number },
  point: Point,
): ElbowHeading {
  const distN = Math.abs(point.y - box.y);
  const distS = Math.abs(point.y - (box.y + box.height));
  const distW = Math.abs(point.x - box.x);
  const distE = Math.abs(point.x - (box.x + box.width));
  const min = Math.min(distN, distS, distW, distE);
  if (min === distE) return "e";
  if (min === distW) return "w";
  if (min === distN) return "n";
  return "s";
}

function inferHeading(from: Point, to: Point): ElbowHeading {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? "e" : "w";
  return dy >= 0 ? "s" : "n";
}

function headingVector(heading: ElbowHeading): Point {
  switch (heading) {
    case "n":
      return { x: 0, y: -1 };
    case "s":
      return { x: 0, y: 1 };
    case "e":
      return { x: 1, y: 0 };
    case "w":
      return { x: -1, y: 0 };
  }
}

function isHorizontal(heading: ElbowHeading): boolean {
  return heading === "e" || heading === "w";
}

function stubLength(available: number): number {
  if (!Number.isFinite(available) || available <= 0) return ELBOW_STUB;
  if (available >= ELBOW_STUB * 2 + 20) return ELBOW_STUB;
  return Math.max(8, Math.round(available / 3));
}

function availableAlong(
  from: Point,
  to: Point,
  start: ElbowHeading,
  end: ElbowHeading,
): number {
  if (isHorizontal(start) && isHorizontal(end)) {
    return Math.abs(to.x - from.x);
  }
  if (!isHorizontal(start) && !isHorizontal(end)) {
    return Math.abs(to.y - from.y);
  }
  return Math.min(Math.abs(to.x - from.x), Math.abs(to.y - from.y));
}

/**
 * Orthogonal polyline that leaves `from` and arrives at `to` perpendicular
 * to the bound sides, with a short stub so siblings share one spine.
 */
/**
 * Extra length for the first and last runs. An end attached partway along a
 * diamond or ellipse sits inside its bounding box; the run must clear the
 * box before turning, or it cuts across the shape.
 */
export type EndClearance = { start: number; end: number };
const NO_CLEARANCE: EndClearance = { start: 0, end: 0 };

export function elbowPoints(
  from: Point,
  to: Point,
  startSide?: SnapSide,
  endSide?: SnapSide,
  clearance: EndClearance = NO_CLEARANCE,
): Point[] {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (Math.abs(dx) < ALIGN && Math.abs(dy) < ALIGN) {
    return [from, to];
  }
  if (Math.abs(dx) < ALIGN || Math.abs(dy) < ALIGN) {
    return [from, to];
  }

  const startH = headingFromSide(startSide) ?? inferHeading(from, to);
  const endH = headingFromSide(endSide) ?? inferHeading(to, from);
  const stub = stubLength(availableAlong(from, to, startH, endH));
  const sv = headingVector(startH);
  const ev = headingVector(endH);
  const startStub = stub + clearance.start;
  const endStub = stub + clearance.end;
  const startDongle = {
    x: from.x + sv.x * startStub,
    y: from.y + sv.y * startStub,
  };
  const endDongle = { x: to.x + ev.x * endStub, y: to.y + ev.y * endStub };
  const mid = connectDongles(startDongle, endDongle, startH, endH);
  return collapse([from, startDongle, ...mid, endDongle, to]);
}

function connectDongles(
  a: Point,
  b: Point,
  startH: ElbowHeading,
  endH: ElbowHeading,
): Point[] {
  const startHori = isHorizontal(startH);
  const endHori = isHorizontal(endH);

  if (startHori && endHori) {
    if (startH === endH) {
      const x = startH === "e" ? Math.max(a.x, b.x) : Math.min(a.x, b.x);
      return [
        { x, y: a.y },
        { x, y: b.y },
      ];
    }
    const goingEast = startH === "e";
    const canDrop = goingEast ? a.x <= b.x + ALIGN : a.x >= b.x - ALIGN;
    const spineX = canDrop ? a.x : (a.x + b.x) / 2;
    return [{ x: spineX, y: b.y }];
  }

  if (!startHori && !endHori) {
    if (startH === endH) {
      const y = startH === "s" ? Math.max(a.y, b.y) : Math.min(a.y, b.y);
      return [
        { x: a.x, y },
        { x: b.x, y },
      ];
    }
    const goingSouth = startH === "s";
    const canCross = goingSouth ? a.y <= b.y + ALIGN : a.y >= b.y - ALIGN;
    const spineY = canCross ? a.y : (a.y + b.y) / 2;
    return [{ x: b.x, y: spineY }];
  }

  // One horizontal and one vertical heading: a single corner. Prefer the
  // corner that carries on in the start direction, unless that would double
  // back over the start stub or come at the end from the wrong side (and so
  // run through the shape); the other corner never does.
  if (startHori) {
    const ahead = startH === "e" ? b.x >= a.x - ALIGN : b.x <= a.x + ALIGN;
    const intoEnd = endH === "s" ? a.y >= b.y - ALIGN : a.y <= b.y + ALIGN;
    return ahead && intoEnd ? [{ x: b.x, y: a.y }] : [{ x: a.x, y: b.y }];
  }
  const ahead = startH === "s" ? b.y >= a.y - ALIGN : b.y <= a.y + ALIGN;
  const intoEnd = endH === "e" ? a.x >= b.x - ALIGN : a.x <= b.x + ALIGN;
  return ahead && intoEnd ? [{ x: a.x, y: b.y }] : [{ x: b.x, y: a.y }];
}

export function routeArrow(
  element: ArrowElement,
  arrowType: ArrowType,
  startSide?: SnapSide,
  endSide?: SnapSide,
): ArrowElement {
  const start = element.points[0] ?? { x: 0, y: 0 };
  const end = element.points[element.points.length - 1] ?? start;
  const fromSide = startSide ?? headingFromSide(element.startBinding?.side);
  const toSide = endSide ?? headingFromSide(element.endBinding?.side);
  const points =
    arrowType === "elbow"
      ? elbowPoints(start, end, fromSide, toSide)
      : [start, end];
  // A new type starts from a fresh route, so earlier bends no longer apply.
  const { manualRoute: _bends, ...rest } = element;
  return sizedArrow({
    ...rest,
    arrowType,
    routing: arrowType === "elbow" ? "elbow" : "straight",
    points,
  });
}

export function applyArrowRoute(
  element: ArrowElement,
  start: Point,
  end: Point,
  clearance: EndClearance = NO_CLEARANCE,
): ArrowElement {
  const localEnd = { x: end.x - start.x, y: end.y - start.y };
  const points =
    arrowTypeOf(element) === "elbow"
      ? elbowPoints(
          { x: 0, y: 0 },
          localEnd,
          element.startBinding?.side,
          element.endBinding?.side,
          clearance,
        )
      : [{ x: 0, y: 0 }, localEnd];
  return sizedArrow({ ...element, x: start.x, y: start.y, points });
}

export function bindingSide(
  binding: Binding | null | undefined,
): SnapSide | undefined {
  return binding?.side;
}

function sizedArrow(element: ArrowElement): ArrowElement {
  const xs = element.points.map((p) => p.x);
  const ys = element.points.map((p) => p.y);
  return {
    ...element,
    width: Math.max(1, Math.max(...xs) - Math.min(...xs)),
    height: Math.max(1, Math.max(...ys) - Math.min(...ys)),
  };
}

function collapse(points: Point[]): Point[] {
  const dedup: Point[] = [];
  for (const p of points) {
    const prev = dedup[dedup.length - 1];
    if (
      prev &&
      Math.abs(prev.x - p.x) < 0.01 &&
      Math.abs(prev.y - p.y) < 0.01
    ) {
      continue;
    }
    dedup.push(p);
  }
  const out: Point[] = [];
  for (const p of dedup) {
    out.push(p);
    while (out.length >= 3) {
      const a = out[out.length - 3]!;
      const b = out[out.length - 2]!;
      const c = out[out.length - 1]!;
      const colinear =
        (Math.abs(a.x - b.x) < ALIGN && Math.abs(b.x - c.x) < ALIGN) ||
        (Math.abs(a.y - b.y) < ALIGN && Math.abs(b.y - c.y) < ALIGN);
      if (!colinear) break;
      out.splice(out.length - 2, 1);
    }
  }
  return out.length >= 2 ? out : points.slice(0, 2);
}
