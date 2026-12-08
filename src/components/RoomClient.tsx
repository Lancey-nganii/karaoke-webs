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
  LogOut,
  Mic,
  MicOff,
  Music2,
  QrCode,
  Settings,
  Smartphone,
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
  RoomMicMode,
  RoomPlaybackState,
  RoomQueueItem,
  RoomStateResponse,
  RoomSummary,
  ScoreResult,
  SearchApiResponse,
  VideoCheckApiResponse,
} from "@/lib/types";
import { parseYouTubeInput } from "@/lib/youtube-url";
import { InviteQrModal } from "./InviteQrModal";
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
  const [showInviteQr, setShowInviteQr] = useState(false);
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
  const [waitingForRemoteScore, setWaitingForRemoteScore] = useState(false);
  const [guestAutoMicNeedsTap, setGuestAutoMicNeedsTap] = useState(false);
  const [micActionBusy, setMicActionBusy] = useState(false);
  const [micStatus, setMicStatus] = useState<MicStatus>("idle");
  const [micMessage, setMicMessage] = useState<string | null>(null);

  const micControllerRef = useRef<MicController | null>(null);
  const guestMicControllerRef = useRef<MicController | null>(null);
  const guestMicPrewarmedRef = useRef(false);
  const scorerRef = useRef<KaraokeTakeScorer | null>(null);
  const remoteScorerRef = useRef<KaraokeTakeScorer | null>(null);
  const remoteClockSecRef = useRef(0);
  const remoteLastTickMsRef = useRef<number | null>(null);
  const remoteScorerAttemptRef = useRef<string | null>(null);
  const submittedRemoteAttemptRef = useRef<string | null>(null);
  const lastCheckpointVoicedRef = useRef<number>(0);
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);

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
  const micMode: RoomMicMode = room?.micMode ?? "manual";
  const currentTrackAddedByName = room?.currentTrackAddedByName ?? null;
  const nextUpPickedByName = queue[0]?.addedByName ?? null;
  const activeMicMemberId = room?.activeMicMemberId ?? null;
  const activeMicName = room?.activeMicName ?? null;
  const isUsingRemoteMic = Boolean(activeMicMemberId !== null);
  const isMyPhoneMic = Boolean(!isHost && me && activeMicMemberId === me.id);
  const isNextQueuedByMe = Boolean(
    !isHost &&
      me &&
      micMode === "automatic" &&
      queue[0]?.addedByMemberId === me.id,
  );

  const isUsingRemoteMicRef = useRef(isUsingRemoteMic);
  isUsingRemoteMicRef.current = isUsingRemoteMic;
  const isMyPhoneMicRef = useRef(isMyPhoneMic);
  isMyPhoneMicRef.current = isMyPhoneMic;
  const roomPlaybackStateRef = useRef<RoomPlaybackState>(
    room?.currentPlaybackState ?? "idle",
  );
  roomPlaybackStateRef.current = room?.currentPlaybackState ?? "idle";
  const roomAttemptIdRef = useRef<string | null>(room?.currentAttemptId ?? null);
  roomAttemptIdRef.current = room?.currentAttemptId ?? null;
  const roomPendingScoreRef = useRef<{
    attemptId: string | null;
    result: ScoreResult | null;
  }>({
    attemptId: room?.pendingScoreAttemptId ?? null,
    result: room?.pendingScoreResult ?? null,
  });
  roomPendingScoreRef.current = {
    attemptId: room?.pendingScoreAttemptId ?? null,
    result: room?.pendingScoreResult ?? null,
  };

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
    async (useSince = false, dedupe = useSince) => {
      if (!roomsConfigured) {
        setLoading(false);
        setGateState({
          kind: "unconfigured",
          message: "Private rooms are unavailable right now.",
        });
        return;
      }

      if (dedupe && pollInFlightRef.current) {
        return;
      }
      if (dedupe) {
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
        if (dedupe) {
          pollInFlightRef.current = false;
        }
        setLoading(false);
      }
    },
    [code, initialInvite, roomsConfigured, applySnapshot],
  );

  // Initial load + adaptive polling while visible.
  useEffect(() => {
    void fetchRoomState(false);
  }, [fetchRoomState]);

  const isJoined = me !== null;
  useEffect(() => {
    if (!isJoined) {
      return;
    }

    let cancelled = false;
    let timer = 0;

    const getPollDelay = () => {
      if (isHost && waitingForRemoteScore) {
        return 350;
      }
      if (isMyPhoneMic && roomPlaybackStateRef.current === "playing") {
        const dur = currentTrackRef.current?.durationSec ?? 0;
        const nearEnd = dur > 0 && remoteClockSecRef.current >= dur - 12;
        return nearEnd ? 400 : 1000;
      }
      if (isUsingRemoteMic || isMyPhoneMic || isNextQueuedByMe) {
        return 1000;
      }
      return 2500;
    };

    const scheduleNext = (delayMs: number) => {
      window.clearTimeout(timer);
      timer = window.setTimeout(async () => {
        if (cancelled) {
          return;
        }
        if (!document.hidden) {
          const forceFull = isHost && waitingForRemoteScore;
          await fetchRoomState(!forceFull, true);
        }
        if (!cancelled) {
          scheduleNext(getPollDelay());
        }
      }, delayMs);
    };

    scheduleNext(isHost && waitingForRemoteScore ? 300 : getPollDelay());

    const onWake = () => {
      if (!document.hidden) {
        const forceFull = isHost && waitingForRemoteScore;
        void fetchRoomState(!forceFull, true);
      }
    };
    window.addEventListener("focus", onWake);
    document.addEventListener("visibilitychange", onWake);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      window.removeEventListener("focus", onWake);
      document.removeEventListener("visibilitychange", onWake);
    };
  }, [
    isJoined,
    isHost,
    isUsingRemoteMic,
    isMyPhoneMic,
    isNextQueuedByMe,
    waitingForRemoteScore,
    fetchRoomState,
  ]);

  // Initialize local mic controller for the host only when no remote phone mic is linked.
  useEffect(() => {
    if (!isHost || isUsingRemoteMic) {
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
  }, [isHost, isUsingRemoteMic]);

  // If a guest phone links while a host song was waiting on missing TV mic, start playing right away.
  useEffect(() => {
    if (
      isHost &&
      isUsingRemoteMic &&
      currentTrackRef.current &&
      !hasChosenMode &&
      nextCountdown === null
    ) {
      setHasChosenMode(true);
    }
  }, [isHost, isUsingRemoteMic, hasChosenMode, nextCountdown]);

  const stopMic = useCallback(() => {
    micControllerRef.current?.stop();
  }, []);

  const releaseWakeLock = useCallback(() => {
    const lock = wakeLockRef.current;
    wakeLockRef.current = null;
    if (lock) {
      void lock.release().catch(() => undefined);
    }
  }, []);

  const releaseGuestMicLocal = useCallback(() => {
    guestMicControllerRef.current?.stop();
    remoteScorerRef.current = null;
    remoteScorerAttemptRef.current = null;
    remoteLastTickMsRef.current = null;
    remoteClockSecRef.current = 0;
    releaseWakeLock();
  }, [releaseWakeLock]);

  const ensureGuestMicController = useCallback((): MicController => {
    if (guestMicControllerRef.current) {
      return guestMicControllerRef.current;
    }
    const controller = new MicController({
      onStatusChange: (status) => {
        if (status === "disconnected" && isMyPhoneMicRef.current) {
          void fetch(`/api/rooms/${encodeURIComponent(code)}/mic`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "release" }),
          })
            .then((res) => res.json() as Promise<RoomStateResponse>)
            .then((data) => {
              if (data.status === "ok") {
                applySnapshot(data);
              }
            })
            .catch(() => undefined);
        }
      },
      onMeasurement: (measurement: PitchFrameMeasurement) => {
        if (
          !isMyPhoneMicRef.current ||
          roomPlaybackStateRef.current !== "playing"
        ) {
          return;
        }
        const scorer = remoteScorerRef.current;
        const activeRemoteAttempt = roomAttemptIdRef.current;
        if (
          !scorer ||
          !activeRemoteAttempt ||
          scorer.attemptId !== activeRemoteAttempt
        ) {
          return;
        }
        const nowMs = performance.now();
        if (remoteLastTickMsRef.current === null) {
          remoteLastTickMsRef.current = nowMs;
        } else {
          const dtSec = Math.min(0.25, Math.max(0.005, (nowMs - remoteLastTickMsRef.current) / 1000));
          remoteLastTickMsRef.current = nowMs;
          remoteClockSecRef.current += dtSec;
        }
        scorer.pushFrame({
          attemptId: scorer.attemptId,
          videoId: scorer.videoId,
          playbackTimeSec: remoteClockSecRef.current,
          playbackState: "playing",
          pitchHz: measurement.pitchHz,
          clarity: measurement.clarity,
          rms: measurement.rms,
          clipped: measurement.clipped,
        });
      },
    });
    guestMicControllerRef.current = controller;
    return controller;
  }, [code, applySnapshot]);

  const prewarmGuestMicPermission = useCallback(() => {
    if (
      isHost ||
      guestMicPrewarmedRef.current ||
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      return;
    }
    guestMicPrewarmedRef.current = true;
    void navigator.mediaDevices
      .getUserMedia({ audio: true, video: false })
      .then((stream) => {
        for (const track of stream.getTracks()) {
          track.stop();
        }
      })
      .catch(() => {
        guestMicPrewarmedRef.current = false;
      });
  }, [isHost]);

  // Auto-activate guest mic when automatic mic passing hands the turn to this phone.
  useEffect(() => {
    if (isHost) {
      return;
    }
    if (!isMyPhoneMic) {
      setGuestAutoMicNeedsTap(false);
      releaseGuestMicLocal();
      return;
    }

    let cancelled = false;
    if (guestMicControllerRef.current?.isActive()) {
      guestMicControllerRef.current.resumeContext();
      setGuestAutoMicNeedsTap(false);
      return;
    }

    const controller = ensureGuestMicController();
    void controller.ensureStarted().then((ok) => {
      if (cancelled || !isMyPhoneMicRef.current) {
        return;
      }
      if (ok) {
        controller.resumeContext();
        setGuestAutoMicNeedsTap(false);
      } else {
        setGuestAutoMicNeedsTap(true);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [isHost, isMyPhoneMic, ensureGuestMicController, releaseGuestMicLocal]);

  useEffect(() => {
    return () => {
      guestMicControllerRef.current?.stop();
      guestMicControllerRef.current = null;
      releaseWakeLock();
    };
  }, [releaseWakeLock]);

  // Screen Wake Lock while phone is linked as active mic.
  useEffect(() => {
    if (!isMyPhoneMic || typeof navigator === "undefined") {
      releaseWakeLock();
      return;
    }

    const nav = navigator as Navigator & {
      wakeLock?: {
        request: (
          type: "screen",
        ) => Promise<{ release: () => Promise<void> }>;
      };
    };
    if (!nav.wakeLock) {
      return;
    }

    let cancelled = false;
    const acquire = async () => {
      try {
        const sentinel = await nav.wakeLock!.request("screen");
        if (cancelled) {
          void sentinel.release().catch(() => undefined);
          return;
        }
        wakeLockRef.current = sentinel;
      } catch {
        // Ignore wake lock errors when battery saver or browser blocks it.
      }
    };
    void acquire();

    const onVis = () => {
      if (!document.hidden && isMyPhoneMicRef.current && !wakeLockRef.current) {
        void acquire();
      }
    };
    document.addEventListener("visibilitychange", onVis);

    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVis);
      releaseWakeLock();
    };
  }, [isMyPhoneMic, releaseWakeLock]);

  const handleClaimPhoneMic = useCallback(async () => {
    if (isHost || micActionBusy) {
      return;
    }
    unlockCelebrationAudio();
    setMicActionBusy(true);
    setSearchFeedback(null);
    try {
      const controller = ensureGuestMicController();
      const ok = await controller.ensureStarted();
      if (!ok) {
        setSearchFeedback({
          isError: true,
          message:
            "Allow microphone access on your phone to use it as the mic.",
        });
        return;
      }
      controller.resumeContext();

      const res = await fetch(`/api/rooms/${encodeURIComponent(code)}/mic`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "claim" }),
      });
      const data = (await res.json()) as RoomStateResponse & {
        message?: string;
      };
      if (data.status === "ok") {
        applySnapshot(data);
      } else {
        releaseGuestMicLocal();
        setSearchFeedback({
          isError: true,
          message: data.message || "Could not switch mic right now.",
        });
      }
    } catch {
      releaseGuestMicLocal();
      setSearchFeedback({
        isError: true,
        message: "Could not switch mic right now.",
      });
    } finally {
      setMicActionBusy(false);
    }
  }, [
    isHost,
    micActionBusy,
    ensureGuestMicController,
    code,
    applySnapshot,
    releaseGuestMicLocal,
  ]);

  const handleUnlinkMic = useCallback(async () => {
    if (micActionBusy) {
      return;
    }
    setMicActionBusy(true);
    try {
      const res = await fetch(`/api/rooms/${encodeURIComponent(code)}/mic`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "release" }),
      });
      const data = (await res.json()) as RoomStateResponse & {
        message?: string;
      };
      if (data.status === "ok") {
        applySnapshot(data);
      } else if (data.message) {
        setSearchFeedback({ isError: true, message: data.message });
      }
      if (!isHost) {
        releaseGuestMicLocal();
      }
    } catch {
      setSearchFeedback({
        isError: true,
        message: "Could not unlink the microphone right now.",
      });
    } finally {
      setMicActionBusy(false);
    }
  }, [micActionBusy, code, applySnapshot, isHost, releaseGuestMicLocal]);

  const syncHostPatch = useCallback(
    async (patch: {
      isLocked?: boolean;
      rotateInvite?: boolean;
      micMode?: RoomMicMode;
      currentTrack?: KaraokeTrack | null;
      currentAttemptId?: string | null;
      currentPlaybackState?: RoomPlaybackState;
      lastScore?: number | null;
      lastScoreTitle?: string | null;
      clearActiveMic?: boolean;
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

  const resetHostAttempt = useCallback(
    (track: KaraokeTrack, existingAttemptId?: string | null) => {
      const nextAttemptId = existingAttemptId || createAttemptId();
      finalizedAttemptRef.current = null;
      activeAttemptRef.current = nextAttemptId;
      const remoteActive = isUsingRemoteMicRef.current;
      const micReady =
        remoteActive || Boolean(micControllerRef.current?.isActive());
      if (!remoteActive && micReady) {
        micControllerRef.current?.resumeContext();
      }
      setAttemptId(nextAttemptId);
      setScoreResult(null);
      setNextCountdown(null);
      setWaitingForRemoteScore(false);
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
      if (!micReady && !remoteActive) {
        void micControllerRef.current?.ensureStarted().then((ok) => {
          if (activeAttemptRef.current === nextAttemptId && ok) {
            micControllerRef.current?.resumeContext();
            setHasChosenMode(true);
          }
        });
      }
    },
    [],
  );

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
      setWaitingForRemoteScore(false);
      return;
    }

    resetHostAttempt(track, roomAttemptIdRef.current);
  }, [isHost, currentVideoId, resetHostAttempt]);

  // Guest remote scorer lifecycle synchronized to host's room attempt and playback state.
  const roomAttemptId = room?.currentAttemptId ?? null;
  const roomPlaybackState = room?.currentPlaybackState ?? "idle";
  useEffect(() => {
    const track = currentTrackRef.current;
    if (!isMyPhoneMic || !track || !roomAttemptId) {
      remoteScorerRef.current = null;
      remoteScorerAttemptRef.current = null;
      remoteLastTickMsRef.current = null;
      remoteClockSecRef.current = 0;
      lastCheckpointVoicedRef.current = 0;
      return;
    }

    if (remoteScorerAttemptRef.current !== roomAttemptId) {
      remoteScorerAttemptRef.current = roomAttemptId;
      remoteClockSecRef.current = 0;
      remoteLastTickMsRef.current = null;
      submittedRemoteAttemptRef.current = null;
      lastCheckpointVoicedRef.current = 0;
      remoteScorerRef.current = new KaraokeTakeScorer({
        attemptId: roomAttemptId,
        videoId: track.videoId,
        durationSec: track.durationSec,
      });
    }

    if (roomPlaybackState !== "playing") {
      remoteLastTickMsRef.current = null;
    }

    if (
      roomPlaybackState === "ended" &&
      remoteScorerRef.current &&
      submittedRemoteAttemptRef.current !== roomAttemptId
    ) {
      submittedRemoteAttemptRef.current = roomAttemptId;
      const finalized = remoteScorerRef.current.finalize();
      const url = `/api/rooms/${encodeURIComponent(code)}`;
      const payload = JSON.stringify({ result: finalized, isFinal: true });
      const sendScore = async () => {
        const res = await fetch(url, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: payload,
        });
        if (!res.ok && res.status >= 500) {
          throw new Error(`HTTP ${res.status}`);
        }
        const data = (await res.json()) as RoomStateResponse;
        if (data.status === "ok") {
          applySnapshot(data);
        }
      };
      void sendScore().catch(() => {
        window.setTimeout(() => {
          void sendScore().catch(() => undefined);
        }, 400);
      });
    }
  }, [
    isMyPhoneMic,
    roomAttemptId,
    currentVideoId,
    roomPlaybackState,
    code,
    applySnapshot,
  ]);

  // Periodically upload live scorable checkpoints while singing so the host has a score cached at 0ms when the song ends.
  useEffect(() => {
    if (
      !isMyPhoneMic ||
      !roomAttemptId ||
      !currentVideoId ||
      roomPlaybackState !== "playing"
    ) {
      return;
    }
    const timer = window.setInterval(() => {
      const scorer = remoteScorerRef.current;
      if (!scorer || scorer.attemptId !== roomAttemptId) {
        return;
      }
      if (submittedRemoteAttemptRef.current === roomAttemptId) {
        return;
      }
      const voiced = scorer.getVoicedDurationSec();
      if (voiced <= 0 || voiced === lastCheckpointVoicedRef.current) {
        return;
      }
      const previewResult = scorer.preview();
      if (!previewResult.scorable) {
        return;
      }
      lastCheckpointVoicedRef.current = voiced;
      void fetch(`/api/rooms/${encodeURIComponent(code)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ result: previewResult, isFinal: false }),
      }).catch(() => undefined);
    }, 3000);
    return () => window.clearInterval(timer);
  }, [isMyPhoneMic, roomAttemptId, currentVideoId, roomPlaybackState, code]);

  const startHostTrackLocally = useCallback(
    async (track: KaraokeTrack) => {
      if (!isHost) {
        return;
      }
      unlockCelebrationAudio();
      const isAutoMode = room?.micMode === "automatic";
      const nextRemoteActive = isAutoMode ? false : isUsingRemoteMicRef.current;
      isUsingRemoteMicRef.current = nextRemoteActive;
      const micAlreadyActive =
        nextRemoteActive || Boolean(micControllerRef.current?.isActive());
      if (!nextRemoteActive && micAlreadyActive) {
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
          ? {
              ...prev,
              currentTrack: track,
              currentTrackAddedByMemberId: me?.id ?? null,
              currentTrackAddedByName: me?.displayName ?? null,
              currentAttemptId: nextAttemptId,
              currentPlaybackState: "ready",
              pendingScoreAttemptId: null,
              pendingScoreResult: null,
              ...(isAutoMode
                ? { activeMicMemberId: null, activeMicName: null }
                : {}),
            }
          : prev,
      );
      setAttemptId(nextAttemptId);
      setScoreResult(null);
      setNextCountdown(null);
      setWaitingForRemoteScore(false);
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
        currentAttemptId: nextAttemptId,
        currentPlaybackState: "ready",
      });
      const [ok] = await Promise.all([
        micPromise ?? Promise.resolve(false),
        syncPromise,
      ]);
      if (activeAttemptRef.current === nextAttemptId && ok) {
        if (!isUsingRemoteMicRef.current) {
          micControllerRef.current?.resumeContext();
        }
        setHasChosenMode(true);
      }
    },
    [isHost, me?.id, me?.displayName, room?.micMode, syncHostPatch],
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

      if (micMode === "automatic") {
        prewarmGuestMicPermission();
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
    const remoteActive = isUsingRemoteMicRef.current;
    const micPromise =
      withCountdown || remoteActive
        ? undefined
        : micControllerRef.current?.ensureStarted();
    const nextAttemptId = createAttemptId();
    setRoomBusy(true);
    try {
      const res = await fetch(
        `/api/rooms/${encodeURIComponent(code)}/queue/${itemIdStr}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "play_now", attemptId: nextAttemptId }),
        },
      );
      const data = (await res.json()) as RoomStateResponse;
      if (data.status === "ok" && data.room.currentTrack) {
        const nextTrack = data.room.currentTrack;
        const nextRemoteActive = data.room.activeMicMemberId !== null;
        isUsingRemoteMicRef.current = nextRemoteActive;
        const resolvedAttempt = data.room.currentAttemptId || nextAttemptId;
        finalizedAttemptRef.current = null;
        activeAttemptRef.current = resolvedAttempt;
        lastSyncedVideoIdRef.current = nextTrack.videoId;
        lastSyncedPlaybackStateRef.current = "ready";
        setAttemptId(resolvedAttempt);
        setScoreResult(null);
        setWaitingForRemoteScore(false);
        setMicMessage(null);
        setHasChosenMode(false);
        playbackClockRef.current = {
          attemptId: resolvedAttempt,
          videoId: nextTrack.videoId,
          timeSec: 0,
          state: "unstarted",
        };
        scorerRef.current = new KaraokeTakeScorer({
          attemptId: resolvedAttempt,
          videoId: nextTrack.videoId,
          durationSec: nextTrack.durationSec,
        });
        applySnapshot(data);
        if (withCountdown) {
          setNextCountdown(3);
        } else if (nextRemoteActive) {
          setNextCountdown(null);
          setHasChosenMode(true);
        } else {
          setNextCountdown(null);
          if (micControllerRef.current?.isActive()) {
            micControllerRef.current.resumeContext();
            setHasChosenMode(true);
          } else {
            const ok = await (
              micPromise ??
              micControllerRef.current?.ensureStarted() ??
              Promise.resolve(false)
            );
            if (activeAttemptRef.current === resolvedAttempt && ok) {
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
      if (micMode === "automatic") {
        prewarmGuestMicPermission();
      }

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

      if (isUsingRemoteMicRef.current) {
        const pending = roomPendingScoreRef.current;
        if (pending.attemptId === endedAttemptId && pending.result?.scorable) {
          setWaitingForRemoteScore(false);
          setScoreResult(pending.result);
          const patch: {
            currentPlaybackState: RoomPlaybackState;
            lastScore?: number;
            lastScoreTitle?: string | null;
          } = { currentPlaybackState: "ended" };
          if (pending.result.totalScore !== null) {
            patch.lastScore = pending.result.totalScore;
            patch.lastScoreTitle = currentTrackRef.current?.title ?? null;
          }
          lastSyncedPlaybackStateRef.current = "ended";
          void syncHostPatch(patch);
        } else {
          if (lastSyncedPlaybackStateRef.current !== "ended") {
            lastSyncedPlaybackStateRef.current = "ended";
            void syncHostPatch({ currentPlaybackState: "ended" });
          }
          setWaitingForRemoteScore(true);
        }
        return;
      }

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

  // When host is waiting for the linked phone's score, surface it right away on arrival (or fallback after 6s).
  const pendingScoreAttemptId = room?.pendingScoreAttemptId ?? null;
  const pendingScoreResult = room?.pendingScoreResult ?? null;
  useEffect(() => {
    if (
      !isHost ||
      pendingScoreAttemptId !== activeAttemptRef.current ||
      !pendingScoreResult
    ) {
      return;
    }
    const isReplacingFallback =
      scoreResult !== null &&
      !scoreResult.scorable &&
      scoreResult.reason === "mic_unavailable" &&
      scoreResult.attemptId === activeAttemptRef.current;

    if (waitingForRemoteScore || isReplacingFallback) {
      setWaitingForRemoteScore(false);
      setScoreResult(pendingScoreResult);
    }
  }, [
    isHost,
    waitingForRemoteScore,
    scoreResult,
    pendingScoreAttemptId,
    pendingScoreResult,
  ]);

  useEffect(() => {
    if (!isHost || !waitingForRemoteScore) {
      return;
    }
    const timer = window.setTimeout(() => {
      setWaitingForRemoteScore(false);
      const existing = roomPendingScoreRef.current;
      if (existing.attemptId === activeAttemptRef.current && existing.result) {
        setScoreResult(existing.result);
        return;
      }
      setScoreResult({
        attemptId: activeAttemptRef.current,
        videoId: currentTrackRef.current?.videoId ?? "",
        scorable: false,
        totalScore: null,
        steadinessScore: null,
        clarityScore: null,
        voicedDurationSec: 0,
        phraseCount: 0,
        segmentCount: 0,
        clippedRatio: 0,
        reason: "mic_unavailable",
        message: "Phone mic did not send a score in time.",
        explanation: "",
      });
    }, 6000);
    return () => window.clearTimeout(timer);
  }, [isHost, waitingForRemoteScore]);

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
        if (isUsingRemoteMicRef.current) {
          setHasChosenMode(true);
        } else if (micControllerRef.current?.isActive()) {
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
    setShowInviteQr(true);
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopiedInvite(true);
      window.setTimeout(() => setCopiedInvite(false), 2000);
    } catch {
      setCopiedInvite(false);
    }
  };

  const handleLeaveRoom = async () => {
    releaseGuestMicLocal();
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
              {members.length} {members.length === 1 ? "person" : "people"} ·{" "}
              {micMode === "automatic" ? "Auto mic" : "Manual mic"}
            </span>
          </div>

          <div className="btn-row">
            {isHost ? (
              <>
                {isUsingRemoteMic && !currentTrack && (
                  <>
                    <span className="status-pill status-pill--mic">
                      <Smartphone size={14} aria-hidden="true" />
                      <span>Mic: {activeMicName}</span>
                    </span>
                    <button
                      type="button"
                      className="btn-ghost"
                      disabled={micActionBusy || roomBusy}
                      onClick={() => {
                        void handleUnlinkMic();
                      }}
                    >
                      <MicOff size={14} aria-hidden="true" />
                      <span>Unlink Mic</span>
                    </button>
                  </>
                )}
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
                        <QrCode size={15} aria-hidden="true" />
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
              <>
                {isMyPhoneMic ? (
                  <>
                    <span className="status-pill status-pill--mic">
                      <span className="mic-dot" aria-hidden="true" />
                      <span>Using as Mic</span>
                    </span>
                    <button
                      type="button"
                      className="btn-secondary"
                      disabled={micActionBusy || roomBusy}
                      onClick={() => {
                        void handleUnlinkMic();
                      }}
                    >
                      <MicOff size={15} aria-hidden="true" />
                      <span>Unlink Mic</span>
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="btn-primary"
                    disabled={micActionBusy || roomBusy}
                    onClick={() => {
                      void handleClaimPhoneMic();
                    }}
                  >
                    <Mic size={15} aria-hidden="true" />
                    <span>Use as Mic</span>
                  </button>
                )}
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={roomBusy}
                  onClick={handleLeaveRoom}
                >
                  <LogOut size={15} aria-hidden="true" />
                  <span>Leave</span>
                </button>
              </>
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
          !isUsingRemoteMic &&
          !currentTrack &&
          (micStatus === "denied" ||
            micStatus === "unavailable" ||
            micStatus === "disconnected") && (
            <div className="notice-bar notice-bar--error" role="status">
              <span className="notice-lead">
                <AlertCircle size={16} aria-hidden="true" />
                <span>
                  No microphone on this device. Enable your mic, or join on a
                  phone and tap Use as Mic.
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

        {!isHost && isMyPhoneMic && guestAutoMicNeedsTap && (
          <div className="notice-bar" role="status">
            <span className="notice-lead">
              <Mic size={16} aria-hidden="true" />
              <span>
                It&apos;s your turn to sing! Tap to turn on your phone mic.
              </span>
            </span>
            <div className="notice-actions">
              <button
                type="button"
                className="btn-primary"
                onClick={() => {
                  unlockCelebrationAudio();
                  const controller = ensureGuestMicController();
                  void controller.ensureStarted().then((ok) => {
                    if (ok) {
                      controller.resumeContext();
                      setGuestAutoMicNeedsTap(false);
                    }
                  });
                }}
              >
                <Mic size={15} aria-hidden="true" />
                <span>Turn On Mic</span>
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
            remoteMicName={activeMicName}
            pickedByName={currentTrackAddedByName}
            remoteMicHint="No microphone on this device. Enable your mic, or join on a phone and tap Use as Mic."
            onUnlinkRemoteMic={
              isUsingRemoteMic
                ? () => {
                    void handleUnlinkMic();
                  }
                : undefined
            }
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
                <UpNextCountdown
                  secondsLeft={nextCountdown}
                  pickedByName={currentTrackAddedByName ?? nextUpPickedByName}
                />
              ) : waitingForRemoteScore ? (
                <div
                  className="viewport-countdown"
                  role="status"
                  aria-live="polite"
                >
                  <p className="celebration-short-note calculating-score-label">
                    Calculating score...
                  </p>
                </div>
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
            onRetryPlayback={() => {
              if (currentTrack) {
                void startHostTrackLocally(currentTrack);
              }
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
                  ? `${currentTrack.artist} · ${
                      currentTrackAddedByName
                        ? `Picked by ${currentTrackAddedByName}`
                        : "Playing on host screen"
                    }`
                  : "Search below to add a song to Up Next."}
              </p>
            </div>

            {activeMicName && !isMyPhoneMic && (
              <span className="status-pill">Mic: {activeMicName}</span>
            )}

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
          micMode={micMode}
          members={members}
          activeMicMemberId={activeMicMemberId}
          busy={roomBusy || micActionBusy}
          onToggleLock={async () => {
            setRoomBusy(true);
            await syncHostPatch({ isLocked: !room.isLocked });
            setRoomBusy(false);
          }}
          onChangeMicMode={async (nextMode) => {
            if (nextMode === micMode) {
              return;
            }
            setRoomBusy(true);
            await syncHostPatch({ micMode: nextMode });
            setRoomBusy(false);
          }}
          onRotateLink={async () => {
            setRoomBusy(true);
            await syncHostPatch({ rotateInvite: true });
            setRoomBusy(false);
          }}
          onUnlinkMic={() => {
            void handleUnlinkMic();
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

      {isHost && showInviteQr && inviteUrl && (
        <InviteQrModal
          inviteUrl={inviteUrl}
          onClose={() => setShowInviteQr(false)}
        />
      )}
    </div>
  );
}
