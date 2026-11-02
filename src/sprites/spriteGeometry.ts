import type { Node2D } from '../Node2D.js';
import type { Bounds2D } from '../SpatialIndex.js';
import type { Point } from '../types.js';
import type { Rect } from './atlas.js';
/** Visual envelope, not collision geometry. Singular transforms are unpickable. */
export function spriteWorldBounds(
  node: Node2D,
  b: Rect | null,
): Bounds2D | null {
  if (!b) return null;
  try {
    node.worldToLocal({ x: 0, y: 0 });
    const points = [
      { x: b.x, y: b.y },
      { x: b.x + b.width, y: b.y },
      { x: b.x, y: b.y + b.height },
      { x: b.x + b.width, y: b.y + b.height },
    ].map((p) => node.localToWorld(p));
    const result = {
      minX: Math.min(...points.map((p) => p.x)),
      minY: Math.min(...points.map((p) => p.y)),
      maxX: Math.max(...points.map((p) => p.x)),
      maxY: Math.max(...points.map((p) => p.y)),
    };
    if (
      !Object.values(result).every(Number.isFinite) ||
      result.minX >= result.maxX ||
      result.minY >= result.maxY
    )
      return null;
    return Object.freeze(result);
  } catch {
    return null;
  }
}
export function containsRect(b: Rect, p: Point): boolean {
  return (
    p.x >= b.x && p.y >= b.y && p.x < b.x + b.width && p.y < b.y + b.height
  );
}
export function drawSpriteDebug(ctx: CanvasRenderingContext2D, b: Rect): void {
  ctx.strokeStyle = '#f3c66b';
  ctx.lineWidth = 0.5;
  ctx.strokeRect(b.x, b.y, b.width, b.height);
  ctx.fillStyle = '#86e7cf';
  ctx.fillRect(-1, -1, 2, 2);
}
