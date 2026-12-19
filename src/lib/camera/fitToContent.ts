import { clampZoom, type Camera, type Viewport } from "../../features/canvas/geometry/coordinates";
import type { Bounds } from "../../features/canvas/geometry/bounds";

export interface CameraInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface FitToContentOptions {
  bounds: Bounds;
  camera: Camera;
  viewportSize: Viewport;
  insets?: Partial<CameraInsets>;
  padding?: number;
  focusBounds?: Bounds;
  minZoom?: number;
  panThreshold?: number;
  zoomThreshold?: number;
}

const DEFAULT_INSETS: CameraInsets = {
  top: 0,
  right: 0,
  bottom: 0,
  left: 0,
};

export function computeTargetCamera({
  bounds,
  camera,
  viewportSize,
  insets = DEFAULT_INSETS,
  padding = 64,
  focusBounds,
  minZoom = 0.3,
  panThreshold = 24,
  zoomThreshold = 0.03,
}: FitToContentOptions): Camera | null {
  const width = viewportSize.width;
  const height = viewportSize.height;
  if (
    !isFiniteBounds(bounds) ||
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0
  ) {
    return null;
  }

  const current: Camera = {
    x: finiteOr(camera.x, 0),
    y: finiteOr(camera.y, 0),
    zoom: clampZoom(finiteOr(camera.zoom, 1)),
  };
  const safe = getSafeRect(width, height, insets, padding);
  if (!safe || fits(bounds, current, width, height, safe)) return null;

  const safeWidth = safe.right - safe.left;
  const safeHeight = safe.bottom - safe.top;
  const tooLargeAtCurrentZoom =
    bounds.width * current.zoom > safeWidth ||
    bounds.height * current.zoom > safeHeight;
  const requestedMinZoom = Math.min(
    current.zoom,
    clampZoom(finiteOr(minZoom, 0.3)),
  );
  const fitZoom = Math.min(
    safeWidth / Math.max(1, bounds.width),
    safeHeight / Math.max(1, bounds.height),
  );
  const zoom = tooLargeAtCurrentZoom
    ? Math.max(requestedMinZoom, Math.min(current.zoom, fitZoom))
    : current.zoom;

  const focus = isFiniteBounds(focusBounds) ? focusBounds : bounds;
  const focusX = focus.x + focus.width / 2;
  const focusY = focus.y + focus.height / 2;
  const focusScreenX = (focusX - current.x) * current.zoom + width / 2;
  const focusScreenY = (focusY - current.y) * current.zoom + height / 2;
  const candidate: Camera = {
    x: focusX - (focusScreenX - width / 2) / zoom,
    y: focusY - (focusScreenY - height / 2) / zoom,
    zoom,
  };

  const target = {
    x: nearestCameraCenter(
      bounds.x,
      bounds.width,
      safe.left,
      safe.right,
      width,
      zoom,
      candidate.x,
      focusX,
    ),
    y: nearestCameraCenter(
      bounds.y,
      bounds.height,
      safe.top,
      safe.bottom,
      height,
      zoom,
      candidate.y,
      focusY,
    ),
    zoom,
  };

  if (!isFiniteCamera(target)) return null;
  const pan = Math.hypot(
    (target.x - current.x) * target.zoom,
    (target.y - current.y) * target.zoom,
  );
  const zoomChange = Math.abs(target.zoom / current.zoom - 1);
  if (pan < panThreshold && zoomChange < zoomThreshold) return null;
  return target;
}

function getSafeRect(
  width: number,
  height: number,
  insets: Partial<CameraInsets>,
  requestedPadding: number,
): { left: number; top: number; right: number; bottom: number } | null {
  const leftInset = clamp(finiteOr(insets.left, 0), 0, width);
  const rightInset = clamp(finiteOr(insets.right, 0), 0, width);
  const topInset = clamp(finiteOr(insets.top, 0), 0, height);
  const bottomInset = clamp(finiteOr(insets.bottom, 0), 0, height);
  const availableWidth = width - leftInset - rightInset;
  const availableHeight = height - topInset - bottomInset;
  if (availableWidth <= 0 || availableHeight <= 0) return null;
  const padding = clamp(
    finiteOr(requestedPadding, 64),
    0,
    Math.min(availableWidth, availableHeight) * 0.24,
  );
  const left = leftInset + padding;
  const top = topInset + padding;
  const right = width - rightInset - padding;
  const bottom = height - bottomInset - padding;
  return right > left && bottom > top
    ? { left, top, right, bottom }
    : null;
}

function fits(
  bounds: Bounds,
  camera: Camera,
  width: number,
  height: number,
  safe: { left: number; top: number; right: number; bottom: number },
): boolean {
  const left = (bounds.x - camera.x) * camera.zoom + width / 2;
  const top = (bounds.y - camera.y) * camera.zoom + height / 2;
  const right = (bounds.x + bounds.width - camera.x) * camera.zoom + width / 2;
  const bottom =
    (bounds.y + bounds.height - camera.y) * camera.zoom + height / 2;
  return (
    left >= safe.left &&
    top >= safe.top &&
    right <= safe.right &&
    bottom <= safe.bottom
  );
}

function nearestCameraCenter(
  start: number,
  extent: number,
  safeStart: number,
  safeEnd: number,
  viewportExtent: number,
  zoom: number,
  candidate: number,
  focus: number,
): number {
  const minCenter =
    start + extent - (safeEnd - viewportExtent / 2) / zoom;
  const maxCenter = start - (safeStart - viewportExtent / 2) / zoom;
  if (minCenter <= maxCenter) {
    return clamp(candidate, minCenter, maxCenter);
  }

  return candidate;
}

function isFiniteBounds(value: Bounds | undefined): value is Bounds {
  return Boolean(
    value &&
      Number.isFinite(value.x) &&
      Number.isFinite(value.y) &&
      Number.isFinite(value.width) &&
      Number.isFinite(value.height) &&
      value.width > 0 &&
      value.height > 0,
  );
}

function isFiniteCamera(camera: Camera): boolean {
  return (
    Number.isFinite(camera.x) &&
    Number.isFinite(camera.y) &&
    Number.isFinite(camera.zoom) &&
    camera.zoom > 0
  );
}

function finiteOr(value: number | undefined, fallback: number): number {
  return Number.isFinite(value) ? value! : fallback;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
