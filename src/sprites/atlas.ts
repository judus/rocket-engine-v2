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
export interface FramePart {
  readonly sheet: string;
  readonly source: Rect;
  readonly pivot: Point;
  readonly width: number;
  readonly height: number;
}
export interface FrameCatalogue {
  readonly width: number;
  readonly height: number;
  readonly sheets: Readonly<
    Record<string, { readonly width: number; readonly height: number }>
  >;
  readonly frames: Readonly<Record<string, AtlasFrame>>;
}
export interface CatalogueFrameInput {
  readonly parts: readonly {
    readonly sheet: string;
    readonly source: Rect;
    readonly x?: number;
    readonly y?: number;
  }[];
  readonly pivot?: Point;
}
export interface AtlasFrame {
  readonly name: string;
  readonly parts?: readonly FramePart[] | undefined;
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
export interface Atlas extends FrameCatalogue {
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
function rectangleFrames(input: Omit<AtlasInput, 'clips'>) {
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
  return Object.freeze(frames);
}
const catalogues = new WeakSet<FrameCatalogue>();
/** Independent artwork catalogue. Parts retain original sheet coordinates and local offsets. */
export function createFrames(input: {
  readonly sheets: FrameCatalogue['sheets'];
  readonly frames: Readonly<Record<string, CatalogueFrameInput>>;
}): FrameCatalogue {
  const sheets = Object.create(null) as Record<
    string,
    { readonly width: number; readonly height: number }
  >;
  for (const [id, sheet] of namedEntries(input.sheets)) {
    safeInteger(sheet.width, true);
    safeInteger(sheet.height, true);
    sheets[id] = Object.freeze({ width: sheet.width, height: sheet.height });
  }
  const frames = Object.create(null) as Record<string, AtlasFrame>;
  for (const [name, frame] of namedEntries(input.frames)) {
    if (!Array.isArray(frame.parts) || !frame.parts.length)
      throw new RangeError('Frame requires parts');
    const parts: FramePart[] = [];
    for (let i = 0; i < frame.parts.length; i++) {
      const part = (frame.parts as CatalogueFrameInput['parts'])[i];
      if (!Object.hasOwn(frame.parts, i) || !part)
        throw new RangeError('Missing frame part');
      const sheet = sheets[part.sheet];
      if (!sheet) throw new RangeError(`Unknown frame sheet: ${part.sheet}`);
      const x = part.x ?? 0,
        y = part.y ?? 0;
      if (!Number.isFinite(x) || !Number.isFinite(y))
        throw new RangeError('Part offsets must be finite');
      const pivot = frame.pivot ?? {
        x: part.source.width / 2,
        y: part.source.height,
      };
      const f = rectangleFrames({
        ...sheet,
        frames: {
          part: {
            source: part.source,
            pivot: { x: pivot.x - x, y: pivot.y - y },
          },
        },
      }).part!;
      parts.push(
        Object.freeze({
          sheet: part.sheet,
          source: f.source,
          pivot: f.pivot,
          width: sheet.width,
          height: sheet.height,
        }),
      );
    }
    const first = parts[0]!;
    const x = Math.min(...parts.map((p) => -p.pivot.x)),
      y = Math.min(...parts.map((p) => -p.pivot.y));
    const bounds = Object.freeze({
      x,
      y,
      width: Math.max(...parts.map((p) => p.source.width - p.pivot.x)) - x,
      height: Math.max(...parts.map((p) => p.source.height - p.pivot.y)) - y,
    });
    if (
      ![bounds.width, bounds.height].every((n) => Number.isFinite(n) && n > 0)
    )
      throw new RangeError('Invalid frame envelope');
    frames[name] = Object.freeze({
      name,
      source: first.source,
      pivot: first.pivot,
      bounds,
      parts: Object.freeze(parts),
    });
  }
  const result = Object.freeze({
    width: Object.values(sheets)[0]!.width,
    height: Object.values(sheets)[0]!.height,
    sheets: Object.freeze(sheets),
    frames: Object.freeze(frames),
  });
  catalogues.add(result);
  return result;
}
/** Row-major IDs, fixed grid origin; no trimming or packing. */
export function framesFromGrid(input: {
  width: number;
  height: number;
  cellWidth: number;
  cellHeight: number;
  sheet?: string;
}): FrameCatalogue {
  const { width, height, cellWidth, cellHeight, sheet = 'image' } = input;
  [width, height, cellWidth, cellHeight].forEach((n) => safeInteger(n, true));
  if (width % cellWidth || height % cellHeight)
    throw new RangeError('Grid must divide sheet dimensions');
  const frames: Record<string, CatalogueFrameInput> = Object.create(
    null,
  ) as Record<string, CatalogueFrameInput>;
  for (let y = 0, i = 0; y < height; y += cellHeight)
    for (let x = 0; x < width; x += cellWidth, i++)
      frames[String(i)] = {
        parts: [
          { sheet, source: { x, y, width: cellWidth, height: cellHeight } },
        ],
      };
  return createFrames({ sheets: { [sheet]: { width, height } }, frames });
}
export type AnimationClipsInput = Readonly<
  Record<
    string,
    | readonly ClipStepInput[]
    | {
        readonly frames: readonly (string | number)[];
        readonly duration: number;
      }
  >
>;
/** One playback contract, whether constructed explicitly or through createAtlas. */
export function createAnimations(
  catalogue: FrameCatalogue,
  input: AnimationClipsInput,
): Atlas {
  if (!catalogues.has(catalogue))
    throw new TypeError('Use createFrames or framesFromGrid');
  const frames = catalogue.frames;
  const clips = Object.create(null) as Record<string, AtlasClip>;
  for (const [name, definition] of namedEntries(input)) {
    const values =
      'frames' in definition
        ? definition.frames.map((frame) => ({
            frame: String(frame),
            duration: definition.duration,
          }))
        : definition;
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
    width: Object.values(catalogue.sheets)[0]!.width,
    height: Object.values(catalogue.sheets)[0]!.height,
    sheets: catalogue.sheets,
    frames: Object.freeze(frames),
    clips: Object.freeze(clips),
  });
  validated.add(atlas);
  catalogues.add(atlas);
  return atlas;
}

/** Original single-sheet convenience API, backed by the same catalogue and player. */
export function createAtlas(input: AtlasInput): Atlas {
  const frames = rectangleFrames(input);
  const catalogue = Object.freeze({
    width: input.width,
    height: input.height,
    sheets: Object.freeze({
      image: Object.freeze({ width: input.width, height: input.height }),
    }),
    frames,
  });
  catalogues.add(catalogue);
  return createAnimations(catalogue, input.clips);
}

export function assertFrames(catalogue: FrameCatalogue): void {
  if (!catalogues.has(catalogue))
    throw new TypeError('Use createFrames or createAtlas');
}
