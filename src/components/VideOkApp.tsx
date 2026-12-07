"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, ExternalLink, Sparkles } from "lucide-react";
import { buildExternalYouTubeSearchUrl } from "@/lib/brand";
import { filterLocalCatalog, type CatalogFilter } from "@/lib/catalog";
import { MicController, type MicStatus } from "@/lib/scoring/mic-controller";
import type { PitchFrameMeasurement } from "@/lib/scoring/mpm";
import {
  KaraokeTakeScorer,
  type PlayerPlaybackState,
} from "@/lib/scoring/scorer";
import {
  loadActiveFilter,
  loadHiddenVideoIds,
  loadQueue,
  loadRecents,
  loadVolume,
  saveActiveFilter,
  saveHiddenVideoIds,
  saveQueue,
  saveRecents,
  saveVolume,
} from "@/lib/storage";
import type {
  CatalogManifest,
  KaraokeTrack,
  QueueItem,
  ScoreResult,
  ScoringMode,
  SearchApiResponse,
  VideoCheckApiResponse,
} from "@/lib/types";
import { parseYouTubeInput } from "@/lib/youtube-url";
import { MobileMiniBar } from "./MobileMiniBar";
import { NavRail, type AppView } from "./NavRail";
import { QueueRail } from "./QueueRail";
import { SearchBar } from "./SearchBar";
import { SongCard } from "./SongCard";
import { YouTubeStage } from "./YouTubeStage";

const FILTER_OPTIONS: CatalogFilter[] = [
  "All",
  "OPM",
  "Sing-Alongs",
  "Duets",
  "90s",
  "Classics",
];

function createAttemptId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `att_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

interface VideOkAppProps {
  initialCatalog: KaraokeTrack[];
  initialManifest: CatalogManifest;
}

export function VideOkApp({
  initialCatalog,
  initialManifest,
}: VideOkAppProps) {
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const togglePlayPauseRef = useRef<() => void>(() => undefined);
  const previousViewBeforeStageRef = useRef<AppView>("discover");

  const [activeView, setActiveView] = useState<AppView>("discover");
  const [catalog, setCatalog] = useState<KaraokeTrack[]>(initialCatalog);
  const [manifest] = useState<CatalogManifest>(initialManifest);
  const [catalogRetryError, setCatalogRetryError] = useState(false);

  const [query, setQuery] = useState("");
  const [activeFilter, setActiveFilter] = useState<CatalogFilter>("All");
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [recents, setRecents] = useState<KaraokeTrack[]>([]);
  const [hiddenIds, setHiddenIds] = useState<string[]>([]);
  const [volume, setVolume] = useState<number>(85);
  const [hydrated, setHydrated] = useState(false);

  // Remote search / pasted link verification state (fail-closed)
  const [isSearching, setIsSearching] = useState(false);
  const [liveResults, setLiveResults] = useState<KaraokeTrack[] | null>(null);
  const [liveSearchMeta, setLiveSearchMeta] = useState<{
    query: string;
    status: SearchApiResponse["status"] | "rejected_link";
    message?: string;
    filteredOutCount?: number;
  } | null>(null);

  // Active stage + attempt + mic/scorer state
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

  // Hydrate persisted client preferences once.
  useEffect(() => {
    setQueue(loadQueue());
    setRecents(loadRecents());
    setHiddenIds(loadHiddenVideoIds());
    setVolume(loadVolume());
    setActiveFilter(loadActiveFilter());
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
    if (hydrated) {
      saveActiveFilter(activeFilter);
    }
  }, [activeFilter, hydrated]);

  // Initialize MicController and guarantee cleanup on unmount.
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
        // Scale RMS visually into 0..1 meter range for comfortable readability.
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
        return [track, ...filtered].slice(0, 12);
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
      // Keep video playing cleanly even if permission is denied or mic is absent.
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

  // Queue operations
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

  // Retry loading static catalog JSON if ever needed.
  const handleRetryCatalog = useCallback(async () => {
    try {
      const res = await fetch(`/catalog/${manifest.catalogFile}`);
      if (!res.ok) {
        throw new Error("Failed");
      }
      const tracks = (await res.json()) as KaraokeTrack[];
      setCatalog(tracks);
      setCatalogRetryError(false);
    } catch {
      setCatalogRetryError(true);
    }
  }, [manifest.catalogFile]);

  // Submit search or gated YouTube URL check
  const handleSubmitSearch = useCallback(async () => {
    const trimmed = query.trim();
    if (!trimmed || isSearching) {
      return;
    }

    const parsed = parseYouTubeInput(trimmed);
    setIsSearching(true);

    try {
      if (parsed.kind !== "search_query") {
        // Pasted URL path: strictly gated, fail closed!
        const res = await fetch(
          `/api/video?input=${encodeURIComponent(trimmed)}`,
        );
        const data = (await res.json()) as VideoCheckApiResponse;
        if (data.allowed && data.track) {
          setLiveResults([data.track]);
          setLiveSearchMeta({
            query: trimmed,
            status: "ok",
            message: "Verified karaoke link ready to sing.",
          });
        } else {
          // Strict fail-closed: clear remote results so zero non-karaoke video appears!
          setLiveResults([]);
          setLiveSearchMeta({
            query: trimmed,
            status: "rejected_link",
            message: data.message,
          });
        }
        return;
      }

      const opmFlag = activeFilter === "OPM" ? "1" : "0";
      const res = await fetch(
        `/api/search?q=${encodeURIComponent(trimmed)}&opm=${opmFlag}`,
      );
      const data = (await res.json()) as SearchApiResponse;
      setLiveResults(data.results);
      setLiveSearchMeta({
        query: trimmed,
        status: data.status,
        message: data.message,
        filteredOutCount: data.filteredOutCount,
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
  }, [query, isSearching, activeFilter]);

  const handleClearSearch = useCallback(() => {
    setQuery("");
    setLiveResults(null);
    setLiveSearchMeta(null);
  }, []);

  const handleHideTrack = useCallback((videoId: string) => {
    setHiddenIds((prev) =>
      prev.includes(videoId) ? prev : [...prev, videoId],
    );
  }, []);

  // Filtered tracks for Discover view
  const hiddenSet = useMemo(() => new Set(hiddenIds), [hiddenIds]);

  const localFilteredTracks = useMemo(
    () => filterLocalCatalog(catalog, query, activeFilter, hiddenSet),
    [catalog, query, activeFilter, hiddenSet],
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

  // Global keyboard shortcuts: '/' focus search, 'Space' play/pause, 'F' full stage, 'Escape' exit full stage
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

      if (event.key === "Escape" && activeView === "stage" && !isEditing) {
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
        tag !== "a"
      ) {
        if (activeTrack?.status === "verified" && hasChosenMode) {
          event.preventDefault();
          togglePlayPauseRef.current();
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeView, activeTrack, hasChosenMode, handleToggleFullStage]);

  const isStageView = activeView === "stage";
  const displayedTracks =
    visibleLiveResults !== null ? visibleLiveResults : localFilteredTracks;

  return (
    <div className={`app-shell ${isStageView ? "app-shell--stage" : ""}`}>
      <NavRail
        activeView={activeView}
        queueCount={queue.length}
        onSelectView={handleSelectView}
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

        {manifest.isSample && (
          <div className="notice-bar notice-bar--warm" role="note">
            <span className="notice-lead">
              <Sparkles size={16} color="#D9944A" aria-hidden="true" />
              <span>
                Starter sample catalog loaded ({catalog.length} sample tracks,{" "}
                {manifest.verifiedTracks} synced live tracks). Live YouTube
                search and pasted-link checking use{" "}
                <code>YOUTUBE_API_KEY</code> on the server.
              </span>
            </span>
          </div>
        )}

        {catalogRetryError && (
          <div className="notice-bar notice-bar--error" role="alert">
            <span>Could not refresh songbook catalog.</span>
            <button
              type="button"
              className="btn-secondary"
              onClick={handleRetryCatalog}
            >
              Retry songbook
            </button>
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
                Back to local book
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
            scoreResult={scoreResult}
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
            onSingAgain={() => {
              if (activeTrack) {
                startFreshAttempt(activeTrack, "mic");
                void micControllerRef.current?.start();
              }
            }}
            onFindAnother={() => {
              setActiveView("discover");
              window.setTimeout(() => searchInputRef.current?.focus(), 0);
            }}
            onFinishSampleMicTest={() => finalizeCurrentTake(attemptId)}
            onPlaybackTick={handlePlaybackTick}
            onVideoEnded={finalizeCurrentTake}
            onPlayerBroken={handlePlayerBroken}
            registerTogglePlayPause={(fn) => {
              togglePlayPauseRef.current = fn;
            }}
        />

        {activeView === "queue" && (
          <QueueRail
            queue={queue}
            starterPicks={catalog}
            isActiveMobilePanel
            onPlayNow={handlePlayFromQueue}
            onMove={handleMoveQueue}
            onRemove={handleRemoveQueue}
            onClear={handleClearQueue}
            onQuickAdd={handleQueueToggle}
          />
        )}

        {activeView === "discover" && (
          <section aria-label="Karaoke songbook">
            <div className="section-head">
              <div>
                <h2 className="section-title">
                  {visibleLiveResults !== null
                    ? `Karaoke results for "${liveSearchMeta?.query || query}"`
                    : "Karaoke Songbook"}
                </h2>
                <p className="section-sub tabular">
                  {visibleLiveResults !== null
                    ? `${displayedTracks.length} karaoke ${
                        displayedTracks.length === 1 ? "video" : "videos"
                      }${
                        liveSearchMeta?.filteredOutCount
                          ? ` · ${liveSearchMeta.filteredOutCount} non-karaoke filtered out`
                          : ""
                      }`
                    : `${displayedTracks.length} ${
                        displayedTracks.length === 1 ? "song" : "songs"
                      } in local book`}
                </p>
              </div>

              <div
                className="filter-pills"
                role="group"
                aria-label="Filter songs by category"
              >
                {FILTER_OPTIONS.map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    className={`filter-pill ${activeFilter === opt ? "filter-pill--active" : ""}`}
                    aria-pressed={activeFilter === opt}
                    onClick={() => {
                      setActiveFilter(opt);
                      if (visibleLiveResults !== null) {
                        setLiveResults(null);
                        setLiveSearchMeta(null);
                      }
                    }}
                  >
                    {opt}
                  </button>
                ))}
              </div>
            </div>

            {isSearching ? (
              <div
                className="skeleton-grid"
                style={{ marginTop: 14 }}
                aria-label="Loading karaoke videos"
              >
                <div className="skeleton-card" />
                <div className="skeleton-card" />
                <div className="skeleton-card" />
                <div className="skeleton-card" />
              </div>
            ) : displayedTracks.length === 0 ? (
              <div className="notice-bar" style={{ marginTop: 14 }}>
                <span>
                  {visibleLiveResults !== null
                    ? "No karaoke videos passed the filter for that search."
                    : "No songs in the local book match that filter. Press Enter to search YouTube karaoke videos."}
                </span>
                <div className="notice-actions">
                  {query.trim().length > 0 && visibleLiveResults === null && (
                    <button
                      type="button"
                      className="btn-primary"
                      onClick={handleSubmitSearch}
                    >
                      Search YouTube
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => {
                      setActiveFilter("All");
                      handleClearSearch();
                    }}
                  >
                    Reset filters
                  </button>
                </div>
              </div>
            ) : (
              <div className="song-grid" style={{ marginTop: 14 }}>
                {displayedTracks.map((track) => (
                  <SongCard
                    key={track.videoId}
                    track={track}
                    isQueued={queuedIds.has(track.videoId)}
                    isActive={activeTrack?.videoId === track.videoId}
                    onQueueToggle={handleQueueToggle}
                    onSingNow={(chosen) => startFreshAttempt(chosen)}
                    onHide={handleHideTrack}
                  />
                ))}
              </div>
            )}

            {recents.length > 0 && visibleLiveResults === null && (
              <div style={{ marginTop: 28 }}>
                <div className="section-head">
                  <h2 className="section-title">Recently Played</h2>
                </div>
                <div className="song-grid" style={{ marginTop: 12 }}>
                  {recents.slice(0, 4).map((track) => (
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
          queue={queue}
          starterPicks={catalog}
          onPlayNow={handlePlayFromQueue}
          onMove={handleMoveQueue}
          onRemove={handleRemoveQueue}
          onClear={handleClearQueue}
          onQuickAdd={handleQueueToggle}
        />
      )}

      {!isStageView && (
        <MobileMiniBar
          track={activeTrack}
          micStatus={micStatus}
          onOpenStage={() => handleSelectView("stage")}
        />
      )}
    </div>
  );
}
