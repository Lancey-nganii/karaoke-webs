"use client";

import { useEffect } from "react";
import { playCountdownTick } from "@/lib/scoring/celebration-sound";

interface UpNextCountdownProps {
  secondsLeft: number;
  pickedByName?: string | null;
}

export function UpNextCountdown({
  secondsLeft,
  pickedByName = null,
}: UpNextCountdownProps) {
  useEffect(() => {
    playCountdownTick(secondsLeft);
  }, [secondsLeft]);

  return (
    <div
      className="viewport-countdown"
      role="status"
      aria-live="polite"
      aria-label={`Starting in ${secondsLeft}`}
    >
      <div className="celebration-scale-wrap">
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
      {pickedByName && (
        <p className="countdown-caption">Picked by {pickedByName}</p>
      )}
    </div>
  );
}
