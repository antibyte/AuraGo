# Game Maker Studio

Game Maker Studio provides files, builds and browser feedback to a free coding
agent. Describe a game or an edit; choose a configured provider/model and let the
agent work in one continuous run. There is no mandatory plan, template, gameplay
test, repair phase or Game Maker model-size floor.

## Enable and configure

Enable Game Maker in the Virtual Desktop configuration and grant create/edit
permissions (`allow_create` and `allow_edit`). Read-only (`readonly`), deletion
(`allow_delete`) and media generation (`allow_media_generation`) stay separate
permissions.
The project ledger is game_maker.db; files stay below the configured workspace as
Games/<slug>. A `.ago` backup contains each known project folder with its saved revisions
(see [system backup and restore](maintenance.md#desktop-files-and-projects)). File, asset, project-size and total job budgets still apply: 25 projects
(`max_projects`), 250 files per project (`max_files_per_project`), 2 MiB per file
(`max_file_size_kb`), 32 MiB per asset (`max_asset_size_mb`), 100 MiB per project
(`max_project_size_mb`) and a 30-minute job timeout (`job_timeout_seconds`).
Each Studio run allows 125% of `circuit_breaker.max_tool_calls`, rounded up
with a minimum of 40 tool calls. The template value of 20 gives Studio 40 calls.
The result card counts model requests. One request can produce several tool
calls. Provider context and output limits and the global cost budget still apply.
Old planning-temperature, small-model and repair-budget fields are compatibility
data; new jobs do not use them to select a workflow.

## Project history

Studio opens the latest 100 messages. Use **Load older messages** at the top
of the conversation to read earlier entries without losing your place.
Switching projects leaves a running job on its original project.
Studio reconnects to its event stream from the last received event.

## Finding library assets

The Assets browser searches the whole local catalog. Scrolling loads only
the visible rows and a small buffer. Select an entry to load its detailed
preview. Your selections survive filtering and scrolling.

Describe the perspective, style and objects or sounds you want. The coding
agent can call `find_assets` to ask a separate agent for a ranked shortlist
from the local library. A 2D project gets sprites and assemblies, a 3D project
gets models, and both can use effects and sounds. Your manual selections stay
in place. The coding agent decides which suggestions to inspect or import.

The finder receives a short brief and the project dimension. It uses the job's
model and budget for one search request and, when there are candidates, one
ranking request. It has no project editing or media generation tools. The
ordinary catalog search remains available if the finder has no suggestions.

## Files and publication

New projects start with a small framework-free index.html. Plain HTML/CSS/JS and
local libraries work directly. If src/main.ts exists, esbuild produces dist/game.js.
The build does not edit source. Bundled Phaser, Three.js, Voxel, templates and asset
packs are optional; framework references are fetched only when needed. CDN and
npm infrastructure are not supported.

Writes save the draft. An explicit build, preview reload or finish processes the
current files. `add_library` copies bundled `phaser`, `three`, `voxel`,
`effects-2d`, `effects-3d` or `zzfx` helpers into `vendor/`. Identical existing
files are reused. A conflicting file stops the entire installation and the error
names the path. `use_template` installs optional starters including a
framework-free HTML5 `canvas` starter; `reference` also supplies optional craft
recipes (`juice`, `particles`, `procedural-audio`, `procgen`, `pathfinding`, `save`,
`tweening`, `ui-hud`); and `game_maker_asset` `generate` supports local
procedural sound effects (`kind: "sfx"`, `.wav` + ZzFX) without external media
permissions. The agent's finish operation ends the job; a successful current
build publishes one consistent source/build revision. Runtime errors and pictures
are observations, never publication gates. Cancelled, exhausted, incomplete or
failed runs publish nothing. Try again resumes the saved draft and conversation.
Workspace adoption builds and publishes saved edits without calling a model.
Restore and ZIP export retain source/build integrity checks and historical revisions.
Technical learnings, when enabled, stay with the game project that produced them.

If a model starts a reply and then stops sending data, Studio discards incomplete
tool calls and retries the model request once. Each successful tool call allows
one retry for a later interruption. The same time, tool and cost limits still
apply. If the reply stalls again before a tool succeeds, use **Try again** to
resume the draft or choose another model.

## Custom 3D models

Enable [Forma Studio](forma-studio.md) and its Game Maker permission. In a 3D
project, select a saved model revision in the asset browser and describe where
it belongs in the game. The agent can also build custom static models directly
in the game draft, for example a row of lanterns in a harbour scene.

Each selected revision becomes a local GLB and a matching manifest. The game
agent sees only the selected copies and its own project assets. Once published,
the game and its ZIP export use those copies even if you edit or delete the
original in Forma Studio. Select a new revision to bring a later change into
the game.

## Preview and images

The agent has its own Chromium session, independent of the Studio window. Install
Chrome or Chromium on the backend host; no additional browser service is needed.
open/reload build and load files; logs returns exceptions, rejected promises,
console errors and failed resources with the build identity and source positions
when source maps exist. Browser failure is a tool error that can be retried.
The Studio repair button keeps your unsent draft and sends a short request
with up to 20 distinct build and runtime errors. Service and connection errors
appear separately and stay out of repair requests.

Screenshots show the rendered viewport, including HTML controls. They neither
reload nor reset the game. The agent can request as many as useful within the job's
overall budget; size bounds and cleanup limit memory use. Keyboard/mouse/touch/wait
actions, inline `capture` contact sheets (up to 6 frames per `input` batch),
optional `viewport` presets (`landscape`, `hd`, `portrait`, `tablet`, `WIDTHxHEIGHT`)
and read-only `probe` inspection (`window.__gameDebug` + HUD/canvas info) allow
free exploration without prescribed scenarios or success counters.
Image-capable coding models receive real image messages. Text-only models receive
descriptions from the configured Vision model. Missing Vision is a concrete tool
error, not a new judging or repair phase.

The Studio keeps an interactive preview for your own play and labels independent
browser captures **Agent view** (**Agent-Ansicht** in German). It shows activity,
compiler/browser errors, recent agent images, usage and the published revision.
The browser, inputs, temporary save state and image artifacts are removed at job
completion or cancellation. Published saves remain separate.

## Existing games and permissions

Existing Phaser, Three.js and Voxel code, revisions, exports and saves remain
available. Historical plans and check results stay readable but do not govern new
jobs. game_maker_validate is absent from the current tool catalog; its legacy
dispatch returns explicitly labelled build diagnostics only.

Paths, symlinks, atomic writes, stale-write hashes, browser isolation and secret
boundaries remain enforced. Game code runs inside the project boundary and cannot
access the host application APIs or saved secrets. There is no automatic gameplay
certification: published games may still contain bugs. The agent decides how much
preview feedback is useful before finishing.

## Verification

Focused regressions cover plain HTML and existing framework build/publish/restore/
export, failure preservation, stale writes and browser isolation. Set
AURAGO_RUN_BROWSER_SMOKE=1 for the independent Chromium and model-image transport
fixtures. These development tests are never a required workflow for generated games.
