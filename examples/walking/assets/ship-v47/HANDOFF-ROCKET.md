# V47 paired room fixture handoff

Julien requested a second galley/common-room lamp and equal-space lamp pairs in galley, engineering and cargo. He said Rocket will strengthen lights. This export changes placement and adds fixtures; it retains per-lamp intensity/colour/range/beam. Please tune runtime brightness on your side.

Source: ship/balanced-lamps-v47/decks-layout.blend + decks-layout.glb
Walking: ship/walking-test-v47/ship-walking.glb
Policy and receipt: ship/walking-test-v47/classification.json + receipt.json
Layout positions, equal-area measurements: lamp-plan.json / lamp-report.json.

31 authored SPOT sources (+3), 633 mesh owners (+6 fixture meshes), 393 static / 240 none. Existing Galley_light__, Engineering_light__, Cargo_light_* names retained; second fixture names use _*light_2*_. Each source emitterNode/backingNode points at its matching new or existing fixture. No old V46 geometric changes beyond translating the original six fixture meshes. V46 window/rail/briefing/machines/reactor enclosure and collision policies retained. Source and walking SHA256s are in sha256.json and walking receipt.json.

Validation: equal-area split, source-to-fixture offsets, paired identical light definitions, unchanged unrelated geometry/hull and metadata-only walking export. Actual compiled Rocket importer/controller preflight imports all31 lights, verifies starts, route and itinerary, reactor glazing and stair rail. It records observed checkout HEAD and separate compiled module hashes; no compiled provenance claim from HEAD.
