import {
  DEFAULT_STYLE,
  type ArrowElement,
  type Arrowhead,
  type Point,
  type SketchElement,
  type TextElement,
} from "../../types/element";
import {
  createArrow,
  createShape,
  createText,
} from "../canvas/engine/createElement";
import { createGroupId } from "../../lib/utils/id";
import type { SvgElement } from "../../types/element";
import type { Bounds } from "../canvas/geometry/bounds";

type Matrix = { a: number; b: number; c: number; d: number; e: number; f: number };
type DiagramNode = {
  element: SketchElement;
  bounds: Bounds;
  key: string;
  groupId: string | null;
};
type DiagramCluster = { bounds: Bounds; groupId: string };

const IDENTITY: Matrix = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
const NODE_SELECTOR = "g.node, g.classGroup, g.entityBox, g.stateGroup";

export class SvgConversionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SvgConversionError";
  }
}

function multiply(a: Matrix, b: Matrix): Matrix {
  return {
    a: a.a * b.a + a.c * b.b,
    b: a.b * b.a + a.d * b.b,
    c: a.a * b.c + a.c * b.d,
    d: a.b * b.c + a.d * b.d,
    e: a.a * b.e + a.c * b.f + a.e,
    f: a.b * b.e + a.d * b.f + a.f,
  };
}

function invert(matrix: Matrix): Matrix {
  const determinant = matrix.a * matrix.d - matrix.b * matrix.c;
  if (!Number.isFinite(determinant) || Math.abs(determinant) < 1e-12) {
    throw new SvgConversionError("The Mermaid SVG has an invalid transform.");
  }
  return {
    a: matrix.d / determinant,
    b: -matrix.b / determinant,
    c: -matrix.c / determinant,
    d: matrix.a / determinant,
    e: (matrix.c * matrix.f - matrix.d * matrix.e) / determinant,
    f: (matrix.b * matrix.e - matrix.a * matrix.f) / determinant,
  };
}

function matrixOf(element: SVGGraphicsElement): Matrix {
  const matrix = element.getScreenCTM();
  return matrix
    ? {
        a: matrix.a,
        b: matrix.b,
        c: matrix.c,
        d: matrix.d,
        e: matrix.e,
        f: matrix.f,
      }
    : IDENTITY;
}

function transformPoint(point: Point, matrix: Matrix): Point {
  return {
    x: matrix.a * point.x + matrix.c * point.y + matrix.e,
    y: matrix.b * point.x + matrix.d * point.y + matrix.f,
  };
}

function elementMatrix(
  rootMatrix: Matrix,
  element: SVGGraphicsElement,
): Matrix {
  return multiply(invert(rootMatrix), matrixOf(element));
}

function measureBounds(
  rootMatrix: Matrix,
  element: SVGGraphicsElement,
): Bounds {
  const box = element.getBBox();
  if (
    !Number.isFinite(box.x) ||
    !Number.isFinite(box.y) ||
    !Number.isFinite(box.width) ||
    !Number.isFinite(box.height) ||
    box.width <= 0 ||
    box.height <= 0
  ) {
    throw new SvgConversionError("Mermaid returned an element without geometry.");
  }
  const matrix = elementMatrix(rootMatrix, element);
  const corners = [
    transformPoint({ x: box.x, y: box.y }, matrix),
    transformPoint({ x: box.x + box.width, y: box.y }, matrix),
    transformPoint({ x: box.x + box.width, y: box.y + box.height }, matrix),
    transformPoint({ x: box.x, y: box.y + box.height }, matrix),
  ];
  const xs = corners.map((point) => point.x);
  const ys = corners.map((point) => point.y);
  return {
    x: Math.min(...xs),
    y: Math.min(...ys),
    width: Math.max(...xs) - Math.min(...xs),
    height: Math.max(...ys) - Math.min(...ys),
  };
}

function cssValue(element: Element, property: string): string {
  const computed = window.getComputedStyle(element);
  const value = computed.getPropertyValue(property).trim();
  return value || element.getAttribute(property) || "";
}

function visibleColor(value: string, fallback: string): string {
  if (
    !value ||
    value === "none" ||
    value === "transparent" ||
    value.includes("url(")
  ) {
    return fallback;
  }
  return value;
}

function sourceKey(node: Element): string {
  return (node.getAttribute("id") ?? "")
    .replace(/^[^-]+-/, "")
    .replace(/-\d+$/, "")
    .toLowerCase();
}

function getSvgText(element: Element): string {
  const text = Array.from(element.querySelectorAll("text"))
    .map((node) => {
      const rows = Array.from(node.children).filter(
        (child) =>
          child.localName === "tspan" && child.classList.contains("row"),
      );
      if (rows.length > 0) {
        return rows
          .map((row) => row.textContent?.replace(/\s+/g, " ").trim() ?? "")
          .filter(Boolean)
          .join("\n");
      }

      const spans = Array.from(node.querySelectorAll("tspan"));
      if (spans.length > 0) {
        return spans
          .filter((span) => !span.querySelector("tspan"))
          .map((span) => span.textContent?.replace(/\s+/g, " ").trim() ?? "")
          .filter(Boolean)
          .join(" ");
      }

      return node.textContent?.replace(/\s+/g, " ").trim() ?? "";
    })
    .filter(Boolean);
  return text.join("\n").trim();
}

function nodeShape(element: Element): "rectangle" | "ellipse" | "diamond" {
  const shape = element.querySelector("rect, ellipse, circle, polygon, path");
  if (!shape) return "rectangle";
  const className = shape.getAttribute("class") ?? "";
  if (shape.localName === "ellipse" || shape.localName === "circle") {
    return "ellipse";
  }
  if (shape.localName === "polygon") {
    const points = (shape.getAttribute("points") ?? "")
      .trim()
      .split(/[\s,]+/)
      .map(Number);
    if (points.length === 8 && points.every(Number.isFinite)) {
      const xs = [points[0]!, points[2]!, points[4]!, points[6]!];
      const ys = [points[1]!, points[3]!, points[5]!, points[7]!];
      const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
      const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
      const corners = [
        [cx, Math.min(...ys)],
        [Math.max(...xs), cy],
        [cx, Math.max(...ys)],
        [Math.min(...xs), cy],
      ];
      if (corners.every(([x, y], i) => Math.abs(x! - xs[i]!) < 1 && Math.abs(y! - ys[i]!) < 1)) {
        return "diamond";
      }
    }
  }
  if (/diamond/i.test(className)) return "diamond";
  return "rectangle";
}

function nodeFill(element: Element): string {
  const shape = element.querySelector("rect, ellipse, circle, polygon, path");
  return visibleColor(
    shape ? cssValue(shape, "fill") : "",
    DEFAULT_STYLE.backgroundColor,
  );
}

function nodeStroke(element: Element): string {
  const shape = element.querySelector("rect, ellipse, circle, polygon, path");
  return visibleColor(
    shape ? cssValue(shape, "stroke") : "",
    DEFAULT_STYLE.strokeColor,
  );
}

function containingCluster(
  bounds: Bounds,
  clusters: Array<{ bounds: Bounds; groupId: string }>,
): string | null {
  const containing = clusters
    .filter(
      (cluster) =>
        bounds.x >= cluster.bounds.x &&
        bounds.y >= cluster.bounds.y &&
        bounds.x + bounds.width <= cluster.bounds.x + cluster.bounds.width &&
        bounds.y + bounds.height <= cluster.bounds.y + cluster.bounds.height,
    )
    .sort(
      (a, b) =>
        a.bounds.width * a.bounds.height - b.bounds.width * b.bounds.height,
    );
  return containing[0]?.groupId ?? null;
}

function closestNode(
  token: string | undefined,
  nodes: Map<string, DiagramNode>,
): DiagramNode | undefined {
  if (!token) return undefined;
  const key = token.toLowerCase();
  return (
    nodes.get(key) ??
    [...nodes.values()].find(
      (node) => node.key.endsWith(`-${key}`) || key.endsWith(`-${node.key}`),
    )
  );
}

function endpointToken(group: Element, prefix: "LS-" | "LE-"): string | undefined {
  const className = group.getAttribute("class") ?? "";
  const item = className.split(/\s+/).find((part) => part.startsWith(prefix));
  return item?.slice(prefix.length);
}

function bindingSide(node: DiagramNode, point: Point): "n" | "s" | "e" | "w" {
  const cx = node.bounds.x + node.bounds.width / 2;
  const cy = node.bounds.y + node.bounds.height / 2;
  const dx = point.x - cx;
  const dy = point.y - cy;
  if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? "e" : "w";
  return dy > 0 ? "s" : "n";
}

function createTextElement(
  svgText: Element,
  text: string,
  bounds: Bounds,
  zIndex: number,
  containerId?: string,
): TextElement {
  const rawSize = Number.parseFloat(cssValue(svgText, "font-size"));
  const fontSize = Number.isFinite(rawSize) && rawSize > 0 ? rawSize : 14;
  const fill = visibleColor(
    cssValue(svgText, "fill"),
    DEFAULT_STYLE.strokeColor,
  );
  const result = createText(
    bounds.x,
    bounds.y,
    {
      ...DEFAULT_STYLE,
      fontSize,
      strokeColor: fill,
      textAlign: "center",
      verticalAlign: "middle",
    },
    zIndex,
    text,
  );
  result.width = Math.max(1, bounds.width);
  result.height = Math.max(fontSize * 1.3, bounds.height);
  result.x = bounds.x;
  result.y = bounds.y;
  result.autoResize = false;
  result.containerId = containerId ?? null;
  return result;
}

function pointsForPath(
  rootMatrix: Matrix,
  path: SVGPathElement,
): Point[] {
  const length = path.getTotalLength();
  if (!Number.isFinite(length) || length <= 0) return [];
  const samples = Math.min(64, Math.max(2, Math.ceil(length / 24) + 1));
  const matrix = elementMatrix(rootMatrix, path);
  return Array.from({ length: samples }, (_, index) => {
    const point = path.getPointAtLength((length * index) / (samples - 1));
    return transformPoint({ x: point.x, y: point.y }, matrix);
  });
}

export function svgToCanvasElements(svg: string): SketchElement[] {
  const parsed = new DOMParser().parseFromString(svg, "image/svg+xml");
  const root = parsed.documentElement as unknown as SVGSVGElement;
  if (
    root.localName.toLowerCase() !== "svg" ||
    parsed.querySelector("parsererror")
  ) {
    throw new SvgConversionError("Mermaid returned invalid SVG.");
  }

  const host = document.createElement("div");
  host.setAttribute("aria-hidden", "true");
  Object.assign(host.style, {
    position: "fixed",
    left: "-100000px",
    top: "0",
    visibility: "hidden",
    pointerEvents: "none",
  });
  document.body.append(host);
  root.style.overflow = "visible";
  host.append(root);

  try {
    const rootMatrix = matrixOf(root);
    const clusterElements = Array.from(root.querySelectorAll("g.cluster"));
    const clusters: DiagramCluster[] = clusterElements.map((cluster) => ({
      bounds: measureBounds(rootMatrix, cluster as unknown as SVGGraphicsElement),
      groupId: createGroupId(),
    }));
    const nodeElements = Array.from(root.querySelectorAll(NODE_SELECTOR));
    if (nodeElements.length === 0) {
      throw new SvgConversionError(
        "This Mermaid diagram has no graph nodes to convert to editable shapes.",
      );
    }
    if (nodeElements.length > 2_000) {
      throw new SvgConversionError(
        "This diagram has too many nodes for editable conversion.",
      );
    }

    const elements: SketchElement[] = [];
    let clusterZ = 1;
    for (let index = 0; index < clusterElements.length; index += 1) {
      const cluster = clusterElements[index]!;
      const info = clusters[index]!;
      const rect = cluster.querySelector("rect");
      const shape = createShape(
        "rectangle",
        info.bounds.x,
        info.bounds.y,
        {
          ...DEFAULT_STYLE,
          backgroundColor: rect
            ? visibleColor(cssValue(rect, "fill"), "transparent")
            : "transparent",
          strokeColor: rect
            ? visibleColor(cssValue(rect, "stroke"), DEFAULT_STYLE.strokeColor)
            : DEFAULT_STYLE.strokeColor,
          fillStyle: rect ? "solid" : "none",
        },
        clusterZ++,
      );
      shape.width = info.bounds.width;
      shape.height = info.bounds.height;
      shape.groupId = info.groupId;
      elements.push(shape);

      const title = cluster.querySelector("text");
      const text = title ? getSvgText(title) : "";
      if (title && text) {
        const titleBounds = measureBounds(
          rootMatrix,
          title as unknown as SVGGraphicsElement,
        );
        const label = createTextElement(
          title,
          text,
          titleBounds,
          clusterZ++,
        );
        label.groupId = info.groupId;
        elements.push(label);
      }
    }

    let nodeZ = 1_000;
    const nodes = new Map<string, DiagramNode>();
    for (const node of nodeElements) {
      const bounds = measureBounds(
        rootMatrix,
        node as unknown as SVGGraphicsElement,
      );
      const groupId = containingCluster(bounds, clusters);
      const shape = createShape(
        nodeShape(node),
        bounds.x,
        bounds.y,
        {
          ...DEFAULT_STYLE,
          backgroundColor: nodeFill(node),
          strokeColor: nodeStroke(node),
          fillStyle: nodeFill(node) === "transparent" ? "none" : "solid",
          roughness: 0,
          strokeWidth: Math.max(
            1,
            Number.parseFloat(
              cssValue(
                node.querySelector("rect, ellipse, circle, polygon, path") ??
                  node,
                "stroke-width",
              ),
            ) || 1.5,
          ),
        },
        nodeZ++,
      );
      shape.width = bounds.width;
      shape.height = bounds.height;
      shape.groupId = groupId;

      const key = sourceKey(node);
      const item: DiagramNode = { element: shape, bounds, key, groupId };
      if (key) nodes.set(key, item);
      elements.push(shape);

      const label = getSvgText(node);
      const textElement = node.querySelector("text");
      if (label && textElement) {
        const text = createTextElement(
          textElement,
          label,
          bounds,
          nodeZ++,
          shape.id,
        );
        text.groupId = groupId;
        elements.push(text);
      }
    }

    let edgeZ = 100;
    const edgeElements = Array.from(root.querySelectorAll("g.edgePath, g.relation"));
    for (const edge of edgeElements) {
      const path = edge.querySelector("path") as SVGPathElement | null;
      if (!path) continue;
      const points = pointsForPath(rootMatrix, path);
      if (points.length < 2) continue;
      const xs = points.map((point) => point.x);
      const ys = points.map((point) => point.y);
      const x = Math.min(...xs);
      const y = Math.min(...ys);
      const start = closestNode(endpointToken(edge, "LS-"), nodes);
      const end = closestNode(endpointToken(edge, "LE-"), nodes);
      const stroke = visibleColor(cssValue(path, "stroke"), DEFAULT_STYLE.strokeColor);
      const width =
        Number.parseFloat(cssValue(path, "stroke-width")) ||
        DEFAULT_STYLE.strokeWidth;
      const markerStart = path.getAttribute("marker-start");
      const markerEnd = path.getAttribute("marker-end");
      const arrow = createArrow(
        x,
        y,
        {
          ...DEFAULT_STYLE,
          strokeColor: stroke,
          strokeWidth: width,
          strokeStyle:
            cssValue(path, "stroke-dasharray") &&
            cssValue(path, "stroke-dasharray") !== "none"
              ? "dashed"
              : "solid",
          startArrowhead: markerStart ? ("arrow" as Arrowhead) : "none",
          endArrowhead: markerEnd ? ("arrow" as Arrowhead) : "none",
          arrowType: "sharp",
        },
        edgeZ++,
      ) as ArrowElement;
      arrow.points = points.map((point) => ({ x: point.x - x, y: point.y - y }));
      arrow.width = Math.max(1, Math.max(...xs) - x);
      arrow.height = Math.max(1, Math.max(...ys) - y);
      arrow.startBinding = start
        ? {
            elementId: start.element.id,
            focus: 0.5,
            side: bindingSide(start, points[0]!),
          }
        : null;
      arrow.endBinding = end
        ? {
            elementId: end.element.id,
            focus: 0.5,
            side: bindingSide(end, points[points.length - 1]!),
          }
        : null;
      arrow.groupId = start?.groupId && start.groupId === end?.groupId
        ? start.groupId
        : null;
      elements.push(arrow);
    }

    let labelZ = 3_000;
    for (const edgeLabel of Array.from(root.querySelectorAll("g.edgeLabel"))) {
      const text = getSvgText(edgeLabel);
      const textElement = edgeLabel.querySelector("text");
      if (!text || !textElement) continue;
      const bounds = measureBounds(
        rootMatrix,
        edgeLabel as unknown as SVGGraphicsElement,
      );
      elements.push(
        createTextElement(textElement, text, bounds, labelZ++),
      );
    }

    if (nodes.size === 0) {
      throw new SvgConversionError("No editable Mermaid graph nodes were found.");
    }
    return elements;
  } finally {
    host.remove();
  }
}

export function isMermaidSvgElement(
  element: SketchElement,
): element is SvgElement {
  return element.type === "svg" && element.mermaidSource !== undefined;
}
