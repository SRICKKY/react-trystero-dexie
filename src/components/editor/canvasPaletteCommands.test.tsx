import { vi, type Mock } from "vitest";
import { canvasPaletteCommands } from "./canvasPaletteCommands";
import type { CanvasEngine } from "../../features/canvas/engine/CanvasEngine";
import { useUIStore } from "../../features/canvas/store";
import { useLinkStore } from "../../features/links/linkStore";

vi.mock("goey-toast", () => ({
  gooeyToast: { success: vi.fn(), error: vi.fn() },
}));

function fakeEngine(overrides: Record<string, unknown> = {}) {
  return {
    selection: new Set<string>(),
    getElements: vi.fn(() => [{ id: "a" }]),
    selectionIsLocked: vi.fn(() => false),
    renamableFrameId: vi.fn(() => null),
    canGroupSelection: vi.fn(() => false),
    canUngroupSelection: vi.fn(() => false),
    selectedLinkHost: vi.fn(() => null),
    setElementLink: vi.fn(() => true),
    nudgeSelected: vi.fn(),
    toggleLockSelected: vi.fn(),
    ...overrides,
  } as unknown as CanvasEngine & Record<string, Mock>;
}

const ids = (engine: CanvasEngine, canEdit = true) =>
  canvasPaletteCommands(engine, { canEdit }).map((command) => command.id);

describe("canvas commands in the palette", () => {
  afterEach(() => useLinkStore.getState().reset());

  it("offers only canvas-wide actions with nothing selected", () => {
    const list = ids(fakeEngine());
    expect(list).toEqual(
      expect.arrayContaining(["copy-png", "copy-svg", "view-grid", "view-zen"]),
    );
    expect(list).not.toContain("lock");
    expect(list).not.toContain("edit-link");
    expect(list).not.toContain("bring-to-front");
  });

  it("offers the selection's actions, as the right-click menu does", () => {
    const shape = { id: "a", link: "https://example.com" };
    const engine = fakeEngine({
      selection: new Set(["a"]),
      renamableFrameId: vi.fn(() => "a"),
      canGroupSelection: vi.fn(() => true),
      selectedLinkHost: vi.fn(() => shape),
    });
    const commands = canvasPaletteCommands(engine, { canEdit: true });
    expect(commands.map((command) => command.id)).toEqual(
      expect.arrayContaining([
        "rename-frame",
        "group",
        "lock",
        "edit-link",
        "copy-element-link",
        "remove-link",
        "bring-to-front",
        "send-to-back",
      ]),
    );
    commands.find((command) => command.id === "edit-link")!.onSelect();
    expect(useLinkStore.getState().editor).toEqual({
      elementId: "a",
      tab: "web",
    });
    commands.find((command) => command.id === "remove-link")!.onSelect();
    expect(engine.setElementLink).toHaveBeenCalledWith("a", null);
    commands.find((command) => command.id === "send-to-back")!.onSelect();
    expect(engine.nudgeSelected).toHaveBeenCalledWith("back");
  });

  it("keeps a viewer to copying and view settings", () => {
    const engine = fakeEngine({
      selection: new Set(["a"]),
      selectedLinkHost: vi.fn(() => ({ id: "a", link: "#element=b" })),
    });
    const list = ids(engine, false);
    expect(list).toContain("copy-element-link");
    expect(list).toContain("view-grid");
    for (const id of [
      "lock",
      "edit-link",
      "remove-link",
      "view-snap-objects",
    ]) {
      expect(list).not.toContain(id);
    }
  });

  it("names a view setting by what choosing it does", () => {
    useUIStore.getState().setZenMode(false);
    const zen = () =>
      canvasPaletteCommands(fakeEngine(), { canEdit: true }).find(
        (command) => command.id === "view-zen",
      )!;
    expect(zen().label).toBe("Turn on zen mode");
    zen().onSelect();
    expect(useUIStore.getState().zenMode).toBe(true);
    expect(zen().label).toBe("Turn off zen mode");
    useUIStore.getState().setZenMode(false);
  });
});
