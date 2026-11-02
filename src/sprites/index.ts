export { createAtlas } from './atlas.js';
export type {
  Atlas,
  AtlasInput,
  AtlasFrame,
  AtlasClip,
  ClipStep,
  ClipStepInput,
  FrameInput,
  Rect,
  Point,
} from './atlas.js';
export { AnimationPlayer } from './AnimationPlayer.js';
export type {
  PlaybackMode,
  PlaybackStatus,
  PlayOptions,
  Completion,
  FrameSnapshot,
} from './AnimationPlayer.js';
export { createLayerSet, sampleLayers } from './layers.js';
export type {
  LayerInput,
  LayerSetInput,
  LayerSet,
  LayerFrame,
  LayerSnapshot,
} from './layers.js';

export {
  drawSprite,
  getSpriteBounds,
  validateSpriteImage,
} from './canvas2d.js';
export type { DrawOptions, SpriteImage } from './canvas2d.js';
export { Sprite2D, loadSprite, bindSpriteIndex } from './Sprite2D.js';
export type { SpriteOptions, SpriteMembership } from './Sprite2D.js';
export { LayeredSprite2D, loadLayeredAppearance } from './LayeredSprite2D.js';
export type { LayerImages, LayeredAppearanceLease } from './LayeredSprite2D.js';

export { createFrames, framesFromGrid, createAnimations } from './atlas.js';
export type {
  FrameCatalogue,
  CatalogueFrameInput,
  FramePart,
  AnimationClipsInput,
} from './atlas.js';
export type { SpriteSources } from './canvas2d.js';
