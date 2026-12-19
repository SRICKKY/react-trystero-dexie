import { listBoardAssets } from "./localBoards";

/**
 * In-memory URLs for the board's image files, so the canvas can draw them.
 * The files themselves stay in IndexedDB; a URL lasts until the page
 * closes.
 */
const urls = new Map<string, string>();

export function assetUrl(assetId: string): string | null {
  return urls.get(assetId) ?? null;
}

/** Makes (once) and returns the URL for an image file. */
export function rememberAsset(assetId: string, blob: Blob): string {
  let url = urls.get(assetId);
  if (!url) {
    url = URL.createObjectURL(blob);
    urls.set(assetId, url);
  }
  return url;
}

/** Makes URLs for every image already saved with a board. */
export async function loadBoardAssetUrls(boardId: string): Promise<void> {
  for (const asset of await listBoardAssets(boardId)) {
    rememberAsset(asset.id, asset.blob);
  }
}
