# 2D drawing primitives

`Node2D` retains insertion-order drawing and visible nodes by default. Existing consumers need no changes.

## Ordering and visibility

```ts
const placements = new Node2D({ childDrawOrder: 'y' });
placements.add(new Node2D({ x: 40, y: 100 }));
placements.add(new Node2D({ x: 80, y: 60 }));
placements.visible = false;
```

`childDrawOrder` is `insertion` or `y`. Y order is ascending **local Y of direct children**, sampled at the start of the parent's draw. Equal Y preserves insertion order. Moving a child changes its order on the next draw. Descendants retain their own drawing policy; a composition is not flattened. Non-finite sorting coordinates reject before the parent's draw callback runs.

Sorting never changes child ownership, update/fixed-update traversal or reverse-insertion disposal order. Use update boundaries to change positions; do not mutate rendering state from draw callbacks.

`visible = false` skips the node's drawing and its entire subtree. Updates, physics capabilities and resource ownership remain active. Visibility and ordering setters reject invalid values, disposed nodes and changes during tree drawing/capability attachment.

## Static image regions

```ts
const lease = await assets.acquireImage('sheet.png', { signal });
scene.own(lease);
const tile = new ImageRegion2D({
  image: lease.image,
  source: { x: 32, y: 0, width: 16, height: 16 },
  destination: { x: -8, y: -16, width: 32, height: 32 },
  sampling: 'nearest',
  x: 100,
  y: 80,
});
scene.root.add(tile);
```

`ImageRegion2D` is a Node2D and is exported from the main Rocket entrypoint. It requires a ready `ImageBitmap`, such as `Assets.acquireImage().image`; it neither loads nor closes the bitmap. Keep the image lease alive until every borrowing region is disposed. Scene disposal removes the node tree before owned resources.

Source/destination rectangles are copied and validated at construction. Both require finite coordinates and positive dimensions; the source must fit the live bitmap. Negative destination offsets preserve authored anchors and transparent padding. Use Node2D transforms for mirroring/scaling and groups for multipart images. Rectangle configuration is immutable after construction; replace a region when its source changes. Sampling is `nearest` by default or explicit `linear`, isolated from sibling canvas state.

No terrain rules, editor documents, animation player, physics, or asset repacking are introduced by this primitive.
