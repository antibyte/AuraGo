# Leafy desktop plant

Enable **Leafy** in the desktop Widget Manager, open its pot or the leaf button in
the taskbar, then choose **Plant**. It starts as a seedling and grows across desktop
icons and widgets. Open windows cover the plant. The shell and care palette stay above
the foliage. A healthy, uncut stem adds one visible segment and a leaf every
complete hour. Side branches appear every twelve growth hours; cut stems rest
for six hours before producing a new shoot.

Water every 24–36 hours and fertilize weekly. Neglect first stops growth, then
causes wilting and eventually death. Water and nutrients can restore a living
plant; a dead plant needs replanting. Frequent watering does not accelerate time.

Use **Prune** to pick up the large scissors cursor. Point at a stem to preview
the highlighted growth, then click or tap that spot to cut it directly. The
preview stays selected when you move away; the branch selector and **Cut here**
remain available for keyboard operation. Empty clicks do not cut anything.
After the cut is saved, the detached branch and its leaves fall behind the taskbar.
Reduced motion or disabled animations skip this effect. Click **Prune** again or
press Esc to put the scissors away.
**Trim to pot** cuts all vines after confirmation. A cut can be undone for
30 seconds; healthy cut stems produce new shoots after six biological hours.
Drag the pot or the grip below it with mouse or
touch to reposition the plant. The pot can be dragged all the way down to the
bottom edge of the screen, so the plant may stand over the dock. A short click
or tap on the pot opens care.
You can also focus the grip and use arrow keys to move the plant.

**Vacation** freezes growth and care, including while the desktop is closed.
End vacation to continue without catching up the paused time. Hiding the
foliage or disabling the widget only changes visibility: care continues.
Use vacation before a longer absence. All desktop Spaces and browsers share
one plant; pot placement is saved separately in each browser.

## Spider mites

The first outbreak starts after 6–48 hours of plant time, provided there
are leaves. The taskbar care dot and the care panel flag an infestation.
Three mites appear together. Their number doubles every ten minutes up to
96, spreading to nearby blades as space permits. After an hour, yellow and
brown spots appear and intensify for up to six hours. These marks are cosmetic.

Open **Magnifier** in the care panel for a 12× close-up. It starts on a mite
if one is present. Move over a leaf, drag a finger or use the arrow keys
with the tool focused. Moving close to a mite brings it into focus.
Press Esc or select **Magnifier** again to return to care. Inspection works
with read-only access, on healthy leaves and during vacation.

One press of **Spray can** treats the whole plant. The mites disappear when
the server confirms treatment. Existing spots fade over the next one to
six hours. Another outbreak can occur after 48–120 hours. Vacation pauses
both the outbreak and recovery.

## Runtime and persistence

- Existing local Three.js 0.187.0, loaded only with the widget. Botanical leaf textures on eight curved
  mesh variations, tapered stems, ceramic pot, moss, tendrils and seasonal flowers.
  Fruity light uses ivory ceramic; dark themes use graphite.
- One transparent canvas inside the workspace, above icons/widgets and below windows. The canvas
  reaches the viewport bottom, so a pot dragged down may overlap the dock; the dock and open
  windows stay above the foliage. Ordinary
  foliage is click-through. Scissors and the magnifier explicitly capture canvas input.
- A maximum of 64 branches, 36 nodes per branch, 960 sampled leaves and 80
  flowers. Stable sampling distributes leaves across the complete plant.
  Frame geometry is bounded below 320,000 triangles and 35 draw calls.
  This replaces the initial 150,000-triangle target to preserve curved leaves.
- The plant renderer uses a pixel ratio of at most 1.5 and four million pixels.
  It has no continuous animation loop. Instead,
  occasional three-second breezes render at most 30 FPS, followed by 22 seconds
  of rest. Reduced motion, disabled animations, vacation, death and hidden
  documents suppress breezes. Geometry rebuilds happen on state/viewport
  changes, never per animation frame.
- An independent transparent Canvas 2D layer draws mites and spots over
  the foliage. Only visible live mites need a recurring animation timer.
  The magnifier samples the same blade textures at high resolution and uses
  the same poses as the desktop. Reduced motion and disabled animations retain
  a still, interactive magnifier.
- Without WebGL, or after context loss, Canvas 2D uses the local atlas baked from
  the same botanical textures and procedural models. Care and pruning use the same state and geometry.
- A successful cut captures only the complete removed geometry, including
  offscreen foliage, into one temporary canvas capped at four million pixels
  and animates its fall for 1.5 seconds without a renderer loop. Completion,
  undo, hiding, resize, dragging, context loss and disposal release the canvas.
- Versioned JSON in existing SQLite `desktop_meta`, key `leafy.state.v1`.
  The saved record holds `schema_version`, `generation_version`, `seed`,
  `revision`, `age_hours`, `growth_hours`, `last_simulated_at`, `moisture`,
  `nutrients`, `vitality`, `dead`, `vacation_at`, `infested_hour`,
  `sprayed_hour`, `branches`, `next_branch`, `undo` and `receipts`.
  No new database, cron job, LLM request or external notification.
- `GET /api/desktop/plant` computes the current snapshot without storing a
  simulation update. `POST /api/desktop/plant/actions` advances time and commits
  one action atomically, respecting desktop write permissions and read-only mode.
- Actions include `replant`, `water`, `fertilize`, `spray`, `prune`, `trim`, `undo_prune`,
  `vacation`. Requests include `action_id` and `revision`. The most recent
  32 action receipts prevent repeated writes; stale revisions return HTTP 409
  with a fresh snapshot. A pending failed action is retried with the same ID.
- The optional `infested_hour` and `sprayed_hour` fields keep existing v1
  saves compatible. The server computes `pests` (seed, count and spot level)
  and schedules `next_update` at each hatch or the next hourly tick.
- Server UTC owns biological time. Pauses and partial hours survive reloads.
  Negative clock differences are ignored. Unattended simulation stops at
  death, so arbitrarily long absences require bounded work.
- Existing `plant_changed` desktop events refresh visible clients; reconnects
  and visibility restoration also fetch the current state. No plant state is
  written into the ordinary widget config.

## Artwork and checks

The original transparent, four-leaf texture sheet is
`ui/img/leafy/leaves-natural.png`, generated with the built-in Imagegen tool.
Its full authoring prompt is retained in `ui/img/leafy/leaves-prompt.txt`.
The renderer derives each blade's bounds and petiole attachment from its alpha
channel, locates the actual transparent gutters and repacks the blades with
16 pixels of padding before applying eight gently curled and twisted meshes. Seeded variation
changes each leaf's proportions, size, tilt and petiole length without flickering
between state updates. Leaf edges, small veins and mottling come from the local
texture; dry leaves retain their detail while losing green pigmentation.
Procedural models remain in `ui/js/desktop/leafy/renderer.js` and `geometry.js`.
Icons are original AuraGo SVGs. No remote assets are required.
The eight-cell, transparent 1024×512 fallback atlas contains four leaf poses,
graphite and ivory pots, and two flower colors.

Rebake the atlas explicitly after artwork changes, then run runtime tests in a
separate invocation against the new image:

```powershell
$env:AURAGO_RUN_BROWSER_SMOKE='1'
$env:AURAGO_LEAFY_BAKE='1'
go test ./ui -run '^TestDesktopLeafyGraphicsBrowser$' -count=1 -v
Remove-Item Env:AURAGO_LEAFY_BAKE
go test ./ui -run '^TestDesktopLeafyRuntimeBrowser$' -count=1 -v
go test ./internal/desktop ./internal/server -run Leafy -count=1
node scripts/build-ui-bundles.js --check
```

Browser screenshots and measurements go to ignored `reports/leafy/`.
The graphics test covers four ages, wilting, death and ivory ceramic. The real
desktop test covers three themes, 1920×1080, 1366×768, narrow touch layout, DPR 2,
pruning/undo, mite motion, magnification, spraying, vacation, hiding, remounting,
Spaces, context loss and idle rendering.
Wall-clock simulation tests cover a year of care, long neglect, partial-hour
vacations, recovery, persistence, retries and concurrent actions.

Build a matching resource set and binary as described in
[web-assets.md](web-assets.md), and validate with `--check-assets` before installing.
