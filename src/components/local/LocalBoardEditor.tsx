import {
  type CSSProperties,
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { gooeyToast as toast } from "goey-toast";
import {
  Check,
  Maximize2,
  PanelRight,
  Redo2,
  Undo2,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { Badge, Button, Flex, IconButton, Text, Theme } from "@radix-ui/themes";
import type { CanvasEngine } from "../../features/canvas/engine/CanvasEngine";
import { MIN_ZOOM } from "../../features/canvas/geometry/coordinates";
import {
  PAPER_COLORS,
  PAPER_COLORS_DARK,
  type ResolvedCanvasTheme,
  useUIStore,
} from "../../features/canvas/store";
import type { SketchElement } from "../../types/element";
import type { MermaidTheme } from "../../features/mermaid/renderMermaid";
import { setExternalBoardPresence } from "../../features/collaboration/presence";
import type { CollaborationPresence } from "../../features/collaboration/presence";
import {
  MAX_IMAGE_BYTES,
  MAX_IMAGES_PER_BOARD,
  applyLocalChanges,
  getLocalAsset,
  newAssetId,
  newRoomId,
  saveLocalAsset,
  updateLocalBoard,
  type LocalBoard,
} from "../../features/local/localBoards";
import { assetUrl, rememberAsset } from "../../features/local/assetUrls";
import { CREATE_WORKSPACE_URL } from "../../config";
import {
  joinLocalRoom,
  type LocalRoom,
  type PeerPresence,
} from "../../features/local/p2pRoom";
import { BoardCanvas } from "../canvas/BoardCanvas";
import { Toolbar } from "../toolbar/Toolbar";
import {
  PropertiesPanel,
  StyleGroupButtons,
  useHasCanvasSelection,
  useStyleControlsAvailable,
  type StyleGroup,
} from "../toolbar/PropertiesPanel";
import { ShortcutsDialog } from "../editor/ShortcutsDialog";
import { BoardCornerActions } from "../editor/BoardCornerActions";
import { BoardUiLayer } from "../boardui/portal";
import "../boardui/generated.css";
import "./LocalBoard.css";
import { AppMenu } from "../editor/AppMenu";
import { BoardPresenceMenu } from "../editor/BoardPresenceMenu";
import { LocalShareDialog } from "./LocalShareDialog";
import { LocalSidebarPanel } from "./LocalSidebarPanel";
import { BoardSidebar, type BoardSidebarTab } from "../editor/BoardSidebar";

const IconLibraryPanel = lazy(() => import("../editor/IconLibraryPanel"));
const MermaidDialog = lazy(() =>
  import("../editor/MermaidDialog").then((module) => ({
    default: module.MermaidDialog,
  })),
);

const GUEST_NAME_KEY = "sketchflow-local-guest-name";
const PEER_COLORS = ["#0f766e", "#7c3aed", "#c2410c", "#2563eb", "#be185d"];
const NO_PRESENTATION = { frames: [] };

function guestName(): string {
  try {
    const saved = window.localStorage.getItem(GUEST_NAME_KEY);
    if (saved) return saved;
    const name = `Guest ${Math.floor(100 + Math.random() * 900)}`;
    window.localStorage.setItem(GUEST_NAME_KEY, name);
    return name;
  } catch {
    return "Guest";
  }
}

export function roomLink(roomId: string): string {
  return `${window.location.origin}/?room=${encodeURIComponent(roomId)}`;
}

/** Width and height of an image file, in pixels. */
async function imageSize(file: Blob): Promise<{ width: number; height: number }> {
  const bitmap = await createImageBitmap(file);
  const size = { width: bitmap.width, height: bitmap.height };
  bitmap.close();
  return size;
}

/**
 * The whiteboard: every drawing tool, saved only in this browser and shared
 * live browser to browser. It makes no calls to any server of its own.
 */
export function LocalBoardEditor({
  board: initialBoard,
}: {
  board: LocalBoard;
}) {
  const [board, setBoard] = useState(initialBoard);
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [engine, setEngine] = useState<CanvasEngine | null>(null);
  const engineRef = useRef(engine);
  engineRef.current = engine;
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarTab, setSidebarTab] = useState<BoardSidebarTab>("presentation");
  const [sidebarContent, setSidebarContent] = useState<HTMLDivElement | null>(
    null,
  );
  const [helpOpen, setHelpOpen] = useState(false);
  /** The diagram dialog: a new diagram, or the one being edited. */
  const [mermaid, setMermaid] = useState<{
    source: string;
    theme: MermaidTheme;
    editingId: string | null;
  } | null>(null);
  const roomRef = useRef<LocalRoom | null>(null);
  const presenceRef = useRef(new Map<string, PeerPresence>());
  const [myName, setMyName] = useState(guestName);
  const meRef = useRef({ name: myName, color: PEER_COLORS[0] });

  const styleControlsAvailable = useStyleControlsAvailable(engine);
  const hasSelection = useHasCanvasSelection(engine);
  const [styleGroup, setStyleGroup] = useState<StyleGroup | null>(null);
  useEffect(() => {
    if (!styleControlsAvailable) setStyleGroup(null);
  }, [styleControlsAvailable]);
  const tool = useUIStore((s) => s.tool);
  const zoom = useUIStore((s) => s.zoom);
  const canUndo = useUIStore((s) => s.canUndo);
  const canRedo = useUIStore((s) => s.canRedo);
  const iconLibraryOpen = useUIStore((s) => s.iconLibraryOpen);
  const setIconLibraryOpen = useUIStore((s) => s.setIconLibraryOpen);
  const minimapCollapsed = useUIStore((s) => s.minimapCollapsed);
  const propertiesVisible = useUIStore((s) => s.propertiesVisible);
  const canvasBackground = useUIStore((s) => s.canvasBackground);
  const setCanvasBackground = useUIStore((s) => s.setCanvasBackground);
  const setSaveStatus = useUIStore((s) => s.setSaveStatus);
  const canvasTheme = useUIStore((s) => s.canvasTheme);
  const setCanvasTheme = useUIStore((s) => s.setCanvasTheme);
  const [systemTheme, setSystemTheme] = useState<ResolvedCanvasTheme>("light");
  const resolvedCanvasTheme: ResolvedCanvasTheme =
    canvasTheme === "system" ? systemTheme : canvasTheme;

  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
    const update = () => setSystemTheme(mediaQuery.matches ? "dark" : "light");
    update();
    mediaQuery.addEventListener("change", update);
    return () => mediaQuery.removeEventListener("change", update);
  }, []);

  // Swap the paper for its pair in the other theme, as workspace boards do.
  useEffect(() => {
    const from = resolvedCanvasTheme === "dark" ? PAPER_COLORS : PAPER_COLORS_DARK;
    const to = resolvedCanvasTheme === "dark" ? PAPER_COLORS_DARK : PAPER_COLORS;
    const idx = (from as readonly string[]).indexOf(canvasBackground);
    if (idx >= 0) setCanvasBackground(to[idx] ?? to[1] ?? canvasBackground);
    // Only react to theme flips, not every paper change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resolvedCanvasTheme]);

  useEffect(() => {
    engine?.setPaperColor(canvasBackground);
  }, [engine, canvasBackground]);

  useEffect(() => {
    setSaveStatus("saved");
  }, [setSaveStatus]);

  const publishPresence = useCallback(() => {
    const participants: CollaborationPresence[] = [...presenceRef.current].map(
      ([peerId, presence]) => ({
        connectionId: peerId,
        userId: peerId,
        name: presence.name,
        image: null,
        cursor: presence.cursor,
        selectedIds: [],
        followingUserId: null,
        bounds: null,
      }),
    );
    setExternalBoardPresence(board.id, participants);
  }, [board.id]);

  /** Image files a peer is already sending us, so each is asked for once. */
  const fetchingAssetsRef = useRef(new Set<string>());

  /** Asks `peerId` for the files of any images here we don't have yet. */
  function fetchMissingAssets(elements: SketchElement[], peerId: string) {
    for (const element of elements) {
      if (element.type !== "image") continue;
      const { assetId } = element;
      if (assetUrl(assetId) || fetchingAssetsRef.current.has(assetId)) continue;
      fetchingAssetsRef.current.add(assetId);
      void (async () => {
        try {
          const saved = await getLocalAsset(assetId);
          const blob =
            saved?.blob ??
            (await roomRef.current?.requestAsset(
              assetId,
              element.mimeType,
              peerId,
            ));
          if (!blob) return;
          if (!saved) {
            const { width, height } = await imageSize(blob);
            await saveLocalAsset({
              id: assetId,
              boardId: board.id,
              blob,
              mimeType: element.mimeType,
              width,
              height,
              createdAt: Date.now(),
            });
          }
          engineRef.current?.registerImage(assetId, rememberAsset(assetId, blob));
        } catch {
          // The peer left or no longer has it; the next peer who sends
          // this image gets asked again.
        } finally {
          fetchingAssetsRef.current.delete(assetId);
        }
      })();
    }
  }

  // Live collaboration: only while the board has a room.
  useEffect(() => {
    if (!board.roomId) return;
    const presences = presenceRef.current;
    let cancelled = false;
    let joined: LocalRoom | null = null;
    void joinLocalRoom(board.roomId, {
      snapshotForPeer: () => ({
        name: board.name,
        elements: engineRef.current?.getElements() ?? board.elements,
      }),
      onSnapshot: (snapshot, peerId) => {
        const current = engineRef.current;
        if (!current) return;
        current.applyRemoteBatch({
          upserts: snapshot.elements,
          deletedIds: [],
        });
        void updateLocalBoard(board.id, { elements: current.getElements() });
        fetchMissingAssets(snapshot.elements, peerId);
      },
      onBatch: (batch, peerId) => {
        engineRef.current?.applyRemoteBatch(batch);
        void applyLocalChanges(board.id, batch);
        fetchMissingAssets(batch.upserts, peerId);
      },
      assetForPeer: async (assetId) =>
        (await getLocalAsset(assetId))?.blob ?? null,
      onPresence: (presence, peerId) => {
        presenceRef.current.set(peerId, presence);
        publishPresence();
      },
      onPeersChange: (peerIds) => {
        let joinedNow = false;
        for (const peerId of presenceRef.current.keys()) {
          if (!peerIds.includes(peerId)) presenceRef.current.delete(peerId);
        }
        for (const peerId of peerIds) {
          if (presenceRef.current.has(peerId)) continue;
          // Shown at once; their name arrives with their first presence.
          presenceRef.current.set(peerId, {
            name: "Guest",
            color: PEER_COLORS[0],
            cursor: null,
          });
          joinedNow = true;
        }
        publishPresence();
        // Tell newcomers who we are without waiting for the mouse to move.
        if (joinedNow) {
          roomRef.current?.sendPresence({
            ...meRef.current,
            cursor: engineRef.current?.pointerWorld ?? null,
          });
        }
      },
    }).then((room) => {
      if (cancelled) room.leave();
      else {
        joined = room;
        roomRef.current = room;
      }
    });
    return () => {
      cancelled = true;
      joined?.leave();
      roomRef.current = null;
      presences.clear();
      setExternalBoardPresence(board.id, []);
    };
    // The room follows the board and its room id only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [board.id, board.roomId]);

  // Send our cursor to peers, at most every 50 ms.
  useEffect(() => {
    if (!board.roomId || !engine) return;
    let last = 0;
    const onMove = () => {
      const now = Date.now();
      if (now - last < 50) return;
      last = now;
      roomRef.current?.sendPresence({
        ...meRef.current,
        cursor: engine.pointerWorld ?? null,
      });
    };
    window.addEventListener("pointermove", onMove);
    return () => window.removeEventListener("pointermove", onMove);
  }, [board.roomId, engine]);

  function renameMe(value: string) {
    const name = value.slice(0, 40);
    setMyName(name);
    meRef.current = { ...meRef.current, name: name.trim() || "Guest" };
    try {
      window.localStorage.setItem(GUEST_NAME_KEY, meRef.current.name);
    } catch {
      // Storage blocked: the name lasts for this visit.
    }
    roomRef.current?.sendPresence({
      ...meRef.current,
      cursor: engineRef.current?.pointerWorld ?? null,
    });
  }

  /**
   * Leaves the room for good: the board stays here, and the next session
   * gets a new link. Others in the room keep their own copies.
   */
  async function stopLiveSession(): Promise<void> {
    await updateLocalBoard(board.id, { roomId: null });
    setBoard((value) => ({ ...value, roomId: null }));
    // Drop ?room= so a reload doesn't join the room again.
    if (searchParams.has("room")) {
      navigate("/", { replace: true });
    }
  }

  /** Gives the board a live room (once) and returns its link. */
  async function startLiveSession(): Promise<string> {
    let roomId = board.roomId;
    if (!roomId) {
      roomId = newRoomId();
      await updateLocalBoard(board.id, { roomId });
      setBoard((value) => ({ ...value, roomId }));
    }
    return roomLink(roomId);
  }

  /**
   * Menu > Import file: replaces this board's drawing, here and for peers.
   * A board file has no image files in it, so images only come through if
   * this browser already has them (a file exported from here).
   */
  async function importBoard(elements: SketchElement[]): Promise<void> {
    const current = engineRef.current;
    if (!current) return;
    const kept = elements.filter(
      (element) => element.type !== "image" || assetUrl(element.assetId),
    );
    const left = elements.length - kept.length;
    if (left > 0) {
      toast.info(
        left === 1
          ? "1 image wasn't in this browser, so it was left out."
          : `${left} images weren't in this browser, so they were left out.`,
      );
    }
    const keptIds = new Set(kept.map((element) => element.id));
    const deletedIds = current
      .getElements()
      .map((element) => element.id)
      .filter((id) => !keptIds.has(id));
    current.load(kept);
    await updateLocalBoard(board.id, { elements: kept });
    roomRef.current?.sendBatch({ upserts: kept, deletedIds });
  }

  /** Pick, paste or drop: saves the files here and places them. */
  async function addImages(files: File[]): Promise<void> {
    const current = engineRef.current;
    if (!current) return;
    const onBoard = current
      .getElements()
      .filter((element) => element.type === "image").length;
    const room = Math.max(0, MAX_IMAGES_PER_BOARD - onBoard);
    if (files.length > room) {
      toast.error(
        `A board holds up to ${MAX_IMAGES_PER_BOARD} images.` +
          (room > 0 ? ` Added the first ${room}.` : ""),
      );
    }
    const placed: Parameters<CanvasEngine["insertImages"]>[0] = [];
    for (const file of files.slice(0, room)) {
      if (file.size > MAX_IMAGE_BYTES) {
        toast.error(`${file.name} is over ${MAX_IMAGE_BYTES / 1024 / 1024} MB.`);
        continue;
      }
      try {
        const { width, height } = await imageSize(file);
        const id = newAssetId();
        await saveLocalAsset({
          id,
          boardId: board.id,
          blob: file,
          mimeType: file.type,
          width,
          height,
          createdAt: Date.now(),
        });
        placed.push({
          assetId: id,
          mimeType: file.type,
          naturalWidth: width,
          naturalHeight: height,
          url: rememberAsset(id, file),
        });
      } catch {
        toast.error(`${file.name} couldn't be read as an image.`);
      }
    }
    if (placed.length === 0) return;
    current.insertImages(placed);
    if (!useUIStore.getState().toolLocked) {
      useUIStore.getState().setTool("select");
      current.setTool("select");
    }
  }

  function step(zoomTo: number) {
    if (!engine) return;
    engine.interruptCameraAnimation();
    engine.emit("camera_input");
    engine.camera.setZoom(zoomTo, engine.viewport);
    engine.emit("camera");
    engine.requestRender();
  }

  return (
    <Theme appearance={resolvedCanvasTheme}>
      <BoardUiLayer dark={resolvedCanvasTheme === "dark"}>
        <div
          className="board-editor-root local-board-root relative h-dvh overflow-hidden"
          data-theme={resolvedCanvasTheme}
          data-camera-editor-root=""
          style={
            {
              background: canvasBackground,
              // The sidebar only holds a short notice here, so it's narrower
              // than a workspace board's.
              "--board-sidebar-width": "min(320px, 85vw)",
            } as CSSProperties
          }
        >
          <BoardCanvas
            boardId={board.id}
            userId="local"
            initialElements={board.elements}
            readOnly={false}
            onEngine={setEngine}
            onImageImport={addImages}
            resolveImageUrl={assetUrl}
            onAutosave={async (payload) => {
              await applyLocalChanges(board.id, payload);
              roomRef.current?.sendBatch(payload);
            }}
          />

          <div
            className="board-editor-chrome pointer-events-none absolute inset-x-0 top-3 z-10 flex items-start gap-2 px-3"
            data-camera-inset=""
          >
            <div className="board-chrome-start pointer-events-auto relative z-10 flex shrink-0 items-center gap-2">
              <AppMenu
                boardName={board.name}
                canvasTheme={canvasTheme}
                resolvedCanvasTheme={resolvedCanvasTheme}
                onCanvasThemeChange={setCanvasTheme}
                engine={engine}
                presentation={NO_PRESENTATION}
                onImportBoard={importBoard}
                onHelp={() => setHelpOpen(true)}
              />
            </div>
            <Flex
              className="board-collaboration-controls pointer-events-auto relative z-10 ml-auto shrink-0"
              align="center"
              gap="3"
            >
              {board.roomId ? (
                <BoardPresenceMenu
                  boardId={board.id}
                  userId="local"
                  currentUser={{ name: myName, email: "", image: null }}
                  state="connected"
                  error={null}
                  followingUserId={null}
                />
              ) : (
                <Button asChild className="local-signup">
                  <a href={CREATE_WORKSPACE_URL}>Sign up</a>
                </Button>
              )}
              <LocalShareDialog
                link={board.roomId ? roomLink(board.roomId) : null}
                name={myName}
                onNameChange={renameMe}
                onStart={startLiveSession}
                onStop={stopLiveSession}
              />
              {!sidebarOpen ? (
                <IconButton
                  className="board-sidebar-trigger"
                  variant="soft"
                  color="gray"
                  aria-label="Open board sidebar"
                  title="Open board sidebar"
                  onClick={() => setSidebarOpen(true)}
                >
                  <PanelRight className="h-4 w-4" />
                </IconButton>
              ) : null}
            </Flex>
          </div>


          <div
            className="board-editor-chrome board-toolbar-dock pointer-events-auto scrollbar-none"
            data-camera-inset=""
          >
            <div className="board-toolbar-dock-inner w-max">
              <Toolbar
                onGenerate={() =>
                  setMermaid({ source: "", theme: "default", editingId: null })
                }
                onTool={(next) => {
                  if (next === "image") {
                    engine?.openImagePicker();
                    return;
                  }
                  engine?.setTool(next);
                }}
              />
            </div>
          </div>

          {iconLibraryOpen ? (
            <div
              className={`board-editor-chrome pointer-events-none absolute top-20 right-3 z-20 flex justify-end icon-library-dock ${
                minimapCollapsed ? "" : "icon-library-dock--above-map"
              }`}
              data-camera-inset=""
            >
              <Suspense fallback={null}>
                <IconLibraryPanel
                  engine={engine}
                  userId="local"
                  onClose={() => setIconLibraryOpen(false)}
                />
              </Suspense>
            </div>
          ) : null}

          {propertiesVisible ? (
            <div
              className="board-editor-chrome board-properties-dock pointer-events-none absolute top-20 bottom-16 left-4 z-10 max-h-full"
              data-camera-inset=""
              data-open={
                styleGroup || (tool === "select" && hasSelection)
                  ? ""
                  : undefined
              }
            >
              <PropertiesPanel
                engine={engine}
                group={styleGroup}
                onEditMermaid={(id, source, theme) =>
                  setMermaid({ source, theme, editingId: id })
                }
              />
            </div>
          ) : null}

          <footer
            className="board-editor-chrome board-editor-footer pointer-events-none absolute inset-x-0 bottom-3 z-10 flex items-end justify-between px-3"
            data-camera-inset=""
          >
            {propertiesVisible ? (
              <StyleGroupButtons
                engine={engine}
                open={styleGroup}
                onOpenChange={setStyleGroup}
              />
            ) : null}
            <Flex
              className="board-zoom-controls pointer-events-auto"
              align="center"
              gap="3"
              px="2"
              py="1"
              style={{ height: 44 }}
            >
              <IconButton
                size="2"
                variant="ghost"
                color="gray"
                aria-label="Zoom out"
                className="board-zoom-step"
                onClick={() => step(Math.max(MIN_ZOOM, zoom / 1.1))}
              >
                <ZoomOut className="h-4 w-4" />
              </IconButton>
              <Text size="1" align="center" style={{ minWidth: 48 }}>
                {Math.round(zoom * 100)}%
              </Text>
              <IconButton
                size="2"
                variant="ghost"
                color="gray"
                aria-label="Zoom in"
                className="board-zoom-step"
                onClick={() => step(Math.min(8, zoom * 1.1))}
              >
                <ZoomIn className="h-4 w-4" />
              </IconButton>
              <IconButton
                size="2"
                variant="ghost"
                color="gray"
                aria-label="Reset zoom"
                disabled={Math.abs(zoom - 1) < 0.001}
                onClick={() => step(1)}
              >
                <Maximize2 className="h-4 w-4" />
              </IconButton>
              <IconButton
                size="2"
                variant="ghost"
                color="gray"
                aria-label="Undo"
                disabled={!canUndo}
                onClick={() => engine?.undo()}
              >
                <Undo2 className="h-4 w-4" />
              </IconButton>
              <IconButton
                size="2"
                variant="ghost"
                color="gray"
                aria-label="Redo"
                disabled={!canRedo}
                onClick={() => engine?.redo()}
              >
                <Redo2 className="h-4 w-4" />
              </IconButton>
            </Flex>
            <Flex
              className="board-footer-end pointer-events-auto"
              align="center"
              gap="3"
            >
              <Badge color="gray" variant="soft" size="2" highContrast>
                <Check className="h-3 w-3" /> Saved in this browser
              </Badge>
              <BoardCornerActions onHelp={() => setHelpOpen(true)} />
            </Flex>
          </footer>

          {sidebarOpen ? (
            <BoardSidebar
              activeTab={sidebarTab}
              commentCount={0}
              onTabChange={setSidebarTab}
              onClose={() => setSidebarOpen(false)}
              onContentElement={setSidebarContent}
            />
          ) : null}
          {sidebarOpen ? (
            <LocalSidebarPanel tab={sidebarTab} container={sidebarContent} />
          ) : null}
          <ShortcutsDialog open={helpOpen} onOpenChange={setHelpOpen} />
          {mermaid ? (
            <Suspense fallback={null}>
              <MermaidDialog
                open
                engine={engine}
                initialSource={mermaid.source}
                initialTheme={mermaid.theme}
                editingElementId={mermaid.editingId}
                onOpenChange={(open) => {
                  if (!open) setMermaid(null);
                }}
              />
            </Suspense>
          ) : null}
        </div>
      </BoardUiLayer>
    </Theme>
  );
}
