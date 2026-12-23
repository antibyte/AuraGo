# StarTrader round 8: living space (design)

Approved by the user on 2026-12-21 ("Alles"). Base: main 7895b5837, branch `feature/startrader`.
Goal in the user's words: more possibilities, new ideas, better graphics where they are poor, the easiest possible
controls for beginners, no boring stretches.

ElevenLabs budget: 22,000 credits. No new hull (user decision of 2026-12-02). No network at run time. 16 locales.

## What the pictures of the current state show

1. Planets are blurred at landing distance, city lights are large blobs, the atmosphere shell ends in a hard edge.
2. The star is one flat disc without any surface.
3. The sky is nearly black in most directions; the asteroid belt is a line of dots.
4. In the 2D view the landing prompt names a planet or station that is outside the picture.
5. In flight nothing can be clicked except the SOS button. A beginner has to know the keys.
6. A trip in a safe system has nothing in it on most flights.

## A. Signals: illustrated events with a choice

- A signal is a card with a picture, two or three sentences and two or three choices. The simulation stands still.
- It can appear after a jump (35 %) and on a quick travel that had no other encounter (22 %). Never twice in a row on the same
  trip counter, never while a hail, a fight, a charge or a docking runs, and not before the first landing at another port of
  a career with starter help. The first jump after that always brings a friendly one.
- Every choice shows its price and its odds as words before the click (safe, good, even, risky). A fitting crew member adds a
  marked choice that is safe or clearly better.
- Outcomes use existing rules only: credits, cargo, fuel, hull, reputation, days, a price tip, a spawned fight, a mining
  field, a lead to a legend, a crew member who joins.
- The result is shown on the same card, with chips for each gain and loss, and one line goes to the captain's log.
- 20 signals at launch. A signal repeats only after ten others.
- Deterministic: own streams `signal`, `signal-out`. State in `world.flags` (primitives) so old saves load unchanged.

## B. Mining

- Every system with a belt has one mining field: 8 to 14 rocks in the simulation, marked on the system map, reachable with quick
  travel. Rocks hold ore, crystals, gems or water ice. Their colour shows the content.
- Any primary weapon cracks a rock. A new cheap item, the mining laser, is four times as fast on rocks and weak against ships.
- Each rock has a glowing vein. Hits on the vein double the yield. A few rocks are volatile: they pulse red and explode shortly
  after the last hit, with a warning.
- A cracked rock drops cargo pods, which the existing scoop rules collect. A field recovers after five days.
- Rocks can be targeted (T and click); the target panel shows content and remaining strength.
- Income target: about the same per minute as a good early trade run, falling behind trade from the second ship on.

## C. Crew

- Six roles: gunner, engineer, navigator, broker, scout, medic. One effect each, stated as a number on the card, three levels
  that rise with days served.
- Berths by hull size (1 to 4). Three candidates per cantina, new every five days. Fee once, wage per day. Unpaid crew leave at
  the next port after two missed days; nobody dies.
- The crew appears in the cantina (hire), in the ship tab (berths, dismiss) and in the signals.
- Portraits come from the existing sheets.

## D. Legends: six wanted captains

- Six named captains with a portrait, a story of three short paragraphs, their own hull livery, stronger stats and one
  signature trick (cloak, mines, wingmen, ramming burn, ion storm, repair drones).
- Path: poster in the administration or cantina, two leads (from rumours, signals or their wingmen), lair on the map, fight.
- Reward: bounty and one unique fitting that is never sold. A defeated legend stays on the wall of posters with a stamp.
- They scale with the order of defeat, so the first is beatable with a mid-size ship.

## E. Dice in the cantina: "Comet"

- Three dice each. Roll, keep what you like, roll the rest once more, highest total wins. Three of a kind beats every total.
  The opponent follows the same rules and plays in the open.
- Stakes 50, 200 or 1,000 credits, never more than a fifth of the player's credits, eight games per port and day.
- The house edge stays below 4 %.

## F. Flight controls for beginners

- An action bar at the bottom centre, for mouse, touch and keyboard. The large button always names the next sensible step and
  does it: choose a destination, fly there, jump, land, answer, fight, collect. The Enter key does the same.
- Small buttons next to it: map, target, hail, call for help, view, pause. Every one shows its key.
- Click on a ship selects it, click on a planet, station, gate or field sets the course, a second click flies there.
- Aim assist: with a target locked and no steering input the ship keeps its nose on the target and fires when it would hit.
  On by default for new careers on Easy and Normal; a switch in the settings and on the bar during a fight.
- The status chips at the top right explain themselves on hover and are readable.

## G. Best deals in the market

- A strip at the top of the market with the three best trades from this port, two jumps at most: good, destination, jumps,
  expected profit for what the player can carry and afford.
- One click buys the load and sets the course. A small fuel reserve stays in the account. With cargo aboard the strip shows the
  best place to sell it.
- Without a Trade Computer the profit is rounded and marked as an estimate.

## H. Graphics

- Planets: surface detail that appears close up, relief light, sharp fine city lights in clusters, soft atmosphere that fades
  over the terminator, cloud shadows. Gas giants with moving bands and storms.
- Star: moving granulation, darker limb, spots, corona and prominences, coloured by star class.
- Sky: painted nebula clouds with transparency, placed and tinted per galaxy, brighter than now without hiding ships.
- Belt: real rocks near the ship, a soft dust band far away.
- 2D view: the zoom follows the landing target like it follows an attacker.
- Star whales (Blender model) pass by on rare occasions and belong to one signal.
- The frame time governor keeps its limits: no tier may become slower by more than 10 %.

## I. Sound and music

- Recorded music from ElevenLabs for ten situation groups, two decks with a crossfade, level matched. The Strudel synthesizer
  stays as a choice in the settings and as the fallback when a file is missing.
- Recorded effects for weapons, impacts, engine, docking, jump, signals, mining, dice, market and interface. The WebAudio
  recipes stay as the fallback per effect.

## Acceptance list

1. A new captain can play the first loop with the mouse alone, without knowing one key.
2. Every 2D and 3D landing prompt shows the body it names in the picture.
3. In 30 quick travels and jumps in safe systems no stretch of three trips is without an event.
4. Each of the 20 signals can be opened, each choice can be taken, no text key is missing in any locale.
5. Mining from launch to sale works with the starter ship.
6. Crew effects are measurable in the numbers they promise.
7. Each legend can be found, fought and beaten, and its item works.
8. Dice edge is measured below 4 % over 100,000 games.
9. Old saves load, and a save with the new state survives export and import.
10. Planet, star, sky and belt are compared before and after in the same scene, 3D and 2D.
11. All suites, the i18n check and the Go guards are green.
