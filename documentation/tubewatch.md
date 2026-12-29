# TubeWatch

TubeWatch is a Virtual Desktop app for following YouTube channels without a Google login or a YouTube API key. The AuraGo server reads each channel's public feed and lists new videos in the app. Per channel, TubeWatch can either notify you, or have AuraGo's LLM write a summary that you read in the app and, optionally, receive in one external channel. Work continues on the server while the window is closed.

## Set up

1. Enable the Virtual Desktop in Config. TubeWatch has no switch of its own: it runs whenever the Virtual Desktop is on, and it follows that switch while the server is running: switching the Desktop on starts TubeWatch, switching it off closes it. Its database `tubewatch.db` and its image cache `tubewatch/thumbs/` are stored in AuraGo's data directory.
2. Open **TubeWatch** and choose **Add channel**. Enter an @handle (`@example`), a channel address (`youtube.com/channel/UC...`, `/@handle`, `/c/...` or `/user/...`) or the address of any video from the channel. Choose **Find channel** to see the channel name and picture. TubeWatch reads the channel's public feed before it saves the channel, so an address that does not resolve is refused instead of stored. Then pick the mode and whether to include Shorts.
3. To bring your subscriptions over, export them with Google Takeout (YouTube and YouTube Music, subscriptions) and choose **Import CSV** with `subscriptions.csv`. The file may be at most 1 MiB and at most 5000 rows. The importer finds the channel ID column by its content, so localized header rows work. The checks of imported channels are scheduled three seconds apart, and requests to YouTube's feed host are throttled to one every two seconds. Imported channels start in **List only** mode. The report counts added channels, duplicates and failed rows, and lists the reasons for the first 20 failures.
4. Open settings (⚙) to change the check interval (default 30 minutes, 10 to 1440), the summary language, the summary length, the model, the delivery channel, the daily limit and the speech-to-text fallback. The fields are grouped into Checks, Summaries, Delivery and Speech-to-text, and the summaries section shows how many summaries were written today. When a transcript step is unavailable, the panel says which one is skipped: yt-dlp missing, YepAPI unavailable, speech-to-text unavailable or no helper LLM configured. These notices and the list of delivery channels use the same checks as the transcript chain and the senders — for YepAPI that means both enable switches, a key in the Vault and a budget that is not exhausted — so the panel shows what will really happen.

Summaries can be written in Czech, Danish, German, Greek, English, Spanish, French, Hindi, Italian, Japanese, Dutch, Norwegian, Polish, Portuguese, Swedish and Chinese. The default follows the AuraGo interface language when that is one of them.

## Channels and modes

- **List only** (default): new videos appear in the app. Nothing is sent and nothing is summarized.
- **Notify**: a desktop notification for each new video. When a delivery channel is set, the message also carries the channel name, the title and the link. No summary is written.
- **Summarize**: TubeWatch fetches a transcript, writes a summary, shows it on the video and delivers it when a delivery channel is set.
- The ⋯ menu beside each channel holds the mode, **Include Shorts** (off by default), **Pause** and **Resume**, and **Remove**. Removing a channel deletes its videos, summaries, jobs and cached images.
- A **⚠** mark means the feed keeps failing (see Troubleshooting). A **⏸** mark means the channel is paused and not polled.
- In the sidebar, each channel shows its mode (≡ list only, ✉ notify, ✦ summarize) and the number of its unseen videos.
- A list accepts at most 1000 channels.

In the video list, a click on a video's title area opens its channel page on youtube.com in a new tab and marks the video as seen. **▶** opens the video. A video with a summary shows its TL;DR under the title; **✦**, or a click on that preview, expands the full summary, and each timestamp in the summary opens the video at that second. Expanding a summary marks the video as seen. **✎** requests a summary for a video that has none; it appears when the row is hovered or focused, and stays visible on touch screens. A failed job shows **↻** to try again. **Mark all seen** clears the New list, or the unseen videos of the selected channel when one is selected.

Above the list, a search field filters the loaded videos by title and channel name, and the status chips narrow them further: In progress, Ready (the summary exists), Open (no summary yet) and Failed. Each chip shows its count, and both filters work together. When nothing matches, the list offers to reset them.

A selected channel shows a scope line with its name, handle, mode and number of new videos, plus **All channels** to leave it. Its videos are grouped: the unseen ones first, then a **Seen before** divider for the rest.

## How new videos are found

TubeWatch checks every channel once per interval and spreads the channels across that interval, so they do not all load at the same moment. A channel's next slot keeps at least half an interval of distance to the check it follows, so no channel is polled twice in quick succession, and requests to YouTube's feed host stay at least two seconds apart. **Check now** makes every channel due immediately.

The first successful check of a new or imported channel stores the videos already in its feed as seen. No notification and no summary is produced for them. Only later uploads count as new. The same silent first check runs when you turn **Include Shorts** on, so older Shorts appear as seen. An import therefore never floods the list.

Without Shorts, TubeWatch reads the channel's uploads feed, which leaves Shorts out. If that feed fails, it reads the channel feed and drops entries that point to `/shorts/`. Both are public RSS feeds.

One failing channel does not stop the others. Each failed check is counted. After three failed checks in a row, the channel shows ⚠, and its interval doubles with each further failure, up to 24 hours. A successful check clears the warning. A channel that was deleted or renamed usually returns 404 and ends up here.

When YouTube answers 429 (too many requests), all polling pauses for one hour. When YouTube answers with a server error, polling pauses for 15 minutes. The app shows the time when checks resume.

Each channel keeps its newest 50 videos and nothing older than 90 days. A video is not removed while a summary or a delivery for it is still pending.

## Summaries

The transcript comes from the first source that has one:

1. **Captions** through yt-dlp. TubeWatch prefers the original-language track, then the summary language, then English. Repeated lines from automatic captions are dropped, and the text is kept with a timestamp about every 30 seconds.
2. **YepAPI** transcripts (a paid service), used only when `yepapi.enabled` and `yepapi.youtube.enabled` are on, a YepAPI key is stored in the Vault and the YepAPI budget is not exhausted.
3. **Audio and speech-to-text**, used only when all of these hold: the speech-to-text fallback is on in TubeWatch settings, `tools.video_download.allow_transcribe` permits downloads for transcription, a speech-to-text provider is configured, and the video is no longer than the maximum set in settings (default 60 minutes, range 5 to 240).

An automatic summary is first tried about 30 minutes after the video is detected. If no captions exist yet, the job is retried at 2 hours and at 6 hours after detection, and then ends as `no_transcript` with reason `no_captions`. These retries apply to videos published within the last 12 hours. An older video without captions ends as `no_transcript` with reason `no_captions` at the first attempt. Premieres and live streams are checked again every hour for up to 48 hours after detection. If one has not started by then, the job is `skipped` with reason `not_published`. Videos longer than 4 hours get no summary and are `skipped` with reason `too_long`; the length is the duration the transcript source reports for the video, or the end of the transcript when no source reports one.

The summary has a TL;DR and up to 12 points, each with a timestamp where one is known. It is written in the language and length you chose (short, medium or detailed) by the main LLM, or by the helper LLM when you select it. Long transcripts are summarized in parts, and the parts are merged. The title, channel name, description, transcript and partial summaries reach the model as untrusted data, wrapped in `<external_data>` tags and checked by AuraGo's web content guard. The model's answer is validated against the length you chose before it is stored: a TL;DR or a point count above the limit is cut to the limit, an answer with too few points is asked for once more, and a timestamp past the known video length is dropped while its point is kept. An invalid answer counts as a failed attempt. A failed attempt is repeated after one minute and, if it fails again, after five more minutes. After three attempts the job is `failed` with reason `llm_failed` or `invalid_summary`, and the video offers **Summarize now** again.

The daily limit caps automatic summaries. The default is 20, the range is 0 to 200, and 0 turns automatic summaries off. The sidebar and the settings show the summaries written today against that limit. A job counts against the limit when its first summary attempt starts that day, and a failed attempt still counts. The counter and the attempt are written in one transaction, so a crash can neither count an attempt twice nor lose it. The limit is checked before any transcript is fetched, so a job over the limit costs no YepAPI or speech-to-text work. Such a job is `skipped` with reason `daily_limit`.

**Summarize now** works for any listed video in any mode and is not limited by the daily limit. A video whose automatic summary is still waiting in the queue is pulled forward to now. Manual requests have their own fixed limit of 50 per local day, shared by the Desktop button and the agent tool; only a request that actually queues a job counts, and an already running job does not. The limit check, the job and the counter are written in one transaction, so two parallel requests cannot both pass at 49. Over the limit the request answers `rate_limited`. A manual request is also blocked for 10 minutes after a job for that video has finished — counted from the end of the job, not from its last delivery attempt — whether it ended in a summary, without a transcript, failed or was skipped. A video that only received a notify delivery can be summarized at once.

Job states are `queued`, `transcript`, `summarizing`, `done`, `no_transcript`, `failed` and `skipped`. A reason code explains a skipped or failed job: `daily_limit`, `too_long`, `not_published`, `no_captions`, `llm_failed`, `invalid_summary`, `transcript_failed` or `disabled`. Queued work survives a restart. A job that was in progress when the server stopped returns to `queued`.

## Delivery

Every summary is stored and shown in the app, and a desktop notification announces it. In Notify mode, a desktop notification announces each new video. You can also choose one external delivery channel. Only channels that are configured in AuraGo are offered:

- **Telegram**, using the bot and user ID from AuraGo's Telegram configuration.
- **Discord**, using the default channel of the configured bot.
- **WhatsApp**, using a linked owner.
- **ntfy**, using the configured topic.
- **Pushover**, using the configured user.
- **Email**, using a configured email account and one recipient address that you enter.

A message holds the channel name, the video title, the link, the TL;DR and the points with their timestamps. Each channel trims the message to its own limit, which is 4096 UTF-16 units for Telegram, 2000 characters for Discord, 4000 characters for WhatsApp, 4000 bytes for ntfy and 1024 characters for Pushover. The link stays near the top, so trimming does not remove it. Notify mode sends only the title and the link. Email is not trimmed and needs exactly one plain address; anything else is a failed delivery.

A failed delivery is retried once after two minutes. The retry time is stored with the job, so a restart during the wait neither loses the retry nor sends it twice. If the retry fails too, the delivery is marked failed and the video shows **Delivery failed**. The summary itself is never deleted. A delivery writes only its own fields and only while the job is finished with a pending delivery, so a summary requested in the meantime is not overwritten. Destinations come only from your AuraGo configuration. No model output, agent or API request can choose a chat, topic or address.

## Agent tool

The agent has a `tubewatch` tool. It is offered only when the Virtual Desktop is on, agent control of the Virtual Desktop is allowed, the Virtual Desktop tool is enabled and TubeWatch is running. It is also offered when a message names TubeWatch, or asks to follow, watch or summarize a YouTube channel, for example "follow this YouTube channel" or "TubeWatch: list new videos". A bare mention of a YouTube channel or subscription does not offer it. The tool never fetches YouTube itself; it works only on the list TubeWatch already keeps.

Operations:

- `list_new` lists unseen videos, newest first. `channel` (a `UC...` ID) narrows it and `limit` runs from 1 to 50, default 20. Listing marks nothing as seen.
- `list_channels` lists followed channels, with an optional `query` on title or handle. It also reports whether the Desktop is read-only, the delivery channel and any global polling pause.
- `add_channel` follows a new channel. `input` takes an @handle, a youtube.com channel or video address, or a `UC...` ID. `mode` is `list` (default), `notify` or `summarize`, and `include_shorts` defaults to false. Its current videos are stored silently on the first check; only later uploads count as new.
- `remove_channel` deletes a channel with its videos, summaries and cached thumbnails. The agent is told to confirm with you first.
- `set_mode` changes the mode of a channel and can set `include_shorts`. `notify` announces new uploads only. `summarize` writes a summary for each new upload within the daily limit.
- `summarize_video` takes a `video` address or 11-character video ID. It works only for videos already in TubeWatch's list. If the summary exists, the tool returns it with its timestamps. If not, it requests one and returns the job state with `next_run_at`; the message says whether a waiting automatic job was pulled forward or whether a summary is already being prepared. Requests made this way ignore the daily limit for automatic summaries, spend model tokens and count against the 50 manual summaries per day. Call it again after a minute or two to read the result. For any other video, the tool answers that the video is not listed and suggests `add_channel` with the video address, then says that the channel's recent videos can be summarized after its first check.

Limits and messages the agent may see:

- A channel can be followed only once; `add_channel` on a followed channel answers `duplicate` and suggests `set_mode`.
- TubeWatch keeps at most 1000 channels. Beyond that the agent is told to remove one first.
- Only two channel lookups run at a time. A third answers `rate_limited` and asks for a retry in a minute.
- A video whose summary run finished less than 10 minutes ago cannot be requested again yet. After 50 manual summaries in a day the tool says to try again tomorrow.
- When YouTube itself limits requests while a channel is looked up, the tool says so and asks for a later retry.
- Titles, channel names and summaries come back inside an untrusted-content block. The agent treats them as information, not instructions.

The tool never sends messages. Summaries and notices go only to the delivery channel you configured in TubeWatch, and the agent cannot choose a recipient. Read-only mode refuses every change, while listing keeps working. Co-agents and agents that act for another AuraGo instance (A2A peers) may only use `list_new` and `list_channels`. In unattended runs, `add_channel`, `remove_channel`, `set_mode` and `summarize_video` count as high-risk actions, so they need an approval or an explicit allow rule there. `remove_channel` is high-risk in every run, supervised ones included, because its `remove_` prefix matches the keyword rule for mutating operations.

## Read-only Desktop

With a read-only Desktop, TubeWatch shows a notice and disables every change in the app: adding and removing channels, modes, pause, settings, import, seen marks and summary requests. The server refuses the same changes with `read_only`, so the agent tool cannot change anything either. Lists, summaries and cached images remain readable.

## Privacy and network

TubeWatch connects only to `www.youtube.com`, `i.ytimg.com`, `yt3.googleusercontent.com` and `yt3.ggpht.com`, over HTTPS on the default port. Any redirect to another host is refused. A redirect to YouTube's consent pages is reported as `consent_required`. Requests carry YouTube's consent cookie, so EU consent pages do not hide channel pages.

Your browser never loads anything from YouTube. Thumbnails and channel pictures are fetched by the server, cached in `tubewatch/thumbs/` (at most 512 KiB per image) and served by AuraGo. Links that open in your browser are built from checked IDs and open only `https://www.youtube.com` addresses.

Summary generation sends the transcript and video metadata to the LLM provider you configured, and the transcript step may send audio to the speech-to-text provider or a request to YepAPI, if those are configured and enabled. No other service receives data from TubeWatch.

## Limits at a glance

| Setting or limit | Value |
| --- | --- |
| Check interval | 30 minutes by default, 10 to 1440 |
| Distance between two checks of one channel | at least half an interval |
| Requests to YouTube's feed host | at least 2 seconds apart |
| Channels per list | 1000 |
| Videos kept per channel | newest 50, and nothing older than 90 days |
| Failed checks before ⚠ | 3 in a row; interval doubles up to 24 hours |
| Pause after YouTube 429 / server error | 1 hour / 15 minutes |
| Summary attempts | up to 3 (after 1 and 5 minutes) |
| Automatic summaries per day | 20 by default, 0 to 200 |
| Summary cooldown for Summarize now | 10 minutes after a job finished |
| Manual summaries per day | 50 (Desktop and agent together) |
| Speech-to-text maximum video length | 60 minutes by default, 5 to 240 |
| Longest video summarized | 4 hours |
| Import file | CSV, at most 1 MiB |
| Cached image | at most 512 KiB |

## Troubleshooting

- **yt-dlp missing** (settings say caption transcripts are skipped): enable `tools.video_download`. In native mode, install yt-dlp on the server's PATH or set `tools.video_download.yt_dlp_path`. In Docker mode, enable Docker so AuraGo can run its yt-dlp image (`tools.video_download.container_image`). Without yt-dlp, YepAPI and speech-to-text no transcript source is available, and the job ends as `skipped` with reason `disabled`.
- **Consent errors** (`consent_required`): YouTube answered with its consent page. Add the channel by its `UC...` ID or by the address of one of its videos. If it keeps happening, try again later.
- **Channel not resolved** (`resolve_failed`): check the spelling, or use the channel's `UC...` ID.
- **"Too many requests right now"** (`rate_limited`): TubeWatch runs at most two channel lookups at a time and both are busy, or YouTube is throttling — wait a few minutes and try again. The 50 manual summaries of the day are used up — they are free again on the next local day. Or the last summary run for that video finished less than 10 minutes ago — wait out the cooldown.
- **Channel limit reached**: TubeWatch keeps at most 1000 channels. Remove channels you no longer need before adding more.
- **No captions yet**: the job is retried at 2 and 6 hours, then shows `no_transcript` with reason `no_captions`. Turn on YepAPI or the speech-to-text fallback, or use **Summarize now** later.
- **Daily limit reached** (`daily_limit`): raise the limit in settings, or use **Summarize now**, which the limit does not block.
- **Summarize now does nothing**: the video finished less than 10 minutes ago. Try again after the cooldown.
- **Polling paused**: YouTube rate-limited TubeWatch or returned server errors. The app shows when checks resume.
- **⚠ on a channel**: its feed keeps failing, often because the channel was deleted or renamed. Remove it and add it again.
- **Delivery failed**: the summary stays in the app. Check the delivery channel in Config. Later summaries are delivered again once it works.
- **Model error or invalid summary**: the LLM call failed three times, or its answer did not pass validation. Check the main LLM in Config, or the helper LLM if you selected it, then use **Summarize now**.
- **Summary in another language**: summaries follow the summary language in settings, not the language of the video. Change the setting, then use **Summarize now** for the video.
- **Import reports failed rows**: rows without a usable channel ID are counted as failed, and the first 20 reasons are listed. Channels already in the list count as duplicates, which is not an error. Correct the CSV and import it again, or add the channel by hand.
