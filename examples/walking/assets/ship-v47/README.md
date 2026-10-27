# V47 paired room lamps

Final frozen Bart delivery, verified before copying:

- Source `decks-layout.glb`: `27dc5ba964c34b9c0eedbdfea1837f28e2d1be5ceb8665b921b39be29e675b89`.
- Walking `ship-walking.glb`: `4eda65233b116c6d39cf1ff1bb66886931bfc1124932b0e223de644724a43561`.

633 mesh owners: 393 static / 240 visual, 394 static primitives and 5,726 collision
triangles. 102,226 asset vertices and 55 embedded images (explicit 64-image budget).
31 authored downward spots, including two lamps each for Galley, Engineering and
Cargo. Six new fixture owners retain explicit noncollision policies. Original room
fixtures are repositioned into pairs; unrelated V46 walking geometry remains exact.
See the handoff, receipt, classification and lamp plan/report. File snapshot only;
no artwork Git commit provenance is claimed.

Rocket retains corridor source intensity at 30%. BOTH original and `_light_2_`
sources in each of these three rooms use 160% of their authored per-lamp intensity.
Indirect fill is reduced from 0.25 to 0.08 for V47 to preserve deeper shadows.
Other direct sources, ambient fill, exposure and visible emissive materials retain
their settings. Calibration stays in the demo presentation: source GLBs are exact,
and V46/earlier comparisons remain available with their existing behavior.

The seat sidecar is an integration derivative: only source paths and hashes change
to V47. Authored poses, direction vectors, camera path and interaction settings are
unchanged. Seat tests repeat entry/exit against 603 non-review camera primitives,
full standing support and blocked-path guards. The complete walking itinerary is
repeated, all static owner world geometry is compared to V46, and both room lamp
sources and their matching emitter/backing ownership are checked independently.

Validation: full `npm run check` passed 1,051 tests and coverage, exit 0. Browser
V47 imported all 31 lights with original embedded images, showed the boosted
Galley lighting and completed live sitting/standing. The review view is the Galley;
its Indirect fill checkbox was left at the user's selected off state. Other
presentation options and the source assets are unchanged by the mood calibration.
