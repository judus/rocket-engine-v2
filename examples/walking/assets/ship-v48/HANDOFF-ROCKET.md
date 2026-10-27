# V48 floor / seam handoff

Julien approved implementation after gathering screenshots: remove redundant lamp left of reactor; lower-deck corridor and room floor materials inconsistent; flickering at reactor bottom and lowest stair.

Source: ship/floor-seams-v48/decks-layout.blend and decks-layout.glb
Walking: ship/walking-test-v48/ship-walking.glb
Policy + receipt + compiled runtime checks in walking-test-v48.

30 spots (remove Upper_corridor_light_24.5_source and matching two meshes), 630 mesh owners, 392 static / 238 none. Per-light settings elsewhere preserved. Keep your planned brightness tuning.

Lower_deck_floor remains one static owner with identical outer footprint / floor height. It now has four face-assigned material primitives rather than the old incorrectly aligned zone atlas. No runtime patches or extra overlay floors. Please import all primitives of this owner.

Removed Lower_U_stair_tread.007 was buried, with topY0 duplicating the lower slab; slab retains the surface. Seven raised lower-flight treads remain and walking tests pass. Reactor base now recessed inside its casing. Aft casing faces at22.82, front19.18, leftX-3.26 avoid deck-cut planes22.80/19.20/X-3.24. All other V47 geometry unchanged, including reactor glazing and control attachment. This is a source mesh fix, not polygon offset.

Full ship/check.py and actual compiled importer/controller preflight passed. Frozen hashes in sha256.json / walking receipt; native proof images in review.html. V47 preserved.
