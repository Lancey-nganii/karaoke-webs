const FRAME_SIZE = 2048;
const HOP_SIZE = 512;

class PitchProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.ring = new Float32Array(FRAME_SIZE);
    this.writeIndex = 0;
    this.samplesSinceEmit = 0;
    this.filled = false;
  }

  process(inputs, outputs) {
    // Never copy microphone input to audio outputs (prevents speaker feedback).
    for (let ch = 0; ch < outputs[0]?.length; ch += 1) {
      outputs[0][ch].fill(0);
    }

    const inputChannel = inputs[0]?.[0];
    if (!inputChannel) {
      return true;
    }

    for (let i = 0; i < inputChannel.length; i += 1) {
      this.ring[this.writeIndex] = inputChannel[i];
      this.writeIndex = (this.writeIndex + 1) % FRAME_SIZE;
      if (this.writeIndex === 0) {
        this.filled = true;
      }
      this.samplesSinceEmit += 1;

      if (this.filled && this.samplesSinceEmit >= HOP_SIZE) {
        this.samplesSinceEmit = 0;
        const ordered = new Float32Array(FRAME_SIZE);
        const tailLen = FRAME_SIZE - this.writeIndex;
        ordered.set(this.ring.subarray(this.writeIndex), 0);
        ordered.set(this.ring.subarray(0, this.writeIndex), tailLen);
        this.port.postMessage(ordered, [ordered.buffer]);
      }
    }

    return true;
  }
}

registerProcessor("videok-pitch-processor", PitchProcessor);
