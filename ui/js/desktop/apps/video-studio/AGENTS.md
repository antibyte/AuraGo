# Video Studio

## Purpose

Edit multitrack videos with transitions, titles, stickers and optional AI clips.

## Ownership

- Files in `ui/js/desktop/apps/`: `video-studio*.js`. Styles in `ui/css/`: `desktop-app-video-studio*.css`.
- Related guides: `internal/videostudio/AGENTS.md`.

## Local Contracts

- Distinguish confirmed generation failures (including provider HTTP status when known) from terminal `external_status_unknown` tasks in both the task button and list.
- The AI tab and clip dialog share a localized warning above the prompt about possible extra charges. Show each unresolved generation's ID, last AuraGo read time and GET-only refresh, including after local Stop tracking hides the task. This refresh reads AuraGo's saved record without contacting the provider or starting a generation.
- Update both warnings in place. Preserve each draft and return focus within the same form after a row disappears. When removing a focused task-list row, prefer a visible remaining action or the list opener. Background updates must preserve dialog focus.
- Different job reads may overlap. Only the newest request for each job may update its state or timestamp, including when a full task-list request races an individual refresh. Verify parallel checks, local Stop tracking, both focus paths, correct warning removal and absence of generation POSTs in `TestDesktopVideoStudioBrowser`.
- Go-to-timecode validation keeps the modal and typed value open on invalid input, marks the field invalid, and shows its correction hint inline. A valid timecode seeks and closes the modal. Verify with `TestDesktopVideoStudioBrowser`.
- Video Studio is a lazy app. Load the styles `desktop-app-video-studio.css` (roles, header, frame, dialogs), then its
  `-controls`, `-library`, `-stage`, `-inspector`, `-timeline`, `-colour`, `-export`, `-plan`, `-start` and `-phone`
  sheets and `desktop-stickers.css`, then `shared/sticker-catalog.js`, `shared/sticker-library.js` and 60
  `video-studio-*` scripts (62 in all) in this order:
  - models, painters, timeline: `-icons`, `-time`, `-effects` (registry mirror, shared math), `-picture`, `-anim`,
    `-scope-math`, `-media`, `-gl` (WebGL2 helper), `-shaders`, `-compositor` (GL painter), `-painter2d`, `-preview`,
    `-timeline` (gestures), `-ruler`, `-edit`, `-keyframe-edit`, `-navigation`, `-source-edit`, `-folders`, `-inspector`,
    `-colorwheel`;
  - shell and controls: `-core` (requests, model, history, saving, conflicts, drafts, hooks), `-workspace` (workspaces,
    view state, panels, splitters, popovers, `inert`), `-tips`, `-rows` (value rows), `-fields` (inspector fields);
  - regions and commands: `-library`, `-effects-library`, `-artwork` (titles, stickers), `-jobs` (jobs, refresh, dialog
    frame, export queue, AI and voiceover dialogs), `-export`, `-stage` (viewer, transform box, crop), `-mask`,
    `-editing` (selection, clipboard, tools, edit keys), `-keyframes`, `-inspector-effects`, `-source`, `-tracks`,
    `-markers`, `-transport`, `-jog`, `-rangerender`, `-scopes`, `-grade` (colour deck, scope panel), `-colour` (looks,
    filmstrip, split picture), `-clip-canvas` (`P.TL`, the drawing side of the timeline), `-clip-handles` (fades, volume
    line), `-meter`, `-derive` (reverse, freeze frame and export frame as server jobs; the edit is applied by the
    `onSucceeded` hook of `createJob`/`pollJob`; always directly before `-projects`), `-projects` (settings, versions,
    copies), `-mediabin`, `-menus`, `-start`, `-palette` (command search), `-phone`, `-plan-board`, `-plan`, `-layout`
    (skeleton), `-header` (title bar, lookups, widths, places of the popovers), and `video-studio.js` last.

  The same order stands in `module-loader.js`, both browser fixtures and `TestVideoStudioNavigationLoadOrder`; lists only
  get insertions. The parts share `window.VideoStudioParts` (`P`): each registers its functions with
  `Object.assign(P, …)` and calls the others through call-time wrappers, so every file stays below the 1100-line budget;
  the shell exposes `VideoStudioApp.render(host, id, ctx)` and `dispose(id)`. The preview owns its media elements and
  shared frame clock and creates only `<video>`/`<audio>`/`Image` (the node test asserts it); dispose stops local
  playback, timers, uploads (XHR), thumbnail extraction and requests but does not cancel server-owned jobs.
- Shell contract:
  - Regions register themselves: `P.regions.<name> = { ws, markup(s, label), mount(s), render(s) }`, every member
    optional. `-layout.js` provides the hosts `[data-region]`; `data-ws` lists the workspaces that show an element.
  - Handler lists `P.onClick`, `onInput`, `onChange`, `onKeyFirst` and `onKey`: an entry returns `true` when it handled
    the event and stops the rest. Hooks: `onFrame(s, frame, playing)`, `onPlay(s, playing)`, `onPaint(s)`,
    `onWorkspace(s, next, previous)`, `onSelection(s)`, `onLayout(s)`, `onJobs(s)`, `onScopeFrame(s, frame)`,
    `onProject(s)`, `onDispose(s)`. Register with `(P.onX = P.onX || []).push(fn)`; the lists are global, `s` is per window.
  - Workspaces `start`, `plan`, `edit`, `colour`, `export` (`s.workspace`, `data-mode` on `.vs-app`). Change them only
    through `P.setWorkspace(s, name)`, which returns `false` when refused (a running drag or field gesture, no project,
    plan not offered, export disabled). It closes floating layers and ends crop mode, the source monitor and (except
    towards `colour`) mask mode; project, playhead and loaded media stay.
  - Per-viewer choices live in `s.view` (`P.readView`, `P.saveView`; localStorage `aurago.videoStudio.view`, each damaged
    field falls back alone) and never in the project.
  - `P.whenFree(s, region, fn)` delays a rebuild while the pointer is pressed inside that region.
  - Value gestures run through `P.gesture(s)`: `live(fn)` changes the project, `commit()` makes one undo step and saves,
    `cancel()` restores; nothing saves in between. `P.rows` turns sliders and number fields into values that are dragged,
    typed, stepped with arrows and reset with double-click or Delete; the native control keeps the value.
  - `P.commands` feeds the command search (Ctrl/Cmd+K, `P.palette`): `{ id, label: [key, English], ws, keys, enabled(s),
    run(s) }`; `enabled` returns `true`, `false` or a reason `[key, English]`. A later entry with the same id wins.
  - Styles: chrome colours come from `--vd-mat-*` through the `--vs-*` roles in `desktop-app-video-studio.css`, without
    `[data-theme]` selectors; picture areas stay neutral dark. The frame uses `overflow: clip`, never `hidden`, and every
    container query names its container.
  - Checks: `go test ./ui -run 'TestVideoStudio(ShellContractInNode|FrameNeverScrolls|ControlValues|TooltipKeys|MenuIndexes|CommandSearch|ClipHandles)' -count=1`.
- Editing (phase 1a): `VideoStudioEdit` (`video-studio-edit.js`, DOM-free) changes a project in place and
  returns `true` or a reason (`locked`, `media`, `bounds`, `nothing`, `limit`, `kind`, `transition`); the app
  runs operations through `applyEdit` (one `mutate` undo step; a reason shows an info toast). Overwrite is the
  default drop and move, Ctrl inserts; locked tracks never change; ripple delete closes only time that is empty
  on every affected track. The multi-selection is `selectionSet` + `selectionPrimary` and counts only while the
  primary equals `selectedClipId` (code that sets `selectedClipId` directly collapses it); `mutate` restores
  both. Tools V/T/B: the trim tool rolls at a cut (Shift: ripple), ripples a free edge and slips the body
  (Alt: slides); the blade cuts one track (Shift: all unlocked). Context menus use `openMenu` in
  `video-studio-menus.js` (`role="menu"`, arrows, Home/End, Escape returns focus). Node checks:
  `go test ./ui -run TestVideoStudioEdit`.
- Clips and derived media (phase 1b): link groups are the clips with one `link` id (`linkGroup`, `withLinks`,
  `linkedEdges`; edges on the same frame belong together, Alt unlinks). Speed changes go through `setSpeed` only;
  stills keep speed 1. Every split (blade, overwrite, insert) follows the blade rule: right parts split off one group
  at one frame share a new link id, a lone right part is unlinked, so no split grows a group; `finish` (reason `link`)
  and `validTimeline` refuse a group above `MAX_LINK_CLIPS` (16, Go's `MaxLinkClips`). A linked blade or split cuts a
  group whole or not at all (`transition`). Paste remaps link ids and clears `audio_detached` on a video copy pasted
  without its audio clip; `canReattach`/`reattachAudio` also give an orphaned detached clip (no audio clip of its
  asset in its group or overlapping it) its sound back. Disabled clips are never drawn, played or mixed, and a
  transition applies only when the clip after it is enabled. Derived jobs (`video-studio-derive.js`) call
  `createJob(…, onSucceeded)`: the hook waits in `s.jobHooks` (by job id, epoch-checked) until a `refreshProject` that
  applied the server project (it returns `true`; a timeline drag defers it to `onDragEnd` via `pendingRefresh`) and the
  new asset is in `s.project`; it re-finds its clips by id and never assumes they did not move. Reverse requests the
  union of the source ranges of the clip's same-asset group members (`E.reverseRange`, limit 300 s; also
  `clipCapabilities.reversible`; `P.reverseFits` also checks `E.reverseRamped`, so Reverse is disabled for ramped clips
  and their same-asset partners). `reverseClips` keeps the reversed clip (the anchor) in place and mirrors the other
  same-asset members around it (`start' = anchor.start + anchor.end − end`, offset mirrored within the union), so linked
  picture and sound stay in sync; a moved member that would overlap a clip, touch a transition or leave the project
  refuses with reason `room` (`reverseNoRoom`), before the job and when applying; freeze remembers the asset and
  source frame (`E.sourceFrameAt`) and refuses when the clip shows another frame at the cut. Still jobs (freeze and
  export frame) send the clip position (`stillPayload`: `offset`, `clip_frame`, `speed`) with that `frame`, so the
  server samples at the clip's speed like the renderer. Reverse sends `name: E.reversedName(display name, localized
  videoStudio.reversedSuffix)`, which toggles the suffix so a reversed copy reversed again gets its plain name back.
  Both edits are tried on a copy before the job starts. The inspector's label swatches share `data-action="clip-label"`
  and differ by `data-value`, which `focusKey` remembers so a re-render keeps focus on the clicked swatch.
  Node checks: `go test ./ui -run 'TestVideoStudioClipModelChecks|TestVideoStudioEditLinks'`.
- Navigation and tracks (phase 1c): `video-studio-navigation.js` is DOM-free (`VideoStudioNavigation`: the JKL
  shuttle controller, edit points, marker steps, loop ranges, overview geometry, track order). Transport keys live in
  one table, `navCommand` in `video-studio-transport.js`; edit keys stay in `editCommand` (`-editing.js`). Every project
  change goes through `mutate` (one undo step); targets, heights, the loop and solo are view state (targets and heights
  per viewer and project in localStorage, solo session only). The preview takes signed rates (`setRate`), a loop range
  (`setLoop`) and audio solo (`setSolo`); `pause()` resets the rate to 1x. Markers (`markers`, in/out) are validated by
  `validateMarkers` in Go and `validMarkers` in JS; markers never render. Array order is paint order: `arraySideFor`
  is the one place that maps "above/below" to array positions for visual and audio tracks. The timeline keeps
  elements only for clips near the visible window (`-clip-canvas.js`); the rubber band selects by time and track, drawn or
  not. A frame-rate change keeps markers and in/out (`rescaleProject`), is refused when a clip would pass 60 minutes
  (`rescaleFits`), and the playhead keeps its time through it and through undo and redo (`frameAtRate`). Node checks:
  `go test ./ui -run 'TestVideoStudio(Navigation|Ruler|Marker|Track|Rate)'`.
- Source monitor (phase 1d): `VideoStudioSourceEdit` (`video-studio-source-edit.js`, DOM-free) plans the 3-point
  placement (`plan`) and the clips it places (`placements`: linked pair, picture-only or sound-only); the source
  part (`video-studio-source.js`) mounts the item as a second `VideoStudioPreview` instance over a one-clip project,
  so playback elements come from preview.js (`stopAtEnd` keeps an item from wrapping). Source edits run through
  `applyEdit`. In source mode `handleKeys` routes every key to `P.handleSourceKeys` and stops; Escape returns to the
  timeline. The position slider `[data-source-scrub]` is exempt from the text-field guard for every key but its own
  (arrows, Home, End, Page Up/Down), and a mouse scrub hands focus back to `.vs-app` (pointerup/change); an action that
  disables its own button (Clear in and out) does the same through `keepKeyFocus`, since keys are ignored on `<body>`.
  Marks are per item and viewer in `aurago.videoStudio.sourceMarks.<projectId>` (seconds, at most 200 entries). The
  picture and sound handles set `application/x-video-studio-part`; the timeline drop passes it as the fifth argument of `onDropAsset`, and
  `addAssetToTrack` hands such a drop to `P.dropSourcePart`, which places only on the lane dropped on. The handles are
  buttons too: a click, Enter or Space (`activatePart`) runs `sourceEdit(s, 'overwrite', part)` at the 3-point position on
  the matching target track, Ctrl/Cmd (click or Enter) inserts; a drag never counts as that click. The ResizeObserver
  (`wireResize` in `video-studio-workspace.js`) watches `.vs-app` as well as the preview stage, because the stage is hidden
  in source mode and the narrow drawer's "widening closes it" logic depends on the app width. Node checks:
  `go test ./ui -run TestVideoStudioSource`.
- Media and projects (phase 1e): `VideoStudioFolders` (`video-studio-folders.js`, DOM-free) holds the folder rules
  (`normalizeFolder`, 1 to 4 segments of 1 to 64 runes, no control characters or `.`/`..`), the tree, usage counts, the
  list sort and the folder and name edits; edits return `true` or a reason. The bin (`video-studio-library.js`:
  breadcrumb, grid, list, folder rows, batch bar) and its actions (`video-studio-mediabin.js`: dialogs, item, folder,
  import, filter and sort menus, removal, drops, library metadata) run their edits through `folderEdit` (one `mutate` undo
  step). Names and folders are project-owned: `keepOwnedAssetFields` keeps the local values in `adoptServerMedia` and
  `refreshProject`. While a removal deletes files, `s.mediaRemoving` (a counter) makes `mutate` and `undo` refuse and
  disables undo/redo; afterwards `P.forgetMedia` strips the deleted media and its clips from the project and its history.
  The list view is an ARIA table: `[data-assets]` gets `role="table"` named after the open folder, the header row holds
  `role="columnheader"` cells with the sort buttons (`aria-sort` only on the sorted column), and item, folder and upload rows are
  `role="row"` with `role="cell"` children (the thumbnail is `aria-hidden`); the grid has no table roles. The project
  gallery is the start page (`video-studio-start.js`, `[data-start-page]`), versions live in `video-studio-projects.js`; a
  restore needs `If-Match` and a clean editor. Node checks: `go test ./ui -run TestVideoStudioFolderModel`.
- Export workspace (`video-studio-export.js`): `P.openExport(s)` shows it, `P.startExport(s, choice)` starts the job. It
  offers the in/out range when both points are set (`P.inOut(s)` clamped to the enabled length, as Go's
  `EnabledDuration`) and sends `range {start, end}`. Choosing a size only previews it; the project changes at the start,
  as one `mutate` undo step, followed by `flushArtwork` and `P.saveUntilClean`. The request carries `quality`
  (`draft`, `standard`, `high`, `master`) or `audio_only`, `audio_bitrate` (`128k`..`320k`) and `normalize_audio`
  (-14 LUFS). `exportName(s, job)` uses the name chosen in this browser, else the project name with ` (in-out)` for a
  range; the extension is `.mp4`, or `.m4a` for sound only, which the server serves as `audio/mp4`. Checks:
  `go test ./ui -run TestVideoStudioExportSendsTheSameRequests` and
  `go test ./internal/server -run 'TestVideoStudio(ExportFileServesVideoAndSound|FrameExportAndRenderAudioOnly)'`.
- Colour workspace (`video-studio-colour.js`, `video-studio-grade.js`): the graded clip is the selected picture clip at
  the playhead, else the topmost one there. Its first `color` effect holds the grade and its first `lut` effect the look;
  a missing one is added by the first change (`ensureEntry`). The inspector's Colour tab (`colourSections`) edits the same
  two effects. One movement is one undo step. `window.VideoStudioColour` and `window.VideoStudioGrade` hold the rules.
  - `P.previewProject(s)` returns a shallow copy for before/after pictures and unsaved export sizes; a preview never
    writes to the project. `s.compare` is `''`, `'before'` or `'split'` (`[data-action="split-view"]`,
    `canvas[data-compare]`, slider `[data-split-line]`).
  - `P.paintLookTiles(s, host)` draws the look tiles for the looks panel and the inspector's Colour tab.
    `P.studioPicture(s, picture, effects, again)` returns one shared canvas to copy at once, or `null` without WebGL2 or
    while a table loads (`again` runs later).
  - Checks: `go test ./ui -run TestVideoStudioGrade -count=1`.
- Preview engine, proxies and range check (phase 2a): `video-studio-preview.js` keeps the clock, media sync and audio
  and paints through a painter (`kind`, `canvas`, `frame(scene)`, `read(rect)`, `readScaled(width, height)` (2f),
  `release(clipId)`, `pending()` (2c), `dispose()`): `VideoStudioCompositor` (WebGL2; `video-studio-compositor.js` with `VideoStudioGL` and `VideoStudioShaders`, named
  stages `sourceTexture`, `clipPasses`, `placeClip`, `compositeClip`, `drawTransition`, `present`) or
  `VideoStudioPainter2D`. `describeFrame` builds the scene (visual tracks in paint order, items with
  `VideoStudioEffects.clipState`, one transition pair per layer). The painter is chosen only by `options.painter`
  (default `'2d'`; the stage passes `P.previewEngine(s)`, i.e. `'auto'` unless the hidden setting
  `aurago.videoStudio.previewEngine` is `2d`; the source monitor passes `'2d'`), never by probing `getContext`. Every
  fallback (no WebGL2, failed `create`, three `webglcontextlost` within 60 s, `fallback(reason)`) swaps in
  `canvas.cloneNode(false)`: never cache the canvas, re-query `[data-preview]`, hang overlays on `.vs-preview-mat`. The
  persistent notice `[data-preview-notice]` (`P.syncPreviewNotice`) shows `previewFallback` while the 2D painter
  draws, or `previewTransitionFallback` while the GL painter draws and `preview.failedPrograms()` lists a transition
  program (that transition then renders as a hard cut at p ≥ 0.5); otherwise, and with no project open, it is hidden.
  Smokes read pixels through `capture(rect)`, `settle(ms)`, `painterKind()` and
  `VideoStudioApp.capturePreview(id, rect)`, never `getContext('2d')`. Hold-last-frame is GL-only; the 2D painter keeps
  the earlier geometry. Paused seeks stay at frame starts; the preview adds no frame-centre seeking. `VideoStudioEffects` (DOM-free) mirrors the Go registry (`BUILTIN`, parity-tested), adopts
  `status.registry`/`unavailable`, feeds the inspector's transition buttons and `validTimeline`, and holds
  `fadeBlackWeights`, the measured fade-through-black curve (not linear; the GL shader takes it as `u_weights`).
  An image is ready (`Item.ready`) only when `naturalWidth && naturalHeight && complete !== false`, and
  `VideoStudioGL` refuses an incomplete image: a half-loaded PNG would upload as black and never refresh
  (`TestDesktopVideoStudioSlowImageBrowser`).
  Proxies (`video-studio-jobs.js`): `P.queueProxy`/`P.pumpProxies` keep at most one queued or running `preview` job
  per project; `P.previewMediaURL` plays the proxy for Auto/Half/Quarter once ready and originals for Full or after a
  failure; the media cache key includes the URL; `visibleJobs` hides `preview` and `range_render`, and `loadJobs` does
  not refresh the project for them; library cards carry `[data-proxy-state]` (in the list view the badge sits after
  the file name in the ellipsized name cell, so a very long name can clip it: known minor issue).
  Range check (`video-studio-rangerender.js`): `P.rangeRenderRange(s)` (both in/out points clamped to `P.enabledEnd`,
  the helper the export form shares; else 5 s around the playhead; more than 60 s is `{error: 'too_long'}`, notice
  `rangeTooLong`, never clamped); `P.startRangeRender(s, range?)` saves with `P.saveUntilClean`, posts
  `{kind: 'range_render', range}` with `If-Match` and polls without toasts; the overlay `[data-range-overlay]`
  (`data-range-state`, `data-range-view` = `rendered`, `split` or `live`) sits in `.vs-preview-mat` with
  `<video data-range-video>` (same-origin URL only), the wipe slider `[data-range-wipe]` and the actions `range-view`
  (`data-view`), `range-retry`, `range-close`. The rendered video follows the timeline and only one of the two sounds
  plays. An edit that changes `P.rangePrint` marks the result out of date and offers `range-retry`. Leaving Rendered seeks
  to `start + round(video.currentTime · fps)`; entering it puts the video at the playhead. Escape
  (`P.handleRangeKeys`, after dialogs, popovers and the narrow drawer) and Close cancel a running render; dispose and
  project switches close it with `keepJob`, so server jobs outlive the editor. Range results come back with
  alphabetically ordered JSON keys, so tests compare fields, not strings. Node checks:
  `go test ./ui -run 'TestVideoStudio(Effects|Canonical|Preview|Navigation|Proxy|RangeRender)|TestDesktopVideoStudioPreviewMediaLifecycle' -count=1`;
  browser: `AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run TestDesktopVideoStudio -count=1 -timeout 30m` (GL tests,
  the fallback test and the goldens use `newWebGLSmokeBrowser`; missing WebGL2 there fails) and
  `AURAGO_RUN_BROWSER_SMOKE=1 go test ./internal/server -run VideoStudioBrowser -count=1 -timeout 20m`. Both default
  smoke launchers on the development machine expose WebGL2, so a smoke that is not about the painter reads
  `painterKind()` instead of assuming one; the UI fixture also runs a forced-2D pass through the hidden setting. Never
  call `restoreContext()` in the same microtask as `webglcontextlost` (Chrome ignores it): wait a task first, and give
  every event wait a timeout.
- Keyframes and speed ramps (phase 2b), DOM-free part: `VideoStudioKeyframeEdit` (`video-studio-keyframe-edit.js`,
  directly after `-edit.js`) holds every keyframe and ramp operation, each returning `true` or a `VideoStudioEdit.REASON`:
  `keyFrame`, `atPlayhead`, `setAnimated`, `toggleKeyframe`, `setValues`, `neighbor`, `moveKeys`, `removeKeys`,
  `setEasing`, `copyKeys`, `pasteKeys`, `rampPreset`, `setRamp`, `applyRampPreset`, `addRampPoint`, `moveRampPoint`
  and `removeRampPoint`. The app runs them through `applyEdit`.
  - The shared math is in `VideoStudioEffects` (`ease`, `sample`, `sourceAt`/`timelineAt`, `rampPieces`, `clipSource`,
    `sourceExtent`, `speedAt`, `headShift`, `meanSpeed`, …; parity topics `easing`, `keyframes`, `ramp`).
  - Keyframe `f` is a source frame (the content anchor), so keys are never remapped on trims, split, slip, slide or
    speed changes. Head edits go through `headShift`.
  - `slip` and reverse refuse ramped clips with reason `ramp` (notice `editRamp`), and `setSpeed` replaces a ramp. On a
    ramped clip `setSpeed` keeps `round(sourceExtent / speed) + 1` frames; `'none'` is `setSpeed(1)`, which also resets
    a constant speed.
  - Presets start from `speedOf(clip)` (1 once ramped). By default they keep the source range: the duration whose
    ramped extent is closest, found by bisection. They then ripple the track like `setSpeed`; `keepDuration` keeps the
    length.
- Keyframes and speed ramps (phase 2b), UI part: `video-studio-keyframes.js` (DOM, directly after `-editing.js`) holds
  the inspector controls, the shortcuts and the strip.
  - Inspector controls: `[data-kf-path][data-kf-action="stopwatch|key|prev|next"]` (`P.keyframeView`,
    `P.handleKeyframeClick`, `P.syncKeyframeControls`; auto-key through `setValues`). A live drag whose auto-key is
    refused restores the clip in place (`liveValues` in `-fields.js`).
  - Shortcuts: `P.keyframeCommand`, `P.isKeyframeShortcut` and `P.handleKeyframeKeys` (Alt+K, Alt+↑/↓, matched by
    `event.code`). `handleKeyframeKeys` runs after the text-field guard, so the keys also work while a button has focus;
    inside number inputs Alt+↑ still steps the field natively.
  - Strip rendering: the rows show on demand (`s.view.keyRows`, `P.toggleKeyRows(s, clipId)`: diamond in the clip's head,
    clip menu, command search). `timelineOptions.stripAfter` then calls `P.keyframeStrip`, which draws
    `[data-kf-strip=<clipId>]` after the selected visual clip's track row while `P.hasKeyRows(s, clipId)` holds: the clip
    has keyframes or a ramp, or `s.kfBoard` holds copied keys. The rows are
    `.vs-kf-row[data-kf-row="summary|<path>|speed"]` and carry no `data-track-row` and no `.vs-track-lane`, so every
    timeline gesture (drag, band, drop, blade, context menu) passes them by. A key at the very first lane pixel is half
    hidden under the sticky row head (known cosmetic issue).
  - Strip geometry comes from `VideoStudioKeyframes.stripModel(project, clip, pps, view)`, which places keys at
    `timelineAt` and flags keys outside the clip.
  - Strip input: `P.wireKeyframeStrip` (listeners on the timeline root with `s.abort.signal`) handles the diamonds
    `button[data-kf-key][data-kf-path][data-kf-f]`; a summary diamond has `data-kf-path="summary"`. The selection is
    `s.kfStrip`. Drags move in timeline frames with playhead snap, and arrows move keys. Del/Backspace stop the event,
    so the clip stays. The menu goes through `openMenu`, with `menuitemradio` easings. The handler also covers the
    chevron `[data-kf-action="expand"]` and the ramp points `button[data-ramp-point]` (log-scale y, clamped to the
    clip; drags keep the last valid state). The strip restores focus after its own re-renders, because the timeline's
    `focusSelector` does not know the diamonds.
  - Speed ramp section (Motion tab): `[data-ramp-preset]`, `[data-ramp-keep]`, `[data-action="ramp-edit"]`
    (`P.applyRampPreset`; it opens the key rows), and the notice `[data-ramp-notice]` (`rampMuted`, also in Sound). While
    ramped, the speed field is empty with the placeholder `speedRampActive`. The clip badge is `.vs-clip-ramp`, and the
    timeline filmstrip samples `clipSource` (both `video-studio-clip-canvas.js`).
  - Preview: `clipState` evaluates keyframes for both painters, media sync uses `sourceAt`/`speedAt`, and linked audio of
    ramped video-track clips is muted (`rules.audioAllowed`).
  - Node checks: `go test ./ui -run 'TestVideoStudio(Keyframe|Ramp|Effects|Canonical|ValidTimeline|Preview|Navigation)' -count=1`.
    Browser: `AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run TestDesktopVideoStudioKeyframesBrowser -count=1 -timeout 20m`.
- Colour and picture (phase 2c), DOM-free part: `VideoStudioPicture` (`video-studio-picture.js`, directly after
  `-effects.js`) holds the math of Go `picture_math.go` and `lut.go`: `whiteBalance`, `wheel`, `colorCoefficients`,
  `applyColor`, `saturationMatrix`, `cropRect`, `mirroredCrop`, `vignetteAngle`, `blurSigma`, `parseCube`, `sampleLUT`,
  `unitDomain`, `decodedSize`, `CAS_P0`/`CAS_P1` (= Go `casPeakP0`/`casPeakP1`), `capSize` and `passUniforms` (parity
  topics `color`, `wheels`, `picture`, `lut`).
  - `VideoStudioEffects` mirrors the 2c registry rows and Go's `validateCrop`/`validateEffects` (`validPicture`, called by
    `validTimeline`). `clipState` evaluates crop, flips and the `on` entries (`effects: [{index, id, values}]`).
  - `VideoStudioKeyframeEdit` adds the stack operations `addEffect`, `removeEffect`, `moveEffect`, `setEffectOn`,
    `resetEffect`, `setEffectParams`, `setCrop` and `setFlip`; every keyframe operation accepts `crop.*` and
    `effects.<i>.<param>`. Paste attributes has the groups `basePicture` (crop, flips; 2d adds blend and mask) and `effects`.
- Colour and picture (phase 2c), UI part:
  - Effects section (Picture tab; `video-studio-inspector-effects.js`, directly after `-keyframes.js`;
    `VideoStudioInspectorEffects`, `P.wireEffectStack`, `P.handleEffectStackKeys`, `P.effectCommand`, `P.addEffect`,
    `P.uploadLUT`): "Add effect" by category through `openMenu`, entries with collapse, on/off (`role="switch"`), remove,
    drag reorder and a menu (reset, move, LUT upload). Alt+↑/↓ on a focused entry header moves the entry and stops the
    event (`P.handleEffectStackKeys` runs before `P.handleKeyframeKeys`; elsewhere Alt+↑/↓ still jumps keyframes); Delete
    there removes the effect, never the clip. Unavailable effects are badged `No export`, and the inspector shows
    `effectsCropAnimatedHint` while the crop has keyframes. The section shows for every visual clip, titles included; the
    crop section, the flips, crop mode and the Colour tab skip titles (`clip.text`).
  - Effect key selection: selected `effects.<i>.<param>` diamonds in the keyframe strip are dropped by
    `P.dropEffectKeySelection(s)` (`video-studio-core.js`) when an edit moves, removes or replaces stack entries
    (`P.mutate`), and always on undo and redo (`P.undo`), since the stack indexes in those ids no longer match.
  - Colour wheels (`video-studio-colorwheel.js`, directly after `-inspector.js`; `VideoStudioColorWheel`): SVG,
    `role="slider"` with value text, arrows 0.01 (Shift 0.1), double-click and Delete (or Backspace) reset.
  - Crop handles (`video-studio-stage.js`): `P.setCropMode`, `P.updateCropBox` (called by `updateTransform`),
    `P.wireCropBox` and `P.handleCropKeys` (in `handleKeys` after `P.handleRangeKeys`). The overlay `[data-crop-box]`
    holds `[data-crop-source]`, `[data-crop-rect]` and eight `[data-crop-handle]` buttons; the inspector toggle is
    `[data-action="crop-mode"]`. A drag commits once through `setCrop` with the changed values only, and each arrow key
    is one edit. Shift on a corner keeps the shape, Ctrl moves the opposite edge too. The math (`P.cropGeometry`,
    `P.cropDrag`, `P.cropDragDelta`) is Node-tested. The source size comes from `VideoStudioPicture.decodedSize` with the
    size the preview's `mediaSize(clipId)` reports, so the overlay of a rotated phone video shows its upright aspect.
  - Typed crop and box values next to an animated side: when one side of a crop pair (l/r, t/b) or a box pair
    (x/width, y/height) is animated, a typed value on either side is clamped to the room its animated partner leaves at
    the playhead (`fitAnimatedPair` in `video-studio-keyframe-edit.js`). The static field of an animated path is never
    written. A typed key next to a static partner stays as typed, because keys are checked per parameter only.
  - Effects library (`video-studio-effects-library.js`, directly after `-library.js`; `VideoStudioEffectsLibrary`,
    `P.renderEffectsLibrary`, `P.wireEffectsLibrary`): tab `effects` with `[data-effects-library]`, items
    `[data-effect-item]` (`<effect id>` or `look:<id>`), drag MIME `application/x-aurago-vs-effect` with a delegated drop
    on `[data-timeline]` (wired after `T().attach`), and a click, Enter or Space that adds to the selected clip; a
    double-click adds once. Unavailable items are `aria-disabled` and greyed out.
  - LUT media: `.cube` imports by extension, the LUT filter entry shows only while LUTs exist, a LUT card dropped on a clip
    adds a lut effect (`P.dropLUTAsset`), effects that use a LUT count in `usageCounts`, and removing a LUT removes those
    effects in the same undo step (`removeLUTRefs` in `removeMediaFrom`; confirm copy `removeLUTUsedCopy`). `stripAssets`
    and `clipsUse` treat lut effect refs like clips. `dropRemovedMedia` (media removed in another window) treats a LUT
    that an effect still uses as a conflict instead of removing those effects.
  - Preview: the GL compositor runs `clipPasses` (crop/flip pass, effect passes, LUT textures through `loadLUT`);
    `pending()` counts LUT loads and keeps `settle` (through `painterIdle`) waiting; a failed effect program raises
    `previewEffectFallback`. The 2D painter crops and flips only.
  - Node checks: `go test ./ui -run 'TestVideoStudio(EffectStack|ColorWheel|EffectsLibrary|Effects|Picture|Canonical|KeyframeStrip|CropHandle|Painter2D|RemoveLUT)' -count=1`.
    Browser: `AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run 'TestDesktopVideoStudioEffects(GL)?Browser' -count=1 -timeout 30m`.
- Compositing (phase 2d), DOM-free part:
  - `VideoStudioEffects` mirrors the 2d registry rows (`blend`, `mask.*`, the 14 blend modes, `chroma_key`) and Go's
    `validateBlend`/`validateMask` (`validPicture`). It adds `blendModes()`, `blendAvailable(id)`, `maskAnimated(clip)`
    and `MASK_PATHS`.
  - `clipState` gives `blend` (`'normal'` when absent) and `mask` (`null` or the eight values at the frame).
    `animatablePaths` lists `mask.*` only while the clip has a mask.
  - `VideoStudioPicture` holds the real-valued compositing forms of Go `compositing_math.go` (parity topics `blend`,
    `mask`, `key`): `BLEND_SWAPPED`, `blendChannel`, `compositeRGB`, `maskFrame`, `maskAt`, `keyColor`, `keyAlpha`,
    `despill`, `overlapBlend`, `passUniforms('chroma_key', …)`, `maskUniforms` and `boxRect`.
  - `VideoStudioKeyframeEdit` adds `setBlend`, `setMask`, `removeMask` (with its keys) and `pasteMask`. `setMask` takes
    any subset of the values (`shape`, `invert` and the six numbers, clamped to the registry ranges); animated paths get
    a key at the playhead, and a clip without a mask starts from the registry defaults. The internal `writeParams` accepts
    colour params (lowercased `#rrggbb`). `VideoStudioEdit`'s `ATTRIBUTE_GROUPS.basePicture` is crop, flips, blend and
    mask.
- Compositing (phase 2d), UI part:
  - Blend and mask section (Picture tab, `video-studio-inspector.js`):
    - `select[data-blend]`: unavailable modes are disabled, but the clip's own mode stays selected. `[data-blend-hint]`
      shows `blendTransitionHint` while a transition joins two modes (`blendJoins`).
    - The mask block (`.vs-mask`): `[data-mask-set="none|rect|ellipse"]` and
      `[data-mask-field="x|y|w|h|rotation|feather"]` with keyframe tools (`MASK_FIELDS`: percent of the box for x, y,
      width and height, degrees, percent of the box height for feather), then `[data-mask-invert]` and
      `[data-action="mask-mode"]` (`maskModeButton`).
    - Titles and stickers take both.
  - Edits (`video-studio-inspector-effects.js`), one undo step each:
    - `P.compositingChange`: the blend list, the mask fields (clamped to the registry range) and a chroma_key entry's
      colour input (`input[type="color"][data-fx-param]`);
    - `P.effectCommand`: the mask shape (`[data-mask-set]`), Invert (`[data-mask-invert]`) and the key presets
      (`[data-fx-key-preset="green|blue"]`, `KEY_PRESETS`).

    `VideoStudioInspectorEffects.addEntry` puts a new `chroma_key` at stack index 0 for Add effect and the effects
    library. `P.syncEffectControls` keeps the mask fields and the mask-mode button in step with the playhead.
  - Mask handles (`video-studio-mask.js`, directly after `-stage.js`):
    - Parts: `P.setMaskMode`, `P.updateMaskBox` (called by `updateTransform`), `P.wireMaskBox` and `P.handleMaskKeys`
      (in `handleKeys` after `P.handleCropKeys`). The DOM-free math `P.maskGeometry`, `P.maskDrag`, `P.maskDragDelta`
      and `P.maskNudge` is Node-tested.
    - The overlay `[data-mask-box]` is built once in `.vs-preview-mat`. It holds `[data-mask-shape]` (value `rect` or
      `ellipse`) and the `[data-mask-handle]` buttons `nw`, `n`, `ne`, `e`, `se`, `s`, `sw`, `w`, `rotate` and `feather`.
    - Mask mode needs a mask, hides the transform box, and ends when the clip, its selection, the playhead, the lock or
      the mask goes away. It ends crop mode and is ended by it; entering it closes the narrow inspector drawer. It works
      in the edit and colour workspaces; the mask tab of the colour deck turns it on.
    - A drag moves only the overlay until pointerup, which commits once through `setMask` with the changed values;
      Escape takes a running drag back. Each arrow-key press is one `setMask` (`P.maskNudge`). `Enter` and `Escape`
      leave; `Delete` and `Backspace` are swallowed in the overlay.
  - Preview:
    - `clipPasses` runs the `KEY` pass (the chroma key). `placeClip` draws `PLACE_MASKED` for a clip with a mask (law L
      per fragment in box px, `maskUniforms` and `boxRect`). `MASK` is the GLSL `vsMask(p)` that `PLACE_MASKED` inlines.
      The masked program reports `('effect', 'mask')` once when it fails.
    - Non-normal modes and shared-mode transitions composite through `blendLayer(blendProgram(mode), layer, target)`,
      which copies back into the target (`BLEND_HEAD`, the mode's body in `BLENDS`, `BLEND_MAIN` in `shaders.js`).
      `transitionMode` is `overlapBlend`. A blended clip still goes through `placeClip`, so its mask works.
    - A failed blend program reports `('effect', 'blend:<mode>')` and the clip falls back to Normal. The preview notice
      for a failed effect is `previewEffectFallback`.
    - The 2D painter draws none of them; mask mode still shows the outline, because the overlay is DOM.
  - Node checks: `go test ./ui -run 'TestVideoStudio(Compositing|MaskHandles|Effects|Picture|Canonical|EffectStack|EffectsLibrary|KeyframeStrip|NavigationLoadOrder)' -count=1`.
    Browser: `AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run '^TestDesktopVideoStudioCompositing(GL)?Browser$' -count=1 -timeout 30m`.
- Transitions and animation (phase 2e), DOM-free part:
  - `VideoStudioAnim` (`video-studio-anim.js`, directly after `-picture.js`) holds the in/out animation math of Go
    `anim.go` (parity topic `anim`):
    - constants: `SECONDS`, `SLIDE`, `POP`, `BLUR_RADIUS` and `BLUR_NODE`;
    - functions: `frameRange`, `spans`, `at`, `blurMasks`, `box`, `revealPx`, `valid` (Go `validateAnim`), `rescale` and
      `blurUniforms`.

    `time.js` calls `rescale` on a frame-rate change.
  - `VideoStudioEffects` mirrors the 24 transitions and the 8 animation presets. It adds:
    - `animPresets()`, `animAvailable(id)` and `transitionGroups()`;
    - `clipState().anim` (null at rest);
    - the optional 5th `placement` argument. The GL compositor passes it; the 2D painter applies `state.anim` itself, and
      the transform, crop and mask overlays keep the keyed box;
    - `wipeEdge(type, index, duration, width)`, which takes the overlap frame and returns null for every type but the
      two 2a wipes.
  - D1 rule: no transition parameter is computed outside `VideoStudioPicture.transitionParams`.
    - It is float32 through `Math.fround` and equals Go `transitionFrameAt`; the parity topic `xfade` is exact.
    - GL gets the parameters only through `transitionUniforms(type, index, duration, {width, height})`.
    - The scene's `transition` carries `index` and `duration` (`VideoStudioPreview.rules.transitionPair`), and painters
      never derive a parameter from `progress`.
  - Edits:
    - `VideoStudioKeyframeEdit.setAnim(project, clipId, side, values)` and `pasteAnim(project, source, clip)`.
    - `VideoStudioEdit.ATTRIBUTE_GROUPS.animation` is `anim_in` and `anim_out`.
    - `piece()` keeps `anim_in` only on the piece that keeps the clip's start, and `anim_out` only on the one that keeps
      its end. Freeze frame gives the still none; detach gives the audio clip none.
- Transitions and animation (phase 2e), UI part:
  - Animation section (Motion tab, `video-studio-inspector.js`, every visual clip; the speed ramp section stays video-only):
    - `select[data-anim-preset="in|out"]`;
    - `input[type="range"][data-anim-duration="in|out"]` (frames, with the output in seconds);
    - the clamp hint `[data-anim-clamped="in|out"]`.

    The edits are `P.animChange` and `P.liveAnimDuration` in `video-studio-inspector-effects.js`, one undo step per
    commit.
  - Transition picker (`transitionSection`):
    - Tiles have an 84px minimum so localized labels remain readable in the narrow drawer; keep the German, Danish,
      Norwegian and Italian word-boundary browser checks.
    - the summary `[data-action="transition-picker"]` (aria-expanded) and the inline panel `[data-tx-picker]`, with
      `none` and one `role="group"` per `transitionGroups()` category;
    - buttons `button[data-transition][aria-pressed]`; unavailable ones are disabled with `transitionUnavailable`, but
      the current one stays enabled;
    - the open state is view state `s.transitionPickerOpen` (`P.setTransitionPicker` in `video-studio.js`). A choice
      and `Esc` close it and return focus to the summary; Esc is handled before the narrow drawer. It also closes when
      another clip is shown;
    - `VideoStudioInspector.transitionLength(project, clip, next)` gives the slider's step, its maximum and the default
      length.
  - Icons and timeline:
    - `VideoStudioIcons.transition(id, size)` is a 30×18 SVG per registry id: outgoing #4f5fd6, incoming #c66f31, the
      through colours, and white direction strokes. It has no gradients, ids or references, and unknown ids get the A|B
      split.
    - The timeline's transition tooltip reads the registry `label_key`.
  - Effects library:
    - Transitions have their own tab `transitions` in the same panel: items `transition:<id>`, drag MIME
      `application/x-aurago-vs-transition`.
    - Dragging over a clip marks its nearer cut (`is-cut-drop-before`, `is-cut-drop-after`) when the neighbour touches
      or overlaps (`VideoStudioEffectsLibrary.cutAt`). A drop elsewhere shows `effectsLibraryDropOnCut`.
    - Drops, clicks and Enter/Space go through `P.addTransitionTo(s, clipId, type)`. It calls
      `P.applyTransition(s, type, frames, clipId)`, whose 4th parameter is the outgoing clip, which the edit selects.
  - Preview:
    - `video-studio-shaders.js` holds the 20 transition programs of 2e.
    - PLACE and PLACE_MASKED read `v_box` and `u_reveal`, and `placeClip` always sets both.
    - The blur_in cascade (`blurPasses`, `blurCascade`) runs after the effects: two BLUR pairs at S and S/4, then two
      `ANIM_MIX` passes. It reports `('effect', 'anim:blur_in')` when the cascade fails.
    - The 2D painter draws offset, scale, opacity and the wipe, but no blur. It draws Dissolve, Through black and the two
      2a wipes as in the export, and the 20 transitions of 2e as a dissolve.
  - Node checks: `go test ./ui -run 'TestVideoStudio(Anim|Transition|Effects|EffectsLibrary|Canonical|Picture|Shaders|Painter|Preview|NavigationLoadOrder)' -count=1`.
    Browser: `AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run '^TestDesktopVideoStudio(TransitionsGL|AnimGL|Anim)Browser$' -count=1 -timeout 30m`.
- Scopes and polish (phase 2f), DOM-free part:
  - `VideoStudioScopeMath` (`video-studio-scope-math.js`, directly after `-anim.js`; index §4.26.3–§4.26.4):
    - constants `SIZE` (256 × 144), `HISTOGRAM`, `WAVEFORM`, `VECTORSCOPE`, `READ_INTERVAL_MS` (100), `KINDS` and
      `COLORS`;
    - functions `luma`, `chroma`, `skinAngle`, `analyse`, `histogramImage`, `waveformImage`, `vectorscopeImage`,
      `graticule`, `due` and `prefs`;
    - rules: BT.709 float luma, Cb/Cr scaled to ±0.5, the skin line on the NTSC I axis mapped into Cb/Cr, log
      intensity, fixed colours, no text in the canvases.
  - `VideoStudioPicture.EFFECT_CAP_LONG` (1280) and `effectSize(width, height, canvas, drawn, cap)` (O2, index §4.26.8).
    The target is the smallest of the canvas size, the drawn size and the cap on the long edge, never below 1 px. With
    `drawn` null and `cap` 0 it equals `capSize`.
  - `VideoStudioInspector.pickerMove(lists, current, key)`: the transition picker's arrow, Home and End rules over the
    measured columns. Disabled types are skipped and the moves never wrap.
- Scopes and polish (phase 2f), painters and preview:
  - Both painters have `readScaled(width, height) -> Promise<{width, height, data} | null>`: a point-sampled, top-down
    RGBA8 copy of the last frame, 1..1024 px per side. It never paints and never changes the canvas.
    - GL draws the composite through `scope-sample` (`VideoStudioShaders.SCOPE_SAMPLE`) into a pooled target and reads
      it with `ctx.readAsync(target, rect)` (`video-studio-gl.js`).
    - `readAsync` keeps one pack buffer per context generation and size, one fence per read, and one read in flight. It
      polls on the next animation frame or a 16 ms timer, and resolves null on a context loss, after 3000 ms or while
      another read is pending.
    - Nothing reads the WebGL canvas, and nothing reads back synchronously (spike S1: 11–32 ms stalls on iGPUs).
    - The 2D painter reads a reused `willReadFrequently` small canvas with smoothing off. Its own canvas is never
      `willReadFrequently`.
    - `pending()` still counts LUT loads only.
  - Preview:
    - mount option `onPaint()`: called last in every paint, inside try/catch; it must not paint;
    - mount option `effectCap()`: copied into `scene.effectCap`, 0 without the option;
    - instance method `readScaled(width, height)`. `capture(rect)` still paints first.
  - O2:
    - the stage passes `effectCap: () => P.previewEffectCap(s)` (`video-studio-core.js`: 0 at full, else
      `EFFECT_CAP_LONG`);
    - `clipPasses` sizes its targets with `effectSize(…, canvasSize(), drawn, cap)`. `drawn` (`passDrawn`) is placement's
      draw rect at rest for a static crop and a static width and height, and is used only while the cap is on;
    - PICTURE does the downscale, so `u_size` and the blur σ follow the target;
    - full quality and the golden engine page (no option) render exactly as before.
- Scopes and polish (phase 2f), UI part:
  - Scopes panel (`video-studio-scopes.js`, directly after `-rangerender.js`). `P.wireScopes` runs once from
    `appRender`, after `P.wireMaskBox`, and inserts:
    - the toggle `[data-action="scopes"]` (`aria-expanded`, `aria-controls`; edit workspace only) before
      `[data-action="range-render"]`;
    - the dock `.vs-scopes-dock[data-stage="timeline"]` beside the timeline stage in `.vs-stage-row`, holding
      `section.vs-scopes[data-scopes]` (`role="region"`).

    The colour workspace has its own scope panel (`-grade.js`), fed by the same readback through `P.onScopeFrame`; its
    kinds are kept in `s.view.colourScopes`. The dock's section holds the kind buttons
    `[data-scope="histogram|waveform|vectorscope"]` (`aria-pressed`; the last shown kind stays pressed), the focusable
    tile row `.vs-scopes-tiles`, and one `figure[data-scope-tile]` per kind with a `canvas[data-scope-canvas]`
    (`role="img"`).
    - View state `s.scopes = {open, show, last, pending, dirty}`; preference `aurago.videoStudio.scopes`, read through
      `prefs`.
    - Parts: `P.syncScopes` (from `renderUI`), `P.setScopesOpen` and `P.toggleScope`; `P.handleScopeClick` (in
      `handleClick` after `P.handleRangeClick`) and `P.handleScopeKeys` (Esc, in `handleKeys` after `P.handleRangeKeys`);
      `P.scopesAfterPaint` (the `onPaint` hook), `P.readScopes` and `P.drawScopes`.
  - Readback rule: without a visible scope (`P.scopesWanted(s)`) or in source mode nothing is read. While playing, a paint
    reads at most every `READ_INTERVAL_MS` (`due`); while paused, every paint reads. One read is in flight: a due paint
    during it sets `dirty`, and one trailing read of the last frame follows; a paint that is not due is dropped. Opening
    the panel reads at once.
  - Every 2f call in `video-studio.js` is guarded (`if (P.wireScopes) …`), because the camera handoff browser tests
    load shorter script lists.
  - Transition picker keys: `P.handleTransitionPickerKeys(s, event)` (`video-studio-inspector-effects.js`) runs in
    `handleKeys` directly after the picker's Esc line. It measures the columns (the buttons that share the first
    button's `offsetTop`), calls `pickerMove`, focuses the result and prevents the default. Choosing a type from None
    takes the length slider's value, whether or not the slider is disabled.
  - Library and labels: a transition drop or click without a picture clip shows `effectsLibraryTransitionNeedsClip`
    (`NEEDS_CUT` in `video-studio-effects-library.js`); effects keep `effectsLibraryNeedsClip`. Every word of a transition
    label has at most 13 characters, except in ja and zh (`TestVideoStudioTransitionLabelsFitThePicker`).
    `animClamped` has U+00A0 before the unit in every locale that has a space there (`\xa0` in `animClampText`'s
    fallback).
  - Job failures and media: `jobFailure` maps `render_too_many_luts` to `tooManyLUTsAtOnce`; `removeMediaFrom` calls
    `removeLUTRefs` alone, and `mutate` drops the strip's effect-key selection when the stack changes.
  - Node checks: `go test ./ui -run 'TestVideoStudio(ScopeMath|ScopesPanel|ScopesLocales|Painter2DReadScaled|PreviewEffectCap|PictureUniforms|TransitionLabels|TransitionPicker|AnimInspector|EffectsLibraryTransitions|EffectKeySelection|RangeRender|Proxy|NavigationLoadOrder)' -count=1`.
    Browser: `AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run 'TestDesktopVideoStudio(ScopesBrowser|AnimBrowser|EffectsGLBrowser)' -count=1 -timeout 30m`.
    Preview benchmark (reported, never asserted): `AURAGO_RUN_BROWSER_SMOKE=1 AURAGO_VIDEO_STUDIO_BENCHMARK=1 go test ./ui -run '^TestDesktopVideoStudioPreviewBenchmarkOptIn$' -count=1 -v -timeout 60m`.
    - Variables: `AURAGO_VS_BENCH_LAUNCHERS` (default `gpu,swiftshader`), `AURAGO_VS_BENCH_BROWSER`,
      `AURAGO_VS_BENCH_GPU_FLAGS` (`force_low_power_gpu` for the local iGPU; Chrome's default adapter on the 2f
      measurement machine is that UHD chip, and `force_high_performance_gpu` selects the Arc B580),
      `AURAGO_VS_BENCH_REPS` (default 3), `AURAGO_VS_BENCH_SCENARIOS` (a comma list of scenario names; default all eight).
    - The Renoir container recipe is in plan index §6.
- Header (`video-studio-header.js`): one 44 px row in the title bar slot of the window, together with the window menus and
  window buttons, so that the editor gets the height. Where `setWindowTitlebarSlot` refuses, it is the first row of the app
  (`data-place` on the header and `data-bar` on `.vs-app` say which).
  - The header usually stands outside `.vs-app` and the host. Look up its parts with `s.q`/`s.qa`, register listeners that
    must hear it with `s.listen`, and ask `P.inside(s, node)` instead of `s.app.contains(node)`. `P.inside` leaves out the
    window menus, which belong to the shell. `data-mode` stands on both elements.
  - CSS for its parts takes no `.vs-app` ancestor: scope control rules with `:is(.vs-app, .vs-tb)`. Its widths come from
    `data-level` and `data-phone`, which `P.fitHeader` measures and writes, never from a container query. A new part must
    have a natural width under `data-measure` and a level at which it gives way; the project name goes last.
  - Popovers of the header live in `.vs-popovers` inside the app, because their sizes and clipping are those of the app;
    `P.placePopovers` puts them below their opener. Tooltips of the header open in the first row below the bar.
  - Verify `TestDesktopVideoStudioTitlebarBrowser`.
- Layout (`video-studio-layout.js`): the header holds the project popover with switch/rename/new, the save chip
  `[data-action="save"]`, workspace tabs `[data-workspace]`, undo/redo, command search, jobs popover with `[data-jobs]` and
  export; edit has the
  library, viewer, inspector and resizable timeline (`--vs-timeline-h`, per-viewer `localStorage`), colour the looks,
  scope panel and deck, export the form and queue. The library rail has the tabs media, text, stickers, effects,
  transitions and AI; all panels stay in the DOM. The inspector shows a clip's sections by tab (`data-itab`, kept per clip
  kind in `s.view.itab`); all its sections stay in the DOM. The format `[data-canvas]` sits in the monitor bar. The
  transform box shows only in the edit workspace while nothing plays; Escape takes its drag back. Icons come from
  `VideoStudioIcons`, never from the shell's `iconMarkup`. Notices are a toast in `[data-notice]` (info hides after 5 s, a
  toast with an action after 15 s, errors stay). An open dialog, the command search or the narrow drawer makes everything
  behind it `inert`, of the header only its three `.vs-tb` parts, so that window menus and window buttons stay usable
  (`syncInert`, driven by a MutationObserver on both dialog hosts); Tab cycles inside, Escape in the
  conflict dialog is "Keep editing", and a kept conflict shows in the save chip until resolved. Finished probe jobs are
  not listed; a finished render announces once with a download (`exportName`). A cancel answered with 409 `job_finished`
  (ended, or already saving its result) is not an error: the list reloads and polling reports it.
- `video-studio-media.js` extracts up to eight thumbnails per video with one
  hidden `<video>` and waveform peaks (`decodeAudioData`, ≤80 MB) sequentially;
  only the editor's own artwork names (`title-<Date.now()>.png`,
  `sticker-<canvas name>.png`) and built-in stickers (`sticker-<id>.webp`, plus older `.png` names) are hidden from the
  media bin. Key names and decimal seconds follow the UI language. Strings with `{{count}}` go through
  `P.trCount(s, key, count, one, other)`: the `<key>_one` string for exactly one (the Desktop convention of
  `GalleryLibrary.countLabel`), the key itself for every other count. Each such key has `_one` in all sixteen
  locales; Czech and Polish plurals stay count-neutral (`Položky: {{count}}`), since one/other cannot express
  their 2–4 forms. Checks: `go test ./ui -run 'TestVideoStudio(CountStrings|TrCount)'`.
  The inspector shows seconds (`m:ss.cc`, input also `4,5`) and percent; the
  model stays in integer frames at the project rate and 0..1 boxes. Its sections fold with `hidden`, not `<details>`:
  closed `<details>` content still reports client rects and breaks the drawer focus trap.
- A project loaded without tracks gets Video 1, Overlay 1 and Audio 1 once (no
  undo step). Placing media creates a missing track kind. The timeline lists
  visual tracks front-most first, then audio; array order stays the paint order.
- Persist the canonical project with strong `If-Match` ETags. Imports change the
  server copy's asset list and ETag, so a 412 save first reads the server copy:
  when its content (everything but `assets`) equals the last saved project, adopt
  its assets and the observed ETag and retry once (`adoptServerMedia`). Any other
  412/428 must present Reload, Replace latest or Keep editing; never retry a real
  conflict without an explicit choice and the observed latest ETag. Media removed in
  another window (missing from `GET …/media`, which also lists unprobed imports) leaves
  the local copy and its undo snapshots when no clip uses it: in `adoptServerMedia`, in a
  save answered 400 `project_asset_invalid` (`forgetServerRemovedMedia`, one retry) and in
  `recoverDraft`. A clip of removed media is a conflict, never a retry loop; Replace latest
  drops removed media with its clips (`forgetMedia`, notice `conflictMediaDropped`) and
  Reload discards the local draft. The canonical
  form normalizes `text_style` like the server's omitempty JSON (no false/0/empty
  values, sorted keys), or every refresh of a title project reports a conflict. Bind imports, jobs,
  project refreshes and draft recovery to the captured project ID and epoch.
  Window close awaits saving until clean or blocked by a visible failure or
  conflict choice.
- Timing goes through `window.VideoStudioTime` only (`rate`, `formatTime`, `parseTime`, `shortClock`,
  `formatSeconds(frames, project, locale)`, `framesAt`, `maxFrames`, `rescaleProject`); no part keeps an `FPS`
  constant. The inspector's wrapper has another argument order: `formatSeconds(frames, locale, project)`.
  Thumbnails are cached in seconds (`{time, url}`), waveform peaks per second. Changing the frame rate in
  Project settings rescales clip edges in one undo step after a confirm; durations are clamped by the source extent
  rule with the clip's speed. The preview canvas backing store follows the per-viewer quality
  (`aurago.videoStudio.previewQuality`: auto = long edge ≤ 1920 px, full, half, quarter); the transform box stays in CSS pixels. Every quality but full caps the GL effect passes at 1280 px on the
  long edge and sizes them to the drawn picture (`P.previewEffectCap`, 2f O2); full is the exact preview.
- Timing and transitions use integer frames at the project rate (24/25/30/50/60, NTSC ×1000/1001). The outgoing clip
  owns an exact overlap with the next clip on its track; transitions apply on change.
  `setTransition` moves the following clip and every later clip on the track
  together; `repairTransitions` runs after every edit (mutate, recordChange,
  dragClip) so a transition follows the actual overlap or disappears without one.
  Timeline gestures capture the pointer on the timeline container; a lost capture
  or window blur cancels them.
  Titles are PNGs cropped to their text block and positioned with the clip box
  like static stickers (both separate image overlays). Titles and stickers look
  for a free unlocked overlay track (`findOverlaySlot`) before their artwork is
  uploaded, adding an overlay track when allowed. Re-applying title artwork keeps
  the box center and the user's scale. The reference box is the one the clip shows at the playhead (`clipState`,
  clamped to the clip, so keyframed values count); the new box is written through `VideoStudioKeyframeEdit.setValues`,
  so animated values get a key. Preserve editable text/style metadata and
  use only same-origin staged media URLs.
- Bound preview media to the active/near clips during playback and release clips
  that leave that window. Preserve both players for an actual transition overlap;
  backward seeks must rehydrate released media and dispose must release all media.
  Dissolves, wipes and fade through black compose the clip pair in a track layer like the export's xfade
  (`VideoStudioPreview.rules.transitionPair` includes `black`; the 2D painter mixes out·w.out + in·w.inc + opaque
  black·w.black with `fadeBlackWeights`), so fade through black darkens the tracks below too, in both painters.
  Empty areas are black.
- A title's PNG is derived from its text and style. Edits mark the clip stale and
  start a per-clip 900 ms debounce (`markTextStale`), independent of the selection.
  Commit generated artwork only if its project, clip, text, normalized style and
  source asset still match and both the per-clip and the global Apply revision are
  current. The commit amends the current state without its own undo step; the text
  edit's pre-edit snapshot lives on `s.textBefore` (never on DOM nodes) and enters
  history when the field commits or another edit starts. Undo/Redo bump the global
  revision, cancel debounces and regenerate restored titles whose PNG key no longer
  matches (`resyncArtwork`). Results arriving during a drag wait for its end
  (`retryArtwork`); close, project switch and export await `flushArtwork`. While a
  title field or slider is being edited, re-renders only update the status line.
  Await PNG rendering before upload. Style comparison must ignore JSON key order
  and omitted default values. `refreshProject` waits for a running save and reads
  again if a save started meanwhile.
- Keep editor shortcuts off native controls: Space on buttons/links remains native,
  default-prevented events and unknown Ctrl/Meta/Alt shortcuts are ignored, while
  drawer Escape/Tab focus handling runs before control guards. Ctrl+Z remains
  available for editor Undo without intercepting text-field Undo. Clip edit and zoom keys act only in the edit workspace,
  keyframe keys not in export. Plan and start take no editor key except Ctrl/Cmd+S (in plan it saves the plan).
- Offer/send AI aspect ratio only when the provider supports it (MiniMax currently
  does not). Localize stable job error codes; a terminal
  `external_status_unknown` warning takes precedence over retry-safe failure text,
  but a running job must not show that warning.
- Prioritize the preview and full-width timeline. `wireResize` in `video-studio-workspace.js` fits the timeline to
  the window, picture aspect ratio and visible tools; it alone writes `--vs-timeline-h` and `--vs-top` (the header counts there only while it stands in the app), and other
  parts call `P.fit(s)`. Clamp a saved height to the available space without overwriting it on window resize; the same holds for
  the panel widths of the splitters `[data-split="library|inspector"]`. Drag or use the arrow keys to adjust, double-click
  or press Enter to restore automatic sizing. Measure the monitor controls against `vs-center`, with image tools above the
  picture and transport below.
- Library and inspector toggles work in read-only mode too. Above 920 px their state is kept per viewer in `s.view`;
  narrower it belongs to the window. Closing a panel must preserve its contents. At 920 px or less the inspector opens as
  a keyboard-dismissable drawer above the timeline.
  Width queries on `vs-library` choose the columns of the list, which never scrolls
  sideways: 640 px or more shows all, below that the frame rate, codec and use go, below 420 px one column stays beside the
  name; the sorted column always stays (`[data-assets][data-sort]` and the cells' `data-column`). At 231 px or less grid
  and list become rows with a small picture, name and facts. Use
  the real Standard/Fruity theme tokens and all sixteen Desktop locale dictionaries. Verify UI behavior with
  `AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run '^TestDesktopVideoStudioBrowser$'` (its phone pass checks 390x844,
  390x640 and 650x900 in both themes, hit-tests every button of the bar and of More, and saves `phone-*.png` to `AURAGO_VIDEO_STUDIO_SCREENSHOTS`),
  `go test ./ui -run 'TestVideoStudio(Helpers|TimelineEdits)$'` and the real-FFmpeg
  `AURAGO_RUN_BROWSER_SMOKE=1 go test ./internal/server -run '^TestVideoStudioBrowserRealExport$'`.
- Phone layout (`video-studio-phone.js`, `-phone.css`): `P.isPhone(s)` is true at 650 px width or less, or 420 px height
  or less (a phone on its side); style sheets use `@container vs-app (max-width: 650px) or (max-height: 420px)`. Never test
  650 px alone in a shared file.
  - The bar (Media, Titles, Effects, Clip, More) opens the desktop panels as sheets under the picture: `P.openSheet(s, id)`
    and `P.closeSheet(s, {focus, animate})`; `s.sheet` is `media|titles|effects|stickers|transitions|ai|clip|more` or `''`.
    A tool that works in the picture or the timeline (crop, mask, speed lane, source monitor) closes the open sheet. A new
    function needs a place in the bar, a sheet or More (`buildMore`), and a press area of at least 40 px.
  - Fingers: `P.touchDown(s, event)` tells the timeline what a press is. A swipe scrolls, a tap selects, the end handles of
    the selected clip trim, a long press opens the menu or carries the clip, two fingers zoom around their middle. A slider
    changes only on a sideways swipe or a tap, so a sheet can be scrolled across it. Each edit stays one undo step.
  - On its side the picture stands on the left, the timeline and the sheets on the right, and the bar is a vertical rail.
- Without a project (zero projects or the feature switched off) the start workspace shows; `renderEmptyProject`
  (`video-studio-start.js`) empties the timeline and sets `vs-without-project` on `.vs-app`, which `renderUI` clears once
  a project loads. With zero projects the page shows the card `[data-no-project]` with New project.
  `TestDesktopVideoStudioStartMenuBrowser` asserts the card is visibly hit-testable at 1280x800 and 1910x760 in both
  themes. A project without clips shows the ways to begin in `[data-preview-empty]` (`P.renderPreviewEmpty`).
- Plan workspace (agent-planned clips, slice 1; spec `docs/superpowers/specs/2026-11-23-video-studio-plan-mode-design.md`
  §6) adds two globals, not `VideoStudioParts` members. `VideoStudioPlan` (`video-studio-plan.js`): `install(s)` (from
  `appRender`; host listeners with `s.abort.signal`), `sync(s)` (from `renderToolbar`: shows `[data-plan-switch]` only
  with an open project and `status.plan.enabled`, leaves plan mode otherwise and, in plan mode, loads the plan again on a
  project change), `setMode(s, on)`, `view(s)`, `load(s, conditional)`, `flush(s)` (the window close guard awaits it),
  `startAgent(s, body)`, `stopAgent(s)`, `jobsChanged(s)`, `dispose(s)` and the pure `totalSeconds(plan)` (Σ `use_seconds`
  minus the blend overlaps). `VideoStudioPlanBoard` (`video-studio-plan-board.js`, DOM only, draws from `view(s)`):
  `render(s, view)` patches the page in place, so the focused field, its caret, the scroll position and a playing
  narration stay; `placeIssues(view)`, `openStart`, `openRevise`.
  - Mode: `s.planMode` is per window session (default edit, never stored) and follows the `plan` workspace. The board
    `[data-plan-board]` replaces library, viewer, inspector and timeline; dialogs and Escape still work.
    On phones the plan is reached through More and has a back button.
  - Requests: GET `…/projects/{id}/plan` on entering plan mode (404 = empty state, or the unsupported state when
    `status.plan.supported` is false; 409 `plan_invalid` = the empty state with a damaged-plan notice, whose create
    sends `replace: true`). While `plan.status` is `planning` or `agent.state` is `running` the board is
    read-only and polls every 2 s with `If-None-Match` (304 keeps the board as drawn). POST `…/plan/agent`
    `{mode:'create', idea, target_seconds, language}` (`language` = the UI language; "Plan again" adds
    `replace: true` after its dialog) or `{mode:'revise', scene_id, note}`; POST `…/plan/agent/stop`.
  - Saving: text and number fields write the model on `input` without a redraw; selects write on `change` and redraw
    when the card changes shape. One PUT with `If-Match` 800 ms after the last edit (one in flight; a newer edit saves
    after it). A 412/428, `file_conflict`, `plan_not_found`, `plan_invalid` or a 409 `plan_agent_running` shows a notice
    and reloads the plan; `project_size_limit`, a 403 (read-only) and other failures show their own notice. Issues from
    every response render at their place (`scene_id` picks the scene, the code picks the slot, a missing slot falls back
    to the scene; title, prompt and narration issues stand in the scene's row, the others in the side panel with a link in
    the row; plan-level issues go to their section) and as the blocking count in the bottom bar, text
    `tr(s, 'plan.issue.' + code, message)`. Read-only shows the board with every field disabled and no edit or agent
    actions (only Try again on a failed load).
  - Every board control uses `data-plan-*` attributes only (the shell's handlers react to `data-action`, `data-field`,
    `data-transition` and similar names). The modal close and cancel buttons are the exception: they carry
    `data-modal-close`, which the shared modal wiring needs. Strings are `videoStudio.plan.*` in all sixteen desktop
    locales.
    Checks: `go test ./ui -run '(?i)VideoStudioPlan' -count=1` (strings, issue places) and
    `AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run '(?i)DesktopVideoStudioPlan' -count=1 -timeout 15m` (tour).
- Voiceover (`video-studio-jobs.js`, `video-studio-plan.js`, `video-studio-plan-board.js`): `[data-action="open-voiceover"]`
  in the library's AI tab and the entry in the import menu show only with `status.voiceover.available` and run
  `P.openVoiceover(s)`. Its voices come from `P.loadVoices(s)` (`GET …/voices`, cached 60 s per window and shared with
  the board; `force` bypasses). Submit calls `P.createJob(s, {kind:'voiceover', text, voice}, …, placeVoiceover)`; the
  hook (only while `[data-voiceover-place]` is checked) places the asset with `addAssetToTrack(s, id, '', frame)` at the
  frame captured at submit, once the refresh that loaded it ran. Board controls: `data-plan-field="audio.voice"`,
  `data-plan-action="voice"` / `"voice-all"`, `data-plan-voice`, `data-plan-audio`, `data-plan-measured`. `voiceScene`
  runs `flush` first (a failed save starts nothing), then posts `{kind, scene_id, text, voice}`; `voiceNext` runs the
  Read-all queue. `createJob` takes an optional sixth argument `onFailed(error, job)`, called when polling rejects
  (including a 404); the board passes `lost` to unlock the scene. A seventh, `onCreated(job)`, runs once the server
  accepted the job. Hiding the board (`board.hidden`) pauses its `<audio>` players. `renderJobs` calls
  `VideoStudioPlan.jobsChanged(s)` after every job list change, which runs `refreshNarration`; the 412 narration-only
  rebase is in `save()`. Plan mode also maintains a bounded undo/redo stack (up to 30 snapshots across structural edits,
  selects, and coalesced field typing) with bar controls (`[data-plan-action="undo|redo|save"]`) and `Ctrl+S` immediate
  flush. Strings: `videoStudio.voiceover.*` and `videoStudio.plan.*`. Checks:
  `go test ./ui -run '(?i)DesktopVideoStudioVoiceoverStrings' -count=1` and
  `AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run '(?i)DesktopVideoStudioPlanVoiceoverBrowser' -count=1 -timeout 15m`.
- Hardening and smaller contracts:
  - WebGL compositor uses a bounded global LRU target pool (`16` targets / `128 MiB`) and clears custom LUTs on restore;
    preview sync ramps WebAudio gain via `setTargetAtTime` (falling back to direct `.gain.value` on test stubs) and
    pre-seeks `near` video elements when ready.
  - `P.exportCompositeFrame` (`video-studio-derive.js`, `[data-action="export-frame"]`) starts `frame_export` PNG renders;
    error mapping includes `budget_blocked`, `request_too_large`, `no_audio`, and `frame_export_failed`.
  - Text overlays support `outline_color`/`outline_width` in canonical `text_style` (`OutlineColor`/`OutlineWidth`); the
    effects library searches live (`s.fxSearch` for effects, `s.txSearch` for transitions, updating
    `[data-effects-groups]`); the view menu (`P.openViewMenu`) toggles safe area, title area and centre lines
    (`P.toggleGuides`, `s.view.guides`, `[data-stage-guides]`); sliders and number fields carry `data-default` for the
    reset; `VideoStudioEdit.slide` accepts linked clip arrays across tracks; the media bin has multi-select
    (`s.selectedAssets`, `[data-media-batch]`) and `Enter` key placement; shortcuts include `Ctrl+S` (save),
    `Ctrl+Y` (redo), and keyframe strip `Ctrl+C`/`Ctrl+V`. Checks:
    `go test ./ui -run '(?i)DesktopVideoStudio|TestVideoStudio' -count=1` and `node --check ui/js/desktop/apps/video-studio*.js`.
- Video Studio imports originals through the existing project media importer before
  adding a four-second overlay at the playhead, at 24% of the shorter canvas edge.
  Recheck project identity/epoch after asynchronous work and keep busy/locked overlay
  handling. Catalog filenames and the six legacy names remain recognizable artwork.

## Work Guidance

## Verification

## Child DOX Index

None.
