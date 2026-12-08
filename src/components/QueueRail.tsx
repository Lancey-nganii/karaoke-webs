"use client";

import { ArrowDown, ArrowUp, Play, Trash2, X } from "lucide-react";
import { formatDuration, formatWaitEstimate } from "@/lib/duration";
import type { KaraokeTrack } from "@/lib/types";

export interface DisplayQueueItem {
  id: string;
  track: KaraokeTrack;
  addedByName?: string;
  canRemove: boolean;
}

interface QueueRailProps {
  items: DisplayQueueItem[];
  canManageOrder: boolean;
  canClear: boolean;
  isActiveMobilePanel?: boolean;
  busy?: boolean;
  onPlayNow?: (id: string) => void;
  onMove?: (id: string, direction: "up" | "down") => void;
  onRemove: (id: string) => void;
  onClear?: () => void;
}

export function QueueRail({
  items,
  canManageOrder,
  canClear,
  isActiveMobilePanel = false,
  busy = false,
  onPlayNow,
  onMove,
  onRemove,
  onClear,
}: QueueRailProps) {
  const totalSec = items.reduce((sum, item) => sum + item.track.durationSec, 0);
  let runningSec = 0;

  return (
    <aside
      className={`queue-rail ${isActiveMobilePanel ? "queue-rail--active-panel" : ""}`}
      aria-label="Up Next queue"
    >
      <div className="queue-head">
        <h2>Up Next</h2>
        <div className="queue-head-meta">
          {items.length > 0 && (
            <span className="queue-count tabular">
              {items.length} {items.length === 1 ? "song" : "songs"} ·{" "}
              {formatDuration(totalSec)}
            </span>
          )}
          {canClear && items.length > 0 && onClear && (
            <button
              type="button"
              className="btn-ghost"
              disabled={busy}
              onClick={onClear}
              aria-label="Clear Up Next queue"
            >
              <Trash2 size={14} aria-hidden="true" />
              <span>Clear</span>
            </button>
          )}
        </div>
      </div>

      {items.length === 0 ? (
        <div className="queue-empty">
          <p className="queue-empty-title">No songs in queue</p>
          <p className="queue-empty-copy">
            Search for a song and tap Queue to line it up next.
          </p>
        </div>
      ) : (
        <ol className="queue-list">
          {items.map((item, idx) => {
            const waitLabel = formatWaitEstimate(runningSec);
            runningSec += item.track.durationSec;

            return (
              <li key={item.id} className="queue-item">
                <div className="queue-item-top">
                  <div className="queue-item-text">
                    <div className="queue-item-title">
                      <span className="queue-pos tabular">#{idx + 1}</span>
                      <span>{item.track.title}</span>
                    </div>
                    <div className="queue-item-sub">
                      {item.track.artist} · {formatDuration(item.track.durationSec)}
                      {item.addedByName ? ` · Picked by ${item.addedByName}` : ""}
                    </div>
                  </div>
                  <span className="queue-wait tabular">{waitLabel}</span>
                </div>

                {(canManageOrder || item.canRemove) && (
                  <div className="queue-item-controls">
                    {canManageOrder && onPlayNow ? (
                      <button
                        type="button"
                        className="btn-queue-play"
                        disabled={busy}
                        onClick={() => onPlayNow(item.id)}
                      >
                        <Play size={13} aria-hidden="true" />
                        <span>Play</span>
                      </button>
                    ) : (
                      <span />
                    )}

                    <div className="queue-item-icons">
                      {canManageOrder && onMove && (
                        <>
                          <button
                            type="button"
                            className="icon-mini-btn"
                            disabled={busy || idx === 0}
                            aria-label={`Move ${item.track.title} up`}
                            onClick={() => onMove(item.id, "up")}
                          >
                            <ArrowUp size={15} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            className="icon-mini-btn"
                            disabled={busy || idx === items.length - 1}
                            aria-label={`Move ${item.track.title} down`}
                            onClick={() => onMove(item.id, "down")}
                          >
                            <ArrowDown size={15} aria-hidden="true" />
                          </button>
                        </>
                      )}

                      {item.canRemove && (
                        <button
                          type="button"
                          className="icon-mini-btn"
                          disabled={busy}
                          aria-label={`Remove ${item.track.title} from Up Next`}
                          onClick={() => onRemove(item.id)}
                        >
                          <X size={15} aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </aside>
  );
}
