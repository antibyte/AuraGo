# Automatic maintenance contracts

## Memory ownership and replacement

`VectorDB` remains compatible with existing backends. `OwnershipAwareVectorDB`
reports created and reused document IDs; `StoreDocumentWithOwnership` reports
legacy IDs as unknown. A partial write must still report possibly created IDs.
Only proven created IDs can be rolled back. Every automatic writer inserts
metadata with `ON CONFLICT DO NOTHING`, including created IDs; existing curation
survives. Rollback compares self-inserted metadata, content, observations and
references while holding the SQLite writer lock. Automatic storage and rollback
also serialize within the memory store, closing the vector reuse/observation gap.
Unproven ownership or concurrent changes retain the document and return an error.

Compression and canonical-name repair use `ReplaceMemoryDocument`. The caller
captures content and the complete metadata before generating a replacement.
The backend force-creates new IDs, the helper rechecks the original snapshot,
and SQLite compares the expected row while copying metadata and archiving the
original in one transaction. Protection or other snapshot changes abort the
replacement. Old backends cannot perform destructive replacement.

Before metadata commit, rollback affects only new artifacts. After commit, the
replacement survives an old-vector deletion or reference-cleanup failure. An
uncertain commit preserves replacement artifacts for recovery. There is no
cross-store transaction; interruption may leave extra copies, never justify
deleting the replacement. Automatic archiving uses the shared curation plan:
it requires at least fourteen days without access and retains confirmed,
protected and keep-forever memories. Low priority alone cannot archive a fact.
Post-consolidation optimization defaults off (`consolidation.auto_optimize`).

Conversation consolidation includes source session, role and continuation headers.
Oversized messages are extracted in complete bounded parts and finalized only
after every part succeeds. Realtime extraction and shared helper-turn retries likewise retain the complete
human and assistant source. Oversize realtime inputs defer to full transcript
consolidation without publishing a clipped extraction. Helper retries retain the
same source. Provider and
embedding outages back off without spending the malformed-result retry budget;
cancellation releases genuine `in_progress` claims. A panic fails the run,
releases claims and skips catch-up. Corrected or filtered facts are skipped
without rolling back healthy facts in the same extraction.

Automatic runtime writers share current target enablement/read-only checks.
Session deletion fences delayed vector and graph publication. Mixed human and
assistant extraction is explicitly unverified with reduced source reliability;
source roles survive queue retries and document storage. Credentials are
rejected at durable fact ingress, while legitimate personal facts remain allowed.

Canonical repair scans at most 100 metadata rows using the existing keyset
query. Its cursor survives restart in `memory_maintenance_meta`; individual
document failures are reported and do not prevent scan progress. A completed
scan wraps to the beginning. This additive table also owns scheduler state;
`memory_schema_meta` remains reserved for existing schema version markers: the
FTS index marker, the `learnings` marker and the `core_memory.normalized_fact`
marker.

Similarity only nominates a duplicate candidate. Reuse requires equal complete
content and domain after outer whitespace and line-ending normalization; chunked
or unreadable candidates remain separate documents. Complete analysis facts also
retain kind and category in their identity, while a proven session envelope does
not affect identity. New analysis bodies use `source:memory_analysis`;
`memory_extraction_sources` stores first/last document/source/session observations.
The additive migration backs up populated disk stores before activating this table.
Retrieval reads current metadata for the candidate IDs. Missing legacy metadata
is allowed after a healthy lookup; database failures skip and log the enrichment
and remain visible in explicit memory queries. Status `archived` or a nonempty
archive timestamp excludes automatic retrieval and curation.

The conflict scan reads pages of 500 metadata rows, capped at 50,000 rows and 250
active documents per run. Archived rows do not consume the active limit. Its
`memory_conflict_scan.cursor` survives restart in `memory_maintenance_meta` and
wraps only at the actual end. Individual failures are recorded and retried on the
next pass; cancellation leaves the incomplete document for the next run. Stored
facts and write checks explicitly declare raw, stored or search-result format.
Only that format's known wrappers are removed; every raw paragraph and unknown
bracket text survives. Queue and immediate checks use the same fact and cancellation
context. Archive retention removes consolidated terminal
`done` and `excluded` rows; pending, processing and failed work survives.

Automatic conflict detection compares only matching typed single-choice properties.
A language preference does not conflict with a theme or editor preference. Generic
usage, spoken languages and host listening ports can coexist; an explicit named
endpoint default port can be compared. Dashboard **Both facts are valid** dismisses
the review while retaining both memories. Other open conflicts remain active.
The existing administrative conflict-resolution endpoint accepts `action: "dismiss"`
without a winning document. Repeated scans keep unchanged reviewed pair values
dismissed; changed values may reopen the review.

Knowledge-graph lexical search matches individually escaped terms with OR and
orders by relevance. Excluded node types do not consume context result limits;
semantic retrieval uses the full query and backfills past excluded candidates.
Memory recency accepts SQLite and RFC3339 timestamps without extra future-date
boosts. Prompt budgets preserve complete facts or intact recall teasers and mark
omitted entries, so a clipped identifier never becomes an unusable recall target.

Plan dependencies must be non-null JSON arrays of task IDs. An empty array `[]`
is a valid independent task; null, other JSON shapes, malformed/empty values,
missing references and cycles visibly block legacy plans rather than starting
unknown work. Splitting refuses unreadable dependencies. Repair the dependency
data before clearing the blocker; activation validates the graph again.

Native oversize chunking prepares Unicode runes once and advances positions,
retaining boundary preferences and overlap without repeatedly copying the suffix.
`BenchmarkRecursiveOversize` covers 1 MiB and 8 MiB inputs to check scaling.

Core-memory synchronization uses context-bound `UpdateNodeIndexed` and
`AddNodeIndexed`; the existing public node writers remain best effort. Strict writes
commit a pending marker and finish only after successful semantic indexing and an
unchanged-node comparison. Background reindexing rejects obsolete snapshots and
compares complete node state before marking work complete, even within one timestamp.
Labels are limited to 50 Unicode characters. Protection survives updates; protected
and foreign stale nodes survive cleanup. Index errors and cancellation leave work
pending and prevent cleanup. Disabled indexing and unrelated pending nodes are allowed;
disabled strict writes retain their marker for indexing after a later enable.

Automatic curation uses `ApplyAutomaticMemoryCurationAction` with the complete
expected metadata and curation-event revision. It acquires the SQLite writer lock
before rechecking them. Protected, permanent, archived or changed rows are skipped;
only applied actions count as changes. Explicit administrator actions remain
available. Native and local-agent recall also read current metadata and exclude
archived documents; reactivation requires an explicit administrator decision.

Native file and Markdown indexing stage a fresh vector generation before publishing
its SQLite pointer. Failed replacements keep the previous index available. The
content-free journal in `memory_maintenance_meta` supports interrupted-write recovery;
only the published generation is visible. Cleanup requires proven ownership and
checks current references. Unknown legacy ownership or failed deletion retains work
for review or retry instead of discarding the active index.

Multi-collection searches return healthy results together with collection-specific
errors. Consumers may use those results after current metadata checks while recording
the failure. A failed search must not become a successful empty result or a cached
empty memory snapshot.

Deferred extraction writes retain their original source, category, confidence and
reliability in a versioned queue payload. Deduplication preserves the first complete
payload and retry backoff. Legacy rows without a payload retain their documented
fallback; invalid payloads fail without writing vectors. The additive queue migration
backs up populated disk stores to a private `.pending-memory-metadata-v1-*.bak` file
beside the database before adding the column. Keep those backups outside Git.

Realtime extraction uses the selected provider's context and output limits and only
requests JSON mode when supported. Truncated or invalid completions cannot persist
partial facts. One bounded retry carries the human source again without the rejected
assistant output. Complete, explicitly empty arrays are a successful no-op.

Contact graph sync clears removed email, phone, mobile, relationship and birthday
fields while preserving unrelated properties. Node changes and owned `belongs_to`
relationships commit together. Ownership requires contact-sync provenance; protected
or foreign relationships and unknown legacy edges remain and require review.
Deleting an entire contact does not authorize automatic deletion of its graph node.

## Targeted metadata repair

`scripts/repair_memory_metadata.py` uses Python 3.10+ and only the standard library.
The default mode opens the existing SQLite database read-only and saves a review
plan under ignored `reports/`. Optional pre-damage SQLite backups can prove source
and confidence values. The script never reconstructs lost fact text or modifies
the VectorDB. Refresh stale graph labels through the repaired core-memory sync.

```sh
python scripts/repair_memory_metadata.py --db data/short_term.db --plan reports/memory-repair-preview.json
# Optional evidence: add --baseline reports/pre-damage-short-term.sqlite (repeatable).
python scripts/repair_memory_metadata.py --db data/short_term.db --plan reports/memory-repair-preview.json --apply
python -B -m unittest discover -s scripts -p test_repair_memory_metadata.py
```

Review the plan before applying it; use a new preview filename for each run.
Apply separately after the reviewed build is installed, with AuraGo stopped.
`--apply` requires the saved plan and creates a consistent SQLite backup plus a
rehearsal copy under `reports/`. It tests the changes and their repeated application
on that copy before writing the original. Between preview and application, full
metadata snapshots, curation events, conflicts and matching backup evidence are
compared again inside a write transaction. Changed or already repaired rows are
skipped. Every applied repair has a version-2 transactional `metadata_repair` curation
event containing before/after values, changes, evidence and remaining work; a failed
audit write rolls back the repairs. Confirmation alone does not hide outstanding
source/confidence corrections: a later preview can continue with a matching backup.
Previous repair events require a verified causal suffix. A version-1 status-only
repair is usable only when its evidence hash and status chain still match; later
human decisions or changed conflict evidence require review.

Retained archive timestamps prove archival, unless a later reactivation decision
conflicts with that evidence. Confirmation requires the last effective recorded
confirmation, a matching review timestamp, and no open or later conflicts. Dry-run
events cannot prove a change; later protection does not erase a confirmation.
Source and confidence restoration requires identical curation history, review and
archive state, protection flags and document identity in an older backup. Conflicting
backups and unclear decisions remain review items. A status repair can leave source
and confidence for review when no matching backup exists.

Plans, backups and rehearsal files may contain private metadata. Keep them under
ignored `reports/` with operator access; never commit them. The utility does not
create or migrate tables. Successful local checks do not establish live repair:
verify the reviewed running build and a later persisted maintenance run separately.

## Offline analysis duplicate merge

`cmd/memory-repair` reads the verified canonical document corpus at
`directories.vectordb_dir/documents.sqlite`; installations not yet migrated retain
the legacy Chromem reader. The command never initializes embedding providers or
migrates source stores. Backups and rehearsals use a consistent SQLite snapshot
of the canonical corpus. Unfinished merge journals exclude their involved IDs
from new previews; journals without recoverable ownership block new groups.
Always resume their original saved plan.

Automatic pre-maintenance memory snapshots are stored under
`data_dir/memory_backups` with owner-only access. Retention applies only to
checksum-verified, completed automatic snapshot manifests: keep the last 30 days
and at least three complete snapshots. Manual backups, corruption quarantines,
legacy migration backups and incomplete artifacts are outside this pruning
policy. The maintenance controller creates a consistent STM, KG and document
corpus snapshot before starting its phases.

The canonical corpus retains complete source documents and raw IDs independently
of the derived in-memory semantic index. A model change or reset preserves
sources, human curation, archive state, extraction observations and file pointers.
Reindexing retries durable pending work after restart and never queries vectors
from an unknown or incompatible model/dimension. Available multimodal files are
re-embedded through the existing authorized file indexer under their original IDs
when source content/chunks are unchanged. Missing sources remain readable with
`index_pending`, `index_blocked` and `index_error` status; restore the source or
review the blocked record. Legacy vector originals and verified migration backups
remain available for separately reviewed recovery.
It performs no embedding or network requests and does not migrate schemas. Complete
the backed-up source-table migration with the upgraded agent first, then stop the
agent for both preview and application. Set `--install-dir` to the actual directory
used for `aurago.lock`, including a custom `--install-dir` used when starting AuraGo.
An existing regular lock file is required; the command holds that same exclusive
application lock through backup, rehearsal and application.

```sh
go build -o bin/memory-repair ./cmd/memory-repair
bin/memory-repair --db /opt/aurago/data/short_term.db --vector-db /opt/aurago/data/vectordb --install-dir /opt/aurago --plan /opt/aurago/reports/analysis-merge-preview.json
bin/memory-repair --db /opt/aurago/data/short_term.db --vector-db /opt/aurago/data/vectordb --install-dir /opt/aurago --plan /opt/aurago/reports/analysis-merge-preview.json --apply
go test ./cmd/memory-repair
```

The default preview groups only complete, unchunked analysis documents with equal
fact identity and domain. Unknown references, unfinished metadata repair, conflicting
curation or colliding conflict histories remain review items. Archive evidence wins
against automatic unreviewed copies. Protected/permanent IDs survive; multiple such
IDs, or a protected ID that would supersede newer human curation, require review.
Otherwise choose the latest proved human curation, then the lexicographically smallest
ID. Automatic reviews cannot supersede human provenance or confidence.

The preview includes `memory_document_identities`, `memory_archive_identities`,
`memory_archive_cleanup` and `memory_expiry`. Matching document identities are
preserved on the canonical ID. Conflicting identities, different expiry rules
(including one ID without expiry), active copies of an archived identity and
pending archive cleanup require manual review. Historical archive identities
remain at their original IDs after vector deletion. Redundant document identities
and expiry rows are removed only after every redundant vector is confirmed gone.
Unchanged saved plans from older versions remain resumable when the additive
tables contain no new evidence for their IDs.

Application requires the saved plan and creates a consistent SQLite backup, full
vector backup and checksummed manifest under installation `reports/`. It rehearses
every group and repeated application on copies first. Each group then rechecks the
complete vector documents, metadata and references before a SQL transaction transfers
usage counters, activity ranges, logs, curation, episodic references, session
observations, and unambiguous conflict/maintenance references. Original IDs and values
remain in the saved plan and backup. The canonical metadata retains its source,
confidence, protection and effective curation. Missing legacy observation dates are
recorded as observations made during repair; past timestamps are never invented.

After the reference transaction commits, redundant IDs remain archived tombstones.
A durable `memory_analysis_merge.*` journal in `memory_maintenance_meta` drives
conditional, individually verified vector deletions and final tombstone removal.
Deletion also holds the SQLite writer lock and compares unchanged content/evidence.
An interruption or intervening change leaves the group pending and visible. Resume
with the **same saved plan** after reviewing the failure report; committed counters
are never counted again. Retain that plan and its backups until completion. A fresh
preview reports pending journals and cannot replace the original recovery plan.
Completed groups are no-ops on repetition; any incomplete group yields a failure exit
status and a report. Review-only groups remain listed in the saved plan and
application reports.

All artifacts stay under ignored installation `reports/`; symlinked artifacts and
vector trees are rejected. Keep the agent stopped until pending groups have been
reviewed. Local fixture acceptance does not apply this repair to production data.

## Skill mutations

Only persisted agent-origin skills are eligible. Python source is hashed before
the review cooldown and again before execution. Source drift is review-required;
quality review cannot approve changed source for execution. The existing
scan/synchronization path remains responsible for security approval.

Deletion accepts a context and checks cancellation after classification, daemon
stop, lock acquisition, and immediately before the first rename. Once a file
transition begins, it is completed or rolled back consistently. Mutation errors
distinguish not committed, committed, and unknown state. Unknown state retains
recovery files and prohibits automatic daemon restart. A previously running
daemon is restored only when restoration is safe and current permissions still
allow it. Restart, rollback, and registry errors reach the phase ledger.

## Phases and operational issues

The public ledger schema stays compatible. Internally, phase outcomes distinguish
skipped work, processed/deferred counts, and sanitized error codes. Disablement
and not-due checks precede budget and backlog handling. Checked no-work phases
may complete; cancellation, errors, or remaining work are partial. Critical
initialization/persistence failures fail the run. Unfinished phases never imply
success. Skill quality, prompt loading, and the agent loop have distinct phases.

Each phase uses `maintenance|phase|<name>`. Only persisted successful phases
resolve their issue or matching legacy title/reference fingerprints; skipped
phases never resolve failures. Combined helper responses acknowledge summary
and KG persistence independently and retry only the missing part. An absent or
malformed KG field differs from a valid empty extraction.

The final run ledger includes the optional catch-up and precedes the typed,
idempotent `morning_briefing` notification. A recovered helper attempt is retained
as a sanitized phase warning; only an unresolved fallback remains a phase error.
The notification source ID stays bound to the run start timestamp. Background
maintenance does not send chat or Telegram notices directly.

STM consolidation runs immediately after baseline cleanup, before summaries,
weekly reflection, and knowledge-graph work. Its two-minute phase budget also
preserves the existing 90-second tail reserve; the configured message cap still
applies. Bounded batches continue while that budget remains, without requiring
another full request timeout before each claim. A phase deadline releases
unfinished claims without spending a retry. Explicit valid empty fact arrays
complete extraction without creating facts or retrying the same conversation;
missing/null arrays and invalid facts remain errors on both LLM paths.
Direct summaries and consolidation reserve reasoning output within the selected
helper/main provider's output and context limits. Summaries reserve a separate
two-minute entity-extraction window when automatic extraction is enabled.
Conversation extraction and incremental file extraction run in that window before
weekly reflection and the expensive graph reindex/synchronization work, while
preserving the 90-second tail reserve. A missing half of the combined summary/KG
result is retried first; a successfully stored half is not repeated.
Small facts use one document embedding for both the duplicate check and storage;
duplicate identity does not decay with age. The phase deadline reaches embedding
calls, including chunked facts. Cancellation during storage releases archive claims
without consuming retries, while existing ownership checks protect reused memories
during rollback. The maintenance log records extraction and storage durations
separately to distinguish slow model responses from slow embeddings.
For an old conversation backlog, `consolidation.catchup_minutes` can opt in to
another daily consolidation run after the normal maintenance phases and before
the final ledger and morning briefing are stored. The default is `0` (off); values above 60 are capped at
60 minutes. This work uses the same model and `max_batch_messages` cap, stops
when maintenance is disabled or the service shuts down, and releases unfinished
claims without consuming a retry. The normal phase and `consolidation_catchup`
keep separate processed counts, durations and outcomes. The briefing totals include
both passes and explicitly show catch-up progress. Outstanding archive work is
transferred to the final pass so the remaining backlog is counted once; unrelated
deferred phases remain unchanged. Increasing `max_batch_messages` permits more
model and embedding work but does not extend either time budget.
Archived turns keep their internal-origin flag. Internal turns never enter the
consolidation queue or its reported backlog. On existing stores, an additive
migration backs up populated archives before adding the nullable flag; legacy
rows without origin are excluded only when their content identifies a scheduled
trigger, native-call error, raw assistant tool call, or empty assistant
placeholder. Other legacy rows remain eligible for extraction.

The morning briefing reports processed archive messages and extracted facts
separately from the combined work count, and includes unfinished phases with
their deferred counts and sanitized codes. `phase_budget_exhausted` means that
the phase ran out of time; integration checks can pass while maintenance remains
partial. The operational issue count covers all active issues, including earlier
runs and other sources. A large backlog is drained across bounded runs and is
never cleared just to make the report look successful.

For `memory_baseline`, consult the maintenance log: conflict-scan failures record
`memory_conflict_scan` with the underlying metadata, document-read, search or
conflict-write error. The public ledger never includes raw backend error text.

## Scheduling and completed-day summaries

The server owns a `MaintenanceController` even when maintenance is disabled.
Central configuration publication updates the controller without overwriting
previous snapshots. Each active run has a private immutable start snapshot.
Updates replan future work; disablement cancels active work and clears next run.
Runs never overlap. Shutdown waits for maintenance before closing its stores.

Schedules follow local calendar days, including DST: a missing wall time runs
at the first valid instant after the gap, and an ambiguous wall time uses its
first occurrence. The started local day is persisted before automatic execution,
preventing a second run that day after restart or configuration change. Upgrade
initialization considers the latest existing run. The Dashboard reads the same
controller state; disabled `next_run` is empty.

Summary dates derive from the run's local start date. Only journal-containing
days in the last seven completed days qualify. Each run attempts at most three:
yesterday first, then the oldest missing dates. Maintenance inserts never
replace existing summaries, including concurrent writes. Catch-up dates only
generate summaries; current KG extraction executes once. The activity rollup
targets yesterday. Input bounds and the protected tail time reserve still apply;
unprocessed eligible days remain visible as deferred work.

## System backup and restore

The system backup and restore contract is documented in [migration
backups](migration-backups.md), [restore startup and directory
locks](restore-locks.md) and the [API reference](manuals/en/21-api-reference.md),
chapter "Backup". The administrator-only endpoints `POST /api/backup/create`,
`POST /api/backup/import` and `/api/backup/restore-status` create and import
`.ago` archives and report a staged restore; an import answers with its
`restore_id` and `awaiting_confirmation`, and a restore that was applied
reports the status `applied`. The `.ago` format is ZIP-based. Encrypted archives
use AES-256-GCM under Argon2id-derived keys in the chunked `AGO2` stream format;
older `AGOE` archives stay importable. Vault secrets travel only as
`vault_secrets.enc`, and only when a backup password is set.

### Desktop files and projects

A backup also contains the desktop part: every file of the Virtual Desktop
workspace (including the `Apps/` and `Widgets/` folders) and the CYD Creator and
Game Maker projects with their saved revisions. The part is on by default; the
switch **Desktop files and projects** (`include_desktop`) turns it off. The
backup UI shows the expected size before you create the archive.

Included: the files of the workspace, whole CYD Creator and Game Maker project
folders, their saved file contents, and CYD Creator firmware builds when they
still fit into the size budget. The budget is the 1 GiB total of an archive; the
desktop part takes what is left after the other parts.

Left out on purpose, without a warning: the trash, temporary and staging files of
the apps, `.aurago-restore` folders, caches and virtual environments
(`node_modules`, `.venv`, `venv`, `__pycache__`, `.cache`), bundled desktop pets that
still match the shipped files, and the bundled NASSCAD app while its whole folder is
unchanged. Links, junctions and mounted drives are never
followed.

Left out and reported: files over 100 MiB (`too_large`), files beyond the 1 GiB
total (`total_limit`), more than 80,000 entries (`too_many_files`), files that do not fit
the free disk space (`no_space`), files that cannot
be read or change while they are read (`unreadable`, `changed_while_reading`), links
and mounts (`link`, `mount`), names this system cannot store (`name_not_supported`),
projects that cannot be read as a whole (`project_unavailable`), and files that look
like they hold passwords or keys (`secret_no_password`). Without a backup password
these files are left out; a password includes them. The backup is still created.
`GET /api/backup/report` lists the reasons with counts and examples for the last
four backups; the report is kept in memory and is lost on restart.

Temporary archive files live in `<data_dir>/.backup-tmp/` and are cleared at the
next start.

### Restoring desktop files

Nothing is applied before the restart. At the start, AuraGo first unpacks the
desktop files next to the live ones, in `.aurago-restore/<id>/new/` of each
folder, and verifies them. This needs free disk space for the new data; the check
runs at import and again before anything changes. Then the files are swapped in by
renaming:

- A file with the same name is replaced. The old file moves to
  `.aurago-restore/<id>/old/` in the same folder and stays there until the next
  successful restore.
- Files that the backup does not contain stay. Files with equal content are not
  touched.
- A CYD Creator or Game Maker project is replaced as a whole folder; the old folder
  moves to `old/`.
- Projects that the backup does not know keep their folders but do not appear in
  their app. The restore result lists them.
- New or changed apps and widgets in `Apps/` and `Widgets/` need your confirmation
  before the restore, in the category `desktop_apps`.
- If a file would be replaced by a folder (or the other way round), or a link or
  mount lies on the way, that entry is skipped and reported.

A crash during the restore is completed or rolled back at the next start. If an
interrupted restore then finds other desktop folders than it started with, AuraGo
puts the previous files back, reloads the previous configuration and applies the
restore once more in the same start. Only if that fails too does the restore stay
pending.

The import keeps the folder settings of the running instance: the desktop folder,
the Game Maker folder, the CYD Creator and Game Maker databases and the data folder.
If the backup's `config.yaml` names other paths, the running paths stay in effect.

Still left out, even with the desktop part on:

- The Photos, Music and Videos media folders outside the desktop folder. They are not included yet.
- Unfinished CYD Creator builds and caches.
- If the Game Maker folder is set apart from the desktop folder, everything in it that is not a known project.

When a restore brings the CYD Creator or Game Maker database, their `transactions/`
folder moves to `old/`, and automatic cleanup of unknown data (builds, drafts,
blobs, backups) pauses for 30 days. This also applies to older archives.

### Older archives and versions

Archives from older versions restore as before, without desktop files. Projects
that such an archive does not contain are not deleted from disk. If it holds CYD
Creator or Game Maker projects without files, the import shows the warning
`desktop_files_missing`.

An archive with desktop files cannot be imported by an older AuraGo version: it
refuses the archive and applies nothing. Encrypted `AGO2` archives cannot be read by
older versions at all. Newer versions still read `AGOE` archives.

Restore and purge operations take the installation lock `aurago.lock` first and
then `aurago-data.lock` in each configured data directory. A second installation
on the same installation directory or the same data directory is refused.

The encrypted safety copies of a flows purge and of a pre-restore step, named
`.flows-purge-backup-` and `.flows-pre-restore-`, are deleted after seven days.
Recovery directories and their encrypted safety copies never expire. The
`--restore-flows-purge-backup` command restores such a backup and keeps the
replaced database as an encrypted `.flows-pre-restore` file.

# Privacy deletion and retained backups

Deleting a chat permanently removes its conversation, archived copies and session plans, tasks and events. Automatic rotation still archives conversations. The optional **Also delete associated memories** checkbox is off by default. Selecting it removes only memories whose exclusive automatic source can be proven. Shared, protected, manually curated or unclear records remain; the result reports removed and retained items. Raw conversation copies in session-bound graph evidence are cleared even when derived knowledge is retained.

Deleting a contact follows the same default: keep derived knowledge. The People app and Knowledge Center offer an unchecked option to remove exclusively proven contact knowledge. Native address-book deletion keeps knowledge. A deleted source cannot be restored by a delayed synchronization or background run. Partial results identify the completed deletion and incomplete knowledge cleanup; refresh before deciding on another explicit attempt.

Dashboard memory notes expose **Protected** and **Keep forever**. Unlock a protected note before editing or deleting it. Keep forever excludes a note from automatic cleanup. Both flags are rechecked when curation or retention applies a change.

Deletion applies to live stores. Backups can retain deleted data until their normal cleanup. Maintenance retains completed managed memory snapshots for 30 days and preserves at least three complete snapshots. Quarantined files, open migration/repair backups and unknown backups are excluded from that automatic removal. Snapshot storage uses owner-only access; separately retained repair or migration backups require their own reviewed cleanup.


Personality V2 mood analysis and combined mood/emotion narration use the same
provider-aware output limits and the `personality` budget category. Shared turn
batches containing personality output use the same gate and book their whole
physical request once to `personality`, including retries. Batches without
personality output use `helper_turn`. Invalid,
truncated and failed responses with reported usage still count. Missing or
exhausted budget trackers skip generation. If no helper or dedicated V2 endpoint
is configured, the log explicitly records a main-model fallback limited to one
request and twenty seconds; dedicated/helper analysis is capped at sixty seconds.
There is no independent emotion-generation request. Local affect and the shared
persistent emotion state continue to work without an LLM call. Session deletion
and shutdown cancel pending analysis and prevent late personality writes.
