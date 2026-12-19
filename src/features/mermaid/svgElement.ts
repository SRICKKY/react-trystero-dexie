import {
  DEFAULT_STYLE,
  MERMAID_SOURCE_MAX,
  SVG_ELEMENT_MAX,
  type SvgElement,
} from "../../types/element";
import { createElementId } from "../../lib/utils/id";
import { sanitizeSvg } from "./sanitizeSvg";
import { stripMermaidFence } from "./renderMermaid";

function dimension(value: string | null): number | undefined {
  if (!value) return undefined;
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
}

export function createMermaidSvgElement(
  svg: string,
  source: string,
  theme: SvgElement["mermaidTheme"] = "default",
  x = 0,
  y = 0,
  zIndex = 0,
): SvgElement {
  const safeSvg = sanitizeSvg(svg);
  if (safeSvg.length > SVG_ELEMENT_MAX) {
    throw new Error("The rendered diagram exceeds the SVG size limit.");
  }
  const mermaidSource = stripMermaidFence(source);
  if (mermaidSource.length > MERMAID_SOURCE_MAX) {
    throw new Error("The Mermaid source exceeds the import size limit.");
  }
  const root = new DOMParser().parseFromString(safeSvg, "image/svg+xml").documentElement;
  const viewBox = root
    .getAttribute("viewBox")
    ?.trim()
    .split(/[\s,]+/)
    .map(Number);
  const width = viewBox?.length === 4 && viewBox[2]! > 0
    ? viewBox[2]!
    : dimension(root.getAttribute("width")) ?? 640;
  const height = viewBox?.length === 4 && viewBox[3]! > 0
    ? viewBox[3]!
    : dimension(root.getAttribute("height")) ?? 360;

  return {
    id: createElementId(),
    type: "svg",
    x,
    y,
    width,
    height,
    rotation: 0,
    strokeColor: DEFAULT_STYLE.strokeColor,
    backgroundColor: "transparent",
    strokeWidth: 0,
    opacity: 1,
    fillStyle: "none",
    strokeStyle: "solid",
    roundness: "sharp",
    roughness: 0,
    seed: Math.floor(Math.random() * 2 ** 31),
    groupId: null,
    frameId: null,
    zIndex,
    locked: false,
    svg: safeSvg,
    mermaidSource,
    mermaidTheme: theme,
  };
}
