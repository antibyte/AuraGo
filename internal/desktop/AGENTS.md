# Desktop services

## Purpose

Desktop file operations, rooted mutations and local presentation assets.

## Ownership

The Service owns authorization, read-only state, mutation locks and cache invalidation; HTTP adapters delegate these operations.

- Migration backups use `dbutil.BackupSQLite`: owner-only staging and file permissions/Windows ACL, WAL-inclusive copy, sync and atomic publication. Backup failure aborts migration. Keep existing copies; collisions insert a unique suffix before the extension. Restore guidance: `documentation/migration-backups.md`.

## Local Contracts

- Flat and recursive listings and both searches leave out `.aurago-restore` (files a backup restore replaced,
  `restore_folder.go`); a path that names it still opens it. `UnchangedBundledQuick` compares sizes only, for backup
  estimates.

- File listings and reads keep `modified` independent of the optional `created` timestamp. Emit `created` only for a known filesystem creation time. Never substitute the modification time or send a zero date. Verify `TestFileEntryCreationTime`.

- `GeneratedAppCoversFiles` (`service_integrity.go`) is the manifest rule behind cookie-less app tickets: exact app ID, never builtin, a non-nil integrity manifest and every file listed in `Integrity.Hashes`; no manifest covers nothing. Manifests signed on Windows spell subfolders with backslashes: compare through `IntegrityData.lists`, never by a direct map lookup. Content checks stay with `OpenSignedApp` for apps and `VerifyWidgetIntegrity` for widget entry files; `VerifyGeneratedAssetIntegrity` runs both for one path. Verify server `TestDesktopAppTicketServesOnlyPublishedAppFiles`.
- File requests of signed apps go through `OpenSignedApp` and `SignedAppFile.Read` (`service_integrity.go`): they check the manifest signature and hash only the requested file. `OpenSignedApp` takes the request path below `/files/desktop/`; the exact `Apps/<id>/` text is only the fast path, otherwise `appBehindPath` decides by where the file really lies, comparing folder identities (`os.SameFile`) after following links, so letter case, trailing dots, NTFS short names, symlinks and junctions reach the same check. Never compare names instead: on a case-sensitive file system `apps/` is an ordinary folder. A path that exists but cannot be resolved is refused; a missing one belongs to no app. Not covered: hard links, a folder swapped for a link between the check and the file server's open, folders in `Apps/` without a database row, and other spellings of `Widgets/`. Serve the returned bytes and never reopen the path. Remember no result between requests, so a reinstalled app is judged by its own manifest. The whole-app check belongs to `Bootstrap`; a failed file check invalidates the cached apps so the next `Bootstrap` reports the app as broken. Verify server `TestDesktopSignedAppServesOnlyCheckedFiles` and `TestServiceInstallAppAddsIntegrityAndDetectsTampering`. Reading obeys `integrityFileLimit`; a file above `integrityReadAtOnce` is hashed from disk first and kept in memory only when it is the signed one. Verify `TestSignedBigFile` and `TestIntegrityOfHugeFiles`.
- `service_wasbas.go` reserves the `wasbas@1` runtime and random `wbapp-<32 hex digits>` IDs for compiled WasBas installations. Bind updates to the previous signed package under the common mutation lock. Verify the signature and the bytes read at launch. Only the package belongs in `Apps/<id>`. Keep user files in `WasBasData/<id>` across updates and removal. Reinstallation after removal gets a new identity. Check desktop app integrity tests and `TestWasBasInstall` in the server package.
- `app_project.go`: `PublishAppProject` signs and registers the files that are already in `Apps/<id>` and writes none of them. It has the same manifest rules as `InstallApp` (`normalizeAppManifest`), but takes only the fields an author decides: `builtin` or store metadata would switch protections off. It never takes over a built-in or WasBas app, and refuses links. Programs can change the manifest at any time, so permissions that the published version does not have must be in `agreed` (`ErrAppPermissions`), and `AppConsent.Revision` ties the consent to the manifest that was shown (`ErrAppManifest`; empty asks for nothing); `ReviewAppProject` shows both beforehand and changes nothing. Programs also decide what there is to read: everything is read and hashed before `desktopMutationMu` is taken, through one `os.Root` of the folder and within `appProjectMax`, and the lock covers only the registration. That signs exactly the hashes and the manifest that were read, and only while the registered version is still the one the consent was compared with; otherwise the project is read again. Tests, notes, hidden files and package files stay unsigned (`isAppPagePath`), so the desktop does not serve them and they can change freely; a changed page is broken until it is published again. A refusal is an `AppProjectError` with a `Reason` of its own (`manifestError` in `normalizeAppManifest`): Code Studio has a sentence for each in the language of the user, so a new refusal needs a new reason and an entry in `run-codes.js`. Verify `TestPublishAppProject*` and `TestAppProject*`.
- Workspace files that decide about an app, a widget or a signature are read only through `secureReadWorkspaceFile`, `secureHashWorkspaceFile`, `secureWorkspaceFileHasText` or `openInRoot`: regular files only, never waiting for another program, with a limit that also holds when a file grows meanwhile, and hashed as a stream. `integrityFileLimit` must stay at least as high as what publishing accepts. Verify `TestPipesInTheWorkspaceBlockNothing` (not on Windows), `TestIntegrityOfHugeFiles` and `TestFileLimitReader`.
- Every other open of an existing entry through an `os.Root` of the workspace uses `openInRoot` as well. Programs can swap a file for a pipe between a check and the open, often while `desktopMutationMu` is held. To compare the identity of an entry open nothing: `Lstat` is enough. Verify `TestFilesSwappedForPipesBlockNothing` (not on Windows).
- `pet.json` is read within `petFileBytes`, the limit of the pet import, so that everything that can be imported can be read. A larger one counts as unparseable: a bundled pet is repaired, another one is left out. Verify `TestPetManifestLimit`.
- WasBas launchers use the catalog fallback `run` and optional `wasbas_icon_png` metadata. Carry the server-generated thumbnail with its installation revision. The desktop draws automatic artwork for apps without a thumbnail, including legacy JSON shortcuts.

- The Notes index carries the first 256 nonempty Markdown tasks per note in source order,
  the full task count and the file's content version when tasks exist. Keep the Go and
  browser scanners aligned. Previews retain the first 216 and last 23 runes around an
  ellipsis for labels longer than 240 runes. Never use previews as write payloads.
  Verify `TestNotesIndexTaskPreviews` and `ui/js/desktop/apps/notes-index.test.cjs`.

- Beyond's Oracle keeps a single shared village under `desktop_meta` key
  `beyond.oracle.v1`. A missing row previews the first day without writing.
  `oracle_village.go` checks the version, bounds, read-only gate and revision
  before a conditional insert or update. Keep model prose and transcripts out
  of the save. See `internal/beyond/oracle/AGENTS.md` and verify
  `go test ./internal/desktop ./internal/server -run 'OracleVillage|BeyondOracle'`.

- Leafy uses a single versioned plant in `desktop_meta`. `plant_pests.go`
  derives outbreaks, hatching, spotting and recovery from the planted seed
  and biological time. GET stays side-effect free. Keep treatment in the
  revisioned, deduplicated write path. Old v1 saves omit both pest hours.
  Verify `go test ./internal/desktop ./internal/server -run Leafy -count=1`.

- Forma Studio (`forma-studio`, Creative) is a built-in model workbench gated by
  the server's `forma` capability. The Desktop registry owns the launcher and
  the browser modules own model preview and interaction. Forma library, jobs and
  export permissions belong to the Forma server routes.

- The built-in `disk-management` window manages volume assignments through the server and native host service. The File Manager opens published volumes through Desktop storage using typed mount IDs, outside workspace path resolution. See `../diskmanagement/AGENTS.md`.

- AuraGo DynDNS (`dyndns`, category `comms`) is a built-in Start menu app with an app-owned icon. Only the Desktop server holds local update keys. Never serialize credentials to app state or shortcuts.
- SystemGuard is a built-in Start menu app in the developer tools category. Its app-owned icon goes through `logo_path`. The server enforces the admin scan and audit access contract.
- Radar (`radar`, category `system`, `open_maximized`) is a built-in admin LAN scanner requiring capability `radar` (`internal/server/bluetooth_live.go`) with app-owned `logo_path` `/img/desktop-icons/radar.svg`. Keep `radar` absent from `desktopPreferredIconNames` so every theme renders the logo; server routes enforce `virtual_desktop.radar.enabled` and read-only policy.
- TurboFlash is a built-in Development app with its own `logo_path`. The registry exposes the app with its catalog even when hardware grants are disabled. The bootstrap includes `usb_browser_enabled` for server policy projection.
- ESPSDR (`espsdr`, Development) has its own `logo_path` and remains discoverable with hardware grants off. It uses the same browser grants as TurboFlash. Reception and flashing are browser-local. See `../../ui/js/desktop/apps/espsdr/AGENTS.md`.

- Registry initialization publishes readiness only after migration and seeding complete. Failure closes the opening handle and allows retry. An older registry gets a private `.registry-v6.bak` before writes, and its version marker advances after the schema steps and seeds succeed. Looper backs up existing presets and run schema before changes, checks every column addition, and commits preset conversion with its v2 marker. Verify `TestDesktopInitRetriesAfterMigrationFailure`, `TestDesktopRegistryBacksUpBeforeChangingLegacySchema` and `TestLooperPresetStoreMigratesLegacyUserPreset`.

- The Looper state holder and preset store own the run lifecycle. A parked run keeps
  its resume snapshot and its checkpoint: `TryStart` refuses it with
  `ErrLooperPausedRun` instead of dropping it, so a new run may not replace a run that
  waits for a resume. Preset writes check the affected rows and fail with the typed
  `ErrLooperPresetNotFound` or `ErrLooperBuiltinPreset`; a builtin preset stays
  read-only. A finished run whose history write fails keeps its terminal status and
  reports the loss through `NotePersistFailure`, so the run stays visible instead of
  disappearing. Verify `TestLooperRunStateHolder*` and `TestLooperPresetStore*`.

- `ziro_export.go` snapshots only saved KiCad files in a dedicated Shared project
  directory (2048 entries, 32 levels, at most 64 MiB). Relative libraries stay in
  the snapshot; links and special files are refused. One cancellable export runs
  at a time in the fixed KiCad image, network none, read-only root, dropped caps,
  2 GiB RAM/two CPUs/128 PIDs. Unix workers retain AuraGo’s UID/GID so job
  cleanup can remove their files. Cleanup kills/removes the container before removing
  its private job directory. Sources never become container mounts. Verify
  `TestZiroExport*`; worker/image contracts: `../../deploy/docker/kicad-export/AGENTS.md`.

- Pet ZIP and direct-map installs validate every path and destination before writing. Both use `cleanPetRelPath`, reject Windows device/stream names on every OS, duplicate normalized names, file/directory conflicts and linked components. Pin real directories through `os.Root` and publish files atomically; invalid input leaves existing pets unchanged. Keep read-only checks under the mutation lock. Verify `TestCleanPetRelPath*`, `TestInstallPet*`, `TestPetZip*` and `TestPetWrite*` on Windows and Linux.

- `service_workspaces.go` stores protected `desktop.workspaces.layout` in the existing settings table: version, revision, monotonic next ID, 1–8 named ordered workspaces, and cumulative deleted-ID destinations. IDs 1/2/3 are legacy defaults. CRUD and sensitive settings writes (`session.windows`, global/by-space wallpaper) compare an expected revision and advance it atomically. Deletion remaps the latest persisted session and removes only the deleted wallpaper entry in the same transaction. Keep unrelated raw session fields. Generic settings setters cannot bypass this path; conflicts return current state without mutation. Layout metadata is bounded to 64 KiB independently of the 4096-byte wallpaper map.
- `service_wallpaper.go` validates custom workspace-relative image paths at selection and loading. A leading media mount name (`Photos/…`, `Videos/…`, `Music/…`, `AuraGo Documents/…`) selects that mount directory as the read root, so the Gallery can offer its photos as wallpaper; the same `os.Root` walk, symlink rejection and format/size limits apply inside a mount. Reject symlink components and non-regular files; use bounded owned bytes for decoding and serving. Formats: PNG/JPEG/WebP/BMP, matching extension and decoded format, maximum 20 MiB, 8192 pixels per side and 16,000,000 pixels. A full decode is required. Unchanged missing references survive unrelated settings writes, while new or changed references must validate. `BuiltinWallpaperIDs()` supplies the shipped presets to settings validation and the UI asset checks.

- `mutation_observer.go`: every Service method that changes files in the workspace or in a media mount calls `observe` under `desktopMutationMu`, after its last check and directly before the change, and the returned function when the change has ended, also after a failure. `observe` refuses a context from `WithReadOnly`. A new writer without this hook escapes the undo of agent turns and the mode Ask of Code Studio. Seeding, job folders and temporary files stay out. `WithWorkspace` and `WriteRootFile` belong to that undo and are not observed. Verify `TestMutationObserver*`.
- `bundled_backup.go`: `UnchangedBundled` tells the backup which seeded files to leave out: files of bundled pets
  one by one, `Apps/nasscad` only as a whole (an existing `index.html` stops re-seeding). In doubt a file counts as
  changed. A new seeded app or a new file name belongs there too. Verify `TestUnchangedBundled`.
- `WithRequiredDirectory` checks the selected workspace folder under the same mutation lock before each change. A late write must not recreate a folder moved to the trash. Explicit paths without this condition keep their normal parent-creation behavior.
- `git_folder_guard.go`: a change with `SourceAgent` reaches into no folder `.git` and moves, copies, deletes or replaces no folder with one inside, because the settings and hooks there are commands. `observe` asks for every change, which is why it takes the source; pass the real one. Names count in every spelling that a file system takes for `.git` (`fileutil.InGitFolder`), and links are followed first. The user and the server are not restricted. Something that is staged in several steps asks before the first one, as the archives do. Verify `TestAgentCannot*`, on Windows too.
- `content_guard.go`: a context from `WithContentGuard` asks its guard before `ReadFile` and `ReadFileBytes` return a file and before a write replaces one, and before a file, a folder or an app is deleted or an app replaced (`guardDelete`), with the name of the caller and the name on the disk. The rule itself belongs to the host that sets it (Code Studio keeps credentials from its agent). `CheckContent` is for content of a desktop file that comes from elsewhere, such as an index. A new way to read, replace or delete has to ask as well. Verify `TestContentGuard*`.
- Receipt-backed file moves and Trash transitions return opaque one-use receipts, never a path-only inverse. Keep at most 256 pinned file identities for 30 minutes; expiration and service close release handles. Prepare an entire batch before mutation and reject more than 256 entries before the first move. Evict older receipts only when a confirmed replacement receipt commits; a failed attempt preserves existing history.
- Tests get a few words in the place of every bundled file above 64 KB (`assets_source_test.go`), because each new workspace receives all pets and apps, more than 200 MB. A test of the files themselves calls `useFullAssets` and must not run in parallel.
- Undo rechecks readiness/read-only policy, current file identity, rooted source/target, Notes ownership and a free destination under the shared mutation lock. Native no-replace renames must also guard unpinnable legacy link moves; links and authorized replacements receive no receipt. Notes inverses use the Trash service's metadata path. Partial batches return confirmed moves; uncertain outcomes invalidate views without automatic retry or invented receipts. Close, receipt expiration and mutation lock ordering must not deadlock.
- After a successful write, delete or move under `desktopMutationMu`, invalidate receipts that could return a changed folder to Trash across clients. Call `discardTrashRedo(from, to)` outside `fileUndoMu`, including new stream parents before staging. Receipt rotation already holds both locks and uses `discardTrashRedoLocked` after removing its own token. Direct filesystem changes outside the service are not tracked. Verify `TestTrashReceiptProtectsRestoredContents` and `TestDesktopFileStreamProtectsNewParentsBeforePublication`.
- Windows directory moves use `moveWorkspaceEntry` or its locked variant to briefly release descendant handles while both locks are held. Reopen only through the workspace root, verify the same file identity, and discard unverified receipts. Preserve logical undo paths across parent moves. Verify `TestChildReceiptSurvivesParentRename` and `TestParentUndoNeverReattachesReplacedChild`.

- `SearchFilesPage` applies type, RFC3339 modification-time and byte-size filters before paging. Queries are bounded to 256 runes, traversal to 20,000 entries and matching results to 1,000; omitted pages default to 50 and explicit pages cannot exceed 100. Cancellation returns an error; exhausted budgets or unreadable subtrees report incomplete results. The legacy `SearchFiles` entry point retains its 1,000-result contract. Search never descends into symlinks or escapes the workspace.
- Default-app settings are bounded extension-to-app-ID objects. New references must name available built-in or installed apps; unchanged unavailable mappings survive unrelated edits until explicitly reset. Text size accepts only 100/125/150 percent and high contrast is a boolean, both under `accessibility.*`.

- Voxel Territory (`voxel-territory`) is an offline built-in Games app with
  `open_maximized=true`, `/img/desktop-icons/voxel-territory.svg` and no
  capabilities or permission requests. Verify `TestBuiltinVoxelTerritoryApp`.
  The window and runtime belong to `../../ui/js/desktop/apps/voxel-territory/AGENTS.md`.

<!-- pinball:start -->
- AuraPinball (`pinball`, category `games`) is a local built-in app with no capability
  gate. Keep `open_maximized=true` and app-owned `/img/desktop-icons/pinball.svg`;
  its icon key stays outside theme substitutions. Runtime ownership is
  `../../ui/js/desktop/apps/pinball/AGENTS.md`. Verify `TestBuiltinPinballApp`.
<!-- pinball:end -->


- Aura Drift (`aura-drift`, category `games`) is a built-in offline single-player
  racing app with no capability gate and no config switch. Keep `open_maximized=true`.
  Its app-owned icon is
  `logo_path` `/img/desktop-icons/aura-drift.svg`; the `Icon` value `aura-drift`
  is deliberately absent from `desktopPreferredIconNames` and every icon theme
  (as for ECalc and Synth Studio), so every theme shows the logo. App modules,
  locale keys and tests belong to `../../ui/js/desktop/apps/aura-drift/AGENTS.md`.
  Verify `TestAuraDriftAppRegistration` and `go test ./internal/desktop -run TestBuiltinAppsCarryStartMenuCategories`.

- Runenpfad (`runenpfad`, category `games`) is a built-in offline 30-level 2D action-platformer
  with no capability gate. Its app-owned icon is `logo_path` `/img/runenpfad/icon.svg`. Runtime,
  pack validation, upgrades and locales belong to `../../ui/js/desktop/apps/runenpfad/AGENTS.md`.
  Verify `go test ./ui -run TestRunenpfadRegistration -count=1`.

- StarTrader (`startrader`, category `games`) is a built-in offline space trading game with no capability gate. Keep `open_maximized=true` and its app-owned `logo_path` `/img/desktop-icons/startrader.svg`. Its music frame route `/api/desktop/startrader/strudel` is in `internal/server` (`startrader_strudel.go`), not here. Runtime, locales and modules belong to `../../ui/js/desktop/apps/startrader/AGENTS.md`. Verify `go test ./ui -run '(?i)startrader' -count=1`, `go test ./internal/server -run '(?i)startrader' -count=1` and `go test ./internal/desktop -run TestBuiltinAppsCarryStartMenuCategories -count=1`.

- The WebAmp launcher (`music-player`) declares app-owned `logo_path` `/img/desktop-icons/music-player.svg`; keep it visually distinct from the native `audio-player` and preserve their existing icon aliases.

- FindIt is a built-in optional physical inventory app with app-owned artwork at `/img/findit`. Its backend/storage/agent contract belongs to `../findit/AGENTS.md`; its large component atlas never changes the global Desktop sprite grid.

- ECalc (`ecalc`, category `dev`) is a built-in electronics formula app with no capability gate. Its icon is app-owned artwork, `logo_path` `/img/desktop-icons/ecalc.svg`, and its `Icon` value `ecalc` is deliberately absent from `desktopPreferredIconNames` and every icon theme (as for Synth Studio), so every theme shows the logo; adding a themed `ecalc` icon would replace it. Its catalog route is `GET /api/ecalc/catalog` (`../server/AGENTS.md`). Verify `TestBuiltinECalcApp*` and `go test ./ui -run TestDesktopECalc`.

- Storymaker (`storymaker`, category `creative`, `open_maximized`) is a built-in explainer-video app behind the `storymaker` capability (`Requires`, the `storymaker.enabled` switch; the capability case lives in `../server/bluetooth_live.go`). Its icon is app-owned artwork, `logo_path` `/img/desktop-icons/storymaker.svg`, and its `Icon` value `storymaker` is deliberately absent from `desktopPreferredIconNames` and every icon theme (as for ECalc). Its routes are `/api/desktop/storymaker/*` (`../server/AGENTS.md`), its projects live in `Documents/Storymaker/`. Verify `TestBuiltinStorymakerApp*` and `go test ./ui -run TestDesktopStorymaker`.
- SVG Magic (`svg-magic`, category `creative`) requires the `svg_generator` capability. Its app-owned logo is `/img/desktop-icons/svg-magic.svg`. PNG/JPEG Open with uses the normal workspace file path. Export uses the existing Desktop file dialog and conditional file writes.
- Chibi Sensei (`chibi-sensei`, category `ai`) requires capability `chibi_sensei` (feature flag and enabled desktop). Keep `open_maximized=true` and the app-owned `logo_path` `/img/desktop-icons/chibi-sensei.svg`; its `Icon` stays outside the theme icon sets. Verify `TestBuiltinChibiSenseiApp`.

- `WriteStorymakerVideo` is the only desktop write into the read-only `Videos` mount. It takes a slug (`^[A-Za-z0-9-]{1,80}$`) and builds the path itself, `Videos/Storymaker/<slug>.mp4` with `-2`, `-3` on collision. It refuses read-only, checks read-only again under the lock, and needs free space of size plus 64 MiB. It creates `Storymaker` on the first copy and skips `RegisterMedia`. Verify `go test ./internal/desktop -run WriteStorymakerVideo`.

- The Storymaker handoff adds no Service method. Video Studio's `source_path` import opens files below `Documents/Storymaker/<id>/exports/` through `OpenPreviewFile` and copies them into its project. The library copy (`WriteStorymakerVideo`) exists for discoverability only: camera import accepts top-level `Videos/<file>` only, so the handoff never reads `Videos/Storymaker/`. Verify `go test ./internal/desktop -run WriteStorymakerVideo -count=1`.

- Desktop cloud transfers use `StatStoragePath` for fresh rooted metadata,
  `CreateStorageDirectory` for exclusive directory creation,
  `WriteFileStreamConditional` for bounded publication, and
  `RemoveStorageSource` for versioned file / empty-directory cleanup. Preserve
  Notes, managed widget and media-mount restrictions. See
  `documentation/desktop-cloud-storage.md`; verify `TestDesktopStorage*`.

- Archive create/extract use rooted operations and the same read-only/Notes gates as ordinary writes. Preflight every member name, mode, size/count, namespace conflict and existing target before writing; reject escaping symlinks, special files, UNC/drive and traversal names. ZIP stays the default create format. tar, tar.gz, tar.xz and tar.zst can also be created. tar.bz2 and single-file gz, bz2, xz and zst are read-only. 7z, rar, cab, iso, wim and the other host formats, including ext, squashfs, btrfs, xfs, erofs, cramfs and disk images, open only when a userspace tool is on PATH (`7zz`/`7z`, `debugfs`, `unsquashfs`, `btrfs`, `fsck.erofs`, `fsck.cramfs`, `virt-copy-out` or `bsdtar`). Images are never loop-mounted. Host tools write only into a private temp directory. The copy step does not follow directory links, and a hard link whose link count is higher than the names inside that directory is treated as a link. Filesystem images list symlinks and special files and skip them; classic archives reject the whole extract. Tar hard links to an earlier regular file are copied. Repeated directory entries are ignored. Encrypted 7z is refused.
- Archive creation defaults to create-only. `CreateArchiveConditional` may replace a different file under a version precondition. Do not pack the destination into itself. Extraction reuses existing directories only. Check all destinations before publishing and require new files on write. Verify `TestArchiveExistingFileRejectsAllEntries` and `TestFilesSwappedForPipesBlockNothing`.
- Use the source modification time for ZIP and TAR. Undated ZIP entries report no time in listings or previews. Verify `TestArchivePreservesSourceModificationTime` and `TestDesktopArchiveEntryStreamsPreviewableFile`.
- Include directories in ZIP and TAR output, including empty folders. Count both files and directories against `ArchiveEntryLimit`. The workspace root itself is not a member. Reject duplicate source names before publication, including same-name files and folders. Verify `TestArchivePreservesEmptyFolders` and `TestArchiveRejectsDuplicateSourceNames`.
- Archive listing uses the shared 10,000-entry limit and the 500 MiB expansion budget before publishing. Extraction rejects normalized destination type and platform case collisions before any write.
- Archives are opened through `openArchive`: a pipe, a socket or a device with the name of an archive is refused before it is opened. Verify `TestArchivesMustBeRegularFiles` (not on Windows).
- Symlink targets are relative to the opened real destination parent. Workspace HTTP serving permits in-root relative or absolute symlinks only after resolving and checking their final target beneath the workspace root.
- Read actual decoded bytes within budgets. Check ZIP close, file sync and close, and publish each file atomically with Windows replacement retries. Validation failures preserve destinations; unrelated I/O failure does not imply a multi-file rollback.
- Conditional writes, copies and moves check destination versions under `desktopMutationMu` and publish through rooted atomic operations. HTTP edits require observed strong ETags; creation uses `If-None-Match: *`. Existing destination symlinks are conflicts, including dangling links; moving the link entry itself to a new name remains supported. Copies stage the whole tree with count, depth and byte budgets; cancellation preserves the previous destination.
- Pet lookups validate ids against `petIDPattern` and resolve manifest paths (`spritesheetPath`) only as relative, slash-separated paths without `..`, `:` or `\`, through an `os.Root` at `Pets` with every component Lstat-checked (real directories, regular final file, no links). Bundled-pet repair reinstalls only missing files (created with `O_EXCL`) and replaces a manifest only when it cannot be parsed, so customised bundled pets survive; it never writes through a link, and a pet refused for another reason (link, special file, missing custom spritesheet) is logged and skipped. Lookup, listing and repair errors name the pet id or "pets directory", never a host path (the OS error is logged server-side); user `InstallPet`/`DeletePet` errors still wrap OS errors.
- Twenty-seven of the 31 sprite pets have separate bundled entries with subcategory `3d`
  and ordinary OpenPets fallbacks. Their IDs, anatomical kinds and joint counts
  are listed in `assets/desktop-pets/catalog.json`. The four chess King and Queen
  entries (white and black) have no sprite counterpart: they are model-only and
  fall back to their own model-rendered sheets. Each white/black pair is one picker
  card with a Weiß/Schwarz toggle backed by `PetRuntime.modelVariant`.
  `PetManifest.default_description` is set only when the non-empty text exactly
  matches the bundled description for that ID. Do not persist the flag or overwrite
  imported descriptions. Verify `TestPetDefaultDescriptions`.
  The browser maps only the reviewed id/subcategory pairs
  to fixed version-bound 3D assets; this adds no manifest-supplied model URL or
  server-side execution. Preserve the sprite pets and the current active pet.
  Retired MCP, Snoopy, WALL·E and Webbi model IDs stay out of listings even in
  existing workspaces. Bootstrap and active-pet reads resolve those IDs to their
  original sprites without deleting or rewriting workspace files.
- When the server reuses a Desktop service, compare canonical configurations from `NormalizeConfig`; raw paths may be relative and omitted storage paths receive defaults in `NewService`, otherwise later requests can close a healthy live service.
- Windows device names (`validateWorkspaceDeviceNames`, `reserved_names.go`): any segment whose base before the first `.` or `:`, trailing dots/spaces stripped, is `CON`, `PRN`, `AUX`, `NUL`, `CONIN$`, `CONOUT$`, `COM0`–`COM9`, `LPT0`–`LPT9` or `COM`/`LPT` plus `¹²³`, case-insensitive. On Windows (`desktopDevicePlatform == "windows"`, injectable in tests) they are always refused, because such paths are devices there and existence checks are unreliable. On other platforms they are refused only when creating a new entry (the target does not exist: new file, `CreateDirectory`, `CreateSymlink`) and for move/copy/rename/symlink destinations, so an existing `con.txt` or `aux/notes.txt` can still be read, written, deleted and renamed away. `resolveWorkspacePathNoSymlinks` (CRITICAL fan-in) applies the rule for the existing-or-new target; `resolveWorkspacePathNoSymlinksFor(..., destination=true)` and `resolveWorkspaceRenameDestinationNoSymlinkParent` mark destinations. Media-mount move/copy destinations are always checked. `ResolvePath` listing/delete and rename sources stay permissive. Verify `TestIsWindowsReservedDeviceName`, `TestWorkspaceWritesRejectReservedDeviceNames`, `TestDeviceNamesWindowsRefusesExistingEntries` and `TestDeviceNamesLinuxOnlyRefusesCreationAndDestinations` (the existing-entry half of the latter skips on a Windows host).
- `TrashPaths` preflights the whole selection before moving any entry. Notes use `Trash/Notes/<uuid>/<original Notes subpath>` and restore that subpath; a caller cannot override a Notes restore destination. Ordinary Trash restores keep their Desktop default unless a request supplies an existing workspace-relative destination directory. Validate the destination without following symlinks, and reject traversal, Trash and Notes destinations. Reject root/ancestor and overlapping selections. Generic HTTP moves cannot bypass Notes trash transitions; older ordinary Trash entries keep their existing interpretation. Verify `TestTrashRestoreUsesOnlyValidatedChosenDestination`.
- SFTP `root` is `home` (default, paths relative to the remote home) or `filesystem` (absolute, SSH devices only). `normalizeSFTPRemotePath` checks syntax only (traversal, `~`, NUL, UNC, drive letters except a first `/C:` segment under `filesystem`). The SFTP backend applies the system folder rule to the resolved path, on every symlink hop too: `/etc`, `/root`, `/proc`, `/sys`, `/dev`, `/run`, `/var/run` are blocked unless the path is in the remote home (never when the home is `/`); the comparison ignores case and also blocks `/private/etc` and `/private/var/run` (macOS). Changing operations (mkdir, delete, rename, move, copy, upload) also check the real place of the parent folder (`RealPath`), so a linked folder cannot lead a change into a system folder; reads follow links with the remote account's own rights. Listings set `is_link`, and `is_dir`/`size` then describe the target; deleting never follows a link. SMB paths are share-relative and have no such rule.
- SFTP `overwrite`: rename/move default to false, copy/upload default to true. A directory destination is never replaced. Writes follow a last-component symlink and keep the replaced file's permission bits. Upload streams one file per request; fields `device_id`, `remote_path`, `root`, `overwrite` come before `file`.
- Remote file connections are exclusive leases from `remote_files_pool.go`. Guard, strong caller, file access mode, backoff, inventory and vault reads run per request before the pool; reuse needs the same device and keyed target fingerprint. No operation is retried; a cancelled or broken connection is not returned.
- `openFileNoFollow` refuses named pipes, sockets and devices on every system, before and after the open, and opens without blocking on Unix. Folders stay allowed. Verify `TestOpenFileNoFollowRefusesSpecialFiles`.
- On Windows `openFileNoFollow` refuses a symlink at `Lstat`, pins that entry's file ID before opening and refuses a handle that is not the same file; `O_TRUNC` is applied only after that check, so a swap between the check and the open is refused before any truncation (`TestOpenFileNoFollowRefusesEntrySwappedAfterLstat`).
- OpenSCAD renders one export at a time. The probe container `aurago-openscad` mounts no job tree. Its PID 1 traps TERM so idle stop exits cleanly. The legacy `sleep infinity` command on a hardened networkless probe is replaced on reuse after it stops. Inspect reads the redacted command internally only. Each export container is named `aurago-openscad-<jobID>-<export>`, bind-mounts only that job directory at `/work`, uses network `none`, drops all capabilities, sets `no-new-privileges`, a read-only rootfs, and a `/tmp` tmpfs. Cancel kills that container before `renderMu` is released. The OpenSCAD compiler default is the manifest-list pin `openscad/openscad@sha256:147e48525bec392bcf628d7a6d5ea4ccac71b16251952328f86e1061cbf47c37` (`defaultOpenSCADImage`). Config defaults and `config_template.yaml` use that same reference. A configured `virtual_desktop.openscad.image` overrides it. The image user stays the image default.
- OpenSCAD output and save reads use `openFileNoFollow` and reject the file when its size exceeds the configured cap, before hashing. The compiler log uses that same no-follow open, reads at most 6000 bytes, and still attaches to a successful export; a symlink or other non-regular log is a short read error and its target is not included. Job-file HTTP responses set `nosniff` and `Content-Security-Policy` with `script-src 'none'`, and they keep inline disposition unless `download=1`.
- OpenSCAD status and render JSON omit host paths. `max_concurrent_jobs` loads from YAML and the effective queue is 1. One render deadline covers every export in the request.
- `openscad_render` refuses when the virtual desktop is read-only, with the message `virtual desktop is read-only`, before it compiles.
- Dimension and Giger are both theme and wallpaper IDs. They use the existing Black Gloss and Workshop sound sets respectively. Keep the sound allowlist independent from theme IDs.
- Desktop theme ids: `DesktopThemeIDs()` in `themes.go` is the picker order and the allowed `appearance.theme` values (`DesktopSettingDefinitions()` in `types.go`); `DefaultDesktopTheme` (`standard`) is the theme of a fresh desktop. `DESKTOP_THEMES` in `ui/js/desktop/core/theme-runtime.js` must list the same ids in the same order, and `ui/desktop_theme_registry_test.go` enforces it. `light` and `dark` name colour schemes and are never theme ids. Verify `go test ./ui -run DesktopTheme -count=1`.

- `DesktopSettingDefinitions` lists the bundled choices for `appearance.icon_theme` (Papirus) and `appearance.font` (theme default). The corresponding `icons_` and `font_` IDs must reference installed packages on every settings path. Tela and Fluent folder colors persist separately with default `standard`. Check bundled palettes and labels with `TestDesktopAdditionalIcon*`.
- Registry v6 stores installed packages, small descriptors and per-app overrides in `desktop_appearance`. Never unpack archives onto the host. Keep Linux directory/scale handling, bounded in-archive aliases and static artwork validation in `appearance*.go`. Install, remove and reset references transactionally. App removal also clears that app's override. Invalidate the cached bootstrap after commit. Verify `TestDesktopAppearance*` and the registry backup fixture.
- Existing projects own their IDs. On an `icons` or `fonts` collision the registry remembers the built-in alias in `desktop_meta` under `builtin_id.<name>`. Use the service's resolved built-ins for lookup, bootstrap, project publication and deletion. Keep each built-in entry URI stable and never move or re-sign the user's files.
- Match local appearance imports to the pinned catalog by content. Validate bundled app choices against `desktopPreferredIconNames` and private choices against their stored item. Preserve directory order after allocating the image decode budget to coverage before optional large bitmaps.
- The optional catalog accepts only reviewed GitHub revisions with exact sizes and SHA-256. No remote URL from a request, redirects, embedded active artwork or machine-wide font installation. Keep local samples, licenses and limits in sync with `documentation/desktop-icon-themes.md`.

## Work Guidance

- NASSCAD 4.7.0 tracks upstream `c1f3c69f14c17269d3dc387400f13dd57a84fc13`
  after tag `v4.7.0-agpl`. See `scripts/AGENTS.md` for regeneration. Keep the
  signed relative URLs for OpenSCAD, IFC and OCCT. The Desktop monolith embeds
  the pinned Manifold loader source, which creates its worker from a Blob so the
  operation does not fetch a sibling outside the ticket grant. Package the lazy
  scripts, manuals, license files and OpenSCAD build archive in `assets/web-assets.json`.
  CSG probes MEDUSA before changing the scene and uses the bundled Manifold WASM
  worker when the native service is unavailable. Only a successful CSG result
  adds its pre-operation state to Undo; failed operations preserve the scene and
  history. If both engines are unavailable, report the reason and preserve the
  source objects. Undo/Redo remains available when IndexedDB is blocked in the
  opaque workspace: keep its journal bounded in session memory, show that it
  clears when the window closes, and never persist it through another storage
  API or relax the sandbox. Even without IndexedDB, start the non-blocking MEDUSA
  status probe and settle the engine badge before any CSG operation; keep the
  Manifold WASM worker lazy. At narrow window widths, keep the menubar horizontally
  navigable and anchor the Objects panel within the app.
  The NASSCAD browser fixture checks opaque-origin CSG, session Undo/Redo and the
  menu and Objects panel at 1280×720 and 359×640.
- Install the monolithic entry last. Create workspace files exclusively. An
  exact size and SHA-256 match for a known earlier default or recorded managed
  versioned entry selects a side-by-side upgrade under `Apps/nasscad/<version>/`.
  Keep edited entries active. The server and Desktop launcher must recognize
  the same managed paths (base, r2, r3 and r4) and reject unknown revisions.
  Record
  the reserved upgrade directory in `desktop_meta` before writing companions and
  never claim a pre-existing directory. Bootstrap supplies `workspace_entry` for
  the selected installation. Verify `TestSeedNasscad*` and `TestNasscad*`.
- The reproducible NASSCAD email adaptation is shared by `scripts/nasscad-email-adapter.mjs` and `ui/js/desktop/apps/nasscad-email-frame.js`; the provenance input hash includes both. The Desktop wrapper loads that version-bound frame adapter for existing workspace copies as well. Preserve their files and the exclusive-create seeder. Email capture restores native download/picker behavior after its task; cancelled exports must never fall through to a browser download.

- Code Studio's managed image includes GCC, libc development headers and make;
  the runtime probe requires GCC alongside Go, Python and Node. The shared
  sample map seeds `hello.go`, `hello.py`, `hello.c`, `hello.js` and `hello.ts`.
  Existing workspaces with both original samples gain only the missing sample
  files; host and container seeds use exclusive creation and preserve existing
  files and symlinks.
- The managed image also ships `typescript` and `tsx`, so the studio runs
  JavaScript with `node` and TypeScript or JSX with `tsx`. The runtime probe
  requires `node` but not `tsx`: a container without the TypeScript runner keeps
  working for every other language. Verify `TestCodeStudioNodeSampleWorkspace`
  and `TestDesktopCodeStudioNode`.
- A new container gets `CARGO_HOME`, `RUSTUP_HOME` and `PATH` for a Rust in the home
  folder (`CodeContainerRustEnv`), computed from the environment of its image. An image
  with its own Rust keeps it, and `PATH` is never guessed. An older container is not
  replaced for it: `codeStudioContainerEnv` in `internal/server` gives the same
  variables to each process of the user. Verify `TestCodeContainerRustEnv`,
  `TestCodeContainerGetsTheEnvironmentForRust` and
  `TestCodeStudioProcessesFindRustInAnOldContainer`.
- `code_container_open.go` holds what a caller may do to the Code Studio container.
  `OpenContainer` belongs to requests that only read: it may start the container that
  is there, nothing else. `EnsureContainer` belongs to the use of the workspace and may
  also create it, load its image, repair owners and add the examples. Only `Start` with
  `replace` and `Update` replace a container, after the user has agreed, because
  everything outside `/workspace` is lost. `startNeeded` names what stands in the way:
  `stopped`, `missing`, `workspace_folder` or `network`. A container that lacks tools
  of the current image is used as it is, and a step of the preparation that fails is
  only logged. A read-only desktop gets no examples. Verify
  `TestOpenContainerChangesNothing`, `TestEnsureContainerNeverReplaces` and
  `TestStartContainer*`.
- `CodeContainerService.Update` (`code_container_update.go`) is the only way to a newer
  image, and only the user starts it. It loads the image first and ends nothing if that
  fails or changes nothing. It removes the container by the full ID of the exact name
  `aurago-code-studio`, stopped, without force and without its volumes, and it deletes no
  image: if the new container does not start, one with the old image comes back. After
  each failure, and when AuraGo ends in between, the normal start must work. Settings that
  no longer allow the container cancel an update or a start at every point, and what has
  been created by then goes again; others wait for the next container. A new step needs a
  row in the table of `TestCodeContainerUpdate`. Verify `TestCodeContainerUpdate*`.
- Managed probes and workspace scripts use non-login shells to retain the image
  PATH, including `/usr/local/go/bin`. Never rebuild a healthy image because a
  login profile hid its tools. Verify `TestCodeStudioRuntimeRequiresCCompiler`.
- Code Studio acquisitions cache the container ID and perform one targeted
  inspect on ordinary access. Discovery runs only during startup/adoption, repair and
  examples once per start. Docker I/O stays outside the state mutex; the
  lifecycle lock (`code_container_lock.go`) serializes startup/stop while allowing
  concurrent acquisitions. Waiting for it ends with the request, and after ten seconds
  with the reason `busy`; an image loads outside of it. Verify
  `TestWaitingForTheContainerEndsWithTheRequest` and
  `TestRequestsDoNotWaitForeverForTheContainer`.
  Do not retry uncertain writes. A change of settings takes only the state mutex, never the
  lifecycle lock: `FollowSettings` forbids at once what is no longer allowed, and
  `ContainerEnds` (`container_ends.go`) knows which containers still stop, so that the next
  service waits for them (`HasLetGo`), not the page. `Service.HandOverCodeContainer` gives
  the running container to the service for changed settings; without it, `Close` would stop all
  programs because of any Desktop setting. Only a container that the new settings do not
  allow stays behind and stops: network access switched off, another workspace folder or
  another Docker host. Verify `TestCodeStudioContainerSurvivesOtherSettings` in
  `internal/server`. `HoldTerminal` returns an idempotent lease:
  live sessions suspend idle stop, the last release restarts the idle interval,
  and timer generations reject callbacks superseded by activity. Verify
  `TestCodeContainerCachedParallelAccessDoesOneInspect` and
  `TestCodeContainerTerminalLeasesInvalidateIdleCallbacks`. A current idle-timer
  callback may log `reason=idle_timeout` only after Inspect sees the container
  running before the stop request and not running after Docker reports success;
  include only a container reference of at most 12 characters. Do not log a
  success for manual stops, stale callbacks, active leases, known no-ops, or
  unverified results. The log records the timer request and observed transition,
  not exclusive attribution if another actor races the stop. Use the same full ID
  for stop and confirmation. A failed or contradictory inspection keeps the
  last known running state and retries after a full idle interval. Only a
  successful inventory can confirm removal after a failed inspection.
- `virtual_desktop.code_studio.allow_network` defaults false. Off creates the
  container with Docker `NetworkMode` `none`. On leaves `NetworkMode` empty so
  Docker uses its default bridge. The container still has no Docker socket and
  drops all capabilities, then adds only `CHOWN` and `FOWNER` for workspace
  ownership repair. A container whose mode does not match is used by nobody until the
  user agrees to replace it; workspace content stays on the host mount. Status
  reports `network` from that setting until the container is running, then
  from the inspected mode (`none`, `bridge`, or the raw mode such as `host`).
  HTTP status JSON omits `workspace_host_path` and includes `read_only` from
  the desktop grant. Verify
  `TestCodeContainerEnsureStartedCreatesContainerWithNoPortsAndLimits`,
  `TestCodeContainerEnsureStartedCreatesBridgeContainerWhenNetworkAllowed` and
  `TestEnsureContainerNeverReplaces`.

- Desktop authority consists of scopes, readonly and runtime/tool grants.
  `control_level` is retired; old YAML remains readable and normal config saves
  remove that unused key. Never derive permissions from a UI confirmation mode.
- Live readonly changes use `SetReadOnly` and preserve the service/database and
  read clients. HTTP owner contexts carry a revocable final-publication gate.
- SSH/VNC cancellation begins before TCP and handshake; close both transports
  on cancellation and never install a late SSH client. Verify
  `TestDesktopSSHDialCancelsStalledHandshake` and the proxy/RFB suites.
- SSH terminal sign-in (`ssh_prompt.go`): the server sends `auth_prompt` with `code`
  `password` or `question`, `reason` `missing`, `rejected`, `next_step` or empty, and
  cleaned texts (`cleanSSHPromptText`: controls and bidi marks removed, at most 500
  characters each, at most 8 prompts; more ends the login). The browser answers with
  `auth_answer`: `answers` matching the prompts, each at most 4096 bytes, or `cancel`.
  Any other answer counts as cancel. A connection allows 3 password questions and 10
  question rounds over all methods (limits in `internal/remote/ssh_auth.go`); then the
  login fails.
- Cancel ends the login at once as `disconnected` with `auth_cancelled`. No answer in
  time ends it as `disconnected` with `auth_timeout`, also for the host key question.
- Every SSH `error` message has a stable `code` (the `codeSSH*` constants). `message`
  stays English and may keep the technical reason; server text in it goes through
  `cleanSSHPromptText`.
- Typed answers are never stored, logged or put into an error message.
- The handshake deadline (`sshHandshakeDeadline`) is suspended while a question or host
  key prompt is open and re-armed afterwards.
- `sshUpgrader` keeps its own `ReadBufferSize`. Do not drop it: without it a read
  time-out while a question is open cancels the request context and closes the socket
  before the reason is sent.
- Paths without a user return `ssh_interactive_login_required` (409) instead of asking
  (Files tab, remote agent install). `ssh_secret_missing` (409) comes from
  `resolveSSHAccess` when no stored secret exists. Code Studio keeps its own error shape:
  `ErrSSHQuestion` becomes `ssh_auth_failed` (502) with the question text.
- Every SSH dial that checks known_hosts sets `remote.HostKeyAlgorithms`; see
  `internal/remote/AGENTS.md`.
- SFTP mutation JSON `device_id` must match the query ID authorized by the server guard before Vault access or dialing; multipart uploads keep the same query/body consistency check.
- Quick Connect sends that same URL-encoded query device ID for every SFTP write,
  including multipart uploads. Device binding does not add a remote home jail.
- Host Quick Connect serial is an admin-only, disabled-by-default WebSocket
  bridge governed by Desktop readonly and the live serial grant. Open only an
  exact native-enumerator port name; keep frames binary, writes ordered, and
  device bytes out of logs. Its lease is shared with MeshCore and remains held
  until the serial port has closed.
- Retro-Net own entries live in the Desktop setting `retronet.entries`
  (validated by `retronet.ValidateEntriesDocument`, admin-only through the
  settings API). `SetRetroNetHostKey(ctx, dialed, fingerprint)` writes a
  first-contact SSH key into the own SSH entry that was dialed (the server
  calls it only for an administrator's confirmation) with compare-and-set
  under a package mutex, at most 3 attempts so concurrent settings saves are
  never overwritten, and refuses unknown, non-SSH or already keyed entries and
  entries whose protocol, host, port or user no longer equal the dialed ones. `SameHostWebSocketOrigin` is the exported
  strict origin check (empty Origin refused) for server-side WebSocket
  adapters. Verify `go test ./internal/desktop -run 'RetroNet|CompareAndSetSetting|SameHostWebSocketOrigin' -count=1`.

Keep temporary files private and clean them on failure.

- `WriteFileStreamConditional` stages bounded binary media outside the mutation
  lock, then rechecks readonly, path and preconditions before rooted publication.
  Retain the staging folder handle for cleanup across moves. Publish through
  the original workspace path. Empty extractions check a required folder too.
  Its preconditions use `FileWriteState.Version`, not `Data`; nil is create-only.
  Notes and standalone widget HTML keep their content-validating byte writers.
  Verify `TestDesktopFileStream*` for large files, conflicts, cancellation and
  publication revocation. Video Studio uses this path for imports and exports.

## Verification

`go test ./internal/desktop` and server Desktop archive/read-only tests.

### Fritz Deluxe

- Keep `fritz-deluxe` as an independent built-in communication app with `fritz` and `fritzbox` launcher aliases. Availability is independent of the FRITZ!Box agent tools and widget. The server owns operator access and the router profile. Verify with `go test ./internal/desktop` and `TestDesktopFritzDeluxeShellBrowser` in `ui`.

## Child DOX Index

- `pets_assets/AGENTS.md` owns OpenPets sprites, licensing and asset validation.
