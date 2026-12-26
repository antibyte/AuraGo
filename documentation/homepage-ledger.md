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

Open **Blocks** for the element palette and the section library. Click an
element tile to insert it. In a selected free section it lands on a free
spot. In a selected column it goes into that column. Otherwise it goes into
a new free section after the current section. Drag a tile instead to place
it exactly. A ghost at real size follows the pointer and snaps as described
below.

The section library holds 23 ready-made sections in eight categories: Hero,
About, Services, Gallery, Testimonials, Prices, FAQ & contact and Call to
action. Use the category chips or the search field to narrow the list.
Each tile shows a live thumbnail in the page colors and fonts. Click a tile
to add the section after the current one, or drag the tile to a section
boundary. The **+** button between two sections (**Add section
here**) opens the same list at that place. Most of these sections are free
sections with overlapping shapes and icons. They use theme colors, so they
follow the palette of the page.

A structured section (hero, image and text, banner, contact, gallery and the
2 and 3 column rows) keeps its own layout until you change it. Select it and
choose **Arrange freely** in the context menu, the quick bar or the section
bar. The section becomes a free section that keeps its look, and its elements
become free items that you can move. Dragging one element of a structured
section converts the section and moves that element. **Undo** reverts the
conversion.

Drag an element inside its free section to move it. It follows the pointer
at once, and nothing else moves when you drop it. Snapping within 6 screen
pixels aligns its edges and center with the section content edges and center,
the top, middle and bottom of the section, the other elements and equal
gaps. Guides and distance labels show each match. Hold Ctrl (Cmd on macOS) to
pause snapping and Shift to keep the move on one axis. Hold Alt to duplicate:
the copy is dragged and the original stays. Escape, a lost pointer or a
hidden tab cancels the drag. Leaving the window does not cancel it. Hold Alt
while hovering, without dragging, to see the distances from the selection to
the element under the pointer or to the section edges. Drop an element on another free section to move it there,
into a column of a 2 or 3 column row, or close to a boundary between two
sections to create a new free section for it. Each drag is one undo step.
Sections move with the handle in the section bar or with the layers panel.

Select an element to show eight handles. The side handles change the width,
and the height of text follows its content. The corner handles of a text
element scale its font size with its width. Pictures keep their aspect ratio
when you drag a corner. Hold Shift to change it. Shapes and other elements
keep their ratio only while Shift is held. Alt resizes from the center. A
label shows the width and height. The rotation handle turns the element. It
snaps to 0, 90, 180 and 270 degrees when it is within 4 degrees of them, and
Shift turns it in steps of 15 degrees. Drag the bottom edge of a free section
to change its height. The section cannot be shorter than its lowest element.

Click selects the element under the pointer. Shift-click or Ctrl-click adds
it to the selection or removes it again. Drag on empty space to select every
element that the rectangle touches, and press Ctrl+A to select all elements
of the section. Ctrl+G groups the selection and Ctrl+Shift+G ungroups it. A
group moves and selects as one. A click on a grouped element selects the whole
group. A double-click enters the group and selects the single element, and a
further double-click on a text element edits it. Escape leaves the element and
goes back to the group, and a second Escape goes to the section. With several elements selected, the
quick bar and the **Align** menu align them to each other, and **Distribute**
spaces three or more evenly. Ctrl+] and Ctrl+[ move an element one layer
forward or back. Add Shift to move it to the front or the back. Ctrl+Shift+L
locks an element. A locked element cannot be dragged on the canvas. Unlock it
in the quick bar or in the layers panel. Arrow keys move the selection by 1
px, and Shift with an arrow key by 10 px.

Tablet and phone layouts are automatic at first. On a phone, a free section
stacks its elements in reading order at full width. Small items such as
icons, buttons and short labels can stay side by side. Pictures keep their
proportions. Use the device switch in the top bar to check the layout. The
first change to an element on the tablet or the phone (move, resize or rotate)
stores the layout for that device and makes the section manual there. A
message offers undo. To return a section to the automatic layout on the
current device, choose **Back to automatic** in the inspector or in the
context menu. Changes on one device do not move the elements on the other
devices. Use **Visible on** in the inspector or **Hide on this device** in the
context menu to show an element only on some devices. An element has to stay
visible on at least one device.

Fit (the default) fits the page into the window and never enlarges it above
100 %. The zoom menu offers 50 %, 75 %, 100 % and Fit. Zoom in and out step
through 25 % to 200 %. Ctrl with the mouse wheel zooms at the pointer. Hold
Space and drag, or drag with the middle mouse button, to pan.

Select words on the canvas to open the formatting bar. Apply bold, italic,
underline, color or a link. Use Ctrl+B, Ctrl+I, Ctrl+U and Ctrl+K for the
keyboard shortcuts. Clear the link field to remove a link. The reset button
in the bar clears formatting for the selected text.

Open **Layers** to see the page as a tree of sections, columns, groups and
elements. Double-click a name to rename it. The eye and lock buttons hide an
element on the current device or lock it. Drag rows to reorder them or to
move them into another container. Select a block and use **Copy** and
**Paste** to reuse it across pages in the same editor window. **Paste style**
keeps the destination content. Ctrl+C, Ctrl+V and Ctrl+Shift+V work outside
text fields.

Select a section, an element or the page to open its properties in the
inspector. Select the page settings to change the title, description,
language, palette, body font, heading font and width. Number fields accept
typed values, the arrow keys and scrubbing on their label. Sliders show their
range and unit. An empty field means automatic, and **Mixed** means that the
selected elements differ. Color fields open a popover with the theme colors,
the colors already used on this page, a hex field and the native picker. A
fill can be a gradient: set the second color and the angle. **Shadow depth**
offers none, soft, medium and strong. **Border and effects** also holds the
border, glass effect and opacity. **Typography** offers font, weight (300 to
900), capitals, size, line height and letter spacing.

Shapes come in nine kinds, from rectangle to wave. Icons come from a built-in
subset of the Lucide icon set. For pictures, **Aspect ratio** offers
automatic, square, portrait, wide and landscape. Set the focal point with the
sliders or with **Set on canvas**. Then drag the point in the picture, or use
the arrow keys (Shift for 10 steps). Enter confirms and Esc cancels. **Mask**
crops a picture to a circle, arch, blob or hexagon, and **Filter** offers
grayscale, sepia, warm, contrast and soft. Hover effects (lift, grow, glow,
dim) and entrance effects (fade, rise, from left, from right, zoom) are CSS
only. They work in the exported page without scripts. Check the phone preview
to keep the subject visible in a narrow crop.

**Spacing and borders** holds the column proportions, gaps, vertical
alignment (top, center, bottom or equal height), side padding, border and
shadow. Use **Mobile and tablet** to change size, padding, visibility and
stacking. Phone rules apply up to 640 pixels of page width and tablet rules up
to 960. Hidden content is still part of the public file.

Select a banner and choose **Center** under **Layout** to center its title
and button. A centered banner alone in a column also sits halfway down the
row when another column is taller. **Space apart** restores the original
side-by-side layout.

Select a picture and choose **Choose image** in the inspector, or **Replace
image** in the quick bar or the context menu. The image picker has three
sources. **Upload image** takes a PNG, JPEG or WebP file, or a file dropped
on the dialog. The file may be up to 24 MiB. The editor turns phone photos
upright, resizes the picture to at most 1500 pixels and stores it as WebP.
**Images from this server** lists pictures from the server's own generated
image and download folders. Search them or load more, and pick one.

**Create with AI** appears in the picker when you fill or replace an image
place and image generation is configured. Describe the image and click **Generate image**.
Only this action sends the description to the configured provider. Charges
may apply. The image and prompt are saved in the gallery. Review the preview,
enter the public alternative text and choose **Insert image**. Cancel or undo
leaves the gallery copy intact. The website embeds the compressed image and
its alternative text. It contains no gallery link or prompt. File uploads
work independently.

Hero and image and text sections can use their picture as a background with
adjustable shading (**Background image** and **Darken image**).

Use Preview and the device controls to check the layout. Use Ctrl+Z to undo,
Ctrl+Shift+Z or Ctrl+Y to redo and Ctrl+S to save. The first save creates a
managed site with an `index.html`. Use **New subpage** to start a blank page,
copy the navigation and footer or duplicate the current layout. These
copies are independent. Check the links on each copy.
Link buttons to another page, an anchor, a web address, email or telephone.
Replace the sample contact addresses and check the links before publishing.
Saving records project revisions. Publishing remains a separate action.

The editor needs no model or running container. Saving to the registry needs
an enabled Homepage workspace and Desktop write permission. You can also
download the current page as standalone HTML and reopen it in the builder.
Open **Checks** for the current page or choose **Check website** to include
the other saved pages. Select a finding to jump to it. Checks cover the page
title and description, exactly one main heading and no skipped heading level,
duplicate or invalid anchors, missing image descriptions, icon links without
a label, placeholder images and example links, local destinations, basic text
contrast, text under 12 px on the phone, elements outside the visible area and
images above 400 KiB. To replace the sample contacts in a template, enter
your email address in **Checks** and choose **Replace the example link**. This
updates the current page's sample links and matching email labels together.
You can undo the change in one step. Review image backgrounds and test
external links yourself.

Choose **ZIP** to download the current draft and the other saved builder
pages together. Extract the archive and open `index.html`. The editor reads
up to 300 top-level pages totaling 64 MiB. An unreadable or externally
modified page stops the export. No project files are overwritten.

Drag a picture from the file manager onto an existing picture to replace it,
or onto a free spot or section boundary to create an image block. Review the
alternative text after each replacement.

Pictures are stored at the size they need. Uploads are resized and encoded
before they are embedded, and the page size meter shows the page against the
2 MiB limit. Keep each complete page within that revision limit. When the
pictures add up to more than about 300 KiB, or the page is over half its
limit, the checks panel offers **Optimise images** (German: "Bilder
verkleinern"). It re-encodes the pictures on the page to the size they are
shown at and reports how much was saved. The embedded editing data is public,
so keep sensitive information out of every field.

New images, including pictures that are dropped or pasted, start with empty
alternative text. The checks panel asks you to fill it in. The file name of a
dropped picture is not published.

Only pages created in this editor can be reopened for visual editing. Other
sites and externally changed files are protected. If a save reports a
conflict, download the draft before reloading the project. Open that download
to continue in a new site. Closing with unsaved changes asks for confirmation
first. The recovery copy described below stays until you save or discard it.

Studio keeps unsaved work in this browser for up to 30 days. It writes a
nonempty new page or import immediately and saves further edits after about
1.5 seconds or when switching pages. It keeps up to 20 drafts, protecting
open editors from cleanup. Unsaved subpages appear in the page selector
with an **Unsaved** label. Selecting one or reusing its filename reopens it.
Save it before including it with the other pages in an export or publication.

When a local draft differs from the saved page, choose **Restore** to edit it
or **Discard** to remove that draft. Starting an edit dismisses the offer and
keeps the previous draft. If the saved page has changed or the draft's
original version is unknown, **Open as a new site** makes an independent
copy. Saving that copy leaves the original website intact.

### Keyboard shortcuts

Press **?** in the editor to see every shortcut, grouped by selecting, moving,
editing, arranging and page view. The most important ones are:

| Keys | Action |
| --- | --- |
| Click, Shift+click | Select, add to or remove from the selection |
| Drag on empty space | Select several elements |
| Enter, double-click | Edit the selected text |
| Escape | One level up (element, section, page), then deselect |
| Arrow keys, Shift+arrow keys | Move the selection by 1 px, or 10 px |
| Alt+drag | Duplicate while dragging |
| Ctrl+D, Ctrl+C, Ctrl+X, Ctrl+V | Duplicate, copy, cut, paste |
| Ctrl+Shift+V | Paste style |
| Ctrl+G, Ctrl+Shift+G | Group, ungroup |
| Ctrl+], Ctrl+[ | Bring forward, send backward (with Shift: to front, to back) |
| Ctrl+Shift+L | Lock or unlock |
| Ctrl+A | Select all elements of the section |
| Alt+Up, Alt+Down | Move the section or block |
| Ctrl+B, Ctrl+I, Ctrl+U, Ctrl+K | Bold, italic, underline, link on selected text |
| Ctrl+Z, Ctrl+Shift+Z, Ctrl+Y | Undo, redo |
| Ctrl+S | Save |
| Ctrl++, Ctrl+-, Ctrl+0 | Zoom in, zoom out, fit |
| Space and drag | Pan |
| Delete | Delete the selection |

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
key is trusted by the AuraGo service account. Allow enough space for a
second copy of the upload. AuraGo uploads and verifies temporary files before
activating any of them. Existing files require the server's POSIX rename
extension. Each file switches independently, with the root `index.html`
last. A disconnect during activation can leave a mixture of complete old and
new files. A lost connection can also leave temporary `.aurago-*.tmp` files.
If the result is unconfirmed,
check the provider before retrying. A site may already have been created.

### Studio chat and design selection

A site change takes effect after Studio loads its details. If it fails, the
previous site stays selected for chat, design, history and preview. Select
the desired site again to retry.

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
The static preview resolves root-relative image candidates and CSS assets
within the project. If a provider has multiple targets, use the additional
selector to switch accounts or environments. Studio initially prefers
production and keeps your choice across refreshes for that site. Preview
selection is independent of the publishing destination. A stored cloud URL
alone does not establish reachability. These reads never publish a website.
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
