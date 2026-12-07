"use client";

import { useEffect } from "react";
import { playCountdownTick } from "@/lib/scoring/celebration-sound";
import type { KaraokeTrack } from "@/lib/types";

interface UpNextCountdownProps {
  secondsLeft: number;
  track: KaraokeTrack;
}

export function UpNextCountdown({ secondsLeft, track }: UpNextCountdownProps) {
  useEffect(() => {
    playCountdownTick(secondsLeft);
  }, [secondsLeft]);

  return (
    <div
      className="celebration-overlay celebration-overlay--countdown"
      role="status"
      aria-live="polite"
      aria-label={`Up next: ${track.title} by ${track.artist} in ${secondsLeft}`}
    >
      <div className="celebration-stage">
        <p className="countdown-label">Up next</p>
        <h2 className="countdown-title">{track.title}</h2>
        <p className="countdown-artist">{track.artist}</p>
        <div className="celebration-scale-wrap countdown-num-wrap">
          <span
            key={`ring-${secondsLeft}`}
            className="celebration-ring countdown-ring"
            aria-hidden="true"
          />
          <span
            key={`num-${secondsLeft}`}
            className="score-celebration-num countdown-num tabular"
          >
            {secondsLeft}
          </span>
        </div>
      </div>
    </div>
  );
}
