// Centralized thresholds, audio constraints, and score weights for local mic scoring.
// Keep all tunable scoring parameters here so calibration and fixture tests share one source of truth.

export const SCORING_CONFIG = {
  weights: {
    steadiness: 0.6,
    clarity: 0.4,
  },
  micConstraints: {
    echoCancellation: true,
    noiseSuppression: false,
    autoGainControl: false,
  } satisfies MediaTrackConstraints,
  pitchMinHz: 75,
  pitchMaxHz: 1100,
  frameSize: 2048,
  hopSize: 512,
  mpmClarityThreshold: 0.55,
  mpmKeyMaxK: 0.9,
  baseNoiseGateRms: 0.012,
  ambientMultiplier: 2.4,
  clippingPeak: 0.98,
  maxClippedRatio: 0.25,
  noteChangeCents: 140,
  transitionTrimFrames: 2,
  minSegmentDurationSec: 0.25,
  vibratoSmoothWindowSec: 0.16,
  maxRawVibratoExcursionCents: 85,
  steadinessFreeErrorCents: 10,
  steadinessMaxErrorCents: 100,
  clarityFloor: 0.5,
  clarityCeiling: 0.96,
  phraseGapSec: 0.35,
  minPhraseVoicedSec: 0.25,
  minPhraseCount: 3,
  minVoicedDurationSec: 6.0,
  maxSeekBypassRatio: 0.25,
  maxFrameDtSec: 0.25,
  maxTimelineJumpSec: 1.5,
  scoreExplanation: "Based on steady notes and clear vocal input.",
  unscorableHeadline: "Couldn't hear enough clear singing",
} as const;

export type ScoringConfig = typeof SCORING_CONFIG;
