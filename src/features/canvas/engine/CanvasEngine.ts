import type {
  ArrowElement,
  Binding,
  DrawStyle,
  EditableTextElement,
  FreehandElement,
  DiamondElement,
  EllipseElement,
  Point,
  RectangleElement,
  SketchElement,
  TextElement,
  ArrowType,
} from "../../../types/element";
import type {
  PresentationFrame,
  SlideAnimationEffect,
} from "../../../types/board";
import {
  ANIMATION_DURATION_MS,
  animationFrame,
} from "../../presentation/animations";
import {
  cloneElement,
  DEFAULT_STYLE,
  EMBED_DEFAULT_HEIGHT,
  EMBED_DEFAULT_WIDTH,
  FULL_ELLIPSE_SWEEP,
  isEditableText,
  MIN_ELLIPSE_SWEEP,
  FRAME_LABEL_SIZE,
  FRAME_NAME_MAX_LENGTH,
  ICON_LABEL_FONT_SIZE,
  isIconElement,
  isFrame,
  isLinearElement,
  NOTE_DEFAULT_HEIGHT,
  NOTE_DEFAULT_WIDTH,
  NOTE_PADDING,
} from "../../../types/element";
import {
  STICKY_DRAW_TOOLS,
  STICKY_POINTER_TOOLS,
  type Handle,
  type InteractionState,
  type Tool,
} from "../../../types/canvas";
import { createElementId, createGroupId } from "../../../lib/utils/id";
import {
  applyGroupId,
  clearGroupIds,
  expandSelectionWithGroups,
  idsInGroup,
  remapGroupIdsForPaste,
} from "./grouping";
import {
  CameraManager,
  clampZoom,
  type Camera,
  type Viewport,
} from "../geometry/coordinates";
import {
  boundsIntersect,
  elementCenter,
  getAabb,
  normalizeRect,
  selectionBounds,
  unionBounds,
  type Bounds,
} from "../geometry/bounds";
import { hitTestElement, hitTestHandle } from "../geometry/hitTest";
import {
  angleFrom,
  moveElement,
  moveLinearPoint,
  resizeSelection,
  rotateElements,
} from "../geometry/transform";
import { HistoryManager } from "../history/HistoryManager";
import {
  createSvgImage,
  loadIconImage,
  onIconImageReady,
  renderElement,
  measureText,
  fitFreeTextBox,
  textBlockOffset,
  svgImageKey,
  svgImageUrl,
} from "../renderers";
import {
  createArrow,
  createEmbed,
  createFrame,
  createFreehand,
  createImageElement,
  createLine,
  createNote,
  createShape,
  createText,
} from "./createElement";
import {
  floodFillInsideContainer,
  hasSlantedInteriorStroke,
  type FloodRegion,
} from "./floodFill";
import {
  filledElement,
  idsMovedWithPartitionFills,
  isFillable,
  isPartitionContainer,
  partitionDividerElements,
  partitionedCellBounds,
  partitionFillZIndex,
  resolveFillStyle,
  snapCellToContainer,
  syncPartitionFillClips,
} from "./fill";
import {
  findEnclosedRegion,
  isRegionFill,
  polygonArea,
  shapeArea,
  type EnclosedRegion,
} from "./regionFill";
import { inkOnPaper } from "../renderers/ink";
import { remapElementLink } from "../../links/linkUtils";
import { FILL_TOOL_CURSOR, resizeCursor } from "./cursors";
import { idsInsideLasso } from "./lasso";
import { cycleElementType } from "./cycleShape";
import { appendLinearPoint, linearGeometry } from "./linearDrawing";
import { freehandToShape } from "./recognizeShape";
import { layoutImageStrip, scaledImageSize } from "./imageImport";
import { parseEmbedUrl } from "../../../lib/embedUrl";
import {
  attachToContainingFrame,
  captureFrameChildren,
  childrenOfFrame,
  detachFromDeletedFrames,
  idsMovedWithFrames,
  nextFrameName,
} from "./frames";
import {
  CONNECT_REACH,
  distanceToOutline,
  findSnapTarget,
  isConnectableShape,
} from "./snap";
import { cornerRadius } from "../renderers/style";
import {
  drawCommandBranches,
  hitCommandBranch,
  layoutCommandBranches,
  type CommandBranchId,
} from "./commandBranches";
import {
  createEntityParts,
  ENTITY_BOTTOM_PADDING,
  ENTITY_MIN_HEIGHT,
  ENTITY_MIN_WIDTH,
} from "./entityBox";
import {
  ALIGN_THRESHOLD_PX,
  GRID_MAJOR_EVERY,
  GRID_SIZE,
  alignMovingBounds,
  snapToGrid,
  type AlignGuide,
} from "./align";
import {
  createIconElement,
  type IconSource,
} from "../../icons/createIconElement";
import { getPresentationViewport } from "../../presentation/presentation";
import { applyArrowRoute, routeArrow } from "../geometry/elbow";
import { attachPoint } from "../geometry/bind";
import { rerouteBoundArrows, snapshotBoundArrows } from "../geometry/bind";
import {
  boundTextIdsFor,
  findBoundText,
  getBoundTextMaxHeight,
  getBoundTextMaxWidth,
  isTextContainer,
  layoutBoundText,
  syncBoundTextInMap,
  TEXT_AUTOWRAP_THRESHOLD,
} from "../geometry/boundText";
import {
  countConnectedSuccessors,
  computeGhostPlacements,
  createQuickCreateCollisionIndex,
} from "../quickCreate/layout";
import type {
  QuickCreateDirection,
  QuickCreatePlacement,
  QuickCreateShape,
} from "../quickCreate/layout";
import { QUICK_CREATE_DEFAULT_PREFERENCES } from "../quickCreate/preferences";
import type { QuickCreatePreferences } from "../quickCreate/preferences";
import { CameraController } from "../../../lib/camera/cameraController";
import {
  computeTargetCamera,
  type CameraInsets,
} from "../../../lib/camera/fitToContent";
import {
  getLinearPointLayout,
  getHandleLayout,
  hitSelectionEdge,
  pruneLaserTrail,
  renderLaserTrail,
  renderLasso,
  renderMarquee,
  renderSelectionOverlay,
  type HandleLayout,
  type LinearPointLayout,
  type LaserPoint,
} from "./overlay";

export type EngineEvent =
  | "change"
  | "selection"
  | "camera"
  | "camera_input"
  | "viewport"
  | "pointer"
  | "remote"
  | "history"
  | "textedit"
  | "framerename"
  | "cursor"
  | "contextmenu"
  /** Pen mode turned on or off. */
  | "penmode";

/** Pressure of a pen sample. Pens that don't report it read as 0. */
function penPressure(event: PointerEvent): number {
  return event.pressure > 0 ? Math.min(1, event.pressure) : 0.5;
}

/** Screen pixels kept between the text caret and the canvas edge. */
const TEXT_CARET_MARGIN = 96;

export type TextEditSession = {
  elementId: string;
  screen: Point;
  /** Where `screen` sits on the board, to follow the camera while typing. */
  world: Point;
  zoom: number;
  element: EditableTextElement;
  kind: "text" | "note";
  /** Part of an entity box: its title, or its list of fields. */
  entityRole?: EntityRole | null;
  /** Text the editor opens with, when it differs from the element's. */
  initialText?: string;
  /** Open with the whole text selected, so typing replaces it. */
  selectAll?: boolean;
} | null;

export type EntityRole = "title" | "fields";

/** The shapes the properties panel can position, size and turn. */
export type GeometryShape = RectangleElement | EllipseElement | DiamondElement;

export function isGeometryShape(el: SketchElement): el is GeometryShape {
  return (
    el.type === "rectangle" || el.type === "ellipse" || el.type === "diamond"
  );
}

/**
 * Properties-panel changes: position and size in board units, angles in
 * degrees. Start and sweep apply to ellipses only.
 */
export type ShapeGeometryPatch = Partial<{
  x: number;
  y: number;
  width: number;
  height: number;
  angle: number;
  startAngle: number;
  sweepAngle: number;
}>;

/** A shape with a properties-panel change applied; invalid values are skipped. */
function applyGeometryPatch(
  el: GeometryShape,
  patch: ShapeGeometryPatch,
): GeometryShape {
  const next = { ...el } as GeometryShape;
  const valid = (value: number | undefined): value is number =>
    value != null && Number.isFinite(value);
  if (valid(patch.x)) next.x = patch.x;
  if (valid(patch.y)) next.y = patch.y;
  if (valid(patch.width)) next.width = Math.max(1, patch.width);
  if (valid(patch.height)) next.height = Math.max(1, patch.height);
  if (valid(patch.angle)) {
    next.rotation = (normalizeDegrees(patch.angle) * Math.PI) / 180;
  }
  if (next.type === "ellipse") {
    if (valid(patch.startAngle)) {
      next.startAngle = normalizeDegrees(patch.startAngle);
    }
    if (valid(patch.sweepAngle)) {
      const sweep = Math.min(
        FULL_ELLIPSE_SWEEP,
        Math.max(MIN_ELLIPSE_SWEEP, patch.sweepAngle),
      );
      if (sweep >= FULL_ELLIPSE_SWEEP) delete next.sweepAngle;
      else next.sweepAngle = sweep;
    }
  }
  return next;
}

/** An angle in degrees, wrapped into 0 ≤ angle < 360. */
function normalizeDegrees(degrees: number): number {
  const wrapped = degrees % 360;
  const positive = wrapped < 0 ? wrapped + 360 : wrapped;
  return Math.round(positive * 1000) / 1000;
}

type Listener = () => void;

export interface EngineOptions {
  readOnly?: boolean;
  overlayCanvas?: HTMLCanvasElement;
  getStyle?: () => DrawStyle;
  isToolLocked?: () => boolean;
  onToolChange?: (tool: Tool) => void;
  onImageRequest?: () => void;
  /**
   * Where an image's file can be loaded from, or null while it isn't here
   * yet (a peer's image still on its way). Images without one are drawn
   * once `registerImage` is called for them.
   */
  resolveImageUrl?: (assetId: string) => string | null;
  getQuickCreatePreferences?: () => QuickCreatePreferences;
  getAutoAdjustView?: () => boolean;
  onQuickCreateHint?: (modifier: "meta" | "ctrl") => void;
  onQuickCreateAnnouncement?: (message: string) => void;
  onQuickCreateError?: (error: unknown) => void;
}

interface QuickCreateGhost extends QuickCreatePlacement {
  id: string;
  createdAt: number;
}

interface QuickCreateExitAnimation {
  source: QuickCreateShape;
  ghost: QuickCreateGhost;
  startedAt: number;
}

interface QuickCreateCreationAnimation {
  startedAt: number;
  startScale: number;
  startOpacity: number;
}

interface QuickCreateGesture {
  sourceId: string;
  sourceElement: QuickCreateShape;
  sourceSnapshot: Pick<
    QuickCreateShape,
    "x" | "y" | "width" | "height" | "rotation"
  >;
  modifier: "meta" | "ctrl";
  ghosts: QuickCreateGhost[];
  capped: boolean;
  existingElements: SketchElement[];
  successorCounts: Record<QuickCreateDirection, number>;
  collisionIndex: ReturnType<typeof createQuickCreateCollisionIndex>;
  cameraInputRevision: number;
}

interface CameraFitRequest {
  bounds: Bounds;
  focusBounds: Bounds;
  cameraInputRevision: number;
}

interface QuickCreatePointerGesture {
  id: string;
  pointerId: number;
  sourceId: string;
  direction: QuickCreateDirection;
  currentWorld: Point;
  startScreen: Point;
  moved: boolean;
}

const QUICK_CREATE_ANIMATION_DURATION = 110;
const QUICK_CREATE_GHOST_OPACITY = 0.24;

function isQuickCreateShape(
  element: SketchElement,
): element is QuickCreateShape {
  return (
    element.type === "rectangle" ||
    element.type === "diamond" ||
    element.type === "ellipse"
  );
}

function directionSides(direction: QuickCreateDirection): {
  source: "n" | "e" | "s" | "w";
  target: "n" | "e" | "s" | "w";
} {
  switch (direction) {
    case "up":
      return { source: "n", target: "s" };
    case "right":
      return { source: "e", target: "w" };
    case "down":
      return { source: "s", target: "n" };
    case "left":
      return { source: "w", target: "e" };
  }
}

function directionFromPoints(from: Point, to: Point): QuickCreateDirection {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? "right" : "left";
  return dy >= 0 ? "down" : "up";
}

function stableSeed(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index++) {
    hash = Math.imul(hash ^ value.charCodeAt(index), 16777619);
  }
  return hash >>> 0;
}

function cameraBoundsForElement(element: SketchElement): Bounds {
  return isLinearElement(element)
    ? getAabb(element)
    : (selectionBounds([element]) ?? getAabb(element));
}

function prefersReducedMotion(): boolean {
  return (
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

export class CanvasEngine {
  readonly camera = new CameraManager();
  readonly history = new HistoryManager();

  elements = new Map<string, SketchElement>();
  selection = new Set<string>();
  tool: Tool = "select";
  /**
   * The open right-click menu: its screen position, the world point it was
   * opened at, and whether it was opened on empty canvas (no element hit).
   */
  contextMenu: {
    x: number;
    y: number;
    world: Point;
    onCanvas: boolean;
  } | null = null;
  readOnly: boolean;
  spaceDown = false;
  paperColor = "#f3efe7";
  /** Canvas settings from the right-click menu; see setCanvasSettings. */
  private gridEnabled = false;
  private snapToObjects = false;
  private arrowBinding = true;
  private snapToMidpoints = true;
  /** Shape highlighted while a line or arrow is about to connect to it. */
  private connectorTargetId: string | null = null;
  /** Command or Control is held, so a selected shape can show its branches. */
  private commandHeld = false;
  /** Lines showing what a moved selection is aligned with. */
  private alignGuides: AlignGuide[] = [];
  viewport: Viewport = { width: 0, height: 0 };

  interaction: InteractionState = { type: "idle" };
  presentationMode = false;
  textEdit: TextEditSession = null;
  /** The frame whose name is being edited in place, if any. */
  frameRename: { frameId: string } | null = null;
  private frameRenameCommit: (() => void) | null = null;
  cursor = "default";
  /** Resize or rotate cursor while the pointer is over a selection handle. */
  private hoverCursor: string | null = null;
  pointerWorld: Point | null = null;
  laserTrail: LaserPoint[] = [];
  presentationFrame: PresentationFrame | null = null;
  /** While presenting: build steps not shown yet, and ones playing in. */
  private presentationBuild: {
    hidden: Set<string>;
    entering: Map<string, { effect: SlideAnimationEffect; startedAt: number }>;
  } | null = null;
  /** In the slide editor: everything outside this slide is dimmed. */
  private slideFocus: Bounds | null = null;

  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private overlayCanvas: HTMLCanvasElement;
  private overlayCtx: CanvasRenderingContext2D;
  private separateCanvasLayers: boolean;
  private raf: number | null = null;
  private needsRender = true;
  private needsOverlayRender = true;
  private listeners = new Map<EngineEvent, Set<Listener>>();
  private images = new Map<string, HTMLImageElement>();
  private getStyle: () => DrawStyle;
  private isToolLocked: () => boolean;
  private onToolChange?: (tool: Tool) => void;
  private onImageRequest?: () => void;
  private resolveImageUrl?: (assetId: string) => string | null;
  private getQuickCreatePreferences: () => QuickCreatePreferences;
  private onQuickCreateHint?: EngineOptions["onQuickCreateHint"];
  private onQuickCreateAnnouncement?: EngineOptions["onQuickCreateAnnouncement"];
  private onQuickCreateError?: EngineOptions["onQuickCreateError"];
  private getAutoAdjustView: () => boolean;
  private cameraController: CameraController;
  private cameraInsets: CameraInsets = {
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  };
  private cameraFitRequest: CameraFitRequest | null = null;
  private pendingCameraFit: CameraFitRequest | null = null;
  private cameraFitFrame: number | null = null;
  private cameraInputRevision = 0;
  private lastCameraUpdateEmittedAt = -Infinity;
  private renderFrameTimes: number[] = [];
  private quickCreateGesture: QuickCreateGesture | null = null;
  private quickCreateExitAnimations: QuickCreateExitAnimation[] = [];
  private quickCreateCreationAnimations = new Map<
    string,
    QuickCreateCreationAnimation
  >();
  private quickCreateFinalFramePending = false;
  private quickCreatePointer: QuickCreatePointerGesture | null = null;
  private activeTouchPointers = new Map<number, Point>();
  private activePointerId: number | null = null;
  private pinchGesture: { midpoint: Point; distance: number } | null = null;
  /** The pen touching the canvas. While it's down, touches are a palm. */
  private penDownId: number | null = null;
  /** After a pen is used, one finger pans and only the pen draws. */
  private penMode = false;
  /** Touches rejected as a resting palm, ignored until they lift. */
  private ignoredPointers = new Set<number>();
  private clipboard: SketchElement[] = [];
  private selectionFrameKey = "";
  private selectionFrameRotation = 0;
  private dirty = new Set<string>();
  private deleted = new Set<string>();
  private remotePreviews = new Map<
    string,
    {
      sequence: number;
      batch: { upserts: SketchElement[]; deletedIds: string[] };
    }
  >();
  private remoteSelections = new Map<string, string[]>();
  private resizeObserver: ResizeObserver;
  private cameraInsetMutationObserver: MutationObserver | null = null;
  private observedCameraInsets = new Set<Element>();
  private resizeFrame: number | null = null;
  private dpr = 1;
  private textEditOpenedAt = 0;
  private textEditFocused = false;
  private textEditor: HTMLTextAreaElement | null = null;
  /** A properties-panel value being typed: what to undo back to. */
  private liveGeometryEdit: { id: string; before: SketchElement[] } | null =
    null;

  constructor(canvas: HTMLCanvasElement, options: EngineOptions = {}) {
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D context is unavailable");
    const overlayCanvas = options.overlayCanvas;
    const overlayCtx = overlayCanvas?.getContext("2d");
    if (overlayCanvas && !overlayCtx) {
      throw new Error("Interactive canvas 2D context is unavailable");
    }
    this.canvas = canvas;
    this.ctx = ctx;
    this.overlayCanvas = overlayCanvas ?? canvas;
    this.overlayCtx = overlayCtx ?? ctx;
    this.separateCanvasLayers = Boolean(
      overlayCanvas && overlayCanvas !== canvas,
    );
    this.readOnly = options.readOnly ?? false;
    this.getStyle = options.getStyle ?? (() => ({ ...DEFAULT_STYLE }));
    this.isToolLocked = options.isToolLocked ?? (() => false);
    this.onToolChange = options.onToolChange;
    this.onImageRequest = options.onImageRequest;
    this.resolveImageUrl = options.resolveImageUrl;
    this.getQuickCreatePreferences =
      options.getQuickCreatePreferences ??
      (() => QUICK_CREATE_DEFAULT_PREFERENCES);
    this.onQuickCreateHint = options.onQuickCreateHint;
    this.onQuickCreateAnnouncement = options.onQuickCreateAnnouncement;
    this.onQuickCreateError = options.onQuickCreateError;
    this.getAutoAdjustView = options.getAutoAdjustView ?? (() => true);
    this.cameraController = new CameraController({
      readCamera: () => this.camera.snapshot,
      writeCamera: (camera) => this.camera.restore(camera),
    });
    this.cameraController.onUpdate(() => this.onCameraAnimationUpdate());

    this.resizeObserver = new ResizeObserver(() => {
      this.refreshCameraInsets();
      if (this.resizeFrame !== null) return;
      this.resizeFrame = requestAnimationFrame(() => {
        this.resizeFrame = null;
        this.resize();
      });
    });
    this.resizeObserver.observe(canvas.parentElement ?? canvas);
    const cameraEditorRoot = canvas.closest("[data-camera-editor-root]");
    if (cameraEditorRoot) {
      this.observeCameraInsets(cameraEditorRoot);
      if (typeof MutationObserver !== "undefined") {
        this.cameraInsetMutationObserver = new MutationObserver(() =>
          this.observeCameraInsets(cameraEditorRoot),
        );
        this.cameraInsetMutationObserver.observe(cameraEditorRoot, {
          childList: true,
          subtree: true,
        });
      }
    }

    canvas.addEventListener("pointerdown", this.onPointerDown);
    canvas.addEventListener("pointermove", this.onPointerMove);
    canvas.addEventListener("pointerleave", this.onPointerLeave);
    canvas.addEventListener("pointerup", this.onPointerUp);
    canvas.addEventListener("pointercancel", this.onPointerUp);
    canvas.addEventListener("dblclick", this.onDoubleClick);
    canvas.addEventListener("wheel", this.onWheel, { passive: false });
    canvas.addEventListener("contextmenu", this.onContextMenu);
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("blur", this.onWindowBlur);

    this.offIconImageReady = onIconImageReady(() => this.requestRender());

    this.resize();
    this.loop();
  }

  private offIconImageReady: () => void;

  destroy(): void {
    this.offIconImageReady();
    this.resizeObserver.disconnect();
    this.cameraInsetMutationObserver?.disconnect();
    if (this.resizeFrame !== null) cancelAnimationFrame(this.resizeFrame);
    this.cancelPendingCameraFit();
    this.cameraController.destroy();
    this.canvas.removeEventListener("pointerdown", this.onPointerDown);
    this.canvas.removeEventListener("pointermove", this.onPointerMove);
    this.canvas.removeEventListener("pointerleave", this.onPointerLeave);
    this.canvas.removeEventListener("pointerup", this.onPointerUp);
    this.canvas.removeEventListener("pointercancel", this.onPointerUp);
    this.canvas.removeEventListener("dblclick", this.onDoubleClick);
    this.canvas.removeEventListener("wheel", this.onWheel);
    this.canvas.removeEventListener("contextmenu", this.onContextMenu);
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
    window.removeEventListener("blur", this.onWindowBlur);
    if (this.raf) cancelAnimationFrame(this.raf);
  }

  on(event: EngineEvent, listener: Listener): () => void {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event)!.add(listener);
    return () => this.listeners.get(event)?.delete(listener);
  }

  emit(event: EngineEvent): void {
    if (event === "remote") this.interruptCameraAnimation(false);
    if (event === "selection" && this.quickCreateGesture) {
      if (
        !this.selection.has(this.quickCreateGesture.sourceId) ||
        this.selection.size !== 1
      ) {
        this.cancelQuickCreate();
      }
    }
    if (event === "selection" && this.quickCreatePointer) {
      if (
        !this.selection.has(this.quickCreatePointer.sourceId) ||
        this.selection.size !== 1
      ) {
        this.quickCreatePointer = null;
        this.requestRender();
      }
    }
    if (event === "change" || event === "remote") {
      if (this.quickCreateGesture) this.cancelQuickCreate();
      if (this.quickCreatePointer) {
        this.quickCreatePointer = null;
        this.requestRender();
      }
    }
    this.listeners.get(event)?.forEach((fn) => fn());
  }

  load(elements: SketchElement[]): void {
    this.interruptCameraAnimation(false);
    this.cancelQuickCreate();
    this.quickCreatePointer = null;
    this.quickCreateFinalFramePending = false;
    this.quickCreateExitAnimations = [];
    this.quickCreateCreationAnimations.clear();
    this.elements = new Map(elements.map((el) => [el.id, cloneElement(el)]));
    for (const element of this.elements.values()) {
      if (element.type === "svg") this.primeSvg(element);
      else if (element.type === "image") {
        const url = this.resolveImageUrl?.(element.assetId);
        if (url) this.registerImage(element.assetId, url);
      }
    }
    this.selection.clear();
    this.dirty.clear();
    this.deleted.clear();
    this.remotePreviews.clear();
    this.remoteSelections.clear();
    this.history.clear();
    this.requestRender();
    this.emit("selection");
    this.emit("history");
  }

  getElements(): SketchElement[] {
    return [...this.elements.values()].sort((a, b) => {
      const af = isFrame(a) ? 0 : 1;
      const bf = isFrame(b) ? 0 : 1;
      if (af !== bf) return af - bf;
      return a.zIndex - b.zIndex;
    });
  }

  /** The drawing canvas, for overlays that listen to the pointer on it. */
  get canvasElement(): HTMLCanvasElement {
    return this.canvas;
  }

  /** One element by id, as stored (do not change it in place). */
  getElement(id: string): SketchElement | null {
    return this.elements.get(id) ?? null;
  }

  /** Every element by id, as stored (read only). */
  get elementMap(): ReadonlyMap<string, SketchElement> {
    return this.elements;
  }

  /**
   * Set or clear (null) an element's link as one undo step. Locked
   * elements and read-only boards keep theirs. Returns whether it changed.
   */
  setElementLink(id: string, link: string | null): boolean {
    if (this.readOnly) return false;
    const el = this.elements.get(id);
    if (!el || el.locked) return false;
    if ((el.link ?? null) === link) return false;
    const before = cloneElement(el);
    // Cleared links are kept as null so the change syncs and saves.
    const after = { ...cloneElement(el), link } as SketchElement;
    this.elements.set(id, after);
    this.dirty.add(id);
    this.history.push({
      label: link ? "Link" : "Remove link",
      undo: () => this.replaceElements([before]),
      redo: () => this.replaceElements([cloneElement(after)]),
    });
    this.emit("history");
    this.emit("change");
    this.requestRender();
    return true;
  }

  /**
   * Centre the camera on an element, zooming out only if it doesn't fit.
   * Animated unless the person prefers reduced motion.
   */
  focusElement(id: string): boolean {
    const el = this.elements.get(id);
    if (!el) return false;
    const bounds = getAabb(el);
    const margin = 96;
    const fit = clampZoom(
      Math.min(
        Math.max(1, this.viewport.width - margin * 2) /
          Math.max(1, bounds.width),
        Math.max(1, this.viewport.height - margin * 2) /
          Math.max(1, bounds.height),
      ),
    );
    const target = {
      x: bounds.x + bounds.width / 2,
      y: bounds.y + bounds.height / 2,
      zoom: Math.min(this.camera.zoom, fit),
    };
    if (prefersReducedMotion()) {
      this.interruptCameraAnimation(false);
      this.camera.restore(target);
      this.emit("camera");
      this.requestRender();
    } else {
      this.animateCameraTo(target);
    }
    return true;
  }

  /**
   * The topmost element under a screen point, for links: a shape's label
   * counts as the shape.
   */
  linkableElementAt(screen: Point): SketchElement | null {
    const hit = this.hitTest(this.camera.screenToWorld(screen, this.viewport));
    if (!hit) return null;
    const entityBox = this.entityBoxOf(hit.id);
    if (entityBox) return entityBox;
    if (hit.type === "text" && hit.containerId) {
      return this.elements.get(hit.containerId) ?? hit;
    }
    return hit;
  }

  /**
   * The element a link belongs to for the current selection: the one
   * selected element, or an entity's box when its whole group is selected.
   */
  selectedLinkHost(): SketchElement | null {
    const selected = this.selectedElements();
    if (selected.length === 1) {
      return this.entityBoxOf(selected[0]!.id) ?? selected[0]!;
    }
    const box = selected[0] ? this.entityBoxOf(selected[0].id) : null;
    if (!box?.groupId) return null;
    const group = new Set(idsInGroup(box.groupId, this.elements));
    return selected.length === group.size &&
      selected.every((element) => group.has(element.id))
      ? box
      : null;
  }

  /**
   * The box of the entity an element belongs to (the box itself, its
   * title, divider or fields), or null when it isn't part of one.
   */
  entityBoxOf(id: string): SketchElement | null {
    const element = this.elements.get(id);
    if (!element?.groupId) return null;
    const members = idsInGroup(element.groupId, this.elements)
      .map((memberId) => this.elements.get(memberId))
      .filter((member): member is SketchElement => Boolean(member));
    const title = members.find((member) => member.type === "text");
    if (!title || !this.entityParts(title.id)) return null;
    return members.find((member) => member.type === "rectangle") ?? null;
  }

  getElementsByIds(ids: ReadonlySet<string>): SketchElement[] {
    return [...ids].flatMap((id) => {
      const element = this.elements.get(id);
      return element ? [cloneElement(element)] : [];
    });
  }

  getImageSources(): Map<string, CanvasImageSource> {
    return new Map(this.images);
  }

  peekDirty(): { upserts: SketchElement[]; deletedIds: string[] } {
    return {
      upserts: [...this.dirty]
        .map((id) => this.elements.get(id))
        .filter((el): el is SketchElement => Boolean(el))
        .map(cloneElement),
      deletedIds: [...this.deleted],
    };
  }

  /** IDs of elements changed or deleted since the last acknowledged save. */
  dirtyIds(): string[] {
    return [...new Set([...this.dirty, ...this.deleted])];
  }

  acknowledgeDirty(batch: {
    upserts: SketchElement[];
    deletedIds: string[];
  }): void {
    for (const saved of batch.upserts) {
      const current = this.elements.get(saved.id);
      if (current && JSON.stringify(current) === JSON.stringify(saved)) {
        this.dirty.delete(saved.id);
      }
    }
    for (const id of batch.deletedIds) {
      if (!this.elements.has(id)) this.deleted.delete(id);
    }
  }

  localChangeIds(): Set<string> {
    const ids = new Set([...this.dirty, ...this.deleted]);
    switch (this.interaction.type) {
      case "drawing":
      case "drawing_linear":
      case "moving_linear_point":
      case "editing_text":
        ids.add(this.interaction.elementId);
        break;
      case "moving":
      case "resizing":
      case "rotating":
        for (const id of this.interaction.originals.keys()) ids.add(id);
        break;
    }
    return ids;
  }

  applyRemoteBatch(batch: {
    upserts: SketchElement[];
    deletedIds: string[];
  }): void {
    this.clearRemotePreviewElements(batch);
    let selectionChanged = false;
    const changed = batch.deletedIds.length > 0 || batch.upserts.length > 0;
    const selectedElementUpdated = batch.upserts.some((element) =>
      this.selection.has(element.id),
    );
    for (const id of batch.deletedIds) {
      this.elements.delete(id);
      this.quickCreateCreationAnimations.delete(id);
      if (this.selection.delete(id)) selectionChanged = true;
    }
    for (const element of batch.upserts) {
      this.elements.set(element.id, cloneElement(element));
      if (element.type === "image") {
        const url = this.resolveImageUrl?.(element.assetId);
        if (url) this.registerImage(element.assetId, url);
      } else if (element.type === "svg") {
        this.primeSvg(element);
      }
    }
    if (changed) {
      this.history.clear();
      this.emit("history");
      this.emit("remote");
    }
    this.requestRender();
    if (selectionChanged || selectedElementUpdated) this.emit("selection");
  }

  applyRemotePreview(
    connectionId: string,
    sequence: number,
    batch: { upserts: SketchElement[]; deletedIds: string[] },
  ): void {
    const current = this.remotePreviews.get(connectionId);
    if (current && sequence <= current.sequence) return;
    if (batch.upserts.length === 0 && batch.deletedIds.length === 0) {
      this.remotePreviews.delete(connectionId);
      this.requestRender();
      return;
    }
    this.remotePreviews.set(connectionId, {
      sequence,
      batch: {
        upserts: batch.upserts.map(cloneElement),
        deletedIds: [...batch.deletedIds],
      },
    });
    this.requestRender();
  }

  clearRemotePreview(connectionId: string): void {
    if (this.remotePreviews.delete(connectionId)) this.requestRender();
    if (this.remoteSelections.delete(connectionId)) this.requestRender();
  }

  clearRemotePreviewElements(batch: {
    upserts: SketchElement[];
    deletedIds: string[];
  }): void {
    const changedIds = new Set([
      ...batch.deletedIds,
      ...batch.upserts.map((element) => element.id),
    ]);
    if (changedIds.size === 0) return;
    let changed = false;
    for (const [connectionId, preview] of this.remotePreviews) {
      const upserts = preview.batch.upserts.filter(
        (element) => !changedIds.has(element.id),
      );
      const deletedIds = preview.batch.deletedIds.filter(
        (id) => !changedIds.has(id),
      );
      if (
        upserts.length !== preview.batch.upserts.length ||
        deletedIds.length !== preview.batch.deletedIds.length
      ) {
        changed = true;
        if (upserts.length === 0 && deletedIds.length === 0) {
          this.remotePreviews.delete(connectionId);
        } else {
          preview.batch = { upserts, deletedIds };
        }
      }
    }
    if (changed) this.requestRender();
  }

  setRemoteSelection(connectionId: string, selectedIds: string[]): void {
    if (selectedIds.length === 0) {
      this.remoteSelections.delete(connectionId);
    } else {
      this.remoteSelections.set(connectionId, [...selectedIds]);
    }
    this.requestRender();
  }

  setTool(tool: Tool): void {
    if (tool !== this.tool) {
      this.interruptCameraAnimation();
      this.cancelQuickCreate();
    }
    this.quickCreatePointer = null;
    if (
      tool !== this.tool &&
      (this.interaction.type === "drawing" ||
        this.interaction.type === "drawing_linear")
    ) {
      this.finishDrawing();
    }
    this.tool = tool;
    if (tool !== "line" && tool !== "arrow") this.setConnectorTarget(null);
    if (this.interaction.type === "editing_text") this.commitTextEdit();
    if (tool !== "laser") this.laserTrail = [];
    if (
      this.interaction.type === "laser" ||
      this.interaction.type === "lassoing"
    ) {
      this.interaction = { type: "idle" };
    }
    this.updateCursor();
    this.requestRender();
  }

  private revertToSelectIfUnlocked(): void {
    if (
      STICKY_POINTER_TOOLS.has(this.tool) ||
      STICKY_DRAW_TOOLS.has(this.tool)
    ) {
      return;
    }
    if (this.isToolLocked()) return;
    this.setTool("select");
    this.onToolChange?.("select");
  }

  setReadOnly(value: boolean): void {
    if (value && !this.readOnly) this.interruptCameraAnimation(false);
    if (value) {
      this.cancelQuickCreate();
      this.quickCreatePointer = null;
    }
    if (value && !this.readOnly) {
      if (
        this.interaction.type === "drawing" ||
        this.interaction.type === "drawing_linear"
      ) {
        this.finishDrawing();
      } else if (this.interaction.type === "editing_text") {
        this.commitTextEdit();
      } else {
        this.interaction = { type: "idle" };
      }
    }
    this.readOnly = value;
  }

  /** Applies the grid, snapping and arrow binding settings. */
  setCanvasSettings(settings: {
    grid?: boolean;
    snapToObjects?: boolean;
    arrowBinding?: boolean;
    snapToMidpoints?: boolean;
  }): void {
    if (settings.grid !== undefined) this.gridEnabled = settings.grid;
    if (settings.snapToObjects !== undefined) {
      this.snapToObjects = settings.snapToObjects;
    }
    if (settings.arrowBinding !== undefined) {
      this.arrowBinding = settings.arrowBinding;
    }
    if (settings.snapToMidpoints !== undefined) {
      this.snapToMidpoints = settings.snapToMidpoints;
    }
    this.requestRender();
  }

  /** The nearest grid crossing, or the point itself with the grid off. */
  private gridPoint(point: Point): Point {
    if (!this.gridEnabled) return point;
    return { x: snapToGrid(point.x), y: snapToGrid(point.y) };
  }

  /** Where an arrow end attaches, or null when arrow binding is off. */
  private arrowSnapTarget(world: Point, exclude: Set<string>) {
    if (!this.arrowBinding) return null;
    return findSnapTarget(world, this.getElements(), exclude, undefined, {
      midpoints: this.snapToMidpoints,
    });
  }

  private setConnectorTarget(id: string | null): void {
    if (this.connectorTargetId === id) return;
    this.connectorTargetId = id;
    this.requestOverlayRender();
  }

  /** Highlights a rectangle, diamond, or ellipse the pointer can connect to. */
  private refreshConnectorHover(world: Point): void {
    if (
      this.readOnly ||
      (this.tool !== "line" && this.tool !== "arrow") ||
      this.interaction.type === "drawing_linear"
    ) {
      if (this.interaction.type !== "drawing_linear") this.setConnectorTarget(null);
      return;
    }
    const snap = this.arrowSnapTarget(world, new Set());
    const target = snap ? this.elements.get(snap.elementId) : undefined;
    this.setConnectorTarget(
      target && isConnectableShape(target) ? target.id : null,
    );
    if (this.connectorTargetId) this.requestOverlayRender();
  }

  private bindingFromSnap(
    snap: NonNullable<ReturnType<CanvasEngine["arrowSnapTarget"]>>,
  ) {
    return {
      elementId: snap.elementId,
      focus: snap.focus,
      side: snap.side,
    };
  }

  /**
   * Pulls a line or arrow end onto a nearby shape and remembers the binding.
   * Lines attach only to rectangles, diamonds and ellipses. Arrows keep their
   * existing targets, and the shadow is shown for those three shapes.
   */
  private snapLinearEnd(
    element: Extract<SketchElement, { type: "line" | "arrow" }>,
    world: Point,
  ): Point {
    const snap = this.arrowSnapTarget(world, new Set([element.id]));
    const target = snap ? this.elements.get(snap.elementId) : undefined;
    const connectable = target && isConnectableShape(target) ? target : null;
    if (element.type === "line") {
      if (connectable && snap) {
        element.endBinding = this.bindingFromSnap(snap);
        this.setConnectorTarget(connectable.id);
        return snap.point;
      }
      element.endBinding = null;
      this.setConnectorTarget(null);
      return world;
    }
    if (snap) {
      element.endBinding = this.bindingFromSnap(snap);
      this.setConnectorTarget(connectable ? connectable.id : null);
      return snap.point;
    }
    element.endBinding = null;
    this.setConnectorTarget(null);
    return world;
  }

  /**
   * Corrects a move so the selection lines up with other shapes (Snap to
   * objects) or, failing that, lands on the grid. Each axis snaps on its own.
   */
  private adjustMove(
    box: Bounds | null | undefined,
    movingIds: Set<string>,
    dx: number,
    dy: number,
  ): { dx: number; dy: number } {
    this.alignGuides = [];
    if (!box || (!this.snapToObjects && !this.gridEnabled)) return { dx, dy };
    const moved = { ...box, x: box.x + dx, y: box.y + dy };
    let nextDx: number | null = null;
    let nextDy: number | null = null;
    if (this.snapToObjects) {
      const aligned = alignMovingBounds(
        moved,
        this.alignTargets(movingIds),
        ALIGN_THRESHOLD_PX / this.camera.zoom,
      );
      if (aligned.dx !== null) nextDx = dx + aligned.dx;
      if (aligned.dy !== null) nextDy = dy + aligned.dy;
      this.alignGuides = aligned.guides;
    }
    if (this.gridEnabled) {
      if (nextDx === null) nextDx = snapToGrid(moved.x) - box.x;
      if (nextDy === null) nextDy = snapToGrid(moved.y) - box.y;
    }
    return { dx: nextDx ?? dx, dy: nextDy ?? dy };
  }

  /** On-screen shapes a moved selection can line up with. */
  private alignTargets(movingIds: Set<string>): Bounds[] {
    const view = this.worldViewport();
    return this.getElements().flatMap((el) => {
      if (movingIds.has(el.id)) return [];
      if (el.type === "arrow" || el.type === "line") return [];
      if (el.type === "text" && el.containerId) return [];
      const box = getAabb(el);
      return boundsIntersect(box, view) ? [box] : [];
    });
  }

  private worldViewport(): Bounds {
    const { viewport } = this;
    return {
      x: this.camera.x - viewport.width / (2 * this.camera.zoom),
      y: this.camera.y - viewport.height / (2 * this.camera.zoom),
      width: viewport.width / this.camera.zoom,
      height: viewport.height / this.camera.zoom,
    };
  }

  private drawGrid(ctx: CanvasRenderingContext2D, view: Bounds): void {
    const zoom = this.camera.zoom;
    const dark = isDarkColor(this.paperColor);
    const lines = (size: number, color: string) => {
      if (size * zoom < 8) return;
      ctx.beginPath();
      const x0 = Math.floor(view.x / size) * size;
      const y0 = Math.floor(view.y / size) * size;
      for (let x = x0; x <= view.x + view.width; x += size) {
        ctx.moveTo(x, view.y);
        ctx.lineTo(x, view.y + view.height);
      }
      for (let y = y0; y <= view.y + view.height; y += size) {
        ctx.moveTo(view.x, y);
        ctx.lineTo(view.x + view.width, y);
      }
      ctx.strokeStyle = color;
      ctx.stroke();
    };
    ctx.save();
    ctx.lineWidth = 1 / zoom;
    lines(GRID_SIZE, dark ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.05)");
    lines(
      GRID_SIZE * GRID_MAJOR_EVERY,
      dark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.07)",
    );
    ctx.restore();
  }

  private drawAlignGuides(ctx: CanvasRenderingContext2D): void {
    if (this.alignGuides.length === 0) return;
    ctx.save();
    ctx.strokeStyle = "#e03131";
    ctx.lineWidth = 1 / this.camera.zoom;
    ctx.setLineDash([]);
    ctx.beginPath();
    for (const guide of this.alignGuides) {
      if (guide.axis === "x") {
        ctx.moveTo(guide.x, guide.y1);
        ctx.lineTo(guide.x, guide.y2);
      } else {
        ctx.moveTo(guide.x1, guide.y);
        ctx.lineTo(guide.x2, guide.y);
      }
    }
    ctx.stroke();
    ctx.restore();
  }

  /**
   * A band around the outline. It fades linearly outward, and grows wider
   * as the pointer gets closer to the shape.
   */
  private drawConnectorShadow(ctx: CanvasRenderingContext2D): void {
    const id = this.connectorTargetId;
    if (!id) return;
    const element = this.elements.get(id);
    if (!element || !isConnectableShape(element)) return;
    const zoom = this.camera.zoom;
    const distance = this.pointerWorld
      ? distanceToOutline(element, this.pointerWorld)
      : CONNECT_REACH;
    const closeness = 1 - Math.min(1, Math.max(0, distance / CONNECT_REACH));
    const band = ((18 + closeness * 40) * 0.25) / zoom;
    const cx = element.x + element.width / 2;
    const cy = element.y + element.height / 2;
    const steps = 6;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(element.rotation);
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    for (let step = steps; step >= 1; step -= 1) {
      const t = step / steps;
      const pad = band * t;
      traceConnectorOutline(ctx, element, pad);
      ctx.lineWidth = (band / steps) * 1.45;
      const alpha = (1 - t) * (0.18 + closeness * 0.72);
      ctx.strokeStyle = `rgba(13, 148, 136, ${alpha})`;
      ctx.stroke();
    }
    ctx.restore();
  }

  /**
   * Which animated elements are hidden on the presented slide, and which are
   * playing in now. Pass `null` to show everything.
   */
  setPresentationBuild(
    build: {
      hidden: Iterable<string>;
      entering?: Array<{ ids: string[]; effect: SlideAnimationEffect }>;
    } | null,
  ): void {
    if (!build) {
      this.presentationBuild = null;
      this.requestRender();
      return;
    }
    const startedAt = performance.now();
    const entering = new Map<
      string,
      { effect: SlideAnimationEffect; startedAt: number }
    >();
    if (!prefersReducedMotion()) {
      for (const step of build.entering ?? []) {
        for (const id of step.ids) {
          entering.set(id, { effect: step.effect, startedAt });
        }
      }
    }
    this.presentationBuild = { hidden: new Set(build.hidden), entering };
    this.requestRender();
  }

  /** Select exactly these elements (the ones still on the board). */
  selectElements(ids: Iterable<string>): void {
    this.selection = new Set(
      [...ids].filter((id) => this.elements.has(id)),
    );
    this.emit("selection");
    this.requestRender();
  }

  /** Dim everything outside this slide while editing it, or `null` to stop. */
  setSlideFocus(bounds: Bounds | null): void {
    this.slideFocus = bounds ? { ...bounds } : null;
    this.requestRender();
  }

  /**
   * Move the camera so these bounds fill the space left between the given
   * insets (screen pixels), with some padding.
   */
  focusBounds(
    bounds: Bounds,
    insets: { top: number; right: number; bottom: number; left: number },
    animate = true,
  ): void {
    const padding = 40;
    const width =
      this.viewport.width - insets.left - insets.right - padding * 2;
    const height =
      this.viewport.height - insets.top - insets.bottom - padding * 2;
    if (width <= 0 || height <= 0 || bounds.width <= 0 || bounds.height <= 0) {
      return;
    }
    const zoom = clampZoom(
      Math.min(width / bounds.width, height / bounds.height),
    );
    const screenCenterX =
      insets.left + (this.viewport.width - insets.left - insets.right) / 2;
    const screenCenterY =
      insets.top + (this.viewport.height - insets.top - insets.bottom) / 2;
    const target = {
      x:
        bounds.x +
        bounds.width / 2 -
        (screenCenterX - this.viewport.width / 2) / zoom,
      y:
        bounds.y +
        bounds.height / 2 -
        (screenCenterY - this.viewport.height / 2) / zoom,
      zoom,
    };
    if (animate && !prefersReducedMotion()) {
      this.animateCameraTo(target);
    } else {
      this.interruptCameraAnimation(false);
      this.camera.restore(target);
      this.emit("camera");
      this.requestRender();
    }
  }

  /**
   * Move frames, with everything inside them, so each frame's top-left
   * corner lands on the given point. One undoable step. Returns whether
   * anything moved.
   */
  arrangeFrames(
    moves: Array<{ frameId: string; x: number; y: number }>,
  ): boolean {
    if (this.readOnly) return false;
    const deltas = new Map<string, { dx: number; dy: number }>();
    for (const move of moves) {
      const frame = this.elements.get(move.frameId);
      if (!frame || !isFrame(frame) || frame.locked) continue;
      const dx = move.x - frame.x;
      const dy = move.y - frame.y;
      if (dx === 0 && dy === 0) continue;
      const members = [
        frame,
        ...childrenOfFrame(frame.id, this.elements.values()),
        ...captureFrameChildren(frame, this.elements.values()),
      ];
      for (const member of members) {
        if (!deltas.has(member.id)) deltas.set(member.id, { dx, dy });
      }
    }
    // Text bound inside a moved box goes with it.
    for (const element of this.elements.values()) {
      if (element.type !== "text" || !element.containerId) continue;
      const delta = deltas.get(element.containerId);
      if (delta && !deltas.has(element.id)) deltas.set(element.id, delta);
    }
    if (deltas.size === 0) return false;
    const ids = new Set(deltas.keys());
    const boundBefore = snapshotBoundArrows(this.elements, ids).filter(
      (arrow) => !ids.has(arrow.id),
    );
    const before = [...ids].map((id) => cloneElement(this.elements.get(id)!));
    for (const [id, { dx, dy }] of deltas) {
      const moved = moveElement(this.elements.get(id)!, dx, dy);
      if (
        (moved.type === "rectangle" || moved.type === "freehand") &&
        moved.fillClip
      ) {
        moved.fillClip = {
          ...moved.fillClip,
          x: moved.fillClip.x + dx,
          y: moved.fillClip.y + dy,
        };
      }
      this.elements.set(id, moved);
      this.dirty.add(id);
    }
    for (const id of rerouteBoundArrows(this.elements, ids)) this.dirty.add(id);
    const after = [...ids, ...boundBefore.map((arrow) => arrow.id)].flatMap(
      (id) => {
        const element = this.elements.get(id);
        return element ? [cloneElement(element)] : [];
      },
    );
    this.history.push({
      label: "Arrange slides",
      undo: () => this.replaceElements([...before, ...boundBefore]),
      redo: () => this.replaceElements(after),
    });
    this.emit("history");
    this.emit("change");
    this.requestRender();
    return true;
  }

  setPresentationFrame(
    frame: PresentationFrame | null,
    active = frame !== null,
  ): void {
    this.interruptCameraAnimation(false);
    if (active) this.cancelQuickCreate();
    this.quickCreatePointer = null;
    this.presentationMode = active;
    this.presentationFrame = active ? frame : null;
    if (active) {
      if (this.interaction.type === "editing_text") this.commitTextEdit();
      this.closeContextMenu();
      this.laserTrail = [];
      if (frame) this.fitPresentationFrame();
    }
    this.requestRender();
  }

  openImagePicker(): void {
    if (this.readOnly) return;
    this.onImageRequest?.();
  }

  selectedElements(): SketchElement[] {
    return [...this.selection]
      .map((id) => this.elements.get(id))
      .filter((el): el is SketchElement => Boolean(el));
  }

  cancelQuickCreate(): void {
    if (this.quickCreateGesture) this.interruptCameraAnimation(false);
    if (this.quickCreateGesture) {
      this.queueQuickCreateExit(this.quickCreateGesture);
    }
    this.quickCreateGesture = null;
    this.quickCreatePointer = null;
    this.quickCreateFinalFramePending = false;
    this.requestOverlayRender();
  }

  private queueQuickCreateExit(gesture: QuickCreateGesture): void {
    if (gesture.ghosts.length === 0) return;
    const startedAt = performance.now();
    this.quickCreateExitAnimations.push(
      ...gesture.ghosts.map((ghost) => ({
        source: gesture.sourceElement,
        ghost,
        startedAt,
      })),
    );
    this.requestOverlayRender();
  }

  selectAll(): void {
    this.selection = new Set(this.elements.keys());
    this.emit("selection");
    this.requestRender();
  }

  clearSelection(): void {
    this.selection.clear();
    this.emit("selection");
    this.requestRender();
  }

  deleteSelected(): void {
    if (this.readOnly || this.selection.size === 0) return;
    const seed = this.selectedElements().filter((el) => !el.locked);
    if (seed.length === 0) return;
    const seedIds = new Set(seed.map((el) => el.id));
    const boundExtras = boundTextIdsFor(this.elements.values(), seedIds)
      .map((id) => this.elements.get(id))
      .filter(
        (el): el is TextElement => el?.type === "text" && !seedIds.has(el.id),
      );
    const removed = [...seed, ...boundExtras].map(cloneElement);
    const ids = removed.map((el) => el.id);
    const deletedIds = new Set(ids);
    const detached = detachFromDeletedFrames(
      this.elements.values(),
      deletedIds,
    ).map(cloneElement);
    const detachedBefore = detached.map((el) => {
      const current = this.elements.get(el.id);
      return current ? cloneElement(current) : el;
    });
    this.history.push({
      label: "Delete",
      undo: () => {
        for (const el of removed) {
          this.elements.set(el.id, cloneElement(el));
          this.deleted.delete(el.id);
          this.dirty.add(el.id);
        }
        this.replaceElements(detachedBefore);
        this.requestRender();
        this.emit("change");
      },
      redo: () => {
        for (const id of ids) this.removeElement(id);
        this.replaceElements(detached);
        this.requestRender();
        this.emit("change");
      },
    });
    this.replaceElements(detached);
    for (const id of ids) this.removeElement(id);
    for (const id of ids) this.selection.delete(id);
    this.emit("selection");
    this.emit("history");
    this.emit("change");
    this.requestRender();
  }

  duplicateSelected(): void {
    if (this.readOnly || this.selection.size === 0) return;
    this.pasteElements(this.selectedElements(), 16, 16);
  }

  copySelected(): void {
    this.clipboard = this.selectedElements().map(cloneElement);
  }

  cutSelected(): void {
    this.copySelected();
    this.deleteSelected();
  }

  pasteClipboard(): void {
    if (this.readOnly || this.clipboard.length === 0) return;
    this.pasteElements(this.clipboard, 24, 24);
  }

  /** The board point at the middle of the view. */
  viewportCenter(): Point {
    return { x: this.camera.x, y: this.camera.y };
  }

  canPaste(): boolean {
    return !this.readOnly && this.clipboard.length > 0;
  }

  /** Paste the copied elements with their top-left corner at `point`. */
  pasteClipboardAt(point: Point): void {
    if (!this.canPaste()) return;
    const bounds = selectionBounds(this.clipboard);
    if (!bounds) return;
    this.pasteElements(this.clipboard, point.x - bounds.x, point.y - bounds.y);
  }

  insertElements(source: SketchElement[], historyLabel = "Insert"): void {
    if (this.readOnly || source.length === 0) return;
    const bounds = selectionBounds(source);
    const dx = bounds ? this.camera.x - (bounds.x + bounds.width / 2) : 0;
    const dy = bounds ? this.camera.y - (bounds.y + bounds.height / 2) : 0;
    this.pasteElements(source, dx, dy, historyLabel);
  }

  /**
   * Add a slide template (one frame and its contents) with the frame's
   * top-left at `point`, as one undoable step. Every element gets a new id.
   * Returns the new frame's id, or null when nothing was added.
   */
  insertSlideTemplate(
    source: SketchElement[],
    point: Point,
    name?: string,
  ): string | null {
    if (this.readOnly) return null;
    const frame = source.find(
      (element) => element.type === "frame" && !element.frameId,
    );
    if (!frame) return null;
    const named = source.map((element) =>
      element.id === frame.id && name && element.type === "frame"
        ? { ...element, name }
        : element,
    );
    const created = this.pasteElements(
      named,
      point.x - frame.x,
      point.y - frame.y,
      "Add slide",
    );
    const added = created.find((element) => element.type === "frame" && !element.frameId);
    if (!added) return null;
    this.selection = new Set([added.id]);
    this.emit("selection");
    return added.id;
  }

  /**
   * A copy of a slide's frame and everything inside it, moved so the frame's
   * top-left is at 0,0, ready to save as a template. Images are left out
   * because their files belong to this board.
   */
  slideTemplateElements(
    frameId: string,
  ): { elements: SketchElement[]; droppedImages: number } | null {
    const frame = this.elements.get(frameId);
    if (!frame || !isFrame(frame)) return null;
    const members = new Map<string, SketchElement>([[frame.id, frame]]);
    for (const element of [
      ...childrenOfFrame(frame.id, this.elements.values()),
      ...captureFrameChildren(frame, this.elements.values()),
    ]) {
      members.set(element.id, element);
    }
    for (const element of this.elements.values()) {
      if (
        element.type === "text" &&
        element.containerId &&
        members.has(element.containerId)
      ) {
        members.set(element.id, element);
      }
    }
    let droppedImages = 0;
    const elements: SketchElement[] = [];
    for (const element of [...members.values()].sort(
      (a, b) => a.zIndex - b.zIndex,
    )) {
      if (element.type === "image") {
        droppedImages += 1;
        continue;
      }
      const copy = cloneElement(element);
      copy.x -= frame.x;
      copy.y -= frame.y;
      if (copy.id === frame.id) copy.frameId = null;
      else if (!copy.frameId || !members.has(copy.frameId)) {
        copy.frameId = frame.id;
      }
      if (copy.type === "arrow" || copy.type === "line") {
        if (copy.startBinding && !members.has(copy.startBinding.elementId)) {
          copy.startBinding = null;
        }
        if (copy.endBinding && !members.has(copy.endBinding.elementId)) {
          copy.endBinding = null;
        }
      }
      elements.push(copy);
    }
    return { elements, droppedImages };
  }

  /**
   * A copy of the selection, ready to save to the drawing library: the
   * selected elements with their labels and, for frames, what sits inside
   * them, moved so the top-left corner is at 0,0. Images are left out
   * because their files belong to this board, and ties to elements that
   * aren't part of the copy are cut. Null when nothing is selected.
   */
  libraryElements(): {
    elements: SketchElement[];
    droppedImages: number;
  } | null {
    const members = new Map<string, SketchElement>();
    for (const element of this.selectedElements()) {
      members.set(element.id, element);
      if (isFrame(element)) {
        for (const child of [
          ...childrenOfFrame(element.id, this.elements.values()),
          ...captureFrameChildren(element, this.elements.values()),
        ]) {
          members.set(child.id, child);
        }
      }
    }
    for (const element of this.elements.values()) {
      if (
        element.type === "text" &&
        element.containerId &&
        members.has(element.containerId)
      ) {
        members.set(element.id, element);
      }
    }
    let droppedImages = 0;
    const kept: SketchElement[] = [];
    for (const element of [...members.values()].sort(
      (a, b) => a.zIndex - b.zIndex,
    )) {
      if (element.type === "image") droppedImages += 1;
      else kept.push(element);
    }
    const bounds = selectionBounds(kept);
    if (!bounds) return members.size > 0 ? { elements: [], droppedImages } : null;
    const ids = new Set(kept.map((element) => element.id));
    const elements = kept.map((element, index) => {
      const copy = cloneElement(element);
      copy.x -= bounds.x;
      copy.y -= bounds.y;
      copy.zIndex = index + 1;
      copy.locked = false;
      if (copy.frameId && !ids.has(copy.frameId)) copy.frameId = null;
      if (copy.type === "text" && copy.containerId && !ids.has(copy.containerId)) {
        copy.containerId = null;
      }
      if (copy.type === "arrow" || copy.type === "line") {
        if (copy.startBinding && !ids.has(copy.startBinding.elementId)) {
          copy.startBinding = null;
        }
        if (copy.endBinding && !ids.has(copy.endBinding.elementId)) {
          copy.endBinding = null;
        }
      }
      return copy;
    });
    return { elements, droppedImages };
  }

  updateMermaidSvg(
    id: string,
    svg: string,
    mermaidSource: string,
    mermaidTheme: Extract<SketchElement, { type: "svg" }>["mermaidTheme"],
  ): boolean {
    if (this.readOnly) return false;
    const current = this.elements.get(id);
    if (!current || current.type !== "svg") return false;
    const before = cloneElement(current);
    const next = { ...current, svg, mermaidSource, mermaidTheme };
    this.replaceElements([next]);
    this.history.push({
      label: "Edit Mermaid source",
      undo: () => this.replaceElements([before]),
      redo: () => this.replaceElements([next]),
    });
    this.emit("history");
    this.emit("change");
    this.requestRender();
    return true;
  }

  groupSelected(): boolean {
    if (this.readOnly || this.selection.size < 2) return false;
    const before = this.selectedElements().map(cloneElement);
    const grouped = applyGroupId(before);
    if (!grouped) return false;
    this.replaceElements(grouped);
    this.history.push({
      label: "Group",
      undo: () => this.replaceElements(before),
      redo: () => this.replaceElements(grouped),
    });
    this.emit("history");
    this.emit("change");
    this.requestRender();
    return true;
  }

  ungroupSelected(): boolean {
    if (this.readOnly || this.selection.size === 0) return false;
    const expanded = expandSelectionWithGroups(this.selection, this.elements);
    this.selection = expanded;
    const before = this.selectedElements().map(cloneElement);
    if (!before.some((el) => el.groupId)) return false;
    const after = clearGroupIds(before);
    this.replaceElements(after);
    this.history.push({
      label: "Ungroup",
      undo: () => this.replaceElements(before),
      redo: () => this.replaceElements(after),
    });
    this.emit("selection");
    this.emit("history");
    this.emit("change");
    this.requestRender();
    return true;
  }

  canGroupSelection(): boolean {
    return this.selection.size >= 2;
  }

  canUngroupSelection(): boolean {
    return this.selectedElements().some((el) => Boolean(el.groupId));
  }

  selectionIsLocked(): boolean {
    const selected = this.selectedElements();
    return selected.length > 0 && selected.every((el) => el.locked);
  }

  lockSelected(locked: boolean): void {
    if (this.readOnly || this.selection.size === 0) return;
    const ids = expandSelectionWithGroups(this.selection, this.elements);
    this.selection = ids;
    const before = [...ids].flatMap((id) => {
      const el = this.elements.get(id);
      return el ? [cloneElement(el)] : [];
    });
    if (before.length === 0 || before.every((el) => el.locked === locked))
      return;
    const after = before.map((el) => ({ ...el, locked }));
    this.replaceElements(after);
    this.history.push({
      label: locked ? "Lock" : "Unlock",
      undo: () => this.replaceElements(before),
      redo: () => this.replaceElements(after),
    });
    this.emit("selection");
    this.emit("history");
    this.emit("change");
    this.requestRender();
  }

  /** Open the inline name field for a frame. */
  /** The selected frame's id when it is the only selection and can be renamed. */
  renamableFrameId(): string | null {
    if (this.readOnly || this.selection.size !== 1) return null;
    const [id] = this.selection;
    const frame = this.elements.get(id);
    return frame && isFrame(frame) && !frame.locked ? id : null;
  }

  beginFrameRename(frameId: string): void {
    const frame = this.elements.get(frameId);
    if (this.readOnly || !frame || !isFrame(frame) || frame.locked) return;
    this.selection = new Set([frameId]);
    this.frameRename = { frameId };
    this.emit("selection");
    this.emit("framerename");
    this.requestRender();
  }

  /** The name field registers how to save its draft. */
  registerFrameRenameCommit(commit: (() => void) | null): void {
    this.frameRenameCommit = commit;
  }

  endFrameRename(): void {
    if (!this.frameRename) return;
    this.frameRename = null;
    this.emit("framerename");
    this.requestRender();
  }

  /**
   * Give a frame a new name. Blank names and unchanged names are ignored.
   * Returns whether the name changed.
   */
  renameFrame(frameId: string, name: string): boolean {
    if (this.readOnly) return false;
    const frame = this.elements.get(frameId);
    if (!frame || !isFrame(frame) || frame.locked) return false;
    const next = name.trim().slice(0, FRAME_NAME_MAX_LENGTH);
    if (!next || next === frame.name) return false;
    const before = cloneElement(frame);
    const after = { ...before, name: next };
    this.replaceElements([after]);
    this.history.push({
      label: "Rename frame",
      undo: () => this.replaceElements([before]),
      redo: () => this.replaceElements([after]),
    });
    this.emit("history");
    this.emit("change");
    this.emit("selection");
    this.requestRender();
    return true;
  }

  /**
   * Delete a frame, keeping what is drawn inside it. Undoable. Returns
   * whether the frame was deleted.
   */
  deleteFrame(frameId: string): boolean {
    const frame = this.elements.get(frameId);
    if (this.readOnly || !frame || !isFrame(frame) || frame.locked)
      return false;
    this.selection = new Set([frameId]);
    this.deleteSelected();
    return !this.elements.has(frameId);
  }

  /** Where a frame's name label sits on screen, for the inline name field. */
  frameLabelScreenBox(
    frameId: string,
  ): { x: number; y: number; width: number; zoom: number } | null {
    const frame = this.elements.get(frameId);
    if (!frame || !isFrame(frame)) return null;
    const zoom = this.camera.zoom;
    const topLeft = this.camera.worldToScreen(
      { x: frame.x, y: frame.y - FRAME_LABEL_SIZE - 6 },
      this.viewport,
    );
    return { x: topLeft.x, y: topLeft.y, width: frame.width * zoom, zoom };
  }

  toggleLockSelected(): void {
    this.lockSelected(!this.selectionIsLocked());
  }

  closeContextMenu(): void {
    if (!this.contextMenu) return;
    this.contextMenu = null;
    this.emit("contextmenu");
  }

  undo(): void {
    if (this.readOnly) return;
    if (this.history.undo()) {
      this.emit("history");
      this.emit("change");
      this.requestRender();
    }
  }

  redo(): void {
    if (this.readOnly) return;
    if (this.history.redo()) {
      this.emit("history");
      this.emit("change");
      this.requestRender();
    }
  }

  setPaperColor(color: string): void {
    this.paperColor = color;
    this.requestRender();
  }

  /** How `color` shows on this board's paper: default ink is light on dark paper. */
  inkFor(color: string): string {
    return inkOnPaper(color, this.paperColor);
  }

  clearCanvas(): void {
    if (this.readOnly || this.elements.size === 0) return;
    const snapshot = this.getElements().map(cloneElement);
    this.history.push({
      label: "Clear",
      undo: () => this.replaceElements(snapshot),
      redo: () => {
        for (const el of snapshot) this.removeElement(el.id);
      },
    });
    for (const el of snapshot) this.removeElement(el.id);
    this.selection.clear();
    this.emit("selection");
    this.emit("history");
    this.emit("change");
    this.requestRender();
  }

  nudgeSelected(direction: "forward" | "backward" | "front" | "back"): void {
    if (this.readOnly || this.selection.size === 0) return;
    const before = this.selectedElements().map(cloneElement);
    const all = this.getElements();
    const zs = all.map((el) => el.zIndex);
    const min = Math.min(...zs);
    const max = Math.max(...zs);
    for (const el of this.selectedElements()) {
      let z = el.zIndex;
      if (direction === "front") z = max + 1;
      if (direction === "back") z = min - 1;
      if (direction === "forward") z += 1;
      if (direction === "backward") z -= 1;
      this.elements.set(el.id, { ...el, zIndex: z });
      this.dirty.add(el.id);
    }
    const after = this.selectedElements().map(cloneElement);
    this.history.push({
      label: "Layer",
      undo: () => this.replaceElements(before),
      redo: () => this.replaceElements(after),
    });
    this.emit("history");
    this.emit("change");
    this.requestRender();
  }

  /**
   * Set a rectangle, ellipse or diamond's position, size, angle or (for an
   * ellipse) arc from the properties panel. Its label and the arrows attached
   * to it follow.
   *
   * By default this is one undoable change. With `live`, the board updates
   * right away as a value is typed, and the edit becomes one undo step when
   * `finishShapeGeometryEdit` is called.
   */
  setShapeGeometry(
    id: string,
    patch: ShapeGeometryPatch,
    options: { live?: boolean } = {},
  ): boolean {
    if (this.readOnly) return false;
    const el = this.elements.get(id);
    if (!el || el.locked || !isGeometryShape(el)) return false;
    const next = applyGeometryPatch(el, patch);
    const unchanged =
      (Object.keys(next) as (keyof GeometryShape)[]).every(
        (key) => next[key] === el[key],
      ) && Object.keys(el).length === Object.keys(next).length;
    if (unchanged) return false;

    if (options.live) {
      if (this.liveGeometryEdit && this.liveGeometryEdit.id !== id) {
        this.finishShapeGeometryEdit(true);
      }
      this.liveGeometryEdit ??= { id, before: this.geometrySnapshot(id) };
      this.placeShapeGeometry(id, next);
      this.emit("change");
      this.requestRender();
      return true;
    }

    const before = this.geometrySnapshot(id);
    this.placeShapeGeometry(id, next);
    this.pushGeometryHistory(before);
    return true;
  }

  /**
   * End a live properties-panel edit: keep it as one undo step, or put the
   * shape back the way it was (Escape).
   */
  finishShapeGeometryEdit(keep: boolean): void {
    const edit = this.liveGeometryEdit;
    if (!edit) return;
    this.liveGeometryEdit = null;
    if (!keep) {
      this.replaceElements(edit.before);
      this.emit("change");
      this.requestRender();
      return;
    }
    this.pushGeometryHistory(edit.before);
  }

  /** The shape, its label and its attached arrows, before a change. */
  private geometrySnapshot(id: string): SketchElement[] {
    const el = this.elements.get(id);
    if (!el) return [];
    const boundText = findBoundText(id, this.elements.values());
    return [
      cloneElement(el),
      ...(boundText ? [cloneElement(boundText)] : []),
      ...snapshotBoundArrows(this.elements, new Set([id])),
    ];
  }

  private placeShapeGeometry(id: string, next: GeometryShape): void {
    this.elements.set(id, next);
    this.dirty.add(id);
    for (const textId of syncBoundTextInMap(this.elements, [id])) {
      this.dirty.add(textId);
    }
    for (const arrowId of rerouteBoundArrows(this.elements, new Set([id]))) {
      this.dirty.add(arrowId);
    }
  }

  private pushGeometryHistory(before: SketchElement[]): void {
    const after = before
      .map((item) => this.elements.get(item.id))
      .filter((item): item is SketchElement => Boolean(item))
      .map(cloneElement);
    const changed = after.some(
      (item, index) => JSON.stringify(item) !== JSON.stringify(before[index]),
    );
    if (changed) {
      this.history.push({
        label: "Properties",
        undo: () => this.replaceElements(before),
        redo: () => this.replaceElements(after),
      });
      this.emit("history");
    }
    this.emit("change");
    this.requestRender();
  }

  applyStyleToSelected(partial: Partial<DrawStyle>): void {
    if (this.readOnly || this.selection.size === 0) return;
    const selected = this.selectedElements();
    const containerIds = new Set(
      selected.filter(isTextContainer).map((el) => el.id),
    );
    const boundBefore = boundTextIdsFor(this.elements.values(), containerIds)
      .map((id) => this.elements.get(id))
      .filter((el): el is TextElement => el?.type === "text")
      .map(cloneElement);
    const before = [...selected.map(cloneElement), ...boundBefore];
    const { arrowType, ...styleRest } = partial;
    const hasTextStyle =
      styleRest.fontSize != null ||
      styleRest.fontFamily != null ||
      styleRest.fontWeight != null ||
      styleRest.fontStyle != null ||
      styleRest.textAlign != null ||
      styleRest.verticalAlign != null ||
      styleRest.strokeColor != null;

    for (const el of selected) {
      let next = { ...el, ...styleRest } as SketchElement;
      if (next.type === "arrow" && arrowType) {
        next = routeArrow(next, arrowType);
      }
      if (next.type === "text") {
        next = this.remeasureTextElement(
          next,
          el.type === "text" ? el : undefined,
        );
      }
      this.elements.set(el.id, next);
      this.dirty.add(el.id);
    }

    if (hasTextStyle) {
      for (const containerId of containerIds) {
        const bound = findBoundText(containerId, this.elements.values());
        if (!bound) continue;
        let next: TextElement = { ...bound };
        if (styleRest.fontSize != null) next.fontSize = styleRest.fontSize;
        if (styleRest.fontFamily != null)
          next.fontFamily = styleRest.fontFamily;
        if (styleRest.fontWeight != null)
          next.fontWeight = styleRest.fontWeight;
        if (styleRest.fontStyle != null) next.fontStyle = styleRest.fontStyle;
        if (styleRest.textAlign != null) next.textAlign = styleRest.textAlign;
        if (styleRest.verticalAlign != null) {
          next.verticalAlign = styleRest.verticalAlign;
        }
        if (styleRest.strokeColor != null) {
          next.strokeColor = styleRest.strokeColor;
        }
        next = this.remeasureTextElement(next, bound);
        this.elements.set(next.id, next);
        this.dirty.add(next.id);
      }
    }

    for (const id of syncBoundTextInMap(this.elements, containerIds)) {
      this.dirty.add(id);
    }

    const afterIds = new Set([
      ...selected.map((el) => el.id),
      ...boundTextIdsFor(this.elements.values(), containerIds),
    ]);
    const after = [...afterIds]
      .map((id) => this.elements.get(id))
      .filter((el): el is SketchElement => Boolean(el))
      .map(cloneElement);
    this.history.push({
      label: "Style",
      undo: () => this.replaceElements(before),
      redo: () => this.replaceElements(after),
    });
    this.emit("history");
    this.emit("change");
    this.requestRender();
  }

  /** Grow/shrink font size on selected text/notes (and the element being edited). */
  nudgeFontSize(delta: number): void {
    if (this.readOnly) return;
    const editing = this.editingTextElement();
    const targets = editing
      ? [editing]
      : this.selectedElements().filter(isEditableText);
    if (targets.length === 0) return;
    const before = targets.map(cloneElement);
    for (const el of before) {
      const fontSize = Math.max(8, Math.min(128, el.fontSize + delta));
      let next = { ...el, fontSize } as EditableTextElement;
      if (next.type === "text" && el.type === "text") {
        next = this.remeasureTextElement(next, el);
      }
      this.elements.set(next.id, next);
      this.dirty.add(next.id);
      if (this.textEdit?.elementId === next.id) {
        this.textEdit = { ...this.textEdit, element: next };
        this.emit("textedit");
      }
    }
    const containerIds = before
      .filter(
        (el): el is TextElement =>
          el.type === "text" && Boolean(el.containerId),
      )
      .map((el) => el.containerId!)
      .filter(Boolean);
    for (const id of syncBoundTextInMap(this.elements, containerIds)) {
      this.dirty.add(id);
    }
    const after = before
      .map((el) => this.elements.get(el.id))
      .filter((el): el is SketchElement => Boolean(el))
      .map(cloneElement);
    this.history.push({
      label: "Font size",
      undo: () => this.replaceElements(before),
      redo: () => this.replaceElements(after),
    });
    this.emit("history");
    this.emit("change");
    this.emit("selection");
    this.requestRender();
  }

  toggleBoldSelected(): void {
    const sample =
      this.editingTextElement() ?? this.selectedElements().find(isEditableText);
    if (!sample) return;
    this.applyTextStyleToTargets([sample], {
      fontWeight: sample.fontWeight === "bold" ? "normal" : "bold",
    });
  }

  toggleItalicSelected(): void {
    const sample =
      this.editingTextElement() ?? this.selectedElements().find(isEditableText);
    if (!sample) return;
    this.applyTextStyleToTargets([sample], {
      fontStyle: sample.fontStyle === "italic" ? "normal" : "italic",
    });
  }

  private editingTextElement(): EditableTextElement | null {
    if (this.interaction.type !== "editing_text") return null;
    const el = this.elements.get(this.interaction.elementId);
    return el && isEditableText(el) ? el : null;
  }

  private applyTextStyleToTargets(
    targets: EditableTextElement[],
    partial: Partial<DrawStyle>,
  ): void {
    if (this.readOnly || targets.length === 0) return;
    const before = targets.map(cloneElement);
    for (const el of before) {
      let next = { ...el, ...partial } as EditableTextElement;
      if (next.type === "text" && el.type === "text") {
        next = this.remeasureTextElement(next, el);
      }
      this.elements.set(next.id, next);
      this.dirty.add(next.id);
      if (this.textEdit?.elementId === next.id) {
        this.textEdit = { ...this.textEdit, element: next };
        this.emit("textedit");
      }
    }
    const after = before
      .map((el) => this.elements.get(el.id))
      .filter((el): el is SketchElement => Boolean(el))
      .map(cloneElement);
    this.history.push({
      label: "Style",
      undo: () => this.replaceElements(before),
      redo: () => this.replaceElements(after),
    });
    this.emit("history");
    this.emit("change");
    this.emit("selection");
    this.requestRender();
  }

  private remeasureTextElement(
    el: TextElement,
    previous?: TextElement,
  ): TextElement {
    if (el.containerId) {
      const container = this.elements.get(el.containerId);
      if (container && isTextContainer(container)) {
        return layoutBoundText(container, el);
      }
    }
    return this.layoutFreeText(previous ?? el, el);
  }

  /** Resize a free-text box around new metrics without dropping a user-set height. */
  private layoutFreeText(previous: TextElement, next: TextElement): TextElement {
    const previousContent = measureText(this.ctx, previous).height;
    const measured = measureText(this.ctx, next);
    return fitFreeTextBox(next, measured, previousContent);
  }

  cycleSelectedShape(): boolean {
    if (this.readOnly || this.selection.size === 0) return false;
    const before = this.selectedElements().map(cloneElement);
    const after: SketchElement[] = [];
    let changed = false;
    for (const el of before) {
      const next = cycleElementType(el);
      if (!next) {
        after.push(el);
        continue;
      }
      changed = true;
      this.elements.set(next.id, next);
      this.dirty.add(next.id);
      after.push(cloneElement(next));
    }
    if (!changed) return false;
    this.history.push({
      label: "Switch shape",
      undo: () => this.replaceElements(before),
      redo: () => this.replaceElements(after),
    });
    this.emit("history");
    this.emit("change");
    this.emit("selection");
    this.requestRender();
    return true;
  }

  setEmbedUrl(id: string, raw: string): boolean {
    if (this.readOnly) return false;
    const el = this.elements.get(id);
    if (!el || el.type !== "embed") return false;
    const parsed = parseEmbedUrl(raw);
    if (parsed === null) return false;
    if (el.url === parsed) return true;
    const before = cloneElement(el);
    const next = { ...el, url: parsed };
    this.elements.set(id, next);
    this.dirty.add(id);
    this.history.push({
      label: "Embed URL",
      undo: () => this.replaceElements([before]),
      redo: () => this.replaceElements([cloneElement(next)]),
    });
    this.emit("history");
    this.emit("change");
    this.requestRender();
    return true;
  }

  registerImage(assetId: string, url: string): void {
    this.primeImage(assetId, url);
  }

  /**
   * Places a library icon centred on `at` (a board position), or in the
   * middle of the view, and selects it. Returns the new element's id.
   */
  insertIcon(source: IconSource, at?: Point): string | null {
    if (this.readOnly) return null;
    const center = at ?? { x: this.camera.x, y: this.camera.y };
    const el = attachToContainingFrame(
      createIconElement(
        source,
        center,
        this.getStyle().strokeColor,
        this.nextZ(),
      ),
      this.elements.values(),
    );
    this.addWithHistory(el, "Icon");
    this.selection = new Set([el.id]);
    this.emit("selection");
    return el.id;
  }

  /** The board position under a point on screen (client coordinates). */
  boardPointAt(clientX: number, clientY: number): Point {
    return this.worldPoint({ clientX, clientY });
  }

  insertImage(asset: {
    assetId: string;
    mimeType: string;
    naturalWidth: number;
    naturalHeight: number;
    url: string;
  }): void {
    this.insertImages([asset]);
  }

  insertImages(
    assets: Array<{
      assetId: string;
      mimeType: string;
      naturalWidth: number;
      naturalHeight: number;
      url: string;
    }>,
  ): void {
    if (this.readOnly || assets.length === 0) return;
    const sizes = assets.map((asset) =>
      scaledImageSize(asset.naturalWidth, asset.naturalHeight),
    );
    const positions = layoutImageStrip(sizes, {
      x: this.camera.x,
      y: this.camera.y,
    });
    let z = this.nextZ();
    const created: SketchElement[] = [];
    for (let i = 0; i < assets.length; i++) {
      const asset = assets[i]!;
      const size = sizes[i]!;
      const pos = positions[i]!;
      this.primeImage(asset.assetId, asset.url);
      const el = attachToContainingFrame(
        createImageElement(pos.x, pos.y, size.width, size.height, asset, z++),
        [...this.elements.values(), ...created],
      );
      this.elements.set(el.id, el);
      this.dirty.add(el.id);
      created.push(el);
    }
    this.history.push({
      label: created.length === 1 ? "Image" : "Images",
      undo: () => {
        for (const el of created) this.removeElement(el.id);
      },
      redo: () => {
        for (const el of created) {
          this.elements.set(el.id, cloneElement(el));
          this.dirty.add(el.id);
          this.deleted.delete(el.id);
        }
      },
    });
    this.selection = new Set(created.map((el) => el.id));
    this.emit("selection");
    this.emit("history");
    this.emit("change");
    this.requestRender();
  }

  beginTextEdit(
    element: EditableTextElement,
    options: { initialText?: string; selectAll?: boolean } = {},
  ): void {
    this.interaction = { type: "editing_text", elementId: element.id };
    let editElement = element;
    if (element.type === "text" && element.containerId) {
      const container = this.elements.get(element.containerId);
      if (container && isTextContainer(container)) {
        if (container.type === "svg") {
          // Icon labels: edit in a centred box under the icon.
          const maxW = getBoundTextMaxWidth(container);
          editElement = {
            ...element,
            x: container.x + container.width / 2 - maxW / 2,
            width: maxW,
            height: Math.max(element.height, element.fontSize * 1.3 * 2),
          };
        } else if (container.type === "arrow") {
          const maxW = getBoundTextMaxWidth(container);
          editElement = {
            ...element,
            x: element.x + element.width / 2 - maxW / 2,
            width: maxW,
            height: Math.max(element.height, element.fontSize * 1.3 * 4),
          };
        } else {
          const maxW = getBoundTextMaxWidth(container);
          const maxH = getBoundTextMaxHeight(container);
          const boxX = container.x + (container.width - maxW) / 2;
          const boxY = container.y + (container.height - maxH) / 2;
          editElement = {
            ...element,
            x: boxX,
            y: boxY,
            width: maxW,
            height: maxH,
          };
        }
      }
    } else if (element.type === "text" && element.autoResize === false) {
      editElement = {
        ...element,
        height: Math.max(element.height, element.fontSize * 1.3),
      };
    }
    const pad = editElement.type === "note" ? NOTE_PADDING : 0;
    const offset =
      editElement.type === "text" ? textBlockOffset(editElement) : 0;
    const world = { x: editElement.x + pad, y: editElement.y + pad + offset };
    const screen = this.camera.worldToScreen(world, this.viewport);
    this.textEdit = {
      elementId: editElement.id,
      screen,
      world,
      zoom: this.camera.zoom,
      element: editElement,
      kind: editElement.type,
      entityRole: this.entityRole(editElement.id),
      initialText: options.initialText,
      selectAll: options.selectAll,
    };
    this.textEditOpenedAt = performance.now();
    this.textEditFocused = false;
    this.emit("textedit");
    this.requestRender();
  }

  /** Double-click a shape to type inside it. */
  private beginBoundTextEdit(containerId: string): void {
    const container = this.elements.get(containerId);
    if (!container || !isTextContainer(container) || this.readOnly) return;
    let bound = findBoundText(containerId, this.elements.values());
    if (!bound) {
      const style = this.getStyle();
      const created = createText(
        container.x,
        container.y,
        {
          ...style,
          textAlign: "center",
          verticalAlign: "middle",
          // Icon labels read as captions, so they start smaller.
          ...(container.type === "svg"
            ? { fontSize: ICON_LABEL_FONT_SIZE }
            : {}),
        },
        this.nextZ(),
      );
      created.containerId = container.id;
      created.frameId = container.frameId ?? null;
      bound = layoutBoundText(container, created);
      this.elements.set(bound.id, bound);
      this.dirty.add(bound.id);
      this.history.push({
        label: "Text",
        undo: () => this.removeElement(bound!.id),
        redo: () => {
          this.elements.set(bound!.id, cloneElement(bound!));
          this.dirty.add(bound!.id);
          this.deleted.delete(bound!.id);
        },
      });
      this.emit("history");
    }
    this.selection = new Set([container.id]);
    this.emit("selection");
    this.beginTextEdit(bound);
  }

  registerTextEditor(node: HTMLTextAreaElement | null): void {
    this.textEditor = node;
  }

  markTextEditFocused(): void {
    this.textEditFocused = true;
  }

  focusTextEditor(): void {
    this.textEditor?.focus({ preventScroll: true });
  }

  /**
   * Pan just enough to keep the text caret on screen while typing, the way
   * a document scrolls with its cursor. `caret` is in canvas pixels (the
   * text editor's own coordinates); the editor moves with the board.
   */
  revealTextCaret(caret: { x: number; y: number; height: number }): void {
    if (!this.textEdit) return;
    const { width, height } = this.viewport;
    if (width <= 0 || height <= 0) return;
    // Keep clear of the floating bars along the edges.
    const marginX = Math.min(TEXT_CARET_MARGIN, width / 4);
    const marginY = Math.min(TEXT_CARET_MARGIN, height / 4);
    let dx = 0;
    let dy = 0;
    if (caret.x > width - marginX) dx = width - marginX - caret.x;
    else if (caret.x < marginX) dx = marginX - caret.x;
    const bottom = caret.y + caret.height;
    if (bottom > height - marginY) dy = height - marginY - bottom;
    else if (caret.y < marginY) dy = marginY - caret.y;
    if (dx === 0 && dy === 0) return;
    this.emit("camera_input");
    this.camera.panByScreen(dx, dy);
    this.textEdit = {
      ...this.textEdit,
      screen: this.camera.worldToScreen(this.textEdit.world, this.viewport),
    };
    this.emit("camera");
    this.emit("textedit");
    this.requestRender();
  }

  updateTextDraft(text: string): void {
    if (this.interaction.type !== "editing_text") return;
    const el = this.elements.get(this.interaction.elementId);
    if (!el || !isEditableText(el)) return;
    if (el.type === "text") {
      let next: TextElement = { ...el, text };
      if (el.containerId) {
        const container = this.elements.get(el.containerId);
        if (container && isTextContainer(container)) {
          next = layoutBoundText(container, next);
        }
      } else {
        next = this.layoutFreeText(el, next);
        this.growEntityToFit(next);
      }
      this.elements.set(el.id, next);
      if (this.textEdit) {
        const grew = next.height !== this.textEdit.element.height;
        this.textEdit = { ...this.textEdit, element: next };
        // A fixed-width box (an entity's field list) gets taller as rows are
        // added; redraw the editor so it grows too instead of scrolling.
        if (grew) this.emit("textedit");
      }
    } else {
      this.elements.set(el.id, { ...el, text });
    }
  }

  commitTextEdit(text?: string): void {
    if (this.interaction.type !== "editing_text") {
      this.textEdit = null;
      this.emit("textedit");
      return;
    }
    const id = this.interaction.elementId;
    const el = this.elements.get(id);
    if (!el || !isEditableText(el)) {
      this.interaction = { type: "idle" };
      this.textEdit = null;
      this.emit("textedit");
      return;
    }
    const live = this.textEditor?.value;
    let nextText = (text ?? live ?? el.text).trimEnd();
    if (this.entityRole(id) === "fields") nextText = tidyEntityFields(nextText);
    // Overlay remount / creating click can fire an empty commit before focus.
    if (
      !nextText &&
      (!this.textEditFocused || performance.now() - this.textEditOpenedAt < 500)
    ) {
      return;
    }
    this.interaction = { type: "idle" };
    this.textEdit = null;
    this.textEditor = null;
    this.textEditFocused = false;
    this.emit("textedit");
    if (el.type === "note") {
      this.elements.set(id, { ...el, text: nextText });
      this.dirty.add(id);
      this.emit("change");
      this.revertToSelectIfUnlocked();
      this.requestRender();
      return;
    }
    if (!nextText) {
      this.removeElement(id);
      this.selection.delete(id);
      this.emit("change");
      this.revertToSelectIfUnlocked();
      this.requestRender();
      return;
    }
    let next: TextElement = {
      ...el,
      text: nextText,
    };
    if (el.containerId) {
      const container = this.elements.get(el.containerId);
      if (container && isTextContainer(container)) {
        next = layoutBoundText(container, next);
      }
    } else {
      next = this.layoutFreeText(el, next);
      this.growEntityToFit(next);
    }
    this.elements.set(id, next);
    this.dirty.add(id);
    this.emit("change");
    this.revertToSelectIfUnlocked();
    this.requestRender();
  }

  requestRender(): void {
    this.needsRender = true;
    this.needsOverlayRender = true;
  }

  requestOverlayRender(): void {
    this.needsOverlayRender = true;
  }

  interruptCameraAnimation(manualInput = true): void {
    if (manualInput) this.cameraInputRevision += 1;
    this.cancelPendingCameraFit();
    this.cameraFitRequest = null;
    this.cameraController.cancel();
  }

  animateCameraTo(target: Camera): void {
    this.cancelPendingCameraFit();
    this.cameraFitRequest = null;
    this.cameraController.animateTo(target, {
      viewportSize: this.viewport,
    });
  }

  isCameraAnimating(): boolean {
    return this.cameraController.isAnimating();
  }

  private replaceElements(list: SketchElement[]): void {
    for (const el of list) {
      this.elements.set(el.id, cloneElement(el));
      if (el.type === "svg") this.primeSvg(el);
      this.dirty.add(el.id);
      this.deleted.delete(el.id);
    }
  }

  private pasteElements(
    source: SketchElement[],
    dx: number,
    dy: number,
    historyLabel = "Paste",
  ): SketchElement[] {
    const remapped = remapGroupIdsForPaste(source);
    const idMap = new Map(remapped.map((el) => [el.id, createElementId()]));
    const created: SketchElement[] = [];
    let z = this.nextZ();
    for (const el of remapped) {
      const copy = cloneElement(el);
      copy.id = idMap.get(el.id)!;
      if (copy.frameId) copy.frameId = idMap.get(copy.frameId) ?? null;
      if (copy.type === "text" && copy.containerId) {
        copy.containerId = idMap.get(copy.containerId) ?? null;
      }
      if (copy.type === "arrow" || copy.type === "line") {
        copy.startBinding = remapBinding(copy.startBinding ?? null, idMap);
        copy.endBinding = remapBinding(copy.endBinding ?? null, idMap);
      }
      // A link to another copied element points at its copy.
      if (copy.link) copy.link = remapElementLink(copy.link, idMap);
      copy.x += dx;
      copy.y += dy;
      copy.zIndex = z++;
      this.elements.set(copy.id, copy);
      if (copy.type === "svg") this.primeSvg(copy);
      this.dirty.add(copy.id);
      created.push(copy);
    }
    this.history.push({
      label: historyLabel,
      undo: () => {
        for (const el of created) this.removeElement(el.id);
      },
      redo: () => {
        for (const el of created) {
          this.elements.set(el.id, cloneElement(el));
          if (el.type === "svg") this.primeSvg(el);
          this.dirty.add(el.id);
          this.deleted.delete(el.id);
        }
      },
    });
    this.selection = new Set(created.map((el) => el.id));
    this.emit("selection");
    this.emit("history");
    this.emit("change");
    this.requestRender();
    return created;
  }

  private addWithHistory(element: SketchElement, label = "Create"): void {
    this.elements.set(element.id, element);
    if (element.type === "svg") this.primeSvg(element);
    this.dirty.add(element.id);
    this.history.push({
      label,
      undo: () => this.removeElement(element.id),
      redo: () => {
        this.elements.set(element.id, cloneElement(element));
        if (element.type === "svg") this.primeSvg(element);
        this.dirty.add(element.id);
        this.deleted.delete(element.id);
      },
    });
    this.emit("history");
    this.emit("change");
    this.requestRender();
  }

  private removeElement(id: string): void {
    this.elements.delete(id);
    this.quickCreateCreationAnimations.delete(id);
    this.images.delete(svgImageKey(id));
    this.deleted.add(id);
    this.dirty.delete(id);
  }

  private nextZ(): number {
    let max = 0;
    for (const el of this.elements.values()) max = Math.max(max, el.zIndex);
    return max + 1;
  }

  private primeImage(assetId: string, url: string): void {
    if (this.images.has(assetId)) return;
    const img = new Image();
    img.onload = () => this.requestRender();
    img.crossOrigin = "use-credentials";
    img.src = url;
    this.images.set(assetId, img);
  }

  private primeSvg(element: Extract<SketchElement, { type: "svg" }>): void {
    const key = svgImageKey(element.id);
    if (element.icon) {
      // Icons share one image per SVG and colour; the renderer looks it up.
      void loadIconImage(element);
      this.images.set(key, createSvgImage(element));
      return;
    }
    if (this.images.get(key)?.src === svgImageUrl(element.svg)) return;
    this.images.set(
      key,
      createSvgImage(element, () => this.requestRender()),
    );
  }

  private screenPoint(event: { clientX: number; clientY: number }): Point {
    const rect = this.canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  private worldPoint(event: { clientX: number; clientY: number }): Point {
    return this.camera.screenToWorld(this.screenPoint(event), this.viewport);
  }

  private hitTest(world: Point): SketchElement | null {
    const padding = 8 / this.camera.zoom;
    const ordered = this.getElements().reverse();
    for (const el of ordered) {
      if (hitTestElement(el, world, padding)) return el;
    }
    return null;
  }

  private resize = (): void => {
    const parent = this.canvas.parentElement ?? this.canvas;
    const width = parent.clientWidth;
    const height = parent.clientHeight;
    this.viewport = { width, height };
    this.dpr = window.devicePixelRatio || 1;
    const pixelWidth = Math.max(1, Math.floor(width * this.dpr));
    const pixelHeight = Math.max(1, Math.floor(height * this.dpr));
    if (this.canvas.width !== pixelWidth) this.canvas.width = pixelWidth;
    if (this.canvas.height !== pixelHeight) this.canvas.height = pixelHeight;
    if (this.separateCanvasLayers) {
      if (this.overlayCanvas.width !== pixelWidth) {
        this.overlayCanvas.width = pixelWidth;
      }
      if (this.overlayCanvas.height !== pixelHeight) {
        this.overlayCanvas.height = pixelHeight;
      }
    }
    if (this.presentationFrame) this.fitPresentationFrame();
    this.requestRender();
    this.refitCameraIfNeeded();
    this.emit("viewport");
  };

  private fitPresentationFrame(): void {
    const frame = this.presentationFrame;
    if (!frame || this.viewport.width <= 0 || this.viewport.height <= 0) return;
    const fit = getPresentationViewport(
      frame,
      this.viewport.width,
      this.viewport.height,
    );
    this.camera.x = fit.centerX;
    this.camera.y = fit.centerY;
    this.camera.zoom = fit.scale;
    this.emit("camera");
  }

  private loop = (): void => {
    this.raf = requestAnimationFrame(this.loop);
    const now = performance.now();
    const hasQuickCreateAnimation =
      this.quickCreateExitAnimations.length > 0 ||
      this.quickCreateCreationAnimations.size > 0 ||
      this.quickCreateFinalFramePending ||
      Boolean(
        this.quickCreateGesture?.ghosts.some(
          (ghost) => now - ghost.createdAt < QUICK_CREATE_ANIMATION_DURATION,
        ),
      );
    if (hasQuickCreateAnimation) {
      const reducedMotion = prefersReducedMotion();
      const oldExitCount = this.quickCreateExitAnimations.length;
      const oldCreationCount = this.quickCreateCreationAnimations.size;
      const activeGhostAnimation =
        this.quickCreateGesture?.ghosts.some(
          (ghost) => now - ghost.createdAt < QUICK_CREATE_ANIMATION_DURATION,
        ) ?? false;
      this.quickCreateExitAnimations = this.quickCreateExitAnimations.filter(
        (animation) =>
          !reducedMotion &&
          now - animation.startedAt < QUICK_CREATE_ANIMATION_DURATION,
      );
      for (const [id, animation] of this.quickCreateCreationAnimations) {
        if (
          reducedMotion ||
          now - animation.startedAt >= QUICK_CREATE_ANIMATION_DURATION
        ) {
          this.quickCreateCreationAnimations.delete(id);
        }
      }
      if (this.quickCreateExitAnimations.length !== oldExitCount) {
        this.needsOverlayRender = true;
      }
      if (this.quickCreateCreationAnimations.size !== oldCreationCount) {
        this.needsRender = true;
      }
      if (this.quickCreateFinalFramePending && !activeGhostAnimation) {
        this.quickCreateFinalFramePending = false;
        this.needsOverlayRender = true;
      }
      if (!reducedMotion && this.quickCreateExitAnimations.length > 0) {
        this.needsOverlayRender = true;
      }
      if (!reducedMotion && this.quickCreateCreationAnimations.size > 0) {
        this.needsRender = true;
      }
      if (!reducedMotion && activeGhostAnimation) {
        this.needsOverlayRender = true;
      }
    }
    if (this.laserTrail.length > 0) {
      this.laserTrail = pruneLaserTrail(this.laserTrail, performance.now());
      this.needsOverlayRender = true;
    }
    if (!this.needsRender && !this.needsOverlayRender) return;
    const renderScene = this.needsRender;
    const renderOverlay = this.needsOverlayRender;
    this.needsRender = false;
    this.needsOverlayRender = false;
    const renderStartedAt = performance.now();
    if (renderScene) this.drawScene();
    if (renderOverlay) this.drawOverlay();
    if (import.meta.env.DEV) {
      this.renderFrameTimes.push(performance.now() - renderStartedAt);
      if (this.renderFrameTimes.length > 60) this.renderFrameTimes.shift();
    }
  };

  private drawScene(): void {
    const { ctx, viewport } = this;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, viewport.width, viewport.height);

    const presentationFrame = this.presentationFrame;
    const presentationMode = this.presentationMode;
    if (presentationMode && !presentationFrame) {
      ctx.fillStyle = "#111318";
      ctx.fillRect(0, 0, viewport.width, viewport.height);
      return;
    }
    const presentationViewport = presentationFrame
      ? getPresentationViewport(
          presentationFrame,
          viewport.width,
          viewport.height,
        )
      : null;
    ctx.fillStyle = presentationMode ? "#111318" : this.paperColor;
    ctx.fillRect(0, 0, viewport.width, viewport.height);
    if (presentationFrame && presentationViewport) {
      ctx.fillStyle = presentationFrame.background ?? this.paperColor;
      ctx.fillRect(
        presentationViewport.left,
        presentationViewport.top,
        presentationViewport.width,
        presentationViewport.height,
      );
    }

    ctx.save();
    if (presentationFrame && presentationViewport) {
      ctx.beginPath();
      ctx.rect(
        presentationViewport.left,
        presentationViewport.top,
        presentationViewport.width,
        presentationViewport.height,
      );
      ctx.clip();
    }
    ctx.translate(viewport.width / 2, viewport.height / 2);
    ctx.scale(this.camera.zoom, this.camera.zoom);
    ctx.translate(-this.camera.x, -this.camera.y);
    const worldViewport: Bounds = {
      x: this.camera.x - viewport.width / (2 * this.camera.zoom),
      y: this.camera.y - viewport.height / (2 * this.camera.zoom),
      width: viewport.width / this.camera.zoom,
      height: viewport.height / this.camera.zoom,
    };
    if (this.gridEnabled && !presentationMode) {
      this.drawGrid(ctx, worldViewport);
    }

    const previewElements = new Map<string, SketchElement>();
    // Default ink turns light on dark paper, or on a dark slide background.
    const paper = presentationFrame?.background ?? this.paperColor;
    const hiddenIds = new Set<string>();
    for (const { batch } of this.remotePreviews.values()) {
      for (const id of batch.deletedIds) hiddenIds.add(id);
      for (const element of batch.upserts) {
        hiddenIds.add(element.id);
        previewElements.set(element.id, element);
      }
    }

    for (const el of this.getElements()) {
      if (hiddenIds.has(el.id)) continue;
      if (!boundsIntersect(cameraBoundsForElement(el), worldViewport)) continue;
      if (
        presentationFrame &&
        !boundsIntersect(getAabb(el), presentationFrame)
      ) {
        continue;
      }
      if (this.frameRename?.frameId === el.id) {
        renderElement(ctx, el, this.images, {
          hideText: true,
          paper,
          elements: this.elements,
        });
        continue;
      }
      if (
        this.interaction.type === "editing_text" &&
        el.id === this.interaction.elementId
      ) {
        if (el.type === "note") {
          renderElement(ctx, el, this.images, {
            hideText: true,
            paper,
            elements: this.elements,
          });
        }
        continue;
      }
      const build = this.presentationMode ? this.presentationBuild : null;
      if (build?.hidden.has(el.id)) continue;
      const entering = build?.entering.get(el.id);
      if (entering) {
        const progress =
          (performance.now() - entering.startedAt) / ANIMATION_DURATION_MS;
        if (progress < 1) {
          const step = animationFrame(entering.effect, progress);
          ctx.save();
          ctx.globalAlpha *= step.opacity;
          ctx.translate(step.dx, step.dy);
          renderElement(ctx, el, this.images, {
            paper,
            elements: this.elements,
          });
          ctx.restore();
          this.needsRender = true;
          continue;
        }
        build!.entering.delete(el.id);
      }
      const creationAnimation = this.quickCreateCreationAnimations.get(el.id);
      if (creationAnimation) {
        this.drawQuickCreateCreatedElement(ctx, el, creationAnimation);
      } else {
        renderElement(ctx, el, this.images, { paper, elements: this.elements });
      }
    }
    for (const el of previewElements.values()) {
      if (!boundsIntersect(cameraBoundsForElement(el), worldViewport)) continue;
      if (
        presentationFrame &&
        !boundsIntersect(getAabb(el), presentationFrame)
      ) {
        continue;
      }
      renderElement(ctx, el, this.images, { paper, elements: this.elements });
    }
    const focus = this.presentationMode ? null : this.slideFocus;
    if (focus) {
      // Dim the board around the slide being edited.
      ctx.beginPath();
      ctx.rect(
        worldViewport.x,
        worldViewport.y,
        worldViewport.width,
        worldViewport.height,
      );
      ctx.rect(focus.x, focus.y, focus.width, focus.height);
      ctx.fillStyle = isDarkColor(this.paperColor)
        ? "rgba(0, 0, 0, 0.55)"
        : "rgba(244, 247, 246, 0.78)";
      ctx.fill("evenodd");
    }
    ctx.restore();
  }

  private drawOverlay(): void {
    const { viewport } = this;
    const ctx = this.overlayCtx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    if (this.separateCanvasLayers) {
      ctx.clearRect(0, 0, viewport.width, viewport.height);
    }

    const presentationFrame = this.presentationFrame;
    const presentationMode = this.presentationMode;
    if (presentationMode && !presentationFrame) return;
    const presentationViewport = presentationFrame
      ? getPresentationViewport(
          presentationFrame,
          viewport.width,
          viewport.height,
        )
      : null;
    ctx.save();
    if (presentationFrame && presentationViewport) {
      ctx.beginPath();
      ctx.rect(
        presentationViewport.left,
        presentationViewport.top,
        presentationViewport.width,
        presentationViewport.height,
      );
      ctx.clip();
    }
    ctx.translate(viewport.width / 2, viewport.height / 2);
    ctx.scale(this.camera.zoom, this.camera.zoom);
    ctx.translate(-this.camera.x, -this.camera.y);
    this.drawQuickCreatePreview(ctx);
    this.drawAlignGuides(ctx);
    this.drawConnectorShadow(ctx);
    ctx.restore();

    if (presentationMode) return;

    const previewElements = new Map<string, SketchElement>();
    for (const { batch } of this.remotePreviews.values()) {
      for (const element of batch.upserts) {
        previewElements.set(element.id, element);
      }
    }

    for (const selectedIds of this.remoteSelections.values()) {
      const selected = selectedIds.flatMap((id) => {
        const preview = previewElements.get(id);
        const element = preview ?? this.elements.get(id);
        return element ? [element] : [];
      });
      renderSelectionOverlay(ctx, selected, this.camera.snapshot, viewport, {
        handles: false,
      });
    }

    if (
      this.selection.size > 0 &&
      this.interaction.type !== "editing_text" &&
      this.interaction.type !== "drawing" &&
      this.interaction.type !== "lassoing" &&
      this.interaction.type !== "laser" &&
      this.tool !== "arrow" &&
      this.tool !== "line" &&
      this.tool !== "freehand" &&
      this.tool !== "draw-shape"
    ) {
      const selected = this.selectedElements();
      renderSelectionOverlay(ctx, selected, this.camera.snapshot, viewport, {
        handles: !this.selectionIsLocked(),
        frameRotation: this.getSelectionFrameRotation(selected),
      });
    }
    const branches = this.commandBranchLayout();
    if (branches) drawCommandBranches(ctx, branches);
    this.drawQuickCreateHandles(ctx);
    if (this.quickCreateGesture?.capped) {
      ctx.save();
      ctx.font = "12px sans-serif";
      ctx.textAlign = "center";
      ctx.fillStyle = "#0f766e";
      ctx.fillText("8 max", viewport.width / 2, 24);
      ctx.restore();
    }
    if (this.interaction.type === "selecting") {
      renderMarquee(
        ctx,
        this.interaction.start,
        this.interaction.current,
        this.camera.snapshot,
        viewport,
      );
    }
    if (this.interaction.type === "lassoing") {
      renderLasso(ctx, this.interaction.points, this.camera.snapshot, viewport);
    }
    renderLaserTrail(
      ctx,
      this.laserTrail,
      this.camera.snapshot,
      viewport,
      performance.now(),
    );
    if (
      import.meta.env.DEV &&
      this.cameraController.isAnimating()
    ) {
      this.drawCameraPerformanceOverlay(ctx);
    }
  }

  private drawCameraPerformanceOverlay(ctx: CanvasRenderingContext2D): void {
    if (this.renderFrameTimes.length === 0) return;
    const average =
      this.renderFrameTimes.reduce((sum, duration) => sum + duration, 0) /
      this.renderFrameTimes.length;
    const fps = average > 0 ? 1000 / average : 0;
    const label = `${average.toFixed(1)} ms · ${fps.toFixed(0)} FPS`;
    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.font = "11px sans-serif";
    ctx.textAlign = "right";
    ctx.fillStyle = "rgba(15, 23, 42, 0.78)";
    ctx.fillRect(this.viewport.width - 132, 8, 124, 22);
    ctx.fillStyle = "#ffffff";
    ctx.fillText(label, this.viewport.width - 14, 23);
    ctx.restore();
  }

  /**
   * Records what a right-click landed on (empty canvas or a shape, which it
   * selects) for the BoardUI context menu wrapped around the canvas, and lets
   * the event through so that menu opens. Read-only boards and presentations
   * block it, which keeps both that menu and the browser's closed.
   */
  private onContextMenu = (event: Event): void => {
    if (this.presentationMode || !(event instanceof MouseEvent)) {
      event.preventDefault();
      this.closeContextMenu();
      return;
    }
    const world = this.worldPoint(event);
    // Read-only boards still get the canvas menu, for its view settings.
    const hit = this.readOnly ? null : this.hitTest(world);
    if (!hit) {
      if (this.selection.size > 0) {
        this.selection = new Set();
        this.emit("selection");
        this.requestRender();
      }
    } else if (!this.selection.has(hit.id)) {
      this.selection = hit.groupId
        ? new Set(idsInGroup(hit.groupId, this.elements))
        : new Set([hit.id]);
      this.emit("selection");
      this.requestRender();
    }
    this.contextMenu = {
      x: event.clientX,
      y: event.clientY,
      world,
      onCanvas: !hit,
    };
    this.emit("contextmenu");
  };

  private onWheel = (event: WheelEvent): void => {
    event.preventDefault();
    if (this.presentationMode) return;
    this.interruptCameraAnimation();
    this.closeContextMenu();
    const rect = this.canvas.getBoundingClientRect();
    const screen = {
      x: event.clientX - rect.left,
      y: event.clientY - rect.top,
    };
    if (event.ctrlKey || event.metaKey) {
      const factor = event.deltaY > 0 ? 0.92 : 1.08;
      this.emit("camera_input");
      this.camera.zoomAt(screen, factor, this.viewport);
    } else {
      this.emit("camera_input");
      this.camera.panByScreen(-event.deltaX, -event.deltaY);
    }
    this.emit("camera");
    this.requestRender();
  };

  private onKeyDown = (event: KeyboardEvent): void => {
    if (this.presentationMode) return;
    const target = event.target as HTMLElement | null;
    if (
      (target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) ||
      (target instanceof Element &&
        target.closest(
          '.embed-overlay, .properties-panel, aside, [role="dialog"], [role="menu"], [contenteditable="true"], [data-quick-create-ignore]',
        )) ||
      document.activeElement instanceof HTMLIFrameElement ||
      this.interaction.type === "editing_text"
    ) {
      this.interruptCameraAnimation();
      return;
    }
    if (event.key === "Meta" || event.key === "Control") {
      this.commandHeld = true;
      this.requestOverlayRender();
    }
    if (event.key === "Escape" && this.quickCreateGesture) {
      event.preventDefault();
      event.stopImmediatePropagation();
      this.cancelQuickCreate();
      return;
    }
    const preferences = this.getQuickCreatePreferences();
    const direction = (
      Object.keys(preferences.keys) as QuickCreateDirection[]
    ).find((candidate) => preferences.keys[candidate] === event.code);
    if (
      direction &&
      (event.metaKey || event.ctrlKey) &&
      preferences.enabled &&
      !this.readOnly
    ) {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (event.repeat) return;
      if (this.quickCreateGesture) {
        this.addQuickCreateDirection(direction);
      } else {
        const source = this.quickCreateSource();
        if (!source) {
          this.interruptCameraAnimation();
          return;
        }
        const modifier = event.metaKey ? "meta" : "ctrl";
        const existingElements = this.getElements();
        this.quickCreateGesture = {
          sourceId: source.id,
          sourceElement: { ...source },
          sourceSnapshot: {
            x: source.x,
            y: source.y,
            width: source.width,
            height: source.height,
            rotation: source.rotation,
          },
          modifier,
          ghosts: [],
          capped: false,
          existingElements,
          successorCounts: countConnectedSuccessors(source, existingElements),
          collisionIndex: createQuickCreateCollisionIndex(
            source,
            existingElements,
          ),
          cameraInputRevision: this.cameraInputRevision,
        };
        this.onQuickCreateHint?.(modifier);
        this.addQuickCreateDirection(direction);
      }
      return;
    }
    this.interruptCameraAnimation();
    if (this.interaction.type === "drawing_linear") {
      if (event.key === "Enter") {
        event.preventDefault();
        this.finishDrawing();
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        this.cancelLinearDrawing();
        this.setTool("select");
        this.onToolChange?.("select");
        return;
      }
    }
    if (event.code === "Space") {
      this.spaceDown = true;
      this.updateCursor();
    }
  };

  private onKeyUp = (event: KeyboardEvent): void => {
    if (
      event.key === "Meta" ||
      event.key === "Control" ||
      event.code === "MetaLeft" ||
      event.code === "MetaRight" ||
      event.code === "ControlLeft" ||
      event.code === "ControlRight"
    ) {
      this.commandHeld = false;
      this.requestOverlayRender();
    }
    if (this.presentationMode) return;
    const gesture = this.quickCreateGesture;
    if (
      gesture &&
      ((gesture.modifier === "meta" &&
        (event.key === "Meta" ||
          event.code === "MetaLeft" ||
          event.code === "MetaRight")) ||
        (gesture.modifier === "ctrl" &&
          (event.key === "Control" ||
            event.code === "ControlLeft" ||
            event.code === "ControlRight")))
    ) {
      this.commitQuickCreateGesture();
      return;
    }
    if (event.code === "Space") {
      this.spaceDown = false;
      this.updateCursor();
    }
  };

  private onWindowBlur = (): void => {
    this.spaceDown = false;
    if (this.commandHeld) {
      this.commandHeld = false;
      this.requestOverlayRender();
    }
    if (this.interaction.type === "panning") {
      this.interaction = { type: "idle" };
    }
    this.updateCursor();
    this.commitQuickCreateGesture();
  };

  /** Branches for the one selected rectangle, diamond, or ellipse. */
  private commandBranchLayout() {
    if (
      !this.commandHeld ||
      this.readOnly ||
      this.presentationMode ||
      this.tool !== "select" ||
      this.selection.size !== 1 ||
      this.interaction.type !== "idle"
    ) {
      return null;
    }
    const selected = this.selectedElements()[0];
    if (!selected || selected.locked || !isConnectableShape(selected)) {
      return null;
    }
    return layoutCommandBranches(
      this.camera.worldToScreen(attachPoint(selected, "e"), this.viewport),
      selected.type,
    );
  }

  /**
   * Whether a text is an entity box's title or field list: one of the two
   * texts grouped with exactly one box and one divider. The title sits
   * above the divider.
   */
  entityRole(id: string): EntityRole | null {
    const parts = this.entityParts(id);
    if (!parts) return null;
    return parts.title.id === id ? "title" : "fields";
  }

  private entityParts(
    id: string,
  ): { title: TextElement; fields: TextElement } | null {
    const element = this.elements.get(id);
    if (element?.type !== "text" || !element.groupId || element.containerId) {
      return null;
    }
    const members = idsInGroup(element.groupId, this.elements)
      .map((memberId) => this.elements.get(memberId))
      .filter((member): member is SketchElement => Boolean(member));
    if (members.length !== 4) return null;
    const boxes = members.filter((member) => member.type === "rectangle");
    const dividers = members.filter((member) => member.type === "line");
    const texts = members.filter(
      (member): member is TextElement => member.type === "text",
    );
    if (boxes.length !== 1 || dividers.length !== 1 || texts.length !== 2) {
      return null;
    }
    const dividerY = dividers[0]!.y;
    const title = texts.find((text) => text.y < dividerY);
    const fields = texts.find((text) => text.y >= dividerY);
    return title && fields ? { title, fields } : null;
  }

  /**
   * Make an entity's box tall enough for its field list, so rows typed past
   * the bottom edge push the edge down instead of spilling out. The box
   * only grows here; dragging its handle still makes it smaller.
   */
  private growEntityToFit(fields: TextElement): void {
    if (fields.groupId == null || this.entityRole(fields.id) !== "fields") return;
    const box = idsInGroup(fields.groupId, this.elements)
      .map((memberId) => this.elements.get(memberId))
      .find((member) => member?.type === "rectangle");
    if (!box) return;
    const needed = fields.y + fields.height + ENTITY_BOTTOM_PADDING - box.y;
    if (needed <= box.height + 0.5) return;
    this.elements.set(box.id, { ...box, height: needed });
    this.dirty.add(box.id);
    this.requestRender();
  }

  /**
   * Enter in an entity's title: keep the title and carry on in the field
   * list, on a fresh "- " row ready for the next field.
   */
  advanceEntityEdit(title: string): void {
    const session = this.textEdit;
    if (!session || session.entityRole !== "title") return;
    const parts = this.entityParts(session.elementId);
    this.commitTextEdit(title);
    if (!parts) return;
    const fields = this.elements.get(parts.fields.id);
    if (fields?.type !== "text") return;
    const lines = fields.text.split("\n");
    const last = lines[lines.length - 1] ?? "";
    const initialText = /^-\s*$/.test(last)
      ? fields.text.replace(/-\s*$/, "- ")
      : `${fields.text}\n- `;
    this.selection = new Set(
      fields.groupId ? idsInGroup(fields.groupId, this.elements) : [fields.id],
    );
    this.emit("selection");
    this.beginTextEdit(fields, { initialText });
  }

  /**
   * Turn the selected shape into what a command branch offers, in place: an
   * entity box for data modelling, or one of the other two shape kinds.
   * The shape keeps its id, so connectors stay attached; its label moves
   * along (or becomes the entity's title).
   */
  private applyCommandBranch(id: CommandBranchId): void {
    const source = this.selectedElements()[0];
    if (!source || !isConnectableShape(source)) return;
    const label = findBoundText(source.id, this.elements.values()) ?? null;
    const before: SketchElement[] = [cloneElement(source)];
    if (label) before.push(cloneElement(label));
    const after: SketchElement[] = [];
    const added: string[] = [];
    let removedLabel: string | null = null;
    let titleToEdit: TextElement | null = null;

    if (id === "entity") {
      const groupId = createGroupId();
      const box = {
        ...source,
        type: "rectangle",
        width: Math.max(source.width, ENTITY_MIN_WIDTH),
        height: Math.max(source.height, ENTITY_MIN_HEIGHT),
        groupId,
      } as RectangleElement;
      const style = { ...this.getStyle(), strokeColor: source.strokeColor };
      const title = label?.text.trim() || "Entity";
      const parts = createEntityParts(box, style, this.nextZ(), title).map(
        (part) => ({ ...part, groupId, frameId: source.frameId ?? null }),
      );
      // The label becomes the title, so it goes.
      if (label) {
        this.removeElement(label.id);
        removedLabel = label.id;
      }
      for (const element of [box, ...parts]) {
        this.elements.set(element.id, element);
        this.dirty.add(element.id);
        this.deleted.delete(element.id);
        after.push(cloneElement(element));
      }
      added.push(...parts.map((part) => part.id));
      this.selection = new Set([box.id, ...added]);
      titleToEdit = parts[0] as TextElement;
    } else {
      const next = { ...source, type: id } as
        | RectangleElement
        | DiamondElement
        | EllipseElement;
      this.elements.set(next.id, next);
      this.dirty.add(next.id);
      after.push(cloneElement(next));
      // Re-fit the label to the new outline.
      if (label) {
        const fitted = layoutBoundText(next, label);
        this.elements.set(fitted.id, fitted);
        this.dirty.add(fitted.id);
        after.push(cloneElement(fitted));
      }
    }

    this.history.push({
      label: id === "entity" ? "Make entity" : "Switch shape",
      undo: () => {
        for (const addedId of added) this.removeElement(addedId);
        this.replaceElements(before);
      },
      redo: () => {
        if (removedLabel) this.removeElement(removedLabel);
        this.replaceElements(after);
      },
    });
    this.emit("selection");
    this.emit("history");
    this.emit("change");
    this.requestRender();
    // Straight into naming the entity: typing replaces "Entity".
    if (titleToEdit) this.beginTextEdit(titleToEdit, { selectAll: true });
  }

  private quickCreateSource(): QuickCreateShape | null {
    if (
      this.readOnly ||
      this.tool !== "select" ||
      this.selection.size !== 1 ||
      this.interaction.type !== "idle"
    ) {
      return null;
    }
    const selected = this.selectedElements()[0];
    if (
      !selected ||
      selected.locked ||
      selected.frameId ||
      !isQuickCreateShape(selected) ||
      (selected.type === "rectangle" && selected.fillParentId)
    ) {
      return null;
    }
    return selected;
  }

  private updateCursor(): void {
    if (
      this.spaceDown ||
      this.tool === "hand" ||
      this.interaction.type === "panning"
    ) {
      this.cursor = this.interaction.type === "panning" ? "grabbing" : "grab";
    } else if (this.tool === "eraser") {
      this.cursor = "cell";
    } else if (this.tool === "fill") {
      this.cursor = FILL_TOOL_CURSOR;
    } else if (this.tool !== "select") {
      this.cursor = "crosshair";
    } else {
      this.cursor = this.hoverCursor ?? "default";
    }
    this.canvas.style.cursor = this.cursor;
    this.emit("cursor");
  }

  private addQuickCreateDirection(direction: QuickCreateDirection): void {
    const gesture = this.quickCreateGesture;
    const source = gesture && this.elements.get(gesture.sourceId);
    if (!gesture || !source || !isQuickCreateShape(source)) {
      this.cancelQuickCreate();
      return;
    }
    if (gesture.ghosts.length >= 8) {
      gesture.capped = true;
      this.requestOverlayRender();
      return;
    }

    const sameDirection = gesture.ghosts.filter(
      (ghost) => ghost.direction === direction,
    );
    const placements = computeGhostPlacements({
      source,
      direction,
      existingElements: gesture.existingElements,
      pendingGhosts: gesture.ghosts,
      successorCounts: gesture.successorCounts,
      collisionIndex: gesture.collisionIndex,
    });
    const existing = sameDirection.map((ghost, index) => ({
      ...ghost,
      ...(placements[index] ?? {}),
    }));
    const newPlacement = placements[placements.length - 1];
    if (!newPlacement) return;
    gesture.ghosts = [
      ...gesture.ghosts.filter((ghost) => ghost.direction !== direction),
      ...existing,
      {
        ...newPlacement,
        id: createElementId(),
        createdAt: performance.now(),
      },
    ];
    gesture.capped = false;
    this.quickCreateFinalFramePending = true;
    this.scheduleQuickCreateAutoFit(gesture);
    this.requestOverlayRender();
  }

  private commitQuickCreateGesture(): void {
    const gesture = this.quickCreateGesture;
    if (!gesture) return;
    this.queueQuickCreateExit(gesture);
    this.cancelPendingCameraFit();
    this.quickCreateGesture = null;
    this.quickCreateFinalFramePending = false;
    const source = this.elements.get(gesture.sourceId);
    if (
      !source ||
      !isQuickCreateShape(source) ||
      this.quickCreateSource()?.id !== source.id ||
      !this.selection.has(source.id) ||
      this.selection.size !== 1 ||
      source.x !== gesture.sourceSnapshot.x ||
      source.y !== gesture.sourceSnapshot.y ||
      source.width !== gesture.sourceSnapshot.width ||
      source.height !== gesture.sourceSnapshot.height ||
      source.rotation !== gesture.sourceSnapshot.rotation
    ) {
      this.queueQuickCreateExit(gesture);
      this.requestOverlayRender();
      return;
    }
    const last = gesture.ghosts[gesture.ghosts.length - 1];
    if (!last) {
      this.queueQuickCreateExit(gesture);
      this.requestOverlayRender();
      return;
    }
    this.commitQuickCreateShapes(
      source,
      gesture.ghosts,
      last.direction,
      gesture.ghosts,
      gesture.cameraInputRevision,
    );
  }

  private commitQuickCreateShapes(
    source: QuickCreateShape,
    placements: QuickCreatePlacement[],
    announceDirection: QuickCreateDirection,
    ghostTransitions?: readonly QuickCreateGhost[],
    autoFitRevision?: number,
  ): void {
    const currentSource = this.elements.get(source.id);
    if (
      this.readOnly ||
      !currentSource ||
      !isQuickCreateShape(currentSource) ||
      currentSource.locked ||
      currentSource.frameId
    ) {
      return;
    }
    const created: SketchElement[] = [];
    const shapes: QuickCreateShape[] = [];
    const labels: TextElement[] = [];
    const sourceLabel = findBoundText(source.id, this.elements.values());
    const labelStyle: DrawStyle = {
      ...this.getStyle(),
      ...(sourceLabel
        ? {
            fontSize: sourceLabel.fontSize,
            fontFamily: sourceLabel.fontFamily,
            fontWeight: sourceLabel.fontWeight,
            fontStyle: sourceLabel.fontStyle,
          }
        : {}),
      textAlign: "center",
      verticalAlign: "middle",
    };
    let zIndex = this.nextZ();
    try {
      for (const [index, placement] of placements.entries()) {
        const shape = { ...source };
        const ghost = ghostTransitions?.[index];
        shape.id =
          ghost && !this.elements.has(ghost.id) ? ghost.id : createElementId();
        shape.x = placement.x;
        shape.y = placement.y;
        shape.width = placement.width;
        shape.height = placement.height;
        shape.rotation = placement.rotation;
        shape.groupId = source.groupId;
        shape.frameId = source.frameId ?? null;
        shape.locked = false;
        shape.zIndex = zIndex++;
        shape.seed = stableSeed(shape.id);
        if (shape.type === "rectangle") {
          delete shape.fillParentId;
          delete shape.fillClip;
        }
        shapes.push(shape);
      }

      const arrows = placements.map((placement, index) =>
        this.quickCreateArrow(
          source,
          shapes[index]!,
          placement.direction,
          createElementId(),
          zIndex++,
          false,
        ),
      );
      for (const shape of shapes) {
        const label = createText(shape.x, shape.y, labelStyle, zIndex++);
        label.containerId = shape.id;
        label.frameId = shape.frameId ?? null;
        labels.push(layoutBoundText(shape, label));
      }
      created.push(...shapes, ...arrows, ...labels);
    } catch (error) {
      this.onQuickCreateError?.(error);
      console.error("Quick-create could not prepare the new elements.", error);
      return;
    }

    const newest = shapes[shapes.length - 1];
    const newestLabel = labels[labels.length - 1];
    if (!newest || !newestLabel) return;
    try {
      for (const element of created) {
        this.elements.set(element.id, cloneElement(element));
        this.dirty.add(element.id);
        this.deleted.delete(element.id);
      }
      if (!prefersReducedMotion()) {
        const now = performance.now();
        for (const [index, shape] of shapes.entries()) {
          const ghost = ghostTransitions?.[index];
          const progress = ghost
            ? Math.min(
                1,
                Math.max(
                  0,
                  (now - ghost.createdAt) / QUICK_CREATE_ANIMATION_DURATION,
                ),
              )
            : 0;
          const eased = 1 - (1 - progress) ** 3;
          this.quickCreateCreationAnimations.set(shape.id, {
            startedAt: now,
            startScale: 0.72 + eased * 0.28,
            startOpacity: QUICK_CREATE_GHOST_OPACITY * (0.8 + eased * 0.2),
          });
        }
      }
      this.history.push({
        label: "Quick create",
        undo: () => {
          for (const element of created) this.removeElement(element.id);
          this.selection = new Set([source.id]);
          this.textEdit = null;
          if (this.interaction.type === "editing_text") {
            this.interaction = { type: "idle" };
            this.emit("textedit");
          }
          this.emit("selection");
        },
        redo: () => {
          for (const element of created) {
            this.elements.set(element.id, cloneElement(element));
            this.dirty.add(element.id);
            this.deleted.delete(element.id);
          }
          this.selection = new Set([newest.id]);
          this.emit("selection");
        },
      });
    } catch (error) {
      for (const element of created) {
        this.elements.delete(element.id);
        this.dirty.delete(element.id);
        this.deleted.delete(element.id);
        this.quickCreateCreationAnimations.delete(element.id);
      }
      this.onQuickCreateError?.(error);
      console.error("Quick-create commit failed and was rolled back.", error);
      return;
    }

    this.selection = new Set([newest.id]);
    this.emit("selection");
    this.emit("history");
    this.emit("change");
    this.beginTextEdit(newestLabel);
    if (autoFitRevision !== undefined) {
      const bounds = unionBounds(
        [source, ...created].map(cameraBoundsForElement),
      );
      const focusBounds = cameraBoundsForElement(source);
      if (bounds) {
        this.applyCameraFit({
          bounds,
          focusBounds,
          cameraInputRevision: autoFitRevision,
        });
      }
    }
    this.onQuickCreateAnnouncement?.(
      `Created connected shape to the ${announceDirection}`,
    );
    this.requestRender();
  }

  private commitQuickCreateArrow(
    source: QuickCreateShape,
    target: QuickCreateShape,
    direction: QuickCreateDirection,
  ): void {
    if (
      this.readOnly ||
      !this.elements.has(source.id) ||
      !this.elements.has(target.id)
    ) {
      return;
    }
    const arrow = this.quickCreateArrow(
      source,
      target,
      direction,
      createElementId(),
      this.nextZ(),
      false,
    );
    try {
      this.elements.set(arrow.id, cloneElement(arrow));
      this.dirty.add(arrow.id);
      this.deleted.delete(arrow.id);
      this.history.push({
        label: "Connect shapes",
        undo: () => this.removeElement(arrow.id),
        redo: () => {
          this.elements.set(arrow.id, cloneElement(arrow));
          this.dirty.add(arrow.id);
          this.deleted.delete(arrow.id);
        },
      });
    } catch (error) {
      this.elements.delete(arrow.id);
      this.dirty.delete(arrow.id);
      this.deleted.delete(arrow.id);
      this.onQuickCreateError?.(error);
      console.error(
        "Quick-create connector failed and was rolled back.",
        error,
      );
      return;
    }
    this.selection = new Set([source.id]);
    this.emit("selection");
    this.emit("history");
    this.emit("change");
    this.onQuickCreateAnnouncement?.(`Connected shape to the ${direction}`);
    this.requestRender();
  }

  private quickCreateArrow(
    source: QuickCreateShape,
    target: QuickCreateShape,
    direction: QuickCreateDirection,
    id: string,
    zIndex: number,
    preview: boolean,
  ): ArrowElement {
    const sides = directionSides(direction);
    const style: DrawStyle = {
      ...this.getStyle(),
      arrowType: "elbow",
      ...(preview ? { strokeStyle: "dashed" as const } : {}),
    };
    const arrow = createArrow(0, 0, style, zIndex);
    arrow.id = id;
    arrow.seed = stableSeed(id);
    arrow.groupId = source.groupId;
    arrow.frameId = source.frameId ?? null;
    arrow.startBinding = {
      elementId: source.id,
      focus: 0.5,
      side: sides.source,
    };
    arrow.endBinding = {
      elementId: target.id,
      focus: 0.5,
      side: sides.target,
    };
    return applyArrowRoute(
      arrow,
      attachPoint(source, sides.source),
      attachPoint(target, sides.target),
    );
  }

  private quickCreateHandleLayouts(
    source: QuickCreateShape,
  ): Array<{ direction: QuickCreateDirection; screen: Point }> {
    const bounds = selectionBounds([source]);
    if (!bounds) return [];
    // 44 screen px keeps the 22px buttons clear of the selection's edge
    // resize handles at every zoom level.
    const offset = 44 / this.camera.zoom;
    return [
      {
        direction: "up",
        screen: this.camera.worldToScreen(
          { x: bounds.x + bounds.width / 2, y: bounds.y - offset },
          this.viewport,
        ),
      },
      {
        direction: "right",
        screen: this.camera.worldToScreen(
          {
            x: bounds.x + bounds.width + offset,
            y: bounds.y + bounds.height / 2,
          },
          this.viewport,
        ),
      },
      {
        direction: "down",
        screen: this.camera.worldToScreen(
          {
            x: bounds.x + bounds.width / 2,
            y: bounds.y + bounds.height + offset,
          },
          this.viewport,
        ),
      },
      {
        direction: "left",
        screen: this.camera.worldToScreen(
          { x: bounds.x - offset, y: bounds.y + bounds.height / 2 },
          this.viewport,
        ),
      },
    ];
  }

  private drawQuickCreateHandles(ctx: CanvasRenderingContext2D): void {
    const preferences = this.getQuickCreatePreferences();
    const source = this.quickCreateSource();
    if (
      !preferences.enabled ||
      !source ||
      this.readOnly ||
      this.quickCreateGesture ||
      this.quickCreatePointer
    ) {
      return;
    }
    for (const { direction, screen } of this.quickCreateHandleLayouts(source)) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(screen.x, screen.y, 22, 0, Math.PI * 2);
      ctx.fillStyle = "#ffffff";
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#0f766e";
      ctx.stroke();
      ctx.beginPath();
      if (direction === "up" || direction === "down") {
        const sign = direction === "up" ? -1 : 1;
        ctx.moveTo(screen.x, screen.y - sign * 7);
        ctx.lineTo(screen.x, screen.y + sign * 7);
        ctx.lineTo(screen.x - 4, screen.y + sign * 3);
        ctx.moveTo(screen.x, screen.y + sign * 7);
        ctx.lineTo(screen.x + 4, screen.y + sign * 3);
      } else {
        const sign = direction === "left" ? -1 : 1;
        ctx.moveTo(screen.x - sign * 7, screen.y);
        ctx.lineTo(screen.x + sign * 7, screen.y);
        ctx.lineTo(screen.x + sign * 3, screen.y - 4);
        ctx.moveTo(screen.x + sign * 7, screen.y);
        ctx.lineTo(screen.x + sign * 3, screen.y + 4);
      }
      ctx.strokeStyle = "#0f766e";
      ctx.lineWidth = 2;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.stroke();
      ctx.restore();
    }
  }

  private hitQuickCreateHandle(
    screen: Point,
  ): { source: QuickCreateShape; direction: QuickCreateDirection } | null {
    if (
      !this.getQuickCreatePreferences().enabled ||
      this.readOnly ||
      this.quickCreateGesture
    ) {
      return null;
    }
    const source = this.quickCreateSource();
    if (!source) return null;
    const handle = this.quickCreateHandleLayouts(source).find(
      (candidate) =>
        Math.hypot(
          screen.x - candidate.screen.x,
          screen.y - candidate.screen.y,
        ) <= 22,
    );
    return handle ? { source, direction: handle.direction } : null;
  }

  private drawQuickCreatePreview(ctx: CanvasRenderingContext2D): void {
    const gesture = this.quickCreateGesture;
    if (gesture) {
      const reducedMotion = prefersReducedMotion();
      const now = performance.now();
      for (const ghost of gesture.ghosts) {
        const progress = reducedMotion
          ? 1
          : Math.min(
              1,
              Math.max(
                0,
                (now - ghost.createdAt) / QUICK_CREATE_ANIMATION_DURATION,
              ),
            );
        const eased = 1 - (1 - progress) ** 3;
        this.drawQuickCreateGhost(
          ctx,
          gesture.sourceElement,
          ghost,
          QUICK_CREATE_GHOST_OPACITY * (0.8 + eased * 0.2),
          0.72 + eased * 0.28,
        );
      }
    }

    const reducedMotion = prefersReducedMotion();
    const now = performance.now();
    for (const animation of this.quickCreateExitAnimations) {
      const progress = reducedMotion
        ? 1
        : Math.min(
            1,
            Math.max(
              0,
              (now - animation.startedAt) / QUICK_CREATE_ANIMATION_DURATION,
            ),
          );
      const eased = 1 - (1 - progress) ** 3;
      this.drawQuickCreateGhost(
        ctx,
        animation.source,
        animation.ghost,
        QUICK_CREATE_GHOST_OPACITY * (1 - eased),
        1 - 0.28 * eased,
      );
    }

    const pointer = this.quickCreatePointer;
    if (!pointer || !pointer.moved) return;
    const source = this.elements.get(pointer.sourceId);
    if (!source || !isQuickCreateShape(source)) return;
    const hit = this.hitTest(pointer.currentWorld);
    const target =
      hit && hit.id !== source.id && isQuickCreateShape(hit) ? hit : null;
    const direction = directionFromPoints(
      elementCenter(source),
      pointer.currentWorld,
    );
    const shape = this.createGhostShape(
      source,
      {
        direction,
        x: pointer.currentWorld.x - source.width / 2,
        y: pointer.currentWorld.y - source.height / 2,
        width: source.width,
        height: source.height,
        rotation: source.rotation,
      },
      `quick-create-pointer-${pointer.pointerId}`,
    );
    const endpoint = target ?? shape;
    const arrow = this.quickCreateArrow(
      source,
      endpoint,
      direction,
      `quick-create-pointer-${pointer.pointerId}-arrow`,
      shape.zIndex,
      true,
    );
    shape.opacity *= QUICK_CREATE_GHOST_OPACITY;
    arrow.opacity *= QUICK_CREATE_GHOST_OPACITY;
    renderElement(ctx, arrow, this.images, { paper: this.paperColor });
    if (!target)
      renderElement(ctx, shape, this.images, { paper: this.paperColor });
  }

  private drawQuickCreateGhost(
    ctx: CanvasRenderingContext2D,
    source: QuickCreateShape,
    ghost: QuickCreateGhost,
    opacity: number,
    scale: number,
  ): void {
    const shape = this.createGhostShape(source, ghost, ghost.id);
    const arrow = this.quickCreateArrow(
      source,
      shape,
      ghost.direction,
      `${ghost.id}-arrow`,
      shape.zIndex,
      true,
    );
    shape.opacity *= opacity;
    arrow.opacity *= opacity;
    renderElement(ctx, arrow, this.images, { paper: this.paperColor });
    ctx.save();
    ctx.translate(shape.x + shape.width / 2, shape.y + shape.height / 2);
    ctx.scale(scale, scale);
    ctx.translate(-(shape.x + shape.width / 2), -(shape.y + shape.height / 2));
    renderElement(ctx, shape, this.images, { paper: this.paperColor });
    ctx.restore();
  }

  private drawQuickCreateCreatedElement(
    ctx: CanvasRenderingContext2D,
    element: SketchElement,
    animation: QuickCreateCreationAnimation,
  ): void {
    const progress = Math.min(
      1,
      Math.max(
        0,
        (performance.now() - animation.startedAt) /
          QUICK_CREATE_ANIMATION_DURATION,
      ),
    );
    const eased = 1 - (1 - progress) ** 3;
    const scale = animation.startScale + (1 - animation.startScale) * eased;
    const opacity =
      animation.startOpacity + (1 - animation.startOpacity) * eased;
    const animated = { ...element, opacity: element.opacity * opacity };
    ctx.save();
    ctx.translate(
      element.x + element.width / 2,
      element.y + element.height / 2,
    );
    ctx.scale(scale, scale);
    ctx.translate(
      -(element.x + element.width / 2),
      -(element.y + element.height / 2),
    );
    renderElement(ctx, animated, this.images, { paper: this.paperColor });
    ctx.restore();
  }

  private createGhostShape(
    source: QuickCreateShape,
    placement: QuickCreatePlacement,
    id: string,
  ): QuickCreateShape {
    const shape = { ...source };
    shape.id = id;
    shape.x = placement.x;
    shape.y = placement.y;
    shape.width = placement.width;
    shape.height = placement.height;
    shape.rotation = placement.rotation;
    shape.seed = stableSeed(id);
    shape.strokeStyle = "dashed";
    if (shape.type === "rectangle") {
      delete shape.fillParentId;
      delete shape.fillClip;
    }
    return shape;
  }

  private scheduleQuickCreateAutoFit(gesture: QuickCreateGesture): void {
    if (!this.getAutoAdjustView() || this.readOnly || this.presentationMode) {
      return;
    }
    const request = this.quickCreateFitRequest(gesture);
    if (!request) return;
    this.pendingCameraFit = request;
    if (this.cameraFitFrame !== null) return;
    this.cameraFitFrame = requestAnimationFrame(() => {
      this.cameraFitFrame = null;
      const pending = this.pendingCameraFit;
      this.pendingCameraFit = null;
      if (pending) this.applyCameraFit(pending);
    });
  }

  private quickCreateFitRequest(
    gesture: QuickCreateGesture,
  ): CameraFitRequest | null {
    const source = this.elements.get(gesture.sourceId);
    if (!source || !isQuickCreateShape(source)) return null;
    const content: SketchElement[] = [source];
    for (const ghost of gesture.ghosts) {
      const shape = this.createGhostShape(
        gesture.sourceElement,
        ghost,
        ghost.id,
      );
      content.push(
        shape,
        this.quickCreateArrow(
          source,
          shape,
          ghost.direction,
          `${ghost.id}-arrow`,
          shape.zIndex,
          true,
        ),
      );
    }
    const bounds = unionBounds(content.map(cameraBoundsForElement));
    const focusBounds = cameraBoundsForElement(source);
    return bounds && focusBounds
      ? {
          bounds,
          focusBounds,
          cameraInputRevision: gesture.cameraInputRevision,
        }
      : null;
  }

  private applyCameraFit(request: CameraFitRequest): void {
    if (
      request.cameraInputRevision !== this.cameraInputRevision ||
      !this.getAutoAdjustView() ||
      this.readOnly ||
      this.presentationMode
    ) {
      this.cameraFitRequest = null;
      this.cameraController.cancel();
      return;
    }
    const target = computeTargetCamera({
      bounds: request.bounds,
      camera: this.camera.snapshot,
      viewportSize: this.viewport,
      insets: this.cameraInsets,
      focusBounds: request.focusBounds,
      padding: 64,
      minZoom: 0.3,
    });
    if (!target) {
      this.cameraFitRequest = null;
      this.cameraController.cancel();
      return;
    }
    this.cameraFitRequest = request;
    this.cameraController.animateTo(target, {
      focalPoint: {
        x: request.focusBounds.x + request.focusBounds.width / 2,
        y: request.focusBounds.y + request.focusBounds.height / 2,
      },
      viewportSize: this.viewport,
    });
  }

  private refitCameraIfNeeded(): void {
    const request = this.cameraFitRequest;
    if (request) this.applyCameraFit(request);
  }

  private cancelPendingCameraFit(): void {
    if (this.cameraFitFrame !== null) {
      cancelAnimationFrame(this.cameraFitFrame);
      this.cameraFitFrame = null;
    }
    this.pendingCameraFit = null;
  }

  private refreshCameraInsets(): void {
    const root = this.canvas.closest<HTMLElement>("[data-camera-editor-root]");
    if (!root) return;
    const canvasRect = this.canvas.getBoundingClientRect();
    if (canvasRect.width <= 0 || canvasRect.height <= 0) return;

    const next: CameraInsets = { top: 0, right: 0, bottom: 0, left: 0 };
    const near = 48;
    for (const element of root.querySelectorAll<HTMLElement>(
      "[data-camera-inset]",
    )) {
      const rect = element.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) continue;
      const topDistance = Math.abs(rect.top - canvasRect.top);
      const bottomDistance = Math.abs(canvasRect.bottom - rect.bottom);
      const leftDistance = Math.abs(rect.left - canvasRect.left);
      const rightDistance = Math.abs(canvasRect.right - rect.right);
      const wide = rect.width >= canvasRect.width * 0.6;
      const tall = rect.height >= canvasRect.height * 0.6;

      if (wide || (!tall && !wide)) {
        if (topDistance <= near && topDistance <= bottomDistance) {
          next.top = Math.max(next.top, rect.bottom - canvasRect.top);
        } else if (bottomDistance <= near) {
          next.bottom = Math.max(next.bottom, canvasRect.bottom - rect.top);
        }
      }
      if (tall || (!tall && !wide)) {
        if (leftDistance <= near && leftDistance <= rightDistance) {
          next.left = Math.max(next.left, rect.right - canvasRect.left);
        } else if (rightDistance <= near) {
          next.right = Math.max(next.right, canvasRect.right - rect.left);
        }
      }
    }

    if (
      Math.abs(next.top - this.cameraInsets.top) < 1 &&
      Math.abs(next.right - this.cameraInsets.right) < 1 &&
      Math.abs(next.bottom - this.cameraInsets.bottom) < 1 &&
      Math.abs(next.left - this.cameraInsets.left) < 1
    ) {
      return;
    }
    this.cameraInsets = next;
    if (this.quickCreateGesture) {
      this.scheduleQuickCreateAutoFit(this.quickCreateGesture);
    } else {
      this.refitCameraIfNeeded();
    }
  }

  private observeCameraInsets(root: Element): void {
    root.querySelectorAll("[data-camera-inset]").forEach((element) => {
      if (this.observedCameraInsets.has(element)) return;
      this.observedCameraInsets.add(element);
      this.resizeObserver.observe(element);
    });
  }

  private onCameraAnimationUpdate(): void {
    this.requestRender();
    const now = performance.now();
    if (
      now - this.lastCameraUpdateEmittedAt >= 50 ||
      !this.cameraController.isAnimating()
    ) {
      this.lastCameraUpdateEmittedAt = now;
      this.emit("camera");
    }
    if (!this.cameraController.isAnimating() && !this.quickCreateGesture) {
      this.cameraFitRequest = null;
    }
  }

  private beginPinchGesture(): void {
    const touches = [...this.activeTouchPointers.entries()].slice(0, 2);
    if (touches.length < 2) return;
    const [[pointerId, first], [, second]] = touches;

    if (this.activePointerId === pointerId) {
      if (this.quickCreatePointer?.pointerId === pointerId) {
        this.quickCreatePointer = null;
        this.requestOverlayRender();
      }
      if (this.interaction.type === "drawing") {
        const element = this.elements.get(this.interaction.elementId);
        if (element?.type === "freehand" && element.points.length <= 1) {
          this.elements.delete(element.id);
          this.dirty.delete(element.id);
          this.deleted.delete(element.id);
          this.interaction = { type: "idle" };
          this.requestRender();
        } else {
          this.processPointerUp(this.createTouchPointerUp(pointerId, first));
        }
      } else {
        this.processPointerUp(this.createTouchPointerUp(pointerId, first));
      }
      this.activePointerId = null;
    }

    const midpoint = {
      x: (first.x + second.x) / 2,
      y: (first.y + second.y) / 2,
    };
    this.pinchGesture = {
      midpoint,
      distance: Math.max(1, Math.hypot(second.x - first.x, second.y - first.y)),
    };
    for (const [id] of touches) this.canvas.setPointerCapture(id);
    this.updateCursor();
  }

  private createTouchPointerUp(pointerId: number, point: Point): PointerEvent {
    const rect = this.canvas.getBoundingClientRect();
    const event = new MouseEvent("pointerup", {
      button: 0,
      bubbles: true,
      clientX: rect.left + point.x,
      clientY: rect.top + point.y,
    });
    Object.defineProperties(event, {
      pointerId: { value: pointerId },
      pointerType: { value: "touch" },
    });
    return event as PointerEvent;
  }

  private updatePinchGesture(): void {
    const gesture = this.pinchGesture;
    const touches = [...this.activeTouchPointers.values()].slice(0, 2);
    if (!gesture || touches.length < 2) return;
    const [first, second] = touches;
    const midpoint = {
      x: (first.x + second.x) / 2,
      y: (first.y + second.y) / 2,
    };
    const distance = Math.max(
      1,
      Math.hypot(second.x - first.x, second.y - first.y),
    );

    this.emit("camera_input");
    this.camera.zoomAt(
      gesture.midpoint,
      distance / gesture.distance,
      this.viewport,
    );
    this.camera.panByScreen(
      midpoint.x - gesture.midpoint.x,
      midpoint.y - gesture.midpoint.y,
    );
    this.pinchGesture = { midpoint, distance };
    this.emit("camera");
    this.requestRender();
  }

  /** Whether one finger pans and only a pen draws. */
  isPenMode(): boolean {
    return this.penMode;
  }

  setPenMode(on: boolean): void {
    if (this.penMode === on) return;
    this.penMode = on;
    this.emit("penmode");
  }

  /**
   * Palm rejection. A pen wins over touch: touches that land while the pen
   * is down are a resting hand, and a pen that lands on top of a touch
   * (the palm came down first) cancels whatever that touch started.
   * Returns true when the event is a palm and must be ignored.
   */
  private rejectPalm(event: PointerEvent): boolean {
    if (event.pointerType === "pen") {
      this.penDownId = event.pointerId;
      this.cancelTouchInput();
      this.setPenMode(true);
      return false;
    }
    if (event.pointerType !== "touch" || this.penDownId === null) {
      return false;
    }
    this.ignoredPointers.add(event.pointerId);
    event.preventDefault();
    return true;
  }

  /** Drops every touch in progress, undoing a stroke a palm started. */
  private cancelTouchInput(): void {
    if (this.activeTouchPointers.size === 0) return;
    const touches = [...this.activeTouchPointers];
    const activeTouch =
      this.activePointerId !== null &&
      this.activeTouchPointers.has(this.activePointerId);
    this.activeTouchPointers.clear();
    for (const [id] of touches) {
      this.ignoredPointers.add(id);
      if (this.canvas.hasPointerCapture?.(id)) {
        this.canvas.releasePointerCapture(id);
      }
    }
    if (this.pinchGesture) {
      this.pinchGesture = null;
      this.interaction = { type: "idle" };
    } else if (activeTouch) {
      const state = this.interaction;
      if (state.type === "drawing") {
        // Not in history yet, so dropping it leaves nothing to undo.
        this.elements.delete(state.elementId);
        this.dirty.delete(state.elementId);
        this.deleted.delete(state.elementId);
        if (this.selection.delete(state.elementId)) this.emit("selection");
        this.interaction = { type: "idle" };
      } else if (state.type === "panning") {
        this.interaction = { type: "idle" };
      } else {
        const point = touches.find(([id]) => id === this.activePointerId)!;
        this.processPointerUp(this.createTouchPointerUp(point[0], point[1]));
      }
    }
    if (activeTouch) this.activePointerId = null;
    this.updateCursor();
    this.requestRender();
  }

  private onPointerDown = (event: PointerEvent): void => {
    if (this.presentationMode) return;
    if (this.rejectPalm(event)) return;
    // Pressing the canvas saves a frame name that is still being typed.
    if (this.frameRename) this.frameRenameCommit?.();
    this.interruptCameraAnimation();
    this.cancelQuickCreate();
    if (event.button === 0) this.closeContextMenu();
    if (event.pointerType === "touch") {
      this.activeTouchPointers.set(event.pointerId, this.screenPoint(event));
      if (this.activeTouchPointers.size >= 2) {
        if (
          !this.pinchGesture &&
          (this.activePointerId === null ||
            this.activeTouchPointers.has(this.activePointerId))
        ) {
          this.beginPinchGesture();
        }
        event.preventDefault();
        return;
      }
    }
    this.activePointerId = event.pointerId;
    if (
      event.button === 1 ||
      this.spaceDown ||
      this.tool === "hand" ||
      (this.penMode && event.pointerType === "touch")
    ) {
      this.interaction = {
        type: "panning",
        lastX: event.clientX,
        lastY: event.clientY,
      };
      this.canvas.setPointerCapture(event.pointerId);
      this.updateCursor();
      return;
    }
    if (event.button !== 0) return;
    const branch = this.commandBranchLayout();
    const branchId = branch
      ? hitCommandBranch(branch, this.screenPoint(event))
      : null;
    if (branchId) {
      event.preventDefault();
      this.applyCommandBranch(branchId);
      return;
    }
    const quickCreateHandle = this.hitQuickCreateHandle(
      this.screenPoint(event),
    );
    if (quickCreateHandle) {
      const world = this.worldPoint(event);
      this.quickCreatePointer = {
        id: createElementId(),
        pointerId: event.pointerId,
        sourceId: quickCreateHandle.source.id,
        direction: quickCreateHandle.direction,
        currentWorld: world,
        startScreen: this.screenPoint(event),
        moved: false,
      };
      event.preventDefault();
      this.canvas.setPointerCapture(event.pointerId);
      this.requestOverlayRender();
      return;
    }
    if (this.interaction.type === "editing_text") {
      this.commitTextEdit();
      // Empty/pre-focus commits are ignored so the overlay can keep editing.
      if (this.interaction.type === "editing_text") return;
    }

    // Native file dialogs hang on macOS if the canvas still holds pointer capture.
    if (this.tool === "image") {
      event.preventDefault();
      if (!this.readOnly) this.onImageRequest?.();
      return;
    }

    if (this.tool === "text" || this.tool === "note") {
      event.preventDefault();
      if (this.readOnly) return;
      const world = this.worldPoint(event);
      const hit = this.hitTest(world);
      if (hit && isEditableText(hit) && hit.type === this.tool) {
        this.selection = new Set([hit.id]);
        this.emit("selection");
        this.beginTextEdit(hit);
        return;
      }
      if (this.tool === "note") {
        const created = createNote(
          world.x - NOTE_DEFAULT_WIDTH / 2,
          world.y - NOTE_DEFAULT_HEIGHT / 2,
          this.getStyle(),
          this.nextZ(),
        );
        const el = attachToContainingFrame(created, this.elements.values());
        if (!isEditableText(el)) return;
        this.elements.set(el.id, el);
        this.dirty.add(el.id);
        this.selection = new Set([el.id]);
        this.history.push({
          label: "Note",
          undo: () => this.removeElement(el.id),
          redo: () => {
            this.elements.set(el.id, cloneElement(el));
            this.dirty.add(el.id);
            this.deleted.delete(el.id);
          },
        });
        this.emit("history");
        this.beginTextEdit(el);
        return;
      }
      this.canvas.setPointerCapture(event.pointerId);
      this.startTextCreate(world);
      return;
    }

    if (this.tool === "embed") {
      event.preventDefault();
      if (this.readOnly) return;
      this.placeEmbed(this.worldPoint(event));
      return;
    }

    if (this.tool === "fill") {
      if (this.readOnly) return;
      this.bucketFill(this.worldPoint(event));
      return;
    }

    const world = this.worldPoint(event);
    this.canvas.setPointerCapture(event.pointerId);

    if (this.interaction.type === "drawing_linear") {
      this.beginLinearSegment(world, event);
      return;
    }

    if (this.tool === "eraser") {
      if (this.readOnly) return;
      const hit = this.hitTest(world);
      if (hit && !hit.locked) {
        this.selection = new Set([hit.id]);
        this.deleteSelected();
      }
      return;
    }

    if (this.tool === "laser") {
      if (this.readOnly) return;
      this.laserTrail.push({ x: world.x, y: world.y, t: performance.now() });
      this.interaction = { type: "laser" };
      this.requestRender();
      return;
    }

    if (this.tool === "lasso" || (this.tool === "select" && event.altKey)) {
      this.interaction = { type: "lassoing", points: [world] };
      if (!event.shiftKey) this.selection.clear();
      this.emit("selection");
      this.requestRender();
      return;
    }

    if (this.tool !== "select") {
      if (this.readOnly) return;
      this.startDrawing(world, event);
      return;
    }

    if (!this.readOnly && !this.selectionIsLocked()) {
      const linearPoint = this.hitLinearPoint(this.screenPoint(event));
      const element = linearPoint
        ? this.elements.get(linearPoint.elementId)
        : null;
      if (
        linearPoint &&
        (element?.type === "arrow" || element?.type === "line")
      ) {
        this.interaction = {
          type: "moving_linear_point",
          elementId: element.id,
          pointIndex: linearPoint.pointIndex,
          original: cloneElement(element),
          changed: false,
        };
        return;
      }
    }

    const handleLayout = this.hitHandle(this.screenPoint(event));
    if (handleLayout && !this.readOnly && !this.selectionIsLocked()) {
      if (handleLayout.handle === "rotate") {
        const selected = this.selectedElements();
        const bounds = selectionBounds(selected);
        if (!bounds) return;
        const center = {
          x: bounds.x + bounds.width / 2,
          y: bounds.y + bounds.height / 2,
        };
        const originals = new Map(
          selected.map((el) => [el.id, cloneElement(el)]),
        );
        this.interaction = {
          type: "rotating",
          center,
          startAngle: angleFrom(center, world),
          frameRotationStart: this.getSelectionFrameRotation(selected),
          originals,
        };
        return;
      }
      const originals = new Map(
        this.selectedElements().map((el) => [el.id, cloneElement(el)]),
      );
      this.interaction = {
        type: "resizing",
        handle: handleLayout.handle,
        start: world,
        handleWorld: handleLayout.world,
        originals,
        boundBefore: snapshotBoundArrows(
          this.elements,
          new Set(originals.keys()),
        ),
      };
      return;
    }

    const rawHit = this.hitTest(world);
    const hit =
      rawHit?.type === "text" && rawHit.containerId
        ? (this.elements.get(rawHit.containerId) ?? rawHit)
        : rawHit;
    if (hit) {
      if (event.detail === 2 && !this.readOnly && !hit.locked) {
        if (isFrame(hit) && world.y < hit.y) {
          try {
            this.canvas.releasePointerCapture(event.pointerId);
          } catch {
            /* not captured */
          }
          event.preventDefault();
          this.beginFrameRename(hit.id);
          return;
        }
        if (isTextContainer(hit)) {
          try {
            this.canvas.releasePointerCapture(event.pointerId);
          } catch {
            /* not captured */
          }
          event.preventDefault();
          this.beginBoundTextEdit(hit.id);
          return;
        }
        if (isEditableText(hit)) {
          try {
            this.canvas.releasePointerCapture(event.pointerId);
          } catch {
            /* not captured */
          }
          event.preventDefault();
          this.selection = new Set([hit.id]);
          this.emit("selection");
          this.beginTextEdit(hit);
          return;
        }
      }
      if (event.shiftKey) {
        if (hit.groupId) {
          const members = idsInGroup(hit.groupId, this.elements);
          const allSelected = members.every((id) => this.selection.has(id));
          if (allSelected) {
            for (const id of members) this.selection.delete(id);
          } else {
            for (const id of members) this.selection.add(id);
          }
        } else if (this.selection.has(hit.id)) {
          this.selection.delete(hit.id);
        } else {
          this.selection.add(hit.id);
        }
      } else if (!this.selection.has(hit.id)) {
        if (hit.groupId) {
          this.selection = new Set(idsInGroup(hit.groupId, this.elements));
        } else {
          this.selection = new Set([hit.id]);
        }
      }
      this.emit("selection");
      if (!this.readOnly && !this.selectedElements().some((el) => el.locked)) {
        const moveIds = idsMovedWithPartitionFills(
          idsMovedWithFrames(this.selection, this.elements),
          this.elements,
        );
        const originals = new Map(
          [...moveIds].flatMap((id) => {
            const el = this.elements.get(id);
            if (!el) return [];
            return [
              [
                id,
                {
                  x: el.x,
                  y: el.y,
                  fillClip:
                    (el.type === "rectangle" || el.type === "freehand") &&
                    el.fillClip
                      ? { ...el.fillClip }
                      : undefined,
                },
              ] as const,
            ];
          }),
        );
        this.interaction = {
          type: "moving",
          start: world,
          originals,
          boundBefore: snapshotBoundArrows(this.elements, moveIds),
          startBounds: selectionBounds(
            [...moveIds].flatMap((id) => this.elements.get(id) ?? []),
          ),
        };
      }
      this.requestRender();
      return;
    }

    if (!event.shiftKey) this.selection.clear();
    this.interaction = { type: "selecting", start: world, current: world };
    this.emit("selection");
    this.requestRender();
  };

  private onDoubleClick = (event: MouseEvent): void => {
    if (this.presentationMode) return;
    if (this.interaction.type === "drawing_linear") {
      event.preventDefault();
      this.finishDrawing();
      return;
    }
    // Pointer events do not always carry a click count, so the frame label
    // also opens for renaming from the browser's own double-click.
    if (
      this.tool !== "select" ||
      this.frameRename ||
      this.readOnly ||
      this.interaction.type === "editing_text"
    ) {
      return;
    }
    const world = this.worldPoint(event);
    const rawHit = this.hitTest(world);
    const hit =
      rawHit?.type === "text" && rawHit.containerId
        ? (this.elements.get(rawHit.containerId) ?? rawHit)
        : rawHit;
    if (!hit || hit.locked) return;
    // Only the name strip above the frame, so double-clicks inside it keep
    // their usual meaning.
    if (isFrame(hit) && world.y < hit.y) {
      event.preventDefault();
      this.beginFrameRename(hit.id);
    } else if (isTextContainer(hit)) {
      // Same as a double-click seen on pointerdown, for when it is not.
      event.preventDefault();
      this.beginBoundTextEdit(hit.id);
    } else if (isEditableText(hit)) {
      // Free text, such as an entity's title or field list inside a group.
      event.preventDefault();
      this.selection = new Set([hit.id]);
      this.emit("selection");
      this.beginTextEdit(hit);
    }
  };

  private onPointerMove = (event: PointerEvent): void => {
    if (this.presentationMode) return;
    if (this.ignoredPointers.has(event.pointerId)) return;
    if (
      event.pointerType === "touch" &&
      this.activeTouchPointers.has(event.pointerId)
    ) {
      this.activeTouchPointers.set(event.pointerId, this.screenPoint(event));
      if (this.pinchGesture) {
        this.updatePinchGesture();
        event.preventDefault();
        return;
      }
    }
    const world = this.worldPoint(event);
    this.pointerWorld = world;
    this.emit("pointer");
    const quickCreatePointer = this.quickCreatePointer;
    if (quickCreatePointer?.pointerId === event.pointerId) {
      const screen = this.screenPoint(event);
      const source = this.elements.get(quickCreatePointer.sourceId);
      const moved =
        quickCreatePointer.moved ||
        Math.hypot(
          screen.x - quickCreatePointer.startScreen.x,
          screen.y - quickCreatePointer.startScreen.y,
        ) >= 8;
      this.quickCreatePointer = {
        ...quickCreatePointer,
        currentWorld: world,
        moved,
        direction:
          source && isQuickCreateShape(source)
            ? directionFromPoints(elementCenter(source), world)
            : quickCreatePointer.direction,
      };
      this.requestOverlayRender();
      return;
    }
    const state = this.interaction;

    if (state.type === "panning") {
      this.emit("camera_input");
      this.camera.panByScreen(
        event.clientX - state.lastX,
        event.clientY - state.lastY,
      );
      this.interaction = {
        type: "panning",
        lastX: event.clientX,
        lastY: event.clientY,
      };
      this.emit("camera");
      this.requestRender();
      return;
    }

    if (state.type === "drawing") {
      const pen = event.pointerType === "pen";
      for (const sample of event.getCoalescedEvents?.() ?? []) {
        this.updateDrawing(
          this.worldPoint(sample),
          event.shiftKey,
          pen ? penPressure(sample) : undefined,
        );
      }
      this.updateDrawing(
        world,
        event.shiftKey,
        pen ? penPressure(event) : undefined,
      );
      return;
    }

    if (state.type === "drawing_linear") {
      this.updateLinearDrawing(world, event);
      return;
    }

    if (state.type === "moving_linear_point") {
      const next = moveLinearPoint(state.original, state.pointIndex, world);
      const changed = next.points.some(
        (point, index) =>
          point.x !== state.original.points[index]?.x ||
          point.y !== state.original.points[index]?.y,
      );
      this.elements.set(state.elementId, next);
      this.dirty.add(state.elementId);
      this.interaction = { ...state, changed };
      for (const id of syncBoundTextInMap(this.elements, [state.elementId])) {
        this.dirty.add(id);
      }
      this.requestRender();
      return;
    }

    if (state.type === "laser") {
      this.laserTrail.push({ x: world.x, y: world.y, t: performance.now() });
      this.requestRender();
      return;
    }

    if (state.type === "lassoing") {
      this.interaction = { ...state, points: [...state.points, world] };
      this.requestRender();
      return;
    }

    if (state.type === "selecting") {
      this.interaction = { ...state, current: world };
      this.requestRender();
      return;
    }

    if (state.type === "moving") {
      const { dx, dy } = this.adjustMove(
        state.startBounds,
        new Set(state.originals.keys()),
        world.x - state.start.x,
        world.y - state.start.y,
      );
      for (const [id, origin] of state.originals) {
        const el = this.elements.get(id);
        if (!el) continue;
        const next: SketchElement = {
          ...el,
          x: origin.x + dx,
          y: origin.y + dy,
        };
        if (
          (next.type === "rectangle" || next.type === "freehand") &&
          origin.fillClip &&
          next.fillClip
        ) {
          next.fillClip = {
            ...origin.fillClip,
            x: origin.fillClip.x + dx,
            y: origin.fillClip.y + dy,
          };
        }
        this.elements.set(id, next);
        this.dirty.add(id);
      }
      const rerouted = rerouteBoundArrows(
        this.elements,
        new Set(state.originals.keys()),
      );
      for (const id of rerouted) {
        this.dirty.add(id);
      }
      for (const id of syncBoundTextInMap(this.elements, [
        ...state.originals.keys(),
        ...rerouted,
      ])) {
        this.dirty.add(id);
      }
      this.requestRender();
      return;
    }

    if (state.type === "resizing") {
      const resizeWorld = {
        x: state.handleWorld.x + world.x - state.start.x,
        y: state.handleWorld.y + world.y - state.start.y,
      };
      const originals = [...state.originals.values()];
      // Icons keep their proportions unless Shift is held.
      const keepAspect =
        !event.shiftKey &&
        originals.length === 1 &&
        isIconElement(originals[0]!);
      const resized = resizeSelection(
        originals,
        state.handle as Exclude<Handle, "rotate">,
        resizeWorld,
        { keepAspect },
      );
      for (const el of resized) {
        const next =
          el.type === "text" && !el.containerId
            ? this.applyFreeTextResize(
                el,
                state.handle as Exclude<Handle, "rotate">,
                state.originals.get(el.id),
                state.originals.size === 1,
              )
            : el;
        this.elements.set(next.id, next);
        this.dirty.add(next.id);
      }
      const rerouted = rerouteBoundArrows(
        this.elements,
        new Set(resized.map((el) => el.id)),
      );
      for (const id of rerouted) {
        this.dirty.add(id);
      }
      for (const id of syncBoundTextInMap(this.elements, [
        ...resized.map((el) => el.id),
        ...rerouted,
      ])) {
        this.dirty.add(id);
      }
      for (const id of syncPartitionFillClips(
        this.elements,
        resized.map((el) => el.id),
      )) {
        this.dirty.add(id);
      }
      this.requestRender();
      return;
    }

    if (state.type === "rotating") {
      const delta = angleFrom(state.center, world) - state.startAngle;
      rotateElements(state.originals, this.elements, state.center, delta);
      for (const id of state.originals.keys()) {
        this.dirty.add(id);
      }
      if (state.originals.size > 1) {
        this.setSelectionFrameRotation(
          [...state.originals.keys()],
          state.frameRotationStart + delta,
        );
      }
      for (const id of syncBoundTextInMap(
        this.elements,
        state.originals.keys(),
      )) {
        this.dirty.add(id);
      }
      for (const id of syncPartitionFillClips(
        this.elements,
        state.originals.keys(),
      )) {
        this.dirty.add(id);
      }
      this.requestRender();
      return;
    }

    if (state.type === "idle") {
      this.updateHoverCursor(this.screenPoint(event), world);
      this.refreshConnectorHover(world);
    }
  };

  /**
   * Picks the select tool's cursor for what pressing here would do, checked
   * in the same order as pointer down: a pointer over quick-create buttons,
   * a double-headed resize cursor over the selection's corners and sides
   * (turned with the selection), grab over rotate, the four-way move cursor
   * over a shape that can be dragged, and the default arrow elsewhere.
   */
  private updateHoverCursor(screen: Point, world: Point): void {
    let next: string | null = null;
    const branches = this.commandBranchLayout();
    if (branches && hitCommandBranch(branches, screen)) {
      next = "pointer";
    } else if (this.tool === "select" && !this.readOnly && !this.spaceDown) {
      const overQuickCreate = this.hitQuickCreateHandle(screen) !== null;
      const overPoint =
        !overQuickCreate && this.hitLinearPoint(screen) !== null;
      const handle =
        overQuickCreate || overPoint ? null : this.hitHandle(screen);
      if (overQuickCreate) {
        next = "pointer";
      } else if (handle?.handle === "rotate") {
        next = "grab";
      } else if (handle) {
        const selected = this.selectedElements();
        const rotation =
          selected.length === 1
            ? selected[0]!.rotation
            : this.getSelectionFrameRotation(selected);
        next = resizeCursor(handle.handle, rotation);
      } else if (!overQuickCreate && !overPoint) {
        const rawHit = this.hitTest(world);
        const hit =
          rawHit?.type === "text" && rawHit.containerId
            ? (this.elements.get(rawHit.containerId) ?? rawHit)
            : rawHit;
        if (hit && !hit.locked) next = "move";
      }
    }
    if (next === this.hoverCursor) return;
    this.hoverCursor = next;
    this.updateCursor();
  }

  private onPointerLeave = (): void => {
    this.pointerWorld = null;
    this.setConnectorTarget(null);
    this.emit("pointer");
  };

  private onPointerUp = (event: PointerEvent): void => {
    if (event.pointerId === this.penDownId) this.penDownId = null;
    if (this.ignoredPointers.delete(event.pointerId)) return;
    if (event.pointerType === "touch") {
      this.activeTouchPointers.delete(event.pointerId);
      if (this.pinchGesture) {
        this.pinchGesture = null;
        this.interaction = { type: "idle" };
        if (this.activeTouchPointers.size >= 2) {
          this.beginPinchGesture();
        } else {
          this.updateCursor();
          this.requestRender();
        }
        return;
      }
      if (this.activePointerId !== event.pointerId) return;
    }
    if (this.activePointerId === event.pointerId) this.activePointerId = null;
    this.processPointerUp(event);
  };

  private processPointerUp(event: PointerEvent): void {
    if (this.presentationMode) return;
    const quickCreatePointer = this.quickCreatePointer;
    if (quickCreatePointer?.pointerId === event.pointerId) {
      this.quickCreatePointer = null;
      if (event.type === "pointercancel") {
        this.requestOverlayRender();
        return;
      }
      const source = this.elements.get(quickCreatePointer.sourceId);
      if (
        !source ||
        !isQuickCreateShape(source) ||
        this.quickCreateSource()?.id !== source.id ||
        !this.selection.has(source.id) ||
        this.selection.size !== 1
      ) {
        this.requestOverlayRender();
        return;
      }
      const world = this.worldPoint(event);
      const direction = quickCreatePointer.moved
        ? directionFromPoints(elementCenter(source), world)
        : quickCreatePointer.direction;
      if (!quickCreatePointer.moved) {
        const collisionIndex = createQuickCreateCollisionIndex(
          source,
          this.getElements(),
        );
        const [placement] = computeGhostPlacements({
          source,
          direction,
          existingElements: this.getElements(),
          pendingGhosts: [],
          collisionIndex,
        });
        if (placement) {
          this.commitQuickCreateShapes(source, [placement], direction);
        }
        return;
      }
      const target = this.hitTest(world);
      if (target && target.id !== source.id && isQuickCreateShape(target)) {
        this.commitQuickCreateArrow(source, target, direction);
      } else {
        this.commitQuickCreateShapes(
          source,
          [
            {
              direction,
              x: world.x - source.width / 2,
              y: world.y - source.height / 2,
              width: source.width,
              height: source.height,
              rotation: source.rotation,
            },
          ],
          direction,
        );
      }
      return;
    }
    const state = this.interaction;
    const world = this.worldPoint(event);

    if (state.type === "panning") {
      this.interaction = { type: "idle" };
      this.updateCursor();
      return;
    }

    if (state.type === "drawing") {
      const element = this.elements.get(state.elementId);
      if (event.type === "pointerup" && element?.type === "freehand") {
        this.updateDrawing(world, event.shiftKey);
      }
      this.finishDrawing();
      return;
    }

    if (state.type === "drawing_linear") {
      this.finishLinearPointer(world, event);
      return;
    }

    if (state.type === "moving_linear_point") {
      if (state.changed) {
        const after = this.elements.get(state.elementId);
        if (after?.type === "arrow") {
          const original = cloneElement(state.original);
          const next = cloneElement(after);
          this.history.push({
            label: state.original.type === "arrow" ? "Edit Arrow" : "Edit Line",
            undo: () => this.replaceElements([original]),
            redo: () => this.replaceElements([next]),
          });
          this.emit("history");
          this.emit("change");
        }
      }
      this.interaction = { type: "idle" };
      this.requestRender();
      return;
    }

    if (state.type === "laser") {
      this.interaction = { type: "idle" };
      this.requestRender();
      return;
    }

    if (state.type === "lassoing") {
      const ids = idsInsideLasso(state.points, this.elements.values());
      const next = new Set(event.shiftKey ? this.selection : []);
      for (const id of ids) next.add(id);
      this.selection = next;
      this.interaction = { type: "idle" };
      this.emit("selection");
      this.revertToSelectIfUnlocked();
      this.requestRender();
      return;
    }

    if (state.type === "selecting") {
      const box = normalizeRect(state.start, world);
      const next = new Set(event.shiftKey ? this.selection : []);
      for (const el of this.elements.values()) {
        if (boundsIntersect(getAabb(el), box)) next.add(el.id);
      }
      this.selection = next;
      this.interaction = { type: "idle" };
      this.emit("selection");
      this.requestRender();
      return;
    }

    if (state.type === "moving") {
      this.alignGuides = [];
      const ids = [...state.originals.keys()];
      const boundIds = new Set(state.boundBefore.map((el) => el.id));
      const before = [
        ...ids.flatMap((id) => {
          if (boundIds.has(id)) return [];
          const el = this.elements.get(id);
          const origin = state.originals.get(id);
          if (!el || !origin) return [];
          const restored = {
            ...cloneElement(el),
            x: origin.x,
            y: origin.y,
          };
          if (
            (restored.type === "rectangle" || restored.type === "freehand") &&
            origin.fillClip
          ) {
            restored.fillClip = { ...origin.fillClip };
          }
          return [restored];
        }),
        ...state.boundBefore,
      ];
      const moved = before.some((el) => {
        const now = this.elements.get(el.id);
        return now && (now.x !== el.x || now.y !== el.y);
      });
      if (moved) {
        for (const id of ids) {
          if (!this.selection.has(id)) continue;
          const el = this.elements.get(id);
          if (!el || isFrame(el)) continue;
          const next = attachToContainingFrame(el, this.elements.values());
          if (next !== el) {
            this.elements.set(id, next);
            this.dirty.add(id);
          }
        }
        const after = [...ids, ...boundIds].flatMap((id) => {
          const el = this.elements.get(id);
          return el ? [cloneElement(el)] : [];
        });
        this.history.push({
          label: "Move",
          undo: () => this.replaceElements(before),
          redo: () => this.replaceElements(after),
        });
        this.emit("history");
        this.emit("change");
      }
      this.interaction = { type: "idle" };
      return;
    }

    if (state.type === "resizing") {
      const boundAfter = snapshotBoundArrows(
        this.elements,
        new Set(state.originals.keys()),
      );
      const after = [
        ...this.selectedElements().map(cloneElement),
        ...boundAfter,
      ];
      const originals = [...state.originals.values(), ...state.boundBefore];
      this.history.push({
        label: "Resize",
        undo: () => this.replaceElements(originals),
        redo: () => this.replaceElements(after),
      });
      this.interaction = { type: "idle" };
      this.emit("history");
      this.emit("change");
      return;
    }

    if (state.type === "rotating") {
      const selected = this.selectedElements();
      const after = selected.map(cloneElement);
      const originals = [...state.originals.values()].map(cloneElement);
      const selectionIds = [...state.originals.keys()];
      const frameRotationEnd = this.getSelectionFrameRotation(selected);
      this.history.push({
        label: "Rotate",
        undo: () => {
          this.replaceElements(originals);
          this.setSelectionFrameRotation(
            selectionIds,
            state.frameRotationStart,
          );
        },
        redo: () => {
          this.replaceElements(after);
          this.setSelectionFrameRotation(selectionIds, frameRotationEnd);
        },
      });
      this.interaction = { type: "idle" };
      this.emit("history");
      this.emit("change");
    }
  }

  private hitLinearPoint(screen: Point): LinearPointLayout | null {
    const points = getLinearPointLayout(
      this.selectedElements(),
      this.camera.snapshot,
      this.viewport,
    );
    for (let index = points.length - 1; index >= 0; index--) {
      const point = points[index]!;
      if (hitTestHandle(screen, point.screen, 8)) return point;
    }
    return null;
  }

  private hitHandle(screen: Point): HandleLayout | null {
    if (this.selection.size === 0 || this.selectionIsLocked()) return null;
    const selected = this.selectedElements();
    const handles = getHandleLayout(
      selected,
      this.camera.snapshot,
      this.viewport,
      this.getSelectionFrameRotation(selected),
    );
    for (const h of handles) {
      if (hitTestHandle(screen, h.screen, h.handle === "rotate" ? 10 : 8)) {
        return h;
      }
    }
    return hitSelectionEdge(
      selected,
      this.camera.snapshot,
      this.viewport,
      screen,
      this.getSelectionFrameRotation(selected),
    );
  }

  private getSelectionFrameRotation(selected: SketchElement[]): number {
    const key = selected
      .map((element) => element.id)
      .sort()
      .join("\0");
    if (key !== this.selectionFrameKey) {
      this.selectionFrameKey = key;
      const sharedRotation = selected[0]?.rotation;
      this.selectionFrameRotation =
        selected.length > 1 &&
        sharedRotation !== undefined &&
        selected.every((element) => element.rotation === sharedRotation)
          ? sharedRotation
          : 0;
    }
    return this.selectionFrameRotation;
  }

  private setSelectionFrameRotation(ids: string[], rotation: number): void {
    this.selectionFrameKey = [...ids].sort().join("\0");
    this.selectionFrameRotation = rotation;
  }

  private placeEmbed(world: Point): void {
    const el = attachToContainingFrame(
      createEmbed(
        world.x - EMBED_DEFAULT_WIDTH / 2,
        world.y - EMBED_DEFAULT_HEIGHT / 2,
        this.getStyle(),
        this.nextZ(),
      ),
      this.elements.values(),
    );
    this.addWithHistory(el);
    this.selection = new Set([el.id]);
    this.emit("selection");
    this.revertToSelectIfUnlocked();
  }

  private bucketFill(world: Point): void {
    const hit = this.hitTest(world);
    const container = this.fillContainerAt(world, hit);
    if (container?.locked) return;

    const style = this.getStyle();
    const elements = this.getElements();

    if (!container || !isPartitionContainer(container)) {
      // Ellipses, diamonds and any area closed off by freehand strokes,
      // lines or overlapping shapes: flood the enclosed region.
      const region = findEnclosedRegion(
        world,
        elements,
        this.visibleWorldBounds(),
      );
      // An outline-only ellipse/diamond is hit on its ring, so also accept
      // the shape that alone encloses the region.
      const sole =
        region?.boundaryIds.length === 1
          ? this.elements.get(region.boundaryIds[0]!)
          : undefined;
      const shape = container ?? (sole && isFillable(sole) ? sole : null);
      if (shape?.locked) return;
      // The region is (almost) the whole shape: color the shape itself.
      const wholeShape =
        shape != null &&
        region != null &&
        polygonArea(region.points) >= shapeArea(shape) * 0.85;
      if (region && !wholeShape) {
        this.createRegionFill(region, style);
        return;
      }
      if (shape) this.fillWholeElement(shape, style);
      return;
    }

    const slanted = hasSlantedInteriorStroke(container, elements);
    if (!slanted) {
      const cell = partitionedCellBounds(container, world, elements);
      if (cell) {
        this.createPartitionFill(container, cell, style);
        return;
      }
    }

    const region = floodFillInsideContainer(world, container, elements);
    if (region) {
      // Slanted barriers need a polygon fill — AABB rectangles would overlap the cut.
      if (!slanted && region.isRectangular) {
        const snapped = snapCellToContainer(region.bounds, container);
        if (snapped.whole) {
          // Nothing divides the box: color the shape itself so the fill
          // follows its exact (rounded) outline.
          this.fillWholeElement(container, style);
        } else {
          this.createPartitionFill(container, snapped.cell, style);
        }
      } else {
        this.createFloodPartitionFill(container, region, style);
      }
      return;
    }

    this.fillWholeElement(container, style);
  }

  private fillWholeElement(container: SketchElement, style: DrawStyle): void {
    if (!isFillable(container)) return;
    const next = filledElement(container, style);
    if (
      next.backgroundColor === container.backgroundColor &&
      next.fillStyle === container.fillStyle
    ) {
      return;
    }
    const before = cloneElement(container);
    this.elements.set(container.id, next);
    this.dirty.add(container.id);
    this.selection = new Set([container.id]);
    this.history.push({
      label: "Fill",
      undo: () => this.replaceElements([before]),
      redo: () => this.replaceElements([cloneElement(next)]),
    });
    this.emit("selection");
    this.emit("history");
    this.emit("change");
    this.requestRender();
  }

  /** Prefer a fillable shape under the click; ignore divider strokes. */
  private fillContainerAt(
    world: Point,
    hit: SketchElement | null,
  ): SketchElement | null {
    if (hit && isFillable(hit)) return hit;
    const padding = 8 / this.camera.zoom;
    for (const el of this.getElements().reverse()) {
      if (!isFillable(el)) continue;
      if (hitTestElement(el, world, padding)) return el;
    }
    return null;
  }

  private createPartitionFill(
    container: SketchElement,
    cell: { x: number; y: number; width: number; height: number },
    style: DrawStyle,
  ): void {
    const { backgroundColor, fillStyle } = resolveFillStyle(style);
    const all = this.getElements();
    const zIndex = partitionFillZIndex(container, all);
    const groupId = container.groupId ?? createGroupId();
    const before: SketchElement[] = [];
    const after: SketchElement[] = [];

    if (!container.groupId) {
      before.push(cloneElement(container));
      const groupedContainer = { ...container, groupId };
      this.elements.set(container.id, groupedContainer);
      this.dirty.add(container.id);
      after.push(cloneElement(groupedContainer));
    }

    for (const divider of partitionDividerElements(container, all)) {
      if (divider.groupId === groupId) continue;
      before.push(cloneElement(divider));
      const groupedDivider = { ...divider, groupId };
      this.elements.set(divider.id, groupedDivider);
      this.dirty.add(divider.id);
      after.push(cloneElement(groupedDivider));
    }

    // Existing partition fills for this container share the group.
    for (const el of all) {
      if (
        (el.type !== "rectangle" && el.type !== "freehand") ||
        el.fillParentId !== container.id
      ) {
        continue;
      }
      if (el.groupId === groupId) continue;
      before.push(cloneElement(el));
      const groupedFill = { ...el, groupId };
      this.elements.set(el.id, groupedFill);
      this.dirty.add(el.id);
      after.push(cloneElement(groupedFill));
    }

    const el = createShape("rectangle", cell.x, cell.y, style, zIndex);
    const fill: RectangleElement = {
      ...(el as RectangleElement),
      width: cell.width,
      height: cell.height,
      backgroundColor,
      fillStyle,
      strokeColor: "transparent",
      strokeWidth: 0,
      roundness: "sharp",
      roughness: 0,
      groupId,
      frameId: container.frameId ?? null,
      fillParentId: container.id,
      fillClip: {
        x: container.x,
        y: container.y,
        width: container.width,
        height: container.height,
        roundness:
          container.type === "rectangle"
            ? (container.roundness ?? "round")
            : "sharp",
      },
    };
    this.elements.set(fill.id, fill);
    this.dirty.add(fill.id);
    after.push(cloneElement(fill));
    this.selection = new Set(idsInGroup(groupId, this.elements));
    const undoBefore = before.map(cloneElement);
    const redoAfter = after.map(cloneElement);
    this.history.push({
      label: "Fill",
      undo: () => {
        this.removeElement(fill.id);
        if (undoBefore.length) this.replaceElements(undoBefore);
      },
      redo: () => this.replaceElements(redoAfter),
    });
    this.emit("selection");
    this.emit("history");
    this.emit("change");
    this.requestRender();
  }

  private createFloodPartitionFill(
    container: SketchElement,
    region: FloodRegion,
    style: DrawStyle,
  ): void {
    const { backgroundColor, fillStyle } = resolveFillStyle(style);
    const all = this.getElements();
    const zIndex = partitionFillZIndex(container, all);
    const groupId = container.groupId ?? createGroupId();
    const before: SketchElement[] = [];
    const after: SketchElement[] = [];

    if (!container.groupId) {
      before.push(cloneElement(container));
      const groupedContainer = { ...container, groupId };
      this.elements.set(container.id, groupedContainer);
      this.dirty.add(container.id);
      after.push(cloneElement(groupedContainer));
    }

    for (const divider of partitionDividerElements(container, all)) {
      if (divider.groupId === groupId) continue;
      before.push(cloneElement(divider));
      const groupedDivider = { ...divider, groupId };
      this.elements.set(divider.id, groupedDivider);
      this.dirty.add(divider.id);
      after.push(cloneElement(groupedDivider));
    }

    for (const el of all) {
      if (
        (el.type !== "rectangle" && el.type !== "freehand") ||
        el.fillParentId !== container.id
      ) {
        continue;
      }
      if (el.groupId === groupId) continue;
      before.push(cloneElement(el));
      const groupedFill = { ...el, groupId };
      this.elements.set(el.id, groupedFill);
      this.dirty.add(el.id);
      after.push(cloneElement(groupedFill));
    }

    // Also group any slanted interior strokes that aren't strict V/H dividers.
    for (const el of all) {
      if (el.id === container.id || !isLinearElement(el)) continue;
      if (el.groupId === groupId) continue;
      const aabb = {
        x: Math.min(...el.points.map((p) => el.x + p.x)),
        y: Math.min(...el.points.map((p) => el.y + p.y)),
        width: 0,
        height: 0,
      };
      const maxX = Math.max(...el.points.map((p) => el.x + p.x));
      const maxY = Math.max(...el.points.map((p) => el.y + p.y));
      aabb.width = maxX - aabb.x;
      aabb.height = maxY - aabb.y;
      const overlaps =
        aabb.x < container.x + container.width &&
        aabb.x + aabb.width > container.x &&
        aabb.y < container.y + container.height &&
        aabb.y + aabb.height > container.y;
      if (!overlaps) continue;
      before.push(cloneElement(el));
      const grouped = { ...el, groupId };
      this.elements.set(el.id, grouped);
      this.dirty.add(el.id);
      after.push(cloneElement(grouped));
    }

    const relative = region.points.map((p) => ({
      x: p.x - region.bounds.x,
      y: p.y - region.bounds.y,
    }));
    const base = createFreehand(
      region.bounds.x,
      region.bounds.y,
      style,
      zIndex,
    );
    const fill: FreehandElement = {
      ...base,
      points:
        relative.length >= 3
          ? relative
          : [
              { x: 0, y: 0 },
              { x: region.bounds.width, y: 0 },
              { x: region.bounds.width, y: region.bounds.height },
              { x: 0, y: region.bounds.height },
            ],
      width: region.bounds.width,
      height: region.bounds.height,
      backgroundColor,
      fillStyle,
      strokeColor: "transparent",
      strokeWidth: 0,
      roughness: 0,
      groupId,
      frameId: container.frameId ?? null,
      fillParentId: container.id,
      fillClip: {
        x: container.x,
        y: container.y,
        width: container.width,
        height: container.height,
        roundness:
          container.type === "rectangle"
            ? (container.roundness ?? "round")
            : "sharp",
      },
    };
    this.elements.set(fill.id, fill);
    this.dirty.add(fill.id);
    after.push(cloneElement(fill));
    this.selection = new Set(idsInGroup(groupId, this.elements));
    const undoBefore = before.map(cloneElement);
    const redoAfter = after.map(cloneElement);
    this.history.push({
      label: "Fill",
      undo: () => {
        this.removeElement(fill.id);
        if (undoBefore.length) this.replaceElements(undoBefore);
      },
      redo: () => this.replaceElements(redoAfter),
    });
    this.emit("selection");
    this.emit("history");
    this.emit("change");
    this.requestRender();
  }

  private visibleWorldBounds(): Bounds {
    const a = this.camera.screenToWorld({ x: 0, y: 0 }, this.viewport);
    const b = this.camera.screenToWorld(
      { x: this.viewport.width, y: this.viewport.height },
      this.viewport,
    );
    return {
      x: Math.min(a.x, b.x),
      y: Math.min(a.y, b.y),
      width: Math.abs(b.x - a.x),
      height: Math.abs(b.y - a.y),
    };
  }

  /** Fill an arbitrary enclosed region with a polygon sitting under its strokes. */
  private createRegionFill(region: EnclosedRegion, style: DrawStyle): void {
    const { backgroundColor, fillStyle } = resolveFillStyle(style);
    const boundary = region.boundaryIds
      .map((id) => this.elements.get(id))
      .filter((el): el is SketchElement => el !== undefined);
    const parent = boundary[0];
    if (!parent) return;

    // Clicking an already-filled region recolors it instead of stacking fills.
    const existing = this.getElements()
      .reverse()
      .find(
        (el) =>
          isRegionFill(el) &&
          Math.abs(el.x - region.bounds.x) < 2 &&
          Math.abs(el.y - region.bounds.y) < 2 &&
          Math.abs(el.width - region.bounds.width) < 2 &&
          Math.abs(el.height - region.bounds.height) < 2,
      );
    if (existing) {
      if (existing.locked) return;
      if (
        existing.backgroundColor === backgroundColor &&
        existing.fillStyle === fillStyle
      ) {
        return;
      }
      const before = cloneElement(existing);
      const next = { ...existing, backgroundColor, fillStyle };
      this.elements.set(existing.id, next);
      this.dirty.add(existing.id);
      this.selection = new Set([existing.id]);
      this.history.push({
        label: "Fill",
        undo: () => this.replaceElements([before]),
        redo: () => this.replaceElements([cloneElement(next)]),
      });
      this.emit("selection");
      this.emit("history");
      this.emit("change");
      this.requestRender();
      return;
    }

    const before: SketchElement[] = [];
    const after: SketchElement[] = [];
    // A single closed stroke (e.g. a freehand loop) moves with its fill.
    let groupId: string | null = null;
    if (boundary.length === 1 && !parent.locked) {
      groupId = parent.groupId ?? createGroupId();
      if (!parent.groupId) {
        before.push(cloneElement(parent));
        const grouped = { ...parent, groupId };
        this.elements.set(parent.id, grouped);
        this.dirty.add(parent.id);
        after.push(cloneElement(grouped));
      }
    }

    const zIndex = Math.min(...boundary.map((el) => el.zIndex)) - 0.5;
    const base = createFreehand(
      region.bounds.x,
      region.bounds.y,
      style,
      zIndex,
    );
    const fill: FreehandElement = {
      ...base,
      points: region.points.map((p) => ({
        x: p.x - region.bounds.x,
        y: p.y - region.bounds.y,
      })),
      width: region.bounds.width,
      height: region.bounds.height,
      backgroundColor,
      fillStyle,
      strokeColor: "transparent",
      strokeWidth: 0,
      roughness: 0,
      groupId,
      frameId: parent.frameId ?? null,
      fillParentId: parent.id,
    };
    this.elements.set(fill.id, fill);
    this.dirty.add(fill.id);
    after.push(cloneElement(fill));
    this.selection = groupId
      ? new Set(idsInGroup(groupId, this.elements))
      : new Set([fill.id]);
    const undoBefore = before.map(cloneElement);
    const redoAfter = after.map(cloneElement);
    this.history.push({
      label: "Fill",
      undo: () => {
        this.removeElement(fill.id);
        if (undoBefore.length) this.replaceElements(undoBefore);
      },
      redo: () => this.replaceElements(redoAfter),
    });
    this.emit("selection");
    this.emit("history");
    this.emit("change");
    this.requestRender();
  }

  private startDrawing(world: Point, event: PointerEvent): void {
    if (this.tool !== "freehand" && this.tool !== "draw-shape") {
      world = this.gridPoint(world);
    }
    const style = this.getStyle();
    const z = this.nextZ();
    let origin = world;
    let el: SketchElement;
    switch (this.tool) {
      case "rectangle":
      case "ellipse":
      case "diamond":
        el = createShape(this.tool, world.x, world.y, style, z);
        break;
      case "line": {
        const snap = this.arrowSnapTarget(world, new Set());
        const target = snap ? this.elements.get(snap.elementId) : undefined;
        const connectable = target && isConnectableShape(target) ? target : null;
        if (connectable && snap) origin = snap.point;
        el = createLine(origin.x, origin.y, style, z);
        el.startBinding =
          connectable && snap ? this.bindingFromSnap(snap) : null;
        this.setConnectorTarget(connectable ? connectable.id : null);
        break;
      }
      case "arrow": {
        const snap = this.arrowSnapTarget(world, new Set());
        const target = snap ? this.elements.get(snap.elementId) : undefined;
        if (snap) origin = snap.point;
        el = createArrow(origin.x, origin.y, style, z);
        el.startBinding = snap ? this.bindingFromSnap(snap) : null;
        this.setConnectorTarget(
          target && isConnectableShape(target) ? target.id : null,
        );
        break;
      }
      case "freehand":
      case "draw-shape": {
        const freehand = createFreehand(world.x, world.y, style, z);
        if (event.pointerType === "pen") {
          freehand.pressures = [penPressure(event)];
        }
        if (this.tool === "freehand") {
          freehand.backgroundColor = "transparent";
          freehand.fillStyle = "none";
        }
        el = freehand;
        break;
      }
      case "frame":
        el = createFrame(
          world.x,
          world.y,
          style,
          z,
          nextFrameName(this.elements.values()),
        );
        break;
      default:
        return;
    }
    this.elements.set(el.id, el);
    this.dirty.add(el.id);
    if (this.tool !== "freehand" && this.tool !== "draw-shape") {
      this.selection = new Set([el.id]);
      this.emit("selection");
    }
    if (el.type === "line" || el.type === "arrow") {
      this.interaction = {
        type: "drawing_linear",
        elementId: el.id,
        points: [origin],
        current: origin,
        pointerDown: world,
        downScreen: { x: event.clientX, y: event.clientY },
        dragging: false,
      };
    } else {
      this.interaction = { type: "drawing", elementId: el.id, start: origin };
    }
    this.requestRender();
  }

  private beginLinearSegment(world: Point, event: PointerEvent): void {
    const state = this.interaction;
    if (state.type !== "drawing_linear") return;
    this.interaction = {
      ...state,
      current: world,
      pointerDown: world,
      downScreen: { x: event.clientX, y: event.clientY },
      dragging: false,
    };
    this.updateLinearDrawing(world, event);
  }

  private updateLinearDrawing(world: Point, event: PointerEvent): void {
    const state = this.interaction;
    if (state.type !== "drawing_linear") return;
    const el = this.elements.get(state.elementId);
    if (!el || (el.type !== "line" && el.type !== "arrow")) return;
    world = this.gridPoint(world);

    const dragging =
      state.dragging ||
      (state.downScreen !== null &&
        Math.hypot(
          event.clientX - state.downScreen.x,
          event.clientY - state.downScreen.y,
        ) >= 3);
    const current = this.snapLinearEnd(el, world);

    this.interaction = { ...state, current, dragging };
    this.setLinearGeometry(el, appendLinearPoint(state.points, current));
    this.elements.set(el.id, el);
    if (el.type === "arrow") {
      for (const id of syncBoundTextInMap(this.elements, [el.id])) {
        this.dirty.add(id);
      }
    }
    this.requestRender();
  }

  private setLinearGeometry(
    element: Extract<SketchElement, { type: "line" | "arrow" }>,
    absolutePoints: Point[],
  ): void {
    const geometry = linearGeometry(
      { x: element.x, y: element.y },
      absolutePoints,
    );
    element.points = geometry.points;
    element.width = geometry.width;
    element.height = geometry.height;
  }

  private finishLinearPointer(world: Point, event: PointerEvent): void {
    this.updateLinearDrawing(world, event);
    const state = this.interaction;
    if (state.type !== "drawing_linear") return;
    if (state.dragging) {
      this.finishDrawing();
      return;
    }

    const points = appendLinearPoint(state.points, state.current);
    this.interaction = {
      ...state,
      points,
      current: points[points.length - 1] ?? state.current,
      pointerDown: null,
      downScreen: null,
      dragging: false,
    };
    const el = this.elements.get(state.elementId);
    if (el && (el.type === "line" || el.type === "arrow")) {
      this.setLinearGeometry(el, points);
      this.elements.set(el.id, el);
    }
    this.requestRender();
  }

  setDrawingArrowType(arrowType: ArrowType): void {
    const state = this.interaction;
    if (state.type !== "drawing_linear") return;
    const el = this.elements.get(state.elementId);
    if (el?.type !== "arrow") return;
    el.arrowType = arrowType;
    el.routing = arrowType === "elbow" ? "elbow" : "straight";
    this.dirty.add(el.id);
    this.requestRender();
  }

  cancelLinearDrawing(): void {
    const state = this.interaction;
    if (state.type !== "drawing_linear") return;
    this.elements.delete(state.elementId);
    this.dirty.delete(state.elementId);
    this.selection.delete(state.elementId);
    this.setConnectorTarget(null);
    this.interaction = { type: "idle" };
    this.emit("selection");
    this.requestRender();
  }

  private startTextCreate(world: Point): void {
    const created = createText(world.x, world.y, this.getStyle(), this.nextZ());
    created.width = 1;
    created.height = created.fontSize * 1.3;
    created.autoResize = true;
    const el = attachToContainingFrame(
      created,
      this.elements.values(),
    ) as TextElement;
    this.elements.set(el.id, el);
    this.dirty.add(el.id);
    this.selection = new Set([el.id]);
    this.emit("selection");
    this.interaction = { type: "drawing", elementId: el.id, start: world };
    this.requestRender();
  }

  /**
   * East/west lock the wrap width. North/south grow the box and leave the
   * glyphs where they are. Corner handles scale the font.
   */
  private applyFreeTextResize(
    el: TextElement,
    handle: Exclude<Handle, "rotate">,
    original: SketchElement | undefined,
    solo: boolean,
  ): TextElement {
    if (handle === "e" || handle === "w") {
      const source = original?.type === "text" ? original : el;
      const next: TextElement = {
        ...el,
        autoResize: false,
        width: Math.max(24, el.width),
        height: source.height,
        textOffsetY: source.textOffsetY,
      };
      return this.layoutFreeText(source, next);
    }

    if (
      solo &&
      (handle === "n" || handle === "s") &&
      original?.type === "text" &&
      !original.rotation
    ) {
      return this.resizeTextArea(el, handle, original);
    }

    if (
      original?.type !== "text" ||
      original.height < 1 ||
      original.width < 1
    ) {
      const measured = measureText(this.ctx, el);
      if (el.autoResize === false) {
        return { ...el, height: measured.height, textOffsetY: undefined };
      }
      return {
        ...el,
        width: measured.width,
        height: measured.height,
        textOffsetY: undefined,
      };
    }

    const sx = el.width / original.width;
    const sy = el.height / original.height;
    const scale = Math.min(sx, sy);
    const fontSize = Math.max(
      8,
      Math.min(128, Math.round(original.fontSize * scale)),
    );
    const fontScale = fontSize / Math.max(1, original.fontSize);

    // Wrapped text: keep fixed width (scaled with font) and rewrap.
    if (original.autoResize === false) {
      const next: TextElement = {
        ...el,
        fontSize,
        autoResize: false,
        width: Math.max(24, original.width * fontScale),
      };
      const measured = measureText(this.ctx, next);
      return { ...next, height: measured.height, textOffsetY: undefined };
    }

    // Auto-growing text: scale font, then hug the new metrics.
    const next: TextElement = {
      ...el,
      fontSize,
      autoResize: true,
    };
    const measured = measureText(this.ctx, next);
    return {
      ...next,
      width: measured.width,
      height: measured.height,
      textOffsetY: undefined,
    };
  }

  /**
   * Dragging the top or bottom edge changes the box, not the font.
   * The glyphs stay on the page; empty space opens in the drag direction.
   */
  private resizeTextArea(
    el: TextElement,
    handle: "n" | "s",
    original: TextElement,
  ): TextElement {
    const measured = measureText(this.ctx, original);
    const contentHeight = measured.height;
    const offset = textBlockOffset(original);
    const textTop = original.y + offset;
    const textBottom = textTop + contentHeight;
    const boxBottom = original.y + original.height;

    let y: number;
    let height: number;
    if (handle === "n") {
      y = Math.min(el.y, textTop);
      height = boxBottom - y;
    } else {
      y = original.y;
      height = Math.max(el.y + el.height, textBottom) - y;
    }
    height = Math.max(height, contentHeight);
    let nextOffset = textTop - y;
    const maxOffset = Math.max(0, height - contentHeight);
    if (nextOffset < 0) {
      y += nextOffset;
      height -= nextOffset;
      nextOffset = 0;
    } else if (nextOffset > maxOffset) {
      nextOffset = maxOffset;
    }

    const next: TextElement = {
      ...el,
      x: original.x,
      y,
      width: original.width,
      height,
      fontSize: original.fontSize,
      autoResize: original.autoResize,
    };
    if (nextOffset > 0.5) next.textOffsetY = nextOffset;
    else delete next.textOffsetY;
    return next;
  }

  private updateDrawing(
    world: Point,
    shift: boolean,
    pressure?: number,
  ): void {
    if (this.interaction.type !== "drawing") return;
    const el = this.elements.get(this.interaction.elementId);
    if (!el) return;
    const start = this.interaction.start;
    if (el.type !== "freehand") world = this.gridPoint(world);

    if (el.type === "freehand") {
      const point = { x: world.x - el.x, y: world.y - el.y };
      const last = el.points[el.points.length - 1];
      if (
        !last ||
        Math.hypot(point.x - last.x, point.y - last.y) >=
          0.25 / Math.max(this.camera.zoom, 0.01)
      ) {
        el.points.push(point);
        if (el.pressures) {
          el.pressures.push(
            pressure ?? el.pressures[el.pressures.length - 1] ?? 0.5,
          );
        }
      }
      this.elements.set(el.id, el);
      this.requestRender();
      return;
    }

    if (el.type === "text") {
      const width = Math.max(1, Math.abs(world.x - start.x));
      el.x = Math.min(start.x, world.x);
      el.y = start.y;
      el.width = width;
      el.height = el.fontSize * 1.3;
      el.autoResize = width < TEXT_AUTOWRAP_THRESHOLD;
      this.elements.set(el.id, el);
      this.requestRender();
      return;
    }

    if (el.type === "line" || el.type === "arrow") {
      const end = this.snapLinearEnd(el, world);
      if (el.type === "arrow") {
        const routed = applyArrowRoute(el, { x: el.x, y: el.y }, end);
        this.elements.set(routed.id, routed);
        for (const id of syncBoundTextInMap(this.elements, [routed.id])) {
          this.dirty.add(id);
        }
      } else {
        const localEnd = { x: end.x - el.x, y: end.y - el.y };
        el.points = [{ x: 0, y: 0 }, localEnd];
        el.width = Math.abs(end.x - el.x);
        el.height = Math.abs(end.y - el.y);
        this.elements.set(el.id, el);
      }
      this.requestRender();
      return;
    }

    const rect = normalizeRect(start, world, shift);
    el.x = rect.x;
    el.y = rect.y;
    el.width = Math.max(1, rect.width);
    el.height = Math.max(1, rect.height);
    this.elements.set(el.id, el);
    this.requestRender();
  }

  private normalizeFreehandBounds(element: FreehandElement): void {
    if (element.points.length === 0) return;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const point of element.points) {
      minX = Math.min(minX, point.x);
      minY = Math.min(minY, point.y);
      maxX = Math.max(maxX, point.x);
      maxY = Math.max(maxY, point.y);
    }
    element.x += minX;
    element.y += minY;
    element.points = element.points.map((point) => ({
      x: point.x - minX,
      y: point.y - minY,
    }));
    element.width = Math.max(1, maxX - minX);
    element.height = Math.max(1, maxY - minY);
  }

  private finishDrawing(): void {
    const interaction = this.interaction;
    if (
      interaction.type !== "drawing" &&
      interaction.type !== "drawing_linear"
    ) {
      return;
    }
    const drawnEl = this.elements.get(interaction.elementId);
    if (
      interaction.type === "drawing_linear" &&
      (!drawnEl || !isLinearElement(drawnEl) || drawnEl.points.length < 2)
    ) {
      this.cancelLinearDrawing();
      return;
    }
    this.interaction = { type: "idle" };
    this.setConnectorTarget(null);
    if (!drawnEl) return;
    let el = drawnEl;
    // Points clicked between the ends are the user's own bends: keep them
    // when a bound shape moves.
    if (
      interaction.type === "drawing_linear" &&
      el.type === "arrow" &&
      el.points.length > 2
    ) {
      el = { ...el, manualRoute: true };
      this.elements.set(el.id, el);
      this.dirty.add(el.id);
    }
    if (el.type === "freehand") {
      this.normalizeFreehandBounds(el);
    }
    if (el.type === "text") {
      const width = el.width;
      const nextText: TextElement =
        width < TEXT_AUTOWRAP_THRESHOLD
          ? {
              ...el,
              autoResize: true,
              width: Math.max(24, el.fontSize * 2),
              height: el.fontSize * 1.3,
            }
          : {
              ...el,
              autoResize: false,
              width: Math.max(24, width),
              height: el.fontSize * 1.3,
            };
      const attached = attachToContainingFrame(
        nextText,
        this.elements.values(),
      ) as TextElement;
      this.elements.set(attached.id, attached);
      this.dirty.add(attached.id);
      this.selection = new Set([attached.id]);
      this.emit("selection");
      this.history.push({
        label: "Text",
        undo: () => this.removeElement(attached.id),
        redo: () => {
          this.elements.set(attached.id, cloneElement(attached));
          this.dirty.add(attached.id);
          this.deleted.delete(attached.id);
        },
      });
      this.emit("history");
      this.beginTextEdit(attached);
      return;
    }
    if (el.type === "freehand" && this.tool === "draw-shape") {
      const converted = freehandToShape(el);
      if (!converted) {
        this.removeElement(el.id);
        this.selection.clear();
        this.emit("selection");
        this.requestRender();
        return;
      }
      this.elements.set(converted.id, converted);
      this.dirty.add(converted.id);
      el = converted;
      this.selection = new Set([el.id]);
      this.emit("selection");
    }
    const tooSmall =
      el.type !== "freehand" &&
      el.type !== "line" &&
      el.type !== "arrow" &&
      el.width < 2 &&
      el.height < 2;
    if (tooSmall) {
      this.removeElement(el.id);
      this.selection.clear();
      this.emit("selection");
      this.requestRender();
      return;
    }
    const childBefore: SketchElement[] = [];
    if (isFrame(el)) {
      for (const child of captureFrameChildren(el, this.elements.values())) {
        childBefore.push(cloneElement(child));
        const next = { ...child, frameId: el.id };
        this.elements.set(next.id, next);
        this.dirty.add(next.id);
      }
    } else {
      const attached = attachToContainingFrame(el, this.elements.values());
      if (attached !== el) {
        this.elements.set(attached.id, attached);
        el = attached;
      }
    }
    const drawn = cloneElement(el);
    this.history.push({
      label: "Draw",
      undo: () => {
        this.removeElement(drawn.id);
        this.replaceElements(childBefore);
      },
      redo: () => {
        this.elements.set(drawn.id, cloneElement(drawn));
        this.dirty.add(drawn.id);
        this.deleted.delete(drawn.id);
        for (const child of childBefore) {
          this.elements.set(child.id, {
            ...cloneElement(child),
            frameId: drawn.id,
          });
          this.dirty.add(child.id);
        }
      },
    });
    this.emit("history");
    this.emit("change");
    if (el.type === "freehand") {
      this.selection.clear();
      this.emit("selection");
    }
    this.revertToSelectIfUnlocked();
    this.requestRender();
  }
}

function traceConnectorOutline(
  ctx: CanvasRenderingContext2D,
  element: RectangleElement | DiamondElement | EllipseElement,
  pad: number,
): void {
  ctx.beginPath();
  if (element.type === "ellipse") {
    ctx.ellipse(
      0,
      0,
      Math.max(0.5, Math.abs(element.width) / 2) + pad,
      Math.max(0.5, Math.abs(element.height) / 2) + pad,
      0,
      0,
      Math.PI * 2,
    );
    return;
  }
  if (element.type === "diamond") {
    const halfWidth = element.width / 2 + pad;
    const halfHeight = element.height / 2 + pad;
    ctx.moveTo(0, -halfHeight);
    ctx.lineTo(halfWidth, 0);
    ctx.lineTo(0, halfHeight);
    ctx.lineTo(-halfWidth, 0);
    ctx.closePath();
    return;
  }
  const radius = cornerRadius(element.width, element.height, element.roundness);
  const x = -element.width / 2 - pad;
  const y = -element.height / 2 - pad;
  if (typeof ctx.roundRect === "function" && radius > 0) {
    ctx.roundRect(
      x,
      y,
      element.width + pad * 2,
      element.height + pad * 2,
      radius + pad,
    );
    return;
  }
  ctx.rect(x, y, element.width + pad * 2, element.height + pad * 2);
}

function remapBinding(
  binding: Binding | null,
  idMap: Map<string, string>,
): Binding | null {
  if (!binding) return null;
  const elementId = idMap.get(binding.elementId);
  return elementId ? { ...binding, elementId } : null;
}

/** Whether a #rrggbb paper colour is dark, so the grid uses light lines. */
function isDarkColor(color: string): boolean {
  const match = /^#?([0-9a-f]{6})$/i.exec(color.trim());
  if (!match) return false;
  const value = parseInt(match[1]!, 16);
  const r = (value >> 16) & 255;
  const g = (value >> 8) & 255;
  const b = value & 255;
  return 0.299 * r + 0.587 * g + 0.114 * b < 128;
}

/**
 * An entity's field list without the empty "- " rows Enter leaves at the
 * end, keeping at least one row so the list stays editable.
 */
export function tidyEntityFields(text: string): string {
  const tidy = text.replace(/(\n-[ \t]*)+$/, "").trimEnd();
  return tidy || "-";
}
