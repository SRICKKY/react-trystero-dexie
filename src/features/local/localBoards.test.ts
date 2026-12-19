import "./testIndexedDb";
import type { SketchElement } from "../../types/element";
import {
  applyLocalChanges,
  deleteLocalBoard,
  getLocalAsset,
  listBoardAssets,
  listLocalBoards,
  moveLocalBoardToRoom,
  newAssetId,
  saveLocalAsset,
  newRoomId,
  openLocalBoard,
} from "./localBoards";

const element = (id: string, x = 0) =>
  ({
    id,
    type: "rectangle",
    x,
    y: 0,
    width: 10,
    height: 10,
  }) as unknown as SketchElement;

afterEach(async () => {
  for (const board of await listLocalBoards()) await deleteLocalBoard(board.id);
});

it("keeps one board in this browser, even when opened twice at once", async () => {
  const [first, second] = await Promise.all([
    openLocalBoard(),
    openLocalBoard(),
  ]);

  expect(first.name).toBe("Untitled board");
  expect(first.id).toMatch(/^local-[a-z0-9]{16}$/);
  expect(second.id).toBe(first.id);
  expect((await openLocalBoard()).id).toBe(first.id);
  expect(await listLocalBoards()).toHaveLength(1);
});

it("applies canvas changes: upserts replace, deletions remove", async () => {
  const board = await openLocalBoard();
  await applyLocalChanges(board.id, {
    upserts: [element("a"), element("b")],
    deletedIds: [],
  });

  await applyLocalChanges(board.id, {
    upserts: [element("a", 50), element("c")],
    deletedIds: ["b"],
  });

  const saved = await openLocalBoard();
  expect(saved.elements.map((item) => [item.id, item.x])).toEqual([
    ["a", 50],
    ["c", 0],
  ]);
});

it("joins a shared room, keeping or replacing the drawing", async () => {
  const board = await openLocalBoard();
  await applyLocalChanges(board.id, {
    upserts: [element("a")],
    deletedIds: [],
  });
  const roomId = newRoomId();
  expect(roomId).toHaveLength(24);

  const kept = await moveLocalBoardToRoom(board.id, roomId, { replace: false });
  expect(kept).toMatchObject({ roomId, elements: [element("a")] });

  const other = newRoomId();
  const replaced = await moveLocalBoardToRoom(board.id, other, {
    replace: true,
  });
  expect(replaced).toMatchObject({ id: board.id, roomId: other, elements: [] });
  expect(await listLocalBoards()).toHaveLength(1);
});

it("keeps a board's images with it, and drops them with the board", async () => {
  const board = await openLocalBoard();
  const id = newAssetId();
  await saveLocalAsset({
    id,
    boardId: board.id,
    blob: new Blob(["png bytes"], { type: "image/png" }),
    mimeType: "image/png",
    width: 4,
    height: 3,
    createdAt: Date.now(),
  });
  expect((await listBoardAssets(board.id)).map((asset) => asset.id)).toEqual([
    id,
  ]);
  expect(await getLocalAsset(id)).toMatchObject({ width: 4, height: 3 });

  // Replacing the drawing with a shared board drops the old images.
  await moveLocalBoardToRoom(board.id, newRoomId(), { replace: true });
  expect(await listBoardAssets(board.id)).toEqual([]);
});
