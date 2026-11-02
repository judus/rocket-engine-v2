# Sprite animation

Sprite animation is part of Rocket Engine. Import from `rocket-engine-v2/sprites`; no separate sprite package or optional peer dependency is required.

```ts
import {
  createAtlas,
  AnimationPlayer,
  createLayerSet,
  sampleLayers,
  drawSprite,
  Sprite2D,
  loadSprite,
} from 'rocket-engine-v2/sprites';
```

- [Atlas and playback contract](SPRITES-API.md): immutable metadata, pivots, variable-duration clips, loop/once, pause, rate and completion.
- [Synchronized layers](SPRITES-LAYERS.md): one master timeline, independent layer atlases, explicit step mappings, hidden steps and draw order.
- [Canvas contract](SPRITES-CANVAS.md): image validation, drawing and visual bounds. Images are borrowed by drawing functions.

`Sprite2D` binds one player and image to a `Node2D`. It updates once through its declared scene/manual clock; drawing never advances time. `loadSprite` acquires an image lease and releases it on disposal or failed preparation. `bindSpriteIndex` provides explicit spatial-index refresh and removal.

The layered demo uses the same engine-owned core but still assembles its renderer and images itself. A reusable layered scene binding is a separate next slice; this migration does not introduce that API, animation authoring in Atlas, attachments, or gameplay equipment rules.

## Validation and ownership

The implementation was integrated from Sprite-Animation revision `1ea4246` (0.3.0). Its compiled source matched the previously installed 0.3.0 archive byte for byte. The source and player/layer/Canvas regression suites now live in this repository and run under `npm run check`, including Rocket's coverage gate. Future fixes belong here. Existing single-sprite APIs remain available under the Rocket sprites entry point; old package imports and archived browser runtime copies are removed from consumers.

The original Sprite-Animation checkout is retained as historical source, not used at build or runtime. No game requires Atlas Studio.

Browser demos: `demos/sprites.html`, `demos/sprite-layers.html`, and `demos/character-sprites.html`. The layers demo's **Run checks** action exercises Canvas ordering, mirroring, paused appearance changes, completion and resource disposal.
