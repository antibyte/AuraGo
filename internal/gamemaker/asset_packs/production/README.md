# Sprite production

The retained Imagegen illustrations and native pixel drawings are original AuraGo assets.
No third-party asset pack or existing game character was used. The repository
MIT license applies; its complete notice travels in each exported JSON.

The shared `../catalog.json` and twenty-two `../*/sheet.{png,json}` pairs ship in
the external resource set. This directory retains original PNGs and the explicit production manifest. Source
hashes also travel in metadata. Preserve originals; change pose/crop choices in
`manifest.json`, then regenerate.
Bump the pack's `version` when changing already-released artwork or metadata;
existing projects keep their earlier versioned copies.

## Native poses and source artwork

The six character packs and `assets-animated` ship as version 4. Both vehicle
packs, `jump-and-run`, `top-down-adventure` and `cards-and-board-games` ship as
version 3. All use the same schema and frame indices as previous versions.

Each asset uses one input. An image source has `source` and `source_frames`.
A drawing has `renderer` and a positive `pose_count`. The packer calls Node
once per affected sheet. `pose-sheet.mjs` dispatches to the actor, creature,
machine, effect and card modules. They use `pixels.mjs` to draw directly on a
64×64 grid or a full assembly canvas. Keep resting feet, wheels and hinges
registered to the local grid across all poses. Keep cyclic phases equally
spaced without repeating the first pose at the end. Use `animation_frames`
to select a sequence and `frame_rate` for cadence. Preserve static idle aliases
and complete one-shot actions. The packer checks motion across vehicle parts.

Both 640×768 human sheets use their last twenty cells for the ranger and
knight climbing a ladder or rope. Each sequence uses five distinct poses at
8 FPS in rear view. The direction is `none` so `playAction(hero, 'climb_ladder')`
and `playAction(hero, 'climb_rope')` work from any facing. Pause when stationary
and reverse playback for descent. The game supplies the surface and controls
vertical motion and collision. The other twenty sheets are 640×640.
`humans-climbing.png` and `climbing-prompts.json` retain the original sources.

Coin spin, explosion, smoke and portal retain explicit `compatible_views`.
Entity, action and transform are declared per asset or assembly. Transform
mode is fixed, flip, directional or rotate. `forward_radians` uses screen
coordinates (right 0, down pi/2, left pi, up -pi/2). flip_x/flip_y are
explicit permissions, never inferred by the runtime
from pack names. Figures with directional drawings select those drawings;
buildings, signs, cards and nature keep their authored orientation. Moving
assembly parts remain fixed locally and inherit only the container transform.
The side ambulance faces left. Idle aliases identify the same entity/action
and direction as their source poses. Validate all fields after regeneration.

## Production brief

Shared direction: fantasy/arcade pixel art, dark outlines, emerald green,
sapphire blue, violet, warm gold/orange and natural skin tones. Isolated objects
have true transparent backgrounds, no labels, grid lines or ground shadows.
Terrain may fill its tile. Side-view characters face right. Top-down characters
use up/right/down/left: ranger (red hair, green cloak), knight (silver armor,
blue cape), slime, goblin, wolf and boar. Keep body size and ground line stable.

| Source | Requested artwork |
|---|---|
| humans-side.png | Ranger/knight idle, walk, run, jump, attack, hurt and death |
| humans-top.png | Both humans in four directions, idle/walk/attack and equipment |
| humans-top-attacks.png | Four phases per human up/down attack; no detached projectiles |
| humans-climbing.png | Ranger/knight rear-view ladder and rope cycles; five source poses per row |
| monsters-side.png | Four creatures with idle/movement/attack/hurt/death poses |
| monsters-top.png | Six movement poses in four directions per creature, four loot icons |
| effects.png | Explosion, campfire, smoke, portal, coin, chest, water, torch, door, trap |
| platformer.png | 40 terrain, 20 platforms/props, 10 items, 10 hazards, 20 animated frames |
| adventure.png | 50 terrain, 20 plants/props, 10 items, 20 chest/gate frames |
| space.png | 10 ships, 20 enemies, 20 projectiles, 10 asteroids, 10 pickups, 10 station parts, 20 explosions |
| blocks.png | 40 blocks, 10 paddles, 20 balls, 20 power-ups, 10 symbols |
| cards.png | 52 cards, 2 jokers, 4 backs, 12 chess pieces, 12 die faces, 8 counters, 10 fields |
| buildings-side.png / buildings-top.png | 16 architectural objects each, sliced into modular parts; infill panels complete 100 cells |
| vehicles-side.png / vehicles-top.png | Cars, jeeps, motorcycles, tractors, tanks, helicopters, planes; five large vehicles and rotor/wheel/exhaust sequences |
| nature-side.png / nature-top.png | 100 trees, shrubs, grasses, flowers, fungi, rocks, wood, water, desert and winter objects each |
| robots-side.png | Five robots, each with 4 idle, 6 move, 4 attack, 2 hit and 4 destruction frames |
| robots-top.png | Five robots, each with 5 move frames in four directions; idle aliases reuse poses |

`expansion-prompts.json` retains the exact eight built-in Imagegen prompts.
Reviewed image rectangles remove neighboring fragments. Keep the original
source tables for reference. The manifest determines which images still ship.

Buildings and large vehicles use `slice` definitions. The packer fits one shared
canvas and cuts grid cells without re-centering individual pieces. The `assemblies`
recipes preserve pixel offsets and origin; fully empty exterior cells are omitted.
Vehicle part animations use the same ordered poses and clock. A part with no
moving mechanism may stay static while the complete object animates. The two
building sources are front elevations and overhead adventure views, respectively.

Keep both corner ranks legible in the deck. Check pip counts against card IDs,
including the center pips on sevens through tens and the four distinct suits.

## Mixed collections

Four additional sheets contain 400 distinct static side-view props and inventory
collectibles, with 100 cells per sheet. They use content version 2, schema 1,
fixed transforms and no invented animations or directional variants.

| Pack | Subjects |
|---|---|
| `mixed-everyday` | Food, kitchen, home, clothing, sports, music, school, pets, travel, garden |
| `mixed-discovery` | Archaeology, magic, ocean, wilderness, camping, science, minerals, winter, desert, exploration |
| `mixed-technology` | Tools, workshop, machinery, energy, electronics, medicine, rescue, transport, space, communication |
| `mixed-curiosities` | Festivities, toys, detective props, medieval life, pirates, farming, art, arcade, weather, fantasy |

`mixed-prompts.json` retains the exact built-in Imagegen prompts and row inventories.
The four `mixed-*.png` sheets retain the unmodified generated originals. Explicit
reviewed rectangles account for the nonuniform source grid. The technology
source includes an extra small utility knife; only the larger complete knife is
used. The everyday ball is identified as an American football after review.
`mixed-curiosities-repairs.png` supplies four separately generated, isolated
replacements (pirate hat, cutlass, windsock and enchanted mirror) whose original
rectangular bounds included fragments of neighboring objects. Source alpha is
preserved and normalized by the existing packer; no RGB background is removed.

The packer updates only its fixed-sheet records and the canonical low-poly row
in the shared catalog. It retains the records owned by the effects, audio and
worlds pipelines. Existing runtime sheets are unchanged by this expansion.

## Rebuild and review

Run the following with Node, Python 3 and Pillow 12.2.0.

```sh
python scripts/pack_game_sprites.py
python scripts/pack_game_sprites.py --check
go test ./internal/gamemaker ./internal/server -run 'TestSpritePack|TestGameMakerAssetPack'
```

The packer rejects sources without real alpha, thresholds near-transparent
halos, scales without smoothing, enforces bounds and fills the declared grid
(100 cells, or 120 for the two human packs).
It never guesses a background from RGB. Shared scale and explicit anchors keep
alignment. Freestanding objects retain transparent cell borders.

In Studio, review every animation on light and dark backgrounds for clipping,
neighbor fragments, direction, actual motion, ground line and transitions.
Unchanged packs retain defaults of idle 6 FPS, movement 10 FPS and actions/effects 12 FPS. Creature resting
animations reuse existing poses.

Use embedded Phaser 4.3.0 for browser checks; the curated gameplay skill includes
the shared loading example. Keep PNG and JSON together in project exports.
