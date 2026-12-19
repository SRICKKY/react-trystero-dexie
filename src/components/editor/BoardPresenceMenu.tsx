import { useMemo, useState, type CSSProperties } from "react";
import { Eye, Search, UserRound, X } from "lucide-react";
import { useBoardPresence } from "../../features/collaboration/presence";
import type { CollaborationPresence } from "../../features/collaboration/presence";
import {
  presenceColor,
  presenceInitials,
  type PresenceColor,
} from "../../features/collaboration/presenceColor";
import { Button } from "../boardui/button";
import { Counter } from "../boardui/counter";
import { cx } from "../boardui/cx";
import {
  Dropdown,
  DropdownPopover,
  DropdownTrigger,
} from "../boardui/dropdown";
import { useBoardUiDark } from "../boardui/portal";
import { Spinner } from "../boardui/spinner";

type Props = {
  boardId: string;
  userId: string;
  currentUser: { name: string | null; email?: string; image: string | null };
  state: "connecting" | "connected" | "reconnecting";
  error: string | null;
  followingUserId: string | null;
  /** Leave out where following isn't available: the Follow buttons hide. */
  onFollow?: (userId: string) => void;
  onStopFollowing?: () => void;
};

type PresenceUser = {
  id: string;
  name: string;
  image: string | null;
  current: boolean;
  /** Whom this person is following, if anyone. */
  followingUserId: string | null;
  color: PresenceColor;
};

/** Avatars shown in the stack before the rest collapse into "+N". */
const MAX_STACK = 4;
/** Separates overlapping avatars; matches the panel behind the stack. */
const RING = "0 0 0 2px var(--presence-ring)";
/** Above this many people the panel gets a search field. */
const SEARCH_THRESHOLD = 8;

function PresenceAvatar({
  user,
  size,
  className,
}: {
  user: PresenceUser;
  size: "stack" | "row" | "pill";
  className?: string;
}) {
  const style: CSSProperties = {
    borderColor: user.color.solid,
    background: user.color.soft,
    color: user.color.text,
  };
  return (
    <span
      aria-hidden="true"
      style={style}
      className={cx(
        "board-presence-avatar relative flex shrink-0 items-center justify-center overflow-hidden rounded-full border-2 font-semibold",
        size === "stack" && "size-8 text-[11px]",
        size === "row" && "size-9 text-xs",
        size === "pill" && "size-5 border text-[9px]",
        user.current && "board-presence-avatar-self",
        className,
      )}
    >
      {user.image ? (
        <img
          src={user.image}
          alt=""
          className="size-full object-cover"
        />
      ) : user.current && size !== "pill" ? (
        <UserRound className="size-4" />
      ) : (
        presenceInitials(user.name)
      )}
    </span>
  );
}

export function BoardPresenceMenu({
  boardId,
  userId,
  currentUser,
  state,
  error,
  followingUserId,
  onFollow,
  onStopFollowing,
}: Props) {
  const participants = useBoardPresence(boardId, userId);
  const dark = useBoardUiDark();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");

  const others = useMemo(() => {
    const users = new Map<string, CollaborationPresence>();
    for (const participant of participants) {
      const existing = users.get(participant.userId);
      users.set(participant.userId, {
        ...participant,
        name: participant.name?.trim() || existing?.name || null,
        image: participant.image ?? existing?.image ?? null,
      });
    }
    return Array.from(users.values()).map(
      (participant): PresenceUser => ({
        id: participant.userId,
        name: participant.name?.trim() || "Username",
        image: participant.image,
        current: false,
        followingUserId: participant.followingUserId,
        color: presenceColor(participant.userId),
      }),
    );
  }, [participants]);

  const self: PresenceUser = {
    id: userId,
    name: currentUser.name?.trim() || currentUser.email || "You",
    image: currentUser.image,
    current: true,
    followingUserId,
    color: presenceColor(userId),
  };
  const activeUsers = [self, ...others];
  const nameOf = (id: string | null) =>
    activeUsers.find((user) => user.id === id)?.name ?? null;
  const followedUser = others.find((user) => user.id === followingUserId);
  const followers = others.filter((user) => user.followingUserId === userId);

  // The stack: whoever you follow, then people following you, then everyone
  // else by name (presence arrives in no useful order), and you last, so you
  // are never hidden behind "+N".
  const rank = (user: PresenceUser) =>
    user.id === followingUserId ? 0 : user.followingUserId === userId ? 1 : 2;
  const ordered = [...others].sort(
    (a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name),
  );
  // Up to MAX_STACK + 1 faces show in full ("+1" would save no room);
  // beyond that, MAX_STACK - 1 others, you, and "+N".
  const othersShown =
    ordered.length <= MAX_STACK ? ordered : ordered.slice(0, MAX_STACK - 1);
  const hiddenCount = ordered.length - othersShown.length;
  const stack = [...othersShown, self];

  const onlineLabel = `${activeUsers.length} collaborator${
    activeUsers.length === 1 ? "" : "s"
  } online`;

  // The panel: you, then the same order as the stack.
  const everyone = [self, ...ordered];
  const needle = query.trim().toLowerCase();
  const listed = needle
    ? everyone.filter((user) => user.name.toLowerCase().includes(needle))
    : everyone;

  const statusOf = (user: PresenceUser) => {
    if (user.current) {
      return followers.length
        ? `You · ${followers.length} following you`
        : "You";
    }
    if (user.followingUserId === userId) return "Following you";
    const leader = nameOf(user.followingUserId);
    return leader ? `Following ${leader}` : "Active now";
  };

  // The top bar isn't a BoardUI scope, so this carries one (as the comments
  // panel does), with BoardUI's dark tokens on the dark canvas.
  return (
    <span className="board-presence bui-scope contents">
      <span className={cx("contents", dark && "dark")}>
      {followedUser && onStopFollowing ? (
        <FollowFrame user={followedUser} onStop={onStopFollowing} />
      ) : null}
      {state === "connected" ? (
        <Dropdown
          isOpen={open}
          onOpenChange={(next) => {
            setOpen(next);
            if (!next) setQuery("");
          }}
        >
          <DropdownTrigger
            aria-label={onlineLabel}
            className="board-presence-control bui group flex items-center rounded-full p-0.5"
          >
            <span className="flex items-center" title={error ?? undefined}>
              {stack.map((user, index) => (
                <span
                  key={user.id}
                  title={user.current ? `${user.name} (you)` : user.name}
                  className={cx(
                    "relative rounded-full",
                    index > 0 && "-ms-2",
                  )}
                  style={{ zIndex: stack.length - index, boxShadow: RING }}
                >
                  <PresenceAvatar user={user} size="stack" />
                  {user.id === followingUserId ? (
                    <span
                      className="absolute -right-0.5 -bottom-0.5 flex size-3.5 items-center justify-center rounded-full text-white"
                      style={{ background: user.color.solid, boxShadow: RING }}
                    >
                      <Eye className="size-2" aria-hidden />
                    </span>
                  ) : null}
                </span>
              ))}
              {hiddenCount > 0 ? (
                <span
                  className="board-presence-overflow relative -ms-2 flex h-8 min-w-8 items-center justify-center rounded-full bg-background-tertiary-default px-1.5 text-caption-1-semibold text-text-primary"
                  style={{ zIndex: 0, boxShadow: RING }}
                >
                  +{hiddenCount}
                </span>
              ) : null}
            </span>
          </DropdownTrigger>
          <DropdownPopover
            aria-label="Live collaborators"
            placement="bottom end"
            offset={8}
            className="w-[320px] overflow-hidden p-0"
            dialogClassName="gap-0"
          >
            <div className="flex max-h-[min(480px,calc(100vh-120px))] flex-col">
              <header className="flex items-center gap-2 px-4 pt-3.5 pb-3">
                <span className="relative flex size-2">
                  <span className="absolute inset-0 animate-ping rounded-full bg-emerald-400 opacity-60 motion-reduce:hidden" />
                  <span className="relative size-2 rounded-full bg-emerald-500" />
                </span>
                <h2 className="m-0 text-body-semibold text-text-primary">
                  Live collaborators
                </h2>
                <Counter className="ms-auto">
                  {activeUsers.length} online
                </Counter>
              </header>
              {activeUsers.length > SEARCH_THRESHOLD ? (
                <div className="px-3 pb-2">
                  <label className="flex h-8 items-center gap-2 rounded-lg border border-border-button-default bg-background-primary-default px-2.5 text-text-secondary focus-within:ring-2 focus-within:ring-border-focus-ring">
                    <Search className="size-3.5 shrink-0" aria-hidden />
                    <input
                      type="search"
                      value={query}
                      onChange={(event) => setQuery(event.target.value)}
                      onKeyDown={(event) => event.stopPropagation()}
                      placeholder="Find a collaborator"
                      aria-label="Find a collaborator"
                      className="m-0 min-w-0 flex-1 border-0 bg-transparent p-0 text-body-2-regular text-text-primary outline-none placeholder:text-text-placeholder"
                    />
                  </label>
                </div>
              ) : null}
              <ul
                className="m-0 flex min-h-0 list-none flex-col gap-0.5 overflow-y-auto border-t border-border-button-default p-1.5"
                aria-label="People on this board"
              >
                {listed.map((user) => {
                  const following = user.id === followingUserId;
                  return (
                    <li
                      key={user.id}
                      className={cx(
                        "flex items-center gap-3 rounded-xl px-2.5 py-2",
                        following
                          ? "bg-background-secondary-hover"
                          : "hover:bg-background-secondary-hover",
                      )}
                    >
                      <PresenceAvatar user={user} size="row" />
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="truncate text-body-medium text-text-primary">
                          {user.name}
                        </span>
                        <span className="truncate text-body-2-regular text-text-secondary">
                          {statusOf(user)}
                        </span>
                      </span>
                      {user.current || !onFollow || !onStopFollowing ? null : following ? (
                        <Button
                          type="button"
                          variant="secondary"
                          size="xs"
                          aria-label={`Stop following ${user.name}`}
                          onClick={() => {
                            onStopFollowing();
                            setOpen(false);
                          }}
                        >
                          Stop
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          variant="secondary"
                          size="xs"
                          leadingIcon={Eye}
                          aria-label={`Follow ${user.name}`}
                          title={`Follow ${user.name}'s view`}
                          onClick={() => {
                            onFollow(user.id);
                            setOpen(false);
                          }}
                        >
                          Follow
                        </Button>
                      )}
                    </li>
                  );
                })}
                {listed.length === 0 ? (
                  <li className="px-2.5 py-6 text-center text-body-2-regular text-text-secondary">
                    No one matches “{query.trim()}”.
                  </li>
                ) : null}
              </ul>
            </div>
          </DropdownPopover>
        </Dropdown>
      ) : null}
      {error ? (
        <span
          role="status"
          aria-live="polite"
          title={error}
          className="board-presence-sync max-w-32 truncate text-xs font-medium text-red-600"
        >
          Sync issue
        </span>
      ) : state !== "connected" ? (
        <span
          role="status"
          aria-live="polite"
          className="board-presence-sync inline-flex items-center gap-1.5 text-xs text-[var(--gray-11)]"
        >
          <Spinner size="xs" aria-hidden className="text-amber-500" />
          Reconnecting
        </span>
      ) : null}
      </span>
    </span>
  );
}

/**
 * While following someone, the canvas is framed in their colour with a tab
 * along the bottom edge saying whose view this is, and a red way out. The
 * button's white edge keeps it apart from red and pink leader colours.
 */
function FollowFrame({
  user,
  onStop,
}: {
  user: PresenceUser;
  onStop: () => void;
}) {
  return (
    <div
      className="board-follow-frame pointer-events-none fixed inset-0 z-[25]"
      style={{ "--follow-color": user.color.solid } as CSSProperties}
    >
      <div className="absolute inset-0 border-[3px] border-[var(--follow-color)]" />
      <div
        role="status"
        className="board-follow-banner pointer-events-auto absolute bottom-0 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-t-xl bg-[var(--follow-color)] py-1 ps-1.5 pe-1 text-xs font-medium text-white shadow-lg"
      >
        <PresenceAvatar
          user={user}
          size="pill"
          className="border-white"
        />
        <span>
          Following <strong className="font-semibold">{user.name}</strong>
        </span>
        <button
          type="button"
          className="board-presence-stop-follow inline-flex h-6 items-center gap-1 rounded-lg sf-danger-action border border-white/70 px-2 text-xs font-semibold outline-none focus-visible:ring-2 focus-visible:ring-white"
          aria-label={`Stop following ${user.name}`}
          onClick={onStop}
        >
          <X className="size-3.5" aria-hidden />
          Stop
        </button>
      </div>
    </div>
  );
}
