# Farwake: first-version locations and production

Agreed with Julien, 25 October 2026. This is the game scope; larger Rocket Engine
terrain/landing exercises are separate experiments, not prerequisites for Farwake.

## Space and docking

Spaceflight remains 3D. Inhabited asteroids are enormous exterior bodies with
small representative docking entrances. A station can be a hollow asteroid in the
fiction without a modelled interior: visually, a big potato with a dock painted
on it. Use silhouette, rock material, a shallow entrance frame and lights to
communicate the destination and its scale. No approach requires expensive close-up
station assets.

The intended interaction is: request docking → clearance/short cutscene → switch
to a separate station scene. Departure returns to exterior flight at a supported
safe location. The exact clearance conditions and cinematic remain to be designed.
No free surface landing, walking, asteroid exploration or seamless interior flight.
Unapproved surface approaches must not become landings; collision/crashing versus
an enforced stand-off boundary remains an explicit design choice.

## Station scenes

A station hub uses a static illustrated background and UI. It opens other static
location/character scenes for conversations, shops/services, and a production
schematic. Cockpit comms remain available for remote conversations; they are not
the only place dialogue can happen. Different views share the same characters,
inventory, facilities and committed game state.

## Production schematic

Use procedural terrain to generate a huge but finite site map: terrain heights,
resource nodes, suitable placement regions, existing settlements and facilities.
The first version is a schematic/planning view, not a walkable 3D surface. A
monochrome survey/contour presentation is the current visual direction. Facility
operations are independent of their drawn symbols. Preserve the site seed and
player changes; do not regenerate a different settlement when opening its display.
Exact map size, placement constraints and resource/connection rules are still open.

## First exterior experiment

`demos/farwake-asteroid-station.html` examines a procedural asteroid, a small
shallow docking facade and scale references. Approximately 24 km body and a
360 × 120 m entrance are trial dimensions, not story canon or an approved asset.
Camera presets stop outside the port. This preview implements no flight collision,
docking authorization, cutscene, station gameplay, construction or production.
