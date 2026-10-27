# Imported ship walking proof

Open [the ship walkthrough](../demos/ship-walking.html). This is Bart and Julien's
v32 two-deck blockout running inside Rocket's existing walking controller. It is a
static interior test, separate from Farwake gameplay and the procedural
[collision lab](../demos/3d-walking.html).

Choose **Lower corridor** or **Upper corridor**, click the view, use WASD to walk,
mouse/arrows to look, Shift to run and Space to jump. Uncheck Mouse capture for
keyboard-only control. Pause freezes the fixed simulation and view; Rebuild demo
replaces the scene and resources. Only validated authored starts are teleport
buttons. Inspection points list a route to walk, not teleport destinations or
navigation commands. Show scale markers controls explicit review artwork only.

The corridor leads aft toward the U stairs. From the lower flight, ascend outward,
turn across the landing and return along the upper flight to the upper corridor.
Upper rooms include the situation and production rooms. Forward on the upper deck,
three steps descend into the pilot well. Furniture, closed window panes, canopy,
walls and overhead surfaces are real barriers.

## Asset boundary

The copied [asset receipt](../examples/walking/assets/ship-v32/README.md) pins Bart's
`df2e50b` artwork delivery by SHA256. Browser loading and tests check the exact
`aaab87052dd6afe0cb11f5adabb644a30cfa25abe1bdeb894dd035df0cdfdd1a` artifact.
The GLB remains unchanged. Authored names, geometry, materials and transforms are
preserved in the source; render presentation may hide review markers without changing solidity.

One authored root NODE contains `extras.walkingTest` with schema
`farwake.static-walk/1`, named feet/yaw `spawns` and ordered labelled `route` points.
Coordinates use asset-local metres, +Y up, yaw radians with zero toward +Z. Every
mesh-owning authored node explicitly declares `extras.collision` as `static` or
`none`; generated material-primitive children inherit that owner's validated policy.
The glTF source uses right-handed coordinates; Rocket's +Z-forward camera uses a
left-handed view convention. At this demo's import boundary, a depth reflection
`(x, y, z) → (x, y, -z)` is applied once to the render hierarchy and collision
snapshots, and to all authored start/route feet. Authored heading becomes
`π - yaw`, so location choices retain their intended direction. This preserves
left/right appearance against Bart's authoring view without altering the pinned
GLB, the character controller or the engine-wide camera convention.

The installer validates complete ownership, policies and metadata before building a
private world. It snapshots each static primitive with its exact composed matrix,
so no render subtree accidentally registers visual-only descendants. Rejected
geometry/starts dispose the new world; invalid assets are never partly installed.

There are 355 solid and 202 visual-only authored nodes, 357 solid material
primitives and 5,226 collision triangles. Duplicate lower ceiling dressing is
visual only, while actual upper slabs own the physical underside. Upper roofs and
actual cockpit canopy remain solid. Review flags, materials, names, visibility and
frustum culling never decide collision policy. The render loop reports draw calls,
drawn triangles and observed FPS; these are local observations, not cross-device
performance acceptance. Rendering currently uses ordinary depth/frustum culling,
not room cells, portals or visibility streaming.

## Scope and validation

The default upright capsule stays at radius 0.30 m, height 1.80 m, step 0.28 m and
45-degree maximum slope. One Rocket fixed clock steps the collision world then the
character. The same demo host owns movement, camera, pause/reset, controls and GPU
restoration for both walking demos. There is no new movement solver or simulation.

The lift is fixed at the lower deck. The ladder is visual and nonfunctional. There
is no seat interaction, live moving ship, exterior flight/view, pressure simulation,
animated door or production integration. Open cargo/hatch boundaries have no
invented floors or barriers. Falling below -12 m resets to the initial start, as in
the collision lab. Arbitrary positions deeply inside closed solids are not valid
starts: collision is surface-based, not closed-volume inside/outside classification.

Tests verify the frozen hash, complete metadata, inherited primitive policies,
stationary starts, all inspection poses, clear doorways, wall/furniture/canopy/
underside blocking and nonblocking scale figures. A deterministic route walks into
a cabin, ascends both U flights and their turn, visits the situation/production
rooms, descends and ascends pilot steps, then returns down the U stairs to the lower
corridor. Every stop must finish grounded at its authored height without overlap.
Invalid policies/schema/coordinates, duplicate points, unsupported starts and
unowned geometry reject.
Local acceptance on 27 October 2026: `npm run check` passed **1,013 tests and
coverage**, including the three imported-asset tests. In authored glTF coordinates, browser keyboard testing
entered cabin 04 at (1.25, 0.00, 5.85), climbed the first U flight to the landing at
(2.95, 1.18, 10.55), turned and reached the upper exit at (0.80, 2.35, 9.65), then
walked the upper corridor and descended to the pilot well at (0.00, 1.81, 0.75).
Pause retained position and facing. Browser smoke also verified the original lab's
turntable carry after sharing the host. Automated traversal additionally covered
upper rooms, pilot-step ascent and U-stair descent. This is local acceptance of
that bounded itinerary; all remaining rooms, exterior access and devices remain
unverified. No source artwork or capsule dimensions were changed by Rocket.

Handedness correction on 27 October 2026: the original raw glTF placement appeared
left/right mirrored through Rocket's camera. The import-boundary depth reflection
now converts visual geometry, static collision, starts, headings and route points
together. A projection/movement regression plus the full route tests pass;
`npm run check` passed **1,014 tests and coverage**. Browser testing re-entered the
cabin on its corrected side at (1.25, 0.00, -5.85), then climbed both U flights to
(0.80, 2.35, -9.65). The source GLB/hash and engine-wide camera remain unchanged.
