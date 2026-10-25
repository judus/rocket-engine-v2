# Farwake: first-version locations and production

Agreed with Julien, 25 October 2026. This is the game scope; larger Rocket Engine
terrain/landing exercises are separate experiments, not prerequisites for Farwake.

## Space and docking

Spaceflight remains 3D. Inhabited asteroids are enormous exterior bodies with
small representative docking entrances. A station can be a hollow asteroid in the
fiction without a playable interior. Use silhouette, rock material, a framed
entrance and lights to communicate its scale. A real opening, entrance passage
and simple cylindrical chamber provide depth for closer exterior approaches;
painted wall detail carries the appearance rather than a fully modelled station.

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
imported docking facade, rock cut-out and textured cylindrical chamber.
Approximately 24 km body, 388 × 96 m rear entrance and 1.8 km diameter by 3 km
chamber are trial dimensions, not story canon or approved assets. Bart’s frame is
uniformly scaled without distortion. A passage reaches a chamber buried behind
the local rock surface; procedural industrial textures are temporary scenery.
Camera presets stop at least 300 m outside the port. The game transition still
happens outside; the chamber is visual depth, not a new interior flight scope. This preview implements no flight collision,
docking authorization, cutscene, station gameplay, construction or production.

## First playable docking slice

Implemented in `games/farwake/`: one provisional station, **Haven / Dock 01**.
The entrance starts 3.5 km ahead for immediate testing, with a navigation contact
and windshield Map page. Navigation opens that page; C/right mouse still controls
mouse release independently. Request docking requires the front approach corridor,
within 4 km, below 50 m/s and weapons idle. These are trial clearance values.

Clearance transfers control to a six-second fixed-clock cinematic, stops 350 m
outside the entrance and fades to the placeholder illustrated station hub. It does
not fly inside the asteroid. Departure fades back to a stationary ship 1.8 km
outside the entrance, facing away. The flight scene and its Ship are retained:
cargo, production, damage, equipment, crew presentation and resource state are not
recreated. Simulation is paused during the cinematic and station visit, matching
the existing paused menu/room behavior. Station time/progression rules are future
work. Flight input and weapon audio are disabled outside flight.

Hub conversations, trade and production buttons are explicitly unavailable.
The station illustration and name are placeholders. The asteroid still has no
flight collision or enforced manual stand-off; clearance validates docking only.

## Second exterior port trial

The original entrance and cylindrical chamber remain. A separate terrace on the
same asteroid tests external landing followed by a ship lift: a 140 × 180 m shaft,
160 m travel, a marked platform and sliding surface hatches. These dimensions and
the eight-second cycle are visual trial values. The study page has a Pad station
camera preset and reversible Lower pad / Raise pad control, with an 18 m scale
block carried by the lift. Geometry has a real opening, not an opaque floor
covering the shaft.

Farwake shares the visual model, but only Haven / Dock 01 has a navigation contact
and working docking transition. Pad capture, landing clearance, collision and
a second station service are not implemented. Neither port authorizes free flight
or shooting within inhabited docks.
