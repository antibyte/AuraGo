# Layerling on the Virtual Desktop

Layerling is an optional, locally shipped browser CAD editor. Enable it in
**Configuration → Virtual Desktop → Layerling**. No Docker container, Node
server, model provider or separately installed skill is needed at runtime.
Node 24.21.0 is used only when rebuilding the pinned vendor assets.

The Desktop frame follows AuraGo's language and theme. The CAD editor uses
German for a German Desktop and English for all other Desktop languages.
Open it from the Creative category. New windows start maximized, are loaded
on demand and participate in Desktop session restoration.
Use **Fullscreen** in the toolbar to hide browser chrome and the Desktop frame.
File dialogs remain available. Use **Exit fullscreen** or **Esc** to return.

## Files

In Forma Studio, select a saved revision. **Open parts in Layerling** transfers
the revision as 3MF and imports separate named bodies with their base colours
and arrangement. **Open in Layerling** transfers the revision as STL and imports
one body, which lets you undo its resize in the editor.
Both open a new project in millimetres and fit oversized models to the
workplane. The parts import allows for the editor's placement offset: Layerling
places the imported assembly 10 mm off center on each axis, so the parts import
reserves that margin with `max_width = workWidth - 20` and
`max_depth = workDepth - 20`.
Layerling displays the applied percentage. Review the print setup and save
when ready.

Save projects as `.lyl`; this is the unchanged Layerling project format.
The suggested folder is `Documents/Layerling`, created on the first save.
STL, OBJ, 3MF, STEP/STP and SVG can be opened with Layerling from the file
manager. Their existing default applications are preserved. Export STL, OBJ,
3MF, STEP or PNG to a Desktop folder. **Browser download** is a separate action.

Saving checks the version read when the project was opened. If another window
changed the file, choose Replace, Save a copy or Cancel. Saving is atomic;
Desktop size/path/readonly restrictions and Notes protection still apply.
Unsaved edits keep a browser-local recovery draft. Closing waits for saving or
asks whether to retain a recoverable draft. A stale recovery is saved to a new
file. Use Recover to choose drafts from closed windows; each window keeps its
own draft. Keep the browser's site data if you need an unsaved recovery draft.
CAD archives are checked before reaching the editor: at most 10,000 entries
and 256 MiB expanded data, including actual decompression/CRC checks. The
Desktop file-size limit (50 MiB by default) also applies. Archive paths and
symlinks are rejected. Read-only access cannot modify or save the model.

## Agent access

The default is **Off**, independently of the integration's activation switch.
**Read** permits inspection and previews. **Read and write** also permits model
edits and Desktop file writes. Desktop agent access and readonly remain upper
bounds. Window AI chat supplies the exact connected editor ID. General Desktop
chat can list eligible editors; it must choose explicitly when ambiguous.

The agent tool is named `layerling` and works on one open editor at a time, so
every call needs the exact `editor_id`. Start with `list_editors` to find the
eligible editors, then use `describe` to read an operation's pinned parameter
schema before calling it with its JSON arguments. The operation names are listed
in `scripts/layerling/operations.json`.

In the editor's AI chat, ask for a colour change by part name or selection.
With write access, the agent can inspect the loaded bodies and set each
body's colour with `update_object`.

Connections and commands belong to the authenticated Desktop session and a
single editor document. Navigation/closing revokes its channel. Disconnection,
timeout or permission revocation can leave a command's outcome uncertain, so
the agent never automatically repeats it. Reopen, inspect and reconcile first.
Previews and large scene results remain outside the model context. Their
artifact links expire after five minutes and require the owning session.

Version 1 requires an open browser editor. It does not provide headless CAD,
collaborative simultaneous editing or direct printer control.

## Packaging and licensing

Upstream is Layerling **1.214.0**, commit
`5a57d95586713fd0e17c9b8b2cc8525453d95a8d` (tag `v1.214.0`), licensed **AGPL-3.0-only**.
The editor toolbar offers **Source code** and **AGPL-3.0** controls. They provide
the corresponding source archive including the integration changes, dependency
lockfile, license and build guide. Both stay reachable when Layerling is
disabled, because the server still serves `source.zip` and `LICENSE.txt` in that
state. The server combines the two verified ZIP parts while streaming the file,
including range requests. The offline Grade 2 braille translator uses liblouis
3.40.0 and nine UEB tables. Its license and rebuild instructions are in
`ui/js/vendor/layerling/liblouis/`.
Build details and upstream archive checksum: `scripts/layerling/README.md`.
Browser assets live under `ui/js/vendor/layerling` and are included in AuraGo's
verified external web resource set. Asset packaging and deployment follow
`documentation/web-assets.md`; a plain backend build is recovery-only.

The fixed editor route is `/api/desktop/layerling/ui/`. All fonts, workers,
WASM and guide files are local. AuraGo disables Layerling's service worker and
HTTP MCP registration and uses the existing document-bound MessageChannel.
