# Voxel Territory

Voxel Territory is an offline, first-person 8v8 game in AuraGo Desktop. Open **Games → Voxel Territory**. The first run requires the matching AuraGo web resource set, WebGL 2, module workers, a keyboard and a mouse. Use localhost or an HTTPS origin with pointer lock enabled. No account, external server or AI provider is used by the game.

For a local preview after building the game, run `node scripts/preview-voxel-territory.mjs`
and open `ui/reports/voxel-territory/Voxel-Territory.html` in a current desktop browser.
It defaults to German. Pass a desktop locale such as `en` to the script to change it.
The file includes the same game and worker, its own copy of the media and a credits
dialog. File storage is separate from the AuraGo origin. To test the generated file,
add `AURAGO_VT_PREVIEW=1` to the browser test environment.

## Choose a mission

Use the arrows to switch campaigns. **Campaign** starts at mission one. Selecting a later tab switches to **Single map**. Pick a side, class and bot difficulty before deploying. Friendly fire starts enabled. The stamp on the map gives your team's assignment. Both sides include teammates controlled by the local simulation.

| Campaign | Site | Minutes | Objectives in order |
| --- | --- | ---: | --- |
| Sandsturm | Hafenfeuer | 18 | Port office, bridge, cargo escort |
| Sandsturm | Salzpfanne | 16 | Pumps, waterworks, transport escort |
| Sandsturm | Sternwarte | 20 | Entrance, cable, signal transmission |
| Winterlinie | Regental | 18 | Power, locks, convoy crossing |
| Winterlinie | Gießerei 7 | 21 | Workshop, crane, cargo escort |
| Winterlinie | Letzte Bergfahrt | 23 | Valley station, cable, evacuation |

Attackers must complete all three objectives before time expires. Defenders win on time. Move into the yellow ring to claim ground or accompany a moving objective. Hold **E** for work, transmission and evacuation. Construction needs an engineer. Opponents slow progress inside the ring. Static tasks retain completed quarters. The second objective opens a passage, updating the bot routes. A separate flag can move the attacking team's initial deployment forward.

## Controls

| Default | Action |
| --- | --- |
| W A S D, mouse | Move and look |
| Left click, right click | Fire and zoom |
| Shift, Space, Ctrl, Z | Sprint, jump, crouch, toggle prone |
| E | Interact. Hold with W to climb a ladder. |
| R, F | Reload, class ability |
| M | Open the tactical map and click a destination for two teammates |
| V | Ask for a medic, supplies, a regroup or help at the objective |
| L | Choose the next class, applied on the next deployment |
| Tab | View team scores and individual stats |
| Esc | Pause, change settings, toggle full screen or return to the menu |

The map, radio, scores and class screens pause the local match. Use the same key or the return button to continue. Losing focus pauses the game. Click **Resume** to recapture the pointer. In settings, click a binding and press the desired key. Reusing an assigned key swaps the bindings. Escape cancels a binding change. Graphics quality, motion, volume, mouse sensitivity and field of view are adjustable.

Soldiers can reduce incoming damage briefly. Medics heal or revive nearby teammates. Engineers can accelerate objective work. Support replenishes nearby reserves. Scouts briefly mark opponents they can see. Ability energy recovers faster across four class levels at 0, 80, 220 and 420 XP. An incapacitated player can be revived during the first ten seconds. Otherwise the next 16-second reinforcement wave after that window returns them to play.

## Local data and sound

The browser stores settings, total rounds, wins, eliminations, revives, medals and one campaign checkpoint in IndexedDB under `aurago.voxel-territory`. The checkpoint identifies the mission, team, role and class XP at entry. Resume restarts that mission. A completed mission advances the checkpoint even on a loss. Starting a new campaign replaces it. Single maps leave it intact. If storage is unavailable, the current game still runs. Clearing this origin's database removes the saved profile.

The **Die letzte Wache** button beside Settings switches menu music on and off.
In a new browser tab, click the button to start playback. The full 3-minute,
21-second theme repeats after a short pause and fades out on deployment. Changing
maps or classes keeps the same playback position. The title was composed for the
game and rendered locally in YuE2 Studio. The result cues use recorded instruments.

The Allies speak English and the Axis speak German, with localized captions. Calls are original synthetic performances prepared offline. Effects, voices and music have separate source records in `assets/voxel-territory/`. The maps, voxel figures and mission layouts are original. No commercial game content or external data files are needed.

## Build and verification

Use the repository's locked npm install. The game has its own Three.js module and simulation worker. Rebuild the desktop main bundle when changing registration or routing. The source and runtime asset contracts live in the three Voxel Territory `AGENTS.md` guides.

```sh
npm run build:voxel-territory
npm run test:voxel-territory
node scripts/test-voxel-territory.mjs 100
go test ./internal/desktop -run TestBuiltinVoxelTerritoryApp
AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run TestDesktopVoxelTerritoryBrowser -count=1 -v
```

The long run plays 100 seeded, all-bot matches per site. The balance check accepts 35–65% attacker wins on each map. This measures bot matches only. The short check exercises interactions, routing, ladder traversal, deterministic replay, figure data and locale parity.

Set `AURAGO_VT_SURVEY=1` for screenshots, `AURAGO_VT_POINTER=1` for a native pointer-lock cycle and `AURAGO_VT_BENCHMARK=1` for a ten-second sample at 1920×1080 with GPU acceleration permitted. If the empty-browser baseline is refresh-limited, add `AURAGO_VT_UNCAPPED=1` to benchmark without the browser's frame limiter and GPU VSync. Inspect the logged renderer name and frame intervals. A short browser sample does not establish sustained performance on another GPU. Verify the 60 FPS target in a full match on the intended hardware.

Set `AURAGO_VT_FULL_THEME=1` to let the browser test play through the full title before exercising the music button and deploying.

Run the usual assetpack and version-bound backend build before installing. The built-in app needs no configuration switch. Package changes must keep the web asset verification path intact.
