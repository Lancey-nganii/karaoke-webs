"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { ExternalLink, Mic, Play, RefreshCw } from "lucide-react";
import { buildExternalYouTubeSearchUrl } from "@/lib/brand";
import { formatDuration } from "@/lib/duration";
import type { MicStatus } from "@/lib/scoring/mic-controller";
import type { PlayerPlaybackState } from "@/lib/scoring/scorer";
import type { KaraokeTrack, ScoreResult, ScoringMode } from "@/lib/types";
import { ScoreCard } from "./ScoreCard";
import { StageControls } from "./StageControls";

interface YTPlayerInstance {
  loadVideoById: (videoId: string) => void;
  cueVideoById: (videoId: string) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  stopVideo: () => void;
  setVolume: (volume: number) => void;
  getCurrentTime: () => number;
  getPlayerState: () => number;
  getIframe: () => HTMLIFrameElement;
  destroy: () => void;
}

interface YTGlobal {
  Player: new (
    element: HTMLElement | string,
    options: {
      videoId?: string;
      width?: string | number;
      height?: string | number;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: (event: { target: YTPlayerInstance }) => void;
        onStateChange?: (event: { data: number; target: YTPlayerInstance }) => void;
        onError?: (event: { data: number }) => void;
      };
    },
  ) => YTPlayerInstance;
  PlayerState?: {
    UNSTARTED: number;
    ENDED: number;
    PLAYING: number;
    PAUSED: number;
    BUFFERING: number;
    CUED: number;
  };
}

declare global {
  interface Window {
    YT?: YTGlobal;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let ytApiPromise: Promise<YTGlobal> | null = null;

function loadYouTubeIframeApi(): Promise<YTGlobal> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("No window available"));
  }
  if (window.YT?.Player) {
    return Promise.resolve(window.YT);
  }
  if (ytApiPromise) {
    return ytApiPromise;
  }
  ytApiPromise = new Promise<YTGlobal>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://www.youtube.com/iframe_api"]',
    );
    const prevReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prevReady?.();
      if (window.YT?.Player) {
        resolve(window.YT);
      } else {
        reject(new Error("YouTube IFrame API failed to initialize."));
      }
    };
    if (!existing) {
      const script = document.createElement("script");
      script.src = "https://www.youtube.com/iframe_api";
      script.async = true;
      script.onerror = () => {
        ytApiPromise = null;
        reject(new Error("Could not load YouTube IFrame API."));
      };
      document.head.appendChild(script);
    }
  });
  return ytApiPromise;
}

function mapYtState(code: number): PlayerPlaybackState {
  switch (code) {
    case 0:
      return "ended";
    case 1:
      return "playing";
    case 2:
      return "paused";
    case 3:
      return "buffering";
    case 5:
      return "cued";
    default:
      return "unstarted";
  }
}

interface YouTubeStageProps {
  track: KaraokeTrack | null;
  attemptId: string;
  volume: number;
  isFullStage: boolean;
  hasChosenMode: boolean;
  scoringMode: ScoringMode;
  micStatus: MicStatus;
  micMessage: string | null;
  micMeterLevel: number;
  micClipped: boolean;
  micCalibrating: boolean;
  scoreResult: ScoreResult | null;
  hasNextInQueue: boolean;
  hasAlternateVersions: boolean;
  searchQuery: string;
  stageToggleButtonRef?: RefObject<HTMLButtonElement | null>;
  onStartWithMic: () => void;
  onPlayWithoutScoring: () => void;
  onMicCheck: () => void;
  onTurnOffMic: () => void;
  onToggleFullStage: () => void;
  onTryAnotherVersion: () => void;
  onNextInQueue: () => void;
  onSingAgain: () => void;
  onFindAnother: () => void;
  onFinishSampleMicTest: () => void;
  onPlaybackTick: (
    attemptId: string,
    videoId: string,
    playbackTimeSec: number,
    playbackState: PlayerPlaybackState,
  ) => void;
  onVideoEnded: (attemptId: string) => void;
  onPlayerBroken: () => void;
  registerTogglePlayPause: (fn: () => void) => void;
}

export function YouTubeStage({
  track,
  attemptId,
  volume,
  isFullStage,
  hasChosenMode,
  scoringMode,
  micStatus,
  micMessage,
  micMeterLevel,
  micClipped,
  micCalibrating,
  scoreResult,
  hasNextInQueue,
  hasAlternateVersions,
  searchQuery,
  onStartWithMic,
  onPlayWithoutScoring,
  onMicCheck,
  onTurnOffMic,
  onToggleFullStage,
  onTryAnotherVersion,
  onNextInQueue,
  onSingAgain,
  onFindAnother,
  onFinishSampleMicTest,
  onPlaybackTick,
  onVideoEnded,
  onPlayerBroken,
  registerTogglePlayPause,
}: YouTubeStageProps) {
  const stageContainerRef = useRef<HTMLDivElement | null>(null);
  const ytHostRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<YTPlayerInstance | null>(null);
  const mountedVideoIdRef = useRef<string | null>(null);

  const [playbackState, setPlaybackState] =
    useState<PlayerPlaybackState>("unstarted");
  const [playerReady, setPlayerReady] = useState(false);
  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [playerError, setPlayerError] = useState<string | null>(null);
  const [sampleElapsedSec, setSampleElapsedSec] = useState(0);

  const attemptRef = useRef(attemptId);
  attemptRef.current = attemptId;
  const trackRef = useRef(track);
  trackRef.current = track;
  const volumeRef = useRef(volume);
  volumeRef.current = volume;
  const callbacksRef = useRef({
    onPlaybackTick,
    onVideoEnded,
    onPlayerBroken,
  });
  callbacksRef.current = { onPlaybackTick, onVideoEnded, onPlayerBroken };

  // Reset stage UI state whenever a new attempt begins.
  useEffect(() => {
    setPlayerError(null);
    setAutoplayBlocked(false);
    setCurrentTimeSec(0);
    setSampleElapsedSec(0);
    setPlaybackState("unstarted");
  }, [attemptId]);

  // Mount or cue the single persistent YouTube IFrame player only for verified tracks.
  useEffect(() => {
    if (!track || track.status !== "verified") {
      if (playerRef.current) {
        try {
          playerRef.current.stopVideo();
        } catch {
          // Ignore stop errors if player isn't ready.
        }
      }
      return;
    }

    let cancelled = false;
    const targetVideoId = track.videoId;

    loadYouTubeIframeApi()
      .then((YT) => {
        if (cancelled || !ytHostRef.current) {
          return;
        }

        if (!playerRef.current) {
          const mountNode = document.createElement("div");
          ytHostRef.current.innerHTML = "";
          ytHostRef.current.appendChild(mountNode);

          mountedVideoIdRef.current = targetVideoId;
          playerRef.current = new YT.Player(mountNode, {
            videoId: targetVideoId,
            width: "100%",
            height: "100%",
            playerVars: {
              autoplay: 0,
              playsinline: 1,
              rel: 0,
              modestbranding: 1,
              iv_load_policy: 3,
              origin: window.location.origin,
            },
            events: {
              onReady: ({ target }) => {
                try {
                  const iframe = target.getIframe();
                  iframe.referrerPolicy = "strict-origin-when-cross-origin";
                  iframe.setAttribute(
                    "allow",
                    "autoplay; encrypted-media; fullscreen; picture-in-picture",
                  );
                  target.setVolume(volumeRef.current);
                } catch {
                  // Ignore iframe attribute issues.
                }
                setPlayerReady(true);
              },
              onStateChange: ({ data, target }) => {
                const state = mapYtState(data);
                setPlaybackState(state);
                if (state === "playing") {
                  setAutoplayBlocked(false);
                  setPlayerError(null);
                }
                const activeTrack = trackRef.current;
                if (activeTrack && activeTrack.status === "verified") {
                  let t = 0;
                  try {
                    t = target.getCurrentTime() || 0;
                  } catch {
                    t = 0;
                  }
                  setCurrentTimeSec(t);
                  callbacksRef.current.onPlaybackTick(
                    attemptRef.current,
                    activeTrack.videoId,
                    t,
                    state,
                  );
                  if (state === "ended") {
                    callbacksRef.current.onVideoEnded(attemptRef.current);
                  }
                }
              },
              onError: () => {
                setPlayerError(
                  "This karaoke video could not be played here (embedding disabled or unavailable).",
                );
                callbacksRef.current.onPlayerBroken();
              },
            },
          });
        } else if (mountedVideoIdRef.current !== targetVideoId) {
          mountedVideoIdRef.current = targetVideoId;
          try {
            playerRef.current.cueVideoById(targetVideoId);
          } catch {
            // Ignore cue errors before player ready.
          }
        }
      })
      .catch(() => {
        if (!cancelled) {
          setPlayerError(
            "Unable to load the YouTube player right now. Check your network connection or try opening on YouTube.",
          );
          callbacksRef.current.onPlayerBroken();
        }
      });

    return () => {
      cancelled = true;
    };
  }, [track]);

  // Keep YouTube player volume synced with user preference.
  useEffect(() => {
    if (playerRef.current) {
      try {
        playerRef.current.setVolume(volume);
      } catch {
        // Ignore if player not ready.
      }
    }
  }, [volume]);

  // Trigger playback when user explicitly picks Start with mic / Play without scoring.
  useEffect(() => {
    if (!track || track.status !== "verified" || !hasChosenMode || !playerReady) {
      return;
    }
    const player = playerRef.current;
    if (!player) {
      return;
    }
    try {
      mountedVideoIdRef.current = track.videoId;
      player.loadVideoById(track.videoId);
      player.playVideo();
    } catch {
      setAutoplayBlocked(true);
    }

    const checkTimer = window.setTimeout(() => {
      try {
        const st = player.getPlayerState();
        if (st !== 1 && st !== 3 && st !== 0) {
          setAutoplayBlocked(true);
        }
      } catch {
        // Ignore state check errors.
      }
    }, 1800);

    return () => window.clearTimeout(checkTimer);
  }, [track, attemptId, hasChosenMode, playerReady]);

  // Poll YouTube playback clock while playing to feed scorer frames smoothly.
  useEffect(() => {
    if (
      !track ||
      track.status !== "verified" ||
      playbackState !== "playing"
    ) {
      return;
    }
    const timer = window.setInterval(() => {
      const player = playerRef.current;
      if (!player) {
        return;
      }
      try {
        const t = player.getCurrentTime() || 0;
        setCurrentTimeSec(t);
        callbacksRef.current.onPlaybackTick(
          attemptRef.current,
          track.videoId,
          t,
          "playing",
        );
      } catch {
        // Ignore transient player polling errors.
      }
    }, 100);
    return () => window.clearInterval(timer);
  }, [track, playbackState]);

  // Sample track local practice timer so users can test mic scoring without a YouTube key.
  useEffect(() => {
    if (
      !track ||
      track.status !== "sample" ||
      !hasChosenMode ||
      scoreResult !== null
    ) {
      return;
    }
    const startMs = performance.now();
    const timer = window.setInterval(() => {
      const elapsed = (performance.now() - startMs) / 1000;
      setSampleElapsedSec(elapsed);
      setCurrentTimeSec(elapsed);
      setPlaybackState("playing");
      callbacksRef.current.onPlaybackTick(
        attemptRef.current,
        track.videoId,
        elapsed,
        "playing",
      );
    }, 100);
    return () => window.clearInterval(timer);
  }, [track, hasChosenMode, scoreResult]);

  // Cleanup player on full unmount.
  useEffect(() => {
    return () => {
      if (playerRef.current) {
        try {
          playerRef.current.destroy();
        } catch {
          // Ignore destroy errors.
        }
        playerRef.current = null;
      }
      setPlayerReady(false);
    };
  }, []);

  const handleTogglePlayPause = () => {
    const player = playerRef.current;
    if (!player || !track || track.status !== "verified") {
      return;
    }
    try {
      if (playbackState === "playing") {
        player.pauseVideo();
      } else {
        player.playVideo();
        setAutoplayBlocked(false);
      }
    } catch {
      // Ignore toggle errors.
    }
  };

  useEffect(() => {
    registerTogglePlayPause(handleTogglePlayPause);
  });

  const handleTapToPlay = () => {
    if (!playerRef.current) {
      return;
    }
    try {
      playerRef.current.playVideo();
      setAutoplayBlocked(false);
    } catch {
      // Ignore play error.
    }
  };

  const handleRequestFullscreen = () => {
    const el = stageContainerRef.current;
    if (!el || typeof el.requestFullscreen !== "function") {
      return;
    }
    void el.requestFullscreen().catch(() => undefined);
  };

  const isPlaying = playbackState === "playing";
  const showYouTubeLayer = track?.status === "verified" && !playerError;

  return (
    <section
      ref={stageContainerRef}
      className={`stage-frame ${isFullStage ? "stage-frame--full" : ""}`}
      aria-label="Karaoke stage"
    >
      <div className="stage-header">
        <div className="stage-title-group">
          {track ? (
            <>
              <h2 className="stage-song-title">{track.title}</h2>
              <p className="stage-song-sub tabular">
                {track.artist} · {track.channelTitle} ·{" "}
                {formatDuration(currentTimeSec)} /{" "}
                {formatDuration(track.durationSec)}
              </p>
            </>
          ) : (
            <>
              <h2 className="stage-song-title">Ready to sing</h2>
              <p className="stage-song-sub">
                Pick a karaoke track below, search by title or artist, or paste
                a YouTube karaoke link.
              </p>
            </>
          )}
        </div>

        <div className="stage-status-pills">
          {micStatus === "active" && (
            <span className="status-pill status-pill--mic">
              <span className="mic-dot" aria-hidden="true" />
              <span>Mic on</span>
            </span>
          )}
          {track && (
            <span
              className={`status-pill ${track.status === "verified" ? "status-pill--ready" : ""}`}
            >
              {track.status === "sample"
                ? "Sample entry"
                : scoringMode === "mic" && hasChosenMode
                  ? "Mic scoring"
                  : "Playback ready"}
            </span>
          )}
        </div>
      </div>

      <div className="player-viewport">
        <div
          ref={ytHostRef}
          className="yt-host"
          style={{
            visibility: showYouTubeLayer ? "visible" : "hidden",
            pointerEvents: showYouTubeLayer ? "auto" : "none",
          }}
        />

        {!track && (
          <div className="stage-overlay-card">
            <h3 className="stage-overlay-title">Choose any karaoke track</h3>
            <p className="stage-overlay-copy">
              Every song in the book and every YouTube search result is filtered
              so only karaoke videos appear here.
            </p>
          </div>
        )}

        {track && track.status === "sample" && (
          <div className="stage-overlay-card">
            <h3 className="stage-overlay-title">
              Sample Preview — {track.title}
            </h3>
            <p className="stage-overlay-copy">
              This is a sample catalog entry (no YouTube API key is configured
              yet). You can still test your microphone and local 0–100 scoring
              right here, or paste/search real karaoke videos once{" "}
              <code>YOUTUBE_API_KEY</code> is added.
            </p>
            {hasChosenMode && scoringMode === "mic" && !scoreResult && (
              <div className="btn-row" style={{ marginTop: 4 }}>
                <span className="status-pill status-pill--mic tabular">
                  <Mic size={14} aria-hidden="true" />
                  <span>Recording test take · {formatDuration(sampleElapsedSec)}</span>
                </span>
                <button
                  type="button"
                  className="btn-primary"
                  onClick={onFinishSampleMicTest}
                >
                  Finish &amp; see score
                </button>
              </div>
            )}
          </div>
        )}

        {track && track.status === "verified" && !hasChosenMode && !playerError && (
          <div className="stage-overlay-card">
            <h3 className="stage-overlay-title">{track.title}</h3>
            <p className="stage-overlay-copy">
              Choose <strong>Start with mic</strong> for local 0–100 vocal
              scoring, or <strong>Play without scoring</strong> to sing freely.
            </p>
            <div className="btn-row">
              <button
                type="button"
                className="btn-primary"
                onClick={onStartWithMic}
              >
                <Mic size={16} aria-hidden="true" />
                <span>Start with mic</span>
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={onPlayWithoutScoring}
              >
                <Play size={15} aria-hidden="true" />
                <span>Play without scoring</span>
              </button>
            </div>
          </div>
        )}

        {track && track.status === "verified" && autoplayBlocked && !playerError && (
          <div className="stage-overlay-card">
            <h3 className="stage-overlay-title">Tap to start playback</h3>
            <p className="stage-overlay-copy">
              Your browser paused autoplay. Tap below to start the karaoke video.
            </p>
            <button
              type="button"
              className="btn-primary"
              onClick={handleTapToPlay}
            >
              <Play size={16} aria-hidden="true" />
              <span>Tap to play</span>
            </button>
          </div>
        )}

        {track && playerError && (
          <div className="stage-overlay-card">
            <h3 className="stage-overlay-title">Video couldn&apos;t play</h3>
            <p className="stage-overlay-copy">{playerError}</p>
            <div className="btn-row">
              {hasAlternateVersions && (
                <button
                  type="button"
                  className="btn-primary"
                  onClick={onTryAnotherVersion}
                >
                  <RefreshCw size={15} aria-hidden="true" />
                  <span>Try another version</span>
                </button>
              )}
              {hasNextInQueue && (
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={onNextInQueue}
                >
                  <span>Next in queue</span>
                </button>
              )}
              <a
                className="btn-secondary"
                href={buildExternalYouTubeSearchUrl(
                  searchQuery || `${track.title} ${track.artist}`,
                )}
                target="_blank"
                rel="noopener noreferrer"
              >
                <ExternalLink size={15} aria-hidden="true" />
                <span>Find on YouTube</span>
              </a>
            </div>
          </div>
        )}
      </div>

      {track && (
        <StageControls
          track={track}
          hasChosenMode={hasChosenMode}
          scoringMode={scoringMode}
          micStatus={micStatus}
          micMessage={micMessage}
          micMeterLevel={micMeterLevel}
          micClipped={micClipped}
          micCalibrating={micCalibrating}
          isPlaying={isPlaying}
          isFullStage={isFullStage}
          hasNextInQueue={hasNextInQueue}
          onStartWithMic={onStartWithMic}
          onPlayWithoutScoring={onPlayWithoutScoring}
          onMicCheck={onMicCheck}
          onTurnOffMic={onTurnOffMic}
          onTogglePlayPause={handleTogglePlayPause}
          onToggleFullStage={onToggleFullStage}
          onRequestNativeFullscreen={handleRequestFullscreen}
          onNextInQueue={onNextInQueue}
        />
      )}

      {scoreResult && (
        <ScoreCard
          result={scoreResult}
          hasNextInQueue={hasNextInQueue}
          onSingAgain={onSingAgain}
          onPlayNext={onNextInQueue}
          onFindAnother={onFindAnother}
        />
      )}
    </section>
  );
}
