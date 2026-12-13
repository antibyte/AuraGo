# Chapter 39: Forma Studio — Generate, check and hand over 3D models

Forma Studio is an app on the Virtual Desktop that turns a description into a real 3D model. You write something
like "a blue planter with a wide rim, 120 mm across and 90 mm tall", the agent writes Forma-Pipe source from it, and
the local engine turns that into geometry. The result lands in a private model library as a revision. You can inspect
it in 3D, turn it, export it or hand it over to Layerling, Storymaker and the Game Maker.

The interface runs entirely in the Virtual Desktop browser, but the work happens on the AuraGo host: geometry, PNG
previews and the library live on the server. That is why a job keeps running when you close the window.

Forma is off by default. You need a language model (the main LLM or a separate provider for Forma), the Virtual
Desktop and — if you want to create models — write access.

## Enable it and open it

### The switches

Everything revolves around the `forma` block in the configuration. In the web UI you find it under
**Config → Apps & workspaces → Forma Studio**.

| Switch | Default | Effect |
| --- | --- | --- |
| `forma.enabled` | `false` | Enables the model library and shows Forma Studio on the Virtual Desktop. Without this switch the app does not exist. |
| `forma.read_only` | `true` | Allows searching, viewing and downloading stored revisions, but blocks library writes, jobs and saving to the Desktop. Write protection takes precedence over every write grant. |
| `forma.agent_read` | `false` | Lets the main agent read the language reference, browse the library and inspect revisions in a private owner chat. |
| `forma.agent_write` | `false` | Lets the main agent create and revise models — only when `forma.read_only` is off. |
| `forma.game_maker_enabled` | `false` | Allows the Game Maker agent to build its own models in the current 3D draft and to take over revisions you selected. |
| `forma.storymaker_enabled` | `false` | Allows copying selected revisions into Storymaker projects as 3D props and building own models there. |
| `forma.provider` | `""` | Empty means: the main LLM of your AuraGo installation. |
| `forma.model` | `""` | Empty means: the configured model of the selected provider. |

```yaml
forma:
  enabled: true
  read_only: false
  agent_read: true
  agent_write: true
  game_maker_enabled: true
  storymaker_enabled: true
  provider: ""
  model: ""
```

The switches are independent of each other. `forma.read_only` applies to the whole library, `forma.agent_read` and
`forma.agent_write` only control the agent's chat access. Game Maker and Storymaker work with their own project
grants and may copy models into a writable project even when the library itself is read-only.

### The self test first

Before you start, check the engine: In the same configuration section, **Start geometry self test** builds a small
model on the server. The test calls no model provider and needs only the web UI's admin scope. When it answers
"Self test passed", it tells you the triangle count of the test model.

### Opening it on the Desktop

Once enabled, **Forma Studio** appears in the start menu under **Creative**. Without `forma.enabled` the entry stays
hidden; the server reports availability to the Desktop, and the entry disappears again when you switch Forma off. On
a worker instance in Egg Mode, Forma stays disabled regardless of the configuration.

For remote browser access you need the AuraGo login. Without a login only a directly local browser can use Forma; a
reverse proxy requires the login. API clients need a matching Desktop token scope.

## How the app is laid out

Forma Studio has four areas:

| Area | What you do there |
| --- | --- |
| Header | Show and hide the model library, **New model**, model name with revision number, **Request changes**, **Export** and the **Manage** menu |
| Model library (left) | All stored models with preview image, name and revision number; search, refresh, paging |
| Stage (centre) | The 3D view with the floating view tools and, below it, the model's inspection values |
| Footer | Progress bar, status line, **Latest request**, **Cancel job** and a link to the settings |

The **Manage** menu (⋯) holds **Open in Layerling**, **Open parts in Layerling**, **Rename** and **Delete**. The
menu only appears when a model is selected.

At widths of 670 pixels and below the library lies over the stage and closes again as soon as you pick a model or
press Escape. The model stays visible.

## Describing a model

### The "New model" dialog

**New model** opens a dialog with two fields:

- **Model name** (up to 120 characters). If you leave the field empty, AuraGo names the model "Forma".
- **Describe your model** (up to 8000 characters, required).

The more precise the description, the better the result. Always give dimensions **with a unit** (120 mm rather than
"120"), name the materials and say what the model is for. "An oak side table with rounded legs and a 45 cm top" is
worth more than "a table". For print work give the dimensions in millimetres, for games in metres.

**Start** submits the job. The dialog closes and Studio begins to work.

### The "Request changes" dialog

**Request changes** opens the same dialog for an existing model: The name is fixed and below it sits an empty prompt
field. Describe the change, for example "Make the body dark blue, the tyres black and the rims silver" or "Put a
drainage hole in the middle of the planter". Your text from an open dialog stays cached in the window until you
send it.

A successful change creates a **new revision** of the same model. An interrupted or invalid change leaves the
previous revision untouched — nothing is lost.

### The live draft

While the agent works, the stage shows the **live draft**: the last checked preview, not a finished model. For a car
you see the body first and the wheels and trim in later stages. You can rotate, pan and zoom the view in the
meantime; the camera stays put while the geometry grows.

If a stage fails, the last checked preview stays visible while Forma repairs it. For models without tool calls,
Studio can show a small initial sketch for new requests when the first stage builds in time.

While a live draft is running, export and the Layerling actions stay locked. They unlock once the revision is
saved. If you click a model in the library while a job is running, you jump back to the stored version.

## Job, progress and cancellation

The status line names the phase and the progress bar runs along. The phases:

| Phase | Display |
| --- | --- |
| Waiting to start | "Waiting to start…" |
| Drafting | "The agent is designing the model…" |
| Geometry | "Building geometry…" |
| Review | "Reviewing the model…" |
| Saving | "Saving the revision…" |
| Done | "Model ready" |
| Cancelled | "Job cancelled" |
| Failed | "The job failed." |

Studio polls the job roughly every 1.1 seconds. If the connection drops, the line reads "Reconnecting to the job…"
and Studio retries after 2.5 seconds.

**Cancel job** stops the work. The existing revision stays, the job counts as cancelled. If you close the window
during a job and open Forma Studio again, Studio picks the running job up again by its ID without sending the
prompt a second time.

At most two jobs run at the same time; a third one is turned away with the server message "Forma is busy. Try again
shortly." A single job has three minutes.

## The model library

### Models and revisions

Every stored model is a sequence of versions. Revision 1 is the first build, every further edit appends a new
revision. A model holds up to 1000 revisions. If an edit is based on an outdated revision, AuraGo rejects it ("The
model changed. Reload the latest revision and retry") — reload the model and repeat the change on the current
revision.

The list shows one preview image of the newest revision per model, the name and the revision number. Clicking a
model opens it in the stage.

### Searching and paging

The search field filters the library by name; the search starts on its own after a short pause. The list shows 30
models per page, and **Previous** and **Next** take you further. If the library is empty, it says so; if no name
matches the search, that too.

### Pinning

Studio remembers exactly one model **with one revision** per view. That pinned selection is what the library
preview, the download and the Desktop export refer to. While a live draft is on screen, the pinned stored selection
stays, but its export and Layerling actions are locked in that view. Turning, deleting or renaming always works on
the pinned revision.

### Looking at revisions

The revision number in the header is also a button. It opens the **revision history** with every revision and its
timestamp. Clicking an older revision shows it in the stage; the current revision is disabled in the list.

### Restoring, renaming, deleting

- **Restore revision**: Only available when you are not looking at the current revision. After the confirmation,
  AuraGo appends the content of the selected revision as a **new** revision. The history stays intact, nothing is
  overwritten.
- **Rename**: In the **Manage** menu. The new name may be up to 120 characters long. Renaming appends a revision.
- **Delete**: In the **Manage** menu, with a confirmation. The model is removed from the library **together with all
  its revisions**. That cannot be undone.

## The viewer

### Camera and view tools

With the mouse you orbit the camera around the model, pan the image and zoom with the wheel. The floating tool bar
above the stage offers:

| Tool | Effect |
| --- | --- |
| View (Perspective, Front, Side, Top) | Changes the camera position. Front, Side and Top are orthographic views; rotating is locked there, panning and zooming stay possible. |
| Axis gizmo (X, Y, Z) | Shows the current orientation of the scene. |
| **Frame** | Sets the camera so the model fits completely into the picture. |
| **Grid** | Shows or hides the floor grid. |
| **Wireframe** | Switches the materials to wireframe rendering. |
| **Rotate** | Opens the rotation menu (see below). |

The camera is set to fit automatically when a model loads. While the live draft grows, the view is kept.

### The grid and its pulse

The grid floor gets a short light pulse that runs through the grid — on an empty start, when a model loads, with the
first checked draft and every time you switch the grid back on. The pulse lasts about one and a half seconds and
ends by itself; after that the viewer stops requesting frames. It stays away with reduced motion, with desktop
animations switched off and with a hidden grid.

### When there is no WebGL

If your browser has no WebGL or the model cannot be loaded, Studio shows the matching rendered PNG instead of the 3D
view. A **PNG preview** note appears above the image. All controls stay reachable.

### Inspection values

Below the stage you find the measured values of the model: **X × Y × Z** in millimetres, the number of triangles and
the number of parts. The **Materials** field below lists the materials used, with a colour swatch and a name.

## Turning a model

Sometimes a model is oriented wrongly, for example when a car lies on its side. The **Rotate** menu in the view tool
bar is made for that: six buttons, **X +90°**, **X −90°**, **Y +90°**, **Y −90°**, **Z +90°** and **Z −90°**.

Here is how it works:

- You turn **the current stored revision**. A historical revision, a running live draft or a read-only desktop
  disables the buttons.
- AuraGo creates a **new revision**. The old one stays in the history and can be restored.
- The turn pivots on the centre of the model's bounding box. The model therefore keeps its place, and parts,
  materials and groups are preserved.
- Before saving, AuraGo checks the result: every part name and triangle count must survive, and the new bounds must
  match the rotated bounds exactly. If anything does not fit, nothing is saved.
- Export, Layerling, Game Maker and Storymaker use the turned revision afterwards.

A model built from instances (`inst()`) cannot be turned as a whole. Studio then reports "This model cannot be
rotated as a whole. Ask for a new orientation instead." — ask the agent for a new orientation in that case.

## Exporting

**Export** opens a dialog with the format and two ways to get the file.

### The formats

| Format | Content | What it is for |
| --- | --- | --- |
| GLB | Self-contained 3D scene with materials, in metres, Y up | Handing over to games and viewers |
| STL | Triangulated mesh for the slicer | 3D printing. STL has no unit field, so check the scale |
| 3MF | Print exchange file with a declared unit | 3D printing with a true unit |
| PNG | Rendered preview | Viewing and sharing |
| .forma | The editable Forma-Pipe source | Further editing, versioning, traceability |

### Downloading in the browser

**Download** puts the file into your browser's download folder via the artifact route. The file name is
`forma-<model ID>-r<revision>.<format>`, for example `forma-7f3a91-r3.glb`.

Important for printing: The normal download does **not** convert units. STL carries the raw values of the model.
Convert the size yourself or give the dimensions in the unit your slicer works in. Only the route to Layerling
deliberately converts to millimetres.

### Saving to the Desktop

**Save to Desktop** opens the folder picker of the Virtual Desktop ("Desktop" is suggested). AuraGo stores the file
there under the same name and reports the returned path in the status line, for example "Saved to
Desktop/forma-7f3a91-r3.glb".

That needs write access to the Desktop. Existing files are not overwritten: if a file with the same name is already
there, AuraGo refuses to save. Pick a different folder or delete the old file.

## Handing over to Layerling

Both actions live in the **Manage** menu and open a **new, writable Layerling window**. You need Layerling enabled
and write access on the Desktop.

| Action | What arrives |
| --- | --- |
| **Open in Layerling** | The complete scene as **one** STL body. If the model does not fit the workplane, it is scaled uniformly and placed centred. The scaling can be undone. |
| **Open parts in Layerling** | The named individual parts as **3MF** bodies, with their arrangement and their stored base colours in a single import operation. Here too the model is fitted to the workplane, with room for Layerling's 10 mm import offset. |

Both routes work in millimetres. Layerling shows the applied scale. Check size and placement before you slice or
save — slicing and saving stay with you. The difference shows in the result: the first route delivers a closed mesh
without colours, the second delivers the named parts with their stored base colours.

## Handing over to Storymaker

Storymaker needs two switches: Storymaker itself and additionally `forma.storymaker_enabled`.

1. Open a catalog project in Storymaker.
2. Select a storyboard scene.
3. Open **Library** and there the **Forma models** tab.
4. Pick a model. The displayed version is copied into the scene as a 3D prop.

The project copy survives changes to the original and stays usable offline. With the Storymaker agent enabled you can
also ask it to build props for the current project. Both routes need a writable project and leave the owner's
library unchanged.

Per project there are limits: at most 24 distinct models, 32 MiB in total, 8 MiB and 60,000 triangles per model.

## Handing over to the Game Maker

The Game Maker needs `forma.game_maker_enabled` in addition to the Game Maker itself.

In a **3D** project the asset browser filters the library by Forma models. Pick a revision per model and decide
whether it goes into the game — up to **eight** Forma revisions are possible per job.

Every selected revision becomes a local GLB with a matching manifest inside the project. The game agent sees only the
selected copies and the project's own files. Once the game is published, the game and its ZIP export use those copies
— even if you change or delete the original in Forma Studio later. Select a newer revision to pull a later change
into the game.

The agent can also build its own static models in the current draft, for example a row of lanterns for a harbour
scene. The private library, the prompt history and the Forma source stay outside the game export.

## The agent and the `forma_model` tool

Forma Studio is only the interface. With the tool `forma_model` the main agent reaches the same library from chat.
There are seven operations:

| Operation | What happens |
| --- | --- |
| `reference` | Reads the local Forma-Pipe language reference, optionally for a topic, page by page |
| `list` | Lists the private library, optionally filtered by name |
| `create` | Builds a model from complete Forma-Pipe source and stores it in the library |
| `revise` | Revises an existing revision and appends a new one |
| `inspect` | Checks the geometry and returns dimensions, triangle count, parts and materials; on request with image feedback from a multimodal model |
| `read` | Returns the editable Forma-Pipe source of a revision |
| `export` | Exports a pinned revision and returns file name, size, checksum and download address |

Requirements:

- The chat must be a **private owner chat**. The tool is not available in group chats, with co-agents, in missions
  or in maintenance mode.
- Forma must be enabled.
- `create` and `revise` need `forma.agent_write` and write protection switched off. The other operations need
  `forma.agent_read`.
- The tool also works when the Virtual Desktop is switched off.

Keep the model ID and the revision when you refer to an exact result. Additionally ask the agent to check the
preview if the model or the configured vision route can handle images.

## Storage and backups

The versioned library lives in `forma.db` in the configured data directory (`directories.data_dir`). It sits
deliberately **outside** the Desktop workspace and therefore does not show up in the file manager. Include the file
in your backups.

The engine itself runs as embedded WebAssembly without file system, network, environment and shell. Every instance
gets fresh memory, 128 MiB of linear memory and a deadline of twelve seconds; two instances may run at the same
time.

## Limits and known constraints

| Limit | Value |
| --- | --- |
| Forma-Pipe source per build | 64 KiB |
| Named parts per scene | 64 |
| Triangles per build | 250,000 |
| Export file (GLB, STL, 3MF) | 16 MiB |
| PNG preview | 2 MiB |
| Revisions per model | 1000 |
| Jobs at the same time | 2 |
| Job duration | 3 minutes |
| Deadline per WebAssembly instance | 12 seconds |

Other honest limits:

- **Read-only desktop**: If the Virtual Desktop is set to read-only, you can only view and download. Creating,
  revising, turning, renaming, deleting and the Desktop export stay locked.
- **Static geometry**: Forma generates geometry, no animation, no physics and no rigging data. Separately named
  parts can be moved by game code.
- **Turning**: Not every model can be turned as a whole (see above).
- **Live draft**: During a job, export and Layerling are locked, and only the last checked stage is visible — there is
  no access to intermediate steps.
- **Missing tool calls**: Models without tool calling deliver worse intermediate previews.
- **Scale**: STL carries no unit. Always check the size in the slicer before you print.
- **Per build**: All limits apply to a single build, not to the whole library.

## Troubleshooting

Studio translates six known error codes into its own texts. All other codes it shows **with the English server
message**. It appends the engine's inspection messages (diagnostics) to the message as text.

### The translated codes

| Code | Display in Studio | Cause and remedy |
| --- | --- | --- |
| `agent_no_build` | "Forma could not produce a valid model after checking its work. Describe the basic shape first, then ask for details." | The agent did not deliver a valid model. Describe it more simply: first the basic shape, then the details. |
| `provider_unavailable` | "Forma has no usable language model configured. Check the provider and model in Forma settings." | No provider or model configured, or the route is unavailable. Check `forma.provider` and `forma.model`. |
| `model_response_invalid` | "The language model did not return a complete, usable response. Try again or simplify your description." | Incomplete or unusable answer from the model. |
| `model_request_failed` | "The request to the language model provider failed. Try again." | The call to the provider failed. Try again later. |
| `model_limit` | "The language model reached its input or output limit. Shorten your description or split the task into steps." | The model hit its token limit. Shorten or split the task. |
| `rotate_unsupported` | "This model cannot be rotated as a whole. Ask for a new orientation instead." | The model is built from instances and cannot be turned. |

### Other codes

These messages come straight from the server and are therefore in English.

| Code | Server message | Meaning |
| --- | --- | --- |
| `revision_conflict` | "The model changed. Reload the latest revision and retry." | The model was changed in the meantime. Reload and repeat the change on the current revision. |
| `invalid_source` | "Forma could not build the source." | The source is invalid or too large. Simplify the description. |
| `resource_limit` | "The source or geometry exceeds a Forma resource limit." | Source too large, too many parts or triangles. Reduce details and repetitions. |
| `busy` | "Forma is busy. Try again shortly." | Two jobs are already running. |
| `timeout` | "The Forma operation timed out." | The job exceeded the three minutes. Cancel it and ask for something smaller. |
| `budget_blocked` | "The model budget is exhausted." | The model budget is used up. |
| `budget_unavailable` | "The model budget is unavailable." | The budget is unreachable. |
| `read_only` | "Forma is read-only." | Write protection is active. |
| `permission_denied` | "This Forma operation needs an explicit grant." | A grant is missing. |
| `disabled` | "Forma is disabled." | `forma.enabled` is not set. |
| `unavailable` | "The Forma library or runtime is unavailable." | Engine or library are not available. |
| `not_found` | "The Forma model or revision was not found." | The model or revision does not exist (any more). |
| `cancelled` | "The operation was cancelled or its permission changed." | The job was cancelled or the permissions changed. |
| `invalid_request` | "Check the Forma arguments." | Invalid input. |
| `internal_error` | "Forma could not complete this operation." | Internal error. |

If the app is missing from the start menu, `forma.enabled` is not set or the Virtual Desktop is off. If Studio shows
"Forma Studio is disabled", the configuration does not match the running server — the settings are picked up when
you save.

## See also

- [Chapter 4](04-webui.md) — the Virtual Desktop and the app overview
- [Chapter 6](06-tools.md) — the tool `forma_model` in the tool list
- [Chapter 7](07-configuration.md) — configuring your AuraGo installation
- [Chapter 8](08-integrations.md#layerling-desktop-cad) — Layerling as desktop CAD
- [Chapter 14](14-security.md) — rights, grants and the read-only desktop
- [Chapter 34](34-storymaker.md) — Storymaker and its 3D props
- [Forma Studio (deep dive)](../../forma-studio.md) — technical background on engine, library and handovers
- [Layerling (deep dive)](../../layerling.md) — the CAD editor on the desktop
- [Game Maker Studio (deep dive)](../../game-maker-studio.md#custom-3d-models) — custom 3D models in a game
- [Storymaker (deep dive)](../../storymaker.md) — the project page of Storymaker

---

**Previous Chapter:** [Chapter 38: WasBas](./38-wasbas.md)
**Next Chapter:** [Chapter 40: SystemGuard](./40-systemguard.md)
