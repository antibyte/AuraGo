# Quick Connect

## Purpose

Connect to SSH, VNC, RDP and serial targets with a terminal, a file view or a remote desktop viewer.

## Ownership

- Files in `ui/js/desktop/apps/`: `quickconnect-*.js`. Styles in `ui/css/`: `desktop-app-quick-connect.css`, `desktop-app-quick-connect-session.css`.
- Related guides: `internal/serialutil/AGENTS.md`, `internal/remote/AGENTS.md`.
- `quickconnect-launchpad-chat.js` - Quick Connect (`renderQuickConnect`
  device list and session chrome), store/launchpad and generated-app
  host. Bundled in the main shell. The synthetic AuraGo host card uses `desktop.qc_aurago_host` and
  `desktop.qc_aurago_host_description`; device-list empty-state load
  failures use `desktop.load_failed`.

## Local Contracts

- Quick Connect SFTP navigation uses one `createSFTPNavigator` per open panel
  (`quickconnect-sftp-navigator.js`, bundled before `menus-and-routing.js`). A newer listing aborts the
  older request, the shown path changes only after a successful listing, rows carry their absolute
  `data-path` for every action, and closing the panel or window disposes the navigator. Verify with
  `npm run test:ui-regressions`.
- The Files tab is `quickconnect-files-panel.js`, uploads are `quickconnect-upload-queue.js`; the launchpad only creates them and calls `open`/`close`/`dispose`. SFTP copy and move pick their destination with the central save dialog over an absolute SFTP source of the panel's root (`chooseDestination`, `remember: false`) and send the dialog's `overwrite`, so it asks only once. Keep `nav.dialogController` aborted on dispose, as `quickconnect-sftp-navigator.js` does.
- The upload queue belongs to the window: closing the panel or switching the session never aborts it. Its dialogs pass `keepOnSessionSwitch`. It sets `win.beforeClose` and, because logout refuses a close guard without one, also registers a session action; keep the two together. A listing on screen stays when opening another folder fails; only access-wide errors replace it.
- `quickconnect-serial.js` owns the serial session controller: profiles, bounded
  in-memory RX/TX capture, ANSI/hex display and the browser/host connection
  lifecycle. `quickconnect-serial-model.js` (profile schema, hex codec, error
  keys), `-views.js` (markup) and `-transport.js` (control signals, teardown)
  precede it in `desktopMainParts`, all before the Quick Connect shell. Serial
  tests load the parts in that order through `readQuickConnectSerialSources`.
  Profiles use the versioned `quick_connect.serial_profiles` setting;
  payload bytes never reach logs, persistence or an LLM. See
  `documentation/quick-connect-serial.md` and `internal/desktop/AGENTS.md`.
- Quick Connect has one active connection per window. Serial, SSH and VNC switches
  invalidate old callbacks before cleanup; the Files tab serves SSH and RDP devices. Cancel
  pending device choices and close late opens after policy/auth/window disposal.
  Browser serial requires a trusted user gesture and always uses the browser's
  picker. No automatic reconnect. Embedded apps deny `serial` in their frame policy.
- Quick Connect requests `devices?quick_connect=1` and lists only explicit
  `ssh`/`vnc`/`rdp` entries with the server's `quick_connect: true` eligibility flag;
  device types and stored protocol flags alone never prove remote access.
  Unconfigured legacy discovery rows need a protocol greeting; configured offline
  connections remain listed. An explicit `device_id` launch may retain an
  ineligible target with connection disabled, including its direct-click path.
  Keep the synthetic AuraGo host and serial
  profiles. Verify `TestDesktopQuickConnectOnlyListsRemoteDevicesBrowser` in both themes.
- Keep serial writes ordered, capture and render queues bounded, initial DTR/RTS
  off, and clear Break after 250 ms including cleanup races. Device traffic never
  counts as user activity. Verify `TestQuickConnectSerialTranslations`, serial
  browser tests, existing Quick Connect/SFTP checks and both themes at narrow and
  wide window sizes. USB adapter acceptance is a separate hardware check.
- A missing serial grant never reads like a missing adapter. The host port list
  replaces its entries with `desktop.qc_serial_grant_disabled` naming the
  `virtual_desktop.serial_host_enabled` or
  `virtual_desktop.serial_browser_enabled` switch; the profile diagnostic and
  the editor status carry the same text, and a read-only desktop keeps its own
  message. `grantStatus(source)` owns that distinction, `portOptionsMarkup`
  takes the resulting text as its last argument and the policy event repaints
  the list and the port control without discarding an unsaved profile draft.
  Keep all sixteen `desktop.qc_serial_grant_disabled` translations aligned.
- `quickconnect-console.js` (bundled before `quickconnect-sftp-navigator.js`)
  holds the console helpers: `statusBarMarkup`/`createStatusBar` (state, protocol,
  target, session timer, terminal size), `bootMarkup`, the phosphor switch
  (`wirePhosphor`, `readPhosphor`, `writePhosphor`), `quickConnectTerminalTheme`,
  `openDialog` (role, labelled title, focus in, Tab trap, Escape) and list keys
  (`wireKeyboard`, `wireTabs`). `renderQuickConnect` in
  `quickconnect-launchpad-chat.js` owns the session state and calls them. The
  module holds no session state; its module-level values are the phosphor choice
  (kept for re-renders when localStorage is blocked) and a dialog id counter. The
  launchpad file is on the line-budget list (`ui/desktop_js_line_budget_test.go`),
  so pure helpers belong in the console module.
- Quick Connect module roles (all bundled inside the Desktop shell IIFE):
  - `quickconnect-console.js` also owns the device list visibility (`createListView`),
    the end screen (`endScreen`), notices (`createNotifier`, role `status`, closed by a
    click) and the field errors of the server dialog (`aria-invalid`, focus on the
    first invalid field). The stylesheet alone decides the stacked layout through
    `--qc-layout` on `.vd-quick-connect`; the scripts read that value and never a width.
    The number 600 lives only in the stylesheet. In the stacked layout the covered
    session is `inert` and keeps its size.
  - `quickconnect-login.js` (`QuickConnectLogin`, after the console) owns the sign-in
    dialog (`prompt`), turns an `auth_prompt` message into it (`answerServer`) and maps
    SSH error and end codes to text (`errorText`). `QuickConnectRDP.promptPassword` is a
    thin call of `prompt`. Server texts (name, instruction, prompt labels) go through
    `cleanTerminalText` and are set as text in their own elements under a label that
    names the remote side; AuraGo's own sentence is a separate element. Answers live
    only in the inputs and the returned array.
  - `quickconnect-rdp.js` hands user, domain and password to IronRDP only through
    `backend.credentialsCallback`. Since 0.9.0 the client ignores `withUsername`,
    `withPassword` and `withServerDomain` and refuses every NLA connection without the
    callback. After changes to sign-in or IronRDP, run `TestDesktopQuickConnectRDPSignInBrowser`
    for domain and local accounts and `TestDesktopQuickConnectRDPPasswordRetryBrowser`
    for rejected attempts and reconnect through the Desktop shell.
  - **Use a different password** defaults to a single attempt. Only offer the
    update checkbox for a linked login whose password the ticket released.
    After explicit opt-in, wait for IronRDP's `connected` event, recheck the device
    and login revision and use the credential PUT through Desktop integrations.
    The change affects every device sharing that login. A save error leaves the
    session running. Verify `TestDesktopQuickConnectRDPPasswordUpdateBrowser`
    and server `TestRDPTicketAfterQuickConnectPasswordUpdate`.
  - `quickconnect-terminal.js` (`QuickConnectTerminal.attach`) owns the context menu,
    the find bar, the keys, the clipboard and the text size of the SSH and serial
    terminals. Ctrl+C interrupts unless text is selected; F5 and Ctrl+N are never
    taken, they belong to the remote program. `dispose` removes every listener and
    element; the owner disposes xterm.
  - The serial modules (`quickconnect-serial*.js`) never name the other Quick Connect
    modules. They take optional hooks from the launchpad: `isViewShown()` and
    `onTerminal(term, mount)`, which returns the dispose function of the terminal
    module.
  - Server text (device, SSH and RDP messages) is shown as text only, never as markup,
    and the server's detail stays a separate dim line (`desktop.qc_error_detail`).
- Quick Connect session status has one writer: `setSessionStatus({ state,
  protocol, deviceId, target, name })` in `renderQuickConnect`. Never write the
  status bar, `.vd-qc-session-name` or a row's `.active`/`data-conn` anywhere else.
  States are `idle`, `connecting`, `connected`, `disconnected`, `error`. SSH
  (`connectSSH`) sets `connecting` at start, `connected` on the first binary frame,
  `error` on a JSON `error` message or `ws.onerror`, and `disconnected` in
  `ws.onclose` unless the state is already `error`. VNC mirrors the four states
  of `setVNCStatus` while it is the connected protocol. Serial reports through the
  optional `onStatus(kind, message, info)` of `QuickConnectSerial.create`: `ready`
  maps to `idle`, the other kinds pass through, the protocol label is
  `desktop.qc_serial_filter` and the target is the profile name. `idle` comes from
  `closeRemoteSession`. The timer runs only in `connected`; window cleanup
  disposes it.
- `renderDeviceList` emits `.active` and `data-conn` on every `.vd-qc-device` from
  the session state, so the highlight survives search, filter and reload. The
  session's row is `.active` while the state is not `idle`, with `data-conn` set to
  the state (`disconnected` shows as `idle`). All other rows are `data-conn="idle"`.
- Quick Connect keyboard model: `wireKeyboard` on the app root maps `/` to the
  search field unless focus is in an input, textarea, select or contenteditable
  (xterm's helper textarea counts). A hidden device list is shown first (`revealList`). In the search field ArrowDown focuses the first
  visible row (first serial profile under the serial filter), Enter connects the
  first device row and Escape clears a non-empty query. Rows move with arrows, Home
  and End; ArrowUp on the first row returns to the search field. Tabs move with
  ArrowLeft and ArrowRight. Every Quick Connect dialog opens through
  `QuickConnectConsole.openDialog`, which keeps focus in the dialog and returns
  it to the opener on the `release()` it returns. Call `release()` before
  removing the overlay. In the server dialog, Enter in a single-line input (not the
  file input, a checkbox or the textarea) clicks save, and auto-repeat
  (`event.repeat`) is ignored. The save button is disabled while the request runs
  and enabled again only after an error. `/` does nothing while a dialog is open:
  the root key handler returns for targets inside `.vd-qc-modal-overlay`.
- The serial modules (`quickconnect-serial*.js`) must keep working without
  `quickconnect-console.js`: they must not reference `QuickConnectConsole`. The
  serial browser fixtures load only those files. `onStatus` and `terminalTheme` are
  optional options; without `terminalTheme` the serial terminal keeps its own
  default theme. `refreshTheme()` re-reads the theme from that option.
- Text that Quick Connect itself writes into the SSH xterm from device data or
  server messages passes through `QuickConnectConsole.cleanTerminalText`: the
  connecting line, the JSON `error` and `disconnected` messages, and the host-key
  prompt fields (`host`, `key_type`, `fingerprint`). It strips C0 and C1 control
  characters (0x00-0x1F, 0x7F, 0x80-0x9F), so tabs and newlines go too and server
  text cannot carry escape sequences. The binary WebSocket stream is written
  unfiltered. Pass any new device or server text through the same helper before
  `term.write`.

### App theme bridge

- Phosphor switch: `[data-qc-phosphor-toggle]` cycles auto, green, amber, ice and
  sets `data-qc-phosphor` on `.vd-quick-connect`. The choice is stored in
  localStorage under `aurago.quickConnect.phosphor`; invalid values read as
  `auto`. A change calls `refreshTerminalThemes`, which updates the open SSH
  terminal and `serialTerminal.refreshTheme()`.
- xterm colours come from the `--qc-term-bg`, `--qc-term-fg`, `--qc-term-cursor` and
  `--qc-term-selection` custom properties through `quickConnectTerminalTheme(root)`.
  It resolves them to concrete colours with a probe element and a 1x1 canvas, so
  `oklch()` and `color-mix()` values work, and it falls back to the built-in colours
  on failure. Change terminal colours in the stylesheet, not in JS. The ANSI palette
  is `ANSI_PALETTE` in `quickconnect-console.js`.
- Quick Connect stylesheet scoping: every rule in
  `ui/css/desktop-app-quick-connect.css` is scoped under `.vd-quick-connect`, or
  under `.vd-qc-window .vd-quick-connect` where it overrides a shared class; the
  container rule `.vd-qc-window` is the only exception. Agent Chat (`ui/js/desktop/apps/agent-chat.js`) reuses
  `vd-qc-modal-overlay`, `vd-qc-confirm*` and `vd-qc-btn*` with its own rules in
  `ui/css/desktop-app-chat.css`. For the same reason the shell's bridge entries and
  icon rules for those classes in `ui/css/desktop-app-common.css`,
  `ui/css/desktop-icons.css` and `ui/css/desktop-windows.css` stay; inside the app,
  the deck overrides them with the `.vd-qc-window .vd-quick-connect` prefix. Do
  not make a rule for these classes unscoped.
- Skin guards: desktop skins carry element rules that reach into app content (`kbd`
  colour, `:focus-visible` outlines, scrollbars, `::selection`, input font size and
  icon rendering). The block headed "Skin guards: desktop skins must not reach into
  the deck" at the end of `ui/css/desktop-app-quick-connect.css` sets these itself
  with doubled classes (`.vd-qc-window.vd-qc-window .vd-quick-connect.vd-quick-connect`)
  for higher specificity. `!important` is used only where a skin uses it. A new
  element type inside the deck needs the same check: grep the skin files
  (`ui/css/desktop-theme-*.css`) for its tag or class and add a guard to that block
  when a skin styles it.
- Quick Connect is a theme-independent console deck. Its whole interior is painted
  from the `--qc-*` tokens of `ui/css/desktop-app-quick-connect.css`, which must not
  read `--vd-mat-*` and is listed in `desktopAppMaterialsExempt`
  (`ui/desktop_app_materials_test.go`). The only theme input is `--vd-accent`, which
  becomes the HUD colour (`--qc-ph`); the phosphor switch can replace it with fixed
  Green, Amber or Ice. Connected, connecting, error and idle colours are fixed
  (`--qc-ok`, `--qc-warn`, `--qc-err`, `--qc-text-dim`) and never follow the accent.

### Texts and formats

- Quick Connect SFTP status uses `desktop.qc_sftp_items`. SFTP sizes
  use `desktop.bytes`, `desktop.kib`, `desktop.mib`, `desktop.gib`,
  and `desktop.tib`. Do not hardcode `items` or `B`/`KiB`/`MiB`/`GiB`
  there.
- Quick Connect synthetic AuraGo host uses `desktop.qc_aurago_host`
  and `desktop.qc_aurago_host_description`. Detect the host by
  `id === '__aurago-host__'`, matching IP, or the English sentinel
  `aurago host`. Do not hardcode `AuraGo Host` or
  `Current AuraGo web host` there. Shared `t(k, p)` interpolates
  `{{name}}`; call these keys without a second argument.

## Work Guidance

## Verification

- `go test ./ui/ -run TestDesktopQcAuragoHostI18n`

## Child DOX Index

None.
