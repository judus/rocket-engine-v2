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

Selective ceiling readability: authored `ceiling-finish` and `roof` owners now use
`Material3D.environmentIntensityScale = 3.125`, restoring an effective 0.25 IBL
response on those materials while the frame remains at 0.08. Other materials keep
their prior response. Material bindings are copied on the presentation instance;
geometry, textures and collision snapshots remain shared. This is an artistic
indirect-response calibration, not new light transport or an emissive ceiling.

The optional renderer multiplier is bounded to 0..16 and requires the environment
pipeline. It changes the existing per-draw IBL uniform, adding no shader branch,
map, simulation or render pass. Zero frame fill still gives zero contribution,
including the lightless glow extraction pass. A real WebGL2 probe retained a
comparison panel at RGB(3,2,2), lifted only the selected panel to (12,9,7), and
returned both to black when fill was off; GL error 0. Temporary probe removed.

Final ceiling-response gate: `npm run check` passed 1,052 tests and coverage,
exit 0. Tests cover independent material gains, zero/off fill, invalid/disabled
pipeline use, incompatible primitive rejection and batching separation. Browser
V47 shows the authored galley ceiling texture again with Indirect fill enabled;
the wall/floor mood and direct-source calibration are retained.
