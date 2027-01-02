import { useEffect, useRef, useState } from "react";
import { CanvasEngine } from "../../features/canvas/engine/CanvasEngine";
import { useUIStore } from "../../features/canvas/store";
import { ElementLinkOverlay } from "./ElementLinkOverlay";
import { useLinkStore } from "../../features/links/linkStore";
import { useElementLinkHash } from "../../features/links/useElementLinks";
import {
  styleFromElement,
  isEditableText,
  isLinearElement,
  type SketchElement,
} from "../../types/element";
import type { Camera } from "../../features/canvas/geometry/coordinates";
import { TextOverlay } from "./TextOverlay";
import { FrameNameOverlay } from "./FrameNameOverlay";
import { EmbedOverlay } from "./EmbedOverlay";
import { UnlockButton } from "./UnlockButton";
import {
  CanvasContextMenu,
  toastGrouped,
  toastUngrouped,
} from "./CanvasContextMenu";
import { debounce } from "../../lib/utils";
import { shortcutTool } from "../toolbar/Toolbar";
import {
  cycleArrowType,
  nextClosedShapeTool,
  nextLinearTool,
} from "../../features/canvas/engine/cycleShape";
import {
  imageFilesFromClipboard,
  imageFilesFromFileList,
} from "../../features/canvas/engine/imageImport";
import { useBoardPresence } from "../../features/collaboration/presence";
import {
  presenceColor,
  presenceInitials,
} from "../../features/collaboration/presenceColor";
import { BoardMinimap } from "./BoardMinimap";
import { loadCanvasFonts } from "../../features/canvas/fonts";
import { gooeyToast as toast } from "goey-toast";
import {
  ICON_DRAG_TYPE,
  parseIconDragData,
  placeIcon,
} from "../../features/icons/place";

const QUICK_CREATE_HINT_KEY = "sketchflow-quick-create-hint-shown";
/** Bytes of JSON a save sent while the page closes may carry. */
const KEEPALIVE_LIMIT = 56_000;

export function BoardCanvas({
  boardId,
  initialElements,
  initialCamera,
  contentStamp,
  readOnly,
  viewMode = false,
  presentationMode = false,
  sidebarDocked = false,
  showPresence = true,
  onAutosave,
  onAutosaveFailure,
  onAutosaveSuccess,
  onEngine,
  onAddToLibrary,
  onExitSnapshot,
  resetToken = 0,
  userId,
  onImageImport,
  resolveImageUrl,
}: {
  boardId: string;
  userId: string;
  initialElements: SketchElement[];
  initialCamera?: Camera;
  contentStamp?: string;
  readOnly: boolean;
  /**
   * An editor's own "View mode": the canvas takes no edits, but unlike
   * readOnly nothing about saving or draft recovery changes.
   */
  viewMode?: boolean;
  presentationMode?: boolean;
  sidebarDocked?: boolean;
  showPresence?: boolean;
  onAutosave: (
    payload: {
      upserts: SketchElement[];
      deletedIds: string[];
    },
    operationId: string,
    options: { keepalive: boolean },
  ) => Promise<unknown>;
  onAutosaveFailure?: (error: unknown, retry: () => void) => void;
  onAutosaveSuccess?: () => void;
  onEngine?: (engine: CanvasEngine | null) => void;
  /** Save the selection to the drawing library, from the context menu. */
  onAddToLibrary?: () => void;
  /** Images the user picks, pastes or drops. */
  onImageImport?: (files: File[]) => void | Promise<void>;
  /** Where an image's file loads from; null while it isn't here yet. */
  resolveImageUrl?: (assetId: string) => string | null;
  resetToken?: number;
  onExitSnapshot?: (snapshot: {
    elements: SketchElement[];
    camera: Camera;
    dirty: boolean;
  }) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const pickingRef = useRef(false);
  const engineRef = useRef<CanvasEngine | null>(null);
  const contentStampRef = useRef(contentStamp);
  const resetTokenRef = useRef(resetToken);
  resetTokenRef.current = resetToken;
  const readOnlyRef = useRef(readOnly);
  readOnlyRef.current = readOnly;
  const viewModeRef = useRef(viewMode);
  viewModeRef.current = viewMode;
  const lastReadOnlyRef = useRef(readOnly);
  const [engine, setEngine] = useState<CanvasEngine | null>(null);
  useElementLinkHash(engine);
  const [, setTick] = useState(0);
  const [quickCreateAnnouncement, setQuickCreateAnnouncement] = useState("");
  const quickCreateHintShown = useRef(false);
  const setZoom = useUIStore((s) => s.setZoom);
  const setHistory = useUIStore((s) => s.setHistory);
  const setSaveStatus = useUIStore((s) => s.setSaveStatus);
  const setTool = useUIStore((s) => s.setTool);
  const importingRef = useRef(false);
  const resolveImageUrlRef = useRef(resolveImageUrl);
  resolveImageUrlRef.current = resolveImageUrl;
  const onExitSnapshotRef = useRef(onExitSnapshot);
  onExitSnapshotRef.current = onExitSnapshot;
  const onImageImportRef = useRef(onImageImport);
  onImageImportRef.current = onImageImport;

  async function startImageImport(
    files: File[],
    currentEngine = engineRef.current,
  ): Promise<void> {
    if (!currentEngine || readOnlyRef.current || importingRef.current) return;
    if (files.length === 0 || !onImageImportRef.current) return;
    importingRef.current = true;
    try {
      await onImageImportRef.current(files);
    } finally {
      importingRef.current = false;
    }
  }

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const instance = new CanvasEngine(canvas, {
      overlayCanvas: overlayCanvasRef.current ?? undefined,
      readOnly: readOnly || viewMode,
      getStyle: () => useUIStore.getState().style,
      isToolLocked: () => useUIStore.getState().toolLocked,
      onToolChange: (tool) => useUIStore.getState().setTool(tool),
      resolveImageUrl: (assetId) => resolveImageUrlRef.current?.(assetId) ?? null,
      onImageRequest: () => {
        const input = fileRef.current;
        if (!input || pickingRef.current) return;
        pickingRef.current = true;
        input.value = "";
        input.click();
      },
      getQuickCreatePreferences: () => {
        const state = useUIStore.getState();
        return {
          enabled: state.quickCreateEnabled,
          keys: state.quickCreateKeys,
        };
      },
      getAutoAdjustView: () => useUIStore.getState().autoAdjustView,
      onQuickCreateHint: (modifier) => {
        if (quickCreateHintShown.current) return;
        quickCreateHintShown.current = true;
        try {
          if (window.localStorage.getItem(QUICK_CREATE_HINT_KEY)) return;
          window.localStorage.setItem(QUICK_CREATE_HINT_KEY, "true");
        } catch (error) {
          console.warn("Quick-create hint preference could not be saved.", error);
        }
        toast.success(
          `Release ${modifier === "meta" ? "⌘" : "Ctrl"} to create. Arrow keys add more.`,
        );
      },
      onQuickCreateAnnouncement: (message) => {
        setQuickCreateAnnouncement("");
        requestAnimationFrame(() => setQuickCreateAnnouncement(message));
      },
      onQuickCreateError: () => {
        toast.error("Could not create the connected shape. Please try again.");
      },
    });
    instance.setTool(useUIStore.getState().tool);
    instance.setPaperColor(useUIStore.getState().canvasBackground);
    instance.load(initialElements);
    if (initialCamera) instance.camera.restore(initialCamera);
    engineRef.current = instance;
    setEngine(instance);
    onEngine?.(instance);

    let pendingSave: {
      payload: { upserts: SketchElement[]; deletedIds: string[] };
      operationId: string;
    } | null = null;
    let saving = false;
    let disposed = false;
    // Text drawn before a web font arrives uses the fallback; redraw after.
    void loadCanvasFonts().then(() => {
      if (!disposed) instance.requestRender();
    });
    const captureDirty = () => {
      if (pendingSave) return;
      const payload = instance.peekDirty();
      payload.upserts = payload.upserts.filter(
        (element) => !isLinearElement(element) || element.points.length >= 2,
      );
      if (payload.upserts.length === 0 && payload.deletedIds.length === 0)
        return;
      pendingSave = { payload, operationId: crypto.randomUUID() };
    };
    const flush = async (leaving = false) => {
      if (saving || readOnlyRef.current) return;
      captureDirty();
      if (!pendingSave) {
        setSaveStatus("saved");
        return;
      }
      const request = pendingSave;
      saving = true;
      try {
        setSaveStatus("saving");
        await onAutosave(request.payload, request.operationId, {
          // Browsers cap keepalive bodies at 64 KB.
          keepalive:
            leaving &&
            new Blob([JSON.stringify(request.payload)]).size < KEEPALIVE_LIMIT,
        });
        instance.acknowledgeDirty(request.payload);
        if (pendingSave === request) pendingSave = null;
        if (!disposed) {
          setSaveStatus(navigator.onLine ? "saved" : "offline");
          onAutosaveSuccess?.();
        }
      } catch (error) {
        if (!disposed) {
          setSaveStatus("error");
          onAutosaveFailure?.(error, () => void flush());
          onExitSnapshot?.({
            elements: instance.getElements(),
            camera: instance.camera.snapshot,
            dirty: true,
          });
        }
      } finally {
        saving = false;
      }
      if (disposed) return;
      if (!pendingSave) captureDirty();
      if (pendingSave && pendingSave !== request) void save();
      if (pendingSave === request) return;
      if (pendingSave === null) {
        setSaveStatus("saved");
      }
    };
    const save = debounce(() => void flush(), 1500);

    const unsubs = [
      instance.on("change", () => {
        if (readOnlyRef.current) return;
        setSaveStatus("saving");
        void save();
      }),
      instance.on("camera", () => setZoom(instance.camera.zoom)),
      instance.on("history", () =>
        setHistory(instance.history.canUndo(), instance.history.canRedo()),
      ),
      instance.on("textedit", () => setTick((n) => n + 1)),
      instance.on("framerename", () => setTick((n) => n + 1)),
      instance.on("remote", () => setTick((n) => n + 1)),
      instance.on("selection", () => {
        setTick((n) => n + 1);
        const selected = instance.selectedElements()[0];
        if (selected) {
          useUIStore.getState().setStyle(styleFromElement(selected));
        }
      }),
      instance.on("contextmenu", () => setTick((n) => n + 1)),
    ];

    const onKey = (event: KeyboardEvent) => {
      if (instance.presentationMode) return;
      if (readOnlyRef.current || viewModeRef.current) return;
      const target = event.target as HTMLElement | null;
      const inField =
        target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
      if (target instanceof Element && target.closest(".embed-overlay")) return;
      if (document.activeElement instanceof HTMLIFrameElement) return;
      const meta = event.metaKey || event.ctrlKey;
      const editing = instance.interaction.type === "editing_text";

      // Text style shortcuts work while editing and on selected text.
      if (meta && event.key.toLowerCase() === "b") {
        if (instance.selectedElements().some(isEditableText) || editing) {
          event.preventDefault();
          instance.toggleBoldSelected();
          syncTextStyleFromEngine(instance);
          return;
        }
      }
      if (meta && event.key.toLowerCase() === "i") {
        if (instance.selectedElements().some(isEditableText) || editing) {
          event.preventDefault();
          instance.toggleItalicSelected();
          syncTextStyleFromEngine(instance);
          return;
        }
      }
      if (
        meta &&
        event.shiftKey &&
        (event.key === "." ||
          event.key === ">" ||
          event.key === "," ||
          event.key === "<")
      ) {
        if (instance.selectedElements().some(isEditableText) || editing) {
          event.preventDefault();
          const grow = event.key === "." || event.key === ">";
          instance.nudgeFontSize(grow ? 4 : -4);
          syncTextStyleFromEngine(instance);
          return;
        }
      }

      if (inField) return;
      if (editing) {
        instance.focusTextEditor();
        return;
      }
      if (meta && !event.shiftKey && event.key.toLowerCase() === "k") {
        const host = instance.selectedLinkHost();
        if (host && !host.locked) {
          event.preventDefault();
          const link = host.link;
          useLinkStore
            .getState()
            .openEditor(
              host.id,
              link?.startsWith("#") ? "element" : "web",
            );
        }
        return;
      }
      if (meta && event.key.toLowerCase() === "z") {
        event.preventDefault();
        if (event.shiftKey) instance.redo();
        else instance.undo();
        return;
      }
      if (meta && event.key.toLowerCase() === "a") {
        event.preventDefault();
        instance.selectAll();
      }
      if (meta && event.key.toLowerCase() === "c") {
        event.preventDefault();
        instance.copySelected();
      }
      if (meta && event.key.toLowerCase() === "x") {
        event.preventDefault();
        instance.cutSelected();
      }
      if (meta && event.key.toLowerCase() === "d") {
        event.preventDefault();
        instance.duplicateSelected();
      }
      if (meta && event.key.toLowerCase() === "g") {
        event.preventDefault();
        if (event.shiftKey) {
          if (instance.ungroupSelected()) {
            toastUngrouped();
          }
        } else if (instance.groupSelected()) {
          toastGrouped();
        }
        return;
      }
      if (meta && event.key.toLowerCase() === "l" && event.shiftKey) {
        event.preventDefault();
        instance.toggleLockSelected();
        return;
      }
      if (event.key === "Delete" || event.key === "Backspace") {
        event.preventDefault();
        // A selected link badge: remove the link, keep the element.
        const badgeId = useLinkStore.getState().activeBadgeId;
        if (badgeId) {
          if (instance.setElementLink(badgeId, null)) toastLinkRemoved();
          useLinkStore.getState().setActiveBadge(null);
          return;
        }
        instance.deleteSelected();
      }
      if (event.key === "Escape") {
        instance.clearSelection();
        setTool("select");
        instance.setTool("select");
      }
      if (event.key === "Tab") {
        event.preventDefault();
        if (instance.selection.size > 0) {
          instance.cycleSelectedShape();
          return;
        }
        const current = useUIStore.getState().tool;
        const next = nextClosedShapeTool(current) ?? nextLinearTool(current);
        if (next) {
          setTool(next);
          instance.setTool(next);
        }
        return;
      }
      if (!meta) {
        if (
          event.key.toLowerCase() === "a" &&
          instance.tool === "arrow" &&
          !event.repeat
        ) {
          event.preventDefault();
          const ui = useUIStore.getState();
          const nextArrowType = cycleArrowType(ui.style.arrowType ?? "elbow");
          ui.setStyle({ arrowType: nextArrowType });
          const selected = instance.selectedElements();
          if (
            selected.length === 1 &&
            selected[0]?.type === "arrow" &&
            !selected[0].locked
          ) {
            if (instance.interaction.type === "drawing_linear") {
              instance.setDrawingArrowType(nextArrowType);
            } else {
              instance.applyStyleToSelected({ arrowType: nextArrowType });
            }
          }
          return;
        }
        if (
          !event.shiftKey &&
          !event.altKey &&
          event.key.toLowerCase() === "i"
        ) {
          event.preventDefault();
          const ui = useUIStore.getState();
          ui.setIconLibraryOpen(!ui.iconLibraryOpen);
          return;
        }
        const nextTool = shortcutTool(event);
        if (nextTool === "image") {
          event.preventDefault();
          instance.openImagePicker();
          return;
        }
        if (nextTool) {
          setTool(nextTool);
          instance.setTool(nextTool);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    const onPaste = (event: ClipboardEvent) => {
      if (readOnlyRef.current) return;
      const target = event.target as HTMLElement | null;
      if (target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))
        return;
      if (instance.interaction.type === "editing_text") return;
      const files = imageFilesFromClipboard(event.clipboardData);
      if (files.length) {
        event.preventDefault();
        void startImageImport(files, instance);
        return;
      }
      event.preventDefault();
      instance.pasteClipboard();
    };
    window.addEventListener("paste", onPaste);
    const input = fileRef.current;
    const onPickerCancel = () => {
      pickingRef.current = false;
    };
    input?.addEventListener("cancel", onPickerCancel);

    const snapshot = (dirty: boolean) => {
      onExitSnapshot?.({
        elements: instance.getElements(),
        camera: instance.camera.snapshot,
        dirty,
      });
    };
    const onPageHide = () => {
      save.cancel();
      captureDirty();
      const dirty = pendingSave !== null;
      if (dirty) void flush(true);
      snapshot(dirty);
    };
    // Phones often skip pagehide when an app is swiped away; the tab going
    // to the background is the last reliable moment to save.
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") onPageHide();
    };
    window.addEventListener("pagehide", onPageHide);
    document.addEventListener("visibilitychange", onVisibilityChange);
    const mountedResetToken = resetToken;

    return () => {
      window.removeEventListener("pagehide", onPageHide);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      save.cancel();
      captureDirty();
      const dirty = pendingSave !== null;
      const replacingDocument = resetTokenRef.current !== mountedResetToken;
      if (!replacingDocument) snapshot(dirty);
      disposed = true;
      if (dirty && !replacingDocument) void flush();
      unsubs.forEach((u) => u());
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("paste", onPaste);
      input?.removeEventListener("cancel", onPickerCancel);
      instance.destroy();
      engineRef.current = null;
      onEngine?.(null);
    };
    // initialElements is a first-load snapshot
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boardId, resetToken]);

  useEffect(() => {
    const becameReadOnly = readOnly && !lastReadOnlyRef.current;
    lastReadOnlyRef.current = readOnly;
    const instance = engineRef.current;
    instance?.setReadOnly(readOnly || viewModeRef.current);
    if (becameReadOnly && instance) {
      onExitSnapshotRef.current?.({
        elements: instance.getElements(),
        camera: instance.camera.snapshot,
        dirty: true,
      });
    }
  }, [readOnly]);

  useEffect(() => {
    engineRef.current?.setReadOnly(readOnlyRef.current || viewMode);
  }, [viewMode]);

  // Pen mode goes both ways: the engine turns it on when a pen touches the
  // canvas, and the toolbar can turn it off again.
  const penMode = useUIStore((s) => s.penMode);
  useEffect(() => {
    if (!engine) return;
    engine.setPenMode(useUIStore.getState().penMode);
    return engine.on("penmode", () =>
      useUIStore.getState().setPenMode(engine.isPenMode()),
    );
  }, [engine]);
  useEffect(() => {
    engine?.setPenMode(penMode);
  }, [engine, penMode]);

  const gridEnabled = useUIStore((s) => s.gridEnabled);
  const snapToObjects = useUIStore((s) => s.snapToObjects);
  const arrowBinding = useUIStore((s) => s.arrowBinding);
  const snapToMidpoints = useUIStore((s) => s.snapToMidpoints);
  useEffect(() => {
    engine?.setCanvasSettings({
      grid: gridEnabled,
      snapToObjects,
      arrowBinding,
      snapToMidpoints,
    });
  }, [engine, gridEnabled, snapToObjects, arrowBinding, snapToMidpoints]);

  useEffect(() => {
    const instance = engineRef.current;
    if (!instance || contentStamp == null) return;
    if (contentStampRef.current === contentStamp) return;
    contentStampRef.current = contentStamp;
    instance.load(initialElements);
    if (initialCamera) instance.camera.restore(initialCamera);
  }, [
    contentStamp,
    initialCamera,
    initialElements,
  ]);

  async function onFiles(files: File[]) {
    await startImageImport(files);
    pickingRef.current = false;
  }

  return (
    <div
      className="absolute inset-y-0 left-0"
      style={{ right: sidebarDocked ? "var(--board-sidebar-width)" : 0 }}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        const icon = parseIconDragData(e.dataTransfer.getData(ICON_DRAG_TYPE));
        if (icon) {
          if (engine && !readOnly) {
            const at = engine.boardPointAt(e.clientX, e.clientY);
            void placeIcon(engine, icon, userId, at).catch((error: unknown) =>
              toast.error(error instanceof Error ? error.message : "Could not add that icon."),
            );
          }
          return;
        }
        const files = imageFilesFromFileList(e.dataTransfer.files);
        if (files.length) void onFiles(files);
      }}
    >
      <CanvasContextMenu
        engine={engine}
        disabled={presentationMode}
        onAddToLibrary={onAddToLibrary}
      >
        <canvas
          ref={canvasRef}
          className="relative z-0 h-full w-full touch-none select-none [-webkit-touch-callout:none]"
        />
        <canvas
          ref={overlayCanvasRef}
          aria-hidden="true"
          tabIndex={-1}
          className="pointer-events-none absolute inset-0 z-[1] h-full w-full"
        />
      </CanvasContextMenu>
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {quickCreateAnnouncement}
      </div>
      {engine && !presentationMode && showPresence ? (
        <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
          <RemoteCursors boardId={boardId} userId={userId} engine={engine} />
        </div>
      ) : null}
      {engine && !presentationMode ? <BoardMinimap engine={engine} /> : null}
      {!presentationMode ? (
        <>
          <EmbedOverlay engine={engine} readOnly={readOnly} />
          <TextOverlay engine={engine} />
          <FrameNameOverlay engine={engine} />
          <UnlockButton engine={engine} disabled={readOnly} />
          {engine ? (
            <ElementLinkOverlay engine={engine} readOnly={readOnly || viewMode} />
          ) : null}
        </>
      ) : null}
      <input
        ref={fileRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        multiple
        tabIndex={-1}
        className="pointer-events-none absolute h-px w-px overflow-hidden opacity-0"
        onChange={(e) => {
          const files = e.target.files
            ? imageFilesFromFileList(e.target.files)
            : [];
          e.target.value = "";
          if (files.length) void onFiles(files);
          else pickingRef.current = false;
        }}
      />
    </div>
  );
}

function RemoteCursors({
  boardId,
  userId,
  engine,
}: {
  boardId: string;
  userId: string;
  engine: CanvasEngine;
}) {
  const participants = useBoardPresence(boardId, userId);
  const [, setCameraTick] = useState(0);
  useEffect(
    () => engine.on("camera", () => setCameraTick((value) => value + 1)),
    [engine],
  );
  return participants.map((participant) => {
    if (!participant.cursor) return null;
    const point = engine.camera.worldToScreen(
      participant.cursor,
      engine.viewport,
    );
    if (
      point.x < -40 ||
      point.y < -40 ||
      point.x > engine.viewport.width + 40 ||
      point.y > engine.viewport.height + 40
    ) {
      return null;
    }
    const name = participant.name?.trim() || "Username";
    const initials = presenceInitials(name);
    const color = presenceColor(participant.userId);
    return (
      <div
        key={participant.connectionId}
        className="absolute flex items-start gap-1.5"
        style={{
          left: point.x,
          top: point.y,
          transform: "translate(-2px, -2px)",
        }}
        aria-label={`${name}'s cursor`}
      >
        <svg
          aria-hidden="true"
          width="18"
          height="22"
          viewBox="0 0 18 22"
          className="shrink-0 drop-shadow"
        >
          <path
            d="M1 1v17l4.7-4.3 3.1 6.2 3.2-1.6-3.1-6.1 6.3-.2L1 1Z"
            fill={color.solid}
            stroke="white"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
        </svg>
        <span
          className="inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-semibold leading-4 text-white shadow"
          style={{ background: color.solid }}
        >
          {participant.image ? (
            <img
              src={participant.image}
              alt=""
              className="h-4 w-4 rounded-full object-cover"
            />
          ) : (
            <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-white/20 text-[8px]">
              {initials}
            </span>
          )}
          {name}
        </span>
      </div>
    );
  });
}

function toastLinkRemoved(): void {
  toast.success("Link removed");
}

function syncTextStyleFromEngine(instance: CanvasEngine): void {
  const editingId =
    instance.interaction.type === "editing_text"
      ? instance.interaction.elementId
      : null;
  const el =
    (editingId
      ? instance.getElements().find((e) => e.id === editingId)
      : null) ?? instance.selectedElements().find(isEditableText);
  if (el && isEditableText(el)) {
    useUIStore.getState().setStyle(styleFromElement(el));
  }
}
