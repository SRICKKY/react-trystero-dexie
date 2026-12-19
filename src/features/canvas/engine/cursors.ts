/**
 * Custom canvas cursors (CSS `url(...)` with hotspot).
 * Hotspot for the bucket is near the pour tip (bottom of the icon).
 */
const PAINT_BUCKET_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none"><path d="m19 11-8-8-8.6 8.6a2 2 0 0 0 0 2.8l5.2 5.2c.8.8 2 .8 2.8 0L19 11Z" stroke="#fff" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/><path d="m5 2 5 5" stroke="#fff" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M2 13h15" stroke="#fff" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M22 20a2 2 0 1 1-4 0c0-1.6 1.7-2.4 2-4 .3 1.6 2 2.4 2 4Z" stroke="#fff" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/><path d="m19 11-8-8-8.6 8.6a2 2 0 0 0 0 2.8l5.2 5.2c.8.8 2 .8 2.8 0L19 11Z" stroke="#111" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/><path d="m5 2 5 5" stroke="#111" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/><path d="M2 13h15" stroke="#111" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/><path d="M22 20a2 2 0 1 1-4 0c0-1.6 1.7-2.4 2-4 .3 1.6 2 2.4 2 4Z" stroke="#111" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

export const FILL_TOOL_CURSOR = `url("data:image/svg+xml;charset=utf-8,${encodeURIComponent(PAINT_BUCKET_SVG)}") 18 18, crosshair`;

type ResizeHandle = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";

/** Direction each handle pulls in, in degrees (screen space: y points down). */
const HANDLE_ANGLE: Record<ResizeHandle, number> = {
  e: 0,
  se: 45,
  s: 90,
  sw: 135,
  w: 180,
  nw: 225,
  n: 270,
  ne: 315,
};

/**
 * The double-headed resize cursor for a handle, turned with the selection
 * frame so a rotated box still shows the direction it will stretch.
 */
export function resizeCursor(handle: ResizeHandle, rotation = 0): string {
  const degrees = HANDLE_ANGLE[handle] + (rotation * 180) / Math.PI;
  const axis = ((degrees % 180) + 180) % 180;
  if (axis < 22.5 || axis >= 157.5) return "ew-resize";
  if (axis < 67.5) return "nwse-resize";
  if (axis < 112.5) return "ns-resize";
  return "nesw-resize";
}
