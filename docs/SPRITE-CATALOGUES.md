# Sprite artwork and animation clips

The original `createAtlas({width,height,frames,clips})`, `AnimationPlayer`, `Sprite2D` and single-image layer APIs remain supported. The explicit APIs use the same player, geometry and renderer. No packing, trimming or image ownership is implied by metadata construction.

For a regular sheet:

```ts
const frames = framesFromGrid({
  width: 512,
  height: 512,
  cellWidth: 64,
  cellHeight: 64,
});
const animations = createAnimations(frames, {
  walk: { frames: [0, 1, 2, 3, 4, 5], duration: 0.135 },
});
const sprite = new Sprite2D(animations, readyImage, 'walk');
scene.root.add(sprite.node);
```

Grid IDs are row-major decimal strings; shorthand clip sequences also accept numbers. Grid cells must divide the sheet. Pivots default to bottom-center. Use explicit metadata for irregular spacing, custom pivots or multiple sheets:

```ts
const frames = createFrames({
  sheets: {
    body: { width: 512, height: 512 },
    extra: { width: 256, height: 128 },
  },
  frames: {
    walk1: {
      pivot: { x: 32, y: 64 },
      parts: [
        { sheet: 'body', source: { x: 128, y: 64, width: 64, height: 64 } },
      ],
    },
    walk2: {
      pivot: { x: 32, y: 64 },
      parts: [
        { sheet: 'extra', source: { x: 0, y: 0, width: 64, height: 64 } },
      ],
    },
  },
});
const animations = createAnimations(frames, {
  walk: [
    { frame: 'walk2', duration: 0.08 },
    { frame: 'walk1', duration: 0.135 },
  ],
});
const sprite = new Sprite2D(
  animations,
  { body: bodyImage, extra: extraImage },
  'walk',
);
```

A logical frame can contain several ordered parts, with `x`/`y` offsets relative to the frame origin before its pivot. Supply an explicit common pivot for multipart frames. Parts are visual data only: no collision or behavior is activated. Compiled part metadata carries the actual source-sheet dimensions. Legacy snapshot `source`/`pivot` and atlas dimensions describe the first source; for multipart/multi-sheet consumers use the parts or the shared drawing/bounds functions.

`createLayerSet` accepts independent frame catalogues for each layer, explicit per-clip frame mappings, optional null entries and per-step ordering. Its timeline is created with `createAnimations`. One `LayeredSprite2D` owns one clock. `setAppearance` requires the same timeline identity and preserves phase, pause and completion. Images remain borrowed. Supply a per-sheet image map for multi-sheet layers; `loadLayeredAppearance` accepts matching nested URL maps and owns the acquired leases. A scalar layer URL remains the single-sheet convenience form.

Metadata is validated and frozen before playback. Missing sources, invalid rectangles, sparse sequences and invalid timing fail explicitly. Scene update owns time; drawing never advances playback. Games require Rocket and their content, never Atlas Studio.
