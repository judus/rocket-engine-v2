# Pilot seat proof

The V43 walking demo adds a pilot seat interaction over the existing single
collision world and host loop. It proves entering, seated looking and leaving;
flight inputs, ship movement, cockpit displays and interior visibility switching
are separate work. V42 and older comparison assets retain walking only.

Use the **Pilot seat approach** inspection destination, or walk to the chair.
Press **E** or the nearby **Sit in pilot seat** button. The camera eases along
an authored eye path over 1.2 seconds, with no fade or cut. While seated, mouse
or arrows look independently, bounded to roughly 100 degrees either side and a
comfortable vertical range. Press **E** again to stand at the authored exit.
The provisional chair needs no body or skeletal animation.

`SeatAnchors.ts` validates `farwake.ship-seat-anchors/1`, metre units and explicit RH +Y-up/-Z-forward basis, the pinned walking
model hash, finite positions/headings and bounded path/radius data. Coordinates and authored forward vectors reflect Z exactly once; camera yaw is
derived from that converted forward vector. Ship -Z becomes Rocket +Z (yaw zero). The eye path starts at approach feet + 1.62 m and ends at the
seated eye. Source artwork stays frozen; the anchor sidecar is independently
reviewable and may later become named non-mesh nodes in a new asset delivery.

`SeatTransition.ts` owns four states: walking, sitting, seated and standing.
Interaction requires proximity and grounded walking. Repeated requests during
movement are ignored. Each route is checked with a swept 0.10 m camera sphere,
including the connecting segment from the current view. The reverse route returns
to the standing eye. Standing requires full capsule clearance and walkable floor
support, checked both before departure and before committing the exit. An exit
that becomes blocked returns the camera to the seat and reports the reason.

Camera sweeps use a separate static query index containing all 611 non-review
mesh primitives, including visual-only furniture, hull and glazing. It has no
characters, clock or world steps. Walking keeps its existing static-collider set.
Both query indices retire with the scene.

The host retains normal world/character step ordering at all times. Seated and
transitioning modes supply zero walking/jump intent; the existing capsule remains
parked at the approach. The seated pose is a camera pose, not a new physics body.
A completed exit teleports that capsule to its validated standing anchor, resets
interpolation and returns movement ownership. Existing pause freezes transitions,
and reset/location changes cancel them. Scene rebuilding retires the same input
and event resources as walking; no separate timers or animation loop are added.

This proof uses static ship geometry. Camera paths are checked when requested;
future doors or moving objects crossing a transition need continuous obstruction
handling. A blocked standing destination is already rechecked at completion.

Frozen anchor delivery: `pilot-seat.json` SHA-256
`c31de114ac783ba668226cdcb442b676f903be4334545cfd4c663338145424e7`;
measurement receipt SHA-256
`fadc006d4b0c742090d82165622a3d1b69f6bd653878ebfa18fde224efd8e434`.
Both imported JSON files retain Bart's original bytes, so formatting excludes
these two external snapshots. The strict parser and independent real-geometry
test validate the runtime contract. No alternate schema reader is installed.

Validation: `npm run check` passed 1,043 tests and coverage (exit 0). Tests exercise
normal/repeated entry, independent metadata direction conversion, frozen source
hash, all 611 actual camera primitives, standing support, visual-only camera
blockers, unavailable/blocked exits and obstruction introduced before exit commit.
Browser checks on V43 exercised live entry/exit, seated look, disabled walking,
pause mid-transition, resumed exit and grounded walking up the pilot steps. The
final reload produced no captured browser errors. A temporary synthetic host
fixture also exercised the same control lifecycle and was removed afterward.

V45 retains the exact V43 anchor poses/path/settings. Its own sidecar explicitly
rebinds only model source references and hashes. Tests run the complete seat cycle
on both versions; V45's camera query index contains 576 non-review primitives.
The existing V43 JSON and hash receipt remain untouched.
