"use client";

import { Check, Music2, Play, Plus } from "lucide-react";
import { formatDuration } from "@/lib/duration";
import type { KaraokeTrack } from "@/lib/types";

interface SongCardProps {
  track: KaraokeTrack;
  isQueued: boolean;
  isActive: boolean;
  allowPlayNow?: boolean;
  busy?: boolean;
  onQueueToggle: (track: KaraokeTrack) => void;
  onSingNow?: (track: KaraokeTrack) => void;
}

export function SongCard({
  track,
  isQueued,
  isActive,
  allowPlayNow = true,
  busy = false,
  onQueueToggle,
  onSingNow,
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
            height={54}
            loading="lazy"
          />
        ) : (
          <Music2 size={20} color="#D9944A" aria-hidden="true" />
        )}
        <span className="song-thumb-duration tabular">
          {formatDuration(track.durationSec)}
        </span>
      </div>

      <div className="song-info">
        <h3 className="song-title" title={track.title}>
          {track.title}
        </h3>
        <p className="song-meta" title={track.artist}>
          {track.artist}
        </p>
      </div>

      <div className="song-actions">
        {allowPlayNow && onSingNow && (
          <button
            type="button"
            className="btn-sing-now"
            disabled={busy}
            onClick={() => onSingNow(track)}
          >
            <Play size={14} aria-hidden="true" />
            <span>Play</span>
          </button>
        )}

        <button
          type="button"
          className={isQueued ? "btn-queue-ready" : "btn-queue-add"}
          disabled={busy}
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
      </div>
    </article>
  );
}
