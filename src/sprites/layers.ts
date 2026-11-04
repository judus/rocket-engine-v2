import type { FrameSnapshot } from './AnimationPlayer.js';
import { assertAtlas, assertFrames } from './atlas.js';
import type { Atlas, FrameCatalogue } from './atlas.js';

export interface LayerInput {
  readonly id: string;
  readonly atlas: FrameCatalogue;
  readonly frames?: Readonly<Record<string, readonly (string | null)[]>>;
}
export interface LayerSetInput {
  readonly timeline: Atlas;
  readonly layers: readonly LayerInput[];
  /** Complete back-to-front permutations, one per timeline step. */
  readonly order?: Readonly<Record<string, readonly (readonly string[])[]>>;
}
export interface LayerFrame {
  readonly id: string;
  readonly frame: FrameSnapshot;
}
export interface LayerSnapshot {
  readonly timeline: FrameSnapshot;
  readonly layers: readonly LayerFrame[];
}
export interface LayerSet {
  readonly timeline: Atlas;
  readonly layers: readonly LayerInput[];
}
interface DrawStep {
  readonly id: string;
  readonly atlas: FrameCatalogue;
  readonly name: string;
}
const compiled = new WeakMap<
  LayerSet,
  Readonly<Record<string, readonly (readonly DrawStep[])[]>>
>();
function dense(value: unknown): asserts value is readonly unknown[] {
  if (!Array.isArray(value)) throw new TypeError('Expected a dense array');
  for (let i = 0; i < value.length; i++)
    if (!Object.hasOwn(value, i))
      throw new RangeError('Sparse arrays are not supported');
}
function record(
  value: unknown,
): asserts value is Readonly<Record<string, unknown>> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new TypeError('Expected a named mapping');
}
function clipKeys(value: unknown, timeline: Atlas): void {
  record(value);
  for (const name of Object.keys(value))
    if (!Object.hasOwn(timeline.clips, name))
      throw new RangeError(`Unknown timeline clip: ${name}`);
}
/** Compiles immutable draw steps; owns metadata only, never images or time. */
export function createLayerSet(input: LayerSetInput): LayerSet {
  assertAtlas(input.timeline);
  dense(input.layers);
  if (!input.layers.length)
    throw new RangeError('At least one layer is required');
  const ids = new Set<string>();
  const layers = input.layers.map((layer) => {
    if (
      !layer ||
      typeof layer.id !== 'string' ||
      !layer.id.trim() ||
      ids.has(layer.id)
    )
      throw new RangeError('Layer IDs must be unique nonblank strings');
    ids.add(layer.id);
    assertFrames(layer.atlas);
    if (layer.frames !== undefined) clipKeys(layer.frames, input.timeline);
    const frames: Record<string, readonly (string | null)[]> = Object.create(
      null,
    ) as Record<string, readonly (string | null)[]>;
    for (const [name, clip] of Object.entries(input.timeline.clips)) {
      const mapping =
        layer.frames && Object.hasOwn(layer.frames, name)
          ? layer.frames[name]
          : undefined;
      if (layer.frames && Object.hasOwn(layer.frames, name)) {
        dense(mapping);
        if (mapping.length !== clip.steps.length)
          throw new RangeError('Layer mapping length must match timeline');
      }
      frames[name] = Object.freeze(
        clip.steps.map((step, index) => {
          const frame =
            mapping === undefined ? step.frame.name : mapping[index];
          if (
            frame !== null &&
            (typeof frame !== 'string' ||
              !Object.hasOwn(layer.atlas.frames, frame))
          )
            throw new RangeError(
              'Unknown layer frame; hide explicitly with null',
            );
          return frame;
        }),
      );
    }
    return Object.freeze({
      id: layer.id,
      atlas: layer.atlas,
      frames: Object.freeze(frames),
    });
  });
  if (input.order !== undefined) clipKeys(input.order, input.timeline);
  const clips: Record<string, readonly (readonly DrawStep[])[]> = Object.create(
    null,
  ) as Record<string, readonly (readonly DrawStep[])[]>;
  for (const [name, clip] of Object.entries(input.timeline.clips)) {
    const order =
      input.order && Object.hasOwn(input.order, name)
        ? input.order[name]
        : undefined;
    if (input.order && Object.hasOwn(input.order, name)) {
      dense(order);
      if (order.length !== clip.steps.length)
        throw new RangeError('Order length must match timeline');
    }
    clips[name] = Object.freeze(
      clip.steps.map((_, index) => {
        const sequence =
          order === undefined ? layers.map((layer) => layer.id) : order[index];
        dense(sequence);
        if (
          sequence.length !== ids.size ||
          new Set(sequence).size !== ids.size ||
          sequence.some((id) => typeof id !== 'string' || !ids.has(id))
        )
          throw new RangeError('Order must be a complete layer permutation');
        const draws: DrawStep[] = [];
        for (const id of sequence) {
          const layer = layers.find((layer) => layer.id === id);
          if (!layer) throw new Error('Invalid layer order');
          const frame = layer.frames[name]?.[index];
          if (frame !== null && frame !== undefined)
            draws.push(
              Object.freeze({ id: layer.id, atlas: layer.atlas, name: frame }),
            );
        }
        return Object.freeze(draws);
      }),
    );
  }
  const set = Object.freeze({
    timeline: input.timeline,
    layers: Object.freeze(layers),
  });
  compiled.set(set, Object.freeze(clips));
  return set;
}
/** Read-only composition. Many views may sample the same master without advancing it. */
export function sampleLayers(
  set: LayerSet,
  snapshot: FrameSnapshot | null,
): LayerSnapshot | null {
  const clips = compiled.get(set);
  if (!clips) throw new TypeError('Use createLayerSet to construct metadata');
  if (snapshot === null) return null;
  const clip = set.timeline.clips[snapshot.clip];
  const index = snapshot.frameIndex;
  const step = clip?.steps[index];
  if (!clip || !Number.isInteger(index) || !step)
    throw new RangeError('Snapshot does not match timeline step');
  const expected = step.frame;
  const start = index === 0 ? 0 : clip.steps[index - 1]?.end;
  const status = snapshot.status;
  if (
    snapshot.atlasWidth !== set.timeline.width ||
    snapshot.atlasHeight !== set.timeline.height ||
    snapshot.name !== expected.name ||
    !snapshot.source ||
    !snapshot.pivot ||
    !snapshot.bounds ||
    snapshot.source.x !== expected.source.x ||
    snapshot.source.y !== expected.source.y ||
    snapshot.source.width !== expected.source.width ||
    snapshot.source.height !== expected.source.height ||
    snapshot.pivot.x !== expected.pivot.x ||
    snapshot.pivot.y !== expected.pivot.y ||
    snapshot.bounds.x !== expected.bounds.x ||
    snapshot.bounds.y !== expected.bounds.y ||
    snapshot.bounds.width !== expected.bounds.width ||
    snapshot.bounds.height !== expected.bounds.height ||
    !Number.isFinite(snapshot.phase) ||
    start === undefined ||
    snapshot.phase < start ||
    (snapshot.mode !== 'loop' && snapshot.mode !== 'once') ||
    !Number.isFinite(snapshot.rate) ||
    typeof snapshot.generation !== 'bigint' ||
    snapshot.generation < 1n ||
    (status !== 'playing' && status !== 'paused' && status !== 'completed') ||
    (status === 'completed'
      ? snapshot.mode !== 'once' ||
        !(
          (index === 0 && snapshot.phase === 0) ||
          (index === clip.steps.length - 1 && snapshot.phase === clip.duration)
        )
      : snapshot.phase > step.end ||
        (snapshot.phase === step.end && index !== clip.steps.length - 1))
  )
    throw new RangeError('Snapshot is incompatible with layer timeline');
  // Copy caller-supplied structural snapshots as well as player-produced frozen ones.
  const timeline = Object.freeze({ ...snapshot, ...expected });
  const layers = (clips[snapshot.clip]?.[index] ?? []).map((draw) => {
    const frame = draw.atlas.frames[draw.name];
    if (!frame) throw new Error('Invalid compiled layer frame');
    return Object.freeze({
      id: draw.id,
      frame: Object.freeze({
        ...timeline,
        ...frame,
        atlasWidth: draw.atlas.width,
        atlasHeight: draw.atlas.height,
      }),
    });
  });
  return Object.freeze({ timeline, layers: Object.freeze(layers) });
}
