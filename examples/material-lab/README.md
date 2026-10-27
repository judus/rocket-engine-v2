# Furnished ship material room

Open `/demos/material-lab.html`. This is a walkable 9 × 9 m common-room study for judging finishes together at human scale, not a row of isolated sample objects. It does not modify the ship or its simulation.

The room contains wall panels and joints, floor, ribbed ceiling, a framed closed doorway, a window onto space, a shared table, sofa, chair, bed with mattress/blanket/pillow, fridge, fabricator and a compact reactor test section. Table, seating, fridge, fabricator, reactor and complete lamp housings/diffusers are copied from the V49 ship source. The bed and square shell are purpose-built test geometry. `assets/test-room-source.json` records source hash and component manifest. This is a furnished study using ship parts, not a claim to reproduce the exact galley layout.

Click a surface to select its finish, or use **Apply material to**. Choose a ready bookmark to apply it. Wall, floor, ceiling, trim, door, furniture, upholstery, machinery, reactor supports, reactor core and its separate textured covering each retain their own material, scale, rotation and normal strength. **Restore selected finish** restores only that group. **Export selection** downloads the complete room material recipe for Bart; it does not write a new ship GLB.

Click the viewport, then use WASD to walk; drag or use arrow keys to look. Shift moves faster. Clicking a control releases movement focus. The existing Rocket capsule and collision world keep the player on the floor and out of walls, window and furniture. Viewpoint shortcuts provide safe standing positions at the entrance, lounge, bed, fabricator and reactor. Return to entrance resets only the walker/camera, preserving all finishes.

Four visible ceiling fixtures provide downward spot lighting and cast shadows. **Working lights** is the brighter inspection preset; **Ship mood** dims and warms the same fixtures. Bounded indirect environment fill and stronger ceiling response keep dark finishes readable. This is a local test-room lighting setup, not a full global-illumination solution.

The frozen catalog contains all 81 BlenderKit material bookmarks read from Julien's account. All thumbnails are local. All 81 bookmarked assets are baked to 512 px base color, roughness, metallic and tangent-space normal maps. All are selectable from the library and its name search. Readiness remains explicit during later preparation runs. Asset IDs, licenses, hashes and bake settings are preserved beside each prepared material.

Material changes replace rendering bindings only; collision snapshots, the player, lighting, furniture and other groups remain committed. Replacement materials use metric dominant-axis planar projection; this is preview mapping rather than production UV authoring. Ceiling replacements retain the room's stronger indirect response.

Rebuild assets with the installed Blender:

```sh
flatpak run org.blender.Blender --background --python-exit-code 1 --python /home/maduser/workspace/rocket-engine-v2/scripts/material-lab/build-room.py
flatpak run org.blender.Blender --background --python-exit-code 1 --python /home/maduser/workspace/rocket-engine-v2/scripts/material-lab/prepare.py
```

The room builder reads the frozen V49 source and exports a derivative; it never edits Bart's source. Material preparation reads the existing BlenderKit login and bookmarks. It chooses 1K source variants when available (then 2K or the original declared variant), downloads missing bookmarked source materials into ignored `build/material-lab-sources/`, expands shader groups, and bakes each material without changing bookmarks. A failed material is reported by name and ID and is not marked ready; independent conversions continue, and the batch fails overall. Completed conversions are retained for restart. Use `-- --only UUID ...` for a targeted repair. Channel bakes exclude illumination; displacement geometry and a separate AO map are not supplied. Procedural Generated/Object coordinates are evaluated over a UV tile for this preview. There is no second simulation or external 3D framework: Rocket owns the fixed clock, character, collision world, rendering and resource lifecycle.

The reactor has a separate outer covering, initially using Sci-Fi Panel 02 at 45% opacity. Select **Reactor textured covering** to choose any bookmarked finish and adjust **Reactor cover opacity**: 0% exposes the original glowing core; 100% makes the covering opaque. The core's emission stays independent. The covering sits outside each original core section and does not add collision or cast an opaque shadow. Exported room recipes use `rocket.material-room/2` and include `reactorCoverOpacity`.
