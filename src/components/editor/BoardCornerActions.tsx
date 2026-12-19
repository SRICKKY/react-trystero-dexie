import { CircleHelp } from "lucide-react";
import { Flex, IconButton, Tooltip } from "@radix-ui/themes";

export function BoardCornerActions({ onHelp }: { onHelp: () => void }) {
  return (
    <Flex
      align="center"
      gap="3"
      className="board-corner-actions pointer-events-auto"
    >
      {/* Hidden until boards are actually encrypted: the server can read
          them today, so "end-to-end encrypted" isn't true. To restore it,
          put back `Check` and `Shield` in the lucide-react import.
      <Tooltip content="End-to-end encrypted · only the owner can read this canvas">
        <button
          type="button"
          className="board-privacy-mark"
          aria-label="Canvas is end-to-end encrypted. Only the owner can read it."
        >
          <Shield className="board-privacy-mark-shield" fill="currentColor" strokeWidth={0} />
          <Check className="board-privacy-mark-check" strokeWidth={3} />
        </button>
      </Tooltip>
      */}
      <Tooltip content="Keyboard shortcuts · ?">
        <IconButton
          size="3"
          variant="soft"
          color="gray"
          highContrast
          radius="large"
          aria-label="Keyboard shortcuts"
          onClick={onHelp}
          className="board-help-btn"
        >
          <CircleHelp className="board-help-btn-icon" />
        </IconButton>
      </Tooltip>
    </Flex>
  );
}
