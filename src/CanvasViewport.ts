export interface CanvasBounds {
  readonly minX: number;
  readonly minY: number;
  readonly maxX: number;
  readonly maxY: number;
}
/** Conservative local bounds, including camera, ancestors and DPR; null for a singular transform. */
export function canvasViewport(
  ctx: CanvasRenderingContext2D,
): CanvasBounds | null {
  const { a, b, c, d, e, f } = ctx.getTransform();
  const determinant = a * d - b * c;
  if (
    ![a, b, c, d, e, f, determinant].every(Number.isFinite) ||
    determinant === 0
  )
    return null;
  const points = [
    [0, 0],
    [ctx.canvas.width, 0],
    [0, ctx.canvas.height],
    [ctx.canvas.width, ctx.canvas.height],
  ].map(([x, y]) => ({
    x: (d * (x! - e) - c * (y! - f)) / determinant,
    y: (-b * (x! - e) + a * (y! - f)) / determinant,
  }));
  return {
    minX: Math.min(...points.map((p) => p.x)),
    minY: Math.min(...points.map((p) => p.y)),
    maxX: Math.max(...points.map((p) => p.x)),
    maxY: Math.max(...points.map((p) => p.y)),
  };
}
