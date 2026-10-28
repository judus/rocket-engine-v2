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
