"use client";

let sharedAudioCtx: AudioContext | null = null;

function getCelebrationAudioContext(): AudioContext | null {
  if (typeof window === "undefined") {
    return null;
  }
  if (sharedAudioCtx && sharedAudioCtx.state !== "closed") {
    return sharedAudioCtx;
  }
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioCtx) {
    return null;
  }
  try {
    sharedAudioCtx = new AudioCtx();
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

export function unlockCelebrationAudio(): void {
  const ctx = getCelebrationAudioContext();
  if (!ctx) {
    return;
  }
  if (ctx.state === "suspended") {
    void ctx.resume().catch(() => undefined);
  }
}

function createStereoPinkApplauseBuffer(
  ctx: AudioContext,
  durationSec: number,
): AudioBuffer {
  const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);

  for (let ch = 0; ch < 2; ch += 1) {
    const data = buffer.getChannelData(ch);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    for (let i = 0; i < length; i += 1) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.969 * b2 + white * 0.153852;
      b3 = 0.8665 * b3 + white * 0.3104856;
      b4 = 0.55 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.016898;
      const pink = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
      b6 = white * 0.115926;
      data[i] = Math.max(-1, Math.min(1, pink * 0.095));
    }
  }

  return buffer;
}

function createClapBurstBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
  const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) {
    const env = Math.pow(1 - i / length, 1.8);
    data[i] = (Math.random() * 2 - 1) * env;
  }
  return buffer;
}

export function playApplauseSound(score: number): () => void {
  const ctx = getCelebrationAudioContext();
  if (!ctx) {
    return () => undefined;
  }

  if (ctx.state === "suspended") {
    void ctx.resume().catch(() => undefined);
  }

  let stopped = false;
  const nodesToDisconnect: AudioNode[] = [];
  const sourcesToStop: Array<{ stop: (when?: number) => void }> = [];

  try {
    const now = ctx.currentTime + 0.015;
    const masterGain = ctx.createGain();
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-16, now);
    compressor.knee.setValueAtTime(18, now);
    compressor.ratio.setValueAtTime(4, now);
    compressor.attack.setValueAtTime(0.005, now);
    compressor.release.setValueAtTime(0.2, now);

    masterGain.gain.setValueAtTime(0.42, now);
    masterGain.connect(compressor);
    compressor.connect(ctx.destination);
    nodesToDisconnect.push(masterGain, compressor);

    // Layer 1: Stereo pink-noise crowd applause bed (~4.7s).
    const bedBuffer = createStereoPinkApplauseBuffer(ctx, 4.7);
    const bedSource = ctx.createBufferSource();
    bedSource.buffer = bedBuffer;

    const bedGain = ctx.createGain();
    bedGain.gain.setValueAtTime(0.0001, now);
    bedGain.gain.exponentialRampToValueAtTime(0.24, now + 0.22);
    bedGain.gain.linearRampToValueAtTime(0.3, now + 0.65);
    bedGain.gain.linearRampToValueAtTime(0.24, now + 1.15);
    bedGain.gain.linearRampToValueAtTime(0.31, now + 1.55);
    bedGain.gain.linearRampToValueAtTime(0.26, now + 2.2);
    bedGain.gain.linearRampToValueAtTime(0.2, now + 2.95);
    bedGain.gain.linearRampToValueAtTime(0.13, now + 3.7);
    bedGain.gain.exponentialRampToValueAtTime(0.0001, now + 4.62);

    const filterFreqs = [
      { freq: 950, q: 0.9, gain: 0.5 },
      { freq: 1850, q: 1.1, gain: 0.7 },
      { freq: 3000, q: 1.3, gain: 0.45 },
    ];
    for (const band of filterFreqs) {
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.setValueAtTime(band.freq, now);
      bp.Q.setValueAtTime(band.q, now);

      const bandGain = ctx.createGain();
      bandGain.gain.setValueAtTime(band.gain, now);

      bedSource.connect(bp);
      bp.connect(bandGain);
      bandGain.connect(bedGain);
      nodesToDisconnect.push(bp, bandGain);
    }

    bedGain.connect(masterGain);
    bedSource.start(now);
    bedSource.stop(now + 4.66);
    sourcesToStop.push(bedSource);
    nodesToDisconnect.push(bedSource, bedGain);

    // Layer 2: Randomized stereo hand-clap bursts.
    const clapCount = score >= 80 ? 92 : 62;
    const clapBuffer = createClapBurstBuffer(ctx, 0.032);
    const canPan = typeof ctx.createStereoPanner === "function";

    for (let i = 0; i < clapCount; i += 1) {
      const progress = i / clapCount;
      const offsetSec =
        progress < 0.72
          ? 0.06 + (progress / 0.72) * 2.59 + Math.random() * 0.12
          : 2.65 + ((progress - 0.72) / 0.28) * 1.6 + Math.random() * 0.12;
      const t = now + offsetSec;
      const tailAtten = progress > 0.72 ? 0.58 : 1;

      const src = ctx.createBufferSource();
      src.buffer = clapBuffer;

      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.setValueAtTime(1100 + Math.random() * 1600, t);
      bp.Q.setValueAtTime(1.9 + Math.random() * 1.3, t);

      const g = ctx.createGain();
      const peak = (0.09 + Math.random() * 0.11) * tailAtten;
      const decaySec = 0.015 + Math.random() * 0.014;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(peak, t + 0.002);
      g.gain.exponentialRampToValueAtTime(0.0001, t + decaySec);

      src.connect(bp);
      bp.connect(g);
      if (canPan) {
        const panner = ctx.createStereoPanner();
        panner.pan.setValueAtTime(Math.random() * 1.7 - 0.85, t);
        g.connect(panner);
        panner.connect(masterGain);
        nodesToDisconnect.push(panner);
      } else {
        g.connect(masterGain);
      }

      src.start(t);
      src.stop(t + 0.032);
      sourcesToStop.push(src);
    }

    // Layer 3: Warm celebratory chime arpeggio + landing sparkle chord.
    const arpeggioNotes = [523.25, 659.25, 783.99, 1046.5];
    arpeggioNotes.forEach((freq, idx) => {
      const t = now + 0.02 + idx * 0.075;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.08, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.72);
      osc.connect(g);
      g.connect(masterGain);
      osc.start(t);
      osc.stop(t + 0.75);
      sourcesToStop.push(osc);
    });

    const sparkleNotes = [783.99, 1046.5];
    sparkleNotes.forEach((freq) => {
      const t = now + 1.05;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.07, t + 0.014);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.8);
      osc.connect(g);
      g.connect(masterGain);
      osc.start(t);
      osc.stop(t + 0.85);
      sourcesToStop.push(osc);
    });

    return () => {
      if (stopped) {
        return;
      }
      stopped = true;
      try {
        const stopAt = ctx.currentTime;
        masterGain.gain.cancelScheduledValues(stopAt);
        masterGain.gain.setValueAtTime(Math.max(0.0001, masterGain.gain.value), stopAt);
        masterGain.gain.exponentialRampToValueAtTime(0.0001, stopAt + 0.12);
        window.setTimeout(() => {
          for (const src of sourcesToStop) {
            try {
              src.stop();
            } catch {
              // Ignore already-stopped sources.
            }
          }
          for (const node of nodesToDisconnect) {
            try {
              node.disconnect();
            } catch {
              // Ignore disconnect errors.
            }
          }
        }, 160);
      } catch {
        // Ignore cleanup errors.
      }
    };
  } catch {
    return () => undefined;
  }
}

export function playCountdownTick(step: number): void {
  const ctx = getCelebrationAudioContext();
  if (!ctx) {
    return;
  }

  try {
    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => undefined);
    }
    const now = ctx.currentTime + 0.005;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(step === 1 ? 659.25 : 440, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.1, now + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.1);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.12);
  } catch {
    // Ignore countdown audio errors.
  }
}
