import type { TextureBinding3D } from './TextureImage.js';
/** GPU-only detail modulation in the base UV frame. Distances are world units.
 * Colour is normalized around its authored linear luminance midpoint; macro colour
 * remains visible. Geometry, collision and image resolution are unaffected. */
export interface DetailSurface3D {
  readonly colorTexture: TextureBinding3D;
  readonly normalTexture: TextureBinding3D;
  readonly uvScale: number;
  readonly near: number;
  readonly far: number;
  readonly colorStrength: number;
  readonly normalStrength: number;
  readonly colorMidpoint: number;
}
export function validateDetailSurface(detail: DetailSurface3D): void {
  if (
    !detail.colorTexture ||
    detail.colorTexture.image.colorSpace !== 'srgb' ||
    !detail.normalTexture ||
    detail.normalTexture.image.colorSpace !== 'linear'
  )
    throw new Error(
      'Detail surface requires sRGB colour and linear normal textures',
    );
  if (
    ![
      detail.uvScale,
      detail.near,
      detail.far,
      detail.colorStrength,
      detail.normalStrength,
      detail.colorMidpoint,
    ].every(Number.isFinite) ||
    detail.uvScale <= 0 ||
    detail.near < 0 ||
    detail.far <= detail.near ||
    detail.colorStrength < 0 ||
    detail.colorStrength > 1 ||
    detail.normalStrength < 0 ||
    detail.normalStrength > 1 ||
    detail.colorMidpoint <= 0 ||
    detail.colorMidpoint > 1
  )
    throw new Error('Invalid detail surface scale, distance or response');
}
