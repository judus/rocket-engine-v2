import {
  Sprite2D,
  type Atlas,
  type SpriteImage,
} from '../../src/sprites/index.js';

/** Demo styling only; Rocket owns playback, drawing, picking and disposal. */
export function createSprite(atlas: Atlas, image: SpriteImage, clip: string) {
  return new Sprite2D(atlas, image, clip, { debugBounds: true });
}
