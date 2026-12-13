# Managed websites

AuraGo stores website identity, provenance, locations, change reasons, revisions,
deployment targets and observations in data/homepage_registry.db (or the
configured sqlite.homepage_registry_path). Homepage Studio and the agent use the
same persistent inventory. Disabling the Homepage container runtime does not hide
existing inventory or disable its registry lookup tool.

## Find a website

The homepage_registry tool provides:

- overview: complete inventory with limit/offset pagination and optional query.
- get_site: detail by internal id or project_dir, including local availability,
  provenance, deployment targets, current revision and recent events.
- list_events: changes and reasons for id, with limit/offset pagination.
- discover_workspace: read-only candidates with index.html or package.json.
- adopt: register an existing project_dir with an explicit reason.
- relocate: bind an existing id to an existing new project_dir with reason,
  preserving history. This changes the known location, without moving files.
- audit_revisions: credential-like filenames in legacy revisions, never values.

The internal numeric ID remains stable. Project paths are workspace-relative;
the workspace root is pinned when the project is first managed. Configuration
changes cannot silently reinterpret an existing project in a different folder.
For nested paths the longest registered directory boundary wins. This applies to nested registrations that already exist; new nested registrations are rejected. Metadata updates
cannot move a bound project; use relocate, serialized with workspace mutations.
Provider site_id/project_id fields are distinct from managed_site_id.
The workspace root itself is intentionally not a new project.

Provenance distinguishes agent_created, adopted and unknown. Legacy dates,
actors and reasons are not invented. Missing local directories and archived
entries retain their known locations and history. Registry delete archives a
record rather than cascading its history. The agent's `homepage_registry` delete
only archives; permanent deletion is available only to the user in Homepage
Studio (see below).

## Site boundaries and identity

A new `project_dir` that is an ancestor or a descendant of another active local
site is rejected, and the error names that site's `managed_site_id`. Sibling
folders are fine. `adopt` and `relocate` apply the same check. On Windows and
macOS, a case variant of a registered `project_dir` resolves to that site and the
registry spelling is used; Linux matches exactly. Auto-derived site names that
collide receive a `-2`, `-3` ... suffix.

An operation that auto-registers a new site (for example `write_file` into a
folder no site owns) returns `"site_created": true` with a warning. Operation
results can carry a `warnings` array. Agents check these and retry with the
intended `managed_site_id` when the path was a typo.

An unknown `managed_site_id` returns `managed site N not found; list sites with
homepage_registry overview`. A remote-only site has no local folder, so combining
its `managed_site_id` with a file path is an error; attach a local folder with
`relocate` first, or omit `managed_site_id`.

## Change recording

Every agent Homepage mutation requires a short reason describing its purpose.

### Project libraries

Ask the Homepage Studio agent to use Bootstrap, Alpine.js, htmx, Chart.js,
Swiper, Three.js, or Tailwind CSS on a selected site. The agent installs a
versioned copy under `vendor/` in the public asset directory and links it from
the site. This is the project root for plain HTML, `public/` for Vite, Next.js,
Astro and Nuxt, and `static/` for SvelteKit. The installer uses those standard
directories. Installing a newer release leaves older URLs available.

The six browser libraries come from jsDelivr and are checked against the
version's file sizes and SHA-256 hashes. Tailwind uses the official npm CLI in
the managed Homepage container and publishes only compiled CSS. Ask the agent
to recompile after changing Tailwind classes, then refresh or republish the
site. The installed files are served by the website after publication. A
third-party preview host needs to allow CORS for browser modules when opened
inside the Studio's sandboxed preview.

Installation uses the existing Homepage mutation journal. Downloads require
the agent's network permission. Tailwind also requires a running Homepage
development container with Docker write access and Homepage container management.
All focused tools accept it. Missing reasons fail before execution. System
lifecycle calls supply their known trigger.

The common execution boundary writes intent before filesystem/provider effects
and then records actual changes, revision and final outcome. It covers file
editors, scaffold, dependency install, build, workspace commands, Git, restore
and publication. Exec requires project_dir and starts there; other known sites
and newly discovered projects are observed after workspace commands too. Discovery
skips folders that would break site boundaries and reports a warning.

Related events share operation_id. Outcomes distinguish success, failure,
partial effects and uncertainty. Failed commands can still create revisions.
Uncertain results carry retry_safe:false and must not be blindly replayed.
Unfinished intents become explicit unknown outcomes after restart. Deployed events
recorded inside an operation carry that operation's operation_id and actor.

`ledger_updated: true` confirms that the attempt was recorded, including a failed
attempt. It does not report a successful file edit or deployment; use `status`
and the recorded outcome, then verify the resulting file before publication.

For targeted text changes use `homepage_file` with `operation: "edit_file"` and
`sub_operation: "str_replace"`, `str_replace_all`, `insert_after`, `insert_before`,
`append`, `prepend` or `delete_lines`. Replacement uses `old`/`new`; insertion
uses `marker`/`content` and requires the marker to match exactly one line. Docker
file reads and edits transfer complete files up to 2 MiB and reject incomplete,
non-regular or oversized inputs before writing. `write_file` also requires
complete content up to 2 MiB and rejects empty writes. Archive uploads assign
files to the configured container user so later edits can write them directly.
An upload also corrects ownership when replacing an older root-owned file;
untouched legacy files may still need a project-scoped ownership correction.

File operations accept Unicode filenames, spaces and Next.js route folders
(`(group)`, `[slug]`, `[[...slug]]`, `@modal`). Paths stay workspace-relative;
traversal, controls and shell operators remain blocked. Segments cannot start
or end with whitespace. This does not change the separate project ID rules.

Ordinary changes do not require duplicate log_edit/add_history calls. History
notes remain useful for decisions, questions and additional explanations.
Externally observed changes retain unknown original reasons. Deleting a history
note requires a reason and records a `history_deleted` event (history id, entry
type, a 120-character excerpt, reason and actor); add and update record no such
event.

The agent inventory is a required request-local prompt addendum independent of
reuse hints, including stable/prepared prompts and minimal loops with the
relevant scope. It refreshes for every physical model request. Active-session
projects take priority in the compact context; paginated tools expose the rest.
The required preview is bounded after external-data escaping. Names, paths and
reasons may be shortened in the preview; get_site/list_events retain full values.
Preexisting scaffold files are snapshotted with unknown original provenance
before initialization; they never become newly agent-created history.

### Build a website without the agent

Open **Page builder** in the Homepage Studio toolbar. Start with a blank
canvas, choose Portfolio or Services, or select **Explore 20 templates**.
You can reopen **Templates** from the block library. Search by topic or
filter by one of six categories. Select a thumbnail to preview the full
page on desktop or phone. Browsing leaves your draft untouched.

Select **Use template** and confirm before replacing existing content.
Undo restores the previous page in one step. The images are bundled with
the editor and embedded in the exported page. No AI provider is needed.
Edit the blocks and change the sample contact links, dates and prices
before publishing.

Drag a block to the insertion line
or click its tile. For a multi-column layout, drop content into a column or
select its numbered slot and click the next block. Use the handle to reorder
blocks, or use the arrow buttons. Click the text on the page to edit it.
The properties panel changes spacing, colors, links and images. Select the
page settings to change the title, description, language, palette, body
font, heading font and width.

Select words on the canvas to open the formatting bar. Apply bold, italic,
underline, color or a link. Use Ctrl+B, Ctrl+I, Ctrl+U and Ctrl+K for the
keyboard shortcuts. Clear the link field to remove a link. The reset button
in the bar clears formatting for the selected text.

Open **Outline** to find and reorder sections, including content inside
columns. Select a block and use **Copy** and **Paste** to reuse it across
pages in the same editor window. **Paste style** keeps the destination
content. Ctrl+C, Ctrl+V and Ctrl+Shift+V work outside text fields.

Expand **Typography** to choose a heading level, type size and spacing.
Use **Image** to crop and adjust the horizontal and vertical focal points.
Check the phone preview to keep the subject visible in a narrow crop.
Hero and split sections can use the image as a background with adjustable
shading. **Spacing and borders** includes column
proportions, gaps, vertical alignment, inset, border and shadow. Use
**Mobile and tablet** to change size, padding, visibility and stacking.
Phone rules apply up to 640 pixels of page width and tablet rules up to 960.
Use the outline to select a section hidden at the current width. Hidden
content is still part of the public file.

Select a banner and choose **Center** under **Layout** to center its title
and button. A centered banner alone in a column also sits halfway down the
row when another column is taller. **Space apart** restores the original
side-by-side layout.

If image generation is configured, select a hero, image, image-and-text
block or gallery slot and choose **Create with AI**. Describe the image and
click **Generate image**. Only this action sends the description to the
configured provider. Charges may apply. The image and prompt are saved in
the gallery. Review the preview, enter the public alternative text and
choose **Insert image**. Cancel or undo leaves the gallery copy intact.
The website embeds the compressed image and its alternative text. It
contains no gallery link or prompt. File uploads work independently.

Use Preview and the device controls to check the layout. Use Ctrl+Z to undo,
Ctrl+Shift+Z to redo and Ctrl+S to save. The first save creates a managed
site with an `index.html`. Use **New subpage** to start a blank page,
copy the navigation and footer or duplicate the current layout. These
copies are independent. Check the links on each copy.
Link buttons to another page, an anchor, a web address, email or telephone.
Replace the sample contact addresses and check the links before publishing.
Saving records project revisions. Publishing remains a separate action.

The editor needs no model or running container. Saving to the registry needs
an enabled Homepage workspace and Desktop write permission. You can also
download the current page as standalone HTML and reopen it in the builder.
Open **Checks** for the current page or choose **Check website** to include
the other saved pages. Select a finding to jump to it. Checks cover page
metadata, a single main heading, example images and contacts, missing image
descriptions, local destinations, basic text contrast and file size. Review
image backgrounds and test external links yourself.

Choose **ZIP** to download the current draft and the other saved builder
pages together. Extract the archive and open `index.html`. The editor reads
up to 300 top-level pages totaling 64 MiB. An unreadable or externally
modified page stops the export. No project files are overwritten.

Drag a picture from the file manager onto an existing image to replace it
or onto an insertion line to create an image block. Review the alternative
text after each replacement. Select **Equal height** in a multi-column row
to line up the buttons on cards of different lengths. Uploaded
PNG, JPEG or WebP images are resized and embedded. Keep each complete page
within the 2 MiB revision limit. The embedded editing data is public, so
keep sensitive information out of every field.

Only pages created in this editor can be reopened for visual editing. Other
sites and externally changed files are protected. If a save reports a
conflict, download the draft before reloading the project. Open that download
to continue in a new site. Closing without saving discards in-memory edits.

### Publish a website from the page builder

Choose **Publish**, select a service and review the included pages, warnings,
account and destination. The final **Publish** saves the active draft if needed
and sends all reviewed builder pages, including embedded images. Other workspace
files stay local. The ZIP limits apply. A changed page or destination stops the
upload. A saved draft remains available even if the transfer fails.

Publishing requires a writable Desktop administrator session, an enabled
Homepage workspace and permission to deploy with the selected service. Configure
credentials in Settings. Existing destinations can be overwritten and preview
links can be publicly accessible.

| Service | Choices and prerequisites |
| --- | --- |
| Netlify | Choose an existing site or enable site management to create one by name. Select production or a draft preview. |
| Vercel | Use the configured `default_project_id` or, with no bound project, enable project management to create one. Configure the team ID for team deployments. Select production or preview. The CLI uses the managed Homepage development container. |
| here.now | Give a new site a display name and let the service assign the address, or select an existing site in the configured account. |
| SFTP | Enable Homepage deployment and configure host, port, user, path and a key or password. Matching files are overwritten. Other files on the server remain. Check the website on the server after upload. |
| Local server | Enable the Homepage web server. The selected site replaces the current Caddy publication at the configured address. |

Vercel and Caddy require writable Docker access and Homepage container
management. To update a newly created Vercel project later, bind its returned
`prj_` ID in the Vercel settings. For SFTP, make sure the server's SSH host
key is trusted by the AuraGo service account. If the result is unconfirmed,
check the provider before retrying. A site may already have been created.

### Studio chat and design selection

Homepage Studio chat sends the selected site's `managed_site_id`. The agent is
told to work on that site and to pass `managed_site_id` on its calls. Selecting a
design for a project in Studio runs as the journaled operation `apply_design`
(actor `user`, source `homepage_studio`) with a known reason and a revision. The
agent cannot call `apply_design`; it writes `DESIGN.md` with `write_file` instead.

### Archive, restore and delete in Studio

Archiving a site in Homepage Studio sets its status to archived. Its files,
locations and history are kept, and the events `site_archived` and
`site_restored` record the change with actor `user`. Restore is refused when an
active site now lies inside or around the archived site's folder.

Delete is available only to the user in Homepage Studio; the agent has no delete
operation. It permanently removes the site's project folder in the workspace and
every registry row of that site: revisions with file snapshots, events, history
notes, deploy targets, deployments, remote observations and state. It cannot be
undone. Pages already published on Netlify or Vercel stay online. Delete is
refused when another registered site (any status) lies inside or contains the
folder, including spellings that name the same folder on Windows (case, trailing
dots or spaces), or when the folder is outside this workspace. If the folder cannot
be removed, the registry entry is left unchanged. Because the site's own events
are removed, the deletion is recorded in the AuraGo log rather than in the ledger.

## Deployment and observation

Homepage Studio distinguishes a running container from an available website.
The status response's `local_preview` checks the configured local HTTP root,
reports its HTTP status and saved project directory, and rejects empty or invalid
documents. When the selected website has no available local publication, Studio
can show its static output as **Project preview**. This works with a plain HTML
project or an existing static framework build. It needs no running web server or
new publication. If neither source is available, Studio shows guidance. Refresh
checks again and restores the publication preview when it recovers.
Website selection and deployment provider scope the preview URL; a stored cloud
URL alone does not establish reachability. These reads never publish a website.
The "Publication unconfirmed" badge means the ledger has no confirmed publication
for the current version. It does not prove that no copy exists on an external host.

Local publication keeps Caddy configuration, proxy routes, restart state and
snapshots in a sibling directory named `<workspace>.aurago-publication`. AuraGo
needs write access to the workspace's parent directory. Caddy mounts the
filtered snapshot read-only at `/srv`. Restart restores the saved snapshot and
checks its index hash. A failed activation restores the previous protected
publication. Retained snapshots under `published/` require reviewed cleanup.

On upgrade from in-workspace publication storage, AuraGo stops the old Caddy
container. Publish the project explicitly once to create the protected snapshot,
then start any dev servers again to recreate their proxy routes.

Static verification checks complete bounded HTML (up to 2 MiB), article balance,
truncation markers, expected index SHA-256 and critical assets. Vercel checks
production aliases after assignment. Provider readiness, login pages and HTTP
200 alone do not establish content identity. Verification metadata retains the
expected/observed document hashes and checked URL. Failed verification after an
upload keeps the provider locator and `retry_safe:false` as a partial outcome;
it never updates a successful live target. Framework-source output is not hashed
against its source HTML. Publication payloads and artifact manifests exclude
private development state and backups; `.well-known` remains public.

Each publication keeps provider IDs, URL, source revision and artifact hash when
available. Account/environment distinguish targets, including simultaneous
preview and production. Immutable deployment URLs remain distinct from aliases.
Draft/failed/unverified attempts never become verified live sites.
Native here.now mutations share the operation journal. A duplicated website gets
its own managed ID, agent_created provenance and a link to the source ID; remote-only
sites retain provider locators without an invented local folder.
Temporary Cloudflare targets become inactive when their publication closes. A quick
tunnel with `project_dir` requires `reason` and is journaled as the Homepage
operation `tunnel` (source `cloudflare_tunnel`); its `quick_publication_requested`
and `deployed` events share the operation_id.
Stopping development does not imply stopping a separate Caddy deployment.

The reconciler starts with the server even if Homepage is initially disabled.
Each pass checks current configuration under its lock. It runs at startup and
every 15 minutes; local state is additionally observed before mutations.
Observation streams file hashes and metadata without retaining file contents or
building revision previews. Changed files still pass the complete revision
credential checks before any content is stored.
Revision saves also compare full file hashes and modes before reading revision
contents. Unchanged saves return without generating previews; changed saves keep
the complete content checks.
Missing project directories and legacy entries that name individual files remain
in inventory as unavailable, with `local_changed` and a location explanation.
Reconciliation preserves their revisions and last known file state, records each
state transition once, and resumes when the directory returns. Managed project
creation (`init_project`) refuses a target directory that already exists and is not empty, or that exists as a file; empty or missing directories are accepted. The error suggests a new name or editing the existing site and names its `managed_site_id` when registered. Remote-only sites are excluded from local
directory reconciliation.
Remote availability describes the last observation, not permanent liveness.
Public observations use strict DNS-pinned SSRF protection. Explicitly configured
local/Caddy/SFTP origins permit bounded same-origin redirects.

Additive HTTP interfaces:

- GET /api/homepage/sites
- GET /api/homepage/sites/{id}
- GET /api/homepage/sites/{id}/events?limit=20&after=0
- POST /api/homepage/sites/{id}/reconcile

## Revision safety and upgrades

Revision content excludes credential-like paths and generated artifact
manifests. Hashing streams large files. Content is bounded to 2 MiB per file
and 64 MiB per scan, with at most 10,000 inventoried files. Missing, sensitive
or incomplete content is never silently restored. Historical reconstruction
uses the complete revision chain in stable ID order.

Restore validates the desired state before writing, preserves unknown external
files and records a new revision. Complete temporary preimages protect affected
files; a partial failure returns the recovery backup path. Rooted atomic file
replacement keeps individual writes complete. Empty and binary files use bytes.
Permissions-only changes are revisioned and restored too. Restore preflights
nonlocal paths, symlinks and file/directory conflicts before changing any file,
and honors cancellation between writes and at atomic replacement. Legacy
sensitive content is neither copied into new revisions nor written by restore.

Schema upgrades create a pre-migration backup of the underlying SQLite file
(including URI-backed paths), with private permissions set before copying.
They preserve deployment foreign keys and advance PRAGMA user_version transactionally.
Backups can contain legacy sensitive material and require restricted handling.
Schema v2 merges duplicate project directories only after v1 has assigned target
keys. Targets merge only when both provider and target key match; distinct
preview/production targets keep their IDs and deployment/observation links.
The entire migration rolls back if merging or foreign-key verification fails.
An already migrated v2 registry is not rewritten. If an older migration lost a
target, compare a copy of the current registry with its `.homepage-v2-*.bak`
backup before a targeted recovery. Replacing the whole database would discard
newer events, revisions and deployments; missing identities cannot be inferred
reliably without the backup.
There is no automatic pruning of delta revisions: retention needs verified
checkpoints before old deltas can be removed.

## Verification

Homepage regression tests cover migration and backup contents, multiple targets,
partial commands, restart recovery, credential exclusion, safe restore, nested
identity, workspace pinning and more than 1,000 revisions. Rendered-prompt tests
verify independence from reuse policy. Live provider publication and deployed
restart acceptance remain separate from local fixtures.
