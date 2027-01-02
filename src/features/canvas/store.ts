import { DEFAULT_STYLE, type DrawStyle } from "../../types/element";
import {
  COLOR_PALETTE,
  DARK_CANVAS_BACKGROUNDS,
} from "../../constants/colors";
import type { SaveStatus, Tool } from "../../types/canvas";
import { create } from "zustand";
import {
  isValidQuickCreateKeyCode,
  readQuickCreatePreferences,
  writeQuickCreatePreferences,
} from "./quickCreate/preferences";
import type { QuickCreateDirection } from "./quickCreate/layout";
import type { QuickCreatePreferences } from "./quickCreate/preferences";

const initialQuickCreatePreferences = readQuickCreatePreferences();
const AUTO_ADJUST_VIEW_STORAGE_KEY = "sketchflow-auto-adjust-view";
const CANVAS_THEME_STORAGE_KEY = "sketchflow-canvas-theme";
const MINIMAP_COLLAPSED_STORAGE_KEY = "sketchflow-minimap-collapsed";
const LEGACY_THEME_STORAGE_KEY = "sketchflow-theme";

export type CanvasTheme = "light" | "dark" | "system";
export type ResolvedCanvasTheme = Exclude<CanvasTheme, "system">;

function isCanvasTheme(theme: string | null): theme is CanvasTheme {
  return theme === "light" || theme === "dark" || theme === "system";
}

function readCanvasTheme(): CanvasTheme {
  if (typeof window === "undefined") return "light";
  try {
    const stored = window.localStorage.getItem(CANVAS_THEME_STORAGE_KEY);
    if (isCanvasTheme(stored)) return stored;
    const legacy = window.localStorage.getItem(LEGACY_THEME_STORAGE_KEY);
    return isCanvasTheme(legacy) ? legacy : "light";
  } catch (error) {
    console.warn("Canvas theme preference could not be loaded.", error);
    return "light";
  }
}

function readAutoAdjustView(): boolean {
  if (typeof window === "undefined") return true;
  try {
    const stored = window.localStorage.getItem(AUTO_ADJUST_VIEW_STORAGE_KEY);
    return stored === null ? true : stored !== "false";
  } catch (error) {
    console.warn("Auto-adjust view preference could not be loaded.", error);
    return true;
  }
}

/** Collapsed to its corner button unless the person chose to open it. */
export function readMinimapCollapsed(): boolean {
  if (typeof window === "undefined") return true;
  try {
    return (
      window.localStorage.getItem(MINIMAP_COLLAPSED_STORAGE_KEY) !== "false"
    );
  } catch {
    return true;
  }
}

/** On/off canvas settings from the right-click menu, kept per device. */
export type CanvasPreference =
  | "gridEnabled"
  | "snapToObjects"
  | "arrowBinding"
  | "snapToMidpoints"
  | "propertiesVisible"
  | "shapePropertiesVisible";

const CANVAS_PREFERENCE_DEFAULTS: Record<CanvasPreference, boolean> = {
  gridEnabled: false,
  snapToObjects: false,
  arrowBinding: true,
  snapToMidpoints: true,
  propertiesVisible: true,
  shapePropertiesVisible: false,
};

const canvasPreferenceKey = (name: CanvasPreference) =>
  `sketchflow-canvas-${name}`;

export function readCanvasPreference(name: CanvasPreference): boolean {
  const fallback = CANVAS_PREFERENCE_DEFAULTS[name];
  if (typeof window === "undefined") return fallback;
  try {
    const stored = window.localStorage.getItem(canvasPreferenceKey(name));
    return stored === null ? fallback : stored === "true";
  } catch {
    return fallback;
  }
}

interface UIState {
  tool: Tool;
  toolLocked: boolean;
  /** Only a pen draws; one finger pans. Turns on when a pen is first used. */
  penMode: boolean;
  style: DrawStyle;
  zoom: number;
  saveStatus: SaveStatus;
  canUndo: boolean;
  canRedo: boolean;
  canvasBackground: string;
  canvasTheme: CanvasTheme;
  quickCreateEnabled: boolean;
  quickCreateKeys: QuickCreatePreferences["keys"];
  autoAdjustView: boolean;
  /** Whether the icon library panel is open. */
  iconLibraryOpen: boolean;
  setIconLibraryOpen: (open: boolean) => void;
  /** Whether the minimap is folded down to a button. Kept per device. */
  minimapCollapsed: boolean;
  setMinimapCollapsed: (collapsed: boolean) => void;
  /** Background grid; when on, moving and drawing snap to it. */
  gridEnabled: boolean;
  /** Align moved shapes with other shapes' edges and centres. */
  snapToObjects: boolean;
  /** New arrows attach to the shapes they start or end on. */
  arrowBinding: boolean;
  /** Arrow ends prefer the middle of a shape's side. */
  snapToMidpoints: boolean;
  /** The shape and canvas style panel. */
  propertiesVisible: boolean;
  /** The canvas size and the selected shape's position, size and angles. */
  shapePropertiesVisible: boolean;
  setCanvasPreference: (name: CanvasPreference, value: boolean) => void;
  /** Hides everything but the toolbar. For this visit only. */
  zenMode: boolean;
  setZenMode: (zenMode: boolean) => void;
  /** Lets an editor browse without changing anything. For this visit only. */
  viewMode: boolean;
  setViewMode: (viewMode: boolean) => void;
  setTool: (tool: Tool) => void;
  toggleToolLocked: () => void;
  setPenMode: (penMode: boolean) => void;
  setStyle: (partial: Partial<DrawStyle>) => void;
  setZoom: (zoom: number) => void;
  setSaveStatus: (status: SaveStatus) => void;
  setHistory: (canUndo: boolean, canRedo: boolean) => void;
  setCanvasBackground: (color: string) => void;
  setCanvasTheme: (theme: CanvasTheme) => void;
  setQuickCreateEnabled: (enabled: boolean) => void;
  setQuickCreateKey: (direction: QuickCreateDirection, code: string) => void;
  setAutoAdjustView: (enabled: boolean) => void;
}

/** Light papers in the canvas menu: Open Color's lightest tints. */
export const PAPER_COLORS = COLOR_PALETTE.canvasBackground.quickPicks;

/** Dark papers, paired with PAPER_COLORS by position. */
export const PAPER_COLORS_DARK = DARK_CANVAS_BACKGROUNDS;

export const useUIStore = create<UIState>((set) => ({
  tool: "select",
  toolLocked: false,
  penMode: false,
  style: { ...DEFAULT_STYLE },
  zoom: 1,
  saveStatus: "saved",
  canUndo: false,
  canRedo: false,
  canvasBackground: "#ffffff",
  canvasTheme: readCanvasTheme(),
  quickCreateEnabled: initialQuickCreatePreferences.enabled,
  quickCreateKeys: initialQuickCreatePreferences.keys,
  autoAdjustView: readAutoAdjustView(),
  iconLibraryOpen: false,
  setIconLibraryOpen: (iconLibraryOpen) => set({ iconLibraryOpen }),
  minimapCollapsed: readMinimapCollapsed(),
  setMinimapCollapsed: (minimapCollapsed) => {
    try {
      window.localStorage.setItem(
        MINIMAP_COLLAPSED_STORAGE_KEY,
        String(minimapCollapsed),
      );
    } catch {
      // The choice still applies for this visit.
    }
    set({ minimapCollapsed });
  },
  gridEnabled: readCanvasPreference("gridEnabled"),
  snapToObjects: readCanvasPreference("snapToObjects"),
  arrowBinding: readCanvasPreference("arrowBinding"),
  snapToMidpoints: readCanvasPreference("snapToMidpoints"),
  propertiesVisible: readCanvasPreference("propertiesVisible"),
  shapePropertiesVisible: readCanvasPreference("shapePropertiesVisible"),
  setCanvasPreference: (name, value) => {
    try {
      window.localStorage.setItem(canvasPreferenceKey(name), String(value));
    } catch {
      // The choice still applies for this visit.
    }
    set({ [name]: value } as Pick<UIState, CanvasPreference>);
  },
  zenMode: false,
  setZenMode: (zenMode) => set({ zenMode }),
  viewMode: false,
  setViewMode: (viewMode) => set({ viewMode }),
  setTool: (tool) => set({ tool }),
  toggleToolLocked: () => set((state) => ({ toolLocked: !state.toolLocked })),
  setPenMode: (penMode) => set({ penMode }),
  setStyle: (partial) =>
    set((state) => ({ style: { ...state.style, ...partial } })),
  setZoom: (zoom) => set({ zoom }),
  setSaveStatus: (saveStatus) => set({ saveStatus }),
  setHistory: (canUndo, canRedo) => set({ canUndo, canRedo }),
  setCanvasBackground: (canvasBackground) => set({ canvasBackground }),
  setCanvasTheme: (canvasTheme) => {
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(CANVAS_THEME_STORAGE_KEY, canvasTheme);
      } catch (error) {
        console.warn("Canvas theme preference could not be saved.", error);
      }
    }
    set({ canvasTheme });
  },
  setQuickCreateEnabled: (enabled) =>
    set((state) => {
      writeQuickCreatePreferences({ enabled, keys: state.quickCreateKeys });
      return { quickCreateEnabled: enabled };
    }),
  setQuickCreateKey: (direction, code) =>
    set((state) => {
      if (!isValidQuickCreateKeyCode(code)) {
        console.warn("Ignored an unsupported quick-create shortcut.", code);
        return state;
      }
      const keys = { ...state.quickCreateKeys };
      const previousDirection = (
        Object.keys(keys) as QuickCreateDirection[]
      ).find((keyDirection) => keys[keyDirection] === code);
      if (previousDirection && previousDirection !== direction) {
        keys[previousDirection] = keys[direction];
      }
      keys[direction] = code;
      writeQuickCreatePreferences({
        enabled: state.quickCreateEnabled,
        keys,
      });
      return { quickCreateKeys: keys };
    }),
  setAutoAdjustView: (autoAdjustView) => {
    try {
      window.localStorage.setItem(
        AUTO_ADJUST_VIEW_STORAGE_KEY,
        String(autoAdjustView),
      );
    } catch (error) {
      console.warn("Auto-adjust view preference could not be saved.", error);
    }
    set({ autoAdjustView });
  },
}));
