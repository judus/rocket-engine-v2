# Prepared render frames

`WebGLMeshRenderer3D.prepareFrame(root, camera, width, height, options)` resolves
scene traversal, camera visibility, immutable mesh bindings, local lights and
transparency ordering once. Its returned `PreparedMeshFrame.render(pass)` draws
that prepared scene to a target with pass-specific lighting/display options.
The ordinary `render()` method uses the same implementation for a single pass.

```ts
const prepared = renderer.prepareFrame(root, camera, width, height, frame);
prepared.render({
  target: emission,
  clearColor: [0, 0, 0],
  lights: [],
  useNodeLights: false,
  pointShadowsEnabled: false,
  environment: { map, intensity: 0 },
});
prepared.render({ target: scene });
```

Preparation owns camera/visibility/order, background and shadow sources. A pass
can change its render target, global light set, whether to use the prepared local
lights, lighting/display controls and environment intensity. Targets must match
the prepared viewport and depth requirements. Pass overrides do not mutate the
prepared defaults or the next pass.

Render all passes synchronously before mutating scene, light or texture data.
Preparing another frame invalidates earlier handles, even if preparation fails.
Disposing the renderer also invalidates them. No GPU resources are owned by the
handle; the renderer retains its existing cache/disposal lifecycle. Recreate the
renderer after context restoration, as before.

Shadow sources at preparation must include all shadows needed by the passes.
Off-camera and portal-hidden casters are retained when a shadow rebuild needs
them. Point-shadow caching/revisions are unchanged. This API does not remove a
render pass, reduce lighting quality, merge simulation clocks or replace texture
resource ownership.

## Farwake integration and measurements (2026-10-30)

`ShipGlow` uses one prepared frame for its lightless emission/depth pass and lit
scene pass. Both Farwake walking and the walking demo use this adapter. The game
still owns bloom strength, contact shading settings and ship lighting presets.

Local browser comparison at the Profile: cockpit side preset, eye
(0.636, 3.432, 1.013), yaw -2.240, pitch 0, viewport 2290 x 1846:

| Counter              | Before  | Prepared frame |
| -------------------- | ------- | -------------- |
| CPU preparation      | 2.29 ms | 1.22 ms        |
| Total CPU submission | 7.71 ms | 6.77 ms        |
| Draws                | 500     | 500            |
| Triangles            | 619010  | 619010         |
| Visible cells        | 12/34   | 12/34          |

These are captured rolling profiler samples, not a hardware-independent FPS
promise. GPU work is intentionally unchanged; FPS also includes physics,
visibility, browser scheduling and other work outside renderer submission.

Before/after screenshots were 1902 x 1534. The common scene rectangle excluding
UI overlays (x 0..1902, y 150..1434) was pixel-identical in all RGB channels.
Temporary evidence: `/tmp/rocket-prepared-before.png` and
`/tmp/rocket-prepared-after.png`.

Tests cover one visibility/light resolution per preparation, independent pass
lights, stale/disposed handles, target mismatch rejection, equivalent opaque and
transparent GPU draw state, and hidden shadow casters across a multipass rebuild.
The existing selective glow, contact shading, AA and shadow tests remain active.

Texture residency remains a separate follow-up: this change does not fix
visibility-driven texture eviction/upload behavior or promise to remove all
first-use stalls.
