# V45 interior fit and material study

Frozen source and walking snapshots from Bart's final V45 handoff:

- `decks-layout.glb`: `00a9617b3798a7ec437bd23f7b1826ca2e3b5291a3536b609563be612de6897e`.
- `ship-walking.glb`: `57273b9f62dfa8ef765203d59b3ae00b5c88342db47ea59f86cd8c33b63b06d2`.

609 mesh owners (363 static / 246 visual), 364 static primitives, 5,953 collision
triangles and 101,987 asset vertices. Includes V44's custom material study, larger
windows/reveals, measured furniture fits, flush teal guides, orange marker removal
and the repaired stair/galley slit. All 28 authored lights remain. See bundled
handoff, receipt, classification and fit report. This is a file snapshot, not an
artwork Git commit claim. Older Rocket versions remain frozen and selectable.

55 embedded images require an explicit `maxImages: 64` in this demo's browser
loader. The general loader default stays 32; its new optional count budget is
bounded to 1..128, and existing byte/per-image/total-pixel limits still apply.
The asset pool forwards the same option. Tests exercise defaults, explicit opt-in,
invalid budgets and retained pixel limits.

`pilot-seat.json` is a Rocket integration derivative of Bart's frozen V43 rich
seat contract (`c31de114…`). Only its `source` references and hashes are rebound to
these V45 snapshots. All authored anchor positions, directions, camera waypoints,
interaction and collision settings remain identical; tests compare that exact
payload and independently repeat sitting/standing against V45's 576 non-review
camera primitives and actual standing collider set. This is not a new Bart anchor
export or a claim that the old source hash matches the new model. The strict
walking-hash boundary stays enforced.

The full grounded ship itinerary is repeated on V45, alongside seat entry/exit,
blocked camera/standing conditions and preservation of V43 comparison behavior.

Validation: full `npm run check` passed 1,045 tests and coverage, exit 0. Browser
V45 decoded the original embedded images, completed E sitting/standing, allowed
seated look and restored grounded walking on the pilot access steps. No captured
browser errors after the successful load. The final view is the lower corridor.
