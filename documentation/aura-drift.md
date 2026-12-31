# Aura Drift

Aura Drift (`aura-drift`, category `games`) is a first-party, offline single-player racing
game for the Virtual Desktop. The default view is true 3D: a Blender-built model kit, a pack of
AI-generated car models, photographic surface sets, a three.js r187 runtime and golden-hour
diorama lighting. A Canvas 2D view remains as the fallback. The
game needs no provider, account, cloud service or external resource at runtime.
The 3D overhaul is specified in `plans/2026-11-06-aura-drift-3d-overhaul.md`; it supersedes
the earlier top-down plan `plans/2026-11-04-aura-drift-racing-plan.md`, which is kept as history.

## Status (read first)

- **The first human play-test happened:** the owner reported that every opponent was slower
  than the player, which made races dull. `aura-drift-ai.js` now shares the player's
  full-throttle ceiling and brakes against the track radius; `scripts/test-aura-drift-balance.mjs`
  pins that parity. Later play-tests tuned steering progression/wheel lock (see "Control feel"
  below) and added post-step impact-scaled barrier deceleration with subtle human-like AI line/pace
  variation and post-wall-hit recovery while keeping vehicle physics identical between player and AI.
  Sound mix, visual taste and the rest of the driving feel are still unverified by a person, and
  nobody has listened to the pack yet. The tests below check contracts and numbers, not enjoyment;
  further tuning waits for more play feedback.
- **The latest overhaul has not been played by a person:** the eight new track layouts, the career
  goals and star times, the car pack, the photographic surfaces, the new light and the racing-line
  AI have passed only the automated checks. The Drift Attack medal thresholds are being recalibrated
  per track.
- **Frame cost is measured on one GPU only:** an Intel Arc B580 at the High tier, 1536×1152,
  during the countdown only: about 13 ms median per frame (about 4 ms JavaScript, 9 ms GPU).
  Nothing has been measured on an integrated GPU, and nothing during a full race.
- **Audio is ElevenLabs generations plus 9 CC0 groups.** Every sound file and all ten songs (menu,
  results and eight race loops) are ElevenLabs generations (sound effects, and the music model
  `eleven_music_v2_5`) made by the account holder under a paid plan; prompts and generation ids are
  pinned in `assets/aura-drift/audio/elevenlabs-masters.json` and `elevenlabs-songs.json`. The only
  exceptions are nine CC0 groups (cow, sheep, crowd cheer, light impact, hay, barrel, forest, machinery
  and desert ambience), pinned in `sources.json`. Own synthesis survives only as the live fallback when a
  sample fails to load, and as one earlier cue mixed into four files. Credits in
  `ui/3d/aura-drift/audio/LICENSE.txt`. Nothing is downloaded at run time.
- **The picture pack, the hero props, the pickups and the living world are in the game** (see Rendering):
  painted driver portraits and weapon icons, eight textured hero props, item boxes, gifts and boost pads,
  night light, cloud shadows and shared gusts.

## Playing

Open **Aura Drift** from the Desktop start menu (Games). The garage has six tabs: career, mode, car,
track, setup and keys (with a scrollable Weapon Arsenal guide for all 27 gadgets). Career comes
first (see Career below). Pick a mode, a car and a track, then start; drag the 3D garage showcase
car to inspect it from any angle or click it to honk and wiggle. While the track tab is open, the stage
shows a large, slowly moving picture of the selected track with its map. Selecting a track applies its
recommended lap count (two laps; every authored layout is about 3.1 to 3.8 km per lap); the Daily
route always runs three laps. The track tab has a **Laps** selector (one
to six) that is active in quick race only, because records are kept per track.

| Input | Action |
| --- | --- |
| Arrow keys / WASD | Steer (left and right), throttle (up), brake and reverse (down) |
| Space | Fire the equipped weapon |
| Shift | Handbrake (controlled oversteer); in the air, spin |
| E or Ctrl | Nitro (refilled by drifting). E is preferred: Ctrl+W closes a browser tab |
| Up / Down in the air | Front flip (up) and back flip (down); Left / Right in the air rolls |
| C | Cycle the camera (chase, high, drone, bumper) |
| Q / B | Look behind (hold for rear-view camera) |
| H | Horn |
| T | Call the marshal back onto the road (not in time trial) |
| P / Escape | Pause and resume |
| R | Restart the current race |

Touch devices get eight on-screen buttons of 56 px, as the quality matrix test asserts; they
cover steering, throttle, brake, fire, handbrake and boost. Focus loss,
window deactivation and tab hiding pause the race and release every held key. Audio starts
only after a user interaction and suspends on pause. A read-only Desktop still allows racing
but does not write settings or personal bests.

Settings (saved per browser): car and livery (eight cars, four liveries each), camera,
graphics tier (auto, low, medium, high, ultra), volume, a separate music trim for the score alone,
mute, reduced motion, weapons on or off, ghost display and voice commentary.

The track camera prints one postcard per race. After the opening seconds it looks for a
jump or a charged drift. After 14 seconds a drive past 20 km/h also qualifies. The print
uses the current 3D or 2D view, shows the speed at exposure, and appears again on the
results screen. The horn can invite a rubber duck into the picture. Occasionally a curious
animal turns up on its own. The window releases the print when you leave or start again.

Three scenes sit beside each circuit, including daily layouts. Local animals queue for a sausage,
weave around cones or take the podium. About a third of the way round, a duck parade or a juggler
puts on a three-act routine. Each finish advances the act for the next race.
Read-only desktops keep discoveries for the current window. Reduced motion holds the cast still.
Spectators at these scenes and in the start-line grandstands respond to the player's driving.
A fast, close approach makes them recoil, a scored slide earns two jumps, and local contact
interrupts the applause. Each audience reacts independently on the race clock.

### Modes

| Mode | Opponents | Weapons | Ranking | Rules |
| --- | --- | --- | --- | --- |
| Quick race (`quick`) | 5 AI (6-car field) | setting | finish | After the first finisher a 45 s sweeper starts; cars still driving when it ends are out |
| Time trial (`time_trial`) | none | never | time | Ghost of your best recorded tape; rescue is refused |
| Cup (`cup`) | 5 AI | setting | points | All eight tracks in sequence; points 25-18-15-12-10-8 for positions 1 to 6; same sweeper as quick race |
| Daily route (`daily`) | 5 AI | setting | finish | Seeded from the UTC date, three laps, same sweeper as quick race |
| Drift Attack (`drift_attack`) | none | never | score | 90 s clock, only style counts; medal thresholds depend on the track (see below) |
| Elimination (`elimination`) | 5 AI | setting | survival | Last place is out at 45 s, then every 30 s; a 5 s warning before each exit |
| Hot Potato (`hot_potato`) | 5 AI | air horn, shield, overdrive only | survival | A bomb is handed on by contact. Starts after 5 s with a 3 s gap; the fuse runs 15 s, shrinking per hand-over to a 10 s minimum; the holder is out on blast; cars within 16 m are shoved; the car that just passed it is immune for 1.5 s |

The weapon setting (Setup tab) switches pickups off in every mode that allows them. Time
trial and Drift Attack never use weapons.

The **Rivals** selector on the mode tab sets the field size from one to five opponents in every
mode that fields opponents (quick race, cup, daily route, elimination and hot potato); it is
hidden in time trial and Drift Attack, which run alone.

Drift Attack medals (bronze, silver, gold) are set per track and are not fixed numbers: the
thresholds are recalibrated as the layouts are tuned. The HUD score bar marks all three during the
run (`race.rules.medals` in `aura-drift-modes.js`); the career event card lists its star goals
before the start.

Time trial shows a live **delta** under the sector boxes: the gap in seconds against a
reference lap, green while ahead and red while behind, with a bar that grows from the centre.
The reference is the running ghost when one is on track, otherwise the player's fastest
completed lap of the race, so lap one has no delta and every later lap does. Both sides are
measured from their own line crossing, which cancels the standing start of lap one. It is
presentation only: the traces are sampled once per HUD render and never written back, and a
lap becomes the reference only when it has samples and beats the stored time.

Every result panel also carries the fastest forward speed of the race (`tally.topSpeed`,
shown in km/h).

### Career

The career is 24 events in four chapters of six, with three star goals per event: 72 stars in
all. Free play is unchanged. Every car, track and mode stays open; the career only adds stars,
chapter marks and ranks. The rules are pure code in `aura-drift-career.js` (no DOM, no
`Math.random`, no `Date`); the chapter map, the event card and the results podium are in
`aura-drift-ui-career.js`.

- **Chapters:** 1 Rookie Series (open), 2 Night Shift (from 8 stars), 3 Survival Season (from 22
  stars), 4 Grand Prix (from 38 stars). The gate counts the stars of all earlier chapters.
- **Ranks** by total stars: Rookie (0), Club Driver (6), Challenger (14), Contender (24), Pro (36),
  Veteran (48), Champion (60), Legend (72).
- **Goals** per event: finish, a place (top 2, 3, 4 or the winner), last car standing after a
  number of seconds, a score (Drift Attack and points), wall contacts, drift chains, a style
  multiplier, cup points, and a time for the time trials. Time-trial goals are derived from
  reference lap times measured on each track (`REF`).
- **Progress:** stars are kept per goal, so a later run can add a star that an earlier run missed.
  The Cup counts only after its last race. Progress is saved in this browser under
  `aurago.desktop.aura-drift.career.v1`; a read-only Desktop saves nothing.
- Track cards (`aura-drift-ui-cards.js`) show a photo of the track with an outline map as the
  fallback. Starting a track card sets its lap count.

### Cars

Power, mass, grip and drag are relative to Vektor (1.00). Each car has one quirk, listed in the
table below; the garage shows a short line about each car.

| Car | Body | Power | Mass | Grip | Quirk |
| --- | --- | --- | --- | --- | --- |
| Vektor | wedge | 1.00 | 1.00 | 1.00 | Slipstream pulls 25 % harder |
| Kobalt | GT | 0.96 | 1.02 | 1.06 | 6 % more grip on wet roads |
| Lumen | muscle | 1.08 | 1.12 | 0.99 | Drift turbo lasts 20 % longer |
| Tundra | rally | 0.92 | 0.92 | 1.04 | 18 % more grip on loose ground |
| Softeis | van | 1.10 | 1.35 | 0.99 | Boost pads last 40 % longer |
| Mähkönig | mower | 0.72 | 0.50 | 1.10 | Smashable things do not slow it |
| Couch-Potato | sofa | 0.90 | 0.72 | 0.98 | Trick points ×1.25, more drift nitro |
| Big Bertha | truck | 1.25 | 1.60 | 1.02 | Mines and shocks push 40 % less; crates and small animals do not slow it |

Tall cars (Big Bertha, Softeis) raise the chase camera and back it off from their manifest
heights, so they do not fill the screen.

The opponents are fixed personalities (proper names are not translated):

| Driver | Car | Character |
| --- | --- | --- |
| Viktor Vollgas | Vektor | Considers right of way a rumour |
| Rosi Rückspiegel | Kobalt | Looks in the mirror more than ahead |
| Bruno Bleifuß | Lumen | Throttle is his answer to everything |
| Heidi Handbremse | Tundra | Drives sideways on principle |
| Ilse Eistüte | Softeis | Hands out ice cream and right of way alike |
| Gustav Gartenzwerg | Mähkönig | Defends his lawn; the track is his lawn |
| Kurt Kanapee | Couch-Potato | Started from the sofa and plans to finish there |
| Dolores Dampfwalze | Big Bertha | Gentle as a grandmother, heavy as a tower block |

### Tracks and biomes

| Track | Id | Biome | Character |
| --- | --- | --- | --- |
| Alpenpass | `alpenpass` | Alps | Switchbacks, cowbells, a drop with a view |
| Wüsten-Canyon | `wuesten-canyon` | Desert | Long straights, heat, sand |
| Neon-Hafen | `neon-hafen` | Neon Harbour | Night, rain, reflective asphalt |
| Salzsee | `salzsee` | Salt Flats | Wide white flats, very high grip |
| Wald-Rallye | `wald-rallye` | Forest | Narrow, muddy, dusk |
| Industrie-Ring | `industrie-ring` | Industrial Zone | Tight and technical between the halls: short straights, quick direction changes, a U-turn before the finish |
| Gletscherpass | `gletscherpass` | Glacier | Ice, snow, low grip |
| Metropolis-Ring | `metropolis` | Big City | City at night, neon, taxis, rain |

Eight biomes, each with its own scenery kit, score arrangement and ambience. The Daily route
generates a seeded layout in one of them.

The Neon-Hafen has two sides of the loop: the quay inside it and the sea outside it, with one
water line (`AD.HARBOUR_WATER_Y`) that the sky module floats its water plane on and the boats
float on. Everything that stands on the ground asks the shared distance field which side it is
on (`AD.groundHeight`), so the cranes and the container stacks stay on the quay, the boats, the
buoys and the lighthouse stay in the water, and nothing hovers above either.
`scripts/test-aura-drift-world.mjs` pins the quay, the sea and the dry ground beside the road.

Every track follows the same rule: props stand on the ground the player sees. The road surface
is 0.4 m above the verge, so a prop lifted to road level hovers over the verge - that is why the
grandstands, hoardings, marshal posts, gnomes, stands and signs are placed with the ground
height and not with the road level. `AD.propHeight` in `aura-drift-props.js` decides the height
and the harbour's admissibility, `scripts/test-aura-drift-props.mjs` pins it for all eight tracks
and the daily layouts.

Bridges: every biome spans the road with a structure of its own - the alpine stone bridge, the
desert aqueduct, the harbour truss bridge, the salt conveyor, the forest log bridge, the
industrial pipe bridge, the glacier truss bridge and the metro viaduct. They are pure scenery:
cars drive under the deck and nothing collides with it. The underside stays at least 12 m above
the road surface, so the chase, high and bumper cameras (3.7 m, 8 m and 1.05 m) pass under it and
the drone camera (46 m) above it. `AD.bridgeProps` in `aura-drift-bridges.js` places one or two
per track over a straight, level piece of road, clear of the start line, curves, ramps, crossings,
pads, the spider's loop and every other piece of furniture; `AD.bridgeSink` grounds the piers on
the rendered terrain. The same test file pins the count, the span, the deck height, the grounded
feet and the clearances.

Animals run across the track at some crossings: cows (Alps, Salt Flats), llamas (Desert, Big
City), crabs (Harbour), sheep (Forest, Industrial Zone) and penguins (Glacier). Sheep, penguins
and crabs count as small animals, which is why Big Bertha plows through them.

They are rigged models with their own clips (idle, walk, trot, flail) from the optional pack
`ui/3d/aura-drift/animals-v1/`; without it the node models of `animals.glb` cross unchanged. A
walking animal's clip rate follows its ground speed, a hit one flails and trots back, and the
Cow Catapult's cow is rigged as well.

### Landmarks and the giant spider

Six landmarks stand beside the road, one per biome. They are scenery: they sit beyond the road
edge, clear of furniture and mascots, and cannot be hit. Glacier and Big City have none.

| Biome | Landmark | Height | Motion |
| --- | --- | --- | --- |
| Alps | Cuckoo clock | 26 m | none |
| Desert | Longhorn skull | 14 m | none |
| Neon Harbour | Sea serpent (stands in the harbour water) | 16 m | bobs |
| Salt Flats | Retro rocket | 36 m | none |
| Forest | Giant snail | 15 m | breathes |
| Industrial Zone | Scrap robot | 30 m | none |

A track with a straight of 2600 m or more gets a second landmark at least 600 m further on. Each
landmark faces the approaching driver. The bob and breathe motions stop with reduced motion.

Every track has one giant spider, with a leg span of 20 m. It lives in the middle of a straight of
at least 240 m that holds its whole loop, away from the start line, the animal crossings, ramps,
pads and trackside furniture. It is one large hazard that never leaves the road (on Neon Harbour
its outer legs reach over the sea wall when it walks the water-side half):

- It walks a loop along the road: a stretch of about 110 m down one half of the road with part of
  its body on that half, a U-turn across the middle at the end, the same stretch back on the other
  half, another U-turn, and so on at a steady walk. The other half stays free, so the player can
  get past by picking the free side; at the U-turns the spider sweeps across the middle for a few
  seconds. Its position is a fixed function of race time, so the ghost meets it exactly as the
  recorded run did.
- The HUD warning slot shows "spider ahead" with the distance when the player approaches the loop,
  once per lap. The AI treats the spider as a moving obstacle and plans its way past like a
  driver: the strip between the legs and the far wall, on the side the spider is not on, at 45,
  38, 30, 24, 18, 13 and 9 m/s. Every one of these is driven forward a fifth of a second at a time
  with that driver's own pace model and checked against the spider's real future (its feet and its
  body where they will stand 0.8 s early, on time and 0.8 s late); the first one that arrives
  clear is the one he takes, so he times his arrival instead of stopping. The strip runs from the
  reach of the legs to a band 0.7 m inside the wall contact line and he drives its middle, with
  0.8 m added to every foot and the body - or half the strip where the road is too narrow for
  that - so a lane he is given is one the touch test clears. In it he holds no more than 0.5 to
  1.2 of his lateral grip (v²κ, by the width of the strip) and brakes for the pass with the grip
  the bend ahead leaves him; a crest that would throw the car caps him at 32 m/s before it while
  he still has to pass the spider. When no way through is clear he stops short of the loop (40 m
  before its end, or short of the far sweep when he is already inside it), in the lane the best
  way through needs, and waits for one to open. He does not overtake inside the loop, backs out
  of a leg stop and is never respawned into the loop. A driver who overestimates the spider (12 %
  of the laps, 30 % for a weak driver, seeded per driver and lap) sees a gap that is not there
  and does not brake.
- Driving into its body slows the car sharply (to about a third of its speed, or half for a heavy
  car), disables the car for about a second and spins it. The car is pushed clear, a popup shows
  "spider hit" and the camera shakes. A bubble shield absorbs the hit. Jumping over it is safe.
  The same car is not hit again for 1.6 s.
- Its eight feet are solid. Each foot is a column of 0.35 m radius at the foot tip of the rig (a
  foot in mid-step swings at most 1.1 m up and still stops a car), and a car that touches one is
  set down beside the column and stopped: no damage, no disable, no "spider hit" popup, no result
  line. The foot lifts on the next step and the car drives on. This holds for the player, the
  opponents and the ghost alike. A car in the air (3.2 m or higher), a cloaked car and a foot
  that is lifted 1.6 m or more are not stopped: after a body hit the spider rears for 2 s and its
  two front leg pairs go up (about 6 m and 3 m), so a car can pass under them. Wherever the gap
  between the body and a leg, or between two legs, is wider than the car, the car fits through.
- A hit adds a "spider hits" line to the results.
- Passing the spider too slowly (`1.5` to `26` m/s within `32` m of the body, while not
  shielded, cloaked, airborne at `3.2` m+, or while the spider is rearing) causes the spider to
  shoot a silk thread onto the car (`spider_web`). The latch immediately cuts forward speed to
  `0.72x` and applies strong exponential braking (`1.25/s`, heavy cars such as Big Bertha resist
  `0.80x`) until strain reaches `1` (throttle, stretching and nitro/overdrive break it faster),
  the car stretches beyond `44` m, `3.4` s elapse, or shield/cloak/jump snaps the thread
  (`spider_web_snap`, `6.0` s cooldown before the same car can be webbed again). Both 3D and 2D
  views draw the taut silk thread, and the HUD shows a `Webbed` bar and popups (`Caught in
  web!` / `Web snapped!`). AI cars use nitro when webbed to break free faster.
- Within `90` m of the trigger car, the spider emits proximity ambience (`spider_ambient`) every
  `5.5` to `8.5` s.
- The ghost car is braked by the spider and any attached silk web identically to the recorded run
  (same deterministic physics, including `v.webbed` in `AD.vehicleState`), so the replay stays
  true without emitting warnings, sounds or tallies.
- Landmarks keep clear of the spider's walking lane.
- Modes that switch animals off also remove the spider.
- With reduced motion the spider still walks its loop and its legs still step: the feet are solid,
  so the drawn legs follow the simulated gait and the rear after a body hit instead of a
  free-running animation.

Landmarks are 3D only. If a model cannot load, it is left out; a missing spider model is replaced
by a simple stand-in shape. The stand-in and the Canvas 2D view place the eight feet with
`AD.spiderFeet` (a foot that is up is drawn pulled in); the model is posed at the same gait phase
and at the same point of its rear clip, so the legs that stop a car are the legs on screen.

### The zombie

Every track has one zombie: the Zombert desktop pet in its VARCO zombie clips, about 3.25 m tall. It
stands on a straight of at least 240 m, clear of the spider loop, the start line, animal crossings,
ramps, pads, the line and trackside furniture. Its place is fixed per track, measured along the
track: `alpenpass` 2080 m, `wuesten-canyon` 1176 m, `neon-hafen` 1011 m, `salzsee` 2436 m,
`wald-rallye` 1978 m, `industrie-ring` 865 m, `gletscherpass` 2615 m and `metropolis` 1677 m.

- It shuffles back and forth over a stretch of about 40 m on one road half, the side picked by the
  seed, halfway between the middle and the edge. Between steps it walks, stands still or turns,
  following a seeded schedule of four gaits (walk, slow walk, twitch walk and drag run) and
  stiff-idle pauses. Its pose is a fixed function of race time, so the ghost meets it exactly as the
  recorded run did.
- A car that closes in on it at 5 m/s or more flings it: it flies up in an arc with the fall clip,
  lies for about a second, gets up and shuffles back onto its schedule. A parked or crawling car does
  not fling it. Jumping over it is safe.
- The car is braked to 60 % of its speed (80 % for a heavy car). It is not disabled or spun.
- A hit scores 150 style points, shows the popup "Zombie bowled over!", gives the camera a small
  shake, bursts and adds a line to the results.
- The ghost car gets the same physics, but no events, points or tally.
- The AI steers around a standing zombie on its half as it approaches.
- While the player is within 80 m, a groan plays every 6 to 9 seconds.
- With reduced motion the zombie still walks its stretch, but its limbs stop animating.
- Modes that switch animals off also remove the zombie (`rules.zombie` follows `rules.animals`
  unless it is set).

If the model cannot load, a simple stand-in figure is drawn. Debug helpers: `AuraDriftApp.debug.zombie()`
and `debug.warpToZombie(metresBefore, speed)`.

### Weapons

Standard crates roll a weapon based on your position in the field (front, middle or back).
Ammo counts shots, cooldown is in seconds and range is in metres. "Hold" weapons keep firing
while Space is held.

| Weapon | Id | Ammo | Cooldown (s) | Range (m) | Hold | What it does |
| --- | --- | --- | --- | --- | --- | --- |
| Oil Slick | `oil` | 1 | 0.9 | 3.2 | no | Slippery puddle behind you |
| Gnome Mine | `gnome_mine` | 1 | 1.1 | 3.2 | no | Dropped behind; goes bang |
| EMP Pulse | `emp` | 1 | 1.4 | 30 | no | Knocks out nearby rivals for a moment |
| Rocket | `rocket` | 1 | 1.6 | 90 | no | Picks a target ahead and follows it |
| Sausage Gun | `mg` | 6 | 0.16 | 68 | yes | Bursts of bratwurst |
| Bubble Shield | `shield` | 1 | 1.2 | 0 | no | Blocks hits for four seconds and repairs a little |
| Rubber Ducks | `ducks` | 1 | 1.4 | 80 | no | Five ducks chase a rival |
| Railgun | `railgun` | 1 | 2.0 | 220 | no | Charges, then a beam; breaks shields |
| Toast Torch | `flamethrower` | 1 | 0.5 | 24 | yes | Fire ahead; melts frost |
| Frost Grenade | `frost` | 1 | 1.2 | 30 | no | Ice patch that freezes cars; flames melt it |
| Air Horn | `air_horn` | 1 | 1.0 | 18 | no | Shoves rivals away and clears projectiles |
| Black Hole | `black_hole` | 1 | 1.8 | 45 | no | Sucks in everything nearby, you included |
| Disco Ball | `disco` | 1 | 1.4 | 20 | no | Rivals wobble in time while steering |
| Boxing Glove | `glove` | 1 | 1.0 | 11 | no | Punches whoever is right in front |
| Harpoon | `harpoon` | 1 | 1.6 | 60 | no | Tows you to the next rival on a rope |
| Cow Catapult | `cow` | 1 | 2.0 | 180 | no | Lobs a cow in front of a rival; she lands softly |
| Cloak | `cloak` | 1 | 1.2 | 0 | no | Three seconds invisible and untouchable, no firing |
| Overdrive | `overdrive` | 1 | 1.2 | 0 | no | Three seconds of nearly double thrust |
| Popcorn Cannon | `popcorn` | 2 | 0.7 | 24 | no | Pops grounded rivals in a forward cone into the air |
| Bubblegum Trap | `bubblegum` | 1 | 0.9 | 4 | no | Drops a pink bubble behind the car. The first rival to burst it loses about half their speed |
| Stink Bomb | `stink_bomb` | 1 | 1.3 | 40 | no | Lobs a green cloud to where the nearest rival will be. Whoever drives through it cannot steer straight, leaks nitro and is slowed; the thrower, a shield and a cloak are immune |
| Nitro Thief | `nitro_thief` | 1 | 1.4 | 34 | no | Hooks a hose onto the car ahead: up to 0.6 of its nitro runs over and it is braked by 12 %. A shield blocks the hose, a cloak hides the car |
| Sticky Bomb | `sticky_bomb` | 1 | 1.5 | 70 | no | Homes in, sticks to the first car it touches and goes off 1.1 s later: 16 damage, half speed, a launch. A shield bounces it; a car in the air is never touched |
| Banana Peel | `banana` | 2 | 0.7 | 3.2 | no | Drops two slippery peels behind; armed after 0.15 s (owner safe for 1 s), spinning anyone who clips one |
| Spring Pad | `trampoline` | 1 | 1.0 | 4.0 | no | Sets a 3-use bouncy pad behind you. Rivals bounce high and take a hit; you launch cleanly |
| Sky Anvil | `anvil` | 1 | 1.8 | 175 | no | Telegraphs a shadow bullseye and slams a heavy anvil down 0.95 s later, flattening cars under it for 1.6 s |
| Shrink Ray | `shrink_ray` | 1 | 1.5 | 95 | no | Fires a homing purple bolt that shrinks a hit rival for 4.5 s with less grip, top drive and collision weight |

The gold parcel in every other crate row opens on contact, even when the weapon slot is full.
Clean laps (finishing a lap without touching a wall) award a `+300` style bonus (outside Drift
Attack), and chaining weapon hits within 10 seconds earns a Road-Rage Hit-Streak multiplier. The
HUD also shows live target lock brackets, brief `HIT!` / weapon-hint indicators and status pills
for mini/squashed debuffs and rear-view mode.
Nitro Soda fills the tank and gives 1.2 seconds of overdrive. Bubble Shield gives 3.5 seconds
of protection. The Pit Fairy can appear on a damaged car and repairs up to 45 damage points.
These parcels appear in Quick Race, Cup, Daily and Elimination when weapons are enabled.

Animals and cows only fly, land and trot off. There is no blood, no gore and no removal of
any character. Elimination and Hot Potato exits park the car and hide it; nothing is gory.

### Tricks

Style points come from drifting, air time, close passes and a few stunts. Flight tricks join a
chain and are banked on landing; ground tricks pay at once.

| Trick | Id | Points | Trigger |
| --- | --- | --- | --- |
| Air Time | `air_time` | 50 + 100 per second | Airborne for at least 0.6 s |
| Barrel Roll | `barrel_roll` | 400 | About a full roll in one flight |
| Double Barrel | `double_barrel` | 900 | Two rolls; replaces Barrel Roll in the chain |
| Front Flip | `front_flip` | 500 | Nose-down full rotation (Up in the air) |
| Back Flip | `back_flip` | 500 | Nose-up full rotation (Down in the air) |
| Flat Spin | `flat_spin` | 350 | Full spin (Shift plus Left or Right in the air) |
| 720 Spin | `spin_720` | 900 | Two spins; replaces Flat Spin |
| Corkscrew | `corkscrew` | 1 200 | A roll and a flip in the same flight |
| Cow Vault | `cow_vault` | 600 | Fly over an animal at height |
| Perfect Start | `perfect_start` | 300 | Throttle held 0.05 to 0.30 s at the countdown |
| Blue Turbo | `drift_blue` | 100 | Drift charged to level 1 (1.0 s), released |
| Orange Turbo | `drift_orange` | 250 | Drift level 2 (2.2 s) |
| Pink Turbo | `drift_pink` | 500 | Drift level 3 (3.6 s) |
| Slingshot | `slingshot` | 150 | Leave a slipstream after 1.2 s above 25 m/s. Three gold HUD segments indicate readiness. |
| Reverse Hero | `reverse_hero` | 200 + 100 per second | Two seconds reversing at 8 m/s or more |
| J-Turn | `j_turn` | 400 | Back to forward speed within 1.5 s of reversing |

Each landing is graded perfect, good, wobble or crash. A perfect landing multiplies the chain by
1.25 and gives a short boost; a wobble halves it; a crash banks a flat 50 points.

### Camera

| Mode | Id | Placement | Lens |
| --- | --- | --- | --- |
| Chase (default) | `chase` | 9.5 m behind, 3.7 m high, looks 7 m ahead | 60° |
| High | `high` | 15 m behind, 8 m high | 56° |
| Drone | `drone` | 7 m behind, 46 m high | 48° |
| Bumper | `bumper` | at bumper height, looks 30 m ahead | 72° |

The chase camera rotates with the heading of the car, so holding a direction always moves the
car on screen the same way. Holding `Q` or `B` flips to the rear-view look-back camera (`REAR VIEW`
pill on the HUD). The 2D fallback rotates the world to match. Shake, speed lines and
weather motion are removed by reduced motion.

A race opens with a three-second swing: the camera starts high in front of the car and swings
round into the chase seat. The swing begins only after the scene is ready (see **Rendering**),
so the move does not stutter. It is skipped under reduced motion. A key, a click or a freshly pressed
gamepad button ends it early; a button that is already held (the throttle) does not.

A rival that comes too close to the camera, or drives between the camera and your car, disappears for
that moment so the view stays clear.

## Rendering

### 3D view (default)

- Runtime: `ui/js/vendor/aura-drift/three-runtime.js`, a three.js **0.188.0 (r188)** IIFE bundle with the WebGL GTAO pass from r187
  (908 390 bytes, manifest and licence beside it in `ui/js/vendor/aura-drift/`).
- The garage shows the selected car on a marked turntable. The lighting follows the venue.
  Drag to look around the car. The badges, LED clusters and exhaust surrounds are part of
  the model, so they also appear on opponents and in track photos.
- Each venue has its own kerb colours and skyline. Harbour water and salt flats reflect the
  horizon. High and Ultra also project the panorama onto wet asphalt. The same fog softens
  the skyline and its reflection. The starting lights and countdown sit above the racing line.
- Models: 12 GLB files, about 8.1 MiB in total (exact sizes in the manifest), under `ui/3d/aura-drift/v1`: `items`,
  `track`, `animals`, `shared` props and eight biome scenery kits. `manifest.json` records
  per-file size and hash; `LICENSE.txt` lists the licence. The models are made
  by `assets/aura-drift/generate.py` (Blender 5.2, deterministic output): chunky toy shapes with
  glossy paint. Props retain vertex colours. The cars are not in this pack; see Car pack below.
  The polish round added six props from `assets/aura-drift/kit/polish_props.py`: a balloon bunch and a camera tower
  beside the stands on every track, plus an alpine waymark, a desert parasol, a harbour signal
  mast and a metro holo arrow in their biomes. The weather round added six more from
  `kit/weather_props.py`: a wind sock at every sector and a covered rain shelter on every track,
  plus an alpine snow gauge, a desert anemometer, a harbour storm lantern and a glacier drift
  fence in their biomes. All twelve new props are placed through `AD.SCATTER` bands or
  `AD.furnitureProps`, so they are visible rather than merely exported.
  The structure round added sixteen more from `kit/bridges_a.py`, `kit/bridges_b.py`,
  `kit/structures_a.py` and `kit/structures_b.py` (shared frame and parts in `kit/bridge_parts.py`):
  one bridge per biome that spans the road and one tall roadside structure per biome - a summit
  cross, an adobe house, a harbour tower, a wind turbine with a spinning rotor, a lookout tower,
  a gasometer, a radio mast and a ferris wheel. The bridges are placed as furniture by
  `aura-drift-bridges.js`, the structures through `AD.SCATTER` bands plus a far backdrop.
  The life round added sixteen more from `kit/life_props_a.py` and `kit/life_props_b.py`, two per
  biome: an alpine camp and trail signpost, a desert water wheel and market stall, a harbour
  container ship and crate pile, a salt wind pump and sack stack, a forest sawmill and log cart, an
  industrial mixer and drum stack, a glacier hot spring whose water glows turquoise at night, and
  prayer-flag route markers, a metro steam vent and bus stop. Four of them carry a spinning `rotor`
  child (water wheel, wind pump, saw blade, mixing drum), the flag markers sway in the wind, and the
  container ship floats, bobs and carries a wake. All sixteen are placed through `AD.SCATTER` bands;
  the ship also appears in the far backdrop.
  The plant round added sixteen more from `kit/flora_a.py` and `kit/flora_b.py` (shared blades,
  leaves and rosettes in `kit/flora_common.py`), two per biome: an alpine meadow clump and dwarf
  pine, a desert grass tussock and sagebrush, a harbour reed clump and planter palm, a salt dry
  tuft and samphire, a forest berry bush and sapling, an industrial weed patch and shrub, a
  glacier snow grass and arctic willow, and a metro planter grass and hedge. Each stays under 450
  triangles. `AD.SCATTER_PLANTS` in `aura-drift-look.js` places them in a second pass with a random
  stream of its own, so every placement of the earlier rounds stays exactly where it was. The
  shrub-like half of that round - the dwarf pine, sagebrush, sapling, berry bush, shrub, samphire,
  arctic willow, hedge and planter palm - are the cheap stand-ins of the detailed flora pack, so they
  wait 95 m out and keep that distance from the whole loop, not only from the stretch they were
  placed on. The ground cover of the kits (grass tufts, flower meadows, ferns, mushrooms) stays near
  the road: it is the ground, not a tree. Twelve
  grow in patches and take a random turn and a size between 0.8 and 1.5; the four planted ones (palm,
  weed patch, planter grass, hedge) are spaced evenly, scale between 0.94 and 1.16 and face the road.
- Animated mascots: nine existing 3D pets decorate all eight environments, with six
  clear places per track. Pippin/Buddy greet racers in the Alps, Rexi/Zorbit in
  the desert, Punk/Purple Tentacle at the harbour, Zorbit/Purple Tentacle on the
  salt flats, Rexi/Kroko in the forest, Hoodie/Purple Tentacle at the factories,
  Tux/Pippin on the glacier, and Punk/Hoodie in the city. They idle, wave, clap,
  nod or flex their tentacles beside the road. Their complete bodies stay out
  of the driving corridor and do not enter collision or replay logic. The
  renderer draws/animates at most one nearby mascot on Low, two on other tiers,
  within 105 m. Pausing/reduced motion freezes their rigs; missing assets simply
  omit them. No provider, cloud generation or additional model downloads from
  external services are needed. The GLBs are shared with Desktop pets; nine
  three-clip subsets total about 1.58 MiB under `ui/3d/aura-drift/pets/`. Their
  CC0/GPL motion licences and source hashes remain recorded alongside them.
- Landmarks and the giant spider: `ui/3d/aura-drift/landmarks-v1/` holds six static biome landmark
  GLBs, one animated spider GLB (28 joints, clips `walk`, `idle`, `rear`), `manifest.json` and
  `NOTICE.txt`; exact sizes are in the manifest and the pack is about 5.67 MB. The landmark
  models are 12 000 to 14 000 triangles each and the spider about 23 500. Every model is an
  image-to-3D mesh from VARCO (PRIVATE) made from a Codex CLI reference painting. These models are
  **not MIT**: `NOTICE.txt` states their terms and they are not covered by the MIT licence of
  `v1/LICENSE.txt`. VARCO only rigs humanoids and quadrupeds, so AuraGo's `spider_rig.py` authors the
  spider's eight-legged skeleton, skin weights and clips; one front leg VARCO dropped is mirrored
  from the other. The sources, scripts and provenance are in `assets/aura-drift/landmarks/`
  (`README.md`).
  `aura-drift-landmarks.js` places the landmarks through `AD.landmarkPlacements` (pure and tested on
  all eight tracks) and loads them in `aura-drift-render3d.js`; landmarks do not cast shadows.
  `aura-drift-spider.js` renders the spider from `race.features.spiders`, with a procedural stand-in
  until the GLB is ready or when it fails. The spider casts a shadow when the quality tier allows shadow casters.
  Its position, warning and collision are simulation in `aura-drift-features.js`; the renderer only
  follows them. Debug helpers: `AuraDriftApp.debug.landmarks()`, `debug.spider()` and
  `debug.warpToSpider(metresBefore, speed)`.
- Rigged animals: `ui/3d/aura-drift/animals-v1/` holds one skinned GLB per kind (`cow`, `sheep`,
  `llama`, `penguin`, `crab`; each under 8000 triangles and 0.45 MiB, the pack about 1.93 MiB) with
  the clips `idle`, `walk`, `trot` and `flail`, plus `manifest.json`, `NOTICE.txt` and `AGENTS.md`.
  Meshes and skeletons are Tripo output (HD v3.5, 2K texture, rigged with the quadruped, biped and
  octopod topologies), so they are **not MIT**: `NOTICE.txt` states their terms. AuraGo's
  `assets/aura-drift/animals/build.py` (Blender 5.3) normalises size and heading, prunes the bones
  and authors the four clips on that skeleton; the provenance of each model is in
  `assets/aura-drift/animals/<kind>/generation.json`. The pack is optional: `aura-drift-assets.js`
  loads it with the core models (`AD.assets.animalRig(kind)`), `aura-drift-animals.js` clones the
  skeleton per animal and plays the clip of its mode, and without the pack `aura-drift-actors.js`
  keeps the node models of `animals.glb`. A walking animal's clip rate follows its measured ground
  speed, a hit one flails and trots back, and the Cow Catapult's cow is rigged as well.
- Zombie: the model is the desktop pet Zombert, reused from `ui/3d/pets/zombert/model.glb` (1.75 m,
  53 joints; no second copy). `ui/3d/aura-drift/zombie/zombert.json` (about 1 MB) is a clip pack that
  holds only the seven VARCO clips (`zombie-idle`, `zombie-walk`, `zombie-slow-walk`,
  `zombie-twitch-walk`, `zombie-drag-run`, `zombie-fall`, `zombie-get-up`), with their ground speeds
  and the model hash. The clips are VARCO Animate output (license PRIVATE) retargeted by
  `scripts/build-zombert-varco-motions.mjs`; the sources and provenance are in
  `assets/desktop-pets/zombert/varco-motions/`. `aura-drift-zombie.js` owns the position, schedule,
  collision and sequence, and `aura-drift-zombie-view.js` only follows them. The pack contract is in
  `ui/3d/aura-drift/zombie/AGENTS.md`.
- Car pack (`ui/3d/aura-drift/cars-v2/`; loaded by `aura-drift-assets.js`, rigged in
  `aura-drift-actors.js`, lit by `aura-drift-carlight.js`): the eight playable cars as textured PBR
  GLBs, 12 877 680 bytes (about 12.3 MiB) in total. The red supercar `vektor` was made from a concept
  image plus a drawn front, rear and side view (`assets/aura-drift/cars/vektor/generation.json`). Each car has a budget of 36 000 triangles and 1.75 MiB, and the
  pack a 14 MiB cap. They are image-to-3D meshes from Tripo Studio, made from ElevenLabs concept
  images, so they are **not MIT**: `cars-v2/NOTICE.txt` states the terms, and the terms of the
  generating services apply. Each car has a body, four wheel nodes that share one mesh (node scale
  carries the radius and the width), anchors for the exhaust, the lights and the weapon, and moving
  parts for the softeis cone, the Mähkönig gnome and the couch lamp. The paint is a base colour
  texture whose alpha is the livery mask. Body height and length come from `cars-v2/manifest.json`;
  `AD.CAR_VIEW` in `aura-drift-camera.js` mirrors them and a contract test compares the two. The
  build is in `assets/aura-drift/cars/` (`build_geometry.py`, `build_textures.py`, the roster
  `cars.json`, one `generation.json` per car). The built files are never edited by hand.
- Reviewed scenery: the scenery kits and shared objects of `v1` keep their reviewed sources under
  `assets/aura-drift/reviewed/` (`sources.json`, with hashes and request IDs). The Blender build is
  offline and preserves audience animation and placement bounds. Colours are baked into vertices.
  The complete selection and reproduction checks are in `assets/aura-drift/README.md`.
- Photographic surfaces (`ui/3d/aura-drift/surfaces-v1/`, `aura-drift-surfaces.js`): eleven seamless
  1024 px sets (grass, forest, gravel, sand, sandstone, cliff, snow, salt, asphalt, paving, cinder)
  with albedo and normal/roughness maps, three facade sheets with emissive window masks (office,
  deco, shops) and two plant atlases. `AD.surfaces.get` returns a 1x1 stand-in at once (the set's
  mean colour) and swaps the image in when it arrives, so a missing file costs the look, not the
  race. These images are not MIT: `surfaces-v1/NOTICE.txt` states the terms. Sources and scripts:
  `assets/aura-drift/surfaces/`.
- Light (`aura-drift-look.js`, `aura-drift-render3d.js`, `aura-drift-post.js`, `aura-drift-sky.js`,
  `aura-drift-road.js`, `aura-drift-carlight.js`): filmic tone mapping (ACES, AgX or Neutral, set per
  biome); height fog that is thicker in the valleys than on the ridges and turns toward the sun on
  the sun side; half-resolution ambient occlusion from the depth buffer where the tier enables it,
  with GTAO on Ultra; screen-space sun shafts from the visible sun, switched off in rain, snow and
  fog, plus a lamp streak at night; and a screen-space reflection of the wet road, which runs only
  where the road can be wet (night biomes, rain, the icy glacier road). The light is still changing,
  so no values are given here.
- Trees and city (`aura-drift-foliage.js`, `aura-drift-city.js`): the far-scenery pine, oak, birch
  and snow pine of `AD.BACKDROP` are drawn as card trees, a tapered bark trunk with 40 to 90 branch
  cards cut from `surfaces-v1/branches.webp`. Alpine, glacier and forest also get a far treeline of
  the same trees. Big City has three skyscraper types on photographic facades (lit windows, neon,
  aviation lights) and a street level. `aura-drift-props.js` wires both into the prop streamer and
  the treeline and street hooks.
- Look: biome-aware PMREM reflections and golden-hour/nocturnal diorama lighting (`sun`/`hemi`/IBL react dynamically to weather dimming, glare and lightning), a dual-layer cumulus + cirrus sky shader with biome palette, tinted twinkling stars and harbour wave-crest glints, shadow maps by tier, macro-blended hillside textures (eliminating 32 m tiling repetition), road micro-relief `bumpMap`s, 3D beveled kerbs, instanced outer-corner apex chevrons, reflective `MeshPhysicalMaterial` puddles, weather (rain, snow, fog, haze) drawn in the sky, terrain and props, start-gantry lamps sorted left-to-right in sync with the HUD countdown, twin front projector headlight beams, ruby rear brake-light road bounce, reverse lights, softeis roof beacon, road underglow pools, exhaust backfire pops and sleek off-car wind ribbons + wingtip aero streaks. When motion effects are enabled, the chase camera adds subtle corner banking, boost surge and landing suspension dip alongside horizon-aligned post radial blur, car idle/upshift chassis response and outer-rim HUD speed lines. The radial blur grows with the distance from the focus point, so the car and the road ahead stay readable while the scenery at the sides streaks. A quiet camera-relative mote layer gives each biome its own air (pollen, sand, sea spray, fireflies, embers, ice crystals, neon bokeh); it is scaled by the quality tier and switched off by reduced motion. Near misses, style banks, sector splits, cloak changes, bomb ticks and high-speed driving also have their own particle feedback. The weather round ties the effects to the conditions state: the sky shader crossfades between the two scheduled kinds, leans its precipitation with the gust, whitens the dome on a strike and briefly lifts the hemisphere light; the mote layer and the rain in the Canvas 2D view lean the same way, wet roads throw headlamp-lit spray and splash sounds, and a strike adds a full-screen flash plus a ground ring. Three further layers answer the player's own driving: rain leaves short-lived ripple rings, but only where `AD.sampleTrack` still finds tarmac around the camera; a drifting car carries a teal-to-turbo sigil on the road (radius follows the yaw rate, the palette the drift level, OVER_CORE the overdrive); a gust sweeps a broad wave of biome motes with leaves past the camera and hard braking above 30 units leaves glowing brake dust at the rear wheels.
- Ground cover: `aura-drift-flora.js` grows a dense layer of grass beside the road, separate from the prop scatter.
  Cells of 16 m are filled deterministically from their coordinates, cached per track and streamed around the
  camera (a quarter of the tier's prop radius, at least 60 m). Every tuft is one instance of six blade meshes
  (`grass`, `tall`, `flower`, `dry`, `reed`, `weed`), coloured per biome, lit like the ground under it and swaying
  in the wind; reduced motion stops the wind. A tuft stands on the rendered terrain triangle or on the road
  shoulder where that lies above the verge, and shrinks to nothing over the last 16 m before the radius, so
  nothing pops in. The layer keeps clear of spectator stages, trackside furniture, mascots, landmarks and scatter
  props (bridges and the start gantry grow over), leaves out steep ground and, in the harbour, everything but the
  quay. The tier's triangle budget caps it at 15 %, counted at 12 triangles per tuft; when the cap binds, every
  cell keeps the same share, so the cover thins evenly out to the rim instead of ending in a hard edge.
  `scripts/test-aura-drift-flora.mjs` pins the fill, the root height, the clearances and the determinism, and
  checks for all eight biomes that every tuft is drawn in the mesh of its own kind.

  | Biome | Band beyond the road edge (m) | Tufts per m² near / far | Bare ground | Kinds |
  | --- | --- | --- | --- | --- |
  | Alps | 2.6 to 46 | 1.5 / 0.3 | 30 % | grass 50 %, tall 20 %, flower 30 % |
  | Forest | 2.6 to 52 | 1.6 / 0.35 | 34 % | grass 45 %, tall 20 %, flower 20 %, weed 15 % |
  | Desert | 2.8 to 40 | 0.42 / 0.07 | 55 % | dry 65 %, tall 35 % |
  | Neon Harbour | 2.6 to 34 | 0.7 / 0.12 | 50 % | reed 60 %, grass 40 % |
  | Salt Flats | 2.8 to 24 | 0.16 / 0.03 | 60 % | dry 60 %, weed 40 % |
  | Industrial Zone | 2.6 to 38 | 0.7 / 0.14 | 50 % | weed 55 %, dry 45 % |
  | Glacier | 2.8 to 26 | 0.22 / 0.04 | 60 % | dry 70 %, weed 30 % |
  | Big City | 2.6 to 30 | 0.8 / 0.15 | 45 % | grass 50 %, weed 35 %, flower 15 % |

  Salt flats and glacier stay sparse on purpose: bare ground is their identity.
- Detailed flora: `ui/3d/aura-drift/flora-v1/` holds thirteen image-to-3D plants (eight trees, three
  shrubs and two cacti) with their own WebP texture, `manifest.json` and `NOTICE.txt`; the pack is
  about 7.35 MB (7.01 MiB). The models are Tripo meshes made from Codex CLI reference paintings, so
  they are **not MIT**: `NOTICE.txt` states their terms. The sources, scripts and provenance are in
  `assets/aura-drift/flora/`.
  `aura-drift-flora-pack.js` places the plants beside the road through `AD.floraPackPlacements`
  (pure and tested on all eight tracks) and loads the models of the track's biome from the pack.
  Every biome gets its own set: spruce, larch and juniper in the alps and on the glacier, oak and
  rowan in the forest, acacia, palo verde and two cacti in the desert, willow and saltbush in the
  harbour, a poplar in the industrial zone, a clipped topiary in the city, acacia, barrel cactus and
  saltbush on the salt flats. The plants stand 5 to 34 m beyond the road edge (trees 8 to 34 m,
  shrubs 5 to 15 m, cacti 6 to 22 m), on the surface the
  player sees, and keep clear of the asphalt, the water, the steep ground, the start line, the
  spider corridor, the spectator stages, the trackside furniture, the mascots and the landmarks. Two
  crowns never grow into each other and the slots cover the whole lap.
  The near field belongs to the detailed pack alone: the cheap plant models of the biome kits
  (pine, oak, birch, cactus, palm, snow pine) no longer stand beside the road, they are far scenery
  in `AD.BACKDROP` (`aura-drift-look.js`) and keep 150 m or more from every stretch of the loop, so
  a track that passes twice cannot push a crude tree into the near field of the other stretch.
  The layer is expensive - a tree costs 14 000 triangles - so it takes 13 % of the tier's
  triangle budget and is streamed: the plants nearest the car are drawn, the rest are skipped. The
  plant that does not fit any more marks the cut, and every plant fades in from that cut, so the
  trees materialise out of the haze instead of standing in the middle of the road out of nothing.
  The fade runs over the last 38 m before the cut and dissolves the plant by alpha hash: the
  fragments drop out one by one, the plant keeps the depth of the scene and no plant ever pops in.
  The models of the track's biome are fetched before the race starts (the race waits for them
  behind the loading screen, with `WARM_DEADLINE_MS` as the fallback), and their textures go to
  the GPU before the first plant stands there - otherwise the upload of a 1024 square texture
  would stall the frame in which the plant materialises. The pack is
  optional: without it the race runs unchanged, but the near field stays empty - the cheap kit
  plants are far scenery now, so only the pack draws trees beside the road.
  Debug helper: `AuraDriftApp.debug.floraPack()`.
  `scripts/test-aura-drift-flora-pack.mjs` pins the pack contract, `scripts/test-aura-drift-flora-pack-runtime.mjs`
  the placement, the clearances and the streaming.
- Picture pack (`ui/3d/aura-drift/pictures-v1/`, loaded by `aura-drift-pictures.js`): 17 driver portraits
  (the eight drivers calm and angry, plus the marshal), a sheet of 27 weapon icons and a sheet of eight
  invented sponsor mascots. The pack is 1 521 094 bytes (test budget 2 MiB). The HUD shows the portrait of
  the driver on the radio and the weapon icons of the slot, the loading page shows the line-up of drivers,
  the career standings use the portraits, and the Arsenal grid shows the icons. Until a picture is decoded
  a neutral symbol stands in. Raw pictures are not in the repository; `python scripts/build-aura-drift-pictures.py --raw DIR`
  builds the pack from them and `--check` verifies it. The pictures were generated with the Codex CLI image
  tool on a personal account and are **not MIT**: `pictures-v1/NOTICE.txt` states the terms.
- Roadside boards: `aura-drift-look.js` (second block) paints the sponsor boards (1280 × 448, the eight
  brands) and an atlas of comic traffic signs (2048 × 1024); `aura-drift-props.js` puts them on the
  roadside meshes and repaints them once the mascots and the font have settled (`AD.boards`).
- Hero props (`aura-drift-heroes.js`, `ui/3d/aura-drift/heroes-v1/`): eight textured props stand in
  groups at the outside of corners: ice spires and an ice arch (glacier), giant mushrooms and a root gate
  (forest), alpine boulders, desert hoodoos, salt crystal clusters and industry pipe stacks. Each has
  two levels of detail with their own baked textures. The pack is 3 572 444 bytes (budget 5 MiB). The
  number of groups per tier follows `AD.heroBudget`: Low draws only distant groups (no near ones),
  Medium draws near and far groups without shadows, High and Ultra add shadows and more groups. The
  sources are in `assets/aura-drift/heroes/`; `build.py` (Blender 5.3, `--raw DIR --review DIR`) builds the
  pack, then `node scripts/test-aura-drift-heroes.mjs` checks it. The models are image-to-3D meshes from
  Tripo Studio, made from Codex CLI reference paintings: **not MIT**, see `heroes-v1/NOTICE.txt`.
- Pickups (`aura-drift-pickups.js`; positions, radius and respawn are simulation state in
  `aura-drift-features.js`): item boxes are glass cubes with a gold question mark and gold corner caps.
  The question mark keeps turning to face the camera while the box spins. Gifts are wrapped presents
  with a ribbon, a bow and a gold tag. A taken box or gift bursts into 30 shards (glass, gold, paper, ribbon) that carry the speed of the car
  that took it. Boosting pads have a metal frame, a glass bed with running chevrons and, on the
  super-turbo pad, a gold lightning plate. Low draws one opaque box; boxes and gifts cast shadows only
  on High and Ultra. Taken boxes return after the respawn time (8 s).
- Weapon and hazard looks (`aura-drift-fx-weapons.js`): frost patches with ice shards, the iridescent
  oil film, the disco light (cones, spots and a mirror ball, drawn here and not in the sky), real popcorn
  that pops cars into the air, arcs over a stunned car, and the hot rim of an overdriven car.
- Flames and trails (`aura-drift-flames.js`): nozzle glow, shock diamonds and ignition rings at the
  exhausts, the light the flames throw on the road, and, on High and Ultra, light trails from the tail
  lamps while boosting.
- Living world (`aura-drift-ambient.js`): birds, fireflies, spores, pollen, dust, ice crystals,
  embers, drones (metro), sand and snow drifting low, tumbleweeds far from the road, light shafts,
  harbour and metro searchlights. Cloud shadows and the gust waves are shared by all grass, trees and
  road shadows through `AD.atmos` (`aura-drift-sky.js`). Grass and the flora pack lean in the same
  gusts. The night ground light is in `aura-drift-terrain.js`: sodium pools on the industrial yards and,
  in the city, neon and window light as streaks on the wet paving.
- Road surfaces (`aura-drift-road.js`): a change of surface is a ragged fringe over three segments
  instead of a straight line. On High and Ultra by day, the drifting cloud shadows also fall on the road
  and the kerbs.
- The 3D view needs WebGL2. Without it the game falls back to the Canvas 2D view.
- On `auto`, a software GL renderer (the renderer string matches SwiftShader, llvmpipe or
  software) is rejected and the 2D view is used. An explicit graphics tier still accepts it.
- A lost WebGL context (`webglcontextlost`) switches the window to the 2D view.
- `auto` starts at High and steps down or up from the frame time (2-second windows, hysteresis,
  cooldowns).
- **The frame buffer decides what the player sees.** A tier change and a resize both
  reallocate the WebGL drawing buffer, and the browser composites whatever that buffer
  holds - an empty buffer is a black screen. The tier is therefore applied *before* the
  render of the frame it belongs to, a resize repaints the view right away (the resize
  observer runs after the animation frame), and the renderer reallocates the buffer only
  when the size really changed. Without this, every tier change of a race costs one
  black frame.
- **The empty buffer must be as short as the picture that follows it.** A tier change
  rebuilds the scene (shadow map, light pool, environment, composer), and that rebuild
  costs a slow GPU about a second. The reallocation of the drawing buffer therefore waits
  for the draw that fills it again (`commitSize`), and everything expensive runs before it:
  the programs of the new tier are compiled while the canvas still holds the old picture
  (`warmUp`), the environment is built once per biome instead of once per tier, and the
  composer follows the resolution of the tier. The empty buffer is then on screen for one
  picture instead of for the whole rebuild - a drifting car is what makes the governor
  change the tier in the first place, so the black play field showed up exactly while
  steering.
- **The race starts behind the loading screen.** The first picture of a new scene compiles the
  programs of its materials and uploads their textures - on a slow GPU that is a full second, and
  the detailed plants of the flora pack add two more. Paid in the first race frame, that work
  lands exactly in the three-second intro swing, and the swing turns into a slideshow: the
  picture stands still three times while the scene is built. The scene is therefore drawn once
  before the race starts (`renderer.warmScene`), the flora pack waits for its models
  (`renderer.sceneReady`, deadline `WARM_DEADLINE_MS`) and puts its textures on the GPU
  (`floraPack.warmTextures`) before the first plant stands there. The race waits behind the
  loading screen until that is done, so the countdown and the swing begin on a scene that is
  ready. Measured in the harness with software GL (SwiftShader, high tier, 640x360; the baseline
  frame costs ~1010 ms there, so only the structure is transferable): on the alpine track before
  the change, the swing carried three blocks above that baseline (1840 / 1137 / 1087 ms); after
  it, every swing frame sits at the baseline and the blocks (1801 / 1095 ms) are in the loading
  phase. The forest track behaves the same (2408 / 1376 ms in the loading phase), and a plant that
  appears later on the lap costs no extra frame time, because its texture was uploaded before the
  start.
- **The dev server must deliver the files on disk.** A dev build carries no version, so its
  service worker cache key (`?v=dev`) never rotates: a cache-first worker pins the scripts of
  the first visit, and every later edit stays invisible in the browser - the old code keeps
  running and its bugs with it. The dev worker therefore goes to the network first, and the
  Aura Drift harness unregisters the worker and clears the caches before it loads the app
  modules - then reloads once, because unregistering does not release the page the worker
  already controls.
- **An empty buffer stays empty until the GPU delivers the frame.** The tier is applied
  before the render of its frame and a resize repaints at once, but the browser composites
  the canvas when the frame ends - and the GPU may still be busy. The frame that follows a
  reallocation therefore waits for the GPU. The wait costs exactly the work the player
  would have seen as black, and the view is never empty. On a slow GPU that black play
  field lasted a full second.
- **A window that comes back paints again at once.** While the tab is hidden or the window is
  inactive the frame loop draws nothing, and the browser may drop the canvas texture in the
  meantime. The first frame back would then composite an empty canvas - a black frame. The view
  is therefore repainted when the tab becomes visible and when the window becomes active again.
- **A changed asset set reloads the page.** The server answers a request that carries an older
  asset set with `409 Asset version changed. Reload this page.` Running on with the old version
  means the model kit never arrives and the race falls back to stand-ins, so the asset loader
  reloads the page - once per conflict, at most three times per session, so a server that keeps
  changing cannot become a reload loop.
- A broken gauge stays a gauge problem: the HUD is caught and emptied, the race keeps its
  3D view instead of dropping to the Canvas 2D view.

| Tier | Pixel ratio | Shadow map | Post | MSAA | Particles | Triangle budget |
| --- | --- | --- | --- | --- | --- | --- |
| Low | 1.0 | off | off | off | 300 | 250 000 |
| Medium | 1.25 | 1024 | yes (FXAA) | off | 900 | 500 000 |
| High | 1.5 | 2048 | yes (SMAA, full bloom) | off | 2000 | 900 000 |
| Ultra | 2.0 | 2048 | yes (SMAA, full bloom, AO) | 4 | 3500 | 1 500 000 |

Ultra renders at twice the pixel ratio with 4x MSAA, the GTAO pass and the largest budget of plants,
props and hero groups, so it needs a strong graphics card. On a weaker card choose High, or keep `auto`,
which steps the tier down by itself when the frame time stays high.

The triangle budget sizes plants and props. `gl.load` (400 000, 700 000, 1 100 000 and 2 000 000) is what a
whole frame may draw with cars, figures and shadows; the browser test allows one and a half times as much.

### Canvas 2D view (fallback)

The fallback renders the same simulation with Canvas 2D: streamed ground chunks, a true offset
road ribbon, kerbs, markings, pre-rendered car silhouettes, trackside furniture and the same
HUD. The High and Ultra tiers add a WebGL2 post pass (`aura-drift-post.js`) over the 2D frame,
which is the one place WebGL2 is used on this path.

### Steering: what was wrong and what guards it

Early builds steered the wrong way on the screen. The physics were correct: steering right
increased the heading, and the simulation, the tests and the car model agreed. The fault was the
camera. It used a fixed north-up view, and every race starts with its heading pointing down the
screen. Holding right therefore moved the car towards screen left.

The fix is the rotating chase camera (`aura-drift-camera.js`). Its 2D fallback rotates the world
so the heading points up the screen (`screenRotation`). Two guards exist:

- `scripts/test-aura-drift-camera.mjs` runs every track and the daily seed in every camera mode.
  It settles the camera, holds steer right and left, and asserts that the aim point moves right
  and left on screen in 3D and in 2D, and that the nose points up the screen.
- `TestDesktopAuraDriftSteeringBrowser` repeats the check in a real browser, in 3D and in 2D.

### Control feel: gentler corrections, wider lock

A later play-test found the steering too intense: a short key press threw the nose around,
while a held key had little wheel angle left for a tight corner. The answer splits the two
complaints without giving the rivals a different solver:

- `readInput` (`aura-drift.js`) advances an uncurved `rawSteer` state through `AD.digitalSteer`
  and maps it via `AD.steerCurve` (`AD.STEER_LINEAR` = 0.60). Light input is damped, ±1 reaches
  full scale without feedback clipping, and longitudinal load transfer is clamped so cars keep
  front steering bite under throttle and boost. The AI writes its controller output straight into
  `stepVehicle`: it shares the physics, not the keyboard ramp.
- `aura-drift-physics.js` raises `MAX_STEER` from 0.50 to 0.58 rad and keeps the 0.018 speed
  taper: the wider lock is the same percentage at every speed, which leaves the drift mode's
  medal calibration intact. Full lock at 30 m/s grows from 0.325 to 0.377 rad (18.6° to
  21.6°), at 60 m/s from 0.240 to 0.279 rad. The saturated front force scales with
  `cos(delta)`, so full-lock cornering falls slightly from 1.477 to 1.450 g instead of
  getting stronger.
- In the held-speed probe a 100 ms key tap changes the heading by 0.122 rad after one second
  at 30 m/s, against 0.163 rad for the old linear axis and lock: about 25 percent gentler.
  A key held for half a second still reaches the same heading change.
  `scripts/test-aura-drift-physics.mjs` pins the tap, the ratio, both wheel angles and the
  one-g corner; the camera checks above still own the direction.
- Recorded tapes from older handling versions cannot replay: `AD.GHOST_HANDLING` sits at 7
  after adding post-step wall resolution and impact-scaled barrier slowdown. Bump it with
  every further handling or elevation change.

## Physics, tracks and style

- **Physics:** a deterministic bicycle model with front and rear slip angles, saturating tyre
  forces, load transfer, drag, rolling resistance, brake bias, handbrake rear-grip loss, damage,
  a drift-refilled nitro resource and nine surface types. It runs at a fixed 120 Hz with an
  accumulator and a five-substep catch-up clamp; rendering is independent and interpolated by the
  camera. Braking fades out at standstill, a held brake engages a bounded reverse, and steering
  is identical forward and reverse. Drafting a rival's wake trims drag and refills nitro. All
  gameplay randomness comes from a seeded PRNG; particles use a separate source.
- **Arcade tyre grip.** The surface grip is what the surface offers; the tyres of the racers bite
  harder (`AD.ARCADE_GRIP`). Without that allowance the front axle saturates at the surface grip,
  the car washes out of every fast corner and the steering feels dead: the limit is the friction,
  not the wheel, and a bigger steering angle only makes the car turn *wider* (the front force
  falls off with `cos(delta)`). With it the solver delivers the lateral force the pace model
  assumes (`CORNER_G` in the AI), so the rivals hold the line they aim for and the player can
  follow. Measured on the Vektor at full lock: 63 m radius at 90 km/h before, 47 m after
  (1.01 g to 1.37 g); on wet asphalt 87 m to 65 m.
- **Handbrake and grip.** The grip allowance applies to the rear axle as well, so the lever has to
  cut through that bite: `AD.ARCADE_HANDBRAKE_GRIP` (0.30) is the rear friction while the lever is
  pulled. With the old 0.42 the rear axle never let go, the drift angle collapsed below the style
  threshold and the drift mode lost a third of its score. The lever is therefore the counterweight
  to the tyres, and `scripts/test-aura-drift-physics.mjs` pins both ends of the contract: more than
  one g on dry asphalt, and a slide that only passes the drift threshold with the lever pulled.
  `scripts/test-aura-drift-balance.mjs` keeps the drift economy calibrated against the medal table.
- **Tracks:** eight authored layouts with different widths, grip profiles, weather, lighting and
  checkpoint orders, plus a seeded daily generator. Each layout is a closed polygon of corner
  vertices `path.v = [x, y, radius]` in metres (`AD.layoutPath` in `aura-drift-track.js`). Every
  corner is rounded with a clothoid entry, a circular arc of the given radius and a clothoid exit,
  so the centre line is C2 smooth and each corner radius is exact; a U-turn is two 90 degree
  corners. `path.start` moves the start line along the edge that closes the loop. The layouts run
  about 3.1 to 3.8 km per lap, sampled roughly every 4 m on a 64 m spatial grid. The daily route is
  a seeded random star-shaped polygon of 8 to 12 corners, rounded the same way and accepted only
  with real corners. Manifests without `path` fall back to radial harmonics (`AD.trackPoints`).
  `alpenpass`, `wuesten-canyon`, `wald-rallye`, `gletscherpass`, `industrie-ring` and hilly
  Daily routes include smooth raised-cosine hill sections (`hills` with steep crests and
  scenic rollers, keeping start/finish straights flat); fast cars driving over steep convex
  crests catch air (`source: 'hill'`) as the road falls away downhill and land cleanly down
  the slope. Ground and props are generated per 256 m chunk with an LRU cache capped by quality tier.
  `AD.validateTrack` checks length, width, spacing, corner radius, elevation bounds and
  overlapping sections.
  Each layout has three timing sectors and drift zones at its sharpest corners.
  On longer approaches, groups of three, two and one violet-and-white stripes count down
  to the zone. Paired slashes mark the scoring section. The speedometer shows the
  zone multiplier while the slide earns points, with short sparks from the rear tyres
  when motion effects are enabled.
- **Weather:** every race runs a seeded schedule (rain, snow, fog, mist, haze, glare, heat).
  It is part of the deterministic simulation, changes grip for every driver equally, and drives
  the score's ambience. `aura-drift-conditions.js` turns the schedule into a closed-form state:
  a crossfade between the two adjacent segments (`blend`), a per-biome storm bias, gust waves from
  three seeded phases, a `wetness` value that rises quickly in rain and dries out slowly, a
  `visibility` distance and scheduled lightning strikes inside rain and snow. Wind leans the
  precipitation, wet roads keep their grip penalty after the sky clears, gusts add a small
  wind-dependent grip term, and strikes reach the presentation as `lightning` and `gust` events.
  All of it is a pure function of simulation time, so replays stay bit-identical; the contract is
  pinned by `scripts/test-aura-drift-weather.mjs` (121 checks).
- **Style scoring:** sliding above 9 m/s and 10 degrees of slip starts a drift chain. Chains
  link inside a 1.5 s window, grow a multiplier up to ×8 and bank only when they end. Loose
  surfaces and drift zones pay more. Approach within 0.9 m of a rival's collision body at
  6 m/s relative speed or more, then separate cleanly. Each driver earns 80 points times their
  own multiplier once per pass. Contact cancels that pair's bonus. The HUD shows pending
  points, the multiplier and the drift link timer.
- **AI and balance:** opponents use the identical solver and identical barrier physics
  (post-step `resolveWall` with impact-scaled deceleration and continuous scrape drag), so their
  straight-line ceiling is the car's full-throttle force-balance speed (`AD.aiTerminalSpeed`),
  exactly what a player in the same car reaches; weather, surface rolling resistance, damage,
  toast, hot-potato thrust, boost pads, overdrive and nitro are included. The racing line
  (`AD.racingLine`, computed once per track in `aura-drift-ai.js`) takes each corner wide in,
  through the apex and wide out, and stays off gravel, sand and ice strips. A short fixed-window
  pure-pursuit aim follows that line with subtle deterministic line/pace variation,
  smoothed steering and a brief recovery pause after barrier impacts. The corner speeds come from the
  curvature of the racing line, a braking envelope at fixed metre distances, grip, car handling and
  driver skill. Grip never reduces straight-line speed.
  Over-estimating a corner is seeded per driver and lap (`AD.aiHubris`): on about one lap in five
  (one in two for a weak driver) one corner of the lap is misjudged, by 40 to 70 %. For that corner
  the whole braking envelope is scaled up and the corridor cap dropped, the wheel stays almost still
  for the first metres past the turn-in point and the handbrake is not touched, so the car arrives
  too fast, turns in too late and runs wide until it touches the wall. That touch ends the mistake
  for the lap, and the driver lifts for a second. Never more than one corner per lap goes wrong.
  Every race also draws its form on a random stream of its own (`AD.assignDriverForms`): with four
  or more opponents one or two of them drive with 86 to 93 % of their skill and misjudge a corner
  on half of their laps instead of about one in five, with one to three opponents exactly one.
  Catch-up stays bounded and disclosed (at most 6 % target speed, never grip, in all sixteen
  languages), nitro is spent only on clean straights, and a two-stage recovery (brief reverse,
  then a deterministic marshal respawn) clears pinned cars.
  `scripts/test-aura-drift-balance.mjs` checks the ceiling against the solver for all eight
  cars and the field against a full-throttle reference car.
- **Road feel.** Wet asphalt lengthens braking distances. Visible puddles share their elliptical
  footprint with the tyre model. At speed the rear tyres leave short, widening foam crests at
  their contact points. Boost casts twin cyan streaks on the road, brighter in rain and amber
  during overdrive. Reduced motion hides both effects. Deep water reduces front grip and throws spray, while
  an oil slick releases the rear more strongly on the side that touched it. The tyres recover
  progressively after leaving either. Keyboard and touch steering ease into short taps. A boost
  pad gives a crisp forward kick (+16 km/h) and 1.2 seconds of strong extra thrust. The narrow gold lightning
  plate sits on the inside of a sustained bend. Enter it pointing downtrack for an immediate
  kick of up to 54 km/h and 1.15 seconds of extra thrust. The first hit each lap banks
  500 style points. Shallow circuits skip this plate.
- **Roadside plants.** White and gold daisies grow among the bent blades on the Alpine Pass.
  The forest has violet flower spikes, quays and city verges have reeds, and dry grass carries
  seed heads in the desert and industrial grounds. These groups are baked into the terrain mesh;
  the salt flats and glacier carry none of them. The dense instanced cover that grows between
  them is described under "Ground cover" in the 3D view.
  Sound the horn near a group of spectators to see them jump in turn. Reduced motion keeps their poses still.
- **Replays.** The player's quantised input drives the time-trial ghost. Historical best times and
  their cars survive handling updates. The first complete run on the new handling supplies a
  compatible ghost, and faster runs replace it.

## Audio

The default music trim is 90%, with quieter engines (80% of their full bus level in a race).
The overall volume stays at 65%; commentary keeps its own speech level and ducking.
Saved music trims are preserved.

The audio is shipped sample-based. Every file is Ogg Vorbis under `ui/3d/aura-drift/audio/`, described
by its `manifest.json` (272 entries: 230 sound effects, 32 engine loops and 10 songs), which marks each
file with its origin (`elevenlabs` or a CC0 source id). Sources and licences: `ui/3d/aura-drift/audio/LICENSE.txt`.

- **Sound effects (230 files):** weapons, impacts, scrapes, tyre squeals,
  explosions, crate and prop breaks, crowd and animal calls, biome ambience beds and comic stingers
  and fanfares. Groups with several members are variants; one is picked at random. The polish
  rounds added eight stinger groups (ElevenLabs recordings) (`sting.near_miss`, `sting.style_bank`,
  `sting.drift_link`, `sting.cloak`, `sting.sector`, `sting.hit_confirm`, `sting.clean_lap`,
  `sting.hit_streak`) in `scripts/aura-drift-synth/sfx-polish.mjs`, plus eight slapstick weapon
  groups (now ElevenLabs recordings) (`weapon.banana_drop`, `weapon.banana_slip`, `weapon.trampoline_drop`,
  `weapon.trampoline_boing`, `weapon.anvil_drop`, `weapon.anvil_clang`, `weapon.shrink_fire`,
  `weapon.shrink_hit`). The weather round added four more groups (11 variants) in
  the weather groups: `weather.thunder` (3, delayed by the strike distance), `weather.gust` (3),
  `weather.splash` (3, wet-road spray at speed) and `weather.shift` (2, the sky changing).
  The giant spider adds six recorded groups: `spider.cross` (3 variants,
  about 1.5 s, many legs ticking on asphalt, played with the warning with spatial fallback when
  approaching from `250` m), `spider.hit` (3 variants, about 1.2 s, boosted `-1.5` dB heavy chitin
  thud with a hiss, layered with `impact.heavy` on player collision), `spider.leg` (3 variants,
  woody chitin clack on solid foot contact), `spider.ambient` (3 variants, skittering mandibles
  within `90` m), `spider.web_shoot` (3 variants, sharp hiss and sticky snap on web latch) and
  `spider.web_snap` (3 variants, taut silk twang on break). The zombie adds `zombie.hit` and
  `zombie.groan` (3 variants each, recordings); the groan is positional, one
  every 6 to 9 s while the player is within 80 m.
- **Engines (about 1.0 MB):** eight cars times four recorded layers (idle, low, mid, high), 2 to 5 s, mono, seamless
  loops. The player's engine crossfades the layers by rpm with equal power (pitch clamp 0.7 to 1.3, no steps), opens its
  low-pass with the load, breathes at idle with small random pitch and level swings and cuts the level on a shift. Gear
  shifts, backfires (never the same one twice, louder on nitro cars) and turbo blow-offs are recorded one-shots; no
  oscillator runs next to the recorded engines. Rival cars use all four layers of their own car with a smoothed
  Doppler, a distance low-pass and a stereo pan. The couch is a V-twin, there is no electric car any more.
- **Tyres, wind and ambience:** recorded loops `tyre.roll`, `tyre.gravel`, `tyre.spray`, `air.rush` and the drift screech
  `tyre.squeal`; the screech follows the slip and the road hum, grit and wind step back by up to 6 dB while it sings,
  wet asphalt takes part of it away. `amb.crowd` swells near the start grandstands and after big tricks. The biome
  ambience runs on its own bus: about -30 LUFS at a standstill and about 10 dB lower at full speed, never silent. No
  tunnel reverb: the track data has no tunnels.
- **Music (budget 12.5 MiB for the ten songs):** per biome ONE instrumental song (`music/<biome>-song.ogg`,
  stereo Ogg Vorbis at 102 kbps, 44.1 kHz). All ten are ElevenLabs music (`eleven_music_v2_5`) with exact
  loop points in the manifest (`loopStart`, `loopEnd`; the crossfade is baked into the file). Titles and
  tempi from `assets/aura-drift/audio/elevenlabs-songs.json`: Summit Run (alpine, 138 BPM), Canyon Heat
  (desert, 132), Night Harbour (harbour, 116), White Horizon (salt, 140), Mushroom Hop (forest, 128),
  Steel Pulse (industry, 136), Polar Lights (glacier, 174), Midnight Metropolis (metro, 172), Menu (104) and
  Podium (results, 96). A song scene is not adaptive: nitro, final lap and last place only trigger the
  stingers.
- **Fallbacks:** the sample bank loads by priority, and a missing or failed sample falls back to
  the live Web Audio synthesis (the earlier engine, music and bed code), so the game plays
  without the pack.
- **Loudness:** effects peak at -1 dBFS and engines at -3 dBFS after decoding; each song has one
  gain that puts it at -16 LUFS (peak -1 dBFS). A race measures about -16 to -14 LUFS at the master with peaks under -2 dBFS. The polish round builds eight groups with 19
  files. An earshot `measure` pass on the polish stingers reports no clipped samples, true peaks of
  -0.9 to -1.7 dBTP and -17.0 to -8.7 LUFS (the three 0.3 s ticks are too short for a LUFS
  reading). Bells and ticks attack in 0 to 2 ms, the whoosh and shimmer swells in 61 to 216 ms.
  **No human listening pass has happened yet.**

The build (`scripts/build-aura-drift-audio.mjs`) encodes deterministically and `--check` verifies
the committed pack without ffmpeg; `--masters DIR` and `--songs DIR` re-encode the ElevenLabs masters
and songs from local files that are not committed. See `assets/aura-drift/audio/README.md` for the
budgets (sfx at most 7 MiB, engines at most 2.5 MiB, music at most 12.5 MiB) and the pins.

**Not measured:** nobody has listened to the pack on speakers or headphones. The loudness and
peak numbers are measured; whether the mix sounds right is open.

## Commentary and voice

The radio comments on the race: eight drivers (Viktor, Rosi, Bruno, Heidi, Ilse, Gustav, Kurt,
Dolores) react to being overtaken, to hits (including Stink Bomb, Sticky Bomb and Nitro Thief),
to the player's crashes, to spider and zombie encounters and to the race result, and the marshal
comments on respawns (`marshal.1..6`), animal crossings (`marshal.7..12`), player wins
(`marshal.13..16`), spider warnings/hits/webs (`marshal.17..24`), zombie warnings/hits
(`marshal.25..28`), rough weather/lightning (`marshal.29`) and gift parcels / Apex Super Turbo pads
(`marshal.30`). The rules live in
`ui/js/desktop/apps/aura-drift-banter.js`: at most one line every seven seconds, never the same
speaker twice in a row in multi-car races (while solo 0-opponent runs allow consecutive marshal
announcements after cooldowns), at most one line of the same kind every twenty seconds and at most
one line of the same key every sixty seconds.

- **Variable wordings per line.** `aura_drift.marshal.1..16` each hold **eight** wordings per
  locale; `aura_drift.marshal.17..30` and all `aura_drift.banter.<driver>.<kind>` lines (nine
  kinds: `pass`, `passed`, `hit`, `got_you`, `wreck`, `win`, `style`, `spider` and `zombie`) each
  hold **six** wordings per locale. The radio cycles
  through the available wordings before repeating one and remembers them across races in the
  same window. Warmed voice clips take priority. The English voice uses the same wording
  index as the subtitle.
- **Expanded moments.** Alongside `style` and `marshal.13` to `marshal.16`, `marshal.17` to
  `marshal.30` and `banter.<driver>.spider` / `.zombie` cover the giant spider (approaching, hitting
  and getting webbed), Zombert (groans and hits), storms/lightning, bonus parcels/super turbo pads
  and mean weapon hits (`stink_hit`, `sticky_stick`, `siphon`).
- **The texts live in the locales.** `ui/lang/desktop/en.json` holds the english originals, every
  other locale holds its own matching set of translations. `scripts/build-aura-drift-woof-lines.mjs`
  generates `ui/js/desktop/apps/aura-drift-woof-lines.js` (102 lines / 644 English wordings that
  the voice speaks) from the english locale, so the table cannot drift away from the text the radio
  shows.
- **The voice** is the Underdog Woof model (ConwayResearch/Underdog-Woof, Underdog Non-Commercial
  Licence 1.0, free for non-commercial use with the credit "Voice by Underdog Woof"). It runs in
  a Web Worker, speaks english only and is switched off in the settings. Its weights are part of
  the game (`ui/3d/aura-drift/voice/`), nothing is downloaded. Every wording is a clip of its
  own in the memory cache and in IndexedDB, so the second time a wording comes around it is
  instant. The warm-up speaks the first wording of every line first and the alternatives
  afterwards, and it pauses while a race runs.
- **Cost:** 102 lines (86 x 6 + 16 x 8 = 644 wordings) take roughly
  three hours in the background at ~17 s per clip before every wording of every line is ready;
  until then the radio prefers the wordings that are already there.

## Accessibility

Keyboard-only start journey, visible `:focus-visible` outlines, a screen-reader control hint with
pointer-only touch controls hidden from the accessibility tree, touch targets of at least 56 px,
reduced motion (static menus and prints, no shake, weather or speed-line motion), and no colour-only state in the HUD.
A full WCAG 2.2 AA review has not been done.

## Desktop integration

Aura Drift opens maximized through the shared Desktop window manager.

Lazy module loading, one render loop per visible window, complete disposal of listeners, RAF,
AudioContext, WebGL resources, caches and observers, `isActive` gating, `app_aura_drift` plus
`aura_drift.*` keys in all sixteen `ui/lang/desktop/*.json` bundles, Standard and
Fruity chrome, and app-owned icon artwork.

The Desktop module loader loads the game modules and the three.js runtime (`ui/js/desktop/core/module-loader.js`).
FX atlas and shader definitions live in `aura-drift-fx-resources.js`; each FX instance
creates and disposes its own atlas. The particle update and event mapping stay in `aura-drift-fx.js`.
`aura-drift-env-fx.js` adds instanced ground contact shadows and biome optical highlights
(sunbeams, circling sky birds in every biome, drifting valley mist ribbons, animated alpine cable-cars, harbour
lighthouse beam, storm-lantern cones/pools and water wakes, salt UFO tractor beam and geysers,
industry power lines and plumes, glacier floodlights, and metro street-lamp cones and sky
searchlights), scaled by quality tier, reactive to `gust`/`wetness`, and frozen/hidden under reduced motion.
The life round adds prop-bound effects: campfire smoke, embers and glow, spray under the desert water wheel,
funnel smoke and mast lights on the container ship, sawdust over the sawmill blade, cement dust at the mixer,
steam over the hot springs and the metro street vents, the amber route display of the bus stops, and hover
craft cruising above the avenue in both directions.
`window.AuraDriftApp.stats()` is a read-only per-window diagnostic: race state, time, speed,
pause, quality, renderer kind and caches, post status and audio status.

## Module map (presentation side)

The load order is the list in `ui/js/desktop/core/module-loader.js`; `aura-drift.js` comes last. The
contracts of each module are in `ui/js/desktop/apps/aura-drift/AGENTS.md`. The modules that the newer rounds added:

| Module | Owns |
| --- | --- |
| `aura-drift-pictures.js` | The picture pack: portraits, weapon icons and the brand sheet (`AD.drawPortrait`, `AD.driverBadgeNode`, `AD.weaponIconNode`) |
| `aura-drift-look.js` | Sky and palette tables, the painted sponsor boards and signs (`AD.boards`) |
| `aura-drift-heroes.js` | The eight hero props in corner groups (`AD.createHeroes`, `AD.heroBudget`) |
| `aura-drift-pickups.js` | Item boxes, gifts, burst shards and boost pads (`AD.createPickups`) |
| `aura-drift-fx-weapons.js` | Frost, oil film, disco cones and mirror ball, popcorn, stun arcs, overdrive rim (`AD.createWeaponFx`) |
| `aura-drift-flames.js` | Exhaust flames, shock discs, road light and boost trails (`AD.createFlames`) |
| `aura-drift-ambient.js` | Birds, motes, drones, tumbleweeds, light shafts and searchlights (`AD.createAmbient`) |
| `aura-drift-sky.js` | Sky dome, weather, and `AD.atmos`: the shared gust clock and cloud shadows |
| `aura-drift-terrain.js` | Ground, salt flats and the night ground light (`LAND_GLOW`) |
| `aura-drift-space.js` | Audio space: reverb per biome, the bridge space, pass-by air, engine presence dip (`AD.createAudioSpace`) |
| `aura-drift-audio-bank.js` | The Ogg pack: priority loading, sample variants, engine layers |
| `aura-drift-music.js` | The race song and stingers, with the live synth as fallback |

## Troubleshooting: empty dark window

The original release used an `ad-` class prefix (`ad-overlay`, `ad-panel`, `ad-menu`, ...). Ad
blockers such as AdGuard and EasyList hide elements matching `[class^="ad-"]` with
`display: none !important`, so the whole UI was hidden while the game itself kept running: no
JavaScript error and no failed request. All app classes use the `agdrift-` prefix, which has no
`ad` substring and cannot match those filter rules. Never reintroduce `ad-`, `ads-`, `advert-` or
`cc-` prefixes in app classes, IDs or new file names.

`TestAuraDriftAvoidsAdBlockerClassPrefix` guards the source statically, and
`TestDesktopAuraDriftAdBlockerBrowser` injects a realistic `[class^="ad-"]` blocker rule into the
browser fixture and asserts the menu stays visible. If a window is still empty, whitelist the
Desktop origin in the ad blocker and reload.

The app shell also defends against partial module sets: it verifies required factories before
boot, shows a translated error panel with the missing file names and a reload button when one is
absent, and replaces the optional WebGL2 post pass with a no-op so the game stays playable on
Canvas 2D. `TestDesktopAuraDriftStaleLoaderBrowser` covers both cases.

## Boundaries

"Believable physics" means deterministic, frame-rate independent, collision-safe, tunable and
convincing, not an engineering-grade vehicle simulation. There is no multiplayer, backend,
agent tool, config switch, external API, online leaderboard or deployment.

Still open: listening passes on the sound pack; another play-test of the new opponent pace; frame
cost on integrated GPUs and during full races; 30-minute soak runs; acceptance on recorded reference
hardware; engineering-grade tyre data; a track editor; branch shortcuts; and the browser steering test above. The landmarks and the giant
spider have not been checked by a person in a race yet (how the spider reads at speed, and whether
the landmarks look right from the road); the landmark models are VARCO output and their licence
terms are recorded in `NOTICE.txt` but have not been reviewed beyond that. The zombie is new as
well: its walk, the fling, the groan levels and the braking feel have not been checked by a person
in a race yet. The eight new layouts, the career's goals and star times, the car pack, the photographic
surfaces and the new light have not been checked in a race by a person either.

## Verification

Run from the repository root. Scratch output (screenshots, builds) goes outside the repository,
for example `D:\tmp\agdrift-shots`.

```text
node scripts/test-aura-drift-physics.mjs
node scripts/test-aura-drift-tracks.mjs
node scripts/test-aura-drift-balance.mjs
node scripts/test-aura-drift-tricks.mjs
node scripts/test-aura-drift-features.mjs
node scripts/test-aura-drift-weapons.mjs
node scripts/test-aura-drift-modes.mjs
node scripts/test-aura-drift-camera.mjs
node scripts/test-aura-drift-world.mjs
node scripts/test-aura-drift-props.mjs
node scripts/test-aura-drift-flora.mjs
node scripts/test-aura-drift-career.mjs
node scripts/test-aura-drift-surfaces.mjs
node scripts/test-aura-drift-foliage.mjs
node scripts/build-aura-drift-pets.mjs --check
node scripts/test-aura-drift-pets.mjs
node scripts/test-aura-drift-weather.mjs
node scripts/test-aura-drift-banter.mjs
node scripts/test-aura-drift-landmarks.mjs
node scripts/test-aura-drift-animals.mjs
node scripts/test-aura-drift-zombie.mjs
node scripts/test-zombert-varco-motions.mjs
node scripts/test-desktop-pet-motion.mjs
node scripts/test-punk-pet.mjs --pet=zombert
node scripts/test-aura-drift-assets.mjs
node scripts/test-aura-drift-audio.mjs
node scripts/build-aura-drift-audio.mjs --check
node scripts/test-aura-drift-heroes.mjs
node scripts/test-aura-drift-pictures.mjs
python scripts/build-aura-drift-pictures.py --check
npm run build:aura-drift
node scripts/build-ui-bundles.js --check
go test ./ui -run 'TestAuraDrift|TestVirtualDesktopFirstPartyJSFilesStayBelowLineBudget|TestShippedWebAssetsLoadNothingExternal' -count=1
go test ./internal/desktop -run TestBuiltinAppsCarryStartMenuCategories -count=1
AURAGO_RUN_BROWSER_SMOKE=1 AURAGO_BROWSER_MUTE_AUDIO=1 go test ./ui -run '^TestDesktopAuraDrift' -count=1 -timeout 20m
```

What each group checks:

- **Physics** compares state hashes for identical input tapes at 30 and 144 render FPS, verifies
  solver bounds, low-grip understeer, wall contact at maximum speed, replay identity and tape
  round-tripping.
- **Tracks** validates the eight authored layouts and twenty generated daily routes: distinct
  shapes, spline round-trips, surface zones, drift zones and sector splits.
- **Balance** runs seeded AI-only laps on all eight tracks. It bounds lap times, wall contacts,
  weapon use, catch-up and weather determinism, verifies car parity and the drift reference bot,
  and pins opponent pace: the AI straight-line ceiling equals the physics solver's top speed for
  every car, and the field stays within 20 % of a full-throttle reference car's mean speed while
  reaching its peak speed.
- **Tricks, features, weapons, modes, world, props and banter** check the rule tables, the
  animal and crossing logic, weapon roulette and firing, mode rules (medals, sweeper, elimination,
  hot potato), world generation, prop placement and the banter lines.
- **Bridges** (inside `test-aura-drift-props.mjs`) checks that every track carries one or two
  bridges of its biome, that the piers stand outside the asphalt, that the deck keeps at least
  12 m above the road surface, that every foot is grounded, dry and clear of furniture, and that
  the bridges stay clear of the start line, curves, ramps, crossings and pads.
- **Ground cover** (`scripts/test-aura-drift-flora.mjs`) checks the spec table of all eight biomes, the
  deterministic cell fill (band, root height on the rendered triangle or the shoulder, no steep ground,
  harbour quay only, clear of stages, furniture, mascots and landmarks, and only between the scatter props),
  the density floor per biome with salt and glacier visibly sparser than the Alps and the forest, the cache
  flush, the density option and the nearest-first streaming. A stubbed three.js pass checks the cap, the wind
  shader, finite upright matrices, the fade at the rim, reduced motion, a lower tier, a rebuild with occupied
  circles, an evenly thinned cover under a binding cap, dispose, and for every biome that each tuft is drawn
  in the instanced mesh of its own kind.
- **Weather** checks the conditions contract: strikes only inside rain and snow, a per-biome storm
  bias, identical replays for one seed and different ones for another, grip never above the dry
  base, wetness that lingers after the sky clears, observed crossfades, and gust cues far enough
  apart that they do not stack.
- **Camera** runs every track, the daily seed and every camera mode, holds steer left and right,
  and checks the aim point on screen in 3D and in 2D (`screenRotation(pi/2)` maps car-left to
  smaller screen x).
- **Assets** checks the 12 GLBs of `v1` and the eight car GLBs of `cars-v2`, their manifests and
  budgets; `AURAGO_AURA_DRIFT_ASSETS_PARTIAL=1` skips the exact file-set check for partial packs.
- **Landmarks and spider** (`scripts/test-aura-drift-landmarks.mjs`) checks the landmark pack: the
  manifest against the files (bytes, SHA-256, triangles), the budgets, the six-landmark roster with
  no decor, the spider's three clips and skin, and a `generation.json` for each model. It then checks
  placements on all eight authored tracks and four daily seeds (clear of the road, furniture and
  mascots; none on glacier and Big City; the serpent in the water), the spider spot, the pure pose,
  collision braking, the 1.6 s cooldown, jumping over, the shield, `rules.spider: false` and ghost
  silence. It also binds the eight feet to the rig, plays the gait against the walk clip, and checks
  that a leg stops a car without damage, disable or hit event (player, opponent and ghost), that a
  jump, a cloak and the front legs while the spider rears let the car pass, that the gap between
  body and leg is wide enough for a car, and that the AI holds its lane and its speed cap.
  `--sim-only` skips the pack contract while the pack is being built. The browser test
  `TestDesktopAuraDriftLandmarksBrowser` runs the live race: the models load, the spider's clips
  advance and a real collision brakes the player. Run it with
  `$env:AURAGO_RUN_BROWSER_SMOKE='1'; go test ./ui -run '^TestDesktopAuraDriftLandmarksBrowser$' -count=1 -v`.
- **Rigged animals** (`scripts/test-aura-drift-animals.mjs`) checks the pack contract: the manifest
  against the files (bytes, SHA-256, triangles), the budgets, one skinned mesh with one material and
  at most four influences per vertex, the four clips with their durations and gait speeds, and a
  `generation.json` per animal that carries no link. It then checks the roster, that every track
  crosses with an animal the pack holds, and the runtime module against a stubbed three.js (clip
  rate bounds, mode changes, pause, dispose, no rig without the pack). The browser test
  `TestDesktopAuraDriftAnimalsBrowser` runs the live race on `alpenpass`: the rigged cows cross,
  walk and flail, the cow projectile trots off, a stage built before the pack arrived swaps its node
  models, and a probe renderer shows all five kinds up close. Run it with
  `$env:AURAGO_RUN_BROWSER_SMOKE='1'; go test ./ui -run '^TestDesktopAuraDriftAnimalsBrowser$' -count=1 -v`.
- **Zombie** (`scripts/test-aura-drift-zombie.mjs`) checks the pack's seven clips against the
  simulation constants (gait speeds, get-up length, 3.25 m scale), placement on all eight tracks (on a
  straight, clear of the spider, crossings, ramps, pads, furniture and destructibles, and the same for
  every seed), a schedule that is pure, continuous, on one half and inside its stretch, the flight,
  lying, get-up and return timing, the heavy-car and jump cases, identical ghost physics, slow cars that
  do not fling it, the groan timing and the AI lane bias. `scripts/test-zombert-varco-motions.mjs` checks
  the sources and provenance, loop seams, in-place hips, the pools and the game pack, and that no other
  pet ships pools. `TestDesktopAuraDriftZombieBrowser` runs the live race: the GLB with seven clips loads
  (not the stand-in), the mixer advances (unless reduced motion is on), and a real collision brakes the
  car and flings the zombie. Run it with
  `$env:AURAGO_RUN_BROWSER_SMOKE='1'; go test ./ui -run '^TestDesktopAuraDriftZombieBrowser$' -count=1 -v`.
- **Audio** checks manifest groups against the runtime contract, the engine set, aligned music
  stems, budgets and the decoded peak and loudness targets.
- **Heroes and pictures** (`scripts/test-aura-drift-heroes.mjs`, `scripts/test-aura-drift-pictures.mjs`)
  check the pack manifests against the files (bytes, triangles, the 5 MiB and 2 MiB budgets), the
  placements and the tier groups, and the picture pins. The pickup maths and the draw budget are guarded by
  `scripts/test-aura-drift-pickups.mjs`.
- **Go tests** check registration, the three-runtime load order, the locale keys in all sixteen
  languages, the ad-blocker class prefix, no external resources and the browser flows X.

### Visual survey

`ui/desktop_aura_drift_survey_browser_test.go` (`TestAuraDriftSurveyBrowser`) is skipped unless
`AURAGO_AURA_DRIFT_SURVEY=1`. It opens each scene in the browser, writes PNGs and logs `stats()`:

```text
$env:AURAGO_AURA_DRIFT_SURVEY='1'; $env:AURAGO_BROWSER_ARTIFACT_DIR='D:\tmp\agdrift-shots\survey'; go test ./ui -run '^TestAuraDriftSurveyBrowser$' -count=1 -v -timeout 30m
```

- `AURAGO_AURA_DRIFT_SCENES` takes a comma-separated filter, for example `biome-alpine,hud`.
- `AURAGO_AURA_DRIFT_QUALITY` sets the graphics tier for the run. Append `&reduced=0` to its
  value (`high&reduced=0`) to make the harness report `prefers-reduced-motion: no-preference`:
  headless browsers report `reduce`, which switches off the ambient effect layers (motes, rain
  ripples, speed streaks).
- `AURAGO_AURA_DRIFT_CUSTOM` names a file of async JavaScript; `__ARG__` in it is replaced by
  `AURAGO_AURA_DRIFT_ARG`.

Scenes: `biome-<id>` (8, parked chase shot), `run-<id>` (8, an autopilot quick race of about 29 s
of simulated time, sampled every 30 frames), `camera-<mode>` (4), `car-<id>` (8, showcase),
`weapon-<id>` (20), `night-high`, `night-bumper`, `trick-air`, `menu`, `results` and `hud`.

### Dev server and harness

```text
node scripts/aura-drift-dev-server.mjs
```

The server listens on `127.0.0.1:8791` (or the port given as the first argument) with no-store
caching. It serves `ui/` and the harness at `/harness`, which loads the real desktop module loader
and the app outside the desktop shell:

```text
http://127.0.0.1:8791/harness?track=alpenpass&autostart=1
```

Query parameters: `track`, `car`, `mode`, `quality`, `camera`, `autostart=1`, `seed`. Use it for
real-screen play; it is not shipped (`ui/testdata` is outside the web asset set).

The harness unregisters a service worker and clears the caches before it loads the app modules,
and reloads once if it found something. Without that step the browser keeps the scripts of the
first visit: the worker answers a `?v=dev` request from its cache, the files on disk never
arrive, and a fixed build keeps its old behaviour. One reload of the harness URL is therefore
enough to pick up a new build - and the first reload after an edit may show the reload itself.

Ownership: `ui/js/desktop/apps/aura-drift/AGENTS.md` (app modules and contracts), `ui/AGENTS.md`
(asset and locale rules), `internal/desktop/AGENTS.md` (catalog entry), `assets/aura-drift/AGENTS.md`
(model kit), and the plan above.
