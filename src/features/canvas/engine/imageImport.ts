import type { Point } from "../../../types/element";

const IMAGE_MAX_EDGE = 480;
const IMAGE_GAP = 16;
const IMAGE_ROW_MAX = 960;

export function scaledImageSize(
  naturalWidth: number,
  naturalHeight: number,
  maxEdge = IMAGE_MAX_EDGE,
): { width: number; height: number } {
  const scale = Math.min(1, maxEdge / Math.max(naturalWidth, naturalHeight));
  return {
    width: naturalWidth * scale,
    height: naturalHeight * scale,
  };
}

/** Pack image boxes left-to-right, wrapping so the group can sit on the camera. */
export function layoutImageStrip(
  sizes: Array<{ width: number; height: number }>,
  center: Point,
  gap = IMAGE_GAP,
  maxRowWidth = IMAGE_ROW_MAX,
): Array<{ x: number; y: number }> {
  if (sizes.length === 0) return [];
  const rows: Array<{ items: typeof sizes; width: number; height: number }> = [];
  let current: { items: typeof sizes; width: number; height: number } = {
    items: [],
    width: 0,
    height: 0,
  };

  for (const size of sizes) {
    const nextWidth = current.items.length === 0 ? size.width : current.width + gap + size.width;
    if (current.items.length > 0 && nextWidth > maxRowWidth) {
      rows.push(current);
      current = { items: [size], width: size.width, height: size.height };
      continue;
    }
    current.items.push(size);
    current.width = nextWidth;
    current.height = Math.max(current.height, size.height);
  }
  if (current.items.length) rows.push(current);

  const totalHeight =
    rows.reduce((sum, row) => sum + row.height, 0) + gap * Math.max(0, rows.length - 1);
  let y = center.y - totalHeight / 2;
  const placed: Array<{ x: number; y: number }> = [];

  for (const row of rows) {
    let x = center.x - row.width / 2;
    for (const size of row.items) {
      placed.push({ x, y: y + (row.height - size.height) / 2 });
      x += size.width + gap;
    }
    y += row.height + gap;
  }
  return placed;
}

const IMAGE_MIME = /^image\//i;

export function imageFilesFromClipboard(data: DataTransfer | null): File[] {
  if (!data) return [];
  const files: File[] = [];
  if (data.files?.length) {
    for (const file of data.files) {
      if (IMAGE_MIME.test(file.type)) files.push(file);
    }
  }
  if (files.length) return files;
  for (const item of data.items) {
    if (item.kind !== "file") continue;
    const file = item.getAsFile();
    if (file && IMAGE_MIME.test(file.type)) files.push(file);
  }
  return files;
}

export function imageFilesFromFileList(list: FileList | File[]): File[] {
  return [...list].filter((file) => IMAGE_MIME.test(file.type));
}
