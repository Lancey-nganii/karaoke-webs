"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, ExternalLink, Users } from "lucide-react";
import { buildExternalYouTubeSearchUrl } from "@/lib/brand";
import { filterLocalCatalog } from "@/lib/catalog";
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
  ScoringMode,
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
  const [scoringMode, setScoringMode] = useState<ScoringMode>("mic");
  const [scoreResult, setScoreResult] = useState<ScoreResult | null>(null);

  const [micStatus, setMicStatus] = useState<MicStatus>("idle");
  const [micMessage, setMicMessage] = useState<string | null>(null);
  const [micMeterLevel, setMicMeterLevel] = useState(0);
  const [micClipped, setMicClipped] = useState(false);
  const [micCalibrating, setMicCalibrating] = useState(false);
  const [ambientRms, setAmbientRms] = useState(0);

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
  const scoringModeRef = useRef(scoringMode);
  scoringModeRef.current = scoringMode;
  const hasChosenModeRef = useRef(hasChosenMode);
  hasChosenModeRef.current = hasChosenMode;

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
        if (status !== "active") {
          setMicMeterLevel(0);
          setMicClipped(false);
        }
      },
      onMeasurement: (measurement: PitchFrameMeasurement) => {
        const visualLevel = Math.min(1, Math.sqrt(measurement.rms) * 2.2);
        setMicMeterLevel(visualLevel);
        setMicClipped(measurement.clipped);

        const scorer = scorerRef.current;
        const clock = playbackClockRef.current;
        if (
          scorer &&
          hasChosenModeRef.current &&
          scoringModeRef.current === "mic" &&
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

    return () => {
      controller.stop();
      micControllerRef.current = null;
    };
  }, []);

  const stopMic = useCallback(() => {
    micControllerRef.current?.stop();
  }, []);

  const startFreshAttempt = useCallback(
    (track: KaraokeTrack, autoStartMode?: ScoringMode) => {
      const nextAttemptId = createAttemptId();
      setActiveTrack(track);
      setAttemptId(nextAttemptId);
      setScoreResult(null);
      setMicMessage(null);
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
        ambientRms,
      });

      if (autoStartMode) {
        setScoringMode(autoStartMode);
        setHasChosenMode(true);
      } else {
        setHasChosenMode(false);
        stopMic();
      }

      setRecents((prev) => {
        const filtered = prev.filter((item) => item.videoId !== track.videoId);
        return [track, ...filtered].slice(0, 8);
      });
    },
    [ambientRms, stopMic],
  );

  const handleStartWithMic = useCallback(async () => {
    if (!activeTrack) {
      return;
    }
    setScoringMode("mic");
    setHasChosenMode(true);
    setScoreResult(null);
    const ok = await micControllerRef.current?.start();
    if (!ok) {
      setScoringMode("no_mic");
    }
  }, [activeTrack]);

  const handlePlayWithoutScoring = useCallback(() => {
    if (!activeTrack) {
      return;
    }
    stopMic();
    setScoringMode("no_mic");
    setHasChosenMode(true);
    setScoreResult(null);
  }, [activeTrack, stopMic]);

  const handleMicCheck = useCallback(async () => {
    if (!micControllerRef.current || micCalibrating) {
      return;
    }
    setMicCalibrating(true);
    const measured = await micControllerRef.current.calibrateAmbient(900);
    setAmbientRms(measured);
    if (activeTrack) {
      scorerRef.current = new KaraokeTakeScorer({
        attemptId,
        videoId: activeTrack.videoId,
        durationSec: activeTrack.durationSec,
        ambientRms: measured,
      });
    }
    setMicCalibrating(false);
  }, [micCalibrating, activeTrack, attemptId]);

  const handleTurnOffMic = useCallback(() => {
    stopMic();
    setScoringMode("no_mic");
  }, [stopMic]);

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

  const finalizeCurrentTake = useCallback(
    (endedAttemptId: string) => {
      if (endedAttemptId !== activeAttemptRef.current) {
        return;
      }
      const scorer = scorerRef.current;
      stopMic();
      if (scorer && scoringModeRef.current === "mic") {
        setScoreResult(scorer.finalize());
      }
    },
    [stopMic],
  );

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
      startFreshAttempt(target.track);
    },
    [queue, startFreshAttempt],
  );

  const handleNextInQueue = useCallback(() => {
    if (queue.length === 0) {
      return;
    }
    const [first, ...rest] = queue;
    setQueue(rest);
    startFreshAttempt(first.track);
  }, [queue, startFreshAttempt]);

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
      startFreshAttempt(alternateVersions[0]);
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
        !scoreResult
      ) {
        if (activeTrack && hasChosenMode) {
          event.preventDefault();
          togglePlayPauseRef.current();
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeView, activeTrack, hasChosenMode, scoreResult, handleToggleFullStage]);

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
          scoringMode={scoringMode}
          micStatus={micStatus}
          micMessage={micMessage}
          micMeterLevel={micMeterLevel}
          micClipped={micClipped}
          micCalibrating={micCalibrating}
          hasNextInQueue={queue.length > 0}
          hasAlternateVersions={alternateVersions.length > 0}
          searchQuery={query}
          onStartWithMic={handleStartWithMic}
          onPlayWithoutScoring={handlePlayWithoutScoring}
          onMicCheck={handleMicCheck}
          onTurnOffMic={handleTurnOffMic}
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
                      onSingNow={(chosen) => startFreshAttempt(chosen)}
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
                      onSingNow={(chosen) => startFreshAttempt(chosen)}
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
          micStatus={micStatus}
          onOpenStage={() => handleSelectView("stage")}
        />
      )}

      {scoreResult && (
        <ScoreModal
          result={scoreResult}
          songTitle={activeTrack?.title}
          hasNextInQueue={queue.length > 0}
          onSingAgain={() => {
            if (activeTrack) {
              startFreshAttempt(activeTrack, "mic");
              void micControllerRef.current?.start();
            }
          }}
          onPlayNext={handleNextInQueue}
          onClose={() => setScoreResult(null)}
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
