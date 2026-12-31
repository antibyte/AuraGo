# MeshCore

## Purpose

MeshCore direct and channel messaging, contacts and invitations.

## Ownership

- Files in `ui/js/desktop/apps/`: `meshcore*.js`. Styles in `ui/css/`: `desktop-app-meshcore.css`.
- Related guides: `internal/meshcore/AGENTS.md`.

## Local Contracts

- MeshCore loads `meshcore-device.js` before `meshcore.js`. The companion module
  owns Device/Settings pages and reception/contact details. Settings use topic
  navigation (a native select in narrow windows); inactive forms stay mounted so
  drafts survive section/page changes and refresh. Show disabled reasons and
  readback conflicts/partial results; keep uncertain-state reconciliation visible
  above every section. Radio edits require a before/after confirmation. The Device
  overview separates identity, capacity, radio/features and timestamped diagnostics;
  unavailable values remain unknown. Local diagnostics poll only on the visible
  Device page, at least 30 seconds apart; remote diagnostics start only from
  explicit contact actions and poll bounded server jobs. Settings drafts and
  diagnostics never enter browser storage. Keep device flags/favorites distinct
  from Messenger favorites and agent trust. Dispose timers, requests and dialogs;
  verify both themes and narrow windows with `TestDesktopMeshCoreDeviceBrowser`.
  Firmware/API/privacy contracts are owned by `internal/meshcore/AGENTS.md`.
- `meshcore.js`: native Messenger (`window.MeshCoreApp.render/dispose/openConversation`),
  using `/api/meshcore/messenger/` and the existing Companion manager. Owns
  direct/channel conversations, protected-text reveal, contact/channel dialogs,
  native BarcodeDetector import and the existing QRCode renderer. No direct
  hardware connection or agent-tool sending. Labeled Messages/Device/Settings
  navigation stays visible on all pages. Theme styles live in
  `css/desktop-app-meshcore.css`; the 300px list switches to single-pane navigation
  below 700px. Every selector stays scoped under `.vd-meshcore` because Mission
  Control reuses `mc-*` class names. Scoped `--mc-*` tokens provide teal surfaces
  on a dot-grid canvas, per-theme variants, tinted hash-hue avatars with contact
  type badges, relative non-sticky day dividers, SNR signal bars and skeleton
  loading; Geist Mono renders keys, times and radio values. Healthy send states
  are icon-only with a screen-reader label; failed/uncertain states keep a
  visible label. Inline
  SVG icons use `icon()`/`iconEl()` without external assets. History search opens
  on demand; closing it clears the query. Distinguish empty conversations from
  filtered results and provide filter reset. Hide the composer until a conversation
  is selected; grow its input with the draft and show packet preview for multipart
  messages. Messages group by direction/origin within a 300 s gap via
  `mc-group-start/mid/end`; day changes break groups. Message actions
  (reveal/copy/retry) reveal via `opacity` on hover/focus-within, never via
  `pointer-events`, `visibility` or `display`; they remain visible on touch/narrow
  layouts. They live in `.mc-message-actions`, floating beside the bubble so
  hidden actions never shift the meta line, and render inline on touch/narrow. Preserve ArrowUp/ArrowDown roving focus through list refreshes. Esc
  closes details/search before leaving the chat, unless a dialog is open. Drafts
  and pending send IDs are local per device/conversation; invitation keys never
  enter browser storage. Persistent request IDs reconcile HTTP retries; explicit
  resend warns about duplicates. Abort all requests and remove document
  listeners/timers on dispose. Session/notification context contains only a
  validated conversation ID. All 16 desktop locales must include
  `desktop.meshcore_*`. Verify `TestDesktopMeshCoreBrowser` in standard and fruity
  light/dark themes at wide and narrow widths.
  Keep the full sorted conversation list searchable and keyboard-accessible.
  Mount only the viewport, a small buffer and the focused row. Reuse unchanged
  rows by conversation ID on selection, read receipts and refresh. Replacing
  messages with a loading placeholder invalidates the message signature, even
  when reopening the same chat. Verify `TestDesktopMeshCoreLargeListBrowser`.
  New channels default to the hashtag type so a name such as `#bot` uses its derived key; the invitation field also accepts `#bot` as shorthand when the name is empty. Selecting Public fixes the channel name to `Public` and restores the draft name when switching back.

## Work Guidance

## Verification

## Child DOX Index

None.
