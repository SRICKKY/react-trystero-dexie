import { createPortal } from "react-dom";
import { Presentation, MessageCircle } from "lucide-react";
import { Button } from "@radix-ui/themes";
import type { BoardSidebarTab } from "../editor/BoardSidebar";
import { CREATE_WORKSPACE_URL } from "../../config";

const COPY: Record<Exclude<BoardSidebarTab, "library">, { title: string; body: string }> = {
  presentation: {
    title: "Presentations come with a workspace",
    body: "Turn frames into slides, add build animations and present full screen. Create a paid SketchFlow workspace to use presentations.",
  },
  comments: {
    title: "Comments come with a workspace",
    body: "Pin comments to the canvas, reply in threads and @mention your team. Create a paid SketchFlow workspace to use comments.",
  },
};

/**
 * What the sidebar's Presentation and Comments tabs show: both come with a
 * SketchFlow workspace.
 */
export function LocalSidebarPanel({
  tab,
  container,
}: {
  tab: Exclude<BoardSidebarTab, "library">;
  container: HTMLDivElement | null;
}) {
  if (!container) return null;
  const copy = COPY[tab];
  const Icon = tab === "presentation" ? Presentation : MessageCircle;
  return createPortal(
    <section className="local-sidebar-panel">
      <span className="local-sidebar-panel-icon" aria-hidden="true">
        <Icon />
      </span>
      <h2>{copy.title}</h2>
      <p>{copy.body}</p>
      <p>
        To take this board with you, export it as JSON from the menu and
        import it there.
      </p>
      <Button asChild>
        <a href={CREATE_WORKSPACE_URL}>Create a workspace</a>
      </Button>
    </section>,
    container,
  );
}
