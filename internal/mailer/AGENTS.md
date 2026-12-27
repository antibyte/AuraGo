# Mailer core contract

## Ownership

This package owns the local mail index, cursors, linked account references,
revisioned drafts, templates/signatures, rules, snooze state, scheduled outbox,
and private attachment blobs. Adapters own provider protocols, authentication,
MIME parsing/composition, and provider-specific identifiers. Account records
persist source references and presentation/policy metadata only; credentials
remain in the Vault. The server may check current OAuth scopes without opening
a protocol adapter. Keep request-local source lists out of live adapter guards.

Classic agent tools and inbox watchers also reuse `ParseMIME` for transfer encoding,
multipart text and declared charset decoding; their legacy result and fallback
contracts remain in `../tools/AGENTS.md`.

## Safety and lifecycle

- Classic SMTP/IMAP/POP3 dials share `dialMailTransport`: resolve once, validate
  every answer, and dial only the validated IPs under one deadline. Explicit
  operator-selected LAN/loopback mail servers stay supported; unspecified,
  multicast, link-local and known metadata targets are refused. Injected dialers
  are trusted internal/test dependencies, never account-controlled settings.
- Validated IPv4/IPv6 families race with a 300 ms fallback (earlier after a failed
  primary family), under the caller deadline. Cancel pending dials and close late
  losing connections; never re-resolve a target during fallback.
- IMAP password/OAuth authentication failures retain ErrMailAuthentication and
  their original cause. Public classifiers keep cancellation, timeout and broken
  transport outcomes distinct from credential rejection.
- AgentMail inherits `../agentmail/AGENTS.md`; server source capabilities remove
  permanent deletion unless `agentmail.allow_delete` is explicitly enabled.

- Gmail requests bind redirects to the original API origin, including injected
  clients, without mutating shared clients or relaxing stricter redirect policies.

- Sync metadata in the background on the service lifecycle, independent of UI
  visibility. The loop still wakes every 10 seconds; only due accounts connect.
  Process start and manual sync run immediately. A quiet pass waits five
  minutes; new mail, a leftover page, deletions, or another error wait 60
  seconds. Disabled and read-only passes use the idle interval. The outbox loop
  stays at one second. The due map is in memory.
- Manual and scheduled sync exclude concurrent passes for the same account.
  POP3 persists bounded UIDL fingerprints, retains local mail across server
  deletions and uses LIST to skip oversized messages when available.
- IMAP mutations require a generation-bound UID. Use native UID MOVE and
  verified COPYUID mappings. Without a mapping retire the source identity,
  refresh both folders and suppress duplicate arrival rules. Deletion requires
  targeted UID EXPUNGE and verification. Never use global EXPUNGE.
- One IMAP session serves each account pass, with sequential commands. A failed
  command closes that session so the next folder dials again. Cancellation still
  stops the pass. Completion
  stores the high-water UID and UIDVALIDITY, so the next pass searches only
  newer UIDs. A validity change clears the cursor and takes a full snapshot.
  After the first snapshot, later passes still do not remove older messages that
  disappeared on the server. Hydrate IMAP content on demand and fetch raw mail
  without setting `Seen`; POP sources remain permanent and sync never deletes
  them from the server.
- List metadata may store `snippet` and `attachment_count`. Those fields do not
  fill `Text`, `HTML`, or `Raw` and do not skip hydration. Previews use
  `BODY.PEEK`.
- One unreadable message stays in the thread. The thread path sets `ReadError`
  to the fixed code `message_unavailable` and does not write that code back.
  A failed HTML sanitize keeps an earlier HTML part that succeeded. `HTMLSkipped`
  is set only when no HTML part could be shown. Later text and attachments stay.
  A POP3 message that cannot be parsed keeps `Raw` and headers,
  leaves `Text` empty, and persists `ReadError` `message_unparsed`.
- Provider search pages one folder of one account and forwards the provider
  cursor. The UI toggle stays on while the query is edited. Account, view,
  folder, and clear-search reset it. A single-account inbox uses the folder
  whose kind is `inbox`. The all-accounts inbox stays local. Remote HTTP results
  keep `next_cursor`. `partial` is true only when that cursor is present, so the
  last page does not advertise another page. A later IMAP page searches only
  UIDs below the cursor.
- Local filters match one indexed message before grouping and paging. To/Cc
  and attachment predicates use stored metadata only. Date ranges include
  `Since` and exclude `Before`. Preserve the account allowlist and the same
  predicates for row previews. Opening a result still uses the full thread.
  Bind cursors to date direction with stable ID tie breaks. Verify
  `TestLocalThreadFiltersMatchOneMessage` and `TestOldestFirstCursorsWithEqualDates`.
- Automatically evaluate rules only for newly indexed messages. Historical
  application is explicit and previews make no changes. Rules cannot forward or
  permanently delete messages.
- Snooze is local state. Scheduled sends have a ten-second undo window; queued
  sends survive restart and run when due. A send left in `sending` at restart is
  marked `unknown` and must never be replayed. Store confirmed sends separately
  from the Sent-folder append attempt.
- Claim only validated snapshots, one per account and up to three accounts
  concurrently. Keep failures isolated and uncertain deliveries non-replayable.
  Release files only after a confirmed IMAP Sent copy or Gmail API delivery
  for the same revision, retaining history and all other active references.
  BackupAttachments copies immutable files against a frozen database index.
- Cached reads require current linked read rights. Recheck after network waits.
  Thread actions select IDs and flags without fetching provider bodies.
- Permission changes revoke active writes and prevent new ones. Check the gate
  immediately before every external mutation and before publishing local state.
- Outgoing text/plain is derived from the HTML body (`plaintext.go`), because
  `Draft.Text` holds the composer's markdown; the stored draft is not changed.
  A caller that wrote its own text part sets `Draft.KeepText`. Drafts without
  HTML send `Text` unchanged. Verify `TestPlainTextFromHTML` and
  `TestBuildMIMEDerivesTheTextPartFromHTML`.
- Attachments use generated IDs under a private configured root and enforce
  per-file and aggregate bounds. Never resolve a caller-provided path.
- `Service.AttachmentLimits` advertises the effective upload-file cap, bounded by the existing outgoing cap, and the unchanged 25 MiB outgoing aggregate. Desktop app exports use ordinary revisioned draft uploads; they do not send or grant path access. Verify `TestAttachmentLimitsRespectUploadAndOutgoingBudgets` and server `TestMailerStateAdvertisesExistingAttachmentLimits`.
- Composer stickers reuse private draft attachments with stable CID references.
  SMTP/Gmail MIME puts inline sticker images in multipart/related beside the body alternative;
  regular attachments remain outside it. Preserve bytes, Content-ID and inline
  disposition through draft save/reopen and send. AgentMail sends `content`,
  `content_id` and `content_disposition` per its public SendAttachment schema
  (https://docs.agentmail.to/api-reference/inboxes/messages/send), and preserves
  inbound inline metadata. Verify `TestStickerDraftAndMIMERoundTrip` and
  `TestAgentMailStickerWireFormat` without sending real email.
- Migrations take a consistent SQLite backup before changing an existing
  database. Reject schemas newer than this package understands.

## Validation

Run focused `go test ./internal/mailer` tests for store migration, message
indexing/cursors, draft revision conflicts, rule preview/new-only behavior,
outbox restart reconciliation and no-replay semantics, revocation, and attachment
root/size bounds. Run `go test -race ./internal/mailer` for lifecycle changes.
Measure quota checks with `BenchmarkMailerHydrateIndexedMailbox`.

- Migration backups use `dbutil.BackupSQLite`: owner-only staging and file permissions/Windows ACL, WAL-inclusive copy, sync and atomic publication. Backup failure aborts migration. Keep existing copies; collisions insert a unique suffix before the extension. Restore guidance: `documentation/migration-backups.md`.
