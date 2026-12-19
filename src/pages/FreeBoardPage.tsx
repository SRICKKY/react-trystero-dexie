import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { LocalBoardEditor } from "../components/local/LocalBoardEditor";
import { SketchFlowLoader } from "../components/ui/SketchFlowLoader";
import { loadBoardAssetUrls } from "../features/local/assetUrls";
import {
  moveLocalBoardToRoom,
  openLocalBoard,
  type LocalBoard,
} from "../features/local/localBoards";
import "../editor/generated.css";
import "../components/local/LocalBoard.css";

type State =
  | { kind: "loading" }
  | { kind: "ready"; board: LocalBoard }
  /** A live link to another room, while the board here has a drawing. */
  | { kind: "choose"; board: LocalBoard; roomId: string }
  | { kind: "error"; message: string };

/**
 * The whiteboard page. No sign-in and no server of its own: each browser
 * keeps one board, with its images, in IndexedDB.
 *
 * `?room=<id>` joins a live room with that board. If the board already has
 * a drawing from elsewhere, it first asks before replacing it.
 */
export function FreeBoardPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [state, setState] = useState<State>({ kind: "loading" });
  const room = params.get("room");

  useEffect(() => {
    document.body.classList.add("editor-active");
    return () => document.body.classList.remove("editor-active");
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function open() {
      const board = await openLocalBoard();
      await loadBoardAssetUrls(board.id);
      if (!room || board.roomId === room)
        return { kind: "ready", board } as const;
      if (board.elements.length > 0)
        return { kind: "choose", board, roomId: room } as const;
      const moved = await moveLocalBoardToRoom(board.id, room, {
        replace: false,
      });
      return { kind: "ready", board: moved ?? board } as const;
    }
    setState({ kind: "loading" });
    open()
      .then((next) => {
        if (!cancelled) setState(next);
      })
      .catch((failure: unknown) => {
        if (cancelled) return;
        setState({
          kind: "error",
          message:
            failure instanceof Error && failure.name === "DatabaseClosedError"
              ? "This browser blocked local storage, so the board can't be saved here."
              : "Your board in this browser couldn't be opened. Check that site data is allowed, then reload.",
        });
      });
    return () => {
      cancelled = true;
    };
  }, [room]);

  async function joinSharedBoard(board: LocalBoard, roomId: string) {
    const moved = await moveLocalBoardToRoom(board.id, roomId, {
      replace: true,
    });
    setState({ kind: "ready", board: moved ?? board });
  }

  if (state.kind === "error") {
    return (
      <main className="local-board-error" role="alert">
        <h1>The board couldn't open</h1>
        <p>{state.message}</p>
      </main>
    );
  }
  if (state.kind === "choose") {
    return (
      <main className="local-board-error">
        <h1>Open the shared board?</h1>
        <p>
          This browser keeps one board. Joining replaces your drawing here
          with the shared board.
        </p>
        <div className="local-board-choice">
          <button
            type="button"
            className="button secondary"
            onClick={() =>
              navigate("/", { replace: true })
            }
          >
            Keep my board
          </button>
          <button
            type="button"
            className="button primary"
            onClick={() => void joinSharedBoard(state.board, state.roomId)}
          >
            Replace and join
          </button>
        </div>
      </main>
    );
  }
  if (state.kind === "loading") return <SketchFlowLoader />;
  return (
    <LocalBoardEditor
      key={`${state.board.id}:${state.board.roomId ?? ""}`}
      board={state.board}
    />
  );
}
