"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ExternalLink,
  Mic,
  MicOff,
  Play,
  RefreshCw,
  Smartphone,
  User,
} from "lucide-react";
import { buildExternalYouTubeSearchUrl } from "@/lib/brand";
import { formatDuration } from "@/lib/duration";
import type { MicStatus } from "@/lib/scoring/mic-controller";
import type { PlayerPlaybackState } from "@/lib/scoring/scorer";
import type { KaraokeTrack } from "@/lib/types";
import { StageControls } from "./StageControls";

interface YTPlayerInstance {
  loadVideoById: (
    videoId: string | { videoId: string; startSeconds?: number },
  ) => void;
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
        onStateChange?: (event: {
          data: number;
          target: YTPlayerInstance;
        }) => void;
        onError?: (event: { data: number }) => void;
      };
    },
  ) => YTPlayerInstance;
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

function formatYouTubeErrorMessage(code: number): string {
  switch (code) {
    case 5:
      return "This browser couldn't decode the karaoke video (Code 5). Try retrying, another version, or turning off browser ad-block/hardware acceleration.";
    case 101:
    case 150:
      return `The video owner blocked embedded playback for this upload (Code ${code}). Try another version or open it on YouTube.`;
    case 153:
      return "The browser blocked YouTube's embed referrer check (Code 153). Allow third-party cookies in your TV browser or try another browser.";
    case 100:
      return "This video is unavailable or was removed (Code 100). Try another version.";
    case 2:
      return "Invalid video request (Code 2). Try another version.";
    default:
      return `This karaoke video couldn't play here (Code ${code}). Try another version or open it on YouTube.`;
  }
}

interface YouTubeStageProps {
  track: KaraokeTrack | null;
  attemptId: string;
  volume: number;
  isFullStage: boolean;
  hidden?: boolean;
  hasChosenMode: boolean;
  micStatus: MicStatus;
  micMessage: string | null;
  hasNextInQueue: boolean;
  hasAlternateVersions: boolean;
  searchQuery: string;
  remoteMicName?: string | null;
  pickedByName?: string | null;
  remoteMicHint?: string;
  onUnlinkRemoteMic?: () => void;
  stageOverlay?: ReactNode;
  viewportOverlay?: ReactNode;
  onStartWithMic: () => void;
  onToggleFullStage: () => void;
  onTryAnotherVersion: () => void;
  onNextInQueue: () => void;
  onPlaybackTick: (
    attemptId: string,
    videoId: string,
    playbackTimeSec: number,
    playbackState: PlayerPlaybackState,
  ) => void;
  onVideoEnded: (attemptId: string) => void;
  onPlayerBroken: () => void;
  onRetryPlayback?: () => void;
  registerTogglePlayPause: (fn: () => void) => void;
}

export function YouTubeStage({
  track,
  attemptId,
  volume,
  isFullStage,
  hidden = false,
  hasChosenMode,
  micStatus,
  micMessage,
  hasNextInQueue,
  hasAlternateVersions,
  searchQuery,
  remoteMicName = null,
  pickedByName = null,
  remoteMicHint,
  onUnlinkRemoteMic,
  stageOverlay,
  viewportOverlay,
  onStartWithMic,
  onToggleFullStage,
  onTryAnotherVersion,
  onNextInQueue,
  onPlaybackTick,
  onVideoEnded,
  onPlayerBroken,
  onRetryPlayback,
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
  const [isNativeFullscreen, setIsNativeFullscreen] = useState(false);
  const [playerResetNonce, setPlayerResetNonce] = useState(0);

  const videoId = track?.videoId ?? null;
  const videoIdRef = useRef<string | null>(videoId);
  videoIdRef.current = videoId;
  const hasChosenModeRef = useRef(hasChosenMode);
  hasChosenModeRef.current = hasChosenMode;
  const attemptRef = useRef(attemptId);
  attemptRef.current = attemptId;
  const startedAttemptRef = useRef<string | null>(null);
  const lastKnownTimeRef = useRef(0);
  const errorRetryCountRef = useRef(0);
  const retryTimerRef = useRef<number | null>(null);
  const pendingStartSecRef = useRef<number | null>(null);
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

  useEffect(() => {
    if (retryTimerRef.current !== null) {
      window.clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
    errorRetryCountRef.current = 0;
    lastKnownTimeRef.current = 0;
    pendingStartSecRef.current = null;
    setPlayerError(null);
    setAutoplayBlocked(false);
    setCurrentTimeSec(0);
    setPlaybackState("unstarted");
  }, [attemptId]);

  useEffect(() => {
    if (!videoId) {
      startedAttemptRef.current = null;
      mountedVideoIdRef.current = null;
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
    const targetVideoId = videoId;

    loadYouTubeIframeApi()
      .then((YT) => {
        if (cancelled || !ytHostRef.current) {
          return;
        }

        if (!playerRef.current) {
          const mountNode = document.createElement("div");
          ytHostRef.current.innerHTML = "";
          ytHostRef.current.appendChild(mountNode);

          const playerVars: Record<string, string | number> = {
            autoplay: hasChosenModeRef.current ? 1 : 0,
            playsinline: 1,
            rel: 0,
            iv_load_policy: 3,
            enablejsapi: 1,
            origin: window.location.origin,
          };
          const resumeStart = pendingStartSecRef.current;
          pendingStartSecRef.current = null;
          if (resumeStart && resumeStart > 0) {
            playerVars.start = Math.floor(resumeStart);
          }

          mountedVideoIdRef.current = targetVideoId;
          playerRef.current = new YT.Player(mountNode, {
            videoId: targetVideoId,
            width: "100%",
            height: "100%",
            playerVars,
            events: {
              onReady: ({ target }) => {
                try {
                  const iframe = target.getIframe();
                  if (!iframe.referrerPolicy) {
                    iframe.referrerPolicy = "strict-origin-when-cross-origin";
                  }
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
                  if (retryTimerRef.current !== null) {
                    window.clearTimeout(retryTimerRef.current);
                    retryTimerRef.current = null;
                  }
                  setAutoplayBlocked(false);
                  setPlayerError(null);
                }
                const activeTrack = trackRef.current;
                if (activeTrack) {
                  let t = 0;
                  try {
                    t = target.getCurrentTime() || 0;
                  } catch {
                    t = 0;
                  }
                  if (t > 0) {
                    lastKnownTimeRef.current = t;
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
              onError: ({ data }) => {
                if (retryTimerRef.current !== null) {
                  window.clearTimeout(retryTimerRef.current);
                  retryTimerRef.current = null;
                }
                if (
                  data === 5 &&
                  errorRetryCountRef.current < 2 &&
                  videoIdRef.current
                ) {
                  errorRetryCountRef.current += 1;
                  const attemptRetry = errorRetryCountRef.current;
                  const resumeSec = Math.max(
                    0,
                    Math.floor(lastKnownTimeRef.current),
                  );
                  const retryVideoId = videoIdRef.current;
                  if (attemptRetry === 1) {
                    retryTimerRef.current = window.setTimeout(() => {
                      retryTimerRef.current = null;
                      try {
                        playerRef.current?.loadVideoById({
                          videoId: retryVideoId,
                          startSeconds: resumeSec,
                        });
                      } catch {
                        // Ignore transient reload failure.
                      }
                    }, 500);
                  } else {
                    retryTimerRef.current = window.setTimeout(() => {
                      retryTimerRef.current = null;
                      if (playerRef.current) {
                        try {
                          playerRef.current.destroy();
                        } catch {
                          // Ignore destroy errors.
                        }
                        playerRef.current = null;
                      }
                      mountedVideoIdRef.current = null;
                      startedAttemptRef.current = null;
                      setPlayerReady(false);
                      pendingStartSecRef.current = resumeSec;
                      setPlayerResetNonce((n) => n + 1);
                    }, 700);
                  }
                  return;
                }
                setPlayerError(formatYouTubeErrorMessage(data));
                callbacksRef.current.onPlayerBroken();
              },
            },
          });
        } else if (mountedVideoIdRef.current !== targetVideoId) {
          if (!hasChosenModeRef.current) {
            mountedVideoIdRef.current = targetVideoId;
            try {
              playerRef.current.cueVideoById(targetVideoId);
            } catch {
              // Ignore cue errors before ready.
            }
          }
        }
      })
      .catch(() => {
        if (!cancelled) {
          setPlayerError(
            "Unable to load the video player right now. Check your connection.",
          );
          callbacksRef.current.onPlayerBroken();
        }
      });

    return () => {
      cancelled = true;
    };
  }, [videoId, playerResetNonce]);

  useEffect(() => {
    if (playerRef.current) {
      try {
        playerRef.current.setVolume(volume);
      } catch {
        // Ignore if player not ready.
      }
    }
  }, [volume]);

  useEffect(() => {
    if (!videoId || !hasChosenMode || !playerReady) {
      return;
    }
    if (startedAttemptRef.current === attemptId) {
      return;
    }
    const player = playerRef.current;
    if (!player) {
      return;
    }
    startedAttemptRef.current = attemptId;
    try {
      if (mountedVideoIdRef.current === videoId) {
        player.playVideo();
      } else {
        mountedVideoIdRef.current = videoId;
        player.loadVideoById(videoId);
      }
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
    }, 3500);

    return () => window.clearTimeout(checkTimer);
  }, [videoId, attemptId, hasChosenMode, playerReady, playerResetNonce]);

  useEffect(() => {
    if (!videoId || playbackState !== "playing") {
      return;
    }
    const timer = window.setInterval(() => {
      const player = playerRef.current;
      if (!player) {
        return;
      }
      try {
        const t = player.getCurrentTime() || 0;
        if (t > 0) {
          lastKnownTimeRef.current = t;
        }
        setCurrentTimeSec(t);
        callbacksRef.current.onPlaybackTick(
          attemptRef.current,
          videoId,
          t,
          "playing",
        );
      } catch {
        // Ignore polling errors.
      }
    }, 100);
    return () => window.clearInterval(timer);
  }, [videoId, playbackState]);

  useEffect(() => {
    return () => {
      if (retryTimerRef.current !== null) {
        window.clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
      if (playerRef.current) {
        try {
          playerRef.current.destroy();
        } catch {
          // Ignore destroy errors.
        }
        playerRef.current = null;
      }
      startedAttemptRef.current = null;
      mountedVideoIdRef.current = null;
      setPlayerReady(false);
    };
  }, []);

  const handleTogglePlayPause = () => {
    const player = playerRef.current;
    if (!player || !videoId) {
      return;
    }
    try {
      if (playbackState === "playing") {
        player.pauseVideo();
      } else {
        if (mountedVideoIdRef.current !== videoId) {
          mountedVideoIdRef.current = videoId;
          player.loadVideoById(videoId);
        } else {
          player.playVideo();
        }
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
    const player = playerRef.current;
    if (!player) {
      return;
    }
    try {
      if (videoId && mountedVideoIdRef.current !== videoId) {
        mountedVideoIdRef.current = videoId;
        player.loadVideoById(videoId);
      } else {
        player.playVideo();
      }
      setAutoplayBlocked(false);
    } catch {
      // Ignore play error.
    }
  };

  const handleRetryPlayback = () => {
    if (retryTimerRef.current !== null) {
      window.clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
    errorRetryCountRef.current = 0;
    pendingStartSecRef.current = null;
    setPlayerError(null);
    setAutoplayBlocked(false);
    if (playerRef.current) {
      try {
        playerRef.current.destroy();
      } catch {
        // Ignore destroy errors.
      }
      playerRef.current = null;
    }
    mountedVideoIdRef.current = null;
    startedAttemptRef.current = null;
    setPlayerReady(false);
    setPlayerResetNonce((n) => n + 1);
    onRetryPlayback?.();
  };

  useEffect(() => {
    const syncFullscreen = () => {
      const doc = document as Document & {
        webkitFullscreenElement?: Element | null;
      };
      const fsEl = doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
      setIsNativeFullscreen(Boolean(fsEl && fsEl === stageContainerRef.current));
    };

    document.addEventListener("fullscreenchange", syncFullscreen);
    document.addEventListener("webkitfullscreenchange", syncFullscreen);
    syncFullscreen();

    return () => {
      document.removeEventListener("fullscreenchange", syncFullscreen);
      document.removeEventListener("webkitfullscreenchange", syncFullscreen);
    };
  }, []);

  const handleToggleNativeFullscreen = () => {
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void> | void;
    };
    const activeFs =
      doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null;

    if (activeFs) {
      if (typeof document.exitFullscreen === "function") {
        void document.exitFullscreen().catch(() => undefined);
      } else if (typeof doc.webkitExitFullscreen === "function") {
        void doc.webkitExitFullscreen();
      }
      return;
    }

    const el = stageContainerRef.current as
      | (HTMLElement & {
          webkitRequestFullscreen?: () => Promise<void> | void;
        })
      | null;
    if (!el) {
      return;
    }
    if (typeof el.requestFullscreen === "function") {
      void el.requestFullscreen().catch(() => undefined);
    } else if (typeof el.webkitRequestFullscreen === "function") {
      void el.webkitRequestFullscreen();
    }
  };

  const isPlaying = playbackState === "playing";
  const showYouTubeLayer = Boolean(track && !playerError);
  const isUsingRemoteMic = Boolean(remoteMicName);
  const needsMicPrompt =
    !isUsingRemoteMic &&
    (micStatus === "denied" ||
      micStatus === "unavailable" ||
      micStatus === "disconnected");

  return (
    <section
      ref={stageContainerRef}
      className={`stage-frame ${isFullStage ? "stage-frame--full" : ""} ${
        isNativeFullscreen ? "stage-frame--native-fs" : ""
      } ${!track || hidden ? "stage-frame--collapsed" : ""}`}
      aria-label="Karaoke stage"
    >
      {track && !hidden && (
        <div className="stage-header">
          <div className="stage-title-group">
            <h2 className="stage-song-title">{track.title}</h2>
            <p className="stage-song-sub tabular">
              {track.artist} · {formatDuration(currentTimeSec)} /{" "}
              {formatDuration(track.durationSec)}
            </p>
          </div>

          <div className="stage-status-pills">
            {pickedByName && (
              <span className="status-pill status-pill--picker">
                <User size={14} aria-hidden="true" />
                <span>Picked by {pickedByName}</span>
              </span>
            )}
            {remoteMicName ? (
              <>
                <span className="status-pill status-pill--mic">
                  <Smartphone size={14} aria-hidden="true" />
                  <span>Mic: {remoteMicName}</span>
                </span>
                {onUnlinkRemoteMic && (
                  <button
                    type="button"
                    className="btn-ghost btn-unlink-mic"
                    onClick={onUnlinkRemoteMic}
                  >
                    <MicOff size={14} aria-hidden="true" />
                    <span>Unlink Mic</span>
                  </button>
                )}
              </>
            ) : (
              micStatus === "active" && (
                <span className="status-pill status-pill--mic">
                  <span className="mic-dot" aria-hidden="true" />
                  <span>Mic On</span>
                </span>
              )
            )}
          </div>
        </div>
      )}

      <div className="player-viewport">
        <div
          ref={ytHostRef}
          className="yt-host"
          style={{
            visibility: showYouTubeLayer ? "visible" : "hidden",
            pointerEvents: showYouTubeLayer ? "auto" : "none",
          }}
        />

        {track &&
          !hasChosenMode &&
          !playerError &&
          !viewportOverlay &&
          !isUsingRemoteMic &&
          (needsMicPrompt || micStatus === "requesting") && (
            <div className="stage-overlay-card">
              <h3 className="stage-overlay-title">{track.title}</h3>
              <p className="stage-overlay-copy">{track.artist}</p>
              {micStatus === "requesting" ? (
                <p className="stage-overlay-copy">
                  Allow microphone access in your browser to start playing...
                </p>
              ) : (
                <>
                  <p className="stage-overlay-copy stage-overlay-copy--error">
                    {remoteMicHint ||
                      micMessage ||
                      "Microphone access is required to sing and score."}
                  </p>
                  <div className="btn-row">
                    <button
                      type="button"
                      className="btn-primary"
                      onClick={onStartWithMic}
                    >
                      <Mic size={16} aria-hidden="true" />
                      <span>Enable Mic</span>
                    </button>
                  </div>
                </>
              )}
            </div>
          )}

        {track && autoplayBlocked && !playerError && (
          <div className="stage-overlay-card">
            <h3 className="stage-overlay-title">Tap to play</h3>
            <button
              type="button"
              className="btn-primary"
              onClick={handleTapToPlay}
            >
              <Play size={16} aria-hidden="true" />
              <span>Play Video</span>
            </button>
          </div>
        )}

        {track && playerError && (
          <div className="stage-overlay-card">
            <h3 className="stage-overlay-title">Video couldn&apos;t play</h3>
            <p className="stage-overlay-copy">{playerError}</p>
            <div className="btn-row">
              <button
                type="button"
                className="btn-primary"
                onClick={handleRetryPlayback}
              >
                <Play size={15} aria-hidden="true" />
                <span>Retry</span>
              </button>
              {hasAlternateVersions && (
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={onTryAnotherVersion}
                >
                  <RefreshCw size={15} aria-hidden="true" />
                  <span>Try Another</span>
                </button>
              )}
              {hasNextInQueue && (
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={onNextInQueue}
                >
                  <span>Next Song</span>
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
                <span>Open on YouTube</span>
              </a>
            </div>
          </div>
        )}

        {viewportOverlay}
      </div>

      {track && !hidden && (
        <StageControls
          track={track}
          hasChosenMode={hasChosenMode}
          micStatus={micStatus}
          micMessage={micMessage}
          isUsingRemoteMic={isUsingRemoteMic}
          isPlaying={isPlaying}
          isFullStage={isFullStage}
          isNativeFullscreen={isNativeFullscreen}
          hasNextInQueue={hasNextInQueue}
          onStartWithMic={onStartWithMic}
          onTogglePlayPause={handleTogglePlayPause}
          onToggleFullStage={onToggleFullStage}
          onToggleNativeFullscreen={handleToggleNativeFullscreen}
          onNextInQueue={onNextInQueue}
        />
      )}

      {stageOverlay}
    </section>
  );
}
