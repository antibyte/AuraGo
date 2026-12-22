# Video Studio redesign: design

Status: approved by the user on 2026-12-22 ("Ja, so umbauen") on the basis of the clickable mockup. The mockup lives outside the repository
(`C:/disposable/video-studio-ui/mock`, start with `node server.mjs 8890`); where this text and the mockup differ, the mockup wins.

User request (2026-12-21, German): "Revise the UI of the Video Studio app for better usability. Everything is crammed and
confusing. The look is also very generic. Turn it into an app that comes close to professional products or surpasses them.
Absolutely uncompromising, perfect UI and UX." Follow-up: no compromises with subagents, maximum quality.

Facts: `C:/disposable/video-studio-ui/INVENTORY.md` (every control, DOM contract, test pin of the app before the redesign). Numbers in brackets refer to it.

## Diagnosis
1. One screen carries every job at once. Nothing recedes, so everything competes.
2. A selected video clip shows **93 controls** in one flat column that cannot fold; 52 of them are "Picture", 24 of those
   are keyframe buttons. Colour wheels sit in about 300 px. [3.2]
3. Many functions exist only as a gesture, a shortcut or a context menu entry, and nothing on screen says so. [2.6-2.8]
4. Type is 10-12.5 px in dozens of places, controls are 18-26 px. [9.5, 9.6]
5. Side panels have fixed widths. Panel state, library tab, zoom and folds are lost when the window closes. [5.1]
6. Every control has a border and a radius: many boxes, no hierarchy. Could be any web dashboard.
7. Real defects: safe-area guides draw nothing, the split comparison cannot be dragged, JPEG/GIF are offered and refused,
   "Keep duration" resets on each render, an info toast replaces a download toast. [9.1, 9.2]

## Principles
1. **One task, one workspace.** Plan, Edit, Colour, Export. Same project, playhead, selection and undo in all of them.
2. **The picture is the hero.** Its surround is neutral and dark in every theme, because colour is judged there.
3. **One row, one property.** All inspector rows share one grid: name, slider, value, keyframe. Values are dragged, typed
   or reset with a double-click, everywhere the same way.
4. **Nothing hides.** The timeline toolbar always says what the mouse and modifier keys do right now. A command search
   (Ctrl+K) finds every function with its shortcut.
5. **A clip is a picture, not a box.** Film frames and real waveforms edge to edge; colour is a thin band.
6. **Lines, not boxes.** Regions are separated by a hairline or a step in brightness. Buttons have no border at rest.
   Accent colour only means active, selected or primary.

## Frame
Reference sizes: app area 1440 x 776 (standard) and 1440 x 717 (fruity), which is what the desktop leaves of a 1440 x 900
screen, and 1920 x 1000; must also work at 1280 x 776, 1280 x 900, 1100 x 720, 860, 390.

- **The picture is never smaller than in the app before the redesign.** Measured there: 618 x 348 at 1440 x 776, 565 x 318 at
  1440 x 717. All other heights give way first.
- **Narrow width** (app 1200 to 1359 px): library panel 200, inspector 300, so 722 px remain for the preview area at 1280.
- **Compact height** (app height below 820 px, container query): stage padding 6; tracks: titles 26, video 40, audio 32;
  toolbar 36, ruler 28, overview strip 16. At 1440 x 776 six tracks fit without scrolling, at 1440 x 717 five. Text sizes and
  hit areas do not shrink. A height the user has dragged wins over the default.

- **Header 48 px**, one row (on phones two parts: project and actions, workspace tabs on their own row):
  - left: project button (poster 40 x 24, name 14/600, chevron) opens the project popover; save state beside it as a dot
    with a word ("Saved", "Saving", "Not saved").
  - centre: workspace tabs Plan | Edit | Colour (Export opens from the primary button, not from a second tab). 14/600, 18 px icon left of the word, 2 px accent underline on
    the active one, no pill, no box.
  - right: undo, redo | command search as a quiet field ("Find command", "Ctrl K") | jobs ring (progress ring with count,
    hidden without jobs) | primary button "Export" (opens the Export workspace, shows an active state there).
- **Splitters**: library/viewer, viewer/inspector, top/timeline. 1 px line, 9 px hit area, line lights up in the accent
  colour on hover. Double-click = default. Sizes are kept per browser.
- **Collapse** each side panel at its own edge (small chevron tab on the splitter, appears on hover, stays visible when
  the panel is closed). The two header toggles go away visually (keyboard focusable twins stay for the contract).
- **Inspector is full height** from the header to the bottom when the app is at least 1360 px wide; below that it ends at
  the timeline as today; at most 920 px it is a drawer. A button in its head switches full/half height.

## Edit workspace
**Library** (left, ends at the timeline)
- Rail 56 px: icon 20 px over an 11.5 px word: Media, Titles, Stickers, Effects, Transitions, AI. Active: accent icon,
  bright word, 3 px bar at the left edge.
- Panel 264 px (200-460). Head row: title 15/600 and the one main action of the panel ("Import" with a menu: upload, from
  Files, record voiceover). Below it one search field with a filter button (kind) and a view/sort button at its right.
- Media tiles: 2 columns, 16:9, radius 6, name 12.5 below in one line, duration as a badge on the picture. Moving the
  mouse over a tile skims through the clip with a thin position line; a plus appears bottom right. Used clips carry a
  short accent line under the picture. Audio tiles show their waveform. Folders are a compact row list above the tiles.
- Titles: large previews (the real type style on a dark still), two columns. Effects: tiles with a rendered example of the
  effect on a picture, two columns; transitions the same with an A/B miniature that plays on hover.

**Viewer** (centre)
- Head 34 px: Source | Programme as text tabs left; centre the name of what is shown; right: format menu
  ("1920 x 1080"), quality, view menu (guides, safe area, scopes), full screen.
- Picture on neutral `#0b0c0e`, 12 px air. Selection box in white 1.5 px with round 11 px handles, no dashes.
- Transport 48 px: left timecode 22/600 tabular, below nothing; centre: to start, frame back, **play 40 px round**, frame
  forward, to end; next to it the **jog strip** (132 x 22, knurled, moves with the frames, drag = single frames); right: in,
  out, loop, marker, exact range render. Total length muted at the far right.

**Inspector** (right, 320 px, 288-460)
- Head 60 px: 56 x 32 thumbnail, name 14/600, second line "Video, 6.4 s, 0:12.10". Right: on/off switch, more menu
  (split, duplicate, delete, reverse, freeze, export frame, label, link ...). With several clips: "3 clips selected" and
  only the fields that apply to all.
- Tabs (13/600, underline like the workspace tabs): video = Picture | Colour | Motion | Sound | Clip; title = Text |
  Picture | Motion | Clip; image = Picture | Colour | Motion | Clip; audio = Sound | Clip. The tab stays when the next
  clip of the same kind is selected.
- Sections inside a tab: 36 px head (13/600, fold chevron left, reset right on hover), remembered per section.
- Rows 32 px on one grid: name 92 px | slider | value 58 px (drag sideways, click to type, unit muted) | keyframe 24 px.
  Unanimated: one hollow diamond, visible at 35 % and full on row hover. Animated: previous, diamond, next; the diamond is
  filled when a key sits under the playhead. The row menu ends the animation. That turns 24 permanent buttons into 6.
- Position: 9-point pad 72 x 48 left, X/Y and W/H as value pairs right of it (the fine tuning is no longer hidden).
- Clip label: one row of nine 18 px dots.

**Timeline** (bottom, default 42 % of the height)
- Toolbar 40 px, no borders: tools (select, trim, blade) as one segmented group | split, delete, duplicate, add track |
  **context help** in the middle, 12.5 muted: "Drag: overwrite / Ctrl: insert / Alt: without linked sound", keys drawn as
  small caps keys | snap, magnetic, link as toggles | zoom out, slider 110, zoom in, fit.
- Ruler 28 px: ticks with sub-ticks, 11.5 tabular; marker flags with name when there is room; in/out range as a bright bar
  on the ruler with grips.
- Track heads 208 px: 4 px colour edge, kind icon and name on line one, mute/solo/lock/hide on line two (24 px icons,
  28 px hit area), menu at the right; target track = the icon is filled. Rows: video 64, audio 56, title 40; S/M/L as today.
- Clips: radius 5, 1 px dark gap. Video: name band 17 px (kind colour, 11.5/600 white) over frames edge to edge. Audio:
  waveform on dark petrol, RMS body bright, peaks lighter, name top left. Title: plum body with the text itself. Selected:
  2 px bright edge plus a soft light, not a colour change. Disabled: hatched and at 45 %. Transitions: a bow-tie on the cut
  with the length. Names stay visible at the left edge while scrolling through a long clip.
- **Direct handles**: fade-in and fade-out grips in the upper corners and a volume line on sound clips, with a value bubble
  while dragging.
- Playhead: 1.5 px warm red line, head as a downward tab on the ruler; carries the timecode while it is dragged.
- Overview strip 14 px at the bottom replaces the scrollbar: whole edit in miniature, window with grips = scroll and zoom.
- **Level meter** 44 px at the right edge: two segment bars with dB scale and peak hold, computed from the waveform peaks,
  clip volume and fades at the playhead.

## Colour workspace
- Left 264 px: **looks**. Every look rendered on the current frame (CPU colour maths), 2 columns, name below, "No look"
  first, own LUTs after it; intensity row at the top once a look is set.
- Centre: viewer, larger than in Edit. Head adds a **Before** key (hold `\` or toggle). Transport as in Edit.
- Below the viewer: filmstrip of all picture clips (112 x 63, number, name, small dot when graded). Click = select and jump.
- Right 340 px: scopes stacked: waveform, RGB parade, vectorscope; each can be closed.
- Bottom deck 300 px over the full width: **three wheels of 156 px** (Lift, Gamma, Gain), each with a horizontal master dial
  under it, numbers and reset; right of them the tone sliders (exposure, contrast, saturation, temperature, tint) as inspector
  rows, temperature and tint with coloured tracks; far right the effect stack of the clip (order, on/off, add) with mask and
  key.
- Nothing graded yet: the deck shows wheels in neutral state; the first drag adds the colour effect by itself.

## Export workspace
- Left 380 px: preset cards (Project size, 1080p, 4K, Vertical 9:16, Square, Sound only), then rows: size, quality, sound
  quality, range, loudness, file name. Primary button "Start export" fixed at the bottom with length and size estimate.
- Centre: viewer with the range on a slim strip.
- Right 340 px: queue. Running: name, ring or bar, percent, cancel. Finished: poster, name, size, date, play, download,
  e-mail.

## Plan workspace
- Same functions as today, in the new frame, type scale and row grid.

## Start
- "All projects" and the state without a project are one gallery: posters 16:9, name, length, format, changed date, more
  menu; above it "New project" with format cards 16:9, 9:16, 1:1, 4:5 drawn in proportion. An empty project shows three
  ways in inside the viewer: upload, from Files, storyboard with the agent.

## Look
- UI font of the theme. Five sizes: 11.5 (rail words, ruler), 12.5 (secondary), 13 (standard), 14-15 (heads), 22 (timecode).
  Numbers tabular. Sentence case, no uppercase labels (except where the theme's material asks for it).
- Control heights 28 (dense), 32 (standard), 36 (primary). Hit areas at least 28; on phones 40.
- Surfaces: chrome from the desktop theme (`--vd-mat-*`), picture areas (viewer surround, scopes, meters) neutral dark in
  every theme. Lanes come from the theme's well.
- Clip colours: video `#5b6bb5`, overlay `#b9773f`, text `#a2568c`, sound `#2f8f83`; muted, equal lightness.
- Icons: own set, 20 px grid, 1.6 px strokes, round caps; active = filled.
- Depth: only three things float (popover, menu, dialog). Everything else is flat and separated by hairlines.
- Motion: 120-180 ms, only for state changes; none under `prefers-reduced-motion`.

## Must not change
- Data model, API, export results, shortcuts, `data-*` command attributes, read-only behaviour, plan functions, phone
  abilities, 16 locales, 16 themes, the DOM contracts in INVENTORY section 4 unless the test changes with the design.
- Geometry pin to respect (desktop_video_studio_browser_test.go:166): at 1280 x 900 the preview area (`.vs-preview-mat`, not the
  picture) is at least 720 px wide and the timeline panel at least 325 px high.

## State agreed by the mockup (2026-12-22)

The mockup in `mock/` is the reference for the implementation. Where the text above and the mockup differ, the mockup wins. Deviations that are decisions, not accidents:

- **Rail** 68 px (60 px below 1360 px), so that "Übergänge" fits. **Library** below 232 px panel width: rows instead of tiles.
- **Track heights** follow the panel: least 25/36/28 (title/video/audio), low 26/40/32, high 50/80/70. Six tracks fit without scrolling at 1440x776 and at 1440x717.
- **Picture** never smaller than in the old app: 628x353 at 1440x776 (old 618x348), 565x318 at 1440x717 (old 565x318), surface at least 720 px and timeline at least 325 px at 1280x900.
- **Sound clips** in rows under 44 px: the waveform uses the full height, the name lies on it on a tinted plate. From 44 px on the name has its own line.
- **Sound colours and the level meter follow the theme** (mixes of `--vs-clip-audio`, `--vs-bg`, `--vs-text`). Canvases read them from hidden `.vs-tint` elements. Solid mixes use `--vs-bg`, never `--vs-canvas`: that one can be a gradient, and then color-mix() is invalid.
- **Used media** carry a badge with the number of clips on the timeline (rows: "0:14, 2×"), no coloured line.
- **Look names** are the app's own (`videoStudio.look_*`) everywhere; two lines are allowed.
- **Phone** opens with 24 s in view around the playhead; names of clips under 34 px are hidden.
- **Plan**: the voice line stands directly under the narration text.
- **Colour**: "Vorher" key `#`; contrast and saturation -100 to 100; deck 200 to 304 px.
- **Inspector** at 303 px or less: only the keyframe diamond, previous/next through the row menu and Alt+Up/Down.

Traps found in the mockup that the app must not repeat: never rebuild a panel under a pressed pointer (lost clicks); keep sound on the picture when it starts late; a long second press or a double-click in an open field must not reset a value; menus inside dialogs must not be cut by the scroll area.
In rows under 44 px the clip name lies above the volume line (z-index), so that dragging the name always moves the clip; the line stays draggable beside the name.

## Implementation decisions

- **Nothing gets lost.** Every control in sections 1 to 3 of the inventory has a place in the new UI; the plan holds the table. Data model, API,
  undo steps, shortcuts, export results and read-only behaviour do not change. No server change is needed.
- **Workspaces** are a view state (`edit`, `plan`, `colour`, `export`), the start gallery is a view above them. They never create an undo step and
  never mark the project as changed. The plan engine stays as it is; the Plan tab is hidden when the server has no plan function.
- **Stylesheets and scripts are split by region**, listed in the lazy loader of the app. Each stylesheet reads the material tokens
  (`--vd-mat-*`); no selector on a theme, no external asset, no new library.
- **Before / split view** (Colour): the preview paints the same project without colour and LUT effects, for the split view into an overlay that
  is cut at a draggable line. Nothing is stored.
- **Mute while playing** is a view setting of the preview (all sound), next to the level meter. It is not the mute of a track.
- **Linked selection** is a view setting (on by default); holding Alt still inverts it for one gesture.
- **Look tiles** render the picture under the playhead with the CPU colour maths of `video-studio-picture.js` in small size.
- **Start gallery**: posters come from the poster of the first picture clip on the timeline, else of the first picture in the media; the list API already
  returns the assets of every project.
- **JPEG and GIF import** works: the browser converts the picture to PNG before the upload (first frame of a GIF, orientation of the JPEG applied).
- **Defects of the old UI that must be gone**: guides that draw nothing, the comparison line that cannot be dragged, "Keep duration" that resets, a message
  that replaces a download message, guides blocked in read-only mode, a check mark on refusals, the global `kbd` style, folds lost on undo, dead
  code, dead styles and unused texts [8, 9].
- **Persistence**: panel widths, closed panels, inspector height, folds, last inspector tab per kind, library tab, linked, mute and guides are kept
  per browser; zoom and scroll position per project for the running window.

## Acceptance

1. Every view of the mockup has its counterpart in the app: same regions, same order, same sizes (tolerance 2 px for bars, 4 px for panels) at
   1440 x 776, 1440 x 717, 1920 x 1000, 1280 x 900, 1100 x 720, 860 x 720 and 390 x 844.
2. The picture is not smaller than before the redesign (618 x 348 at 1440 x 776, 565 x 318 at 1440 x 717).
3. Text is at least 11.5 px, hit areas at least 28 px (40 px on phones), text contrast at least 4.5:1 in the 16 themes except where the theme's own
   primary button sets less.
4. No horizontal overflow, no console error, no lost click, focus stays on the control that was used after every re-render.
5. All 16 languages complete, no cut text (checked with the long words of de, el and nl).
6. The existing Video Studio tests pass; those that pinned the old layout are changed together with the design, never deleted without a
   replacement.
