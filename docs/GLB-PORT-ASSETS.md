# GLB port assets

The Farwake port study loads Bart's 15 self-contained GLBs and assembles 22 tile
instances from `games/farwake/assets/port-kit-v1/site-layout.json`. The game and
`demos/farwake-asteroid-station.html` use the same modules and geometry. Blender
sources remain with the original kit delivery; the game stores runtime assets only.

The CPU importer now supports `KHR_lights_punctual` and
`KHR_materials_emissive_strength`. Unknown extensions still reject. Node `extras`
are copied as data, never interpreted as executable behavior. Imported matrices,
mesh sharing and independent node instances retain their existing contracts.

```ts
const instance = model.instantiate();
scene.add(instance.root);
const lights = glbWorldLights(instance.lights);
```

Resolve world lights after placing/reparenting a root, or again after moving its
light-bearing nodes. Authored spotlight directions use glTF's local negative Z.
Point and spot lights support finite range; spots retain inner and outer cone
angles. Emission strength is retained in the vertex data. The existing RGBA8 output
clamps bright values before bloom; this does not introduce an HDR render target.

GLB BLEND materials opt into straight texture alpha and translucent sorting;
OPAQUE materials continue to ignore texture alpha. CPU `TextureImage` keeps its
opaque default; callers explicitly choose `{ alpha: 'straight' }` for RGBA content.
Pixel alpha does not imply transparent-pixel picking, collision or alpha-mask
shadow maps. Imported transparent surfaces do not cast opaque shadow silhouettes.

Normal-mapped triangles without exported tangents receive UV-derived tangent
frames at import. Authored tangents are retained. UV seams and mirrored charts
must already have split vertices; this is not a replacement for authoring/export
validation or a claim of MikkTSpace equivalence.

## Light groups and ownership

`WebGLMeshRenderer3D.render` accepts `lightsForNode(node)`, returning an explicit
light group or undefined to use the frame's ordinary lights. Each group has the
same 14-light limit, is validated before drawing, and uploads uniforms only
when the group changes between draws. This does not raise the shader's loop or
uniform budget. A directional shadow uses the same indexed source in every group.

Farwake assigns each port tile its own authored lights plus the ambient and star
light. All 32 pad floodlights and four reactor lights remain enabled; there is no
camera-dependent activation. Lights illuminate their tile, rather than spilling
across unrelated tiles, cockpit and asteroid. They have no additional shadow
maps. This is the bounded first port rendering policy, not global tiled lighting.

The game owns layout, approach clearance, pad assignment, doors and lift progress.
Only the assigned small pad moves. Its authored mechanism travels 100 m; blast
doors close only after the ship is below the opening. Other pads, buildings,
defenses and domes are scenery, with no NPC traffic or production simulation added.
