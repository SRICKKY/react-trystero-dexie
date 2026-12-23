import { useEffect } from "react";
import { gooeyToast as toast } from "goey-toast";
import type { CanvasEngine } from "../canvas/engine/CanvasEngine";
import { useLinkStore } from "./linkStore";
import {
  elementIdFromHash,
  elementLink,
  parseLink,
  shareableElementUrl,
} from "./linkUtils";

/**
 * Jump to an element on this board: centre it, pulse it, and (when `push`)
 * add `#element=<id>` to the address so Back returns to where you were.
 */
export function navigateToElement(
  engine: CanvasEngine,
  elementId: string,
  options: { push?: boolean } = {},
): boolean {
  if (!engine.getElement(elementId)) {
    toast.error("That element isn't on this board any more.");
    return false;
  }
  engine.focusElement(elementId);
  useLinkStore.getState().flash(elementId);
  const hash = elementLink(encodeURIComponent(elementId));
  if (options.push && window.location.hash !== hash) {
    // Keep the router's state so its own Back/Forward bookkeeping holds.
    window.history.pushState(window.history.state, "", hash);
  }
  return true;
}

/** Open a link: web addresses in a new tab, element links on the board. */
export function followLink(engine: CanvasEngine, link: string): void {
  const parsed = parseLink(link);
  if (!parsed) {
    toast.error("This link can't be opened.");
    return;
  }
  if (parsed.kind === "web") {
    window.open(parsed.url, "_blank", "noopener,noreferrer");
    return;
  }
  navigateToElement(engine, parsed.elementId, { push: true });
}

/** Copy the shareable address of an element to the clipboard. */
export async function copyElementAddress(elementId: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(shareableElementUrl(elementId));
    toast.success("Link to object copied");
  } catch {
    toast.error(
      "Couldn't copy the link. Check your browser's clipboard permission.",
    );
  }
}

/** How long to wait for a linked element to arrive (sync, local storage). */
const WAIT_FOR_ELEMENT_MS = 15_000;

/**
 * Follow `#element=<id>` in the address: once the board has loaded (waiting
 * for the element to arrive if needed), and whenever the hash changes,
 * including Back and Forward.
 */
export function useElementLinkHash(engine: CanvasEngine | null): void {
  useEffect(() => {
    if (!engine) return;
    let stopWaiting: (() => void) | null = null;
    let frame = 0;

    const go = () => {
      stopWaiting?.();
      stopWaiting = null;
      const id = elementIdFromHash(window.location.hash);
      if (!id) return;
      if (engine.getElement(id)) {
        navigateToElement(engine, id);
        return;
      }
      // Not loaded yet: wait for it rather than calling the link broken.
      const off = engine.on("change", () => {
        if (!engine.getElement(id)) return;
        stopWaiting?.();
        stopWaiting = null;
        navigateToElement(engine, id);
      });
      const timer = window.setTimeout(() => {
        stopWaiting?.();
        stopWaiting = null;
        toast.error("That element isn't on this board any more.");
      }, WAIT_FOR_ELEMENT_MS);
      stopWaiting = () => {
        off();
        window.clearTimeout(timer);
      };
    };

    // Let the board restore its saved view first, then move to the element.
    frame = window.requestAnimationFrame(() => {
      frame = window.requestAnimationFrame(go);
    });
    window.addEventListener("hashchange", go);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("hashchange", go);
      stopWaiting?.();
      useLinkStore.getState().reset();
    };
  }, [engine]);
}
