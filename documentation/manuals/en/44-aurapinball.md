# Chapter 44: AuraPinball — Flippers with four tables

AuraPinball is a pinball game on the Virtual Desktop. It ships four tables of its own:
Cyber Neon Metropolis, Deep Sea Leviathan, Lost Temple of the Sun and Clockwork
Observatory. You play alone or with up to four people taking turns on the same machine.
Real flipper physics, multiball, a training mode, a high-score list per table, lamps,
sound and a dot-matrix display are all part of it.

Everything runs inside the browser window of the Virtual Desktop. AuraPinball needs no
provider, no API key, no Docker service and no internet connection: tables, images, sound
and music ship complete with AuraGo. The app starts no server service and writes nothing on
the server — it runs entirely inside the page you opened it in.

This chapter walks you through the controls, the rules, the four tables, the settings and
the limits. The technical background — physics, rule packs, renderer, checks — is in the
deep dive [AuraPinball](../../pinball.md).

## Opening it

AuraPinball is a permanent part of the Virtual Desktop and has no switch of its own. It is
available as soon as the Virtual Desktop runs (`virtual_desktop.enabled`).

| Step | What you do |
| --- | --- |
| 1 | Open the Virtual Desktop in the web interface. |
| 2 | Find **AuraPinball** in the start menu under **Games**. |
| 3 | AuraPinball opens maximised in the desktop window. |
| 4 | Pick a table in the lobby and start with **Start game** or **Training**. |

The app carries neither permissions nor dependencies: it asks for no administrator rights,
no API token and no installation. It does require **WebGL 2**. Without hardware
acceleration the app shows “WebGL 2 is required. Enable hardware acceleration and try
again.” instead of the table and offers **Try again**.

## The lobby

On start the app loads the table Cyber Neon Metropolis; while it loads, the lobby shows
“Loading table…”. Then four table cards appear, each with a preview image, the title and
one sentence about the table. Clicking a card loads the selected table — the choice applies
to the menu below it right away.

| Element | What it does |
| --- | --- |
| Table cards | Choose one of the four tables. |
| **Players** | Sets the number of players, 1 to 4. |
| Name fields | One row per player. Without your own input they read “Player 1”, “Player 2” and so on. |
| **Start game** | Starts a game with the players you set. |
| **Training** | Starts a training round with a single player. |
| **Highscores** | Shows the ten best results on the selected table. |
| **Settings** | Opens the settings (see below). |
| **How to play** | Shows the controls, the basic rules and the table-specific hints. |

The name fields accept 48 characters; a name is stored with at most 24 characters in the
high-score list. All four tables are available right away — there is no unlock, no
prerequisite and no progress you would have to wait for.

## The four tables

Every table is a rule pack of its own: its own lamps, shots, modes, wizard mode, multiball
variant, and its own combination of secret combo and super skill shot.

| Table | Lamps | Flashers | Shots | Paths | Flippers |
| --- | --- | --- | --- | --- | --- |
| Cyber Neon Metropolis | 80 | 5 | 7 | 6 | 2 + 1 upper right |
| Deep Sea Leviathan | 76 | 5 | 6 | 2 | 2 + 1 upper left |
| Lost Temple of the Sun | 78 | 5 | 6 | 5 | 2 + 1 upper right |
| Clockwork Observatory | 75 | 6 | 6 | 4 | 2 |

You work the two main flippers the usual way. On three tables a third, short flipper sits
higher up and is triggered by the same button as one of the two main flippers — it gets the
ball to targets the lower flippers cannot reach. The Clockwork Observatory has only the two
classic flippers.

All four tables share the same frame: three balls per player, eight seconds of ball save
plus 1.5 seconds of grace, a skill shot, a super skill shot, four modes, a wizard mode
after all four modes, multiball with three balls, ten seconds of ball save, a replay at
40,000,000 points and a secret combo across three shots.

### Cyber Neon Metropolis

Chrome, neon and the city above: the three-target FIREWALL bank lights the lock in the
vault; the right ramp feeds the lock as well. Three locked balls start GRIDLOCK MULTIBALL:
the bank drops, the vault releases its balls, and the table tops up to three balls. The four
ramps and orbits are jackpots.

The four standup targets N-E-O-N spell one word: every completed word raises the bonus
multiplier, lights the mode shot, and on the second and third completion lights the extra
ball and the kickback. The three UPLINK targets at the upper flipper pay 250,000, later
completions 750,000; the first completion additionally lights the extra ball and extends a
running mode by ten seconds.

The Data Core starts the four modes:

| Mode | Task | Time | Points per shot |
| --- | --- | --- | --- |
| HACK THE GRID | Six ramps | 45 s | 400,000 |
| BLACKOUT | Four hits on a moving target | 45 s | 750,000 |
| NEON CHASE | Five orbits | 40 s | 500,000 |
| OVERCLOCK | Thirty bumper hits | 35 s | 100,000 |

After all four modes the next Data Core shot starts the wizard SYSTEM MELTDOWN: four
balls, twenty seconds of ball save, jackpots starting at 5,000,000 and rising by 1,000,000
each. Six jackpots light the super jackpot at the Data Core. The super skill shot is the
Data Core within six seconds of the launch. The secret MATRIX BREACH is the sequence left
ramp, right ramp, Data Core — each step has twelve seconds, and the full combo pays
750,000 points plus a bonus multiplier step.

### Deep Sea Leviathan

Ancient ruins beneath a living ocean: the captive pearl lights the lock on the tentacle
ramp after several strikes; once the lock has been lit, two strikes are enough. A tentacle
shot with a lit lock locks the ball virtually, and three locks start ABYSS MULTIBALL with
three balls and ten seconds of ball save.

The five sonar targets light the deep grab: the magnet on the hull holds a ball for 1.5
seconds and throws it at the sunken ship. If the ship's scoop catches it within two
seconds, that pays 1,000,000 points. The sonar also relights the kickback.

The sunken ship starts the four modes:

| Mode | Task | Time | Points per shot |
| --- | --- | --- | --- |
| TSUNAMI | Five hits | 45 s | 400,000 |
| SONAR SWEEP | Five hits on moving targets | 40 s | 500,000 |
| SUNKEN TREASURE | Three hits in the ship's scoop | 50 s | 750,000 |
| KRAKEN HUNT | Four hits on moving targets | 45 s | 750,000 |

After all four modes the next ship shot starts the wizard LEVIATHAN AWAKENS: four balls,
twenty seconds of ball save, jackpots starting at 5,000,000. Six jackpots light the super
jackpot at the ship. The super skill shot is the ship scoop within six seconds of the
launch. The secret ABYSSAL VORTEX is the sequence current ramp, tentacle ramp, captive
pearl.

### Lost Temple of the Sun

A temple of gold and jungle. The four-target SUN bank opens the idol's doors and lights a
mode; afterwards the doors close again and the bank resets. Twenty pop bumper hits light
the lock in the right orbit — there the ball is held until the third locked ball starts
GOLDEN MULTIBALL: three balls, ten seconds of ball save, jackpots on the left ramp, the
right ramp, the left orbit and the idol. The idol scoop becomes the super jackpot shot
during that time.

The two jewel targets pay 100,000 when both are hit; after that they alternate between a
bonus multiplier step and a relit kickback. The idol starts the four modes:

| Mode | Task | Time | Points per shot |
| --- | --- | --- | --- |
| EXPEDITION | Five orbits | 40 s | 500,000 |
| SERPENT'S PATH | Five ramps | 40 s | 500,000 |
| RIDDLE OF THE IDOL | Four shots in a fixed order | 45 s | 750,000, then +250,000 |
| ECLIPSE | Twenty-five bumper and bank hits | 35 s | 100,000 |

During ECLIPSE the lighting dims. After all four modes the next idol shot starts the
wizard TEMPLE OF THE SUN: four balls, twenty seconds of ball save, jackpots starting at
5,000,000. Six jackpots light the super jackpot at the idol. The extra ball is lit at the
left ramp after two completed modes, and the super skill shot is the left ramp within eight
seconds of the launch. The secret SOLAR SECRET is the sequence left ramp, left orbit, idol
scoop.

### Clockwork Observatory

A clockwork observatory of brass and glass. The table clock runs with the game: every shot
moves it on by one hour, the telescope by two, a pendulum strike by one — at most every 0.6
seconds. Twelve lamps around the ring of the orrery show the hour. At twelve, MIDNIGHT
MULTIBALL starts: three balls, ten seconds of ball save, jackpots on the comet ramp, the
meridian ramp, the orrery lane and the left orbit. The right orbit can add a ball while it
runs.

The four standup targets S-T-A-R to the right of the orrery pay 100,000, move the clock on
by one hour, light both gravity wells for ten seconds and latch the pendulum for twelve
seconds. The telescope starts the four modes:

| Mode | Task | Time | Points per shot |
| --- | --- | --- | --- |
| METEOR SHOWER | Five ramps | 40 s | 500,000 |
| TRANSIT OF VENUS | Four shots in a fixed order | 45 s | 750,000, then +250,000 |
| GRAND CONJUNCTION | Four hits on a moving target | 45 s | 750,000 |
| SUPERNOVA | Twenty hits on bumpers, targets and pendulum | 35 s | 100,000 |

During SUPERNOVA the lighting dims. If one of the two gravity wells holds a ball for 0.8
seconds, it throws the ball at the mouth of the telescope channel; a telescope shot within
two seconds pays 1,000,000 as GRAVITY SLINGSHOT. After all four modes the next telescope
shot starts the wizard GRAND ORRERY: four balls, twenty seconds of ball save, jackpots
starting at 5,000,000. Six jackpots light the super jackpot at the telescope. The super
skill shot is the telescope within eight seconds of the launch. The secret STARGAZER is the
sequence orrery lane, telescope, meridian ramp.

## Controls

These are the defaults for keyboard and gamepad. Both bindings can be changed in the
settings.

### Keyboard

| Action | Key |
| --- | --- |
| Left flipper | Left Shift |
| Right flipper | Right Shift |
| Plunger | Hold Space, then release |
| Start | 1 |
| Nudge left / right / forward | Arrow Left / Right / Up |
| Pause | Escape |
| Switch camera | C |
| Reset training ball | R |

The launch is a pull: hold Space to pull the plunger back, then release it to shoot. A bar
in the HUD shows the strength.

### Gamepad

| Action | Button |
| --- | --- |
| Left flipper | Left bumper (button 5) |
| Right flipper | Right bumper (button 6) |
| Plunger | Right trigger (button 8) |
| Start | Back/Select (button 9) |
| Nudge left / right / forward | D-pad left / right / up (buttons 15 / 16 / 13) |
| Pause | Start (button 10) |
| Switch camera | Y (button 4) |
| Reset training ball | X (button 3) |

The numbers in brackets are the ones the settings panel shows. The left stick nudges as
well, to the left, to the right and forward. If the gamepad is disconnected during a round,
the game pauses and reports “Gamepad disconnected. Reconnect it before resuming.”

### Changing the bindings

Under **Keyboard** and **Gamepad** in the settings, every action is listed. Pick an action
and press the new key or button; Escape cancels a keyboard capture. If the new binding is
already in use, the two actions swap their keys. Should another action take over the start
key, AuraPinball falls back to 2, S or T.

In menus, Space and Enter keep their normal meaning; the game only receives them while it
is running.

## Game flow and rules

### Players and balls

Each player gets three balls. When a ball is lost, the next player takes over — until every
player has played their three balls. At the end, the match stands on the DMD and in the
final list: a two-digit number is shown, and whoever's last two digits match it wins.

### Ball save

Each ball is protected for eight seconds, plus 1.5 seconds of grace. The clock starts only
when the ball hits its first switch. If the ball is lost anyway, it goes back into the
shooter lane and is automatically launched again after a short moment; the DMD reports
“BALL SAVED”. During multiball ten seconds apply, in the wizard mode twenty.

### Skill shot

On launch one of the three top lanes lights up at random. Hit it before any other switch
fires and you score 250,000. The super skill shot is the table-specific shot listed above
and pays 1,000,000.

### Lanes and bonus

The three top lanes and the four lower lanes can be rotated with a short flipper press.
Completing the three top lanes raises the bonus multiplier, completing the four lower lanes
lights the kickback. The bonus multiplier goes up to 5×; at the end of each ball it is
counted together with the other bonus items. Hold both flippers to skip the count.

The bonus items are the same on all tables:

| Item | Points |
| --- | --- |
| Ramps | 25,000 |
| Orbits | 15,000 |
| Targets | 5,000 |
| Bumpers | 1,000 |
| Spins | 500 |
| Modes | 250,000 |
| Locks | 50,000 |
| Combos | 50,000 |

### Combos

Shots in quick succession count as a combo. Within three seconds you score 100,000 per
level after the first.

### Surprises

Four hidden events are worth a round of points:

| Event | Trigger | Points |
| --- | --- | --- |
| Lazarus save | An unguarded outlane leads back onto the playfield | 350,000 |
| Hyper spin | 16 spinner revolutions within 2.4 seconds, then eight seconds of overdrive | 300,000 |
| Bumper mayhem | 14 bumper hits within four seconds | 300,000 |
| Warp loop | Three orbits within nine seconds | 500,000 |

On top of that there is each table's secret combo: three particular shots in a fixed
sequence with twelve seconds each, 750,000 points and a bonus multiplier step.

### Extra ball and replay

Table actions light the extra ball; you collect it at a particular shot on that table. When
a player reaches 40,000,000 points, they get one extra ball per game.

### High scores

Every table keeps its own ten best results. If a game qualifies, you enter three
initials: A to Z, 0 to 9, space or ← to delete. The flippers pick the letter, Start or the
plunger confirms. The entry times out after 45 seconds. The result goes into the table's
high-score list and stays in the browser profile.

### Tilt

Hard nudges add up. Every nudge can trigger a tilt warning; at the third warning the ball
tilts: flippers and coils go dead, lights and music stop, and the bonus is lost. Passive
walls and ball contacts keep working. The next ball restores everything. Training has no
tilt.

## DMD and lamps

The dot-matrix display measures 192 × 48 pixels and is drawn in code. It shows the base
scene of the game — player, score, ball, training — and on top of it always the most
important message, for example “MULTIBALL!”, “SKILL SHOT”, “TILT”, “BONUS ×3” or “REPLAY
AT”. It knows scenes for the attract show, the mode selection, the bonus count, the match,
the initials entry and the end of the game. The display refreshes 30 times per second, and
one message pushes another off the screen by its urgency — a tilt forces everything else
out of the picture.

Around the display the HUD shows:

- a **plunger bar** that shows the strength of the pulled plunger,
- a **ball save chip** with the seconds remaining,
- an **initials hint** while you enter a name,
- a **status line** for messages such as the storage warning or the audio error.

The display itself is hidden from screen readers; all messages come in addition as text in
a live region, so they can be read out.

The lamps are wired individually per table and dim, light up or blink depending on the
state. Together the four tables have around 300 lamps and 21 flashers. Which lamp is lit
depends on the game state — EXTRA BALL, LOCK, JACKPOT, SUPER, KICKBACK, MODE, COMBO, WIZARD
and SPINNER exist on every table.

## Sound

Sound runs through three separate controls: **Mechanics** for the table's sound events,
**Music** for the theme and **Ambience** for the background. All three controls run from 0
to 1 and can really be set to zero — a zero stays a zero, also after a change. The sound
events deliberately sit above the music bed; a hit briefly ducks the music.

Sound only starts when you start or resume a game — browsers allow sound only after a user
gesture. If the audio is not ready, the status line reports “Some sound effects are
unavailable.” The game carries on.

Every table has its own music and its own room sound: neon with synthwave and passing
vehicles, leviathan with dark underwater rumble and whale-like swells, temple with insects
and birdsong, observatory with crickets, wind and a soft clock tick. The music switches
section on its own — attract, main, mode, multiball, wizard, bonus and high score are
sections of their own, and in a tilt it falls silent.

Voice callouts come exclusively from voices installed on your device, and only in the
language of the interface. If no matching voice is installed, the **Voice callouts**
option is disabled and the callouts stay silent; the game is fully playable regardless.
The sounds themselves come from Creative Commons 0.0 collections; the bundled music and most
of the effects are synthesized at runtime. The graphics come from three.js (MIT).

## Camera and rendering

The toolbar above the table offers the camera selection, **Fullscreen** and **Pause**.

| Camera | What you see |
| --- | --- |
| Ball cam | The view from behind the flippers, following the ball. The default. |
| Play view | A fixed view in which the whole playfield stays visible. |
| Overhead | Straight down from above, for placing shots. |
| Showcase | The whole machine in the room; the game pauses and you can drag it around with the mouse. |

The C key switches between ball cam, play view and overhead. The switch blends smoothly over
half a second. The ball cam follows the lowest ball in play with a short lookahead along its
velocity and keeps both flippers in frame; when several balls are far apart, it zooms out.
With **Reduce effects** or the system setting for reduced motion, the camera no longer
follows the ball and shows the calm play framing instead.

The graphics quality (Low, Balanced, High) controls resolution, shadows, bloom, transparent
materials and the playfield reflection. It never changes the simulation and the collisions:
a game runs identically at every quality level.

## Multiplayer and training

Up to four people play one after another on the same machine. Each ball belongs to one
player; then the next one takes over. Score, bonus multiplier, ball save, modes and the
count-up are kept per player and shown side by side at the end. A game can be paused in the
middle and resumed in the same window — it stays in the memory of the page and is not
saved.

Training is a separate round for a single player: unlimited balls, no replay, no entry in
the high-score list. With R you reset the training ball without ending the round. Nudges
never cause a tilt in training.

## Settings

You reach the settings in the lobby via **Settings** and during a game via the pause menu.
They take effect immediately and are stored in the browser profile.

| Setting | Values | Default |
| --- | --- | --- |
| Graphics | Low / Balanced / High | High |
| Camera | Ball cam / Play view / Overhead | Ball cam |
| Mechanics | 0 to 1 | 0.65 |
| Music | 0 to 1 | 0.5 |
| Ambience | 0 to 1 | 0.3 |
| Voice callouts | on / off | on |
| Reduce effects | on / off | off |
| Keyboard | Binding for every action | see above |
| Gamepad | Binding for every action | see above |

The showcase camera is only reachable through the camera selection in the toolbar; it is not
a permanent setting. A stored “play view” setting from an earlier version, back when there
was no ball cam yet, moves to the ball cam exactly once.

## Local data

The browser stores two things:

| Key | Content |
| --- | --- |
| `aurago.desktop.pinball.settings.v1` | Your validated settings. |
| `aurago.desktop.pinball.scores.v1` | Up to ten results per table. |

This data belongs to the browser profile you play in. On another machine, in another
browser or in a private window, the high-score list is empty. If the browser cannot store
anything, the round stays playable and the status line reports “Browser storage is
unavailable; results stay in this session.” — in that case the results are lost at the
end of the game.

The running physics is neither stored nor transferred. A game cannot be continued on a
second device.

## Limits

- **WebGL 2 is mandatory.** Without WebGL 2 the app does not start; the game is not shown.
- **No online play.** There is no game across the network, no ranking between devices and no
  shared results.
- **The table is fixed.** The geometry, the modes and the point values of a table are part
  of the program. There is no editor and no user-defined tables.
- **High scores stay in the browser.** Deleted browser data or a different profile takes the
  list with it.
- **One game per page.** Closing or reloading the window ends the running game.
- **A fixed simulation rate.** The physics computes 480 steps per second. A very slow frame
  rate slows the game down instead of stopping it: one frame catches up at most 0.05
  seconds and 32 steps. The game therefore never freezes, but it runs slower than real time
  in that case.
- **Voice callouts follow your device.** They depend on installed voices and on the
  interface language, not on AuraGo.
- **No network multiplayer.** Multiplayer means hotseat on the same machine.

## Troubleshooting

| Symptom | Cause and fix |
| --- | --- |
| “WebGL 2 is required. Enable hardware acceleration and try again.” | The browser does not provide WebGL 2. Enable hardware acceleration and reopen the app; otherwise only a browser with WebGL 2 support will do. |
| “The table could not be loaded.” with **Try again** | The table or one of its files could not be loaded. Click **Try again** to load it again; if the error stays, check the web assets of the installation. |
| “Some sound effects are unavailable.” | The audio output or individual sound files are missing. The game continues, only without those effects. |
| “Browser storage is unavailable; results stay in this session.” | The browser blocks writing (private window, full storage, strict privacy settings). Your settings and results are lost when you close the window. |
| “Gamepad disconnected. Reconnect it before resuming.” | The gamepad was unplugged during the round. Plug it back in and resume; the keyboard works without a gamepad. |
| “Fullscreen is unavailable in this browser.” | The browser refused the fullscreen request. The game continues in window mode. |
| The game does not react to keys | The window has lost focus. Click into the window; AuraPinball pauses on focus loss anyway. |
| “No offline voice is installed for this language, so callouts stay silent.” | There is no voice for the interface language on the device. Install the voice in the operating system, or keep playing without callouts. |
| The third, upper flipper does not move on its own | It is triggered by the same button as one of the two main flippers and belongs to the table, not to the player controls. |
| The table looks stuttery or slow | Hardware acceleration is off or the graphics quality is set to Low. Set the graphics to High and check that hardware acceleration is enabled in the browser. |

## See also

- [AuraPinball (deep dive)](../../pinball.md) — physics, rule packs, renderer, dev scripts and
  the tools for development
- [Chapter 4](04-webui.md) — the Virtual Desktop, the start menu and the app overview
- [Chapter 7](07-configuration.md) — the configuration of the AuraGo installation
- [Chapter 16](16-troubleshooting.md) — general troubleshooting in the web interface
- [Chapter 33](33-aura-drift.md) — the second 3D game on the Virtual Desktop, with a similar
  camera and effects concept
- [Chapter 37](37-startrader.md) — another built-in game without external services
- [Desktop API (deep dive)](../../desktop-api.md) — permissions, read-only mode and call
  runtime of the desktop apps

---

**Previous Chapter:** [Chapter 43: AuraGolf](./43-auragolf.md)
**Next Chapter:** [Chapter 45: TubeWatch](./45-tubewatch.md)
