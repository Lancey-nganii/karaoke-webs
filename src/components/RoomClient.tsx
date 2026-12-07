"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Check,
  Copy,
  LogOut,
  Mic,
  Music2,
  Settings,
  Users,
} from "lucide-react";
import { formatDuration } from "@/lib/duration";
import { unlockCelebrationAudio } from "@/lib/scoring/celebration-sound";
import { MicController, type MicStatus } from "@/lib/scoring/mic-controller";
import type { PitchFrameMeasurement } from "@/lib/scoring/mpm";
import {
  KaraokeTakeScorer,
  type PlayerPlaybackState,
} from "@/lib/scoring/scorer";
import type {
  KaraokeTrack,
  RoomMember,
  RoomPlaybackState,
  RoomQueueItem,
  RoomStateResponse,
  RoomSummary,
  ScoreResult,
  SearchApiResponse,
  VideoCheckApiResponse,
} from "@/lib/types";
import { parseYouTubeInput } from "@/lib/youtube-url";
import { MobileMiniBar } from "./MobileMiniBar";
import { BrandLogo, NavRail, type AppView } from "./NavRail";
import { QueueRail, type DisplayQueueItem } from "./QueueRail";
import { RoomSettingsModal } from "./RoomSettingsModal";
import { ScoreModal } from "./ScoreModal";
import { SearchBar } from "./SearchBar";
import { SongCard } from "./SongCard";
import { UpNextCountdown } from "./UpNextCountdown";
import { YouTubeStage } from "./YouTubeStage";

interface RoomClientProps {
  code: string;
  initialInvite: string;
  roomsConfigured: boolean;
}

function createAttemptId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `room_att_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function RoomClient({
  code,
  initialInvite,
  roomsConfigured,
}: RoomClientProps) {
  const router = useRouter();
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const togglePlayPauseRef = useRef<() => void>(() => undefined);
  const previousViewBeforeStageRef = useRef<AppView>("discover");

  const [loading, setLoading] = useState(true);
  const [room, setRoom] = useState<RoomSummary | null>(null);
  const [inviteToken, setInviteToken] = useState<string | undefined>(undefined);
  const [me, setMe] = useState<RoomMember | null>(null);
  const [members, setMembers] = useState<RoomMember[]>([]);
  const [queue, setQueue] = useState<RoomQueueItem[]>([]);

  const [gateState, setGateState] = useState<{
    kind:
      | "none"
      | "invite_valid"
      | "invite_required"
      | "removed"
      | "not_found"
      | "unconfigured"
      | "error";
    roomName?: string;
    isLocked?: boolean;
    message?: string;
  }>({ kind: roomsConfigured ? "none" : "unconfigured" });

  const [guestName, setGuestName] = useState("");
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);

  const [activeView, setActiveView] = useState<AppView>("discover");
  const [showSettings, setShowSettings] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [roomBusy, setRoomBusy] = useState(false);

  const [query, setQuery] = useState("");
  const [isSearching, setIsSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<KaraokeTrack[] | null>(
    null,
  );
  const [searchFeedback, setSearchFeedback] = useState<{
    isError: boolean;
    message: string;
  } | null>(null);

  // Host-only local YouTube stage + mic scorer
  const [attemptId, setAttemptId] = useState("init");
  const [hasChosenMode, setHasChosenMode] = useState(false);
  const [scoreResult, setScoreResult] = useState<ScoreResult | null>(null);
  const [nextCountdown, setNextCountdown] = useState<number | null>(null);
  const [micStatus, setMicStatus] = useState<MicStatus>("idle");
  const [micMessage, setMicMessage] = useState<string | null>(null);

  const micControllerRef = useRef<MicController | null>(null);
  const scorerRef = useRef<KaraokeTakeScorer | null>(null);
  const playbackClockRef = useRef<{
    attemptId: string;
    videoId: string;
    timeSec: number;
    state: PlayerPlaybackState;
  }>({ attemptId: "init", videoId: "", timeSec: 0, state: "unstarted" });

  const versionRef = useRef<number | null>(null);
  const hasRoomRef = useRef(false);
  const pollInFlightRef = useRef(false);
  const lastSyncedVideoIdRef = useRef<string | null>(null);
  const lastSyncedPlaybackStateRef = useRef<RoomPlaybackState>("idle");
  const activeAttemptRef = useRef(attemptId);
  activeAttemptRef.current = attemptId;
  const hasChosenModeRef = useRef(hasChosenMode);
  hasChosenModeRef.current = hasChosenMode;
  const queueRef = useRef(queue);
  queueRef.current = queue;
  const finalizedAttemptRef = useRef<string | null>(null);
  const currentTrackRef = useRef<KaraokeTrack | null>(null);
  currentTrackRef.current = room?.currentTrack ?? null;
  const isHost = me?.role === "host";

  const applySnapshot = useCallback(
    (snap: Extract<RoomStateResponse, { status: "ok" }>) => {
      versionRef.current = snap.room.version;
      hasRoomRef.current = true;
      setRoom((prev) => {
        const prevTrack = prev?.currentTrack ?? null;
        const nextTrack = snap.room.currentTrack ?? null;
        const sameTrack =
          prevTrack !== null &&
          nextTrack !== null &&
          prevTrack.videoId === nextTrack.videoId &&
          prevTrack.title === nextTrack.title &&
          prevTrack.artist === nextTrack.artist &&
          prevTrack.durationSec === nextTrack.durationSec;
        return sameTrack ? { ...snap.room, currentTrack: prevTrack } : snap.room;
      });
      setInviteToken(snap.inviteToken);
      setMe(snap.me);
      setMembers(snap.members);
      setQueue(snap.queue);
      setGateState({ kind: "none" });
    },
    [],
  );

  const fetchRoomState = useCallback(
    async (useSince = false) => {
      if (!roomsConfigured) {
        setLoading(false);
        setGateState({
          kind: "unconfigured",
          message: "Private rooms are unavailable right now.",
        });
        return;
      }

      if (useSince && pollInFlightRef.current) {
        return;
      }
      if (useSince) {
        pollInFlightRef.current = true;
      }

      const params = new URLSearchParams();
      if (useSince && versionRef.current !== null) {
        params.set("since", String(versionRef.current));
      } else if (initialInvite) {
        params.set("invite", initialInvite);
      }

      const qs = params.toString();
      try {
        const res = await fetch(
          `/api/rooms/${encodeURIComponent(code)}${qs ? `?${qs}` : ""}`,
          { cache: "no-store" },
        );
        const data = (await res.json()) as RoomStateResponse;

        if (data.status === "ok") {
          applySnapshot(data);
        } else if (data.status === "unchanged") {
          // Keep current state cleanly.
        } else if (data.status === "invite_valid") {
          setGateState({
            kind: "invite_valid",
            roomName: data.roomName,
            isLocked: data.isLocked,
          });
        } else {
          hasRoomRef.current = false;
          setRoom(null);
          setMe(null);
          setGateState({
            kind: data.status,
            message: data.message,
          });
        }
      } catch {
        if (!hasRoomRef.current) {
          setGateState({
            kind: "error",
            message: "Could not load this room right now.",
          });
        }
      } finally {
        if (useSince) {
          pollInFlightRef.current = false;
        }
        setLoading(false);
      }
    },
    [code, initialInvite, roomsConfigured, applySnapshot],
  );

  // Initial load + conditional polling every 2.5s while visible.
  useEffect(() => {
    void fetchRoomState(false);
  }, [fetchRoomState]);

  const isJoined = me !== null;
  useEffect(() => {
    if (!isJoined) {
      return;
    }

    const timer = window.setInterval(() => {
      if (!document.hidden) {
        void fetchRoomState(true);
      }
    }, 2500);

    const onWake = () => {
      if (!document.hidden) {
        void fetchRoomState(true);
      }
    };
    window.addEventListener("focus", onWake);
    document.addEventListener("visibilitychange", onWake);

    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", onWake);
      document.removeEventListener("visibilitychange", onWake);
    };
  }, [isJoined, fetchRoomState]);

  // Initialize local mic controller for the host only.
  useEffect(() => {
    if (!isHost) {
      micControllerRef.current?.stop();
      return;
    }

    const controller = new MicController({
      onStatusChange: (status, detail) => {
        setMicStatus(status);
        setMicMessage(detail ?? null);
      },
      onMeasurement: (measurement: PitchFrameMeasurement) => {
        const scorer = scorerRef.current;
        const clock = playbackClockRef.current;
        if (
          scorer &&
          hasChosenModeRef.current &&
          clock.attemptId === scorer.attemptId
        ) {
          scorer.pushFrame({
            attemptId: clock.attemptId,
            videoId: clock.videoId,
            playbackTimeSec: clock.timeSec,
            playbackState: clock.state,
            pitchHz: measurement.pitchHz,
            clarity: measurement.clarity,
            rms: measurement.rms,
            clipped: measurement.clipped,
          });
        }
      },
    });
    micControllerRef.current = controller;
    void controller.ensureStarted();

    return () => {
      controller.stop();
      micControllerRef.current = null;
    };
  }, [isHost]);

  const stopMic = useCallback(() => {
    micControllerRef.current?.stop();
  }, []);

  const syncHostPatch = useCallback(
    async (patch: {
      isLocked?: boolean;
      rotateInvite?: boolean;
      currentTrack?: KaraokeTrack | null;
      currentPlaybackState?: RoomPlaybackState;
      lastScore?: number | null;
      lastScoreTitle?: string | null;
    }) => {
      try {
        const res = await fetch(`/api/rooms/${encodeURIComponent(code)}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(patch),
        });
        const data = (await res.json()) as RoomStateResponse;
        if (data.status === "ok") {
          applySnapshot(data);
        }
      } catch {
        // Ignore transient sync failures; next poll reconciles.
      }
    },
    [code, applySnapshot],
  );

  const resetHostAttempt = useCallback((track: KaraokeTrack) => {
    const nextAttemptId = createAttemptId();
    finalizedAttemptRef.current = null;
    activeAttemptRef.current = nextAttemptId;
    const micReady = Boolean(micControllerRef.current?.isActive());
    if (micReady) {
      micControllerRef.current?.resumeContext();
    }
    setAttemptId(nextAttemptId);
    setScoreResult(null);
    setNextCountdown(null);
    setMicMessage(null);
    setHasChosenMode(micReady);
    lastSyncedPlaybackStateRef.current = "ready";
    playbackClockRef.current = {
      attemptId: nextAttemptId,
      videoId: track.videoId,
      timeSec: 0,
      state: "unstarted",
    };
    scorerRef.current = new KaraokeTakeScorer({
      attemptId: nextAttemptId,
      videoId: track.videoId,
      durationSec: track.durationSec,
    });
    if (!micReady) {
      void micControllerRef.current?.ensureStarted().then((ok) => {
        if (activeAttemptRef.current === nextAttemptId && ok) {
          micControllerRef.current?.resumeContext();
          setHasChosenMode(true);
        }
      });
    }
  }, []);

  // Whenever host's currentTrack changes from initial room state, reset local attempt/scorer.
  const currentTrack = room?.currentTrack ?? null;
  const currentVideoId = currentTrack?.videoId ?? null;
  useEffect(() => {
    if (!isHost) {
      return;
    }
    if (lastSyncedVideoIdRef.current === currentVideoId) {
      return;
    }
    lastSyncedVideoIdRef.current = currentVideoId;

    const track = currentTrackRef.current;
    if (!track) {
      scorerRef.current = null;
      return;
    }

    resetHostAttempt(track);
  }, [isHost, currentVideoId, resetHostAttempt]);

  const startHostTrackLocally = useCallback(
    async (track: KaraokeTrack) => {
      if (!isHost) {
        return;
      }
      unlockCelebrationAudio();
      const micAlreadyActive = Boolean(micControllerRef.current?.isActive());
      if (micAlreadyActive) {
        micControllerRef.current?.resumeContext();
      }
      const micPromise = micAlreadyActive
        ? Promise.resolve(true)
        : micControllerRef.current?.ensureStarted();
      const nextAttemptId = createAttemptId();
      finalizedAttemptRef.current = null;
      activeAttemptRef.current = nextAttemptId;
      lastSyncedVideoIdRef.current = track.videoId;
      lastSyncedPlaybackStateRef.current = "ready";
      setRoom((prev) =>
        prev
          ? { ...prev, currentTrack: track, currentPlaybackState: "ready" }
          : prev,
      );
      setAttemptId(nextAttemptId);
      setScoreResult(null);
      setNextCountdown(null);
      setMicMessage(null);
      setHasChosenMode(micAlreadyActive);
      playbackClockRef.current = {
        attemptId: nextAttemptId,
        videoId: track.videoId,
        timeSec: 0,
        state: "unstarted",
      };
      scorerRef.current = new KaraokeTakeScorer({
        attemptId: nextAttemptId,
        videoId: track.videoId,
        durationSec: track.durationSec,
      });

      const syncPromise = syncHostPatch({
        currentTrack: track,
        currentPlaybackState: "ready",
      });
      const [ok] = await Promise.all([
        micPromise ?? Promise.resolve(false),
        syncPromise,
      ]);
      if (activeAttemptRef.current === nextAttemptId && ok) {
        micControllerRef.current?.resumeContext();
        setHasChosenMode(true);
      }
    },
    [isHost, syncHostPatch],
  );

  const handleJoinSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (joining || !initialInvite) {
      return;
    }
    setJoining(true);
    setJoinError(null);

    try {
      const res = await fetch(`/api/rooms/${encodeURIComponent(code)}/join`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          invite: initialInvite,
          displayName: guestName.trim() || "Guest",
        }),
      });
      const data = (await res.json()) as RoomStateResponse & {
        message?: string;
      };
      if (data.status === "ok") {
        applySnapshot(data);
        // Strip invite token from address bar immediately.
        window.history.replaceState(null, "", `/room/${code}`);
      } else {
        setJoinError(data.message || "Could not join this room.");
      }
    } catch {
      setJoinError("Could not join this room right now.");
    } finally {
      setJoining(false);
    }
  };

  const handleSearchSubmit = async () => {
    const trimmed = query.trim();
    if (!trimmed || isSearching) {
      return;
    }

    const parsed = parseYouTubeInput(trimmed);
    setIsSearching(true);
    setSearchFeedback(null);

    try {
      if (parsed.kind !== "search_query") {
        const res = await fetch(
          `/api/video?input=${encodeURIComponent(trimmed)}`,
        );
        const data = (await res.json()) as VideoCheckApiResponse;
        if (data.allowed && data.track) {
          setSearchResults([data.track]);
        } else {
          setSearchResults([]);
          setSearchFeedback({ isError: true, message: data.message });
        }
        return;
      }

      const res = await fetch(
        `/api/search?q=${encodeURIComponent(trimmed)}&opm=0`,
      );
      const data = (await res.json()) as SearchApiResponse;
      setSearchResults(data.results);
      if (data.status !== "ok" && data.message) {
        setSearchFeedback({
          isError: data.status === "error",
          message: data.message,
        });
      }
    } catch {
      setSearchResults([]);
      setSearchFeedback({
        isError: true,
        message: "Search couldn't complete right now. Please try again.",
      });
    } finally {
      setIsSearching(false);
    }
  };

  const queuedMap = useMemo(() => {
    const map = new Map<string, RoomQueueItem>();
    for (const item of queue) {
      map.set(item.track.videoId, item);
    }
    return map;
  }, [queue]);

  const handleQueueToggle = async (track: KaraokeTrack) => {
    if (roomBusy) {
      return;
    }
    setRoomBusy(true);
    setSearchFeedback(null);
    try {
      const existing = queuedMap.get(track.videoId);
      if (existing) {
        if (isHost || existing.addedByMemberId === me?.id) {
          const res = await fetch(
            `/api/rooms/${encodeURIComponent(code)}/queue/${existing.id}`,
            { method: "DELETE" },
          );
          const data = (await res.json()) as RoomStateResponse;
          if (data.status === "ok") {
            applySnapshot(data);
          }
        }
        return;
      }

      const res = await fetch(
        `/api/rooms/${encodeURIComponent(code)}/queue`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ videoId: track.videoId }),
        },
      );
      const data = (await res.json()) as {
        allowed?: boolean;
        message?: string;
        snapshot?: Extract<RoomStateResponse, { status: "ok" }>;
      };
      if (data.allowed && data.snapshot) {
        applySnapshot(data.snapshot);
      } else if (data.message) {
        setSearchFeedback({ isError: true, message: data.message });
      }
    } catch {
      setSearchFeedback({
        isError: true,
        message: "Could not update the queue right now.",
      });
    } finally {
      setRoomBusy(false);
    }
  };

  const handleQueuePlayNow = async (
    itemIdStr: string,
    options?: { force?: boolean; withCountdown?: boolean },
  ) => {
    const force = options?.force ?? false;
    const withCountdown = options?.withCountdown ?? false;
    if (!isHost || (!force && roomBusy)) {
      return;
    }
    unlockCelebrationAudio();
    const micPromise = withCountdown
      ? undefined
      : micControllerRef.current?.ensureStarted();
    setRoomBusy(true);
    try {
      const res = await fetch(
        `/api/rooms/${encodeURIComponent(code)}/queue/${itemIdStr}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "play_now" }),
        },
      );
      const data = (await res.json()) as RoomStateResponse;
      if (data.status === "ok" && data.room.currentTrack) {
        const nextTrack = data.room.currentTrack;
        const nextAttemptId = createAttemptId();
        finalizedAttemptRef.current = null;
        activeAttemptRef.current = nextAttemptId;
        lastSyncedVideoIdRef.current = nextTrack.videoId;
        lastSyncedPlaybackStateRef.current = "ready";
        setAttemptId(nextAttemptId);
        setScoreResult(null);
        setMicMessage(null);
        setHasChosenMode(false);
        playbackClockRef.current = {
          attemptId: nextAttemptId,
          videoId: nextTrack.videoId,
          timeSec: 0,
          state: "unstarted",
        };
        scorerRef.current = new KaraokeTakeScorer({
          attemptId: nextAttemptId,
          videoId: nextTrack.videoId,
          durationSec: nextTrack.durationSec,
        });
        applySnapshot(data);
        if (withCountdown) {
          setNextCountdown(3);
        } else {
          setNextCountdown(null);
          if (micControllerRef.current?.isActive()) {
            micControllerRef.current.resumeContext();
            setHasChosenMode(true);
          } else {
            const ok = await (micPromise ?? Promise.resolve(false));
            if (activeAttemptRef.current === nextAttemptId && ok) {
              micControllerRef.current?.resumeContext();
              setHasChosenMode(true);
            }
          }
        }
      } else {
        if (data.status === "ok") {
          applySnapshot(data);
        }
      }
    } catch {
      // Ignore transient queue failures.
    } finally {
      setRoomBusy(false);
    }
  };

  const handleQueueMove = async (
    itemIdStr: string,
    direction: "up" | "down",
  ) => {
    if (!isHost || roomBusy) {
      return;
    }
    setRoomBusy(true);
    try {
      const res = await fetch(
        `/api/rooms/${encodeURIComponent(code)}/queue/${itemIdStr}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: direction === "up" ? "move_up" : "move_down",
          }),
        },
      );
      const data = (await res.json()) as RoomStateResponse;
      if (data.status === "ok") {
        applySnapshot(data);
      }
    } finally {
      setRoomBusy(false);
    }
  };

  const handleQueueRemove = async (itemIdStr: string) => {
    if (roomBusy) {
      return;
    }
    setRoomBusy(true);
    try {
      const res = await fetch(
        `/api/rooms/${encodeURIComponent(code)}/queue/${itemIdStr}`,
        { method: "DELETE" },
      );
      const data = (await res.json()) as RoomStateResponse;
      if (data.status === "ok") {
        applySnapshot(data);
      }
    } finally {
      setRoomBusy(false);
    }
  };

  const handleQueueClear = async () => {
    if (!isHost || roomBusy) {
      return;
    }
    setRoomBusy(true);
    try {
      const res = await fetch(
        `/api/rooms/${encodeURIComponent(code)}/queue`,
        { method: "DELETE" },
      );
      const data = (await res.json()) as RoomStateResponse;
      if (data.status === "ok") {
        applySnapshot(data);
      }
    } finally {
      setRoomBusy(false);
    }
  };

  const handlePlaybackTick = useCallback(
    (
      tickAttemptId: string,
      videoId: string,
      timeSec: number,
      state: PlayerPlaybackState,
    ) => {
      if (tickAttemptId !== activeAttemptRef.current) {
        return;
      }
      playbackClockRef.current = {
        attemptId: tickAttemptId,
        videoId,
        timeSec,
        state,
      };

      const mapped: RoomPlaybackState =
        state === "playing"
          ? "playing"
          : state === "paused"
            ? "paused"
            : state === "ended"
              ? "ended"
              : state === "buffering"
                ? lastSyncedPlaybackStateRef.current === "idle"
                  ? "ready"
                  : lastSyncedPlaybackStateRef.current
                : "ready";

      if (isHost && lastSyncedPlaybackStateRef.current !== mapped) {
        lastSyncedPlaybackStateRef.current = mapped;
        void syncHostPatch({ currentPlaybackState: mapped });
      }
    },
    [isHost, syncHostPatch],
  );

  const finalizeHostTake = useCallback(
    (endedAttemptId: string) => {
      if (
        !isHost ||
        endedAttemptId !== activeAttemptRef.current ||
        finalizedAttemptRef.current === endedAttemptId
      ) {
        return;
      }
      finalizedAttemptRef.current = endedAttemptId;
      const scorer = scorerRef.current;
      if (scorer) {
        const res = scorer.finalize();
        setScoreResult(res);
        if (res.scorable && res.totalScore !== null) {
          void syncHostPatch({
            currentPlaybackState: "ended",
            lastScore: res.totalScore,
            lastScoreTitle: currentTrackRef.current?.title ?? null,
          });
        }
      } else {
        const upcoming = queueRef.current[0];
        if (upcoming) {
          void playQueueItemRef.current(String(upcoming.id), {
            force: true,
            withCountdown: true,
          });
        }
      }
    },
    [isHost, syncHostPatch],
  );

  const playQueueItemRef = useRef(handleQueuePlayNow);
  playQueueItemRef.current = handleQueuePlayNow;

  const handleScoreComplete = useCallback(() => {
    setScoreResult(null);
    const upcoming = queueRef.current[0];
    if (upcoming) {
      void playQueueItemRef.current(String(upcoming.id), {
        force: true,
        withCountdown: true,
      });
    }
  }, []);

  useEffect(() => {
    if (!isHost || nextCountdown === null) {
      return;
    }
    const timer = window.setTimeout(() => {
      if (nextCountdown > 1) {
        setNextCountdown(nextCountdown - 1);
      } else {
        setNextCountdown(null);
        if (!currentTrackRef.current) {
          return;
        }
        if (micControllerRef.current?.isActive()) {
          micControllerRef.current.resumeContext();
          setHasChosenMode(true);
        } else {
          const attemptSnapshot = activeAttemptRef.current;
          void (async () => {
            const ok = await micControllerRef.current?.ensureStarted();
            if (activeAttemptRef.current === attemptSnapshot && ok) {
              micControllerRef.current?.resumeContext();
              setHasChosenMode(true);
            }
          })();
        }
      }
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [isHost, nextCountdown]);

  const inviteUrl = useMemo(() => {
    if (!inviteToken || typeof window === "undefined") {
      return "";
    }
    return `${window.location.origin}/room/${code}?invite=${encodeURIComponent(inviteToken)}`;
  }, [code, inviteToken]);

  const handleCopyInvite = async () => {
    if (!inviteUrl) {
      return;
    }
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopiedInvite(true);
      window.setTimeout(() => setCopiedInvite(false), 2000);
    } catch {
      setCopiedInvite(false);
    }
  };

  const handleLeaveRoom = async () => {
    setScoreResult(null);
    setNextCountdown(null);
    setRoomBusy(true);
    try {
      await fetch(`/api/rooms/${encodeURIComponent(code)}/leave`, {
        method: "POST",
      });
    } finally {
      router.push("/");
    }
  };

  const handleEndRoom = async () => {
    if (!isHost || roomBusy) {
      return;
    }
    setScoreResult(null);
    setNextCountdown(null);
    setRoomBusy(true);
    try {
      await fetch(`/api/rooms/${encodeURIComponent(code)}`, {
        method: "DELETE",
      });
    } finally {
      stopMic();
      router.push("/");
    }
  };

  const displayQueueItems: DisplayQueueItem[] = useMemo(
    () =>
      queue.map((item) => ({
        id: String(item.id),
        track: item.track,
        addedByName: item.addedByName,
        canRemove: isHost || item.addedByMemberId === me?.id,
      })),
    [queue, isHost, me?.id],
  );

  // Loading or Gate Screens
  if (loading) {
    return (
      <div className="doc-shell">
        <div className="gate-center">
          <BrandLogo />
          <p className="gate-copy">Opening room...</p>
        </div>
      </div>
    );
  }

  if (gateState.kind === "invite_valid") {
    return (
      <div className="doc-shell">
        <div className="gate-center">
          <div className="dialog-card">
            <div className="dialog-head">
              <Users size={22} color="#D9944A" aria-hidden="true" />
              <h1>{gateState.roomName || "Private Room"}</h1>
            </div>

            {gateState.isLocked ? (
              <>
                <p className="dialog-copy">
                  The host locked this room. Ask them to unlock it before
                  joining.
                </p>
                <div className="modal-actions">
                  <Link href="/" className="btn-secondary">
                    Back to VideOK
                  </Link>
                </div>
              </>
            ) : (
              <>
                <p className="dialog-copy">
                  Enter your name to search karaoke songs and add them to the
                  room&apos;s Up Next queue.
                </p>
                <form onSubmit={handleJoinSubmit} className="dialog-form">
                  <label className="field-label">
                    <span>Your name</span>
                    <input
                      type="text"
                      className="field-input"
                      maxLength={32}
                      value={guestName}
                      onChange={(e) => setGuestName(e.target.value)}
                      placeholder="Guest"
                      autoFocus
                    />
                  </label>
                  {joinError && (
                    <div className="notice-bar notice-bar--error" role="alert">
                      <span>{joinError}</span>
                    </div>
                  )}
                  <div
                    className="modal-actions"
                    style={{ justifyContent: "flex-end" }}
                  >
                    <Link href="/" className="btn-secondary">
                      Cancel
                    </Link>
                    <button
                      type="submit"
                      className="btn-primary"
                      disabled={joining}
                    >
                      <span>{joining ? "Joining..." : "Join Room"}</span>
                    </button>
                  </div>
                </form>
              </>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (gateState.kind !== "none" || !room || !me) {
    return (
      <div className="doc-shell">
        <div className="gate-center">
          <div className="dialog-card">
            <h1 className="dialog-title">Room unavailable</h1>
            <p className="dialog-copy">
              {gateState.message ||
                "You need a valid invite link from the host to enter this room."}
            </p>
            <div className="modal-actions">
              <Link href="/" className="btn-primary" style={{ textDecoration: "none" }}>
                Back to VideOK
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const isStageView = isHost && activeView === "stage";

  return (
    <div className={`app-shell ${isStageView ? "app-shell--stage" : ""}`}>
      <NavRail
        activeView={activeView}
        queueCount={queue.length}
        showStage={isHost}
        roomCode={room.code}
        onSelectView={(next) => {
          if (next === "stage" && activeView !== "stage") {
            previousViewBeforeStageRef.current = activeView;
          }
          setActiveView(next);
        }}
      />

      <main
        className={`center-main ${isStageView ? "center-main--stage" : ""}`}
      >
        <header className="room-topbar">
          <div className="room-topbar-left">
            <span className="room-live-dot" aria-hidden="true" />
            <h1 className="room-topbar-title">{room.name}</h1>
            <span className="room-topbar-count tabular">
              {members.length} {members.length === 1 ? "person" : "people"}
            </span>
          </div>

          <div className="btn-row">
            {isHost ? (
              <>
                {inviteUrl && (
                  <button
                    type="button"
                    className={copiedInvite ? "btn-secondary" : "btn-primary"}
                    onClick={handleCopyInvite}
                  >
                    {copiedInvite ? (
                      <>
                        <Check size={15} aria-hidden="true" />
                        <span>Link Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy size={15} aria-hidden="true" />
                        <span>Copy Invite Link</span>
                      </>
                    )}
                  </button>
                )}
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setShowSettings(true)}
                >
                  <Settings size={15} aria-hidden="true" />
                  <span>Manage</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                className="btn-secondary"
                disabled={roomBusy}
                onClick={handleLeaveRoom}
              >
                <LogOut size={15} aria-hidden="true" />
                <span>Leave</span>
              </button>
            )}
          </div>
        </header>

        {!isStageView && (
          <SearchBar
            inputRef={searchInputRef}
            value={query}
            isLoading={isSearching}
            onChange={(val) => {
              setQuery(val);
              if (!val.trim()) {
                setSearchResults(null);
                setSearchFeedback(null);
              }
            }}
            onSubmit={handleSearchSubmit}
            onClear={() => {
              setQuery("");
              setSearchResults(null);
              setSearchFeedback(null);
            }}
          />
        )}

        {isHost &&
          !currentTrack &&
          (micStatus === "denied" ||
            micStatus === "unavailable" ||
            micStatus === "disconnected") && (
            <div className="notice-bar notice-bar--error" role="status">
              <span className="notice-lead">
                <AlertCircle size={16} aria-hidden="true" />
                <span>
                  {micMessage ||
                    "Microphone access is required to sing and score."}
                </span>
              </span>
              <div className="notice-actions">
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => {
                    unlockCelebrationAudio();
                    void micControllerRef.current?.ensureStarted();
                  }}
                >
                  <Mic size={15} aria-hidden="true" />
                  <span>Enable Mic</span>
                </button>
              </div>
            </div>
          )}

        {searchFeedback && (
          <div
            className={`notice-bar ${searchFeedback.isError ? "notice-bar--error" : ""}`}
            role="status"
          >
            <span className="notice-lead">
              <AlertCircle size={16} aria-hidden="true" />
              <span>{searchFeedback.message}</span>
            </span>
          </div>
        )}

        {isHost ? (
          <YouTubeStage
            track={currentTrack}
            attemptId={attemptId}
            volume={85}
            isFullStage={isStageView}
            hasChosenMode={hasChosenMode}
            micStatus={micStatus}
            micMessage={micMessage}
            hasNextInQueue={queue.length > 0}
            hasAlternateVersions={(searchResults || []).some(
              (t) => t.videoId !== currentTrack?.videoId,
            )}
            searchQuery={query}
            stageOverlay={
              scoreResult ? (
                <ScoreModal
                  result={scoreResult}
                  onComplete={handleScoreComplete}
                />
              ) : null
            }
            viewportOverlay={
              nextCountdown !== null ? (
                <UpNextCountdown secondsLeft={nextCountdown} />
              ) : null
            }
            onStartWithMic={async () => {
              if (!currentTrack) {
                return;
              }
              unlockCelebrationAudio();
              const attemptSnapshot = activeAttemptRef.current;
              const ok = await micControllerRef.current?.ensureStarted();
              if (activeAttemptRef.current !== attemptSnapshot) {
                return;
              }
              if (ok) {
                micControllerRef.current?.resumeContext();
                setScoreResult(null);
                setNextCountdown(null);
                setHasChosenMode(true);
              }
            }}
            onToggleFullStage={() => {
              if (activeView === "stage") {
                setActiveView(previousViewBeforeStageRef.current || "discover");
              } else {
                previousViewBeforeStageRef.current = activeView;
                setActiveView("stage");
              }
            }}
            onTryAnotherVersion={() => {
              const alt = (searchResults || []).find(
                (t) => t.videoId !== currentTrack?.videoId,
              );
              if (alt) {
                void startHostTrackLocally(alt);
              }
            }}
            onNextInQueue={() => {
              if (queue.length > 0) {
                void handleQueuePlayNow(String(queue[0].id));
              }
            }}
            onPlaybackTick={handlePlaybackTick}
            onVideoEnded={finalizeHostTake}
            onPlayerBroken={() => {
              stopMic();
              scorerRef.current = null;
            }}
            registerTogglePlayPause={(fn) => {
              togglePlayPauseRef.current = fn;
            }}
          />
        ) : (
          <section className="guest-now-playing" aria-label="Now playing on host screen">
            <div className="song-thumb">
              {currentTrack?.thumbnailUrl ? (
                <img
                  src={currentTrack.thumbnailUrl}
                  alt=""
                  width={96}
                  height={54}
                />
              ) : (
                <Music2 size={20} color="#D9944A" aria-hidden="true" />
              )}
              {currentTrack && (
                <span className="song-thumb-duration tabular">
                  {formatDuration(currentTrack.durationSec)}
                </span>
              )}
            </div>

            <div className="song-info">
              <h2 className="song-title">
                {currentTrack ? currentTrack.title : "No song playing yet"}
              </h2>
              <p className="song-meta">
                {currentTrack
                  ? `${currentTrack.artist} · Playing on host screen`
                  : "Search below to add a song to Up Next."}
              </p>
            </div>

            {room.lastScore !== null && (
              <span className="status-pill status-pill--ready tabular">
                Last score: {room.lastScore}/100
              </span>
            )}
          </section>
        )}

        {activeView === "queue" && (
          <QueueRail
            items={displayQueueItems}
            canManageOrder={isHost}
            canClear={isHost}
            isActiveMobilePanel
            busy={roomBusy}
            onPlayNow={isHost ? handleQueuePlayNow : undefined}
            onMove={isHost ? handleQueueMove : undefined}
            onRemove={handleQueueRemove}
            onClear={isHost ? handleQueueClear : undefined}
          />
        )}

        {activeView === "discover" && (
          <section aria-label="Room song search">
            {isSearching ? (
              <div className="skeleton-list" aria-label="Searching karaoke videos">
                <div className="skeleton-card" />
                <div className="skeleton-card" />
                <div className="skeleton-card" />
              </div>
            ) : searchResults !== null && searchResults.length > 0 ? (
              <>
                <div className="section-head">
                  <h2 className="section-title">Results</h2>
                  <span className="section-sub tabular">
                    {searchResults.length}{" "}
                    {searchResults.length === 1 ? "song" : "songs"}
                  </span>
                </div>
                <div className="song-list" style={{ marginTop: 12 }}>
                  {searchResults.map((track) => (
                    <SongCard
                      key={track.videoId}
                      track={track}
                      isQueued={queuedMap.has(track.videoId)}
                      isActive={currentTrack?.videoId === track.videoId}
                      allowPlayNow={isHost}
                      busy={roomBusy}
                      onQueueToggle={handleQueueToggle}
                      onSingNow={
                        isHost
                          ? (chosen) => {
                              void startHostTrackLocally(chosen);
                            }
                          : undefined
                      }
                    />
                  ))}
                </div>
              </>
            ) : searchResults === null && (!isHost || !currentTrack) ? (
              <div className="welcome-panel">
                <h2 className="welcome-title">
                  {isHost ? "Ready when you are" : "Pick the next song"}
                </h2>
                <p className="welcome-copy">
                  {isHost
                    ? "Copy the invite link above for friends, or search any karaoke song to sing."
                    : "Search any song or artist and tap Queue to send it to the host screen."}
                </p>
              </div>
            ) : null}
          </section>
        )}
      </main>

      {!isStageView && (
        <QueueRail
          items={displayQueueItems}
          canManageOrder={isHost}
          canClear={isHost}
          busy={roomBusy}
          onPlayNow={isHost ? handleQueuePlayNow : undefined}
          onMove={isHost ? handleQueueMove : undefined}
          onRemove={handleQueueRemove}
          onClear={isHost ? handleQueueClear : undefined}
        />
      )}

      {!isStageView && isHost && (
        <MobileMiniBar
          track={currentTrack}
          onOpenStage={() => setActiveView("stage")}
        />
      )}

      {isHost && showSettings && (
        <RoomSettingsModal
          roomName={room.name}
          inviteUrl={inviteUrl}
          isLocked={room.isLocked}
          members={members}
          busy={roomBusy}
          onToggleLock={async () => {
            setRoomBusy(true);
            await syncHostPatch({ isLocked: !room.isLocked });
            setRoomBusy(false);
          }}
          onRotateLink={async () => {
            setRoomBusy(true);
            await syncHostPatch({ rotateInvite: true });
            setRoomBusy(false);
          }}
          onRemoveMember={async (memberId) => {
            setRoomBusy(true);
            try {
              const res = await fetch(
                `/api/rooms/${encodeURIComponent(code)}/members/${memberId}`,
                { method: "DELETE" },
              );
              const data = (await res.json()) as RoomStateResponse;
              if (data.status === "ok") {
                applySnapshot(data);
              }
            } finally {
              setRoomBusy(false);
            }
          }}
          onEndRoom={handleEndRoom}
          onClose={() => setShowSettings(false)}
        />
      )}
    </div>
  );
}
