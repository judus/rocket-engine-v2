# V49 · Corridor access

V48 preserved. Ship-only changes, separate cockpit rebuild untouched.

- Two new corridor-facing reactor windows, lower and upper. Real casing openings, framed double-sided glass, alpha0.16, explicit shadowCaster=false, static walking barrier. Engineering-facing panes remain.
- Fifteen framed room doorways widened to the measured **1.150 m clear** V48 whole-ship cockpit entrance. Width is between actual jamb faces, not outside the frame. Centres and heights retained; wall layers cut and headers/infill/jambs adjusted together. Already-wide open circulation and the cockpit reference remain.
- Shower tray aligned beneath the existing post/glass assembly, with35mm apron around every post and original80mm threshold height. No room/layout scaling.
- Lower_corridor_light_24 source/housing/diffuser move together to X-4.1425, station21, aligned with the lift light station. Identity, output and direction unchanged.30 spots total; no additional fixture.
- V48 floor materials, roof tags, cockpit/seat geometry and anchor contract retained. Rocket owns runtime brightness/fill adjustments.

| Door           | V48 clear m | V49 clear m |
| -------------- | ----------: | ----------: |
| Armory         |       0.740 |       1.150 |
| Fitting_aft    |       0.850 |       1.150 |
| Fitting_room   |       0.740 |       1.150 |
| Lower_cabin_01 |       0.740 |       1.150 |
| Lower_cabin_02 |       0.740 |       1.150 |
| Lower_cabin_03 |       0.740 |       1.150 |
| Lower_cabin_04 |       0.740 |       1.150 |
| Lower_cabin_05 |       0.740 |       1.150 |
| Lower_cabin_06 |       0.740 |       1.150 |
| Washroom       |       0.780 |       1.150 |
| Captain_cabin  |       0.780 |       1.150 |
| Galley_common  |       0.780 |       1.150 |
| Production     |       0.780 |       1.150 |
| Science_lab    |       0.780 |       1.150 |
| Situation_room |       0.780 |       1.150 |

Checks:135 doorway structure rays;45 full-capsule threshold sweeps with lateral offsets; both new pane collision barriers; actual view rays through casing; tray/post fit; unchanged other geometry/hull/light definitions. Full compiled Rocket walking itinerary and source-pinned pilot seat grounded stand/interaction/three forward-reverse camera sphere sweeps/blocked-exit rejection pass. Actual module digests recorded separately from observed Git HEAD.

640 mesh owners;402 static /238 none. Walking export:../walking-test-v49/ship-walking.glb. Source-pinned pilot-seat.json in that folder differs from original contract only in source paths and SHA256 pins; anchors/settings unchanged. Change manifest:access-report.json. Native proofs:review.html.

Complete isolated gate from repository root:`python3 ship/check.py`.
