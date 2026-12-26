import { useEffect, useState } from "react";
import {
  addLibraryItem,
  removeLibraryItem,
  renameLibraryItem,
  subscribeLibrary,
  type LibraryItem,
  type NewLibraryItem,
} from "./libraryStore";

export type DrawingLibrary = {
  items: LibraryItem[];
  loading: boolean;
  error: string | null;
  add: (item: NewLibraryItem) => Promise<LibraryItem>;
  rename: (id: string, name: string) => Promise<void>;
  remove: (id: string) => Promise<void>;
};

/**
 * This browser's drawing library, kept up to date when it changes here or
 * in another tab. It loads the first time `active` is true, so the board
 * doesn't read it until the Library tab or the right-click item is used.
 */
export function useDrawingLibrary({
  active,
}: {
  active: boolean;
}): DrawingLibrary {
  const [items, setItems] = useState<LibraryItem[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [started, setStarted] = useState(active);
  if (active && !started) setStarted(true);

  useEffect(() => {
    if (!started) return;
    return subscribeLibrary(
      (next) => {
        setItems(next);
        setLoaded(true);
        setError(null);
      },
      () => {
        setLoaded(true);
        setError("Couldn't open your library in this browser.");
      },
    );
  }, [started]);

  return {
    items,
    loading: started && !loaded,
    error,
    add: addLibraryItem,
    rename: renameLibraryItem,
    remove: removeLibraryItem,
  };
}
