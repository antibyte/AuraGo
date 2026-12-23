# System World

System World shows your system as an island: terraces above a lagoon, waterfalls in the
cliffs behind them, gardens, a harbour and seven landmark buildings. Each building stands
for one part of the system and shows how that part is doing right now. You can look at the
island from above, walk through it, ride the tram or fly over it. Exploring and the life in
the streets never call an LLM.

## The island

| Building | Shows |
| --- | --- |
| Agent tower with the sky deck | Agent core and co-agents |
| Memory archive with the hologram on its roof | Memory |
| Garden dome | Knowledge graph |
| Mission terminal at the harbour | Missions |
| Twin towers with the bridge | Integrations |
| Copper foundry | Infrastructure |
| Beacon | Operations |

A lantern on each building carries the colour of its state: amber for idle, green for
running, red for an error and grey for old or missing data. The ring around the chosen
district has the same colour.

The time of day follows the local clock or stays at day, evening or night. The weather is
clear, rainy or foggy. Both are set in the app and stored per browser under
`aurago.desktop.sysworld.environment`. Rain darkens the paving and lets it mirror
lamps and sky. Lightning is soft, much weaker by day, and off with reduced motion.

## Opening and quality

A loading screen shows the island's picture and the step in progress: terrain, sea, city,
gardens, residents. It dissolves into the planted island. If the gardens need more than
20 seconds after the city stands, for example on a slow line, the city is shown first and
the gardens follow.

The opening flight runs without the interface; it fades in when the flight ends or as soon
as you move the pointer, press a key or scroll. It starts with your chosen time of day and
weather.

The app renders with a separate Three.js 0.187.0 bundle that does not replace the
shared Three.js. Quality is `auto`, `low`, `medium`, `high` or `ultra`, and is stored
per browser under `aurago.desktop.sysworld.quality`. `auto` steps down or up one tier at
a time, using GPU timing when the browser reports it and frame time otherwise.

The map is a plan of the island with the last camera position. It draws without WebGL,
so it stays usable when the 3D view cannot run.

## Exploring

- Overview: the district list and the search select a district, and the tour shows the
  city station by station.
- Street mode: W, A, S, D or the arrow keys move; Shift runs faster; Space hops onto the
  walkable floor.
- E interacts in street mode, for example with a door, a viewer or a lift.
- With mouse and keyboard the view stays free. A short hint names the keys until you have
  walked once; the help popover keeps them. The mouse button at the end of the dock locks
  the mouse for looking around.
- On touch screens round buttons in the lower corners walk, climb and descend. Without a
  keyboard, "Show movement buttons" in the help popover keeps them on screen.
- While flying, one slim line at the compass shows altitude and speed; its key hint leaves after
  a few seconds.
- Enterable buildings have interior lobbies. Interiors load when you come near a door.
- The sky deck of the agent tower is reached by its lift. Viewers on galleries and the
  deck let you look through a scope at a district.
- Trams run on fixed rails. Drones fly closed patrol loops.
- Where a hover pack is offered, Space climbs, C descends and Shift boosts.
- Residents, trams, drones and the visitor share one collision world.

## Motion, sound and speech

- Motion is `auto`, `on` or `off`, stored under `aurago.desktop.sysworld.motion`.
  `auto` follows the operating system's reduced-motion setting and the Desktop animation
  setting. `on` animates this city only. `off` freezes it. Effective reduced motion
  freezes the decorative motion of the city.
- Sound is off until the user turns it on. The first unlock must come from a user gesture.
  Later resumes follow the focus of the window. Sound settings are stored under
  `aurago.desktop.sysworld.sound`, `.volume` and `.channels`.
- Sound covers ambience, positioned effects, robot foley and the tower voice. The
  city mutes or suspends sound when the window is hidden, loses focus, is in map mode or
  is closed.
- Tower speech is a quiet spatial voice from `POST /api/desktop/system-world/voice`. If
  the backend reports it unavailable, the next request waits 60 seconds. Playback stops
  when the window is muted, hidden or closed.

## Live system data

The app reads through one shared subscription for all windows. Overview and snapshot
data refresh every 10 seconds, knowledge-graph nodes and edges every 90 seconds and
other sources every 15 to 60 seconds. A value is marked stale when it is older than the
larger of 45 seconds and 2.5 times its refresh interval. Stale values keep their label.

Endpoints under `/api/desktop/system-world/`:

| Endpoint | Method | Purpose |
| --- | --- | --- |
| `snapshot` | GET | Current typed entities, metrics and allowed actions |
| `history` | GET | Recorded history for replay |
| `events` | GET | Recorded state changes |
| `entity` | GET | One entity from the same model |
| `actions` | POST | A terminal action request through the existing service handlers |
| `voice` | POST | One transient spoken phrase for the tower |
| `memory-artifacts` | GET | Short memory excerpts for the hologram above the memory archive |

The read endpoints send `Cache-Control: no-store` and require the Desktop admin scope.
Limits on history size, paging and retained receipts are defined by the server in
`internal/systemworld` and `internal/server`; this guide does not restate them.

The memory-archive hologram shows excerpts from `memory-artifacts` as canvas text only.
Excerpts are never shown as markup and are not stored in history.

## Terminal actions

`actions` accepts only the existing mission, container and daemon operations. Each
request names the entity, the action and a `request_id`, for example
`{"entity":"daemon:missing","action":"start","request_id":"..."}`. The existing Docker,
mission, daemon and authentication gates still decide whether the operation runs. The
endpoint adds no execution rights. The controls ask for confirmation before a terminal
action and name its target.

An accepted action stays pending until a newer matching state confirms the result.
Rejected actions remain failures.

## Assets, licences and budget

The city uses the island kit under `ui/3d/system-world/island/` (terrain, buildings,
plants, textures, audio and views), plus the shipped models of versions 1 to 3, the sea
life and a decorative quadruped (`spot.glb`). Sources and provenance:

- The surface and plant pictures were generated with the Codex CLI image tool. Their
  prompts, hashes and uses are listed in `assets/system-world/island-image-sources.json`.
- The island's music and generated sounds were generated with ElevenLabs. Their prompts,
  hashes and budget are listed in `assets/system-world/island-audio-sources.json`.
- Recorded ambience loops and one-shots are CC0 (`assets/system-world/audio-sources.json`).
- The quadruped is a hash-pinned BSD-3-Clause source (`assets/system-world/spot-source.json`).

The whole System World payload is budgeted at 200 MiB in
`scripts/system-world-budget.json`. `scripts/test-system-world-budget.mjs` checks the
size of each group. Interior furnishings and alternate levels of detail load on demand.

## Verification

Run these from the repository root after changes to the matching area:

```bash
python assets/system-world/check_assets.py
python assets/system-world/build_island_audio.py --sources <dir> --check
node scripts/build-system-world.js --check
node scripts/build-system-world-island.mjs --check
node scripts/build-system-world-spot.mjs --check
node scripts/build-ui-bundles.js --check
node scripts/test-system-world.mjs
node scripts/test-system-world-traffic.mjs
node scripts/test-system-world-living.mjs
node scripts/test-system-world-layout.mjs
node scripts/test-system-world-hover.mjs
node scripts/test-system-world-voice.mjs
node scripts/test-system-world-budget.mjs
go test ./internal/systemworld -count=1
go test ./internal/server -run '(?i)(sysworld|system.?world)' -count=1
go test ./ui -run "(?i)(sysworld|system.?world)" -count=1
```

The check of the quadruped (`build-system-world-spot.mjs`) needs the pinned source model; without it the script
prints the download command. Set `SYSTEM_WORLD_SIM_SECONDS=3600` for the one-hour traffic run of
`test-system-world-living.mjs`.

Browser acceptance needs a GPU and Chrome:

```bash
AURAGO_RUN_BROWSER_SMOKE=1 AURAGO_SYSTEM_WORLD_MATRIX=1 go test ./ui -run '^TestDesktopAuroraBrowser$' -count=1 -timeout 30m
```

Add the group flags below, set to `1`, to enable their extra checks in
`ui/desktop_sysworld_city_browser_test.go`: `AURAGO_SYSTEM_WORLD_EXPANSION`,
`AURAGO_SYSTEM_WORLD_LIVING`, `AURAGO_SYSTEM_WORLD_MODELS`, `AURAGO_SYSTEM_WORLD_MOTION`,
`AURAGO_SYSTEM_WORLD_STRESS`, `AURAGO_SYSTEM_WORLD_FIRST`, `AURAGO_SYSTEM_WORLD_JITTER`
or `AURAGO_SYSTEM_WORLD_AUDIO`.

Frame and survey reports belong in ignored `reports/`, not in shipped resources. Frame
budgets are checked with `node scripts/system-world-picture-checks.mjs budget-check`.
Survey options and scene names are in `scripts/system-world-survey.mjs` and
`scripts/system-world-survey.scenes.json`.
