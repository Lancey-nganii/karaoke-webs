"use client";

import { Maximize2 } from "lucide-react";
import type { KaraokeTrack } from "@/lib/types";

interface MobileMiniBarProps {
  track: KaraokeTrack | null;
  onOpenStage: () => void;
}

export function MobileMiniBar({ track, onOpenStage }: MobileMiniBarProps) {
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
            fontSize: 13,
            color: "var(--color-text-muted)",
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
        >
          {track.artist}
        </div>
      </div>

      <button type="button" className="btn-primary" onClick={onOpenStage}>
        <Maximize2 size={14} aria-hidden="true" />
        <span>Stage</span>
      </button>
    </div>
  );
}
