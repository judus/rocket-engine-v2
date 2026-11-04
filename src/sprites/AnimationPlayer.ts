import { assertAtlas } from './atlas.js';
import type { Atlas, AtlasClip, AtlasFrame } from './atlas.js';
export type PlaybackMode = 'loop' | 'once';
export type PlaybackStatus =
  'idle' | 'playing' | 'paused' | 'completed' | 'disposed';
export interface PlayOptions {
  readonly mode?: PlaybackMode;
  readonly restart?: boolean;
}
export interface Completion {
  readonly clip: string;
  readonly generation: bigint;
}
export interface FrameSnapshot extends AtlasFrame {
  readonly atlasWidth: number;
  readonly atlasHeight: number;
  readonly clip: string;
  readonly frameIndex: number;
  readonly phase: number;
  readonly generation: bigint;
  readonly mode: PlaybackMode;
  readonly status: PlaybackStatus;
  readonly rate: number;
}
/** One caller owns advancement. Snapshot reads never consume or advance time. */
export class AnimationPlayer {
  #atlas: Atlas | null;
  #clip: AtlasClip | null = null;
  #phase = 0;
  #mode: PlaybackMode = 'loop';
  #status: PlaybackStatus = 'idle';
  #rate = 1;
  #generation = 0n;
  constructor(atlas: Atlas) {
    assertAtlas(atlas);
    this.#atlas = atlas;
  }
  get status(): PlaybackStatus {
    return this.#status;
  }
  get rate(): number {
    return this.#rate;
  }
  get generation(): bigint {
    return this.#generation;
  }
  #live(): Atlas {
    if (!this.#atlas) throw new Error('Player is disposed');
    return this.#atlas;
  }
  play(name: string, options: PlayOptions = {}): void {
    const atlas = this.#live();
    const { mode = 'loop', restart = true } = options;
    const clip = atlas.clips[name];
    if (typeof name !== 'string' || !clip) throw new RangeError('Unknown clip');
    if (mode !== 'loop' && mode !== 'once')
      throw new RangeError('Invalid playback mode');
    if (typeof restart !== 'boolean')
      throw new TypeError('restart must be boolean');
    if (!restart && clip === this.#clip && mode === this.#mode) return;
    this.#clip = clip;
    this.#mode = mode;
    this.#phase = this.#rate < 0 ? clip.duration : 0;
    this.#generation++;
    this.#status = 'playing';
  }
  pause(): void {
    this.#live();
    if (this.#status === 'playing') this.#status = 'paused';
  }
  resume(): void {
    this.#live();
    if (this.#status === 'paused') this.#status = 'playing';
  }
  reset(): void {
    this.#live();
    if (!this.#clip) return;
    this.#phase = this.#rate < 0 ? this.#clip.duration : 0;
    this.#generation++;
    this.#status = 'paused';
  }
  /** Set clip-local time without advancing or emitting completion. A completed player becomes paused. */
  seek(seconds: number): void {
    this.#live();
    const clip = this.#clip;
    if (!clip) throw new Error('Cannot seek without an active clip');
    if (!Number.isFinite(seconds) || seconds < 0 || seconds > clip.duration)
      throw new RangeError('Seek time must be within the active clip');
    this.#phase = seconds;
    this.#generation++;
    if (this.#status === 'completed') this.#status = 'paused';
  }
  /** Signed speed: negative runs backwards, zero freezes. Changing sign preserves phase.
   * Set before play/reset to start at the corresponding endpoint. Completion is not resumed.
   */
  setRate(rate: number): void {
    this.#live();
    if (!Number.isFinite(rate)) throw new RangeError('Rate must be finite');
    this.#rate = rate;
  }
  advance(dtSeconds: number): Completion | null {
    this.#live();
    if (!Number.isFinite(dtSeconds) || dtSeconds < 0)
      throw new RangeError('Elapsed seconds must be finite and nonnegative');
    const elapsed = dtSeconds * this.#rate;
    if (!Number.isFinite(elapsed))
      throw new RangeError('Scaled elapsed time overflow');
    const clip = this.#clip;
    if (!clip || this.#status !== 'playing' || elapsed === 0) return null;
    const remaining = clip.duration - this.#phase;
    if (elapsed < 0) {
      const distance = -elapsed;
      if (this.#mode === 'once') {
        if (distance >= this.#phase) {
          this.#phase = 0;
          this.#status = 'completed';
          return Object.freeze({
            clip: clip.name,
            generation: this.#generation,
          });
        }
        this.#phase -= distance;
      } else {
        const step = distance % clip.duration;
        this.#phase =
          step > this.#phase
            ? clip.duration - (step - this.#phase)
            : this.#phase - step;
        if (this.#phase >= clip.duration) this.#phase = 0;
      }
      return null;
    }
    if (this.#mode === 'once') {
      if (elapsed >= remaining || this.#phase + elapsed >= clip.duration) {
        this.#phase = clip.duration;
        this.#status = 'completed';
        return Object.freeze({ clip: clip.name, generation: this.#generation });
      }
      this.#phase += elapsed;
    } else {
      // Reduce before addition; subtraction across wrap avoids phase-sum overflow.
      const step = elapsed % clip.duration;
      this.#phase = step >= remaining ? step - remaining : this.#phase + step;
      // Rounded addition may equal the endpoint; preserve [0, duration).
      if (this.#phase >= clip.duration) this.#phase = 0;
    }
    return null;
  }
  get snapshot(): FrameSnapshot | null {
    const clip = this.#clip,
      atlas = this.#atlas;
    if (!clip || !atlas) return null;
    let index: number;
    if (this.#phase === clip.duration) index = clip.steps.length - 1;
    else {
      let low = 0,
        high = clip.steps.length - 1;
      while (low < high) {
        const middle = Math.floor((low + high) / 2);
        const step = clip.steps[middle];
        if (!step) throw new Error('Invalid validated clip');
        if (this.#phase < step.end) high = middle;
        else low = middle + 1;
      }
      index = low;
    }
    const step = clip.steps[index];
    if (!step) throw new Error('Invalid validated clip');
    return Object.freeze({
      ...step.frame,
      atlasWidth: atlas.width,
      atlasHeight: atlas.height,
      clip: clip.name,
      frameIndex: index,
      phase: this.#phase,
      generation: this.#generation,
      mode: this.#mode,
      status: this.#status,
      rate: this.#rate,
    });
  }
  dispose(): void {
    if (this.#status === 'disposed') return;
    this.#atlas = null;
    this.#clip = null;
    this.#phase = 0;
    this.#status = 'disposed';
  }
}
