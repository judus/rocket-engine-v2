# Rocket material lab

Open `/demos/material-lab.html`. This standalone look-development tool does not modify the ship or its simulation.

The frozen catalog contains all 81 BlenderKit material bookmarks read from Julien's account. All thumbnails are local. Five locally cached bookmarked assets have been baked to 512 px base color, roughness, metallic and tangent-space normal maps. Other entries explicitly show **Awaiting conversion**, not a substituted material. Toggle **Ready to preview** to browse the full catalog. Asset IDs and licenses are preserved; similarly named materials remain distinct.

Choose A or B, then click a ready material. Both samples receive identical directional lighting and environment settings. Compare wall, floor, ceiling, curved sample and the actual eleven V49 reactor components. Reactor targets distinguish the core, control unit, and shell/bands/supports. Restore authored material resets the current slot. Tile size, rotation and normal strength are independent per slot. Drag to rotate, wheel to zoom; reset restores the inspection pose. Export selection downloads a JSON recipe for Bart or later integration; it does not save a new GLB. Core-emission control affects the original core material; a replacement core uses the selected material.

The reactor is extracted from the V49 source GLB, centred but otherwise geometrically unchanged. Walls, roof and glass are excluded for inspection. Its source hash and component manifest are recorded in `assets/reactor-source.json`. Metric dominant-axis planar projection is used for reactor/panel replacements; the sphere uses its UV layout. This is preview mapping, not production UV authoring. Ship mood is an approximation in the lab, not a complete imported room with cast shadows. The neutral studio preset is intended for judging material colour and roughness first.

Preparation script (run with the installed Blender, using the existing BlenderKit login):

```sh
flatpak run org.blender.Blender --background --python /home/maduser/workspace/rocket-engine-v2/scripts/material-lab/prepare.py
```

The script reads bookmarks, downloads their thumbnails, and bakes the five matching materials already in the local BlenderKit cache. It does not download all full assets, update bookmarks, expose credentials, or overwrite cached sources. It requires a single Principled shader in each material and fails on ambiguous identities or missing contracts. Conversion of further assets is a subsequent preparation step. Channel baking excludes illumination; displacement geometry and AO are not separate output maps. Individual source hashes, licenses and bake settings are kept beside each prepared material.

Rendering uses Rocket's existing WebGL surface/resource lifecycle, PBR renderer, normal maps, environment maps and ACES tone mapping. There is one application clock, no second simulation or external 3D framework. Browser loading, material changes and final render use the same prepared assets tested by the project gate.
