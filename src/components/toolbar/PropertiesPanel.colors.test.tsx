import { act, fireEvent, render, screen } from "@testing-library/react";
import { Theme } from "@radix-ui/themes";
import { PropertiesPanel } from "./PropertiesPanel";
import { useUIStore } from "../../features/canvas/store";

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});

afterEach(() => {
  act(() => useUIStore.getState().setStyle({ strokeColor: "#1e1e1e" }));
});

async function openStrokePicker(strokeColor: string) {
  act(() => {
    useUIStore.getState().setTool("rectangle");
    useUIStore.getState().setStyle({ strokeColor });
  });
  render(
    <Theme>
      <PropertiesPanel engine={null} />
    </Theme>,
  );
  fireEvent.click(screen.getByRole("button", { name: /^Custom stroke color:/ }));
  await screen.findByText("Press a key to select");
}

it("offers 15 Open Color swatches, picked by click or letter key", async () => {
  await openStrokePicker("#1e1e1e");
  const swatches = screen.getAllByRole("button", { name: /^Color #/ });
  expect(swatches).toHaveLength(15);
  expect(swatches[0]).toHaveAttribute("aria-pressed", "true");
  // "f" is the ninth swatch: blue at shade 8.
  fireEvent.keyDown(document, { key: "f" });
  expect(useUIStore.getState().style.strokeColor).toBe("#1971c2");
});

it("shows the current hue's six Open Color shades", async () => {
  await openStrokePicker("#1971c2");
  expect(screen.getByText("6 tonal steps")).toBeInTheDocument();
  const shades = screen.getAllByRole("button", { name: /^Shade / });
  expect(shades.map((shade) => shade.getAttribute("title"))).toEqual([
    "#d0ebff",
    "#74c0fc",
    "#339af0",
    "#228be6",
    "#1c7ed6",
    "#1864ab",
  ]);
});

it("gives a colour saved before Open Color the shades of its nearest hue", async () => {
  await openStrokePicker("#c52222");
  const shades = screen.getAllByRole("button", { name: /^Shade / });
  expect(shades[5]).toHaveAttribute("title", "#c92a2a");
});
