"use client";

import { ArrowDown, ArrowUp, Play, Plus, Trash2, X } from "lucide-react";
import { formatDuration, formatWaitEstimate } from "@/lib/duration";
import type { KaraokeTrack, QueueItem } from "@/lib/types";

interface QueueRailProps {
  queue: QueueItem[];
  starterPicks: KaraokeTrack[];
  isActiveMobilePanel?: boolean;
  onPlayNow: (queueId: string) => void;
  onMove: (queueId: string, direction: "up" | "down") => void;
  onRemove: (queueId: string) => void;
  onClear: () => void;
  onQuickAdd: (track: KaraokeTrack) => void;
}

export function QueueRail({
  queue,
  starterPicks,
  isActiveMobilePanel = false,
  onPlayNow,
  onMove,
  onRemove,
  onClear,
  onQuickAdd,
}: QueueRailProps) {
  const totalSec = queue.reduce((sum, item) => sum + item.track.durationSec, 0);

  let runningSec = 0;

  return (
    <aside
      className={`queue-rail ${isActiveMobilePanel ? "queue-rail--active-panel" : ""}`}
      aria-label="Up Next queue"
    >
      <div className="queue-head">
        <h2>Up Next</h2>
        <div style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
          <span className="queue-count tabular">
            {queue.length} {queue.length === 1 ? "song" : "songs"}
            {queue.length > 0 ? ` · ${formatDuration(totalSec)}` : ""}
          </span>
          {queue.length > 0 && (
            <button
              type="button"
              className="btn-ghost"
              onClick={onClear}
              aria-label="Clear Up Next queue"
            >
              <Trash2 size={14} aria-hidden="true" />
              <span>Clear</span>
            </button>
          )}
        </div>
      </div>

      {queue.length === 0 ? (
        <div className="queue-empty">
          <p>
            Your Up Next list is empty. Add any karaoke song to line up your
            next track, or pick a starter below.
          </p>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {starterPicks.slice(0, 3).map((track) => (
              <button
                key={track.videoId}
                type="button"
                className="starter-pick-btn"
                onClick={() => onQuickAdd(track)}
              >
                <span style={{ minWidth: 0 }}>
                  <strong style={{ display: "block", fontSize: 14 }}>
                    {track.title}
                  </strong>
                  <span style={{ fontSize: 12, color: "var(--color-text-muted)" }}>
                    {track.artist}
                  </span>
                </span>
                <Plus size={16} color="#D9944A" aria-hidden="true" />
              </button>
            ))}
          </div>
        </div>
      ) : (
        <ol className="queue-list" style={{ listStyle: "none" }}>
          {queue.map((item, idx) => {
            const waitLabel = formatWaitEstimate(runningSec);
            runningSec += item.track.durationSec;

            return (
              <li key={item.queueId} className="queue-item">
                <div className="queue-item-top">
                  <div style={{ minWidth: 0 }}>
                    <div className="queue-item-title">
                      <span
                        className="tabular"
                        style={{ color: "var(--color-text-quiet)", marginRight: 6 }}
                      >
                        #{idx + 1}
                      </span>
                      {item.track.title}
                    </div>
                    <div className="queue-item-sub">
                      {item.track.artist} · {formatDuration(item.track.durationSec)}
                    </div>
                  </div>
                  <span className="queue-wait tabular">{waitLabel}</span>
                </div>

                <div className="queue-item-controls">
                  <button
                    type="button"
                    className="btn-sing-now"
                    onClick={() => onPlayNow(item.queueId)}
                  >
                    <span
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 5,
                      }}
                    >
                      <Play size={12} aria-hidden="true" />
                      Play Now
                    </span>
                  </button>

                  <div style={{ display: "inline-flex", gap: 4 }}>
                    <button
                      type="button"
                      className="icon-mini-btn"
                      disabled={idx === 0}
                      aria-label={`Move ${item.track.title} up`}
                      onClick={() => onMove(item.queueId, "up")}
                    >
                      <ArrowUp size={15} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="icon-mini-btn"
                      disabled={idx === queue.length - 1}
                      aria-label={`Move ${item.track.title} down`}
                      onClick={() => onMove(item.queueId, "down")}
                    >
                      <ArrowDown size={15} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="icon-mini-btn"
                      aria-label={`Remove ${item.track.title} from Up Next`}
                      onClick={() => onRemove(item.queueId)}
                    >
                      <X size={15} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </aside>
  );
}
