# V46 interior detail and reactor glazing

Frozen final Bart snapshots, verified before copying:

- Source `decks-layout.glb`: `bfb1577aea18a8aa2b7bc72552f00b4580548fe727ebca8e16b3b20c975f69ec`.
- Walking `ship-walking.glb`: `9ea8138e0017c35a53a680d22fd0af09b0b5632cb19f6cbbe9c976881feb65bd`.

627 mesh owners: 393 static / 234 visual, 394 imported static primitives,
5,726 collision triangles and 102,082 asset vertices. 55 embedded material images
retain the explicit 64-image decode budget. All 28 light definitions/transforms
match V45. This is a file snapshot, not an artwork Git commit claim.

Includes corrected window placement/frames, physical stair-side rails, six briefing
chairs and matching production cabinets, plus a reactor casing with two transparent
viewing panes. Each pane is explicitly static collision and non-shadow-casting,
with uniform 0.16 BLEND opacity. See the accompanying handoff and detail report.

The seat sidecar is an integration derivative: only model source references and
hashes change from the frozen V43 contract. Anchor positions, forward/up vectors,
interaction settings and camera path stay exact. Independent tests repeat the seat
cycle and standing support against V46 and its 594 non-review camera primitives;
V43/V45 comparisons stay available. Tests also repeat the entire walking itinerary,
compare all 28 lights, and verify isolated glass/rail collision and glass opacity.
No seat, flight, elevator or simulation behavior changes are part of this update.

Full `npm run check` passed 1,048 tests and coverage, exit 0. Browser V46 loads
with original embedded images, completes live sit/stand and seated look, and
allows walking on the upper engineering floor. No captured browser errors. The
final review view is the lower corridor. Visual placement remains subject to
Julien's review; this gate verifies the stated imported contracts and routes.

V46 mood calibration (Rocket presentation only): lower/upper corridor spot
intensities are multiplied by 0.30; Galley, Engineering and Cargo sources by 1.60.
Other sources, visible emissive materials, ambient/indirect fill and exposure keep
their prior settings. The authored GLBs remain byte-identical and older versions
retain their original calibration. Additional room fixtures remain artwork work.
