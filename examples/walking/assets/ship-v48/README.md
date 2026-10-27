# V48 floor regions and seam repairs

Final frozen Bart snapshots, verified before copying:

- Source `decks-layout.glb`: `26d41f8dead63aca6d17b278dc93a58209cb531831ba56e9c275331a1668f054`.
- Walking `ship-walking.glb`: `a43296c1882f6c98cdcbe86ec19267663b39aa34399d9950adce3b007e482207`.

630 mesh owners: 392 static / 238 visual, 396 static imported primitives,
5,882 collision triangles and 102,356 asset vertices. 52 embedded images retain
an explicit 64-image decode budget. File snapshots, not an artwork Git commit claim.

The lower floor stays one static owner with four imported material primitives:
corridor stud rubber, warm cabin synthetic, clinical seamless white, and service
composite. All four render and collide; no overlays or runtime material atlas fixes.
Tests query imported top triangles at corridor, clinical, cabin and service points,
check their material bindings/UVs, and repeat the full grounded walking itinerary.

Removed the redundant Upper_corridor_light_24.5 source and both matching fixture
meshes (30 remaining spots). Both Galley, Engineering and Cargo lamps remain.
Retained source definitions/transforms match V47. The buried coplanar stair tread
is removed; the slab remains underneath. Reactor base/casing source geometry is
separated from deck-cut planes. Tests verify removed node identities and recessed
reactor-base bounds. See the handoff, repair report and artist validation receipt.

Runtime mood remains: corridor lamps 30%; both lamps in each of the three boosted
rooms 160%; indirect fill 0.08 with tagged ceiling/roof material response restored
to an effective 0.25. Existing bloom, contact shading and smoothing remain. No
polygon offset, added simulation or lighting framework is introduced.

The seat sidecar is an integration derivative: only model references and hashes
move to V48. Authored poses, directions, path and interaction settings are unchanged.
Seat tests repeat entry/exit, standing support and obstruction guards against all
602 non-review camera primitives. V47 and earlier comparison deliveries stay intact.

Validation: full `npm run check` passed 1,055 tests and coverage, exit 0. Independent
checks cover all four imported floor primitives and spatial material selection,
retained lamp pairs, removed nodes, recessed base bounds, full walking itinerary
and the live seat controller's entry/exit and obstruction contracts.
Browser V48 loads all floor regions with the original embedded images, completes
live pilot-seat entry/exit and returns to grounded walking. Mood/ceiling options
remain enabled; no captured browser errors. Visual seam acceptance remains for
Julien's walkthrough; the imported repair geometry and stated contracts are verified.
