import { CanvasEngine } from "./CanvasEngine";
import {
  createArrow,
  createFrame,
  createShape,
  createText,
} from "./createElement";
import { DEFAULT_STYLE, type SketchElement } from "../../../types/element";

function shape(
  id: string,
  x: number,
  y: number,
  extra: Partial<SketchElement> = {},
): SketchElement {
  const element = createShape("rectangle", x, y, DEFAULT_STYLE, 1);
  return { ...element, id, width: 100, height: 60, ...extra } as SketchElement;
}

describe("copying the selection for the drawing library", () => {
  let engine!: CanvasEngine;
  let canvas: HTMLCanvasElement;

  beforeEach(() => {
    if (typeof globalThis.structuredClone !== "function") {
      globalThis.structuredClone = <T>(value: T): T =>
        JSON.parse(JSON.stringify(value)) as T;
    }
    globalThis.ResizeObserver = class implements ResizeObserver {
      observe(_target: Element) {}
      unobserve(_target: Element) {}
      disconnect() {}
    };
    vi.spyOn(window, "requestAnimationFrame").mockImplementation(() => 1);
    vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});

    canvas = document.createElement("canvas");
    const parent = document.createElement("div");
    Object.defineProperties(parent, {
      clientWidth: { value: 800 },
      clientHeight: { value: 600 },
    });
    parent.append(canvas);
    const context = new Proxy(
      {
        setTransform: vi.fn(),
        clearRect: vi.fn(),
        save: vi.fn(),
        restore: vi.fn(),
        measureText: (text: string) =>
          ({ width: text.length * 8 }) as TextMetrics,
      },
      {
        get(target, property, receiver) {
          const value = Reflect.get(target, property, receiver);
          return value === undefined ? vi.fn() : value;
        },
      },
    ) as unknown as CanvasRenderingContext2D;
    vi
      .spyOn(HTMLCanvasElement.prototype, "getContext")
      .mockReturnValue(context);
    vi.spyOn(canvas, "getBoundingClientRect").mockReturnValue({
      x: 10,
      y: 20,
      left: 10,
      top: 20,
      right: 810,
      bottom: 620,
      width: 800,
      height: 600,
      toJSON: () => ({}),
    });
    canvas.setPointerCapture = vi.fn();
    engine = new CanvasEngine(canvas, {
      getQuickCreatePreferences: () => ({
        enabled: false,
        keys: {
          up: "ArrowUp",
          right: "ArrowRight",
          down: "ArrowDown",
          left: "ArrowLeft",
        },
      }),
      getAutoAdjustView: () => false,
    });
  });

  afterEach(() => {
    engine?.destroy();
    vi.restoreAllMocks();
  });

  it("is null when nothing is selected", () => {
    engine.load([shape("a", 0, 0)]);
    engine.selection = new Set();
    expect(engine.libraryElements()).toBeNull();
  });

  it("brings labels along, starts at 0,0 and cuts ties to what stays behind", () => {
    const label = {
      ...createText(300, 220, DEFAULT_STYLE, 3, "Cache"),
      id: "label",
      containerId: "box",
    };
    const arrow = {
      ...createArrow(410, 230, DEFAULT_STYLE, 4),
      id: "arrow",
      startBinding: { elementId: "box", focus: 0, gap: 4 },
      endBinding: { elementId: "far", focus: 0, gap: 4 },
    } as SketchElement;
    engine.load([
      shape("box", 300, 200, { locked: true, zIndex: 2 }),
      label as SketchElement,
      arrow,
      shape("far", 900, 900),
    ]);
    engine.selection = new Set(["box", "arrow"]);
    const copy = engine.libraryElements()!;
    const byId = new Map(copy.elements.map((element) => [element.id, element]));
    expect([...byId.keys()].sort()).toEqual(["arrow", "box", "label"]);
    expect(byId.get("box")).toMatchObject({ x: 0, y: 0, locked: false });
    const copiedArrow = byId.get("arrow") as Extract<
      SketchElement,
      { type: "arrow" }
    >;
    expect(copiedArrow.startBinding?.elementId).toBe("box");
    expect(copiedArrow.endBinding).toBeNull();
    expect(copy.droppedImages).toBe(0);
    // The board itself is untouched.
    expect(engine.getElement("box")).toMatchObject({ x: 300, locked: true });
  });

  it("takes a frame's contents and leaves images out", () => {
    const frame = {
      ...createFrame(0, 0, DEFAULT_STYLE, 1, "Card"),
      id: "frame",
      width: 400,
      height: 300,
    };
    engine.load([
      frame as SketchElement,
      shape("inside", 50, 50, { frameId: "frame" }),
      shape("photo", 200, 50, {
        type: "image",
        frameId: "frame",
      } as Partial<SketchElement>),
    ]);
    engine.selection = new Set(["frame"]);
    const copy = engine.libraryElements()!;
    expect(copy.elements.map((element) => element.id).sort()).toEqual([
      "frame",
      "inside",
    ]);
    expect(copy.droppedImages).toBe(1);
  });

  it("adds a saved item back as new elements in one undoable step", () => {
    engine.load([shape("a", 10, 10)]);
    engine.selection = new Set(["a"]);
    const copy = engine.libraryElements()!;
    engine.insertElements(copy.elements, "Add from library");
    const all = engine.getElements();
    expect(all).toHaveLength(2);
    expect(all[1].id).not.toBe("a");
    engine.undo();
    expect(engine.getElements()).toHaveLength(1);
  });
});
