import "./ignoreResizeObserverLoopError";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
// Open Color's --oc-* variables, used by the editor's colour tokens.
import "open-color/open-color.css";
import "./index.css";
import "./app.css";
import "goey-toast/styles.css";
import { App } from "./App";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
