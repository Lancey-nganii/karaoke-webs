"use client";

import {
  Flag,
  Maximize2,
  Mic,
  Minimize2,
  Pause,
  Play,
  SkipForward,
} from "lucide-react";
import { buildReportIssueUrl } from "@/lib/brand";
import type { MicStatus } from "@/lib/scoring/mic-controller";
import type { KaraokeTrack } from "@/lib/types";

interface StageControlsProps {
  track: KaraokeTrack;
  hasChosenMode: boolean;
  micStatus: MicStatus;
  micMessage: string | null;
  isUsingRemoteMic?: boolean;
  isPlaying: boolean;
  isFullStage: boolean;
  isNativeFullscreen: boolean;
  hasNextInQueue: boolean;
  onStartWithMic: () => void;
  onTogglePlayPause: () => void;
  onToggleFullStage: () => void;
  onToggleNativeFullscreen: () => void;
  onNextInQueue: () => void;
}

export function StageControls({
  track,
  hasChosenMode,
  micStatus,
  micMessage,
  isUsingRemoteMic = false,
  isPlaying,
  isFullStage,
  isNativeFullscreen,
  hasNextInQueue,
  onStartWithMic,
  onTogglePlayPause,
  onToggleFullStage,
  onToggleNativeFullscreen,
  onNextInQueue,
}: StageControlsProps) {
  const needsMicAttention =
    !isUsingRemoteMic &&
    (micStatus === "denied" ||
      micStatus === "unavailable" ||
      micStatus === "disconnected");

  return (
    <div className="stage-controls-wrap">
      <div className="stage-actions">
        <div className="btn-row">
          {hasChosenMode && (
            <button
              type="button"
              className="btn-secondary"
              onClick={onTogglePlayPause}
            >
              {isPlaying ? (
                <>
                  <Pause size={15} aria-hidden="true" />
                  <span>Pause</span>
                </>
              ) : (
                <>
                  <Play size={15} aria-hidden="true" />
                  <span>Play</span>
                </>
              )}
            </button>
          )}

          {hasChosenMode && needsMicAttention && (
            <button
              type="button"
              className="btn-primary"
              onClick={onStartWithMic}
            >
              <Mic size={15} aria-hidden="true" />
              <span>Reconnect Mic</span>
            </button>
          )}

          {hasNextInQueue && (
            <button
              type="button"
              className="btn-secondary"
              onClick={onNextInQueue}
            >
              <SkipForward size={15} aria-hidden="true" />
              <span>Next</span>
            </button>
          )}
        </div>

        <div className="btn-row">
          <button
            type="button"
            className="btn-secondary"
            onClick={onToggleNativeFullscreen}
            title={isNativeFullscreen ? "Exit Fullscreen" : "Fullscreen"}
          >
            {isNativeFullscreen ? (
              <>
                <Minimize2 size={15} aria-hidden="true" />
                <span>Exit Fullscreen</span>
              </>
            ) : (
              <>
                <Maximize2 size={15} aria-hidden="true" />
                <span>Fullscreen</span>
              </>
            )}
          </button>

          {!isNativeFullscreen && (
            <>
              <button
                type="button"
                className={isFullStage ? "btn-secondary" : "btn-primary"}
                onClick={onToggleFullStage}
              >
                {isFullStage ? (
                  <>
                    <Minimize2 size={15} aria-hidden="true" />
                    <span>Back</span>
                  </>
                ) : (
                  <>
                    <Maximize2 size={15} aria-hidden="true" />
                    <span>Full Stage</span>
                  </>
                )}
              </button>

              <a
                className="btn-ghost"
                href={buildReportIssueUrl(track, "broken")}
                target="_blank"
                rel="noopener noreferrer"
              >
                <Flag size={14} aria-hidden="true" />
                <span>Report</span>
              </a>
            </>
          )}
        </div>
      </div>

      {hasChosenMode &&
        !isUsingRemoteMic &&
        micMessage &&
        micStatus !== "active" && (
          <div className="notice-bar" role="status">
            <span>{micMessage}</span>
          </div>
        )}
    </div>
  );
}
