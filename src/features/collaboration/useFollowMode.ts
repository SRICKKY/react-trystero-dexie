import { useCallback, useEffect, useRef, useState } from "react";
import { gooeyToast as toast } from "goey-toast";
import type { CanvasEngine } from "../canvas/engine/CanvasEngine";
import { useBoardPresence } from "./presence";
import { fitSceneBoundsToViewport, wouldCreateFollowCycle } from "./followMode";

const LEADER_PRESENCE_GRACE_MS = 3000;

type Props = {
  boardId: string;
  userId: string;
  engine: CanvasEngine | null;
  /** Tells peers whom we follow, so the leader sends its view. */
  setFollowTarget: (userId: string | null) => void;
};

export function useFollowMode({
  boardId,
  userId,
  engine,
  setFollowTarget,
}: Props) {
  const participants = useBoardPresence(boardId, userId);
  const [followingUserId, setFollowingUserId] = useState<string | null>(null);
  const followingRef = useRef<string | null>(null);
  const followingNameRef = useRef<string | null>(null);
  const lastBoundsKey = useRef<string | null>(null);
  const missingLeaderTimerRef = useRef<number | null>(null);
  const participantsRef = useRef(participants);
  participantsRef.current = participants;

  const stopFollowing = useCallback(
    (notify = false) => {
      const followedName = followingNameRef.current ?? "collaborator";
      const wasFollowing = followingRef.current !== null;
      if (missingLeaderTimerRef.current !== null) {
        window.clearTimeout(missingLeaderTimerRef.current);
        missingLeaderTimerRef.current = null;
      }
      if (followingRef.current) engine?.interruptCameraAnimation(false);
      followingRef.current = null;
      followingNameRef.current = null;
      lastBoundsKey.current = null;
      setFollowingUserId(null);
      setFollowTarget(null);
      if (notify && wasFollowing) {
        toast.success(`Stopped following ${followedName}.`);
      }
    },
    [engine, setFollowTarget],
  );

  const follow = useCallback(
    (leaderUserId: string) => {
      if (wouldCreateFollowCycle(userId, leaderUserId, participants)) {
        toast.error("Can't follow: that would create a follow loop.");
        return false;
      }
      const leaderName =
        participants
          .find((participant) => participant.userId === leaderUserId)
          ?.name?.trim() || "collaborator";
      if (missingLeaderTimerRef.current !== null) {
        window.clearTimeout(missingLeaderTimerRef.current);
        missingLeaderTimerRef.current = null;
      }
      // No toast here: the follow frame (BoardPresenceMenu) says whose view
      // this is for as long as it lasts.
      followingRef.current = leaderUserId;
      followingNameRef.current = leaderName;
      lastBoundsKey.current = null;
      setFollowingUserId(leaderUserId);
      setFollowTarget(leaderUserId);
      return true;
    },
    [participants, setFollowTarget, userId],
  );

  useEffect(() => {
    if (!followingUserId) return;
    const leaderStillPresent = participants.some(
      (participant) => participant.userId === followingUserId,
    );
    if (leaderStillPresent) {
      if (missingLeaderTimerRef.current !== null) {
        window.clearTimeout(missingLeaderTimerRef.current);
        missingLeaderTimerRef.current = null;
      }
      return;
    }
    if (missingLeaderTimerRef.current === null) {
      const missingUserId = followingUserId;
      missingLeaderTimerRef.current = window.setTimeout(() => {
        missingLeaderTimerRef.current = null;
        if (
          followingRef.current !== missingUserId ||
          participantsRef.current.some(
            (participant) => participant.userId === missingUserId,
          )
        ) {
          return;
        }
        const followedName = followingNameRef.current ?? "collaborator";
        stopFollowing();
        toast.success(`Stopped following ${followedName} because they left.`);
      }, LEADER_PRESENCE_GRACE_MS);
    }
  }, [followingUserId, participants, stopFollowing]);

  useEffect(
    () => () => {
      if (missingLeaderTimerRef.current !== null) {
        window.clearTimeout(missingLeaderTimerRef.current);
      }
    },
    [],
  );

  useEffect(() => {
    if (!engine || !followingUserId) return;
    const applyBounds = () => {
      const leader = participants.find(
        (participant) =>
          participant.userId === followingUserId && participant.bounds,
      );
      if (!leader?.bounds) return;
      const key = [
        leader.bounds.x1,
        leader.bounds.y1,
        leader.bounds.x2,
        leader.bounds.y2,
        engine.viewport.width,
        engine.viewport.height,
      ].join(":");
      if (lastBoundsKey.current === key) return;
      lastBoundsKey.current = key;
      const target = fitSceneBoundsToViewport(leader.bounds, engine.viewport);
      if (target) engine.animateCameraTo(target);
    };
    applyBounds();
    return engine.on("viewport", applyBounds);
  }, [engine, followingUserId, participants]);

  useEffect(() => {
    if (!engine) return;
    return engine.on("camera_input", () => {
      if (followingRef.current) stopFollowing();
    });
  }, [engine, stopFollowing]);

  return {
    followingUserId,
    follow,
    stopFollowing: () => stopFollowing(true),
  };
}
