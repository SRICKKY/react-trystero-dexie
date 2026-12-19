import { clampZoom, type Camera } from "../../features/canvas/geometry/coordinates";
import type { Point } from "../../types/element";

export type CameraEasing = (progress: number) => number;

export interface AnimateCameraOptions {
  duration?: number;
  easing?: CameraEasing;
  interrupt?: boolean;
  focalPoint?: Point;
  viewportSize?: { width: number; height: number };
}

export interface CameraControllerOptions {
  readCamera: () => Camera;
  writeCamera: (camera: Camera) => void;
  requestFrame?: (callback: FrameRequestCallback) => number;
  cancelFrame?: (id: number) => void;
  now?: () => number;
  prefersReducedMotion?: () => boolean;
  visibilityTarget?: VisibilityTarget | null;
}

export interface VisibilityTarget {
  visibilityState?: string;
  addEventListener: (
    type: "visibilitychange",
    listener: EventListener,
  ) => void;
  removeEventListener: (
    type: "visibilitychange",
    listener: EventListener,
  ) => void;
}

interface Animation {
  start: Camera;
  target: Camera;
  startTime: number;
  duration: number;
  easing: CameraEasing;
  focalPoint?: Point;
  viewportSize?: { width: number; height: number };
}

const MIN_DURATION = 160;
const MAX_DURATION = 420;

export function easeOutCubic(progress: number): number {
  return 1 - (1 - progress) ** 3;
}

export function interpolateCamera(
  start: Camera,
  target: Camera,
  progress: number,
  easing: CameraEasing = easeOutCubic,
  focalPoint?: Point,
  viewportSize?: { width: number; height: number },
): Camera {
  const amount = Math.min(1, Math.max(0, easing(progress)));
  const startZoom = Math.max(Number.EPSILON, finiteOr(start.zoom, 1));
  const targetZoom = Math.max(Number.EPSILON, finiteOr(target.zoom, 1));
  const zoom = Math.exp(
    lerp(Math.log(startZoom), Math.log(targetZoom), amount),
  );
  let x = lerp(finiteOr(start.x, 0), finiteOr(target.x, 0), amount);
  let y = lerp(finiteOr(start.y, 0), finiteOr(target.y, 0), amount);
  if (focalPoint && viewportSize) {
    const centerX = viewportSize.width / 2;
    const centerY = viewportSize.height / 2;
    const startScreenX =
      (focalPoint.x - start.x) * startZoom + centerX;
    const startScreenY =
      (focalPoint.y - start.y) * startZoom + centerY;
    const targetScreenX =
      (focalPoint.x - target.x) * targetZoom + centerX;
    const targetScreenY =
      (focalPoint.y - target.y) * targetZoom + centerY;
    const screenX = lerp(startScreenX, targetScreenX, amount);
    const screenY = lerp(startScreenY, targetScreenY, amount);
    x = focalPoint.x - (screenX - centerX) / zoom;
    y = focalPoint.y - (screenY - centerY) / zoom;
  }
  return {
    x,
    y,
    zoom,
  };
}

export class CameraController {
  private readonly readCamera: () => Camera;
  private readonly writeCamera: (camera: Camera) => void;
  private readonly requestFrame: (callback: FrameRequestCallback) => number;
  private readonly cancelScheduledFrame: (id: number) => void;
  private readonly now: () => number;
  private readonly prefersReducedMotion: () => boolean;
  private readonly visibilityTarget: VisibilityTarget | null;
  private readonly listeners = new Set<() => void>();
  private animation: Animation | null = null;
  private frame: number | null = null;

  constructor(options: CameraControllerOptions) {
    this.readCamera = options.readCamera;
    this.writeCamera = options.writeCamera;
    this.requestFrame =
      options.requestFrame ?? ((callback) => requestAnimationFrame(callback));
    this.cancelScheduledFrame =
      options.cancelFrame ?? ((id) => cancelAnimationFrame(id));
    this.now = options.now ?? (() => performance.now());
    this.prefersReducedMotion =
      options.prefersReducedMotion ?? defaultReducedMotion;
    this.visibilityTarget =
      options.visibilityTarget === undefined
        ? typeof document === "undefined"
          ? null
          : document
        : options.visibilityTarget;
    this.visibilityTarget?.addEventListener(
      "visibilitychange",
      this.handleVisibilityChange,
    );
  }

  animateTo(target: Camera, options: AnimateCameraOptions = {}): void {
    const wasAnimating = this.animation !== null;
    if (wasAnimating && options.interrupt === false) return;

    const now = this.now();
    const current = this.animation
      ? this.sample(this.animation, now)
      : sanitizeCamera(this.readCamera());
    const next = sanitizeCamera(target);
    this.cancelFrame();
    this.animation = null;

    if (
      this.prefersReducedMotion() ||
      this.visibilityTarget?.visibilityState === "hidden"
    ) {
      this.writeCamera(next);
      this.notify();
      return;
    }

    if (sameCamera(current, next)) {
      this.writeCamera(next);
      this.notify();
      return;
    }

    const baseDuration = options.duration ?? durationFor(current, next);
    const duration = clampDuration(
      wasAnimating && options.duration === undefined
        ? baseDuration * 0.82
        : baseDuration,
    );
    this.animation = {
      start: current,
      target: next,
      startTime: now,
      duration,
      easing: options.easing ?? easeOutCubic,
      focalPoint: options.focalPoint,
      viewportSize: options.viewportSize,
    };
    this.writeCamera(current);
    this.notify();
    this.frame = this.requestFrame(this.tick);
  }

  cancel(): void {
    this.cancelFrame();
    this.animation = null;
  }

  isAnimating(): boolean {
    return this.animation !== null;
  }

  onUpdate(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  destroy(): void {
    this.cancel();
    this.visibilityTarget?.removeEventListener(
      "visibilitychange",
      this.handleVisibilityChange,
    );
    this.listeners.clear();
  }

  private tick = (timestamp: number): void => {
    const animation = this.animation;
    this.frame = null;
    if (!animation) return;
    const progress = Math.min(
      1,
      Math.max(0, (timestamp - animation.startTime) / animation.duration),
    );
    const next =
      progress >= 1
        ? animation.target
        : interpolateCamera(
            animation.start,
            animation.target,
            progress,
            animation.easing,
            animation.focalPoint,
            animation.viewportSize,
          );
    if (progress >= 1) this.animation = null;
    this.writeCamera(next);
    this.notify();
    if (this.animation) this.frame = this.requestFrame(this.tick);
  };

  private sample(animation: Animation, timestamp: number): Camera {
    const progress = Math.min(
      1,
      Math.max(0, (timestamp - animation.startTime) / animation.duration),
    );
    return progress >= 1
      ? animation.target
      : interpolateCamera(
          animation.start,
          animation.target,
          progress,
          animation.easing,
          animation.focalPoint,
          animation.viewportSize,
        );
  }

  private cancelFrame(): void {
    if (this.frame === null) return;
    this.cancelScheduledFrame(this.frame);
    this.frame = null;
  }

  private handleVisibilityChange: EventListener = () => {
    if (this.visibilityTarget?.visibilityState !== "hidden") return;
    const target = this.animation?.target;
    if (!target) return;
    this.cancelFrame();
    this.animation = null;
    this.writeCamera(target);
    this.notify();
  };

  private notify(): void {
    this.listeners.forEach((listener) => listener());
  }
}

function durationFor(start: Camera, target: Camera): number {
  const panDistance =
    Math.hypot(target.x - start.x, target.y - start.y) *
    Math.min(start.zoom, target.zoom);
  const zoomDistance = Math.abs(Math.log(target.zoom / start.zoom)) * 180;
  return clampDuration(240 + (panDistance + zoomDistance) * 0.12);
}

function clampDuration(duration: number): number {
  return Math.min(MAX_DURATION, Math.max(MIN_DURATION, finiteOr(duration, 250)));
}

function sanitizeCamera(camera: Camera): Camera {
  return {
    x: finiteOr(camera.x, 0),
    y: finiteOr(camera.y, 0),
    zoom: clampZoom(finiteOr(camera.zoom, 1)),
  };
}

function sameCamera(left: Camera, right: Camera): boolean {
  return (
    left.x === right.x &&
    left.y === right.y &&
    left.zoom === right.zoom
  );
}

function defaultReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function finiteOr(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : fallback;
}

function lerp(start: number, target: number, progress: number): number {
  return start + (target - start) * progress;
}
