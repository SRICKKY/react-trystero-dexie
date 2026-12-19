import Dexie, { type Table } from "dexie";
import type { SketchElement } from "../../types/element";

/**
 * The board and its images live only in this browser (IndexedDB through
 * Dexie). Each browser keeps one board.
 */
export type LocalBoard = {
  id: string;
  name: string;
  elements: SketchElement[];
  /** The live-collaboration room this board is shared in, if any. */
  roomId: string | null;
  /** The room this browser started (it's the host there), if any. */
  hostedRoomId?: string | null;
  createdAt: number;
  updatedAt: number;
};

/** An image on a board: the file itself, kept next to the board. */
export type LocalAsset = {
  /** The `assetId` image elements point at. */
  id: string;
  boardId: string;
  blob: Blob;
  mimeType: string;
  width: number;
  height: number;
  createdAt: number;
};

/** Largest image file a board takes. */
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
/** Most images on one board: each is sent to every peer who joins. */
export const MAX_IMAGES_PER_BOARD = 30;

class LocalBoardsDatabase extends Dexie {
  boards!: Table<LocalBoard, string>;
  assets!: Table<LocalAsset, string>;

  constructor() {
    super("sketchflow-local");
    this.version(1).stores({ boards: "id, updatedAt, roomId" });
    this.version(2).stores({
      boards: "id, updatedAt, roomId",
      assets: "id, boardId",
    });
  }
}

let database: LocalBoardsDatabase | null = null;

function db(): LocalBoardsDatabase {
  database ??= new LocalBoardsDatabase();
  return database;
}

function randomId(length: number): string {
  const alphabet = "abcdefghijkmnpqrstuvwxyz23456789";
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join("");
}

export const newLocalBoardId = () => `local-${randomId(16)}`;
export const newAssetId = () => `img-${randomId(20)}`;
/** Long and random: anyone with the room name can join it. */
export const newRoomId = () => randomId(24);

export const DEFAULT_LOCAL_BOARD_NAME = "Untitled board";

export async function listLocalBoards(): Promise<LocalBoard[]> {
  return db().boards.orderBy("updatedAt").reverse().toArray();
}

/**
 * This browser's one free board, made if there is none yet. One
 * transaction, so two tabs (or a re-run effect) opening at once get the
 * same board.
 */
export async function openLocalBoard(): Promise<LocalBoard> {
  return db().transaction("rw", db().boards, async () => {
    const existing = await db().boards.orderBy("updatedAt").last();
    if (existing) return existing;
    const now = Date.now();
    const board: LocalBoard = {
      id: newLocalBoardId(),
      name: DEFAULT_LOCAL_BOARD_NAME,
      elements: [],
      roomId: null,
      createdAt: now,
      updatedAt: now,
    };
    await db().boards.add(board);
    return board;
  });
}

/**
 * Points the board at a live room someone shared. With `replace`, the
 * drawing here is cleared first, so the board becomes the shared one.
 */
export async function moveLocalBoardToRoom(
  id: string,
  roomId: string,
  { replace }: { replace: boolean },
): Promise<LocalBoard | undefined> {
  return db().transaction("rw", db().boards, db().assets, async () => {
    await db().boards.update(id, {
      roomId,
      ...(replace ? { elements: [], name: DEFAULT_LOCAL_BOARD_NAME } : {}),
      updatedAt: Date.now(),
    });
    if (replace) await db().assets.where("boardId").equals(id).delete();
    return db().boards.get(id);
  });
}

/** Applies one canvas change: elements added or changed, and removed. */
export async function applyLocalChanges(
  id: string,
  change: { upserts: SketchElement[]; deletedIds: string[] },
): Promise<void> {
  await db().transaction("rw", db().boards, async () => {
    const board = await db().boards.get(id);
    if (!board) return;
    const deleted = new Set(change.deletedIds);
    const byId = new Map(
      board.elements
        .filter((element) => !deleted.has(element.id))
        .map((element) => [element.id, element]),
    );
    for (const element of change.upserts) byId.set(element.id, element);
    await db().boards.update(id, {
      elements: [...byId.values()],
      updatedAt: Date.now(),
    });
  });
}

export async function updateLocalBoard(
  id: string,
  changes: Partial<
    Pick<LocalBoard, "name" | "roomId" | "hostedRoomId" | "elements">
  >,
): Promise<void> {
  await db().boards.update(id, { ...changes, updatedAt: Date.now() });
}

export async function deleteLocalBoard(id: string): Promise<void> {
  await db().transaction("rw", db().boards, db().assets, async () => {
    await db().boards.delete(id);
    await db().assets.where("boardId").equals(id).delete();
  });
}

export async function saveLocalAsset(asset: LocalAsset): Promise<void> {
  await db().assets.put(asset);
}

export async function getLocalAsset(
  id: string,
): Promise<LocalAsset | undefined> {
  return db().assets.get(id);
}

export async function listBoardAssets(boardId: string): Promise<LocalAsset[]> {
  return db().assets.where("boardId").equals(boardId).toArray();
}
