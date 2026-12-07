"use client";

import { Maximize2, Mic } from "lucide-react";
import type { MicStatus } from "@/lib/scoring/mic-controller";
import type { KaraokeTrack } from "@/lib/types";

interface MobileMiniBarProps {
  track: KaraokeTrack | null;
  micStatus: MicStatus;
  onOpenStage: () => void;
}

export function MobileMiniBar({
  track,
  micStatus,
  onOpenStage,
}: MobileMiniBarProps) {
  if (!track) {
    return null;
  }

  return (
    <div className="mobile-mini-bar">
      <div style={{ minWidth: 0 }}>
        <div
          style={{
            fontSize: 14,
            fontWeight: 600,
            color: "var(--color-text)",
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
        >
          {track.title}
        </div>
        <div
          style={{
            fontSize: 12,
            color: "var(--color-text-muted)",
            display: "flex",
            alignItems: "center",
            gap: 6,
          }}
        >
          <span>{track.artist}</span>
          {micStatus === "active" && (
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 4,
                color: "var(--color-accent)",
              }}
            >
              <Mic size={12} aria-hidden="true" />
              Mic on
            </span>
          )}
        </div>
      </div>

      <button
        type="button"
        className="btn-primary"
        style={{ minHeight: 38, padding: "6px 12px" }}
        onClick={onOpenStage}
      >
        <Maximize2 size={14} aria-hidden="true" />
        <span>Stage</span>
      </button>
    </div>
  );
}
