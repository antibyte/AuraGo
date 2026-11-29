# TubeWatch: new-video watch and summaries for followed YouTube channels

Status: design approved 2026-11-29, not implemented.

## Product goal

TubeWatch is a planned Virtual Desktop app for keeping a personal list of YouTube
channels. The owner adds channels in TubeWatch without a Google login and without
a YouTube API key. The server polls each channel's public RSS feed, lists new
videos in the app, and, per channel, can notify the owner, fetch a transcript,
have AuraGo's LLM write a summary, and deliver that summary.

The app is built only from free, local or already-configured capabilities. The
paid YepAPI transcript service and speech-to-text are optional steps that the
owner must switch on explicitly. Without them, captioned videos still get a
summary.

Success means four things. Adding a channel takes about a minute, or a Google
Takeout subscriptions.csv file can be imported. New videos appear within one poll
interval. A captioned video gets a useful summary without any paid service. The
owner can see at a glance which channels are healthy and which need attention.

## Existing AuraGo seams

The table records what the repository does today and how TubeWatch uses each
seam. Line numbers were checked against the working tree on 2026-11-29. Shared
functions must get a fresh GitNexus impact analysis before they are edited, as
described in the implementation sequence.

| Area | Present behavior | TubeWatch decision |
| --- | --- | --- |
| RSS parsing and public fetch | `internal/server/newspaper_feeds.go:46` `parseNewspaperFeed` parses feed bytes. `:100` `fetchNewspaperFeed` follows at most four redirects (`:101`, checks at `:120` and `:128`) and caps the body at 1 MiB (`:137` to `:143`). | Reuse the strict fetch (redirect and size limits). YouTube feeds are Atom with `yt:videoId`, `yt:channelId`, `published` and `media:group` fields that the Newspaper parser does not expose, so TubeWatch gets its own small Atom parser unless `parseNewspaperFeed` can return those fields without changing its output. Extract a shared fetch helper only if the YouTube code would otherwise copy the redirect and size logic. Newspaper behavior must stay unchanged. |
| YouTube via YepAPI (paid) | `internal/tools/yepapi_youtube.go:17` `DispatchYepAPIYouTube`; the `transcript` operation is the case at `:42`. YepAPI is disabled by default (`internal/config/config.go:1004` to `:1005`), and its YouTube service has its own block at `internal/config/config_types.go:2878`. | Second step of the transcript chain. It runs only when `yepapi.youtube.enabled` is set. TubeWatch never requires it. |
| yt-dlp download tool | `internal/tools/video_download.go:74` `DispatchVideoDownload`. The transcribe operation is refused unless `tools.video_download.allow_transcribe` is true (`:89`). `:223` `buildYtDlpDownloadArgs` builds the arguments; it has no subtitle flags. `:288` `nativeRunYtDlp` finds a native binary with `exec.LookPath` (`:292`). `:326` `dockerRunYtDlp` falls back to the image `ghcr.io/jauderho/yt-dlp` (`:329`). The transcribe path calls `TranscribeAudioFile` (`:199`). | Add a separate subtitles-only mode with `--skip-download --write-subs --write-auto-subs --sub-langs ... --sub-format vtt`. The change is additive, and the existing download, info and search modes keep their arguments. Step 3 of the chain is audio download plus `TranscribeAudioFile`, and it is opt-in and gated by `allow_transcribe`. |
| YouTube URL parsing | `internal/tools/youtube_url.go:31` `ParseYouTubeVideoURL` (with helpers from `:35` on) parses video URLs only. No YouTube RSS code and no @handle-to-channel-ID resolver exist in the repository. | Keep `youtube_url.go` for video URLs. Add new channel-resolution code inside `internal/tubewatch`. |
| Polling patterns | `internal/tools/email_watcher.go:85` `StartContext` runs a ticker loop; `:176` `seedAllAccounts` seeds known IDs before the first poll. `internal/newspaper/service.go:486` `schedule()` drives the Newspaper daily timer. | Follow the seed-then-poll pattern from the email watcher and use a TubeWatch-owned timer. Do not route any TubeWatch job through the cron prompt fallback. |
| SQLite stores | `internal/newspaper/store.go:27` opens the database with `sql.Open("sqlite", ...)`. `:31` sets `SetMaxOpenConns(1)`. `:33` reads `PRAGMA user_version`. `:39` calls `dbutil.BackupSQLite` before a migration. `:44` enables WAL and foreign keys. `internal/homedash/store.go:45` documents the same single-connection WAL setup for `homedash.db`. DB file paths are declared in `internal/config/sqlite_paths.go` (`:31` HomeDash filename, `:101` HomeDash path, `:105` Newspaper path). | Create `internal/tubewatch` with a store that follows the Newspaper pattern: one connection, WAL, foreign keys, `user_version`, and a backup before each migration. The file is `DataDir/tubewatch.db`. Add its path to `internal/config/sqlite_paths.go` so backup and protection lists include it. The job table is durable, so queued work survives restarts. |
| Notifications | `internal/tools/notification.go:67` `SendNotificationContext` sends to the configured channels (ntfy, Pushover, Telegram, WhatsApp, Discord, push and others). `cmd/aurago/main.go:876` binds the background task notifier, and `:884` stores each message through `shortTermMem.AddNotification`. | Use a server-side desktop notification through the notification path that the Desktop already uses. The exact desktop notification-center call is confirmed during implementation. Add one optional external channel through `SendNotificationContext`. |
| Newspaper delivery adapter | `internal/server/newspaper_delivery.go:65` `newspaperDelivery` selects a channel. `:91` `newspaperSendEmail` sends mail through a permitted configured account. `:287` `sendNewspaperTelegram` sends to the authorized chat. `:339` `newspaperTelegramChunks` splits long text by rune count. | Use a TubeWatch delivery adapter modeled on these functions. Email uses the same account selection. Telegram and other channels use fixed configured destinations only. Chunking is the model for trimming to channel limits. |
| Untrusted text | `internal/security/external_content.go:55` `ProtectExternal` and `:117` `ProtectWeb` (methods on `Guardian`). `internal/security/guardian.go:750` `IsolateExternalData` wraps external content in a boundary. | Wrap the transcript, title and description with `ProtectWeb` before any LLM call. The prompt must describe these fields as data only. |
| Desktop registration | `internal/desktop/types.go:791` `DesktopAppCategories` and `:805` `BuiltinApps` declare apps and categories. The newspaper entry is at `:867`. `ui/js/desktop/core/window-shell-runtime.js:792` `START_MENU_CATEGORIES` must match the Go categories. `ui/js/desktop/core/module-loader.js:22` `DESKTOP_APP_ASSETS` and `:876` `APP_I18N_SECTIONS` register lazy assets and locale sections. `ui/js/desktop/core/desktop-foundation.js:626` `appGlobalName` maps the app to its global. `ui/js/desktop/core/menus-and-routing.js:2028` is the render branch that loads a lazy app. `scripts/build-ui-bundles.js` runs through `npm run build:ui` (`package.json:43`). | Add a `tubewatch` entry in each place, following the Newspaper entries. Add the category in both Go and JS. The app's CSS and JS live in lazy assets with the `tw-` class prefix. |
| Handlers and auth | `internal/server/newspaper_handlers.go:18` `registerNewspaperRoutes`. `:24` sets `Cache-Control: no-store`. `:42` `newspaperOriginOK` calls `checkCSRFOriginWithPolicy` (`internal/server/auth.go:1139`) at `:49`. `:53` calls `requireDesktopPermission`. In `internal/server/desktop_auth.go`, `:9` and `:10` define the `desktop:read` and `desktop:write` scopes, and `:23` defines `requireDesktopPermission`. | Use the same pattern for every TubeWatch route. GET needs `desktop:read`. Mutations need `desktop:write` plus the CSRF origin check. Every response carries `no-store`. |
| Read-only Desktop policy | The Desktop publishes the `aurago:desktop-policy` document event. `ui/js/desktop/core/email-export-runtime.js:43` is one listener. | The app listens to the same event and disables all mutating controls when the policy is read-only. The server also rejects mutations in that state. |
| Audit and backup | `internal/audit/audit_manifests.go` lists routes (for example the Homedash route at `:172`), outbound classifications (for example the server RSS and delivery entry at `:285`) and per-domain manifests (`:323`). `internal/audit/sqlite_backup_coverage_test.go:44` `TestSQLiteOpensAreBackedUpOrExcluded` checks the database list at `:56`. | Add manifest entries for the TubeWatch routes, the outbound hosts, and the `tubewatch` domain. Add `tubewatch.db` to the backup coverage list. |
| External assets rule | `ui/AGENTS.md` (lines 18 to 19 for the cookieconsent `cc-` prefix, lines 24 to 25 for the `ad` substring rule) and `ui/external_assets_test.go:24` `TestShippedWebAssetsLoadNothingExternal`. | No thumbnail or avatar is hotlinked from the browser. The server caches images and serves them from the app API. |
| External links | `ui/js/desktop/apps/software-store.js:879` `safeExternalURL` validates a URL. `:903` opens it with `window.open(url, '_blank', 'noopener,noreferrer')`. | Reuse the same pattern. Only `https://www.youtube.com` links are opened, and channel and video URLs are built from validated IDs. |

## Spike results (2026-11-29)

Real requests from a German connection, made before planning:

- `feeds/videos.xml?channel_id=UC...` returned 15 entries, 4 of them Shorts with
  `https://www.youtube.com/shorts/<id>` links. `playlist_id=UULF<id without UC>`
  returned 15 entries with no Shorts; `UUSH...` returned only Shorts. The `UULF`
  feed is the default; the `/shorts/` link filter is the fallback.
- Entries carry `yt:videoId`, `yt:channelId`, `published`, `updated`,
  `media:description` and a `media:thumbnail` on varying hosts (`i4.ytimg.com`).
  TubeWatch ignores the feed's thumbnail URL and builds
  `https://i.ytimg.com/vi/<videoId>/mqdefault.jpg` from the validated ID.
- A channel page request without cookies answers `302` to `consent.youtube.com`.
  With the cookie `SOCS=CAI` it answers `200`, and `@handle`, `/user/...` and
  `/c/...` pages all carry `<link rel="canonical" href="https://www.youtube.com/channel/UC...">`.
  The page is about 1.5 MB and the canonical link sits near byte 906 000, so the
  resolver scans the stream with a 3 MiB cap and stops at the first canonical link.
  `og:title` and `og:image` follow right after it. The avatar host is
  `yt3.googleusercontent.com`.
- `https://www.youtube.com/oembed?url=<video URL>&format=json` returns
  `author_url` as `https://www.youtube.com/@handle`, which then resolves like a
  handle.
- yt-dlp is not on the Windows development machine's PATH; tests use fakes, and
  the existing Docker fallback covers servers without a native binary.

## Channels

The owner can add a channel in three ways. The first is an @handle, such as
`@example`. The second is a channel URL in any of the forms `/channel/UC...`,
`/@handle`, `/c/...` or `/user/...`. The third is a single video URL, which
identifies the channel that published it.

The server resolves every input to a channel ID that starts with `UC`. For a
channel page, it reads the canonical link or the `channelId` value in the page
body. The request carries a consent cookie, so that YouTube's EU consent redirect
does not hide the page. For a video URL, the server reads `author_url` from the
oEmbed response. If oEmbed does not give a channel, it falls back to
`yt-dlp --print channel_id`. Resolution is complete only after the server has
fetched the channel's RSS feed successfully. The title and avatar are then stored
with the channel.

The import path accepts a Google Takeout `subscriptions.csv` file. The English
export has the columns `Channel Id`, `Channel Url` and `Channel Title`, but
Takeout localizes the header row, so the importer does not rely on header names:
it picks the column whose values are valid `UC...` IDs, takes the title from the
remaining text column, and ignores the URL column. Each row becomes a
channel in the same way as a manual add. Duplicates are skipped. The import
result reports how many channels were added, how many were skipped as duplicates,
and how many rows failed. An import never sends notifications for existing
videos (see Polling).

Each channel has these settings:

- **Mode:** List only, Notify, or Summarize. The default is List only.
- **Include Shorts:** off by default.
- **Pause:** stops polling for that channel until it is resumed.
- **Remove:** deletes the channel with its videos, jobs and cached thumbnails.
- **Error state:** shown as a warning mark when the channel is failing (see
  Polling for the conditions).

## Polling

The feed for each channel is `https://www.youtube.com/feeds/videos.xml?channel_id=UC...`.
When Shorts are excluded, the server reads the uploads playlist feed instead. Its
playlist ID is `UULF` followed by the channel ID with the `UC` prefix removed.
If that feed fails, the server falls back to the channel feed. In that fallback
case it drops entries whose links point under `/shorts/`, where the feed shows
them.

The poll interval is global. The default is 30 minutes and the minimum is 10
minutes. Channels are spread across the interval so that they are not all fetched
at once. A "Check now" button runs an immediate pass over all due channels.

The first successful poll of a newly added or imported channel seeds all existing
entries as known. Those entries are listed in the app but produce no
notifications and no summaries. Only videos that appear after the seed poll are
treated as new.

Failures back off as follows. A 404 for a channel three times in a row puts the
channel into the error state (⚠) and doubles its poll interval each time, up to
24 hours. A 429 or 5xx response from YouTube pauses all polling globally until the
pause ends. The pause is recorded in the state so the app can explain it.

Retention keeps the smaller of 90 days or 50 videos per channel. Pruning a video
also deletes its cached thumbnail and its finished job records.

Thumbnails and avatars are fetched only from `i.ytimg.com`,
`yt3.googleusercontent.com` and `yt3.ggpht.com`,
through the strict public client used for RSS. They are cached under
`DataDir/tubewatch/thumbs/` and served through the app API with size caps.

## Transcript and summary pipeline

Each new video in a Summarize-mode channel gets one job when it is detected. A
manual "Summarize now" request creates a job for any listed video, in any mode,
and starts it immediately. Notify mode creates no job; it sends its notification
at detection. A job moves through these states: `new`, `queued`,
`transcript`, `summarizing`, and `done`. Three further terminal states exist:
`no_transcript`, `failed`, and `skipped`. A skipped job records its reason, for
example the daily limit, a video that is too long, or a video that is not yet
published. Jobs are stored in SQLite, so queued and running work resumes after a
restart.

Timing is as follows. The first automatic attempt runs about 30 minutes after
detection. If no captions exist yet, the job is retried at 2 hours and again at
6 hours. The wait applies to the first available caption source: yt-dlp, or
YepAPI when yt-dlp is not available. Only after those retries does the chain reach
the remaining paid or expensive steps. Scheduled
premieres and live streams are re-checked for up to 48 hours after detection.

The transcript chain runs in this order:

1. **yt-dlp captions.** The server runs the subtitles-only mode and prefers the
   original language. It converts the VTT file to plain text, removes the
   duplicated lines that rolling auto-captions repeat, and keeps coarse timestamps
   at about 30-second intervals.
2. **YepAPI transcript.** This step runs only when `yepapi.youtube.enabled` is
   set.
3. **Audio and speech-to-text.** This step runs only when the owner has enabled
   the STT fallback in TubeWatch settings, `tools.video_download.allow_transcribe`
   permits it, and the video is shorter than the configured maximum length.

The job records which source produced the transcript.

The summary step wraps the transcript, title and description with `ProtectWeb`.
The prompt tells the model that these fields are data and that instructions
inside them must be ignored. The model returns JSON of the form
`{tldr, points: [{text, seconds?}]}`. The server validates the structure, the
types and the length of each field before it stores the result. A response that
fails validation counts as an attempt.

The summary language and length (short, medium or detailed) are configurable.
The main LLM is used by default. The owner can select the helper LLM instead. A
long transcript is split into chunks, each chunk is summarized, and the chunk
summaries are merged into one result. No summary is produced for a video longer
than 4 hours.

Limits apply to automatic work. A daily cap limits automatic summaries, with a
default of 20. A failed LLM call is retried up to three times with backoff. After
the third failure the job is `failed` and the app shows a Retry button. A manual
"Summarize now" request is always allowed and ignores the daily cap.

## Delivery

Every summary is stored with its video and shown in the app. The app also sends a
desktop notification when the summary is ready.

The owner can choose one external channel in settings: Telegram, Discord,
WhatsApp, ntfy, Pushover or email. The message contains the channel name, the
video title, the link, the TL;DR and the points. The text is trimmed to the
limits of the chosen channel. For example, Telegram messages are trimmed to
4096 characters. A delivery failure never discards the summary. The delivery is
retried once, and its status is shown on the video.

Notify mode sends only the title and the link, to the desktop and to the chosen
channel. List-only mode sends nothing and only lists the video.

The agent never receives a generic send tool for TubeWatch. Delivery goes only to
the fixed destinations in the owner's configuration. No API request or model
output can supply a chat ID or an address.

## Desktop experience

The app window has a header bar with the main actions, a sidebar with the filters
and channels, and a list of videos. The layout is:

```
┌ TubeWatch ─────────────────────────────────────────────────────────┐
│ [+ Channel] [Import CSV] [↻ Check now]                       [⚙]  │
├──────────────┬─────────────────────────────────────────────────────┤
│ ● New    (12)│ ▢▢▢  Video title                          2 h ago   │
│   All        │ ▢▢▢  Channel · ✦ summary ready             [▶] [✦] │
│ ──────────── │─────────────────────────────────────────────────────│
│ ◯ Channel A 3│ ▢▢▢  Another video                        5 h ago   │
│ ◯ Channel B  │ ▢▢▢  Channel B · ⏳ summarizing             [▶]     │
│ ◯ Channel C ⚠│                                                     │
└──────────────┴─────────────────────────────────────────────────────┘
```

Clicking a video row opens the channel's page on youtube.com in a new tab. This
is an explicit requirement from the owner. The [▶] button opens the video itself.
The [✦] button expands the summary inline. Points in a summary that carry a
timestamp link to the video at that second. Opening or expanding a video marks it
as seen. A "Mark all seen" action marks every video as seen.

The sidebar lists New (unseen videos), All, and each channel with its unseen
count. A channel in the error state shows the ⚠ mark.

The add-channel dialog works in three steps. The owner types an input. The server
returns a resolved preview with the channel name and avatar. The owner then picks
the mode and whether to include Shorts.

The settings panel contains the poll interval, the summary language and length,
the main and helper model choice, the delivery channel, the STT fallback toggle
with its maximum video length, and the daily cap. When yt-dlp, YepAPI or STT is
not available, the panel shows a hint that explains what is missing and which
step will therefore be skipped.

Work continues on the server when the window is closed. Reopening the app shows
the current state.

The app honors the read-only Desktop policy, both Desktop themes, the `--vd-mat-*`
materials, and narrow and touch viewports. Status messages go into `role="status"`
live regions. All 16 locales are supported: cs, da, de, el, en, es, fr, hi, it,
ja, nl, no, pl, pt, sv and zh. Every piece of external text, such as titles,
channel names and summaries, is escaped before it is rendered. Only
`https://www.youtube.com` links are rendered as links. Class names use the
prefix `tw-`. That prefix contains no `ad` substring and does not start with
`cc-`, which satisfies the rules in `ui/AGENTS.md`.

## API, state and security

All routes live under `/api/desktop/tubewatch/`:

- `GET state`: channels, videos, settings and capability hints.
- `GET videos`: one page of the video list (filter, channel, cursor).
- `POST channels/resolve`: resolves an input to a preview without saving it.
- `POST channels`: adds a channel (the server resolves and validates it again).
- `POST channels/import`: imports a Takeout CSV file.
- `PATCH channels/{id}` and `DELETE channels/{id}`: change or remove a channel.
- `POST videos/{id}/seen`: marks one video as seen.
- `POST videos/seen-all`: marks all videos as seen.
- `POST videos/{id}/summarize`: runs a manual summary, bypassing the daily cap.
- `POST check-now`: runs an immediate poll pass.
- `GET settings` and `PUT settings`.
- `GET thumb/{videoId}`: serves a cached thumbnail with a size cap.
- `GET avatar/{channelId}`: serves a cached channel avatar with a size cap.

`GET` routes require `desktop:read`. Mutating routes require `desktop:write` and
pass the CSRF origin check. Every response uses `Cache-Control: no-store`.

The database has five tables: `channels`, `videos`, `jobs`, `settings` and `meta`.
The schema version lives in `PRAGMA user_version`, as in Newspaper; `meta` holds
runtime values such as the global pause and the daily summary counter. The exact
schema and API shapes are fixed in `documentation/tubewatch/plans/2026-11-29-contract.md`. The store follows
the Newspaper pattern (see the seams table). A backup runs before each migration.

Outbound requests are limited to an allowlist of hosts: `www.youtube.com`,
`i.ytimg.com`, `yt3.googleusercontent.com` and `yt3.ggpht.com`. A redirect to any
other host, including `consent.youtube.com`, fails the request. YepAPI and STT requests use their existing
clients and their existing configuration checks. Every route and every outbound
class is declared in the audit manifests, and `tubewatch.db` is included in the
SQLite backup coverage.

## Agent tool (phase 4)

The agent gets one native tool, named `tubewatch`. It supports these operations:
`list_new`, `list_channels`, `add_channel`, `remove_channel`, `set_mode`, and
`summarize_video`. The last one accepts either a video URL or a video ID. The tool
calls the same service as the app. Its output is treated as external content, so
it is wrapped the same way as other external text. The tool is registered through
the existing native tool registration path and is covered by the tool-catalog
tests. It has no send operation. Delivery remains limited to the configured
destinations.

## Implementation sequence

1. **Backend core.** The spike is done (see Spike results). Build the
   `internal/tubewatch` package. It contains the store,
   the resolver, the poller, the API, the thumbnail cache, and the audit and
   backup entries.
2. **Desktop app.** Build the UI, the add and import flows, the settings panel,
   all 16 locales, and the UI tests.
3. **Transcript chain.** Add the yt-dlp subtitles-only mode, then the summary
   service and the delivery adapter. The YepAPI and STT steps follow the same job
   model.
4. **Agent tool.** Add the `tubewatch` native tool and its catalog tests.
5. **Live acceptance.** Run the feature on the aurago-test server with two or
   three real channels.

Before any edit to a shared function, such as `internal/tools/video_download.go`,
the newspaper feed helpers, or the desktop registration code, run GitNexus impact
analysis as the repository `CLAUDE.md` requires. Report the callers, the affected
processes and the risk level. The Newspaper planning notes record that shared Desktop
registration, cron registration and SMTP sending were labeled HIGH or CRITICAL
risk, so the edits must stay additive.

## Testing

Go tests cover the following:

- Store migration, and backup coverage for `tubewatch.db`.
- RSS fixtures, including Shorts entries and premiere entries.
- Resolver fixtures, including a consent page.
- The Takeout CSV importer, including duplicate handling.
- The VTT parser, including removal of rolling duplicates.
- The transcript chain order, using fakes for yt-dlp, YepAPI and STT.
- That `ProtectWeb` output is present in the summary prompt.
- Summary JSON validation, including rejected shapes.
- Delivery formatting and trimming for each channel.
- Job retry and daily-limit behavior.
- Handlers: scopes, origin checks, and read-only refusal.
- The host allowlist.

UI tests cover the following:

- App registration and category sync between Go and JS.
- Locale completeness for all 16 locales.
- The dispose lifecycle for a closed window.
- The external-assets guard (`TestShippedWebAssetsLoadNothingExternal`).
- Materials and both themes.
- One rod browser smoke test with fake data.

## Acceptance criteria

1. Adding an @handle resolves to a channel within a few seconds and shows the
   channel name and avatar before the add is confirmed.
2. Adding a channel by channel URL and by video URL both resolve to the same
   `UC...` ID.
3. Importing a Takeout CSV with 100 channels creates the channels and produces no
   notifications for their existing videos.
4. A duplicate row in a Takeout CSV is skipped and counted in the import report.
5. A new video appears in the app within one poll interval after it shows up in
   the channel's RSS feed.
6. Shorts are hidden by default and appear only for channels with Include Shorts
   switched on.
7. A new captioned video in Summarize mode gets a summary that is delivered to the
   chosen channel, with no YepAPI and no STT used.
8. With YepAPI and STT disabled, a video that has no captions yet is retried at
   2 hours and 6 hours, then ends as `no_transcript` with a visible status.
9. Clicking a video row opens the channel page on youtube.com in a new tab.
10. The app loads no external scripts, fonts, images or styles, and thumbnails
    come from the server cache, as the external assets test confirms.
11. A read-only Desktop blocks every mutation in the UI and on the server.
12. Restarting AuraGo keeps queued jobs, and they run after the restart.
13. A failed delivery keeps the summary, shows the failure, and retries once.
14. Mutating routes without the write scope or with a foreign origin are refused.
