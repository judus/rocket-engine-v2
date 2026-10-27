# V45 interior fit, ready for review

Source: `/home/maduser/workspace/madhouse/agents/bart/farwake-artwork/ship/interior-fit-v45/decks-layout.glb`
SHA256 `00a9617b3798a7ec437bd23f7b1826ca2e3b5291a3536b609563be612de6897e`
Walking: `/home/maduser/workspace/madhouse/agents/bart/farwake-artwork/ship/walking-test-v45/ship-walking.glb`
SHA256 `57273b9f62dfa8ef765203d59b3ae00b5c88342db47ea59f86cd8c33b63b06d2`

609 explicit mesh owners, 363 static owners / 246 none. 364 imported static primitives because the V44 treatment-bed material split is retained. 28 authored lights unchanged. Material trial V44 is included; its textures are custom studies rather than downloaded BlenderKit assets. No cockpit source/fitting/seat-anchor geometry is changed.

12 raised/larger windows, 24 new bevelled reveals, old low apertures filled, 45 recorded individual/assembly fit operations (including guide moves and explicitly retained correctly placed furniture), 12 teal guide fixtures flush and away from doorways, 12 orange trim markers removed. The stair corner slit at the galley forward bulkhead is closed; the adjoining stair entrance stays open. See fit-report.json for exact owner deltas.

`python3 ship/check.py` passed. Actual existing compiled Rocket importer/controller probe passed against these final original RGBA images: 2 grounded spawns, 14 static route poses, 3 structural poses, 20 grounded walking stops, lift shaft drop to lower platform, isolated rail guard sweep. Probe records observed HEAD separately from module hashes and does not certify dist provenance or all ship routes.

Source and walking assets need to be copied/pinned together on integration. Existing rich seat-anchor JSON remains unchanged. No live Rocket example was modified by Bart. Preview: http://127.0.0.1:8020/ship/interior-fit-v45/index.html
