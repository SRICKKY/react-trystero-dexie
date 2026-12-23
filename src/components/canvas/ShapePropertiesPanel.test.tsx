import { vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { CanvasEngine } from "../../features/canvas/engine/CanvasEngine";
import { createShape } from "../../features/canvas/engine/createElement";
import { DEFAULT_STYLE, type SketchElement } from "../../types/element";
import { ShapePropertiesPanel } from "./ShapePropertiesPanel";

function shape(
  type: "rectangle" | "ellipse",
  overrides: Partial<SketchElement> = {},
): SketchElement {
  return {
    ...createShape(type, 0, 0, DEFAULT_STYLE, 1),
    id: type,
    x: 10,
    y: 20,
    width: 300,
    height: 150,
    ...overrides,
  } as SketchElement;
}

/** Just enough engine for the panel: elements, a selection and a setter. */
function fakeEngine(elements: SketchElement[], selectedIds: string[]) {
  return {
    readOnly: false,
    on: () => () => undefined,
    getElements: () => elements,
    selectedElements: () =>
      elements.filter((el) => selectedIds.includes(el.id)),
    setShapeGeometry: vi.fn(() => true),
    finishShapeGeometryEdit: vi.fn(),
  };
}

function renderPanel(engine: ReturnType<typeof fakeEngine>) {
  return render(
    <ShapePropertiesPanel
      engine={engine as unknown as CanvasEngine}
      onClose={vi.fn()}
    />,
  );
}

it("shows the scene's shape count and size", () => {
  const engine = fakeEngine(
    [shape("rectangle"), shape("ellipse", { x: 500, y: 400 })],
    [],
  );
  renderPanel(engine);
  const stat = (name: string) => screen.getByRole("definition", { name });
  expect(stat("Shapes")).toHaveTextContent("2");
  expect(stat("Width")).toHaveTextContent("790");
  expect(stat("Height")).toHaveTextContent("530");
  expect(
    screen.getByText("Select a rectangle, ellipse or diamond to edit it."),
  ).toBeInTheDocument();
});

it("moves a rectangle as the value is typed, without arc fields", () => {
  const engine = fakeEngine([shape("rectangle")], ["rectangle"]);
  renderPanel(engine);
  expect(screen.getByText("Rectangle")).toBeInTheDocument();
  expect(screen.queryByLabelText(/Where the arc starts/)).toBeNull();
  const x = screen.getByLabelText("X position");
  expect(x).toHaveValue(10);

  fireEvent.change(x, { target: { value: "4" } });
  fireEvent.change(x, { target: { value: "-" } });
  fireEvent.change(x, { target: { value: "42.5" } });
  // Each typed number applies right away; a half-typed "-" waits.
  expect(engine.setShapeGeometry.mock.calls).toEqual([
    ["rectangle", { x: 4 }, { live: true }],
    ["rectangle", { x: 42.5 }, { live: true }],
  ]);
  expect(engine.finishShapeGeometryEdit).not.toHaveBeenCalled();

  fireEvent.keyDown(x, { key: "Enter" });
  fireEvent.blur(x);
  expect(engine.finishShapeGeometryEdit).toHaveBeenCalledWith(true);
});

it("keeps an ellipse's arc within range and undoes it on Escape", () => {
  const engine = fakeEngine(
    [shape("ellipse", { startAngle: 180, sweepAngle: 100 })],
    ["ellipse"],
  );
  renderPanel(engine);
  const start = screen.getByLabelText(/Where the arc starts/);
  const sweep = screen.getByLabelText(/How far the arc reaches/);
  expect(start).toHaveValue(180);
  expect(sweep).toHaveValue(100);

  fireEvent.change(sweep, { target: { value: "500" } });
  expect(engine.setShapeGeometry).toHaveBeenLastCalledWith(
    "ellipse",
    { sweepAngle: 360 },
    { live: true },
  );
  fireEvent.blur(sweep);
  expect(engine.finishShapeGeometryEdit).toHaveBeenLastCalledWith(true);

  fireEvent.change(start, { target: { value: "45" } });
  fireEvent.keyDown(start, { key: "Escape" });
  fireEvent.blur(start);
  expect(engine.finishShapeGeometryEdit).toHaveBeenLastCalledWith(false);
  expect(start).toHaveValue(180);
});

it("shows a locked shape without letting it change", () => {
  const engine = fakeEngine(
    [shape("rectangle", { locked: true })],
    ["rectangle"],
  );
  renderPanel(engine);
  expect(screen.getByText("Unlock this shape to edit it.")).toBeInTheDocument();
  expect(screen.getByRole("spinbutton", { name: "Width" })).toBeDisabled();
});
