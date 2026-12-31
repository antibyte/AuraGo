# Mailer

## Purpose

Read and manage connected email accounts, drafts and outgoing mail.

## Ownership

- Files in `ui/js/desktop/apps/`: `mailer*.js`. Styles in `ui/css/`: `desktop-app-mailer*.css`.
- Related guides: `internal/mailer/AGENTS.md`, `internal/agentmail/AGENTS.md`.
- `mailer*.js` - Mailer: mail client with rail, message list, reader and
  composer. `mailer.js` is the shell and the only entry point
  (`window.MailerApp = { render, dispose }`); every other file attaches one
  `window.Mailer*` object and loads before it. The rules below ("Mailer
  ownership") say which file owns what. Styles live in
  `css/desktop-app-mailer*.css` and resolve `--mail-*` from the `--vd-theme-*`
  bridge; the reader is an overlay pane below 719 px and the layout stays
  container driven. Sticker drafts keep their `cid:` contract.

## Local Contracts

- Mailer loads `mailer-stickers.js` before its composer and reuses the shared picker
  and all sixteen `stickers.*` locales. The existing draft upload/save path stores
  each selected WebP privately with an inline Content-ID. Markdown and outgoing HTML
  reference `cid:`, never an AuraGo asset URL. Only the editor resolves catalog
  thumbnails locally. Display stickers at 192px and preserve the original bytes, including older PNG drafts.
  Map the insertion bookmark through edits while loading, retain failed uploads for
  explicit retry, and let send/close await the upload queue. Disposal aborts fetches
  and uploads; late responses cannot touch another composer. Foreign HTML requires
  the existing explicit conversion; read-only and queued drafts disable insertion.
  Verify `scripts/test-mailer-stickers.mjs`, `scripts/test-mailer-browser.mjs`, and
  `TestStickerDraftAndMIMERoundTrip` / `TestAgentMailStickerWireFormat`.
- Mailer ownership (binding): `mailer.js` is only the shell (render, dispose,
  state, `handleEvent`, `window.MailerApp = { render, open, dispose }`).
  `mailer-api.js` is HTTP only. `mailer-actions.js` owns every user action
  (`TABLE`, `run`, `direct`, `pick`, `menu`). `mailer-queue.js` owns the undo
  window and delayed commits. `mailer-views.js` (`MailerViews`) owns escaping
  (`esc`), texts (`t`/`tn`), `folderName`, dates, avatars and row helpers.
  `mailer-content.js` owns mail HTML (surface, quote folding, one-time codes).
  `mailer-frame.js` owns the mail frame. `mailer-feedback.js` owns toasts and
  rings; `mailer-popover.js` the date presets and context menus;
  `mailer-workflow.js` the keys, prefs and painters; `mailer-gestures.js` drag
  and swipe. List, rail, outbox and home are `mailer-list*.js`, `mailer-rail.js`,
  `mailer-home.js`; the command field is `mailer-palette.js`; reader parts
  `mailer-reader*.js`; composer `mailer-compose*.js` (view, draft, assist,
  scene, lines, inline); settings `mailer-settings*.js`. Do not put a
  responsibility into a second file. List new modules in order in the Mailer bundle
  in `scripts/build-ui-bundles.js`. The loader keeps vendors and shared
  sticker scripts ahead of it. Keep each source module below 900 lines.
- Mailbox navigation reuses a mailbox window and leaves composers alone.
  Guard late responses against view changes. Bind remote image consent and
  print to one message and keep failed inline attachments accessible.
- Wait for active transfers and the final saved revision before enqueue.
  Disposal prevents a pending send. Retrying a failed save must never repeat
  a successful upload. Logout tracks user edits separately from transfer progress.
- Mailer connection tests disable their account-test buttons while pending,
  including settings repaints. Translate the server's 429/mail_test_busy into a
  wait/retry notice in all sixteen Mailer locales. Completion preserves current
  readonly/capability gates and ignores disposed windows. Verify
  TestDesktopMailerConnectionProbeFeedback and TestDesktopMailerLocaleCoverage.
- Mailer layout stays container driven: `container-name: mailer` with the
  1099 px and 719 px app-width breakpoints and `container-name: mailer-compose`
  for the composer. Viewport media queries are forbidden. The reader is an
  overlay pane below 719 px, and the list panel stays the flex child.
- Colours only through the `--mail-*` tokens in `desktop-app-mailer.css`
  (they resolve from the Desktop theme). The fill pair is `--mail-fill`
  (background) and `--mail-on-fill` (text on it). Do not write
  `var(--vd-mat-primary)`, `var(--vd-accent)`, hex or rgb values in the Mailer
  CSS, and do not bring back the legacy chat tokens. Tints come from
  `--mail-accent` with `color-mix()`. Mail HTML keeps its paper surface.
- Texts only through `MailerViews.t` (one) and `MailerViews.tn` (counts) with a
  `mailer.` key. Each key needs a real translation in all sixteen
  `ui/lang/mailer/*.json` files (cs, da, de, el, en, es, fr, hi, it, ja, nl,
  no, pl, pt, sv, zh) with matching placeholders. Folder names go through
  `MailerViews.folderName`, never a raw server name. Verify
  `TestDesktopMailerLocaleCoverage` and `TestDesktopEmailLocaleCoverage`.
- Every user action goes through `mailer-actions.js` (add a row to `TABLE`).
  Archive, trash, junk, move, restore and snooze go through `MailerQueue` and
  get the undo window (`WINDOW_MS`, 6 s). Delete (permanent) and unsnooze are
  dispatched at once and have no undo; the UI text must not promise one. Do not
  call `inst.api.action` or the draft API from a view or a handler.
- Row buttons: one shared set (`vd-mailer-row-actions`) moves between rows. Do
  not give rows their own sets. The 3D picture flip (`.vd-mailer-flip`) turns
  only while a picture animates (`is-turning`, 240 ms). A permanent 3D
  transform on idle rows measured 75% late frames while scrolling before the
  change and 0% after it. Keep idle rows flat.
- Composer saves: one save at a time. Saves go through the exclusive queue in
  `mailer-compose-draft.js`; autosave runs one request at a time (`autosaving`),
  and a `once` save runs one round. Views never call the draft API directly and
  no second save path is added.
- Mail HTML is rendered only by `mailer-content.js` (`safeMailHTML`)
  into the sandboxed frame of `mailer-frame.js`. The sandbox is
  `allow-same-origin allow-popups allow-popups-to-escape-sandbox`; never add
  `allow-scripts`. Every mail-supplied value (subject, sender, preview, label,
  file name, error text) goes through `esc` before it reaches `innerHTML`.
  Nothing from a mail reaches `innerHTML` unescaped.
- A reload keeps the painted panes. The list skeleton appears only for a new
  scope (view, folder, account, remote mode) or an empty pane. A background
  refresh with unchanged data must rewrite nothing that the user can see
  (the open mail frame, the scroll position and focus stay). Verify with
  `scripts/test-mailer-browser.mjs`.
- The reader hands the whole pane to the message body. `.vd-mailer-reader` is a
  flex column, the message stack and the message grow into the free height, and
  the mail frame is an absolutely positioned iframe inside a relative wrap, so
  the body fills the column instead of floating in a fixed 210px strip. The
  reader itself only scrolls when the subject header, the sender rows and the
  footer need more room than the pane; a long mail scrolls inside its frame.
  The automation report (`.vd-mailer-rule-runs`) is capped and scrolls inside
  its own box, so it can never squeeze the mail body out of the reader.
- Mailer surfaces use the shared desktop app conventions: focus-visible rings,
  styled thin scrollbars, 140 ms hover feedback, `prefers-reduced-motion`
  fallbacks, sender avatars with a stable tone per name, and an unread marker on
  the avatar instead of an extra grid child.
- Mailer local filters and date order travel with every cursor page. Convert
  calendar days at browser-local midnight and the following midnight. Never
  forward local filters to providers or persist search text in preferences.
  A changed query, order or mailbox clears the selection and reader. Shift-click
  ranges use loaded rows only. Batch writes require the capability on every
  selected account. Keep failed visible rows selected without automatic retries.
- Reply and forward controls below a message use that message's recipients,
  references, body and attachments. Header actions target the newest message.
  Organizational actions affect whole conversations. Composer file pastes
  use the private upload queue. Validate a pasted address list as a whole
  and render it once. Manual save (including Ctrl/Cmd+S) and send accept
  valid pending addresses. Autosave leaves in-progress input alone. See
  `scripts/test-mailer-browser.mjs`.
- Mailer keyboard (binding): the keys are `MAIL_KEYS`, `REPLY_KEYS`, `OWN_KEYS`
  and `shortcutKey` in `mailer-workflow.js`; the help rows come from
  `shortcutsMarkup`. A new key goes into those places and the help, nowhere
  else. Keys stay inert in inputs, selects, contenteditable, buttons (Enter and
  Space), settings, the composer, with Alt, and with Ctrl/Cmd except the
  listed combinations (Ctrl/Cmd+K, F, S, Enter, Z). `shortcutEscape` closes the
  top layer first (shortcut help, settings, rail drawer, selection, then the
  reader). Every key reuses the action table and its capability and read-only
  gates. Help is a `role="dialog"` that restores focus when it closes.
- Density is a browser preference (`PREFS_KEY` in `mailer-workflow.js`,
  stored in localStorage, not on the server), mirrored to the root's
  `data-density`. `syncDensity` owns that attribute and the toggle state.
  Compact hides the preview and folds the attachment and label details; it never
  hides unread state, sender, subject, date or star.
- Snooze and send-later share one picker, `MailerPopover` (`mode: 'snooze'`
  with the title "Show again", `mode: 'send'` with "Send later"). The four
  presets (this evening, tomorrow morning, this weekend, next week) are
  computed when clicked; the rules for the weekend and evening replacements are
  in `presets()`. A past custom time keeps the picker open and shows
  `mailer.snooze_future_required` inline. Guard double submits.
- Busy state: the refresh icon spins while a load runs; reduced motion disables
  the spin and press transform, and `@media (hover: none)` only resets stuck
  touch hover surfaces (no viewport-width queries). New visible strings follow
  the texts rule above.
- A thread row shows one person. `threadIdentity` picks the sender of the
  latest message and, in a sent folder, its recipient. The `participants` list
  of a thread mixes recipients and the sender, so it must never reach
  `initials` or the avatar: the letters of one address only. The reader header
  shows the roster as `mailer.participants_count` chip.
- Reader actions are grouped, never one flat pile: response actions (`reply`,
  `reply_all`, `forward`) keep their label; utility and file actions (`print`,
  `eml`, `archive`, `trash`, `delete`) are icon buttons with `title` and
  `aria-label`, each with its `vd-mailer-icon`. Keep one builder in
  `mailer-reader.js`. The back button belongs to the overlay reader below 719 px
  and stays hidden in the three-pane layout.

## Work Guidance

## Verification

- Tests after a Mailer change: the node checks `ui/testdata/mailer-queue.cjs`,
  `mailer-views.cjs`, `mailer-actions.cjs` (read each file's header for how to
  start it); the Go contracts in `ui/desktop_mailer_test.go`
  (`TestDesktopMailerModules`, `TestDesktopMailerResponsiveAndReaderContracts`,
  `TestDesktopMailerFeatureContracts`, `TestDesktopMailerLocaleCoverage`,
  `TestDesktopMailerConnectionProbeFeedback`) and `ui/desktop_email_test.go`
  (`TestDesktopEmailLocaleCoverage`); the browser behaviour in
  `scripts/test-mailer-browser.mjs` and `scripts/test-mailer-integrity.mjs`
  (plus `scripts/test-mailer-lines.mjs` and
  `scripts/test-mailer-stickers.mjs` for the composer lines and stickers). Keep
  `documentation/mailer.md` and the two handbook chapters in step with changes.

## Child DOX Index

None.
