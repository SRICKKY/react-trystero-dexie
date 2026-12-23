import { vi } from "vitest";
import { CanvasEngine } from "./CanvasEngine";
import { createShape, createText } from "./createElement";
import { createEntityParts } from "./entityBox";
import { DEFAULT_STYLE, type SketchElement } from "../../../types/element";

describe("element links", () => {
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
    const target = createShape("ellipse", 2000, 1500, DEFAULT_STYLE, 2);
    target.id = "target";
    target.width = 100;
    target.height = 100;
    const caption = createText(0, 0, DEFAULT_STYLE, 3, "Hi");
    caption.id = "caption";
    caption.containerId = "box";
    const locked = {
      ...createShape("diamond", 0, 400, DEFAULT_STYLE, 4),
      id: "locked",
      locked: true,
    };
    const entityBox = {
      ...createShape("rectangle", 0, 1000, DEFAULT_STYLE, 5),
      id: "entity",
      width: 240,
      height: 200,
      groupId: "g1",
    };
    const parts = createEntityParts(
      entityBox,
      DEFAULT_STYLE,
      6,
      "Customer",
    ).map((part, i) => ({
      ...part,
      id: ["title", "divider", "fields"][i]!,
      groupId: "g1",
    }));
    engine.load([box, target, caption, locked, entityBox, ...parts]);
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

  it("adds and removes a link as one undo step each", () => {
    expect(engine.setElementLink("box", "https://example.com")).toBe(true);
    expect(get("box").link).toBe("https://example.com");
    expect(engine.setElementLink("box", "https://example.com")).toBe(false);
    expect(engine.setElementLink("box", null)).toBe(true);
    expect(get("box").link).toBeNull();
    engine.undo();
    expect(get("box").link).toBe("https://example.com");
    engine.undo();
    expect(get("box").link).toBeUndefined();
    engine.redo();
    expect(get("box").link).toBe("https://example.com");
  });

  it("leaves locked elements and read-only boards alone", () => {
    expect(engine.setElementLink("locked", "#element=box")).toBe(false);
    engine.setReadOnly(true);
    expect(engine.setElementLink("box", "#element=target")).toBe(false);
    expect(get("box").link).toBeUndefined();
  });

  it("points a duplicated pair's link at the new copy", () => {
    engine.setElementLink("box", "#element=target");
    engine.setElementLink("target", "https://example.com");
    engine.selectElements(["box", "target"]);
    engine.duplicateSelected();
    const copies = engine.selectedElements();
    const boxCopy = copies.find((el) => el.type === "rectangle");
    const targetCopy = copies.find((el) => el.type === "ellipse");
    expect(boxCopy?.link).toBe(`#element=${targetCopy?.id}`);
    expect(targetCopy?.link).toBe("https://example.com");
  });

  it("keeps a link to an element left out of the copy", () => {
    engine.setElementLink("box", "#element=target");
    engine.selectElements(["box"]);
    engine.duplicateSelected();
    const copy = engine
      .selectedElements()
      .find((el) => el.type === "rectangle");
    expect(copy?.id).not.toBe("box");
    expect(copy?.link).toBe("#element=target");
  });

  it("can't focus an element that isn't on the board", () => {
    expect(engine.focusElement("missing")).toBe(false);
  });

  it("links a whole entity through its box", () => {
    engine.selectElements(["entity", "title", "divider", "fields"]);
    expect(engine.selectedLinkHost()?.id).toBe("entity");
    engine.selectElements(["title"]);
    expect(engine.selectedLinkHost()?.id).toBe("entity");
    expect(engine.entityBoxOf("fields")?.id).toBe("entity");
    expect(engine.entityBoxOf("box")).toBeNull();
  });

  it("has no single link host for a mixed selection", () => {
    engine.selectElements(["box", "target"]);
    expect(engine.selectedLinkHost()).toBeNull();
    engine.selectElements(["entity", "title", "divider", "fields", "box"]);
    expect(engine.selectedLinkHost()).toBeNull();
  });
});
