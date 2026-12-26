import type { RefCallback } from "react";
import { Library, MessageCircle, Pin, Presentation, X } from "lucide-react";

export type BoardSidebarTab = "presentation" | "comments" | "library";

export function BoardSidebar({
  activeTab,
  pinned,
  commentCount,
  onTabChange,
  onPinnedChange,
  onClose,
  onContentElement,
}: {
  activeTab: BoardSidebarTab;
  /** Leave out, with onPinnedChange, for a sidebar that can't be pinned. */
  pinned?: boolean;
  commentCount: number;
  onTabChange: (tab: BoardSidebarTab) => void;
  onPinnedChange?: (pinned: boolean) => void;
  onClose: () => void;
  onContentElement: RefCallback<HTMLDivElement>;
}) {
  return (
    <aside
      className="board-sidebar-shell"
      data-camera-inset=""
      data-pinned={pinned || undefined}
      aria-label="Board sidebar"
    >
      <header className="board-sidebar-header">
        <div
          className="board-sidebar-tabs"
          role="tablist"
          aria-label="Board sidebar sections"
        >
          <button
            type="button"
            className="board-sidebar-tab"
            role="tab"
            aria-label="Presentation"
            aria-selected={activeTab === "presentation"}
            title="Presentation"
            onClick={() => onTabChange("presentation")}
          >
            <Presentation aria-hidden="true" />
          </button>
          <button
            type="button"
            className="board-sidebar-tab"
            role="tab"
            aria-label={`Comments${commentCount > 0 ? ` (${commentCount})` : ""}`}
            aria-selected={activeTab === "comments"}
            title="Comments"
            onClick={() => onTabChange("comments")}
          >
            <MessageCircle aria-hidden="true" />
            {commentCount > 0 ? (
              <span className="board-sidebar-comment-count">
                {commentCount > 99 ? "99+" : commentCount}
              </span>
            ) : null}
          </button>
          <button
            type="button"
            className="board-sidebar-tab"
            role="tab"
            aria-label="Library"
            aria-selected={activeTab === "library"}
            title="Library"
            onClick={() => onTabChange("library")}
          >
            <Library aria-hidden="true" />
          </button>
        </div>
        <div className="board-sidebar-actions">
          {onPinnedChange ? (
            <button
              type="button"
              className="board-sidebar-icon-button"
              aria-label={pinned ? "Unpin sidebar" : "Pin sidebar"}
              aria-pressed={pinned}
              title={pinned ? "Unpin sidebar" : "Pin sidebar"}
              onClick={() => onPinnedChange(!pinned)}
            >
              <Pin aria-hidden="true" />
            </button>
          ) : null}
          <button
            type="button"
            className="board-sidebar-icon-button"
            aria-label="Close sidebar"
            title="Close sidebar"
            onClick={onClose}
          >
            <X aria-hidden="true" />
          </button>
        </div>
      </header>
      <div className="board-sidebar-body" ref={onContentElement} />
    </aside>
  );
}
