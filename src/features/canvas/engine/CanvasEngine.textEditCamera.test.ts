import { vi } from "vitest";
import { CanvasEngine } from "./CanvasEngine";
import { createText } from "./createElement";
import { DEFAULT_STYLE, type TextElement } from "../../../types/element";

describe("text editor follows the camera", () => {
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
    const text = createText(100, 100, { ...DEFAULT_STYLE, fontSize: 20 }, 1, "Hello");
    text.id = "label";
    text.width = 80;
    text.height = 26;
    text.autoResize = true;
    engine.load([text]);
    engine.selection = new Set(["label"]);
  });

  afterEach(() => {
    engine?.destroy();
    vi.restoreAllMocks();
  });

  function label(): TextElement {
    const element = engine.getElements().find((el) => el.id === "label");
    if (!element || element.type !== "text") throw new Error("missing text");
    return element;
  }

  it("moves the open text editor with the board when scrolling", () => {
    engine.beginTextEdit(label());
    const start = engine.textEdit!.screen;
    const redraws = vi.fn();
    engine.on("textedit", redraws);
    canvas.dispatchEvent(
      new WheelEvent("wheel", {
        deltaX: 30,
        deltaY: 120,
        clientX: 400,
        clientY: 300,
        bubbles: true,
        cancelable: true,
      }),
    );
    const moved = engine.textEdit!.screen;
    expect(moved.x - start.x).toBeCloseTo(-30);
    expect(moved.y - start.y).toBeCloseTo(-120);
    expect(redraws).toHaveBeenCalled();
    // Scrolling moves the view, not the text.
    expect(label().x).toBe(100);
    expect(label().y).toBe(100);
  });

  it("rescales the open text editor when zooming", () => {
    engine.beginTextEdit(label());
    const startZoom = engine.textEdit!.zoom;
    canvas.dispatchEvent(
      new WheelEvent("wheel", {
        deltaY: -100,
        ctrlKey: true,
        clientX: 400,
        clientY: 300,
        bubbles: true,
        cancelable: true,
      }),
    );
    expect(engine.textEdit!.zoom).toBeCloseTo(startZoom * 1.08);
    expect(engine.textEdit!.zoom).toBe(engine.camera.zoom);
    expect(engine.textEdit!.screen).toEqual(
      engine.camera.worldToScreen(engine.textEdit!.world, {
        width: 800,
        height: 600,
      }),
    );
  });
});
