import { SCORING_CONFIG, type ScoringConfig } from "./config";
import type { ScoreResult } from "../types";

export type PlayerPlaybackState =
  | "unstarted"
  | "playing"
  | "paused"
  | "buffering"
  | "cued"
  | "ended";

export interface TakeFrameInput {
  attemptId: string;
  videoId: string;
  playbackTimeSec: number;
  playbackState: PlayerPlaybackState;
  pitchHz: number | null;
  clarity: number;
  rms: number;
  clipped: boolean;
}

interface VoicedFrame {
  timeSec: number;
  dtSec: number;
  cents: number;
  clarity: number;
}

function hzToCents(hz: number): number {
  return 1200 * Math.log2(hz / 440);
}

function median(values: number[]): number {
  if (values.length === 0) {
    return 0;
  }
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) {
    return (sorted[mid - 1] + sorted[mid]) / 2;
  }
  return sorted[mid];
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export class KaraokeTakeScorer {
  readonly attemptId: string;
  readonly videoId: string;
  readonly durationSec: number;
  private readonly config: ScoringConfig;
  private readonly noiseGateRms: number;

  private lastPlaybackTimeSec: number | null = null;
  private bypassedSec = 0;

  private currentSegment: VoicedFrame[] = [];
  private segments: VoicedFrame[][] = [];

  private voicedDurationSec = 0;
  private activeFrames = 0;
  private clippedFrames = 0;
  private unvoicedAboveGateFrames = 0;

  private inPhrase = false;
  private currentPhraseVoicedSec = 0;
  private unvoicedGapSec = 0;
  private phraseCount = 0;
  private currentPhraseCounted = false;

  private finalizedResult: ScoreResult | null = null;

  constructor(params: {
    attemptId: string;
    videoId: string;
    durationSec: number;
    ambientRms?: number;
    config?: ScoringConfig;
  }) {
    this.attemptId = params.attemptId;
    this.videoId = params.videoId;
    this.durationSec = Math.max(1, params.durationSec);
    this.config = params.config ?? SCORING_CONFIG;
    const ambient = Math.max(0, params.ambientRms ?? 0);
    this.noiseGateRms = Math.max(
      this.config.baseNoiseGateRms,
      ambient * this.config.ambientMultiplier,
    );
  }

  getNoiseGateRms(): number {
    return this.noiseGateRms;
  }

  resetForSeek(): void {
    this.sealCurrentSegment();
    this.lastPlaybackTimeSec = null;
    this.inPhrase = false;
    this.currentPhraseVoicedSec = 0;
    this.unvoicedGapSec = 0;
    this.currentPhraseCounted = false;
  }

  recordSeekJump(fromSec: number, toSec: number): void {
    if (this.finalizedResult) {
      return;
    }
    const delta = toSec - fromSec;
    if (delta > this.config.maxTimelineJumpSec) {
      this.bypassedSec += delta;
    }
    this.resetForSeek();
  }

  pushFrame(frame: TakeFrameInput): void {
    if (this.finalizedResult) {
      return;
    }
    if (
      frame.attemptId !== this.attemptId ||
      frame.videoId !== this.videoId
    ) {
      return;
    }
    if (frame.playbackState !== "playing") {
      this.lastPlaybackTimeSec = null;
      return;
    }
    if (!Number.isFinite(frame.playbackTimeSec) || frame.playbackTimeSec < 0) {
      return;
    }

    if (this.lastPlaybackTimeSec === null) {
      this.lastPlaybackTimeSec = frame.playbackTimeSec;
      return;
    }

    const rawDt = frame.playbackTimeSec - this.lastPlaybackTimeSec;
    this.lastPlaybackTimeSec = frame.playbackTimeSec;

    if (rawDt < 0) {
      this.resetForSeek();
      return;
    }

    if (rawDt > this.config.maxTimelineJumpSec) {
      this.bypassedSec += rawDt;
      this.resetForSeek();
      return;
    }

    const dtSec = Math.min(rawDt, this.config.maxFrameDtSec);
    if (dtSec <= 0) {
      return;
    }

    this.activeFrames += 1;
    if (frame.clipped) {
      this.clippedFrames += 1;
    }

    const aboveGate = frame.rms >= this.noiseGateRms;
    const isValidVoiced =
      aboveGate &&
      frame.pitchHz !== null &&
      frame.clarity >= this.config.mpmClarityThreshold;

    if (!isValidVoiced) {
      if (aboveGate) {
        this.unvoicedAboveGateFrames += 1;
      }
      this.sealCurrentSegment();
      if (this.inPhrase) {
        this.unvoicedGapSec += dtSec;
        if (this.unvoicedGapSec >= this.config.phraseGapSec) {
          this.inPhrase = false;
          this.currentPhraseVoicedSec = 0;
          this.unvoicedGapSec = 0;
          this.currentPhraseCounted = false;
        }
      }
      return;
    }

    this.voicedDurationSec += dtSec;

    if (!this.inPhrase) {
      this.inPhrase = true;
      this.currentPhraseVoicedSec = dtSec;
      this.unvoicedGapSec = 0;
      this.currentPhraseCounted = false;
    } else {
      this.currentPhraseVoicedSec += dtSec;
      this.unvoicedGapSec = 0;
    }

    if (
      !this.currentPhraseCounted &&
      this.currentPhraseVoicedSec >= this.config.minPhraseVoicedSec
    ) {
      this.phraseCount += 1;
      this.currentPhraseCounted = true;
    }

    const cents = hzToCents(frame.pitchHz!);
    const voicedFrame: VoicedFrame = {
      timeSec: frame.playbackTimeSec,
      dtSec,
      cents,
      clarity: clamp(frame.clarity, 0, 1),
    };

    if (this.currentSegment.length === 0) {
      this.currentSegment.push(voicedFrame);
      return;
    }

    const segMedian = median(this.currentSegment.map((f) => f.cents));
    if (Math.abs(cents - segMedian) > this.config.noteChangeCents) {
      this.sealCurrentSegment();
    }
    this.currentSegment.push(voicedFrame);
  }

  private sealCurrentSegment(): void {
    if (this.currentSegment.length === 0) {
      return;
    }
    const segDuration = this.currentSegment.reduce((acc, f) => acc + f.dtSec, 0);
    if (segDuration >= this.config.minSegmentDurationSec) {
      this.segments.push(this.currentSegment);
    }
    this.currentSegment = [];
  }

  getVoicedDurationSec(): number {
    return this.voicedDurationSec;
  }

  private computeSteadinessScore(segments: VoicedFrame[][]): number {
    if (segments.length === 0) {
      return 0;
    }

    let weightedSum = 0;
    let totalDuration = 0;
    const halfWin = this.config.vibratoSmoothWindowSec / 2;

    for (const seg of segments) {
      const trim =
        seg.length > this.config.transitionTrimFrames * 2 + 2
          ? this.config.transitionTrimFrames
          : 0;
      const core = seg.slice(trim, seg.length - trim);
      const segDur = core.reduce((acc, f) => acc + f.dtSec, 0);
      if (segDur <= 0 || core.length === 0) {
        continue;
      }

      // Centered time-window smoothing preserves pitch wander/drift while tolerating ~5-7 Hz vibrato.
      const smoothedCents: number[] = new Array(core.length);
      for (let i = 0; i < core.length; i += 1) {
        const t = core[i].timeSec;
        let sum = 0;
        let weight = 0;
        for (let j = i; j >= 0 && t - core[j].timeSec <= halfWin; j -= 1) {
          sum += core[j].cents * core[j].dtSec;
          weight += core[j].dtSec;
        }
        for (
          let j = i + 1;
          j < core.length && core[j].timeSec - t <= halfWin;
          j += 1
        ) {
          sum += core[j].cents * core[j].dtSec;
          weight += core[j].dtSec;
        }
        smoothedCents[i] = weight > 0 ? sum / weight : core[i].cents;
      }

      const center = median(smoothedCents);
      let sqErr = 0;
      for (let i = 0; i < core.length; i += 1) {
        const diff = smoothedCents[i] - center;
        sqErr += diff * diff * core[i].dtSec;
      }
      const rmsErr = Math.sqrt(sqErr / segDur);

      const rawExcursions = core.map((f) => Math.abs(f.cents - center));
      const medRawExcursion = median(rawExcursions);
      const excessExcursion = Math.max(
        0,
        medRawExcursion - this.config.maxRawVibratoExcursionCents,
      );

      const combinedErr = rmsErr + excessExcursion * 0.5;
      const span =
        this.config.steadinessMaxErrorCents -
        this.config.steadinessFreeErrorCents;
      const normalized = clamp(
        1 - (combinedErr - this.config.steadinessFreeErrorCents) / span,
        0,
        1,
      );
      weightedSum += normalized * 100 * segDur;
      totalDuration += segDur;
    }

    return totalDuration > 0 ? weightedSum / totalDuration : 0;
  }

  private computeClarityScore(segments: VoicedFrame[][]): number {
    let weightedSum = 0;
    let totalDuration = 0;
    const span = this.config.clarityCeiling - this.config.clarityFloor;

    for (const seg of segments) {
      for (const frame of seg) {
        const normalized = clamp(
          (frame.clarity - this.config.clarityFloor) / span,
          0,
          1,
        );
        weightedSum += normalized * 100 * frame.dtSec;
        totalDuration += frame.dtSec;
      }
    }

    return totalDuration > 0 ? weightedSum / totalDuration : 0;
  }

  preview(): ScoreResult {
    if (this.finalizedResult) {
      return this.finalizedResult;
    }

    const segments = [...this.segments];
    if (this.currentSegment.length > 0) {
      const currentDur = this.currentSegment.reduce(
        (acc, f) => acc + f.dtSec,
        0,
      );
      if (currentDur >= this.config.minSegmentDurationSec) {
        segments.push(this.currentSegment);
      }
    }

    return this.evaluate(segments);
  }

  finalize(): ScoreResult {
    if (this.finalizedResult) {
      return this.finalizedResult;
    }

    this.sealCurrentSegment();
    this.finalizedResult = this.evaluate(this.segments);
    return this.finalizedResult;
  }

  private evaluate(segments: VoicedFrame[][]): ScoreResult {
    const clippedRatio =
      this.activeFrames > 0 ? this.clippedFrames / this.activeFrames : 0;
    const bypassRatio = this.bypassedSec / this.durationSec;

    if (bypassRatio > this.config.maxSeekBypassRatio) {
      return {
        attemptId: this.attemptId,
        videoId: this.videoId,
        scorable: false,
        totalScore: null,
        steadinessScore: null,
        clarityScore: null,
        voicedDurationSec: this.voicedDurationSec,
        phraseCount: this.phraseCount,
        segmentCount: segments.length,
        clippedRatio,
        reason: "seek_bypassed",
        message: "Too much of the song was skipped to score this take.",
        explanation: this.config.scoreExplanation,
      };
    }

    if (clippedRatio > this.config.maxClippedRatio) {
      return {
        attemptId: this.attemptId,
        videoId: this.videoId,
        scorable: false,
        totalScore: null,
        steadinessScore: null,
        clarityScore: null,
        voicedDurationSec: this.voicedDurationSec,
        phraseCount: this.phraseCount,
        segmentCount: segments.length,
        clippedRatio,
        reason: "excessive_clipping",
        message:
          "The microphone signal clipped too often. Try holding the mic slightly farther away or lowering input gain.",
        explanation: this.config.scoreExplanation,
      };
    }

    if (this.voicedDurationSec < this.config.minVoicedDurationSec) {
      const noisyRatio =
        this.activeFrames > 0
          ? this.unvoicedAboveGateFrames / this.activeFrames
          : 0;
      const reason =
        noisyRatio > 0.35 ? "excessive_noise" : "insufficient_singing";
      const message =
        reason === "excessive_noise"
          ? "Background noise made it hard to isolate a clear vocal tone. Try headphones or a quieter room."
          : "Not enough singing was detected during the song to build a reliable score.";
      return {
        attemptId: this.attemptId,
        videoId: this.videoId,
        scorable: false,
        totalScore: null,
        steadinessScore: null,
        clarityScore: null,
        voicedDurationSec: this.voicedDurationSec,
        phraseCount: this.phraseCount,
        segmentCount: segments.length,
        clippedRatio,
        reason,
        message,
        explanation: this.config.scoreExplanation,
      };
    }

    if (
      this.phraseCount < this.config.minPhraseCount ||
      segments.length === 0
    ) {
      return {
        attemptId: this.attemptId,
        videoId: this.videoId,
        scorable: false,
        totalScore: null,
        steadinessScore: null,
        clarityScore: null,
        voicedDurationSec: this.voicedDurationSec,
        phraseCount: this.phraseCount,
        segmentCount: segments.length,
        clippedRatio,
        reason: "insufficient_phrases",
        message:
          "Sing across several phrases so there is enough vocal input to score fairly.",
        explanation: this.config.scoreExplanation,
      };
    }

    const rawSteadiness = this.computeSteadinessScore(segments);
    const rawClarity = this.computeClarityScore(segments);
    const total = Math.round(
      clamp(
        this.config.weights.steadiness * rawSteadiness +
          this.config.weights.clarity * rawClarity,
        0,
        100,
      ),
    );

    return {
      attemptId: this.attemptId,
      videoId: this.videoId,
      scorable: true,
      totalScore: total,
      steadinessScore: Math.round(clamp(rawSteadiness, 0, 100)),
      clarityScore: Math.round(clamp(rawClarity, 0, 100)),
      voicedDurationSec: this.voicedDurationSec,
      phraseCount: this.phraseCount,
      segmentCount: segments.length,
      clippedRatio,
      message: "Completed take",
      explanation: this.config.scoreExplanation,
    };
  }
}
