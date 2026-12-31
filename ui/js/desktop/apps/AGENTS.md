# Desktop App Modules - Child DOX Contract

## Purpose

This subtree owns built-in virtual desktop app modules. Most are loaded lazily by
`ui/js/desktop/core/module-loader.js`; others, such as Calendar,
Editor and Quick Connect, are part of the main shell bundle listed in `scripts/build-ui-bundles.js`.

This file holds the rules that apps share and the index of the app guides. The contracts of each app are in its own guide.

### Which guides to read

1. Read this file.
2. Find the files you will change in the Child DOX Index and read the guide of each matching row. An app's stylesheets
   (`ui/css/desktop-app-<app>*.css`), texts and tests belong to the same row as its scripts.
3. Stop there. The guides of the other apps do not belong to your chain.

## Ownership

Owned by this subtree. Backend integration lives in `internal/server/` and app
registration lives in `internal/desktop/types.go`.

- Every app has one guide: `ui/js/desktop/apps/<app id>/AGENTS.md`. The app id is the key in `module-loader.js` and in
  the registration, also when the scripts carry another prefix (`system-world` for `sysworld*.js`). The folder exists for the
  guide even when the scripts are flat files beside it. The index names the few exceptions.
- What concerns one app goes into its guide, never into this file. This file takes a rule only when it holds for all apps or
  for a helper that several apps share.
- A new app gets its guide and its index row in the same change. `AGENTS.md` is git-ignored, so add a new one with
  `git add -f`.
- The desktop shell (windows, spaces, widgets, sounds, dialogs) is not an app: `../core/AGENTS.md`.

## Local Contracts

### Loading and menus

- Built-in app load order is defined in `ui/js/desktop/core/module-loader.js`.
- `ctx.setWindowMenus` owns the native per-window menus. When a narrow titlebar has more than five menus, show the translated `desktop.menu_all` entry with every full menu name in its nested list; keep the original action routing and shortcut registration. Verify the 390 px windowed and maximized Writer path in `TestDesktopAuroraBrowser`.

### Unsaved state and logout

- Apps with unsaved state register `ctx.registerSessionAction(windowId, {inspect, decide, save})` for two-stage shell logout. `inspect()` is pure and returns `{dirty, revision, label}`; revision covers document identity and editable content, not merely a resettable counter. `decide(snapshot)` uses `ctx.decideSessionAction` and returns `save`, `keep` or `cancel` without saving/discarding/cleanup. `save(expectedRevision)` returns `{revision: expectedRevision}` only after persistence acknowledges that same content and `inspect().dirty` is false. Keep means no operation and must never delete a previously saved draft. Preserve existing direct-close guards; shell disposal unregisters participants. Mailer extracts its guard and participant into `mailer-session-actions.js`, loaded before compose. The native text Editor shares its dirty tracking with direct close and logout.
- Logout inspection includes pending cell/form/note inputs before debounce or blur. Committing those same values, acknowledging a server save, and generating derived artwork do not count as new user edits. A later input or document switch still invalidates preparation. Untitled documents use the existing Save As flow; cancelling that picker or failing a write keeps the document and its recovery draft open.

### App theme bridge contract

- App materials. An app paints its structural regions from the `--vd-mat-*`
  tokens of the active theme, with its old value as the fallback, for example
  `background: var(--vd-mat-side, var(--ss-panel));`. The roles are canvas (app
  root and work area), bar (headers, toolbars, tab and status bars, rulers),
  side (sidebars, libraries, inspectors), card (cards, tiles, dialogs), well
  (recessed editors, lists, tables), field (inputs), btn and primary (buttons),
  selected and hover (selection), and heading, label and divider (type and
  rules). The adoption rules, the vocabulary and the test list are in
  `documentation/desktop-themes.md` (App materials). Skins with their own palette
  stay out of the material layer and read no `--vd-mat-*` token: the Radio receiver
  (`radio.css`), RTL-SDR, ESPSDR, TeeVee (`teevee.css`), Galaxa (`galaxa-deluxe.css`),
  Retro Games, Minigolf (its `--mg-*` aliases read the `--vd-theme-*` bridge
  tokens) and the Home Assistant switchboard
  cabinet (`ha-switchboard.css`). `desktop-app-common.css` forces no role on the
  regions that apps paint themselves: every app paints its own bars, sides, fields,
  buttons, cards, dialogs and roots in its own stylesheet, so its role wins. The file
  keeps a zero-specificity `:where()` default for those regions (the text colour, and
  the border colour of the whole-app containers and chips), a field fallback for plain
  inputs in the dialog roots, the modal overlay backdrops (`!important`), the alias
  groups of the apps that map their own tokens (`--cam-*`, `--cs-*`, `--nc-*` and
  similar, `!important`), the SDK toast (`.ad-toast`) as a card (`!important`), and
  shared geometry: toolbar padding and gap, control height and button type. Generic
  `.vd-toolbar` and `.office-toolbar` take the bar material.
  Do not add a selector of an app that paints itself to a bridge group, the
  app's role would lose. New apps adopt the tokens the same way, and
  `TestDesktopAppMaterialsAdoptedByApps` (`ui/desktop_app_materials_test.go`)
  fails for every stylesheet that `commonAppStyles` or `DESKTOP_APP_ASSETS` loads and
  that reads no `--vd-mat-*` token, unless it is listed in `desktopAppMaterialsExempt`
  (vendor CSS, the theme-independent skins above, `go2rtc-source-form.css` with no
  painted region). Kaggle, the QR dialog and the GOG source panels adopt the tokens.
- Everyday apps Writer/Sheets, Todo/Calendar, Settings, Calculator, Chat, File
  Manager, Mission Control, Software Store, Gallery, Notes,
  Viewer, Looper, Cheater, People, Launchpad, Zipper, Pixel, Log Viewer,
  System Info, Pet Picker, Personal Radio (the Radio receiver skin, `radio.css`,
  stays out), Camera, Code Studio, Network Cameras,
  Noisemaker, Live Speech, Homepage Studio, Game Maker, OpenSCAD, the Webamp
  launcher, Chess chrome, Nasscad, Mailer and Infra paint from `--vd-mat-*` (see the first bullet) and read `--vd-theme-*` for chrome,
  panels, controls, borders, and shadows. Infra's two stylesheets are held to that by a Node guard in
  `scripts/test-infra-ui.mjs` (spec §12): no hex or literal colour functions outside `color-mix()`, no named colours, no
  `--vd-font` (use `--vd-font-ui`), no uppercase or monospace labels, no `[data-theme…]` selectors, and every `transition` or
  `animation` sits inside `@media (prefers-reduced-motion: no-preference)` on selectors that start with
  `body:not([data-animations="false"])`.
- Fixed accents: an app that paints text on the raw accent exposes a root
  token that a fixed-accent skin overrides in an App tokens rule of its
  skin file (`.vs-app` `--vs-accent-strong`/`--vs-accent-hover`); Code Studio
  takes `--vd-accent-contrast`; Mission Control
  mixes `--mc-accent-ink` (30 % accent) and `--mc-danger-ink` (60 % danger,
  45 % under `[data-scheme="light"]`) with `--vd-text` instead and needs no
  skin rule.
- Standard and Fruity neutrality: a re-key of their shell tokens (the core tokens in `desktop-base.css` and the `--vd-theme-*` bridge in `desktop-shell-overrides.css`) must keep every `reports/desktop-audit-browser/` screenshot from `TestDesktopAuditAppearanceBrowser` pixel-identical. The app material sets in `css/desktop-materials.css` decide how app interiors look in Standard and Fruity, so a change there is a visual change: review it with the survey harness (`reports/desktop-app-materials-2026-10-31/`) instead of the pixel check.
- Apps read the colour scheme from `document.body.dataset.scheme` (`light` or `dark`), never the theme id, and observe `data-scheme` together with `data-theme` and `data-fruity-mode` to re-theme live (Code Studio editor, CYD Creator code, Layerling, Leafy). The Fruity check (`dataset.theme === 'fruity'` with `fruityMode`) is only a fallback for harnesses that set `data-theme` directly. Verify `TestDesktopThemeRegistryShellUsesCapabilities`.

### Shared texts and errors

- OpenSCAD, Homepage Studio, and the first minute of Noisemaker elapsed time use
  `desktop.noisemaker_progress_elapsed` with `{{seconds}}`. Noisemaker switches
  to the library's minutes and seconds formatter after that. Do not
  hardcode `s` there. OpenSCAD `t` stays key-only; interpolate via
  `ctx.t`.
- `renderAppError` shows `desktop.app_error_title` plus `err.message` or
  `desktop.app_error_fallback`. Do not hardcode English `Error` there.
- Calendar, Todo, and Gallery empty-state load failures use
  `desktop.load_failed`. Do not dump raw `err.message` there.
- Missing Agent Chat / Live Speech renderers use
  `desktop.app_error_renderer_missing` with `{{app}}`. Do not hardcode
  English "renderer is not loaded" strings.
- Agent Chat and Live Speech missing-host throws reuse
  `desktop.load_failed`. `renderAppError` may show that localized
  message. Do not hardcode English `Desktop chat window content is
  not available` or `Live Speech window content is not available`.
  Agent Chat uses `desktopText(key)` with no second argument. Live
  Speech `text` stays `(key, fallback)`; call this key without a
  fallback.
- Agent Chat generic request errors use `desktop.chat_request_failed`.
  Homepage Studio chat-stream failures reuse the same key, including
  the missing stream-parser throw. Chat live-stream fallbacks use
  `desktop.chat_live_stream`. Unknown document-format badges use
  `desktop.chat_document_format_unknown`. Do not hardcode English
  `Request failed`, `Chat stream parser not loaded`, `Live stream`,
  or `FILE` there.
- Viewer and Sheets missing print-frame errors use
  `desktop.print_failed`. Viewer still prefixes `viewer.error`
  plus the throw message. Sheets notifies and returns.
  Call `t(key)` with no fallback string. Do not hardcode English
  `print frame unavailable`.
- Leave File Manager and OpenSCAD byte formatters unchanged.
- Quick Connect device-list, generated-app host, and People content
  empty-state load failures reuse `desktop.load_failed`. Do not dump
  raw `err.message` there.

### Email exports

- First-party file producers/viewers register `AuraDesktopEmail.attach(windowId, toolbar, getOptions[, scope])`. The main-bundle owner is `core/email-export-runtime.js`; app contexts also expose `emailExport`. Store apps and Tresor are excluded. A scoped dialog binding must dispose with its dialog. Native modal dialogs pass `dialogHost` so format/setup choices remain in their active focus scope; QR closes through `onHandoff` after the Mailer owns the files, or `onSetup` after explicit settings navigation.
- The shared toolbar control is an envelope icon. `desktop.email_export` and `desktop.email_preparing` stay its accessible name and tooltip; format and setup dialogs keep those strings as titles. EasyDrag's overflow menu keeps the label beside its mail icon.
- Apps supply formats and `createFiles(format, signal): Promise<File[] | false>`, preserving existing validation, loss warnings, editor snapshots, report revisions and source permissions. A false result means cancelled. Bind `key` to the active document/output and pass its lifetime signal. Do not implement sending in apps.
- The shared action checks fresh Mailer activation, Desktop readonly and send-capable accounts before export and before handoff. It opens a separate composer with empty recipients/body, consumes transient `exportFiles` exactly once, and uses the existing private draft upload queue. Send remains explicit; failed uploads keep Send blocked. Session snapshots must never contain export bytes.
- `AuraDesktopEmail.file/files` reads only existing same-origin authorized file endpoints with redirect refusal and bounded actual bytes; no server path/URL import API exists. `/api/desktop/mailer/state.attachment_limits` retains the existing per-file budget and 25 MiB outgoing aggregate cap.
- The format/coverage matrix and operator behavior live in `documentation/desktop-email.md`. Verify `node scripts/test-desktop-email.mjs`, `node scripts/test-desktop-email-adapters.mjs`, `node scripts/test-desktop-email-browser.mjs`, `node scripts/test-nasscad-browser.mjs`, `TestDesktopEmail*`, `TestMailerStateAdvertisesExistingAttachmentLimits`, and existing app/export suites. Browser fixtures must never enqueue mail.

### Printing

- Notes, Writer, Sheets and Viewer share `AuraDesktopPrint` from
  `core/print-runtime.js`. Set iframe sandbox before insertion to
  `allow-same-origin allow-modals`, never allow scripts; only the parent prints.
  `documentTitle` names a job: it goes on the frame's document and, while the job is open, on
  the page itself, because browsers take the proposed PDF file name from one of the two.
  Preserve sanitization, await fonts/images, bind the frame to its owner signal,
  and translate timeout errors at the caller. Browser regression:
  `TestDesktopPrintSandboxBrowser`.

### Media session

- `AuraDesktopMediaSession` owns OS media handlers/metadata. Registrations are
  owner-bound; disposal releases only that owner. Priorities are Personal Radio
  100, native Audio Player 60, WebAmp 50 and Radio/TeeVee/RTL-SDR 10. Metadata
  refreshes do not steal ownership. Radio direct streams use native no-CORS
  audio; background TeeVee playback remains intentional. No global volume control.

### Shared stickers

- The shared sticker catalog contains 100 stable IDs, ten categories and ten styles.
  Video Studio, Pixel and Mailer use versioned local 192px thumbnails and 1024px WebP originals under
  `ui/img/stickers`; originals load only on insertion. `assets/stickers/production.json`
  records the individual Imagegen prompts; `node scripts/build-stickers.mjs --check`
  checks the generated catalog, files and translations. There is no sticker REST API.

### App start logos

- Chibi Sensei and HomeDash use versioned `ui/img/chibi-sensei-home.webp` and `ui/img/homedash-home.webp` artwork below their scrollable project or dashboard cards. HomeDash signs the end of its gallery with it, behind the cards (`z-index: -1`), and uses the same logo in its first-run art slot.
- Quick Connect renders versioned `ui/img/quick-connect-home.webp` behind the idle console instructions. The console that replaces the boot screen owns the whole area during a session.
- The logos are decorative and pointer-transparent. Use an empty alt attribute and keep growable lists and console controls in the foreground.

## Work Guidance

- A local translation helper that prepends a prefix
  (`tr = key => ctx.t('desktop.gog.' + key)`) is registered in
  `desktopLocalI18nHelpers` (`ui/i18n_lint_test.go`) and called with literal
  keys. The static checks resolve those calls in every locale and skip the
  bare prefix. Verify `TestFrontend_StaticI18nKeysExistInEnglishBundle` and
  `TestDesktopUsedI18nKeysExistInAllLanguages`.
- Never add an app-owned file or folder chooser. A native file input opts in with `data-vd-picker="<appid>"` (plus `-title` and `-path`) or goes through `window.AuraDesktopFileDialogs.pickFiles`; the guard test `ui/desktop_file_input_picker_test.go` enforces it. A native input that must stay native (SSH key, certificate, camera, vault import, remote or file-manager upload) needs an allowlist entry with a reason. A save caller that asks about overwrite itself passes `confirmOverwrite: false`. See `../../../../documentation/desktop-file-picker.md`.
- Files exceeding 1100 lines must be added to `knownOversizedContinuations` in
  `ui/desktop_js_line_budget_test.go`; use the map there as the current
  source of truth for oversized continuation files.

## Verification

- Run `scripts/test-desktop-stickers.mjs` with the existing `PLAYWRIGHT_MODULE` /
  `PLAYWRIGHT_CHANNEL` overrides for browser checks; `TestDesktopStickerAssets` decodes
  every original and thumbnail, and `TestRenderBundledSticker1080p` performs an FFmpeg export.
- `AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run TestQRDialogWriterPixelBrowser -count=1`
  covers the shared real-core dialog and decodes QR media after native DOCX/ORA
  save/reopen, plus undo/redo, selection fencing, all sixteen locales and viewport
  cases. `node scripts/test-pixel-qrcode.mjs` covers raster insertion, bounds,
  readonly, document changes and disposal; `npm run test:pixel` includes it.
  Shared QR use and limitations are documented in
  [QR codes](../../../../documentation/qr-code.md).
- `go test ./ui/ -run TestDesktopFeeling`
- `go test ./ui/ -run TestVirtualDesktopFirstPartyJSFilesStayBelowLineBudget`
- `go test ./ui/ -run TestVirtualDesktopJSUsesSemanticChunkNames`
- `go test ./ui/ -run TestDesktopElapsedSecondsI18n`
- `go test ./ui/ -run TestDesktopLoadFailedI18n`
- `go test ./ui/ -run TestDesktopAppAssetsRegistry`
- `go build ./cmd/aurago`

## Child DOX Index

Paths are relative to this folder, except those that start with `internal/`. A name with `*` stands for all files with that prefix.

| App | App id | Files here | Guide |
|---|---|---|---|
| Agent Chat | `agent-chat` | `agent-chat*.js` | `agent-chat/AGENTS.md` |
| Aura Drift | `aura-drift` | `aura-drift*.js` | `aura-drift/AGENTS.md` |
| AuraGo DynDNS | `dyndns` | `dyndns.js` | `dyndns/AGENTS.md` |
| AuraGolf | `minigolf` | `minigolf*.js` | `minigolf/AGENTS.md` |
| AuraPinball | `pinball` | `pinball.js`, `pinball/` | `pinball/AGENTS.md` |
| AuraSaga | `aura-saga` | `aura-saga/` | `aura-saga/AGENTS.md` |
| Beyond | `beyond` | `beyond/` | `beyond/AGENTS.md` |
| Bluetooth | `bluetooth` | `bluetooth*.js` | `bluetooth/AGENTS.md` |
| Bookshelf | `bookshelf` | `bookshelf.js`, `bookshelf/` | `internal/bookshelf/AGENTS.md` |
| Calculator | `calculator` | `calculator.js` | `calculator/AGENTS.md` |
| Calendar | `calendar` | `calendar*.js` | `calendar/AGENTS.md` |
| Camera | `camera` | `camera*.js` | `camera/AGENTS.md` |
| Cheater | `cheater` | `cheater*.js` | `cheater/AGENTS.md` |
| Chess | `chess` | `chess*.js` | `chess/AGENTS.md` |
| Chibi Sensei | `chibi-sensei` | `chibi-sensei/` | `chibi-sensei/AGENTS.md` |
| Code Studio | `code-studio` | `code-studio.js`, `code-studio/` | `code-studio/AGENTS.md` |
| CYD Creator | `cyd-creator` | `cyd-creator*.js` | `cyd-creator/AGENTS.md` |
| Desktop shell | no app | `../core/`, `../sound/` | `../core/AGENTS.md` |
| Detective | `detective` | `detective*.js` | `detective/AGENTS.md` |
| Disk Management | `disk-management` | `disk-management.js` | `disk-management/AGENTS.md` |
| Docker Manager | `docker-manager` | `docker-manager*.js` | `docker-manager/AGENTS.md` |
| EasyDrag | `easydrag` | `easydrag*.js` | `easydrag/AGENTS.md` |
| ECalc | `ecalc` | `ecalc/` | `ecalc/AGENTS.md` |
| Editor | `editor` | `editor-filemenu.js` | `editor/AGENTS.md` |
| ESPSDR | `espsdr` | `espsdr/` | `espsdr/AGENTS.md` |
| File Manager | `files` | `../file-manager/` | `../file-manager/AGENTS.md` |
| FindIt | `findit` | `findit*.js` | `findit/AGENTS.md` |
| Forma Studio | `forma-studio` | `forma-studio*.js` | `forma-studio/AGENTS.md` |
| Fritz Deluxe | `fritz-deluxe` | `fritz-deluxe.js`, `fritz-tv.js` | `fritz-deluxe/AGENTS.md` |
| Galaxa Deluxe | `galaxa-deluxe` | `galaxa-*.js` | `galaxa-deluxe/AGENTS.md` |
| Gallery | `gallery` | `gallery*.js`, `planning-gallery-music.js` | `gallery/AGENTS.md` |
| Game Maker Studio | `game-maker-studio` | `game-maker-*.js` | `game-maker-studio/AGENTS.md` |
| Google account panels | no app | `gog-sources.js` | this file |
| HA Switchboard | `ha-switchboard` | `ha-switchboard.js` | `ha-switchboard/AGENTS.md` |
| HomeDash | `homedash` | `homedash*.js` | `homedash/AGENTS.md` |
| Homepage Studio | `homepage-studio` | `homepage-studio*` | `homepage-studio/AGENTS.md` |
| Icons and Fonts | `icons`, `fonts` | `appearance.js` | `appearance/AGENTS.md` |
| Infra | `infra` | `infra*.js` | `infra/AGENTS.md` |
| Kaggle | `kaggle` | `kaggle.js`, `kaggle-notebook*.js`, `kaggle/` | `kaggle/AGENTS.md` |
| Launchpad | `launchpad` | `quickconnect-launchpad-chat.js` | `launchpad/AGENTS.md` |
| Layerling | `layerling` | `layerling.js` | `layerling/AGENTS.md` |
| Linux (unkernel) | `unkernel` | `unkernel.js` | `unkernel/AGENTS.md` |
| Live Speech | `live-speech` | `live-speech*.js` | `live-speech/AGENTS.md` |
| Log Viewer | `log-viewer` | `log-viewer*.js` | `log-viewer/AGENTS.md` |
| Looper | `looper` | `looper*.js` | `looper/AGENTS.md` |
| Mailer | `mailer` | `mailer*.js` | `mailer/AGENTS.md` |
| MeshCore | `meshcore` | `meshcore*.js` | `meshcore/AGENTS.md` |
| Mission Control | `mission-control` | `mission-control*.js` | `mission-control/AGENTS.md` |
| Music Player | `audio-player` | `audio-player*.js` | `audio-player/AGENTS.md` |
| NASSCAD | `nasscad` | `nasscad*.js` | `nasscad/AGENTS.md` |
| Network Cameras | `network-cameras` | `network-cameras*.js` | `network-cameras/AGENTS.md` |
| Newspaper | `newspaper` | `newspaper.js` | `newspaper/AGENTS.md` |
| Noisemaker | `noisemaker` | `noisemaker*.js` | `noisemaker/AGENTS.md` |
| Notes | `notes` | `notes*` | `notes/AGENTS.md` |
| OpenSCAD | `openscad` | `openscad*.js` | `openscad/AGENTS.md` |
| People | `people` | `people.js` | `people/AGENTS.md` |
| Personal Radio | `personal-radio` | `personal-radio*.js` | `personal-radio/AGENTS.md` |
| Pet Picker | `pet-picker` | `pet-picker.js` | `pet-picker/AGENTS.md` |
| Phone | `sip-phone` | `sip-phone*.js`, `../core/sip-phone-*.js` | `sip-phone/AGENTS.md` |
| Pixel | `pixel` | `pixel*.js` | `pixel/AGENTS.md` |
| Quick Connect | `quick-connect` | `quickconnect-*.js` | `quick-connect/AGENTS.md` |
| Radar | `radar` | `radar/` | `radar/AGENTS.md` |
| Radio | `radio` | `radio.js` | `radio/AGENTS.md` |
| Retro Games | `retro-games` | `retro-games*.js` | `retro-games/AGENTS.md` |
| RTL-SDR | `rtl-sdr` | `rtl-sdr*.js` | `rtl-sdr/AGENTS.md` |
| Runenpfad | `runenpfad` | `runenpfad/` | `runenpfad/AGENTS.md` |
| RuView | `ruview` | `ruview*.js` | `ruview/AGENTS.md` |
| Settings | `settings` | `settings.js` | `settings/AGENTS.md` |
| Sheets | `sheets` | `sheets*.js` | `sheets/AGENTS.md` |
| Software Store | `software-store` | `software-store.js`, `store-terminal-preview.js`, `quickconnect-launchpad-chat.js` | `software-store/AGENTS.md` |
| StarTrader | `startrader` | `startrader/` | `startrader/AGENTS.md` |
| Storymaker | `storymaker` | `storymaker*.js` | `storymaker/AGENTS.md` |
| SVG Magic | `svg-magic` | `svg-magic.js` | `svg-magic/AGENTS.md` |
| Synth Studio | `synth-studio` | `synth-studio*.js`, `rb338-demos/`, `sid-demos/`, `speech-songs/`, `tracker-demos/` | `synth-studio/AGENTS.md` |
| System Info | `system-info` | `system-info.js` | `system-info/AGENTS.md` |
| System World | `system-world` | `sysworld*.js` | `system-world/AGENTS.md` |
| SystemGuard | `systemguard` | `systemguard.js` | `systemguard/AGENTS.md` |
| TeeVee | `teevee` | `teevee*.js`, `fritz-tv.js` | `teevee/AGENTS.md` |
| Terminal | `terminal` | `terminal*.js` | `terminal/AGENTS.md` |
| Todo | `todo` | `planning-gallery-music.js` | `todo/AGENTS.md` |
| Tresor | `tresor` | `tresor*.js` | `tresor/AGENTS.md` |
| TubeWatch | `tubewatch` | `tubewatch.js` | `tubewatch/AGENTS.md` |
| TurboFlash | `turboflash` | `turboflash/`, `firmware-md5.js` | `turboflash/AGENTS.md` |
| Video Studio | `video-studio` | `video-studio*.js` | `video-studio/AGENTS.md` |
| Viewer and 3D Viewer | `viewer`, `viewer-3d` | `viewer.js`, `viewer-3d.js` | `viewer/AGENTS.md` |
| Virtual Computers | `virtual-computers` | `virtual-computers*.js` | `virtual-computers/AGENTS.md` |
| Voxel Territory | `voxel-territory` | `voxel-territory.js`, `voxel-territory/` | `voxel-territory/AGENTS.md` |
| WasBas and its handbook | `wasbas`, `wasbas-manual` | `wasbas/`, `wasbas-manual/` | `wasbas/AGENTS.md` |
| WebAmp launcher | `music-player` | `webamp-keyboard.js`, `planning-gallery-music.js` | `music-player/AGENTS.md` |
| Wikipedia | `local-wikipedia` | `local-wikipedia*.js` | `local-wikipedia/AGENTS.md` |
| Writer | `writer` | `writer*.js` | `writer/AGENTS.md` |
| Zipper | `zipper` | `zipper.js` | `zipper/AGENTS.md` |
| Ziro Designer | Store UI | `ziro-*.js` | `ziro-designer/AGENTS.md` |

Three files serve several apps. Read the guide of the app whose part you change:

- `planning-gallery-music.js`: Todo, Gallery and the WebAmp launcher.
- `quickconnect-launchpad-chat.js`: Quick Connect, Launchpad and the Software Store frames.
- `fritz-tv.js`: the live player shared by Fritz Deluxe and TeeVee.
