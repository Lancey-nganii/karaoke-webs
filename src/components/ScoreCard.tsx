"use client";

import { AlertCircle, ArrowRight, RotateCcw, Search } from "lucide-react";
import type { ScoreResult } from "@/lib/types";

interface ScoreCardProps {
  result: ScoreResult;
  hasNextInQueue: boolean;
  onSingAgain: () => void;
  onPlayNext: () => void;
  onFindAnother: () => void;
}

export function ScoreCard({
  result,
  hasNextInQueue,
  onSingAgain,
  onPlayNext,
  onFindAnother,
}: ScoreCardProps) {
  if (!result.scorable) {
    return (
      <section className="score-card" aria-label="Singing score result">
        <div className="score-details">
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 8,
              color: "var(--color-danger-text)",
              fontWeight: 700,
              fontSize: 16,
            }}
          >
            <AlertCircle size={18} aria-hidden="true" />
            <span>Couldn&apos;t hear enough clear singing</span>
          </div>
          <p className="score-caveat" style={{ color: "var(--color-text-secondary)" }}>
            {result.message}
          </p>
          <p className="score-caveat">{result.explanation}</p>
        </div>

        <div className="btn-row">
          <button type="button" className="btn-primary" onClick={onSingAgain}>
            <RotateCcw size={15} aria-hidden="true" />
            <span>Sing again</span>
          </button>
          {hasNextInQueue && (
            <button type="button" className="btn-secondary" onClick={onPlayNext}>
              <span>Play next</span>
              <ArrowRight size={15} aria-hidden="true" />
            </button>
          )}
          <button type="button" className="btn-secondary" onClick={onFindAnother}>
            <Search size={15} aria-hidden="true" />
            <span>Find another song</span>
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="score-card" aria-label="Singing score result">
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 20 }}>
        <div className="score-main">
          <span className="score-value tabular">{result.totalScore}</span>
          <span className="score-denominator tabular">/ 100</span>
        </div>

        <div className="score-details">
          <p className="score-explanation">{result.explanation}</p>
          <div className="score-breakdown tabular">
            <span>
              Note steadiness: <strong>{result.steadinessScore}</strong>/100 (60%)
            </span>
            <span>
              Tone clarity: <strong>{result.clarityScore}</strong>/100 (40%)
            </span>
          </div>
          <p className="score-caveat">
            Measures vocal consistency locally in your browser (not melody or lyric accuracy).
          </p>
        </div>
      </div>

      <div className="btn-row">
        <button type="button" className="btn-primary" onClick={onSingAgain}>
          <RotateCcw size={15} aria-hidden="true" />
          <span>Sing again</span>
        </button>
        {hasNextInQueue && (
          <button type="button" className="btn-secondary" onClick={onPlayNext}>
            <span>Play next</span>
            <ArrowRight size={15} aria-hidden="true" />
          </button>
        )}
        <button type="button" className="btn-secondary" onClick={onFindAnother}>
          <Search size={15} aria-hidden="true" />
          <span>Find another song</span>
        </button>
      </div>
    </section>
  );
}
