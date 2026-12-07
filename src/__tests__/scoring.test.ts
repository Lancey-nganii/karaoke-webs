import { describe, expect, it } from "vitest";
import { analyzePitchFrame } from "@/lib/scoring/mpm";
import { KaraokeTakeScorer } from "@/lib/scoring/scorer";

const SAMPLE_RATE = 48_000;
const FRAME_SIZE = 2048;
const HOP_SIZE = 512;

function renderToneSegment(params: {
  durationSec: number;
  baseHz: number;
  amplitude: number;
  vibratoHz?: number;
  vibratoCents?: number;
  wanderHz?: number;
  wanderCents?: number;
  clip?: boolean;
}): Float32Array {
  const totalSamples = Math.floor(params.durationSec * SAMPLE_RATE);
  const out = new Float32Array(totalSamples);
  let phase = 0;

  for (let i = 0; i < totalSamples; i += 1) {
    const t = i / SAMPLE_RATE;
    let centsOffset = 0;
    if (params.vibratoHz && params.vibratoCents) {
      centsOffset +=
        params.vibratoCents * Math.sin(2 * Math.PI * params.vibratoHz * t);
    }
    if (params.wanderHz && params.wanderCents) {
      centsOffset +=
        params.wanderCents * Math.sin(2 * Math.PI * params.wanderHz * t);
    }
    const instHz = params.baseHz * Math.pow(2, centsOffset / 1200);
    phase += (2 * Math.PI * instHz) / SAMPLE_RATE;

    // Slight harmonic richness keeps test tones realistic without changing pitch.
    let sample =
      params.amplitude *
      (0.85 * Math.sin(phase) + 0.15 * Math.sin(2 * phase));
    if (params.clip) {
      sample = Math.max(-1, Math.min(1, sample));
    }
    out[i] = sample;
  }
  return out;
}

function renderSilence(durationSec: number): Float32Array {
  return new Float32Array(Math.floor(durationSec * SAMPLE_RATE));
}

function renderSeededNoise(durationSec: number, amplitude: number): Float32Array {
  const totalSamples = Math.floor(durationSec * SAMPLE_RATE);
  const out = new Float32Array(totalSamples);
  let seed = 1337;
  for (let i = 0; i < totalSamples; i += 1) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const u = (seed / 0xffffffff) * 2 - 1;
    out[i] = u * amplitude;
  }
  return out;
}

function concatBuffers(chunks: Float32Array[]): Float32Array {
  const total = chunks.reduce((sum, c) => sum + c.length, 0);
  const out = new Float32Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

function runBufferThroughScorer(
  buffer: Float32Array,
  durationSec: number,
  options: { ambientRms?: number } = {},
) {
  const scorer = new KaraokeTakeScorer({
    attemptId: "test-attempt",
    videoId: "TESTvideo01",
    durationSec,
    ambientRms: options.ambientRms ?? 0.002,
  });

  for (let start = 0; start + FRAME_SIZE <= buffer.length; start += HOP_SIZE) {
    const frame = buffer.subarray(start, start + FRAME_SIZE);
    const playbackTimeSec = (start + FRAME_SIZE / 2) / SAMPLE_RATE;
    const measurement = analyzePitchFrame(frame, SAMPLE_RATE);
    scorer.pushFrame({
      attemptId: "test-attempt",
      videoId: "TESTvideo01",
      playbackTimeSec,
      playbackState: "playing",
      pitchHz: measurement.pitchHz,
      clarity: measurement.clarity,
      rms: measurement.rms,
      clipped: measurement.clipped,
    });
  }

  return scorer;
}

describe("Local scoring engine (MPM + KaraokeTakeScorer)", () => {
  it("scores deterministic steady tones highly and identically on repeated runs", () => {
    const phrase = renderToneSegment({
      durationSec: 2.0,
      baseHz: 440,
      amplitude: 0.3,
    });
    const gap = renderSilence(0.5);
    const song = concatBuffers([phrase, gap, phrase, gap, phrase, gap, phrase]);

    const resA = runBufferThroughScorer(song, 12).finalize();
    const resB = runBufferThroughScorer(song, 12).finalize();

    expect(resA.scorable).toBe(true);
    expect(resA.totalScore).toBeGreaterThanOrEqual(90);
    expect(resA.totalScore).toBe(resB.totalScore);
    expect(resA.explanation).toBe("Based on steady notes and clear vocal input.");
  });

  it("tolerates natural vibrato and clean note jumps without over-penalizing", () => {
    const p1 = renderToneSegment({
      durationSec: 2.0,
      baseHz: 261.63, // C4
      amplitude: 0.3,
      vibratoHz: 6,
      vibratoCents: 40,
    });
    const p2 = renderToneSegment({
      durationSec: 2.0,
      baseHz: 329.63, // E4
      amplitude: 0.3,
      vibratoHz: 5.5,
      vibratoCents: 35,
    });
    const p3 = renderToneSegment({
      durationSec: 2.0,
      baseHz: 392.0, // G4
      amplitude: 0.3,
    });
    const p4 = renderToneSegment({
      durationSec: 2.0,
      baseHz: 523.25, // C5
      amplitude: 0.3,
    });
    const gap = renderSilence(0.5);
    const song = concatBuffers([p1, gap, p2, gap, p3, gap, p4]);

    const res = runBufferThroughScorer(song, 12).finalize();
    expect(res.scorable).toBe(true);
    expect(res.totalScore).toBeGreaterThanOrEqual(85);
  });

  it("scores unstable wandering pitch noticeably lower than steady singing", () => {
    const steady = renderToneSegment({
      durationSec: 2.0,
      baseHz: 330,
      amplitude: 0.3,
    });
    const wobbly = renderToneSegment({
      durationSec: 2.0,
      baseHz: 330,
      amplitude: 0.3,
      wanderHz: 0.85,
      wanderCents: 105,
    });
    const gap = renderSilence(0.5);

    const steadyRes = runBufferThroughScorer(
      concatBuffers([steady, gap, steady, gap, steady, gap, steady]),
      12,
    ).finalize();
    const wobblyRes = runBufferThroughScorer(
      concatBuffers([wobbly, gap, wobbly, gap, wobbly, gap, wobbly]),
      12,
    ).finalize();

    expect(steadyRes.scorable).toBe(true);
    expect(wobblyRes.scorable).toBe(true);
    expect(wobblyRes.totalScore!).toBeLessThan(steadyRes.totalScore! - 20);
  });

  it("does not award extra points for singing louder", () => {
    const quietPhrase = renderToneSegment({
      durationSec: 2.0,
      baseHz: 440,
      amplitude: 0.12,
    });
    const loudPhrase = renderToneSegment({
      durationSec: 2.0,
      baseHz: 440,
      amplitude: 0.65,
    });
    const gap = renderSilence(0.5);

    const quietRes = runBufferThroughScorer(
      concatBuffers([
        quietPhrase,
        gap,
        quietPhrase,
        gap,
        quietPhrase,
        gap,
        quietPhrase,
      ]),
      12,
    ).finalize();
    const loudRes = runBufferThroughScorer(
      concatBuffers([
        loudPhrase,
        gap,
        loudPhrase,
        gap,
        loudPhrase,
        gap,
        loudPhrase,
      ]),
      12,
    ).finalize();

    expect(quietRes.scorable).toBe(true);
    expect(loudRes.scorable).toBe(true);
    expect(loudRes.totalScore).toBe(quietRes.totalScore);
  });

  it("marks one single held note, silence, noise, and clipping as unscorable", () => {
    const singleLongNote = renderToneSegment({
      durationSec: 9.0,
      baseHz: 440,
      amplitude: 0.3,
    });
    const singleRes = runBufferThroughScorer(singleLongNote, 12).finalize();
    expect(singleRes.scorable).toBe(false);
    expect(singleRes.reason).toBe("insufficient_phrases");

    const silenceRes = runBufferThroughScorer(renderSilence(10), 12).finalize();
    expect(silenceRes.scorable).toBe(false);
    expect(silenceRes.reason).toBe("insufficient_singing");

    const noiseRes = runBufferThroughScorer(
      renderSeededNoise(10, 0.2),
      12,
    ).finalize();
    expect(noiseRes.scorable).toBe(false);

    const clippedPhrase = renderToneSegment({
      durationSec: 2.0,
      baseHz: 440,
      amplitude: 2.2,
      clip: true,
    });
    const gap = renderSilence(0.5);
    const clippedRes = runBufferThroughScorer(
      concatBuffers([
        clippedPhrase,
        gap,
        clippedPhrase,
        gap,
        clippedPhrase,
        gap,
        clippedPhrase,
      ]),
      12,
    ).finalize();
    expect(clippedRes.scorable).toBe(false);
    expect(clippedRes.reason).toBe("excessive_clipping");
  });

  it("ignores paused/mismatched frames, marks heavy seeks unscored, and keeps finalize idempotent", () => {
    const scorer = new KaraokeTakeScorer({
      attemptId: "att-1",
      videoId: "vid-1",
      durationSec: 100,
    });

    scorer.pushFrame({
      attemptId: "wrong-attempt",
      videoId: "vid-1",
      playbackTimeSec: 1,
      playbackState: "playing",
      pitchHz: 440,
      clarity: 0.95,
      rms: 0.2,
      clipped: false,
    });

    scorer.pushFrame({
      attemptId: "att-1",
      videoId: "vid-1",
      playbackTimeSec: 2,
      playbackState: "paused",
      pitchHz: 440,
      clarity: 0.95,
      rms: 0.2,
      clipped: false,
    });

    // Seek past 40s (> 25% of 100s)
    scorer.recordSeekJump(5, 45);

    const first = scorer.finalize();
    const second = scorer.finalize();

    expect(first.scorable).toBe(false);
    expect(first.reason).toBe("seek_bypassed");
    expect(second).toEqual(first);
  });

  it("supports non-destructive preview snapshots mid-take and converges on finalize", () => {
    const phrase = renderToneSegment({
      durationSec: 2.0,
      baseHz: 330,
      amplitude: 0.25,
    });
    const gap = renderSilence(0.5);
    const partial = concatBuffers([phrase, gap, phrase, gap, phrase, gap, phrase]);
    const scorer = runBufferThroughScorer(partial, 18);

    const voicedBeforePreview = scorer.getVoicedDurationSec();
    const livePreview = scorer.preview();
    expect(livePreview.scorable).toBe(true);
    expect(scorer.getVoicedDurationSec()).toBe(voicedBeforePreview);

    // Feeding additional frames after preview() still updates the take normally.
    const extraStartSec = partial.length / SAMPLE_RATE;
    for (let start = 0; start + FRAME_SIZE <= phrase.length; start += HOP_SIZE) {
      const frame = phrase.subarray(start, start + FRAME_SIZE);
      const measurement = analyzePitchFrame(frame, SAMPLE_RATE);
      scorer.pushFrame({
        attemptId: "test-attempt",
        videoId: "TESTvideo01",
        playbackTimeSec: extraStartSec + (start + FRAME_SIZE / 2) / SAMPLE_RATE,
        playbackState: "playing",
        pitchHz: measurement.pitchHz,
        clarity: measurement.clarity,
        rms: measurement.rms,
        clipped: measurement.clipped,
      });
    }

    expect(scorer.getVoicedDurationSec()).toBeGreaterThan(voicedBeforePreview);
    const previewRightBeforeFinalize = scorer.preview();
    const finalized = scorer.finalize();
    expect(finalized).toEqual(previewRightBeforeFinalize);
  });
});
