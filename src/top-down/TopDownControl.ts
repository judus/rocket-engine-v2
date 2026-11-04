export type Facing2D =
  | 'down'
  | 'left'
  | 'right'
  | 'up'
  | 'down_left'
  | 'down_right'
  | 'up_left'
  | 'up_right';
export interface TopDownControlOptions {
  input: { value(action: string): number };
  movement: { move(x: number, y: number, run?: boolean): void };
  axes:
    | { horizontal: string; vertical: string }
    | { up: string; down: string; left: string; right: string };
  run?: string;
  facing?: 'movement' | 'pointer';
  directions?: 4 | 8;
  canRun?: boolean;
  position: () => { x: number; y: number };
  pointer?: () => Readonly<{ x: number; y: number }> | null;
  animate: (
    state: 'idle' | 'walk' | 'run',
    facing: Facing2D,
    playbackDirection: 1 | -1,
  ) => void;
}
export type TopDownMotionOptions = Pick<
  TopDownControlOptions,
  'movement' | 'directions' | 'animate' | 'canRun'
>;
/** Shared locomotion intent for player input and game scripts. No device ownership. */
export class TopDownMotion {
  #facing: Facing2D = 'down';
  constructor(readonly options: TopDownMotionOptions) {}
  move(
    x: number,
    y: number,
    run = false,
    look?: Readonly<{ x: number; y: number }>,
  ): void {
    if (![x, y].every((n) => Number.isFinite(n) && Math.abs(n) <= 1))
      throw new RangeError('Movement axes must be between -1 and 1');
    if (run && this.options.canRun === false)
      throw new Error('Controller does not support running');
    const direction = look ?? { x, y };
    if (![direction.x, direction.y].every(Number.isFinite))
      throw new Error('Facing vector must be finite');
    if (direction.x || direction.y)
      this.#facing = movementFacing(
        direction.x,
        direction.y,
        this.options.directions ?? 4,
      );
    this.options.movement.move(x, y, run);
    this.options.animate(
      x || y ? (run ? 'run' : 'walk') : 'idle',
      this.#facing,
      x * facingVectors[this.#facing].x + y * facingVectors[this.#facing].y < 0
        ? -1
        : 1,
    );
  }
  stop(): void {
    this.move(0, 0);
  }
}
/** Device-independent top-down action routing. Pointer coordinates are world-space.
 * Releasing input stops intent but does not destroy the character's movement capability.
 */
export class TopDownControl {
  readonly motion: TopDownMotion;
  constructor(
    readonly options: TopDownControlOptions,
    motion?: TopDownMotion,
  ) {
    if (options.facing === 'pointer' && !options.pointer)
      throw new Error('Pointer facing requires a world-space pointer source');
    this.motion = motion ?? new TopDownMotion(options);
  }
  fixedUpdate(): void {
    const o = this.options,
      a = o.axes;
    const x =
      'horizontal' in a
        ? o.input.value(a.horizontal)
        : o.input.value(a.right) - o.input.value(a.left);
    const y =
      'horizontal' in a
        ? o.input.value(a.vertical)
        : o.input.value(a.down) - o.input.value(a.up);
    const run = !!o.run && o.input.value(o.run) > 0;
    let look: { x: number; y: number } | undefined;
    if (o.facing === 'pointer') {
      const pointer = o.pointer!();
      const position = o.position();
      look = pointer
        ? { x: pointer.x - position.x, y: pointer.y - position.y }
        : { x: 0, y: 0 };
    }
    this.motion.move(x, y, run, look);
  }
  release(): void {
    this.motion.stop();
  }
}
export function movementFacing(x: number, y: number, count: 4 | 8): Facing2D {
  if (count === 4)
    return Math.abs(x) > Math.abs(y)
      ? x < 0
        ? 'left'
        : 'right'
      : y < 0
        ? 'up'
        : 'down';
  const sectors: Facing2D[] = [
    'right',
    'down_right',
    'down',
    'down_left',
    'left',
    'up_left',
    'up',
    'up_right',
  ];
  return sectors[(Math.round(Math.atan2(y, x) / (Math.PI / 4)) + 8) % 8]!;
}

// Use the displayed direction, including when a pointer is unavailable or coincident.
const facingVectors: Record<Facing2D, { x: number; y: number }> = {
  down: { x: 0, y: 1 },
  up: { x: 0, y: -1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
  down_left: { x: -1, y: 1 },
  down_right: { x: 1, y: 1 },
  up_left: { x: -1, y: -1 },
  up_right: { x: 1, y: -1 },
};
