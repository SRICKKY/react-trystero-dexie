import { useState } from "react";
import { Button, Dialog, TextField } from "@radix-ui/themes";
import { Copy, Link2, Lock, Play, Share2, Square } from "lucide-react";
import { gooeyToast as toast } from "goey-toast";
import { BoardUiLayer } from "../boardui/portal";
import { CREATE_WORKSPACE_URL } from "../../config";
import { QrCode } from "./QrCode";

/**
 * The Share button and its dialog: start, share and stop a live session.
 * It starts and stops a live session (browser to browser), and points to a
 * workspace for read-only links.
 */
export function LocalShareDialog({
  link,
  name,
  onNameChange,
  onStart,
  onStop,
  isHost = false,
}: {
  /** The live link while a session is on. */
  link: string | null;
  /** What others see on this person's cursor. */
  name: string;
  onNameChange: (name: string) => void;
  /** Starts a session; resolves with its link. */
  onStart: () => Promise<string>;
  onStop: () => Promise<void>;
  /** This browser started the session, so stopping ends it for everyone. */
  isHost?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      toast.success("Link copied", {
        description: "Anyone with the link can draw with you.",
      });
    } catch {
      toast.info("Copy this link", { description: value });
    }
  }

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    try {
      await action();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger>
        <Button
          className="board-share-trigger"
          aria-label="Share"
          style={{ height: 48, width: 48, minWidth: 48, maxWidth: 48 }}
        >
          <Share2 className="h-4 w-4" aria-hidden />
        </Button>
      </Dialog.Trigger>
      <Dialog.Content maxWidth="32rem" className="local-share-dialog">
        <BoardUiLayer>
          {link ? (
            <div className="local-share-live">
              <Dialog.Title>Live collaboration</Dialog.Title>
              <Dialog.Description className="sr-only">
                Share this link to draw together, or stop the session.
              </Dialog.Description>
              <label className="local-share-field">
                <span>Your name</span>
                <TextField.Root
                  size="3"
                  value={name}
                  maxLength={40}
                  onChange={(event) => onNameChange(event.target.value)}
                  onBlur={(event) => {
                    if (!event.target.value.trim()) onNameChange("Guest");
                  }}
                />
              </label>
              <div className="local-share-field">
                <span id="local-share-link-label">Link</span>
                <div className="local-share-link-row">
                  <TextField.Root
                    size="3"
                    aria-labelledby="local-share-link-label"
                    value={link}
                    readOnly
                    onFocus={(event) => event.currentTarget.select()}
                  />
                  <Button size="3" onClick={() => void copy(link)}>
                    <Copy className="h-4 w-4" aria-hidden /> Copy link
                  </Button>
                </div>
              </div>
              <div className="local-share-qr">
                <QrCode value={link} label="QR code for the live link" />
              </div>
              <hr className="local-share-rule" />
              <p className="local-share-note">
                <Lock className="h-4 w-4" aria-hidden />
                <span>
                  Drawings go straight between your browsers over an encrypted
                  connection. No server stores or sees them.
                </span>
              </p>
              <p className="local-share-note">
                <span>
                  {isHost
                    ? "You started this session, so stopping it ends it for everyone. Each person keeps the board in their browser."
                    : "Stopping disconnects you from the session. You keep the board in this browser, and the others carry on without you."}
                </span>
              </p>
              <div className="local-share-actions">
                <Button
                  size="3"
                  variant="outline"
                  color="red"
                  disabled={busy}
                  onClick={() => void run(onStop)}
                >
                  <Square className="h-4 w-4" aria-hidden /> Stop session
                </Button>
              </div>
            </div>
          ) : (
            <div className="local-share-start">
              <Dialog.Title>Live collaboration</Dialog.Title>
              <Dialog.Description size="2">
                Invite people to draw on this board with you.
              </Dialog.Description>
              <p>
                Drawings go straight between your browsers over an encrypted
                connection. No server stores or sees them.
              </p>
              <Button
                size="3"
                disabled={busy}
                onClick={() => void run(async () => copy(await onStart()))}
              >
                <Play className="h-4 w-4" aria-hidden />
                {busy ? "Starting…" : "Start session"}
              </Button>
              <div className="local-share-or" role="separator">
                <span>Or</span>
              </div>
              <h3>Read-only link</h3>
              <p>
                Share a view-only link to this board. Read-only links come with
                a SketchFlow workspace.
              </p>
              <Button size="3" variant="soft" color="teal" asChild>
                <a href={CREATE_WORKSPACE_URL}>
                  <Link2 className="h-4 w-4" aria-hidden /> Create a workspace
                </a>
              </Button>
            </div>
          )}
        </BoardUiLayer>
      </Dialog.Content>
    </Dialog.Root>
  );
}
