# Cockpit standing performance regression

Investigated 2026-10-30 against v1.2 (`8d218c6`). Same V86 ship,
visibility map, rendering settings and viewport throughout.

## Reproduction

Open `/games/farwake/?profile`, launch, stand up, then choose
**Profile: cockpit side**. This captures feet `(0.636, 1.812, 1.013)`,
yaw `-2.24`, pitch `0`. The rounded position settles within one physics tick.

A local browser comparison used the v1.2 collision implementation, then the
corrected implementation, with the same profiling overlay and camera pose:

| Measurement                             | v1.2 collision | Corrected collision |
| --------------------------------------- | -------------: | ------------------: |
| Physics per fixed step                  |   31.8–32.5 ms |        0.33–0.34 ms |
| Settled FPS                             |        3.6–3.7 | approximately 70–75 |
| Visible cells                           |          13/34 |               13/34 |
| Draws, including emission pass          |            520 |                 520 |
| Submitted triangles                     |        622,274 |             622,274 |
| Texture allocations, cumulative at pose |            103 |                 103 |
| Shadow builds                           |              1 |                   1 |

These are local observations, not hardware-independent FPS guarantees. The
isolated Node reproduction averaged approximately 12–13 ms before and 0.55 ms
after per physics step over 60 steps. Browser and Node timings differ.

## Cause and correction

The capsule queries included thousands of triangles from detailed cockpit
collision geometry. The engine eagerly collected every BVH candidate and
recalculated triangle bounds for every query. It also continued narrow-phase
work after finding an immediate blocking contact. Fixed-step catch-up amplified
the CPU cost once physics exceeded its time budget.

CollisionWorld3D now yields candidates lazily, caches bounds of immutable
triangle snapshots using weak keys, and stops after an exact zero-fraction hit:
no later candidate can improve that result. Candidate order, hit selection,
collision geometry and skin tolerances are unchanged. New platform poses own
new triangles, so their bounds cannot reuse stale poses.

The profiling overlay now separates physics from visibility/render costs and
reports the camera pose, portal traversal count, uploads and shadow builds.

## Validation and limits

- Full `npm run check`: 1,097 tests, coverage gate passed.
- Captured V86 pose regression checks stable floor contact and bounded support
  work after settling (105 tested triangles instead of 3,890 for the final query).
- Existing walking, stairs, thin walls, moving/rotating platforms and seat tests pass.
- Browser checks include movement near the captured pose and return to helm.
- Rendering and visibility settings were not reduced or changed.
- First-use GPU uploads/shadow capture still cost time. This correction addresses
  the sustained position-dependent collision cliff, not every startup hitch or
  remaining rendering bottleneck. Public v1.2 is unchanged until a separate release.
