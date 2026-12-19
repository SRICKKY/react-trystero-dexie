/**
 * "ResizeObserver loop completed with undelivered notifications" is a
 * browser warning, not a crash: an observer callback changed a size and
 * the browser deferred the follow-up notification to the next frame.
 * goey-toast triggers it whenever a toast re-measures itself, and the
 * dev server's error overlay treats it as an uncaught runtime error.
 *
 * Window capture listeners run before the overlay's bubbling listener, so
 * stopping this one message here keeps the overlay (and any error
 * reporting) for real errors.
 */
const RESIZE_OBSERVER_LOOP =
  /^ResizeObserver loop (completed with undelivered notifications|limit exceeded)/;

export function isResizeObserverLoopError(message: unknown): boolean {
  return typeof message === "string" && RESIZE_OBSERVER_LOOP.test(message);
}

if (typeof window !== "undefined") {
  window.addEventListener(
    "error",
    (event) => {
      if (isResizeObserverLoopError(event.message)) {
        event.stopImmediatePropagation();
        event.preventDefault();
      }
    },
    true,
  );
}
