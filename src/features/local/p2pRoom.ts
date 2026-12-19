import type { Point, SketchElement } from "../../types/element";
import type { SceneBounds } from "../collaboration/presence";
import { TURN_SERVERS } from "../../config";

/**
 * Live collaboration, browser to browser over WebRTC (Trystero). Peers find
 * each other through public Nostr relays; board content and images go
 * directly between browsers, encrypted, and never reach a server.
 */

const APP_ID = "react-trystero-dexie/v1";
/** How long stopping waits for the "session ended" message to go out. */
const END_TIMEOUT_MS = 1500;
/** How long to wait for a peer to send an image file. */
const ASSET_TIMEOUT_MS = 60_000;

export type PeerBatch = { upserts: SketchElement[]; deletedIds: string[] };
export type PeerSnapshot = { name: string; elements: SketchElement[] };
export type PeerPresence = {
  name: string;
  color: string;
  cursor: Point | null;
  /** The peer id of whoever this person follows, if anyone. */
  followingUserId?: string | null;
  /** The part of the board on their screen, sent while someone follows them. */
  bounds?: SceneBounds | null;
  /** They started this session: when they stop it, it ends for everyone. */
  host?: boolean;
};

export type LocalRoomHandlers = {
  /** A peer sent its whole board (it just met us). */
  onSnapshot: (snapshot: PeerSnapshot, peerId: string) => void;
  onBatch: (batch: PeerBatch, peerId: string) => void;
  onPresence: (presence: PeerPresence, peerId: string) => void;
  onPeersChange: (peerIds: string[]) => void;
  /** The person who started the session stopped it. */
  onEnded: (peerId: string) => void;
  /**
   * Someone found the room but no connection to them worked: a network or
   * browser that blocks direct connections, with no TURN server to relay.
   */
  onConnectFailed: (turnConfigured: boolean) => void;
  /** Called when a peer joins, so we can send it our board. */
  snapshotForPeer: () => PeerSnapshot;
  /** A peer asked for an image file we have; null if we don't have it. */
  assetForPeer: (assetId: string) => Promise<Blob | null>;
};

export type LocalRoom = {
  /** This browser's id in the room: what peers follow it by. */
  selfId: string;
  /** Tells everyone the session is over (the host stopping it). */
  endSession: () => Promise<void>;
  /**
   * Tells everyone this page is going away (closed or reloaded), so they
   * needn't wait for the connection to time out. Best effort.
   */
  sayGoodbye: () => void;
  sendBatch: (batch: PeerBatch) => void;
  sendPresence: (presence: PeerPresence) => void;
  /** Asks one peer for an image file. Rejects if it doesn't have it. */
  requestAsset: (
    assetId: string,
    mimeType: string,
    peerId: string,
  ) => Promise<Blob>;
  leave: () => void;
};

/**
 * Per room, resolves once the last join has left. Trystero refuses a second
 * join of a room this page is still in, which happens when an effect
 * re-runs (React's development double mount, or a quick remount).
 */
const departures = new Map<string, Promise<void>>();

/**
 * Joins `roomId`, after any earlier join of it in this page has left.
 * Trystero is loaded only here, so pages and tests that never collaborate
 * don't load it.
 */
export async function joinLocalRoom(
  roomId: string,
  handlers: LocalRoomHandlers,
): Promise<LocalRoom> {
  const previous = departures.get(roomId) ?? Promise.resolve();
  let departed!: () => void;
  const departure = new Promise<void>((resolve) => (departed = resolve));
  const queued = previous.then(() => departure);
  departures.set(roomId, queued);
  const forget = () => {
    departed();
    if (departures.get(roomId) === queued) departures.delete(roomId);
  };
  await previous;

  let room: Awaited<ReturnType<typeof import("trystero")["joinRoom"]>>;
  try {
    const { joinRoom } = await import("trystero");
    room = joinRoom(
      {
        appId: APP_ID,
        ...(TURN_SERVERS.length > 0 ? { turnConfig: TURN_SERVERS } : {}),
      },
      roomId,
    );
  } catch (failure) {
    forget();
    throw failure;
  }
  // Action names are short on purpose: Trystero limits them to 12 bytes.
  const snapshot = room.makeAction<PeerSnapshot>("snapshot");
  const batch = room.makeAction<PeerBatch>("batch");
  const presence = room.makeAction<PeerPresence>("presence");
  const end = room.makeAction<{ ended: true }>("end");
  const bye = room.makeAction<{ bye: true }>("bye");
  // Files travel as bytes: Trystero hands binary data over as an
  // ArrayBuffer, whatever was sent.
  const asset = room.makeAction<string, ArrayBuffer>("asset", {
    kind: "request",
  });
  const peers = new Set<string>();
  const report = () => handlers.onPeersChange([...peers]);

  const unsubscribe = [
    snapshot.onMessage((data, context) =>
      handlers.onSnapshot(data, context.peerId),
    ),
    batch.onMessage((data, context) => handlers.onBatch(data, context.peerId)),
    presence.onMessage((data, context) =>
      handlers.onPresence(data, context.peerId),
    ),
    end.onMessage((_data, context) => handlers.onEnded(context.peerId)),
    room.onError((error) => {
      if (error.code === "peer-connect-failed") {
        handlers.onConnectFailed(error.turnConfigured);
      }
    }),
    bye.onMessage((_data, context) => {
      if (peers.delete(context.peerId)) report();
    }),
    asset.onRequest(async (assetId) => {
      const blob = await handlers.assetForPeer(assetId);
      if (!blob) throw new Error("No such image.");
      return blob.arrayBuffer();
    }),
    room.onPeerJoin(({ peerId }) => {
      peers.add(peerId);
      report();
      void snapshot
        .send(handlers.snapshotForPeer(), { target: peerId })
        .catch(() => undefined);
    }),
    room.onPeerLeave(({ peerId }) => {
      peers.delete(peerId);
      report();
    }),
  ];

  const { peerId: selfId } = await room.getSelf();

  return {
    selfId,
    endSession: async () => {
      if (peers.size === 0) return;
      await Promise.race([
        end.send({ ended: true }).catch(() => undefined),
        new Promise((resolve) => setTimeout(resolve, END_TIMEOUT_MS)),
      ]);
    },
    sayGoodbye: () => {
      if (peers.size > 0) void bye.send({ bye: true }).catch(() => undefined);
    },
    sendBatch: (data) => {
      if (peers.size > 0) void batch.send(data).catch(() => undefined);
    },
    sendPresence: (data) => {
      if (peers.size > 0) void presence.send(data).catch(() => undefined);
    },
    requestAsset: async (assetId, mimeType, peerId) => {
      const bytes = await asset.request(assetId, {
        target: peerId,
        timeoutMs: ASSET_TIMEOUT_MS,
      });
      return new Blob([bytes], { type: mimeType });
    },
    leave: () => {
      unsubscribe.forEach((stop) => stop());
      void room
        .leave()
        .catch(() => undefined)
        .finally(forget);
    },
  };
}
