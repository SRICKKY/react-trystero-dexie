import type { Point, SketchElement } from "../../types/element";

type DiagramNode = {
  element: SketchElement;
  id: string;
  label: string;
};

function labelFor(element: SketchElement): string {
  if (element.type === "text" || element.type === "note") return element.text;
  if (element.type === "frame") return element.name;
  if (element.type === "embed") return element.url || "Embed";
  if (element.type === "image") return "Image";
  return element.type[0]?.toUpperCase() + element.type.slice(1);
}

function mermaidLabel(value: string): string {
  return value.replaceAll('"', "#quot;").replaceAll(/\r?\n/g, "<br/>");
}

function endpoint(
  element: Extract<SketchElement, { type: "arrow" }>,
  last: boolean,
): Point | null {
  const points = element.points;
  const point = last ? points.at(-1) : points[0];
  return point ? { x: element.x + point.x, y: element.y + point.y } : null;
}

function nearestNode(point: Point, nodes: DiagramNode[]): string | null {
  let nearest: DiagramNode | null = null;
  let shortest = Infinity;
  for (const node of nodes) {
    const center = {
      x: node.element.x + node.element.width / 2,
      y: node.element.y + node.element.height / 2,
    };
    const distance = Math.hypot(point.x - center.x, point.y - center.y);
    if (distance < shortest) {
      nearest = node;
      shortest = distance;
    }
  }
  return nearest?.id ?? null;
}

export function boardToMermaid(
  elements: SketchElement[],
  boardName: string,
): string {
  const nodes: DiagramNode[] = elements
    .filter(
      (element) =>
        element.type !== "line" &&
        element.type !== "arrow" &&
        element.type !== "freehand",
    )
    .map((element, index) => ({
      element,
      id: `node_${index + 1}`,
      label: labelFor(element),
    }));
  const nodeByElementId = new Map(
    nodes.map((node) => [node.element.id, node.id]),
  );
  const lines = [
    `# ${boardName.replaceAll(/\r?\n/g, " ")}`,
    "",
    "```mermaid",
    "flowchart TD",
  ];

  for (const node of nodes) {
    const label = mermaidLabel(node.label);
    const shape =
      node.element.type === "diamond"
        ? `{"${label}"}`
        : node.element.type === "ellipse"
          ? `("${label}")`
          : `["${label}"]`;
    lines.push(`  ${node.id}${shape}`);
  }

  for (const element of elements) {
    if (element.type !== "arrow") continue;
    const from =
      (element.startBinding &&
        nodeByElementId.get(element.startBinding.elementId)) ??
      (endpoint(element, false)
        ? nearestNode(endpoint(element, false)!, nodes)
        : null);
    const to =
      (element.endBinding &&
        nodeByElementId.get(element.endBinding.elementId)) ??
      (endpoint(element, true)
        ? nearestNode(endpoint(element, true)!, nodes)
        : null);
    if (from && to && from !== to) lines.push(`  ${from} --> ${to}`);
  }

  lines.push("```", "");
  return lines.join("\n");
}
