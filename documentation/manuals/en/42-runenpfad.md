# Chapter 42: Runenpfad — 2D Action Platformer

Runenpfad is a 2D action platformer in the Virtual Desktop. The whole game runs in your browser:
the simulation, the graphics, the sound and the music are produced on your machine. There is no
game server, no accounts and no cloud storage. You need no extra service, no Docker image and no
installation — the app ships with AuraGo.

The game has 30 levels across six worlds, three playable heroes, an Endless Rune Tower, a
side story of six puzzles (the Seventh Echo), a campaign score of up to 90 stars, a daily climb
in the tower and 20 badges. Everything you achieve lives in the browser of your device.

## Opening and starting

Runenpfad is a built-in desktop entry in the **Games** category. It appears in the start menu
next to Aura Drift, AuraGolf, AuraPinball and StarTrader.

| Step | What you do |
| --- | --- |
| 1 | Open the Virtual Desktop through the web interface. |
| 2 | In the start menu under **Games** you find **Runenpfad**. |
| 3 | Click the icon. The window opens maximized. |
| 4 | The app loads the sprite and sound packs and starts in your highest unlocked level. |

The window has a default size of 1180 × 740 pixels, but like every desktop window you can resize
it freely. The playfield is a canvas that follows the window size; the zoom lies between 0.85 and
2 and drops slightly during a boss fight so that you can see the boss together with its attack
patterns. Below a window width of 820 pixels the interface switches to a narrow layout (smaller
HUD bar, two-column tabs, smaller tiles in the world map).

### Requirement: the Game Maker service

Runenpfad takes its sprites and sounds from the Game Maker packs that ship with AuraGo and that
the server serves under `/api/game-maker/asset-packs/`. For that the Game Maker service has to
run:

- **Config → Apps & workspaces → Game Maker Studio** → "Enable Game Maker Studio" (`game_maker.enabled`). The switch
  is **off** in the template and has to be turned on. Enabling it requires a restart of AuraGo
  afterwards.
- The **read-only security mode** (`game_maker.readonly`, default: on) is enough. Runenpfad only
  reads the packs and writes nothing into the Game Maker.
- The desktop's **read-only mode** (`virtual_desktop.readonly`) does not disturb the game. It
  blocks writes from the desktop to the server, not the save in your browser.

Fetching the packs needs nothing more than read access to the desktop for your session. Admin
rights are not required.

If the service is not running, the app shows the error card **"The Game Maker 2D sprite or sound
packs are currently unreachable."** with the button **"Try again"**. After the restart with the
Game Maker enabled, one click is enough.

## The interface

At the top sits a bar with the level name and the values, and to the right of it five buttons:

| Button | Effect |
| --- | --- |
| **Hero** | Switches between Knight, Ranger and Rune-Weaver. |
| **Worlds** | Opens the world map with one tab per world, the tower and the chronicle. |
| **Rune Workshop** | Opens the workshop with hero cards and the four upgrade tracks. |
| **Sound on** / **Sound off** | Mutes or restores sounds and effects. |
| **Pause** | Opens the pause menu. |

The value row shows coins, gems, the key state, the stars, the time and — in the tower — the
floor. Below it runs a notice row with the plaques **Rune Trial** (the active trial), **Rune
Power** (the active blessing) and **Combo {n}**.

### The three heroes

| Hero | Hearts | Abilities |
| --- | --- | --- |
| **Knight** | 5 | Wide sword cleave that breaks crates and parries projectiles; mid-air ground slam (Down + Attack). |
| **Ranger** | 4 | Double jump, ranged rune bolts, evasive dash roll (Shift / K). |
| **Rune-Weaver** | 4 | Homing rune bolts, a short blink forward with invulnerability on landing (Shift / K). No double jump. |

Switching heroes restarts the current level. If you have already made progress, the app asks for
a second click before it really switches.

## Controls

The key bindings are also listed in the pause menu under the controls heading. On narrow windows
or on a touch device, on-screen buttons appear in addition.

| Action | Keys |
| --- | --- |
| Move, ladders and ropes | `A` / `D` or ← / →, `W` / `S` or ↑ / ↓ |
| Jump | `Space`, `W`, `↑` |
| Attack | `J`, `Z`, `Enter` |
| Charged attack | hold and release `J` / `Z` / `Enter` |
| Ground slam (Knight) | `↓` + Attack while in the air |
| Dash roll (Ranger) / Blink (Rune-Weaver) | `K`, `Shift`, `X` |
| Drink a healing potion | `Q`, `H` |
| Wall jump | hold toward the wall, then jump |
| Ledge grab | `↑` or jump to climb up, `↓` to drop back |
| Talk to a character | `E` or `↑` while standing still |
| Pause / restart stage | `Esc` / `P`, `R` |

Restarting a level in which you have already made progress asks for a second key press — whether
you use the pause menu or `R`.

### Gamepad

A connected gamepad with the standard layout is detected; the pause menu then shows an extra
row. Layout: **A** jump, **X** attack (hold to charge), **B** special, **Y** heal, **LB** / **RB**
talk, **Start** pause, the left stick moves. If a hit lands or a slam hits the ground, the pad
rumbles, provided the browser allows vibration.

### Touch

On touch devices the app shows on-screen controls: movement on the left, jump, attack and
special on the right. Up and down only appear inside buildings, where you walk freely in eight
directions. The direction buttons of the on-screen control are at least 48 pixels tall, all
buttons of the app at least 40 pixels — also on small displays.

## The six worlds and the 30 levels

Each world has five levels. The fifth level of every world ends in a world boss that guards the
stage key. The sixth boss, Hraesvelg, the storm eagle, waits in the sixth level of the sixth
world.

| World | Levels | Boss | Character |
| --- | --- | --- | --- |
| 1 · Emerald Woodland | 1–5 | Alpha Boar | Grass ground, mushroom platforms, swinging ropes, waystones with rune paths. |
| 2 · Root Caverns | 6–10 | Cavern Goblin Warlord | Dark, crystals, cave lanterns, falling stones and dragon flybys. |
| 3 · Sun-Dust Desert | 11–15 | Solar Watcher Orb | Sand, cannons, geyser fields, flame jets, flying sky rays. |
| 4 · Frost Peaks | 16–20 | Glacier Quadcopter | Ice slides with little grip, snow, ice caves, storm gusts. |
| 5 · Clockwork Citadel | 21–25 | Chronos Combat Mech | Metal, conveyor belts, pendulum saws, flame nozzles, clockwork enemies. |
| 6 · Sky Stair | 26–30 | Hraesvelg, the Storm Eagle | Wind gusts as the main hazard, thunder rams, rune pillars as shelter. |

A world opens once the last level of the world before it is complete; until then the tab reads
"Locked" with a hint naming the missing level. Every seventh tower floor visits the Sky Stair,
once the sixth world exists.

### Level names and target times

The target time of a level is the base time plus the bonus of the gauntlet that lies before the
key. "Under X" on the win card always refers to that total.

| Level | Name | Target time | Level | Name | Target time |
| --- | --- | --- | --- | --- | --- |
| 1 | Whisperwood | 1:19 | 16 | Frozen Pass | 2:16 |
| 2 | Timber Bridge | 1:54 | 17 | Glacier Span | 2:45 |
| 3 | Mossy Watchtower | 2:23 | 18 | Icicle Ascent | 2:44 |
| 4 | Canopy Trail | 2:33 | 19 | Frostwind Keep | 3:08 |
| 5 | Alpha Boar Clearing | 2:11 | 20 | Cryo-Drone Peak | 2:29 |
| 6 | Fungal Grotto | 2:08 | 21 | Brass Foundry | 2:38 |
| 7 | Crumbling Chasm | 2:28 | 22 | Gearwork Vault | 2:39 |
| 8 | Deep Shaft | 2:36 | 23 | Steam Conduit | 3:01 |
| 9 | Crystal Hollow | 3:05 | 24 | Obsidian Rampart | 3:05 |
| 10 | Goblin Warlord Hall | 2:19 | 25 | Chronos Mech Core | 2:58 |
| 11 | Dune Outpost | 2:13 | 26 | Observatory Stair | 2:24 |
| 12 | Sandstone Bastion | 2:33 | 27 | Gale Gorge | 2:40 |
| 13 | Sunken Aqueduct | 2:48 | 28 | Thunder Terrace | 2:53 |
| 14 | Mirage Ridge | 3:00 | 29 | Cloudbreak Bridge | 3:03 |
| 15 | Solar Core Sanctum | 2:26 | 30 | Hraesvelg's Nest | 2:36 |

### Three stars per level

The win card lists three goals and marks the ones you reached:

1. **Portal reached** — you collected the stage key and passed the exit portal.
2. **All 3 gems** — every level hides exactly three gems (red, blue, green).
3. **Under the target time or without a hit** — whoever beats the target time or survives the
   whole run without a single hit gets this star.

A completed level therefore gives one star, a flawless run three. Across all 30 levels that is 90
stars. The world map shows "★ sum/15" per world.

### Gauntlets

Every campaign level contains one gauntlet before the key: a fixed stretch of pits, spikes,
crumbling ledges, pendulums, ferries, cannons, flame jets, conveyor belts or two guards. There
are twelve variants, each with its own width and its own time bonus; a checkpoint at the start
of the stretch re-arms the revive.

### Rune Trials

From level 2 onwards every level carries exactly one **Rune Trial** that changes how the level
plays. It cycles through six variants and shows as a plaque in the notice row. Level 1 stays a
clean tutorial; the tower assigns one trial per floor.

| Trial | Effect |
| --- | --- |
| **Swift Foes** | Enemies move 40 % faster and have more health. |
| **Fragile Ground** | Crumbling platforms collapse much faster. |
| **Darkness** | The light fades; only your rune keeps glowing. |
| **Greed** | Coins are worth more (2.5 times), but extra enemies lie in wait. |
| **Storm** | Platforms race by, storm gusts push you back. |
| **Blessing** | More healing potions and hearts in the level. |

## The Seventh Echo

At the start of every campaign level a brass astrolabe floats. Stand close to it and press **E**
(or click the sign above the spawn point) and the side story "The Seventh Echo" opens: a story
about the night the path broke. The level clock stops while the window is open.

The story consists of six boards that you can open in pairs. Each board is a puzzle of its own:

| Puzzle | Task |
| --- | --- |
| **Lights** | Light every star by switching a tile and its four neighbours. |
| **Beam** | Turn the mirrors so the beam runs through every star to the moon. |
| **Twins** | Guide the sun and the moon into their dashed circles. They move in opposite directions; walls separate their moves. |

Controls in the puzzle: arrow keys or WASD move the selection, **Enter** or **J** activates a
tile, **H** (or **Q**) gives a hint, **Z** (or **Backspace**) undoes a move, **R** restarts the
board, **Esc** closes the window. With the twins, the arrow keys move the two travellers directly.

Rules and rewards:

- The first clear of a board pays **12 coins**.
- Whoever matches the displayed shortest solution earns a star for that board.
- You can replay a cleared board at any time to improve your result.
- After the sixth board a final choice waits: **"Walk together"** — one extra heart at every new
  checkpoint — or **"Let go"** — five extra coins at every new checkpoint. The choice has to be
  confirmed and stays in the save.

### The comet race

Once you have solved the Echo at least once, a comet waits for you as you leave the starting
area. If it reaches the first checkpoint before you do, you get **250 stage points**. The race
happens once per level visit; if you lose it, you carry on regardless. The comet announces its
conditions in advance: a warning appears and the remaining time runs down visibly. The village,
the tower and the daily climb are exempt from the race.

## The Endless Rune Tower

The tower is an endless mode with generated floors. You enter it through the tab **Endless Rune
Tower** in the world map with the button **"Enter Tower"**; the floor goes up from run to run, and
every floor is derived from a seed, so it has the same layout for everyone. Every third floor
carries a boss; from the sixth floor on every second one of those boss floors is a dragon — a
frost worm in the glacier, an ember dragon in all other worlds.

Every floor from the fourth carries a **floor modifier**, shown as a tag in the notice row. Eight
modifiers take turns:

| Modifier | Effect |
| --- | --- |
| **Glass Cannon** | Your hits deal double damage, but you can have at most two hearts on the floor. |
| **Low Gravity** | Jumps carry higher and farther, falls are slow. |
| **Swarm** | Every second enemy brings a twin along. |
| **Thin Air** | No air jumps on this floor. |
| **Coin Rain** | Every coin is worth double. |
| **Gloom** | The floor lies in deep shadow; lanterns and runes light the way. |
| **Frail Floors** | Trapdoors crumble much faster once you step on them. |
| **Haste** | All enemies move 30 percent faster. |

### The daily climb

Once a day the tower offers the **Daily Climb**: five floors that are the same for everyone on
that day, each with two modifiers. Clear all five and you get **60 coins**, paid once per day.
The best floor count and the best time of the day are kept, and a climb on consecutive days
builds a streak. The card in the tower tab shows today's record, the streak and the two
modifiers of the day.

### Badges

Twenty badges reward milestones across the campaign, the tower, the daily climb, the journal and
the duels. Each one pays its coins once, when you earn it, and a toast announces it. The badge
page sits in the **Chronicle** tab below the scene list. Examples: Boss Slayer (three stars on
every boss level), Star Collector (three stars on every campaign level), Tower Master (floor 30),
Daily Victor (all five floors of a daily climb), Three Days Strong (three days in a row), Charged
Up (ten enemies defeated with charged attacks), Wall Dancer (25 wall jumps), Three Heroes (a won
level with each of the three heroes) and Ember's Fate (settle the dragon Brandur's fate). The
badges of the six worlds pay 20 coins each, the one for the sixth world pays 50.

## Points, combos and records

You collect points during the level and across the campaign:

| Action | Points |
| --- | --- |
| Coin | 25 per coin value |
| Gem | 100 |
| Star bonus piece | 150 |
| Heart | 50 |
| Treasure | 250 and 10 coins |
| Stage key | 200 |
| Rune shrine (Rune Power) | 150 |
| Badges and tower bonuses | own amount |
| Completion | plus 150 per star |

A **combo** forms when you kill enemies no more than 2.5 seconds apart. The multiplier rises with
the number of kills: every three kills add 0.5, capped at ×3. The HUD shows "Combo {n}" and the
current factor.

The game keeps the best result per level: the **best time** (the win card announces "New best
time!") and the **stars**. The world map shows both per level, the tower card the best floor and
the daily climb its own record. The campaign totals all points in one figure.

## The Rune Workshop

The workshop (the **Rune Workshop** button at the top) has two parts: the hero cards with
portrait, description and stat bars, and the four permanent upgrade tracks. Each track has five
ranks, shown as five pips; a rank can never be lowered again.

| Track | Effect | Costs |
| --- | --- | --- |
| **Vitality** | +1 maximum heart per rank. | 15, then +20 per rank |
| **Blade & Bow** | Higher damage from sword cleave and rune bolts. | 20, then +25 |
| **Rune Boots** | Higher speed and jump; from rank 4 an extra air jump. | 18, then +22 |
| **Alchemy Satchel** | More starting healing potions and a wider coin magnet. | 14, then +18 |

The prices read "Upgrade (x)" on the button. You start with 25 coins and all four tracks at rank
1. A discount token, sold by figures in the tower, lowers one upgrade price by 30 % and is
consumed in the process.

## The save lives in the browser

Everything you achieve sits in a single `localStorage` entry of your browser under the key
**`aurago.runenpfad.v1`**. The server does not know this save, and AuraGo keeps no copy of it.

In the save are:

- unlocked levels, stars per level and best times,
- coins, total score and the four upgrade tracks,
- hero choice, sound, music and graphics settings including the volumes,
- progress of the side story, badges, best tower floor and the daily streak,
- reputation, memories, quests and items of the characters.

What this means for you:

- **Your progress depends on browser and device.** Another browser, a private window or another
  machine starts at level 1. There is no synchronization between devices.
- **Clearing the browser data deletes the save.** So does clearing the site data for the domain.
- **The save is not protected.** Anyone who reaches the same browser and the same profile can
  read and change your progress. The entry contains no personal data, but no secrets either — it
  is a save file, not an access credential.
- **The read-only desktop does not block the save.** `virtual_desktop.readonly` locks writes on
  the server; your save is created in the browser and stays untouched by it. The other way round
  it holds as well: progress you delete in the browser is gone for a desktop that is not
  read-only either.
- **The save is vulnerable to corruption.** If the app reads an unusable entry, it creates a
  fresh start save and secures the old content under **`aurago.runenpfad.v1.bak`** before it
  overwrites. Oversized entries (over 16 KB) are rejected.

**Reset Progress** in the pause menu deliberately deletes the save and starts again at level 1.
The button asks for a second click before it runs.

## Settings

The pause menu (the **Pause** button or `Esc`) holds the game's settings:

| Element | Effect |
| --- | --- |
| **Continue** | Closes the menu. |
| **Restart Stage** | Restarts the level; a second click when progress exists. |
| **Sound on** / **Sound off** | Mutes effects and ambience. The button in the top bar does the same. |
| **Music on** / **Music off** | Mutes the procedural music. On by default. |
| **Graphics: GPU effects** / **Graphics: classic canvas** | Switches the WebGL2 post-processing (bloom, god rays, heat haze, colour grade, film grain) on and off. |
| **Effects volume**, **Music volume** | Two sliders that work in steps of 5 %. |
| **Reset Progress** | Deletes the save (second click). |

For browser reasons the sound only starts after your first input — keyboard, mouse or touch.
Without that permission the audio output stays silent even though "Sound on" is set. The button
**Graphics: GPU effects** only appears when the browser supports WebGL2 and the post-processing
pass could be started; otherwise the app keeps drawing the plain 2D surface. Reduced motion in
the operating system is respected: clouds, aurora, star twinkling and sun shafts then stand
still.

### Difficulty

Runenpfad has no difficulty setting. The hardness comes from the Rune Trials, the gauntlets, the
tower floor modifiers, the daily climb and the choice of hero. If you prefer it easier, play the
Rune-Weaver and buy Rune Boots early — both noticeably change jump height and speed.

## Troubleshooting

| Symptom | Cause and remedy |
| --- | --- |
| **"The Game Maker 2D sprite or sound packs are currently unreachable."** | The Game Maker service is off. **Config → Apps & workspaces → Game Maker Studio** → "Enable Game Maker Studio", save, restart AuraGo, then click **"Try again"** in the game. |
| **The sound stays silent although "Sound on" is set.** | The browser only allows audio after an input. Click or tap once in the game. |
| **No on-screen buttons on the phone.** | The app only shows them for a coarse pointer (`pointer: coarse`) or after a real touch. Also check whether the window is wider than the device. |
| **The gamepad does not react.** | Only the first pad with the standard layout is used. Open another menu so the focus walks inside the dialog. |
| **The save is gone.** | Another browser, a private window, cleared site data or "Reset Progress" in the pause menu. A backup sits under `aurago.runenpfad.v1.bak` in the browser data. |
| **The tower does not start.** | You cannot start the tower from inside a building. Open it via **Worlds → Endless Rune Tower → Enter Tower**. |
| **The daily climb is already done.** | The climb pays once a day; the card shows "Cleared today". |
| **The hero does not switch right away.** | A second click confirms the switch, because the level would otherwise restart. |
| **No GPU effect.** | The button only appears when WebGL2 is available. If it is missing, the app draws the classic canvas. |

## Limits and honesty

- **The save is bound to the browser.** There are no accounts, no synchronization between devices
  and no server-side save.
- **Runenpfad is not an LLM application.** The game computes everything itself; the agent has no
  access to the game and cannot control it.
- **Nothing runs without the Game Maker service.** The sprite and sound packs come from the
  server; they are not part of the desktop bundle.
- **There are no difficulty levels.** The Rune Trial and the tower modifiers are the only grades
  of hardness.
- **The catalogue text is outdated.** The app entry on the server still says "five worlds and
  twenty-five levels"; the game now has six worlds and 30 levels. What you see in the game is
  what counts.
- **The tower can be entered at any time.** The deep-dive document speaks of an unlock after
  campaign milestones; in the code the button **"Enter Tower"** is always there.
- **Campaign levels unlock linearly.** A level can only be played when the previous one is
  complete. In return you can restart any already unlocked level at any time.
- **The main story is long.** 30 levels, three heroes, six worlds and a side story with its own
  ending — this is a game for several evenings.

## References

- [Chapter 4](04-webui.md) — the web interface that holds the Virtual Desktop and the configuration
- [Chapter 7](07-configuration.md) — all configuration switches, including the ones for the Game Maker
- [Chapter 14](14-security.md) — rights, sessions and the read-only mode
- [Chapter 16](16-troubleshooting.md) — general help when the interface misbehaves
- [Chapter 33](33-aura-drift.md) — another game in the Virtual Desktop, similar operation
- [Chapter 37](37-startrader.md) — another game with its own browser save
- [Runenpfad](../../runenpfad.md) — the technical description of the game: worlds, levels, rune trials,
  tower, controls and storage

---

**Previous Chapter:** [Chapter 41: Beyond](./41-beyond.md)
**Next Chapter:** [Chapter 43: AuraGolf](./43-auragolf.md)
