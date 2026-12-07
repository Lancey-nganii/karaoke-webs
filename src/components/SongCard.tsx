"use client";

import { Check, EyeOff, Flag, Music2, Play, Plus } from "lucide-react";
import { buildReportIssueUrl } from "@/lib/brand";
import { formatDuration } from "@/lib/duration";
import type { KaraokeTrack } from "@/lib/types";

interface SongCardProps {
  track: KaraokeTrack;
  isQueued: boolean;
  isActive: boolean;
  onQueueToggle: (track: KaraokeTrack) => void;
  onSingNow: (track: KaraokeTrack) => void;
  onHide?: (videoId: string) => void;
}

export function SongCard({
  track,
  isQueued,
  isActive,
  onQueueToggle,
  onSingNow,
  onHide,
}: SongCardProps) {
  return (
    <article
      className={`song-card ${isActive ? "song-card--active" : ""}`}
      aria-label={`${track.title} by ${track.artist}`}
    >
      <div className="song-thumb">
        {track.thumbnailUrl ? (
          <img
            src={track.thumbnailUrl}
            alt=""
            width={96}
            height={60}
            loading="lazy"
          />
        ) : (
          <Music2 size={22} color="#D9944A" aria-hidden="true" />
        )}
        <span className="song-thumb-duration tabular">
          {formatDuration(track.durationSec)}
        </span>
      </div>

      <div className="song-info">
        <h3 className="song-title" title={track.title}>
          {track.title}
        </h3>
        <p className="song-meta" title={`${track.artist} · ${track.channelTitle}`}>
          {track.artist} · {track.channelTitle}
        </p>
        <div className="song-badges">
          {track.isOpm && <span className="mini-tag mini-tag--opm">OPM</span>}
          {track.status === "sample" ? (
            <span className="mini-tag">Sample</span>
          ) : track.trustedChannel ? (
            <span className="mini-tag">Verified</span>
          ) : null}
        </div>
      </div>

      <div className="song-actions">
        <button
          type="button"
          className={isQueued ? "btn-queue-ready" : "btn-queue-add"}
          onClick={() => onQueueToggle(track)}
          aria-pressed={isQueued}
        >
          {isQueued ? (
            <>
              <Check size={14} aria-hidden="true" />
              <span>Queued</span>
            </>
          ) : (
            <>
              <Plus size={14} aria-hidden="true" />
              <span>Queue</span>
            </>
          )}
        </button>

        <div className="song-sub-actions">
          <button
            type="button"
            className="btn-sing-now"
            onClick={() => onSingNow(track)}
          >
            <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
              <Play size={11} aria-hidden="true" />
              Sing Now
            </span>
          </button>

          {track.source !== "catalog" && onHide && (
            <button
              type="button"
              className="icon-mini-btn"
              title="Hide this result"
              aria-label={`Hide ${track.title}`}
              onClick={() => onHide(track.videoId)}
            >
              <EyeOff size={14} aria-hidden="true" />
            </button>
          )}

          {track.status === "verified" && (
            <a
              className="icon-mini-btn"
              href={buildReportIssueUrl(track, "not_karaoke")}
              target="_blank"
              rel="noopener noreferrer"
              title="Report non-karaoke or broken video"
              aria-label={`Report ${track.title}`}
            >
              <Flag size={13} aria-hidden="true" />
            </a>
          )}
        </div>
      </div>
    </article>
  );
}
