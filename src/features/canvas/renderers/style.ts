import {
  ellipseArc,
  type FontFamily,
  type Roundness,
  type SketchElement,
} from "../../../types/element";
import {
  ellipseOutline,
  ellipseWedgePoints,
  polygonOutline,
  roughAmplitude,
  roughen,
  roundedRectOutline,
  type OutlinePoint,
} from "../geometry/roughOutline";

export function applyStroke(
  ctx: CanvasRenderingContext2D,
  element: SketchElement,
): void {
  ctx.globalAlpha = element.opacity;
  ctx.strokeStyle = element.strokeColor;
  ctx.fillStyle =
    element.backgroundColor === "transparent"
      ? "rgba(0,0,0,0)"
      : element.backgroundColor;
  ctx.lineWidth = element.strokeWidth;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  if (element.strokeStyle === "dashed") {
    ctx.setLineDash([element.strokeWidth * 5, element.strokeWidth * 3.5]);
  } else if (element.strokeStyle === "dotted") {
    ctx.setLineDash([0.1, element.strokeWidth * 2.4]);
  } else {
    ctx.setLineDash([]);
  }
}

export function resetStyle(ctx: CanvasRenderingContext2D): void {
  ctx.globalAlpha = 1;
  ctx.setLineDash([]);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
}

export function withRotation(
  ctx: CanvasRenderingContext2D,
  element: SketchElement,
  draw: () => void,
): void {
  if (!element.rotation) {
    draw();
    return;
  }
  const cx = element.x + element.width / 2;
  const cy = element.y + element.height / 2;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(element.rotation);
  ctx.translate(-cx, -cy);
  draw();
  ctx.restore();
}

export function fillPath(
  ctx: CanvasRenderingContext2D,
  element: SketchElement,
): void {
  const hasFill =
    element.fillStyle !== "none" && element.backgroundColor !== "transparent";
  if (!hasFill) return;
  if (element.fillStyle === "hachure" || element.fillStyle === "cross-hatch") {
    ctx.save();
    ctx.clip();
    ctx.strokeStyle = element.backgroundColor;
    ctx.globalAlpha = element.opacity;
    ctx.lineWidth = Math.max(1, element.strokeWidth * 0.45);
    ctx.lineCap = "butt";
    ctx.setLineDash([]);
    const step = 7;
    const extra = Math.max(element.width, element.height);
    for (
      let i = element.x - extra;
      i < element.x + element.width + extra;
      i += step
    ) {
      const hatch = new Path2D();
      hatch.moveTo(i, element.y - extra);
      hatch.lineTo(
        i +
          (element.fillStyle === "hachure" ? 1 : -1) * (element.height + extra),
        element.y + element.height + extra,
      );
      ctx.stroke(hatch);
    }
    ctx.restore();
    if (element.fillStyle === "cross-hatch") {
      ctx.save();
      ctx.clip();
      ctx.strokeStyle = element.backgroundColor;
      ctx.globalAlpha = element.opacity;
      ctx.lineWidth = Math.max(1, element.strokeWidth * 0.45);
      ctx.lineCap = "butt";
      ctx.setLineDash([]);
      const step = 7;
      const extra = Math.max(element.width, element.height);
      for (
        let i = element.x - extra;
        i < element.x + element.width + extra;
        i += step
      ) {
        const hatch = new Path2D();
        hatch.moveTo(i, element.y - extra);
        hatch.lineTo(
          i + element.height + extra,
          element.y + element.height + extra,
        );
        ctx.stroke(hatch);
      }
      ctx.restore();
    }
  } else {
    ctx.fill();
  }
}

export function fillAndStroke(
  ctx: CanvasRenderingContext2D,
  element: SketchElement,
): void {
  fillPath(ctx, element);
  ctx.stroke();
}

export function cornerRadius(
  width: number,
  height: number,
  roundness?: Roundness | null,
): number {
  if (roundness === "sharp") return 0;
  const scale = roundness === "soft" ? 0.22 : 0.12;
  const cap = roundness === "soft" ? 20 : 12;
  return Math.min(cap, Math.min(Math.abs(width), Math.abs(height)) * scale);
}

export function roughRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  seed: number,
  roughness: number,
  roundness: Roundness = "round",
  pass = 0,
): void {
  const radius = cornerRadius(w, h, roundness);
  if (roughness <= 0) {
    ctx.beginPath();
    if (radius <= 0) ctx.rect(x, y, w, h);
    else ctx.roundRect(x, y, w, h, radius);
    return;
  }
  const passes = roughen(
    roundedRectOutline(x, y, w, h, radius),
    seed,
    roughAmplitude(roughness, w, h),
  );
  traceOutline(ctx, passes[Math.min(pass, passes.length - 1)]!);
}

/** Starts a closed path through `points`. */
export function traceOutline(
  ctx: CanvasRenderingContext2D,
  points: OutlinePoint[],
): void {
  ctx.beginPath();
  points.forEach((p, i) => {
    if (i === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  });
  ctx.closePath();
}

const passCache = new Map<string, OutlinePoint[][]>();

/**
 * The pen passes of a rough rectangle, ellipse or diamond, or `null` when it
 * has no roughness and draws with clean geometry.
 */
export function roughShapePasses(
  element: SketchElement,
): OutlinePoint[][] | null {
  if (element.roughness <= 0) return null;
  if (
    element.type !== "rectangle" &&
    element.type !== "ellipse" &&
    element.type !== "diamond"
  ) {
    return null;
  }
  const { x, y, width: w, height: h } = element;
  const roundness = element.roundness ?? "round";
  const arc = element.type === "ellipse" ? ellipseArc(element) : null;
  const key = `${element.type}|${x}|${y}|${w}|${h}|${roundness}|${element.seed}|${element.roughness}|${arc ? `${arc.start}:${arc.end}` : ""}`;
  const cached = passCache.get(key);
  if (cached) return cached;
  const outline =
    element.type === "rectangle"
      ? roundedRectOutline(x, y, w, h, cornerRadius(w, h, roundness))
      : element.type === "ellipse"
        ? arc
          ? polygonOutline(
              ellipseWedgePoints(
                x + w / 2,
                y + h / 2,
                Math.max(0.5, w / 2),
                Math.max(0.5, h / 2),
                arc.start,
                arc.end,
              ),
            )
          : ellipseOutline(x + w / 2, y + h / 2, Math.max(0.5, w / 2), Math.max(0.5, h / 2))
        : polygonOutline([
            { x: x + w / 2, y },
            { x: x + w, y: y + h / 2 },
            { x: x + w / 2, y: y + h },
            { x, y: y + h / 2 },
          ]);
  const passes = roughen(
    outline,
    element.seed,
    roughAmplitude(element.roughness, w, h),
  );
  if (passCache.size > 4000) passCache.clear();
  passCache.set(key, passes);
  return passes;
}

/**
 * Fills the first pass and strokes every pass, so the outline looks drawn
 * round twice.
 */
export function fillAndStrokePasses(
  ctx: CanvasRenderingContext2D,
  element: SketchElement,
  passes: OutlinePoint[][],
): void {
  traceOutline(ctx, passes[0]!);
  fillAndStroke(ctx, element);
  for (let i = 1; i < passes.length; i += 1) {
    traceOutline(ctx, passes[i]!);
    ctx.stroke();
  }
}

export function strokeElbowPolyline(
  ctx: CanvasRenderingContext2D,
  points: { x: number; y: number }[],
  radius: number,
): void {
  if (points.length === 0) return;
  ctx.beginPath();
  ctx.moveTo(points[0]!.x, points[0]!.y);
  if (points.length === 1) {
    ctx.lineTo(points[0]!.x + 0.1, points[0]!.y);
    ctx.stroke();
    return;
  }
  if (points.length === 2 || radius <= 0) {
    for (let i = 1; i < points.length; i++) {
      ctx.lineTo(points[i]!.x, points[i]!.y);
    }
    ctx.stroke();
    return;
  }
  for (let i = 1; i < points.length - 1; i++) {
    const prev = points[i - 1]!;
    const curr = points[i]!;
    const next = points[i + 1]!;
    const inLen = Math.hypot(curr.x - prev.x, curr.y - prev.y);
    const outLen = Math.hypot(next.x - curr.x, next.y - curr.y);
    const r = Math.min(radius, inLen / 2, outLen / 2);
    if (r <= 0.5) {
      ctx.lineTo(curr.x, curr.y);
      continue;
    }
    ctx.lineTo(
      curr.x - ((curr.x - prev.x) / inLen) * r,
      curr.y - ((curr.y - prev.y) / inLen) * r,
    );
    ctx.quadraticCurveTo(
      curr.x,
      curr.y,
      curr.x + ((next.x - curr.x) / outLen) * r,
      curr.y + ((next.y - curr.y) / outLen) * r,
    );
  }
  ctx.lineTo(points[points.length - 1]!.x, points[points.length - 1]!.y);
  ctx.stroke();
}

/** Starts a path through `points`, smoothed with midpoint curves. */
export function smoothPolylinePath(
  ctx: CanvasRenderingContext2D,
  points: { x: number; y: number }[],
): void {
  if (points.length === 0) return;
  ctx.beginPath();
  ctx.moveTo(points[0]!.x, points[0]!.y);
  if (points.length === 1) {
    ctx.lineTo(points[0]!.x + 0.1, points[0]!.y);
    return;
  }
  if (points.length === 2) {
    ctx.lineTo(points[1]!.x, points[1]!.y);
    return;
  }
  for (let i = 1; i < points.length - 1; i++) {
    const midX = (points[i]!.x + points[i + 1]!.x) / 2;
    const midY = (points[i]!.y + points[i + 1]!.y) / 2;
    ctx.quadraticCurveTo(points[i]!.x, points[i]!.y, midX, midY);
  }
  const last = points[points.length - 1]!;
  ctx.lineTo(last.x, last.y);
}

export function strokeSmoothPolyline(
  ctx: CanvasRenderingContext2D,
  points: { x: number; y: number }[],
): void {
  if (points.length === 0) return;
  smoothPolylinePath(ctx, points);
  ctx.stroke();
}

/**
 * CSS font stacks per family. Canvas `ctx.font` can't resolve CSS variables,
 * so every stack names real font families: the web fonts come from
 * @fontsource (see index.css) and are preloaded by `loadCanvasFonts`.
 */
export const FONT_STACK: Record<FontFamily, string> = {
  sans: 'Geist, "Segoe UI", system-ui, sans-serif',
  serif: 'Georgia, "Times New Roman", serif',
  mono: '"Geist Mono", ui-monospace, Menlo, monospace',
  sketch: '"Shantell Sans Variable", "Segoe Print", "Comic Sans MS", cursive',
  display: '"Outfit Variable", "Segoe UI", system-ui, sans-serif',
  script: '"Dancing Script Variable", "Brush Script MT", cursive',
  heading: '"Lilita One", "Arial Black", Impact, sans-serif',
};
