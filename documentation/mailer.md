# Mailer

Mailer is the email application in the virtual Desktop's **Communication**
category. It uses the Desktop's Standard and Fruity themes and their mail icons.
The server synchronizes enabled accounts and processes the outbox even when the
Mailer window is closed.

## Attach files from Desktop apps

Choose the envelope button beside a Desktop app's export controls (its tooltip is **Email …**). Select its format and
review a separate Mailer draft with the generated file already attached. Recipients
and body remain empty, and sending is explicit. Current unsaved editor contents
are used where the app supports direct snapshots. Existing outgoing limits apply;
failed uploads retain retry/remove controls and block Send.

See [Desktop email exports](desktop-email.md) for the supported apps, formats and
failure behavior. Store apps and Tresor are excluded.

## Background mail and heartbeat

Classic agent IMAP fetches decode declared character sets and MIME transfer
encoding before security inspection, including multipart mail. A malformed
message keeps the untrusted fallback and remains subject to the same inspection.

An enabled inbox watcher checks new mail on its own configured interval, independent
of the heartbeat. An incoming delivery runs in an isolated mail-event conversation
and cannot continue a project from the main chat. By default, routine mail and
unchanged status do not create push/Telegram reports. New actionable high/critical
findings may notify; a configured and successfully loaded relay cheatsheet may
explicitly request routine forwarding.

Notification receipts are stored as hashes and delivery states, without message
text, in the existing system task store. Confirmed receipts prevent repeat sends
for 30 days. Uncertain/interrupted sends remain pending for review and are never
automatically replayed. The ledger admits at most 2,000 receipts; if full or
unavailable, the automatic notification fails safely. Inspect an uncertain send
before requesting a manual resend in the ordinary chat.

Mail security inspection stays enabled. A message above the complete-scan size
limit remains quarantined; the technical log distinguishes `content_scan_input_limit`
from malformed/truncated model responses and scanner failures. These outcomes are
inspection failures, not independent proof that the mail is malicious.

## Connect accounts

Open Mailer, enable it, and choose **Connect existing account**. To add one,
use **Add account** and pick **Email**, **Google** or **Microsoft**. The
Google and Microsoft tiles lead to the same OAuth flow described below. Email
accounts take the address first and fill in known provider server settings.
The account picker shows the source, address, available operations, and access
restrictions before linking. Linking does not copy passwords or refresh tokens.

Supported account sources are:

- Classic IMAP or POP3 accounts with SMTP, including separate SMTP credentials.
- Google accounts managed by GoG and the existing Google Workspace integration.
  Both use the direct Gmail API; Mailer does not need shell access.
- The configured AgentMail inbox. Linking does not create another provider inbox.

New classic accounts are also available in Integrations. New Google API accounts
use GoG's multi-account management. New accounts do not grant general agent access
or enable the email watcher. Linking an existing account retains its existing
permissions. An address appearing in two integrations remains two distinct
connections; messages are not merged across accounts.

AgentMail replies use its native conversation endpoint when the subject stays
unchanged. A changed subject or sending account starts a new AgentMail
conversation while retaining the email's standard reply/reference headers.

AgentMail uses a public HTTPS API base without URL credentials, query parameters
or a fragment. Redirects cannot change the host, port or HTTPS scheme. Keep the
configured URL pointed at the final API endpoint. Inbox, message and provider-draft
deletion requires the separate **Allow permanent deletion** setting
(`agentmail.allow_delete`, off by default). Read-only mode still blocks all writes;
ordinary send permission does not grant permanent deletion. Local Mailer drafts
remain separate from provider drafts.

Classic mail servers may use explicitly configured LAN or loopback addresses.
Connections resolve DNS once and dial the validated IP addresses; unspecified,
multicast, link-local and known metadata targets are rejected. These explicit
integration targets do not grant the agent arbitrary network access.

Connection tests across Integrations and Mailer share two concurrent slots and
start at most once per second. A busy response starts no network operation; wait
briefly before testing again. Tests authenticate without sending mail. Public
failures use fixed error categories rather than provider response text.
Desktop test buttons are disabled while a probe runs. A busy response shows a
translated wait/retry notice; it does not indicate invalid mail credentials.

**Disconnect** unlinks the connection. It does not delete the shared
integration or a provider mailbox. Manage shared credentials and integration
access in the corresponding integration settings.

Test incoming and outgoing connections separately. These tests authenticate and
check capabilities without sending a message. Sending an actual test email is a
separate explicit action. Never disable certificate verification to work around
an incorrect hostname or an untrusted certificate.
Classic account TLS/STARTTLS choices also apply when explicitly enabling the
shared agent email tools or watcher; changing the port does not override an
explicit transport choice.

Classic accounts may reuse a receiving password only on the same host with
the same login. Enter a separate SMTP password when those differ. LOGIN
requires TLS. IMAP uses special-use attributes and explicit folder mappings.
A move requires MOVE. Without a verified COPYUID response, follow-up actions
wait for a fresh listing of the source and destination. Permanent deletion
requires UIDPLUS and verifies removal of the requested UID. No fallback
expunges the whole mailbox.

## OAuth application registration

For Desktop-only access to Google or Microsoft mail, enable
`virtual_desktop.allow_mailer_oauth` (off by default). This permits Mailer
sign-in, access and refresh while `agent.allow_network_requests` stays off.
Existing network grants continue to work. Desktop enablement, account access,
read-only settings, service permissions and current provider scopes still apply.

OAuth requires the operator's own Google or Microsoft application registration.
Use the exact callback address shown during setup. Register that address with the
provider and keep the same external HTTPS origin when authorizing the account.
The callback path is `/api/desktop/mailer/oauth/callback`. Configure
`server.oauth_redirect_base_url` with the public HTTPS origin when using a reverse
proxy, and route this path to AuraGo. Mailer never derives its callback address
from an incoming Host or forwarded header.

Create a Google Web application client, enable the Gmail API for direct Gmail
accounts, and configure the consent screen and authorized redirect URI. The
operator's client secret and account tokens belong in AuraGo's encrypted Vault.
Google API permissions and Google IMAP/POP/SMTP permissions are different:
an existing Gmail API token is not automatically a protocol login. Google
documents the [web-server OAuth flow](https://developers.google.com/identity/protocols/oauth2/web-server)
and [Gmail XOAUTH2 permissions](https://developers.google.com/workspace/gmail/imap/xoauth2-protocol).

For Microsoft, register an application for the intended tenant/account types and
grant the delegated permissions for the selected protocols. Tenant policies can
independently restrict SMTP AUTH or protocol access. Follow Microsoft's
[IMAP, POP and SMTP OAuth instructions](https://learn.microsoft.com/en-us/exchange/client-developer/legacy-protocols/how-to-authenticate-an-imap-pop-smtp-application-by-using-oauth).

Authorization uses one-use account-bound state and PKCE. A dedicated short-lived
callback cookie preserves the initiating browser binding without changing the
main session cookie policy. Cancelling authorization, removing permission, or
receiving insufficient scopes does not silently broaden access. Reauthorize when
the requested operation needs additional provider scopes.
The Desktop UI calls this **Re-authorize** (`set_reauthorize`) and offers it only when the
source supports it; an expired sign-in is offered as **Sign in again**. Available
Gmail actions are the intersection of integration permissions and the actual
stored provider scopes. Permanent Gmail deletion additionally requires the
integration's Delete permission and explicit consent to the full mail scope;
ordinary GoG authorization continues to request its narrower API scopes.
Older Google Workspace tokens without a recorded provider scope set require
authorization again; Mailer does not infer an OAuth grant from local settings.

## Desktop UI structure

The Mailer app is a set of vanilla JavaScript modules under
`ui/js/desktop/apps/mailer*.js`. Each module is an IIFE that attaches one
`window.MailerX` object; `mailer.js` is the shell and exposes
`window.MailerApp = { render, dispose }`. The loader list is in
`ui/js/desktop/core/module-loader.js` (`mailer` app entry). Stylesheets are
`ui/css/desktop-app-mailer.css` (tokens and base layout, frozen after its
`end of base` marker), `-list.css`, `-reader.css`, `-compose.css` and
`-settings.css`.

Main groups:

- **Data and actions**: `mailer-api.js` (HTTP wrapper), `mailer-actions.js`
  (action table, bulk lanes, pickers), `mailer-queue.js` (undo window and
  delayed commits), `mailer-session-actions.js`.
- **Shared helpers**: `mailer-views.js` (escaping, translation `t`/`tn`,
  folder names, dates, avatars), `mailer-content.js` (cleaning mail HTML,
  mail surface and quote folding), `mailer-icons.js`, `mailer-feedback.js` (toasts and
  rings), `mailer-popover.js` (date picker and presets, context menus),
  `mailer-frame.js` (sandboxed mail frame).
- **Navigation and list**: `mailer-rail.js`, `mailer-list.js`,
  `mailer-list-special.js` (outbox), `mailer-home.js` (overview and empty
  states), `mailer-palette.js` (command field), `mailer-gestures.js` (drag and
  touch), `mailer-workflow.js` (keyboard, preferences, painters).
- **Reader**: `mailer-reader.js`, `mailer-reader-parts.js`,
  `mailer-reader-files.js`, `mailer-reader-assist.js`, `mailer-inline-reply.js`.
- **Composer**: `mailer-compose.js`, `-compose-view.js`, `-compose-draft.js`,
  `-compose-assist.js`, `-compose-scene.js`, `-compose-inline.js`,
  `-compose-lines.js`, `-stickers.js`.
- **Settings**: `mailer-settings.js`, `-settings-accounts.js`,
  `-settings-rules.js`.

Server side, the Go code lives in `internal/mailer` (types, service, store) and
`internal/server/mailer_*.go` (HTTP handlers and the desktop event bridge).

## Read and organize mail

The rail lists the views **Inbox**, **Starred**, **Snoozed**, **Drafts**,
**Outbox** and **All mail**, plus one group per account with its folders or
Gmail labels and the labels. Views and folders show counts (drafts, outbox and
snoozed counts come from the server counts). **All mail** includes indexed messages from
all folders, including snoozed mail, trash and spam. Accounts keep their own
folders or labels, and conversations stay within the receiving account. With
more than one account an **All accounts** entry is shown.

The rail can be collapsed (`[`). Its width is between 200 and 320 pixels, the
list between 320 and 600 pixels; the defaults are 236 and 404. Between 720 and
1099 pixels the rail shows icons only and the list has a fixed width of 336
pixels. Below 720 pixels the rail becomes a drawer (**Open menu**).

### Thread list fields

The list loads `GET` threads from the Mailer API. Each row is built by
`internal/server/mailer_messages.go` from the `mailer.Thread` struct
(`internal/mailer/types.go`) plus per-message data. The row fields the UI uses
are:

| Field | Meaning |
|---|---|
| `id`, `message_id`, `account_id`, `folder_id` | Identity and location of the row |
| `subject`, `from`, `to`, `participants`, `preview` | Text shown in the row |
| `date`, `received_at` | Sort and display date (`date` is shown with the day groups) |
| `unread`, `unread_count`, `starred` | Read and star state (`unread_count` for the thread) |
| `attachment_count` | Attachments that are not inline (inline images are not counted) |
| `attachments` | At most 3 attachment names (`mailerListAttachments`), newest message first, inline and unnamed parts skipped |
| `labels` | At most 8 distinct labels of the thread in stored order (`mailerListLabels`) |
| `message_count`, `conversation_count` | Messages in the thread; the row shows the conversation size |
| `snoozed_until` | Return time; the **Snoozed** view groups by it and shows a "Back at" chip |

The handler adds labels and attachments. A conversation is starred if any
message is starred. Its return time is the latest snooze across the conversation.

### Thread list query

`GET` threads accepts these parameters (all optional):

- `account_id`, `folder_id` (alias `folder`), `view` (inbox, starred, snoozed,
  all_mail, and the others the rail uses), `label_id`.
- `query` (alias `q`), `sender`, `recipient`, `subject`.
- `unread=true`, `starred=true`, `has_attachments=true`.
- `since` and `before` as RFC3339 timestamps; `since` must be before `before`.
- `sort=newest` (default) or `sort=oldest`.
- `cursor`, `limit`, `offset` for pagination.
- `remote=true` asks the provider for search results (one account, one folder,
  paged by provider cursor). Combining `remote=true` with local-only filters
  returns 400, so no filter is silently dropped. The UI offers **Search provider**
  only while no filter is set and the order is newest first; setting a filter
  goes back to the local search.

The response includes `search_scope` (`local` or `provider`) and `partial`,
so a local result is never presented as a complete provider archive.

The UI converts the advanced-filter dates to browser-local midnights before
sending `since` and `before`. Oldest-first is `sort=oldest`.

### Keyboard

Shortcuts are handled in `mailer-workflow.js`; the action keys are in
`mailer-actions.js`. They are inert while a text field, Settings or the
composer has focus, when Alt is held, or when a modifier is used other than the
listed combinations. Every action still obeys account capabilities and read-only
mode.

| Key | Action |
|---|---|
| `J` / `K`, arrows | Next / previous (reader) or cursor (list) |
| Enter | Open the focused thread |
| `E` | Archive (restore in an archive view) |
| `Del` or `#` | Move to trash; for mail that lies in the trash: delete permanently, after a question |
| `!` | Mark as spam |
| `B` | Snooze (opens the picker) |
| `V` | Move menu |
| `L` | Label menu |
| `S` | Toggle star |
| `M` | Toggle read state |
| `X` | Select the row (Shift+click selects a range) |
| `Z`, `Ctrl/Cmd+Z` | Undo the last delayed action |
| `R`, `A`, `F` | Inline reply, reply all, forward (when the thread can send) |
| `C` | Compose |
| `/`, `Ctrl/Cmd+K`, `Ctrl/Cmd+F` | Open the command field |
| `Shift+D` | Toggle density |
| `[` | Collapse or expand the rail |
| `?` | Shortcut overlay |
| `Esc` | Closes the top layer: shortcut overlay, settings, rail drawer, selection, then the reader |

The shortcut overlay rows use the translated key names (`V.keyName`).

### Undo and delayed actions

`mailer-actions.js` routes every action through `mailer-queue.js`. Actions in
the `DELAYED` set (archive, trash, junk, move, restore, snooze) wait for a
6-second undo window (`WINDOW_MS`) before the server request. Star and read
changes on a single thread use a quiet 30-second window (`QUIET_MS`) and get no
toast; bulk changes show a toast. Pausing on pointer or focus keeps the window
open. The queue commits when its ring is full, when another action runs, when
the window closes, and on page unload (`flushUnload`, using keepalive).

Delete (permanent) asks for confirmation (**Delete permanently**) and is sent at
once with no undo. Unsnooze is sent at once; if it fails, the thread is
snoozed again. Label add and remove show a 6-second undo toast.

Snooze presets are produced by `MailerPopover.presets()`. There are four:
**This evening** (18:00, replaced by **In 3 hours** after 18:00), **Tomorrow
morning** (08:00), **This weekend** (Saturday 10:00; **Next weekend** after
18:00 on a weekend, **In 3 hours** before 18:00 on a weekend) and **Next week**
(Monday 08:00). Presets are computed when chosen.

### Row actions and selection

The row action buttons are one shared set (`vd-mailer-row-actions`) that
moves between rows. Hover and keyboard focus show them. The grouping is
archive/restore, trash/delete, snooze/unsnooze and mark read/unread.

A picture flips to a checkbox only while the flip animates (`is-turning`, 240 ms).
The 3D flip is not kept on idle rows: in a measured scroll test the late-frame
share was 75% before this change and 0% after. Do not add permanent 3D transforms
to list rows.

The selection bar (`[data-bulk-tools]`) shows archive/restore, trash/delete,
snooze/unsnooze, move, label, read and unread. Junk and star are reachable from
the **More** menu. On narrow widths the label, move, read, snooze and trash
buttons yield space. Moving and labelling need one account.

### Drag and touch

Rows are draggable on fine pointers only. Drops go to folders (`data-drop-folder`),
labels (`data-drop-label`) and smart views (Starred and Snoozed). A drop on a
folder moves; drops on Trash and Spam trash the mail or mark it as spam; Sent and Drafts
refuse drops; another account's folder is refused. A hovered closed account
opens after about 600 ms. The drag image is a stack with a count (14-pixel offset).

Touch uses `mailer-gestures.js`: swipe right (≥ 96 px) is archive/restore, swipe
left is snooze (or unsnooze when snoozed); the device vibrates at the threshold;
a 480 ms hold selects. Swiping is off while a selection is active. In the reader
on screens below 720 pixels, a swipe from the left edge (46-pixel edge zone) goes
back.

### Reader

The reader shows the conversation. Messages in a run of more than four read,
closed messages are folded: the first and last two stay visible and the middle
hides behind "{count} more messages" (`FOLD_OVER = 4`). Newest and unread
messages open. The mail surface is `theme` (simple mail takes the Desktop theme)
or `paper` (designed mail stays on white). Quotes fold into a pill.

Read marking follows the setting **Mark as read**: now (on open), after 3
seconds, or manual only. Opening the next mail after archive or delete marks it
after 2 seconds. The preference is stored per browser in localStorage
(`aurago.desktop.mailer.prefs`), not on the server.

Actions after archive or delete use the setting **After archiving or deleting**
(next mail or back to the list).

One-time codes: `mailer-content.js` shows a copy button only next to a word
that names a code, for 4 to 8 digits; years, prices, phone numbers and order or
invoice numbers are excluded.

Rule results in the reader show the action words only when the rule revision
matches the run's revision; otherwise only the count is shown.

Remote pictures require explicit approval for each message. Printing honors
the same choices and strips message styles. A failed inline image stays
available as a file. Without the HTML sanitizer the reader uses plain text.

Attachments are cards with a kind label. PNG, JPEG, GIF and WebP open in a
viewer (keyboard arrows, Escape, zoom "Fit" or "100 %").

### Events

The Mailer service emits one desktop event, `mailer_changed`, with the payload
`mailer.Event { Type, AccountID, ID, Status }` (`internal/mailer/service.go`).
It is emitted from `internal/server/mailer_service.go`. Types:

| Type | Meaning |
|---|---|
| `settings` | Background sync or other global setting changed |
| `account` | Account linked or unlinked |
| `account_settings` | Account options changed |
| `account_sync` | Sync result (`ok` or `error`) |
| `folder` | Folder created |
| `draft`, `draft_attachment` | Draft saved or deleted; attachment added or removed |
| `template`, `rule` | Template or rule changed (`rule` saved, deleted or applied) |
| `rule_run` | Rule run completed or skipped |
| `message` | Message change (`Kind`) |
| `outbox` | Outbox job status changed |

The UI handles them in `mailer.js` (`handleEvent`): `rule_run` reloads the
rule runs; `account_sync` refreshes the account status; `settings`, `account`,
`account_settings` and `folder` schedule a refresh of the rail; `draft`,
`draft_attachment` and `outbox` reload the side and refresh the outbox view if
it is open; other types refresh the open view.

### Outbox

Sends are stored in the `mailer_outbox` table. A new send sets
`undo_until = now + 10 s` (`internal/mailer/store_records.go`); the server
refuses cancel after that time. A scheduled retry also sets a 10-second undo
window. The outbox lists jobs by `send_at` descending.

The UI groups jobs into **Needs you**, **On the way** and **Done**. The states
are Scheduled, Sending, Sent, Failed, Cancelled and Delivery status unknown.
A **Delivery status unknown** job offers no retry: the UI offers
**Check Sent** (when a Sent folder exists) and **Write again** (when the
draft is not attached). Failed jobs offer **Send again** and **Edit**.

## Compose and send

Compose opens in a separate Desktop window titled **New email** (or the reply
or forward title). Recipient fields accept a comma-, semicolon- or
newline-separated list. Cc and Bcc are shown on request. The sender (**From**)
is offered when more than one account can send and changes the signature.
Signatures are taken from `signature_id` in the account settings. The signature
is inserted for new mail, replies and forwards and swaps when the sender
changes, but only while the text is untouched. Text below the `--` signature
separator is never sent to writing assistance and never overwritten.

Autosave runs about 650 ms after the last key and at most 4 seconds after the
first change. Saves are serialized through an exclusive queue, and only one
autosave runs at a time. A save that fails is retried after 5, 15 and 30 seconds
(not for 409, 403 or 400 responses). A 409 conflict offers **Keep my edits** or
**Load the other version**. The **once** option of a save runs one round.

Send (Ctrl+Enter) runs the checks first: a missing subject asks **Send without a
subject?**, an invalid address blocks sending until it is corrected, and a missing
attachment is named when the text mentions one. The sending scene
(`mailer-compose-scene.js`) shows a 10-second undo ring. Undo calls the cancel
endpoint; a 409 or 404 answer means the message already left, and the scene
switches to checking. The scene reports "Sent" only after the outbox confirms
it. The window closes about 2 seconds after sent or outbox state, unless the
pointer has moved in the window (more than 6 pixels) or focus is inside it.
A scheduled send closes after 6 seconds.

Discard shows a 6-second ring "Draft will be discarded" with **Undo**. Then the draft is
saved and a 10-second card "Draft discarded" offers **Undo**, which reopens
the draft.

Inline replies below a message keep the draft while the mail is closed
(**Close, keep draft**) and can be detached into their own window
(`mailer-inline-reply.js`).

## Optional writing assistance

The writing help (`mailer-compose-assist.js`) offers the tasks **Shorten**,
**Friendlier**, **More formal**, **Improve**, **Translate**, **Write from notes**,
**Reply** and **Summarize**. Reply and Summarize need the context field to hold
the conversation. The panel shows the provider before the request. The text
line says whether the marked text or the whole text goes out, whether the
conversation context goes with it, and when LLM Guardian checks it. Recipients
and attachments are never sent.

The source is the marked words (one paragraph), the marked paragraphs, or the
whole mail. The result replaces exactly the marked part. The panel shows
**Before** and **After**, with **Apply** and **Discard**. An applied result can
be reverted with **Undo**. The draft and the context are each limited to 32 KB,
and the context field to 6000 characters. When email scanning is enabled,
the combined UTF-8 input including the separator must fit the scanner budget
(`assist_scan_bytes`, 29,184 bytes). Oversized requests return 413. External
mail protection runs before the disclosed writer, without provider failover.
The server refuses a request with 422
when the safety check blocks the text, and 409 (`assist_configuration_changed`)
when the provider configuration changed during the run.

The reader's assist (`mailer-reader-assist.js`) offers **Summarize** (from 3
messages or 1200 plain characters) and **Suggest** (a reply that goes into the
inline reply). The first use per browser session shows a consent card with the
provider, the guardian line when present, and a **View text** option. The text
is sent newest first and cut at 32 KiB (`MAX_BYTES = 32768`) between messages.
Attachments and other messages are never sent. The assist is hidden when no
provider is configured or the workspace is read-only.

The assistant has no tools and cannot change recipients, send, read other
mailboxes or store memory. Its use is counted in AuraGo's budget under the
category `mailer`.

## Settings

The settings sheet has five tabs: **Accounts**, **Templates**, **Signatures**,
**Rules** and **Appearance** (`mailer-settings.js`). Unsaved forms ask before
closing. Escape closes the sheet.

- **Accounts** (`mailer-settings-accounts.js`): per-account flags **Active**
  (stored as `disabled`, inverted), **Agent may access** (`agent_access`, shown
  only for the `email` and `gog` sources), **Read only**, signature and folder
  mapping. Connection tests run in each direction. The credentials sentence
  points to the AuraGo configuration; Mailer has no password button. The
  background sync switch is labelled **Fetch email in the background** (`set_sync`).
  The old label "Im Hintergrund synchronisieren" (`background_sync`) is no
  longer used by this UI.
- **Rules** (`mailer-settings-rules.js`): sentence form "If {conditions}, then
  {actions}". Rules run as soon as mail arrives; the UI does not promise an
  order.
- **Appearance**: density (comfortable or compact), after archive or delete,
  and read marking. Colours and type come from the Desktop theme.

## Storage, permissions, and maintenance

Mailer stores its database and private attachment data below
`<data directory>/mailer/`. The database contains linked source references,
message metadata, list previews, read notices, durable POP3 content, drafts,
rules, templates, snoozes, cursors, and queued jobs. A preview or a read notice
does not replace the message body. Credentials remain in the existing encrypted
Vault entries.
Keep the Mailer directory and Vault together. New `.ago` backups verify the
files in `mailer/blobs` against the frozen database index. A missing file or
digest mismatch aborts the backup. Check older archives for missing attachments
before restoring. POP3 messages and unsent drafts are durable user data.

The private attachment store has a 512 MiB server limit. Replaced attachments
are reclaimed once unreferenced. After a confirmed Gmail API send or a
successful IMAP Sent copy, Mailer can free the matching sent revision's local
files while keeping its history. Uncertain delivery and failed Sent copies
retain the files. Each account sends one job at a time, with up to three
accounts sending concurrently. A timeout after submission is not retried
automatically. Never requeue a corrupt snapshot. Existing databases are backed
up before schema migration, and newer unsupported schemas fail closed.

Disabling Desktop also blocks cached Mailer reads. Rule previews start with the
local index and can read missing message bodies from the provider. They do not
save changes. Desktop read-only mode blocks writes, including drafts, rules, read markers,
account changes, and sends. Source account permissions and provider capabilities
also apply; local preferences can restrict but cannot expand them. One failing
account must not stop other accounts. Mailer API routes require an authenticated
administrator session or a `desktop:admin` token; downloads follow that boundary.

For development, run the focused Mailer, account/OAuth, existing email/watcher,
GoG/Gmail/AgentMail, Desktop, translation, UI bundle, and web-resource checks.
After `npm ci`, run `node scripts/build-ui-bundles.js --check` and
`node scripts/test-mailer-integrity.mjs` with `PLAYWRIGHT_CHANNEL=chrome`.
The Mailer bundle lists its ordered source modules in `scripts/build-ui-bundles.js`.
Browser fixtures use synthetic mail and exercise both themes, color schemes,
narrow/wide windows, keyboard navigation, and large lists. Live OAuth consent and
real delivery require separate acceptance using an operator-controlled test
account; passing local protocol fixtures is not proof of provider availability.

Calendar, PGP/S/MIME, Composio, and autonomous mailbox actions are outside this
version.
