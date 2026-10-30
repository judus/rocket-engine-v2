# Scene-owned texture residency

The mesh renderer now derives texture ownership from the complete prepared root,
including invisible subtrees and camera/portal-culled nodes. Ownership is separate
from pass visibility: a texture is allocated only when first bound, then survives
passes that do not use it while an owning mesh remains in the root.

`Node3D.traverseNodes()` visits the complete hierarchy without resolving world
transforms. The renderer compares immutable mesh identities and rebuilds the
texture residency set only when ownership changes. Material bindings are cached
by immutable mesh identity. Base colour, normal, metallic/roughness, occlusion,
emission and detail textures are included, with independent sampler ownership.

Lower-level users can replace their complete owner set with
`WebGLColorRenderer.setTextureResidency(bindings)` or
`WebGLTextureStore.setResidency(bindings)`. Replacement validates atomically and
does not upload. Without an explicit owner set, directly submitted resources
retain their existing pass-scoped behavior.

Lifecycle:

- Culling, opacity and node visibility do not release scene-owned textures.
- Shared images survive until their last owning mesh leaves the prepared root.
- Removing/replacing a mesh or preparing a different root replaces ownership;
  unowned allocations not used by a pass retire at that pass's end.
- An empty root releases previous scene textures on its next render.
- Renderer disposal releases allocations and ownership references immediately.
- Context loss rejects GPU use. Recreate the renderer after restoration, as
  before; retained CPU images can then upload into the new context.
- Hidden dynamic/video images do not upload revisions until used again. They
  reuse their allocation and submit the latest revision on the next bind.

This intentionally retains more GPU memory than visibility-driven eviction,
bounded by textures actually encountered in the currently owned scene. It is not
an unbounded historical cache. Callers rendering independent roots with one
renderer must explicitly manage a combined ownership set at the lower level, or
use separate scene renderers. This change does not preload assets or eliminate
first-use mesh uploads, texture uploads, shader compilation or shadow captures.

Regression tests cover lazy allocation, portal culling, invisible subtrees,
shared owners, dynamic updates while hidden, detach/release, invalid atomic
replacement, disposal and recreation on a new context.

## Browser check (2026-10-30)

Repeated the upper-corridor -> cockpit-side -> upper-corridor profile route after
both views had already been visited. Before the change the cumulative texture
allocation counter rose 107 -> 143 -> 147 (40 redundant allocations). With scene
residency it remained 107 -> 107 -> 107. Draw counts remained 488 in the corridor
and 500 at cockpit side; the point-shadow build count remained one. Browser logs
contained no warnings/errors. This verifies removal of repeat texture allocations
on that route, not elimination of every movement hitch or first-use cost.
