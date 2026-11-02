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
  LayeredSprite2D,
  loadLayeredAppearance,
  loadSprite,
} from 'rocket-engine-v2/sprites';
```

- [Atlas and playback contract](SPRITES-API.md): immutable metadata, pivots, variable-duration clips, loop/once, pause, rate and completion.
- [Synchronized layers](SPRITES-LAYERS.md): one master timeline, independent layer atlases, explicit step mappings, hidden steps and draw order.
- [Canvas contract](SPRITES-CANVAS.md): image validation, drawing and visual bounds. Images are borrowed by drawing functions.

`Sprite2D` binds one player and image to a `Node2D`. It updates once through its declared scene/manual clock; drawing never advances time. `loadSprite` acquires an image lease and releases it on disposal or failed preparation. `bindSpriteIndex` provides explicit spatial-index refresh and removal.

`LayeredSprite2D` owns one scene node and one master player. Its layer images are borrowed. `setAppearance(set, images)` validates every source before swapping and requires the same timeline atlas object. It preserves playback phase, pause/completed state, speed and completion generation. `setLayerImage(id, image)` replaces same-layout artwork; `setLayerVisible(id, visible)` hides an equipment slot without touching its clock. Explicit frame maps handle different artwork layouts and per-step draw order comes from `createLayerSet`.

```ts
const sprite = new LayeredSprite2D(appearance, images, 'walk_down');
scene.root.add(sprite.node);
sprite.setLayerImage('shirt', readyShirtImage);
sprite.setLayerVisible('weapon', false);
```

`localBounds`/`worldBounds` describe the currently visible layer envelope. `layerAt(worldPoint)` returns the topmost visible layer ID using rectangular frame bounds, including pivots, flips and ancestor transforms. It does not perform alpha or collision tests. `bindSpriteIndex` accepts both single and layered bindings; refresh membership after animation, transforms or appearance changes. All-hidden sprites have no bounds. Node/ancestor visibility prevents picking.

`loadLayeredAppearance(assets, set, urls, { signal })` prepares validated images with rollback on failure or cancellation. Its returned lease owns only the image acquisitions and is independently disposable. Bindings borrow the images: dispose the old appearance lease only after every user has switched away, and dispose sprites before their final lease. Prepare asynchronous equipment replacements before committing them; the game owns which equipment request is still current. No binding secretly closes caller images or starts another clock.

```ts
const next = await loadLayeredAppearance(assets, nextSet, urls, { signal });
try {
  sprite.setAppearance(next.set, next.images);
} catch (error) {
  next.dispose();
  throw error;
}
const previous = currentAppearance;
currentAppearance = next;
previous.dispose(); // this character was its last user
```

The layered demo and native Canvas checks use this binding through `Scene2D`. They no longer implement their own layer rendering or clock. Atlas animation authoring, attachments and gameplay equipment rules remain separate work.

## Validation and ownership

The implementation was integrated from Sprite-Animation revision `1ea4246` (0.3.0). Its compiled source matched the previously installed 0.3.0 archive byte for byte. The source and player/layer/Canvas regression suites now live in this repository and run under `npm run check`, including Rocket's coverage gate. Future fixes belong here. Existing single-sprite APIs remain available under the Rocket sprites entry point; old package imports and archived browser runtime copies are removed from consumers.

The original Sprite-Animation checkout is retained as historical source, not used at build or runtime. No game requires Atlas Studio.

Browser demos: `demos/sprites.html`, `demos/sprite-layers.html`, and `demos/character-sprites.html`. The layers demo's **Run checks** action exercises Canvas ordering, mirroring, paused appearance changes, completion and resource disposal.
