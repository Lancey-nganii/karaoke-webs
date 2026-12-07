"use client";

import { useEffect, useRef, useState } from "react";
import { AlertCircle, ArrowRight, RotateCcw, X } from "lucide-react";
import type { ScoreResult } from "@/lib/types";

interface ScoreModalProps {
  result: ScoreResult;
  songTitle?: string;
  hasNextInQueue: boolean;
  onSingAgain: () => void;
  onPlayNext: () => void;
  onClose: () => void;
}

interface ConfettiPiece {
  x: number;
  y: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  color: string;
  rotation: number;
  vRot: number;
  opacity: number;
}

const CONFETTI_COLORS = [
  "#d9944a",
  "#e8b87d",
  "#f0e9de",
  "#7ba382",
  "#a5cba9",
  "#e08c67",
];

function getScoreHeadline(score: number): string {
  if (score >= 90) {
    return "Encore!";
  }
  if (score >= 75) {
    return "Great job!";
  }
  if (score >= 60) {
    return "Nice singing!";
  }
  return "Keep singing!";
}

export function ScoreModal({
  result,
  songTitle,
  hasNextInQueue,
  onSingAgain,
  onPlayNext,
  onClose,
}: ScoreModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const primaryBtnRef = useRef<HTMLButtonElement | null>(null);

  const targetScore = result.scorable && result.totalScore !== null ? result.totalScore : 0;
  const [displayScore, setDisplayScore] = useState(0);

  // Focus primary action on open and close on Escape.
  useEffect(() => {
    primaryBtnRef.current?.focus();

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [onClose]);

  // Smooth count-up animation for the 0-100 score.
  useEffect(() => {
    if (!result.scorable) {
      setDisplayScore(0);
      return;
    }

    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (reducedMotion || targetScore === 0) {
      setDisplayScore(targetScore);
      return;
    }

    let rafId = 0;
    const durationMs = 900;
    const startMs = performance.now();

    const tick = (now: number) => {
      const progress = Math.min(1, (now - startMs) / durationMs);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplayScore(Math.round(targetScore * eased));
      if (progress < 1) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [result.scorable, targetScore]);

  // Warm confetti celebration on scorable takes (honoring prefers-reduced-motion).
  useEffect(() => {
    if (!result.scorable) {
      return;
    }
    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reducedMotion) {
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return;
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let width = window.innerWidth;
    let height = window.innerHeight;

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);

    const count = targetScore >= 75 ? 110 : 65;
    const pieces: ConfettiPiece[] = [];
    for (let i = 0; i < count; i += 1) {
      const side = i % 3;
      const fromLeft = side === 0;
      const fromRight = side === 1;
      const x = fromLeft
        ? width * 0.12
        : fromRight
          ? width * 0.88
          : width * (0.2 + Math.random() * 0.6);
      const y =
        side === 2 ? -20 - Math.random() * 60 : height * (0.45 + Math.random() * 0.15);
      const vx = fromLeft
        ? 3 + Math.random() * 7
        : fromRight
          ? -(3 + Math.random() * 7)
          : (Math.random() - 0.5) * 4;
      const vy =
        side === 2
          ? 2 + Math.random() * 4
          : -(7 + Math.random() * 8);

      pieces.push({
        x,
        y,
        vx,
        vy,
        w: 6 + Math.random() * 6,
        h: 4 + Math.random() * 5,
        color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
        rotation: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 0.22,
        opacity: 1,
      });
    }

    let rafId = 0;
    const startMs = performance.now();
    const totalMs = 3400;

    const frame = (now: number) => {
      const elapsed = now - startMs;
      ctx.clearRect(0, 0, width, height);

      const fadeFactor =
        elapsed > totalMs - 900
          ? Math.max(0, (totalMs - elapsed) / 900)
          : 1;

      for (const p of pieces) {
        p.vy += 0.22;
        p.vx *= 0.992;
        p.x += p.vx;
        p.y += p.vy;
        p.rotation += p.vRot;

        ctx.save();
        ctx.globalAlpha = p.opacity * fadeFactor;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      }

      if (elapsed < totalMs) {
        rafId = window.requestAnimationFrame(frame);
      } else {
        ctx.clearRect(0, 0, width, height);
      }
    };

    rafId = window.requestAnimationFrame(frame);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
    };
  }, [result.scorable, targetScore]);

  const steadiness = result.steadinessScore ?? 0;
  const clarity = result.clarityScore ?? 0;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="score-modal-heading"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      {result.scorable && (
        <canvas
          ref={canvasRef}
          className="confetti-canvas"
          aria-hidden="true"
        />
      )}

      <div className="score-modal-card">
        <button
          type="button"
          className="modal-close-btn"
          aria-label="Close score"
          onClick={onClose}
        >
          <X size={18} aria-hidden="true" />
        </button>

        {result.scorable ? (
          <>
            <h2 id="score-modal-heading" className="score-modal-heading">
              {getScoreHeadline(targetScore)}
            </h2>
            {songTitle && <p className="score-modal-song">{songTitle}</p>}

            <div className="score-modal-number-wrap">
              <span className="score-modal-number tabular">{displayScore}</span>
              <span className="score-modal-denom tabular">/ 100</span>
            </div>

            <div className="score-modal-meters">
              <div className="score-meter-row">
                <div className="score-meter-labels">
                  <span>Note steadiness</span>
                  <span className="tabular">{steadiness}%</span>
                </div>
                <div className="meter-track">
                  <div
                    className="meter-fill"
                    style={{ width: `${steadiness}%` }}
                  />
                </div>
              </div>

              <div className="score-meter-row">
                <div className="score-meter-labels">
                  <span>Tone clarity</span>
                  <span className="tabular">{clarity}%</span>
                </div>
                <div className="meter-track">
                  <div
                    className="meter-fill"
                    style={{
                      width: `${clarity}%`,
                      backgroundColor: "var(--color-ready)",
                    }}
                  />
                </div>
              </div>
            </div>

            <p className="score-modal-note">{result.explanation}</p>
          </>
        ) : (
          <>
            <div className="score-unscorable-icon">
              <AlertCircle size={28} color="#EEA298" aria-hidden="true" />
            </div>
            <h2 id="score-modal-heading" className="score-modal-heading">
              Couldn&apos;t hear enough clear singing
            </h2>
            {songTitle && <p className="score-modal-song">{songTitle}</p>}
            <p className="score-modal-note" style={{ marginTop: 6 }}>
              {result.message}
            </p>
          </>
        )}

        <div className="modal-actions">
          <button
            ref={primaryBtnRef}
            type="button"
            className="btn-primary"
            onClick={onSingAgain}
          >
            <RotateCcw size={15} aria-hidden="true" />
            <span>{result.scorable ? "Sing Again" : "Try Again"}</span>
          </button>

          {hasNextInQueue && (
            <button
              type="button"
              className="btn-secondary"
              onClick={onPlayNext}
            >
              <span>Play Next</span>
              <ArrowRight size={15} aria-hidden="true" />
            </button>
          )}

          <button type="button" className="btn-secondary" onClick={onClose}>
            <span>Close</span>
          </button>
        </div>
      </div>
    </div>
  );
}
