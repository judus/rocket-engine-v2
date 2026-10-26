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

## Playable pad landing slice

Haven / Pad 02 is the active Farwake docking contact. The shared asteroid is
placed with the raised pad 3.5 km ahead and 800 m below the initial ship; the
original entrance and cylinder remain in the model. The station study retains
its original inspection coordinates. Navigation opens the Map page; C/right
mouse still controls mouse release independently.

Clearance requires a position within 4 km, at least 40 m above the pad, at least
100 m in front, within 1.2 km laterally, below 50 m/s and weapons idle. These are
trial values for an automatic route, not a manual landing or collision system.
The assigned pad lights turn amber. Control and weapon audio are suspended for
the cinematic: six seconds to the overhead approach, four to settle level on the
pad, eight riding the 100 m lift, then a 1.2-second fade into the illustrated hub.
The cockpit eye stays 12 m above the raised pad datum and follows the platform.
Hatches close only after the ship is below the surface. Shaft guide lights make
the vertical travel visible. Timing, approach and ship clearance are provisional.

Departure fades in underground, opens the hatch and raises the lift, then clears
the pad upward and backward while turning away. Manual flight resumes stationary
900 m in front and 350 m above the pad. Flight scene, Ship, resources, damage,
cargo and production instances are retained. Session time continues during cinematics, room and station visits; power, heat
and onboard production remain active. Cinematic/berthed poses are held. Explicit
menus/settings and hidden pages pause the session, without offline catch-up. A single cinematic clock drives both ship pose and lift progress.

Hub conversations, trade and production buttons remain unavailable. The station
illustration and name are placeholders. Flight collision, manual pad capture,
traffic management and multiple pad assignment are not implemented.

## Second exterior port trial

The original entrance and cylindrical chamber remain. A separate 896 m modular
surface port replaces the temporary pad: two medium pads, six small pads, service
buildings, storage, defenses and three domes. Runtime assets and layout are stored
under `games/farwake/assets/port-kit-v2/`; Blender sources remain in Bart's delivery.

One assigned small pad uses its authored 104 × 128 m shaft, 100 m lift travel and
sliding blast doors. The study page's Pad station preset and reversible Lower pad /
Raise pad control inspect the same mechanism used by Farwake's cinematic. Only
that pad moves; other facilities remain scenery. All eight shafts are cut into
the asteroid. Neither port authorizes free flight or shooting within inhabited docks.

## Current flight/HUD tuning

Mouse steering retains the 8% radial deadzone and soft activation, with a 1.7 power
curve over the remaining travel. Full deflection now requires 45% of the smaller
viewport dimension instead of 25% (1.8× travel at the same stored sensitivity).
Keyboard and HOTAS intent arbitration is unchanged.

The latest rotation trial halves the previous acceleration/rate limits, then
reduces them by another third following playtesting. Final assisted yaw/pitch are
2 rad/s with 6 rad/s² acceleration; roll is 8/3 rad/s with 8 rad/s² acceleration.
Raw engine rotational torque is 3,333,333 Nm per axis. Thrust and the 0.15 s neutral
rotation-braking response remain unchanged. The rotation physics fixture owns its
own test caps rather than inheriting changing gameplay balance.

Muzzle-flash meshes were unlit effects, not light sources, and are no longer drawn.
Projectile cores, trails, impacts, shot events and audio remain on their existing
paths. HUD upper-right temperature telemetry has been removed; temperatures remain
on the instruments. The upper-right comms line is blank in normal flight, accepts
explicit messages and displays the assigned pad during docking/departure. Existing
prioritized alerts retain the separate line below it.

### Target selection controls

Target ahead (default **T**), next target (**]**) and previous target (**[**) are editable keyboard controls and independent HOTAS button actions. Target ahead selects the unobstructed target nearest the fixed crosshair inside the acquisition ring. Cycling traverses unobstructed targets in stable ID order, including outside the ring, and wraps in both directions. Selection does not grant weapon tracking outside the ring or firing range. A failed selection preserves the existing lock. The existing automatic initial acquisition remains.

A one-time settings migration adds the keyboard bindings and unassigned HOTAS actions while preserving calibration and the existing next-target button. Runtime settings validation remains strict.

### Settings console

The HTML settings view uses one command matrix with keyboard/mouse and controller fields on each button action. Movement rows accept controller direction buttons as well as keyboard keys; calibrated axes remain in their own disclosure. Held direction buttons override the corresponding controller axis, opposing buttons neutralize, and releasing returns to the axis. Keyboard translation retains priority. The reserved Escape key is shown alongside its configurable controller menu button. `SettingsPanel` creates the rows and controller mount points; `HotasPanel` owns its draft, device learning and calibration within the Controls page. Opening one device capture cancels the other. Apply still validates and saves both drafts together through `saveFlightControls`; the input schemas and flight simulation are unchanged.

### Flight entry and cockpit navigation

The desktop cockpit has no HTML Navigation/Aboard/Systems/Menu buttons or continuous input-hint banner. The first Launch opens a modal flight briefing while the menu keeps simulation paused. It displays current bindings, links to Settings, and stores the “Don't show again” choice per browser. Resume does not repeat the guide within the same session. I opens Systems; Map is page 2, while page 1 (Ship) contains the Aboard action. The windshield view emits application callbacks for compartment navigation and destination selection, keeping routing outside the canvas UI. Settings Return sits at the bottom left beside Reset and Apply.

### Room viewport overlay

Room scenes place the canvas host, header and compartment selector inside one fitted `interior-frame`. The frame preserves the existing 4:3–16:9 viewport range; container-relative CSS scales the HTML overlay with its width and height, keeping controls out of the letterbox bars. Font and button minima preserve readability, with 44px touch targets on coarse pointers. The compartment selector scrolls horizontally when its buttons no longer fit.
