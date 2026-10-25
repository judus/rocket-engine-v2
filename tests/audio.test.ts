import test from 'node:test';
import assert from 'node:assert/strict';
import { Assets, AudioPlayer } from '../src/index.js';
import { imageBrowser, deferred } from './helpers/images.js';
import { GunfireAudio } from '../games/farwake/presentation/GunfireAudio.js';
import type { GunfireReading } from '../games/farwake/combat/ShipGunfire.js';
function audioHost() {
  const nodes: {
    kind: string;
    stopped: number;
    disconnected: number;
    buffer?: AudioBuffer;
    onended: (() => void) | null;
    start(): void;
    stop(): void;
    disconnect(): void;
    connect(): void;
    gain: { value: number };
    pan: { value: number };
  }[] = [];
  let state: AudioContextState = 'suspended',
    closes = 0,
    failStart = false,
    refuseResume = false,
    failResume = false;
  const make = (kind: string) => {
    const n = {
      kind,
      stopped: 0,
      disconnected: 0,
      onended: null as (() => void) | null,
      start() {
        if (failStart) throw new Error('Start failed');
      },
      stop() {
        this.stopped++;
      },
      disconnect() {
        this.disconnected++;
      },
      connect() {},
      gain: { value: 1 },
      pan: { value: 0 },
    };
    nodes.push(n);
    return n;
  };
  const context = {
    get state() {
      return state;
    },
    destination: {},
    async decodeAudioData() {
      return buffer;
    },
    async resume() {
      if (failResume) throw new Error('Resume denied');
      if (!refuseResume) state = 'running';
    },
    async close() {
      closes++;
      state = 'closed';
    },
    createBufferSource: () => make('source'),
    createGain: () => make('gain'),
    createStereoPanner: () => make('pan'),
  } as unknown as AudioContext;
  return {
    context,
    nodes,
    get closes() {
      return closes;
    },
    set failStart(v: boolean) {
      failStart = v;
    },
    set refuseResume(v: boolean) {
      refuseResume = v;
    },
    set failResume(v: boolean) {
      failResume = v;
    },
  };
}
const buffer = {} as AudioBuffer;
void test('audio leases share loads/decodes per decoder and release the cached buffer with their last owner', async () => {
  const host = imageBrowser();
  const assets = new Assets();
  let decodes = 0;
  const decoder = {
    async decodeAudioData() {
      decodes++;
      return buffer;
    },
  };
  try {
    const [a, b] = await Promise.all([
      assets.acquireAudio('sound.wav', decoder),
      assets.acquireAudio('https://example.test/demo/sound.wav', decoder),
    ]);
    assert.equal(host.loads, 1);
    assert.equal(decodes, 1);
    assert.equal(a.buffer, b.buffer);
    a.dispose();
    assert.throws(() => a.buffer, /released/);
    assert.equal(b.buffer, buffer);
    b.dispose();
    const c = await assets.acquireAudio('sound.wav', decoder);
    assert.equal(decodes, 2);
    c.dispose();
    const d = await assets.acquireAudio('sound.wav', {
      async decodeAudioData() {
        return {} as AudioBuffer;
      },
    });
    assert.notEqual(d.buffer, buffer);
    d.dispose();
    assets.dispose();
    await assert.rejects(assets.acquireAudio('sound.wav', decoder), /disposed/);
  } finally {
    assets.dispose();
    host.restore();
  }
});
void test('audio HTTP/decode failures are explicit and failed cache entries can be retried', async () => {
  let request = 0,
    decode = 0;
  const host = imageBrowser({
    fetch: async () =>
      ++request === 1
        ? new Response(null, { status: 404 })
        : new Response(new Uint8Array([1])),
  });
  const assets = new Assets();
  const decoder = {
    async decodeAudioData() {
      if (++decode === 1) throw new Error('Bad audio');
      return buffer;
    },
  };
  try {
    await assert.rejects(
      assets.acquireAudio('bad.wav', decoder),
      (e) =>
        e instanceof Error &&
        e.cause instanceof Error &&
        e.cause.message === 'HTTP 404',
    );
    await assert.rejects(
      assets.acquireAudio('bad.wav', decoder),
      (e) =>
        e instanceof Error &&
        e.cause instanceof Error &&
        e.cause.message === 'Bad audio',
    );
    const lease = await assets.acquireAudio('bad.wav', decoder);
    assert.equal(lease.buffer, buffer);
    assets.dispose();
    assert.throws(() => lease.buffer, /released/);
  } finally {
    assets.dispose();
    host.restore();
  }
});
void test('one cancelled audio owner does not cancel another; disposal rejects an unfinished decode', async () => {
  const host = imageBrowser(),
    assets = new Assets(),
    pending = deferred<AudioBuffer>(),
    decoding = deferred<void>();
  const decoder = {
    decodeAudioData() {
      decoding.resolve();
      return pending.promise;
    },
  };
  try {
    const abort = new AbortController();
    const a = assets.acquireAudio('sound.wav', decoder, {
      signal: abort.signal,
    });
    const b = assets.acquireAudio('sound.wav', decoder);
    await decoding.promise;
    abort.abort(new Error('Cancelled'));
    await assert.rejects(a, /Cancelled/);
    pending.resolve(buffer);
    const lease = await b;
    assert.equal(lease.buffer, buffer);
    lease.dispose();
    const second = deferred<AudioBuffer>(),
      entered = deferred<void>();
    const c = assets.acquireAudio('later.wav', {
      decodeAudioData() {
        entered.resolve();
        return second.promise;
      },
    });
    await entered.promise;
    assets.dispose();
    second.resolve(buffer);
    await assert.rejects(c);
    await assert.rejects(
      assets.acquireAudio('sound.wav', decoder, {
        signal: AbortSignal.abort(),
      }),
      /disposed/,
    );
  } finally {
    assets.dispose();
    host.restore();
  }
});
void test('playback unlock, bounded overlap, panning, natural completion, stop and close own their resources', async () => {
  const host = audioHost(),
    player = new AudioPlayer(host.context, 2);
  assert.equal(player.play(buffer), false);
  await player.unlock();
  assert.equal(player.play(buffer, { volume: 0 }), false);
  player.play(buffer);
  player.play(buffer, { volume: 0.25, pan: -0.5 });
  assert.equal(player.activeVoices, 2);
  player.play(buffer);
  assert.equal(player.activeVoices, 2);
  const sources = host.nodes.filter((n) => n.kind === 'source');
  assert.equal(sources[0]!.stopped, 1);
  assert.equal(sources[0]!.disconnected, 1);
  sources[1]!.onended!();
  assert.equal(player.activeVoices, 1);
  assert.equal(host.nodes.filter((n) => n.kind === 'pan')[1]!.pan.value, -0.5);
  player.stopAll();
  player.stopAll();
  assert.equal(player.activeVoices, 0);
  assert.ok(host.nodes.every((n) => n.disconnected === 1));
  await player.close();
  await player.close();
  assert.equal(host.closes, 1);
  assert.throws(() => player.play(buffer), /closed/);
  await assert.rejects(player.unlock(), /closed/);
});
void test('playback failures and invalid options are surfaced without leaking voices', async () => {
  const host = audioHost();
  assert.throws(() => new AudioPlayer(host.context, 0), /limit/);
  const player = new AudioPlayer(host.context);
  host.failResume = true;
  await assert.rejects(player.unlock(), /denied/);
  host.failResume = false;
  host.refuseResume = true;
  await assert.rejects(player.unlock(), /not unlocked/);
  host.refuseResume = false;
  await player.unlock();
  for (const options of [
    { volume: NaN },
    { volume: -1 },
    { volume: 2 },
    { pan: Infinity },
    { pan: -2 },
    { pan: 2 },
  ])
    assert.throws(() => player.play(buffer, options), /options/);
  host.failStart = true;
  assert.throws(() => player.play(buffer), /Start failed/);
  assert.equal(player.activeVoices, 0);
  assert.ok(host.nodes.every((n) => n.disconnected === 1));
  await player.close();
});
void test('game audio follows funded counters once, stops on pause/mute, and never replays paused events', async () => {
  const host = audioHost(),
    player = new AudioPlayer(host.context);
  await player.unlock();
  let releases = 0;
  const sound = new GunfireAudio(
    player,
    [0, 1, 2].map(() => ({
      buffer,
      dispose() {
        releases++;
        return undefined;
      },
    })),
  );
  const reading = {
    bolts: [],
    flashes: [],
    impacts: [],
    destructions: [],
    targeting: null,
    shotsFired: 0,
    hits: 0,
    asteroidsDestroyed: 0,
    hitEnergyJ: 0,
  } satisfies GunfireReading;
  sound.setActive(true, reading);
  const fired = { ...reading, shotsFired: 10, hits: 2, asteroidsDestroyed: 1 };
  sound.update(fired);
  assert.equal(player.activeVoices, 3);
  sound.update(fired);
  assert.equal(player.activeVoices, 3);
  sound.setActive(false, fired);
  assert.equal(player.activeVoices, 0);
  const paused = { ...fired, shotsFired: 100 };
  sound.update(paused);
  sound.setActive(true, paused);
  sound.update(paused);
  assert.equal(player.activeVoices, 0);
  sound.update({ ...paused, shotsFired: 101 });
  assert.equal(player.activeVoices, 1);
  sound.volume = 0;
  assert.equal(player.activeVoices, 0);
  assert.throws(() => {
    sound.volume = 2;
  }, /volume/);
  await sound.dispose();
  await sound.dispose();
  assert.equal(releases, 3);
  assert.equal(host.closes, 1);
});

void test('game audio loads via the shared asset service and closes native ownership on failure or abort', async () => {
  const descriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    'AudioContext',
  );
  let host = audioHost();
  Object.defineProperty(globalThis, 'AudioContext', {
    configurable: true,
    value: function () {
      return host.context;
    },
  });
  const browser = imageBrowser();
  let assets = new Assets();
  try {
    const audio = await GunfireAudio.load(assets, new AbortController().signal);
    assert.equal(browser.loads, 3);
    await audio.player.unlock();
    await audio.dispose();
    assert.equal(host.closes, 1);
    assets.dispose();
    host = audioHost();
    assets = new Assets();
    await assert.rejects(
      GunfireAudio.load(assets, AbortSignal.abort(new Error('Cancelled'))),
      /Cancelled/,
    );
    assert.equal(host.closes, 1);
  } finally {
    assets.dispose();
    browser.restore();
    if (descriptor)
      Object.defineProperty(globalThis, 'AudioContext', descriptor);
    else Reflect.deleteProperty(globalThis, 'AudioContext');
  }
});
