# Homepage Studio

## Purpose

AI-powered website builder with live preview, page editor, media and publication.

## Ownership

- Files in `ui/js/desktop/apps/`: `homepage-studio*`. Styles in `ui/css/`: `desktop-app-homepage-studio*.css`.
- Related guides: `internal/tools/AGENTS.md`, `internal/server/AGENTS.md`.
- `homepage-studio.js`, its preview, sites, history, designs, annotate,
  newpage, blocks, canvas, inspector, workspace, templates, gallery, publish and builder modules - Homepage Studio
  workbench: assistant chat with suggestion chips, preview-first viewport
  with device switcher and fullscreen, Sites inspector (drift badges,
  deployments, reconcile) and History inspector (search/filter/pagination,
  shell-dialog deletes). URL validation and the iframe sandbox contract stay
  pinned in `homepage-studio.js`. Local webhost name fallback uses
  `homepage_studio.default_name`; chat-stream failures and the
  missing parser throw reuse `desktop.chat_request_failed`. Exposes `window.HomepageStudioApp` plus
  `HomepageStudioPreview`/`HomepageStudioSites`/`HomepageStudioHistory`
  factories.

## Local Contracts

### Texts and formats

- Homepage Studio local webhost name fallback uses
  `homepage_studio.default_name`. Do not hardcode English `Homepage`
  there.

### App theme bridge

- Homepage Studio preview letterbox (`.vd-hp-preview-zone`) and the website
  paper panel (`#f8fafc`) stay work surfaces; chrome uses `--hp-*` aliases
  mapped to `--vd-theme-*`. Icon filters stay light/dark aware. History type
  colors stay semantic.

### Homepage Studio managed website evidence

- Render locations, provenance, check timestamps and grouped automatic reasons from the shared managed-site model. Escape all ledger strings and retain the safe URL filter.
- Stored URLs do not prove liveness; render explicit target state. Stopped targets, server-loopback URLs and remote filesystem paths are display text. Keep Homepage labels translated in all sixteen Desktop locales.

## Work Guidance

- Keep Homepage Studio split across `homepage-studio.js`,
  `homepage-studio-preview.js`, `homepage-studio-sites.js`, and
  `homepage-studio-history.js`; do not fold the preview chrome, sites, or
  history panels into the main app file. Load preview, sites, history,
  designs, annotate, newpage, blocks, canvas, inspector, workspace, templates,
  gallery, publish and builder before the main app.
- `homepage-studio.js`, `homepage-studio-preview.js`,
  `homepage-studio-sites.js`, and `homepage-studio-history.js` implement
  Homepage Studio as a preview-first workbench: slim header (brand, status
  pill with server/fallback/tunnel state, target selector, panel toggles),
  main grid `[chat | splitter | preview | splitter | inspector]` with
  explicit tracks, collapsible/resizable chat and inspector panels, a
  floating viewport chrome (URL pill, desktop/tablet/mobile device
  segmented, refresh, external, fullscreen), a site/drift pill and an
  agent-busy pill with elapsed time, and an inspector with Sites (managed
  site cards, drift badges, deploy targets/deployments/remote observations,
  reconcile) and History (search, type filter, offset pagination) tabs.
  The welcome hero offers localized prompt suggestion chips.
- Homepage Studio chrome uses the shared `--vd-theme-*` materials and Desktop
  accent in `css/desktop-app-homepage-studio.css`. Keep panels, empty/loading
  previews, controls and history badges legible in Standard and Fruity light/dark;
  keep the loading label hidden from layout and accessibility until an iframe
  navigation actually starts, then hide it again on load or preview removal;
  avoid a separate gradient palette. The website iframe retains its own colors.
- Homepage Studio exposes `window.HomepageStudioApp = { render, dispose }`;
  every window instance owns its AbortControllers, busy/persist timers,
  listeners, and sub-module instances and must release them in `dispose`.
  Workbench state persists per `windowId` under
  `aurago.desktop.homepage.draft.<windowId>` (target, device, panel
  widths/collapse, inspector tab, history filters, selected site).
- The manual Homepage Studio page builder works without an agent, provider,
  container or publication. Its modules are IIFEs on `window.HomepageStudio*`,
  loaded in the order of `core/module-loader.js`: icons, free, snap, style,
  blocks, canvas, overlay, drag, arrange, inspector, controls, workspace,
  layers, presets, sections, media, drafts, templates, gallery, publish,
  palette, builder, then `homepage-studio.js`. Keep every desktop JS file
  below the 1100-line budget (`ui/desktop_js_line_budget_test.go`).
  `homepage-studio-drag.js` is the largest at 1057 lines; split it before
  adding gestures.
- Model and pure layout. `homepage-studio-blocks.js` owns the document model,
  validation, the static renderer, `serialize` and `parse`. Never mount
  imported markup or trust its digest. `homepage-studio-free.js` owns frames,
  reading order, the automatic phone layout (`flow`), `compile` to CSS grid,
  `fontSize`, `materialize`, `findSpot`, align/distribute and `toFree`.
  `homepage-studio-style.js` owns the CSS of the extended design keys, shapes,
  masks, edge shapes and the burger menu. `homepage-studio-snap.js` owns move
  and resize snapping. `homepage-studio-icons.js` is generated by
  `scripts/gen-homepage-studio-icons.mjs`; the icon ids are append-only because
  saved pages name them. Invariants: format stays "AuraGo Builder v1"; old v1
  pages stay byte-identical (`parse` re-serializes and compares, the `styles`
  constant and the output of pages without new features do not change, new CSS
  only when used); `parse(serialize(page))` must equal the page for every new
  feature; `serialize` numbers image data in render order, which for a free
  section is reading order and can differ from array order; the exported page
  has no scripts and no editor markup (no `data-block`, no editor classes or
  controls); frames are `f:{d,t,m}` integer `[x, y, w, h]` in the pixels of
  their reference width (`d` = section width, `t` = 720, `m` = 350), and an item
  without `f.t` uses the desktop frame scaled on tablet; colours are `#rrggbb`
  or `@paper`, `@ink`, `@accent`; fonts are only appended; no new tags, and no
  attributes beyond the `validStudioPage` list; never write key, secret,
  password, pin, token, auth or credential followed by `:` or `=`.
- Canvas, overlay and gestures. `homepage-studio-canvas.js` owns the paper (a
  shadow DOM host with keyed patching and a blob image cache), device width,
  zoom, the coordinate conversions (client to paper to design pixels, through
  `getBoundingClientRect().width`) and inline text editing.
  `homepage-studio-overlay.js` draws everything over the paper unscaled:
  selection, handles, guides, distance labels, section bar, quick bar and "+"
  buttons. Keep the collapsed "+" centered. On hover or keyboard focus,
  show the section label once on an opaque theme surface over the page.
  `homepage-studio-drag.js` owns every pointer gesture in one state
  machine (idle, armed, active, idle); every exit goes through `cleanup()`.
  Block gestures use pointer events. HTML5 drag and drop is only used for
  image files from the operating system. Thresholds: 4 px for mouse, 8 px for
  touch, 350 ms hold, 6 screen px snapping. Escape, pointercancel, a lost
  pointer capture and a hidden tab cancel the gesture and restore the
  previews. A window losing focus only releases the modifier keys and does
  not cancel; this is deliberate. A gesture first finishes a pending canvas
  layout (`canvas.settle()` before the start point is read); a size change
  during a running drag still cancels it. Verify
  `TestHomepageStudioDragAfterResizeBrowser`. Rotation snaps within 4 degrees of 0, 90,
  180 and 270, and in 15 degree steps with Shift. A locked item is not dragged. Live
  preview equals drop: an element's rectangle before the drop equals its
  rectangle after the redraw, and a drop moves no other element.
  `homepage-studio-arrange.js` owns the model commands: drops, conversion of
  structured sections (`Arrange freely`), click insertion, order, group, lock,
  align, clipboard, keyboard shortcuts, the context menu and the shortcut
  help. Each public command is one `ed.commit` and leaves a page that
  `serialize` accepts. The first manual change on tablet or phone first
  materializes the automatic layout, then shows the `madeManual` notice.
- Commit protocol (`homepage-studio-builder.js`, `commit`). Options: `merge`
  (consecutive commits with the same key within 900 ms share one undo step),
  `mode` (`control`, `inline`, `format`, `settle`), `amend` (replace the current
  step without a new one, used by scrubbing and settling) and `settle`. After
  a commit the canvas measures the auto items of the changed free sections and
  stores their real heights, in one amended `settle` commit. Loading never
  settles, so opening a page never makes it dirty. Gestures make no model
  change while they run. History keeps 200 structural clones that share
  immutable strings. The builder also owns state (`paths`, `slot`, `group`,
  `device`, `zoom`), the 2 MiB page limit, keyboard routing (`arrange.keydown`
  first, then Ctrl+S, Ctrl+Z, Ctrl+Y), load and save through the Desktop
  `homepage/studio-page` alias, HTML download and import, close and logout
  guards, and disposal of every sub-module. Preserve edits on conflict. Keep
  editor-only controls out of the website. Apply optional design overrides and
  validated inline text ranges in the shared renderer. Keep the original
  vertical `focal` output when horizontal `focalX` is absent.
- `homepage-studio-inspector.js` owns the property panels for a free section,
  free items, a block inside columns, a structured section and the page.
  `homepage-studio-controls.js` owns the markup and binding of number fields,
  sliders, segmented buttons, switches, the colour popover and the focal pad.
  Every control writes through `ed.commit` with its own merge key. Number
  fields are clamped to `B.limits` and `St.limits`. Colour fields offer the
  theme tokens and the colours in use on the page. Keep text plain and use
  validated UTF-16 ranges for formatting.
- `homepage-studio-layers.js` owns the layers tree, `homepage-studio-palette.js`
  the element tiles, `homepage-studio-sections.js` the section library (23
  presets in eight categories; thumbnails are scaled shadow frames painted
  lazily) and `homepage-studio-presets.js` the preset data (pure: free sections
  on a 12-column grid over 1120 px with 24 px gutters, theme tokens only).
  Presets insert through `arrange.insert`, so they adopt the page colours and
  fonts. `homepage-studio-workspace.js` owns the side panel tabs (Blocks,
  Layers, Checks), the page checks, the clipboard helpers and the ZIP writer.
  Keep copies window-local. Check all saved pages through the same versioned
  read API before bundling them with the current draft. Fail the whole archive
  on unreadable pages. Verify `TestHomepageStudioSitesBrowser` with an isolated
  registry, real page writes, archive extraction and desktop, tablet and phone
  rendering.
- `homepage-studio-templates.js` owns the 20 localized page recipes.
  Use the shared workspace check for example mail links in checks and
  publication review. Replace the active page's samples as one undo step.
  Both quick starts must have one H1. Preserve old split block defaults.
  `homepage-studio-gallery.js` renders thumbnails and device previews with
  the shared renderer. Keep the 21 original ImageGen WebPs under
  `ui/img/homepage-studio/templates/`. Embed the selected artwork in ordinary
  blocks without provider calls or external URLs. Preserve the two quick
  starts, the current file and version, confirmation before replacement
  and single-step undo. Verify `TestHomepageStudioTemplateCatalogue` and
  `TestHomepageStudioTemplatesBrowser`. Set `AURAGO_HOMEPAGE_TEMPLATES` to
  an existing private output directory for the gallery screenshots and
  separate ZIP archives of standalone pages and their desktop/phone previews.
- `homepage-studio-publish.js` owns manual destination selection and review
  through the Desktop `homepage/studio-publish` alias. Share the ZIP page
  collection and checks. Only the final confirmation may save a draft and
  submit the reviewed versions. Never submit twice, request credentials or
  publish from normal save, session actions or chat. Cancel stale site lists
  and dismiss on policy revocation. Verify `TestHomepageStudioPublishBrowser`
  with optional `AURAGO_HOMEPAGE_PUBLISH` for desktop and phone screenshots.
- `homepage-studio-media.js` owns the image picker: upload (PNG, JPEG or WebP
  up to 24 MiB, resized to at most 1500 px and stored as WebP), the server
  gallery through `GET /api/image-gallery` (only the same-origin folders in
  `GALLERY_PATH` are listed), the focal point mode, the optimiser and the size
  meter. The checks panel (`homepage-studio-workspace.js`, `data-optimise`)
  offers `Optimise images` when the pictures are heavy; the footer shows the
  page size. The optional AI dialog uses the Desktop `homepage/studio-image`
  alias. Probe availability locally, generate on explicit request only and
  insert into the picked slot after preview. Keep prompts and gallery URLs out
  of the page. Abort on cancel, policy revocation and disposal.
- `homepage-studio-drafts.js` owns local draft recovery in IndexedDB (database
  `aurago.homepage`, store `drafts`, format 1). Each open document owns a
  separate record with its base file version. Write nonempty imports and
  new documents immediately, debounce edits for 1.5 s and flush on switch.
  Prune inactive drafts after 30 days or above 20 records. Validate through
  `B.parse(B.serialize(...))`. Invalidate offers on any revision change.
  Adopt only after acceptance, open unknown or changed bases as a new site,
  and clear only the saved document's record. List unsaved subpages in the
  picker without adding them to the server inventory. Check the recovery
  and switch scenarios in `TestHomepageStudioRecoveryBrowser`.
- Homepage Studio URL validation and preview sandboxing
  (`safeExternalURL`, `firstPreviewURL`, `homepageStatusPreviewURL`,
  `updatePreviewUrl`, `showPreview`, `refreshPreview`; iframe
  `allow-scripts allow-forms` + `referrerPolicy no-referrer`, never
  `allow-same-origin`) stay in `homepage-studio.js` — they are pinned by
  `ui/security_lint_test.go` and must not move into sub-modules.
- `homepage-studio-preview.js` (`window.HomepageStudioPreview { create }`)
  owns the preview chrome **and the workbench layout**: the device switcher, the
  fullscreen control, the panel splitters (pointer drag, double-click collapse,
  ArrowLeft/ArrowRight), the collapsed state, and the scaled device viewport
  (the previewed page renders at the real device width — desktop 1280 px, tablet
  768 px, mobile 390 px — and is scaled into the pane through
  `.vd-hp-preview-frame`, `--hp-device-w`, `--hp-device-h`,
  `--hp-device-scale`); the sites panel
  (`window.HomepageStudioSites { create, DRIFT_KEYS, driftStatus, targets }`)
  owns the site cards, the drift enum and the deployment target collection
  (`targets.collect/add/normalize/external`), and the history panel
  (`window.HomepageStudioHistory { create }`) receives their dependencies
  via a deps object like `NoisemakerLibrary`. Commit a selection only with
  matching site details, clear removed sites and ignore superseded design
  requests. Keep the chosen preview target scoped to its site and provider
  by target ID. Prefer production when no choice exists.
- `homepage-studio-annotate.js` (`window.HomepageStudioAnnotate { create,
  hitTest, overlapping, normalizeBox, tabOrder, composeMessage,
  annotationPayload, cropLayout, MAX_MARKS }`) owns annotate mode. It injects
  the toolbar button (`data-hp-annotate`), the snapshot layer inside
  `.vd-hp-preview-frame` (scaled with the device), the mode bar and the mark
  popover on `.vd-hp-preview-panel`, and the mark chips before the chat form;
  styles live in `css/desktop-app-homepage-studio-annotate.css`. Snapshots come
  from `POST /api/desktop/integrations/homepage/annotation-snapshot`
  (`internal/server/homepage_annotation_handlers.go`, capture in
  `internal/tools/homepage_annotation_capture.go`). The client sends site id,
  target, path, viewport and `preview_url` (the URL its iframe shows). The
  server uses `preview_url` only for deployed targets, and only when it matches
  a URL registered for a managed site; otherwise it answers
  `preview_unavailable`. The capture Chrome runs through a per-capture filtering
  forward proxy (`internal/security/capture_proxy.go`, `--proxy-server` and
  `--proxy-bypass-list=<-loopback>`). The proxy dials only the local preview
  origin `127.0.0.1:<WebServerPort>` directly and checks every other destination
  with the SSRF rules. It caps 16 concurrent connections, 600 connections and
  64 MiB per capture. The browser and the proxy come from `security.LaunchEgressBrowser`, which adds a path check and fail-closed handling. Captures use a
  desktop-style viewport at every width (`Mobile: false`). Keyboard: Tab and
  Shift+Tab step through `tabOrder`; Tab past the last element goes on to Path,
  Recapture and Done, Shift+Tab before the first element leaves the snapshot,
  and neither wraps. Escape closes the popover, then the mode, and stops
  propagation so the studio's Escape handler does not run. `takeForSend` returns
  the message with the localized "Marks:" list (user comments only),
  `context.annotations` (element details, rendered as untrusted external data by
  `buildHomepageStudioAgentContext`) and `context.image_base64` (numbered crops,
  at most 1000 × 1600 px and 1.4 MB of base64, below the 2 MiB chat body limit).
  If the image cannot be used (too large, a provider that needs public image
  URLs, or a failed vision fallback), the turn is still sent and the prompt says
  so. On a text-only provider, the vision-fallback description of the marks
  image enters the prompt only as untrusted external data
  (`homepage_image_analysis`). Marks are not part of the draft. They are
  dropped when the target changes, and for a deployed target also when the site
  or the preview URL changes. The site pill renderer lives in the sites module
  (`renderSitePill`), which keeps `homepage-studio.js` under the 1100-line
  budget.
- Homepage Studio accessibility contract: the chat log is a transcript, not a
  live region — it carries `aria-busy` and **no** `aria-live`; a dedicated
  `role="status"` node announces the finished message, the agent start and the
  agent completion exactly once; the elapsed counter stays `aria-hidden`. The
  inspector tabs are a `role="tablist"` with `role="tab"` children, arrow-key
  navigation and a roving `tabindex`; the site list is a `role="listbox"` with
  `role="option"` cards that keep the keyboard focus across re-renders; the
  preview iframe always carries a `title`; the panel splitters expose
  `aria-valuenow`/`aria-valuemin`/`aria-valuemax`; the device switcher is a
  `role="radiogroup"`.
- Homepage Studio uses container queries for its resizable app window. At
  workbench widths up to 860 px, panels stack and scroll; at preview-zone
  widths up to 560 px, the preview URL and controls stack and wrap within the
  zone. Keep device, refresh, external and fullscreen actions reachable. Verify
  bounds and keyboard focus at 390 px and 430 px in
  `TestHomepageStudioWorkbenchBrowser`.
- The shared translator `t(key, params)` treats its **second argument as a
  placeholder map**, so a string fallback never applies. Homepage Studio uses
  the local helper `tr(key, fallback)` (defined in `homepage-studio.js`, handed
  to the sub-modules through the deps object) for every dynamically built key
  (`homepage_studio.sites_drift_*`, `history_type_*`, `history_filter_*`,
  `sites_origin_*`, `sites_target_*`, `sites_outcome_*`).
- Homepage Studio honors `context.readonly` (composer, suggestion chips,
  reconcile, and history delete disabled). Destructive history deletes use
  the shell `confirmDialog` passed by `menus-and-routing.js`; native
  `alert`/`confirm`/`prompt` are forbidden in all four modules.
- Homepage Studio loads its site list on opening and after chat completion;
  target/status refreshes reuse the sites panel's cached selected detail instead
  of issuing a second list request.
  Preview targets belong only to the selected website and provider; inactive
  targets and failed deployments cannot be revived through history fallbacks.
  A stored cloud URL has unknown reachability. Local `local_preview` failure or
  a different saved project falls back to the selected site's static project
  preview when available. Label it separately from publication and disable live
  annotations on that preview. An empty viewport frame must not cover the
  empty-state guidance. Refresh rechecks status, and stale requests cannot repaint
  a newer selection. Site actions and inspector tabs wrap within narrow panes. Verify
  `TestHomepageStudioFailedLocalPreviewBrowser` and Homepage Studio target tests.
  The `not_deployed` badge means publication of the current version is unconfirmed
  in the ledger; it must not claim that no external website exists.
- Homepage Studio visible UI strings use `homepage_studio.*` keys in all
  16 `ui/lang/desktop/*.json` files. The local webhost name fallback
  uses `homepage_studio.default_name`. Chat-stream failures reuse
  `desktop.chat_request_failed`.

## Verification

- Tests. `node scripts/test-homepage-builder.mjs` runs the pure modules (icons,
  snap, style, free layout, page model, renderer) under `node:vm`: grid
  compile, automatic stack, snapping, byte identity of old pages and the round
  trip of new ones. Run the Go guards with `go test ./ui -run HomepageStudio`.
  The browser tests need `AURAGO_RUN_BROWSER_SMOKE=1`:
  `TestHomepageStudioBuilderLocales` (every `homepage_studio.builder_*` key in
  all 16 locales, and the module order) and `TestHomepageStudioBuilderBrowser`.
  `TestHomepageStudioFreeEditorBrowser` in
  `ui/homepage_studio_free_editor_browser_test.go` covers the real-mouse flow
  of the free editor (placement, snapping, drop accuracy, Escape,
  multi-selection, undo as one step, manual phone frames, export equal to the
  canvas at 1280, 768 and 390 px).
- `go test ./ui/ -run TestDesktopHomepageStudioFallbackI18n`
- Verify Homepage source/locale tests and the deterministic browser timeline fixture.

## Child DOX Index

None.
