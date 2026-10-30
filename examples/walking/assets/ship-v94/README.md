# V94 cleaned ship and repaired UVs

Source: Bart's `uv-repair-v94/decks-layout.glb`. Hashes are in `receipt.json`.
V86 remains available for comparison. V93 was rejected for missing UVs and is
not published as a selectable runtime delivery.

The runtime keeps the existing 512px texture budget and glass presentation.
Collision meshes are rebuilt from V94 geometry. Classification retains named
V86 policies, removes deleted owners, and explicitly assigns the 19 new parts
the policies of their corresponding structure/instrument (`migration.json`).
Shadow-caster policies are included in the exhaustive classification manifest.

Visibility retains the existing 34-cell topology and portals; retained owners
keep their assignments, new bracket/flange/display owners use their associated
structure's assignments. The route/visibility tests check the new geometry.
Seat anchors and cockpit projection retain their existing fit and receive new
asset pins. Source node and light records were verified identical to V93.

Prepare with `python3 scripts/ship-walking/prepare.py v94 SOURCE.glb`, then
`python3 scripts/ship-walking/cockpit.py v94`. Preparation rejects invalid texture
coordinate references and missing UV attributes before producing derivatives.

Acceptance: full `npm run check` passed (1,105 tests). Automated route checks
cover both decks, cockpit/main stairs, room entry and repeated sit/stand, plus
nearest-surface visibility at route points. Browser checks confirmed launch,
fitted live cockpit displays, stand/sit round trip and both corridor views with
no console errors. A complete manual ladder/hatch and flight maneuver tour was
not performed. The separately reported engine FPS regression remains open.
