# System World

System World shows your system as an island: terraces above a lagoon, waterfalls in the
cliffs behind them, gardens, a harbour and seven landmark buildings. Each building stands
for one part of the system and shows how that part is doing right now. You can look at the
island from above, walk through it, ride the tram or fly over it. You can also take a race
boat out to four small islands, read the information terminals, play four games in the
games hall and make a call from the telephone booth. Exploring, the boat, the islands and
the games never call an LLM. Only the telephone talks to the agent, through Live Speech.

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

## The race boat

Walk down to the quay stop and press E to board. The boat is a small race boat on the
harbour water; the view is the chase camera behind it.

- W and S throttle (the arrow keys work too), A and D steer, Shift boosts, V switches between
  the chase camera and the helm view, and E docks at a berth when you are close and slow
  enough.
- A berth offers E within 20 metres and below 7 metres per second. Once moored, E steps
  ashore and Escape leaves the boat for the quay.
- The sea ends about 620 metres out. From about 520 metres a current turns the bow home
  and the hint says so.
- The harbour craft and the buoys are obstacles for the boat.
- On a touch screen the climb buttons give way to Boost and View while you are on the boat.
- With reduced motion the boat does not sail. The controls panel lists the islands and
  "Back to the quay" instead.

## Small islands

The four small islands are reached from the boat. Each has its own jetty and stops:

- Light: a lighthouse whose lamp you switch on and off (it also turns itself on at dusk and
  off at dawn until you override it), a bench to sit on and a sea terminal.
- Palms: a fire bowl, a lounger to lie down on and a bottle with a message in it.
- Bank: a chest that opens with a short story.
- Ruin: an altar fire, wind chimes to ring and a telescope that points at the city.

On the island you walk with W, A, S and D, run with Shift, and E uses the stop in front of
you. Escape or E stands up from a seat or a lounger. You cannot leave the island or wade
into the sea.

## Information terminals

Five terminals stand in the city (quay, market, atrium, west and plaza) and one at the
lighthouse. Walk up to a glass and press E. Each shows one page:

- Overview: the state of the system as a whole.
- Missions: running and queued missions.
- Events: recent state changes, filtered to all, missions, tools, services or warnings.
- Services: the containers and daemons, with a detail view for each.
- Map: the island as a plan with residents, trams, the boat and you. A tap on an island
  takes you there; a tap on a district takes you into the visit.

Use the arrow keys, the keys 1 to 5 and Page Up and Page Down to move around. Escape closes
a service's detail first and leaves the terminal on the next press; E leaves at once.

The pages read the System World data endpoints, which need Desktop admin rights. Without
them the request is refused and the page shows its error state.

## Games hall

The games hall stands in the city. Four cabinets stand in it:

- Regatta 88: a five-leg race on the water (steer with the arrow keys or A and D, gas with
  W and S, turbo with Space or Enter, P pauses; touch: drag to steer and a second finger for
  turbo).
- Corallo: a brick breaker with fourteen level pictures and three lives (A and D or the
  arrow keys, Space or Enter to launch, P pauses).
- Galaxa: the Galaxa Deluxe app, opened inside the cabinet.
- AuraPinball: the AuraPinball app, opened inside the cabinet.

Press E at a cabinet to play it; Escape leaves the cabinet. Scores are kept in this browser.
Regatta 88 and Corallo keep their own best score each; AuraPinball keeps its scores in its
own app. While you play, the city is drawn at a lower rate and its sound is turned down.

## Telephone booth

The booth stands near the games hall. Press E inside the stop to step in: the door closes,
the receiver lifts and you hear a dial tone. The booth then dials a fixed number by itself
and rings. The agent answers on the telephone line after the phone has rung for a moment.

- The call uses the Live Speech profile you last chose, or the configured default. Live
  Speech must be set up with a profile that can be used here, and the browser needs a
  secure context and microphone access. Otherwise the booth says why in one sentence (for
  example a missing key, a busy session or refused microphone access).
- Captions are on by default and can be switched off in the call view. The call view also
  has mute and hang-up buttons. Escape or E hangs up while the call view has the focus.
- Hanging up or leaving the booth ends only the call that the booth started.

## Motion, sound and speech

- Motion is `auto`, `on` or `off`, stored under `aurago.desktop.sysworld.motion`.
  `auto` follows the operating system's reduced-motion setting and the Desktop animation
  setting. `on` animates this city only. `off` freezes it. Effective reduced motion
  freezes the decorative motion of the city.
- Sound is off until the user turns it on. The first unlock must come from a user gesture.
  Later resumes follow the focus of the window. Sound settings are stored under
  `aurago.desktop.sysworld.sound`, `.volume` and `.channels`.
- Sound covers ambience, positioned effects, robot foley and the tower voice, and the new
  parts: boat engine and water, the telephone booth's tones and door, the small islands'
  things (fire, chest, bottle, chimes, lighthouse switch) and the games hall's room sound
  and game music. The city mutes or suspends sound when the window is hidden, loses focus,
  is in map mode or is closed. The telephone line filter is part of the call audio only.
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
- The games hall pictures were generated with the Codex CLI image tool (`assets/system-world/arcade-image-sources.json`).
  The Galaxa and AuraPinball attract strips were recorded from AuraGo's own Galaxa Deluxe and AuraPinball apps.
  The new boat, island and booth sounds are ElevenLabs output listed in `island-audio-sources.json`.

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
node scripts/test-system-world-visit.mjs
node scripts/test-system-world-voyage.mjs
node scripts/test-system-world-isles.mjs
node scripts/test-system-world-stops.mjs
node scripts/test-system-world-place-sound.mjs
node scripts/test-system-world-terminal-pages.mjs
node scripts/test-system-world-arcade.mjs
node scripts/test-system-world-regatta.mjs
node scripts/test-system-world-coral.mjs
node scripts/test-system-world-phone.mjs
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
