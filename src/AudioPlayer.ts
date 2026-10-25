/** Playback owns voices; Assets owns reusable decoded buffers. Context ownership is explicit. */
export class AudioPlayer {
  #voices = new Set<{
    source: AudioBufferSourceNode;
    gain: GainNode;
    pan: StereoPannerNode;
  }>();
  #closed = false;
  #closing: Promise<void> | null = null;
  constructor(
    readonly context: AudioContext = new AudioContext(),
    readonly maxVoices = 16,
  ) {
    if (!Number.isInteger(maxVoices) || maxVoices < 1 || maxVoices > 128)
      throw new RangeError('Invalid audio voice limit');
  }
  async unlock(): Promise<void> {
    if (this.#closed) throw new Error('Audio player is closed');
    await this.context.resume();
    if (this.context.state !== 'running')
      throw new Error('Audio playback was not unlocked');
  }
  /** Suspended contexts deliberately skip playback; callers must unlock in a user gesture. */
  play(
    buffer: AudioBuffer,
    options: { volume?: number; pan?: number } = {},
  ): boolean {
    if (this.#closed) throw new Error('Audio player is closed');
    const { volume = 1, pan = 0 } = options;
    if (
      !Number.isFinite(volume) ||
      volume < 0 ||
      volume > 1 ||
      !Number.isFinite(pan) ||
      pan < -1 ||
      pan > 1
    )
      throw new RangeError('Invalid audio playback options');
    if (this.context.state !== 'running' || volume === 0) return false;
    if (this.#voices.size >= this.maxVoices)
      this.end(this.#voices.values().next().value!, true);
    const source = this.context.createBufferSource(),
      gain = this.context.createGain(),
      stereo = this.context.createStereoPanner();
    source.buffer = buffer;
    gain.gain.value = volume;
    stereo.pan.value = pan;
    source.connect(gain);
    gain.connect(stereo);
    stereo.connect(this.context.destination);
    const voice = { source, gain, pan: stereo };
    source.onended = () => this.end(voice, false);
    this.#voices.add(voice);
    try {
      source.start();
    } catch (error) {
      this.end(voice, false);
      throw error;
    }
    return true;
  }
  private end(
    voice: {
      source: AudioBufferSourceNode;
      gain: GainNode;
      pan: StereoPannerNode;
    },
    stop: boolean,
  ) {
    if (!this.#voices.delete(voice)) return;
    voice.source.onended = null;
    if (stop) voice.source.stop();
    voice.source.disconnect();
    voice.gain.disconnect();
    voice.pan.disconnect();
  }
  stopAll(): void {
    for (const voice of this.#voices) this.end(voice, true);
  }
  get activeVoices(): number {
    return this.#voices.size;
  }
  close(): Promise<void> {
    if (this.#closing) return this.#closing;
    this.#closed = true;
    this.stopAll();
    this.#closing = this.context.close();
    return this.#closing;
  }
}
