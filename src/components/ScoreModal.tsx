"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { playApplauseSound } from "@/lib/scoring/celebration-sound";
import type { ScoreResult } from "@/lib/types";

interface ScoreModalProps {
  result: ScoreResult;
  onComplete: () => void;
}

type ConfettiShape = "rect" | "circle" | "diamond" | "star";

interface ConfettiPiece {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  aspect: number;
  color: string;
  shape: ConfettiShape;
  rotation: number;
  vRot: number;
  tilt: number;
  vTilt: number;
  swayPhase: number;
  swayAmp: number;
  gravity: number;
  drag: number;
  bornMs: number;
  lifeMs: number;
}

const CONFETTI_COLORS = [
  "#d9944a",
  "#e3a35d",
  "#f0c987",
  "#f0e9de",
  "#7ba382",
  "#a5cba9",
  "#e08c67",
  "#d9776a",
];

function getUnscorableLabel(reason?: ScoreResult["reason"]): string {
  switch (reason) {
    case "seek_bypassed":
      return "Too much skipped";
    case "excessive_clipping":
      return "Mic was too loud";
    case "excessive_noise":
      return "Too much background noise";
    case "mic_unavailable":
      return "Phone mic unavailable";
    default:
      return "No singing heard";
  }
}

function drawFourPointStar(
  ctx: CanvasRenderingContext2D,
  outerRadius: number,
): void {
  const innerRadius = outerRadius * 0.4;
  ctx.beginPath();
  for (let i = 0; i < 8; i += 1) {
    const r = i % 2 === 0 ? outerRadius : innerRadius;
    const angle = (i * Math.PI) / 4;
    const px = Math.cos(angle) * r;
    const py = Math.sin(angle) * r;
    if (i === 0) {
      ctx.moveTo(px, py);
    } else {
      ctx.lineTo(px, py);
    }
  }
  ctx.closePath();
  ctx.fill();
}

export function ScoreModal({ result, onComplete }: ScoreModalProps) {
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;
  const completedRef = useRef(false);

  const targetScore =
    result.scorable && result.totalScore !== null ? result.totalScore : 0;
  const [displayScore, setDisplayScore] = useState(0);
  const [landed, setLanded] = useState(false);

  const finishOnce = useCallback(() => {
    if (completedRef.current) {
      return;
    }
    completedRef.current = true;
    onCompleteRef.current();
  }, []);

  // Auto-advance timer (keeps polling from restarting timers).
  useEffect(() => {
    completedRef.current = false;
    const durationMs = result.scorable ? 5000 : 2800;
    const timer = window.setTimeout(finishOnce, durationMs);

    const prevOverflow = document.body.style.overflow;
    if (!document.fullscreenElement) {
      document.body.style.overflow = "hidden";
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !document.fullscreenElement) {
        event.preventDefault();
        finishOnce();
      }
    };
    window.addEventListener("keydown", onKeyDown);

    return () => {
      window.clearTimeout(timer);
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [result.attemptId, result.scorable, finishOnce]);

  // Applause + celebratory chime fanfare when scorable.
  useEffect(() => {
    if (!result.scorable) {
      return;
    }
    const stopSound = playApplauseSound(targetScore);
    return () => {
      stopSound();
    };
  }, [result.attemptId, result.scorable, targetScore]);

  // Smooth cubic-out count-up animation with landing pop.
  useEffect(() => {
    if (!result.scorable) {
      setDisplayScore(0);
      setLanded(false);
      return;
    }

    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (reducedMotion || targetScore === 0) {
      setDisplayScore(targetScore);
      setLanded(true);
      return;
    }

    setDisplayScore(0);
    setLanded(false);
    let rafId = 0;
    const durationMs = 1050;
    const startMs = performance.now();

    const tick = (now: number) => {
      const progress = Math.min(1, (now - startMs) / durationMs);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplayScore(Math.round(targetScore * eased));
      if (progress < 1) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        setLanded(true);
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [result.attemptId, result.scorable, targetScore]);

  // Multi-wave high-DPI confetti + sparkle engine inside overlay bounds (works in fullscreen).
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
    const container = overlayRef.current;
    if (!canvas || !container) {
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
      const rect = container.getBoundingClientRect();
      width = rect.width > 0 ? rect.width : window.innerWidth;
      height = rect.height > 0 ? rect.height : window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver === "function") {
      resizeObserver = new ResizeObserver(resize);
      resizeObserver.observe(container);
    }
    window.addEventListener("resize", resize);

    const shapes: ConfettiShape[] = ["rect", "rect", "circle", "diamond", "star"];
    const pieces: ConfettiPiece[] = [];
    let colorCursor = 0;
    const nextColor = () => {
      const c = CONFETTI_COLORS[colorCursor % CONFETTI_COLORS.length];
      colorCursor += 1;
      return c;
    };

    const spawnCannons = (count: number, bornMs: number) => {
      for (let i = 0; i < count; i += 1) {
        const fromLeft = i % 2 === 0;
        const spreadAngle = fromLeft
          ? -Math.PI * (0.22 + Math.random() * 0.25)
          : -Math.PI * (0.53 + Math.random() * 0.25);
        const speed = 10 + Math.random() * 11;
        pieces.push({
          x: fromLeft ? width * 0.06 : width * 0.94,
          y: height * (0.72 + Math.random() * 0.2),
          vx: Math.cos(spreadAngle) * speed,
          vy: Math.sin(spreadAngle) * speed,
          size: 7 + Math.random() * 7,
          aspect: 0.45 + Math.random() * 0.45,
          color: nextColor(),
          shape: shapes[i % shapes.length],
          rotation: Math.random() * Math.PI * 2,
          vRot: (Math.random() - 0.5) * 0.24,
          tilt: Math.random() * Math.PI,
          vTilt: 0.08 + Math.random() * 0.12,
          swayPhase: Math.random() * Math.PI * 2,
          swayAmp: 0.25 + Math.random() * 0.5,
          gravity: 0.24 + Math.random() * 0.08,
          drag: 0.988,
          bornMs,
          lifeMs: 3600,
        });
      }
    };

    const spawnTopShower = (count: number, bornMs: number) => {
      for (let i = 0; i < count; i += 1) {
        pieces.push({
          x: width * (0.04 + Math.random() * 0.92),
          y: -16 - Math.random() * 70,
          vx: (Math.random() - 0.5) * 3.5,
          vy: 2.2 + Math.random() * 4.5,
          size: 6 + Math.random() * 7,
          aspect: 0.42 + Math.random() * 0.5,
          color: nextColor(),
          shape: shapes[(i + 1) % shapes.length],
          rotation: Math.random() * Math.PI * 2,
          vRot: (Math.random() - 0.5) * 0.2,
          tilt: Math.random() * Math.PI,
          vTilt: 0.09 + Math.random() * 0.1,
          swayPhase: Math.random() * Math.PI * 2,
          swayAmp: 0.45 + Math.random() * 0.65,
          gravity: 0.14 + Math.random() * 0.06,
          drag: 0.992,
          bornMs,
          lifeMs: 3900,
        });
      }
    };

    const spawnCenterFirework = (count: number, bornMs: number) => {
      const burstShapes: ConfettiShape[] = ["star", "diamond", "star", "rect", "circle"];
      for (let i = 0; i < count; i += 1) {
        const angle = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.25;
        const speed = 4.5 + Math.random() * 11.5;
        pieces.push({
          x: width * 0.5 + (Math.random() - 0.5) * 24,
          y: height * 0.5 + (Math.random() - 0.5) * 24,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 1.4,
          size: 6 + Math.random() * 8,
          aspect: 0.5 + Math.random() * 0.4,
          color: nextColor(),
          shape: burstShapes[i % burstShapes.length],
          rotation: Math.random() * Math.PI * 2,
          vRot: (Math.random() - 0.5) * 0.26,
          tilt: Math.random() * Math.PI,
          vTilt: 0.1 + Math.random() * 0.1,
          swayPhase: Math.random() * Math.PI * 2,
          swayAmp: 0.15 + Math.random() * 0.3,
          gravity: 0.16,
          drag: 0.976,
          bornMs,
          lifeMs: 3400,
        });
      }
    };

    // Wave 1 immediately at 0ms
    spawnCannons(120, 0);
    let wave2Done = false;
    let wave3Done = false;
    let wave4Done = false;
    let wave5Done = false;

    let rafId = 0;
    const startMs = performance.now();
    const totalMs = 5000;

    const frame = (now: number) => {
      const elapsed = now - startMs;

      if (!wave2Done && elapsed >= 420) {
        wave2Done = true;
        spawnTopShower(90, elapsed);
      }
      if (!wave3Done && elapsed >= 1020) {
        wave3Done = true;
        spawnCenterFirework(85, elapsed);
      }
      if (!wave4Done && targetScore >= 75 && elapsed >= 1950) {
        wave4Done = true;
        spawnCannons(75, elapsed);
      }
      if (!wave5Done && elapsed >= 3050) {
        wave5Done = true;
        spawnTopShower(65, elapsed);
      }

      ctx.clearRect(0, 0, width, height);

      const globalFade =
        elapsed > totalMs - 850
          ? Math.max(0, (totalMs - elapsed) / 850)
          : 1;

      for (const p of pieces) {
        const age = elapsed - p.bornMs;
        if (age < 0 || age > p.lifeMs) {
          continue;
        }
        p.vy += p.gravity;
        p.vx *= p.drag;
        p.vx += Math.sin(age * 0.008 + p.swayPhase) * p.swayAmp * 0.08;
        p.x += p.vx;
        p.y += p.vy;
        p.rotation += p.vRot;
        p.tilt += p.vTilt;

        const lifeFade =
          age > p.lifeMs - 650 ? Math.max(0, (p.lifeMs - age) / 650) : 1;
        const alpha = Math.min(globalFade, lifeFade);
        if (alpha <= 0.01) {
          continue;
        }

        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        ctx.scale(1, Math.max(0.25, Math.abs(Math.cos(p.tilt))));
        ctx.fillStyle = p.color;

        if (p.shape === "circle") {
          ctx.beginPath();
          ctx.arc(0, 0, p.size * 0.42, 0, Math.PI * 2);
          ctx.fill();
        } else if (p.shape === "diamond") {
          const half = p.size * 0.52;
          ctx.beginPath();
          ctx.moveTo(0, -half);
          ctx.lineTo(half * 0.72, 0);
          ctx.lineTo(0, half);
          ctx.lineTo(-half * 0.72, 0);
          ctx.closePath();
          ctx.fill();
        } else if (p.shape === "star") {
          drawFourPointStar(ctx, p.size * 0.58);
        } else {
          const h = p.size * p.aspect;
          ctx.fillRect(-p.size / 2, -h / 2, p.size, h);
        }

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
      resizeObserver?.disconnect();
    };
  }, [result.attemptId, result.scorable, targetScore]);

  const unscorableLabel = getUnscorableLabel(result.reason);

  return (
    <div
      ref={overlayRef}
      className="celebration-overlay"
      role="status"
      aria-live="assertive"
      aria-label={
        result.scorable
          ? `Your score is ${targetScore} out of 100`
          : unscorableLabel
      }
      onClick={finishOnce}
    >
      {result.scorable && (
        <canvas
          ref={canvasRef}
          className="confetti-canvas"
          aria-hidden="true"
        />
      )}

      <div className="celebration-stage">
        {result.scorable ? (
          <>
            <div className="celebration-scale-wrap">
              <span
                className="celebration-ring celebration-ring--1"
                aria-hidden="true"
              />
              <span
                className="celebration-ring celebration-ring--2"
                aria-hidden="true"
              />
              <span
                className="celebration-ring celebration-ring--3"
                aria-hidden="true"
              />
              {landed && (
                <span
                  className="celebration-ring celebration-ring--burst"
                  aria-hidden="true"
                />
              )}
              <span
                className={`score-celebration-num tabular ${
                  landed ? "score-celebration-num--pop" : ""
                }`}
              >
                {displayScore}
              </span>
            </div>
          </>
        ) : (
          <>
            <div className="celebration-scale-wrap">
              <span className="score-celebration-num score-celebration-num--muted tabular">
                --
              </span>
            </div>
            <p className="celebration-short-note">{unscorableLabel}</p>
          </>
        )}
      </div>
    </div>
  );
}
