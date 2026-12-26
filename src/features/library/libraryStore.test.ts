import "../local/testIndexedDb";
import type { SketchElement } from "../../types/element";
import {
  LIBRARY_MAX_ITEMS,
  LibraryStorageError,
  addLibraryItem,
  listLibraryItems,
  removeLibraryItem,
  renameLibraryItem,
  subscribeLibrary,
} from "./libraryStore";
import { suggestLibraryName } from "./addSelection";

const rect = (id: string, extra: Record<string, unknown> = {}) =>
  ({
    id,
    type: "rectangle",
    x: 0,
    y: 0,
    width: 10,
    height: 10,
    ...extra,
  }) as unknown as SketchElement;

afterEach(async () => {
  for (const item of await listLibraryItems()) await removeLibraryItem(item.id);
});

it("keeps items newest first, renames and deletes them", async () => {
  const first = await addLibraryItem({ name: "First", elements: [rect("a")] });
  await new Promise((resolve) => setTimeout(resolve, 2));
  const second = await addLibraryItem({ name: "  ", elements: [rect("b")] });
  expect(second.name).toBe("Shape");
  expect((await listLibraryItems()).map((item) => item.id)).toEqual([
    second.id,
    first.id,
  ]);

  await renameLibraryItem(first.id, "  Renamed  ");
  await renameLibraryItem(second.id, "   ");
  const named = await listLibraryItems();
  expect(named.find((item) => item.id === first.id)?.name).toBe("Renamed");
  expect(named.find((item) => item.id === second.id)?.name).toBe("Shape");

  await removeLibraryItem(first.id);
  expect((await listLibraryItems()).map((item) => item.id)).toEqual([
    second.id,
  ]);
});

it("refuses more than the item limit", async () => {
  for (let index = 0; index < LIBRARY_MAX_ITEMS; index += 1) {
    await addLibraryItem({ name: `Item ${index}`, elements: [rect("a")] });
  }
  await expect(
    addLibraryItem({ name: "One more", elements: [rect("a")] }),
  ).rejects.toBeInstanceOf(LibraryStorageError);
  expect(await listLibraryItems()).toHaveLength(LIBRARY_MAX_ITEMS);
});

it("tells subscribers when the library changes", async () => {
  const seen: number[] = [];
  const stop = subscribeLibrary(
    (items) => seen.push(items.length),
    () => {},
  );
  await vi.waitFor(() => expect(seen).toContain(0));
  await addLibraryItem({ name: "New", elements: [rect("a")] });
  await vi.waitFor(() => expect(seen.at(-1)).toBe(1));
  stop();
});

describe("suggested names", () => {
  it("uses a frame's name, then text, then the shape type", () => {
    expect(
      suggestLibraryName([
        rect("f", { type: "frame", name: "Login card", frameId: null }),
        rect("t", { type: "text", text: "Hello" }),
      ]),
    ).toBe("Login card");
    expect(
      suggestLibraryName([rect("t", { type: "note", text: "Idea\nmore" })]),
    ).toBe("Idea");
    expect(suggestLibraryName([rect("a")])).toBe("Rectangle");
    expect(
      suggestLibraryName([
        rect("a"),
        rect("b"),
        rect("label", { type: "text", text: "", containerId: "a" }),
      ]),
    ).toBe("2 shapes");
  });
});
