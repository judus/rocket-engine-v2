# Farwake complete modular port kit v2

15 independent, self-contained GLB tiles with editable Blender sources. Drop a tile into a scene: its geometry, packed textures, emissive materials, light fixtures, actual punctual lights and default dressing are included. No lighting-library placement pass is required. Original experiments remain preserved outside this delivery folder.

## Assemble different ports

Metres; +Y up; origin at tile centre on paved surface Y=0. Put roots on a 56 m grid, at a common Y, and rotate whole roots about local +Y in 90-degree steps. Perimeter borders stay inside each footprint. Shared edges abut; do not add another gap or border. The supplied 896 m square layout is one example, not a single prescribed station. Smaller ports can use fewer pads/buildings; larger populations can use more pads and unique combinations.

| Tile family         | Square footprint | Files                                                         |
| ------------------- | ---------------: | ------------------------------------------------------------- |
| Defense and storage |             56 m | Four weapon variants; warehouses, bulk, containers, cisterns  |
| Facilities          |            112 m | Operations/control tower, energy, intel, crop dome, park dome |
| Landing pad S       |            224 m | Pad, stationary apron, shaft, lift and two blast doors        |
| Landing pad M       |            448 m | Same mechanical contract, larger deck                         |

Four 56 m tiles fill one 112 m facility plot; four S pads fill one M pad's area. Buildings are not scaled up when the pad size changes. These are surface-port tiles intended to be fitted into asteroid terrain. The game must open corresponding shaft holes in that terrain; collision/terrain cutting is not contained in these render assets.

`site-layout.json` in the archive records the current example: two M pads, six S pads, four storage tiles, four defense tiles, operations, energy, intel, two instances of the crop dome and one park. File paths point into `assembled-v2/`. The second crop instance uses the same dome-crops GLB; its `DomeCropsSecond` root is an instance name assigned by the consumer, while the GLB source root is `DomeCrops`.

## Included lights and renderer boundary

GLBs use standard `KHR_lights_punctual`. Each pad includes four real floodlights. Energy includes the blue reactor ring and four short-range blue point lights. Smaller work lamps, windows, signal markers and growing lights are emissive surfaces. The renderer must support the extension for actual illumination; missing importer support is an engine feature, not missing asset placement. Shadows, bloom, light budgets and tone mapping remain renderer choices. No authored cameras or animation clips.

Nodes carry `lightCategory` extras (`flood`, `approach`, `building`) and named sockets are retained. Follow-me marker roots carry `signalRole: followMe` and `sequenceOrder: 0..2` (two lights per row), on local +Z side; animate their colors/brightness for game-controlled approach sequences. The blue ring has `fixtureType: ReactorStatusRing`. Initial signals are green and the reactor is steadily on; clearance and power state are game behavior. Clone emissive materials per instance when changing one pad's status independently.

Three.js note: when cloning imported SpotLight objects, reconnect each spotlight's `target` property to its cloned local target child. `preview-controls.mjs` demonstrates this. This is importer/instance lifecycle handling, not another light-assembly pass.

## Movable parts

Pad root names remain `PadS` / `PadM`. `LiftPlatform`, `BlastDoorLeft`, `BlastDoorRight`, `ShaftStructure` are retained. Descend platform by 100 m before door closure. S doors move X from -80/+80 open to -26/+26 closed; M doors -158/+158 to -52/+52. Source GLBs are open, lift up. S clear shaft is 104 x 128 m; M 208 x 256 m. Do not treat these as the dimensions of Rocket's earlier temporary model.

Intel includes `RadarYaw` at local [-30,17,34] for continuous +Y rotation; its stationary mount is excluded. `DishYaw` at [20,18,-18] contains `DishPitch` (initial X tilt -25 degrees) and just the large dish/feed geometry. Base/yokes stay fixed. Large-dish angular clearance limits are not validated; choose restrained tracking limits in game. Smaller mast/relay dishes remain static.

## Runtime ground tint

Each tile has a dedicated material named `PortGround`, with material extras `role: portGround`, `baseColorLinear: [0.23,0.25,0.25]`. It applies only to paving/foundation faces at/below surface level; buildings, dark landing-deck texture/markings and planted beds retain their own materials. Change that material's base color at runtime. For different colors per port/instance, clone it first if your loader shares material instances. The viewer has a Ground color control for comparison. It does not require generating new textures or re-exporting geometry.

## Default dressing and variation

Pads include `<PadS|PadM>_Dressing`, with separate `DressingProps` and `DressingWear` children (extras `dressingCategory: clutter|wear`). This is ready to use as-is. A consumer may explicitly replace the whole named group with seeded variants; never draw both. The existing viewer's seed controls replace the embedded default with its procedural dressing layer. The standalone GLB remains decorated without that layer.

## Validation and scope

`check.py` verifies single roots, embedded textures/buffers, expected real lights, fixture/marker roles, pad mechanisms and radar pivots. The full parent check also verifies exact non-overlapping layout coverage and preserved original files. Browser preview loads these assembled GLBs directly, not the old asset-plus-lighting-library assembly. Radar/dish motion, signal sequencing and per-port game state are prepared hooks, not implemented game controllers. Tablet performance, collisions and integrated Rocket gameplay are not certified here.

Blender sources contain the complete individual tile; no external image dependencies. `build_tiles.py` is the workspace rebuild script and references preserved source experiments in sibling folders. The .blend files are the standalone editable source in this archive.

## Terrain skirts (v2)

Every tile includes TerrainSkirt, a separate four-wall perimeter group (48 additional triangles). Walls stay within the footprint and extend from the underside of the existing slab (Y=-6 m on pads, -1.2 m on other tiles) down to Y=-112 m. No bottom cap or central slab: lift shafts stay open. Material is PortGround, so tint follows the paving. TerrainSkirt origin is at its top seam. Adjust local Y scale to extend/reduce downward depth while keeping its top connected; game terrain must still meet the exposed wall and cut the landing shaft. This hides gaps up to the skirt depth; it does not flatten terrain or guarantee arbitrary relief. Previous kit v1 is preserved in assembled/.
