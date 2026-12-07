"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, ExternalLink, Mic, Users } from "lucide-react";
import { buildExternalYouTubeSearchUrl } from "@/lib/brand";
import { filterLocalCatalog } from "@/lib/catalog";
import { unlockCelebrationAudio } from "@/lib/scoring/celebration-sound";
import { MicController, type MicStatus } from "@/lib/scoring/mic-controller";
import type { PitchFrameMeasurement } from "@/lib/scoring/mpm";
import {
  KaraokeTakeScorer,
  type PlayerPlaybackState,
} from "@/lib/scoring/scorer";
import {
  loadHiddenVideoIds,
  loadQueue,
  loadRecents,
  loadVolume,
  saveHiddenVideoIds,
  saveQueue,
  saveRecents,
  saveVolume,
} from "@/lib/storage";
import type {
  KaraokeTrack,
  QueueItem,
  ScoreResult,
  SearchApiResponse,
  VideoCheckApiResponse,
} from "@/lib/types";
import { parseYouTubeInput } from "@/lib/youtube-url";
import { CreateRoomModal } from "./CreateRoomModal";
import { MobileMiniBar } from "./MobileMiniBar";
import { NavRail, type AppView } from "./NavRail";
import { QueueRail, type DisplayQueueItem } from "./QueueRail";
import { ScoreModal } from "./ScoreModal";
import { SearchBar } from "./SearchBar";
import { SongCard } from "./SongCard";
import { UpNextCountdown } from "./UpNextCountdown";
import { YouTubeStage } from "./YouTubeStage";

function createAttemptId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `att_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

interface VideOkAppProps {
  initialCatalog: KaraokeTrack[];
}

export function VideOkApp({ initialCatalog }: VideOkAppProps) {
  const router = useRouter();
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const togglePlayPauseRef = useRef<() => void>(() => undefined);
  const previousViewBeforeStageRef = useRef<AppView>("discover");

  const [activeView, setActiveView] = useState<AppView>("discover");
  const [showCreateRoom, setShowCreateRoom] = useState(false);

  const [query, setQuery] = useState("");
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [recents, setRecents] = useState<KaraokeTrack[]>([]);
  const [hiddenIds, setHiddenIds] = useState<string[]>([]);
  const [volume, setVolume] = useState<number>(85);
  const [hydrated, setHydrated] = useState(false);

  const [isSearching, setIsSearching] = useState(false);
  const [liveResults, setLiveResults] = useState<KaraokeTrack[] | null>(null);
  const [liveSearchMeta, setLiveSearchMeta] = useState<{
    query: string;
    status: SearchApiResponse["status"] | "rejected_link";
    message?: string;
  } | null>(null);

  const [activeTrack, setActiveTrack] = useState<KaraokeTrack | null>(null);
  const [attemptId, setAttemptId] = useState<string>("init");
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
  }>({
    attemptId: "init",
    videoId: "",
    timeSec: 0,
    state: "unstarted",
  });
  const activeAttemptRef = useRef(attemptId);
  activeAttemptRef.current = attemptId;
  const hasChosenModeRef = useRef(hasChosenMode);
  hasChosenModeRef.current = hasChosenMode;
  const queueRef = useRef(queue);
  queueRef.current = queue;
  const finalizedAttemptRef = useRef<string | null>(null);

  useEffect(() => {
    setQueue(loadQueue());
    setRecents(loadRecents());
    setHiddenIds(loadHiddenVideoIds());
    setVolume(loadVolume());
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (hydrated) {
      saveQueue(queue);
    }
  }, [queue, hydrated]);

  useEffect(() => {
    if (hydrated) {
      saveRecents(recents);
    }
  }, [recents, hydrated]);

  useEffect(() => {
    if (hydrated) {
      saveHiddenVideoIds(hiddenIds);
    }
  }, [hiddenIds, hydrated]);

  useEffect(() => {
    if (hydrated) {
      saveVolume(volume);
    }
  }, [volume, hydrated]);

  useEffect(() => {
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
  }, []);

  const stopMic = useCallback(() => {
    micControllerRef.current?.stop();
  }, []);

  const startFreshAttempt = useCallback(
    async (track: KaraokeTrack, immediateStart = true) => {
      unlockCelebrationAudio();
      const nextAttemptId = createAttemptId();
      finalizedAttemptRef.current = null;
      activeAttemptRef.current = nextAttemptId;
      const micAlreadyActive = Boolean(micControllerRef.current?.isActive());
      const shouldBeReadyNow = immediateStart && micAlreadyActive;
      if (shouldBeReadyNow) {
        micControllerRef.current?.resumeContext();
      }
      setActiveTrack(track);
      setAttemptId(nextAttemptId);
      setScoreResult(null);
      setNextCountdown(null);
      setMicMessage(null);
      setHasChosenMode(shouldBeReadyNow);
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

      setRecents((prev) => {
        const filtered = prev.filter((item) => item.videoId !== track.videoId);
        return [track, ...filtered].slice(0, 8);
      });

      if (!immediateStart || shouldBeReadyNow) {
        return;
      }
      const ok = await micControllerRef.current?.ensureStarted();
      if (activeAttemptRef.current !== nextAttemptId) {
        return;
      }
      if (ok) {
        micControllerRef.current?.resumeContext();
        setHasChosenMode(true);
      }
    },
    [],
  );

  const handleStartWithMic = useCallback(async () => {
    if (!activeTrack) {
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
  }, [activeTrack]);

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
    },
    [],
  );

  const beginQueuedTrackCountdown = useCallback(() => {
    const upcoming = queueRef.current[0];
    if (!upcoming) {
      return;
    }
    setQueue((prev) => prev.filter((item) => item.queueId !== upcoming.queueId));
    void startFreshAttempt(upcoming.track, false);
    setNextCountdown(3);
  }, [startFreshAttempt]);

  const finalizeCurrentTake = useCallback(
    (endedAttemptId: string) => {
      if (
        endedAttemptId !== activeAttemptRef.current ||
        finalizedAttemptRef.current === endedAttemptId
      ) {
        return;
      }
      finalizedAttemptRef.current = endedAttemptId;
      const scorer = scorerRef.current;
      if (scorer) {
        setScoreResult(scorer.finalize());
      } else {
        beginQueuedTrackCountdown();
      }
    },
    [beginQueuedTrackCountdown],
  );

  const handleScoreComplete = useCallback(() => {
    setScoreResult(null);
    beginQueuedTrackCountdown();
  }, [beginQueuedTrackCountdown]);

  const handlePlayerBroken = useCallback(() => {
    stopMic();
    scorerRef.current = null;
  }, [stopMic]);

  const queuedIds = useMemo(
    () => new Set(queue.map((item) => item.track.videoId)),
    [queue],
  );

  const handleQueueToggle = useCallback((track: KaraokeTrack) => {
    setQueue((prev) => {
      const exists = prev.some((item) => item.track.videoId === track.videoId);
      if (exists) {
        return prev.filter((item) => item.track.videoId !== track.videoId);
      }
      return [
        ...prev,
        {
          queueId: `q_${track.videoId}_${Date.now()}`,
          track,
          addedAt: Date.now(),
        },
      ];
    });
  }, []);

  const handlePlayFromQueue = useCallback(
    (queueId: string) => {
      const target = queue.find((item) => item.queueId === queueId);
      if (!target) {
        return;
      }
      setQueue((prev) => prev.filter((item) => item.queueId !== queueId));
      void startFreshAttempt(target.track);
    },
    [queue, startFreshAttempt],
  );

  const handleNextInQueue = useCallback(() => {
    if (queue.length === 0) {
      return;
    }
    const [first, ...rest] = queue;
    setQueue(rest);
    void startFreshAttempt(first.track);
  }, [queue, startFreshAttempt]);

  useEffect(() => {
    if (nextCountdown === null) {
      return;
    }
    const timer = window.setTimeout(() => {
      if (nextCountdown > 1) {
        setNextCountdown(nextCountdown - 1);
      } else {
        setNextCountdown(null);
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
  }, [nextCountdown]);

  const handleMoveQueue = useCallback(
    (queueId: string, direction: "up" | "down") => {
      setQueue((prev) => {
        const idx = prev.findIndex((item) => item.queueId === queueId);
        if (idx < 0) {
          return prev;
        }
        const swapIdx = direction === "up" ? idx - 1 : idx + 1;
        if (swapIdx < 0 || swapIdx >= prev.length) {
          return prev;
        }
        const next = [...prev];
        [next[idx], next[swapIdx]] = [next[swapIdx], next[idx]];
        return next;
      });
    },
    [],
  );

  const handleRemoveQueue = useCallback((queueId: string) => {
    setQueue((prev) => prev.filter((item) => item.queueId !== queueId));
  }, []);

  const handleClearQueue = useCallback(() => {
    setQueue([]);
  }, []);

  const handleSubmitSearch = useCallback(async () => {
    const trimmed = query.trim();
    if (!trimmed || isSearching) {
      return;
    }

    const parsed = parseYouTubeInput(trimmed);
    setIsSearching(true);

    try {
      if (parsed.kind !== "search_query") {
        const res = await fetch(
          `/api/video?input=${encodeURIComponent(trimmed)}`,
        );
        const data = (await res.json()) as VideoCheckApiResponse;
        if (data.allowed && data.track) {
          setLiveResults([data.track]);
          setLiveSearchMeta({
            query: trimmed,
            status: "ok",
          });
        } else {
          setLiveResults([]);
          setLiveSearchMeta({
            query: trimmed,
            status: "rejected_link",
            message: data.message,
          });
        }
        return;
      }

      const res = await fetch(
        `/api/search?q=${encodeURIComponent(trimmed)}&opm=0`,
      );
      const data = (await res.json()) as SearchApiResponse;
      setLiveResults(data.results);
      setLiveSearchMeta({
        query: trimmed,
        status: data.status,
        message: data.message,
      });
    } catch {
      setLiveResults([]);
      setLiveSearchMeta({
        query: trimmed,
        status: "error",
        message: "Search couldn't complete right now. Please try again.",
      });
    } finally {
      setIsSearching(false);
    }
  }, [query, isSearching]);

  const handleClearSearch = useCallback(() => {
    setQuery("");
    setLiveResults(null);
    setLiveSearchMeta(null);
  }, []);

  const hiddenSet = useMemo(() => new Set(hiddenIds), [hiddenIds]);

  const localFilteredTracks = useMemo(
    () => filterLocalCatalog(initialCatalog, query, hiddenSet),
    [initialCatalog, query, hiddenSet],
  );

  const visibleLiveResults = useMemo(() => {
    if (!liveResults) {
      return null;
    }
    return liveResults.filter((t) => !hiddenSet.has(t.videoId));
  }, [liveResults, hiddenSet]);

  const alternateVersions = useMemo(() => {
    if (!activeTrack) {
      return [];
    }
    const pool = [...(visibleLiveResults || []), ...localFilteredTracks];
    return pool.filter((item) => item.videoId !== activeTrack.videoId);
  }, [activeTrack, visibleLiveResults, localFilteredTracks]);

  const handleTryAnotherVersion = useCallback(() => {
    if (alternateVersions.length > 0) {
      void startFreshAttempt(alternateVersions[0]);
    }
  }, [alternateVersions, startFreshAttempt]);

  const handleSelectView = useCallback(
    (next: AppView) => {
      if (next === "stage" && activeView !== "stage") {
        previousViewBeforeStageRef.current = activeView;
      }
      setActiveView(next);
    },
    [activeView],
  );

  const handleToggleFullStage = useCallback(() => {
    if (activeView === "stage") {
      setActiveView(previousViewBeforeStageRef.current || "discover");
    } else {
      previousViewBeforeStageRef.current = activeView;
      setActiveView("stage");
    }
  }, [activeView]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      const isEditing =
        tag === "input" ||
        tag === "textarea" ||
        tag === "select" ||
        Boolean(target?.isContentEditable);

      if (event.key === "/" && !isEditing) {
        event.preventDefault();
        setActiveView("discover");
        window.setTimeout(() => searchInputRef.current?.focus(), 0);
        return;
      }

      if (event.key === "Escape" && activeView === "stage" && !isEditing && !scoreResult) {
        event.preventDefault();
        setActiveView(previousViewBeforeStageRef.current || "discover");
        return;
      }

      if (
        (event.key === "f" || event.key === "F") &&
        !isEditing &&
        !event.metaKey &&
        !event.ctrlKey
      ) {
        event.preventDefault();
        handleToggleFullStage();
        return;
      }

      if (
        event.code === "Space" &&
        !isEditing &&
        tag !== "button" &&
        tag !== "a" &&
        !scoreResult &&
        nextCountdown === null
      ) {
        if (activeTrack && hasChosenMode) {
          event.preventDefault();
          togglePlayPauseRef.current();
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    activeView,
    activeTrack,
    hasChosenMode,
    scoreResult,
    nextCountdown,
    handleToggleFullStage,
  ]);

  const isStageView = activeView === "stage";
  const displayedTracks =
    visibleLiveResults !== null ? visibleLiveResults : localFilteredTracks;

  const displayQueueItems: DisplayQueueItem[] = useMemo(
    () =>
      queue.map((item) => ({
        id: item.queueId,
        track: item.track,
        canRemove: true,
      })),
    [queue],
  );

  const showLandingPrompt =
    visibleLiveResults === null &&
    displayedTracks.length === 0 &&
    !isSearching &&
    !activeTrack;

  return (
    <div className={`app-shell ${isStageView ? "app-shell--stage" : ""}`}>
      <NavRail
        activeView={activeView}
        queueCount={queue.length}
        showStage
        onSelectView={handleSelectView}
        onCreateRoom={() => setShowCreateRoom(true)}
      />

      <main
        className={`center-main ${isStageView ? "center-main--stage" : ""}`}
      >
        {!isStageView && (
          <SearchBar
            inputRef={searchInputRef}
            value={query}
            isLoading={isSearching}
            onChange={(val) => {
              setQuery(val);
              if (!val.trim()) {
                setLiveResults(null);
                setLiveSearchMeta(null);
              }
            }}
            onSubmit={handleSubmitSearch}
            onClear={handleClearSearch}
          />
        )}

        {!activeTrack &&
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

        {liveSearchMeta && liveSearchMeta.status !== "ok" && (
          <div
            className={`notice-bar ${
              liveSearchMeta.status === "rejected_link" ||
              liveSearchMeta.status === "error"
                ? "notice-bar--error"
                : ""
            }`}
            role="status"
          >
            <span className="notice-lead">
              <AlertCircle size={16} aria-hidden="true" />
              <span>{liveSearchMeta.message}</span>
            </span>

            <div className="notice-actions">
              {(liveSearchMeta.status === "quota_exceeded" ||
                liveSearchMeta.status === "api_unconfigured") && (
                <a
                  className="btn-secondary"
                  href={buildExternalYouTubeSearchUrl(liveSearchMeta.query)}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <ExternalLink size={14} aria-hidden="true" />
                  <span>Search on YouTube</span>
                </a>
              )}
              <button
                type="button"
                className="btn-ghost"
                onClick={handleClearSearch}
              >
                <span>Clear</span>
              </button>
            </div>
          </div>
        )}

        <YouTubeStage
          track={activeTrack}
          attemptId={attemptId}
          volume={volume}
          isFullStage={isStageView}
          hasChosenMode={hasChosenMode}
          micStatus={micStatus}
          micMessage={micMessage}
          hasNextInQueue={queue.length > 0}
          hasAlternateVersions={alternateVersions.length > 0}
          searchQuery={query}
          stageOverlay={
            scoreResult ? (
              <ScoreModal result={scoreResult} onComplete={handleScoreComplete} />
            ) : null
          }
          viewportOverlay={
            nextCountdown !== null ? (
              <UpNextCountdown secondsLeft={nextCountdown} />
            ) : null
          }
          onStartWithMic={handleStartWithMic}
          onToggleFullStage={handleToggleFullStage}
          onTryAnotherVersion={handleTryAnotherVersion}
          onNextInQueue={handleNextInQueue}
          onPlaybackTick={handlePlaybackTick}
          onVideoEnded={finalizeCurrentTake}
          onPlayerBroken={handlePlayerBroken}
          registerTogglePlayPause={(fn) => {
            togglePlayPauseRef.current = fn;
          }}
        />

        {activeView === "queue" && (
          <QueueRail
            items={displayQueueItems}
            canManageOrder
            canClear
            isActiveMobilePanel
            onPlayNow={handlePlayFromQueue}
            onMove={handleMoveQueue}
            onRemove={handleRemoveQueue}
            onClear={handleClearQueue}
          />
        )}

        {activeView === "discover" && (
          <section aria-label="Search results">
            {showLandingPrompt && (
              <div className="welcome-panel">
                <h1 className="welcome-title">What do you want to sing?</h1>
                <p className="welcome-copy">
                  Search any song or artist, or paste a YouTube karaoke link
                  above.
                </p>
                <div className="btn-row" style={{ justifyContent: "center" }}>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => setShowCreateRoom(true)}
                  >
                    <Users size={16} aria-hidden="true" />
                    <span>Start a Private Room</span>
                  </button>
                </div>
              </div>
            )}

            {isSearching ? (
              <div
                className="skeleton-list"
                aria-label="Searching karaoke videos"
              >
                <div className="skeleton-card" />
                <div className="skeleton-card" />
                <div className="skeleton-card" />
                <div className="skeleton-card" />
              </div>
            ) : displayedTracks.length > 0 ? (
              <>
                <div className="section-head">
                  <h2 className="section-title">
                    {visibleLiveResults !== null ? "Results" : "Songbook"}
                  </h2>
                  <span className="section-sub tabular">
                    {displayedTracks.length}{" "}
                    {displayedTracks.length === 1 ? "song" : "songs"}
                  </span>
                </div>
                <div className="song-list" style={{ marginTop: 12 }}>
                  {displayedTracks.map((track) => (
                    <SongCard
                      key={track.videoId}
                      track={track}
                      isQueued={queuedIds.has(track.videoId)}
                      isActive={activeTrack?.videoId === track.videoId}
                      onQueueToggle={handleQueueToggle}
                      onSingNow={(chosen) => {
                        void startFreshAttempt(chosen);
                      }}
                    />
                  ))}
                </div>
              </>
            ) : visibleLiveResults !== null && !liveSearchMeta?.message ? (
              <div className="notice-bar">
                <span>No karaoke videos found for that search.</span>
                <button
                  type="button"
                  className="btn-ghost"
                  onClick={handleClearSearch}
                >
                  Clear
                </button>
              </div>
            ) : null}

            {recents.length > 0 && visibleLiveResults === null && (
              <div style={{ marginTop: showLandingPrompt ? 32 : 28 }}>
                <div className="section-head">
                  <h2 className="section-title">Recently Played</h2>
                </div>
                <div className="song-list" style={{ marginTop: 12 }}>
                  {recents.map((track) => (
                    <SongCard
                      key={`recent_${track.videoId}`}
                      track={track}
                      isQueued={queuedIds.has(track.videoId)}
                      isActive={activeTrack?.videoId === track.videoId}
                      onQueueToggle={handleQueueToggle}
                      onSingNow={(chosen) => {
                        void startFreshAttempt(chosen);
                      }}
                    />
                  ))}
                </div>
              </div>
            )}
          </section>
        )}
      </main>

      {!isStageView && (
        <QueueRail
          items={displayQueueItems}
          canManageOrder
          canClear
          onPlayNow={handlePlayFromQueue}
          onMove={handleMoveQueue}
          onRemove={handleRemoveQueue}
          onClear={handleClearQueue}
        />
      )}

      {!isStageView && (
        <MobileMiniBar
          track={activeTrack}
          onOpenStage={() => handleSelectView("stage")}
        />
      )}

      {showCreateRoom && (
        <CreateRoomModal
          onClose={() => setShowCreateRoom(false)}
          onCreated={(code) => {
            setShowCreateRoom(false);
            router.push(`/room/${code}`);
          }}
        />
      )}
    </div>
  );
}
