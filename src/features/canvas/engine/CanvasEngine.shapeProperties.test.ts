import { vi } from "vitest";
import { CanvasEngine } from "./CanvasEngine";
import { createShape, createText } from "./createElement";
import { DEFAULT_STYLE, type SketchElement } from "../../../types/element";

describe("shape properties", () => {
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
    const box = createShape("rectangle", 100, 100, DEFAULT_STYLE, 1);
    box.id = "box";
    box.width = 200;
    box.height = 100;
    const oval = createShape("ellipse", 400, 100, DEFAULT_STYLE, 2);
    oval.id = "oval";
    oval.width = 300;
    oval.height = 300;
    const caption = createText(
      0,
      0,
      { ...DEFAULT_STYLE, fontSize: 20 },
      3,
      "Hi",
    );
    caption.id = "caption";
    caption.containerId = "box";
    engine.load([box, oval, caption]);
  });

  afterEach(() => {
    engine?.destroy();
    vi.restoreAllMocks();
  });

  function get(id: string): SketchElement {
    const element = engine.getElements().find((el) => el.id === id);
    if (!element) throw new Error(`missing ${id}`);
    return element;
  }

  it("moves and resizes a shape, and its label follows", () => {
    const labelBefore = get("caption");
    expect(
      engine.setShapeGeometry("box", { x: 300, y: 50, width: 240, height: 0 }),
    ).toBe(true);
    const box = get("box");
    expect([box.x, box.y, box.width, box.height]).toEqual([300, 50, 240, 1]);
    const label = get("caption");
    expect(label.x).not.toBe(labelBefore.x);
    expect(label.x + label.width / 2).toBeCloseTo(box.x + box.width / 2);
  });

  it("turns a shape by an angle in degrees", () => {
    engine.setShapeGeometry("box", { angle: 450 });
    expect(get("box").rotation).toBeCloseTo(Math.PI / 2);
    engine.setShapeGeometry("box", { angle: -90 });
    expect(get("box").rotation).toBeCloseTo((3 * Math.PI) / 2);
  });

  it("sets an ellipse's arc, and a full sweep makes it whole again", () => {
    engine.setShapeGeometry("oval", { startAngle: 540, sweepAngle: 100 });
    expect(get("oval")).toMatchObject({ startAngle: 180, sweepAngle: 100 });
    engine.setShapeGeometry("oval", { sweepAngle: 0 });
    expect(get("oval")).toMatchObject({ sweepAngle: 1 });
    engine.setShapeGeometry("oval", { sweepAngle: 400 });
    expect(get("oval")).not.toHaveProperty("sweepAngle");
  });

  it("gives rectangles no arc", () => {
    engine.setShapeGeometry("box", { startAngle: 90, sweepAngle: 90 });
    expect(get("box")).not.toHaveProperty("sweepAngle");
  });

  it("undoes a change in one step", () => {
    engine.setShapeGeometry("box", { x: 500, width: 50 });
    engine.undo();
    expect(get("box")).toMatchObject({ x: 100, width: 200 });
    engine.redo();
    expect(get("box")).toMatchObject({ x: 500, width: 50 });
  });

  it("updates live while typing and keeps the edit as one undo step", () => {
    for (const width of [3, 30, 300]) {
      engine.setShapeGeometry("box", { width }, { live: true });
      expect(get("box").width).toBe(width);
    }
    engine.finishShapeGeometryEdit(true);
    engine.undo();
    expect(get("box").width).toBe(200);
    engine.redo();
    expect(get("box").width).toBe(300);
  });

  it("puts a live edit back on Escape, with no undo step", () => {
    engine.setShapeGeometry("oval", { sweepAngle: 90 }, { live: true });
    expect(get("oval")).toMatchObject({ sweepAngle: 90 });
    engine.finishShapeGeometryEdit(false);
    expect(get("oval")).not.toHaveProperty("sweepAngle");
    engine.undo();
    expect(get("oval")).not.toHaveProperty("sweepAngle");
  });

  it("leaves locked shapes, unchanged values and other elements alone", () => {
    expect(engine.setShapeGeometry("box", { x: 100 })).toBe(false);
    expect(engine.setShapeGeometry("caption", { x: 5 })).toBe(false);
    engine.load([{ ...get("box"), locked: true }]);
    expect(engine.setShapeGeometry("box", { x: 5 })).toBe(false);
  });
});
