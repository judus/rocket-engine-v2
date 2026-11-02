export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}
export interface Point {
  readonly x: number;
  readonly y: number;
}
export interface FrameInput {
  readonly source: Rect;
  readonly pivot?: Point;
}
export interface ClipStepInput {
  readonly frame: string;
  readonly duration: number;
}
export interface AtlasInput {
  readonly width: number;
  readonly height: number;
  readonly frames: Readonly<Record<string, FrameInput>>;
  readonly clips: Readonly<Record<string, readonly ClipStepInput[]>>;
}
export interface AtlasFrame {
  readonly name: string;
  readonly source: Rect;
  readonly pivot: Point;
  readonly bounds: Rect;
}
export interface ClipStep {
  readonly frame: AtlasFrame;
  readonly duration: number;
  readonly end: number;
}
export interface AtlasClip {
  readonly name: string;
  readonly steps: readonly ClipStep[];
  readonly duration: number;
}
export interface Atlas {
  readonly width: number;
  readonly height: number;
  readonly frames: Readonly<Record<string, AtlasFrame>>;
  readonly clips: Readonly<Record<string, AtlasClip>>;
}
const validated = new WeakSet<Atlas>();
export function assertAtlas(atlas: Atlas): void {
  if (!validated.has(atlas))
    throw new TypeError('Use createAtlas to construct an atlas');
}
function safeInteger(value: number, positive: boolean): void {
  if (!Number.isSafeInteger(value) || (positive ? value <= 0 : value < 0))
    throw new RangeError(
      'Pixel dimensions must be positive safe integers; coordinates nonnegative',
    );
}
function namedEntries<T>(record: Readonly<Record<string, T>>): [string, T][] {
  if (!record || typeof record !== 'object' || Array.isArray(record))
    throw new TypeError('Named metadata must be an object');
  const entries = Object.entries(record);
  if (!entries.length || entries.some(([name]) => !name.trim()))
    throw new RangeError('Metadata must have nonempty names');
  return entries;
}
/** Validates and copies metadata; no image resource is acquired or owned. */
export function createAtlas(input: AtlasInput): Atlas {
  safeInteger(input.width, true);
  safeInteger(input.height, true);
  const frames = Object.create(null) as Record<string, AtlasFrame>;
  for (const [name, value] of namedEntries(input.frames)) {
    const { x, y, width, height } = value.source;
    safeInteger(x, false);
    safeInteger(y, false);
    safeInteger(width, true);
    safeInteger(height, true);
    if (width > input.width - x || height > input.height - y)
      throw new RangeError(`Frame outside atlas: ${name}`);
    const pivot = {
      x: value.pivot === undefined ? width / 2 : value.pivot.x,
      y: value.pivot === undefined ? height : value.pivot.y,
    };
    if (!Number.isFinite(pivot.x) || !Number.isFinite(pivot.y))
      throw new RangeError(`Pivot must be finite: ${name}`);
    const left = -pivot.x,
      top = -pivot.y;
    const right = width - pivot.x,
      bottom = height - pivot.y;
    if (
      ![left, top, right, bottom].every(Number.isFinite) ||
      right <= left ||
      bottom <= top
    )
      throw new RangeError(`Degenerate visual bounds: ${name}`);
    frames[name] = Object.freeze({
      name,
      source: Object.freeze({ x, y, width, height }),
      pivot: Object.freeze(pivot),
      bounds: Object.freeze({ x: left, y: top, width, height }),
    });
  }
  const clips = Object.create(null) as Record<string, AtlasClip>;
  for (const [name, values] of namedEntries(input.clips)) {
    if (!Array.isArray(values) || !values.length)
      throw new RangeError(`Empty clip: ${name}`);
    let total = 0;
    const steps: ClipStep[] = [];
    for (let index = 0; index < values.length; index++) {
      const value = (values as readonly ClipStepInput[])[index];
      if (!Object.hasOwn(values, index) || !value || typeof value !== 'object')
        throw new RangeError(`Missing clip step: ${name}[${String(index)}]`);
      const frame = frames[value.frame];
      if (!frame) throw new RangeError(`Unknown frame: ${value.frame}`);
      if (!Number.isFinite(value.duration) || value.duration <= 0)
        throw new RangeError('Duration must be positive finite seconds');
      const end = total + value.duration;
      if (!Number.isFinite(end) || end <= total)
        throw new RangeError(
          'Duration boundaries must be finite and strictly increasing',
        );
      total = end;
      steps.push(Object.freeze({ frame, duration: value.duration, end }));
    }
    clips[name] = Object.freeze({
      name,
      steps: Object.freeze(steps),
      duration: total,
    });
  }
  const atlas = Object.freeze({
    width: input.width,
    height: input.height,
    frames: Object.freeze(frames),
    clips: Object.freeze(clips),
  });
  validated.add(atlas);
  return atlas;
}
