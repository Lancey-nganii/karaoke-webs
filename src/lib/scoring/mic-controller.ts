import { SCORING_CONFIG } from "./config";
import { analyzePitchFrame, type PitchFrameMeasurement } from "./mpm";

export type MicStatus =
  | "idle"
  | "requesting"
  | "active"
  | "denied"
  | "unavailable"
  | "disconnected";

export interface MicControllerCallbacks {
  onStatusChange?: (status: MicStatus, detail?: string) => void;
  onMeasurement?: (measurement: PitchFrameMeasurement) => void;
}

export class MicController {
  private stream: MediaStream | null = null;
  private audioContext: AudioContext | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private analyserNode: AnalyserNode | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private rafId: number | null = null;
  private sessionToken = 0;
  private status: MicStatus = "idle";
  private callbacks: MicControllerCallbacks;
  private pagehideHandler: (() => void) | null = null;
  private pendingStartPromise: Promise<boolean> | null = null;

  constructor(callbacks: MicControllerCallbacks = {}) {
    this.callbacks = callbacks;
  }

  setCallbacks(callbacks: MicControllerCallbacks): void {
    this.callbacks = callbacks;
  }

  getStatus(): MicStatus {
    return this.status;
  }

  private setStatus(status: MicStatus, detail?: string): void {
    this.status = status;
    this.callbacks.onStatusChange?.(status, detail);
  }

  isActive(): boolean {
    return (
      this.status === "active" &&
      this.stream !== null &&
      this.stream.getAudioTracks().some((track) => track.readyState === "live")
    );
  }

  resumeContext(): void {
    if (this.audioContext && this.audioContext.state === "suspended") {
      void this.audioContext.resume().catch(() => undefined);
    }
  }

  async ensureStarted(): Promise<boolean> {
    if (this.isActive()) {
      this.resumeContext();
      return true;
    }
    if (this.pendingStartPromise) {
      return this.pendingStartPromise;
    }
    const promise = this.start().finally(() => {
      if (this.pendingStartPromise === promise) {
        this.pendingStartPromise = null;
      }
    });
    this.pendingStartPromise = promise;
    return promise;
  }

  async start(): Promise<boolean> {
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== "function"
    ) {
      this.setStatus(
        "unavailable",
        "Microphone capture is unavailable in this browser context.",
      );
      return false;
    }

    const token = ++this.sessionToken;
    this.teardownGraph();
    this.setStatus("requesting");

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: SCORING_CONFIG.micConstraints,
        video: false,
      });
    } catch (error) {
      if (token !== this.sessionToken) {
        return false;
      }
      const errName =
        error && typeof error === "object" && "name" in error
          ? String((error as { name: unknown }).name)
          : "";
      if (errName === "NotAllowedError" || errName === "PermissionDeniedError") {
        this.setStatus(
          "denied",
          "Please allow microphone access to sing and get scored.",
        );
      } else {
        this.setStatus(
          "unavailable",
          "No microphone found. Connect a microphone to start singing.",
        );
      }
      return false;
    }

    // If the user abandoned or stopped while getUserMedia was pending, release tracks immediately.
    if (token !== this.sessionToken) {
      for (const track of stream.getTracks()) {
        track.stop();
      }
      return false;
    }

    this.stream = stream;

    for (const track of stream.getAudioTracks()) {
      track.addEventListener("ended", () => {
        if (token === this.sessionToken) {
          this.stop("disconnected", "Microphone was disconnected.");
        }
      });
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;

    if (!AudioCtx) {
      this.stop("unavailable", "Web Audio API is unsupported in this browser.");
      return false;
    }

    const audioContext = new AudioCtx();
    if (audioContext.state === "suspended") {
      void audioContext.resume().catch(() => undefined);
    }

    if (token !== this.sessionToken) {
      for (const track of stream.getTracks()) {
        track.stop();
      }
      await audioContext.close().catch(() => undefined);
      return false;
    }

    this.audioContext = audioContext;
    const sourceNode = audioContext.createMediaStreamSource(stream);
    const analyserNode = audioContext.createAnalyser();
    analyserNode.fftSize = SCORING_CONFIG.frameSize;
    analyserNode.smoothingTimeConstant = 0.15;

    // Analysis only: never connect sourceNode or workletNode to audioContext.destination.
    sourceNode.connect(analyserNode);

    this.sourceNode = sourceNode;
    this.analyserNode = analyserNode;

    let workletActive = false;
    if (audioContext.audioWorklet) {
      try {
        await audioContext.audioWorklet.addModule("/worklets/pitch-processor.js");
        if (token !== this.sessionToken) {
          this.stop();
          return false;
        }
        const workletNode = new AudioWorkletNode(
          audioContext,
          "videok-pitch-processor",
        );
        workletNode.port.onmessage = (event: MessageEvent<Float32Array>) => {
          if (token !== this.sessionToken || !this.audioContext) {
            return;
          }
          const samples = event.data;
          if (!(samples instanceof Float32Array)) {
            return;
          }
          const measurement = analyzePitchFrame(
            samples,
            this.audioContext.sampleRate,
          );
          this.callbacks.onMeasurement?.(measurement);
        };
        sourceNode.connect(workletNode);
        this.workletNode = workletNode;
        workletActive = true;
      } catch {
        workletActive = false;
      }
    }

    if (!workletActive) {
      const buffer = new Float32Array(SCORING_CONFIG.frameSize);
      const tick = () => {
        if (token !== this.sessionToken || !this.analyserNode || !this.audioContext) {
          return;
        }
        this.analyserNode.getFloatTimeDomainData(buffer);
        const measurement = analyzePitchFrame(
          buffer,
          this.audioContext.sampleRate,
        );
        this.callbacks.onMeasurement?.(measurement);
        this.rafId = window.requestAnimationFrame(tick);
      };
      this.rafId = window.requestAnimationFrame(tick);
    }

    if (typeof window !== "undefined" && !this.pagehideHandler) {
      this.pagehideHandler = () => this.stop();
      window.addEventListener("pagehide", this.pagehideHandler);
    }

    this.setStatus("active");
    return true;
  }

  async calibrateAmbient(durationMs = 900): Promise<number> {
    const started = await this.start();
    if (!started || !this.analyserNode) {
      return 0;
    }

    const samples = new Float32Array(SCORING_CONFIG.frameSize);
    const readings: number[] = [];

    await new Promise<void>((resolve) => {
      const startTime = performance.now();
      const poll = () => {
        if (!this.analyserNode || this.status !== "active") {
          resolve();
          return;
        }
        this.analyserNode.getFloatTimeDomainData(samples);
        let sumSq = 0;
        for (let i = 0; i < samples.length; i += 1) {
          sumSq += samples[i] * samples[i];
        }
        readings.push(Math.sqrt(sumSq / samples.length));
        if (performance.now() - startTime >= durationMs) {
          resolve();
          return;
        }
        window.setTimeout(poll, 75);
      };
      poll();
    });

    if (readings.length === 0) {
      return 0;
    }
    const sorted = [...readings].sort((a, b) => a - b);
    // Use 40th percentile to capture room floor without catching brief coughs/clicks.
    return sorted[Math.floor(sorted.length * 0.4)] ?? 0;
  }

  private teardownGraph(): void {
    if (this.rafId !== null && typeof window !== "undefined") {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.workletNode) {
      this.workletNode.port.onmessage = null;
      try {
        this.workletNode.disconnect();
      } catch {
        // Ignore disconnect errors during teardown.
      }
      this.workletNode = null;
    }
    if (this.analyserNode) {
      try {
        this.analyserNode.disconnect();
      } catch {
        // Ignore disconnect errors.
      }
      this.analyserNode = null;
    }
    if (this.sourceNode) {
      try {
        this.sourceNode.disconnect();
      } catch {
        // Ignore disconnect errors.
      }
      this.sourceNode = null;
    }
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        try {
          track.stop();
        } catch {
          // Ignore track stop errors.
        }
      }
      this.stream = null;
    }
    if (this.audioContext) {
      void this.audioContext.close().catch(() => undefined);
      this.audioContext = null;
    }
  }

  stop(nextStatus: MicStatus = "idle", detail?: string): void {
    this.sessionToken += 1;
    this.pendingStartPromise = null;
    this.teardownGraph();
    if (typeof window !== "undefined" && this.pagehideHandler) {
      window.removeEventListener("pagehide", this.pagehideHandler);
      this.pagehideHandler = null;
    }
    this.setStatus(nextStatus, detail);
  }
}
