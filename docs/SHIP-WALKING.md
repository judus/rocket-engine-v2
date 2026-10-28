# Imported ship walking proof

Open [the ship walkthrough](../demos/ship-walking.html). This is Bart and Julien's
textured/lit two-deck blockout running inside Rocket's existing walking controller. It is a
static interior test, separate from Farwake gameplay and the procedural
[collision lab](../demos/3d-walking.html).

Choose **V86 · clean export & white accents** (default), **V85 · assembled ship & V105 cockpit**, **V49 · wider doors & reactor windows**, **V48 · floor regions & seam repairs**, **V47 · balanced room lamps**, **V46 · interior detail & reactor glass**, **V45 · interior fit & materials**, **V43 · structural repairs**, **V42 · broader lights & indirect fill**, **V41 · clear ceiling & spots**, **V40 · downward spotlights**, **V35 · materials & lights**, **V34 · enlarged** or
**V32 · original** in Layout to compare the ships. A layout change reloads the demo at its authored start; `?model=v32` and
`?model=v34` / `?model=v35` / `?model=v40` / `?model=v41` / `?model=v42` provide direct links. Unknown versions reject explicitly.

V85 preserves the complete assembled artwork, adds a reviewed collision manifest and uses the authored PilotEye with newly measured approach/stand anchors. The [V85 receipt and limitations](../examples/walking/assets/ship-v85/README.md) describe runtime texture reduction, mesh cleanup and the retained source defect.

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

The original [v32 receipt](../examples/walking/assets/ship-v32/README.md) pins Bart's
`df2e50b` artwork delivery by SHA256. For that original comparison, browser loading and tests check the exact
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

The original v32 has 355 solid and 202 visual-only authored nodes, 357 solid material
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

## Enlarged comparison

The [v34 delivery receipt](../examples/walking/assets/ship-v34/README.md) pins the
new artifact by SHA256 `86211897a031dbb637210cc6d87e76dd520143279744e26103a317a6aca6ef01`.
It is Bart's authored horizontal 1.5x trial with exceptions for the fixed cockpit,
furniture/door sizes and unchanged heights, not a global runtime scale. Corridor
width is 1.725 m and stair width is 1.20 m. Source GLB, collision policies and route
metadata are imported unchanged; the same coordinate adapter is used for both
versions. V34 has 356 solid and 202 visual-only mesh owners. The browser checks the
selected delivery's hash before decoding, and the selector changes only which
frozen asset is loaded. Neither source artwork nor the capsule is resized by Rocket.

The complete deterministic walking itinerary passes for both versions, including
upper rooms, pilot descent/ascent and U-stair descent back to the lower deck.
The enlarged starts remain on the same physical deck heights; pilot-well coordinates
remain unchanged. This proves the bounded route, not the subjective scale feel or
all remaining room clearances.

V34 local acceptance on 27 October 2026: `npm run check` passed **1,016 tests and
coverage**. Browser checks switched v34 → v32 → v34 using Layout, entered the
wider cabin at (1.90, 0.00, -6.95), climbed to the U landing at (4.45, 1.18,
-14.00), turned and reached the upper exit at (1.15, 2.35, -12.65), then continued
through the new cockpit connection and descended to (0.00, 1.81, -0.75).
All observed stops remained grounded. The current default is the enlarged trial;
final proportions remain Julien's decision.

## Authored materials and lights

The [v35 receipt](../examples/walking/assets/ship-v35/README.md) pins SHA256
`4c6b94451e1c6bc4a3cb1d06b72545b7bc46cd803b2073fb8c2abff625a641f0`.
Collision and dimensions remain v34: 5,282 triangles, 356 solid owners. The 76 added
fixtures/guides are visual only. Explicit `lookdevOverlay` nodes and review figures
hide by default; the marker toggle never changes collision.

Browser loading decodes the actual 25 embedded PNGs in their requested sRGB/linear
spaces. V35 enables the existing texture, normal-map, material-map and material
response pipelines; older versions retain their original presentation. After the
coordinate adapter, `glbWorldLights` resolves all 26 point lights through that same
hierarchy. Source intensities remain intact. Host calibration uses intensity scale
0.004 and ambient fill 0.045. V35 now enables optional ACES tone mapping at exposure 1.

Static per-primitive light sets use cached world bounds/normals, reject out-of-range
and entirely back-facing candidates, rank potential contribution and retain up to
13 point lights plus fill. This respects the existing 14-light draw limit without
globally discarding lamps. Tests verify that every authored lamp contributes to
some primitive. This is approximate selection, not light occlusion or room cells.

V35 now enables [cached point-light shadows](POINT-SHADOWS.md) for all 26 lamps.
Static collision owners cast opaque shadows; visual-only fixtures and guides do
not. This is an explicit demo selection, not an engine requirement tying shadows
to collision. Off-camera walls remain in shadow captures. Shadows and Tone mapping
checkboxes allow comparison at the same pose. V32/v34 retain their presentation.

No environment-reflection pipeline is enabled: shiny surfaces show direct specular
highlights without reflected surroundings. There is no ambient occlusion or indirect
lighting. The authored lights are omnidirectional point sources about 17 cm below
their diffusers; excluded decorative housings do not shield their upward emission.
Consequently ceiling hotspots remain a fixture/source-design issue as well as a
rendering consideration. This is not final lighting acceptance or Blender parity.

Tests pin the asset and image/material/light contracts, unchanged collision,
transformed light positions and intensity preservation, range/back-facing
selection, draw budgets and cache behaviour. The full route also runs on v35.
CPU route/material-binding tests explicitly use neutral test texels; real PNG
decoding and visible material presentation are verified in the browser.

V35 integration acceptance on 27 October 2026: `npm run check` passed **1,018 tests
and coverage**. Browser loading decoded the real embedded PNGs and rendered the
lower corridor/cabin with panel detail, floor material, emissive guides and actual
warm/cool lights. The selector loaded v32, v34 and v35 independently. A cabin
walk reached (1.85, 0.00, -7.00) grounded. The automated full itinerary passed on
all three assets. Julien's initial browser feedback confirms walking and identifies
odd highlights/reflections and light leaks; those remain look-development and
renderer work, not final visual acceptance. No shadow/reflection improvement is
claimed by this integration.

Point-shadow validation on 27 October 2026: `npm run check` passed **1,023 tests
and coverage**. Browser comparison verified the real textured ship with both
switches. A real WebGL2 pixel probe placed a caster behind the camera between a
point light and a receiver: receiver RGB changed from 145 to 39 with shadows,
then returned to 145 after removing the caster and incrementing the revision.
The cached atlas built once, then rebuilt once after invalidation; GL error was 0.
Source GLB, collision, lamp positions and physical intensities remain unchanged.

## Downward spotlight comparison

[V40](../examples/walking/assets/ship-v40/README.md) preserves the accepted
geometry and uses 26 real downward spotlights with 45/65-degree inner/outer cone
half angles and 5 m ranges. The source/hash is pinned independently of older
versions. Host light selection conservatively intersects each spot cone with a
primitive's bounding sphere before distance/contribution ranking. Broad primitives
that cross a cone remain eligible; the shader applies exact per-fragment cone
attenuation. Spots retain their authored kind and transformed emission direction.

V40 requires `extras.shadowCaster` as a boolean on every authored mesh owner.
The consumer validates the complete set before mutating flags; generated material
primitives inherit only their direct owner's policy. Authored descendants never
inherit another authored owner's policy. Collision is independent. Lamp housings
can therefore occlude light while remaining non-colliding. Older frozen assets
retain their explicitly selected presentation and do not use metadata fallbacks.

The shared positional shadow atlas now accepts spots as well as point lamps.
Six depth faces per lamp are retained; cone attenuation remains a lighting concern.
This is correct occlusion with a static cache, not a cone-map performance
optimization. Source/caster changes invalidate the capture; camera motion does not.

Validation: **1,026 tests and coverage** passed, including the full v40 grounded
walking itinerary and explicit-owner boundary/failure cases. A real GPU probe
verified spotlight wall occlusion (RGB 92 → 0), restoration after removing the
caster (92), and darkness when pointing the cone away (0), with GL error 0.
Browser checking found an asset obstruction in v40's lower corridor: an exterior
shell panel is below the fixtures and occludes their light. The upper corridor
shows visible fixtures and downward illumination. Exact lower-deck ray evidence
was sent to Bart for correction; the engine does not disable real occlusion to
hide this defect. These observations are not final ship-lighting acceptance.

## Corrected ceiling clearance

[V41](../examples/walking/assets/ship-v41/README.md) is the default spotlight
comparison. Its walking GLB SHA256 is
`dba13724aade6eab1e93d6aa5fa97573b6f30578fb67a7056e87b5f30fd398f5`.
Bart corrected the v40 obstruction by raising six non-colliding exterior shell
owners' lower band 270 mm into the existing interdeck structure. The lower
fixtures and spot sources now open into the room. No lamp was converted back to
a point, no real obstruction was hidden by disabling shadows, and the accepted
walking collision/layout remains unchanged. V40 stays frozen for comparison.

The full gate passed **1,028 tests and coverage**. New regressions compare exact
world collision triangles, light definitions and caster flags against v40, and
trace a 200 mm ray below each of the 26 emitters against all actual shadow-casting
geometry. V40 reproduces 14 blocked emitters; v41 has zero. The full walking route
passes for both spotlight versions. Browser checks show lower-deck visible strips
and downward illumination with shadows on; cabin 04 entry reached
(1.80, 0.00, -7.04) grounded. Upper-deck v40 movement reached
(0.00, 2.35, -9.55), with pause retaining that position and resume restoring input.

V41 implements direct-light shadows and cone falloff; its presentation retains no
indirect fill or reflected surroundings. The v42 refinement below adds a bounded
approximation of indirect illumination. This is a local renderer/integration proof,
not acceptance of every room's art or all existing hull/layout defects.

## Broader fixtures and readable shadows

[V42](../examples/walking/assets/ship-v42/README.md) is the new default. Its frozen
walking SHA256 is
`7359c93c8778bd35585be029177c76f38c087dcb21d116d2704a3bd4bddd45f0`.
Eight fore/aft corridor fixture pairs turn 90 degrees so their long axes follow the
passage; two upper fixtures remain aligned with their lateral corridor legs.
Room fixtures remain unchanged. The first lower pair shortens to 0.74/0.66 m
(housing/diffuser) to clear the sloped nose skin, preserving centre/source.
True spot half-angle cones widen to 70/85 degrees,
preserving peak candela, source positions and downward direction. Wider cones
increase integrated direct output, explicitly without a constant-flux claim.

V42 also enables a small cached [interior indirect-fill approximation](SHIP-INDIRECT-LIGHT.md)
through the existing prefiltered environment pipeline. Its dim diffuse/rough
specular response makes shadowed paint, ceiling seams and metals readable while
direct lights retain contrast. Indirect fill toggles the same map between intensity
0.25 and zero; Shadows and Tone mapping stay independent. No per-frame scene
capture or light-transport simulation is added. Map data totals 3,448 bytes.
V41 and older versions retain their previous presentation. Per-version lighting
policy is explicit rather than inferred from missing metadata.

The full gate passed **1,031 tests and coverage**. Regression checks compare
all unchanged world geometry, all 16 rotated fixture members and preserved centres,
light fields except intended cones, clear emitter space, and the complete v42
walking route. A real GPU probe kept metal dark without fill, recovered faint
RGB (15,13,12) with fill, and returned to bright direct response (203,203,203) only
after removing the blocker. Turning the cone away retained only the faint fill.
Three textures /3,448 bytes remained stable across toggles; GL error 0.

Browser checking compared identical v42 camera poses with fill on/off, verified
longitudinal strips and higher wall coverage, and walked to (-0.10,0.00,-6.66)
grounded while looking independently. This remains a first readability pass:
room-specific indirect transport, actual reflected surroundings and later glow/
bloom work are separate refinements.

## Lamp and guide glow

V42 now also offers [selective bloom](SHIP-GLOW.md), controlled by Glow. Its
lightless extraction image retains emissive lamps/panels/guides and normal depth
occlusion while excluding direct/indirect illumination of walls. The existing
compositor spreads only that source into soft coloured halos over the sharp scene.
Smooth edges adds edge-adaptive anti-aliasing; Contact shading adds subtle local
shading at visible joins. Profile shows CPU submission and asynchronous GPU timing.
All three effects off bypass the extra scene/post passes; smoothing alone skips
the emission scene and bloom blur. Indirect fill, shadows and tone mapping remain
independently switchable. No source artwork or light definitions
are changed by this presentation effect.

The complete gate passed **1,037 tests and coverage**. GPU probes verified edge
smoothing, contact darkening and preserved emission. A bloom probe proved bright
non-emissive surfaces and neighbouring black remain unchanged, a cyan emitter
produces a halo, and fully occluded emission produces none (GL error 0). Browser
on/off comparison and host rebuilding exercised the integrated pipeline. Render
counters include normal and emission geometry plus post passes; this is added
rendering work, not a free effect or traced light transport.

## V43 structure and pilot seat

V43 preserves the 26 V42 sources and presentation, adds two shaft lights, and
repairs the cockpit, lift/stair openings, galley and engine geometry. The frozen
handoff and explicit changed/added/removed owner manifest are bundled alongside
the model. Counts are 645 owners, 363 static / 282 visual, 5,350 collision
triangles and 92,427 asset vertices. Independent tests compare all unlisted owner
world geometry, preserve original lamp definitions and run the complete route
plus an upper-shaft fall onto the lower lift platform. Older versions are retained.

The [pilot seat proof](SHIP-SEAT.md) uses a separately authored, hash-bound anchor
sidecar for live entering/leaving and independent seated look. Use E near the seat
or the interaction button. Flight and moving-ship integration follow separately.

## V45 interior fit

[V45 delivery](../examples/walking/assets/ship-v45/README.md) is now the default,
with V43 and earlier comparisons preserved. Custom materials, larger windows and
furniture/guide fits use the same 28-source lighting and post-processing. Its
55 embedded images use an explicit 64-image decode budget; byte and pixel budgets
remain enforced. Sitting/standing uses the unchanged authored poses and path,
with a source-pin-only anchor migration independently tested on the new geometry.

## V46 interior detail

[V46 delivery](../examples/walking/assets/ship-v46/README.md) adds the corrected
windows, stair rails, briefing chairs, production cabinets and glazed reactor.
The full walking route and pilot seat cycles are independently tested. Reactor
panes block the walking capsule while retaining their 0.16 opacity and explicit
non-casting shadow policy. Lights and authored seat poses remain unchanged;
source pins move together to V46. All older comparisons stay selectable.

## V47 paired room lamps

[V47](../examples/walking/assets/ship-v47/README.md) adds balanced pairs in Galley,
Engineering and Cargo, for 31 sources. Each of the six room lamps receives the
160% runtime boost; corridor lamps retain the 30% mood calibration. The source
assets remain exact. Old comparisons, shared collision/clock and seat behavior
are preserved; the seat sidecar explicitly binds the unchanged poses to V47.

## V48 floor regions and seam repairs

[V48](../examples/walking/assets/ship-v48/README.md) is the default. All four lower
floor material primitives are retained under their single static owner. The
redundant reactor-side corridor lamp and buried coplanar stair tread are removed;
recessed reactor-base/casing geometry fixes the source seams. All six boosted room
lamps, corridor dimming, selective ceiling fill and seat behavior remain in place.
The importer, material regions, full walking route and seat cycle are checked on
this version. Older versions remain selectable.
