# Local 3D walking and collision

Open [the walking collision lab](../demos/3d-walking.html). This is reusable Rocket code, independent of Farwake and its ship simulation. No visible player mesh or external physics dependency is required.

## Engine boundary

The optional `rocket-engine-v2/physics/3d` entry exports `CollisionWorld3D`, `KinematicCharacter3D` and their contracts. The world owns explicit static triangle snapshots, a median-split BVH and translating kinematic box platforms. The former static-only world is now named `CollisionWorld3D`; repository consumers use the new contract directly. The character owns its feet position and vertical velocity, including platform-carried displacement. The host queues platform targets, calls `world.step(dt)` once, then calls `character.step(dt, input)` once for every registered character on that same Rocket fixed interval; rendering only samples committed/interpolated positions. There is no second clock. Units are metres, seconds and radians, with +Y up and +Z forward.

`world.addMesh(id, node)` registers all meshes in an explicitly chosen subtree, including hidden nodes and all composed parent transforms. Convex planar mesh faces are triangulated. Degenerate/nonfinite collision geometry rejects before registration. Visibility, camera culling, render batching and materials never decide solidity. Registration returns an idempotent removal handle. Static transforms are baked: remove/re-register after a geometry/transform change. Do not register an animated door and expect its collider to animate automatically.

Sweeps translate an upright capsule against exact triangle surfaces, using conservative advancement of closest segment/triangle pairs. Broad-phase bounds cover the full displacement; a large step cannot skip a thin wall by checking only the destination. Query budgets are bounded; exhaustion conservatively stops at the last safe fraction. This is local mesh/kinematic collision, not a general dynamic rigid-body solver.

## Character contract

`new KinematicCharacter3D(world, feet, profile)` validates a spawn against the actual capsule and establishes a small floor skin gap. Invalid overlap or inadequate floor/ceiling clearance rejects before changing the pose. Spawns must be authored in valid free space; this is not a closed-volume inside/outside classifier or a rescue solver for arbitrary deeply embedded spawns.

`step(dt, input)` accepts positive fixed intervals up to 1/30 s, normalized forward/right axes (-1..1), yaw in radians, sprint and a one-step jump request. The default demo steps at 60 Hz. Look pitch is deliberately absent from movement. Diagonals are normalized. Jump requests only work on supported ground; the host buffers a press until one fixed step and clears it on cancellation.

Defaults: 0.30 m radius, 1.80 m height, 3 m/s walk, 6 m/s sprint, 9.81 m/s² gravity, 4.5 m/s jump impulse, 0.28 m step height, 0.32 m ground snap, 45° slope limit and 2 mm skin. All are explicit profile fields. Rounded tread-edge support uses a small forward tread probe; a steep ramp is not accepted as a stair. Ceilings must leave clearance for the entire capsule, including the step-up sweep. Wall response slides along contact planes; unresolved movement is retained rather than passed through geometry.

Telemetry is immutable: feet, vertical speed, grounded state, supporting collider ID, step-up flag and carried displacement for the current tick. `sample(alpha)` interpolates the last two committed positions. `teleport()` validates its destination and resets interpolation/vertical motion together. Disposing a world invalidates subsequent queries, and disposing a character invalidates its methods. Hosts own both resources through the existing scene lifetime.

## Moving platforms and elevators

`world.addPlatform(id, size, position)` creates a world-owned, world-axis-aligned box collider and returns a `KinematicPlatform3D` handle. The handle exposes immutable telemetry, `moveTo(position)`, `sample(alpha)` and idempotent disposal. Size and orientation are fixed; this slice supports translation in all three axes. Visual mesh transforms never move collision geometry. Initial geometry/character overlaps and invalid targets reject explicitly.

The fixed contract is:

```ts
platform.moveTo(nextPosition); // Application-owned path or lift controls.
world.step(dt); // Commit constrained platform motion and carry.
character.step(dt, intent); // Locomotion, gravity and grounded state.
// Render platform.sample(alpha) and character.sample(alpha).
```

The world requires every live character to finish the preceding tick before another world step. A character rejects duplicate steps or a mismatched interval. Queueing a target creates no independent clock. Static BVH data is retained while the small moving-collider set is tested separately; translation does not rebuild the room.

Support is queried from actual foot contact before motion. Every rider receives the platform's committed displacement, then performs its own movement. Downward travel can exceed the ground-snap distance without losing contact. Jumping, walking off or removing the supporting platform releases carry. Jumping does not inherit horizontal platform momentum in this first kinematic model.

Platform boxes use continuous separating-axis sweeps against static triangles and other platform boxes. Rider/push movement is swept against surrounding geometry while excluding the carrier itself. If a rider reaches a ceiling, wall or another obstacle, the platform stops at safe clearance instead of crushing them. Side/underside contact can push non-riders, subject to the same clearance rule. All riders share the constrained displacement; one obstructed passenger stops the platform for everyone. `blockedBy` identifies the blocking collider. Multiple requested platform movements resolve in registration order, not through a general rigid-body contact solver.

Both platform and character retain previous/current poses for the same fixed interval. A riding camera follows those samples without the stair-only upward easing. Pausing the demo freezes world and character together. The separate Stop platforms control holds their current positions while walking remains active. Demo routes advance from committed positions at bounded speeds, so clearing an obstruction never causes timer catch-up teleportation.

The lab adds a lift between the 0.25 m low stop and 3 m balcony, and a horizontal shuttle near the entrance. Ride lift / Ride shuttle are test-location buttons; low platforms can also be boarded on foot. The lift leaves a 10 cm landing gap to the balcony, with no camera parenting or invisible floor. Capsule clearance is used for all stops; rotation, joints and pushing simulated rigid bodies are outside this slice.

## Camera and demo

The camera follows sampled feet at 1.62 m eye height. Upward steps are visually eased, with no upward camera overshoot above the current eye target. Mouse/arrow look is separate from collision; head bob is omitted. Input uses the existing first-person action preset, capture, focus and cancellation behavior. Uncheck Mouse capture for keyboard-only testing. Pause freezes movement; rebuilding disposes the previous scene/world/input/surface resources. WebGL context resources use the existing restoration owner.

The procedural course provides an elevator and horizontal shuttle alongside real 25 cm stair treads, a 3 m balcony and walkable space underneath it, a shallow triangle ramp, a doorway, a low ceiling, thin corner walls and an intentionally open balcony edge. Location buttons choose validated starts. The demo alone resets a character if it falls below -12 m; there is no engine-owned imaginary floor or automatic respawn policy.

## Bart's geometry

Provide a metre-scale, Y-up interior with named collision proxy subtrees or explicitly selected structural meshes, spawn feet positions and clearances. Existing GLB node names and custom `extras` survive import. Decorative cables, lights, labels and bevels need not become obstacles. Keep collision proxies and artwork aligned, register their intended subtree once, and retain the imported hierarchy so parent transforms are included.

A local collision world can represent an interior independently of its exterior/world placement. Register a detached/local interior hierarchy so a moving carrier transform is not baked into static colliders; a host may later compose the carrier with the resulting local camera pose for rendering. Platform translation is implemented below. Platform rotation, ship acceleration/gravity, arbitrary animated-door meshes, streamed collider readiness and large-world coordinate rebasing require separate contracts. Crouching, variable body orientation and rigid-body pushing are also outside this slice.

## Validation

The project gate includes the walking tests. They cover resting ground, normalized/yaw-relative movement, immutable interpolation, sprint/thin-wall sweeps, wall sliding, narrow gaps, stair ascent/descent and head clearance, tall riser and steep-slope rejection, ramps, jump/ceiling/landing, falling, stacked floors, the actual procedural course, hidden/transformed collider snapshots, BVH narrowing, removal/disposal and invalid boundaries. Identical fixed simulation is checked across 30/60/144 Hz presentation schedules. Browser checks establish local interaction and appearance, not cross-device acceptance or readiness for an unmeasured imported interior.

Local validation on 26 October 2026: `npm run check` passed **985 tests and the coverage gate**. The new collision modules have 100% line/function coverage and over 90% branch coverage. Browser keyboard testing climbed the full staircase to y=3.00 m, fell from the balcony and landed at y=0.00 m, walked under that deck, reached the ramp landing at y=2.00 m, stopped at the outer wall at x=11.57 m, and retained position while paused. Rebuilding returned to a single fresh viewport/entrance state without console warnings or errors.

The moving-platform tests additionally cover repeatable upward/downward rides, ground-snap-independent descent, boarding, jump/walk-off detachment, multiple passengers, rider ceiling and wall clearance, side/underside pushing, high-speed thin-wall/platform blocking, support removal, handle retirement, fixed-phase validation, stopped routes, balcony disembarkation and matching interpolation across 30/60/144 Hz presentations.

Moving-platform validation on 27 October 2026: the project gate passes **999 tests and coverage**, including 14 new platform tests. Final browser checks rode the lift while grounded, reached the 3 m stop, walked onto the fixed balcony, rode the shuttle from x=7.72 m to x=5.21 m at a constant 0.25 m foot height, and verified that Pause retained both platform poses. The browser check also exercised platform hold/restart controls. The initial static test course remains covered by the original movement tests.
