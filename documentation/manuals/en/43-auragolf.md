# Chapter 43: AuraGolf — minigolf with 36 holes

AuraGolf is a 3D minigolf game for the Virtual Desktop. It runs entirely in your browser and
works offline: no account, no provider, no network call, no extra component and no configuration
switch. The holes, the worlds, the music and the sounds ship as a finished package inside your
AuraGo web resources. You need a browser with WebGL2 and hardware acceleration enabled.

The game is played locally on one device: one to four people share the same course and take
turns, one shot at a time. There is no online mode, no leaderboard and no accounts. Progress and
best scores are stored in the browser you play in.

## Opening and starting

You find AuraGolf in the start menu under **Games**. It opens in its own Desktop window.

When you open it for the first time, the game loads the world previews. If loading fails, the
window shows **The course could not be loaded. Try again.** with a **Try again** button. If WebGL2
is missing, it shows **3D graphics are not available. Enable hardware acceleration and try again.**
Unlike [Aura Drift](33-aura-drift.md), there is no flat 2D fallback view.

Allow some time for the first load. Measured, the time to the first picture was 7 to 14 seconds,
with a median of about 10 seconds. That measurement ran on a software renderer without a GPU; on a
real graphics card it is faster.

## The start screen

Under the title “AuraGolf” and the line “A little break, one putt at a time.” you see “36 holes ·
6 worlds · 1–4 players”. Below it is the section **Choose a round**:

| Card | What is behind it |
| --- | --- |
| **All 36 holes** | The full round across all six worlds in the order 1 to 36, par 146. |
| **Pirate Bay** to **Tharsis** | One card per world with its six holes, a preview picture, the world par, your best score and the star total. |
| **Practice** | Free practice. After it you pick any single hole. |

All worlds and all holes are playable from the start. Nothing has to be unlocked.

If a round was interrupted, a **Continue round** card appears above the list with the note
“Hole 7 of 36 · Players: …”. The unfinished round stays saved until you continue it or start a new
round.

**Stars.** Each hole shows up to three stars for your best score: three for under par, two for par,
one for over par. Without a best score there is no star. The world cards and the all-holes card
show the star total (for example “12/108”).

**Practice.** The Practice card opens **Choose a hole to practise**. The 36 holes are grouped by
world; each tile shows the number, the name, the par, the best score and the stars.

In wide windows the six world cards sit side by side. In narrower windows they wrap onto more rows
or into one column.

## The six worlds

Each world is its own diorama island, with its own sky, light, props and gravity. Each world starts
gently and ends with a finale.

| World | Holes | Par | Gravity | Rails | Features |
| --- | --- | --- | --- | --- | --- |
| **Pirate Bay** | 1–6 | 21 | 9.81 m/s² | wood | Sand around a turquoise lagoon, a ship as the landmark, palms, barrels, a cannon. Sailboats rock beside stilt houses, and sharks, turtles, rays and a whale patrol the lagoon. |
| **Jungle Temple** | 7–12 | 23 | 9.81 m/s² | stone | A carved stone head as the landmark, totems, torches, lianas, ferns, a waterfall and a sun wheel. Jade lanes run over dark moss. Two Desktop pets stand at the edge: **Kroko** the crocodile and **Rexi** the T-Rex. |
| **Moon Station** | 13–18 | 21 | 4.00 m/s² | metal | The island floats in space above a starfield with the Milky Way. Earth hangs in the sky. A habitat, a turning dish antenna, a rover, moon boulders and solar panels frame the violet lanes. There is no open water: a ball that falls over an open edge or into a pit is out of bounds. |
| **Ember Caldera** | 19–24 | 27 | 9.81 m/s² | stone | The course winds between red maples, lantern gates and pagodas, past a cinder cone. Molten rivers flow between basalt columns; falling into lava costs a penalty stroke. Rain falls as ash here. |
| **Glacier Crown** | 25–30 | 27 | 9.81 m/s² | stone | A view over a turquoise fjord, snowy spruces and chalets. The dark teal lane crosses ice channels and open crevasses. A dry crevasse counts as out of bounds. Rain falls as snow here. |
| **Tharsis** | 31–36 | 27 | 3.71 m/s² | metal | A blue route through a research station with glass habitats, launch pads, solar fields and dishes. Red mesas stand above a far canyon floor. The chasms are dry and count as out of bounds. At 3.71 m/s² the ball stays in the air almost as long as on the moon. |

Each course runs its main route from the tee to the hole. Most holes also have a risky shortcut: a
plank without rails, a jump over water or a canyon, a tunnel behind a door, a teleporter or a cannon.

### All 36 holes

The length is the length of the main route in metres.

| No. | Name | Par | Length | What is on the hole |
| --- | --- | --- | --- | --- |
| 1 | Anchor Cove | 2 | 12 m | straight, curve, green; the ship at anchor beside the green |
| 2 | Barrel Bumpers | 3 | 17 m | sand straight and bank, wooden plaza with three barrel bumpers |
| 3 | Plank Walk | 3 | 22 m | fork: sand bunker or a railless plank over the lagoon; lighthouse |
| 4 | Cannon Cove | 4 | 27 m | cannon deck, ramp, boardwalk on stilts around the lagoon; the cannon fires over the water |
| 5 | Smuggler's Cave | 4 | 27 m | hatch teleporter to a barrel, skull-rock tunnel, swinging anchor |
| 6 | Kraken's Whirlpool | 5 | 33 m | fork over a channel (bridge or jump), two bumpers, drawbridge gate, funnel |
| 7 | Temple Steps | 3 | 16 m | three terraces, bend, green; the stone head above the steps |
| 8 | Rolling Stone | 3 | 19 m | fork: long way round or a valley crossed by a rolling boulder |
| 9 | Stone Head | 4 | 24 m | fork: around the head or through its mouth, behind a stone door |
| 10 | Swinging Logs | 4 | 26 m | two bridges over a canal: one railed with two log pendulums, one railless; waterfall |
| 11 | Sacred Well | 4 | 27 m | steps, pond plaza, idol portals (teleporters), hairpin, funnel well |
| 12 | Golden Throne | 5 | 34 m | ramp, fork: two stone doors in alternating rhythm and a boulder, or a jump over the ravine |
| 13 | Touchdown | 2 | 14 m | straight, hill, green: the first lesson in low gravity |
| 14 | Boost Lane | 3 | 22 m | two boost plates, banked curve, regolith, a plaza with a void pit, two neon bumpers |
| 15 | Crater Pipe | 3 | 24 m | fork: S-shaped half-pipe or a jump over the canyon |
| 16 | Beam Station | 4 | 25 m | two teleporters, bridge over a rift, rotating radar arm |
| 17 | Zero-G Leap | 4 | 33 m | fork: detour behind a bulkhead door or a long jump over the canyon; two bumpers |
| 18 | Orbit Loop | 5 | 35 m | boost plate, vertical loop, fork (blast door detour or half-pipe), funnel |
| 19 | Lava Moat | 3 | 32 m | jump over the first lava river, plaza with a lava pool and two basalt drums, banked turn to the green |
| 20 | Basalt Bridge | 4 | 28 m | raised fork: left a basalt viaduct over the lava river, right a jump over it |
| 21 | Cinder Loop | 4 | 37 m | raised fork whose viaduct branch ends in a loop with a boost pad; right a jump over the lava; the green is a funnel |
| 22 | Slag Halfpipe | 5 | 33 m | half-pipe round a lava pond, sliding block, banked turn, hill, lava bomb pendulum |
| 23 | Obsidian Stair | 5 | 47 m | plaza, teleporter, basalt viaduct, steps down to the lower lane and back under the bridge |
| 24 | Eruption | 6 | 54 m | jump over the first river, boost and loop, plaza with a lava pool, gate, fork (jump or bridge the second river), funnel |
| 25 | Ice Gate | 3 | 31 m | ice sheet, closing gate, turn, jump over the first ice channel |
| 26 | Ice Cave | 4 | 35 m | glacier tunnel, turn, bumper before the green |
| 27 | Crevasse | 4 | 38 m | jump over a real crevasse, bridge over the frozen channel, banked turn, ice gap |
| 28 | Snowball Slope | 5 | 47 m | half-pipe, rolling snowball, steps down, jump over ice, sliding block |
| 29 | Frost Loop | 5 | 46 m | raised bridge with a boost pad into the loop, swinging ice ball, chasm before the funnel |
| 30 | Avalanche | 6 | 49 m | fork (ice cave or jump the crevasse), teleporter, bumper, jump over ice, funnel |
| 31 | Long Jump | 3 | 34 m | two wide jumps over the first chasms, with a banked turn between them |
| 32 | Crater Rim | 4 | 37 m | two banked curves along the crater rim, jump over the chasm, half-pipe into the green |
| 33 | Twin Loop | 5 | 42 m | boost pad into the first loop (radius 1.3 m), turn, second boost into the second loop (radius 1.5 m), jump |
| 34 | Canyon Bridge | 4 | 43 m | bridge deck over the chasm, steps down to the lane, jump |
| 35 | Base Tunnel | 5 | 47 m | fork (base tunnel or jump the chasm), radar arm, bumper, last jump |
| 36 | Olympus | 6 | 53 m | jump over the first chasm, boost into the loop, fork whose side branch jumps the second chasm, teleporter, funnel |

## Round and players

After you choose a round, the game asks **Who is playing?**:

- **Number of players**: one to four.
- **Colour**: eight colours — cream, coral, sky blue, lilac, lime, gold, pink, teal. Each colour is
  used once per round; colours already taken are locked.
- **Name**: up to 24 characters. Two identical names get a number added automatically.

The colour marks your ball, your chip in the HUD, your row on the scorecard and your step on the
podium. The ball itself is white; its band and two dots carry the colour.
The other players' balls are see-through, show their name and never block the active ball. If one
overlaps the active ball, it is hidden.

You play in turns: after each shot the next player goes. The HUD shows one chip per player with the
name, the stroke count and the note “your turn”. The stroke counts as soon as the ball is hit.

**Practice.** In Practice you play a single hole with any number of players. Practice rounds do not
count toward round bests, but they do improve the best score of that hole. After a practice hole
you get **Another hole**, which takes you back to the hole grid.

**Best scores.** For every hole the game keeps the lowest stroke count reached on it, the best of all
players on that hole. It also keeps a best per round: for the full round and for each world.

## Aiming and hitting

### Aiming

**With the mouse**: pull back from the ball, as with a slingshot. The strength follows the drag on
screen and does not depend on the camera zoom. Release to hit. Releasing right next to the ball, a
right click, a second finger or Escape cancels the drag.

**With the keyboard**: ← and → turn the direction, ↑ and ↓ set the strength, and Space hits. Held
keys change the value steadily; with Shift the steps are finer. The arrow keys work only in aim
mode. All keys are listed under [Controls](#controls).

At the start of a turn the direction turns by itself to follow the course path ahead of the ball, and
points at the hole once the ball is near it or off the path.

### The preview

A flowing aim ribbon shows where the ball would roll. It reaches to the first rail and a little
beyond, so you can see the rebound. Its width grows with the strength and its colour changes from
green through yellow to red. On medium and high quality, arrows travel along the ribbon; on low
quality and under reduced motion they stand still. A mark shows the first contact with a rail, and a
ring shows the strength. The strength readout also shows the expected roll on flat grass.

The preview follows the same rules as the game: it takes bumpers and boost plates into account, and
it ends at a teleporter, at a cannon or in the hole if the ball would drop in. A ribbon that ends in
water or out of bounds turns its end red. If you pull back into the dead zone, the ring and the meter
dim: the shot is cancelled.

**Gentle aim assist.** By default the game turns a shot up to four degrees toward the hole, but never
more than three degrees. If you prefer to aim exactly, switch the assist off in the settings.

### The ball on the course

| Surface | Braking | Note |
| --- | --- | --- |
| Grass | 0.80 m/s² plus 0.45 per second | Reference: a full-strength putt rolls 28 m on flat grass. |
| Sand | 2.60 m/s² plus 1.30 per second | Much shorter; the ball stays in the sand. |
| Wood | 0.70 m/s² plus 0.42 per second | Like grass, a little quicker. |
| Stone | 0.65 m/s² plus 0.40 per second | The quickest. |

Rails rebound the ball: wood with 0.78, stone with 0.82, metal with 0.80. The physics runs at a fixed
120 steps per second. The ball has a radius of 16 centimetres.

The hole takes the ball up to 2.4 m/s. A faster ball hits the far rim, hops up to three centimetres
and rolls on. It does not leave the course.

**Penalty strokes.** Water and out of bounds each cost one stroke. The ball returns to the spot of
your previous shot.

**Stroke limit.** A hole ends after `max(12, 2 · par + 2)` unsuccessful putts, and the card counts one
stroke more. On every hole with par 2 to 5 that is 12 putts and 13 strokes; on the par 6 holes (24
Eruption, 30 Avalanche, 36 Olympus) it is 14 putts and 15 strokes. Two putts before the end, the game warns
“Only 2 strokes left on this hole.” The last putt is announced: “Last stroke on this hole!”

**A shot that does not end.** If the ball is still rolling after 20 seconds, it stops where it is, and
the game says “The ball was out too long and stays here.” None of the 36 shipped courses reaches
this: the longest shot measured takes 12.8 seconds.

**Close miss.** If the ball stops less than 0.7 m from the centre of the hole, the game says “So close!”
and briefly opens the flag.

### Obstacles

| Obstacle | Where | What it does |
| --- | --- | --- |
| **Bumper** | Pirate Bay, Moon Station, Ember Caldera, Glacier Crown, Tharsis | A solid body — barrel, neon post or drum of the world's material — kicks the ball away at a minimum speed. |
| **Boost plate** | Moon Station, Ember Caldera, Glacier Crown, Tharsis | A glowing plate lifts the ball to a set speed when it enters: 9 m/s on the moon and Tharsis, 12 m/s on Ember Caldera and Glacier Crown. A loop needs a boost plate just before it. |
| **Teleporter** | all worlds | A ring or hatch: the ball reappears at the exit (a barrel, an idol arch, a transporter pad) and keeps a minimum speed. Usually a shortcut. |
| **Cannon** | Pirate Bay | Catches the ball, holds it for a moment and fires it in an arc to a target spot. |
| **Moving obstacles** | all worlds | Swinging anchor and logs, drawbridge, stone and bulkhead doors, a rolling boulder, the radar arm. The newer worlds add a sliding block, a lava bomb, an ice ball on a pendulum, a rolling snowball and a second radar arm. They repeat in a cycle set for each course, follow the game time and are drawn from exactly the shape the ball bounces off. |

**The island below the course.** The ground lies 6 centimetres under the lane, also under hills and
steep bends. The gaps under the jumps are a water trench on Pirate Bay and the Jungle Temple, lava on
Ember Caldera, ice water on Glacier Crown, and a chasm without liquid on Moon Station and Tharsis.

Gold chevrons at the edges mark the take-off, and two mint bars mark the landing. These are painted
hints on the ground. Only a boost plate in the middle of the lane speeds the ball up.

## Hits and celebrations

When you hit, the putter swings back, further with more strength, and the ball squashes slightly in
the direction of the shot. At the moment of impact the picture holds for a split second. A firm hit
on grass throws up felt fibres. Each hit sounds according to its strength: soft, normal or firm.
With reduced motion the putter does not swing back.

**Slow motion at the hole.** If the ball comes close enough to drop in or roll out, time slows to about
a third and the camera moves closer to the cup. This lasts at most 1.6 seconds and happens once per
shot. The physics keeps running at the same rules; only the pace changes. A ball that rolls past the
hole ends the slow motion. With reduced motion there is no slow motion.

**Dropping in.** The ball swirls into the cup, a column of light in the colour of the world rises and
the flag snaps open. The camera stays about 0.8 seconds on the cup before it glides to the next ball.

**Celebrations by result.** Every ball in the cup gets a gold ring on the green and a column of light in
the colour of the world. The better the result, the more is added:

- **Par:** a little confetti in the colours of the world.
- **Birdie and eagle:** a crown of sparks and two small rockets; the score appears after 1.6 seconds.
- **Hole-in-one (ace):** eleven rockets in volleys over about four seconds, a gold rain and a camera
  sweep around the cup. The score appears after 3.4 seconds.
- **Bogey and worse:** only the ring and the column of light.

With reduced motion only the rings remain.

**Water and lava.** A ring spreads on the surface and drops are thrown up. Lava throws glowing chunks,
ice water throws bright shards. The camera holds for about 0.75 seconds.

**Close miss.** If the ball rolls past the hole or hops over the rim, a pale ring flashes, the flag
opens briefly and the crowd sighs.

**Landing beside the lane.** If the ball lands in the ground beside a lane, grains spray up and a
small cloud rises. Not with reduced motion.

**Mascots.** On the Jungle Temple, Kroko and Rexi hop after a good shot (par or better) and turn away
after a bad shot or a splash. A mascot that stands between the camera and the ball is hidden.
With reduced motion they stand still.

**The trophy.** At the end of a round the result shows a gold trophy that slowly turns, follows the
pointer a little and lets a light sweep run over the gold. On low quality or without 3D support a flat
trophy appears. With reduced motion the 3D trophy stands still.

## Camera and views

When a course loads, the camera flies along the lane, from the tee to the hole, 2.2 m behind the
path and 3.2 m above it, looking 2.5 m ahead. The flight takes 0.35 seconds per metre of lane, between
2.5 and 6 seconds. It ends at once if you click, scroll, press a key, drag the view, hit or use
**To the ball**. With reduced motion the flight is skipped.

After that the camera shows the overview of the course. It adapts to the size of the island: a small
island keeps a fixed view of the midpoint between tee and hole; a larger one is framed from up to 90
metres away so that the routes, forks and loops fit in view. **O** (**Overview**) brings it back, and
**F** (**To the ball**) returns to the ball.

Press **C** to switch between the two working modes:

| Mode | What you see |
| --- | --- |
| **Camera** | The surroundings. Dragging with the left mouse button moves the course over the ground, dragging with the right mouse button turns the view, and the wheel zooms. You cannot hit from this mode; the game asks you to aim. |
| **Aim** | A close view of the ball with the aim line, the strength readout and an arrow at the edge that points at the hole when it is out of view. |

Two settings control the camera: **Camera behind the ball on every shot** (off) moves the view behind
the ball at the start of each turn, and **Follow the ball while it rolls** (on) lets the view follow
the rolling ball.

When every player has finished the hole, the camera swings round the cup before the scorecard
appears. With reduced motion it jumps straight there.

## Controls

| Input | Effect |
| --- | --- |
| Drag away from the ball, then release | Aim and hit |
| Drag with the left mouse button, starting away from the ball | Move the view over the ground |
| Drag with the right mouse button | Turn the view |
| Mouse wheel | Zoom |
| ← and → | Aim direction (with Shift, finer) |
| ↑ and ↓ | Strength (with Shift, finer) |
| Space | Hit |
| C | Switch between Camera and Aim |
| M | Show or hide the lane map |
| F | To the ball |
| O | Course overview |
| Escape | Cancel a drag, then step back one menu step, then close the open panel or pause |
| ? | Open the game guide |

On touch devices you switch between Camera and Aim with the **Camera** button. In Aim mode, one
finger dragged back from anywhere on the picture hits; two fingers zoom and pan. In Camera mode one
finger looks around.

**Lane map.** The **Map** button shows a map of the course. It shows the bounds, the water, the tee,
the hole, every ball and the predicted path of the active ball. The game remembers whether the map is
shown.

## Weather and time of day

Four worlds simulate weather and time of day: Pirate Bay, the Jungle Temple, Ember Caldera and Glacier
Crown. Moon Station and Tharsis keep their own sky.

Each round draws one seed. The seed fixes the weather, the clock, the wind, the wetness and the puddles
of every hole. All players of a round share the same sky and the same puddles, and a continued round
keeps its sky. The weather changes on every hole, and the clock runs on — the night passes faster than
the day.

The kinds are called **Sunny**, **Cloudy**, **Rain** and **Storm**. Rain and storm make the lane wet and
form puddles; sunny and cloudy weather leave it dry.

On Ember Caldera the same weather falls as ash (ash rain, ash storm). On Glacier Crown it falls as snow
(snowfall, blizzard). There only the colour, length and speed of the streaks change. Ash and snow do not
wet the lane and do not form puddles.

Wet grass rolls a shorter distance. Puddles form on flat grass and sand beside the route, never on
bridges, rails, slopes, the tee or the hole. A firm shot loses about a quarter of its roll across a
puddle, a slow putt stops in it, and a ball at rest in a puddle comes out with a small tap. The wind only
turns the flag and slants the rain; it never moves the ball.

The weather line and the lane map name the weather, the clock and the puddles. The expected roll in the
strength readout falls on a wet lane.

You can switch the simulation off in the settings under **Weather & time of day**, even in the middle of
a round. Each hole then keeps the plain look of its world.

## Scoring and best scores

At the end of each hole a banner shows the result: hole-in-one, eagle, birdie, par, bogey, or “double
bogey or worse”. A line appears when you set a new best (not in practice). A streak message appears when
you play three holes in a row under par: “3 holes in a row under par!”

When all players have finished the hole, the **Scorecard** appears: a table with one row per player, one
column per hole, a par row and the columns **Total** and **±Par**. The results of the finished hole are
coloured. **Next hole** goes on.

After the last hole you see the result. With several players this is a podium with the first three
places; equal totals share a place (1, 1, 3). With one player you get a result card with the total, ±Par
and the best score. The result also shows the gold trophy (see [Hits and celebrations](#hits-and-celebrations)).
**Play again** starts the same mode with the same players and colours.

## Settings

Open the settings window with the gear button in the top bar. It has five groups:

### Sound

- **Music**: slider from 0 to 100 per cent, default 20 per cent. The current track is shown beside it.
  **Next track** skips ahead, and **Mute** silences everything.
- **Sound effects**: slider from 0 to 100 per cent, default 65 per cent.

Sound starts only after a click or key press. If the music cannot be loaded, the game says “Music is not
available. You can keep playing.”

**Sounds.** Hits sound soft, normal or firm, depending on strength. Bumpers, the cup, water, lava, the
cannon and teleporters have their own sounds, and the crowd cheers, applauds, sighs or gasps depending on
the result. Each world has its own ambience and its own win jingle. The music changes with the world and
fades over smoothly.

### Graphics

The **Automatic** level starts at *Medium*. It drops to *Low* when fewer than 38 frames per second arrive
for two seconds, at the earliest six seconds after the last change. It returns to *Medium* when at least
55 frames per second arrive for ten seconds, at the earliest twelve seconds after the last change. When
the game changes the level by itself, a note says: “The graphics were adjusted for smoother play.”

| | Low | Medium | High |
| --- | --- | --- | --- |
| Pixel ratio | 1 | up to 1.5 | up to 2 |
| Shadows | none (blob shadow under the ball) | 1024 px, PCF | 2048 px, PCF |
| Bloom | off | on, one-third resolution | on, half resolution |
| Colour grade | off | on | on |
| Ambient occlusion and tilt-shift blur | off | off | on |
| Environment map | on | on | on |
| Sky | gradient, sun, Earth; no clouds, twinkle or shooting stars | plus clouds and shooting stars | plus coloured star twinkle and sparkles |
| Water | static gradient and shore foam | animated | plus glints |
| Surface detail and rail contact shading | off | on | on |
| Ball dimples | off | on | on |
| Flames (torches, braziers) | the kit's own flame | soft animated flames | soft animated flames |
| Flags wave | no | yes | yes |
| Scatter props | off | on | on |
| Sea life (Pirate Bay) | off | medium (10 sharks, 6 schools, turtles, rays, whale) | full (15 sharks, 11 schools, turtles, rays, whale) |
| Mascots (Jungle Temple) | 1 nearest | 2 nearest | 2 nearest |
| Sway, flicker, dish | off | on | on |
| Particles (max per pool; confetti: half) | 60 | 160 | 320 |
| Ball trail | off | on | on |
| Trophy at the end of a round | flat trophy | 3D trophy | 3D trophy |

### Controls

- **Gentle aim assist towards the hole** (default on): turns a shot up to four degrees toward the hole,
  but never more than three degrees.
- **Camera behind the ball on every shot** (default off)
- **Follow the ball while it rolls** (default on)

### Weather

- **Weather & time of day** (default on) with a short explanation below it.

### Display

- **Reduce decorative motion**: turns off the intro flight, camera sweeps, the sweep around the cup after
  a hole-in-one, camera shake, decorative particles, confetti and fireworks, slow motion and the close-up at
  the hole, the growing gold ring, the pulse of the cup glow, the sway of plants, the flicker of torches
  and lamps, the turning dish, the teleporter rings, the waving of the flags, the moving arrows on the aim
  ribbon, and the animation of the water and sky. The ball and its trail stay. The trophy and the mascots
  stand still. Moving obstacles keep moving, because they are part of the game.

Reduced motion also follows the operating system setting for reduced motion; the box in AuraGolf turns it on
in addition.

## Saving

Everything AuraGolf saves stays in the browser you play in: not on the server and not in your AuraGo
account. There are three entries:

| Entry | Content |
| --- | --- |
| `aurago.desktop.minigolf.round.v2` | The current round with the players' colours and the seed that fixes the weather. |
| `aurago.desktop.minigolf.best.v2` | Best scores per round, best scores per hole and the course set they belong to. |
| `aurago.desktop.minigolf.settings.v1` | Volumes, graphics level, motion, camera follow and aim camera, aim assist, weather, introduction state and map display. |

The game saves after every completed shot. When you open it again, it resumes at the last completed
position; an interrupted shot does not count. If the browser blocks storage, the game still works but
cannot keep progress. It then says: “Progress cannot be saved in this browser. You can keep playing.”

**Reset progress.** The old entries `round.v1` and `best.v1` are deleted once, without migration. If no
v2 progress exists afterwards, the game says once: “AuraGolf was reworked. Old progress and best scores
were reset.”

**The change from 18 to 36 holes.** The 18 holes of an earlier state got new IDs. A round saved with the
old IDs can no longer be continued. A round of the old 18-hole set itself still continues as an 18-hole
round. `best.v2` records the course set: when it changes, the round bests of the old set are dropped,
but the hole bests of holes that still exist are kept.

## Troubleshooting

| Symptom | Cause and remedy |
| --- | --- |
| The window stays on “Preparing the greens…”. | The course does not load. **Try again** repeats the attempt. If it keeps failing, check the web resources of your installation. |
| “3D graphics are not available.” or the picture stays dark. | The browser does not provide WebGL2, or hardware acceleration is off. Enable it in the browser settings and restart the window. There is no 2D fallback. |
| “Progress cannot be saved in this browser.” | The browser blocks local storage (private mode, storage permission). The game keeps running but keeps no progress. |
| “Music is not available.” | The sounds could not be loaded. Sound starts only after a click or key press; click once in the window. |
| The game stutters. | Set graphics to **Low**, or leave it on **Automatic**. Automatic drops to *Low* anyway if the frame rate stays too low for too long. |
| The flag does not wave, the trophy is flat. | Graphics are on **Low**, reduced motion is on, or the browser provides no 3D (WebGL2). On *Medium* or *High* flags wave and the trophy turns. |
| The ball sticks to a rail or rolls back unexpectedly. | The preview only shows up to the first rail and a little of the rebound. Check the ribbon's red end and the marks. |
| After loading, the camera flies over the course for a long time. | The flight takes up to 6 seconds. A click, a key press or **To the ball** ends it at once. |
| Nothing happens when you try to aim. | You are in Camera mode, which does not hit. Switch to Aim with **C** or the **Camera** button. |
| An old round does not continue. | Its course set was replaced by the change from 18 to 36 holes. Start a new round. |

When the tab is minimised or moved to the background, simulation and sound pause. The pause menu offers
**Continue**, **Help** and **Main menu**. **Main menu** keeps the round saved in the background.

## Limits

- **No multiplayer over the network.** One to four people play on one device, taking turns. There are no
  online rounds and no leaderboard.
- **No server storage.** Best scores and progress belong to the browser profile you play in.
- **No 2D fallback.** AuraGolf needs WebGL2 and hardware acceleration.
- **Fixed course set.** The 36 holes are built in. There is no course editor.
- **Blender is a tool, not a dependency.** The game does not need Blender at run time.
- **Stars only for the best score.** The stars count the best score on a hole, not the history of a round.
- **Licence note.** The seven music tracks are generated with ElevenLabs, and most sound effects are too.
  The remaining effects are public-domain (CC0) recordings. The in-game credits name each source and its
  licence.
- **Measurements are machine values.** The load times and frame rates in the technical documentation come
  from a software renderer and are not hardware acceptance.

## References

- Technical documentation: [AuraGolf](../../minigolf.md) — how the game package is built,
  physics, weather, sound, budgets and the verification procedure.
- Overview of all apps: [chapter 4](04-webui.md).
- General help with installation and browser problems: [chapter 16](16-troubleshooting.md).
- Another pure browser game that needs no provider: [Aura Drift](33-aura-drift.md).

---

**Previous Chapter:** [Chapter 42: Runenpfad](./42-runenpfad.md)
**Next Chapter:** [Chapter 44: AuraPinball](./44-aurapinball.md)
