# Rocket ship structure handoff — V43

Directory: /home/maduser/workspace/madhouse/agents/bart/farwake-artwork/ship/structure-fit-v43
Walking derivative: ../walking-test-v43/ship-walking.glb
Preview: http://127.0.0.1:8020/ship/structure-fit-v43/index.html

Julien accepted V42 lighting and authorized the previously deferred structural work, then supplied explicit screenshots: cockpit missing rear doorway walls and floating floor; lower lift needs reactor-facing wall and frame removed; stairwell capped at deck boundary; upper rear engineering wall removed and lift lit; stair wall corner alignment; final clarification stair entrance OPEN with safety rail, no door/new enclosure.

Changes, all separately listed in structural-repairs.json:

- Cut duplicate Upper_shell_panel_4 / Lower_shell_panel_0 skins at stair/lift, and duplicate lower ceiling layers at front ladder. Actual architectural floors/treads/platform remain.
- Clear opaque Nose_shell pieces from occupied cockpit/lower entry; close rear doorway shoulder/header gaps. Existing seats, pilot steps, displays and independent canopy unchanged. No separate cockpit-worktree edits.
- Lower lift reactor-facing partition added. Remove six lower/upper lift-frame owners and Engineering_access_Boundary.004 across the upper rear area. Upper lift opening now joins open engineering area.
- Stair front wall planes align Z12.075. Entrance header/lip cleared up to ceiling; adjoining solid wall retained. Twelve slender handrail/post meshes lie between the two flight lanes Z13.275..13.425, no obstruction across entrance.
- Galley inner run/fridge shift X-1.81m to X0.99; built-in aft counter extends inward to join it. Fridge dimensions retained. Metric UVs regenerated on edited meshes.
- Engine cross-sections restore circle by undoing X1.5 stretch; main diameter2.9m/centres±6.625, auxiliaries1.28m/centres±5.665. Axial lengths retained and engines remain tucked against hull.
- Add upper-ceiling stair and lift spots at ship(4.25,4.443,13.35) and(3.88,4.443,21), matching V42 70/85degree down-cones,5m range. All original26 light definitions and transforms exactly retained. New total28; new shaft fixtures have lightDeck=both.

Owner/collision contract is intentionally updated:645mesh owners,363static/282none,486casting owners. Retired7 owners and added18 owners are explicit in manifest. New solid walls/rails static, four added housing/diffuser owners noncolliding. Every mesh owner still has explicit boolean shadowCaster; no inference. Do not require all static triangles unchanged—several requested walls/counters changed and7 barriers retired. All unlisted owner triangles exactly match V42. Images retained. Clean Boolean seams at10-micrometre precision, one UV set, valid tangents/triangles; earlier development exports failed strict importer and were NOT delivered.

Validation: python3 ship/check.py PASS including shared artwork/builder33tests and all ship gates. Structural checks verify shaft/cockpit/upper-engineering openings against real hull, round engine sections, galley bounds, flush wall plane, preserved26sources,2newdownspots and all28 initial cones clear full hull in84sampled rays/source. Real compiled Rocket importer/controller imports28spots/645owners, installs363static primitives;2grounded spawns,14poses,20grounded stops pass. Additional grounded lower-lift/upper-engineering/galley poses pass. An actor started in the upper shaft settles onto lower platform Y≈0.032, verifying no static interdeck cap. A lateral sweep in a separate world containing the12 actual rail meshes hits Upper_stair_inner_handrail; the complete route also passes with all rails installed. Exact runtime module hashes and observed source HEAD 8e59d880bc15b6ac3deb9556667fd796fb57d2cc are separately recorded; no compiled-source/GPU parity claim.

Native Cycles proofs retain full hull and actual practical lights; stair proof hides review annotations. Browser structural inspection works with fill; combined-deck practical-light rendering hit Three/WebGL resource failures, so direct-light preview is off by default and NOT certified. Experimental preview budgets six nearest sources; no export changes. Use native proofs and your renderer for lighting assessment, retaining your V42 IBL presentation. Lift remains a static platform blockout, no moving-lift functionality introduced.

V42 source and walking archives reverified unchanged. Final V43 source/walking tar snapshots verified in Bart backups: ship-structure-fit-v43-review-20261027.tar and ship-walking-test-v43-review-20261027.tar. Hash-pinned file snapshot, no new Git commit claimed. Please integrate only these final hashes, not development copies. This Bart stays available for ship fixes; cockpit agent's checkout remains separate.

## SHA-256

- `decks-layout.glb`: `91903a0433dbd0e7950763d01b163f616eb306e5a64b5cc68ffe3c67e2fdadd3`
- `outer-hull.glb`: `8846c0225dc4cfd2553c5d7f2efd9ac03ea277145c428586531ce5545c51fac5`
- `decks-layout.blend`: `a44cfce0c7137568b77b8f94c1e4f457efb0be469eb9ae9434216d1473015927`
- `structural-repairs.json`: `adf6a138449bc16afe52b12a476bff3dc24df7c92a34786286e1bfe7180b93cc`
- `structure-proof.json`: `92ce65a0cd6613827ee6296d5e1630c31b6fdfc328928a012e7e15a858a0fc00`
- `../walking-test-v43/ship-walking.glb`: `457386610e1e5bc85c03184ca643b2298633800431d6c0b785589d1dd3ddd1ed`
