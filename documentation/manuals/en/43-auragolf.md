# Chapter 43: AuraGolf — minigolf with 36 holes

AuraGolf is a 3D minigolf game for the Virtual Desktop. It runs entirely in your browser and
works offline: no account, no provider, no network call, no extra component and no configuration
switch. The holes, the worlds, the music and the sounds ship as a finished package inside your
AuraGo web resources. All you need is a browser with WebGL2 and hardware acceleration enabled.

> **Eighteen or thirty-six?** AuraGolf has **36 holes in six worlds**. The desktop manifest entry
> still says 18 holes; that is an older state. What counts is the current one: the start screen
> itself reads “36 holes · 6 worlds · 1–4 players”, and that many course files ship with the
> installation.

Play happens locally on one device: one to four people share the same hole, take turns and hand
over the shot. No online mode, no leaderboard, no accounts. Progress and best scores live in the
browser you play in.

## Opening and starting

You find AuraGolf in the start menu under **Games**. The entry opens a maximised window; the view
of the hole and the putting controls are both on screen.

On first open, the game loads the world previews. If the load stalls, the window shows “The
course could not be loaded. Please try again.” with a **Try again** button. If WebGL2 is missing,
you get “3D graphics are unavailable. Enable hardware acceleration, then try again.” instead —
unlike [Aura Drift](33-aura-drift.md), there is no flat 2D fallback.

Allow for loading time: the technical documentation measures 7 to 14 seconds until the first
frame, with a median of about 10 seconds. That measurement came from a software renderer without
a GPU; on a real graphics card it is faster.

## The start screen

Below the title “AuraGolf” and the line “A little escape, one putt at a time.” you find
“36 holes · 6 worlds · 1–4 players”. Under that comes the choice **Choose a round**:

| Card | What is behind it |
| --- | --- |
| **All 36 holes** | The full round over all six worlds in the order 1 to 36, par 146. The card shows a collage of the six world previews. |
| **Pirate Bay** to **Tharsis** | One card per world with six holes each, a preview image, the par of the world, a best score and a star total. |
| **Practice** | Free practice: afterwards you pick any hole from a grid. |

Every world and every hole is available from the start. There is nothing to unlock.

If a round was interrupted, a **Continue round** card appears above it with “Hole 7 of 36 ·
Players: …”. The unfinished round stays saved until you continue it or start a new one.

**Stars.** Every hole shows up to three stars for your best score: three for under par, two for
exactly par, one for over par. Without a best score there is no star. The world cards and the
“All 36 holes” card show the star total (around “12/108”).

**Practice.** The “Practice” card leads to **Pick a hole to practise**. There the 36 holes stand
grouped by world; each tile shows number, name, par, best score and stars.

From a window width of 1100 pixels the six world cards share one row, so the start screen fits a
1280×760 window without scrolling. Below that the grid drops to two columns, below 560 pixels to
one.

## The six worlds

Every world is its own diorama island with its own sky, its own light, its own props and its own
gravity. Every world starts gently and ends with a finale.

| World | Holes | Par | Gravity | Rails | Character |
| --- | --- | --- | --- | --- | --- |
| **Pirate Bay** | 1–6 | 21 | 9.81 m/s² | wood | Sand around a turquoise lagoon, a ship as the hero prop, palms, barrels, a cannon. Sailboats bob in front of stilt houses; sharks, turtles, mantas and a surfacing whale patrol the lagoon. |
| **Jungle Temple** | 7–12 | 23 | 9.81 m/s² | stone | A carved stone head as the hero prop, totems, torches, lianas, ferns, a waterfall, a sun wheel. Jade lanes stand out against dark moss. Two desktop mascots stand trackside: **Kroko**, the crocodile, and **Rexi**, the T-Rex. |
| **Moon Station** | 13–18 | 21 | 4.00 m/s² | metal | The island floats in space above a starfield with a Milky Way band, the Earth hangs in the sky. A habitat, a dish antenna, a rover and solar arrays shape the violet lanes. There is no open water here: a ball that falls over an open edge or into a pit is out of bounds. |
| **Ember Caldera** | 19–24 | 27 | 9.81 m/s² | stone | The route winds between red maples, lantern gates and pagodas, past a cinder cone. Molten currents flow between the basalt columns; dropping into the lava costs a penalty stroke. Rain falls here as ash. |
| **Glacier Crown** | 25–30 | 27 | 9.81 m/s² | stone | A view over a turquoise fjord, snowy spruces and chalets. The dark teal lane crosses ice channels and open crevasses. A dry crevasse counts as out of bounds. Rain falls here as snow. |
| **Tharsis** | 31–36 | 27 | 3.71 m/s² | metal | A blue route through a research station with glass habitats, launch pads, solar arrays and dishes. The red mesas stand above a distant canyon floor. The chasms are dry and out of bounds. At 3.71 m/s² the ball stays in the air almost as long as on the moon. |

The holes of each world are built so that the main route leads from the tee to the cup; most of
them also have a risky shortcut — a plank without rails, a jump over water or a canyon, a tunnel
behind a door, a teleporter or a cannon.

### All 36 holes

The length column is the length of the main route in metres.

| No. | Name | Par | Length | What is on it |
| --- | --- | --- | --- | --- |
| 1 | Anchor Cove | 2 | 12 m | straight, curve, green; the ship at anchor beside the green |
| 2 | Barrel Bumpers | 3 | 17 m | sand straight and bank, wooden plaza with three barrel bumpers |
| 3 | Plank Walk | 3 | 22 m | fork: sand bunker or a railless plank bridge over the lagoon; lighthouse |
| 4 | Cannon Cove | 4 | 27 m | cannon deck, ramp, boardwalk on stilts around the lagoon; the cannon fires over the water |
| 5 | Smuggler’s Cave | 4 | 27 m | hatch teleporter to a barrel, skull-rock tunnel, swinging anchor |
| 6 | Kraken’s Whirlpool | 5 | 33 m | fork over a channel (bridge or jump), two bumpers, drawbridge gate, funnel |
| 7 | Temple Steps | 3 | 16 m | three terraces, bend, green; the stone head above the steps |
| 8 | Rolling Stone | 3 | 19 m | fork: the long way, or a valley crossed by a rolling boulder |
| 9 | Stone Head | 4 | 24 m | fork: around the head or through its mouth, behind a stone door |
| 10 | Swinging Logs | 4 | 26 m | two bridges over a canal: railed with two log pendulums, or railless |
| 11 | Sacred Well | 4 | 27 m | steps, pond plaza, idol portals (teleporters), hairpin, funnel well |
| 12 | Golden Throne | 5 | 34 m | ramp, fork: two stone doors in alternating rhythm and a boulder, or a jump over the ravine |
| 13 | Touchdown | 2 | 14 m | straight, hill, green: the first lesson in low gravity |
| 14 | Boost Lane | 3 | 22 m | two boost plates, banked curve, regolith, a plaza with a void pit, two neon bumpers |
| 15 | Crater Pipe | 3 | 24 m | fork: S-shaped half-pipe or a jump over the canyon |
| 16 | Beam Station | 4 | 25 m | two teleporters, bridge over a rift, rotating radar arm |
| 17 | Zero-G Leap | 4 | 33 m | fork: detour behind a bulkhead door or a long jump over the canyon; two bumpers |
| 18 | Orbit Loop | 5 | 35 m | boost plate, vertical loop, fork (blast door detour or half-pipe), funnel |
| 19 | Lava Moat | 3 | 32 m | jump over the first lava river, plaza with a lava pool and two basalt drums, banked turn to the green |
| 20 | Basalt Bridge | 4 | 28 m | elevated fork: left branch a basalt viaduct over the lava river, right branch jumps it |
| 21 | Cinder Loop | 4 | 37 m | elevated fork whose viaduct branch ends in a loop with a boost pad; right branch jumps the lava; the green is a funnel |
| 22 | Slag Halfpipe | 5 | 33 m | sweeping half-pipe around a lava pond, sliding block, banked turn, hill, lava bomb pendulum |
| 23 | Obsidian Stair | 5 | 47 m | plaza, teleporter, basalt viaduct, steps down to the lower lane and back under the bridge to the green |
| 24 | Eruption | 6 | 54 m | jump over the first river, boost and loop, plaza with a lava pool, gate, fork (jump or bridge the second river), funnel |
| 25 | Ice Gate | 3 | 31 m | ice sheet, closing gate, turn, jump over the first ice channel |
| 26 | Ice Cave | 4 | 35 m | glacier tunnel, turn, bumper before the green |
| 27 | Crevasse | 4 | 38 m | jump over a real crevasse, bridge over the frozen channel, banked turn, ice gap |
| 28 | Snowball Slope | 5 | 47 m | half-pipe, rolling snowball, steps down, jump over ice, sliding block |
| 29 | Frost Loop | 5 | 46 m | elevated bridge with a boost pad into the loop, swinging ice ball, chasm before the funnel |
| 30 | Avalanche | 6 | 49 m | fork (ice cave or jump the crevasse), teleporter, bumper, jump over ice, funnel |
| 31 | Long Jump | 3 | 34 m | two wide jumps over the first chasms with a banked turn between them |
| 32 | Crater Rim | 4 | 37 m | two banked curves along the crater rim, jump over the chasm, half-pipe into the green |
| 33 | Twin Loop | 5 | 42 m | boost pad into the first loop (radius 1.3 m), turn, second boost into the second loop (radius 1.5 m), jump |
| 34 | Canyon Bridge | 4 | 43 m | bridge deck over the chasm under it, steps down to the lane, jump |
| 35 | Base Tunnel | 5 | 47 m | fork (base tunnel or jump the chasm), spinning radar arm, bumper, last jump |
| 36 | Olympus | 6 | 53 m | jump over the first chasm, boost into the loop, fork whose side branch jumps the second chasm, teleporter, funnel |

## Round and players

After you pick a round, the game asks **Who’s playing?**:

- **Number of players**: one to four.
- **Colour**: eight colours — Cream, Coral, Sky blue, Lilac, Lime, Gold, Rose, Teal. Each colour
  is used only once per round; colours already taken are blocked.
- **Name**: up to 24 characters. Two identical names automatically get a number appended.

The colour marks the ball, the chip in the HUD, the row in the scorecard and the step of the
winner’s podium. The other players’ balls stay translucent, carry their names and never block the
active ball; a marker that overlaps the active ball disappears.

Play alternates: after every shot the next player is up. The HUD shows one chip per player with
name, stroke count and the note “playing”; the stroke counts as soon as the ball is struck.

**Practice.** In practice you play a single hole with any number of players. Practice rounds do
not count towards round best scores, but they do improve the best score of that hole. After
practice you get **Another hole**, which returns to the hole grid.

**Best scores.** For every hole the game remembers the lowest stroke count reached on it — the
best of all players on that hole. It also keeps a best score per round: for the full round and
for each single world.

## Aiming and putting

### Aiming

**With the mouse**: drag back from the ball, like a slingshot. The strength follows the drag on
screen and does not depend on the camera zoom. Releasing putts. Releasing right next to the
ball, a right click, a second finger or Escape cancels the drag.

**With the keyboard**: ← and → turn the direction, ↑ and ↓ set the strength, Space putts. Held keys
act continuously, with Shift the steps are finer. The arrow keys only work in aim mode; every
shortcut is listed in the table under [Controls](#controls).

At the start of a turn the aim follows the course path ahead of the ball on its own and points at
the cup once the ball is near it or off the path.

### The preview

A dotted line shows where the ball would roll. It reaches the first rail and a short stretch
beyond, so you can see the rebound. The dots grow with the distance so they stay readable from
the overview; a small ring marks the first contact with a rail, a colour-graded ring marks the
strength. The strength readout also names the expected roll distance on flat grass.

The preview follows the same rules as the game: it accounts for bumpers and boost pads and ends
at a teleporter, at a cannon or in the cup if the ball would drop in there. A preview that ends
in water or out of bounds turns its last dots red. Pull back into the dead zone and the ring and
the readout dim: the shot is cancelled.

**Gentle aim assist.** By default the game aligns a shot that is within four degrees of the cup,
and by no more than three degrees. If you prefer to aim exactly, switch the assist off in the
settings.

### The ball on the hole

| Surface | Deceleration | Note |
| --- | --- | --- |
| Grass | 0.80 m/s² plus 0.45 per second | The reference: full strength rolls 28 m on flat grass. |
| Sand | 2.60 m/s² plus 1.30 per second | Clearly shorter; the ball settles in the sand. |
| Wood | 0.70 m/s² plus 0.42 per second | Like grass, only a touch quicker. |
| Stone | 0.65 m/s² plus 0.40 per second | The fastest. |

The rails bounce too: wood at 0.78, stone at 0.82, metal at 0.80. Ball and course run at a fixed
120 steps per second; the ball has a radius of 16 centimetres.

The cup takes the ball up to 2.4 m/s. A faster ball clips the rim, hops at most three centimetres
and rolls on — it does not leave the course.

**Penalties.** Water and a ball out of bounds cost one stroke each; the ball returns to the place
you last struck it from.

**Stroke limit.** A hole ends after `max(12, 2 · par + 2)` unsuccessful putts, and one stroke more
is counted on the card. On every hole with par 2 to 5 that is 12 putts and 13 strokes; on the two
par 6 finales — Eruption and Avalanche — it is 14 putts and 15 strokes. Two putts before the end
the game warns you (“Only 2 strokes left on this hole.”), and the last one is announced (“Last
stroke on this hole!”).

**A shot that never ends.** If the ball is still moving after 20 seconds it comes to rest where it
is, and the game says “The ball took too long. It stays where it is.” This never happens on the 36
shipped holes — the longest shot measured on them takes 12.8 seconds.

**Just missed.** If the ball comes to rest less than 0.7 m from the centre of the cup, the game
says “So close!” and opens the flag briefly.

### Obstacles

| Obstacle | Where | What it does |
| --- | --- | --- |
| **Bumper** | Pirate Bay, Moon Station, Ember Caldera, Glacier Crown, Tharsis | A solid body — a barrel, a neon pylon or a drum of the world’s material — kicks the ball away at a minimum speed. |
| **Boost plate** | Moon Station, Ember Caldera, Glacier Crown, Tharsis | A glowing plate lifts the ball to a fixed speed on entry: 9 m/s on the moon and on Tharsis, 12 m/s on Ember Caldera and Glacier Crown. A loop needs a boost plate shortly before it. |
| **Teleporter** | all worlds | A ring or a hatch: the ball reappears at the exit (a barrel, an idol arch, a transporter pad) and keeps a minimum speed. Mostly a shortcut. |
| **Cannon** | Pirate Bay | Catches the ball, holds it for a moment and fires it along an arc onto a target spot. |
| **Moving obstacles** | all worlds | Swinging anchor and swinging logs, drawbridge, stone and bulkhead doors, rolling boulder, radar arm, and in the newer worlds a sliding block, a lava bomb, an ice ball on a pendulum, a rolling snowball and a second radar arm. They run periodically with one shared cycle per hole, follow the physics time and are drawn from exactly the shape that collides. |

**The island under the hole.** The ground runs 6 cm under the lane, also under hills and steep
bends. The gaps under the jumps are a trench of water on Pirate Bay and Jungle Temple, lava on
Ember Caldera, ice water on Glacier Crown and a chasm without liquid on Moon Station and Tharsis.

Gold chevrons at the edges mark take-off and two mint bars show the landing. These are painted
guides; only a boost plate in the centre of the lane accelerates the ball.

## Camera and views

The camera opens with a flight: it travels along the hole on load, 2.2 m behind the path and
3.2 m above it, looking 2.5 m ahead. The flight takes 0.35 seconds per metre of lane, so between
2.5 and 6 seconds. It ends at once if you click, scroll, press a key, drag the view, putt or use
**To the ball**. With reduced motion the flight is skipped entirely.

After that the camera shows the course overview. It adapts to the size of the island: a small
island keeps the fixed view of the midpoint between tee and cup, a larger one is framed from up
to 90 m away so that routes, forks and loops fit into the picture. **O** (**Course overview**)
calls it up again, **F** (**To the ball**) takes you back to the ball.

With **C** you switch between the two ways of working:

| View | What you see |
| --- | --- |
| **Camera** | The surroundings. Dragging with the left mouse button moves the course along the ground, dragging with the right mouse button rotates the view, the mouse wheel zooms. You cannot putt in this view; the game asks you to aim instead. |
| **Aim** | The close view at the ball with the dotted line, the power meter and the arrow at the edge that points at the cup when it is out of sight. |

Two settings steer the camera: **Camera behind the ball on every shot** (off) moves the view
behind the ball at the start of each turn, **Follow the ball while it rolls** (on) lets it follow
the rolling ball.

## Controls

| Input | Action |
| --- | --- |
| Drag back from the ball, release | Aim and putt |
| Drag with the left mouse button that does not start on the ball | Move the view over the ground |
| Drag with the right mouse button | Rotate the view |
| Mouse wheel | Zoom |
| ← and → | Aim direction (finer with Shift) |
| ↑ and ↓ | Strength (finer with Shift) |
| Space | Putt |
| C | Switch between camera and aim |
| M | Show or hide the hole map |
| F | To the ball |
| O | Course overview |
| Escape | Cancel the drag, then step back one menu step, then close the open panel or pause |
| ? | Open how to play |

On touch devices you switch between camera mode and aim mode with the **Camera** button. In aim
mode one finger drags back from anywhere on the screen and putts; two fingers zoom and pan. In
camera mode one finger looks around.

**Hole map.** The **Map** button shows a map of the hole. It draws the bounds, the water, the
tee, the cup, every ball and the predicted path of the active ball. Whether the map is shown is
remembered by the game.

## Weather and time of day

Four worlds simulate weather and time of day: Pirate Bay, Jungle Temple, Ember Caldera and
Glacier Crown. Moon Station and Tharsis keep their own sky.

Every round draws a seed. It fixes the weather kind, the clock, the wind, the wetness and the
puddles for each hole. All players of a round play the same sky and the same puddles, and a
continued round keeps its sky. The weather changes on every hole and the clock keeps running —
the night passes faster than the day.

The four kinds read **Sunny**, **Cloudy**, **Rain** and **Thunderstorm**. Rain and thunderstorm
wet the lane and lay puddles; sunny and cloudy leave it dry.

On Ember Caldera the same weather falls as ash (Ash fall, Ash storm), on Glacier Crown as snow
(Snow, Blizzard). There only the colour, length and speed of the streaks change; ash and snow
never wet the lane and leave no puddles.

Wet grass rolls shorter. Puddles form on flat grass and sand beside the route, never on bridges,
rails, slopes, the tee or the cup. A firm shot that crosses a puddle loses about a quarter of
its roll, a slow putt stops in one, and a ball at rest in a puddle comes out with a light tap.
The wind only turns the flag and slants the rain; it never touches the ball.

The weather line and the hole map name the kind, the clock and the puddles, and the expected roll
distance in the power meter drops on a wet lane.

You can switch the simulation off in the settings under **Weather & time of day**, and back on in
the middle of a round. Then every hole keeps the plain look of its world.

## Scoring and best scores

At the end of every hole a banner shows the result: Hole-in-one, Eagle, Birdie, Par, Bogey or
“Double bogey or worse”. A line for a new best score is added (except in practice), and a streak
note appears when you play three holes in a row under par (“3 holes in a row under par!”).

When all players are done with the hole, the **Scorecard** appears: a table with one row per
player, one column per hole, a par row and the columns **Total** and **±Par**. The results of
the hole that just ended are colour-coded. **Next hole** carries on.

After the last hole the result stands: with several players a podium with the top three places,
and players with the same total share a place (1, 1, 3). With a single player there is a result
card with total, ±Par and best score instead. **Play again** restarts the same mode with the same
players and colours.

## Settings

You open the settings window with the gear in the top bar. It is grouped into five sections.

### Sound

- **Music**: a slider from 0 to 100 per cent, default 20 per cent. The current track is shown
  next to it, **Next track** skips on, **Mute** silences everything.
- **Sound effects**: a slider from 0 to 100 per cent, default 65 per cent.

Sound starts only after a click or a key press. If the music cannot be loaded, the game says
“Music is unavailable. You can keep playing.”

### Graphics

The **Automatic** tier starts at *Medium*. It drops to *Low* when two seconds pass with fewer
than 38 frames per second, no sooner than six seconds after the last change, and returns to
*Medium* after ten seconds at 55 frames per second or more, no sooner than twelve seconds after
the last change. When the game changes the tier itself, a note says “Graphics adjusted for
smoother play.”

| | Low | Medium | High |
| --- | --- | --- | --- |
| Pixel ratio | 1 | up to 1.5 | up to 2 |
| Shadows | none (blob shadow under the ball) | 1024 px, PCF | 2048 px, PCF |
| Bloom | off | on, half resolution | on, half resolution |
| Environment map | on | on | on |
| Sky | gradient, sun, Earth; no clouds, twinkle or shooting stars | plus clouds and shooting stars | plus colourful star twinkle and sparkles |
| Water | static gradient and shore foam | animated | plus glints |
| Scatter props | off | on | on |
| Sea life (Pirate Bay) | off | medium (10 sharks, 6 schools, turtles, mantas, whale) | full (15 sharks, 11 schools, turtles, mantas, whale) |
| Mascots (Jungle Temple) | 1 nearest | 2 nearest | 2 nearest |
| Particles (per pool; confetti: half) | 60 | 160 | 320 |
| Ball trail | off | on | on |

### Controls

- **Gentle aim assist toward the cup** (default on): aligns shots within four degrees of the
  cup, by no more than three degrees.
- **Camera behind the ball on every shot** (default off)
- **Follow the ball while it rolls** (default on)

### Weather

- **Weather & time of day** (default on) with an explanatory note underneath.

### Display

- **Reduce decorative motion**: switches off the intro flight, the camera moves after a shot, the
  orbit on a hole-in-one, the camera shake, decorative particles, confetti and fireworks, the
  growth of the gold ring, the pulse of the cup glow, the sway of plants, torches and lamps, the
  turning dish, the teleporter rings, the flags, the travelling aim dots as well as the water and
  sky animation. The ball and its trail stay, the mascots keep their pose — and the moving
  obstacles keep moving, because they belong to the game.

Reduced motion also follows the operating system preference; the checkbox in AuraGolf switches
it off on top of that.

## Saving

Everything AuraGolf saves lives in the browser you play in — not on the server and not in your
AuraGo account. There are three entries:

| Entry | Content |
| --- | --- |
| `aurago.desktop.minigolf.round.v2` | The running round with the players’ colours and the seed that fixes the weather. |
| `aurago.desktop.minigolf.best.v2` | Best scores per round, best scores per hole and the course set they belong to. |
| `aurago.desktop.minigolf.settings.v1` | Volumes, graphics tier, motion, follow and aim camera, aim assist, weather, introduction state and map display. |

Saving happens after every completed shot. When you open the game again, it resumes from the
last completed position; an unfinished shot is not counted. If the browser blocks storage, the
game stays playable and says “Progress cannot be saved in this browser. You can keep playing.”

**Reset saves.** The old `round.v1` and `best.v1` entries are deleted once without migration. If
there is no v2 save afterwards, the game reports once: “AuraGolf has been redesigned. Old saves
and best scores were reset.”

**The switch from 18 to 36 holes.** The 18 holes of an earlier state got new ids. A round saved
with the old ids therefore no longer resumes; a round of the old 18-hole set itself still runs as
an 18-hole round. `best.v2` remembers the course set: when it changes, the round best scores of
the old set are dropped, while the hole best scores of holes that still exist are kept.

## Troubleshooting

| Symptom | Cause and remedy |
| --- | --- |
| The window stays on “Preparing the greens…”. | The course does not load. “Try again” repeats the attempt. If it keeps failing, check the web resources of your installation. |
| “3D graphics are unavailable.” or the view stays dark. | The browser does not provide WebGL2 or hardware acceleration is off. Enable it in the browser settings and reopen the window. There is no 2D fallback. |
| “Progress cannot be saved in this browser.” | The browser blocks local storage (private mode, storage permission). The game keeps running but keeps no saves. |
| “Music is unavailable.” | The sounds could not be loaded. Sound starts only after a click or a key press; click into the window once. |
| The game stutters. | Set graphics to **Low** or leave them on **Automatic**. Automatic drops to *Low* on its own when the frame rate stays too low for too long. |
| The ball sticks to a rail or rolls back unexpectedly. | The entry section ends at a fork; the preview only shows to the first rail and a stretch of rebound. |
| After loading, the camera flies along the hole for a long time. | The flight takes up to 6 seconds. A click, a key press or **To the ball** ends it at once. |
| Nothing happens although you want to aim. | You cannot putt in camera mode. Switch to aim mode with **C** or the **Camera** button. |
| An old round will not resume. | Its course set was replaced by the switch from 18 to 36 holes. Start a new round. |

When the tab is minimised or moved to the background, simulation and sound pause. The pause
menu offers **Continue**, **Help** and **Main menu**; **Main menu** leaves the round saved in the
background.

## Limits

- **No network multiplayer.** One to four people play on one device and take turns. There are no
  online rounds and no leaderboard.
- **No server storage.** Best scores and saves belong to the browser profile you play in.
- **No 2D fallback.** AuraGolf needs WebGL2 and hardware acceleration. It does not run on a
  machine without 3D.
- **Fixed course set.** The 36 holes are built in; there is no course editor.
- **Blender is a tool, not a dependency.** Blender is not needed at runtime.
- **Stars cover the best score only.** The stars count the best result on a hole, not the run of
  a round.
- **Licence note.** Seven music tracks ship; four are public-domain recordings. The tracks
  Ember Caldera, Glacier Crown and Tharsis were generated locally and are marked “licence
  unverified” in the in-game credits.
- **Measurements are machine values.** The load times and frame rates in the technical
  documentation come from a software renderer and are not hardware acceptance.
- **Older descriptions say 18 holes.** The desktop manifest entry has not been updated. The
  truth is 36 holes in six worlds.

## References

- Technical documentation: [AuraGolf](../../minigolf.md) — how the game package is built,
  physics, weather, sound, budgets and the verification procedure.
- Overview of all apps: [chapter 4](04-webui.md).
- General help with installation and browser problems: [chapter 16](16-troubleshooting.md).
- Another pure browser game that needs no provider: [Aura Drift](33-aura-drift.md).

---

**Previous Chapter:** [Chapter 42: Runenpfad](./42-runenpfad.md)
**Next Chapter:** [Chapter 44: AuraPinball](./44-aurapinball.md)
