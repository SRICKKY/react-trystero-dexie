import { cx } from "./boardui/cx";

/**
 * The editor's compact menu look, shared by the canvas right-click menu and
 * every ActionMenu (main menu, toolbar "more tools", frame and comment
 * menus), sized like Excalidraw's: 28px rows of 13px regular text, 10px
 * between icon and label, 6px corners and a slightly smaller shortcut.
 */
// Important: index.css gives every button `font: inherit; font-size: 14px`
// outside a layer, which beats plain utilities on ActionMenu's button rows.
// The 20px line height keeps descenders (g, j, p, q, y) inside the label,
// which truncates and so clips anything below its line box.
export const MENU_ROW = cx(
  "h-7 shrink-0 gap-2.5 rounded-md px-2 py-0 !text-[13px] !leading-5 !font-normal",
  "[&_kbd]:text-[12px] [&_kbd]:leading-none",
);

/** The panel around the rows: 8px corners, 4px inside. */
export const MENU_PANEL = "rounded-lg p-1";

/** Space above and below a divider. */
export const MENU_SEPARATOR = "my-1";
