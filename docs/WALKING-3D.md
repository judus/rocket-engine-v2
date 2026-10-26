# Local 3D walking and collision

Open [the walking collision lab](../demos/3d-walking.html). This is reusable Rocket code, independent of Farwake and its ship simulation. No visible player mesh or external physics dependency is required.

## Engine boundary

The optional `rocket-engine-v2/physics/3d` entry exports `StaticCollisionWorld3D`, `KinematicCharacter3D` and their contracts. The world owns explicit static triangle snapshots and a median-split BVH. The character owns its feet position and vertical velocity. The host calls `step()` once per existing Rocket fixed step; rendering only samples committed/interpolated positions. There is no second clock. Units are metres, seconds and radians, with +Y up and +Z forward.

`world.addMesh(id, node)` registers all meshes in an explicitly chosen subtree, including hidden nodes and all composed parent transforms. Convex planar mesh faces are triangulated. Degenerate/nonfinite collision geometry rejects before registration. Visibility, camera culling, render batching and materials never decide solidity. Registration returns an idempotent removal handle. Static transforms are baked: remove/re-register after a geometry/transform change. Do not register an animated door and expect its collider to animate automatically.

Sweeps translate an upright capsule against exact triangle surfaces, using conservative advancement of closest segment/triangle pairs. Broad-phase bounds cover the full displacement; a large step cannot skip a thin wall by checking only the destination. Query budgets are bounded; exhaustion conservatively stops at the last safe fraction. This is local static-surface collision, not a general dynamic rigid-body solver.

## Character contract

`new KinematicCharacter3D(world, feet, profile)` validates a spawn against the actual capsule and establishes a small floor skin gap. Invalid overlap or inadequate floor/ceiling clearance rejects before changing the pose. Spawns must be authored in valid free space; this is not a closed-volume inside/outside classifier or a rescue solver for arbitrary deeply embedded spawns.

`step(dt, input)` accepts positive fixed intervals up to 1/30 s, normalized forward/right axes (-1..1), yaw in radians, sprint and a one-step jump request. The default demo steps at 60 Hz. Look pitch is deliberately absent from movement. Diagonals are normalized. Jump requests only work on supported ground; the host buffers a press until one fixed step and clears it on cancellation.

Defaults: 0.30 m radius, 1.80 m height, 3 m/s walk, 6 m/s sprint, 9.81 m/s² gravity, 4.5 m/s jump impulse, 0.28 m step height, 0.32 m ground snap, 45° slope limit and 2 mm skin. All are explicit profile fields. Rounded tread-edge support uses a small forward tread probe; a steep ramp is not accepted as a stair. Ceilings must leave clearance for the entire capsule, including the step-up sweep. Wall response slides along contact planes; unresolved movement is retained rather than passed through geometry.

Telemetry is immutable: feet, vertical speed, grounded state, supporting collider ID and step-up flag. `sample(alpha)` interpolates the last two committed positions. `teleport()` validates its destination and resets interpolation/vertical motion together. Disposing a world invalidates subsequent queries, and disposing a character invalidates its methods. Hosts own both resources through the existing scene lifetime.

## Camera and demo

The camera follows sampled feet at 1.62 m eye height. Upward steps are visually eased, with no upward camera overshoot above the current eye target. Mouse/arrow look is separate from collision; head bob is omitted. Input uses the existing first-person action preset, capture, focus and cancellation behavior. Uncheck Mouse capture for keyboard-only testing. Pause freezes movement; rebuilding disposes the previous scene/world/input/surface resources. WebGL context resources use the existing restoration owner.

The procedural course provides real 25 cm stair treads, a 3 m balcony and walkable space underneath it, a shallow triangle ramp, a doorway, a low ceiling, thin corner walls and an intentionally open balcony edge. Location buttons choose validated starts. The demo alone resets a character if it falls below -12 m; there is no engine-owned imaginary floor or automatic respawn policy.

## Bart's geometry

Provide a metre-scale, Y-up interior with named collision proxy subtrees or explicitly selected structural meshes, spawn feet positions and clearances. Existing GLB node names and custom `extras` survive import. Decorative cables, lights, labels and bevels need not become obstacles. Keep collision proxies and artwork aligned, register their intended subtree once, and retain the imported hierarchy so parent transforms are included.

A local collision world can represent an interior independently of its exterior/world placement. Register a detached/local interior hierarchy so a moving carrier transform is not baked into static colliders; a host may later compose the carrier with the resulting local camera pose for rendering. Moving-platform dynamics, ship acceleration/gravity, animated doors, streamed collider readiness and large-world coordinate rebasing require separate contracts and are not implemented by this static demo. Crouching, variable body orientation and rigid-body pushing are also outside this slice.

## Validation

The project gate includes the walking tests. They cover resting ground, normalized/yaw-relative movement, immutable interpolation, sprint/thin-wall sweeps, wall sliding, narrow gaps, stair ascent/descent and head clearance, tall riser and steep-slope rejection, ramps, jump/ceiling/landing, falling, stacked floors, the actual procedural course, hidden/transformed collider snapshots, BVH narrowing, removal/disposal and invalid boundaries. Identical fixed simulation is checked across 30/60/144 Hz presentation schedules. Browser checks establish local interaction and appearance, not cross-device acceptance or readiness for an unmeasured imported interior.

Local validation on 26 October 2026: `npm run check` passed **985 tests and the coverage gate**. The new collision modules have 100% line/function coverage and over 90% branch coverage. Browser keyboard testing climbed the full staircase to y=3.00 m, fell from the balcony and landed at y=0.00 m, walked under that deck, reached the ramp landing at y=2.00 m, stopped at the outer wall at x=11.57 m, and retained position while paused. Rebuilding returned to a single fresh viewport/entrance state without console warnings or errors.
