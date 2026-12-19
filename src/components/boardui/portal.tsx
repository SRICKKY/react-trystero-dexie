import { createContext, useContext, useState, type ReactNode } from "react";

/**
 * SketchFlow addition: where BoardUI menus (Select, Dropdown) render.
 *
 * BoardUI's styles are scoped to `.landing`, `.dash`, `.account-page` and
 * `.bui-scope`, so a menu portalled to a bare `document.body` would be
 * unstyled. By default menus render into one shared `.bui-scope` element on
 * the body. A modal dialog has to keep its menus inside itself (Radix
 * dialogs block pointer events and steal focus from anything outside), and
 * the editor's dark canvas needs BoardUI's `.dark` tokens, so both wrap
 * their content in a `BoardUiLayer`, and menus opened inside it render
 * there instead.
 */
const BoardUiPortalContext = createContext<{
  layer: Element | null;
  dark: boolean;
}>({ layer: null, dark: false });

let sharedRoot: HTMLElement | null = null;

function sharedPortalRoot(): Element | undefined {
  if (typeof document === "undefined") return undefined;
  if (!sharedRoot || !sharedRoot.isConnected) {
    sharedRoot = document.createElement("div");
    sharedRoot.className = "bui-scope bui";
    sharedRoot.dataset.boarduiPortal = "";
    document.body.appendChild(sharedRoot);
  }
  return sharedRoot;
}

/** The element BoardUI menus opened here should render into. */
export function useBoardUiPortal(): Element | undefined {
  return useContext(BoardUiPortalContext).layer ?? sharedPortalRoot();
}

/** Whether the enclosing BoardUiLayer is dark. */
export function useBoardUiDark(): boolean {
  return useContext(BoardUiPortalContext).dark;
}

/**
 * Menus opened inside `children` render into a layer placed here. The layer
 * is a zero-size fixed box, so it never blocks clicks and the menus in it
 * escape the scrolling of the dialog or panel around them. `dark` defaults
 * to the enclosing layer's, so a dialog inside the dark editor stays dark.
 */
export function BoardUiLayer({
  dark: darkProp,
  children,
}: {
  dark?: boolean;
  children: ReactNode;
}) {
  const parent = useContext(BoardUiPortalContext);
  const dark = darkProp ?? parent.dark;
  const [layer, setLayer] = useState<HTMLDivElement | null>(null);
  return (
    <BoardUiPortalContext.Provider value={{ layer, dark }}>
      {children}
      <div
        className="bui-scope"
        data-boardui-layer=""
        style={{
          position: "fixed",
          top: 0,
          left: 0,
          width: 0,
          height: 0,
          zIndex: 1000,
        }}
      >
        <div ref={setLayer} className={dark ? "bui dark" : "bui"} />
      </div>
    </BoardUiPortalContext.Provider>
  );
}
