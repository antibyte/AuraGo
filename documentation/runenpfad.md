# Runenpfad

**Runenpfad** is a built-in 2D action-platformer application for the AuraGo Virtual Desktop. It uses the Game Maker Studio 2D sprite and audio packs directly through `/api/game-maker/asset-packs/` without duplicating binary assets into `ui/`.

## Worlds & Campaign

- **30 Campaign Levels** across **6 Worlds** (`Emerald Woodland`, `Root Caverns`, `Sun-Dust Desert`, `Frost Peaks`, `Clockwork Citadel`, and the post-game `Sky Stair`, see below).
- Every 5th level (`5`, `10`, `15`, `20`, `25`, `30`) culminates in a multi-phase **World Boss** guarding the stage key. Each boss opens with an intro, announces its attacks with visible telegraphs (ground marks, charges, pounds, beams, missiles and bullet rings) and enters a faster, more aggressive **phase 2** once it drops to half health.
- **3-Star Mastery** per level (up to 90 campaign stars):
  1. Complete the level by claiming the key and entering the exit portal.
  2. Collect all 3 hidden stage gems (`red_gem`, `blue_gem`, `green_gem`).
  3. Clear the stage within Par Time or take zero damage.
- **Win card**: lists these three goals and marks the ones you reached, then shows your time, the gems, the coins earned in the stage and the score. Beating your stored time adds a `New best time!` tag.
- **World Map** (`Worlds`): each world tab shows its stars out of 15 or `Locked`, and the tower tab shows your best floor. Stage tiles show the stage number, your stars and best time, and a `World Boss` tag on every fifth stage.
- **Endless Rune Tower**: unlocks procedurally generated stages seeded per floor after completing campaign milestones or selecting it from the World Map (`Levels` dialog). Floors from 4 on carry a modifier, and a daily climb is offered once a day (see the tower section below).

## The Seventh Echo

Look for the floating brass astrolabe at the start of any campaign level. Press **E** or tap its label to open a side story about the night the path broke. You can play all six memories in one visit. The level clock stops until you leave. Closing a puzzle discards its unfinished moves and keeps all solved memories.

- Light every star by switching a tile and its four neighbours. Turn mirrors to send a beam through every star to the moon. Finally, guide two travellers to their own marks. They move in opposite directions, so use walls to separate their moves. Each puzzle type returns with a harder board.
- Use the arrows or WASD, **Enter** or **J** to activate a tile, **H** for a hint, **Z** to undo and **R** to restart. The two travellers move directly with the arrows. You can also use the on-screen controls. **Escape** returns to the level.
- A first clear earns 12 coins. Match the displayed shortest solution to earn a star. Replay any cleared board to improve your result. The final choice requires confirmation and stays with your local save. It grants either one extra heart of healing or five coins at each newly activated campaign checkpoint.
- After your first clear, a comet challenges you as you leave the starting area. Reach the first checkpoint ahead of it for **250 stage points**. You have one attempt per level visit and can continue if it wins. The village, tower and daily climb stay outside this challenge.

## Rune Trials (per-level variety)

Every level from `2` onwards carries one deterministic **Rune Trial** that twists how the stage plays. The trial is shown in the HUD (`Rune Trial: …`) and cycles through six variants:

| Trial | Effect |
| --- | --- |
| Swift Foes | Enemies move 40 % faster and gain health |
| Fragile Ground | Crumbling platforms collapse much faster |
| Darkness | Ambient light fades; only the hero's rune keeps glowing |
| Greed | Coins are worth more, but extra enemies lie in wait |
| Storm | Moving platforms race by and the wind pushes the hero back |
| Blessing | More healing potions and hearts in the stage |

Level `1` stays a clean tutorial without a trial. Endless floors pick a trial per floor as well.

## Rune Tower: Modifiers, Daily Climb and Badges

- **Floor modifiers.** From floor 4 on, each endless floor carries one modifier, shown as a tag in the HUD. Daily floors carry two.

  | Modifier | Effect |
  | --- | --- |
  | Glass Cannon | Your hits deal double damage, but you can have at most two hearts on the floor |
  | Low Gravity | Jumps carry higher and farther, and falls are slow |
  | Swarm | Every second enemy brings a twin along |
  | Thin Air | No air jumps on this floor |
  | Coin Rain | Every coin is worth double |
  | Gloom | The floor lies in deep shadow; lanterns and runes light the way |
  | Frail Floors | Trapdoors crumble much faster once you step on them |
  | Haste | All enemies move 30 percent faster |

- **Daily climb.** Once a day the tower offers a Daily Climb: five floors that are the same for everyone that day, with two modifiers. Clear all five for a reward of 60 coins, paid once per day. The best floors and time of the day are kept, and clearing the climb on consecutive days builds a streak.
- **Badges.** Twenty badges reward milestones across the campaign, the tower, the daily climb, the journal and the duels. Each one pays its coins once, when you earn it, and a toast announces it. They are listed on the badge page of the chronicle. Examples: Boss Slayer (three stars on every boss level), Star Collector (three stars on every campaign level), Tower Master (floor 30), Daily Victor (all five floors of a daily climb), Three Days Strong (a daily climb on three days in a row), Charged Up (ten enemies defeated with charged attacks), Wall Dancer (25 wall jumps), Three Heroes (a won level with each of the three heroes) and Ember's Fate (settle Brandur's fate).

## Stage Variety

- **Lantern moths** first appear on level 3. When the lantern brightens, the dotted line ends at the spot the moth has chosen. Step off the line, then strike while the moth recovers near the ground.
- **Bell toads** first appear on level 4. Watch for the rings at the toad's mouth and listen for its low call. A hit can interrupt the call. Once the wave is moving along the ground, jump over it.
- **Thorn rollers** travel between two markers. Jump as the thorns approach, then leave the track before the roller returns. **Moon steps** offer an upper route with coins. A bright, continuous edge marks a solid step. The slab under your feet holds while you wait for the next one to light up. You can also walk underneath. Both obstacles appear in campaign levels — thorn rollers on levels 3 and 17, moon steps on levels 6 and 21 — and on selected tower floors.
- **Sky rays** first appear in the second woodland stage. Jump onto a ray's back to ride it past a line of coins. You can move along its back and jump off at any point. The ground route stays open. Look for more rays in later worlds and on some endless floors.
- **Rune trails** first appear in Whisperwood. Look for the carved waystone. Touch the seal with the bright ring, then follow the thread and jump through the other seals in order. Short trails have three seals, longer ones have four. You have 12 seconds from the first touch. The ring shows how much time is left, and the counter shows how many seals you have collected. Finishing earns three coins. If time runs out, return to the first seal to try again. You can also head straight for the key and portal.
- **Variety zones** beyond the classic meadow, bridge and crate layouts:
  - `bounce_grove`: bounce mushrooms launch the hero up to high ledges.
  - `updraft_shaft`: wind columns lift the hero.
  - `conveyor_works`: conveyor belts carry a standing hero along.
  - `pendulum_hall`: swinging pendulum saws hurt the hero on their arc.
  - `secret_vault`: cracked walls hide a bonus area and break after enough hits.
  - `lantern_path`: unlit lanterns the hero lights by walking up to them. Lighting a whole group grants a heart. Lit lanterns cast a light pool, and unlit ones glow faintly.
  - `rope_chasm`: climbable ropes across chasms.
- **Classic zone archetypes**: `spike_gallery` (spike traps), `boulder_gallery` (falling stones that drop when the hero enters their lane), `rune_shrine` (a shrine that grants **Rune Power**, double damage for 12 s) and `ambush_den` (stalkers that wait in the dark and only charge when the hero comes close).
- **Timed spike traps**: spikes cycle hidden, rising and then armed for a short window, so you can time your run past them.
- **Ropes and ladders**: climb with the movement keys. Ropes slow horizontal movement more than ladders do, and the hero plays a rear-view climb animation while climbing.
- **Enemy roster** gained three behaviour archetypes: `stalker` (ambush), `sentry_bot` (stationary turret) and `bomber_drone` (rushes the hero and detonates on death, damaging everything nearby).
- **Combo multiplier**: every kill within 2.5 s of the previous one raises the score multiplier.
- **Collectibles** include `star` bonus pieces and extra heart drops granted by the Blessing trial.

## Heroes & Abilities

- **Knight** (`Wächter` in German): higher vitality, melee cleave that breaks crates and deflects enemy projectiles, and a mid-air Ground Slam (`Down + Attack`).
- **Ranger** (`Waldläuferin` in German): higher movement speed, native Double Jump, evasive Dash Roll (`Shift` / `K`), and ranged rune bolts.
- **Rune-Weaver** (`Runenwirkerin` in German): fragile and quick, with no double jump. Her rune bolts home in on enemies, and her blink (`Shift` / `K`, the dash key) carries her a short way ahead, with a moment of invulnerability as she lands. She is the third hero.

Switch heroes with the `Hero` button in the top bar or in the Rune Workshop. The button cycles Knight, Ranger and Rune-Weaver. Switching restarts the current stage, so once a run has progress the button asks you to click a second time to confirm. On the win card the switch applies to the next stage.

## Moves

- **Charged attack.** A short press of the attack key is a normal attack. Hold it for about half a second and the hero gathers power, shown by an aura. When the charge is full, release for a stronger hit: the Knight sends a wave of force through everything in front, the Ranger's arrow pierces up to three enemies, and the Rune-Weaver's bolt bursts into an area. You move more slowly while you charge.
- **Wall slide and wall jump.** While you are in the air and falling, hold toward a wall and you slide down it slowly. Jump to kick off the wall, away from it.
- **Ledge grab.** When you rise or fall past the edge of a ledge, your hands catch its top and you hang there. Press `Up` or jump to pull yourself up, or `Down` to drop back. One-way and moving platforms cannot be grabbed.

## The Sky Stair

The Sky Stair is the sixth world, `Himmelsstiege` in German. It is a post-game world of five levels, 26 to 30, and it opens once you have won level 25. Its wind is the main hazard.

- **Wind.** Gusts show a warning first, then push the hero sideways. In the eagle's arena, the rune pillars shelter you from his gusts.
- **Enemies.** Gale sprites swoop, thunder rams charge and stun, and sky sentinels fire wind bolts from their turrets.
- **Hraesvelg, the storm eagle (level 30).** He marks his gusts a few seconds ahead. Hide behind a rune pillar on the side away from the wind, and step out of the marked lightning strikes. He summons gale sprites, and in his second phase he adds lightning to his attacks.
- **Story.** The climb begins with the scene `sky_intro` when you reach level 26, and Hraesvelg's defeat closes it with `sky_end`.
- **Music.** The Sky Stair has its own airy theme, and the eagle fight a heavier one.
- **Tower.** Every seventh endless floor is a Sky Stair floor.


## Characters & Encounters

Six characters live in camps along the road. Walk up to one and a speech bubble appears. Some of them trade with you, give you quests or tips, and remember what you did. Any of them can be struck into a duel.

| Character | Faction | Found on levels | What they offer |
| --- | --- | --- | --- |
| Grimhild, Bog Witch | Coven | 2, 4 and 7 | The glow mushroom quest, potions, secrets and tips, a hex charm, fire rune orbs |
| Aldric, Tower Wizard | Circle | 17, 19, 24 and the finale on 25 | Rune lore and boss weaknesses, storm and frost runes, a duel challenge to strangers in world 4, the finale blessing |
| Fitz, Travelling Trader | Kobolds | 3, 9, 12, 18 and 23, and endless floors 2, 6, 10 and so on | The main shop, haggling, quest items for sale, possible fakes when the kobolds dislike you |
| Krax, Kobold Chief | Kobolds | 8 (guards a gate) and 13 | A toll, a hex charm or a fight to open the world 2 gate, and a return in world 3 |
| Saida, Desert Seer | Circle | 11 and 14 | Paid readings and puzzle hints, a riddle, the sun shard quest, the magnet rune |
| Brass, Clockwork Alchemist | Coven | 21, 23 and the finale on 25 | The gear quest, loose gears, workshop discount tokens, a weak spot in the citadel boss, the finale blessing |

- **Talking.** Stand next to a character and press `E`, or press `Up` while standing still (in the air or while running, `Up` jumps). The world pauses while you talk.
- **Replies.** Each conversation offers two to four replies. Pick one with `1` to `4`, or move with `Up` and `Down` and confirm with `Enter` or `Space`. You can also click. Replies you cannot meet (not enough coins, a missing item, too low a reputation) are hidden.
- **Text.** Lines type out one by one. A key press completes the current line first. With reduced motion, the text appears at once.
- **Leaving.** `Esc` closes a conversation that has a farewell reply. In a trade, `Esc` goes back to the conversation. If there is no way out, `Esc` opens the pause menu.
- **Reputation.** Three factions, Coven (Grimhild, Brass), Circle (Aldric, Saida) and Kobolds (Fitz, Krax), each run from `-5` to `+5` and start at `0`. Replies raise or lower them by one or two, and a floating label shows the change. The conversation shows your standing as a bar.
- **Memory.** Characters remember what you did, across stages and worlds. Grimhild can still hold a grudge from level 4 when you meet her again on level 7. Krax changes his tone once you have paid or beaten him. Each save keeps up to 64 remembered facts.
- **Walking off.** A character may leave the stage after a fight or a bad deal. They stay away for the rest of that stage only.
- **Striking.** Attacking a character in front of you (`J`, `Z` or `Enter`) costs their faction one point and starts a duel. This happens once per character in each stage.

### Quests and trade

- **Quests.** Grimhild wants three glow mushrooms from the woodland and the caverns, Saida three sun shards from the desert, and Brass three clockwork gears from the citadel. Walk over an item to pick it up; the counter shows `n/3`. Bring the items back to finish the quest.
- **Rewards.** Grimhild gives a healing potion, a tip about the stage's hidden gems and `+1` coven. Saida gives a magnet rune and `+1` circle. Brass gives two workshop discount tokens and `+1` coven.
- **Buying items.** While a quest is active, Fitz sells one quest item at a time for 20, 25 or 30 coins. Brass sells loose gears for 20 coins each.
- **Trade panel.** Open it from a character's trade reply and buy with the number keys. Each price moves with your reputation with that faction: up to 30 % cheaper at `+5`, up to 30 % dearer at `-5`.
- **Potions and runes.** A healing potion (Grimhild, Fitz, Brass) and a rune orb for the current stage (fire from Grimhild, storm from Aldric, magnet from Saida, frost from Brass; Fitz sells one kind per stage).
- **Lucky amulet.** Sold by Fitz and Krax. Every coin in your next stage is worth one more.
- **Discount token.** Sold by Fitz and Brass. The next Rune Workshop upgrade costs 30 % less. Each token pays for one upgrade.
- **Map charm.** Fitz and the seer sell it. For the rest of the stage, glowing rings mark the gems on screen and arrows at the screen edge point to the ones you have not found yet.
- **Rune attune.** Aldric sells it (up to 2 at a time). The next rune you pick up lasts 1.5 times longer, and one charm is used up.
- **Haggling.** Fitz sometimes agrees to 15 % off for the rest of the stage. You can ask once per stage.
- **Fakes.** When the kobolds think badly of you (`-2` or lower), Fitz may sell a fake: you pay and get nothing. You find out when you close the conversation. Confront him with "That was a fake!" to get half the price back, and the kobolds lose one point.

### Close-up duels

A duel moves the fight into a close-up arena. The screen wipes into a flat floor with bigger sprites, against the biome's painted backdrop. The character you fight has its own pattern of attacks and its own music. Each attack is announced first, so you can roll away from it, or block it where blocking works.

| Action | Keys |
| --- | --- |
| Move | `A` / `D` or `Left` / `Right` |
| Jump | `Space`, `W`, `Up` |
| Attack (Knight: three-hit combo, Ranger: bolts) | `J`, `Z`, `Enter` |
| Block (on the ground, facing the attack) | hold `Down` (or `S`) |
| Dash roll | `K`, `Shift`, `X` |
| Rune special (once per duel, needs a rune active when the duel starts) | `E` |

- **Rune specials.** Fire does 10 damage and pierces. Frost freezes the character for 1.6 seconds. Storm does 8 damage that cannot be blocked. Magnet clears incoming shots.
- **Potions** do nothing in a duel.
- **Attacks.** Hex bolts, toad curse clouds and broom dives (Grimhild); arcane missiles, a teleport strike and a rune shield that blocks your hits (Aldric); dagger flurries, bomb tosses and a smoke escape that reappears on your other side (Fitz); club smashes, war cries that summon kobolds and charges (Krax); sand vortices, mirage clones and sun beams (Saida); acid flasks, clockwork minions and steam vents (Brass).
- **Phase two.** Below half health, a character enrages for a moment, then attacks faster and more often.
- **Staggering.** Three quick hits make a character stagger.

### Duel stakes

- **Winning.** The first win against each character pays coins: Grimhild 20, Aldric 30, Fitz 15, Krax 25, Saida 20, Brass 30. Later wins pay nothing. The character then reacts in conversation.
- **Losing.** You lose one heart and return to the level with two seconds of invulnerability. A duel never ends the run.
- **No fleeing.** Once a duel starts, you fight until one of you falls. The arena walls hold you, and restarting, the level select, switching heroes and resetting progress are locked. `Esc` pauses the game, and resuming continues the fight.

### World 5 finale

- **Before the boss.** On level 25, Aldric and Brass meet you before the citadel boss. Their final blessing depends on how the circle and the coven see you. It gives coins, a rune, a heart or a potion, once per save.
- **Weak spot.** If you ask Brass how to stop the mech while your coven standing is `+2` or higher, and you have finished his gear quest, he reveals a loose seam. The boss then starts with a fifth less health.
- **Epilogue.** Beating the citadel boss on level 25 shows an epilogue line, friendly, feared or neutral, based on your reputation. Each faction at `+2` or higher pays 50 coins, once per save.

## The Ember Wyrm

Under Pathrest, where the road begins, something older than the village is waking. The first wardens built the village on top of a sleeping dragon, and the hall bell was their way of keeping him asleep. Since the road's light has been reaching his roots, the ground has started to tremble, and the bell has cracked.

The chapter unfolds over the campaign. It ends in a choice that is yours: you decide his fate.

- **Unlocking.** The first signs come after you win level 5 (the end of world 1). The well steams, the lanterns flicker and the villagers talk about the ground. Runa opens the hall archive.
- **The night of the roar.** After you win level 10 (the end of world 2), a roar wakes Pathrest. The barn burns, the bell cracks and some folk shelter in the tavern. Tilda's daughter Mira has gone down the well. The well is now a door to the deeps.
- **Fighting him.** Brandur waits at the bottom of the deeps. Once he falls, the choice is yours.

### The Ember Deeps

The deeps are a cave system under the village, with twelve rooms on three tiers. You enter them through the well door in Pathrest. Each tier has its own look:

- **Old galleries** (mine tunnels): a rope ladder, rails with carts and a lever gate, an abandoned kobold camp, and a collapsed side gallery behind cracks.
- **Root halls** (dark roots and crystal): a brazier puzzle that must be lit in order, a root bridge over a void with dart traps, and the old wardens' hall with three tablets.
- **Ember ground** (lava and steam): channels of lava that you cannot walk through (flying creatures can cross them), steam vents, a drakeling nest and Brandur's lair.

The rooms you have visited appear on a small map in the corner of the screen. Edda's map table in her study shows the whole cave. A lever on the root bridge opens a one-way shortcut back to the first gallery.

### Fighting Brandur

Brandur sleeps at the centre of his lair, between four sleep-rune pillars. He wakes when you come close, or when you strike him while he sleeps (that first hit does no damage). The camera pulls back to show you both, and his health bar sits at the bottom of the screen.

- **Scales.** While he is awake, your hits do only a quarter of their damage. Do not waste your time on the scales.
- **Pillars.** Light a pillar at its brazier and it burns for 8 seconds. Light all four at once while he is awake and on the ground, and he falls drowsy for 5 seconds. Drowsy, he is stunned and your hits do 150 % damage. Then the pillars go out and must be lit again.
- **Breath.** A cone of fire in front of him, shown as a red wedge while he prepares it. Step out of the cone when it fires. Fire patches stay on the ground for a few seconds afterwards. Frostberry Tea makes them harmless.
- **Tail sweep.** Behind him and to his sides. Stay in front of him, or keep your distance.
- **Stomp.** Marks appear near you, and stalactites fall on them a moment later. Leave the marks.
- **Second phase** (two thirds of his health): he takes off and cannot be hit in the air. His shadow follows you, so move out of the way before he lands. He also buffets you back, which puts out any lit pillars, and roars to summon up to two drakelings.
- **Third phase** (a third of his health): lava vents erupt in marked rows, and his breath sweeps twice.
- **Protection.** A dragon-scale shield from the forge halves the damage of his breath.
- **Dodging.** Every move is announced by a tell of at least 0.7 seconds. A dash makes you invulnerable while it lasts, so use it to get out of a tell.

### Cooking

The tavern kitchen has a hearth. Pick two ingredients to cook a meal. You can have one meal ready at a time. A level or endless run uses it up, so a meal cooked in Pathrest waits for your next visit to the deeps.

| Ingredients | Meal | Effect |
| --- | --- | --- |
| Ham and turnip | Hearty Stew | +1 heart for the run |
| Frostberry and honey | Frostberry Tea | Fire patches do no damage |
| Turnip and honey | Miner's Broth | Dash recharges faster |

Tilda sells all four ingredients in the shop, for roughly 4 to 6 coins each. Her prices move with your reputation.

### The Forge

The smithy has a forge, and forging is a timing game. A needle swings across a bar. Strike when it is in the middle. You get three strikes, and two good ones succeed. Each good strike makes the needle a little faster. A failed attempt keeps your items.

- **Dragon-scale shield** (needs a dragon scale from the drakeling nest, and costs 40 coins). It halves the damage of Brandur's breath.
- **Mended bell** (needs the bell bronze from the old galleries). See below.

### The Bell

The hall bell is in the tower above the hall, and it cracked on the night of the roar. Interact with it at any time to ring it. A cracked bell rattles, while a mended one tolls clear. Mend it at the forge with the bell bronze.

### Wardens' Tablets

The first wardens left six stone tablets. They tell of the founding, the twins, the greed, the song, the bell, and the oath to walk the road together. Two are in the hall archive, where a shelf puzzle opens a hidden niche. The hint says to follow the way the sun walks. Three are in the wardens' hall of the deeps, and one is in the hoard. Reading a tablet adds it to the chronicle, under Edda's journal. The list appears once you have found the first tablet or the chapter has started.

### Edda's Cottage

Edda's cottage stands at the far end of the village, and its door is open from the start. It has three rooms:

- **Home.** Two letters from Edda, which you can read.
- **Study.** Edda's map table shows the whole deeps map. Her desk is locked, and the desk key lies in the wardens' hall of the deeps.
- **Attic.** An old trunk holds the room key for the locked room upstairs in the tavern, where Edda kept her old travel chest.

## Controls

| Action | Keys |
| --- | --- |
| Move / Climb Ladders and Ropes | `A` / `D` or `Left` / `Right`, `W` / `S` or `Up` / `Down` |
| Jump / Double Jump | `Space`, `W`, `Up` |
| Attack / Ground Slam | `J`, `Z`, `Enter` (`Down + Attack` mid-air for Knight) |
| Charged attack | hold `J`, `Z`, `Enter` (gamepad: hold `X`) |
| Wall slide / Wall jump | hold toward a wall while falling; jump (`Space`, `W`, `Up`) to kick off |
| Ledge climb / drop | `Up` or jump to climb, `Down` to drop |
| Dash Roll (Ranger) / Blink (Rune-Weaver) | `K`, `Shift`, `X` |
| Healing Potion | `Q`, `H` |
| Pause / Restart Stage | `Esc` / `P`, `R` |
| Talk to a character | `E`, or `Up` while standing still |
| Choose a reply | `1` to `4`, or `Up` / `Down` and `Enter` |
| Duel: block | hold `Down` |
| Duel: rune special | `E` |

The Pause menu shows the main keys as a legend. Narrow viewports automatically reveal touch buttons. Restarting a stage in which you have made progress asks for a second press, whether you use the Pause menu or `R`.

## Presentation

- **Exit portal**: a brass lock marks a closed portal. When you collect the key, the seal opens and points of light flow into the arch. With reduced motion enabled, both states have a steady appearance.
- **Living skies** combine six original panoramas with moving foreground silhouettes, weather, drifting shafts of light and suspended sparks. The original painted strips and procedural sky remain available if a panorama is missing.
- **Dynamic 2D lighting**: a light map darkens the world in the caves and the citadel, then campfires, lava, runes, the portal, lanterns, projectiles and the hero punch holes back out of it.
- **Terrain detail** follows the exact platform edges with painted grass, roots, rock and ice. Mirrored strips cover the exposed cliff faces.
- **Decor** (`decor.js`): torches, lanterns, ledge caps, floating motes, swaying grass, shimmering lava and water ripples.
- **Character animation** (`actors.js`): the hero and enemies squash and stretch, dashes leave afterimages, hits flash, and defeated enemies dissolve.
- **Effects** (`fx.js`): deterministic particle system with dust, sparks, shards, embers, shockwave rings and rune glyphs, plus screen shake, colour flash and a short impact freeze. A luminous trail follows jumps and dashes. Pickups, victories and checkpoint gifts send out coloured rings and sparks.
- **GPU effects** (`postfx.js`): where WebGL2 is available, a post-processing pass adds bloom, god rays, shockwave distortion, heat haze, chromatic aberration, a per-biome colour grade, vignette and film grain. Switch it off with the `Graphics` button in the Pause menu. If the GPU pass cannot start, the game draws the plain 2D canvas instead.

## Audio & Local Saves

The astrolabe plays a Dorian theme with harp, flute and answering chimes. Each puzzle has its own sound, and the two endings have different musical phrases. Keys, gems, checkpoints and defeated enemies gain extra tonal layers. All use the existing sound and music settings.

- **Sky ray calls**: boarding sounds a soft rising note, and leaping off adds a shorter rush of air. Both are tuned to the current biome and follow the Sound switch. Ordinary jumps have a light whoosh.
- **Rune trails and landings**: each seal plays a note from the current biome's scale. The last seal resolves the phrase. A landing uses the biome's ground sound and the hero's downward speed. These cues follow the Sound switch.
- **Sound effects and ambience**: enabled by default (`Sound` toggle in the top bar or Pause menu). They unlock on the first keyboard, mouse, or touch interaction using the `aurago-sounds` pack. Each biome mixes a primary and a secondary ambience bed (e.g. `forest-night` + `space-hum` in the caves), the master bus runs through a limiter, and repeated cues get a small random detune so they never machine-gun.
- **Adaptive music**: procedural music is enabled by default and can be switched off with the `Music on` / `Music off` button in the Pause menu. Each world has its own theme, and boss stages play a heavier boss theme. A duel with a character plays that character's own tense loop.
- **Pause menu**: `Continue`, `Restart Stage`, `Sound on` / `Sound off`, `Music on` / `Music off`, `Graphics: GPU effects` / `Graphics: classic canvas`, `Reset Progress`.
- **Saves**: Coins earned from enemies, crates, chests, and stage completions can be spent in the **Rune Workshop** (button: **Workshop**) across four persistent upgrade tracks (`Vitality`, `Blade & Bow`, `Rune Boots`, `Alchemy Satchel`); each track shows its level as five pips. All progress is stored locally in `localStorage` under `aurago.runenpfad.v1`, including your sound, music and graphics preferences, and your standing with the characters (reputation, what they remember, quests and items). Badges and daily climb records are saved there too.

## Recent Fixes

- Fixed a crash caused by the bomber enemy.
- Fixed the Fragile Ground trial so crumbling platforms behave as described.
- Fixed Rune Power for the Ranger.
- Fixed coins being saved mid-level.
- Fixed the Darkness trial so its effect is visible.
- Fixed saved progress being replaced by a fresh profile every time the game was opened.
- Pickup and combat labels that float over the stage now appear in your language.
