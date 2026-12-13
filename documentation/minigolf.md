# AuraGolf

AuraGolf is the built-in Games app for 36 low-poly 3D minigolf holes in six worlds.
It runs locally in the browser after loading the matching AuraGo web resources.
WebGL2 and hardware acceleration are required. Blender is an authoring tool,
not an installation or server dependency.

## Playing

The start screen lists a round card for all 36 holes, one card per world (six
worlds) with its preview (when the build provides one) and best score, and a
Practice card. From 1100 px on the six world cards share one row between the
full-round card and the Practice card, so the start screen fits a 1280×760
window without scrolling; narrower windows show the worlds in three, two or one
column. Practice opens a hole grid that shows each hole's best score. A saved round
appears as a resume card. All worlds are available immediately. Each hole tile shows up to three stars for
its best score: three under par, two at par, one above par, and none without a best
score. The world cards and the all-holes card show the star total. The start flow
hides the putting controls at the bottom, so the cards get the whole window.

One to four players share the same device and take turns after every shot. Names
take up to 24 characters; a duplicate name gets a number. Each player picks one of
eight colours, unique within the round, and that colour marks the player's ball,
HUD chip, scorecard row and podium step. Other players' translucent ball markers
show their names and never block the active ball; a marker that overlaps the
active ball (both on the tee) is hidden. Pull back from the ball and
release to putt. Strength follows the on-screen drag distance (independent of
camera zoom); releasing next to the ball, a right click, a second finger or
Escape cancels the drag. A dotted line of aim dots shows the roll up to the first
rail and a short stretch of the rebound. The dots grow with the distance, so they
stay readable from the overview camera; they travel away from the ball while the
scene moves, taper towards the end of the preview, and a small ring marks the
first rail contact. A color-graded ring marks the
strength, and the strength readout adds the estimated flat roll distance (full
strength rolls 28 m on flat felt, on the moon as well). The preview applies bumper kicks and boost pads, and it ends at a teleporter or a cannon, or in the cup when a live ball would drop in; the ring around the cup then glows. Hazard-bound previews tint the final dots red, and pulling back into the dead zone dims the power ring and meter to show a safe cancel. At a loop the preview ends at the loop's entry and never shows the shot as out of bounds (checked with 5,112 shots on the six courses with loops). Arrow keys adjust aim and strength while held (Shift gives finer steps); Space putts. C switches between Camera and Aim, M toggles the lane map, F goes to the ball, and O glides back to the course overview. At the start of a turn the aim
follows the course path ahead of the ball, and points at the cup once the ball is
near it or off the path. A gentle aim assist snaps shots within four degrees toward the cup, and after a penalty the rest marker sits at the penalised player's lie. A left-drag that starts away from the ball
pans the view along the ground (it stays within the course bounds plus a short
margin), right-drag rotates it, the wheel zooms, and **To the ball** restores
focus. Optional settings move the camera
behind the ball on each turn and follow the rolling ball; reduced motion keeps
both functional without smooth transitions. Touch users can switch between
Camera and Aim; in Aim a one-finger drag from anywhere putts, and two fingers
zoom/pan.

The HUD shows a plaque with the world, hole, par and hole name, and while you aim
the distance to the cup and the best score for the hole. A chip per player
with the score and the active turn (it counts the stroke as the ball is hit),
and turn and hole banners. While you aim, a
power meter sits at the ball with the strength in percent and the estimated roll,
and it stays for a moment after each change. An arrow on the stage edge points at
the cup while you aim and the cup is out of view. Toasts appear above the panels (the
main menu clears the ones left over from play), and a hint line covers the first shots of a session; hint and toasts share the bottom edge, so a toast never covers the hint. A putt attempted in camera
mode asks for Aim instead. A near miss says "So close!", and a shot that is forced
to rest says that the ball took too long. A ball that is too fast for the cup clips the far rim, hops a few centimetres and rolls on; the rim does not throw it off the course. The lane map, drawn from the
course collision geometry and water volumes, shows the bounds, water, tee, cup and
every ball, and the predicted path (or flat roll distance fallback) of the active player's aim; its toggle is saved. The progress bar in the top bar tints every hole
with its world colour and fills it once the hole is played. Water and out-of-bounds cost one penalty stroke
and return the ball to its previous shot position. A hole ends after `max(12, 2 · par + 2)`
unsuccessful putts and takes one stroke more on the card; on every hole of the first
three worlds that is twelve putts and 13, on a par 6 finale fourteen putts and 15. Two putts before the end a warning says
that two are left, and the putt before that is announced as the last one. A shot that is still moving after 20
seconds comes to rest where it is, even in the air; the longest shot of the 36 shipped
courses takes 12.8 s, so the rule does not fire on them.

The scorecard appears when everyone finishes a hole. Its rows animate in when a
hole ends, Eagle/Birdie/Par/Bogey results are coloured, and Next hole continues
the round. After the last hole a podium names the winner; equal totals share a
place (1, 1, 3). A single player gets a result card instead. Play again restarts
the same mode with the same players and colours. A practice result also offers
Another hole, which returns to the hole grid.

Each hole ends with a grade banner. It adds a new-best line when the hole beats the
stored best (not in practice), and a streak line from three holes under par in a
row. Each grade has a short tone: a fanfare for a hole-in-one, a chime for an eagle
or birdie, a low tone for a bogey or worse, and no tone for par.

New rounds start with an interactive introduction until it is finished or
skipped: a coach bubble walks through aiming, setting the power, releasing and
watching the first putt, without blocking the stage. Skip ends it for good, and
Help offers Restart the introduction during a round.

The house button at the start of the top bar returns to the **Main menu** during
a round. The unfinished round stays saved, and the menu offers it as **Continue round**.
Help opens from the question-mark button in the top bar, which stays at every
width, and with the ? key (ignored while you type). Escape cancels a drag first,
then steps back out of the current menu step, and otherwise closes the open panel
or pauses. Help and Settings are unavailable while the game loads or after a load
error.

Progress is saved after completed shots in namespaced browser localStorage.
Reopening resumes the last settled position, without counting an interrupted
shot. Records and saves belong to that browser/profile, not the server. If
browser storage is blocked, the game remains playable and reports that progress
cannot be saved. Practice updates per-hole bests only; round bests are kept for
the full course and for each world.

The browser keeps `aurago.desktop.minigolf.round.v2` (the saved round, including
each player's colour and the round seed that fixes the weather),
`aurago.desktop.minigolf.best.v2` (round bests per mode,
hole bests per course, and the course set they were recorded for) and
`aurago.desktop.minigolf.settings.v1` (volumes, quality, motion, follow, aim
camera, magnet, weather, `tutorial` from 0 to 2 where 2 hides the introduction, and
`showMap`). The stored field names are `music`, `effects`, `quality`, `reducedMotion`,
`follow`, `aimCamera`, `magnet`, `tutorial`, `showMap` and `weather`. Unknown settings
fields are kept. A round saved before the weather
simulation has no seed; it gets one when it is loaded, so a resumed round keeps
the same sky. Old `round.v1` and `best.v1` data is
removed once without migration; if no v2 progress exists, a one-time notice says
that progress was reset. The courses of the 18-course P3 set have new ids, so a
round saved with the course ids of the builds before it silently no longer resumes;
a round of the 18-course set itself still resumes as an 18-hole round, because all
its ids are still in the manifest. `best.v2` records the course set its round bests
belong to (the sorted course ids); when the set changes, the round bests of the old
set are dropped, which happened when the 36-course set replaced the 18-course set,
while the hole bests of ids that still exist stay.

## Worlds and courses

Each world has its own diorama look: an island with visible strata at its edge,
a sky, fog, light and bloom of its own, world props, and a water or space
underside. The island is as big as its layout, so a long course is a wide
diorama; the hero prop (ship, stone head, habitat, cinder cone, glacier, lander) stands at full size. The
manifest (version 2) uses the world id as the look: `pirate`, `temple`, `moon`,
`volcano`, `frost`, `mars`.
The game accepts only manifest version 2; there are no aliases for the old world
ids of the earlier builds (`coast`, `garden`, `night`).

| World | Id | Holes | Gravity | Rail |
|---|---|---|---|---|
| Pirate Bay | `pirate` | 1–6 | 9.81 m/s² | wood |
| Jungle Temple | `temple` | 7–12 | 9.81 m/s² | stone |
| Moon Station | `moon` | 13–18 | 4.0 m/s² | metal |
| Ember Caldera | `volcano` | 19–24 | 9.81 m/s² | stone |
| Glacier Crown | `frost` | 25–30 | 9.81 m/s² | stone |
| Tharsis | `mars` | 31–36 | 3.71 m/s² | metal |

Every world starts gently and ends with a finale. The route length is the main
route from the tee to the hole; most holes also have a risky shortcut (a plank
without rails, a jump over water or a canyon, a tunnel behind a door, a
teleporter, a cannon).

| Hole | Id | Name | Par | Route | What is on it |
|---|---|---|---|---|---|
| 1 | `pirate-01` | Anchor Cove | 2 | 12 m | straight, curve, green; the ship at anchor beside the green |
| 2 | `pirate-02` | Barrel Bumpers | 3 | 17 m | sand straight and bank, wooden plaza with three barrel bumpers |
| 3 | `pirate-03` | Plank Walk | 3 | 22 m | fork: sand bunker or a railless plank bridge over the lagoon; lighthouse |
| 4 | `pirate-04` | Cannon Cove | 4 | 27 m | cannon deck, ramp, boardwalk on stilts around the lagoon; the cannon fires over the water |
| 5 | `pirate-05` | Smuggler's Cave | 4 | 27 m | hatch teleporter to a barrel, skull-rock tunnel, swinging anchor |
| 6 | `pirate-06` | Kraken's Whirlpool | 5 | 33 m | fork over a channel (bridge or jump), two bumpers, drawbridge gate, funnel |
| 7 | `temple-07` | Temple Steps | 3 | 16 m | three terraces, bend, green; the stone head above the steps |
| 8 | `temple-08` | Rolling Stone | 3 | 19 m | fork: long way or a valley crossed by a rolling boulder |
| 9 | `temple-09` | Stone Head | 4 | 24 m | fork: around the head or through its mouth, behind a stone door |
| 10 | `temple-10` | Swinging Logs | 4 | 26 m | two bridges over a canal: railed with two log pendulums, or railless; waterfall |
| 11 | `temple-11` | Sacred Well | 4 | 27 m | steps, pond plaza, idol portals (teleporters), hairpin, funnel well |
| 12 | `temple-12` | Golden Throne | 5 | 34 m | ramp, fork: two stone doors in alternating rhythm and a boulder, or a jump over the ravine |
| 13 | `moon-13` | Touchdown | 2 | 14 m | straight, hill, green: first lesson in low gravity |
| 14 | `moon-14` | Boost Lane | 3 | 22 m | two boost plates, banked curve, regolith, a plaza with a void pit, two neon bumpers |
| 15 | `moon-15` | Crater Pipe | 3 | 24 m | fork: S-shaped half-pipe or a jump over the canyon |
| 16 | `moon-16` | Beam Station | 4 | 25 m | two teleporters, bridge over a rift, rotating radar arm |
| 17 | `moon-17` | Zero-G Leap | 4 | 33 m | fork: detour behind a bulkhead door or a long jump over the canyon; two bumpers |
| 18 | `moon-18` | Orbit Loop | 5 | 35 m | boost plate, vertical loop, fork (blast door detour or half-pipe), funnel |
| 19 | `volcano-19` | Lava Moat | 3 | 32 m | jump over the first lava river, plaza with a lava pool and two basalt drums, banked turn to the green |
| 20 | `volcano-20` | Basalt Bridge | 4 | 28 m | elevated fork: left branch a basalt viaduct over the lava river, right branch jumps it; both join before a banked turn |
| 21 | `volcano-21` | Cinder Loop | 4 | 37 m | elevated fork whose viaduct branch ends in a loop with a boost pad; right branch jumps the lava; green is a funnel |
| 22 | `volcano-22` | Slag Halfpipe | 5 | 33 m | sweeping half-pipe around a lava pond, sliding block, banked turn, hill, lava bomb pendulum |
| 23 | `volcano-23` | Obsidian Stair | 5 | 47 m | plaza, teleporter, basalt viaduct, steps down to the lower lane and back under the bridge to the green |
| 24 | `volcano-24` | Eruption | 6 | 54 m | jump over the first river, boost and loop, plaza with a lava pool, gate, fork (jump or bridge the second river), funnel |
| 25 | `frost-25` | Ice Gate | 3 | 31 m | ice sheet, closing gate, turn, jump over the first ice channel |
| 26 | `frost-26` | Ice Cave | 4 | 35 m | glacier tunnel, turn, bumper before the green |
| 27 | `frost-27` | Crevasse | 4 | 38 m | jump over a real crevasse, bridge over the frozen channel, banked turn, ice gap |
| 28 | `frost-28` | Snowball Slope | 5 | 47 m | half-pipe, rolling snowball, steps down, jump over ice, sliding block |
| 29 | `frost-29` | Frost Loop | 5 | 46 m | elevated bridge with a boost pad into the loop, swinging ice ball, chasm before the funnel |
| 30 | `frost-30` | Avalanche | 6 | 49 m | fork (ice cave or jump the crevasse), teleporter, bumper, jump over ice, funnel |
| 31 | `mars-31` | Long Jump | 3 | 34 m | two wide jumps over the first chasms with a banked turn between them |
| 32 | `mars-32` | Crater Rim | 4 | 37 m | two banked curves along the crater rim, jump over the chasm, half-pipe into the green |
| 33 | `mars-33` | Twin Loop | 5 | 42 m | boost pad into the first loop (radius 1.3 m), turn, second boost into the second loop (radius 1.5 m), jump |
| 34 | `mars-34` | Canyon Bridge | 4 | 43 m | bridge deck over the chasm under it, steps down to the lane, jump |
| 35 | `mars-35` | Base Tunnel | 5 | 47 m | fork (base tunnel or jump the chasm), spinning radar arm, bumper, last jump |
| 36 | `mars-36` | Olympus | 6 | 53 m | jump over the first chasm, boost into the loop, fork whose side branch jumps the second chasm, teleporter, funnel |

- **Pirate Bay:** sand around a turquoise lagoon, a ship as the hero prop,
  palms, barrels, a cannon and a treasure chest. Brass inlays trace the bends
  of the green felt. Beyond the shore, sailboats bob in front of stilt houses
  and a striped lighthouse. Surrounding
  sea life patrols the lagoon around the island: reef and hammerhead sharks (with
  dorsal fins breaking the surface and wake rings), sea turtles, manta rays, a
  surfacing whale with blow puffs, moon jellies and tropical fish schools that
  scatter when sharks pass. A warm
  white sun from above, a light aqua haze and a turquoise-to-light-blue sky with
  soft drifting clouds.
- **Jungle Temple:** a carved stone head as the hero prop, totems, torches, lianas,
  ferns, a waterfall, a sun wheel and a stone gate. Jade lanes stand out against
  dark moss and clay. Across the lagoon, waterfalls spill from the forested
  cliffs beside stepped shrines.
- **Moon Station:** the island floats in space above a starfield with a Milky Way
  band, twinkling stars and occasional shooting stars. The Earth hangs in the sky
  with drifting clouds, an ocean glint and city lights on its night side.
  Ring stations and satellites flank the violet lanes and lunar craters. A habitat
  as the hero prop, a dish antenna that turns, a rover, solar panels, landing pads,
  neon posts and craters. There is no open water: a ball that falls over an open
  edge or into a pit leaves the course and counts as out of bounds.
- **Ember Caldera** winds between red maples, lantern gates and pagodas.
  Follow the jade lane past the cinder cone. Molten currents flow between the
  basalt columns, and dropping into lava costs a penalty stroke.
- **Glacier Crown** overlooks a turquoise fjord. Snowy spruces shelter the
  chalets and a striped lighthouse looks out over the floes. The dark teal lane
  crosses ice channels and open crevasses. Falling into a dry crevasse counts
  as out of bounds.
- **Tharsis** traces a blue route through a research station with glass habitats,
  launch pads, solar arrays and dishes. The red mesas stand above a distant
  canyon floor. The chasms are dry and out of bounds. Gravity is 3.71 m/s²,
  so the ball stays in the air almost as long as on the moon.

In all six worlds, pairs of gold chevrons at the edges mark take-off and two
mint bars show the landing. These are painted guides. Only a boost pad in
the centre of the lane accelerates the ball.
- **Island:** the island surface runs 6 cm under the lane, also over hills and
  steep bends. The gaps under the jumps are a trench of water on Pirate Bay and
  Jungle Temple, lava on Ember Caldera, ice water on Glacier Crown and a chasm
  without liquid on Moon Station and Tharsis. Ponds are their own
  water surfaces over a hollow, not a trench down to the sea.
- **Track pieces:** straight, curve, banked curve, ramp with a jump, hill and
  dip, steps, funnel, tunnel, bridge, fork with two routes, plaza, and on the moon,
  Ember Caldera, Glacier Crown and Tharsis a loop and a half-pipe. Elevated pieces stand on supports, and a thin metal shell
  closes the outer side of the loop (the floor has no back face, which the game hides).
- **Rails:** each world has a trim along its rails: wooden planks with posts (Pirate Bay),
  stone blocks with joints and moss (Jungle Temple), panels with clamps and a neon strip (Moon
  Station), basalt blocks whose joints glow faintly (Ember Caldera), stone blocks with frost
  on top and rime in the joints (Glacier Crown), and metal panels with rust-dark seams that
  glow amber (Tharsis). The collision rails are part of the course GLB and hidden at runtime.

### Mechanics and moving obstacles

- **Bumper:** a solid barrel (Pirate Bay), a neon pylon (Moon Station) or a
  drum of the world's material (stone on Ember Caldera and Glacier Crown, metal on
  Tharsis) that kicks the ball away at a minimum speed.
- **Boost plate (Moon Station, Ember Caldera, Glacier Crown, Tharsis):** a glowing
  plate that lifts the ball to a given speed in its direction once per entry (9 m/s
  on the moon and on Tharsis, except the second plate on `mars-33`, which lifts to
  11 m/s; 12 m/s on Ember Caldera and Glacier Crown). A loop
  needs one shortly before it.
- **Teleporter:** a ball entering the ring or hatch reappears at the exit (a
  barrel, an idol arch, a transporter pad with a spinning ring) and keeps a
  minimum speed. They are mostly shortcuts.
- **Cannon (Pirate Bay):** captures a ball that rolls into it, holds it for a
  moment and fires it along an arc onto a target spot.
- **Moving obstacles:** swinging anchor and logs, drawbridge, stone and
  bulkhead doors, a rolling boulder and the radar arm; the newer worlds add a
  sliding block, a lava bomb and an ice ball on a pendulum, a rolling snowball and
  a second radar arm. They are periodic with one
  shared cycle per course, follow the physics time (also under reduced motion) and
  are drawn from exactly the shape that collides.
- **Gravity:** Moon Station uses 4 m/s² and Tharsis 3.71 m/s². A full strength putt still rolls 28 m
  on flat felt, but the ball stays in the air much longer. A gap that needs full
  strength on Earth is cleared with a gentle putt on the moon (the shortcuts of
  holes 15, 17 and 18, a canyon jump, a long jump and the half-pipe, want strengths
  of about 0.3 to 0.5), and a harder one flies over the landing. The aim preview shows the flight path. On Tharsis a ramp would carry a firm
  shot over the whole course, so the finale takes its first jump off a level ledge. Inside
  a loop or on a steep half-pipe wall the ball glides without rolling friction.
- **Sparks and sound:** boost, teleporter and cannon have their own sounds and
  spark bursts; a bumper kick has its own cue and flash, and a cannon catch plays a
  short capture cue.
- **Lighting:** an environment map is built once per world from its sky, with one
  shadow-casting sun limited to the island and a rim light in every world.
  Pirate Bay and Jungle Temple retain cool fill light in rain and at night.
  The renderer uses Neutral tone mapping; exposure is set per world.
- **Water:** on Pirate Bay and Jungle Temple, one open water disc centered on the island with superellipse lagoon depth, shallow caustics, two-layer wave normals, directional sun glints on high quality, and fog at its rim. A shore strip (`water-shore`) has an animated organic foam edge. On Ember Caldera the same disc is lava: self-lit crust plates with bright seams and no sky mirror or glints; on Glacier Crown it is ice water: milky plates with white frost ridges, again without mirror and glints. Moon Station and Tharsis draw no water disc at all.
- **Motion in the scene:** on medium and high, palms, ferns and grass sway, sails
  and flags ripple, torch and lamp flames flicker, and the dish turns. On every
  tier, the flag on the pole waves and the teleporter rings turn, unless reduced motion is on.
  Small scatter props (critters, pebbles) are hidden on low.

### Mascots on the Jungle Temple

The six Jungle Temple holes (7 to 12) carry two Desktop pets as trackside
mascots: **Kroko** the crocodile and **Rexi** the T-Rex. They are the bundled
Desktop pet models (`/3d/pets/kroko/model.glb`, `/3d/pets/rexi/model.glb`) with
the curated stationary spectator motion packs Aura Drift uses
(`/3d/aura-drift/pets/<pet>.json`). Nothing here writes those assets.

- They are runtime objects, not part of the Blender course build: the spots come
  from the manifest of the loaded hole, not from the generator.
- A spot is beside the lane, never in it: at least 1.05 m (half the lane plus its
  rails) plus the body radius away from the main route **and** from every branch of
  it, on the island (the body reaches past the shore), clear of the solid props
  (a totem, a pillar or the temple head keep the whole body away; ground cover
  like ferns and ground tiles may lie under the feet) and 1.2 m plus both radii away
  from the other mascot.
- The height comes from the loaded course: a ray against the visible meshes of the
  course GLB finds the ground, so a pet never floats over a slope or sinks into a
  pond. A spot that lands in water or under a bridge takes the next candidate.
- Kroko stands 1.7 m high, Rexi 2.6 m; both face the lane.
- They react to the ball: an idle loop, a greeting under 7 m and a cheer under
  3.5 m. Reduced motion freezes the skeleton.
- At most one mascot is drawn on low and the two nearest ones on medium and
  high, within 70 m of the camera; the far ones stay loaded but leave the frame.
  A mascot never casts a shadow, the course sun would have to draw it a second time.
- `scene.stats().mascots` reports `{loaded, failed, total, visible, animated,
  folders, spots}`.

## Weather and time of day

Pirate Bay, the Jungle Temple, Ember Caldera and Glacier Crown simulate weather
and a time of day; Moon Station and Tharsis do not. The switch **Weather & time of day** in Settings turns the
simulation off and on, also in the middle of a round. With it off, every hole
keeps the plain look of its world and the ball rolls as it always did.

Every round draws one seed, and the seed fixes the weather of every hole: the
kind (clear, cloudy, rain, storm), the clock, the wind, the wetness of the lane
and the puddles. All players of a round share the seed, so they play the same
sky and the same puddles, and a resumed round keeps them. The weather changes
on every hole and the clock advances (the night passes faster than the day), so
a round moves from morning through dusk and night and back into daylight.

Rain and storm wet the lane. Wet grass rolls shorter (a soaked lane takes about
a quarter of the roll), and puddles form on flat grass and sand beside the
route, never on bridges, rails, slopes, the tee or the cup. A firm shot that
crosses a puddle loses about a quarter of its roll, a slow putt stops in it, and
a ball at rest in one comes out with a light tap. Wind only turns the flag and
slants the rain; it never touches the ball. The aim preview and the estimated
roll distance in the power meter follow the wetness and the puddles. On Ember
Caldera the same four kinds fall as ash (ash and ash storm) and on Glacier Crown
as snow (snow and blizzard): only the colour, length and speed of the streaks
change. Ash and snow never wet the lane and never form puddles, so the ball rolls
the same in every kind there.

The plaque names the weather and the clock, the hole banner repeats it, and the
lane map draws the puddles. Reduced motion hides the streaks (rain, ash and snow)
and the lightning; the puddles and their braking stay.

## Intro flight

Loading a course flies the camera along its lane, from the tee to the cup, 2.2 m
behind and 3.2 m above the path while it looks 2.5 m ahead. It then settles into
the normal overview. The flight takes 0.35 s per metre of lane, between 2.5 and
6 s. Reduced motion skips it, and the overview appears at once.

Any of these ends the flight at once, in the overview pose:

- a pointer press on the stage (the press still counts for aiming),
- the mouse wheel,
- any key press (the key still counts for the game),
- a camera drag,
- a stroke or `focusBall()`.

A turn framing queued during the flight runs after it.

The overview pose adapts to the size of the course. A small island keeps the fixed
view of the tee-to-cup midpoint. The camera frames larger islands by the
playable area from up to 90 m away. On all 36 holes it fits the routes,
raised loops and forks to the window. The optional aiming camera looks 3.4 m
ahead of the ball so that the landing stays in view. In the first three worlds,
nearby decorations that block the ball disappear in close view and return as
you move the camera away. A small ring tracks the ball behind fixed cover
such as a tunnel or the shell of a loop. The shadow camera, the water disc
and the fog follow the island size, and the fog thins with the camera distance so
the lane stays as clear as on a small course. The shadow camera is centred on the
island and its half-width is the larger island half axis plus 1.5 m (9 m on the small
islands, 24.1 m on mars-36), and the 1024 or 2048 px shadow map is spread over that box.
Measured against the shipped geometry, the box holds the whole playable floor of all 36
courses with at least 1.9 m to spare for any sun direction, and its near and far planes
clear the geometry by at least 14.9 m. It is tight at the rim: with the sun direction of
the look, 12 courses have a few vertices of the shore strip or the island edge up to
1.0 m outside the box (the largest on frost-29 and mars-35), and at another time of day
the rim of a weather world can reach 1.8 m outside it, so a shadow at the very edge of
an island can be missing.

## Effects

- **Particles:** sand dust and a sand plume from a rolling ball on sand, water
  splashes with a ring, wood splinters on Pirate Bay, stone dust on Jungle
  Temple, Ember Caldera, Glacier Crown and Tharsis, sparks and dust on Moon
  Station, and ambient glints (Pirate Bay), fireflies (Jungle Temple), drifting
  dust (Moon Station and Tharsis), embers rising from the lava sea (Ember
  Caldera) or falling snow (Glacier Crown) per world.
- **Ball trail:** a band in the player's colour behind a ball that moves faster
  than 0.6 m/s. It is on medium and high only.
- **Ball marking & putter:** a ring round the ball's equator, a pole dot, and subtle dimple shading on a glossy ball make the roll clearly visible, grounded by a height-aware contact shadow on every quality tier. The putter swings with a backswing and follow-through on each stroke (unless reduced motion is active).
- **Cup celebration:** confetti in the world colours, a gold ring that spreads over
  the green in 0.8 s, a glitter column and a flag that waves hard for about 2 s.
- **Flag:** the cloth opens while the ball is within 1.8 m of the cup and closes
  again beyond 2.2 m. A near miss opens it briefly.
- **Hole-in-one:** three rockets around the cup and a camera orbit of about 2 s,
  on top of the usual celebration (not under reduced motion).
- **Obstacles:** a bumper kick flashes a gold ring and throws sparks, a cannon that
  takes the ball sends sparks, and a hard hit on a wall shakes the camera a little.
- **Impacts:** particles follow the surface: wood chips on wood, stone dust on
  stone, sparks on metal, and a light puff on grass and sand.
- **Out of bounds:** a dust puff marks where the ball left the course. If the same
  player plays on after the penalty, the ball pops in at its lie and the rest
  marker at the lie breathes a little.
- **Camera after a shot:** the view glides onto the ball in 0.4 s and keeps the
  viewing direction and any zoom the player chose. The focus button still returns to
  the 3 to 8 m close-up.
- **Win fireworks:** three rockets over the island at the end of the round, with
  confetti from three points.

## Reduced motion and graphics quality

Reduced motion follows the OS/Desktop preference or the game's checkbox. It
disables:

- the intro flight and camera turns (framing jumps to the end pose), the glide
  after a shot, the hole-in-one orbit, the camera shake and the ball pop,
- decorative particles, confetti and fireworks (the rings stay),
- the gold ring's growth (it fades in and out at a fixed size) and the pulse of
  the cup glow while aiming,
- sway, flicker, the dish, the teleporter rings and the waving of the flags (a
  flag near the cup still opens, without waving),
- the travelling aim dots and the breathing rest marker,
- the animation of the water, the sky and Pirate Bay's sea life (creatures stay
  visible on `medium` and `high`, frozen in pose),
- the mascots of the Jungle Temple: they stay visible and keep their pose.

The ball trail stays, because it only follows the ball. Obstacles keep moving,
since that is gameplay.

Graphics quality can be set to low, medium or high; automatic starts at medium.
Automatic drops to low after a two-second sample below 38 FPS (not sooner than
6 s after the last change) and returns to medium after ten seconds at 55 FPS or
more, and at least 12 seconds after the last change.

| | low | medium | high |
|---|---|---|---|
| Pixel ratio | 1 | up to 1.5 | up to 2 |
| Shadows | none (blob shadow under the ball) | 1024 px, PCF | 2048 px, PCF |
| Bloom | off | on, third resolution | on, half resolution |
| Environment map | on | on | on |
| Sky | gradient, sun, Earth; no clouds, twinkle or shooting stars | + clouds, shooting stars | + colourful star twinkle and sparkles |
| Water | static gradient and shore foam | animated | + glints |
| Scatter props | off | on | on |
| Sea life (Pirate Bay) | off | medium (10 sharks, 6 schools, turtles, mantas, whale, jellies) | full (15 sharks, 11 schools, turtles, mantas, whale, jellies) |
| Mascots (Jungle Temple) | 1 nearest | 2 nearest | 2 nearest |
| Sway, flicker, dish | off | on | on |
| Particles (max per pool; confetti: half) | 60 | 160 | 320 |
| Ball trail | off | on | on |

Flags and teleporter rings move on every tier unless reduced motion is on, and haze
and the Jungle Temple silhouette are drawn on every tier.

## Sound and accessibility

Audio starts only after a pointer or keyboard gesture. No audio context is
created and nothing is fetched before that gesture. Music starts at 20% and
effects at 65%. Zero and mute survive reopening; the volumes stay in the
existing `aurago.desktop.minigolf.settings.v1` key.

Seven looping music tracks (`menu`, `pirate`, `temple`, `moon`, `volcano`,
`frost` and `mars`) play from decoded buffers and loop without a gap. Four are
CC0 recordings; the `volcano`, `frost` and `mars` tracks are generated locally
with YuE2 Studio and their licence is unverified. A world change crossfades over 1.8 s,
and the cup, cannon and win sounds briefly duck the music. Each world plays its
own track and ambience. The tracks run from 17 s (`menu`) to 193 s (`mars`)
before they loop.

Effects are recorded CC0 samples with variants, a random pitch (±6%) and a
random volume (±15%); the same variant never plays twice in a row. Effects are
panned from the ball's screen position. Rolling loops follow ball speed and
surface: a soft loop on grass and sand, a hard loop on wood, stone and metal.
Impacts are chosen by material and strength. The cup plays a rim sound, one to
four rattles and a soft landing; a fast ball rattles more and louder. Splash, cannon, boost, teleporter and strike
are sampled too, and each world has its own win jingle. At most 20 voices play
at once.

Interface clicks and world ambience are synthesized locally: waves and gulls on
the pirate world, insects and birds on temple, a hum with beeps on moon, a lava
rumble with vent thuds and hisses on volcano, cold wind with ice cracks and a
chime on frost, and a thin dust wind with pebble ticks and an antenna ping on
mars. The event cues (bumper, cannon capture, near miss, grade
tones, new best and turn) are synthesized too, and so are the clicks for cards,
tiles, switches and selects.
Effects and ambience send into a reverb built from a locally generated impulse
response for each world, and a limiter sits on the master bus.

Minimizing or hiding the browser tab pauses simulation and audio. Pause also
freezes the current shot. Its level fades out over about 0.12 s, then the sound
effects, rolling and ambience stop and the audio context is suspended, so music
resumes where it stopped. Closing releases
rendering, physics and audio resources.

Nothing is loaded from outside: the sound pack ships with the web resources, and
there is no CDN, SoundFont or external stream. The in-app credits list every
track and source with its licence; sources, authors, licenses and hashes are in
[`assets/minigolf/audio/README.md`](../assets/minigolf/audio/README.md).

Reduced motion also sets the `data-reduced` flag on the app root, which disables
CSS transitions. Gameplay obstacles keep moving.

## Assets and builds

Blender 5.3.0 generates the original scenes, props and collision data from
`assets/minigolf/`. The pirate, temple and moon prop kits retain their original
glTF exporter (5.2.40). All courses and the other kits use Blender 5.3.0.
The runtime files are under
`ui/3d/minigolf/`:

- `course-01.glb` to `course-36.glb`, one self-contained GLB per hole,
- `props-pirate.glb`, `props-temple.glb`, `props-moon.glb`, `props-volcano.glb`,
  `props-frost.glb` and `props-mars.glb`, one prop kit per world,
- `previews/<look>.webp`, one menu preview per world,
- `manifest.json`, the compact course, kit and world index,
- `models-v1/`, the optional Tripo model pack (31 GLBs, `manifest.json`, `NOTICE.txt`
  and `AGENTS.md`),
- the audio pack under `audio/`.

Authoring scenes are not included in the web resource archive. All models use
metres, Y up, and a 0.16 m sphere collider.

Each course GLB holds the visible floors (one `floor-<kind>` node per floor kind, for
example `floor-felt`, `floor-sand` or `floor-metal`, with the extra `aurago_collider`
`grass` or `sand`), the cup floor (`floor-cup`), the collision rails (`rail-wood`,
`rail-stone` or `rail-metal`, hidden at runtime), the rail trim (`rail-trim`), the
shore strip (`water-shore`), the flag, the ball and putter templates, the moving
obstacles (`obstacle-<id>`) and the spinning teleporter rings (`mechanic-<id>-ring`,
extra `aurago_spin`). Everything else (the island with visible strata, the tee ring,
the cup rim, the hole number, the static mechanic parts, the dressing) is merged into
one `scenery-<material>` node per material. A course has at most 32 mesh nodes
(40 in the three worlds added later).

Placed props are not in the course GLB. They come from the world's kit: the
manifest lists each course's placements as `[name, x, y, z, yaw, scale]`, and the
game draws each primitive of a prop with one `InstancedMesh`.

On holes 1–18 the renderer builds all offshore or orbital scenery in a single
mesh from the island outline and hole number. It needs no additional downloads.
The boats and waterfalls share the animation clock and pause with reduced motion.

The 12 landmarks, trees and rock formations on holes 19–36 come from the
Blender kits. Each course has its own layout of groups around the route. The
background ridges and offshore formations share a single mesh. A second draw
call adds the lights and wisps around the landmarks. Low detail and reduced
motion keep the lights steady and stop the wisps and sparks.

### Model pack (Tripo)

31 props of five kits are replaced by Tripo-built models from the optional pack
`ui/3d/minigolf/models-v1/`: the pirate shell, skull rock and rock, the temple
bush, rock, pebble cluster and islet, eight props of Ember Caldera (cone, basalt,
lava rock, obsidian, geyser, brazier, ash bush, pumice), eight of Glacier Crown
(glacier, icicle, ice crystal, pine, ice arch, igloo, snowman, frozen rock) and
eight of Tharsis (lander, dome, crater, boulder, rock arch, dish, mast, RTG).
Each GLB carries
the kit node name and the kit material contract, so the game loads the pack beside
the kit and swaps the node of the same name; the kit's prop info (tags, spin,
radius) is handed over to the replacement. The models are fitted to the footprint of
the prop they replace (the radius is never larger, the height at most 1.5 times),
so the placement rules and the collision of the courses do not change. The moon
keeps its kit props. Without the pack, or when a model fails to load, the kit prop
stays; `stats().pack` counts the props the pack has swapped since the scene was created (it
adds up over the kits of one session: 3 after Pirate Bay, 7 after the Jungle Temple, 15
after Ember Caldera, 23 after Glacier Crown, 31 after Tharsis). The models are not
MIT, their provenance is in `assets/minigolf/models/`.
`TestDesktopMinigolfModelsBrowser` (with `AURAGO_RUN_BROWSER_SMOKE=1`) loads Pirate
Bay, the Jungle Temple, Ember Caldera and the Moon with the pack and then a course
without it.

The temple waterfall is a prop of the temple kit: a mossy rock wall with a
carved channel, a translucent sheet of water with many overlapping streaks,
white water rolling over the lip and churning at the foot, and a rippling pool.
Its water carries the material extra `aurago_flow` (metres per second); the game
draws such a material as a thin, double sided sheet and scrolls the foam
filaments down it, so the fall moves instead of standing still.

The collision is read from the course GLB itself: the game collects the
nodes with `aurago_collider`, welds the vertices of each surface and feeds them to
Rapier, so physics and picture come from the same Blender geometry and nothing is
listed twice. The manifest only carries a SHA-256 over the welded meshes
(`collision.digest`), which the generator (Python) and the game (`minigolf-collision.js`)
compute identically and the asset test compares. A GLB without a readable grass floor
fails to load. The meshes include real cup openings and stay independent of visual
effects. The isolated renderer uses Three.js 0.187.0 and Rapier 0.21.0 with 120 Hz
fixed physics updates, continuous collision detection and bounded catch-up work.
The ball rolls with its own model instead of Rapier contact friction: a
constant plus a speed-proportional deceleration per floor surface, rolling
spin from launch, rails that bounce (wood 0.78, stone 0.82), trimesh
internal-edge fixing and a 5 mm contact skin so seams do not brake the ball.
The aim preview re-simulates the shot in a cloned physics world with the same
rolling code. Each course sets its own gravity (`gravity`, 9.81, 4.0 or 3.71 m/s²); launch speed and
rolling resistance are unchanged, and metal rails bounce with restitution 0.80.

Menu previews are 640×360 Cycles renders, at most 80 KB each (this build 23,138 to
36,494 bytes), rendered from the showcase holes `pirate-04`, `temple-09`, `moon-18`,
`volcano-21`, `frost-29` and `mars-33` and framed on the playable area. They are not bit-reproducible, so they are built
separately from the course and kit build (`--only previews`).

### Generator

The generator is `assets/minigolf/generate.py`, a thin CLI over the `kit/` package
(see [`assets/minigolf/README.md`](../assets/minigolf/README.md) for the module map).
Run it from the repository root with Blender 5.3.0:

```powershell
& 'C:\Program Files\Blender Foundation\Blender 5.3\blender.exe' --background --factory-startup --python assets/minigolf/generate.py -- --only kits,courses
& 'C:\Program Files\Blender Foundation\Blender 5.3\blender.exe' --background --factory-startup --python assets/minigolf/generate.py -- --only kits
& 'C:\Program Files\Blender Foundation\Blender 5.3\blender.exe' --background --factory-startup --python assets/minigolf/generate.py -- --only courses --course 7
& 'C:\Program Files\Blender Foundation\Blender 5.3\blender.exe' --background --factory-startup --python assets/minigolf/generate.py -- --only courses --course 7 --save-blend
& 'C:\Program Files\Blender Foundation\Blender 5.3\blender.exe' --background --factory-startup --python assets/minigolf/generate.py -- --only previews
```

- `--only kits,courses` (the default), `kits`, `courses`, `previews` or `all`.
- `--course N` (1–36) rebuilds one course and patches its manifest entry; a full
  build must exist first.
- `--save-blend` writes `assets/minigolf/build/aura-golf.blend` (git-ignored). It is
  allowed only with `--course N`, because a full run deletes each course after its
  export.

Use `--only courses` to rebuild all 36 courses while retaining the current kits.
Compare the manifest entries and GLB hashes against individual `--course N` runs.
On Windows a transient file lock can abort one export. Run the command again.

Generator output is deterministic. Randomness comes only from seeded
`random.Random` and Blender's noise, the bakes run on the CPU with a fixed seed and
sample count, and the colours are rounded to 8 bits. Each course is deleted after
its export, so no node or mesh name carries a Blender counter (`scenery-matte.001`),
and `--course N` in a fresh process writes the same file as the full run. The
acceptance check runs the build twice and compares the GLB and manifest hashes.

### Budgets

The asset test (`scripts/test-minigolf-assets.mjs`) is the authoritative check.
The generator fails earlier for primitive and material limits.

| Item | Limit | This build |
|---|---|---|
| Runtime package (everything under `ui/3d/minigolf/`) | ≤ 64 MiB | 52,478,443 bytes |
| Model pack (`models-v1/`, model GLBs) | ≤ 4 MiB (checked by `scripts/test-minigolf-models.mjs`) | 2,749,976 bytes (folder with manifest and notice 2,768,027 bytes) |
| Course GLB, first three worlds | ≤ 1.25 MiB and ≤ 36,000 triangles | largest 1,203,448 bytes (moon-18), most triangles 34,227 (temple-12), 498,050 triangles in all |
| Course GLB, worlds added later | ≤ 1.5 MiB and ≤ 44,000 triangles | largest 1,503,132 bytes and most triangles 40,028 (mars-36) |
| Mesh nodes per course GLB | ≤ 32 (later worlds 40) | enforced |
| Manifest (`manifest.json`) | ≤ 384 KB | 290,220 bytes |
| Kit GLB per world | ≤ 3 MiB and ≤ 60,000 triangles | pirate 1,771,100 bytes (46,745 triangles), temple 1,749,584 bytes (56,602), moon 1,489,072 bytes (41,584), volcano 1,428,516 bytes (40,716), frost 1,116,288 bytes (34,092), mars 1,169,516 bytes (37,306) |
| Single prop | ≤ 15,000 triangles (hero ≤ 20,000) | the temple head, the hero, has 16,444 |
| Primitives per prop | 3 (hero 4) | enforced by the generator |
| Materials per world kit | 8 | enforced by the generator |
| Placed props per course | ≤ 220 (later worlds 260) | enforced (largest 198, pirate-06) |
| Route length | 10–35 m (later worlds 10–55 m) | 12.0 to 53.7 m (pirate-01, volcano-24) |
| Par | 2–5 (later worlds 2–6) | 2 to 6 |
| Island half axis | ≤ 20 m (later worlds 24 m) | largest 22.6 m (mars-36) |
| Menu preview | ≤ 80 KB, 640×360 WebP | 23,138 to 36,494 bytes |
| Music (`audio/music/`) | ≤ 6 MiB (checked by `scripts/build-minigolf-audio.mjs`) | 6,086,465 bytes |
| Sound effects (`audio/sfx/`) | ≤ 2 MiB | 443,892 bytes |
| Audio manifest | ≤ 128 KiB | 27,107 bytes |
| Game bundle (`ui/js/vendor/minigolf/game.esm.js`) | ≤ 6 MiB | 5,481,033 bytes, enforced by `scripts/build-minigolf.mjs` |
| Frame rate per quality tier | at least P2 on the same machine | previous benchmark below |

The 36 course GLBs total 33,961,304 bytes, the manifest is
290,220 bytes, the six kits total
8,724,076 bytes, the course triangles total 1,054,671, the model pack holds 31
models with 2,749,976 bytes, and the audio pack 6,086,465 bytes of music and
443,892 bytes of sound effects.

### Load time and memory before the landscape update

The following measurements predate the landscape changes on all six worlds. They
remain a baseline for comparisons on the same renderer.

Measured on all 36 courses in one headless Chrome session (1280×760,
`AURAGO_RUN_BROWSER_SMOKE=1`, software renderer without a GPU, automatic quality, which
settles on `low`): the time from the click on Start until the course reports its first
rendered frame. The session loaded the courses one after another through the normal
menus, so the heap figures include what the kits and the pack models of the earlier
courses left in the caches.

| World | Load time | JS heap after load | Triangles drawn | Draw calls | Props |
|---|---|---|---|---|---|
| Pirate Bay | 9.8–12.6 s (median 11.1 s) | 25–30 MB | 70,310–141,883 | 40–50 | 16–31 |
| Jungle Temple | 12.9–13.8 s (median 13.2 s) | 30–39 MB | 93,385–189,574 | 42–49 | 22–38 |
| Moon Station | 7.0–12.9 s (median 7.6 s) | 38–41 MB | 69,911–115,248 | 43–59 | 19–37 |
| Ember Caldera | 9.8–10.5 s (median 10.0 s) | 38–44 MB | 67,651–74,823 | 40–45 | 16–21 |
| Glacier Crown | 9.8–11.3 s (median 10.1 s) | 43–46 MB | 65,461–90,049 | 40–45 | 19–26 |
| Tharsis | 7.6–10.5 s (median 8.5 s) | 42–46 MB | 87,597–131,549 | 38–43 | 29–50 |

- All 36 courses: 7.0 to 13.8 s, median 10.1 s. The slowest is `temple-08` (13.8 s), the
  fastest `moon-16` (7.0 s), and the largest course file (`mars-36`, 1,503,132 bytes)
  loads in 8.7 s.
- The JS heap after a forced collection grew from 23 MB in the menu to 46 MB after the
  last course and stayed between 42 and 46 MB over the last 18 courses. One course adds
  1 to 7 MB while it is loaded and releases most of that when it is left; the baseline
  creeps up because the kits and the pack models stay cached for the session.
- A frame draws at most 189,574 triangles in 59 draw calls (`temple-12`); the renderer
  holds 52 to 179 geometries over the session for the same reason.
- Repeated on the eight largest islands with the `high` preset (2048 px shadow maps,
  device pixel ratio 2): 10.4 to 16.7 s to the first frame, and 205,150 to 647,744
  triangles in 93 to 108 draw calls per frame (`temple-12` is the largest).
- These numbers come from a software renderer on a machine that was doing other work at
  the same time. They are not comparable with the benchmark below and are not hardware
  acceptance.

### Benchmark

Measured with `AURAGO_MINIGOLF_BENCHMARK=1` at 1920×1080, over 240 frame intervals
per quality tier, on the last course loaded by the browser test. P2 and P3 were
measured on the same machine in the same session (Intel UHD Graphics through
ANGLE/Direct3D11, headless Chrome in a remote desktop session), three alternating
runs each; the table shows the means. P2 measures `night-18` from the P2 build, P3
measures `moon-18` (the Moon Station finale with a loop, a fork and a funnel).

| Tier | P2 FPS | P3 FPS | P2 / P3 median and p95 frame | P2 / P3 triangles | P2 / P3 draw calls |
|---|---|---|---|---|---|
| high | 52.65 | 52.72 | 19.00 / 19.70 ms, 18.97 / 19.73 ms | 214,546 / 422,952 | 99 / 115 |
| medium | 52.58 | 52.45 | 19.03 / 19.63 ms, 19.07 / 19.73 ms | 214,546 / 422,952 | 99 / 115 |
| low | 50.42 | 49.19 | 18.97 / 19.73 ms, 18.97 / 19.70 ms | 68,323 / 114,126 | 47 / 55 |
| empty page | 52.83 | 53.09 | 18.83 / 19.50 ms, 18.73 / 19.37 ms | | |

- Every tier and the empty page sit on the frame-pacing cap of this session
  (about 52–53 FPS), so the result is parity within noise, not headroom. Median and
  p95 frame times match P2 on every tier; the low-tier mean differs by one frame
  per second, inside the spread of the P2 runs (49.4–52.4 FPS).
- P3 draws about twice the triangles and 16–17 % more draw calls than P2 because its
  dioramas are larger. Headroom on a faster GPU without a frame cap is not measured.

These numbers are specific to this machine and browser. The table was measured on
the three-world build (`moon-18`); the six-world build was not measured again at
1920×1080 on hardware. The benchmark logs them
with `go test -v`; a rerun on other hardware is a separate acceptance step.

### Verification

```
npm run build:minigolf
node scripts/build-minigolf-audio.mjs --check
node scripts/build-minigolf.mjs --check
npm run test:minigolf
npm run test:synth-studio
node scripts/build-ui-bundles.js --check
```

`npm run test:minigolf` runs the model, model pack, look, sea-life, UI, physics, collision,
asset, course and audio checks, all without environment variables. The model pack test
(`scripts/test-minigolf-models.mjs`) checks the manifest filter, the node swap and the kit
loader, and the pack files against the manifest (bytes, SHA-256, triangles, node name,
material extras). The look test
(`scripts/test-minigolf-look.mjs`) checks the look table, that the world id is the
look (and that an old world id is not mapped), the quality tiers, the placement
matrix and the intro flight; `scripts/test-minigolf-sealife.mjs` checks Pirate
Bay sea-life paths, shore clearance, dorsal-fin surfacing, shader guards, asset
manifests and runtime lifecycle. The physics test covers gravity, bumpers, boost
plates, teleporters, the cannon, every obstacle kind, the loop prototype and the
seam cases; the collision test reads a small test GLB (hierarchy, transforms,
welding, digest).

The asset test (`scripts/test-minigolf-assets.mjs`) checks manifest version 2 with
36 courses (6 per world, ids `pirate-01` to `mars-36`), the budgets above, the
collision digest of the GLB against the manifest, visible floors and hidden rails,
an open cup, a tee above the floor, `path` and `corridors`, placements against the
island rim and every corridor, a hero at scale 0.9 or more, every kit prop placed in
at least one course, mechanics and obstacles inside `bounds`, a whole-number `cycle`,
unnumbered node names, the kits, the previews and the glTF validator. The course
test (`scripts/test-minigolf-courses.mjs`) plays every course against Rapier with the
collision read from the GLB: an accepted tee shot over grass, obstacles that move with
physics time and a recorded route (at most par + 1 shots) into the real cup.

Both tests read `ui/3d/minigolf` unless the environment says otherwise:

| Variable | Effect |
|---|---|
| `AURAGO_MINIGOLF_DIR=<dir>` | check another asset folder (a scratch build under `assets/minigolf/build/`) |
| `AURAGO_MINIGOLF_PARTIAL=1` | accept a subset of the 36 courses (a course without a recorded route is skipped) |
| `AURAGO_MINIGOLF_SEARCH=1` | course test: search every route anew and print it as a `ROUTES` line (slow) |
| `AURAGO_MINIGOLF_COURSE=<id>` | course test: only this course (id, number or `<world>-<NN>`) |

`node scripts/minigolf-route-search.mjs --dir <dir> --course <id>` searches and
verifies a route for one course while it is tuned. Keep the full precision of the
angles in `ROUTES`: rounding an angle to six decimals can already miss the cup.

Run `TestDesktopMinigolfBrowser` with `AURAGO_RUN_BROWSER_SMOKE=1` for actual
WebGL integration, controls, lifecycle and responsive review:

```
$env:AURAGO_RUN_BROWSER_SMOKE='1'; go test -count=1 -v ./ui -run TestDesktopMinigolfBrowser
```

The smoke loads one course per world through the normal menus (the finales
`pirate-06`, `temple-12`, `moon-18`, `volcano-24`, `frost-30` and `mars-36`;
`AURAGO_MINIGOLF_ALL_COURSES=1` loads all 36, which
takes a good deal longer) and checks each course's look (equal to its world), props and
environment, that the ball rests on the tee floor (the collision from the GLB is in
place), and that the intro flight starts and then ends after `skipIntro`. It reads
the manifest instead of a fixed world list: the audio manifest must carry the menu
track and one track per world, and the start screen must show the full round, one
card per world and Training. On Moon
Station it also checks the starfield and shooting stars and that they follow the motion
preference; the other five worlds must keep a clear sky. The four weather worlds must
show a weather kind, a clock and the seed of the round, Moon Station and Tharsis
none. The headless Chrome used here
reports `prefers-reduced-motion: reduce`, so the smoke emulates `no-preference`
for the first course to see the flight, then resets the emulation. Later loads
under reduced motion must start no flight.

Add `AURAGO_MINIGOLF_BENCHMARK=1` for the 1920×1080 measurements above, and
`AURAGO_BROWSER_ARTIFACT_DIR` for screenshots and the active-play audio statistics.
The AuraGolf browser fixture mutes speaker output while exercising Web Audio.
`AURAGO_BROWSER_MUTE_AUDIO=1` also mutes the Synth Studio browser regressions
(`TestDesktopSynthStudioBrowser`, `TestDesktopSynthStudioAudioBrowser`). The
underrun check has no tolerance; if only that check fails under heavy machine
load, rerun once before suspecting a regression.
Optional browser artifacts belong in ignored `reports/minigolf/`. Render measurements are specific
to the tested browser/GPU; software rendering is not hardware acceptance.

The course tests replay a verified route into every real cup. The optional
`AURAGO_MINIGOLF_SEARCH=1` mode searches for routes after geometry changes;
normal regression runs use the recorded shots instead.

The app is registered through the usual Desktop manifest, lazy module loader,
app routing and disposal map. It has no new HTTP endpoints or server state.
Release and installation use the normal version-bound web asset packaging.
