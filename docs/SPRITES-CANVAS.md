# Optional Canvas2D adapter — M2

Import core from `rocket-engine-v2/sprites`; import `drawSprite`, `getSpriteBounds` and `SpriteImage`/`DrawOptions` from `rocket-engine-v2/sprites`. Only the Canvas subpath needs DOM declarations. Core exports remain DOM-free, including when the package is installed independently.

```ts
import { AnimationPlayer } from 'rocket-engine-v2/sprites';
import { drawSprite, getSpriteBounds } from 'rocket-engine-v2/sprites';
// atlas and ready image are explicitly supplied by this consumer.
const player = new AnimationPlayer(atlas);
player.play('walk');
player.advance(dtSeconds); // exactly one host update owner
const frame = player.snapshot;
if (frame) {
  ctx.save();
  try {
    ctx.translate(100, 120); // caller supplies transforms, camera and scale
    drawSprite(ctx, image, frame, { flipX: true });
    const bounds = getSpriteBounds(frame, { flipX: true });
    ctx.strokeRect(bounds.x, bounds.y, bounds.width, bounds.height);
  } finally {
    ctx.restore();
  }
}
player.dispose(); // never closes the consumer's image
```

Supported ready sources in this slice are same-realm HTMLCanvasElement, HTMLImageElement and ImageBitmap. Canvas/bitmap width and height are intrinsic pixels. HTMLImageElement uses complete plus positive naturalWidth/naturalHeight, never display/CSS width or height. Loading/broken images, closed bitmaps, zero-size canvases, mismatched declared atlas dimensions and unsupported source objects throw. No OffscreenCanvas, video, SVGImageElement or cross-realm support is promised. Browser decode and CORS remain the consumer's responsibility. The adapter never fetches, decodes or caches.

`drawSprite(ctx, image, frame, options={})` validates safe pixel rectangles within declared dimensions, finite/nondegenerate pivots and matching visual bounds, boolean flips and actual source dimensions before saving context. It accepts the frame snapshot returned by the core. Invalid/null geometry or options throws. Snapshot status/phase is not interpreted as timing input; paused/completed frames draw normally. The source is borrowed and must remain alive through drawing; the caller must not release it prematurely.

Destination rectangle is exactly `(-pivot.x, -pivot.y, source.width, source.height)` in local coordinates. Existing caller transforms/styles/clip compose naturally. flipX/flipY mirrors around local origin by scaling -1 on that axis, so bounds become `(pivot.x-width, pivot.y-height)` on flipped axes. `getSpriteBounds` returns the matching frozen local visual rectangle without touching a context/image/player. Off-center/outside pivots are supported subject to the core's nondegenerate numeric bounds validation. These rectangles never update physics geometry.

Context save/restore is protected by finally after a successful save, including drawImage failure. Smoothing, globalAlpha, composition and clipping stay caller-owned and are not changed by the adapter. Draw does not clear/resize the canvas, advance animation, schedule work or release images. Canvas errors propagate after restoration.

## Preparation-time readiness

`validateSpriteImage(atlas: Atlas, image: SpriteImage): void` is exported only from `rocket-engine-v2/sprites`. It accepts an atlas produced by createAtlas and synchronously checks the same intrinsic/readiness rules used by drawing, without creating a player or touching a context. Invalid/forged atlas and unsupported sources throw TypeError; unready/failed/closed/zero-size sources or mismatched dimensions throw RangeError. Validation does not acquire, retain, mutate or release anything, on success or failure.

```ts
import { validateSpriteImage } from 'rocket-engine-v2/sprites';
validateSpriteImage(atlas, readyBorrowedImage); // before installing a presentation
```

The image's consumer owns decoding/acquisition and lifetime. An acquiring host must release its own image lease when preparation fails or is cancelled, including validation failure; this function has no lease authority. Validation describes this instant, not permanent readiness. Reloading an HTMLImageElement, resizing a canvas or closing a bitmap afterward can invalidate the association. Public drawSprite retains its checks on every draw, so validation is never an unchecked rendering token.
