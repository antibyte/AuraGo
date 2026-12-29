# Chapter 45: TubeWatch — watching and archiving YouTube channels

TubeWatch is an app on the Virtual Desktop. It watches the YouTube channels you pick and files their new
videos in a list — without a Google sign-in, without a YouTube API key and without a service of its own.
The AuraGo server reads the public feed of every channel; your browser never loads anything from YouTube.

Per channel you decide what happens: **List only**, **Notify** or **Summarize**. In the last case
TubeWatch fetches a transcript and lets the configured LLM write a summary that you read in the app —
and that you optionally receive in one external channel.

TubeWatch runs in the browser like any other desktop app, but it keeps working on the server while the
window is closed. The app has no switch of its own: it runs as soon as the Virtual Desktop runs
(`virtual_desktop.enabled`), and it follows that switch while the server is running: switching the Desktop
on starts TubeWatch, switching it off closes it. Its data lives in `tubewatch.db` in the data directory of
your installation,
the thumbnail cache next to it in `tubewatch/thumbs/`.

## Contents

1. [Opening it](#opening-it)
2. [The interface at a glance](#the-interface-at-a-glance)
3. [Adding and managing channels](#adding-and-managing-channels)
4. [The video list: search and status filters](#the-video-list-search-and-status-filters)
5. [New videos and notifications](#new-videos-and-notifications)
6. [Summaries written by the LLM](#summaries-written-by-the-llm)
7. [Delivery to one channel](#delivery-to-one-channel)
8. [Importing lists](#importing-lists)
9. [Storage and data](#storage-and-data)
10. [The tubewatch agent tool](#the-tubewatch-agent-tool)
11. [Configuration](#configuration)
12. [Limits](#limits)
13. [Troubleshooting](#troubleshooting)
14. [See also](#see-also)

---

## Opening it

TubeWatch is a permanent part of the Virtual Desktop and has no switch of its own. It is available as soon
as the Virtual Desktop runs (`virtual_desktop.enabled`); switching the Desktop on or off while the server
runs starts or closes TubeWatch with it.

| Step | What you do |
| --- | --- |
| 1 | Open the Virtual Desktop in the web interface. |
| 2 | Find **TubeWatch** in the start menu under **Media**. |
| 3 | Click **+ Add channel**, enter a channel and press **Find channel**. |
| 4 | Check the name and the picture, pick the mode and decide whether Shorts are counted. |

The app is an ordinary desktop app: it appears in the taskbar and is offered permanently like every
other built-in app. It may send desktop notifications — that is the only permission its app manifest
carries.

### What TubeWatch needs

- **No Google account, no API key, no OAuth sign-in.** TubeWatch reads public feeds.
- **No Docker container, no extra installation.** The service runs inside the AuraGo server.
- **Outgoing access to YouTube** over HTTPS. Without a network connection no new videos arrive.
- **For caption transcripts: yt-dlp** — in *native* mode on the server's PATH or via
  `tools.video_download.yt_dlp_path`, in Docker operation via the yt-dlp image
  (`tools.video_download.container_image`).
- **For summaries: an LLM provider.** The main LLM writes the summaries, optionally the helper LLM.
- **For the audio step: a speech-to-text provider** (`whisper.provider`).

If one of these is missing, TubeWatch still runs: the videos are listed, only the transcripts or the
summaries are missing. The app tells you which step is skipped.

### Read-only mode

With **Read-only mode** active (`virtual_desktop.readonly`, web UI: **Config → Apps & workspaces → Virtual Desktop** → Read-only mode) TubeWatch shows a notice at the top and disables every change: adding and removing
channels, mode, pause, settings, import, seen marks and summary requests. The server refuses the same
calls with `read_only`, so the agent tool cannot change anything either. Reading stays fully possible:
channels, videos, summaries and images.

## The interface at a glance

The head bar carries all actions that have nothing to do with the list:

| Control | Effect |
| --- | --- |
| **☰ Channels** | Shows and hides the sidebar with the channels. |
| **+ Add channel** | Opens the dialog that resolves and adds a channel. |
| **Import CSV** | Opens the file picker for the Takeout import. |
| **↻ Check now** | Makes every channel due immediately and checks it. |
| **Mark all seen** | Clears the "New" list — or only that of the selected channel. |
| **⚙** | Opens the settings. |

The sidebar shows **New** and **All** with the video counts on top and the watched channels below, each
with its mode symbol and the number of its unseen videos. At the bottom it shows the state of the daily
limit: **Today: x of y summaries** — or **Automatic summaries are off.** when the limit stands at 0.

The video list takes the rest of the space. The interface reloads on its own: every 60 seconds and
additionally as soon as you return to the tab. The search and filter row stays in place so that input and
focus survive the reload. Several open TubeWatch windows share one timer and one state request; when the
state is unchanged the server answers "not modified" and nothing is loaded again.

## Adding and managing channels

### The inputs TubeWatch understands

| Input | Example |
| --- | --- |
| Handle | `@example` |
| Channel ID | `UC…` (24 characters) |
| Channel address | `youtube.com/channel/UC…` |
| Name address | `youtube.com/c/Name` or `youtube.com/user/Name` |
| Video address | `youtube.com/watch?v=…`, also `youtu.be/…`, `/shorts/…` and `/live/…` |

Addresses without a scheme are completed, `www.`, `m.` and `music.` in front of youtube.com are ignored.
The dialog works in two steps: **Find channel** resolves the input and shows name, handle and picture; only
the second click, **Add channel**, really adds the channel. While resolving, TubeWatch reads the feed of
the channel — an input that cannot be resolved is refused instead of stored. If the channel is already in
the list, the window says so and does not allow the second click. At most two channels are resolved at the
same time; a third attempt answers "Too many requests right now".

### The three modes

| Mode | What happens | Symbol |
| --- | --- | --- |
| **List only** | New videos appear in the app. Nothing is sent, nothing is summarized. Default mode. | ≡ |
| **Notify** | A desktop notification for every new video. With a delivery channel chosen, the message carries channel name, title and link. No summary is written. | ✉ |
| **Summarize** | TubeWatch fetches a transcript, writes a summary, shows it on the video and delivers it when a delivery channel is chosen. | ✦ |

### The channel menu

Behind the **⋯** next to a channel are four entries: **Mode** (all three modes to choose from), **Include
Shorts** (off by default), **Pause** or **Resume** and **Remove**. A paused channel is not polled and
carries the **⏸** mark. Removing deletes the channel with its videos, summaries, jobs and cached images;
the app asks first. The menu is fully usable from the keyboard: the first enabled entry takes the focus,
arrows, Home, End and Tab move between the entries, and Escape closes the menu and returns the focus to
the **⋯** button. While a change to a channel is running its entries are locked; once it is applied the
app reports "Channel updated.".

A **⚠** on a channel means: the feed has returned nothing usable for three checks in a row. Most often
the channel was deleted or renamed. Remove it and add it again.

One list holds at most **1000 channels**.

## The video list: search and status filters

Above the list sit a search field and a button group of status filters. Both work on the videos that
are already loaded, not on the server.

The search field looks at title and channel name; the counter next to it shows how many videos are
visible. The status buttons carry their own counts:

| Filter | Meaning |
| --- | --- |
| **All** | All loaded videos. |
| **In progress** | A job is running: queued, transcript or summary. |
| **Ready** | The summary exists. |
| **Open** | There is no summary yet. |
| **Failed** | The job failed or the delivery failed. |

Search field and status filters work together. If nothing matches, the list offers **Reset filters**.

When you pick a channel in the sidebar, the line above the list names it, shows handle, mode and the
number of new videos; **All channels** goes back. In the channel view the unseen videos come first, a
**Seen before** divider separates the older entries.

**Load more** fetches 50 further videos at a time; the app keeps at most 200 loaded videos and hides
**Load more** at that limit. An automatic reload keeps the loaded rows.

Every row can do more:

| Control | Effect |
| --- | --- |
| Title area | Opens the channel page on youtube.com in a new tab and marks the video as seen. |
| **▶** | Opens the video in a new tab and marks it as seen. |
| **✎** | Requests a summary (**Summarize now**). |
| **↻** | Repeats a failed job (**Retry**). |
| **✦** / the preview | Expands the finished summary or collapses it. A click on the preview counts as read. |
| Timestamp in the summary | Opens the video at that second. |

## New videos and notifications

### Checking and spreading the load

TubeWatch checks every channel once per interval and spreads the channels over that interval: each channel
has a fixed phase derived from its channel ID, so that they are not all checked at the same moment. A
channel's next slot keeps at least half an interval of distance to the check it follows, so no channel is
checked twice in quick succession, and requests to YouTube's feed host stay at least two seconds apart.
The interval is set in the settings, the default is **30 minutes**, 10 to 1440 are possible. **↻ Check
now** makes all channels due immediately.

### The silent first check

The first successful check of a new or imported channel stores the videos that are already there as
**seen**. No notification and no summary is produced; only later uploads count as new. The same happens
when you switch on **Include Shorts**: older Shorts appear as seen. An import therefore never floods the
list.

### Which feeds are read

Without Shorts, TubeWatch reads the upload feed of the channel, which leaves Shorts out. If that feed
fails, TubeWatch reads the channel feed and drops the entries whose link points to `/shorts/`. Both are
public RSS feeds on youtube.com.

### When a channel cannot be reached

A failed channel does not stop the others; every failure is counted. After three failures in a row the
channel shows **⚠**, and its interval doubles with each further failure up to 24 hours. A successful check
clears the mark again.

| Answer from YouTube | Consequence |
| --- | --- |
| 429 (too many requests) | All checks pause for one hour. |
| Server error (5xx) | All checks pause for 15 minutes. |
| 404 or 410 | The channel counts as missing; after three attempts it shows **⚠**. |

During a pause the app shows a notice at the top and names the time when checks resume.

## Summaries written by the LLM

### When a summary is written

In the mode **Summarize** the first attempt starts about 30 minutes after the video was detected. If the
transcript is missing at that moment, another attempt follows after two hours and after six hours; then the
job ends as `no_transcript`. This retry applies to videos that are at most 12 hours old — for older
videos the job ends at the first attempt.

Premieres and live streams are checked again every hour for up to 48 hours after the detection. If nothing
has started by then, the job ends as `skipped` with the reason `not_published`. Videos longer than four
hours get no summary at all (`skipped` with `too_long`); the length is the duration the transcript
source reports for the video, or the end of the transcript when no source reports one.

### Where the transcript comes from

The sources are asked in this order until one answers:

1. **Captions** through yt-dlp. The track of the original language is preferred, then the chosen language,
   then English.
2. **YepAPI**, a paid service. Only when `yepapi.enabled` and `yepapi.youtube.enabled` are switched on, a
   YepAPI key is stored in the Vault and the YepAPI budget is not exhausted.
3. **Audio with speech-to-text.** This step only runs when all four conditions are met: the fallback is
   switched on in the TubeWatch settings, `tools.video_download.allow_transcribe` permits downloads for
   transcription, a speech-to-text provider is configured, and the video is no longer than the maximum
   set in the settings (default 60 minutes, 5 to 240).

### What the summary looks like

A summary consists of a **TL;DR** and up to twelve points that can each carry a timestamp. Language and
length follow your choice:

| Length | TL;DR | Points |
| --- | --- | --- |
| Short | up to 280 characters | 3 to 5 |
| Medium (default) | up to 500 characters | 5 to 8 |
| Detailed | up to 900 characters | 8 to 12 |

The summary is written by the **main LLM** or, if one is configured, by the **helper LLM**. Long
transcripts are summarized in parts and the partial summaries are merged at the end.

Title, channel name, description, transcript and partial summaries reach the model as **untrusted data**
inside `<external_data>` tags; AuraGo's web content guard checks them. The answer is validated against
the length you chose before it is stored: a TL;DR or a point count above the limit is cut to the limit,
an answer with too few points is asked for once more, and a timestamp past the known video length is
dropped while its point is kept. An invalid answer counts like a failed attempt. There are up to **three attempts**: after
one minute and after five more minutes it is tried again. Then the job is `failed` with the reason
`llm_failed` or `invalid_summary`, and the video offers **Summarize now** again.

### The daily limit

The limit for automatic summaries is set in the settings. The default is **20** per day, 0 to 200 are
possible, and 0 switches automatic summaries off. A job counts as soon as its first summary attempt
begins; a failed attempt counts as well. The counter and the attempt are written in one transaction,
so a crash can neither count an attempt twice nor lose it. The limit is checked **before** the transcript:
a job over the
limit costs neither YepAPI nor speech-to-text and ends as `skipped` with the reason `daily_limit`. The
sidebar and the settings show the state of the day.

### Manual summaries

**Summarize now** works for every listed video in every mode and does **not** count towards the daily
limit for automatic summaries. It has a limit of its own:

- **50 requests per local day**, shared by the app and the agent tool.
- Only a request that really queues a job counts; a job that is already running does not. The limit
  check, the job and the counter are written in one transaction, so two parallel requests cannot both
  pass at 49.
- A waiting automatic job is pulled forward and starts now; that counts against the 50.
- After 50 requests the app answers "Too many requests right now".
- Once a job for that video has finished, the video is blocked for **10 minutes** — whether the summary
  succeeded, no transcript was available, the job failed or was skipped. The time runs from the end of
  the job, not from its last delivery attempt. A video that only received a notification is free again
  at once.

### The states of a job

| State | Meaning |
| --- | --- |
| `queued` | The job waits for its turn. |
| `transcript` | The transcript is being fetched. |
| `summarizing` | The model is writing the summary. |
| `done` | The summary is there and is shown. |
| `no_transcript` | There was no transcript for the video. |
| `failed` | After three attempts there was no valid answer. |
| `skipped` | The job was skipped. |

The interface shows the state as a chip; for `failed`, `skipped` and `no_transcript` the reason is added:

| Reason | Meaning |
| --- | --- |
| `daily_limit` | The daily limit was reached. |
| `too_long` | The video is longer than four hours. |
| `not_published` | Premiere or live stream had not started after 48 hours. |
| `no_captions` | There were neither captions nor another source. |
| `llm_failed` | The model call failed. |
| `invalid_summary` | The model's answer did not pass the validation. |
| `transcript_failed` | The transcript could not be fetched. |
| `disabled` | The job no longer fit (mode or source). |

Queued work survives a restart of the server. A job that was running when the server stopped goes back to
`queued`.

## Delivery to one channel

Every summary is stored, shown in the app and announced as a desktop notification. In the mode **Notify**
a desktop notification announces every new video. In addition you can choose **one** external channel.
Only channels that are already configured in AuraGo are offered:

| Channel | Requirement | Message limit |
| --- | --- | --- |
| **Telegram** | bot token and user ID in the Telegram configuration | 4096 UTF-16 units |
| **Discord** | enabled bot with a default channel | 2000 characters |
| **WhatsApp** | linked device | the WhatsApp limit of AuraGo |
| **ntfy** | configured topic | 4000 bytes |
| **Pushover** | configured user key and app token | 1024 characters |
| **Email** | an email account and exactly one recipient address | not trimmed |

A delivery message contains the channel name, the video title, the link, the TL;DR and the points with
their timestamps; the link stays near the top so that trimming does not remove it. In the mode **Notify**
only title and link go out. Email needs exactly one plain address, anything else is a failed delivery.

A failed delivery is retried once after two minutes. The retry time is stored with the job, so a restart
during the wait neither loses the retry nor sends it twice. If that attempt fails too, the delivery
counts as failed and the video shows **Delivery failed**. The summary itself is never deleted. A
delivery writes only its own fields and only while the job is finished with a pending delivery, so a
summary requested in the meantime is not overwritten.

Where deliveries go is decided **only by you** in the settings. No model answer, no agent and no API call
can pick a chat, a topic or an address.

## Importing lists

To bring your subscriptions over, export them with Google Takeout (YouTube and YouTube Music,
subscriptions) and choose **Import CSV** in the app with the file `subscriptions.csv`.

- The file may be at most **1 MiB** in size; the server accepts at most **5000 rows**.
- The importer finds the channel ID column by its content, not by its heading. A translated header row
  therefore does not disturb it.
- Imported channels start in the mode **List only**.
- The report names added channels, duplicates and failed rows and lists the reasons for the first 20
  failures.
- A channel that is already in the list counts as a duplicate and is not an error.
- The checks of the imported channels are scheduled three seconds apart, and requests to YouTube's feed
  host stay at least two seconds apart, so that the import does not overrun YouTube.
- When the limit of 1000 channels is reached, the remaining rows are counted as failed with the reason
  "channel_limit".

## Storage and data

| Location | Content |
| --- | --- |
| `<data_dir>/tubewatch.db` | Channels, videos, summaries, jobs, settings and the daily counters. |
| `<data_dir>/tubewatch/thumbs/` | Cache of the thumbnails and channel pictures, at most 512 KiB per image. |

`<data_dir>` is the directory from `directories.data_dir` (default: `./data`). The database belongs to the
portable backup (`data/.sqlite/tubewatch.db`).

What stays and what disappears:

- A **restart** of the server deletes nothing. Channels, videos, summaries, jobs and counters remain; a
  job interrupted while running goes back to `queued`.
- **Removing a channel** deletes its videos, summaries, jobs and cached images.
- The **retention** per channel: the newest 50 videos and nothing older than 90 days. Videos with running
  work or an open delivery are kept.
- **No credentials** are stored in TubeWatch. There is no Google account and no token; the server sends
  YouTube's consent cookie so that European consent pages do not hide the channel pages.

Your browser never loads anything from YouTube. The server fetches the images, caches them and serves
them. Every link the app opens is built from a checked ID and points exclusively at
`https://www.youtube.com`.

## The tubewatch agent tool

The agent gets the tool `tubewatch` when the Virtual Desktop runs, the agent may control the desktop
(`virtual_desktop.allow_agent_control`), the desktop tool is enabled (`tools.virtual_desktop.enabled`) and
TubeWatch is actually running. It is also offered when a message names TubeWatch or asks to follow,
watch or summarize a YouTube channel; a plain mention of a YouTube channel is not enough. The tool never
fetches YouTube itself, it works exclusively on the list TubeWatch already keeps.

| Operation | Effect | Parameters |
| --- | --- | --- |
| `list_new` | Lists unseen videos, newest first. Marks nothing as seen. | `channel` (optional, `UC…`), `limit` (1 to 50, default 20) |
| `list_channels` | Lists the watched channels and reports whether the desktop is read-only, which delivery channel is chosen and whether the checks are paused. | `query` (optional, title or handle) |
| `add_channel` | Follows a new channel. Its current videos are stored silently on the first check; only later uploads count as new. | `input` (handle, channel or video address, `UC…`), `mode` (`list`, `notify`, `summarize`), `include_shorts` (default false) |
| `remove_channel` | Removes a channel with its videos, summaries and images. | `id` (`UC…` from `list_channels`) |
| `set_mode` | Changes the mode of a channel. | `id`, `mode`, optionally `include_shorts` |
| `summarize_video` | Returns the summary of a listed video or requests one; the answer carries the job state, `next_run_at` (when the job has one) and says whether a waiting job was pulled forward. | `video` (address or 11-character video ID) |

Limits the agent may see:

- A channel can only be followed once; `add_channel` on a known channel answers `duplicate` and points to
  `set_mode`.
- The list holds at most 1000 channels; the agent is then asked to remove one first.
- Only **two** channel lookups run at a time; a third attempt answers `rate_limited`.
- A job that finished less than 10 minutes ago cannot be requested again; the cooldown runs from the end
  of the job, not from its last delivery attempt.
- After 50 manual summaries in a day the tool points to the next day.
- If a video is not listed, the tool reports `not_listed` and suggests `add_channel` with the video
  address.

Titles, channel names and summaries come back inside a block of untrusted content. The agent treats them
as information, never as instructions. The tool sends no messages; summaries and notices go exclusively to
the channel chosen in TubeWatch, and the agent cannot pick a recipient.

In a read-only desktop the tool refuses every change — listing keeps working. Co-agents and agents that
act for another AuraGo instance (A2A peers) may only use `list_new` and `list_channels`. In unattended
runs `add_channel`, `remove_channel`, `set_mode` and `summarize_video` count as high-risk actions: they
need an approval or an explicit allow rule.

## Configuration

TubeWatch has **no switch of its own**. The app runs with the Virtual Desktop, and all of its settings
live in the settings dialog of the app. The switches of the environment only decide what TubeWatch may do
and what it can do.

| Switch | Effect |
| --- | --- |
| `virtual_desktop.enabled` | The Virtual Desktop runs — TubeWatch starts and stops with it, without a restart. |
| `virtual_desktop.allow_agent_control` | Without this switch the agent does not get the tool `tubewatch`. |
| `virtual_desktop.readonly` | The desktop is read-only; TubeWatch stays readable, every change is refused. |
| `tools.virtual_desktop.enabled` | The desktop tool is switched on. |
| `tools.video_download.enabled` | yt-dlp for caption transcripts. |
| `tools.video_download.allow_transcribe` | Allows the audio step for transcription. |
| `tools.video_download.yt_dlp_path` | Path to yt-dlp when it is not on the PATH. |
| `yepapi.enabled`, `yepapi.youtube.enabled` | YepAPI as a paid transcript source. |
| `whisper.provider` | Speech-to-text provider for the audio step. |
| `llm.provider`, `llm.helper_enabled` | The model that writes the summaries and the helper LLM as an alternative. |
| `telegram`, `discord`, `whatsapp`, `notifications.ntfy`, `notifications.pushover`, `email_accounts` | Which delivery channels are offered at all. |

In the settings dialog of the app the fields are sorted into four groups:

| Group | Field | Default |
| --- | --- | --- |
| Checks | Check interval (minutes), 10 to 1440 | 30 |
| Summaries | Summary language | the language of the AuraGo interface if it is supported, otherwise English |
| Summaries | Summary length: Short, Medium, Detailed | Medium |
| Summaries | Model: Main LLM or Helper LLM | Main LLM |
| Summaries | Automatic summaries per day (0 = none), 0 to 200 | 20 |
| Delivery | Send summaries to: "Only this app" or a channel | Only this app |
| Delivery | Email account and recipient address (only for email) | empty |
| Speech-to-text | Speech-to-text fallback | off |
| Speech-to-text | Speech-to-text max. video length (minutes), 5 to 240 | 60 |

If a requirement is missing, the window names it: "yt-dlp is missing: caption transcripts are skipped",
"YepAPI is unavailable: the paid transcript step is skipped", "Speech-to-text is unavailable: the audio
step is skipped" or "No helper LLM is configured".

These notices and the list of delivery channels use the same checks as the transcript chain and the
senders — with YepAPI that means both switches, a key and a budget that is not exhausted — so the window
shows what will really happen.

Possible summary languages are Czech, Danish, German, Greek, English, Spanish, French, Hindi, Italian,
Japanese, Dutch, Norwegian, Polish, Portuguese, Swedish and Chinese.

## Limits

- **Public feed data only.** Private or non-public channels, age restrictions and paywalls are out of
  reach; the app knows no playlists, channel statistics or comments.
- **No playback in the desktop.** ▶ opens youtube.com in a new browser tab.
- **The search filters the loaded list**, not the whole database. Whoever looks far back has to load more.
- **Shorts stay out** as long as **Include Shorts** is off.
- **Summaries need a transcript.** Without captions, YepAPI and speech-to-text no summary is written;
  neither for videos longer than four hours nor for premieres that did not start.
- **The daily limit counts jobs, not costs.** A long podcast can burn many tokens.
- **Data goes to your providers.** Transcript and metadata to your LLM provider, audio to your
  speech-to-text provider, and with YepAPI to an external service. Nothing goes anywhere else but AuraGo
  itself.
- **No account, no rights, no subscriptions.** TubeWatch does not sign you in at YouTube and manages no
  subscriptions — that file stays in your Google accounts.
- **The agent tool only reads your list** and never sends a message.

## Troubleshooting

| Symptom | Cause and fix |
| --- | --- |
| "No YouTube channel was found for this input." | Handle or address mistyped. Use the `UC…` ID or the address of a video from the channel. |
| "YouTube asked for cookie consent. Try again later." | YouTube showed its consent page. Add the channel by its `UC…` ID or by a video address. |
| "Too many requests right now." | Two channels are already being resolved or YouTube is throttling: wait a few minutes. The 50 manual summaries of the day are used up: they are free again on the next local day. Or the last job for that video finished less than 10 minutes ago: wait out the cooldown. |
| "This channel is already in your list." | The channel is being watched. Change the mode through the channel menu. |
| **⚠** on a channel | The feed has returned nothing for three checks. Most often the channel was deleted or renamed: remove it and add it again. |
| The top says "YouTube is limiting requests" | All checks pause for one hour. After that they continue on their own. |
| The top says "YouTube reports server errors" | The checks pause for 15 minutes. |
| **No transcript** (`no_transcript`) | There were no captions. Switch on YepAPI or the speech-to-text fallback, or use **Summarize now** later. |
| **Skipped** (`skipped` with `disabled`) | No transcript source is available: yt-dlp is missing and neither YepAPI nor speech-to-text is switched on. Enable a source and use **Summarize now**. |
| "daily limit reached" (`daily_limit`) | Set a higher limit in the settings or use **Summarize now** — that does not count towards the limit. |
| **Summarize now** does nothing | The last job for this video is less than 10 minutes old. |
| "model error" or "invalid summary" | Three attempts failed. Check the main LLM (or the helper LLM) in the config and try again by hand. |
| "Delivery failed" | The summary is in the app. Check the delivery channel in the config; later summaries are delivered again. |
| The import reports failed rows | Rows without a usable channel ID count as failed; the first 20 reasons are in the report. Channels that already exist count as duplicates. |
| "The file is too large" | The import accepts at most 1 MiB. |
| Nothing happens after adding a channel | The first check only stores the existing videos silently. New is only what is uploaded afterwards; **↻ Check now** speeds up the check. |

## See also

- [Chapter 4](04-webui.md) — the Virtual Desktop and the apps in it
- [Chapter 6](06-tools.md) — the tool overview with `tubewatch` and the video tools
- [Chapter 7](07-configuration.md) — the configuration switches of the installation
- [Chapter 8](08-integrations.md) — Telegram, Discord, WhatsApp, ntfy, Pushover and email as delivery channels
- [Chapter 14](14-security.md) — read-only mode, rights and the handling of untrusted content
- [Chapter 16](16-troubleshooting.md) — the general troubleshooting
- [Chapter 22](22-internal-tools.md) — the tool `tubewatch` with all parameters
- [TubeWatch (deep dive)](../../tubewatch.md) — technical background: feeds, transcript chain, delivery and
  the agent tool
- [Desktop API (deep dive)](../../desktop-api.md) — rights, read-only mode and invocation lifetime

---

**Previous Chapter:** [Chapter 44: AuraPinball](./44-aurapinball.md)
**Next Chapter:** [Chapter 46: Unkernel](./46-unkernel.md)
