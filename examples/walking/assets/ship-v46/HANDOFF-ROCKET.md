# V46 ship interior detail handoff

Source `/home/maduser/workspace/madhouse/agents/bart/farwake-artwork/ship/interior-detail-v46/decks-layout.glb`
SHA256 `bfb1577aea18a8aa2b7bc72552f00b4580548fe727ebca8e16b3b20c975f69ec`
Walking `/home/maduser/workspace/madhouse/agents/bart/farwake-artwork/ship/walking-test-v46/ship-walking.glb`
SHA256 `9ea8138e0017c35a53a680d22fd0af09b0b5632cb19f6cbbe9c976881feb65bd`

627 mesh owners, 393 static / 234 none, 394 imported static primitives because of the existing bed material split. All 28 authored light definitions/transforms unchanged. Cockpit and rich pilot-seat anchor geometry unchanged; the existing rich payload remains the seat contract.

Changes requested after Julien's V45 walkthrough: room-aware window positions, visible frames projecting 25 mm beyond both bulkhead faces, smaller science/common-room glazing; the remaining stair-side divider replaced by seven physical rail/post pieces; six briefing chairs and a 1.0 × 2.7 m table; matching full-height production cabinets with mounted panels; reactor front/right/left casing plus an engineering-facing glazed enclosure. Both glass panes are explicit static collision and shadowCaster=false, rendered as uniform BLEND alpha 0.16. Reactor control face is mounted on the fixed starboard casing jamb. Source PBR study remains V44 custom textures.

Full `python3 ship/check.py` passed. Real existing compiled Rocket importer/controller probe with original RGBA images: 2 grounded starts, 14 static route poses, 20 grounded itinerary stops, 3 structural poses, lift drop to lower platform and existing isolated stair guard all pass. New glass-only world rejects character overlap at the reactor glazing on both decks; new rail-only sweep hits Stair_side_midrail. Explicit maxImages=64 is used, matching the V45+ consumer allowance. Observed HEAD and dist module hashes are recorded separately; no claim that compiled modules originate from that HEAD. Proof: ../walking-test-v46/rocket-preflight.json.

Model/metadata source pins must move together. Window pane names remain stable; old V45 thin frame owners and previous briefing bench/chairs are removed, with all deltas in detail-report.json. No engine or live-demo code changed by Bart. Preview: http://127.0.0.1:8020/ship/interior-detail-v46/index.html
