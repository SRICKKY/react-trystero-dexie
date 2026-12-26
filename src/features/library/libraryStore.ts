import Dexie, { liveQuery, type Table } from "dexie";
import type { SketchElement } from "../../types/element";
import { createElementId } from "../../lib/utils/id";

/**
 * The drawing library: shapes saved from the board to reuse later. It lives
 * only in this browser (IndexedDB through Dexie), in its own database, so
 * resetting or replacing the board leaves it alone.
 *
 * Limits match SketchFlow's library so items can be moved there later.
 */
export type LibraryItem = {
  id: string;
  name: string;
  elements: SketchElement[];
  createdAt: number;
};

export type NewLibraryItem = Pick<LibraryItem, "name" | "elements">;

export const LIBRARY_MAX_ITEMS = 200;
export const LIBRARY_MAX_ELEMENTS = 500;
export const LIBRARY_MAX_NAME = 80;

export class LibraryStorageError extends Error {}

class LibraryDatabase extends Dexie {
  items!: Table<LibraryItem, string>;

  constructor() {
    super("sketchflow-library");
    this.version(1).stores({ items: "id, createdAt" });
  }
}

let database: LibraryDatabase | null = null;

function db(): LibraryDatabase {
  database ??= new LibraryDatabase();
  return database;
}

const fullError = () =>
  new LibraryStorageError(
    `Your library already holds ${LIBRARY_MAX_ITEMS} items. Delete one to add another.`,
  );

function storageError(error: unknown): Error {
  if (error instanceof LibraryStorageError) return error;
  if (
    error instanceof Dexie.QuotaExceededError ||
    (error instanceof Error && error.name === "QuotaExceededError")
  ) {
    return new LibraryStorageError(
      "This browser has no room left for your library. Delete some items and try again.",
    );
  }
  return new LibraryStorageError("Couldn't save your library. Try again.");
}

/** Newest first. */
export async function listLibraryItems(): Promise<LibraryItem[]> {
  return db().items.orderBy("createdAt").reverse().toArray();
}

export async function addLibraryItem(item: NewLibraryItem): Promise<LibraryItem> {
  const saved: LibraryItem = {
    id: createElementId(),
    name: item.name.trim().slice(0, LIBRARY_MAX_NAME) || "Shape",
    elements: item.elements,
    createdAt: Date.now(),
  };
  try {
    // One transaction, so two tabs adding at once can't pass the limit.
    await db().transaction("rw", db().items, async () => {
      if ((await db().items.count()) >= LIBRARY_MAX_ITEMS) throw fullError();
      await db().items.add(saved);
    });
  } catch (error) {
    throw storageError(error);
  }
  return saved;
}

export async function renameLibraryItem(id: string, name: string): Promise<void> {
  const trimmed = name.trim().slice(0, LIBRARY_MAX_NAME);
  if (!trimmed) return;
  try {
    await db().items.update(id, { name: trimmed });
  } catch (error) {
    throw storageError(error);
  }
}

export async function removeLibraryItem(id: string): Promise<void> {
  await db().items.delete(id);
}

/** Calls `listener` with the items now and whenever they change, in any tab. */
export function subscribeLibrary(
  listener: (items: LibraryItem[]) => void,
  onError: (error: unknown) => void,
): () => void {
  const subscription = liveQuery(listLibraryItems).subscribe({
    next: listener,
    error: onError,
  });
  return () => subscription.unsubscribe();
}
