import { create } from "zustand";

export type LinkEditorTab = "web" | "element";

/** UI state for element links, shared by the canvas, menus and shortcuts. */
interface LinkState {
  /** The element whose link is being edited, and which tab is open. */
  editor: { elementId: string; tab: LinkEditorTab } | null;
  /** The element whose link badge was clicked; Delete then removes the link. */
  activeBadgeId: string | null;
  /** "Pick on canvas": the next element clicked becomes this one's link. */
  picking: { sourceId: string } | null;
  /** The element just jumped to, pulsed briefly; `nonce` restarts it. */
  highlight: { elementId: string; nonce: number } | null;
  openEditor: (elementId: string, tab?: LinkEditorTab) => void;
  closeEditor: () => void;
  setActiveBadge: (elementId: string | null) => void;
  startPicking: (sourceId: string) => void;
  stopPicking: () => void;
  flash: (elementId: string) => void;
  reset: () => void;
}

export const useLinkStore = create<LinkState>((set) => ({
  editor: null,
  activeBadgeId: null,
  picking: null,
  highlight: null,
  openEditor: (elementId, tab = "web") =>
    set({ editor: { elementId, tab }, picking: null, activeBadgeId: null }),
  closeEditor: () => set({ editor: null }),
  setActiveBadge: (activeBadgeId) => set({ activeBadgeId }),
  startPicking: (sourceId) => set({ picking: { sourceId }, editor: null }),
  stopPicking: () => set({ picking: null }),
  flash: (elementId) =>
    set((state) => ({
      highlight: { elementId, nonce: (state.highlight?.nonce ?? 0) + 1 },
    })),
  reset: () =>
    set({ editor: null, activeBadgeId: null, picking: null, highlight: null }),
}));
