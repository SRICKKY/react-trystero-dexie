import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Theme } from "@radix-ui/themes";
import { LibraryPanel } from "./LibraryPanel";
import type { DrawingLibrary } from "../../../features/library/useDrawingLibrary";
import type { LibraryItem } from "../../../features/library/libraryStore";
import type { CanvasEngine } from "../../../features/canvas/engine/CanvasEngine";
import { createShape } from "../../../features/canvas/engine/createElement";
import { DEFAULT_STYLE } from "../../../types/element";

vi.mock("goey-toast", () => ({
  gooeyToast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

const elements = [createShape("rectangle", 0, 0, DEFAULT_STYLE, 1)];
const item = (id: string, name: string): LibraryItem => ({
  id,
  name,
  elements,
  createdAt: 1,
});

function library(overrides: Partial<DrawingLibrary> = {}): DrawingLibrary {
  return {
    items: [],
    loading: false,
    error: null,
    add: vi.fn().mockResolvedValue(item("new", "New")),
    rename: vi.fn().mockResolvedValue(undefined),
    remove: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

function engine(): CanvasEngine {
  return {
    insertElements: vi.fn(),
    libraryElements: vi.fn(() => ({ elements, droppedImages: 0 })),
  } as unknown as CanvasEngine;
}

function renderPanel(props: Partial<Parameters<typeof LibraryPanel>[0]> = {}) {
  const container = document.createElement("div");
  document.body.append(container);
  return render(
    <Theme>
      <LibraryPanel
        container={container}
        engine={engine()}
        library={library()}
        hasSelection
        {...props}
      />
    </Theme>,
  );
}

describe("LibraryPanel", () => {
  beforeAll(() => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  });

  it("explains how to fill an empty library", () => {
    renderPanel({ hasSelection: false });
    expect(screen.getByText("Your library is empty")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add selection" })).toBeDisabled();
    expect(screen.getByText(/Saved in this browser/)).toBeInTheDocument();
  });

  it("saves the selection with a suggested name", async () => {
    const lib = library();
    renderPanel({ library: lib });
    fireEvent.click(screen.getByRole("button", { name: "Add selection" }));
    await waitFor(() =>
      expect(lib.add).toHaveBeenCalledWith({ name: "Rectangle", elements }),
    );
  });

  it("adds a picked item to the board", () => {
    const board = engine();
    renderPanel({
      engine: board,
      library: library({ items: [item("a", "Card")] }),
    });
    fireEvent.click(screen.getByRole("button", { name: "Add to board: Card" }));
    expect(board.insertElements).toHaveBeenCalledWith(
      elements,
      "Add from library",
    );
  });

  it("renames with Enter and deletes", async () => {
    const lib = library({ items: [item("a", "Card")] });
    renderPanel({ library: lib });
    fireEvent.click(screen.getByRole("button", { name: "Rename Card" }));
    const input = screen.getByRole("textbox", { name: "Library item name" });
    fireEvent.change(input, { target: { value: "Login card" } });
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() =>
      expect(lib.rename).toHaveBeenCalledWith("a", "Login card"),
    );
    fireEvent.click(screen.getByRole("button", { name: "Delete Card" }));
    await waitFor(() => expect(lib.remove).toHaveBeenCalledWith("a"));
  });

  it("shows an error when the library can't be opened", () => {
    renderPanel({
      library: library({ error: "Couldn't open your library in this browser." }),
    });
    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't open");
    expect(screen.queryByText("Your library is empty")).not.toBeInTheDocument();
  });
});
