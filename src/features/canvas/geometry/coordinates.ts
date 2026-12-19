import type { Point } from "../../../types/element";

export interface Camera {
  x: number;
  y: number;
  zoom: number;
}

export interface Viewport {
  width: number;
  height: number;
}

export const MIN_ZOOM = 0.01;
export const MAX_ZOOM = 8;

export function clampZoom(zoom: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
}

export function screenToWorld(
  screen: Point,
  camera: Camera,
  viewport: Viewport,
): Point {
  return {
    x: (screen.x - viewport.width / 2) / camera.zoom + camera.x,
    y: (screen.y - viewport.height / 2) / camera.zoom + camera.y,
  };
}

export function worldToScreen(
  world: Point,
  camera: Camera,
  viewport: Viewport,
): Point {
  return {
    x: (world.x - camera.x) * camera.zoom + viewport.width / 2,
    y: (world.y - camera.y) * camera.zoom + viewport.height / 2,
  };
}

export class CameraManager {
  x = 0;
  y = 0;
  zoom = 1;

  get snapshot(): Camera {
    return { x: this.x, y: this.y, zoom: this.zoom };
  }

  screenToWorld(screen: Point, viewport: Viewport): Point {
    return screenToWorld(screen, this.snapshot, viewport);
  }

  worldToScreen(world: Point, viewport: Viewport): Point {
    return worldToScreen(world, this.snapshot, viewport);
  }

  zoomAt(screen: Point, factor: number, viewport: Viewport): void {
    const before = this.screenToWorld(screen, viewport);
    this.zoom = clampZoom(this.zoom * factor);
    const after = this.screenToWorld(screen, viewport);
    this.x += before.x - after.x;
    this.y += before.y - after.y;
  }

  panByScreen(dx: number, dy: number): void {
    this.x -= dx / this.zoom;
    this.y -= dy / this.zoom;
  }

  setZoom(zoom: number, viewport: Viewport): void {
    this.zoomAt(
      { x: viewport.width / 2, y: viewport.height / 2 },
      zoom / this.zoom,
      viewport,
    );
  }

  restore(camera: Camera): void {
    this.x = camera.x;
    this.y = camera.y;
    this.zoom = clampZoom(camera.zoom);
  }
}
