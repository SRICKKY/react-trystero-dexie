import { vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { TextOverlay } from "./TextOverlay";
import { createText } from "../../features/canvas/engine/createElement";
import type {
  CanvasEngine,
  TextEditSession,
} from "../../features/canvas/engine/CanvasEngine";
import { DEFAULT_STYLE } from "../../types/element";

function fakeEngine(kind: "text" | "note" = "text") {
  const element = createText(100, 100, { ...DEFAULT_STYLE, fontSize: 20 }, 1, "Hello");
  const session: NonNullable<TextEditSession> = {
    elementId: element.id,
    screen: { x: 100, y: 100 },
    world: { x: 100, y: 100 },
    zoom: 1,
    element,
    kind,
  };
  const engine = {
    textEdit: session,
    registerTextEditor: vi.fn(),
    updateTextDraft: vi.fn(),
    markTextEditFocused: vi.fn(),
    commitTextEdit: vi.fn(),
    revealTextCaret: vi.fn(),
    inkFor: (color: string) => color,
    handleWheel: vi.fn(),
  };
  return engine;
}

function wheel(init: WheelEventInit): WheelEvent {
  return new WheelEvent("wheel", { bubbles: true, cancelable: true, ...init });
}

beforeEach(() => {
  vi.spyOn(window, "requestAnimationFrame").mockReturnValue(1);
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});
  vi
    .spyOn(HTMLCanvasElement.prototype, "getContext")
    .mockReturnValue(null);
});

afterEach(() => {
  vi.restoreAllMocks();
});

it("hands wheel scrolling over the text being typed to the board", () => {
  const engine = fakeEngine();
  render(
    <TextOverlay engine={engine as unknown as CanvasEngine} />,
  );
  const editor = screen.getByRole("textbox") as HTMLTextAreaElement;
  const event = wheel({ deltaY: 120 });
  editor.dispatchEvent(event);
  expect(engine.handleWheel).toHaveBeenCalledWith(event);
});

it("hands pinch and Ctrl+wheel zoom over the text to the board", () => {
  const engine = fakeEngine();
  render(
    <TextOverlay engine={engine as unknown as CanvasEngine} />,
  );
  const editor = screen.getByRole("textbox") as HTMLTextAreaElement;
  editor.dispatchEvent(wheel({ deltaY: -100, ctrlKey: true }));
  expect(engine.handleWheel).toHaveBeenCalledTimes(1);
});

it("lets a note with more text than fits scroll its own text first", () => {
  const engine = fakeEngine("note");
  render(
    <TextOverlay engine={engine as unknown as CanvasEngine} />,
  );
  const editor = screen.getByRole("textbox") as HTMLTextAreaElement;
  Object.defineProperties(editor, {
    scrollHeight: { value: 300, configurable: true },
    clientHeight: { value: 100, configurable: true },
  });
  editor.scrollTop = 0;
  editor.dispatchEvent(wheel({ deltaY: 120 }));
  expect(engine.handleWheel).not.toHaveBeenCalled();
  // At the end of its text, the wheel moves the board again.
  editor.scrollTop = 200;
  editor.dispatchEvent(wheel({ deltaY: 120 }));
  expect(engine.handleWheel).toHaveBeenCalledTimes(1);
});

it("stops forwarding once editing ends", () => {
  const engine = fakeEngine();
  const { unmount } = render(
    <TextOverlay engine={engine as unknown as CanvasEngine} />,
  );
  const editor = screen.getByRole("textbox") as HTMLTextAreaElement;
  unmount();
  editor.dispatchEvent(wheel({ deltaY: 120 }));
  expect(engine.handleWheel).not.toHaveBeenCalled();
});
