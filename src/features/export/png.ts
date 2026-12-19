import type { SketchElement } from "../../types/element";
import { CameraManager } from "../canvas/geometry/coordinates";
import { selectionBounds } from "../canvas/geometry/bounds";
import { renderElement } from "../canvas/renderers";
import type { Bounds } from "../canvas/geometry/bounds";
import { downloadBlob } from "./json";

const PAD = 48;

export interface PngExportOptions {
  bounds?: Bounds;
  scale?: number;
  transparent?: boolean;
  backgroundColor?: string;
  padding?: number;
}

export async function createPngBlob(
  elements: SketchElement[],
  images: Map<string, CanvasImageSource>,
  options: PngExportOptions = {},
): Promise<Blob> {
  const padding = options.padding ?? PAD;
  const bounds = options.bounds ??
    selectionBounds(elements) ?? {
      x: 0,
      y: 0,
      width: 800,
      height: 600,
    };
  const width = Math.max(1, Math.ceil(bounds.width + padding * 2));
  const height = Math.max(1, Math.ceil(bounds.height + padding * 2));
  const canvas = document.createElement("canvas");
  const dpr = options.scale ?? 2;
  canvas.width = width * dpr;
  canvas.height = height * dpr;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not create an image export.");
  ctx.scale(dpr, dpr);
  if (!options.transparent) {
    ctx.fillStyle = options.backgroundColor ?? "#f3efe7";
    ctx.fillRect(0, 0, width, height);
  }

  const camera = new CameraManager();
  camera.zoom = 1;
  camera.x = bounds.x - padding + width / 2;
  camera.y = bounds.y - padding + height / 2;

  ctx.save();
  ctx.translate(width / 2, height / 2);
  ctx.translate(-camera.x, -camera.y);
  const byId = new Map(elements.map((el) => [el.id, el]));
  for (const el of [...elements].sort((a, b) => a.zIndex - b.zIndex)) {
    renderElement(ctx, el, images, { vector: true, elements: byId });
  }
  ctx.restore();

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("Could not create the PNG export."));
    }, "image/png");
  });
}

export function exportPng(
  elements: SketchElement[],
  images: Map<string, CanvasImageSource>,
  filename: string,
  options: PngExportOptions = {},
): Promise<void> {
  return createPngBlob(elements, images, options).then((blob) =>
    downloadBlob(filename, blob),
  );
}
