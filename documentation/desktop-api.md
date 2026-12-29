# Desktop HTTP and SDK contract

Desktop authorization combines the authenticated browser session or token scope,
the current Desktop policy, and the integration's own permissions. An app's SDK
manifest permissions are additional requirements. None overrides readonly.

## Readonly and invocation lifetime

`virtual_desktop.readonly` permits reads, previews and passive playback. It blocks
file changes, settings changes, new controlling SSH/VNC sessions, agent runs and
paid generation. SFTP listing, stat and download remain reads. Stop, cancel and
cleanup remain available to an authenticated caller with the required scope.

A denied mutation returns HTTP 403 with `code: "desktop_readonly"`. Activating
readonly cancels Desktop-owned requests, background runs and controlling
connections. A cancelled generation cannot publish files or late results after
readonly is disabled again. The policy update preserves open read clients and
the Tresor browser binding and encrypted local drafts.

Shared integrations have explicit server-owned entries beneath
`/api/desktop/integrations/`. They retain their original administrative and
integration checks. A client header does not establish Desktop ownership.
Queued local missions and their local followups retain an ephemeral owner through
execution; they are discarded on revocation or process restart. Persistent queue
markers also prevent recovery from an older queued/running status after a crash
between state saves. Scheduled/admin missions have their
own lifecycle. Remote missions cannot be started through this Desktop entry
because their protocol has no acknowledged cancellation.

HTTP bootstrap, WebSocket welcome and later management events use the same scope
projection. `desktop:read` does not expose administrative settings/providers or
grant SDK writes. The obsolete `control_level` field is absent from bootstrap and
configuration UI. Legacy YAML still loads; a normal save removes that key.

## Conditional file publication

`GET /api/desktop/file?path=Documents/example.txt` returns `content`, `entry` and
`version`, with the same strong `ETag` response header. HEAD also returns the
version for binary files. Keep the version with the particular editor's bytes.
Binary `GET /api/desktop/download?path=...` also returns that strong ETag over
the delivered bytes, so binary editors do not need a separate HEAD/read race.

| Operation | Preconditions |
| --- | --- |
| PUT `/api/desktop/file` | `If-Match: <observed ETag>` for replacement; `If-None-Match: *` for creation |
| POST `/api/pixel/save` | Same conditions; path must be workspace-relative and match decoded PNG/JPEG bytes |
| POST `/api/desktop/upload` | Conditions apply to the destination; `unique=1` uses a create-only distinct filename |
| PATCH `/api/desktop/file` | Conditions apply to `new_path`; body contains `old_path` and `new_path` |
| POST `/api/desktop/copy` | Conditions apply to `dest_path` |

Missing conditions return 428 (`file_precondition_required`); a malformed or
unsupported precondition returns 400 (`file_precondition_invalid`). That covers
both headers at once, an `If-None-Match` value other than `*`, `If-Match: *` and
weak or list ETags. Stale versions or occupied create-only targets return 412
(`file_conflict`). The JSON `conflict` object carries the destination `path`
and, for a regular file, its current `version`. A directory target returns 409
(`directory_conflict`); directory merge or replacement is not implicit.

The shell shows Replace, Keep a copy, and Cancel. Replace retries with the version
shown in the conflict; another intervening write causes another conflict. Copy
uses a fresh create-only destination. Directory replacement is unavailable;
choose another name. Never automatically retry an uncertain mutation. The server
checks the destination and publishes under one mutation lock; failed publication
retains the previous bytes. Interrupted multipart uploads never replace them.

## SDK file access

Load `/js/desktop/aura-desktop-sdk.js` and declare `files:read`/`files:write` in the
installed app manifest. The parent bridge checks these permissions. Each iframe
keeps its own observed versions; one app's read cannot acknowledge another app's
unsaved content.

```javascript
const file = await AuraDesktop.fs.read('Documents/example.txt');
const saved = await AuraDesktop.request('fs:write', {
    path: file.entry.path,
    content: editedText,
    version: file.version
});
// Keep the returned path: the user may have chosen a distinct copy.
currentPath = saved.path;
```

`AuraDesktop.fs.write(path, content)` uses this iframe's last observed version or
create-only semantics when it has not read the file. It also accepts an explicit
version as its third argument: `AuraDesktop.fs.write(path, content, file.version)`.
A successful write advances only that iframe's observed version, so sequential
writes work while another iframe with an older version receives the normal 412
conflict. The parent owns the shared conflict dialog. Handle rejection/cancellation
without another write. File dialogs, Editor, Pixel and uploads use the same conflict
decisions.

## SDK document channel

The shell grants the SDK channel only to the rooted Apps/Widgets HTML entry it
launches. A random capability is carried in that document's URL fragment, removed
before app scripts run, then checked with a per-load challenge over a dedicated
`MessageChannel`. The sandboxed document keeps its opaque `null` origin; privileged
requests and responses use the bound port, not `window.postMessage` to a reusable
iframe `WindowProxy`. Navigating the frame or closing it revokes its channel and
cancels pending SDK work. A shell-managed app/widget reload creates a fresh document
and channel; an arbitrary in-frame navigation does not inherit the SDK grant.

The channel script also reports presses and Escape inside the page to the shell, which
closes an open shell menu, as a click on the desktop does. The page still receives the
press. It does not receive the Escape press that closes a context, window or start menu.

This transport does not change manifest permissions or add a new permission gate.
Existing SDK v1 context and clipboard behavior remains available to valid apps, and
`files:read`/`files:write` are still checked by the parent for file operations.

## Archives, Notes and printing

- POST `/api/desktop/archive` accepts `paths` and `dest`. The desktop sends
  `If-None-Match: *` first. Legacy requests without a condition also create
  only. Replacement requires `If-Match` with the observed destination version.
  A 412 response without a version permits only a new name or cancellation,
  including when the destination is one of the files being packed. Success
  returns `path`, including the chosen suffix when keeping a copy.
- Created ZIP and TAR entries use the source modification time. ZIP times
  outside the unsigned 32-bit Unix range are omitted. An undated ZIP entry
  has an empty `mod_time` in listings and no preview `Last-Modified` header.
- POST `/api/desktop/extract` accepts `path` and `dest`. Existing directories
  may be reused. An occupied file target returns 409
  (`archive_destination_exists`). Choose another folder. Under the workspace
  mutation lock the service checks all destinations before it starts writing
  and checks each file again before publishing it. Unrelated I/O failures
  during extraction can still leave some new entries in the target.

Archive HTML/HTM/JS/MJS entries are plaintext with `nosniff`. SVG responses carry a
restrictive HTTP sandbox CSP that also applies to direct navigation. PNG/text,
HEAD and byte-range reads remain available.

Notes trash operations use `Trash/Notes/<uuid>/<original Notes subpath>` and
restore that subpath. Batches reject Notes roots/ancestors and overlapping
selections before moving anything. Old ordinary Trash files keep their original
interpretation. Native agent mutation remains blocked for protected Notes trash.

Notes, Writer, Sheets and Viewer use the shared `AuraDesktopPrint` helper. It
creates a frame with `sandbox="allow-same-origin allow-modals"` before attaching
it, preserves sanitization, waits for images/fonts and invokes print from the
parent. Frame scripts remain disabled. Native printer and hardware acceptance
are separate from browser fixture tests.

## Session compatibility

Session v2 adds stable window keys and an active-window reference without
changing the existing version. Old snapshots fall back to their highest-z
visible window. Compact mode preserves the logical active space. Layout clamping
prioritizes reachability when the viewport is smaller than an app's minimum size.

## Retro Games (`/api/desktop/retro-games/`)

Desktop authentication: the read scope for GET and HEAD, the write scope plus the desktop write operation for
PUT/POST/DELETE. Errors are `{"error","code"}` (`error` is a readable message, `code` the stable
identifier). After authentication the handler answers 503 `desktop_unavailable` while the Desktop is off
and then 503 `disabled` while `retro_games.enabled` is off. Other codes: 400 `invalid_request` (bad
search or Hall of Fame parameters) and `invalid_identifier`, 404 `not_found` and `game_not_found`,
405 `method_not_allowed` (with an `Allow` header), 409 `sync_running` and `library_full`, 503 `timeout`,
500 `retro_games_failed`. A write on a read-only Desktop (or one revoked while it ran) answers 403
`desktop_readonly`; `plays` is the exception and answers 200 `{"recorded":false}`. Games are identified
by `^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$`. Platform keys are `msdos`, `arcade`, `console`, `c64`, `amiga`,
`apple2`, `zx` and `win3`.

| Method | Path | Answer |
|---|---|---|
| GET, HEAD | `status?passive` | `{enabled, syncing, total_games, platforms[{key,label,count,state,page,fetched,last_success_at,last_error}], systems[{name,count}]}`; `state` is `idle`, `pending`, `running`, `done` or `failed`; `page`, `fetched`, `last_success_at` (Unix seconds) and `last_error` are omitted when empty; `systems` lists the console systems, most games first; may start the automatic index sync, except with `passive=1` (or `true`), which only reports (for settings pages) |
| POST | `sync` | 202 `{started:true}`; 409 `sync_running` |
| GET, HEAD | `search?q&platform&system&decade&sort&offset&limit&include_broken` | `{games[], total, offset, limit}`; `q` up to 200 characters, `system` an exact system name (up to 60 characters), `decade` 1950 to 2020 in steps of 10, `sort` = `relevance` (default; without `q` it equals `popular`), `popular`, `title`, `year`, `offset` 0 to 100000, `limit` 1 to 60 (default and maximum 60: a missing, zero or larger value becomes 60), `include_broken=1` (or `true`) also lists games marked "doesn't start"; any invalid value answers 400 `invalid_request` |
| GET, HEAD | `hall-of-fame?platform` | `{games[]}` (the 46 curated games; games marked "doesn't start" are still listed); unknown platform: 400 `invalid_request` |
| GET, HEAD | `player?id&muted&sound` | HTML player page for the iframe of the Retro Games app (not JSON). It runs archive.org's Emularity loader in an opaque-origin sandbox (`Content-Security-Policy: sandbox allow-scripts allow-pointer-lock; …`, scripts and connections limited to archive.org hosts, `X-Frame-Options: SAMEORIGIN`); `id` as for `games/{id}` (else 400 `invalid_identifier`), `muted=1` starts muted, `sound` is the "click for sound" label (text, at most 60 characters). The page talks to the app only via `postMessage` (`{rg:1,type:'state',state:'loading'|'running'|'failed'}`, `{rg:1,type:'audio',blocked}`; the app sends `{rg:1,type:'mute',muted}` and `{rg:1,type:'focus'}`) |
| GET, HEAD | `games/{id}` | `{game}` from the index, else from the Hall of Fame; 404 `game_not_found`, 400 `invalid_identifier` |
| GET, HEAD | `library` | `{favorites[], recent[], broken[]}`; entries are games with `at` (Unix seconds), `play_count` (omitted when 0) and `available` (false once the game left the index); at most 500 favorites, 50 recent, 500 broken |
| PUT/DELETE | `favorites/{id}` | `{favorite}` (`true` for PUT, `false` for DELETE); PUT: 404 `game_not_found`, 409 `library_full` (500 favorites) |
| POST | `plays/{id}` | `{recorded}`; `false` on a read-only Desktop; 404 `game_not_found` |
| PUT/DELETE | `broken/{id}` | `{broken}` (`true` for PUT, `false` for DELETE); PUT: 404 `game_not_found`, 409 `library_full` (500 markers) |

A game is `{identifier, title, year, creator, platform, system, emulator, downloads}`; `year`, `creator`,
`emulator` and `downloads` are omitted when unknown. Hall of Fame and library entries carry only
`identifier`, `title`, `year`, `platform` and `system`.
