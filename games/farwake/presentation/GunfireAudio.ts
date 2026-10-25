import { AudioPlayer } from '../../../src/index.js';
import type { Assets, AudioLease } from '../../../src/index.js';
import type { GunfireReading } from '../combat/ShipGunfire.js';

export class GunfireAudio {
  #last = { shotsFired: 0, hits: 0, asteroidsDestroyed: 0 };
  #disposed = false;
  #active = false;
  #volume = 0.5;
  set volume(value: number) {
    if (!Number.isFinite(value) || value < 0 || value > 1)
      throw new RangeError('Invalid effects volume');
    this.#volume = value;
    if (value === 0) this.player.stopAll();
  }
  constructor(
    readonly player: AudioPlayer,
    private readonly leases: readonly AudioLease[],
  ) {}
  static async load(
    assets: Assets,
    signal: AbortSignal,
  ): Promise<GunfireAudio> {
    const player = new AudioPlayer(),
      leases: AudioLease[] = [];
    const base = new URL('../../examples/assets/audio/', document.baseURI);
    const results = await Promise.allSettled(
      ['pulse', 'hit', 'destruction'].map(async (name) => {
        const lease = await assets.acquireAudio(
          new URL(`${name}-placeholder.wav`, base),
          player.context,
          { signal },
        );
        leases.push(lease);
        return lease;
      }),
    );
    const failure = results.find((r) => r.status === 'rejected');
    if (signal.aborted || failure?.status === 'rejected') {
      leases.forEach((l) => l.dispose());
      await player.close();
      throw signal.aborted
        ? signal.reason
        : (failure as PromiseRejectedResult).reason;
    }
    return new GunfireAudio(
      player,
      results.map((r) => {
        if (r.status === 'rejected') throw r.reason;
        return r.value;
      }),
    );
  }
  setActive(active: boolean, reading: GunfireReading): void {
    this.#active = active;
    this.#last = reading;
    if (!active) this.player.stopAll();
  }
  update(reading: GunfireReading): void {
    if (this.#active) {
      // One sound per observed volley/hit batch, not ten overlapping muzzle copies.
      if (reading.shotsFired > this.#last.shotsFired)
        this.player.play(this.leases[0]!.buffer, {
          volume: 0.18 * this.#volume,
        });
      if (reading.hits > this.#last.hits)
        this.player.play(this.leases[1]!.buffer, {
          volume: 0.12 * this.#volume,
        });
      if (reading.asteroidsDestroyed > this.#last.asteroidsDestroyed)
        this.player.play(this.leases[2]!.buffer, {
          volume: 0.22 * this.#volume,
        });
    }
    this.#last = reading;
  }
  async dispose(): Promise<void> {
    if (this.#disposed) return;
    this.#disposed = true;
    this.leases.forEach((l) => l.dispose());
    await this.player.close();
  }
}
