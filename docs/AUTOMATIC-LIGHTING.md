# Engine-owned local light selection

`LocalLightSelection3D` is a backend-independent bounded light selector. Ambient
and directional lights reserve slots; point/spot lights are ranked by distance
to world-space primitive bounds, range attenuation, intensity, surface facing
and conservative spotlight-cone overlap. Broad meshes are not rejected merely
because their centre is outside a cone. Meshes without normals retain potentially
useful lights. Ties preserve authored order, and selected lights retain source
identity for shadow-atlas lookup.

```ts
renderer.render(root, camera, width, height, {
  lights,
  automaticLightSelection: true,
  pointShadows: { lights: shadowLamps, revision: 0, resolution: 256 },
  automaticPointShadows: true,
});
```

The renderer checks the supplied light values and identities once per prepared
frame, then resolves up to its GPU light budget per mesh. Parent/node transforms
and immutable mesh replacement invalidate the local cache. Changing lights
invalidates selections. `automaticLightSelection` and an explicit
`lightsForNode` callback are mutually exclusive. A standalone selector requires
`setLights(lights)` after light edits; node transforms are detected directly.
Global lights exceeding the budget fail rather than being silently discarded.

This is cached bounds-based forward lighting, not clustered lighting or a spatial
light tree. Stable scenes reuse assignments; changing lights currently invalidates
all local assignments. `renderer.lightSelectionStats` exposes cumulative cache
hits, selections and candidate counts. With CPU profiling enabled, the
`light-selection` measurement is a subset of `prepare`, not an additional cost
to sum with it.

## Shadow ownership

`automaticPointShadows` tracks the complete visible opaque caster subtree before
camera/portal culling. Moving/replacing/hiding/removing casters, changing caster
flags or coverage, and changing authored shadow lights/settings invalidate the
source used by the shadow backend. Camera-only movement and non-caster movement
do not. Existing explicit revision handling remains available for callers that
own static shadow invalidation themselves.

The backend currently owns one positional-light atlas. A change rebuilds that
atlas; this is not selective per-lamp layer updating. It retains shadow quality,
resolution and off-camera casters. Prepared multipass frames share one tracked
source. Standalone tracking is internal to the mesh renderer; renderer disposal
releases tracked scene references.

## Farwake

ShipLighting now supplies authored lamps, calibration and ambient mood to the
engine selector instead of implementing its own ranking algorithm. Farwake's
static batches retain the exact assignments computed when built. Those batches
still require rebuilding after authored geometry or lighting changes; applying a
new selector to merged primitives would change the existing look. Dynamic nodes
belong outside that declared-static subtree and can use automatic selection.
ShipGlow enables automatic shadow tracking for its shadow source.

The ship's lamp intensity, ambient fill, shadow resolution and bloom settings are
unchanged. Tests cover cached selection, parent motion, mesh replacement, light
changes, invalid budgets, large source sets, hidden moving shadow casters,
non-casters and camera-only movement. Existing ship range/facing/spotlight tests
exercise the extracted selector through Farwake's adapter.

Browser validation at the upper-corridor preset retained 488 draws and 202442
triangles. The stationary shadow build count remained one after entering the
corridor. Before/after scene pixels were identical in the 1902 x 1534 screenshots,
excluding UI overlays (x 0..1902, y 150..1434). No browser warnings/errors were
reported. This change establishes reusable ownership and invalidation; it does
not claim an FPS gain or replace the static batching contract.

## Shadow-tracking regression correction

The initial tracker scanned every caster face's material coverage every frame,
even when the immutable mesh was unchanged. On the V94 asset, 100 warmed tracker
updates measured a median 16.28 ms (p95 17.21 ms). A weak cache keyed by immutable
Mesh3D reduces this to 0.10 ms (p95 0.21 ms) in the same isolated Node benchmark.
These are tracker timings, not total frame or GPU timings.

The cache stores opaque eligibility, including negative results, and checks only
materials actually referenced by faces. Mesh replacement recomputes eligibility;
per-node transforms, world opacity, visibility and castsShadow remain checked on
every update. Lamp/source invalidation and full-atlas rebuild semantics are
unchanged. No model, light, shader, shadow-resolution or image-quality settings
change. Weak keys do not retain detached meshes.

Matched V94 browser cockpit-side captures at 2290 x 1953 retained 504 draws,
617478 triangles and one shadow build. CPU prepare fell from 17.82 to 1.73 ms;
CPU submission from 22.60 to 9.34 ms in these rolling snapshots. Tests were
running concurrently, so these are not an isolated FPS benchmark. Scene pixels
were identical in the 1902 x 1623 captures excluding top/bottom UI strips
(x 0..1902, y 100..1523). Browser warnings/errors were empty.
