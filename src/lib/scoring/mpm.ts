import { SCORING_CONFIG, type ScoringConfig } from "./config";

export interface PitchFrameMeasurement {
  pitchHz: number | null;
  clarity: number;
  rms: number;
  peak: number;
  clipped: boolean;
}

/**
 * Analyzes a single time-domain audio frame using the McLeod Pitch Method (NSDF).
 * Returns scale-invariant pitch (Hz) and clarity [0..1] alongside RMS/peak levels.
 */
export function analyzePitchFrame(
  samples: Float32Array,
  sampleRate: number,
  config: ScoringConfig = SCORING_CONFIG,
): PitchFrameMeasurement {
  const n = samples.length;
  if (n < 64 || !Number.isFinite(sampleRate) || sampleRate <= 0) {
    return { pitchHz: null, clarity: 0, rms: 0, peak: 0, clipped: false };
  }

  let sumSq = 0;
  let peak = 0;
  for (let i = 0; i < n; i += 1) {
    const v = samples[i];
    const abs = v < 0 ? -v : v;
    if (abs > peak) {
      peak = abs;
    }
    sumSq += v * v;
  }

  const rms = Math.sqrt(sumSq / n);
  const clipped = peak >= config.clippingPeak;

  if (rms < 1e-5) {
    return { pitchHz: null, clarity: 0, rms, peak, clipped };
  }

  const minLag = Math.max(2, Math.floor(sampleRate / config.pitchMaxHz));
  const maxLag = Math.min(
    Math.floor(n / 2),
    Math.ceil(sampleRate / config.pitchMinHz),
  );

  if (maxLag <= minLag + 2) {
    return { pitchHz: null, clarity: 0, rms, peak, clipped };
  }

  // Prefix energy sum allows O(1) denominator updates for m(tau).
  const prefixSq = new Float64Array(n + 1);
  for (let i = 0; i < n; i += 1) {
    const v = samples[i];
    prefixSq[i + 1] = prefixSq[i] + v * v;
  }

  const nsdf = new Float64Array(maxLag + 1);
  for (let tau = minLag; tau <= maxLag; tau += 1) {
    const limit = n - tau;
    let acf = 0;
    for (let i = 0; i < limit; i += 1) {
      acf += samples[i] * samples[i + tau];
    }
    const mTau = prefixSq[limit] + (prefixSq[n] - prefixSq[tau]);
    nsdf[tau] = mTau > 0 ? (2 * acf) / mTau : 0;
  }

  // Extract the peak inside each positive NSDF lobe after the first zero crossing.
  const keyMaxLags: number[] = [];
  let tau = minLag;
  while (tau <= maxLag && nsdf[tau] > 0) {
    tau += 1;
  }

  while (tau <= maxLag) {
    while (tau <= maxLag && nsdf[tau] <= 0) {
      tau += 1;
    }
    if (tau > maxLag) {
      break;
    }
    let bestTau = tau;
    let bestVal = nsdf[tau];
    while (tau <= maxLag && nsdf[tau] > 0) {
      if (nsdf[tau] > bestVal) {
        bestVal = nsdf[tau];
        bestTau = tau;
      }
      tau += 1;
    }
    if (bestVal > 0) {
      keyMaxLags.push(bestTau);
    }
  }

  if (keyMaxLags.length === 0) {
    return { pitchHz: null, clarity: 0, rms, peak, clipped };
  }

  let globalMax = 0;
  for (const lag of keyMaxLags) {
    if (nsdf[lag] > globalMax) {
      globalMax = nsdf[lag];
    }
  }

  const threshold = config.mpmKeyMaxK * globalMax;
  let chosenLag = keyMaxLags[0];
  for (const lag of keyMaxLags) {
    if (nsdf[lag] >= threshold) {
      chosenLag = lag;
      break;
    }
  }

  // Parabolic interpolation around chosenLag for sub-sample frequency precision.
  let refinedLag = chosenLag;
  if (chosenLag > minLag && chosenLag < maxLag) {
    const prev = nsdf[chosenLag - 1];
    const curr = nsdf[chosenLag];
    const next = nsdf[chosenLag + 1];
    const denom = 2 * (prev - 2 * curr + next);
    if (Math.abs(denom) > 1e-12) {
      const delta = (prev - next) / denom;
      if (delta >= -1 && delta <= 1) {
        refinedLag = chosenLag + delta;
      }
    }
  }

  const clarity = Math.max(0, Math.min(1, nsdf[chosenLag]));
  const pitchHz = refinedLag > 0 ? sampleRate / refinedLag : null;

  if (
    pitchHz === null ||
    !Number.isFinite(pitchHz) ||
    pitchHz < config.pitchMinHz ||
    pitchHz > config.pitchMaxHz
  ) {
    return { pitchHz: null, clarity, rms, peak, clipped };
  }

  return { pitchHz, clarity, rms, peak, clipped };
}
