import { CanvasEngine } from "./CanvasEngine";
import type { FreehandElement } from "../../../types/element";

type PointerKind = "mouse" | "pen" | "touch";

function pointer(
  type: "pointerdown" | "pointermove" | "pointerup",
  clientX: number,
  clientY: number,
  pointerType: PointerKind,
  pointerId: number,
  pressure = 0.5,
): MouseEvent {
  const event = new MouseEvent(type, {
    button: 0,
    bubbles: true,
    cancelable: true,
    clientX,
    clientY,
  });
  Object.defineProperties(event, {
    pointerId: { value: pointerId },
    pointerType: { value: pointerType },
    pressure: { value: type === "pointerup" ? 0 : pressure },
  });
  return event;
}

describe("CanvasEngine pen and touch input", () => {
  let canvas: HTMLCanvasElement;
  let engine: CanvasEngine;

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
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      right: 800,
      bottom: 600,
      width: 800,
      height: 600,
      toJSON: () => ({}),
    });
    canvas.setPointerCapture = vi.fn();
    canvas.releasePointerCapture = vi.fn();
    canvas.hasPointerCapture = vi.fn(() => true);

    engine = new CanvasEngine(canvas, {
      isToolLocked: () => true,
      getAutoAdjustView: () => false,
    });
    engine.load([]);
    engine.setTool("freehand");
  });

  afterEach(() => {
    engine.destroy();
    vi.restoreAllMocks();
  });

  function strokes(): FreehandElement[] {
    return engine
      .getElements()
      .filter((el): el is FreehandElement => el.type === "freehand");
  }

  function stroke(kind: PointerKind, id: number, from = 100, pressures = [0.2, 0.6, 0.9]) {
    canvas.dispatchEvent(pointer("pointerdown", from, 100, kind, id, pressures[0]));
    canvas.dispatchEvent(pointer("pointermove", from + 60, 140, kind, id, pressures[1]));
    canvas.dispatchEvent(pointer("pointermove", from + 120, 180, kind, id, pressures[2]));
    canvas.dispatchEvent(pointer("pointerup", from + 120, 180, kind, id));
  }

  it("records pen pressure for every point", () => {
    stroke("pen", 7);
    const [drawn] = strokes();
    expect(drawn).toBeDefined();
    expect(drawn!.pressures).toHaveLength(drawn!.points.length);
    expect(drawn!.pressures!.slice(0, 3)).toEqual([0.2, 0.6, 0.9]);
    // Pointer up reads 0; the last real pressure is kept instead.
    expect(Math.min(...drawn!.pressures!)).toBeGreaterThan(0);
  });

  it("leaves mouse strokes without pressure", () => {
    stroke("mouse", 1);
    const [drawn] = strokes();
    expect(drawn).toBeDefined();
    expect(drawn!.pressures).toBeUndefined();
  });

  it("ignores a palm that lands while the pen is drawing", () => {
    canvas.dispatchEvent(pointer("pointerdown", 100, 100, "pen", 7, 0.4));
    canvas.dispatchEvent(pointer("pointermove", 160, 140, "pen", 7, 0.5));
    // The palm comes down and drags across the board.
    canvas.dispatchEvent(pointer("pointerdown", 500, 400, "touch", 20));
    canvas.dispatchEvent(pointer("pointermove", 560, 450, "touch", 20));
    canvas.dispatchEvent(pointer("pointermove", 600, 500, "touch", 20));
    canvas.dispatchEvent(pointer("pointermove", 220, 180, "pen", 7, 0.6));
    canvas.dispatchEvent(pointer("pointerup", 600, 500, "touch", 20));
    canvas.dispatchEvent(pointer("pointerup", 220, 180, "pen", 7));

    const drawn = strokes();
    expect(drawn).toHaveLength(1);
    // Every point is from the pen, near the top-left.
    const right = drawn[0]!.x + drawn[0]!.width;
    const bottom = drawn[0]!.y + drawn[0]!.height;
    expect(right).toBeLessThan(300);
    expect(bottom).toBeLessThan(300);
  });

  it("drops a stroke a palm started before the pen landed", () => {
    canvas.dispatchEvent(pointer("pointerdown", 500, 400, "touch", 20));
    canvas.dispatchEvent(pointer("pointermove", 540, 430, "touch", 20));
    stroke("pen", 7);
    canvas.dispatchEvent(pointer("pointermove", 580, 460, "touch", 20));
    canvas.dispatchEvent(pointer("pointerup", 580, 460, "touch", 20));

    const drawn = strokes();
    expect(drawn).toHaveLength(1);
    expect(drawn[0]!.pressures).toBeDefined();
  });

  it("pans with one finger once a pen has been used", () => {
    const events: string[] = [];
    engine.on("penmode", () => events.push("penmode"));
    stroke("pen", 7);
    expect(engine.isPenMode()).toBe(true);
    expect(events).toEqual(["penmode"]);

    const before = { ...engine.camera.snapshot };
    stroke("touch", 21, 300);
    expect(strokes()).toHaveLength(1);
    const after = engine.camera.snapshot;
    expect(after.x !== before.x || after.y !== before.y).toBe(true);
  });

  it("draws with a finger again when pen mode is turned off", () => {
    stroke("pen", 7);
    engine.setPenMode(false);
    stroke("touch", 21, 300);
    expect(strokes()).toHaveLength(2);
  });
});
