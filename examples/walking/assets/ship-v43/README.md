# Frozen V43 structural repairs

Copied from Bart's final `ship/walking-test-v43/` delivery. Walking SHA-256:
`457386610e1e5bc85c03184ca643b2298633800431d6c0b785589d1dd3ddd1ed`.
Source SHA-256: `91903a0433dbd0e7950763d01b163f616eb306e5a64b5cc68ffe3c67e2fdadd3`.
File snapshot, not an artwork Git commit claim. See the accompanying handoff,
receipt and structural manifest. V42 and older comparisons remain frozen.

645 mesh owners: 363 static, 282 visual; 486 casting owners. 5,350 collision
triangles and 92,427 asset vertices. All 26 original V42 lights retained, plus
stairwell and lift shaft downward spots (28 total). Existing V42 indirect fill,
bloom, contact shading and edge smoothing retained. The lift remains static.

Rocket independently checks the pinned hash, strict importer, policies, lights,
full grounded walking itinerary, unchanged owner world geometry outside the
manifest, and an upper-shaft fall onto the lower lift platform.

The separate [pilot seat contract](../../../../docs/SHIP-SEAT.md) now supplies
measured approach, seated eye and exit anchors for live sit/stand. Its JSON and
measurement receipt retain their hash-pinned original bytes. The ship GLB above
remains unchanged; no cockpit remodeling or flight integration is included.
