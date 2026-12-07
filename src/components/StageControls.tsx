"use client";

import {
  Flag,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  Pause,
  Play,
  SkipForward,
  SlidersHorizontal,
} from "lucide-react";
import { buildReportIssueUrl } from "@/lib/brand";
import type { MicStatus } from "@/lib/scoring/mic-controller";
import type { KaraokeTrack, ScoringMode } from "@/lib/types";

interface StageControlsProps {
  track: KaraokeTrack;
  hasChosenMode: boolean;
  scoringMode: ScoringMode;
  micStatus: MicStatus;
  micMessage: string | null;
  micMeterLevel: number;
  micClipped: boolean;
  micCalibrating: boolean;
  isPlaying: boolean;
  isFullStage: boolean;
  hasNextInQueue: boolean;
  onStartWithMic: () => void;
  onPlayWithoutScoring: () => void;
  onMicCheck: () => void;
  onTurnOffMic: () => void;
  onTogglePlayPause: () => void;
  onToggleFullStage: () => void;
  onRequestNativeFullscreen: () => void;
  onNextInQueue: () => void;
}

export function StageControls({
  track,
  hasChosenMode,
  scoringMode,
  micStatus,
  micMessage,
  micMeterLevel,
  micClipped,
  micCalibrating,
  isPlaying,
  isFullStage,
  hasNextInQueue,
  onStartWithMic,
  onPlayWithoutScoring,
  onMicCheck,
  onTurnOffMic,
  onTogglePlayPause,
  onToggleFullStage,
  onRequestNativeFullscreen,
  onNextInQueue,
}: StageControlsProps) {
  const showMeter = micStatus === "active" || micCalibrating;
  const meterPct = Math.max(4, Math.min(100, Math.round(micMeterLevel * 100)));

  return (
    <div className="stage-controls-wrap">
      <div className="stage-actions">
        <div className="btn-row">
          {!hasChosenMode ? (
            <>
              <button
                type="button"
                className="btn-primary"
                onClick={onStartWithMic}
              >
                <Mic size={16} aria-hidden="true" />
                <span>Sing with Mic</span>
              </button>

              <button
                type="button"
                className="btn-secondary"
                onClick={onPlayWithoutScoring}
              >
                <Play size={15} aria-hidden="true" />
                <span>Just Play</span>
              </button>

              <button
                type="button"
                className="btn-ghost"
                disabled={micCalibrating}
                onClick={onMicCheck}
              >
                <SlidersHorizontal size={15} aria-hidden="true" />
                <span>{micCalibrating ? "Checking..." : "Mic Check"}</span>
              </button>
            </>
          ) : (
            <>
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

              {micStatus === "active" ? (
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={onTurnOffMic}
                >
                  <MicOff size={15} aria-hidden="true" />
                  <span>Mic Off</span>
                </button>
              ) : (
                <button
                  type="button"
                  className="btn-primary"
                  onClick={onStartWithMic}
                >
                  <Mic size={15} aria-hidden="true" />
                  <span>
                    {scoringMode === "no_mic" ? "Turn Mic On" : "Retry Mic"}
                  </span>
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
            </>
          )}
        </div>

        <div className="btn-row">
          <button
            type="button"
            className="btn-secondary"
            onClick={onRequestNativeFullscreen}
            title="Fullscreen"
          >
            <Maximize2 size={15} aria-hidden="true" />
            <span>Fullscreen</span>
          </button>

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
        </div>
      </div>

      {showMeter && (
        <div className="mic-strip" aria-live="polite">
          <div className="meter-group">
            <span className="meter-label">
              {micCalibrating ? "Checking room..." : "Mic level"}
            </span>
            <div
              className="meter-track"
              role="progressbar"
              aria-label="Microphone input level"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={meterPct}
            >
              <div
                className={`meter-fill ${micClipped ? "meter-fill--clip" : ""}`}
                style={{ width: `${meterPct}%` }}
              />
            </div>
            <span className="meter-pct tabular">
              {micClipped ? "Too loud" : `${meterPct}%`}
            </span>
          </div>

          <span className="mic-tip">Use headphones for cleaner scoring.</span>
        </div>
      )}

      {micMessage && micStatus !== "active" && (
        <div className="notice-bar" role="status">
          <span>{micMessage}</span>
          {!hasChosenMode && (
            <button
              type="button"
              className="btn-secondary"
              onClick={onPlayWithoutScoring}
            >
              Just Play
            </button>
          )}
        </div>
      )}
    </div>
  );
}
