import { useLayoutEffect, useRef } from "react";
import type { CanvasEngine } from "../../features/canvas/engine/CanvasEngine";
import { FONT_STACK } from "../../features/canvas/renderers/style";
import { NOTE_DATE_RESERVE, NOTE_PADDING } from "../../types/element";

export function TextOverlay({ engine }: { engine: CanvasEngine | null }) {
  const session = engine?.textEdit ?? null;
  const elementId = session?.elementId;
  const ref = useRef<HTMLTextAreaElement>(null);
  const fittedZoom = useRef<number | null>(null);
  const isNote = session?.kind === "note";
  const selectAll = Boolean(session?.selectAll);
  const initialText = session?.initialText;

  useLayoutEffect(() => {
    if (!elementId || !engine) return;
    const node = ref.current;
    if (!node) return;
    engine.registerTextEditor(node);
    // Opened with extra text (an entity's new "- " row): count it as typed.
    if (initialText !== undefined) engine.updateTextDraft(node.value);
    let selectedAll = false;
    const focus = () => {
      node.focus({ preventScroll: true });
      if (selectAll) {
        // Select once, so a later focus pass doesn't undo what was typed.
        if (!selectedAll) node.select();
        selectedAll = true;
        return;
      }
      const caret = node.value.length;
      try {
        node.setSelectionRange(caret, caret);
      } catch {
        /* some browsers throw if the node is not focused yet */
      }
    };
    focus();
    const editing = engine.textEdit?.element;
    const bound =
      !isNote && editing?.type === "text" && Boolean(editing.containerId);
    const fixed =
      !isNote &&
      editing?.type === "text" &&
      !bound &&
      editing.autoResize === false;
    if (!isNote && !bound && !fixed) fitTextarea(node);
    const frame = requestAnimationFrame(focus);
    const timeout = window.setTimeout(focus, 0);
    // The editor sits on top of the canvas, so the wheel lands here, not on
    // the canvas: hand it to the board so it scrolls and zooms as usual.
    // A native listener, because React's onWheel can't preventDefault.
    const onWheel = (event: WheelEvent) => {
      // A note with more text than fits scrolls its own text first.
      const zooming = event.ctrlKey || event.metaKey;
      if (isNote && !zooming && canScrollText(node, event.deltaY)) return;
      engine.handleWheel(event);
    };
    node.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timeout);
      node.removeEventListener("wheel", onWheel);
      engine.registerTextEditor(null);
    };
    // initialText and selectAll belong to the session that elementId starts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine, elementId, isNote]);

  // After every redraw, a fixed-width box (an entity's fields) must still
  // fit its text: the board and the browser can wrap a long unbroken word
  // differently, and a short box would scroll the text out of view.
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node || !session || session.kind === "note") return;
    const el = session.element;
    if (el.type === "text" && !el.containerId && el.autoResize === false) {
      growFixedTextarea(node);
    } else if (
      el.type === "text" &&
      !el.containerId &&
      fittedZoom.current !== session.zoom
    ) {
      // Free text is sized in screen pixels as it is typed; zooming while
      // typing changes its font size, so size the box again.
      fitTextarea(node);
    }
    fittedZoom.current = session.zoom;
  });

  if (!session || !engine) return null;
  const el = session.element;
  const fontSize = el.fontSize * session.zoom;
  const fontFamily = FONT_STACK[el.fontFamily] ?? FONT_STACK.sans;
  const font = `${el.fontStyle === "italic" ? "italic " : ""}${el.fontWeight === "bold" ? 700 : 400} ${fontSize}px ${fontFamily}`;
  const noteWidth = Math.max(24, (el.width - NOTE_PADDING * 2) * session.zoom);
  const noteHeight = Math.max(
    fontSize * 1.35,
    (el.height - NOTE_PADDING - NOTE_DATE_RESERVE) * session.zoom,
  );
  const bound = !isNote && el.type === "text" && Boolean(el.containerId);
  const fixed =
    !isNote && el.type === "text" && !bound && el.autoResize === false;
  const textOffset =
    !isNote && el.type === "text" && !bound ? Math.max(0, el.textOffsetY ?? 0) : 0;
  const boxWidth = Math.max(24, el.width * session.zoom);
  const boxHeight = Math.max(
    fontSize * 1.3,
    (el.height - textOffset) * session.zoom,
  );

  return (
    <textarea
      key={session.elementId}
      ref={ref}
      data-sketchflow-text-editor=""
      defaultValue={session.initialText ?? el.text}
      autoFocus
      spellCheck={false}
      className="pointer-events-auto absolute z-30 appearance-none resize-none border-0 bg-transparent p-0 shadow-none outline-none ring-0 focus:border-0 focus:outline-none focus:ring-0"
      style={{
        left: session.screen.x,
        top: session.screen.y,
        font,
        color: isNote ? "#1c1917" : engine.inkFor(el.strokeColor),
        caretColor: isNote ? "#1c1917" : engine.inkFor(el.strokeColor),
        lineHeight: isNote ? 1.35 : 1.3,
        width: isNote ? noteWidth : bound || fixed ? boxWidth : undefined,
        height: isNote ? noteHeight : bound || fixed ? boxHeight : undefined,
        minWidth:
          isNote || bound || fixed
            ? undefined
            : `${Math.max(fontSize * 2, 24)}px`,
        minHeight:
          isNote || bound || fixed ? undefined : `${fontSize * 1.3}px`,
        textAlign: el.type === "text" ? el.textAlign : undefined,
        whiteSpace: "pre-wrap",
        overflow: isNote ? "auto" : "hidden",
        transformOrigin: "top left",
        // The global :focus-visible ring (index.css) outranks Tailwind's
        // outline-none, and would frame the text while the user types.
        outline: "none",
      }}
      onPointerDown={(e) => e.stopPropagation()}
      onFocus={() => engine.markTextEditFocused()}
      onInput={(e) => {
        engine.updateTextDraft(e.currentTarget.value);
        if (!isNote && !bound && !fixed) fitTextarea(e.currentTarget);
        if (fixed) growFixedTextarea(e.currentTarget);
        revealCaret(engine, e.currentTarget);
      }}
      onKeyUp={(e) => {
        if (CARET_KEYS.has(e.key)) revealCaret(engine, e.currentTarget);
      }}
      onBlur={(e) => {
        const value = e.currentTarget.value;
        const editedId = session.elementId;
        requestAnimationFrame(() => {
          if (ref.current && document.activeElement === ref.current) return;
          // Enter in an entity title already moved on to its fields.
          if (engine.textEdit?.elementId !== editedId) return;
          engine.commitTextEdit(value);
        });
      }}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.nativeEvent.isComposing) return;
        const plainEnter =
          e.key === "Enter" && !e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey;
        if (plainEnter && session.entityRole === "title") {
          // Name the entity, then carry on with its fields.
          e.preventDefault();
          engine.advanceEntityEdit(e.currentTarget.value);
          return;
        }
        if (plainEnter && session.entityRole === "fields") {
          e.preventDefault();
          nextEntityField(engine, e.currentTarget);
          return;
        }
        if (e.key === "Escape") {
          e.preventDefault();
          engine.commitTextEdit(e.currentTarget.value);
          return;
        }
        if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
          e.preventDefault();
          engine.commitTextEdit(e.currentTarget.value);
        }
      }}
    />
  );
}

/**
 * Enter in an entity's field list starts the next "- " row. Enter on an
 * empty row finishes the list, like leaving a bulleted list in a document.
 */
function nextEntityField(engine: CanvasEngine, node: HTMLTextAreaElement): void {
  const value = node.value;
  const caret = node.selectionStart ?? value.length;
  const lineStart = value.lastIndexOf("\n", caret - 1) + 1;
  const nextBreak = value.indexOf("\n", caret);
  const lineEnd = nextBreak === -1 ? value.length : nextBreak;
  const line = value.slice(lineStart, lineEnd);
  if (/^-\s*$/.test(line)) {
    const without =
      value.slice(0, Math.max(0, lineStart - 1)) + value.slice(lineEnd);
    engine.commitTextEdit(without);
    return;
  }
  node.setRangeText("\n- ", caret, node.selectionEnd ?? caret, "end");
  engine.updateTextDraft(node.value);
  growFixedTextarea(node);
  revealCaret(engine, node);
}

/**
 * A fixed-width box keeps its width but must never scroll its text out of
 * view: grow it to fit right away, before the board redraws it.
 */
function growFixedTextarea(node: HTMLTextAreaElement): void {
  if (node.scrollHeight > node.clientHeight) {
    node.style.height = `${node.scrollHeight}px`;
  }
  node.scrollTop = 0;
}

/** Whether the editor's own text can still scroll in the wheel's direction. */
function canScrollText(node: HTMLTextAreaElement, deltaY: number): boolean {
  if (deltaY < 0) return node.scrollTop > 0;
  if (deltaY > 0) {
    return node.scrollTop + node.clientHeight < node.scrollHeight - 1;
  }
  return false;
}

/** Keys that move the caret without typing. */
const CARET_KEYS = new Set([
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "Home",
  "End",
  "PageUp",
  "PageDown",
]);

/**
 * Where the caret sits, in the canvas's pixels: the editor's position plus
 * the caret's line and its distance along that line. Bound text and notes
 * wrap inside their box, so their caret is kept within the box's edges.
 */
function caretPoint(node: HTMLTextAreaElement): { x: number; y: number; height: number } {
  const style = window.getComputedStyle(node);
  const lineHeight =
    Number.parseFloat(style.lineHeight) || Number.parseFloat(style.fontSize) * 1.3;
  const left = node.offsetLeft;
  const top = node.offsetTop - node.scrollTop;
  const before = node.value.slice(0, node.selectionEnd ?? node.value.length);
  const lines = before.split("\n");
  const lineIndex = lines.length - 1;
  const ctx = document.createElement("canvas").getContext("2d");
  if (!ctx) {
    return { x: left + node.offsetWidth, y: top + lineIndex * lineHeight, height: lineHeight };
  }
  ctx.font = style.font;
  const prefix = ctx.measureText(lines[lineIndex]).width;
  const fullLine = node.value.split("\n")[lineIndex] ?? "";
  const lineWidth = ctx.measureText(fullLine).width;
  const box = node.clientWidth;
  let start = 0;
  if (style.textAlign === "center") start = (box - lineWidth) / 2;
  else if (style.textAlign === "right" || style.textAlign === "end") start = box - lineWidth;
  // Wrapped text can't run past its box, so clamp to it.
  const x = left + Math.min(box, Math.max(0, start + prefix));
  return { x, y: top + lineIndex * lineHeight, height: lineHeight };
}

function revealCaret(engine: CanvasEngine, node: HTMLTextAreaElement): void {
  engine.revealTextCaret(caretPoint(node));
}

function fitTextarea(node: HTMLTextAreaElement): void {
  const style = window.getComputedStyle(node);
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  const lines = node.value.length ? node.value.split("\n") : [""];
  const lineHeight = Number.parseFloat(style.lineHeight) || Number.parseFloat(style.fontSize) * 1.3;
  let width = 0;
  if (ctx) {
    ctx.font = style.font;
    for (const line of lines) {
      width = Math.max(width, ctx.measureText(line.length ? line : " ").width);
    }
  } else {
    width = node.scrollWidth;
  }
  node.style.width = `${Math.ceil(width + 12)}px`;
  node.style.height = `${Math.ceil(Math.max(lineHeight, lines.length * lineHeight))}px`;
}
