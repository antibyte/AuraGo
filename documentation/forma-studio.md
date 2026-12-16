# Forma Studio

Describe a model in words, review it in 3D and ask for changes. For example,
ask for a blue planter with a wide rim, 120 mm across and 90 mm tall. Then
ask for a drainage hole or a different colour. The agent writes Forma-Pipe
source and the local engine turns it into geometry.

## Enable Forma

Enable Forma in Configuration and turn off read-only mode to create or revise
models. Run the built-in test to check the local engine. Open Forma Studio
on the Virtual Desktop. The following example also enables the optional
owner chat, Game Maker and Storymaker tools.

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

Empty provider and model fields use the main language model. Pick a configured
provider for Studio if you prefer a different one. Model requests use the
normal AuraGo budget. Geometry generation and PNG rendering run on the
AuraGo host, including when the desktop window is closed.

For remote browser access, enable AuraGo login and sign in. With login disabled
only a direct loopback browser can use Forma. Reverse proxies need login.
API clients need an appropriate Desktop token scope. The offline engine test
uses the admin scope and does not call a model provider.

The permission switches are independent. Read-only mode protects the model
library. Agent read access allows inspection, source retrieval and exports.
Agent write access permits new versions when the library is writable. Game
Maker can copy selected versions and build assets in a writable 3D draft with
its own grant, even if the model library is read-only.

## Use a model in Storymaker or Layerling

Enable Storymaker and the separate Storymaker switch in Forma Studio settings.
In a catalog project, select a storyboard scene and open **Library → Forma models**.
Select a model to copy the displayed version into the scene as a 3D prop. Its
project copy survives changes to the original and remains usable offline.
With the Storymaker agent enabled you can also ask it to build props for the
current project. Both actions require a writable project. They leave the
owner's library unchanged.

Enable Layerling and allow Desktop writes. Select a saved revision and use
**Open parts in Layerling** to edit the named parts individually. The 3MF
transfer carries their arrangement and base colours into a new window.
**Open in Layerling** opens the complete scene as one STL body. Both actions
use millimetres and fit oversized copies to the workplane. Layerling displays
the applied scale. Check size and placement before slicing or saving.

Ask Forma to colour parts by name or purpose, for example "Make the body
dark blue, the tyres black and the rims silver." Ask for a change on the
existing model to create a revised version with those colours.

## Turn a model

A generated model is sometimes oriented wrongly, for example a car lying on
its side. Open **Rotate** in the view toolbar and turn the model by 90° about
the X, Y or Z axis. Forma rebuilds the model and saves the result as a new
revision; the previous revision stays in the history and can be restored.

A turn pivots on the centre of the model's bounding box, so the model keeps
its place, parts, materials and groups. Turning needs the saved current
revision and write access. A model built from instances cannot be turned as a
whole; ask for a new orientation instead. Exports, Layerling, Game Maker and
Storymaker use the turned revision.

## Work with a model

1. Start a new model. Include dimensions, units, materials and the intended
   use in your request. You can stop a running request. A request keeps
   running when the window is closed, and Studio picks it up again when it is
   reopened in the same browser tab. A request may take up to three minutes,
   and two can run at once. The record of a finished request can be dropped
   after an hour, and at most 32 are kept. Saved models stay in the library.
2. Follow the **Live draft** as the agent builds and checks sections of the model.
   For a car, you may see the body first and the wheels and trim in later stages.
   You can rotate, pan and zoom while the draft changes. A failed stage leaves
   the last checked preview visible during repair. If WebGL is unavailable,
   Studio shows the matching rendered image. Models without tool calling can
   show an initial sketch for new requests when the first stage builds in time.
3. Describe a change in the same project. Successful edits create versions.
   An interrupted or invalid edit leaves the previous version available.
4. Find a model by name in the library, select a previous revision to inspect it
   and restore it to make it current again. Restore adds a revision. Deleting a
   model removes its history from the library.
5. Export the selected version to a browser download or save it through the
   Desktop file manager. Saving to the Desktop requires Desktop write access.

The library receives the completed revision. While viewing a live draft, the
export and Layerling actions become available once the revision is saved. Click
a library model to return to a saved version during a running request.

**Engine notes** below the preview list findings from the engine, such as
intersecting parts in a saved revision. Overlapping parts can be intended. For
print work, check them in the slicer. The notes are shown in English as the
engine reports them.

| File | When to use it |
| --- | --- |
| GLB | A self-contained 3D scene with materials, in metres with Y up |
| 3MF | A print exchange file with declared units |
| STL | A triangulated mesh for a slicer. Check the scale because STL has no unit field |
| PNG | A rendered preview to view or share |
| .forma | The editable Forma-Pipe source |

For print work, give dimensions in millimetres and confirm the size in the
slicer. For games, specify the scale in metres. Separate named parts can be
moved by game code. Forma generates static geometry.

## Use chat and Game Maker

With the corresponding agent permissions, the owner can ask AuraGo to create,
find, inspect, revise or export models directly in chat. The chat tool works
with the Virtual Desktop disabled. Keep the returned model ID and revision
when referring to an exact result. Ask the agent to inspect the preview for
visual feedback if the model or the configured vision route supports images.

In a [3D Game Maker project](game-maker-studio.md#custom-3d-models), select
specific Forma revisions before sending the game request. The agent can also
create its own models in the current draft. The game receives local GLBs and
manifests. The private library, prompt history and model source stay outside
the game export. A job accepts at most eight Forma revisions.

## Storage and troubleshooting

The versioned library lives in `forma.db` in the configured data directory.
Include it in backups. An edit based on an obsolete revision is rejected.
Reload the model and apply the change to the current version. If the model
finishes without a valid build, Studio checks a complete source reply or makes
one repair request using the latest build feedback. It saves only geometry
that passes validation. If the language model reaches a token limit, Forma
saves a current validated final build when available. Otherwise it can retry once
with less context. If the model provider fails, the budget blocks a later step,
or the time runs out after a successful final build, Forma saves that last
checked build. Stopping the request or withdrawing permission saves nothing.
For an overly complex model, reduce repeated details or use fewer curve
segments and retry.
The engine accepts up to 64 KiB of self-contained source, 64 parts and
250,000 triangles per build. A GLB, 3MF or STL artifact is limited to 16 MiB.
A prompt may be up to 8,000 bytes. API clients are also limited to an HTTP
request body of about 400 KiB.
Each isolated WebAssembly instance has a 12-second deadline, up to 128 MiB of
linear memory and no filesystem or network access.
Two instances can run at once. A busy engine can be retried after a running
model finishes. A configured language or vision provider may receive your
request, the current model source or a preview when asked for feedback.
