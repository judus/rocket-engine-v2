# V49 ship handoff

Source:ship/corridor-access-v49/decks-layout.blend and decks-layout.glb.
Walking:ship/walking-test-v49/ship-walking.glb.
Source/walking hashes frozen in sha256.json and receipt.json; explicit collision classification alongside walking derivative.

Measured cockpit clear opening1.150m, unchanged as reference. All15 other framed room doorways now1.150m clear, preserving centres/heights. access-report.json records old/new measurements, jamb identities and all cut wall layers; README has a table.

New Reactor_corridor_glass_lower / _upper and eight frame owners. Actual front casing cut at both deck eye levels. Glass is BLEND alpha0.16, shadowCaster=false, collision=static. Engineering-facing glazing remains. Source transforms and physical window barriers verified.

Lower_corridor_light_24 triple moved to authored X-4.1425/station21 to align with lift station21; retained intensity/cones/range/colour/rotation and named source/backing/emitter links. No added light. Runtime boost/fill remains yours.

Shower_tray now surrounds all four existing posts with35mm apron, preserving80mm threshold. Floors, cockpit/seat geometry, existing seat anchors and roof tags preserved. V48 is frozen.

640 owners,402 static /238 none. Full ship/check.py; 135 doorway rays;45 full-character capsule sweeps through widened thresholds; both corridor glazing collision barriers; existing route/itinerary and actual seat stand/interaction/camera/blocked-exit probes. Receipts include independent compiled module hashes and observed checkout HEAD, no inferred provenance.

Review:http://127.0.0.1:8020/ship/corridor-access-v49/review.html .
