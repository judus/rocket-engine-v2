# Ship spotlight comparison v40

Frozen Bart delivery from `ship/walking-test-v40/ship-walking.glb`.

- SHA256: `5b55c3f7d9267142dddfb8fbf1c84cd4ee1c50a825287a8e14296e6a2a9f0e24`.
- Source layout SHA256: `a81d89e37138805391b7b40d68bd66d6a7d94d8b9f4cf12bbba29a281bbad38e`.
- File snapshot on Bart's artwork checkout base `df2e50b`; no new source commit claimed.
- 26 real spots, glTF local -Z transformed to ship -Y; range 5 m; inner/outer
  cone half angles 45/65 degrees. Sources 15 mm below downward emitting faces.
- 634 authored mesh owners, explicit `extras.shadowCaster` booleans:
  477 true / 157 false. Collision independently remains 356 static / 278 none.
- Source reports all owner world triangles and 25 embedded images identical to v35;
  emission/source type and caster metadata change, with no collider enlargement.

The consumer validates caster metadata for every mesh owner before changing render
state. Only importer-generated material primitives inherit from their direct owner;
authored descendants have independent required booleans. Collision never supplies
a fallback. The lights retain their spot kind, cone, transformed direction and
source candela; host preview scale 0.004 and exposure 1 are explicit presentation.

Known v40 asset obstruction: the lower corridor source at Y 2.053 lies above
`Upper_shell_panel_4`, whose surfaces span Y 1.945–2.015. Three CPU rays from
light 8 toward the room hit that panel first, and browser shadows darken the room.
The fixtures themselves are also hidden above this exterior shell panel. Rocket
reported the exact evidence to Bart for an asset correction rather than disabling
its shadows. This frozen comparison preserves that defect for inspection.

The engine gate passed 1,026 tests/coverage, including transformed spot directions,
cone preservation, independent caster flags, rejection before mutation and the full
grounded route. GPU probing separately verified spot occlusion and cone rejection.
V35/v34/v32 remain separate frozen comparison deliveries. Cockpit v38 is unrelated.
