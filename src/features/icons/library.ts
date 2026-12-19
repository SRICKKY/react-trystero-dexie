import type { IconEntry, IconPackId } from "./types";

let indexPromise: Promise<IconEntry[]> | null = null;
const packPromises = new Map<IconPackId, Promise<Record<string, string>>>();

/** Names, packs and search words of every icon, without their SVGs. */
export function loadIconIndex(): Promise<IconEntry[]> {
  indexPromise ??= import(
    /* webpackChunkName: "icon-index" */ "./generated/index.json"
  )
    .then((module) => (module.default ?? module) as IconEntry[])
    .catch((error) => {
      indexPromise = null;
      throw error;
    });
  return indexPromise;
}

/** The sanitised SVGs of one pack, fetched the first time they are needed. */
export function loadIconPack(pack: IconPackId): Promise<Record<string, string>> {
  let promise = packPromises.get(pack);
  if (!promise) {
    const base = import.meta.env.BASE_URL.replace(/\/$/, "");
    promise = fetch(`${base}/icons/${pack}.json`)
      .then((response) => {
        if (!response.ok) throw new Error("Could not load the icon library.");
        return response.json() as Promise<Record<string, string>>;
      })
      .catch((error) => {
        packPromises.delete(pack);
        throw error;
      });
    packPromises.set(pack, promise);
  }
  return promise;
}

export async function loadIconSvg(entry: Pick<IconEntry, "id" | "pack">): Promise<string> {
  const svgs = await loadIconPack(entry.pack);
  const svg = svgs[entry.id];
  if (!svg) throw new Error("That icon is no longer in the library.");
  return svg;
}

/** For tests. */
export function resetIconLibrary(): void {
  indexPromise = null;
  packPromises.clear();
}
