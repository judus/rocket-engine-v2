# Static scene rendering

`staticSceneBatches` in `src/3d` prepares a caller-declared static subtree for
rendering. It uses the existing `staticMeshBatches` geometry compiler, retains
all surface triangles, and groups compatible opaque primitives by spatial cell,
selected light identities, and shadow policy. Material and texture
compatibility are enforced by the existing mesh compiler. This reduces WebGL
draw submissions without simplifying the artwork.

```ts
const prepared = staticSceneBatches(staticRoot, {
  cellSize: 4,
  lightsForNode,
});
renderer.render(prepared.root, camera, width, height, {
  frustumCulling: true,
  lightsForNode: prepared.lightsForNode,
  pointShadows,
});
```

The source graph remains untouched: collision, picking, seat anchors and other
simulation owners retain their original nodes. The render snapshot bakes world
transforms and inherited visibility/opacity once. Transparent, unlit, explicitly
ordered and coverage/detail-mapped surfaces remain separate primitives, retaining
mesh/texture identities. Referenced dynamic texture images can continue updating.

Rebuild the snapshot after source geometry, transforms, material bindings,
visibility or selected light assignments change. Moving geometry belongs in a
separate live subtree; do not snapshot moving platforms, opening doors or actors
and expect their transforms to follow. The returned root is in world space;
render it at identity. This is an explicit static-content contract, not an
implicit scene cache requiring hidden invalidation.

Spatial groups use world bounds centres. Their actual mesh bounds determine
frustum culling. Large meshes retain their full bounds; this is conservative
culling, not room/portal occlusion or arbitrary hidden-wall removal.

The WebGL mesh adapter also queries the point-shadow atlas cache before preparing
off-camera shadow casters. A cached atlas requires only camera-visible draw
commands. A new source/revision prepares all required casters again, including
off-camera ones. Context recreation creates a fresh atlas owner. The existing
explicit shadow revision contract remains the invalidation authority.

## FARWAKE integration

The current static aboard ship opts into this engine compiler with 4 m cells and
its existing per-primitive light selector. Flight and walking retain one game
session and the existing renderer/physics ownership. Walking also uses the shared
video render-scale and pixel-density settings.

Append `?profile` to the local game URL to see draw calls, submitted triangles,
CPU submission time and render resolution while standing. CPU submission time is
wall time spent in the render call, not a GPU timing measurement. Compare the same
camera position, viewport, settings and machine after initial uploads settle.
Published version snapshots are unchanged by local development.

### Local comparison, 28 October 2026

Standing immediately behind the pilot seat, same 1540×867 render target, stock
lighting/glow/contact shading, no mesh simplification:

| Stage                             | Draw calls | Submitted triangles | CPU submission | Observed FPS |
| --------------------------------- | ---------: | ------------------: | -------------: | -----------: |
| Original                          |        614 |             867,844 |       18.03 ms |         40.8 |
| Static batches                    |         60 |             868,108 |       10.19 ms |         65.3 |
| Batches and cached-shadow culling |         60 |             868,108 |        5.11 ms |        129.9 |

These are local viewpoint samples, not whole-ship averages or GPU timings.
Batch bounds conservatively include a few extra triangles. The corridor remains
more expensive: one walk-through sample reached roughly 1,180 draw calls,
15 ms submission and 59 FPS. Room/portal visibility remains future work; the
current renderer still submits camera-frustum geometry behind opaque walls.

## Authored visibility cells and portals

`PortalVisibility3D` accepts world-space AABB cells and convex planar opening
polygons connecting pairs of cells. Doors, windows and stair openings are all
portals. It clips openings against the camera frustum and the openings already
crossed along each path. Different paths into the same room remain independent;
a per-path visited set prevents cycles. The near plane is intentionally excluded
from portal clipping, so an opening closer than the near plane remains usable.
At an opening plane the traversal stays conservative. Cameras outside cell
coverage and graphs exceeding 4096 traversal states return all cells explicitly
(`conservative: true`) rather than dropping geometry.

Cell volumes must cover navigable space, with portals for **every** sightline.
Overlapping volumes seed every containing cell. An optional `isOpen` predicate
supports closed opaque doors; glass doors must keep visibility open. This API
has no collision, animation or simulation ownership.

Pass a stable `partitionForNode` to `staticSceneBatches` to prevent batches from
merging different cell memberships. Its returned `partitionForNode` retrieves
that ownership for prepared nodes. Pass the frame's visibility predicate as
`colorVisible` to the WebGL renderer, **not** as `Node3D.visible`. The latter
removes nodes from all passes; `colorVisible` leaves shadow capture and retained
GPU allocations intact. Bloom and depth/color consumers use the same predicate.

A cell with `{ id, exterior: true }` is an unseeded endpoint for windows and
canopies. It never becomes a starting cell merely by enclosing the ship. Rays
may continue through it into another visible window. Exterior and shared
structural meshes can remain always visible independently of this topology.

The FARWAKE sidecar contract is `farwake.visibility/1`, pinned by `assetSha256`.
Finite `cells` use glTF-world `[x,y,z]` `min`/`max`; exterior cells have
`exterior: true`. Each portal has an ID, a pair of cell IDs and convex planar
`vertices`. Optional `nodeCells` maps authored node names to cell ID arrays;
`[]` explicitly keeps a subtree global. The closest named ancestor wins.
Boundary walls need all viewing cells or global ownership, never just their
room. Unspecified primitives are classified only when their complete bounds
fit inside a finite cell, with membership in every intersecting cell; all
others stay global. The importer converts depth once before physics installation.

In profiling mode, the position buttons reset to collision-validated ship
spawns or the pilot exit. The room-culling switch changes only the color
visibility predicate, preserving the same batches, geometry, lighting and shadow
atlas for A/B comparisons. It is not a change to the ship simulation.

The switch also skips graph traversal when off, so its CPU comparison includes
the visibility computation cost when enabled, not only saved draw submissions.

`visible()` returns an `intersects(cellId, min, max)` query as well as the visible
cell set. Use it for each batch's precomputed `boundsForNode`, not just the room
ID: a visible doorway does not make furnishings hidden behind the rest of that
wall visible. Bounds are tested against every clipped aperture path into the
cell. This remains conservative AABB culling; it is not per-triangle clipping.

### Portal pilot acceptance, 28 October 2026

The current V86 sidecar has 25 cells, 179 conservative opening quads and 115
room-owned furnishings. Shared structure, cockpit and complex circulation
remain global; this is not yet a complete tightly segmented interior.

Matched lower-corridor profile pose, 2452×1846, same batches and lighting:

| Room culling | Draw calls | Triangles | CPU submission | Observed FPS |
| ------------ | ---------: | --------: | -------------: | -----------: |
| Off          |        860 |   197,770 |       11.86 ms |         70.7 |
| On           |        772 |   196,018 |       10.84 ms |         80.7 |

These are viewpoint samples, not an average or a hardware guarantee. The saved
on/off screenshots have identical scene pixels after excluding the diagnostic
UI. This measured gain is modest because architectural surfaces retain global
ownership. Tightening measured cell/structural ownership is further asset work;
mesh simplification is not part of this change.

The matched upper-corridor check reduced 838 → 756 draws and 209,442 → 207,858
triangles, again with identical scene pixels outside the diagnostic UI. Browser
checks also crossed the galley doorway in both directions with collision active.

### Tightened structural ownership, 28 October 2026

Bart's `handoffs/v86-visibility-tight/` keeps the same pinned V86 geometry and
replaces the broad circulation overlap with 34 cells / 147 portals. The importer
and engine need no additional special cases. Explicitly assigned owners increase
from 115 to 839; global owners decrease from 1,282 to 558. Adjacent cells share
boundary structures; 15 broad merged pieces remain candidates for source splits.
The original map is retained in commit `7b5a472` and Bart's original handoff.

Matched browser samples at 2452×1846 (same new batches, culling toggled):

| Pose           | Culling off draws | Culling on draws | Off triangles | On triangles |
| -------------- | ----------------: | ---------------: | ------------: | -----------: |
| Lower corridor |               868 |              516 |       197,770 |      192,526 |
| Upper corridor |               846 |              494 |       209,442 |      204,554 |

This removes roughly 41% of draw submissions in these two views. The previous
pilot submitted 772 / 756 draws respectively. Lower-corridor CPU submission was
12.19 ms off versus 8.94 ms on in this run; timings vary and are not GPU timings
or a whole-ship FPS guarantee. Finer ownership increases the prepared mesh count
from 769 to 792, so the disabled baseline differs slightly from the pilot.

Both fixed corridor screenshots were pixel-identical with culling on/off after
excluding UI. A browser walk also crossed the galley door, corridor segment joins,
upper crosspass and reactor lane into engineering. Galley and reactor-window
comparisons retained their surfaces (small 2–4/255 raster differences after
walking); cockpit sit/stand and error-log checks accompany the asset tests.
The consumer test independently picks nearest geometry at every authored
route/spawn pose in four yaw directions and three pitches, and requires that
surface to survive cell/bounds culling. Physics-route samples must stay inside
coverage instead of invoking the conservative fallback. These are sampled
acceptance checks, not exhaustive proof for every possible viewpoint. Local
window/canopy envelopes and broad global slabs remain deliberately conservative.

## GPU pass measurements at approximately 4K

The aboard `?profile` overlay now reports asynchronous GPU query timings for the
emission pass, lit scene, bloom extraction, each blur direction and final
composite. Unsupported timers remain explicitly unavailable; queries never wait
for GPU completion. Profiling is opt-in and queries are disposed with the view.

Settled lower-corridor samples at 3850×2166, with 562 draws / 200,902 triangles:

| Pass                              |       Before |   After |
| --------------------------------- | -----------: | ------: |
| Lit scene                         | 5.03–5.36 ms | 4.73 ms |
| Emission                          | 0.63–0.84 ms | 0.64 ms |
| Bloom extraction                  |      0.04 ms | 0.05 ms |
| Each of four blur passes          | 0.02–0.03 ms | 0.02 ms |
| Composite, contact shading and AA | 0.53–0.54 ms | 0.53 ms |

Point shadows now skip nine depth taps when the light contributes zero because
of its cone, range or shaded normal. Receiver derivatives still execute before
this per-fragment branch. Full-resolution ship rendering, shadow filtering and
post-processing quality are unchanged; matched scene screenshots were
pixel-identical. Startup compilation/upload samples were excluded. These are
local samples, not a frame-rate guarantee: CPU submission remained about 9 ms,
so the remaining frame cost cannot be attributed entirely to GPU work.

An emission-depth reuse experiment reduced lit-pass cost further but changed
coplanar surface ordering. It was rejected and is not part of the implementation.

## CPU preparation and transform reuse

The optional `profileCpu(stage, milliseconds)` renderer callback separates
`prepare` (traversal, visibility, draw construction and sorting), `validate`,
`shadows`, `setup`, and `submit`. These are wall-clock CPU measurements, not GPU
queries. FARWAKE aggregates the emission and lit pass stages per frame and shows
a rolling 64-frame average under `?profile`. Initialization and concurrent build
or test activity must settle before comparing results.

The largest measured corridor cost was preparation, about 5.0 ms of an 8.5 ms
render call at 2452×1846. Unchanged nodes now reuse local and world matrices.
The cache compares all nine TRS components, so replacement transforms and edits
through mutable vector aliases remain observable. Imported affine matrix
assignment, ancestor edits, detach and reparenting invalidate by dependency;
there is no caller-driven update phase. Returned cached matrices are immutable.
Moving nodes still recompute; fixed-size matrix multiplication also avoids the
old per-element array-construction callbacks while retaining arithmetic order.

The same corridor still submits 516 draws and 192,526 triangles, and matched
scene screenshots are pixel-identical. After the test workload stopped, the final lower-corridor sample measured
2.06 ms preparation and 5.73 ms total CPU submission (baseline 8.48 ms). This is an engine computation reduction; geometry, visibility maps,
resolution, materials, lights and shadow settings are unchanged.
