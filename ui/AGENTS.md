# Web UI - Child DOX Contract

## Purpose

This subtree owns AuraGo's externally packaged HTML, CSS, JavaScript, translations, fonts,
images, and browser-oriented regression tests.

Production uses the verified resource set from `internal/webassets`, built with
`cmd/assetpack` and `assets/web-assets.json`. `ui.Content` exposes source files to
tests only; this tree must never be embedded into the server. BuildVersion is
the asset digest. Unversioned subresources remain network-only in the service
worker. Keep packaging, recovery and offline instructions in
`documentation/web-assets.md` synchronized.

Shipped pages load fonts, images, styles and libraries only from AuraGo itself.
Vendoring scripts must rewrite upstream CDN, Google Fonts and analytics references;
`TestShippedWebAssetsLoadNothingExternal` guards `ui/` and the bundled desktop apps.
The `fonts/Geist-*.woff2` files draw small omega with the capital glyph and hold only six Greek
letters. Every `@font-face` that loads one leaves U+0370-03FF out through `unicode-range`, so a
Greek word comes from one fallback font; `TestGeistFacesLeaveGreekToTheFallbackFont` guards it.
Never use the cookieconsent `cc-` prefix for classes or IDs: cookie-banner blockers hide
`.cc-banner`, `.cc-modal-backdrop` and similar on every site (CYD Creator uses `cydc-`,
the config device tables/dialogs `cfgdev-`); `TestUIAvoidsCookieConsentClassPrefix` guards it.
The same applies to advertising-looking prefixes: AdGuard/EasyList hide `[class^="ad-"]`,
`.ads-*`, `.advert-*` and similar with `display: none !important`, which silently blanks a
working app with no console error. Aura Drift originally shipped `ad-overlay`/`ad-panel`
and was invisible until every class moved to `agdrift-` (no `ad` substring at all).
New app-scoped prefixes must contain no `ad` substring; verify
`TestAuraDriftAvoidsAdBlockerClassPrefix` and `TestDesktopAuraDriftAdBlockerBrowser`.

## Ownership

- Config device editing (`cfg/devices.js`) keeps stored device types and protocols visible when an older value is absent from the current options, including a stored blank protocol. A blank port retains its stored value including zero. RDP is a selectable protocol; leaving RDP explains and confirms the effect on saved file-access rules. At narrow container widths, render each device with its original column labels and both visible action targets. Port zero remains visible. Keep these messages in all sixteen `lang/config/devices/` locales and verify `TestConfigDevicesTranslationsCoverAllLocales` and `TestConfigDevicesProtectStoredChoicesBrowser`.
- Media conversion uses the admin probe's `output_formats` for each installed converter. Keep an unavailable converter, an unknown list and no matching formats distinct in all locales. Verify `TestConfigMediaConversionFormatLabels` and `TestConfigMediaConversionFormatsBrowser`.

- Forma Studio Config (`cfg/forma.js`) uses the shared provider selector and
  persists activation, read-only, main-agent grants and separate Game Maker and Storymaker
  access through the normal configuration draft. Its offline geometry self-test
  runs against saved settings via `/api/forma/selftest`. Keep Config copy in all
  sixteen `lang/config/forma` locales. Verify `TestConfigFormaStudioBrowser`.
  The Desktop workbench and Game Maker picker follow `js/desktop/apps/forma-studio/AGENTS.md`.

- Homelab security settings keep explicit grants and read-only priority visible in all sixteen locales. Composio's toolkit dialog saves an explicit active-account binding; empty means a single unambiguous active account. Manifest/OmniRoute help must explain interface plus browser URL for remote access. Home Assistant exposes its existing `readonly: false` default without changing stored grants. Paperless deletion uses the shared delete confirmation; connection-test failures show localized service/status feedback and never echo upstream response documents. Verify new grant defaults and save/reload with `TestHomelabSecurityConfigBrowser`, plus Paperless errors with `TestPaperlessConnectionErrorFeedbackBrowser` and `TestPaperlessErrorLocaleKeys`.

- Tailscale tsnet node-key fields combine the node and field in their accessible name and describe that node's health and latest action result. Only the shared credential field uses the legacy fallback label. Save, reauthentication, removal, recovery, and key-visibility actions name the target node; visibility toggles announce their state. A displayed service URL means its Tailscale web listener is ready; distinguish that from unverified access by the user's device and an unverified target-server response. Keep the 16 Tailscale locale files aligned. Verify `TestTsNetConfigUIKeepsPerNodeLifecycleContract`, `TestTsNetHardeningTranslationsExistInEveryLanguage`, `TestConfigWave4M5DialogsBrowser`, and `TestTsNetStatusSeparatesListenerFromReachabilityBrowser`.

- Browser Automation's integration switch syncs the current form into the config draft before replacing the section. Turning the integration off and on preserves pending settings and restores focus after layout unless the user has focused another control. Toggling does not save. Verify `TestBrowserAutomationTogglePreservesDraftAndFocusBrowser`.

- Rule-card selection, editor data and accessible pressed state follow the latest selection request. Save, restore and delete reloads honor their initiating selection generation; a late list response preserves the current editor node and does not replace a newer rule. Ignore late success and error responses after another selection, new-rule creation or deletion. Verify `TestConfigRulesLatestSelectionWinsBrowser`, `TestConfigRulesReloadPreservesCurrentSelectionAndDraftBrowser` and `TestConfigRulesActionReloadPreservesSelectionAndEditorFocusBrowser`.

- Rule metadata fields adapt to the width of their editor panel and keep the Enabled help below the switch at full field width, including after shared switch styling. Verify `TestConfigRulesMetadataAdaptsToPanelWidthBrowser`.
- Heartbeat window controls combine the day/night heading and field label, with the matching help text. Check the browser accessibility tree with `TestConfigHeartbeatTimeWindowsBrowser`.

- Integration readiness messages identify missing required fields and link to them so keyboard and pointer users can focus the exact field. Ansible local mode does not require sidecar URL or token; sidecar mode requires both. Generic integration test success uses one localized line and does not append a server message in another language. Verify `TestConfigIntegrationRequirementsNameAndFocusFieldsBrowser` and `TestConfigIntegrationSuccessStaysLocalizedBrowser`.

- Config password fields accept a replacement only after trusted text input, paste, drop, dictation, IME composition, or mobile text input. Shared draft synchronization preserves stored values otherwise, keeps a secret already in the draft when a redrawn field shows it, and clears bounded input authorization on discard, keyup, blur, or completed input so delayed autofill cannot create a draft. Provider test/save/OAuth reads and modal snapshots use the same explicit-input rule. Knowledge and Desktop Store dialogs bind `js/shared/explicit-secret-input.js` to editable secrets outside Config and read them only through that guard. Keep actual login forms outside the Config guard. The New Secret dialog needs associated labels and translated show/hide names. Verify `TestConfigStateBrowserSmoke`, `TestConfigDeviceToLDAPLateChangesPreserveIntentionalEditsBrowser`, `TestSecretsStandaloneExplicitInputBrowser`, and `TestProviderRevisionAndSavedTestsBrowser`.

- Learning-mode selects preserve unknown non-empty saved values as escaped selected options, so another Config save cannot silently normalize them. A deliberate selection of a supported mode replaces the unknown value. Verify `TestConfigUnknownLearningModeRoundTripsBrowser`.

- Notifications contains the metadata-only receipts for mail-event notifications (`js/config/mail-receipts.js`), loaded with the shared Config components and mounted only in that section. Explain that each channel is the notification delivery route, and keep the channel filter linked to translated help. A filter reload restores focus when the disabled select caused focus to fall to the page body, while a deliberate focus move wins. Active attempts offer no resolution; uncertain receipts can be marked delivered or not sent; delivered receipts expose only the explicit correction that removes their duplicate fence. Every resolution confirmation names the receipt, channel and attempt time and explains the effect, including the duplicate risk of reopening a sent notification. Resolution never sends mail or retries a lost reply. Abort reads on section leave/pagehide and keep all sixteen generic Config locales aligned. Verify `TestMailReceiptsConfigBrowser` and `TestConfigMailReceiptsI18NComplete`; API/storage contracts belong to server/tools.


- Both question dialogs pass the pending payload's `question_id` through `bindAgentQuestionDialog`; never synthesize one or retry against a newer question. Rejected answers leave the dialog retryable.
- Chat question dialogs use the shared modal controller and session stop endpoint
  `/api/admin/stop` for Cancel/Escape. Keep failed answer/stop requests visible and
  retryable, trap focus in nested Desktop dialogs, and restore focus on completion.
  Terminal Desktop streams use `llm_stream_done` with `finish_reason: error` and
  an optional scrubbed error; both chat surfaces retain partial text and show the
  concrete failure. Recovery notices alone remain transient. Stop/clear success
  requires a successful HTTP response. Verify `TestDesktopChatFailuresAndQuestionCancellationBrowser`.
  Both chat surfaces retain typed tool verdicts when a legacy `tool_end` follows;
  a new start resets that tool's verdict through `shouldShowAgentToolStatus`.

- Embeddings always shows the corpus limit, including with its provider disabled:
  1024 MiB default, integer range 1..1048576, restart-only. Dashboard memory shows
  logical database usage, limit, WAL, free space/reserve and a translated pause
  remedy, warning at 80 percent. Keep all sixteen Config/help/dashboard locales
  aligned. Verify `TestCorpusLimitConfigBrowser` and `TestCorpusCapacityDashboardBrowser`.

- The shared llm_route badge shows missing native tool-calling support from
  passive capability metadata, even with routing disabled. Keep the common
  label in all sixteen locales; verify `TestLLMCapabilityNoticeBrowser`.

- Invasion nest help explains local secret transports and key-preserving recovery after possible configuration delivery in all sixteen locales.
- Invasion's Egg editor stores explicit file/network/unsandboxed grants. The
  reconfiguration dialog loads the applied permission snapshot and submits false
  and [] revocations. History failures keep editing safe and retryable. Empty
  tool lists deny shell/Python. Keep all sixteen Invasion locales aligned; verify
  `TestInvasionPermissionRevocationBrowser` and the Invasion locale tests.
  Load an applied permission snapshot only when both nest and Egg IDs match;
  reassignment starts with unchecked grants for explicit review.
- In Missions, distinguish disabled or unavailable Invasion from an empty list.
  Keep local independent runs available. Never widen a saved Egg or Nest filter
  when its options arrive asynchronously or can no longer be loaded.
- At 390 px, keep mission runner choices and the remote target reachable through
  arrow, Tab and reverse-Tab navigation. Mission switches retain visible focus
  and names; each trigger exposes its matching active form; filtered empty states
  offer one distinct hint and a reset. Verify `TestOperationalMissionKeyboardAndEmptyStatesBrowser`.

- Voxel Territory (`voxel-territory`, Games) loads its own WebGPU scene with WebGL 2
  fallback, module worker, audio and `voxel_territory.*` strings when opened. Keep shell boot free of these
  resources. The optional Multiplayer action opens a separate game origin without AuraGo credentials.
  Verify `TestDesktopVoxelTerritoryBrowser` and
  `TestDesktopVoxelTerritoryObserverWithoutPointerLockBrowser`.

<!-- pinball:start -->
- AuraPinball (`pinball`, Games) lazily loads its isolated pinned Three.js runtime (the
  custom physics, rules, lamps, DMD and audio are first-party code).
  The runtime and all sixteen `pinball.*` locale sets follow
  `js/desktop/apps/pinball/AGENTS.md`; payloads follow `3d/pinball/AGENTS.md`.
  No external service, backend route or capability switch is required.
<!-- pinball:end -->

- The 31 optional model pets lazily load `js/desktop/core/pet-3d.js`, `pet-gestures.js` and the local
  Aura Drift Three.js bundle. `PetRuntime.modelAssetFolder(id)` shares the fixed
  ID/folder allowlist with the picker. The allowlist lives in
  `js/desktop/core/pet-model-catalog.js`, bundled before `pet-runtime.js` (its own file keeps
  the runtime under the desktop JS line budget); authoring IDs are in `assets/desktop-pets/catalog.json`. The picker's Weiß/Schwarz toggle on each chess pair and the context menu's colour switch both use the variant map in that file (`PetRuntime.modelVariant`).
  Their fixed model/motion URLs are under `3d/pets/<folder>/`;
  no imported pet can choose model URLs. Keep gaze, animation crossfades, drag,
  reduced motion, hidden-tab suspension, stale-load cancellation and GPU disposal.
  Hide the sprite and disable its pointer input while 3D loads; loading/WebGL
  failure restores its OpenPets fallback. Source and licensing
  ownership: `../assets/desktop-pets/AGENTS.md`. Verify `node scripts/test-punk-pet.mjs`
  with `--pet=<folder>` for each changed pet and existing `go test ./ui -run 'DesktopPet|DesktopChat.*Pet'` checks.
- `pet-3d.js` merges an optional `pack.pools` object from a pet's `motions.json` over its default
  clip choices, for that pet only. Only Zombert ships pools; other pets are unchanged. Each key
  lists clip IDs, and repetition is weight. Keys in `defaultChoices` (such as `running-left`,
  `running-right`, `idle` and `falling`) and `idleRest` are read; other keys are ignored. IDs missing
  from `clips` are dropped, and a key left with no valid IDs keeps its default. `running-left` also
  becomes the roam walk pool: a pooled walk's roam speed is its clip's `groundSpeed` times 94.5, and
  its roam distance is at most 3.2 times that speed. Beat lists such as the greeting wave are not
  pools and stay. Verify `node scripts/test-desktop-pet-motion.mjs` and
  `node scripts/test-punk-pet.mjs --pet=zombert`.

- Sprite and 3D pets share the workspace stacking context with windows. With
  `pet.always_on_top=false` (default), the pet sits below the window layer;
  enabling it raises the same pet layer above windows. Do not mount the pet on
  `document.body` when `vd-workspace` exists: its isolation prevents window
  z-indices from competing there. `node scripts/test-punk-pet.mjs` checks actual
  hit testing through off/on/off toggles for both renderers in Standard/Fruity.
  Play the 3D landing motion only after actual descent; grounded bootstrap
  refreshes and dock width changes must not trigger it. The same test covers both.
  A 3D click greets first, while rapid follow-up clicks cycle playful reactions
  (and wake seated or sleeping pets) without moving the pet; dragging starts only
  after pointer movement. Lost capture, missing button release, blur and hidden
  tabs cancel the gesture. Stop drag physics before release settling so a late
  frame cannot restore the hang pose.
  In `pet-3d.js`, idle 3D pets run autonomous choreography (spontaneous expressive
  beats, post-stroll flourishes, curious look-around scanning when the pointer
  rests, hover dwell, petting/swoosh reactions, gentle body turning and
  clip-aware multi-cycle durations) while keeping `state === 'idle'`, bounded
  additive gaze and zero rendering/activity under reduced motion or hidden tabs.
  The first idle gesture starts after 1.2–2.1 seconds. Bow, stretch and spin
  are also available from the 3D context menu. Stroking invites a high five.
  The separate ambient timer fires after 6–12 idle seconds, with a stroll first and at least
  every second action; 3D odd ambient turns pick from non-walking expressive
  states. Allow skipping for stock gaits, keep Zombert's measured pool and
  curve paths only when gravity is off. Same-layout Desktop/bootstrap refreshes
  preserve the countdown, active motion and current position; explicit
  pet/placement settings still apply. Dock resizing re-seats only the vertical
  axis. Hidden tabs and reduced/disabled animation stop roaming for sprites and
  models. Verify `node scripts/test-pet-gestures.mjs`,
  `node scripts/test-desktop-pet-motion.mjs` and the native
  Rexi/Punk checks.

- Model-pet and Leafy controls stay in the tab order only while a meaningful
  part is exposed above desktop windows. Fully covered controls leave the tab
  order and accessibility tree, then regain their original attributes when
  exposed; keep the Leafy care launcher available. Recheck after window and
  workspace changes without sampling every animation frame. At widths up to
  540px, render pets fully inside the viewport when they fit, without changing
  their saved coordinates.

- Synth Studio's optional Strudel workbench uses a locally bundled runtime and
  downloadable source archive under `js/vendor/strudel/`. Its evaluator runs in
  the server-owned sandbox document, with no external assets or API bridge.
  Follow `js/desktop/apps/synth-studio/AGENTS.md` for scratchpad, transport and lifecycle rules.

- Aura Drift (`aura-drift`, category `games`) is a first-party offline Virtual Desktop racer
  with a three.js 3D view (default) and a Canvas 2D fallback. Its three.js runtime
  (`js/vendor/aura-drift/`, three.js 0.188.0), lazy-loaded app modules, stylesheet, icon and
  `aura_drift.*` keys in all sixteen `lang/desktop/*.json` bundles are owned by
  `js/desktop/apps/aura-drift/AGENTS.md`. The 3D models and sound pack are owned by
  `../ui/3d/aura-drift/` (payload) and `../assets/aura-drift/` (model kit and audio sources).
  The catalog entry belongs to `../internal/desktop/AGENTS.md`; the technical guide is
  `../documentation/aura-drift.md`; the superseded top-down plan is
  `../plans/2026-11-04-aura-drift-racing-plan.md`, and the 3D overhaul is
  `../plans/2026-11-06-aura-drift-3d-overhaul.md`.
  It ships no external resources, no backend and no config switch. Keep
  `TestAuraDrift*`, `TestDesktopAuraDrift*Browser` and the `node scripts/test-aura-drift-*.mjs`
  checks green; regenerate `js/desktop/bundles/main.bundle.js` whenever the shell registration
  changes.

- Runenpfad (`runenpfad`, category `games`) is an offline 30-level 2D action-platformer plus Endless
  Rune Tower. It reads the 6 Game Maker 2D sprite packs and `aurago-sounds` through the existing
  asset route without copying binaries into `ui/`. Runtime: `js/desktop/apps/runenpfad/AGENTS.md`.
  Operator guide: `../documentation/runenpfad.md`. Verify `node scripts/test-runenpfad-sim.mjs`,
  `TestRunenpfadRegistration` and `TestDesktopRunenpfadBrowser`.

- StarTrader (`startrader`, category `games`) is a built-in offline space trading game with a 3D view (three.js, the Aura Drift
  runtime) and a 2D tactical view, and a Strudel soundtrack in a sandboxed frame. Its shipped models are under
  `3d/startrader/v1/` and its pictures under `img/startrader/`, both generated by `assets/startrader`; its runtime and locale
  sources are owned by `js/desktop/apps/startrader/AGENTS.md`. Keep the loader list, `assets/startrader/modules.json` and the
  Go guard count in step. Verify `go test ./ui -run '(?i)startrader' -count=1` and `npm run test:startrader`.

- SVG Generator settings and SVG Magic lazy-load `js/shared/svg-magic-status.js` to show the setup phase, backend, known GPU memory, current file, transfer and next retry. Treat VRAM release and waiting as progress. A reclaimable `vram_busy` with explicit `can_convert` permits conversion. A status request failure has its own message. `lang/config/svg_generator/` and `lang/svg_magic/` cover all 16 locales. Verify `TestSVGMagicLocaleCoverage` and `TestDesktopSVGMagicBrowser`.
- Chibi Sensei (`chibi-sensei`, category `ai`) is the small-model training studio; P1 ships projects, the Goal step and the dataset studio; P2 adds Kaggle training (preflight with admin enabling, license acceptance, confirmation with plan token, run monitor with loss chart, downloads); P3 adds the Test step (report card, evaluation examples, chat with the trained model and a side-by-side comparison with the base model in a local llama.cpp runtime the server supervises). Runtime: `js/desktop/apps/chibi-sensei/AGENTS.md` (Chibi Sensei); backend: `../internal/chibisensei/AGENTS.md`. Verify `go test ./ui -run '(?i)ChibiSensei'`, `node scripts/test-chibi-sensei-model.mjs` and `AURAGO_RUN_BROWSER_SMOKE=1 go test ./internal/server -run TestChibiSenseiAppRealServerBrowser -count=1 -timeout 15m`.

- AgentMail exposes default-off `allow_delete` separately from readonly. Connection
  tests render only translated fixed error codes, with all sixteen email/AgentMail
  locale sets aligned. HTTPS help matches the backend base-URL and redirect rules.

- MQTT configuration uses explicit `relay_topics` and typed `relay_grants` rows
  with action dropdowns and concrete targets. Missing permissions pause relays;
  show the saved pause reason, queue/drop diagnostics and binary metadata.
  Render the section, grant rows and their backing JSON from the shared draft
  so edits and removals survive navigation. Preserve optional grant hashes when
  editing rows. Keep all sixteen MQTT and help locale tables aligned. Verify
  `TestMQTTConfig*`; runtime contracts belong to `../internal/mqtt/AGENTS.md`.

- Incoming webhook replay protection uses a default-off boolean checkbox in
  `cfg/webhooks.js`. Save/reopen preserves the saved boolean and rejects enabling
  without SHA256, its header and a stored/new secret. All sixteen webhook locale
  tables explain the required sender protocol; presets never enable it silently.
  Runtime/receipts: `../internal/webhooks/AGENTS.md`.

- Kaggle configuration, Desktop and Dashboard use `/api/kaggle/status` and the same backend grants. `lang/kaggle/` owns all sixteen locale sets; `cfg/kaggle.js` keeps policy saves separate from Vault credential saves/removal and tests saved credentials only. The app loader includes its locale section, styles, DOMPurify and notebook editor. See `js/desktop/apps/kaggle/AGENTS.md`, `../internal/kaggle/AGENTS.md` and `../documentation/kaggle.md`.
- Kaggle's passive configured state is not proof of connectivity. Credential acknowledgements belong to their mounted section and submitted value, never a new draft. Its native switch buttons retain Config switch geometry. Verify `TestKaggleConfigBrowser`; `AURAGO_KAGGLE_CONFIG_AUDIT_URL_FILE` exposes the same local fixture for a bounded review, ended through `<file>.stop`.
- Kaggle numeric limits use the Config catalog validation rules in both inputs and draft validation, matching backend normalization. Verify `TestKaggleConfigLimits*`, including boundary saves and reloads.

- Desktop Mailer routing distinguishes mailbox and compose windows. Use
  `MailerApp.open` for navigation in an existing mailbox. Its lazy bundle
  and verification belong to `js/desktop/apps/mailer/AGENTS.md`.
- Desktop file email actions use the common Mailer draft handoff and app-owned exporters defined in `js/desktop/apps/AGENTS.md`. The shared toolbar control is an envelope icon; the sixteen `desktop.email_*` strings stay its accessible name, tooltip and dialog titles. Keep native dialog accessibility, theme controls and version-bound delivery aligned.

- The Guardian local-protection card keeps download and saved activation separate.
  Passive status cannot install/start work. Only verified readiness permits enablement;
  an unavailable enabled model must remain disableable. Preserve boolean/action drafts
  across polls, cancel polling on navigation/logout/pagehide and ignore detached replies.
  Explain that datamarking still forwards suspicious content. Translate all 16 locales;
  verify `TestInjectionGuardLocales` and `TestInjectionGuardConfigBrowser` (both themes,
  narrow layouts, download/cancel/test/save). Runtime: `../internal/injectionguard/AGENTS.md`.
- Chat localizes `security_advisory` / `horizon_optional` from typed notifications,
  including pinned download sizes and the user's resource decision. Its only action
  opens `/config#guardian` through an application-owned DOM link. Display it outside
  conversation/model history, and acknowledge only IDs that actually rendered. The database receipt survives browser
  changes and restarts; no localStorage receipt or new warning broadcast is needed.
  Scan-window help describes complete overlapping coverage (zero overlap setting
  selects the default); `use_sanitized_output` describes the latest user message only.

- Document Creator uses a native boolean checkbox for the default-off saved
  public-resource grant. Its help names images, fonts, stylesheets and scripts;
  all 16 locales carry the same policy. Native checkbox drafts/discard/save use
  boolean `checked`, never the string `value`. The connection test refuses dirty
  drafts, uses saved settings and distinguishes unreachable, unverified,
  verified and restart-required states. Ignore detached results and announce
  status accessibly. Verify `TestDocumentCreatorPolicyAndDiagnosticsBrowser`,
  `TestDocumentCreatorLocales*` and config rerender/draft browser tests; runtime
  contract: `../documentation/document-creator.md`.

- `cfg/s3.js` owns external S3 settings and optional managed RustFS. Preserve external fields on provider changes; bucket/prefix rows replace one atomic list in the shared draft. Lifecycle and probes use saved settings; polling is fenced by view and saved-generation identity and ends on navigation. Docker read-only disables lifecycle actions, not observations.
  Explain runtime drift in status and preflight. Keep updates available for provisioned stores even when the runtime is unready.
  Dashboard distinguishes configured from observed runtime readiness and links to `/config#s3`. Verify `TestRustFSS3SettingsBrowser`, `TestRustFSS3LocalesAreComplete` and `TestRustFSDashboardSeparatesConfiguredAndObservedState`; runtime contract: `../internal/rustfs/AGENTS.md`.

- Provider editors own the revision and draft they opened. Save with that revision, disable duplicate saves, retain drafts on conflicts and require explicit reload. Background refresh must not lend a newer revision to an old draft. Modal close cancels/ignores its requests and picker results; model selection never mutates another settings section's budget draft.
- Credentials have explicit removal actions; masks only retain stored values. Allow incomplete drafts and valid custom/local HTTP(S) hosts. Diagnostics are passive; metadata/generation tests use the current modal draft, while stored credentials apply only to the same target. Generation keeps its separate cost confirmation and has no automatic fallback. Disable generation tests while budget tracking is off, associate the visible budget explanation with the generation button only while blocked and keep metadata checks available. Map confirmed authentication and route failures to localized provider-named help; map confirmed rate limits to localized guidance without automatic retry. Focus editable fields in place and open managed Manifest settings separately so the provider draft stays intact. Never show raw probe messages. Budget-admission failures are explicitly untested because no model request was sent. Keep all changed copy translated across 16 locales. Verify `TestProviderRevisionAndSavedTestsBrowser`, `TestProviderDiagnosticsNamedFailuresAndBudgetAdmissionBrowser`, `TestProviderSafetyLocalesComplete` and provider usage round-trip coverage.
- Provider role filters and chips use localized role or linked section names. Empty results identify the active search, type and role filters and provide one clear-filters action that resets all three and returns focus to search. Verify `TestConfigProviderRoleLabelsAndFilterResetBrowser` and provider translation coverage.
- Co-agent cheat-sheet controls name their specialist role. Picker entries are native buttons; Escape returns focus to the opener, and selection/removal return focus to the updated role control. Keep the picker copy translated in all 16 locales. Verify `TestConfigCoAgentsCheatsheetKeyboardBrowser` and `TestConfigCoAgentsCheatsheetLocalesComplete`.
- Manus test feedback stays bound to its probe sequence and draft revision while catalog refreshes finish. A section reopen or read-only toggle during a delayed catalog response cannot show an earlier test as current. Verify `TestConfigManusLateCatalogDoesNotRestoreStaleProbeResultBrowser`.
- Translate Obsidian and printer probe codes in their section modules. Map failed status reads through `reasonText` as well as action results. Do not claim that public status verifies the Obsidian key. Verify `TestConfigLocalProbeFeedbackBrowser`.
- Explicit credential removal survives a change of authentication type in the same modal. Verify `TestProviderClearKeySurvivesAuthTypeChangeBrowser` in addition to same-authentication removal.

- Ollama config displays a derived read-only URL in managed mode. Connection tests and Recreate require saved settings; Recreate confirms interruption and polls its receipt through slow image/model downloads. Docker read-only disables lifecycle mutations, not observation. Polls end on terminal state/navigation and ignore detached or stale responses. Embeddings show managed Ollama model state. Connection model counts use the active locale's plural category. All operation labels and help remain translated in all 16 locales. Verify `TestOllamaManagedLifecycleBrowser`, `TestOllamaOperationLocalesAreComplete` and `TestOllamaConnectionPluralTranslationsCoverAllLocales`.

- EasyDrag's optional resumable processing uses the existing Config flows group and native
  Boolean save path. `flows.durable_enabled` is false unless explicitly set; enabling requires
  restart, live disable retains saved work. `_flows_durable_status` is observed GET-only data,
  independent of the checkbox draft; null counters remain unknown. The Desktop reads the
  no-store `/api/desktop/flow-runtime` separately from the static node catalog/ETag. Durable
  approval reads use the bounded inbox and exact run view; only an explicit confirmed decision
  sends one session-only POST. A lost reply is reconciled with GET only. Never enable the
  runtime, replay start/Stop/decision mutations after uncertainty, or expose checkpoint payloads
  from UI actions. Verify Config flows cases in `scripts/test-ui-regressions.mjs`,
  `node scripts/test-easydrag-approvals.mjs`, the single combined approval browser journey and
  all16 Config/flows, EasyDrag and Desktop locale values.
- EasyDrag node labels are capped at 80 Unicode code points in edits and imports; the editor input
  allows 160 UTF-16 units so surrogate-pair characters can use the full limit. Durable and approval
  `runtime_unavailable` reasons explain that AuraGo must restart before saved work or decisions can
  continue. Keep both messages translated in all sixteen EasyDrag locales.
- Chat handles typed and legacy `action_approval` events independently of tool
  status visibility. Match the envelope and pending item to the active session.
  Showing the dialog never makes a decision. Verify with `node scripts/test-action-policy-ui.mjs`.
- Action-policy settings mount inside the Danger Zone's `.cfg-section` and use
  the Config topic heading/body, native checkbox switch and standard controls.
  The additional policy defaults off in Config, the loader and installation
  template; preserve explicit saved activation. Hide rules and preview while off,
  retain their drafts, and keep pending one-shot approvals accessible. Keep
  Config-only styling in `css/config-workspace.css`. Verify with
  `node scripts/test-action-policy-ui.mjs` and the config action-policy tests.
- Action-policy blocks are terminal outcomes, not queued/running work. Dashboard
  background tasks render `blocked` with `last_error: action_rule_required` as a
  translated missing-rule diagnosis linking to `/config#danger`; active counters
  continue to count only queued, waiting and running tasks. Missions show the same
  diagnosis in both card views and Desktop Mission Control, including history.
  EasyDrag localizes `FLOW_ACTION_RULE_REQUIRED` through its existing error-code
  renderer. Status rendering must never retry or request approval automatically.
- The standalone missions editor retries a save after the server's
  `mission_operator_confirmation_required` response only when the owner confirms
  the unchanged payload. Use the shared dialog and the localized server message.
  Keep the four locale families aligned in all sixteen languages. Verify with
  `node scripts/test-action-policy-status-ui.mjs`; the fixture uses source modules,
  real styles and synthetic records without local config or providers.

- File Manager cloud references keep provider, Koofr mount and relative path
  separate through navigation, split panes, tabs, favorites, window context, clipboard and
  drag-and-drop. Remote payloads never enter local editor/file APIs. Preserve
  lazy mount loading, readonly previews, abortable transfers and the shared
  Replace / Keep copy / Cancel dialog. Config visibility defaults off in all
  locales. Policy updates preserve allowed listings; only changed storage grants
  cancel transfers. Drops use the destination pane's identity and permissions.
  Local save notifications update only local listings and properties. A cloud
  pane showing the same relative path keeps its own data and focus. Keep
  either local pane's scroll position when refreshing file metadata. After
  a keyboard rename, focus the visible destination, including a conflict
  copy, unless the user has moved on.
  Verify `TestDesktopCloudStorageBrowser`, `TestDesktopCloudStorageReviewBrowser` and existing File Manager
  instance/clipboard suites; see `documentation/desktop-cloud-storage.md`.
- File Manager selection follows the visible results: hidden rows are removed
  from the count, toolbar and menu actions. A filtered status shows matches
  and the full visible folder total for the active pane, independent of how
  many rows have rendered. Loading and failed listings have no numeric total.
  Split panes keep search, results and selection together, including after closing
  split view. Ignore surrounding whitespace when matching in active and inactive
  panes without rewriting the field. Place the search field in the active pane
  header and update the tab and close labels in place.
  Switching panes must keep the clicked row under the pointer, even at either
  end of the list. Verify `TestFileManagerPaneNavigationLabelsBrowser`. A single tab
  action must run once after any number of pane changes. Narrow windows collapse the navigation
  rail, open previews as a full-width returnable view and disable split view
  below the two-pane minimum. Closing a search returns focus to its toolbar
  button. Toggling split view focuses its control or the adjacent preview
  button if the split control becomes disabled. Escape dismisses only the
  open context menu before it can affect the filter or selection. Verify
  `TestFileManagerToolbarKeyboardAndMenuEscapeBrowser`.
  Desktop-wide refreshes after moves, Trash or undo/redo must keep each local pane's
  filter, visible selection and scroll position. Leave cloud panes alone. Clear
  unreadable listings on this full refresh so stale entries cannot be acted on.
  Keep a failed listing distinct from an empty folder in the affected pane.
  Keep retry visible and focused across preview and split layout changes,
  including in-flight retries. A compact preview must yield to a failed
  listing without changing the saved preference. After recovery, do not
  cover the list again on selection alone. Move focus out of entries
  hidden by a full-width preview. Block writes and drops until a successful
  read. Local retries retain the filter. Recheck the captured local destination
  when a dialog finishes. A cloud paste waiting for a listing belongs to that
  navigation only, even when the user leaves and returns to the same path.
  Verify `TestFileManagerUnavailableDirectoryBrowser`,
  `TestFileManagerCompactPreviewRetryBrowser`,
  `TestFileManagerAsyncActionsStayWithOriginBrowser` and
  `TestFileManagerCloudPasteWaitsForTargetBrowser`.
  The native host picker checks its originating window before each upload.
  Refresh the captured directory after a partial import, including fallback XHR.
  Host drops onto the desktop require the existing Desktop folder.
  Keep an explicit empty workspace root distinct from the default import path.
  Canceled SDK imports return cancellation and any error. Keep partial file lists in native windows.
  File Manager writes into selected folders send `X-AuraGo-Require-Directory: 1`
  so the service rechecks the directory when the data arrives.
  Keep the preview in sync with the visible selection, including clicks, filters
  and removals. Keep focus on a surviving row. Cancel obsolete excerpts without
  cancelling the next pane's request, and keep unchanged media playing.
  Verify `TestFileManagerRefreshKeepsFilteredWindowsBrowser`.
  Quick Look is a native modal. Read local text from the download route with
  a 64 KiB range and request inline downloads for local audio and video. Only
  images use the image preview route. Keep the selected remote file's account,
  mount and item IDs on storage previews. Verify
  `TestFileManagerPreviewRoutesAndQuickLookBrowser`.
  File tabs use one roving tab stop with arrow-key
  navigation and named close/new controls. Properties use a native modal dialog
  that contains focus and returns it to its opener. Verify these paths with
  `TestFileManagerSelectionPreviewTabsAndTrashBrowser`.
- Trash restore lets the operator choose an existing workspace folder and names
  that destination before moving the selected entries. The API validates the
  folder and rejects Trash, Notes, traversal and symlink destinations; Notes
  Trash still restores only to its recorded Notes path. Deleting items from
  workspace and Trash uses separate menu, toolbar and confirmation labels.
  Name the selected item and destination for a single restore. Permanent deletion
  starts with Cancel focused. Keep remote storage actions provider-specific.
  Verify destination handling in `internal/desktop` tests
  and the File Manager browser fixture.

- Desktop file mutations use the shared conflict runtime: strong ETags for
  observed versions, create-only requests for new files, and explicit Replace /
  Keep copy / Cancel after a server conflict. Each editor/SDK client owns the
  version it read; a global path cache must not grant another window an overwrite.
  Trash restore conflict retries preserve the selected destination while
  replacing the prior copy/version choice with the current one. Adopt the
  server's returned path after a copy decision. Rebuild Desktop bundles and
  verify `TestDesktopFileConflictBrowser` and
  `node scripts/test-desktop-file-producers.mjs` for changes to this flow.
  Autor keeps its own DOCX conflict actions, documented in `documentation/autor.md`:
  Save As and reopen, with create-only rename.

- File Manager paste, archive, extract and batch rename retain their originating
  instance and captured paths across dialogs and requests. After workspace folder creation,
  packing or extraction, update open local views of the affected directory, preserving their
  filters and selections. A failed view refresh cannot undo a successful filesystem action.
  Other folders and remote views stay untouched. Archive creation uses the shared
  conflict dialog with the returned version. Preserve compound tar extensions in copies.
  Verify `TestDesktopArchiveConflictBrowser` and `TestDesktopFilePickerBrowser`.
  Confirmed receipts still reach shared history after
  their originating window closes. Shared cut completion clears
  only the clipboard object it started with; a newer clipboard survives. Verify
  `TestFileManagerAsyncActionsStayWithOriginBrowser`,
  `TestDesktopFileClipboardPastePreservesNewSameContentBrowser` and
  `TestDesktopFileManagerReceiptHistoryBrowser`.
- Generated-app keyboard relays use the existing document-bound SDK MessagePort.
  The injected receiver supports SDK-less apps and preserves normal keyboard
  events. A native Enter or Space activation on a focused title bar control
  also owns repeats and release after a button disappears. Navigation or frame
  disposal revokes forwarding. Verify `TestDesktopSDKWindowControlKeyboardBrowser` and
  `TestDesktopSDKKeyboardBridgeUsesLivePortForSDKAndLegacyApps`.
- For a button opening a desktop context menu, pass the opener to
  `showContextMenu(x, y, items, opener)`. The shell moves focus to the first
  enabled item, updates `aria-expanded` and returns focus on dismissal if it
  was still inside the menu. Leave pointer and SDK menus without an opener.
- SDK context menus take frame-local points (`clientX`/`clientY`). The shell converts them
  (`sdkContextMenuPoint`: frame border, padding and on-screen scale), clamps them to that frame and
  shows nothing for a frame without a box. SDK requests pass `{ focusMenu: false }` to keep keyboard focus
  inside the app or widget even if the shell dismisses its menu. Verify `TestDesktopSDKContextMenuPositionBrowser`
  and `TestDesktopSDKContextMenuDismissBrowser`.
- The shell never sees input inside an app or widget frame. The channel script that the server injects into every
  such page (`desktopSDKChannelBootstrapScript` in `internal/server/desktop_sdk_channel.go`) reports each real press
  and Escape as `desktop:context-menu:clear` with `{input:true}`, so pages without the SDK, widgets that belong to
  no app and published apps are covered too. `closeShellMenus` answers with everything a click on the desktop closes:
  context, window, start and navigation menu, clock, notification centre, quick settings and window layouts. Add new
  shell popups there. The same request without the marker is the app's own `contextMenu.clear()` and closes the
  context menu only.
- `core/compact-controls-runtime.js` owns the compact taskbar, the widget drawer's open/close and Escape handling, and the Start menu swipe. Tray buttons sit behind "More" there: `.vd-taskbar-system` must not scroll or clip, because the panel opens above it, and a tray popover whose button is not rendered is placed from "More" (`placeTrayPopover`).
- The compact Standard taskbar More group is a shell popup too. Include its open
  state in `shellMenuOpen`/`reportShellMenus` and close it in `closeShellMenus`,
  so real input reported from app frames dismisses it and consumes Escape there.
- The compact Standard taskbar keeps idle pins available in More, including
  apps hidden from Start. Remove the extra buttons when the group closes.
  Escape in a pin's context menu closes only that menu and returns focus to
  the pin. A separate press closes More. Repeats and keyup stay in the shell.
  Verify `TestDesktopCompactTaskbarHiddenPinBrowser`.
- While a context, window or start menu is open, `reportShellMenus` tells every connected frame
  (`aurago.desktop.context-menu-state`), and the Escape press that closes the menu (keydown, repeats, keyup) is kept
  from the page; presses always reach it. Call it wherever one of these menus opens or closes. With the keyboard in
  the shell, `closeTopShellLayer` uses the Escape press before it is relayed to the active app. Verify
  `TestDesktopSDKContextMenuDismissBrowser` and `TestDesktopShellMenuDismissBrowser`.
  Consume the initial Escape and its repeats until keyup, including during the closing animation.
  `TestDesktopShellFileMenuEscapeBrowser` checks that the active filter, selection and row focus survive.
- Escape in the Start menu returns focus to a visible launcher. The dock hides the classic start button,
  so use the menu bar or dock launcher there. A hidden search field must never receive the next key.
- Shell menus opened by `showContextMenu` (`core/menus-and-routing.js`) give focus to the first enabled entry by default.
  `closeContextMenuOnEscape` supplies arrows, Home and End, Tab and Shift+Tab cycle inside the focused menu.
  A focusing menu registers its keydown and pointerdown handlers on the `document` in the capture phase, guarded by
  `state.contextMenu === menu`, so the keys keep working when the focus leaves the open menu; `closeContextMenu()`
  removes both with the same capture flag and returns the focus to `state.contextMenuTrigger` on every closing path,
  except when a pointer press outside the menu closed it (`state.contextMenuPointerOutside`), because then the focus
  belongs to the pointer and the desktop keeps its icon keys. `state.contextMenuKeydown` and
  `state.contextMenuPointerDown` hold those handlers. SDK menus (`focusMenu: false`) keep the element handler, no
  trigger and no focus return. Verify `TestDesktopTubeWatchContextMenuKeyboardBrowser` and
  `TestDesktopSDKContextMenuDismissBrowser`.
- Desktop icon keys (Enter, Delete, F2) act only from the desktop: a focused
  icon, or the page body after the last pointer press landed
  on the desktop surface (`trackDesktopKeyboardScope`). Keys from windows,
  menus, dialogs, widgets or the taskbar, and keys another handler already
  consumed (`defaultPrevented`), never reach the icon; apps need no
  `stopPropagation` workaround. Global shell shortcuts (Ctrl+K, F1, F11,
  Alt+F4, switcher, snap) keep working inside windows. Verify
  `TestDesktopIconShortcutsStayOnDesktopBrowser`.
- Delete uses all selected file/directory paths through `deleteDesktopPaths`,
  with one optional confirmation for the whole selection. Cancel preserves
  every file; app/shortcut icons are not file-deletion targets. Enter and F2
  keep acting on the primary selected icon.

- Precision Workspace is an opt-in design system. Operational consumers are
  `config.html`, `dashboard.html`, `plans.html`, `missions_v2.html`,
  `cheatsheets.html`, `knowledge.html`, `skills.html`, `containers.html`,
  `media.html`, `truenas.html`, and `invasion_control.html`.
- Entry consumers are `login.html`, `setup.html`, and `404.html`. They use the
  navigation-free `.pw-entry-page` layer without density controls or the
  operational client.
- Web Chat (`index.html`) and Virtual Desktop (`desktop.html`) retain their own
  established visual systems. `gallery.html` is removed (wave 4); the
  `/gallery` route keeps its 301 redirect to `/media`.
- Pages use the desktop Standard look. Dark and light colours are tokens in
  `css/precision-workspace.css`; surfaces are `--pw-mat-*` tokens there. Gradient
  literals appear only on `--pw-mat-*` lines
  (`TestPagesStandardThemeGradientsLiveInMaterialTokens`). Component rules use
  `background: var(--pw-mat-card)` and never set `background-image: none` next to it.
  Page tokens must keep 4.5:1 (`TestPagesStandardThemeTokenContrast`). Config inherits
  the palette and must not redefine it. The accent is fixed and independent of the
  desktop's `appearance.accent`.
- The chat default theme lives in `css/chat-standard.css`, the last chat bundle part.
  Every selector starts with `:root:is([data-theme="dark"], :not([data-theme]))`
  (`TestChatStandardThemeIsScoped`). Do not use a bare `[data-theme="dark"]` there: it
  also matches the Standard entry in the theme dropdown. Do not change
  `shared-variables.css` or `tokens.css` for it. Run `npm run build:ui` after edits.
- Chat HTML sanitizer (`js/shared/chat-core.js`) may keep `iframe` only with a
  forced `sandbox="allow-scripts"`. Never `allow-same-origin`. Protocol-relative
  `//` URLs are rejected. Rebuild `chat-runtime.bundle.js` after sanitizer edits.
- Preserve ordinary JSON result fences in the shared and fallback chat filters.
  Remove internal next-step hints only at a line boundary. An inline reference
  must not truncate the rest of the answer.
  Remove leaked tool calls one block at a time. Verify `testChatKeepsJSONResults`
  and rebuild `chat-runtime.bundle.js`.
- Chat code fences: with a `codeBlockFactory`, `js/shared/render-markdown.js`
  emits code, Mermaid and chart blocks verbatim; markdown-it must not wrap them
  in `<pre><code>`, where layout whitespace renders as empty bands.
  `CodeBlocks.createCodeBlock` returns whitespace-free markup without a button;
  the sanitizer drops `<button>` and inline handlers, so `CodeBlocks.enhance`
  attaches copy buttons after insertion. Line numbers match the code's font
  size. Verify `TestChatCodeBlocksRenderCompactBrowser` (all chat themes).
- Chat YouTube players are DOM-built in `js/chat/chat-messages.js`. They use
  `referrerpolicy="no-referrer"`, omit `clipboard-write` and `web-share`, and
  set the youtube-nocookie `src` only after a local play click. They do not use
  `sandbox="allow-same-origin"`. Start times over 48 hours are rejected. Verify
  `TestChatFrontend_VideoPlayerFlowRemainsPresent`.

- Ocean aquarium and chat soundscapes are documented in `../documentation/chat-soundscapes.md`. Rebuild the aquarium bundle after any edit in `js/chat/ocean-aquarium/` (`node scripts/build-chat-ocean-aquarium.js`, verify with `--check`). A new soundscape is data, not engine code: a folder under `img/soundscapes/`, its `manifest.json` and one registry line in `js/chat/soundscape.js`. `soundscape.js` is part of the chat runtime bundle, so run `npm run build:ui` after editing it.

## Local Contracts

- Music Generation exposes ACE-Step by default and optional ACE Music V1
  Flash Q4 under the same local provider. Include `aurago-acestep-local`
  in both the selector and its missing-provider check without adding it to
  the shared provider registry. Keep model switching draft-safe and
  constrain Flash to Auto/Vulkan. Show the speed warning for low-end and
  integrated GPUs and the model terms link only when Flash is selected.
  Explain that Start or the first music job may download large runtime/model
  files and use GPU resources. Connection Test must not wake standby or create
  music. Show a localized warning for a standby, starting or busy worker on
  HTTP 503. Other codes and authorization failures remain errors.
  Verify `TestLocalMusicConfigBrowser` and `TestLocalMusicLocaleCoverage`.

- Speech to text mounts `cfg/local_asr.js` under `whisper`. Keep verified install, repair, testing, disablement and removal on the dedicated admin API. Show disk, RAM, VRAM and CPU consent before activation. Preserve unrelated drafts and guard asynchronous status by the mounted panel. Verify `TestConfigNanoBrowser`.
- Chat resolves microphone policy before browser recognition. A Nano capture uses the server recorder and binds the upload to the chosen mode. Preserve explicit Speech Lab capture and its turn token. Regenerate the chat runtime and main bundles after changes.

- Installed WasBas apps use the desktop registry, the fixed `wasbas-player` assets in `module-loader.js` and a dedicated window through `menus-and-routing.js`. Route only the reserved runtime and ID namespace. Never load JavaScript, HTML or a path from their manifests. Keep the generated main bundle aligned and test a fresh desktop launch without the IDE. See `js/desktop/apps/wasbas/AGENTS.md`.
- For installed WasBas programs, `appLogoIconKey` uses the shell's `wasBasIconURL` in `icon-theme-runtime.js`. Prefer the bounded PNG thumbnail or generate stable artwork from the program name. Override legacy JSON shortcut icons without changing saved positions. Verify `TestDesktopWasBasIconsBrowser` and `TestWasBasInstallBrowser`.
- WasBas GGUF inference runs in a trusted player worker. Keep the model chooser, verified download, runtime and weights outside the opaque program frame. The dedicated download worker has its own server CSP. Use `npm run check:wasbas-vendor` and the WasBas browser checks in `js/desktop/apps/wasbas/AGENTS.md`.
- WasBas `wb_host` jobs use the existing opaque iframe. The trusted parent owns credentials, CSRF, project selection and cancellation. Only return run-scoped results. Never add network access to the runner. Verify `TestWasBasHostBrowser` and all export modes.
- Load `js/wasbas/runtime/preview.js` only in the authenticated runner. Capture the visible program surface inside the opaque iframe. Keep screenshots and simulated input on a private, per-run MessageChannel opened by the IDE. Never grant desktop capture, system input, network access or export the test driver. Check `TestWasBasPreviewBrowser` and `TestWasBasRunnerPageIsFrozen`.
- Native WasBas exports reuse the standalone player. Keep playback controls in the bottom status disclosure, preserve the opaque iframe and measure the final text cell in `screen-view.js` for `data-wb-native` to avoid clipped columns in system WebViews. Check narrow portrait and desktop displays.
- Only the dedicated WasBas effect editor run accepts `wb:effect-values`. Check the run ID and one to eight complete layers of 12 finite numbers each before supplying them to the preview's transient `LoadData("fx")`. Keep ordinary program stores and focus unchanged. Generate the three thumbnail sheets under `img/` with the effects browser check in `scripts/AGENTS.md`.
- WasBas physics loads `runtime/physics-tools.js` with either solver. Keep `wb_phys2` (Rapier 2D, pixels, Y down, 120 Hz) independent of Three.js and `wb_phys` (Rapier 3D, metres, Y up, 60 Hz). Share the current graphics device for 2D, use explicit steps, dispose both worlds on termination and keep vendor initialization retryable. Test the real solvers and offline exports with `scripts/wasbas/test-physics*.mjs`.
- `wb_phys2.sprite` fits the active frame using local corners in `DrawSpriteQuad` order. Leave drawing to the live BASIC sprite. In 3D, include attached meshes for `"auto"` and for pivots. Explicit shapes on ordinary meshes use only their own geometry.
- WasBas loads `runtime/effects.js` and browser-only `runtime/distortions.js` for `wb_fx` only. Keep both 2D paths in draw order under Camera and SetAlpha. The WebGL2 instance stream flushes at camera and batch boundaries. Flush both streams before sampling an immutable clipped region for each distortion. Keep flat colour unchanged, including at the lens edge, on both devices. Render 3D instances inside the scene with depth tests before bloom. Remove them after each RenderWorld, release them on ClearWorld or teardown and keep Canvas2D independent of Three. Verify with `node scripts/wasbas/test-effects-browser.mjs`.
- WasBas `DrawSpriteQuad` maps a sheet frame to two triangles along the top-left to bottom-right diagonal, including mirrored winding and camera transforms. Preserve this mapping in the Canvas2D affine and clipped draws and the WebGL2 batch. Keep it aligned with `internal/wasbas/prelude/sprites.bas` collision tests. Check `TestWasBasGfxDevicesBrowser`.
- WasBas model playback advances once per `RenderWorld`. Keep each copied model's skeleton and mixer independent. Bind named clips case-insensitively, hold completed one-shots and preserve numeric `Animate` speed changes. Verify `node scripts/wasbas/test-g3d-unit.mjs` and the offline player in `TestWasBasLibraryBrowser`.
- WasBas WebGL2 keeps the picture in a persistent back buffer across `Flip`. Initialize only the default canvas before presenting. Verify `TestWasBasWebGLPresentBrowser` with an animation frame between drawing and presentation, including a 3D layer after its overlay disappears.
- WasBas `runtime/qb-screen.js` keeps the six-argument Wasm ABI for `qb_present`. Snapshot low bytes before scratch reuse or memory growth, hash that snapshot on demand and give the device a separate RGBA copy. Command recording retains both full UTF-16 strings. Verify `node scripts/wasbas/test-runtime-unit.mjs`.
- WasBas Release builds advertise `simd: true` only when the current browser validates the SIMD128 probe in `wasbas-run.js`. Leave the field absent on probe failure, Debug and IDE runs. Verify with `node scripts/wasbas/test-runner-unit.mjs` and `TestWasBasBuildSIMDNegotiation`.
- The WasBas desktop or exported player owns microphone consent and capture. The sandbox receives only run-scoped `wb:levels` messages (four normalized numbers or null). Keep audio analysis local, never grant the frame microphone access, and test with simulated devices. See `js/desktop/apps/wasbas/AGENTS.md` for lifecycle and `../internal/wasbas/AGENTS.md` for handbook and compiler checks.
- WasBas loads its project library and command palette before the IDE root through `js/desktop/core/module-loader.js`. Keep the script order test and 16 WasBas locales aligned. Preview assets belong to one run and must be copied before transfer to the sandbox. See `js/desktop/apps/wasbas/AGENTS.md` for library and editor behavior.
- WasBas player windows live inside one sandbox viewport. Keep a window's controls mounted when raising, dragging, closing or reopening it. Use pointer capture and keyboard movement on title bars. Clamp positions after resize and retain one shared graphics surface. Test overlapping windows, the window strip and headless behavior with the interpreter contract in `../internal/wasbas/AGENTS.md`.
- WasBas `FileTransfer` binary import reads one user-selected file up to 4 MiB locally. Preserve each byte as a string code unit. Discard late reads on cancel or teardown, keep JSON/CSV at 16 KiB and prohibit binary export. P8 is a separate text-only export. Assemble the caption and up to seven 16 KiB parts, require the cartridge header, reject NULs and cap the confirmed download at 131072 code units. Check `scripts/wasbas/test-designer-adapters.mjs` and the C64, Spectrum and Pico Station browser tests.
- WasBas forms share `js/wasbas/runtime/gui.js` and `css/wasbas-forms.css` between Design, the sandbox and standalone HTML. Use native controls, plain text and the existing graphics canvas. Keep all form palettes and stage artwork offline in the shared CSS. Apply only the fixed theme identifiers and preserve widget nodes, focus and canvas state on theme changes. Release the observer, DOM and event queue on stop, replacement or exit. Verify the desktop form test and offline export with timer, input, 2D and 3D.
- Keep `AuraGoLight` and `iOS` form windows light against darker stages. `TestWasBasLightFormContrastBrowser` checks at least 3:1 contrast against the brightest gradient stop. Keep the designer swatches in sync.
- A standalone WasBas export embeds `js/wasbas/standalone.js`, `css/wasbas-standalone.css`, the runner bridge and required runtime files. Keep them available in the packaged UI, including `js/vendor/wasbas/LICENSES.txt` for 3D, Bfxr and tracker playback. A downloaded app must start without AuraGo or network dependencies and use a separate browser store per export. Include the optional opaque transport only for network imports.
- WasBas `runtime/data.js` and `net.js` expose document operations and polling handles. Keep the runner offline and use a private MessageChannel to a separate `transport.js` frame after the trusted player authorizes a request. Bound fetch bodies and socket queues, omit HTTP credentials and redirects, reject binary messages and close on teardown. Check real local connections in the IDE and an exported HTML file.

- Disk Management uses the Desktop app loader and `lang/disk_management`. The Virtual Desktop Config section sends the masked pairing field to `/api/vault/secrets` and checks the saved state through the existing disk inventory endpoint. Keep the field outside the config draft. The File Manager keeps `host_volume` mount IDs in tabs and favorites and refreshes source permissions on the mount-change event. Verify `TestDesktopDiskManagementBrowser`, `TestDesktopDiskManagementTranslations` and the existing cloud-storage smokes.

- AuraGo DynDNS loads its script, CSS and `lang/dyndns` on demand. Keep it out of taskbar previews and window snapshots. Verify the app through `TestDesktopDynDNSLocales` and `TestDesktopDynDNSBrowser`. See `js/desktop/apps/dyndns/AGENTS.md`.
- SystemGuard loads its assets and the `lang/systemguard` locale on demand. The desktop app owns passive scan, Guardian event and monitoring views. Follow `js/desktop/apps/systemguard/AGENTS.md` for lifecycle and verification.
- TurboFlash lazy-loads its own scripts, stylesheet and `lang/turboflash` dictionaries. Its Web Serial and WebUSB operations use the projected Desktop policy. See `js/desktop/apps/turboflash/AGENTS.md`.
- ESPSDR loads `lang/espsdr` and `lang/turboflash`, the shared ESP modules and the local ESPARGOS receiver. The instrument has a theme-independent palette. See `js/desktop/apps/espsdr/AGENTS.md`.

- The Video Generation config exposes Agnes Video 2.5 models and their valid size and duration ranges. The automatic choice displays the effective model even when the selected provider supplies a chat model.

- Homepage configuration explains local project libraries and the Tailwind container requirement in the existing permissions help. Keep the message translated in all Homepage configuration locales. The Studio preview retains its sandbox and loads public modules from preview origins that allow CORS.

- Everyday shell modules are bundled from `js/desktop/core/`. `window-layouts-runtime.js` provides the same nine layout rectangles for preview and snap; minimum- or maximum-size violations disable a layout instead of changing its rectangle. `window-layout-menu-runtime.js` owns the layout menu and the maximize button gestures that open it; it is bundled right before `window-interactions-runtime.js`, which owns snapping, placement, focus and close. Half-to-quarter keyboard transitions retain the original restore bounds. Session snapshots store the free geometry with a validated snap zone; unsupported layouts fall back to bounded free geometry after reload. The calculator also saves its registered viewport restore target separately from live bounds, so a temporary short viewport does not replace that target; other apps keep their saved free or maximized restore geometry. A no-op or cancelled resize retains its snap state. Maximize-button context/long-press and window menus expose layouts; the partner chooser uses eligible windows on the current workspace. `closeWindow` resolves `accepted`, `cancelled` or `skipped`; snapshot batches wait sequentially and stop at cancellation.
- Desktop startup restores the saved session before opening an app named by the URL. After dispatching the launch, `openInitialDesktopApp` removes the `app` parameter from the current history entry and retains the other query parameters and hash. Verify opening, closing and reloading in `TestDesktopSessionRestoreBrowser`.
- Operator guidance is `../documentation/desktop-shell.md`. `../scripts/AGENTS.md` lists the focused Node checks, also run by `test-ui-regressions.mjs`. Integrated acceptance includes `TestDesktopEveryday*`, `TestDesktopCustomWallpaperBrowser`, `TestDesktopPersonalizationSettingsBrowser` and the workspace/session-actions browser fixtures with browser opt-in. Browser/OS shortcut interception and real assistive technology still require client acceptance.
- The central file picker (`js/desktop/core/file-dialog-*.js`, `css/desktop-file-dialog.css`) is the only file and folder chooser of the desktop. A Save caller that needs a particular initial output format passes `defaultFilterIndex`; otherwise Save opens on All files and Open selects the first filter. Native `<input type="file">` elements opt in with `data-vd-picker`; `ui/desktop_file_input_picker_test.go` fails on any other. Dialog radii come from the tokens `--vd-fd-r`, `--vd-fd-r-sm` and `--vd-fd-r-box`, which square themes override. Operator and API guide: `../documentation/desktop-file-picker.md`.
- `settings-catalog-runtime.js` owns the Settings descriptors consumed by Settings, Start and Spotlight. `settings-runtime.js` serializes confirmed settings writes and emits `aurago:desktop-settings`; theme presets remain atomic. Search surfaces own separate abort/generation/page states and show local matches immediately. Default-app choices share `file-associations-runtime.js` with Open With, preserve unavailable mappings and expose explicit reset.
- Notification policy is versioned browser-local `localStorage` with tab synchronization. Do Not Disturb and per-app toast/sound rules suppress delivery, not recording, and stay usable with a read-only Desktop. `notification-center-runtime.js` owns the only 40-entry history; bounded sanitized records use `sessionStorage` only after auth scope validation. Volatile records stay in memory, and auth-end/expiry/scope changes purge history. Opening the center never marks entries read; opening a record and the explicit read-all control do. An app's launch context survives only through a per-app branch in both context sanitizers — `cleanContext` (record path) and `notificationContext` (click path) — validating the exact ID shape; a context without both branches is dropped. `TestDesktopDetectiveOpensTheNotifiedCase` pins the chain for the `detective` `case_id`.
- Desktop toast stacks stay below the tallest in-window titlebar so a paused notice cannot cover window actions; global-menu layouts start below both the global bar and window titlebar. Keep the explicit close control and pause-on-pointer/focus behavior. Exercise the SDK inside its sandboxed frame. Verify `TestDesktopToastAvoidsMaximizedWindowTitlebarBrowser`.
- `quick-settings-runtime.js` uses shared settings writes for desktop sounds, animations and supported theme modes; browser-local DND stays usable read-only. `clock-calendar-runtime.js` reuses Calendar month/agenda helpers, owns abortable appointment loading and preserves focus across asynchronous renders. Shell popovers stay within the available viewport after theme/size changes.
- Quick Settings and the clock calendar use each theme's existing button, title and selection materials. Keep calendar dates on one baseline when event marks appear and preserve native checkboxes in forced colors. The workspace marker, launcher sliders, switches and Start search rule follow the existing interaction states. Their CSS transitions use `--vd-shell-feedback-ease` and require both enabled window animations and OS motion permission. Verify `TestDesktopThemeTrayFeedbackBrowser` and `TestDesktopEverydayMonthCalendarBrowser`.
- Tray popover geometry changes without CSS transitions, including reduced-motion overrides. Browser tests that require a running animation explicitly emulate `prefers-reduced-motion: no-preference`; cancellation assertions run in the same browser turn as their trigger.
- `media-session-runtime.js` exposes cloned `snapshot`, immediate `subscribe`/unsubscribe and asynchronous `dispatch` for the selected owner, even without native MediaSession support. Preserve owner priority/activation; native callbacks absorb handler rejections while shell consumers receive them. Playback status is idle/paused/playing/buffering/ended/error, with unavailable only when no owner exists. The quick panel never creates a player.
- `file-history-runtime.js` shares at most 20 volatile action groups between Desktop and File Manager, with opaque server receipts only. A confirmed new local file action clears redo, including receiptless writes, XHR uploads and local storage transfers. An in-flight batch finishes its current step first. Reads and confirmed refusals leave history alone. A missing final response to a transfer that could change local files clears redo. Verify `TestDesktopCloudStorageErrorsBrowser`. Confirmed batch members survive partial failure and ambiguous outcomes are never replayed. Verify `TestDesktopFileHistoryClearsRedoAfterWriteBrowser`. Clear invalidates in-flight runs and queued records; auth-end also rejects late producer records for the rest of that page's lifetime. Root shell producers record actual destination paths and refresh all live local File Manager views. Writer refreshes only currently matching local folder listings after a successful document write, preserving active filters and selections; for repeated refreshes of one folder, only the newest response may update a view. Transient Undo toasts capture the action ID; callbacks never enter notification history. Editor and iframe text shortcuts retain their own scope.
- Desktop icon Enter activation follows a focused icon when one has focus and
  updates the current selection before opening it; body-level activation keeps
  the last desktop selection. Verify the source path in
  `TestDesktopIconEnterUsesFocusedIcon` and both Tab directions between Files and
  Trash with `TestDesktopIconShortcutsStayOnDesktopBrowser` on the built bundle.
- `workspace-manager-runtime.js` owns the revisioned 1–8 workspace list and accessible manager. Stable IDs, user names, order and cumulative deleted-ID destinations come from the server. `settings-runtime.js` reconciles existing live windows in place; never restore/rebuild them on a conflict. Session saves capture live state when their write queue drains. Other queued protected writes may use a newer revision only while their original layout and overwritten values still match. Never replay an uncertain or conflicted mutation.
- Custom backgrounds store `file:<workspace-relative path>`, with global `appearance.wallpaper_fit=cover|contain`. The image endpoint revalidates content on every load; `custom-wallpaper-runtime.js` owns abort/generation checks and object-URL release. Space changes apply/release images; missing files retain their setting and show a visible fallback. Normal file previews retain their existing contract.
- `session-actions-runtime.js` coordinates all logout entry points. Snapshot all windows and pure app inspections, gather every decision first, then save sequentially with revision/dirty checks and revalidate before logout. Never invoke `beforeClose` as preflight, discard drafts, stop players or dispose windows during preparation. Changes, cancellation and save failure leave windows open. Unknown close guards block logout until the user resolves the window. Auth expiry bypasses dialogs; without authentication the Start logout control stays hidden. Root window disposal unregisters participants.
- `window-overview-runtime.js` supplies the shared app-group, keyboard-switcher and snap-partner dialog. Normal lists default to the logical current workspace even on compact displays and explicitly offer all workspaces; include minimized windows and keep stable IDs/names. Taskbar grouping separately follows visible windows, preserving compact visibility. Root callbacks revalidate snap candidates and select the logical workspace before restoring focus. Standard reconciles one button per app for both pins and running windows; Fruity retains its catalog, explicit visibility and pin order. Preview close actions use existing guards and snapshot batches; cancellation keeps the card, and late completions must not focus a dismissed or reopened dialog or steal focus from a competing modal. Destroy observers/listeners on close and close on auth end. Shared accessibility selectors include the overview panel/backdrop. Browser coverage lives in `desktop_window_overview_browser_test.go`.

- Taskbar and dock show the visible window count for groups of two or more. The layout menu draws its nine diagrams from `desktopWindowLayoutRect`; the drag preview immediately occupies the destination rectangle. The window overview uses the active theme's materials and equally sized preview wells. Keyboard selection updates the mounted cards and scrolls the chosen card into view. Entrance feedback obeys both motion settings. Verify `TestDesktopThemeWindowDetailsBrowser`.
- The widget drawer starts hidden from assistive technology and inert. Opening sets it modal, moves focus to Close and makes `#main-content` inert while preserving its prior state; Tab wraps inside the visible drawer. After a successful show/hide, keep focus on that widget's replacement action. Closing restores the background and returns focus to the visible opener or, if resizing hid it, to the visible Start button before hiding the drawer from assistive technology. When Escape closes it, the shell consumes that keydown, every repeat and its keyup before generated SDK frames can receive a partial press. Verify `TestDesktopWidgetDrawerFocusBrowser`.
- When desktop widgets would be clamped horizontally, `syncWidgetGrid` reflows them beside the icon columns without persisting the temporary layout. Grid mode disables dragging, allows vertical scrolling and keeps actions inside their cards. A narrow first render must restore the saved positions once they fit. At 820 px and below widgets stay in the drawer. Verify `TestDesktopWidgetLayoutBrowser` across the saved layout boundary and the drawer breakpoint.
- Preview markup is generated on demand for visible cards using passive layout/text projection, with a 512-node and 32-KiB text/attribute budget. Sensitive apps, editable fields, embedded documents, live canvas/media, unsupported custom elements and oversized content receive an icon/title fallback. Skip resource/active nodes before creating preview DOM; never copy active URLs, scripts, IDs or event handlers. Text size and high contrast affect owned shell controls; embedded apps retain their own document and accessibility contracts.

- Shared browser smoke cleanup closes, kills and reaps its launched browser before removing the profile or returning to test-owned directory cleanup. Preserve central browser opt-in and verify `TestBrowserSmokeCleanup` with opt-in enabled.
- Theme occlusion checks measure the actual window content bounds. The pencil canvas of Electronic Dreams keeps zero alpha over every visible window and the taskbar, frames included. Verify `TestDesktopExperienceEffectOcclusionBrowser` and `TestDesktopExperienceSketchbookMarksBrowser`.

- Desktop file drops belong to the workspace background and `#vd-icons` only.
  Events bubbling from app windows, widgets, dialogs or already handled drop
  targets must never create or move Desktop files. Preserve deliberate host,
  local and cloud file drops onto the Desktop and app-owned import handling.
  Verify `TestDesktopFileDropsStayOnDesktopBrowser`.

- Config VM status distinguishes enabled/configured state, control-plane health and server-verified workspace compatibility; it states that no live guest-agent probe ran and marks the last setup result historical. Unknown setup states never become successful installation. A transient compatibility-gate response uses localized unverified feedback and does not recommend repair. Keep the Anthropic-compatible provider selector associated with its visible label and scope help. Preflight shows localized structured host facts, and an unsupported result also names the server's `result.issues` (the response message only when there are none) with the warnings. Config VM regressions load the production rendering/feedback dependencies through `scripts/config-test-runtime.mjs`, model response status/body methods and await confirmed asynchronous deletions. Atomic list credentials follow the current draft entry after reorder/removal; a saved numeric index cannot restore another entry's mask. Verify `TestVirtualComputersStatusSummaryBrowser`, `TestVirtualComputersAgentProviderUsesConfiguredProviderReference`, `TestVirtualComputersConfigSaveLocalizesUnverifiedCompatibility`, `TestVirtualComputersNewTranslationsExist`, `node scripts/test-ui-regressions.mjs` and the Config browser tests.
- VM, SIP, provider and Tuya gate notices from `PUT /api/config` map only recognized codes and fixed validation strings to localized copy. Unknown error fields use the generic save feedback, which the UI assigns as text. The VM agent-control switch has a visible label and switch state. Enter and Space toggle it once, and the shared Config switch handler restores focus to a visible replacement with the same path after a synchronous rerender. Verify `TestConfigVirtualComputersAgentControlGateFeedbackBrowser`, `TestConfigVirtualComputersAgentControlToggleKeyboardKeepsFocusBrowser` and all sixteen Config VM and common locale sets.
- Desktop workspace UI distinguishes unverified compatibility from a confirmed incompatibility: both block agent work, but only a confirmed mismatch exposes Install / Repair. Verify `TestVirtualComputersRepairDegradesAndBlocksAffectedJobsBrowser`.

- Desktop phone and tablet layouts keep window controls and shell navigation
  inside the viewport. Narrow-capable apps receive the actual available width;
  do not force a wide workspace on an app with responsive navigation or panels.
  Only inherently wide workspaces use horizontal scrolling inside the content
  area, with the titlebar outside that scrollport. Keep mobile maximization and
  the wide-app classification consistent, including viewport/orientation changes.
  On touch screens, plain Fruity windows reserve the full 52 px mobile titlebar
  before the first content row. Check `TestDesktopAuroraBrowser` with
  `AURAGO_SETTINGS_SIDEBAR_FOCUS=1` in addition to mobile layout coverage.
  Automatic mobile fullscreen retains normal pixel bounds and ends on return to
  desktop mode, including minimized windows; explicit maximization stays intact.
  Preserve touch scrolling, reachable filters/actions and existing app state;
  the mobile dock keeps its app-menu launcher and app-switching buttons visible.
  Dock hover headroom never takes the pointer, for touch or mouse (dock contract
  in `js/desktop/core/AGENTS.md`).
  The focus reveal for the on-screen keyboard (`ensureFocusedControlVisible` in
  `core/window-interactions-runtime.js`, wired to the document `focusin` in
  `core/sdk-events-bootstrap.js`) nudges a focused input, textarea, select or
  editable above the keyboard. A control at least as tall as its scrollport is
  the scroll content itself (Autor's document surface): it is left alone, because
  nudging by its own bottom jumps to the end of a document. Verify
  `TestDesktopFocusedControlRevealKeepsDocumentTop`, which runs the real boot
  path (the fixture shell registers no `focusin` listener).
  Verify `TestDesktopMobile` with `AURAGO_RUN_BROWSER_SMOKE=1` in Standard and
  Fruity at phone, tablet and desktop widths.

- Shared QR editing is lazy key `qr`: `js/desktop/shared/qr-dialog.js` and
  `css/desktop-qr.css`. Writer, Sheets and Pixel use the same local Go renderer,
  scanner, configuration normalizer and CSV batch service. Payloads stay in POST
  bodies, never URLs; previews do not publish files. `desktop.qr_*` and QR agent
  Config/help keys live in all sixteen Desktop locale files.
- Calendar QR drafts capture one RFC3339 creation timestamp for stable DTSTAMP
  bytes across preview, styling and export; configuration import retains the
  normalized timestamp. vCards expose separate work/private/mobile numbers;
  local telephone numbers are retained with the core's country-context warning.
- A QR dialog belongs to its initiating window and captured document/selection.
  Preview, export and insertion use the same configuration revision; superseded
  responses cannot replace a preview or mutate another document. Close/dispose
  aborts requests and file readers, clears drafts/listeners/timers, revokes blob
  URLs and stops all camera tracks, including a permission request that resolves
  after close. Scanned content is text only and never executes.
- QR localStorage contains only compact/full-view and pinned-control preferences.
  Full configuration files include content, captions and embedded resources only
  after explicit save; `/api/qr/config` normalizes images before download. Raster
  and restricted SVG logo/background uploads are normalized by Go, never browser
  SVG execution; scanning accepts PNG/JPEG/GIF/WebP. Explicit guarded URL imports
  never create rendering-time network dependencies. Fonts use the fixed local
  catalog in `fonts/qr/AGENTS.md`.
- QR agent exposure (`tools.qr_code.enabled`, default off; `readonly`, default on)
  is separate from human editor access. Read-only agent access permits scanning
  and catalog reads; publication remains disabled. Existing editor restrictions
  still govern insertion. Verify `TestQRDialogWriterPixelBrowser`,
  `node scripts/test-pixel-qrcode.mjs`, `node scripts/test-qr-config.mjs`, the
  Pixel suite and Desktop i18n checks;
  actual camera hardware and printed-page scanning remain separate acceptance.
  Operator workflow and input/output limits are in
  [QR codes](../documentation/qr-code.md).
- QR CSV file imports decode UTF-8 strictly, accept an optional UTF-8 BOM and
  retain the prior draft on invalid encoding. Late file reads cannot replace a
  newer selection or edits. Insertion callbacks receive the operation's abort
  signal; closing or changing the dialog must cancel pending insertion work.

- Dashboard integration labels pair configuration with observed state and time when available. Keep untested services neutral. Distinguish GitHub authentication and access failures from an empty repository list in Config and Dashboard. Verify `TestDashboardAuditFiltersAndControlsBrowser` and `TestGitHubPermissionsBrowser`.
- Dashboard Tools owns the self-test card (`js/dashboard/self-tests.js`): explicit Start/Stop, read/fixture/exact-binding profiles, a saved-run chooser that never submits a new job, assessed-case progress and disjoint verdict counts before a closed details table and fixed same-origin Markdown/JSON downloads. Dynamic values use `textContent`; prevent duplicate starts, discard stale requests and stop polling while hidden. Keep `dashboard.selftest_*` aligned in all 16 locales. Show selected targets before unrelated results without reordering stored data. Render known `integration:<name>` identifiers with the existing `config.section.<name>.label` localization while preserving technical selector values, stored cases and download data; unknown IDs stay verbatim. Distinguish tool and integration entries when kind metadata is available. Show enabled but non-callable targets with a localized prerequisite reason and disable only that target; keep All and other targets usable, and treat missing legacy `callable`/`status` fields as unknown rather than blocked. Keep prerequisite details in a keyboard-accessible, collapsed disclosure with a short field description; do not make the long list live or reset its open state on inventory refresh. Wrap long target names at narrow widths. Keep status codes off the DOM. Block Start until a fresh inventory loads. Keep saved runs readable during a catalog outage and refresh target availability independently of the history request. Preserve a vanished selected target as unavailable so refresh cannot silently broaden a single-target request to All. Verify `TestSelfTestDashboard*` and `node ui/testdata/selftests.cjs`; backend/evidence contracts belong to `internal/selftest/AGENTS.md`.
- Dashboard selects use their card and column headings. Keep collapse labels, titles and ARIA state together. Disable bulk audit deletion when pending, empty or stale. Show invalid log patterns as field errors. Verify `TestDashboardAuditFiltersAndControlsBrowser` under the normal browser opt-in.

- Speech Output defaults to `phonon` with automatic language/voice on fresh setup.
  The Phonon picker uses `AuraConfigState`, retains manual voices across navigation
  and async catalog refreshes, and separates downloads from selection/saving.
  Catalog reads are passive; only explicit download buttons install a voice.
  Late responses cannot repaint another section. Keep all sixteen TTS locales
  and `TestPhononConfigDownloadAndDraftBrowser` aligned.
- The shared `ChatAudioPlayer` download leaves filename selection to the response
  `Content-Disposition` or URL. Never force an MP3 extension onto WAV or other
  audio formats. Verify `TestChatAudioDownloadPreservesFormatBrowser` with browser
  smoke enabled, including signed URLs and the original downloaded bytes.

### Render and asynchronous ownership

- Dashboard prompt analytics show module selection, base formatting and request
  fitting separately. Base history uses `recent`, budget history `recent_fits`;
  never stack or sum these different populations. Label text sizes as UTF-8
  bytes, distinguish buffered windows from lifetime request/cache counters, and
  show missing metrics as unknown rather than zero. Positive percentages below
  0.1 display `< 0.1 %` in the active locale. Verify `TestDashboardPromptLocales`
  and `TestDashboardPromptStagesBrowser` in both dashboard themes and widths.

- Dashboard big cards (prompt, tooling telemetry, KG health and quality, memory)
  show a KPI row first (`renderDashKpiRow` in `js/dashboard/main.js`: page-locale
  numbers, an em dash for missing values, `data-action` buttons) and keep every
  detail block in `<details class="dash-disclosure" data-disclosure="<card-id>:<key>">`,
  closed in the markup. `js/dashboard/dash-disclosures.js` stores open blocks in
  localStorage `dash-disclosures`, re-opens them at boot and after each section
  load, resizes charts on open and fills summary counts (`setCount`). CardState
  error/restore replaces card bodies, so listeners must be delegated. A new block
  needs a key, a `dashboard.*` summary label in 16 locales and an entry in its
  `assertDashboardBigCard` test. Verify `TestDashboardDisclosureState`,
  `TestDashboardKPIHelpers`, the `*PutsKPIsFirst` tests and
  `TestDashboardDisclosuresBrowser`.

- Dashboard shell finishing layer: `css/dashboard-shell.css` pins section headers
  below the sticky app header (`z-index` 60 against the header's 80), unpins them at
  `<= 640px`, and trims them for compact density; `.dash-content` keeps a skip-link
  scroll margin. Every section refresh sets `aria-busy` (`main.js`), so the spinner,
  accent border and `cursor: progress` key off that attribute; a few section modules
  also add `.is-busy`. `js/dashboard/dash-router.js` calls
  `scrollTo({ top: 0, left: 0, behavior: 'instant' })` because `enhancements.css`
  sets `html { scroll-behavior: smooth }`: section switches land immediately, while
  in-page anchors stay smooth. Hover surfaces are gated by `@media (hover: none)` and
  press feedback by reduced motion. Verify
  `TestDashboardPolishKeepsOrientationAndRefreshFeedback`, `go test ./ui -run Dashboard`
  and a wide/narrow/light/busy visual pass.

- Google Workspace exposes separate Gmail read, send and label-change grants. Revocation applies after saving; enabling additional OAuth scopes may require reconnecting. Label changes default off and readonly overrides them. Verify TestGmailLabelPermissionBrowser and all sixteen locale bundles.

- LDAP Config offers one transport dropdown (LDAPS, StartTLS, plain), preserves the legacy use_tls selection until edited, and retains custom ports when switching modes. All sixteen LDAP locale bundles describe the transport; verify TestLDAPTransportConfigBrowser.

- Escape text before every Markdown fallback. Generic image/audio/video sources use the shared same-origin media allowlist; external images become deliberate links. Preview iframes retain sandboxing. Logout sends same-origin POST.
- Config saves bind to the sent snapshot and retain edits made while requests are in flight. Chat HTTP/SSE/recovery responses bind to session and request generation. All close gestures await the window's asynchronous guard; file dialogs remain pending while a write is in flight.
- A Config switch handler that re-renders `#content` first sets the clicked `.toggle` to its new value (`on`, `aria-checked`), before `AuraConfigState.set`, `setDirty` or `markDirty`: their `syncFromDOM` and the bubbling document click listener still read that switch, even once detached, so a stale one reverts the draft. Deferring the re-render does not help. Verify `TestConfigRerenderingTogglesKeepDraftBrowser` with `AURAGO_RUN_BROWSER_SMOKE=1`.
- A locked Config switch (`disabled`, `aria-disabled="true"`, `data-disabled="true"` or `.cfg-toggle-disabled`) is not an edit: AuraConfigState ignores clicks on it. Any edit and Save still `syncFromDOM` every switch a section shows, so a lock keeps the switch showing its draft value; only a deliberate forced value may differ (embeddings `local-granite` turns multimodal off, the VS Code debug bridge forces `mcp_server.enabled`/`require_auth` on, HTTPS forces `auth.enabled` on). Verify `TestConfigStateIgnoresClicksOnLockedSwitchesBrowser`, `TestConfigLockedFirewallSwitchIgnoresClicksBrowser` and `TestConfigSaveKeepsLockedFirewallValueBrowser` with `AURAGO_RUN_BROWSER_SMOKE=1`.
- Shared modals queue independent promises. Vault prompts have bounded expiry and cancellation, clear sensitive drafts on close, and never let late results close a newer prompt. Highlight original text nodes rather than escaped HTML.
- Verify `TestCodeQualityBrowserBoundaries` with `AURAGO_RUN_BROWSER_SMOKE=1`, existing chat/config/Tresor browser checks and rebuilt bundles.

- `js/shared/shared-core.js` renews an authenticated session through
  `/api/auth/activity` only for trusted pointer, keyboard, input or wheel events
  in a visible page, throttled to once per 30 seconds. Background polling, SSE,
  focus and visibility changes never count as activity. Expiry checks read the
  server status so another tab's renewal is respected; logout stops renewal and
  waits for an in-flight cookie update before clearing it. Keep the timeout help
  in all sixteen Config locales aligned. Verify `TestAuthSessionBrowser`.

- Quick Connect serial sessions use the live bootstrap capabilities, fail closed
  on the Desktop WebSocket disconnect, and dispose on `aurago:auth-ended` before
  logout or expiry redirects. `aurago:desktop-policy` carries serial grants,
  readonly and remote timeout values; device traffic never renews authentication.
  Embedded apps retain `serial 'none'`. A missing grant names its config switch
  instead of showing an empty port list. Keep all sixteen serial/profile and
  configuration translations aligned. See `js/desktop/apps/quick-connect/AGENTS.md` and
  `documentation/quick-connect-serial.md` for lifecycle and hardware acceptance.
- Retro-Net in the Desktop Terminal follows the live `retronet_enabled` grant
  (bootstrap and `aurago:desktop-policy`; default on, off when readonly). The
  browser names only directory entry IDs, never a host or port. Keep all
  sixteen `desktop.terminal_retronet_*` and Config toggle translations aligned.
  See `js/desktop/apps/terminal/AGENTS.md` (Terminal), `internal/retronet/AGENTS.md`
  and `documentation/retro-net.md`.
- The Config CYD web flasher (`cfg/cyd.js`) needs a secure context,
  `navigator.serial` and a Permissions-Policy that allows `serial`
  (`document.permissionsPolicy || document.featurePolicy`). Otherwise it shows
  `config.cyd.flash_unsupported`, disables flashing and creates no token or ESP
  Web Tools installer. Keep the device URL contained so it cannot push
  neighboring actions outside a narrow view. Verify
  `TestCYDFlasherDetectsPolicyBlockedWebSerialBrowser` and
  `TestCYDLongDeviceURLKeepsActionsInViewportBrowser`.

- `cfg/llm_router.js` uses the shared saved/draft config path. Empty provider
  clears its model override; missing saved providers remain visible. Preview
  requires a clean draft and uses saved settings; it simulates route selection
  without running the selected target model or task. Its local-rules, Helper and
  Decisions rows distinguish not-run, skipped, checking, checked, timeout and
  failure; input edits clear stale statuses. Explicit Helper/Decisions checks
  can contact their configured classifier and may incur charges. `common.llm_router.*` covers all
  sixteen locales. Chat/Desktop `llm_route` badges use text-only, turn-scoped
  metadata. Their `AuraLLMRouteLabel`/`AuraLLMRouteBadge` helpers live in the
  production `js/shared/shared-core.js`; browser tests must use the page's
  loaded helpers without injecting them from legacy `shared.js`.
  Dashboard counters never imply unreported usage is free. Verify
  `TestLLMRouterConfigBrowser`, `TestTaskRouter*`, `TestLLMRouter*` and canonical UI bundles.
  Offer Agnes chat providers and their configured models, including models newer
  than the catalog; exclude Agnes image/video generation choices.
- Config personality/provider dropdowns (`personalities_ref`, `provider_ref`) never drop a saved value: an
  unknown value stays selected as "(missing)", and a failed list load keeps it as "(list unavailable)" with an
  inline retry that refreshes the options in place. Keys live in `lang/config/common/` for all sixteen
  locales. Verify `TestConfigChoiceSelectsKeepSavedValueWhenListsFailBrowser`.
- `PUT /api/config` replaces lists wholesale, so a Config section with per-index
  `data-path` controls (`list.<index>.<field>`) must never patch single indexes.
  It calls `AuraConfigState.markAtomic('<list>')`, adopts the draft list before
  rendering or changing it, and publishes additions and removals with
  `AuraConfigState.replace('<list>', list, render)`, then `setDirty(true)`.
  `replace` re-renders before it notifies: main.js subscribes `setDirty`, which
  reads every rendered control back, so a plain `set` would write the old list's
  controls over the new one. The patch then carries the complete list, including
  fields the cards do not render. Lists: `go2rtc.streams` (`cfg/go2rtc.js`, keeping
  `source_configured`, `detection`), `a2a.server.skills` and
  `a2a.client.remote_agents` (`cfg/a2a.js`, re-rendering only the list container;
  keeping skill `tags` and the masked agent credentials), both
  `three_d_printers.*.printers` (`cfg/three_d_printers.js`). Verify the Config
  list cases in `node scripts/test-ui-regressions.mjs`.
- Local SMB/NFS Config (`cfg/network_shares.js`) keeps allowed roots, SMB
  principals and NFS clients as whole JSON lists. Update the hidden value
  before notifying draft listeners. Replace rows only in the changed list
  on Add/Remove and retain the focused field during typing. After Save,
  refresh the visible section from the latest runtime probe. Keep share
  actions unavailable throughout a host probe, even if a concurrent
  status response rebuilds the table. A superseded status request
  cancels the probe notice so it cannot contradict a newer result. Run the full `TestConfigNetworkShares`
  group with browser tests enabled.

- go2rtc Config treats both absent media enums and legacy empty strings as their
  neutral defaults in the draft and saved comparison baseline. Opening a section
  or undoing edits must leave it clean; normalization must preserve actual draft
  changes and masked sources. Verify `TestGo2RTCLegacyMediaConfigStaysCleanBrowser`.
  Auto playback uses separate RTC-signaling and alternative-media sockets: the
  losing media socket closes on RTC selection, while signaling loss still stops
  the peer. Explicit disconnect clears pending reconnects. Verify
  `TestGo2RTCPlayerProtocolsBrowser` against the pinned fixtures.

- The Network Cameras app starts every camera preview without sound. The toolbar
  sound switch turns the sound of the running previews on and off without
  restarting the stream, and the choice is remembered in the app preferences
  for the next start, so a preview only plays sound when it was left on. The
  viewer page stays muted until the app sends the same-origin
  `aurago:camera-muted` message. Verify `TestDesktopNetworkCamerasSoundPreferenceBrowser`
  and `TestGo2RTCViewerSoundBrowser`.

- Newspaper's audio player persists across redraws. The reader exposes per-channel formats and local Chromecast times under the separate Config permission. Verify archive playback, one-time overrides and scheduled Cast in `TestDesktopNewspaperBrowser`.
- Newspaper is a lazy built-in Desktop reader with a separate editorial paper surface and Config/Dashboard entry. Keep all sixteen Desktop, Config and Dashboard locale keys aligned, both icon manifests registered, and the generated main Desktop bundle current. Config exposes the search cap (32 by default, 1–64 including retries); shared capability responses distinguish setup reasons from last-attempt failures. The reader preserves optional research counters and topic gaps, including legacy runs without them. A bounce-suppression message must not imply that the recipient address is invalid without the original SMTP evidence. Verify `TestNewspaperResearchTranslations`, `TestNewspaperConfigResearchBrowser` and `TestDesktopNewspaperBrowser` at wide/narrow sizes in both themes; backend contracts live in `internal/newspaper/AGENTS.md`.

- Tresor is a lazy built-in Desktop app with locally packaged Argon2id JS/WASM, a decorative vault-door SVG, and browser-only AES-GCM keys. Keep both theme icon manifests, `desktop.app_tresor` and `tresor.*` in all sixteen Desktop locales, and the generated main bundle current. Notes autosave with encrypted local drafts; Desktop close awaits saves and shows failures. Explicit, idle and pagehide locks clear decrypted state immediately, independently of network writes. Preserve editor/record association after failed loads and draft titles across dialogs. Verify vendor drift, crypto vectors, `TestTresorTranslations` and `TestDesktopTresorBrowser` (including failure recovery); the storage contract is `internal/tresor/AGENTS.md`.
- Chat history loads are session-generation bound through every rendered batch; a late fetch or animation-frame continuation cannot append to a newer session. Store dialogs clear input values and attributes on close/dispose, and late API responses cannot reopen them. Verify `TestChatHistorySwitchDropsLateBatchesBrowser` and `TestSoftwareStoreDisposesSensitiveDialogsBrowser`.

- Radio, Personal Radio, and RTL-SDR use separate icon keys and assets in both Papirus and WhiteSur. Keep the backend app manifests, Desktop mappings, theme manifests, and generated main bundle aligned; verify `TestDesktopRadioAppsHaveDistinctThemeIcons`.
- App-specific icons take precedence on shortcuts, launchers, title bars, the taskbar and the dock. Preserve app identity on refresh. `core/icon-theme-runtime.js` resolves installed Linux themes by name, size, scale and inheritance before bundled fallbacks. Keep private assets in the shell. Embedded SDK frames fall back to Papirus. Register installed FontFaces by opaque ID and drop them on removal. See `js/desktop/apps/appearance/AGENTS.md` for Icons and Fonts and `TestDesktopAppearanceBrowser` for coverage.
- Resolve the appearance launchers by their built-in entries so a generated project can retain its original ID. Share pending index requests across the shell and picker. Recover failed layers without replacing healthy parents or applying late results to another theme. A failed FontFace needs a fresh instance. Verify `TestDesktopAppearanceRecoveryBrowser`, `TestDesktopAppearanceFontLoadingBrowser` and `node scripts/test-desktop-icon-refresh.mjs`.
- Bundled app icon selection prefers an explicit themed app mapping, then app-owned artwork, then app-id or generic manifest aliases. App-id aliases must not replace declared artwork. WebAmp uses its own music-player logo while the native audio-player keeps its theme icon. `appLogoPaths` in `core/desktop-foundation.js` owns the original bundled artwork for Detective, Kaggle, Pet Picker, Retro Games, ByteStash and code-server. FindIt retains its metadata logo. Generic `search`, `code` or `heart` must never hide this artwork. Local logo URLs carry `BUILD_VERSION`, like theme images. Start-menu logos have no inner padding and share the themed icon size, including Fruity's 38 px tiles. Papirus/WhiteSur full-size `run` and `refresh` use a blue foreground for dark-menu visibility. Mini action icons remain separate. Verify `TestDesktopAppIdentityIconsBrowser` in both icon themes and schemes, plus the existing shortcut/store icon contracts. The Dock hover fixture declares a native fine-pointer/mouse profile. Touch profiles intentionally reserve no hover-label headroom.
- Desktop app shortcuts use the current localized app label when the saved label still matches the app manifest default; custom shortcut and dashboard labels stay verbatim. The seeded Trash shortcut uses `desktop.notes_trash` only while its name remains `Trash`. Verify these labels and custom-name preservation in `TestDesktopAppIdentityIconsBrowser`.
- Shared Desktop action icons use `core/mini-icons-runtime.js` aliases and `img/desktop-mini/symbols.svg` supplements when the selected theme has no artwork. Keep transport, flip, history and test glyphs available to every app's window/context menus; app-local SVG dictionaries do not supply shell menus. Verify `node scripts/test-desktop-icon-resolver.mjs` and `TestDesktopAllAppIconsBrowser` across all seven icon themes.
- Theme manifests reference only assets inside their own theme directory; an app logo such as `img/desktop-icons/layerling.svg` stays `logo_path` metadata. Tela, Candy, Fluent and Buuf use version-2 action/scheme/folder palettes with per-use provenance; their import owner is `../assets/desktop-icon-themes/AGENTS.md`. Voxel Harbour (`img/voxel-harbour/`), Night Sketchbook (`img/night-sketchbook/`), Paper Theatre (`img/paper-theatre/`) and Mother of Pearl (`img/giger-dock/`) are original artwork owned by the `AGENTS.md` of the same folder name under `../assets/`. `icon-theme-resolver.js` is shared by the shell and generated SDK; edit SDK behavior in `sdk-runtime.js`. Explicit `folder` roles distinguish folders from files, and `action` roles select small controls. Appearance updates use current document-bound MessagePorts and invalidate SDK caches/render epochs. `applyDesktopSettings()` runs on every settings echo, including each session save after a window click, so `refreshDesktopThemeIcons()` re-renders tracked `data-vd-icon-key` icons only when an input of their markup changed (icon settings, every theme's folder colour, scheme, manifest objects), and `refreshThemeIconElements()` keeps each node whose fresh markup `isEqualNode`s it after the `hidden` copy: an icon replaced between pointer down and up loses the click. Preserve readable missing-asset fallbacks. Verify `node scripts/test-desktop-icon-refresh.mjs`, `TestDesktopAdditionalIcon*`, `TestDesktopWhiteSurAssetsAreEmbedded` and the importer checks in `../documentation/desktop-icon-themes.md`.

- Desktop theme system: `DESKTOP_THEMES` in `js/desktop/core/theme-runtime.js` is the only theme registry. It loads right after `desktop-foundation.js` and holds one `Object.freeze({ id: '...', ... })` descriptor per line, with the keys in the order `desktopThemeKeyOrder` lists in `ui/desktop_theme_registry_test.go`. Its ids and order must equal `desktop.DesktopThemeIDs()` (`internal/desktop/themes.go`); `light` and `dark` are reserved. Verify `TestDesktopThemeRegistryMatchesGoAndAssets`.
- `applyDesktopThemeAttributes()`, called by `applyDesktopSettings()`, sets the `<body>` attributes `data-theme` (skin rules), `data-shell` (`taskbar` or `dock`; layout rules), `data-scheme` (`light` or `dark`; apps read and observe it) and `data-polish` (`on` or `off`; gates `desktop-polish.css`). Shell code asks `shellLayout()`, `themeUsesGlobalMenu()`, `themeScheme()`, `themeMotionMs(kind)` and `themeIconFamily()`, never a theme id; `isFruityTheme()` is a test-marker alias only.
- An open desktop radial menu must not stay inside backdrop-filter chrome. The taskbar, dock status pill and global menu bar blur their backdrop, and overflowing descendants paint behind that blur. `placeLiftedRadialMenu()` parks a placeholder in the tray and holds `#radialMenuAnchor` on `document.body` until the menu closes. Verify `TestVirtualDesktopCreatesRadialMenuAnchorDynamically` and `TestDesktopFruityDockBrowser`.
- Window menu popovers fit their text (210 to 360 px). `fitWindowMenu` keeps them in the viewport. In the compact menu, expand groups inline only on activation so a flyout cannot steal the first click. Closed commands stay out of keyboard navigation. Where the workspace scrolls sideways (the compact media query in `desktop-icons.css`), closed popovers are `display: none`: laid out, they would widen it and shorten a maximized window (`TestDesktopPetAndLeafyOcclusionTabOrderBrowser`). Rebuilding an open menu clears its owner's open state and returns keyboard focus to the matching trigger if it still exists. Verify pointer and keyboard input in `TestDesktopAuroraBrowser` with `AURAGO_WRITER_MATRIX=1`.
- Title bar slot (`js/desktop/core/window-titlebar-slot.js`, `css/desktop-window-titlebar-slot.css`): an app puts its own row into the title bar with `ctx.setWindowTitlebarSlot(windowId, element, { inlineMenus, aiButton })`; Code Studio and Video Studio use it. The launch context of the app in `menus-and-routing.js` must pass the function, otherwise the app silently keeps its header below the bar. The app sets `--vd-titlebar-slot-height`, `-bg`, `-text` and `-edge` (hairline under the whole bar) on its `.vd-window` and never styles the window buttons. Slotted windows with more than one menu always carry the "All menus" entry; `data-collapsed` on `[data-window-menu-host]` shows it as one icon button instead of the menu words. Verify `TestDesktopTitlebarSlotBrowser`.
- Skins are `css/desktop-theme-<id>.css` (underscores become dashes), bundled after `desktop-wallpaper-live.css` and before `desktop-polish.css`. The bundle ends with `desktop-accessibility.css`. Standard and Fruity have no skin file. Their core tokens live in `desktop-base.css` and their `--vd-theme-*` bridge in `desktop-shell-overrides.css`, whose `.desktop-body[data-theme]` rule resolves the legacy control tokens through `--vd-theme-*`. For `--vd-accent-contrast`, Standard uses `#0c1016` and Fruity dark `#0d0f14` on their bright accents, Fruity light uses the deeper `#0066cc` accent with white, and the accent presets carry `#0c1016`; Fruity light also sets light-scheme status colours.
- App materials (`css/desktop-materials.css`, `css/desktop-materials-<id>.css`): the `--vd-mat-*` tokens that apps paint their regions from. `desktop-materials.css` holds the defaults on `.desktop-body` and the Standard and Fruity sets (light and dark). Every other theme has one file with its set on `.desktop-body[data-theme="<id>"]`; Minimal's dark set is a second rule in its file. The files are bundled after the last skin and before `desktop-cursors.css`, in registry order. They hold custom properties only: no `!important`, animation, transition or at-rule other than `@font-face`, `/fonts/` files and `data:image/svg+xml` URLs, at most 260 lines. `ui/desktop_app_materials_test.go` (`go test ./ui -run DesktopAppMaterials`) checks that every registry theme sets every token, the opaque base colours, the surface layering, the 4.5:1 pairs, the file rules and the bundle order, and `TestDesktopAppMaterialsAdoptedByApps` requires every app stylesheet to read the tokens or to be listed in `desktopAppMaterialsExempt`. A new theme must add `css/desktop-materials-<id>.css` with every token, or that test fails. Design: `docs/superpowers/specs/2026-10-31-desktop-app-materials-design.md`.
- Skin contract (`ui/desktop_theme_css_contract_test.go`): every selector starts with `.desktop-body[data-theme="<id>"]`. The first rule is that bare root rule and defines the whole token set: `color-scheme` (equal to the registry scheme), core `--vd-*`, the 17 `--vd-theme-*` bridge tokens, `--vd-chrome-*`, `--ds-*` and `--vd-accent-contrast` (text colour on the accent; required on every theme root, at least 4.5:1 on fixed accents; a user-accent skin's ink must read on the default accent and every accent preset) and the status text tokens `--ds-color-success-fg`, `--ds-color-warning-fg`, `--ds-color-danger-fg` and `--ds-color-info-fg` (root-only, opaque hex, at least 4.5:1 on `--vd-theme-app-bg` and `--vd-theme-panel-bg`). Fixed accents also define `--vd-accent`, `--vd-accent-r/-g/-b` and `--vd-accent-glow`; user-accent themes must not. `--vd-text` on the app and panel backgrounds, and `--vd-theme-muted` on the app background, reach 4.5:1. A theme with a `schemeSetting` (Minimal) also has a plain dark root rule, `.desktop-body[data-theme="<id>"][data-scheme="dark"]`, that sets `color-scheme: dark`. It may set the root-only tokens (`color-scheme`, `--vd-theme-app-bg`, `--vd-theme-panel-bg`, `--vd-text`, `--vd-theme-muted`, `--vd-accent`, `--vd-accent-contrast` and the four status colours). The contract merges it over the root and measures its contrast and scheme the same way. Those tokens set in any other rule fail the contract. The optional token `--vd-theme-overlay-blur` defaults to `blur(10px) saturate(1.08)` on `.desktop-body` and drives the backdrop blur of the app modal overlays in `desktop-app-common.css`; Amiga sets it to `none`.
- Motion: `prefers-reduced-motion: reduce` is enforced globally by the override in `desktop-shell-overrides.css`, which sets transition and animation durations to 0 ms and animation iteration counts to one, so skins need no reduced-motion query of their own. Skins additionally gate every `animation` behind `:not([data-animations="false"])` (the Window animations switch). Keyframes are named `vd-theme-<id>-*` and animate only `transform`, `opacity`, `offset` and `animation-timing-function`. A skin stays under 1150 lines (`desktopThemeCSSMaxLines`) and Crazy has at most 6 `infinite` animations. `will-change` goes on decorative animated layers and the effects layer, never on a window; `!important` only beats a base rule that is itself `!important` (say so in a comment); `clip-path` only on decorative pseudo-elements. `@font-face` families start with `Desktop Theme `.
- Skins restyle shell surfaces (taskbar or dock, menus, window frames, controls, icons, dialogs) and must not target an app's own classes, except an App tokens rule on an app root that sets the tokens the app exposes for fixed accents (`:is(.vs-app, .vs-toolbar)` `--vs-accent-strong`/`--vs-accent-hover`; the header of Video Studio stands in the title bar). App interiors read `--vd-theme-*`; see the App theme bridge contract in `js/desktop/apps/AGENTS.md`. On coarse pointers the global menu bar is 44 px with 44 px tray controls, and below 1024 px the window menus take a second 44 px row (`desktop-chrome.css`); Amiga sizes its gadgets from the bar height and opts out of the second row in its skin.
- Skin shell contracts (round 6; details in `../documentation/desktop-themes.md`, "Shell contracts for skins"): the focus ring is the token `--vd-accessibility-focus` (amber in dark schemes, deep blue in light schemes, `desktop-accessibility.css`); a skin changes the ring through that token in its root rule, not by restyling each control's focus outline. Tray popovers (clock, notification centre, quick settings) are placed by `placeTrayPopover` 8 px from the bar that holds their anchor, with `data-placement`; a skin must not offset them, and their bar-side `clip-path` stays. Task buttons are a grid: a skin caps them with `min-width`/`max-width` or grid columns, never `flex`.
- Notification cards (`notificationIconMarkup()` and `renderNotificationCenter()` in `core/shell-chrome-runtime.js`) are `article.vd-notification-item` grids of icon, title and time. Their tone is `--vd-notification-tone` (accent, or the danger colour under `data-level="error"`); the unread bar, frame, error title and icon all read it, so skins restyle through that variable.
- Tray family: new tray buttons join the shared hover, press, focus and open lists in `desktop-polish.css`, and the tray list of each skin that has one. `.vd-leafy-shell` (potted plant) is in those lists.
- The clock (`.vd-clock`, a `role="button"` span) keeps a low-specificity radius rule and a 28 px plate in a taskbar (`:where()` scoped). Do not raise either specificity or add `!important`, so skins can reshape it.
- Panel titles use the single `:where(...)` rule in `desktop-chrome.css`, fed by `--vd-mat-heading-*`. New shell titles join that list instead of a per-skin rule.
- High contrast (`desktop-accessibility.css`): window titles use `CanvasText` with `!important` and drop the skin's ink, plate and shadow. Skins must not put titlebar ink or plates back under high contrast.
- Effects: `fx: true` loads the lazy `desktop-theme-fx` bundle (`theme-fx/fx-core.js`, then `theme-fx/<id>.js`, which calls `register('<id>', { start })`). `staticFx: true` keeps material rendering when motion is disabled; the host receives `{ motion, wallpaper }`. Mobile uses the complete CSS skin. Theme/wallpaper changes invalidate late loads and dispose the previous instance. The host owns `.vd-theme-fx-layer`, the AbortSignal, hidden-tab pause and pagehide cleanup. `AuraDesktopThemeFx.inspect()` exposes copied diagnostics for browser verification.
- Experience themes consume `aurago:desktop-window` from `core/window-effects-runtime.js` and `aurago:desktop-windows-refresh`; never mutate window/application state from effects. `close` fires only after the close guard accepts. `silent` suppresses bursts/sound but never static materials. Geometry snapshots exclude closed, hidden and inactive-space windows. Motion updates follow the manager's animation-frame batching. App contents and foreground windows must be masked; desktop icons/widgets behind a window must not cut holes in its frame. Dragged widgets, menus and dialogs remain foreground masks. All effect layers use `pointer-events: none`. Verify `TestDesktopLivingMaterialsIdleBrowser` and `TestDesktopExperienceEffectOcclusionBrowser`.
- Green Slime springs store local offsets, never delayed screen positions. Fill the membrane between the deforming outer contour and the fixed, rounded DOM aperture; use the actual corner radii for masks. Paint manager motion events in the same compositor frame. Keep window overflow visible for resize handles and menu popovers while content clips to its own corners. Invariants: one canvas, `.vd-fx-slime-canvas`; the Canvas 2D fallback replaces it and never adds a second, because a canvas keeps its WebGL context. The simulation (`green_slime_geometry.js`, `_bubbles.js`, `_touch.js`, `_sim.js`) stays DOM-free and runs in Node via `vm` (`testGreenSlimeSimulation`, `scripts/test-ui-regressions.mjs`). Gel radius is clamped to `MIN_GEL_RADIUS` (10 px) and `MAX_GEL_RADIUS` (44 px). Coverage contract: alpha of at least 220 near the frame (2 px and 7 px outside each edge and in the corners), alpha 0 inside content. Pointer input uses passive capture listeners on motion only and never calls `preventDefault` or `stopPropagation`; presses on `POKE_BLOCKERS` never poke the gel. WebGL2 (`green_slime_gl.js`) falls back to Canvas 2D on missing WebGL2, software GL (unless `window.__auraSlimeSoftwareGL`), shader build failure, `webglcontextlost` (for the rest of the instance) and sustained slow frames. Keep each file under 1100 lines; the split follows that convention (`scripts/test-infra-ui.mjs` enforces the limit only for the infra app). Sounds: bursts and strand snaps reach the sound system as `slime.pop`/`slime.snap` through `DesktopSounds.play` (the sim queues events, `takeEvents()` and `soundCue()` map them, the bridge's `sound()` calls); the effect never plays audio itself, and `sound-runtime.js` (theme FX table `THEME_FX`, shared with Voxel World) owns the gates and rate limits. Verify real drag/reversal/resize pixel coverage with `TestDesktopGreenSlimeAttachedMembraneBrowser`, six-window pause/disposal with `TestDesktopGreenSlimeSixWindowsBrowser`, the bubble, strand and drop paths with `TestDesktopGreenSlimeInteractionBrowser`, and review close-ups with `TestDesktopGreenSlimeCloseUpsBrowser` (`AURAGO_THEME_RECORDINGS=1`).
- Crazy (`theme-fx/paper-theatre-{plan,shaders,brush,cast,band,gags,scene,acts}.js`, `theme-fx/crazy.js`, `css/desktop-theme-crazy.css`) is strictly 2D: engraved cut-outs with a hard paper shadow on printed paper, plain WebGL2, no vendor library. `AuraPaperTheatrePlan.create` is DOM-free and places everything in units of a stage 900 high. Figures are functions of the clock and of the moments in `s.at`; only the winged eyes keep a memory. Window acts are pictures in the effect layer on `transform`/`opacity`; `acts.close()` names the end in `data-crazy-exit` and the skin carries the window, so both keep the same times. A skin may set `--vd-icon-reserve` (px) in its root rule when its taskbar stands higher than its box: `desktopIconReserve()` keeps the last icon row clear of it. Render both posters and the gallery preview again after visible scene changes. Sources: `../assets/paper-theatre/AGENTS.md`. Verify `testPaperTheatre` (`scripts/test-ui-regressions.mjs`) and `TestDesktopExperiencePaperTheatre*`.
- Hovered, focused and opened `select` elements inside `.vd-shell` take their ground and list from the theme (`desktop-app-common.css` maps the page tokens `--bg-secondary` and `--text-primary`); do not colour them again per theme.
- Electronic Dreams (`theme-fx/night-sketchbook-{layout,ink,shaders,brush,creatures,machine,scene,marks}.js`, `theme-fx/electronic_dreams.js`, `css/desktop-theme-electronic-dreams.css`) is strictly 2D: drawn sprites and ink on blue paper through plain WebGL2, no vendor library, no perspective or rendered material. `AuraNightSketchbookPlan.create` is DOM-free and places everything in units of a 1600 x 900 board: one closed circuit around the edges, a quiet middle, and room for the desktop icons on the left. Creatures and machine are functions of the clock; only presses are stored. Notes are `desktop.dreams_note_*` in all locales, fitted to their `room`; check a new or longer note in Greek, Polish and Portuguese. Titles use the bundled Shadows Into Light Two, never small body text. The poster wallpapers carry no words; software WebGL keeps them unless `__auraDreamsSoftwareGL` is set. Render both posters and the gallery preview again after visible scene changes. Sources: `../assets/night-sketchbook/AGENTS.md`. Verify `testNightSketchbook` (`scripts/test-ui-regressions.mjs`) and `TestDesktopExperienceSketchbook*`.
- Voxel World (`theme-fx/voxel-harbour-{shaders,scene,blocks}.js`, `theme-fx/voxel_world.js`, `css/desktop-theme-voxel-world.css`) uses plain WebGL2 and no vendor library. The harbour is painted from one Blender picture per light (`img/themes/voxel-world/`, sources and rebuild in `../assets/voxel-harbour/AGENTS.md`) and is a pure function of the hour and the scene clock; add motion as a function of that clock, never as stored state. Frames, menus and the taskbar are CSS nine-slices, so the theme stays complete on the poster wallpaper: software WebGL is refused unless `__auraVoxelSoftwareGL` is set. Keep `will-change: opacity` on its windows; without a GPU Chrome otherwise leaves holes over the wallpaper canvas when a window shrinks. Cubes stay within `AuraVoxelHarbourBlocks.max` on one canvas whose loop ends with the last cube. After visible scene changes render the poster (`TestDesktopVoxelWorldCloseUpsBrowser`) and the gallery preview again. Verify `npm run check:desktop-themes`, `node scripts/test-ui-regressions.mjs` and the `TestDesktopExperience*` browser tests. Special sounds route through the normal sound gate as `window.fracture`/`window.impact`, only for the effective `voxel_world` sound bank. An impact requires a falling cube, never a resting one. Bound the group rate and volume, discard expired audio renders and cancel pending/active sounds on mute; verify `TestDesktopVoxelRestingPileQuietBrowser` and `TestDesktopSoundBrowser`.
- Orbit (`theme-fx/orbit*.js`, `css/desktop-theme-orbit.css`) draws one raw WebGL2 canvas, `.vd-fx-orbit-scene`, built only with the Orbit wallpaper. The slow parts are painted in strips into a backdrop, a display frame adds only ring ice, station, ship and lights. Keep the desktop fast: no `backdrop-filter` in the skin, no writes outside the canvas while the pointer moves or a window is dragged, rest behind a covering window. `orbit-stage.js` stays DOM-free (`testOrbitStage`). Pictures and models live in `ui/img/themes/orbit/`, are built by `assets/desktop-theme-orbit/` and checked by `scripts/test-desktop-theme-orbit-assets.mjs`. `orbit-runtime-entry.js` and `js/vendor/desktop-themes/orbit-runtime.js` belong to Dimension, Orbit does not load them. After visible scene changes regenerate both posters with `TestDesktopOrbitPosterBrowser` (`AURAGO_ORBIT_POSTER=1`) and the gallery preview, and measure the frame rate on a real graphics chip (`documentation/desktop-themes.md`).
- Giger (`theme-fx/giger-dock-{shaders,scene,acts}.js`, `theme-fx/giger.js`, `css/desktop-theme-giger.css`) is the photorealistic 3D dock: hall pictures with one exposure per light, a glider mesh and hose curves on one plain WebGL2 canvas, `.vd-fx-giger-scene`, built only with the Giger wallpaper, no vendor library. Movement is a function of the clock plus springs that `giger.freeze` puts to rest. Keep the desktop fast: no `backdrop-filter` in the skin, no writes outside the canvas while the pointer moves or a window is dragged, rest behind a covering window. Window acts are pictures in the effect layer on `transform`/`opacity`; `acts.play()` names the act in `data-giger-hull` and the skin times the window, so both keep the same durations. Software WebGL is refused unless `__auraGigerSoftwareGL` is set; the poster carries the theme then. After visible scene changes render both posters (16:00) and the gallery preview again and measure the frame rate on a real graphics chip. Sources: `../assets/giger-dock/AGENTS.md`. Verify `testGigerDock` (`scripts/test-ui-regressions.mjs`) and `TestDesktopExperienceGigerDock*`.
- Dimension uses the shared `theme-fx/sculpture-model.js` mesh builder and `sculpture.js` stage with the locally bundled Three.js export from `orbit-runtime.js`. Build the large scene only with its matching wallpaper. Start, window ornaments and button bezels stay inside native controls and ignore pointer events. Use one on-demand WebGL renderer. Keep the WebP stills in `img/wallpapers/themes/` aligned with each mesh and the control backgrounds transparent. Run `TestDesktopSculptedThemesBrowser` and `TestDesktopPresetGalleriesBrowser`. A cursor set can reuse a sound bank. Only descriptors whose sound ID matches their own ID add a dedicated bank to the sound picker.
- `startMenu` is a declarative descriptor (`classic` or `xp`), published as `data-start-menu`. XP adds two-column shortcut navigation and its own system icon manifest; app identities can retain their existing local artwork.
- Keep the Start search lens clear of text and pointer input, centre touch sheets inside the viewport limit and show running lights only for open windows. Organic uses one untiled `img/themes/organic-walnut.webp` (WebP quality 88 from `img/ha-switchboard/walnut.png`). Its skin owns the crops and minimum sizes. Consume them as full background layers in both shell and app materials. Verify with `TestDesktopThemeLauncherDetailsBrowser`.
- XP shares `--vd-xp-title-height`/`--vd-xp-menu-height` between window tracks and titlebar tracks, including touch sizing. Keep the menubar inside those tracks. Its Start menu uses a single app list and a continuous pale-blue shortcut/category column with content-sized shortcut rows; use the canonical `desktop` icon key. Verify gaps, icon fallbacks, scrolling, touch targets and real menu/shortcut actions with `TestDesktopWindowsXPChromeBrowser`.
- Wallpaper follow: `followThemeWallpaper()` remains available for conditional hand-over outside the explicit theme picker. Merely applying saved settings or restarting must preserve wallpaper and sound overrides.
- Settings picker (`js/desktop/apps/settings.js`): choosing a theme deliberately applies its complete preset in one PUT: `appearance.theme`, `appearance.icon_theme`, `appearance.wallpaper`, empty `appearance.wallpaper_by_space`, enabled `appearance.theme_cursors`, and `sound.theme`. Do not enable sound or motion master switches. Subsequent individual customizations persist until another theme is selected. A failed save changes none of the preset. The settings search is scoped to the active category, names that scope, keeps category navigation visible, and shows a live match count with an explicit reset on no results. Verify `TestDesktopExperienceThemeAtomicSelectionBrowser` and `TestDesktopSettingsSearchScopeBrowser`. The light/dark row shows only for themes with `schemeSetting`; the accent row only for `accent: 'user'`.
- Thumbnails are `img/themes/<id>.svg`: schematic, at most 8192 bytes, with no script, `foreignObject`, event handler or URL except the XML namespace declarations. Every theme needs `desktop.settings_theme_<id>` and `desktop.settings_theme_<id>_desc` in all 16 `lang/desktop/*.json` files.
- The Appearance gallery uses 544×340 WebP captures in `img/themes/previews/` with the registry SVG as fallback. Capture the fixture desktop at 1088×680, suggested background, icons, light mode where configurable, motion off and Calculator at (78,78), 418×466. Never capture live user data. Fruity suggests Aurora Glass. Amiga and Black Gloss supply artwork for their own Slate and Midnight pairings only. Preset reveals start after a successful write and skip reduced or disabled motion, instant skins and forced colors. Keep launcher and title icon feedback in `desktop-polish.css` independent of window geometry.
- Standard/Fruity neutrality: a re-key of their shell tokens (the core tokens in `desktop-base.css` and the `--vd-theme-*` bridge in `desktop-shell-overrides.css`) must leave every `reports/desktop-audit-browser/` screenshot from `TestDesktopAuditAppearanceBrowser` pixel-identical. The app material sets in `css/desktop-materials.css` decide how app interiors look in Standard and Fruity, so a change there is a visual change: review it with the survey harness (`reports/desktop-app-materials-2026-10-31/`) instead.
- Accent (`appearance.accent`, body `data-accent`, desktop only): the default `theme` has no palette rule, so Standard keeps `#E95420`, Fruity light `#0066cc`, Fruity dark `#0a84ff` and Black Gloss `#27c7a6`; a rule that sets `--vd-accent` also sets `--vd-accent-r/g/b`. `teal`, `orange`, `blue`, `violet` and `green` are rules in `desktop-base.css`, after the Standard and Fruity tokens and before the skins, so they beat those two themes and lose to a fixed-accent skin. Shell CSS paints the accent through `--vd-accent` or `rgba(var(--vd-accent-r), var(--vd-accent-g), var(--vd-accent-b), alpha)`, never a theme's colour as a literal; the Fruity aurora wallpaper gradient is the one exception. A new value needs the Go allowlist, the Settings option, its `desktop.settings_accent_*` label in 16 locales and a rule. Verify `go test ./ui -run DesktopThemeAccent` with `AURAGO_RUN_BROWSER_SMOKE=1`.
- Token contrast: `TestDesktopThemeTokenContrastBrowser` (`AURAGO_RUN_BROWSER_SMOKE=1`) measures, in the real shell, every theme, both schemes of a scheme-setting theme and every accent preset of a user-accent theme: the status colours on the app, panel and strong panel surfaces and `--vd-accent-contrast` on `--vd-accent`, at 4.5:1, Standard and Fruity included. Apps paint status text with the shared `--ds-color-*-fg` tokens and the text of a primary button on the raw accent with `--vd-accent-contrast`.
- Add a theme: (1) descriptor line in `theme-runtime.js`; (2) the id at the same position in `DesktopThemeIDs()`; (3) `css/desktop-theme-<id>.css` and `css/desktop-materials-<id>.css` (every `--vd-mat-*` token; the material file goes after the skins) in the `desktop-shell.bundle.css` entry of `scripts/build-ui-bundles.js`, plus `theme-fx/<id>.js` in the `desktop-theme-fx` bundle when `fx: true`; (4) `img/themes/<id>.svg`; (5) the two locale keys in 16 locales; (6) `npm run build:ui` and `npm run check:ui`, then `go test ./ui -run DesktopTheme -count=1` and `AURAGO_RUN_BROWSER_SMOKE=1 AURAGO_THEME_SWEEP=<id> go test ./ui -run TestDesktopThemeSweepBrowser -timeout 30m`.

- Tool configuration consumes `_effective_tool_policy` and `_config_migrations`
  as response diagnostics only, through the shared config-response loader on
  initial load and refresh/save paths. Never persist these keys. Removed discovery
  TTL, LTSC-lite and legacy memory-analysis switches have no controls or help keys.
  Skill settings use `tools.skill_manager` and `readonly`; personality activation
  merges the canonical saved value without discarding unrelated drafts. An empty
  MCP-server export allowlist selects no tools; select-all saves explicit names.
  Output archiving remains editable while compression is off. Verify with
  `TestConfigDisclosureSettingsBrowser`, the API/runtime round-trip tests and
  the standard bundle check. Optimizer dashboard counts verified exposures and
  shows variant decisions separately from legacy traces. Chat action indicators
  distinguish unknown, deferred and needs-setup results from successful execution.

- System World (desktop app `system-world`): an island city. Its renderer is the isolated Three.js 0.188.0 ESM
  bundle `js/vendor/system-world/city.esm.js`, built by `scripts/build-system-world.js` (`--check` before packaging);
  it does not replace the shared global Three.js. Models come from `3d/system-world/` (island kit, plus v1, v2, v3,
  sea-life and `spot.glb`; see `3d/system-world/AGENTS.md`). The app owns the island map, the visitor's exploration,
  resident robots, the memory-archive hologram, the sky, sea and weather, and the opt-in Web Audio mixer.
  The hologram draws sanitized artifacts from `/api/desktop/system-world/memory-artifacts` as canvas text only.
  Tower speech is a quiet spatial voice from `/api/desktop/system-world/voice`; playback and requests stop on mute,
  hide or close. Rendering, lifecycle, module contracts and real-shell test commands live in
  `js/desktop/apps/system-world/AGENTS.md`. `sysworld-layout.js` owns the shared road, plot and surface contract.

- Desktop UI sounds are opt-in shell feedback: `core/sound-runtime.js` in
  `main.bundle.js`, synthesis in lazy `bundles/desktop-sounds.bundle.js`
  (`scripts/build-ui-bundles.js`, `module-loader.js` bundle path
  `desktop-sounds`). Default off; Settings configures theme, volume and category
  toggles. Volume saves must keep the Settings pane scroll; `sound-symbolic`
  uses the speaker mini icon or a currentColor mask. Verify markers with
  `TestDesktopSound*` and browser smoke with `AURAGO_RUN_BROWSER_SMOKE=1`.
  Theme effect sounds (Voxel World `window.fracture`/`window.impact`, Green Slime
  `slime.pop`/`slime.snap`) are one `THEME_FX` family table in `sound-runtime.js`
  with coalescing, an expiry, per-family and per-event rate limits and lazily
  rendered `specialFx[event][variant]` buffers; add a family there, never a second
  queue.

- Window cues carry the window element for bounded stereo positioning. Keep launcher travel conditional on motion. Previews own their cancellation, waveform and temporary audio context, preserve the active sound cache and never enable sound. Switch or stop them without cutting other live voices. Check `TestDesktopPresetGalleriesBrowser`, `TestDesktopPresetMotionAndMixBrowser`, `TestDesktopThemeSensoryBrowser` and `TestDesktopSoundBrowser` with real browser activation.

- The desktop screensaver is opt-in (`screensaver.*` settings, off by default).
  `core/screensaver-runtime.js` in `main.bundle.js` owns idle detection, suppression
  and swallowed wake input; the overlay host, five scenes and CSS load lazily from
  `js/desktop/screensavers/` and `css/desktop-screensaver.css`. Tiefsee uses its own
  Three.js 0.188.0 bundle (`js/vendor/screensaver-abyss/`) and Blender GLBs in
  `3d/screensaver/`. Posters in `img/screensaver/` are the reduced-motion/no-WebGL
  fallback and Settings thumbnails. See the child contract.

- HA Switchboard is a lazy built-in desktop app with a theme-independent walnut
  cabinet and silver lever assets under `img/ha-switchboard/`. Retain real shell
  controls, semantic switches and the source asset provenance. All 16 desktop
  locales own `desktop.ha_*`; the Papirus/WhiteSur manifests register its icon.
  `TestHASwitchboardBrowser` covers the real shell with simulated HA responses;
  do not actuate arbitrary home devices for acceptance. App contracts live in
  `js/desktop/apps/ha-switchboard/AGENTS.md`.

- Speech Output lists the four effective routes under the provider. Each status says the route is configured, not that a live speech check succeeded. The classic telephone voice is chosen on the telephone page. It retains local CPU `sanotts` as a fallback, using English for unavailable
  local voices. Existing saved provider
  choices and the disabled option remain editable. Keep all `lang/config/tts/` locales
  aligned; verify with `TestTTSConfigSanoDefaultsBrowser`. Cloud choices include xAI,
  OpenAI, StepFun and archived Resemble with separate Vault key saves, custom voices
  and model selection. Keep provider availability notices visible and verify draft,
  navigation and key masking with `TestTTSCloudProviderConfigBrowser`.
  Shared config state resolves custom dropdown values through the adjacent
  `data-custom-for` input during editing, snapshot collection and DOM restoration.

- Speech Lab Config keeps a persistent live action status for refresh, deployment,
  hardware profile saves, and stack activation. Deployment actions poll the status API
  for their real phase while pending, use an indeterminate progress bar because the
  deployer does not report download percentages, and report completion or failure.
  Disable concurrent action controls. Use distinct Stop and Remove prompts, label
  the action, focus Cancel and warn that removal deletes managed containers and their
  network. Removal uses `DELETE /api/speech-lab/deployment`.
  Show stable ASR/TTS entries even before their runtime is ready. Label unavailable
  models separately from service readiness and disable activation until available.
  Show an active combination only from a ready status with both model IDs. Clear
  stale deployment, hardware, suggestions and stack results when their requests
  fail. Preserve unsaved GPU choices across refreshes. Update the selection and
  pending notice on edit and undo without changing the active profile. Only an
  applied Auto request can report a CPU fallback. A stopped service can list
  stable models but must not accept stack activation. The experimental switch
  follows the same lock as the editor.
  Keep `lang/config/speech_lab/` aligned across all 16 locales and verify with
  `TestConfigSpeechLabFeedbackBrowser`.
  Browser links remain relative `/speech-lab/`; external mode exposes the separate
  server-side `browser_backend_url` and never links to legacy `advanced_ui_url`.
  Voice controls honor catalog `voice_mode`: missing means fixed/default-only,
  restart changes require confirmed activation, unknown modes block activation.
  Suggestions only prefill available choices and expose escaped heuristic metadata;
  no automatic PUT or installation. Preserve structured conflict status/code and
  localize safe messages. The chat drawer respects the server's browser availability,
  keeps status/auth hints visible and offers `/config#speech_lab` when needed. Its
  route comes from `speechLabBrowserURL()`, which yields the same-origin path only for
  an available entry and an empty string while the entry needs attention; keep the
  `item.url || (item.id === 'speech_lab' ? speechLabBrowserURL() : '')` fallback and
  the exact `/speech-lab/` route so `TestChatFrontend_IntegrationsDrawerRemainsWired`
  and the availability fixture stay aligned. Rebuild `chat-runtime.bundle.js` after
  drawer edits.
  Verify `TestConfigSpeechLabVoiceContractBrowser` and
  `TestSpeechLabDrawerRespectsAvailabilityBrowser` alongside the feedback fixture.

- Homepage and Space Agent cards use the server-reported status before browser checks. Their bounded `no-cors` probe never labels an opaque response as confirmed ready: it says the server answered but the HTTP status is unknown and keeps the valid link with its settings path. Visible authentication responses keep the link and explain that access needs attention. A browser-blocked HTTPS probe keeps a valid HTTPS link marked unverified; an explicit HTTP failure offers settings without an Open action. Keep the 16 `lang/chat` translations aligned and verify `TestIntegrationsDrawerHandlesHomepageAndSpaceAgentProbeStatesBrowser`.

- Fresh setup displays HTTPS enabled/mode/port and uses `window.isSecureContext`
  for browser capability guidance; support and device permission remain separate.
  HTTPS changes belong to installer/Config. Config confirms HTTPS opt-out through
  the shared modal, preserves drafts on cancel and only persists through Save.
  Show the restart address and navigate to its protocol/port for direct access;
  keep proxy and unknown mapped origins. Localize every notice in all 16 locales.
  Verify `TestHTTPSConfigOptOutBrowser` and `TestSetupHTTPSContextBrowser`.

- Server Config shows reverse-proxy trust independently of local HTTPS mode and
  edits `server.https.trusted_proxy_cidrs` as a list of immediate proxy IPs or
  CIDRs. Keep its labels in all 16 `lang/config/server/` locales.

- The Chat integrations drawer omits `boring_computers` from its webhost list.
  The shared webhosts API remains available to other consumers.
- Hidden Chat menus and drawers must be inert. Route warnings through the shared
  modal, keep technical diagnostics expandable and restore focus to the opener.
  Check keyboard reachability with `TestOperationalChatKeyboardBrowser`.
- Announce Skill template descriptions from a persistent status region.
  Update Media pager offsets and move focus only after a successful response
  for the active tab. Verify errors in `TestOperationalMediaAndKnowledgeBrowser`.
  Scope delayed page changes and deletion responses to their original tab.
  Preserve selections made after the request started.

- Tabellen uses the local Univer OSS 1.7.0 resource set under `js/vendor/sheets/`.
  Keep its own Autor-style chrome and permanently light grid. Localized input,
  native formulas/clipboard/undo, ETag saves, recovery and Chart.js overlays are
  covered by `TestDesktopSheetsAppBrowser`; the Aurora fixture's
  `AURAGO_SHEETS_MATRIX=1` mode checks all three themes, both densities and
  desktop/touch sizes. Source and lifecycle contracts live in
  `js/desktop/apps/sheets/AGENTS.md`.

- Desktop sticky notes use the existing widget API/storage (`type: sticky-note`),
  plain `config.text`, and stable ID-derived paper wear. The background menu adds
  notes; hover/focus/touch exposes edit, duplicate and delete. Preserve server
  read-only gates, escaped text, retryable drafts and existing widget dragging.
  Verify with `TestDesktopStickyNotesBrowser` and the widget persistence tests.

- Desktop widgets can be pinned so they keep their place. The flag lives in
  `widget.config.pinned` (the `auto_size` pattern, no schema change); the shell
  reads it through `widgetIsPinned`. A pinned widget refuses the drag in
  `wireDraggableWidget`, never stores a new position in `persistWidgetBounds`,
  and shows the `.vd-widget-pin` badge on its card. The context menu (widgets and
  sticky notes) toggles it like the auto-size toggle, gated by `desktopReadonly()`;
  the widget manager marks pinned cards. The badge is a child element, never a
  pseudo-element: the standard and fruity skins paint the widget gloss on
  `.vd-widget::after`. Keep all 16 `lang/desktop` locales covered.
  Verify with `TestDesktopWidgetPinContract`, `TestDesktopWidgetPinTranslations`,
  `TestWidgetPinConfigPersistsAcrossRestart` and `TestDesktopWidgetLayoutBrowser`.

- Leafy is an opt-in installation-wide plant. Its foreground runtime in
  `js/desktop/leafy/` belongs to the widget cleanup scope; never simulate biology
  from frames or client time. Mount foliage inside `vd-workspace`, above icons
  and widgets but below the window layer on wide screens; at widths up to 820px,
  place desktop icons above foliage so labels stay readable. Preserve
  click-through foliage, the shell escape control, reduced motion, context-loss
  fallback, and the 16-locale care UI.
  Server state and revisioned actions live in `internal/desktop/plant_*.go`.
  Healthy uncapped stems add a node each server hour. Scheduled snapshots must
  redraw this growth even when no care action changes the revision.
  Drag the pot or its grip with mouse/touch; a click/tap still opens care.
  The pot may be dragged down to the bottom edge over the dock: the canvas
  reaches the viewport bottom, the grip stays inside it, and the dock keeps
  rendering above the foliage.
  Opening care on touch release consumes the same pointer's trailing click in
  capture phase, including when the new panel lies under the finger. Keyboard
  activation and subsequent independent touch gestures remain available.
  Browser remount checks await the first loaded server revision before checking
  that biology is unchanged; initial pending state is not a reset. Motion checks
  await native rendering after media changes; pruning checks wait for theme/DPR
  geometry to settle past the 120ms resize debounce. Allow up to 30 seconds for
  renderer-backed snapshots, accepted/conflicting actions and cutting capture on
  software GPUs; all pixel/animation checks remain.
  Native cut targets stay
  outside a 24px halo around pot/grip controls so Chrome touch adjustment
  cannot redirect the tap into care. Scroll panel controls into view before
  computing native touch coordinates.
  Keep desktop selection out of these gestures, persist the local anchor on
  release, and clear drag capture/offsets on cancellation, blur and disposal.
  Pruning uses a 64px scissors cursor and a direct primary click/tap on a stem.
  Keep the segment preview when leaving foliage; the branch list and Cut here
  remain keyboard alternatives. Empty clicks never cut the last selection.
  An in-flight read completing during a write must wait until the acknowledged
  cut captures the pre-write geometry, then refetch.
  Only acknowledged cuts animate removed stems/leaves/flowers down behind the
  taskbar, in both renderers. Capture the complete removed geometry, including
  offscreen foliage, within four million pixels. Bound the transient canvas to
  one and dispose it on completion, undo, hiding, resize, dragging, context loss
  or widget cleanup.
  Reduced motion and disabled animations skip the fall; pending writes block cuts.
  Leafy's `pests.js` projects server-provided colonies onto the rendered blades.
  `mites.js` draws the same gait in the desktop view and the magnifier. Keep
  both renderers' projected axes and texture access aligned. Only the small
  creatures animate between breezes. Pause them on vacation, reduced motion,
  disabled animations, hiding and drag. Dispose the optical canvases and timers
  with the widget. Inspecting is read-only. Spray uses the shared action path.
  Verify `TestDesktopLeafyRuntimeBrowser` with browser smoke enabled.
  See `documentation/leafy.md` for care, atlas baking and browser checks.
- The opt-in `builtin-printer` widget lives in `js/desktop/core/widget-printer-runtime.js`.
  Keep missing printer metrics unknown, render filenames as text, and stop status
  requests/camera streams on document hiding or widget disposal. Its native dialog
  moves the existing camera image rather than opening a second stream. Verify with
  `AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run TestDesktopPrinterWidgetBrowser`.
- The opt-in `builtin-fritzbox` widget lives in `js/desktop/core/widget-fritzbox-runtime.js`
  with hand-built SVG charts in `widget-fritzbox-charts.js` and styles in
  `css/desktop-widget-fritzbox.css` (part of the desktop shell CSS bundle). It is
  read-only, reads only the sanitized `/api/desktop/fritzbox/overview` endpoint,
  renders router text as text, keeps its traffic history in browser memory only and
  releases timers, observer and listeners on disposal. Its pager, polling and i18n
  contract lives in `js/desktop/core/AGENTS.md`. Verify with
  `go test ./ui -run TestDesktopFritzBoxWidget`.
- The opt-in `builtin-network-cameras` widget lives in
  `js/desktop/core/widget-network-cameras-runtime.js` with styles in
  `css/desktop-widget-cameras.css` (both in the shell bundles). It rotates the
  configured go2rtc cameras every 10 seconds. While visible, request a fresh
  640×360 thumbnail every second (`cache=0`). Let pending frames finish unless
  the camera changes. Holding a camera stops only rotation. While a stream is
  interrupted, a low-resolution analog-TV static canvas fills the stage at
  exactly the camera image's size (with the translated unavailable label over
  it) until a frame loads again. After the first retry at one second, double
  the delay per failed camera up to 30 seconds. A good frame or changed
  media revision resets it, even when the camera ID stays the same.
  The ephemeral preview ID counts recent widgets without tracking accounts.
  Disabled cameras keep the text placeholder. The static
  timer stops on recovery, hidden tabs and disposal, and reduced motion or
  disabled animations paint one still noise frame. Camera names render as
  text only. Verify `node scripts/test-widget-network-cameras.mjs`,
  `node --check` on the runtime, rebuilt bundles (`npm run build:ui`) and
  `go test ./ui -run TestDesktopNetworkCamerasWidget`.

- Operational pages share one canonical skeleton inside `main.pw-page-frame`:
  a page heading (`pw-page-heading` with `pw-page-heading-copy` and
  `h1.pw-page-title`, optional `p.pw-page-description`), then an optional status strip (`pw-status-strip` with
  value before label), then the primary tab strip (`pw-tabs`/`pw-tab` with
  tablist semantics), then an optional `pw-toolbar`, then content. Page
  titles live in the content area, never in the app header.
- Workspace and entry pages never hand-write the app header or the logo. The shared
  header lives in `partials/app-header.html` (packed via the `partials` directory in
  `assets/web-assets.json`; parsed by `parseUIPage` in `internal/server`). New workspace
  pages must call `{{template "app-header" .}}` (data needs `Page` = the
  `data-workspace-page` key, set by `uiTemplateData`), add `common.page_<id>` to
  `lang/common/*.json`, and use `data-i18n-page-section="common.page_<id>"` on `<html>`
  for the tab title. Page-specific controls go into the slot blocks
  `app-header-lead`, `app-header-status`, `app-header-actions` (define them in the page
  template). Entry pages use `{{template "brand-lockup" .}}`. The header carries the
  logo, subtitle, density toggle, language slot and theme toggle.
- The Skills AI draft dialog uses the server's model budget. Cancel pending
  generation on close and display the localized timeout on HTTP 504. Verify
  cancellation and late responses in `scripts/test-ui-regressions.mjs`.
- Localize skill rejection reasons consistently for upload, import and code
  creation. Verify `testSkillRejectionReasons` with the same suite.
- Skills shows counts and empty states only after a successful list response for that tab. Keep credential names optional, reject superseded results and offer retry on errors or long waits. Template IDs are stable API inputs. Translate their descriptions in all Skills locales; opening a new template resets values and scroll and focuses its selector. Verify `TestSkillListLoadingAndTemplates` and `TestAgentSkillTemplateDialogBrowser`.
- Media and Knowledge use one keyboard handler per tablist. Remove loading cards when results arrive, bring first/last/previous/next gallery pages into view and expose audio seeking as a labelled keyboard slider. Keep the unfiltered count on empty searches, name file actions per row and preserve custom device types and zero ports through edits. Verify `TestOperationalMediaLoadingPagingAndKeyboardBrowser`, `TestOperationalMediaAndKnowledgeBrowser`, and `TestOperationalFormsBrowser`.
- Cheat-sheet filters keep both tab totals and restore the counts and search focus on reset.
  In the editor, keep the three field labels visible after typing. Lay out the native
  switches and labels side by side in `css/cheatsheets.css` and show keyboard focus
  on the visible track. Check that Space and a track click both toggle each switch.
  Removing the last attachment returns focus to the knowledge picker.
  Verify `TestOperationalFormsBrowser`.
- Knowledge create dialogs give Contact, Device, SSH credential, Secret, Appointment and Task fields distinct accessible names and keyboard order. The browser check uses empty synthetic records, traverses each field and exits without saving. Verify `TestKnowledgeModalInputNamesBrowser`.
- Container cards name each action with its target, localize Docker states and elapsed times, and preserve the original status in the tooltip. Keep Invasion unavailable after a disabled or failed list request, including during search and tab changes. Enable editing only after both lists load. Verify with `TestOperationalContainersAndInvasionBrowser`.
- Search fields on operational pages use `pw-search` (often dual-classed with
  legacy ids such as `ct-search`, `sk-search`, `kc-search`, or
  `gallery-search`). List pages expose one page-level `pw-search` in the
  page toolbar; Knowledge keeps panel-local search fields with `kc-search
  pw-search`.
- Operational tab labels are text-only. Dashboard may keep SVG tab icons for
  scanability; other operational pages must not put emoji in tab labels.
- Tab lists use `data-i18n-aria-label` for localized tablist labels, not hard-
  coded English `aria-label` values.
- Filter chips and origin/security pills use badge/chip styling (for example
  `pw-badge`); they must not also carry `pw-tab`. List filters belong in the
  page toolbar as `pw-badge` chips inside a `role="group"`, not as a second
  `pw-tabs` strip.
- Operational chrome (tabs, filters, search, view toggles, heading CTAs,
  pagination, bulk actions) binds through listeners or `data-action` /
  `data-*` hooks — not inline `onclick`. Modal form logic may keep existing
  handlers until migrated separately.
- Empty states use `.empty-state` with `.empty-icon`, optional `h3`, `p`, and
  CTA buttons — not legacy `.icon` wrappers alone.
- Every operational app header contains a density toggle
  (`[data-pw-density-toggle]`, styled `pw-density-toggle`) next to the theme
  toggle; `js/precision/workspace.js` discovers it automatically.
- Tab strips use the boxed Precision style only. Page tab classes
  (`.kc-tab`, `.sk-tab`, `.media-tab`, `.invasion-tab`,
  `.cheatsheet-tab`, `.tab` with `.ct-filter-btn`) must not re-skin tabs with
  underline indicators, pill shapes, or per-page tab backgrounds; shared tab
  visuals belong to `precision-pages.css`. Knowledge has no tab indicator
  element or indicator JS.
- Never load Precision Workspace assets from `index.html` or `desktop.html`.
- Do not change Chat, Virtual Desktop, or an asset they share as a side effect
  of Precision Workspace work. This includes `shared-variables.css`,
  `shared-utilities.css`, `shared-components.css`, `shared-animations.css`,
  `fonts/fonts.css`, `js/shared/`, Chat bundles, and Desktop bundles/modules.
- Precision Workspace CSS must remain scoped under `.pw-page`; no unscoped
  reset, token, component, or motion rule may leak to another page.
- Operational templates opt in with `.pw-page`, a unique
  `data-workspace-page`, `precision-workspace.css`, `precision-pages.css`, and
  `js/precision/workspace.js`. Entry templates use `.pw-page.pw-entry-page`,
  `precision-workspace.css`, and `precision-entry.css` only.
- Radial menu SVGs use `data-pw-radial-icon` to track the rendered route.
  `data-pw-icon` is reserved for page placeholders hydrated by `pwIcon`.
  Verify `TestPrecisionWorkspaceRadialIconsSurvivePageStartupBrowser`.
- Wave 4 contract (guarded by `ui_consistency_wave4_test.go`; ratchet baselines
  in `testdata/wave4_{colours,fontsizes,breakpoints,emoji}.txt`, refreshed with
  `AURAGO_UPDATE_WAVE4_BASELINES=1`, counts only ever go down):
  - Token layers: `tokens.css` and `shared-variables.css` are frozen
    primitives. The semantic layer is `.pw-page` in `precision-workspace.css`
    (`--pw-*` colours with a light override each, `--pw-on-accent`,
    `--pw-scrim`, `--pw-terminal-*`, `--pw-font-*`, `--pw-space-*`,
    `--pw-radius-*`). On `.pw-page.pw-operational-page, .pw-page.pw-entry-page`
    the legacy names (`--border`, `--text-muted`, `--text-sm`,
    `--transition-fast`, ...) are bridged to those tokens and `--text-*` are
    fixed sizes (chat stays fluid). `tailwind-compat.css` has no `:root`
    palette; do not add one.
  - Page CSS uses `--pw-*` tokens: no new hex/rgb literals (tints are
    `color-mix(in srgb, var(--pw-<hue>) 12%, transparent)`), font sizes from
    the `--pw-font-*` scale, breakpoints only from
    360/480/640/768/1024/1200 (900 is reserved for the dashboard drawer).
  - `.pw-page .modal` is defined once in `precision-pages.css`, hiding is the
    single `.pw-page.pw-operational-page .is-hidden { display: none !important }`.
    Pages keep only size/layout overrides.
  - Icons come from `js/precision/icons.js` (`AuraIcons.svg/el/has/names`,
    shorthand `pwIcon(name, cls)`, inline stroke SVG, `currentColor`, no
    sprite). Operational heads load it before the page scripts. In
    `data-i18n` buttons place the icon outside the translated `<span>`.
    `js/dashboard/dash-icons.js` is a shim over the same table and keeps
    `dashIcon`, `dashIconEl`, the `#ic-*` sprite and the `dash-ic` class.
    Status uses `.pw-badge[data-status]` dots, not icons or emoji.
  - One focus trap: `window.AuraModalController` (the `_modalCtl` of
    `js/shared/shared-core.js`). `workspace.js` keeps its observer and
    `syncModalSemantics` but has no Tab/focus code; it hands class-opened
    overlays to the controller with `background: 'keep'` (nothing inert) and
    `aria: false`. The controller options `background`, `aria` and `keepFocus`
    are additive; defaults keep the chat/desktop behaviour.
- Migrated templates must not contain `style` attributes or `<style>` blocks.
  Put page-specific rules in the owning stylesheet. Operational Precision
  declarations must be consolidated selector-by-selector with functional page
  rules in that stylesheet's normal rule structure. Every operational selector
  must be scoped with the page's `data-workspace-page`; do not keep separate
  Precision and legacy layers, permanently appended/delimited adapter blocks,
  superseded legacy surface tokens, glassmorphism, or glows. Gradients, shadows
  and decorative animations remain prohibited outside Config; Config's bounded
  surface and interaction effects are defined below. Shared Precision `--pw-*`
  hues match Config's blue/slate palette so operational and entry pages share
  one canvas/accent family. Entry-page additions remain scoped with
  `data-entry-page`.
- `window.AuraPrecisionWorkspace` owns the browser-local
  `aurago.workspace.density.v1` preference and exposes `init()`,
  `getDensity()`, and `setDensity("comfortable"|"compact")`. It migrates the
  legacy `aurago.config.density.v1` key once; Config must not access either key
  directly.
- Configuration connection tests operate only on saved configuration. Dirty,
  incomplete, or credential-missing sections expose a visible locked reason.
- Config WhatsApp (`cfg/whatsapp.js`) acts only on saved settings. Link, unlink and test show a visible reason when they are unavailable.
  - The QR code is the server-rendered PNG data URI from `GET /api/whatsapp/link`; the browser never renders a QR itself. The QR and the pairing code live only in the panel DOM and are cleared on section leave.
  - The panel polls `GET /api/whatsapp/link` every 2 s (0.7 s right after a start) only while the session is `waiting`, `qr` or `code`. While the status is `linking` or `connecting`, it re-reads `/api/whatsapp/status` every 3 s, at most 20 times. Both stop on section leave.
  - Relinking and unlinking are confirmed in a dialog.
  - The pairing-phone input is not a config field: `data-cfg-dirty-bound` keeps it out of the save dock.
  - Verify the `TestWhatsAppConfig*` browser tests with `AURAGO_RUN_BROWSER_SMOKE=1`.
- Config owns form presentation in `config-workspace.css` and
  `js/config/presentation.js`, scoped to `data-workspace-page="config"`.
  Shared Precision Workspace owns the blue/slate `--pw-*` palette in
  `precision-workspace.css` for every opted-in operational and entry page.
  Config may still remap the same hues plus `--cfg-*` card tints and bounded
  shadows. Keep Geist, 16px inputs and 44px controls in both densities. Below 1100px the
  labeled sidebar becomes a keyboard-accessible drawer; the save dock stays in
  the viewport layout without covering the scrollable form.
- Every Config section icon needs its `SECTIONS` key in
  `CONFIG_SIDEBAR_ICON_SLOTS`, a `CONFIG_SIDEBAR_ICON_SYMBOLS` entry, the
  matching 128px cell in `img/config-sidebar-icons.svg` and `.json`, and a
  `.config-icon-slot-N` position in `config-workspace.css`. The sidebar draws the
  inline symbol, so a missing one renders blank; it must match the sprite cell.
  The sprite has 11 columns and 12 rows (slots 0–131; `forma` 130, `svg_generator` 131):
  x = column × 10 %, y = row × 100 / 11 %. A thirteenth row needs the same
  growth in `main.js`, the CSS, the SVG canvas, the metadata and the test
  constants. Keep all slot rules in one ordered CSS block and the sprite
  well-formed XML without repeated attributes.
  Verify `TestConfigSidebarIconSpriteContract`.
- Config uses one visible card level: named topic cards containing flat fields,
  with a compact variant for independent objects. Reuse `AuraConfigForm` and the shared presentation pass for lazy
  integration renderers. Preserve their data bindings, independent provider /
  credential save paths and native checkbox semantics.
- Config topic boundaries are explicit renderer headings/groups or exact selectors
  in `AuraConfigCatalog.presentation`; never infer cards from nested field wrappers.
  Schema-rendered nested controls need matching `config.<fullPath>_label` and
  `help.<fullPath>` entries in all sixteen locales, including `vision.mirage.*`.
  Card headings use 18px text, fields 16px, help 14px, with 24px spacing (16px
  compact/mobile). Switches sit beside their label and help. Keep the shared
  blue/slate surfaces, softly tinted blue/cyan card heads and subtle blue-tinted shadows.
  Use the shared `--pw-radius-lg` card corners, the `--cfg-card-heading` tint and `--surface-shadow`
  (0 6px 20px, 16% dark / 7% light); dialogs use `--surface-shadow-strong`.
  Interactive entry cards may lift at most 2px; switches/disclosures use 140–180ms
  feedback and save success may animate once. Reduced motion disables these effects.
  Paint card backgrounds on the card itself; full-card hover pseudo-elements must
  never cover headings, content or rounded corners.
  The overview has no save dock; independent saves identify their scope.
- Every Config topic has one `.pw-panel-body` owning all four content insets;
  do not simulate body padding with margins on individual card children. Keep
  dynamic list refreshes inside that body so headings survive. Switch fields
  use the shared label-left/control-right row; hidden action reasons consume
  no layout space and visible reasons follow the action row. Empty-state
  decorations must never cover their text. Check these details geometrically
  and visually with the real integration renderers.
- Config advanced fields require explicit `sectionTiers` or `data-tier` metadata.
  Never infer tiers from name fragments or move fields across topic boundaries.
  Required fields and security notices stay visible. Search and validation open
  ancestor disclosures; `searchSections` maps fields to their actual editor.
  Failed saves retain inputs and persistent inline feedback.
- Config and Setup share the managed local model choices: Qwen remains the
  default for missing `model_family`; Ling selects Q4_K_L, MTP off, and 16K.
  Model changes reset incompatible options; Setup also resets its probe acknowledgement.
  runtime status and setup progress display the selected model name.
  Cache help distinguishes native reuse from idle qualification; a transient
  qualification failure must not claim that subsequent requests disable reuse.
- Provider model-limit fields use `0` for automatic resolution. Provider cards
  show compact effective context/output values; the source and the full
  configured/effective sentence belong in the card tooltip and in the editor.
  Unknown-model warnings appear as a compact status badge on the card plus the
  localized conservative-limit text in `title` / `aria-describedby` and in the
  editor. Cards show name, type, model, auth state, usage roles from
  `references`, and the internal ID. They must not dump Base URL, capability
  pills, or raw key masks. Assignment of roles stays in the owning Config
  sections.
- Integration actions that depend on credentials remain locked until the
  authoritative saved runtime status is ready. After `aurago:config-saved`,
  visible integration sections refresh that status; independent catalog
  requests preserve successful results when a sibling request fails. A section
  that caches its runtime status across renders (Netlify) drops that cache on
  `aurago:config-saved` so a new token or toggle is visible without a reload.
- Telephone agent is a dedicated lazy Config section under Agent & AI. SIP Phone
  owns account/network/trust/browser-media settings and only links to the
  telephone profile; it must not expose a second editable copy of `sip.voice`
  or the agent inbound route/delay.
- Piper's voice catalog stays disabled while `tts.piper.enabled` is off. Show a
  localized prerequisite beside the action. Its link focuses the existing
  switch without changing the route or dismissing a new dialog. Also
  guard direct browse calls. Bind catalog results and selection to the
  enabled TTS page and latest request so delayed success or failure cannot
  replace a newer catalog. Render Piper and Supertonic choices as native
  keyboard-operable buttons. Keep retry available for catalog request failures
  and all sixteen TTS locales aligned. Verify
  `TestPiperVoiceBrowseRequiresEnabledContainerBrowser` and
  `TestPiperVoiceBrowseRejectsStaleResponsesBrowser` and
  `TestPiperVoiceBrowseKeyboardSelectionBrowser`.
- Speech Lab voice upload carries a single-use turn token into the next matching
  chat submit. Without AudioWorklet, use browser SpeechRecognition when
  available; never feed MediaRecorder output to the WAV-only endpoint. Map the
  `speech_lab_no_speech` response to the localized no-audio retry message rather
  than showing a generic Speech Lab failure.
- Desktop Live Speech may select a keyless `speech_lab` profile. That adapter
  uses local VAD, `/api/realtime-speech/transcribe`, `aurago_execute`, and
  `/api/realtime-speech/synthesize` against the managed or external s2s
  container. It must not send `llm_id` or replace the OpenAI, xAI, or Gemini
  streaming adapters. The app polls `/api/desktop/integrations/speech-lab/status`
  and can start a managed container via
  `/api/desktop/integrations/speech-lab/deployment/start`. The Desktop panel
  shows checking, starting, unavailable, and ready status for the selected
  Speech Lab profile. Webchat checks `/api/speech-lab/status` only for a
  selected Speech Lab profile while the panel and page are visible and idle.
  Cancel stale checks on hide, profile change, connecting or disposal.
  Allow stopping a connection attempt before the server assigns a session ID.
  Both surfaces require a reachable service, ASR and TTS ready or available
  on demand, both model IDs and a voice. Keep stop available for an active
  session even if no enabled profiles remain.
  Shared launcher descriptions announce known session phases. Clear them when
  idle or closed, since an idle runtime cannot confirm profile readiness.
  Wrap status text beside the indicator within the available card width in
  Desktop and Chat. Verify both launchers and narrow layouts with
  `TestRealtimeSpeechProfileSelectionBrowser`.
- Realtime Speech consumes the answer from `final_response`; `done` is a
  contentless terminator. While `aurago_execute` runs, display backend `progress`
  events as captions and play their server-synthesized audio through the active
  Speech Lab voice or effective chat TTS. Never use browser speech synthesis or
  add progress to the chat transcript/tool result. Do not speak over the user or
  provider; stop in-flight audio on completion, cancellation, or session close.
  Feed audible progress clips to the same analyser-driven Persona mouth motion.
  Forward the exact progress caption as `message` to the audio endpoint; the
  server validates its translated phrase allowlist so spoken variants match.
- An active Desktop voice action forwards identified `virtual_desktop_event`
  payloads from its own response stream through `aurago:desktop-event` to the
  existing shell handler. Ignore cancelled/superseded actions and Webchat
  streams; deduplicate the same ID from SSE/WebSocket delivery. This does not
  grant host-file access or bypass Desktop policy. Verify
  `node scripts/test-realtime-speech.mjs` and
  `TestDesktopVoiceControlOpensAppsAndFilesBrowser` (browser smoke enabled).
- SIP Phone surfaces `outbound_policy_migration_required` as a localized soft
  blocker: the line below its dial field links to the configuration, the lists
  stay usable and the call button is `aria-disabled`.
- Live Speech remembers the selected/started profile ID in browser storage
  `aurago.realtimeSpeech.profileId.v1`, shared by Chat and Desktop. Restore only
  selectable profiles; otherwise use the available configured default or first
  available profile. Blocked storage keeps the selection in memory. Never start
  a session automatically when restoring a selection.
- Live Speech audio selection lives in a native dialog opened by a labelled
  speaker button, placed in the Desktop app header through the shared panel's
  `audioControls` mount option. Keep browser/headset selection and storage shared
  with Webchat; opening the dialog never starts audio. Preserve native Escape,
  focus return and mount cleanup. Verify `TestRealtimeSpeechAudioPickerBrowser`.
- Live Speech's shared panel owns one `AuraRealtimeSpeechAvatar` per mount.
  Webchat passes `visible: false` until its overlay opens and calls
  `AuraRealtimeSpeechUI.setVisible`; unmount disposes the avatar. Desktop
  visibility also follows intersection/tab state. Animation never starts audio.
  Catalog membership selects local Rive assets; initial personality resolution
  must also work before Desktop Agent Chat opens. Preserve custom PNG fallback.
  While resolving a persona or loading its animation, leave the portrait empty.
  Do not show the static PNG as a stand-in. Show only the selected persona.
  Use the selected PNG only for reduced motion or an actual load failure, and
  the Custom image only for custom personas or an unknown key.
  Both Rive asset CDN and WASM fallback CDN are disabled. Reduced motion uses
  the selected PNG; stale loads and detached mounts cannot revive a player.
  Output analysers alone drive the mouth, including queued audio tails; paused
  media and suspended contexts return zero. `mouthOpen` is a gate in these
  assets, not a morph: use energy-dependent discrete poses and prompt closure
  in short pauses, never a permanently open AA pose or claimed phoneme timing.
  Quiet idle/passive listening may briefly vary existing facial expressions
  (8–16 second gaps, 1.2–2.2 second duration), then restore the runtime face.
  Speech, user voice, pending output, actions and errors override decoration;
  hidden/reduced-motion views and persona switches reset its schedule.
  Verify with `node scripts/test-realtime-speech.mjs` (includes avatar checks).
- Live Speech output lines: `AudioOutput.setLine(line)` in `provider-common.js`
  takes `line(context, from, to)` and returns an `undo()`. The output fades its
  input (`LINE_FADE`), reroutes through the line and dispatches a `linechange`
  event with `{active}`. `provider-openai.js` mutes its `<audio>` element while a
  line is active and a tap can play the audio. A line that throws only warns
  (`[RealtimeSpeech] Output line failed`) and the input connects directly.
  `ui/js/realtime-speech/phone-line.js` (`window.AuraRealtimePhoneLine`) is the
  telephone line used by the System World booth: band 292–3520 Hz, a presence
  peak, compression, µ-law companding and line hum. It is loaded only by the
  lazy entry `system-world-phone`; keep its filter order and the measurement in
  `scripts/test-system-world-phone.mjs` in step.
- `start({noTakeover: true})` never shows the takeover prompt. A second session
  in the same page fails with `session_active`; one in another tab with
  `session_busy`. Owned stop paths (`releaseSpeech`) stop only their own session.
- Live Speech `start()` errors carry a stable `code`, shown as one sentence each:
  `disabled`, `profile_unavailable`, `key_missing`, `unsupported_provider`,
  `cancelled`, `session_active`, `session_busy`, `insecure` (booth only). Network
  and provider failures map by status: 429 `rate_limited`, 401/403 `forbidden`,
  500+ `server_error`, other statuses `request_failed`, and a fetch `TypeError`
  `offline`. Microphone errors map to `mic_denied` (not allowed or security),
  `mic_missing` (not found or overconstrained) and `mic_unavailable` (not
  readable or aborted). Desktop sessions run on the surface `desktop` and the
  chat session `virtual-desktop`.
- Configuration density is a browser-local presentation preference and never
  belongs in `config.yaml`.
- Every visible UI string must use translations in all supported locales.
- Tool Permissions descriptions use the exact config field paths, including
  `readonly`, in all sixteen help locales. Keep every rendered field covered;
  verify `TestToolPermissionHelpCoversRenderedFields` and
  `TestToolPermissionHelpIsVisibleBrowser` after changing fields or their routing.
- Keep one canonical section definition per locale key where possible. If a key
  occurs in multiple sections, its values must agree in every language; verify
  with `TestTranslations_NoConflictingCrossSectionValues`.
- Qualify translation-audit candidates by locale and key before editing; preserve
  technical names, URLs and placeholder-only formats. Use targeted checks such as
  `TestTranslationsAuditCorrections`, not blanket ASCII or German pronoun bans.
- Spanish addresses the user with informal `tú` imperatives (`Elige`,
  `Introduce`, `Selecciona`), never `usted` (`Elija`, `Introduzca`,
  `Seleccione`). Tests that pin Spanish strings use the same register.
- `TestTranslationsHaveNoMergedLineArtifacts` rejects values that carry a
  neighbouring key's text on an extra line, `[NNNN]` prefixes or tool markers.
- Config renderer wrappers around fields (toolbar, settings grid) are named topics
  (`.cfg-card` + `.cfg-card-title`) or carry `data-config-fields`; at 390px help
  text breaks long tokens and toolbars with a primary button stack below 768px
  (`TestConfigRefreshPopulatedBrowser`).
- File Manager undo/redo error translations must interpolate `{{error}}` in
  every locale so the failure details passed by the action remain visible.
- God's Eye View uses the regular container-app window, starts maximized, and
  grants microphone capability only to its own frame. Closing removes the frame;
  service start/stop remains in the Store. The Store setup dialog owns optional
  provider keys and allowed AuraGo origins; never prefill stored credentials or
  copy AuraGo provider keys. Keep all 16 Desktop locales and the local upstream
  logo plus MIT notice synchronized. See the Desktop app child contract.
- MeshCore's serial-port field is a native dropdown populated by `/api/meshcore/devices`. Refresh preserves the selected draft value; a missing saved port remains selected and visibly marked, and enumeration failure never clears it.
- MeshCore's optional `additional_prompt` textarea uses the shared saved/draft path, a 2000-character limit, and all 16 Config locales. Clearing and saving removes the MeshCore-specific agent guidance; it never changes permissions or manual Messenger sending.
- MeshCore connection tests show immediate busy feedback and a persistent result beside the action buttons, independently of the general runtime status. Successful transport tests still show required identity confirmation; they never confirm identity automatically.
- MeshCore's synchronized node list has a viewport-bounded independent vertical scroll area, keyboard focus and wrapping full keys; large contact tables must not stretch the settings page over many screens.
- MeshCore node search matches names and full keys locally. Click adoption adds the full key once to an explicitly selected trust or proactive-target draft list (default: send targets); only other chat nodes are eligible. Persist through the shared Save action and never enable proactive sending implicitly.
- MeshCore Messenger is the builtin `meshcore` Desktop app, separate from connection/agent settings. Reuse its single manager, administrative Messenger API and metadata-only desktop events. Protected content requires explicit reveal; never render radio text as HTML. Private invitations are transient, explicit admin exports with no caching/storage. Keep all 16 `lang/desktop` locales, responsive chat layout and request/listener cleanup covered. Its "Mesh" visual system (scoped `--mc-*` tokens, grouping, opacity-only hover actions, keyboard navigation) is contracted in `js/desktop/apps/meshcore/AGENTS.md`. The hidden-by-default `builtin-meshcore` widget shows the latest conversations read-only via the messenger bootstrap endpoint and `aurago:meshcore-change` events, never reveals protected previews, and opens the app with a validated conversation ID on click.
- MeshCore Config uses the shared saved/draft path, explicit device/channel binding confirmation, full-key trust lists and separate reply/proactive permissions. The trust list stores the contact; direct replies must be on before that contact starts the agent and may receive a radio reply. The direct-replies toggle explains this in every `lang/config/meshcore/` locale. Its inbox and discovered device names render external text with `textContent`; pairing PINs are transient. Discovery shows a live spinner and selectable results; selecting a device updates only the draft Bluetooth address/transport, never trust or pairing automatically. Device tests and pairing use saved settings, bounded fetches and inline status. Removing a device channel requires a confirmation, a clean Config draft and the active identity/slot/binding conversation; use the Messenger manager API, then rebase the saved MeshCore draft from device status. Removing an orphaned channel rule remains a draft-only Save action. Keep hardware acceptance visibly unverified and all locale files under `lang/config/meshcore/` complete.
- Chat loads typed notifications from `/api/system/notifications`, renders `morning_briefing` separately from generic notices, and acknowledges only displayed IDs through `/api/system/notifications/read`. The legacy string endpoints remain server-compatible but are not the primary Chat UI path; generic notices must never be labeled as morning or system briefings.
- The Knowledge todo editor sends `due_date` only when the picked day changed (`todoDueDateForSave`), so a stored time of day survives other edits. Verify `npm run test:ui-regressions`.
- Chat tool icons normally use the fixed 10x10 PNG sprite. A provider that needs a distinct icon after those cells are allocated may declare one embedded transparent custom asset in `tool-icons.js`; `applyIcon` must add the build-version cache key, clear custom inline background state when an element returns to a sprite icon, and UI regression tests must verify the asset is embedded.
- The Dashboard operational-issues view uses the sanitized admin API only, renders dynamic issue data with `textContent`, and requires an inline confirmation before archival or resolution. It must never decode or display internal fingerprints, raw logs, or unredacted error text.
- The open issue filters use the last occurrence in the past 24 hours or earlier. Preserve undated records in the full list and keep service availability separate. Use the Dashboard request gate so stale responses cannot overwrite the selected page or filter. Reset pagination when filters change and keep the pager disabled until the current response renders.
- Dashboard `CardState` hides the live card body beside a retry panel. Preserve controls, filters and chart canvases, force a fresh read on retry and keep the last successful section timestamp on failure. Report unavailable Helper LLM and Guardian reads separately from disabled services. Failed character-note changes restore the switch and report the error. Verify `TestDashboardRecoveryBrowser`.
- Dashboard Audit, Cronjobs and Mission History use one `createLatestRequestGate` per card. Abort obsolete requests. Only the newest response renders or reports an error. Commit offsets on success and serialize appends. Memory SSE updates counters without rebuilding note controls. A note save invalidates older reads because the PATCH persists both flags. Verify `npm run test:ui-regressions` and `TestDashboardRecoveryBrowser`.
- A Dashboard knowledge reload supersedes pending searches and older graph reads. Filter the current node snapshot locally and reapply selections on reload. Dispose the renderer on failed graph reads and cancel pending camera and rotation timers on teardown. Verify `TestDashboardRecoveryBrowser` and `TestDashboardKnowledgeGraphVisualBrowserSmoke`.
- Config treats an unreadable `/api/vault/status` or `/api/runtime` as unknown, never as absent or available: runtime-gated sections (Firewall, Sandbox, Updates, Invasion Control) stay locked behind a retry banner, the master-key field is disabled, and the Knowledge Secrets tab shows `config.secrets.vault_status_unknown` with a retry instead of "No vault found". Retries never re-render over unsaved edits. Verify `TestConfigRuntimeStatusUnknownLocksSectionsBrowser` and `TestSecretsSectionShowsUnknownVaultStatusBrowser`.
- Dashboard knowledge quality tables page each list independently with a six-row limit, direct jumps and keyboard-accessible node details. Caption partial samples with visible and total counts. Preserve the active page on errors and discard stale responses. Duplicate groups show only conflict counts. Allow merges for ID candidates only, keep both directions reachable, warn that populated target properties win and focus Cancel. Verify `TestDashboardKnowledgeGraphMergeBrowser`.
- The Dashboard knowledge-graph visual (`js/dashboard/widgets-knowledge.js`) ships two renderers: a 3D WebGL constellation (`ui/js/vendor/3d-force-graph.min.js`, default) and an enhanced 2D canvas (`force-graph.min.js`), switched by the 2D|3D toggle persisted in `aurago.dashboard.kgview.v1` with automatic 2D fallback when WebGL or the vendor bundle is unavailable. `3d-force-graph` **1.81.9** and its loaders share the vendored Three.js **0.188.0** global through `build-browser-vendor.js`; regenerate them together. Construct renderers with `new ForceGraph3D(element, {controlType: "orbit"})` / `new ForceGraph(element)`. WebGL2 is required for 3D; preserve the 2D fallback. Node clicks keep opening the KG detail modal; effects (glow, particles, pulse, starfields, auto-rotation) live inside the canvas only, honor `prefers-reduced-motion`, pause on hidden tabs, and rebuild on `aurago:themechange`. Renderer instances, ResizeObserver, visibility listener, and 3D geometries are disposed through `destroyKnowledgeGraphVisual` on every mode switch and empty state.
- The Dashboard personality card shows affect valence/arousal, recent sanitized affect events, and lived notes. Affect cause codes and sources are localized; chat-sourced event details never include the raw user message. Config Personality and Prompts warn when V2 mood, emotion synthesis, or inner voice need the Helper LLM; Prompts lists live notes as read-only and points management to the Dashboard. Note and event text use `textContent`.
- Config Personality and the Dashboard share `js/shared/personality-dynamics.js` for load, familiarity, friction, trend and the short-term reset. Preserve config drafts, reject older state revisions and show reset failures without clearing current values. Keep all 16 common locale bundles complete; verify `TestPersonalityDynamicsBrowser` and `npm run check:ui`.
- Skill-card list fields must render in deterministic sorted order matching
  their DOM-diff snapshots so API-only reordering cannot leave stale cards.
- The service worker caches only same-origin static assets, retains full
  versioned request URLs, and keeps HTML, API, event, and auth traffic network-only.
  `site.webmanifest` must keep `id`, `start_url` and `scope` at `/`, expose
  `any` plus `maskable` icons, a description, and Chat/Desktop shortcuts.
  Pages that link the manifest declare `apple-mobile-web-app-capable` and
  `mobile-web-app-capable`. `initPWA` registers the service worker even without
  `PushManager`. Chat registration uses `updateViaCache: 'none'`. Precache
  failures must not block install. Unversioned or `v=dev` workers skip precaching;
  never synthesize a `v=dev` resource request without an asset digest. Verify with
  the service-worker cases in `node scripts/test-ui-regressions.mjs`.
  Standalone PWA resume reconnects `AuraSSE`
  after hide/freeze/offline and reloads once when `/api/ready` reports a
  different `X-AuraGo-Asset-Set`.
- CanvasUI components are vendored as local framework-free ESM under
  `ui/js/vendor/canvasui/` with committed `manifest.json`, `LICENSE.txt`, and
  pinned upstream provenance. They must not load remote assets at runtime and
  must not introduce React solely for effects. Static ES-module imports of
  vendored files (e.g. `from "/js/vendor/canvasui/droplets.js"`) carry no
  `?v=` and would let the service worker / HTTP cache pin stale vendor builds
  across server updates; each page that loads such a module must therefore
  declare a `type="importmap"` entry mapping the bare URL to its
  `?v={{.BuildVersion}}` form (desktop.html → droplets.js, login.html →
  flame-wrap.js). The server answers 409 to any other `?v=`, so stylesheets name
  their files without a query (`TestStylesheetsNameExistingFilesWithoutVersion`)
  and scripts append `BUILD_VERSION`. Login uses Flame Wrap on the
  auth card. The login shell stays viewport-locked and centered; Flame Wrap
  must paint outside the card without expanding document scroll or uncentering
  the form. Login controls remain ordinary HTML siblings of the decorative
  canvases, never captured or reparented even when HTML-in-Canvas is available.
  Flame Wrap captures content only when it is already a child of its source
  canvas. Verify `TestLoginFlameKeepsFormInteractiveBrowser` with browser smoke
  enabled, including capture-capable browsers, WebGL failure and reduced motion.
  Droplets are desktop-only for the `city_rain` wallpaper via
  `ui/js/desktop/city-rain-droplets.js`, painted on `#vd-wallpaper-fx`
  (`z-index: -1`) behind icons/widgets/windows, with graceful WebGL2 /
  reduced-motion fallbacks and no HTML capture of foreground UI.
  Droplets must refract the `city_rain` wallpaper bitmap; missing content
  stays transparent and must never fall back to gray procedural glass. The
  refraction source is the fully decoded `HTMLImageElement` (no
  `createImageBitmap` — freshly decoded bitmaps can rasterize black on some
  Chrome GPU paths on first uncached load), and `paintBitmap()` must verify
  via a pixel probe that the blit received non-black pixels, otherwise it
  reports not-ready so the next frame retries instead of locking in a black
  texture.
- Animated wallpapers (`silk_flow`, `firefly_dusk` calm; `neon_overdrive`,
  `fractal_trip` wild) are fragment shaders in the module
  `js/desktop/live-wallpapers.js`, painted on one WebGL canvas in
  `#vd-wallpaper-live` (fixed, `z-index: -1`, behind the whole shell). A new
  one needs its id in `internal/desktop/types.go`, `spaces-runtime.js`, the
  settings app, the context menu (below the separator), a CSS fallback in
  `css/desktop-wallpaper-live.css`, ambient colours and 16 translations.
  Render below device resolution within `MAX_PIXELS`, cap the frame rate,
  pause while hidden, covered by a maximized window or the screensaver, draw a
  still frame for reduced motion or `data-animations="false"`, release the
  context for other wallpapers and keep brightness pulses gentle (no flashes).
  Verify with `TestDesktopLiveWallpapersBrowser`.
- `wallpaper-visibility.js` owns the shared maximized-window/screensaver
  occlusion predicate. City Rain also stops while hidden or covered; repeated
  pagehide/pageshow must reinstall observers exactly once and reject stale loads.
- Shell session v2 adds stable window keys and an active-window key; restore
  focus independently of always-on-top stacking and suppress restore sounds.
  Compact mode preserves the logical active space. Resize/snap share clamped
  app minimums, with reachable viewport bounds taking precedence.
- Keep the window grid column shrinkable so a long title cannot widen the app
  content beyond the frame. Check title bars, controls and content at 320 px
  and the Todo quick-add pane in a three-column window at 768 px with
  `TestDesktopCompactControlsBrowser`.
- Maximized windows end above the taskbar or dock shell (`data-shell`) at every width via
  `--vd-maximized-window-reserve` (`desktop-windows.css`); keep it, the narrow
  overrides and `--vd-fruity-dock-reserve` in step with the bar/dock geometry.
  Maximized CSS height is capped by the measured `--vd-workspace-height` so
  mobile reserve estimates cannot cover a taller taskbar. Wide mobile app content
  excludes native dialogs from its 920px minimum.
  The touch phone layout keeps its own `--vd-mobile-taskbar-reserve`. Verify
  `TestDesktopMaximizedWindowClearsTaskbarBrowser`.
- The Desktop body is fixed to the viewport with clipped overflow. Keep the wide
  workspace clipped too: focusing overflowing descendants must never scroll the
  document or move the window layer above the workspace and leave a matching gap
  above the taskbar. App content keeps its own scrollports; narrow layouts retain
  horizontal workspace scrolling.
- On viewport resize, recompute maximized window workspace bounds and reachable inline minimums
  without changing stored restore geometry. When the user restores the window in a smaller
  workspace, clamp that geometry to the current bounds so its controls stay reachable; normal
  desktop minimums return on a wider workspace. Verify `TestDesktopMaximizedWindowFollowsViewportResizeBrowser`
  and `TestDesktopMaximizedWindowRestoreClampsToCurrentViewportBrowser`.
- The start menu is categorized: `AppManifest.Category` (set for every builtin
  and copied from `CatalogEntry.Category` for Store apps,
  `desktop.DesktopAppCategories()` in display order; only apps without a known
  category, e.g. agent-generated ones, fall into `installed`) drives a rail (`#vd-start-rail`, tablist) beside
  the app pane (`#vd-start-pane-head` + `#vd-start-apps`). "Recent" appears only
  with history, "All apps" lists sections per category, search shows a flat result
  list and dims the rail. A completed single search result is visibly current and
  opens with Enter only while its rendered query matches the current input;
  stale results cannot launch during the debounced refresh or after clearing.
  Category labels remain full on hover and keyboard focus.
  `START_MENU_CATEGORIES` in `core/window-shell-runtime.js`
  must mirror the Go list; labels are `desktop.category_<id>` plus
  `desktop.start_*` in all sixteen desktop locales. Hover switches after a short
  intent delay (mouse only), arrows move within the rail and hand focus to the
  pane and back; the active pill slides via `--vd-rail-y`, pane switches reuse the
  open cascades, everything gated by `data-animations`/reduced motion. The
  selection persists in `aurago.desktop.startCategory.v1`. Verify
  `TestDesktopStartMenuCategoriesStayInSync`,
  `TestDesktopEverydayStartSpotlightSettingsFocusAndPagingBrowser` and
  `TestBuiltinAppsCarryStartMenuCategories`.
- Spotlight responses belong to a search generation and open instance. Quick
  Chat owns its AbortController/reader through widget cleanup. Shell popups
  close on Escape and return focus to their accessible opener.
- `scripts/build-ui-bundles.js` is the source of truth for generated Chat and
  Desktop bundles; `npm run build:ui -- --check` must be read-only and pass.
  Every Desktop main-bundle part starts and ends at a function boundary inside the shell IIFE (only
  `desktop-foundation.js` opens and `sdk-events-bootstrap.js` closes it); never cut a function across
  part files to meet the line budget. Verify with `npm run test:ui-regressions`.
- CSS bundles are written with `scripts/css-selector-buckets.mjs`: `.x :is(.a, .b)` becomes `.x .a, .x .b` with the same
  strength. A browser files a rule under one name of the last part of its selector; a list there fits nowhere, so every
  element of the page was checked against 700 rules and scrolling code spent 80 of 86 ms on it. Keep writing `:is()` in
  the sources and never search a bundle for the text of a selector; look at the source file. `X *`, `X ::selection` and
  `X ::-webkit-scrollbar` of a theme still concern every element: a theme gets as few of them as possible.
  Verify `node --test scripts/css-selector-buckets.test.mjs`.
- The shell receives server Desktop events over both its WebSocket and SSE.
  `handleDesktopEvent` drops an event whose `id` it handled in the last minute
  (`desktopEventAlreadyHandled`), so one notification shows one toast and one
  bell count. Events without an id (agent tool events, SSE only) always run.
  Verify the regression "Desktop event delivered over WebSocket and SSE is handled once".
- `ui/css/desktop-polish.css` refines existing desktop surfaces (ambient
  wallpaper light in taskbar, dock, menubar and menus, focus edge light and
  glow, vignette, pointer light, taskbar indicators, toast countdown and hold,
  bell ring, tray popover rise/drop, tray focus rings and press feedback, icon
  glyph lift). Tray popovers (clock popup, notification centre) open away from
  their bar through `placeTrayPopover` (`data-placement`), never off-screen
  under the Fruity menubar. Desktop icon labels clamp to two lines and reveal
  the full name on hover, selection and keyboard focus (`desktop-icons.css`).
  Every wallpaper needs `--vd-ambient-top/-bottom/-glow`; photo values
  come from `python scripts/wallpaper-ambient.py`. Its selectors double
  `.desktop-body` where `desktop-base.css` has mode-specific glass rules.
  Motion is gated by `data-animations` and `prefers-reduced-motion`; the
  pointer-light target list in `ui/js/desktop/core/polish-runtime.js` must
  match the CSS (`desktop_polish_layer_test.go`).
- ThreeDee is a duel on a neon sea. `js/chat/threedee-shader.js` owns the fight (movement, weapons, hits, chat
  reactions, sound events); the modules in `js/chat/threedee/` own the picture (sky, crystals, water, reflection,
  rigged robots, post-processing, quality levels). They ship as one bundle: after any edit there run
  `npm run build:chat-threedee`, and `npm run build:ui` after CSS or `theme-effects.js` edits. `three` stays the
  page global `window.THREE`; the bundle must not contain a second copy.
- Start of the ThreeDee stage: draw nothing before both robots are loaded and every shader program is ready.
  `stage.compile()` starts the builds in parallel, `stage.prepare()` uploads textures in small steps per frame.
  A picture drawn earlier forces the browser to finish the shaders on the spot and freezes the chat for seconds.
  A new material or pass therefore belongs into the compile step; the combat smoke test fails when a program is
  added during the fight. `data-threedee-stage="on"` on `<html>` marks the running stage.
- Without the stage (phones, reduced motion, no WebGL) the page shows a still from `3d/chat-threedee/v1/`:
  `poster.webp` (wide windows), `poster-medium.webp` (up to 8:5) or `poster-portrait.webp` (up to 11:10). Both robots must
  stay inside the window over the whole range of each picture. `#chat-box` stays transparent so the picture is visible. Capture new stills
  from the running scene after visible changes. ThreeDee has no theme-optics recipe:
  a second WebGL context only delayed the start.
- ThreeDee combat uses a fixed four-light impact pool, at most 240 sprites
  (40 slots reserved for smoke/debris), six blink ghosts, at most six mines and six fuel slicks. The white robot
  deploys fuel slicks that ignite and incapacitate the red robot (`burningUntil`); the red robot
  counters with stasis mines (`mineType: 'stasis'`) that stun and incapacitate
  the white robot (`stunnedUntil`) with lightning arcs. Continuous particle
  emission follows simulation time; cinematic slow motion expires on wall time,
  and every blink entry point enforces its cooldown. Helix volleys and
  damage-triggered EMP counterpulses reuse projectile/effect cleanup and
  respect the existing 18-projectile limit. EMP must not interrupt a paired
  nova clash. Robot GLTF/Draco assets (`3d/chat-threedee/v1/`, built by `../assets/chat-threedee/`) resolve
  through `BUILD_VERSION`, retain live Draco workers across in-flight theme resets, and retry failed loads with
  bounded backoff. Bone, empty and mesh names are a contract with the rig code. Keep reduced-motion and theme-exit
  disposal intact.
- Shared chat theme optics (`js/shared/theme-optics-core.js`) paint one WebGL
  backdrop per recipe; the desktop agent chat theme `amiga` uses the `lattice` grid.
  `gl_FragCoord` is bottom-up, so the grid belongs above `horizon = 0.52` and
  the sky wash below it. Never divide by a clamped near-zero depth in the sky
  half: `fract()` of ~10^5 coordinates painted the whole lower half with
  per-pixel noise that flickered on every frame. Keep the `gridFade` mask, the
  bounded `safeDepth` divisor and the integer-cycle `period` wrap so the grid
  stays smooth near the horizon and keeps its precision in long sessions.
  Verify `TestThemeOpticsLatticeGuardsTheHorizon` and, with
  `AURAGO_RUN_BROWSER_SMOKE=1`, `TestChatLatticeOpticsKeepsTheLowerHalfCalm`
  (real GPU frames: the lower half must not change between neighbouring
  frames while the upper grid keeps moving).
- Cyberwar is a situation room and stays flat: a 2D world map, no models and no perspective. `js/chat/cyberwar-map.js`
  draws it in raw WebGL2 (one map pass, instanced arcs, sprites and city codes); `cyberwar-scene.js` owns start and stop,
  framing, chat reactions, sound events and the quality levels. They load after the interface scripts from
  `theme-effects.js`, so run `npm run build:ui` after changes there. Map data: `img/cyberwar/`, built by
  `../assets/chat-cyberwar/`.
- Home is the city of the browser's own time zone, read locally and never sent. Traffic is an animation: city codes at the
  ends of the arcs are picked by the scene. Never label them as real servers, visitors or attackers.
- The chat steers the map through `aurago:chat-activity`: `sent` sends an uplink, `busy` speeds up the radar, `received`
  brings the answer home with a wave, `error` lets three attacks break on the shield. `agent_action` turns each tool into
  a green arc to its own city and back; failed or blocked tools become a red strike. `aurago:cyberwar-threat`
  (`level` 0 to 1) colours the shield. The map emits `scene:uplink`, `scene:link`, `scene:impact`, `scene:probe` with `pan`.
- The map gives way behind the chat column (`#chat-content`); home stands in the free strip beside it. City labels keep
  clear of each other and of the shield. Reduced motion draws one still map with the same code; without WebGL2 or after a
  failed load the page shows `img/cyberwar/poster.webp`, which is fetched only then. Capture a new one through
  `AuraGoCyberwar.debug()` after visible changes.
- The Cyberwar interface wears the slim rail chrome of Galaxy (`rail-interface.js`, configured by
  `cyberwar-interface.js`), with clipped corners and one instrument strip on the right (`cyberwar-instruments.js`):
  connection, tokens, credits, threat dial, load history, CPU, RAM, disk, network and the last tool calls. Instruments
  show only real values from `system_metrics` and `agent_action`; a missing value is a dash, never an invented number.
  The threat level rises with failed tool calls and a lost connection and falls by itself. Its own texts are
  `chat.cyberwar_*`. It has no theme-optics recipe. Keep styles scoped to `[data-theme="cyberwar"]`.
- Retro CRT is one device of 1983 that fills the window: a curved picture tube in its housing, keys on the left, control
  panel on the right. `js/chat/crt-tube.js` draws housing, glass and the picture on it in raw WebGL2 on one canvas (beam
  lines, afterglow store, bloom, final pass); `crt-scene.js` owns start and stop, geometry, chat reactions, sound events and
  the quality levels. Both load after the interface scripts from `theme-effects.js`, so run `npm run build:ui` after
  changes there. Control parts: `img/crt/`, built by `../assets/chat-crt/`.
- The Retro CRT pack in `img/soundscapes/retro-crt/` plays three complete pieces from `../assets/chat-crt/`.
  Keep the shared soundscape engine's shuffle and gapless crossfade. Set the music level in the pack independently of the effects.
- The style sheet is the only source of the geometry: `--crt-left`, `--crt-right`, `--crt-top`, `--crt-bottom`, `--crt-lip`
  and `--crt-radius` are plain px values, changed only by media queries. The scene reads them and draws the device around
  them; never repeat the numbers in a script.
- The text on the glass is ordinary HTML in front of the canvas and is never bent or blurred. `body::after` lays fine scan
  lines over it (none at picture level 0). The picture gives way behind the chat column.
- `data-crt-phosphor` (`green`, `amber`, `white`) and `data-crt-effect` (`0` to `2`) on `<html>` hold the two knobs, stored as
  `aurago.crt.phosphor` and `aurago.crt.effect`; `prepaint-theme.js` sets them before the first paint. Every colour of the
  chrome comes from a variable that follows the phosphor. `crt-panel.js` reports through `aurago:crt-picture`,
  `aurago:crt-degauss` and `aurago:crt-drive` (`state`: `in`, `ok`, `failed`, `out`).
- The chat steers the scene through `aurago:chat-activity`: `sent` runs a band of light into the distance, `busy` speeds up
  the flight, `received` brings a wave back, `error` tears the picture. `agent_action` builds a wire model for each tool that
  bursts into sparks at the end or falls apart on a failure. It emits `scene:power`, `scene:pulse`, `scene:object`, `scene:spark`,
  `scene:glitch`, `scene:degauss`, `scene:saucer`, `scene:disk` and `scene:knob` with `pan`.
- The control panel (`crt-panel.js`) shows only real values from `system_metrics` and `agent_action`; a missing value is a dash,
  never an invented number. Reduced motion draws one still picture with the same code; without WebGL2 the page shows
  `img/crt/poster-<phosphor>.webp`, which is fetched only then. Capture new ones through `AuraGoCrt.debug()` after visible
  changes. Texts are `chat.crt_*`. It has no theme-optics recipe. Keep styles scoped to `[data-theme="retro-crt"]`.
- 8bit is a jump-and-run world in many depth layers. `js/chat/8bit-world.js` (`AuraBitWorld`) decodes the palette pictures
  itself, recolours the palette for the hour and paints sky and water; `8bit-scene.js` (`AuraGoBit`) owns start and stop,
  layers, the gopher, all encounters, chat reactions and sound events on one 2D canvas. Both load after the interface
  scripts from `theme-effects.js`, so run `npm run build:ui` after changes there. Art: `img/8bit/`, built by
  `../assets/chat-8bit/`.
- The world is painted on a small canvas and enlarged by a whole number (`image-rendering: pixelated`). Every position is a
  whole art pixel. Never scale by a fraction, blur or rotate; soft light is a dithered pattern.
- The hour comes from the clock of the browser: dawn, day, golden hour, dusk and night, blended between the entries of
  `HOURS`. Windows, lamps and the lighthouse burn when it is dark. The palette is only recalculated every 45 seconds.
- The walking line follows the upper edge of `#chat-form` and the gopher stands in the free strip beside `#chat-content`; on
  phones both stand between chat and composer. The world never moves the layout.
- The chat steers the world through `aurago:chat-activity`: `sent` lets a dove carry the letter away, `busy` makes the
  gopher run, `received` brings coins, `error` lets a slime win. `agent_action` turns each tool into one encounter: a slime to
  stomp, a crystal or a coin row; a failed tool leaves the gopher dizzy; a finished answer opens a chest. Coins fly to
  `#bit-coins` and dispatch `aurago:bit-coin`. It emits `scene:jump`, `step`, `coin`, `dizzy`, `slime`, `crystal`, `stomp`,
  `laugh`, `chest`, `letter`, `bird`, `dragon`, `splash`, `cricket` and `fire` with `pan`. At night an idle gopher sits by a
  campfire; crickets and fire sound only then.
- The status bar (`8bit-hud.js`) shows only real values: hearts for the connection, a coin for every tool that finished well
  since the page was opened, processor and memory from `system_metrics`. A missing value stays empty, never an invented
  number. `8bit-interface.js` configures `rail-interface.js`, names the picture of each icon and marks warning rows.
- Headings, buttons and displays use pixel fonts, message text stays in the reading font. Reduced motion draws one still
  picture with the same code; without `DecompressionStream` or after a failed load the page keeps its painted sky. Look at
  single steps through `AuraGoBit.debug({clock, cam, chat, tool, visit, seconds})`. Texts are `chat.bit_*`. It has no
  theme-optics recipe. Keep styles scoped to `[data-theme="8bit"]`.
- Dark Sun is an observatory on the shore of a lava sea under a sun that never comes out. `js/chat/dark-sun-scene.js`
  (`AuraGoDarkSun`) owns start and stop, the framing, chat reactions, quiet guests, sound events and the quality ladder;
  `dark-sun-sky.js` (`AuraDarkSunSky`) the hours, corona, clouds, aurora and comet; `dark-sun-sphere.js` (`AuraDarkSunSphere`) the
  bronze armillary sphere, built in the browser; `dark-sun-world.js` (`AuraDarkSunWorld`) coast, lava sea, falls, fires, smoke, ravens,
  embers and the mirror; `dark-sun-interface.js` configures `rail-interface.js`. `galaxy-post.js` is shared. Load order:
  `theme-effects.js`. Art: `img/dark-sun/`, built by `../assets/chat-dark-sun/`.
- The coast is a rendered picture on three plates, but its light is live: every source (sky, sun, lava, sphere, each bowl) is a grey
  channel of its own and the shader adds them up in the colours of the hour. Never tint a plate; change the colour of a light in `hour()`.
- Dark Sun reactions: a sent message draws a ray of the corona into the lens and rouses the ravens, busy turns the rings and wakes the
  glass core, every started tool sends an ember that lights a bowl, a failed tool blows one out, the answer flashes the diamond ring
  and lines the rings up, an error makes the sun erupt with a red sky, wind and ash. Red sky and ash always mean a failure. A comet,
  ravens and lava bubbles come only in quiet times.
- The sun stays eclipsed at every hour; height and colour follow the local clock, stars and aurora belong to the night. On upright
  screens the sphere fills the picture, the sun stands behind its rings and the greeting card moves down.
- Thin bronze edges flicker when bright reflections get only one pixel wide: the material darkens grazing angles and limits the
  outgoing light. Keep both when changing the metal; more antialiasing does not help.
- Reduced motion paints one composed picture without a frame loop and renews it with the hour. Without WebGL2, after a failed load or
  while the graphics context is lost, `--umbra-poster` shows `img/dark-sun/poster-{day,night}-{wide,tall}.webp`. Texts are
  `chat.umbra_*`. No shared optics recipe. Keep styles scoped to `[data-theme="dark-sun"]`. Contracts:
  `TestChatFrontend_DarkSunObservatoryChrome`, `TestDarkSunPictures`.
- Black Matrix is a rainy city written in code that becomes real for moments. Keep it flat: drawn houses, no meshes.
  `js/chat/black-matrix-code.js` (`AuraMatrixCode`) draws the sheet of signs and turns words into sign numbers; `black-matrix-world.js`
  (`AuraMatrixWorld`) is the WebGL2 painter (colour and light of the city, falling code, wet street, light veil);
  `black-matrix-scene.js` (`AuraGoBlackMatrix`) owns start and stop, the geometry, windows, chat reactions, passers-by, sound events and
  the quality ladder; `black-matrix-interface.js` configures `rail-interface.js`. Load order: `theme-effects.js`. Art:
  `img/black-matrix/`, built by `../assets/chat-black-matrix/`.
- The city is always painted in full. The code samples it cell by cell, so every sign takes brightness and hue from the picture behind it.
  Up to nine round openings (`HOLES`) show the real picture: the answer, the gopher, the pointer, three neon signs, three passers-by.
- Every window has a number in the light map and its own power. `world.json` names its place and size; light on walls and
  street follows from the powers. Never paint light into a picture.
- Black Matrix reactions: a sent message climbs as glowing letters into the code, busy makes the rain fall faster and sends a train over
  the viaduct, every started tool lights the neon sign of its trade (`TRADES`), a failed one blows its fuse, the answer opens the
  code from the gopher over the whole city, an error cuts the power until the lights return block by block. Darkness and
  red always mean a failure. Cat, walkers, scooter, paper boat, drone, airship, pigeons and thunderstorm come only in quiet times.
- The light and the share of lit windows follow the local clock. Green belongs to the code, amber to windows and lamps.
- Reduced motion paints one composed picture without a frame loop. Without WebGL2, after a failed load or while the graphics
  context is lost, `--matrix-poster` shows `img/black-matrix/poster.webp`. Texts are `chat.matrix_*`. No shared optics recipe. Keep
  styles scoped to `[data-theme="black-matrix"]`. Contracts: `TestChatFrontend_BlackMatrixChrome`, `TestBlackMatrixPictures`.
- Sandstorm is a painted, strictly flat voyage: dune layers glide past and the gopher steers a sand ship. Keep it 2D.
  `js/chat/sandstorm-world.js` (`AuraSandWorld`) is the WebGL2 painter (sky, dunes, storm wall, ship, figures, dust, light
  of the hour); `sandstorm-scene.js` (`AuraGoSandstorm`) owns start and stop, the ship, chat reactions, visitors, sound
  events and the quality ladder; `sandstorm-interface.js` configures `rail-interface.js`. They load in this order from
  `theme-effects.js`. Art: `img/sandstorm/`, built by `../assets/chat-sandstorm/`.
- Sandstorm reactions: busy raises the storm wall and the speed, a sent message lets the falcon fly, every tool that
  starts a sand dolphin, every tool that finished well one of the ship's lanterns, a failed tool distant lightning, an error
  a strike beside the ship, the answer clears the sky. The storm at work only glows inside; a bolt and thunder always mean a
  failure. Caravan, whale, tumbleweed, falcon, a far ship and shooting stars
  pass only in quiet times. The colours follow the local hour through one table (`lightAt`); do not tint single layers.
- The outline of the storm wall comes from one calm sample, only its inside streams; two moving outlines show ghost edges.
  Use the gradient noise of the painter, value noise shows blocks in large soft areas.
- Reduced motion paints one still picture without a frame loop and renews it with the hour. Without WebGL2, after a failed
  load or while the graphics context is lost, `--sand-poster` shows `img/sandstorm/poster.webp`. The theme takes no shared
  optics recipe. Keep styles scoped to `[data-theme="sandstorm"]`. Contracts: `TestChatFrontend_SandstormVoyageChrome`,
  `TestSandstormPictures`.
- Papyrus is an ancient Egyptian painting that comes alive on its sheet. Keep it flat: profiles, outlines, mineral colours.
  `js/chat/papyrus-script.js` (`AuraPapyrusScript`) turns words into hieroglyphs and writes them stroke by stroke;
  `papyrus-world.js` (`AuraPapyrusWorld`) is the WebGL2 painter (sheet, sky, river, sprites, gold, ink, light of the hour);
  `papyrus-scene.js` (`AuraGoPapyrus`) owns start and stop, the figures, chat reactions, visitors, sound events and the quality
  ladder; `papyrus-interface.js` configures `rail-interface.js`. Load order: `theme-effects.js`. Art: `img/papyrus/`,
  built by `../assets/chat-papyrus/`.
- Papyrus reactions: a sent message leaves with an ibis and the scribe starts to write, every started tool brings a bearer,
  every tool that finished well leaves an offering, a failed tool drops its pot, an error spills the ink pot, the answer is
  sealed. Ink blots always mean a failure. Where the sides are too narrow for columns, a paler register runs below the sky
  behind the conversation, so the writing is seen at every width. The words of the chat only appear as painted signs; never log or send them.
- The sun barque follows the local clock; from 20:06 to 5:30 the goddess Nut bends over the land. Her back is made longer by
  whole stars, never by stretching the picture. Gold, wear and ink belong into the shader, not into the sheets.
- Papyrus uses dark ink on paper panels and menus. Scope the lapis header's light ink to `.radial-trigger` so
  `.radial-menu` resolves its label colours against paper. Reduced motion, missing WebGL2, failed loads and context loss
  behave as in Sandstorm, with `--papy-poster` and `img/papyrus/poster.webp`. No shared optics recipe.
  Keep styles scoped to `[data-theme="papyrus"]`.
  Contracts: `TestChatFrontend_LivingPapyrusChrome`, `TestPapyrusPictures`.
- Galaxy is a research ship at the event horizon of a black hole. `js/chat/galaxy-scene.js` owns start and stop, the
  slow camera, chat reactions, sound events and the quality levels; `galaxy-hole.js` the bent light, gas disk and sky;
  `galaxy-ship.js` ship, probe, plumes and lamps; `galaxy-post.js` bloom, waves, the darkened chat lane and the final
  picture. They load in this order from `theme-effects.js`, so run `npm run build:ui` after changes there.
- Light paths depend only on the angle between ray and hole: they are integrated once on the CPU into a table. Keep the
  per-pixel pass a few table reads, never a ray march.
- Nothing is drawn before textures, model and every shader are ready (`build()` with `compileAsync`); the still picture
  stays until then. A new material or pass belongs into that step.
- Shader traps: read textures inside branches with `textureLod(..., 0.0)`, and clamp a varying before `pow`; with
  multisampling it can leave its range at a mesh edge. Both showed as black dots.
- The chat steers the scene through `aurago:chat-activity`: `sent` launches a probe that dives into the disk, `busy` heats
  the disk and lights the jets, `received` sends a wave through the picture, `error` turns the disk ember red. After a
  quiet stretch a star is torn apart. The scene emits `scene:probe`, `scene:flare`, `scene:wave`, `scene:star` with `pan`.
- The governor measures GPU time where the browser offers it, otherwise frame time, and changes one level at a time. A
  level that failed is not tried again. Never judge by frame rate alone: remote displays run at 30 or 32 Hz.
- Pause hidden tabs, release all GPU resources on exit, reject stale loads. Reduced motion, missing WebGL, failed loads
  and context loss show the still `img/galaxy/poster-{4k,2k,mobile}.webp`. Capture new stills through
  `AuraGoGalaxy.debug()` after visible changes. Galaxy has no theme-optics recipe.
- The ship (`3d/chat-galaxy/v1/`) is built by `../assets/chat-galaxy/`; node names are the contract. Sky pictures and
  their provenance: `img/galaxy/CREDITS.md`.
- Galaxy chrome stays slim so that the world remains visible: a header without a frame, a 56px icon rail on the left
  (Desktop, Integrations, Conversations, Dashboard, Missions, Config; labels appear on hover and focus), the status pills
  as a matching strip on the right, and one centred composer capsule ordered Voice, Live, File, Tools, input, Send. No
  gold or violet frames. Rails share the gap, are only as tall as their content and are centred between the bars; the
  chat lane sits between them (`--galaxy-lane-inset`). Phones show the navigation as a strip and hide the status
  rail. Static contract: `TestChatFrontend_GalaxyFrameStaysSymmetric`.
  Keep its styles scoped to `[data-theme="galaxy"]` in `css/chat-themes.css`.
  The logic lives in `js/chat/rail-interface.js` (`AuraGoRailInterface`), a factory
  shared with Lollipop, Cyberwar, Retro CRT, 8bit, Sandstorm, Papyrus, Dark Sun and Black Matrix; `galaxy-interface.js`, `lollipop-interface.js`,
  `cyberwar-interface.js`, `crt-interface.js`, `8bit-interface.js`, `sandstorm-interface.js`, `papyrus-interface.js`,
  `dark-sun-interface.js` and `black-matrix-interface.js` only configure it and load after it. A theme that uses it must be named in `isDesktopView()` (`js/chat/main/i18n-ui-chrome.js`), otherwise the
  composer's Tools button does nothing on wide windows. It builds class names from the theme prefix, shares the
  `chat.galaxy_*` generic labels and lazily relocates the real composer/drawer controls;
  comment anchors restore the exact original order on theme exit. Do not clone
  actionable controls or change other themes' inline desktop toolbar behavior.
  Live is the existing realtime-speech launcher and retains its dialog and session
  indicators. The Tools popover owns the remaining controls, including Stop.
  Suggestions only prepare a draft and never send automatically. Rebuild the
  welcome card after chat reset.
  Use local Geist and the licensed Lucide control sprite.
  Preserve 44px targets, visible keyboard focus, real connection/persona/mood and
  notification state, and all 16 chat locales. The welcome status mirrors the
  real connection pill. On mobile use a scrollable header, the navigation strip and an
  accessible Tools popover.
  Theme exit removes owned nodes/observers/timers; hidden tabs pause the clock.
  No additional render loop. Keep matching full-scene fallback posters current.
- Lollipop is a candy valley with a chocolate river. `js/chat/lollipop-scene.js` owns start and stop, framing, the chat
  lane, chat reactions and the quality levels; `lollipop-world.js` the valley layers on their relief, sky, lollipops,
  chocolate, sprinkles and splashes; `lollipop-folk.js` the bears and the train. They share `galaxy-post.js` and load
  in this order from `theme-effects.js`, so run `npm run build:ui` after changes there.
- The chat steers it through `aurago:chat-activity`: `sent` lets the train depart, `busy` makes the bears dance,
  `received` rains sprinkles, `error` drops the yellow bear into the chocolate, from which it returns by itself; a finished
  answer calls the train back. The scene emits `scene:whistle`, `scene:train`, `scene:arrive`, `scene:sprinkles`,
  `scene:plop`, `scene:giggle`, `scene:boing` and `scene:yawn` with `pan`.
- Starting must not block typing: pictures are decoded with `createImageBitmap`, and `breath()` gives the page a turn
  between the steps of the build. Keep new work split the same way. Nothing is drawn before everything is ready.
- The cream lane behind the chat is mixed after the conversion to sRGB; mixed in linear light it turns the dark chocolate
  milky. Governor, pausing, disposal and still pictures (`img/lollipop/poster-*.webp`, `AuraGoLollipop.debug()`)
  follow the Galaxy rules above. Models and layers: `../assets/chat-lollipop/`.
- The Lollipop interface wears the same slim rail chrome in bright milk glass: plum
  text, raspberry actions, no frames, dots or candy pills. Its eight own texts are
  `chat.lollipop_*`; its mark is an inline SVG swirl that turns on hover only.
  Schoolbell is used for the greeting title and `h1`-`h3` in messages only. The
  `#lollipop-scene` canvas lies above `--lollipop-poster` (CSS default, sized by the scene script)
  and a CSS sky gradient, so the interface works without the scene. It has no
  theme-optics recipe. Text needs 4.5:1 and icons 3:1 on the bright picture. Keep
  styles scoped to `[data-theme="lollipop"]`. Static contract:
  `TestChatFrontend_LollipopSlimGlassChrome`.


- RuView's pinned upstream UI is regenerated through `scripts/ruview/vendor-ui.mjs`;
  never edit vendor outputs without updating that adapter and its provenance hashes.
  Enabled, writable managed runtimes start once with AuraGo; external runtimes
  remain operator-managed. Background health reads update the cached status;
  app opening stays passive. Show unchecked/starting separately from unavailable.
  Manual stop, process exit and uncertain stop must not trigger an automatic restart.
  The Desktop frame is sandboxed with `allow-scripts` only. Its UI responses use
  `connect-src 'none'`. API calls and WebSockets reach the parent through
  `postMessage`; the parent relays reviewed proxy paths plus the status,
  capabilities, and UI `.wasm` reads the opaque frame cannot make, and replies
  with target origin `*`. The frame accepts a reply only from its parent. An iframe
  fetch of any other path, including `/api/config`, must not arrive. The pinned
  UI files and public fonts are readable without the session cookie so the
  opaque frame can load its modules.
  Remember skipped/completed Dashboard tours across iframe, app and page reopening
  using only the boolean `aurago.ruview.onboarding.done` browser preference. The
  opaque frame learns that flag from its name and asks the parent to store it. Keep
  explicit replay available; all other upstream storage stays memory-only and
  clearing it must never clear unrelated AuraGo preferences. Blocked storage falls
  back to memory without breaking the Dashboard.
  Connected services without frames show waiting, never synthetic data. Only explicit
  synthetic sources show simulation; fresh frames recover the live state and expire
  after ten seconds. Source probes and timers must respect connection disposal.
  The pinned Rust pose WebSocket accepts no zone/confidence/FPS query options.
  Strip those in the reproducible client adapter; keep proxy query restrictions
  and Vault authentication unchanged. Browser coverage must open the actual
  Live Demo stream and deliver a pose frame through its renderer callbacks.
  The overview shows artifact verification, the storage budget, UDP scope, the
  last error, why a control is disabled, and that a managed runtime was not
  started in this session. Rendering does not start or probe. Devices show
  a relative measurement age. An omitted measurement time stays blank. A
  retained offline RSSI is the last value for the same receiver only. An idle
  tab waits for the new snapshot before showing board ages. A tab switch during
  a refresh paints the last snapshot and does not start a second request. Those
  passive fields are defined in `internal/ruview/AGENTS.md`.
  Verify `scripts/ruview/upstream.test.mjs`, `scripts/ruview/browser.test.mjs` and
  backend `TestDashboardHealthEndpointsAreReadOnly`; keep `documentation/ruview.md` aligned.
  The shared board wizard consumes erase consent before each chooser, including
  cancelled attempts. Node, receiver or port edits invalidate readback and CSI.
  Document logout and policy revocation close it immediately and invalidate
  pending port selections, serial continuations and requests.
  The shared board wizard uses host theme tokens and native checkbox semantics.
  Label firmware, WLAN/receiver setup and sensor checks as numbered steps; keep
  restart confirmation inside step 2, and show action feedback beside its button.
  Preserve WLAN drafts for the entire open dialog, including acknowledged setup,
  explicit retries, cancellation and readback/sensor checks. Keep them in memory
  only; clear them on dialog disposal, including logout or policy revocation.
  Clear each temporary transfer copy after its request finishes. Readback and
  fresh CSI verification require their preceding acknowledgements. Load saved
  receiver/port defaults through the administrative `board-setup` read, preserve
  typed values and require explicit acceptance of unverified LAN suggestions.
  On each wizard opening, suggest the lowest unused node ID in 1–255 from the
  AuraGo nodes read, including saved offline nodes. An explicit `nodeID` from
  the Devices list is marked edited before that suggestion, so discovery cannot
  replace it. Preserve manually typed IDs;
  the suggestion is not a reservation and cannot account for boards never observed
  or confirmed. After matching readback, register only the node ID with AuraGo;
  report a save failure without claiming that device registration succeeded.
  Keep known boards visible after empty/upstream failure replies and app/runtime
  restarts, separately from fresh CSI. Retained readings cannot cross receivers.
  Failed/malformed reads or exhausted IDs leave the unedited field empty with
  an explanation. Configuration requires a valid ID; manual IDs still allow
  reconfiguring an existing board. Never change IDs on retries or readback.
  Never enable UDP from the wizard. S3 N16R8 boards use the exact 16 MiB profile
  (8 MiB is PSRAM); capacity errors show detected and selected sizes before writes.
  Recognize Espressif CDC USB ID `303a:4001` as a native USB transport. USB IDs
  never establish chip or flash capacity: verify both through the loader before
  erase/write, and keep unknown vendor/product combinations rejected.
  Keep the pinned firmware build, catalog, artifacts and profile validation aligned.
  Keep the wizard, protocol, flasher, serial loader and firmware URLs bound to the
  caller's resource version in Config and Desktop. Each explicit flash attempt
  refreshes the catalog, preserves the selected profile and verifies its revision;
  an open dialog must not retain broken metadata after a server repair. Never
  relax offset validation or automatically retry an uncertain write.
  Flashing reports file checks, connection, optional erase, writing, readback and
  restart as separate phases. Show byte-weighted write progress and a busy indicator
  until verification/reset finish. Only then show completion and an explicit step-2
  navigation action; navigation must not start serial I/O. Failure clears stale success.
  Transient policy/status failures retain the draft, but never bypass the fresh
  permission check before an action; confirmed revocation still closes and clears it.
  Verify `scripts/ruview/wizard-browser.test.mjs`
  in Standard and Fruity light/dark, all locales and narrow/wide layouts.

## Work Guidance

- AI Gateway tests select saved providers and distinguish local routing, non-generating metadata and explicit billable model tests. Dirty drafts block tests. Abort on provider changes; stale responses or section disposal cannot repaint another selection. Translate rejected credentials, missing/unavailable routes, rate limits, unsupported providers and metadata probes separately; name the selected route and let the review action focus its existing gateway setting. Never display raw upstream bodies or secret values, and never retry a rate-limited test automatically. Keep all sixteen gateway/help/provider locale fragments aligned. Verify `TestAIGatewaySavedProviderDiagnosticsBrowser` and the provider/config roundtrip tests.
- AI Gateway metadata retains incomplete, duplicate and excessive rows as draft row pairs across rendering/navigation; only validated maps may be saved. Removing a row uses its element identity, so renaming a key cannot break removal. Verify `TestAIGatewayMetadataDraftBrowser` in both themes.

- `cfg/treg.js` keeps endpoint grants in the shared draft until Save, with no
  preselected action class. Vault saves update saved token state without losing
  the draft; connection tests require saved settings. Parse USD as integer
  micro-USD, preserving a zero cap. Verify `TestTregConfigBrowser` and all locales.

- Keep the generic Config UI state/action contracts in `ui/js/config/` and
  integration-specific behavior in `ui/cfg/`.
- Network Shares keeps backend read availability separate from mutation readiness.
  When status reports `no_available_root`, show the existing root warning while
  retaining readable share inventory; disable create, edit and remove actions
  until an allowed root is available. Verify
  `TestConfigNetworkSharesMissingRootIsReadOnlyBrowser`.
- `/config#<section>?<data-path>` opens a section at one of its settings (`readConfigHash()` in `js/config/main.js`). A link that
  sends somebody there for one switch names it. Verify `TestConfigAddressOpensASettingBrowser`.
- Backup restore translates the flow-key pairing refusal and skipped-key warning from stable codes. Passwordless backups do not carry the Vault keys needed to recover encrypted EasyDrag test data or checkpoints. Verify `TestBackupRestoreStaged*` and `node --check ui/cfg/backup.js`.
- Schema-rendered integration connection tests use the shared registry in
  `ui/js/config/integration_actions.js`; keep their saved-state/Vault gating,
  inline status region, and all-locale translation coverage intact.
- Use the translated service state for Manifest and Dograh. Keep account setup
  instructions next to the test and in the banner even when the process runs.
  Verify `TestSidecarProbeSetupFeedbackBrowser`.
- Manus status is unverified until a successful connection test. A probe result
  applies only to the same section render and accepted Config-state revision;
  invalidate pending probes when the user edits a Manus setting or reopens the
  section without retaining secret values in probe state. Translate access
  rejections from the upstream status or code, never the request ID. Verify
  `TestConfigManusUnverifiedStatusYieldsToLatestProbeBrowser` and
  `TestConfigManusStaleProbeIsDiscardedOnRerenderAndDraftChangeBrowser`.
- Name remote-device groups and actions, including removal confirmations, after
  the visible device name. Disambiguate duplicates with their localized list
  position. Keep opaque IDs private and preserve polling and focused edits.
  Verify `TestRemoteDeviceTranslations` and `TestRemoteDevicesBrowser`.
- Preserve lazy section loading and existing REST request shapes.
- Prefer semantic controls, visible focus, inline validation, and live status
  regions. Do not use native `alert()`, `confirm()`, or `prompt()`.
- Use `apply_patch` for edits and keep temporary browser artifacts under
  `disposable/` or ignored `reports/` paths.

- Shared browser libraries are built from `package-lock.json` by
  `scripts/build-browser-vendor.js`. Its read-only `--check` verifies all outputs;
  the manifest records versions and SHA-256 hashes. PDF.js and noVNC load as
  awaited ES modules before their Desktop app scripts. `mermaid.min.js` registers
  the math plugin itself, so chat, Desktop and Notes need no extra call;
  `mermaid-math.min.js` loads only for a diagram with `$$…$$`, which
  `TestBrowserVendorESModules` checks.

## Verification

- `TestDesktopECalcPinoutRealBrowser` opens the full catalog in a fresh browser for each consecutive batch of up to 128 pinouts. Retain every variant and view, the served ID checks and the empty catalog case.

- Desktop apps use the server-owned `/api/desktop/integrations/` entry points
  for shared APIs, including fetch, EventSource and WebSocket URLs. Preserve the
  integration's own gates. `desktop_policy` updates the live shell policy and
  emits `aurago:desktop-policy` without disposing open editors or Tresor drafts.
- Security Gates runs the existing Desktop JavaScript line-budget and semantic-name
  checks before the complete Go suite. Aura Drift's FX resource loading/fallback
  check is `node scripts/test-aura-drift-fx-resources.mjs`.

- Syntax for every rollout JavaScript change:
  `$files = git diff --name-only 0773dfa52e3d21f420f9009c480bdd817e761882 -- '*.js'; foreach ($file in $files) { node --check $file; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE } }`.
- Static contracts: `go test -count=1 ./ui/... -run 'Precision|Config|I18N'`.
- Operational stylesheet integration and cache release keys:
  `go test -count=1 ./ui/... -run 'TestPrecisionOperationalStylesAreIntegratedAndPageScoped|TestPrecisionChangedPageAssetsUseReleaseBuildVersion'`.
- Setup bootstrap fixtures load shared-core before setup main, retaining the real
  toast renderer. GitHub permission journeys use native pointer clicks and confirm
  the existing delete-permission dialog, first asserting that the grant stays off.
  Fritz!Box mouse-pager and theme-cursor fixtures declare
  hover-capable pointer hardware; touch layouts intentionally hide its arrows.
- Storymaker preview tours await the host frame acknowledgement before the late-message
  stability window; compiled UI state alone does not prove the frame was drawn.
- Infra menu browser journeys await the native dialog `close` event before
  opening another popover, so pending focus restoration cannot steal its keys.
- EasyDrag metadata journeys select active dialogs for native close clicks and
  await removal of closing overlays; a saved editor remains in the DOM during
  its 140 ms exit animation and must not become the next click target.
- Synth Studio library clicks await the sidebar's rendered viewport bounds, not
  visibility alone during its slide-in transition. Master-chain changes keep the
  `TestDesktopSynthStudioAudioBrowser` offline ceiling and neutral-width transfer
  measurements green; live playback and WAV export must share one output ceiling.
- Artifact upload fixtures consume the complete request body even when capture
  is disabled; an early response can abort a large browser upload.
- Maximized-window resize checks await converged rendered and inline bounds after viewport
  and taskbar updates, retaining the restore-geometry and logical-minimum assertions.
  Learnings dialogs likewise await responsive width before geometry checks.
- Durable reconnect browser checks allow one full five-second metadata poll
  after a streamed wake; the status wait must exceed that polling cadence.
- The full Docker Manager browser journey owns a three-minute page context;
  the shared 30-second startup context is too short for its combined lifecycle checks.
  The initial Stacks check waits for stack rows and host statuses loaded by independent requests.
  Hold the overwrite reply after accepting the write. Verify that pending writes block discard and
  window closure. Wait for a clean draft and an enabled Update action
  before starting the next operation. Save stays disabled until the next edit. Exercise a second
  confirmation in the same frame so the previous dialog's deferred close event reaches it.
  For file drops, wait for the named read error and both submission controls to recover
  before checking the previous pair. Reading the first file can take multiple frames.
- Browser contracts (Chrome or Edge):
  `$env:AURAGO_RUN_BROWSER_SMOKE='1'; $env:AURAGO_BROWSER_ARTIFACT_DIR='../disposable/browser-artifacts'; go test -count=1 ./ui/... -run 'Precision.*Browser|Config.*Browser'`.
- Use the same registry-derived theme contexts for EasyDrag's static colour checks and both browser lab runs. Include both light and dark schemes for Fruity and Minimal. Keep the two lab tests in their own CI job.
- Browser discovery honors `CHROME_BIN`, then PATH and standard Windows/macOS locations. An explicit override must be executable; it never silently falls back. With `AURAGO_RUN_BROWSER_SMOKE=1`, missing browsers and launch failures fail the test. The central launcher requires this opt-in before discovery or process creation, including the shared EasyDrag browser. Security Gates partitions the full UI package into populated-config, config-layout, General A–C, D–F, G–M and remaining, Code Studio A–F and remaining, EasyDrag lab, five Desktop name ranges (`A-D`, `E-G`, `H-R`, `S`, `T-Z`), dedicated Aura Drift quality/controls and other flows, Leafy/Minigolf/Pinball/Orbit/Voxel Territory shards. Every test (including special names) belongs to exactly one shard; each has a 30-minute test and 60-minute job budget with fail-fast disabled.
- The shared Rod browser helper disables its leakless wrapper on Windows because the wrapper can hang before publishing the child PID; it registers `launcher.Kill` for explicit process cleanup. Linux retains Rod's default leakless behavior.
- A test that waits for an animation frame or a dialog's `close` event uses that helper (`newSmokeBrowser`); it runs without the GPU, because on Windows the first page of a fresh Chrome with a GPU can stay without a frame for more than 1.5 s.
- Theme-sweep fixtures keep application WebSockets disconnected. Infra Topology geometry checks use stable node IDs across rerenders.
- Config refresh browser coverage uses the real lazy renderers with local API
  fixtures, every section at five widths in both themes/densities, plus draft,
  failure, search, disclosure and dialog interactions. Run an individual matrix
  section with `-run 'TestConfigRefreshRealSectionsBrowser/matrix/server$'`.
- Config browser tests settle styles with the bounded `waitForRenderedAnimations`, never an unfiltered `document.getAnimations()` wait: Chrome never settles `finished` for transitions a geometry probe starts inside a closed `<details>`. `TestConfigSpacingBrowser` pins `prefers-reduced-motion: no-preference`.
- Static spacing matrices finish finite running animations before geometry checks;
  bound each asynchronous layout evaluation rather than awaiting paused animation promises.
- Aura Drift browser journeys advance countdowns and driving through the existing
  fixed-step debug API, retaining real key input and rendered-pose checks. Center
  track cards inside their scrollport before native pointer clicks; software GL
  frame rate and the fixed menu footer must not determine test progression.
  Give each quality-matrix case its own browser and timeout rather than sharing
  a single expiring browser context across all five cases.
  Mode completion and reduced-motion result delays use that simulation clock;
  keep their state and timing assertions independent of software-GL throughput.
  The test browser draws on the CPU everywhere (`disable-gpu`) and needs up to 40 seconds for a full frame.
  So the shared fixture appends `testdata/aura-drift-software-gl.js`: the 3D canvas gets a quarter of its
  resolution and the page a slow frame clock. Tiers, passes, draw calls and triangles stay. Where a test
  needs a new picture, wait with `auraDriftFrames`, not with a fixed pause, and let `fastForward` draw only
  the pictures the test looks at.
- GitHub runners have no GPU. Browser tests of chat scenes start Chrome with `enable-unsafe-swiftshader`, otherwise the theme shows its
  still picture and the test waits in vain (`TestChatThemeBrowserTestsAllowSoftwareWebGL`). Rest the scene through its `debug()` while
  checking hover or layout. Before a push run a new scene test once with `use-angle=swiftshader`.
- Full UI: `go test -count=1 ./ui/...`.
- Generated bundles: `npm run build:ui -- --check`.
- UI delivery regressions: `npm run test:ui-regressions`.
- ThreeDee real-model WebGL combat, resource budgets and lifecycle:
  `$env:AURAGO_RUN_BROWSER_SMOKE='1'; go test -count=1 ./ui -run ThreeDeeCombatBrowserSmoke`.
- ThreeDee fight pacing and bundle: `npm run test:chat-threedee-director`,
  `node scripts/build-chat-threedee.js --check`.
- Sandstorm picker, painting, chat reactions, hours, tools menu, layout, context loss, disposal and failure modes:
  `$env:AURAGO_RUN_BROWSER_SMOKE='1'; go test -count=1 ./ui -run SandstormBrowserSmoke`.
  Steps are advanced through `AuraGoSandstorm.debug()`. `AURAGO_BROWSER_ARTIFACT_DIR` saves screenshots.
- Papyrus picker, painting, writing, chat reactions, hours, tools menu, radial menu contrast, layout, context loss, disposal and failure modes:
  `$env:AURAGO_RUN_BROWSER_SMOKE='1'; go test -count=1 ./ui -run PapyrusBrowserSmoke`.
  Steps are advanced through `AuraGoPapyrus.debug()`. `AURAGO_BROWSER_ARTIFACT_DIR` saves screenshots.
- Dark Sun picker, scene, chat reactions, hours, tools menu, layout, context loss, disposal and failure modes:
  `$env:AURAGO_RUN_BROWSER_SMOKE='1'; go test -count=1 ./ui -run DarkSunBrowserSmoke`.
  Steps are advanced through `AuraGoDarkSun.debug()`. `AURAGO_BROWSER_ARTIFACT_DIR` saves screenshots.
- Black Matrix picker, scene, chat reactions, hours, tools menu, radial menu contrast, layout, context loss, disposal and failure modes:
  `$env:AURAGO_RUN_BROWSER_SMOKE='1'; go test -count=1 ./ui -run BlackMatrixBrowserSmoke`.
  Steps are advanced through `AuraGoBlackMatrix.debug()`. `AURAGO_BROWSER_ARTIFACT_DIR` saves screenshots.
- Galaxy picker, real rendering, responsive controls, drawers, dialogs,
  disposal and failure modes:
  `$env:AURAGO_RUN_BROWSER_SMOKE='1'; go test -count=1 ./ui -run GalaxyBrowserSmoke`.
  Page layout is checked over the still picture, the scene itself at one size. Steps are advanced through
  `AuraGoGalaxy.debug()`. `AURAGO_BROWSER_ARTIFACT_DIR` saves screenshots.
- Lollipop picker, real rendering, chat reactions, layout, disposal and failure modes:
  `$env:AURAGO_RUN_BROWSER_SMOKE='1'; go test -count=1 ./ui -run LollipopBrowserSmoke`.
- Cyberwar picker, map rendering, chat reactions, time-zone framing, instruments, layout, disposal and
  failure modes: `$env:AURAGO_RUN_BROWSER_SMOKE='1'; go test -count=1 ./ui -run CyberwarBrowserSmoke`.
- Retro CRT picker, tube rendering, chat reactions, knobs, drive, music rotation, layout, disposal and failure modes:
  `$env:AURAGO_RUN_BROWSER_SMOKE='1'; go test -count=1 ./ui -run RetroCRTBrowserSmoke`.
- 8bit picker, world rendering, chat reactions, hours, status bar, layout, disposal and failure modes:
  `$env:AURAGO_RUN_BROWSER_SMOKE='1'; go test -count=1 ./ui -run EightBitBrowserSmoke`.
- Dashboard knowledge-graph visual (3D constellation, 2D fallback, view switch,
  reduced motion, theme change):
  `$env:AURAGO_RUN_BROWSER_SMOKE='1'; go test -count=1 ./ui -run TestDashboardKnowledgeGraphVisualBrowserSmoke`.
- Full repository: `go test -count=1 ./...`.
- Protected surfaces from the rollout base:
  `git diff --exit-code 0773dfa52e3d21f420f9009c480bdd817e761882 -- ui/index.html ui/desktop.html ui/js/shared ui/js/chat ui/js/desktop ui/fonts ui/shared-variables.css ui/shared-utilities.css ui/shared-components.css ui/shared-animations.css`.

## Decisions settings

- Show automatic Helper routing, RAG and turn-analysis profile states from
  passive status only. Explain local qualification below 900 ms and keep
  unqualified/slow states visibly on the Helper path. The cards have no switches
  or inference actions; translate their labels, feedback and counters into all
  sixteen Config locales. Verify `TestHelperDecisionsConfigBrowser`.

- LLM router settings expose `decisions_fallback`, passive service/model status
  and an explicit Decisions preview. Local preview never invokes either model
  classifier; preview uses saved settings and no production classification cache.
  Retain the legacy helper API flag, visible external transfer/cost information,
  separate Decisions statistics, and all sixteen router locales. Verify
  `TestLLMRouterConfigBrowser` in both themes at narrow and wide sizes.

- External mode selects a saved OpenRouter connection and a separate decision
  model; catalog loading is explicit and the paid test uses fixed example data.
  Keep transfer/cost information visible. Never expose local lifecycle or CPU
  controls as external provider actions. Dedicated Decisions provider profiles
  are excluded from ordinary provider selectors; preserve invalid saved choices
  visibly until corrected. Cancel stale catalog/test responses on mode, provider
  or section changes. Keep setup errors and the last successful request visible.
- `cfg/decisions.js` uses the shared saved/draft state for activation, deployment,
  and explicit CPU/mixed-offload permission. Its status polling is passive,
  bounded, cancelled on disposal, and cannot repaint another section. Start
  and test require saved settings; stop remains available for containment,
  including while a test is pending. A superseded test response must not replace the stop result.
  Local setup uses the single setup action for runtime/model download and start;
  advanced controls retain the independent check and start. Show setup guidance
  only after a failed setup or prerequisite check. The explicit check
  never runs on page load, uses saved settings, and stale replies cannot unlock
  start after a deployment/backend change. Keep missing-package guidance,
  installed-versus-ready status and a single visible outcome clear; technical
  codes belong in diagnostic details. Verify `TestDecisionsOneClickSetupBrowser`
  and `TestDecisionsLifecycleFeedbackBrowser` at narrow and wide sizes.
  Keep `config.decisions.*` in all sixteen locales aligned and verify
  `TestDecisionsConfigBrowser` and `TestDecisionsLocaleKeys`. The backend and
  hardware acceptance contract lives in `../internal/decisions/AGENTS.md`.

## Passkey and FIDO2 login

- `cfg/auth_webauthn.js` owns protected settings and named credential management;
  its own save must preserve unrelated `AuraConfigState` drafts. Use
  `data-search-path` for Config search, never ordinary `data-path` persistence.
  Enrollment requires saved RP/origin settings. Keep step-up, inline outcomes,
  cancellation and disposal guards; never start biometric prompts on status reads.
  Without enabled login protection and an authenticated owner, show the translated
  prerequisite instead of requesting protected credential metadata. Watch the stable
  `#content` ancestor so removing a nested section aborts requests and prompts.
  Use `config.auth.current_*_placeholder` for the step-up labels and verify both
  fields with the Config page translations, including the optional TOTP field.
- Full login and embedded recovery share `internal/server/auth_webauthn_client.js`.
  Require secure context/API capability while preserving external security-key
  support. In second-factor mode without TOTP, unsupported clients must never
  reveal a password-only alternative. Native JSON conversion has a tested legacy
  ArrayBuffer adapter. Do not automatically retry writes or finished assertions;
  distinguish an uncertain network outcome from cancelled authenticator selection.
  Use `AuraAuth.nativeFetch` when available: wrong step-up credentials and expired
  ceremonies stay inline without discarding drafts; genuine session failures still
  reach the shared auth response handler. Keep the browser fixture nested under
  `.cfg-section` and load `shared-core.js` to exercise both integrations.
- Translate `webauthn.*` in all 16 `lang/common/` files and regenerate the small
  recovery subset with `node scripts/build-webauthn-locales.mjs`. Verify its
  `--check`, `node scripts/webauthn-client.test.mjs`, server `TestWebAuthn*` and
  the UI bundle check. Device/proxy acceptance remains separate from virtual
  authenticator browser tests. See `../documentation/webauthn.md`.

## FindIt desktop app

- FindIt is an optional built-in desktop workbench registered through the desktop app loader. Its feature modules and stylesheet are lazy-loaded from `js/desktop/apps/findit*.js` and `css/desktop-app-findit.css`; visible text belongs to `lang/findit/` in all sixteen locales.
- Preserve server pagination, validated item/location QR deep links, explicit stock and reservation actions, and per-window request disposal. The electronic package field describes the physical IC body (for example DIP-16), never a shipping carton. Runtime and persistence contracts live in `../internal/findit/AGENTS.md`.
- Verify `go test ./ui -run TestDesktopFindIt -count=1`; the real-handler flow is `AURAGO_RUN_BROWSER_SMOKE=1 go test ./internal/server -run TestDesktopFindItBrowser -count=1`.

## Backup & Restore page

- `cfg/backup.js` sends `include_desktop` (switch on by default) and reads `/api/backup/estimate` (the size line stays hidden when it fails or is missing), the `X-AuraGo-Backup-Report`/`-Skipped` headers with `/api/backup/report`, and the `desktop` object of the import and restore-status answers. A backup or restore with missing files is a warning with reasons and at most five names each; deliberate omissions (`omitted`) are one quiet line. Unknown reason codes use `config.backup.left_out_other`. Server values enter through `textContent` only, never as `t()` parameters. Verify `TestBackupRestoreStaged*` and, with browser opt-in, `TestBackupDesktopBrowser`.

## Browser Linux (unkernel) agent access

- Patch 0005 (`scripts/unkernel/patches/0005-aurago-agent.patch`) adds the bridge client, the *AuraGo agent* window and the applet with the *Agent may control* switch to the vendored page. The page's own sources stay in `scripts/unkernel/`; never edit `ui/unkernel/` by hand. Ownership and the bridge contract: `ui/js/desktop/apps/unkernel/AGENTS.md` and `internal/unkernel/AGENTS.md`.
- Translations of the window, applet and notes are the locale area `ui/lang/unkernel/` (16 locales, `unkernel.<key>`, served as the i18n section `unkernel`). Translate every key into all 16 locales.
- The Config UI has a toggle for `unkernel.agent_access`; `ui/config_unkernel_test.go` covers the unkernel Config strings.
- The guest bridge accepts requests only while active. File writes use a staged replacement. Reads choose Base64 when UTF-8 text would exceed the JSON reply limit. Verify `TestDesktopUnkernelAgentBridgeBrowser` and `TestDesktopUnkernelTabHandoffBrowser` with `AURAGO_RUN_BROWSER_SMOKE=1`.

### Fritz Deluxe

- Open the router window with `fritz-tv.js` and `fritz-deluxe.js`. Load the decoder, media helpers, catalog and playback policy through `loadFritzTVAssets` on entering TV. Keep the independent TeeVee launch path intact.
- Keep the `fritz-deluxe` registration, custom icon, lazy assets, shell disposal and TeeVee receiver aligned with `js/desktop/apps/fritz-deluxe/AGENTS.md`. Use the Desktop language bundles. Regenerate the main bundle after changing shell modules.
- With `AURAGO_RUN_BROWSER_SMOKE=1` run `go test ./ui -run 'Desktop(Fritz|TeeVee|SIPPhone)' -count=1`. The Fritz Deluxe fixtures require no router or public broadcast. The shell test uses the local transport stream and the real lazy loader.

### Dashboard integration labels

- Each Dashboard integration flag needs a label in the system section and translations for all 16 locales. Verify TestDashboardIntegrationLabels.

## Child DOX Index

- `js/desktop/apps/voxel-territory/AGENTS.md` — FPS simulation, presentation, multiplayer client and verification.
- `3d/voxel-territory/AGENTS.md` — Shipped figure kit, print atlases, local audio and credits.

<!-- pinball:start -->
- `js/desktop/apps/pinball/AGENTS.md` — Pinball simulation, rules, controls, browser storage and window lifecycle.
- `3d/pinball/AGENTS.md` — Versioned pinball payloads (table artwork, CC0 audio) and their manifest-v2 provenance.
<!-- pinball:end -->

- `../assets/desktop-pets/AGENTS.md` — Desktop 3D pet authoring, pinned animation sources, runtime model budgets and interaction verification.

- `js/storymaker/AGENTS.md` and `../assets/storymaker/AGENTS.md` — Shared PixiJS/GSAP/Three.js player, catalog v2 pet derivatives/ImageGen environments and props, bounded model/texture transport and deterministic production. Delivered payloads live in `img/storymaker/` and `js/vendor/storymaker/`.

- `js/homedash/AGENTS.md` — HomeDash engine (pure core, primitives, widget host, hero widgets), its stylesheet bundle and the test-only control lab.

- `../documentation/homedash-visual-system.md` — HomeDash style families, frozen token table, lab sheets and review rules (style-lab pointer for `js/homedash`).

- `fonts/qr/AGENTS.md` — Fixed local QR caption/fallback fonts, source revisions,
  integrity manifests and OFL notices; runtime schema/rendering belongs to
  `../internal/qrcode/AGENTS.md`.

- `3d/screensaver/AGENTS.md` — Compact Tiefsee screensaver creature GLBs and their shader-facing UV contract.
- `3d/aura-drift/pets/AGENTS.md` — Curated mascot motions, shared pet models, track clearance and rendering budgets.
- `3d/aura-drift/landmarks-v1/AGENTS.md` — Aura Drift landmark and giant spider GLB pack (not MIT), its manifest and runtime owners.
- `3d/chess/AGENTS.md` — Versioned AuraGo chess piece GLBs and their manifest contract for the Desktop 3D board.
- `3d/system-world/AGENTS.md` — Compact versioned Blender GLBs and asset integrity/LOD contracts.

- `img/personas/animated/AGENTS.md` - Reviewed Rive persona payloads, catalog
  mapping and the paired local runtime under `js/vendor/rive/`; authoring lives
  in the separate sibling `personas` project.
- `js/desktop/apps/AGENTS.md` - Rules that the built-in Virtual Desktop apps share, and the index of the app guides. Each app has its
  own guide at `js/desktop/apps/<app id>/AGENTS.md`; read only the guides of the apps you change.
- `js/desktop/core/AGENTS.md` - Desktop shell runtimes: windows, taskbar, spaces, widgets, interface sounds.
- `js/desktop/file-manager/AGENTS.md` - File Manager: views, transfers, trash and restore.
- `js/desktop/apps/runenpfad/AGENTS.md` — 2D platformer runtime, asset pack manifest contracts, local save and locale contract.
- `js/desktop/apps/startrader/AGENTS.md` — Space trading game modules, load-order contract, DOM-free core rules, text keys and the desktop locale bundles.
- `../assets/startrader/AGENTS.md` — Ship and station model pipeline, the generated pack and picture files, and the text fragment sources.
- `js/desktop/screensavers/AGENTS.md` - Screensaver overlay host, scene
  lifecycle, idle/wake rules and verification.
