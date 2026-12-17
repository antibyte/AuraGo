# Chapter 34: Storymaker – explainer videos in the Virtual Desktop

Storymaker is the Virtual Desktop app for short explainer videos. You stage scenes with illustrated
people, props and environments from a built-in catalog, write the narration, pick a voice and music,
watch a live preview and export an MP4 with sound, captions, subtitle files and separate audio tracks.
A finished export can continue in Video Studio.

Storymaker is on by default. The AI author writes the whole film from a topic, in the app or from
chat. Editing and the preview need nothing but the browser; the export needs FFmpeg and a headless
browser. The full contract is in the [Storymaker guide](../../storymaker.md).

## Table of Contents
1. [Opening Storymaker](#opening-storymaker)
2. [Settings](#settings)
3. [The AI Author](#the-ai-author)
4. [Voice and Narration](#voice-and-narration)
5. [Exporting](#exporting)
6. [Film feel (v3)](#film-feel-v3)
7. [Continue in Video Studio](#continue-in-video-studio)
8. [When Something Goes Wrong](#when-something-goes-wrong)

---

## Opening Storymaker

Open **Storymaker** from the start menu, in the category **Creative**. The window opens maximized.

The project list shows every story on the server with a **New project** form above it. A new project
starts with one empty scene. The form also lists the languages that have a voice; when the desktop
language has none, it offers **Create without a voice**.

Inside a project the editor has three columns:

- **Scenes (left).** One card per scene with a thumbnail the player draws, its first words and its
  duration. Add a scene or a code scene; move or delete a scene in the inspector.
- **Stage and timeline (centre).** The preview runs in a sandboxed frame. The timeline has one block
  per scene (code scenes are hatched); click or drag it, or use the arrow keys (Shift moves a second).
- **Inspector, Library, Music, Voice (right).** The inspector holds the environment, the time of day,
  the narration, the transition and the duration (automatic means as long as the narration takes to
  read). The library holds people, props and places from the catalog, with search. The music tab holds
  the background music, the voice tab the voice and the narration.

The toolbar carries the **Storyboard** and **Code** tabs and an **Issues** badge. The badge counts
errors and warnings; an error blocks the export and the list says where. The **Code** tab shows
`story.json` and every code scene in an editor. A code scene is a small program,
`export default function scene(api) { ... }`, that draws a scene itself; it cannot reach the network
or the page. Leaving a project or closing the window with unsaved code offers three choices: save and leave, leave without saving, or cancel. With `virtual_desktop.readonly` on, you can watch but not edit, save or export.

If the story was changed in another window, the editor offers **Reload** and **Keep mine**. Either choice can be taken back with **Undo** while the project stays open.

### Two ways to create a film

When you start a film, choose how its pictures come about:

- **From templates** builds the film from the built-in catalog: people, props, environments and scenes with lip-sync.
- **Create freely** lets the agent draw and animate everything itself in code scenes. There are no catalog people or props. The narrator speaks off-screen, a code scene has no lip-sync, and one scene's code is limited to 8 KiB. A free film now draws on a board and can use icons and the explainer blocks (see [Explainer blocks](#explainer-blocks)).

The choice is made when the project is created, on the start screen and in the chat tool (`mode`: `catalog` or `free`), and it stays with the project: "Revise" keeps working in the same way. Free projects carry a "Free" marker in the project list. A free film is reported as `ready_unverified` at best, because the layout inside code scenes is not measured.

## Settings

**Configuration → Virtual Desktop → Storymaker** holds the settings:

| Setting | Default | Meaning |
| --- | --- | --- |
| `storymaker.enabled` | `true` | Shows the app and answers its API. Off: the app is hidden and the API answers `storymaker_disabled`. |
| `storymaker.render.timeout_seconds` | `3600` | An export that runs longer is stopped (60 to 14400). Longer videos get more time automatically. |
| `storymaker.render.max_duration_seconds` | `900` | The longest video that can be exported (10 to 3600). |
| `storymaker.render.browser_path` | empty | Absolute path of Chrome or Chromium. Empty: the browser installed on the system, else a pinned download. |
| `storymaker.render.transport` | empty | How frames reach FFmpeg (`png`, `webp`, `raw`, `screenshot`). Empty is the measured default; change it only on advice. |
| `storymaker.narration.max_daily_chars` | `100000` | Legacy setting with no effect: narration uses only the local Phonon voice. Still accepted in `config.yaml`, not shown on the config page. |
| `storymaker.narration.max_job_chars` | `20000` | Legacy setting with no effect: narration uses only the local Phonon voice. Still accepted in `config.yaml`, not shown on the config page. |
| `storymaker.agent.enabled` | `true` | Allows agent jobs from the app and from chat. |
| `storymaker.agent.provider` | empty | LLM provider for agent jobs. Empty: the main route with its configured failover. A chosen provider is pinned to the job without failover. |
| `storymaker.agent.model` | empty | Model for agent jobs. Empty: the model of the provider. |
| `storymaker.agent.job_timeout_seconds` | `1800` | A job that runs longer stops, and its valid scenes stay (120 to 7200). |
| `storymaker.agent.max_length_seconds` | `180` | A longer request is shortened to this length (15 to 3600). `max_duration_seconds` also applies. |
| `storymaker.agent.max_daily_jobs` | `10` | New films and revisions from the app and chat, plus exports from chat, per day (1 to 1000). |

The **Check export setup** button asks the running server whether FFmpeg and a browser are ready. It
never starts a download on its own.

## The AI Author

The AI author writes a film from a topic: first the outline, then the cast, then one scene at a
time, then a check with fixes, and at the end the narration. It runs as an isolated job on one
project and can use only the Storymaker tools of its current step.

- **In the app.** The project list has a start form. Inside a project, open the **AI author** side tab
  of the editor. It holds the prompt, the length in seconds, the language, **Write the story** or
  **Revise the story**, a progress list, **Stop the author** (cancel), the outcome card,
  **Export without voice** and **Restore speech**. Stopping the author also interrupts its final check at once.
- **From chat.** The `storymaker` tool creates a film, reports its status, revises it, exports it,
  opens it in the app and lists projects. "Mach mir ein Erklärvideo über Backups" is enough to start.
  The tool needs `storymaker.enabled`, `storymaker.agent.enabled` and the Virtual Desktop (see
  [Chapter 22](./22-internal-tools.md)).
- **Creative direction.** Describe the opening, audience and recurring motifs. You can start without speech, combine drawings with speaking characters or ask for one extra scene. The author keeps unfinished fallback scenes on its list.
- **Export options.** Ask for subtitles, high quality or separate audio tracks. Chat reports export errors separately. A request to continue in Video Studio opens the matching export with its import button.
- **Unattended runs.** With `agent.action_policy` switched on, missions, flows, scheduled runs and
  co-agents need an administrator rule to call `create`, `revise` or `render`. Chats you take part in
  need no rule. The policy is off by default.

**While a job runs.** The editor is locked and shows a banner. Saving, narration and export are
refused for that project. A job cannot start while a render, narration or music job of the project
runs. One job runs at a time, and eight can wait; a ninth is refused.

The request can name a language. Otherwise the job uses the language of the interface. Narration,
title and on-screen text are written in that language. Narration and on-screen text are checked for
dashes everywhere, and for stock phrases in English and German; a hit gets one optional fix round
and never blocks the outcome.

| Outcome | What it means |
| --- | --- |
| Your story is ready. Please watch it once. | Scenes, assets and timing were checked, and the layout too when the browser ran the compile check. |
| Your story is partly done. | Some scenes still need work, and valid scenes are saved. The revise field is prefilled to finish them. A timeout or a model error ends here too. A scene of this agent job's outline that the agent did not finish gets a board with its key sentence instead of an empty frame; a scene you left empty yourself in the app is never changed. The card lists it as `scene_fallback` and the film stays partly done. |
| The agent could not write this story. | No outline was saved. The card names the kind of failure in one line. |

Watch every film once: when the compile check runs, the layout run flags captions over an actor's feet, props that are too small, boxes outside the frame and an actor that hides a prop or a text. A film reads `ready` only when no check is left open. Scenes that look alike (three or more in a row) are flagged as `scenes_look_alike`. The job card links the contact sheet of the last check. A film may
run a little longer than asked, which is listed and is not a failure. Without a browser the compile
check is skipped and reported as `compile_unverified`; the job still finishes. The outcome card of a
revision lists the scenes that changed, that stayed and that were removed; the chat `status` answer
gives the same three lists.

**Timing.** The author can time a picture to a phrase of the narration instead of a marker number. The app finds the phrase and places the marker itself. If the phrase is not in the narration, the author gets the closest wording of that narration and tries again.

**Picture checks.** The compile check also looks at the picture. It reports these findings:

- Text that sticks out of the frame (`text_offframe`). The agent must fix it. A film that still has it when the job ends is `partly done`.
- Flashing: more than three flashes in one second (`flash`). The agent must fix this too, for the same reason.
- Text in the areas that phone apps cover with their buttons and captions (`text_unsafe`). Advice.
- Text that is hard to read against its background, with a contrast below 3 to 1 (`text_contrast`). Advice.
- A slow start: scene 1 has no narration, or its first change on screen comes after half a second (`slow_hook`). Advice.
- In code scenes: more than 3 seconds without any visible change (`dead_stretch`), or an empty first frame (`first_frame_empty`). Advice.

Advice never blocks the outcome. The flash check has a time limit. If it cannot test every frame in time, the check stays open (`flash_unverified`) and the film does not read `ready`. When you export yourself, every picture finding is a warning, so none of them stops the export.

### Explainer blocks

The author explains with ready-made blocks instead of loose props. A block is an **icon** (line, badge or card with a label), a **diagram** (flow, cycle, hub, stack or compare), a **chart** (bar, line, pie or one counter), a **headline** or a **list** of at most four lines. Diagram nodes and list lines appear on the words of the narration that name them, the author can pulse one node, and in a template film the character points at the board. A block sits on one area of the frame: full, left, right, top, center or the board of the environment.

The environment **Board** (`env.board`) is a drawn paper or slate board for blocks that fill the frame. A free film starts every scene on it, and it can now use the same blocks in code scenes (`api.icon`, `api.diagram`, `api.chart`, `api.headline`, `api.list`). Icons come from the Lucide set (about 500 icons, ISC licence). They ship with the app and are drawn locally; nothing is loaded from the Internet.

The check adds these findings. Advice never blocks the outcome:

- A block that is too small to read (`block_too_small`). The agent must fix it.
- Five or more scenes and none shows a block (`no_blocks`), or the same kind of block in three scenes in a row (`block_repeat`). Advice.
- A diagram label of more than three words or a headline of more than eight (`label_long`). Advice.

**No voice.** A job on a box with no ready voice still finishes. The narration text stays in the
story, and each scene gets a short on-screen text. To export, either install a voice and press
**Generate narration**, or press **Export without voice**. That button marks the scenes silent, gives
each a reading time and turns speech bubbles into on-screen text. **Restore speech** undoes it while
its copy, `story.before-silent.json`, exists. From chat, `render` with `silent: true` mutes only the exported copy. Your project keeps its speech.

**Music.** The AI author does not do music. A request for music gets an answer that it cannot do
this, and the Music tab stays with you. The Music tab offers none, AI-generated music (only when
music generation is set up) or a WAV or MP3 file or a Noisemaker track. Generated music starts only
when you click the button, because a generation may cost money.

An agent job has no token limit of its own. Its cost is bounded by the job timeout (1800 seconds by
default), the fixed tool-call limits per step and `storymaker.agent.max_daily_jobs`. Job records are in
`data/storymaker/agent/`: `jobs.json`, `usage.json` and `events/<job id>.jsonl`, holding tool names,
scene ids, token counts and statuses, but no tool arguments and no model text.

## Voice and Narration

The voice panel picks the language and the off-screen narrator voice. **Use this voice** writes them into the
story; **Generate narration** and **Play a sample** work with the saved voice, so a voice you picked
needs this click first. Phonon voices that are not installed are not listed: download them in the
Phonon settings under More voices. `not tested` means nobody has listened to that provider in that
language yet.

Audio is made one sentence at a time and only for sentences without audio, so an edit costs one
sentence. The panel shows the characters, what has no audio and the progress. **Play a sample** plays
a stored sentence and never calls a provider.

Storymaker narration always uses the bundled local Phonon engine. It makes no cloud calls and uses
no character allowance. A finished job narrates by itself at its end, so a finished job can export.
The narration plays
with the preview, and the timeline shows its waveform. Speech bubbles, burned-in captions and lip-sync
are drawn in the preview and in the export; a switch in the voice panel turns the captions off. Greek,
Hindi, Arabic, Chinese and Japanese text uses bundled fallback fonts that load only when needed. A
character no font covers, such as an emoji or Thai and Hebrew text, is the error `glyph_missing`.

## Exporting

The **Export** button opens a panel that first says what is missing. Exporting needs:

1. FFmpeg (found on `PATH` or at `video_studio.ffmpeg_path`),
2. a browser that can run headless (Chrome or Chromium). Without one, the first export downloads a
   pinned Chromium (about 200 MB, checked against a SHA-256 before it is used) into the data folder;
   the export panel says so before you start. In the Docker image set `storymaker.render.browser_path`
   to a browser inside the container: the image has no Chromium libraries of its own,
3. a story without errors that is not longer than `max_duration_seconds`.

Editing and the preview work without 1 and 2. The export draws every frame in a headless browser, so a
15 minute video takes a while; the panel shows the phase and the frame count and can cancel. The
result is `Documents/Storymaker/<project id>/exports/<title>-<job>.mp4`; **Show in Files** opens that
folder. Videos carry the narration, the music and the sound effects.

Starting an export opens a dialog with these choices:

| Choice | Meaning |
| --- | --- |
| Quality | `standard`, or `high` for a better picture and a larger file. |
| Burned-in captions | Draws the captions into the picture. The preset follows the captions switch of the story. |
| SRT, VTT | Writes subtitle files next to the video. |
| Stems | Writes one WAV per audio layer: narration, music, sound effects. A silent layer is left out. |
| Open in Video Studio | Turns stems on, so the finished export can continue in Video Studio. |

In a 9:16 film the burned-in caption sits higher than in a wide film, so it stays clear of the bottom of the screen, where phone apps draw their buttons. Existing 9:16 films show the caption a little higher the next time they are exported.

The files of one export:

```
Documents/Storymaker/<project id>/exports/<slug>-<job8>.mp4
Documents/Storymaker/<project id>/exports/<slug>-<job8>/narration.wav  music.wav  sfx.wav  captions.srt  captions.vtt
Documents/Storymaker/<project id>/exports/<job id>.json
Videos/Storymaker/<slug>.mp4, <slug>-2.mp4, ...
```

The copy in `Videos/Storymaker/` makes the film easy to find. A failed extra leaves the MP4 in place
and shows a warning on the finished export. The stems add up to the mix exactly before encoding; the
AAC track in the MP4 differs slightly, about 23 dB below the mix.

**Sound warnings.** The export also listens to the sound and lists what it finds as warnings on the finished export. A warning never stops an export.

- `narration_dropout` or `narration_clipped`: a sentence of the narration went silent in the middle or is distorted. The app makes that sentence once more by itself. If the new take has the same fault, the warning stays. Rewrite the sentence, or choose another voice and press **Generate narration**.
- `bed_too_loud`: the music is nearly as loud as the voice while someone speaks. Choose a quieter music file in the Music tab.
- `bed_gap`: the music drops suddenly by 12 dB or more, so the change is heard as a cut. Choose a music file without abrupt endings.
- `mix_clipped`: the mixed sound was too loud at least once and was cut. A quieter music file usually helps.

## Film feel (v3)

New films made by the AI author use composition level `v3`. It adds cuts, walks with planted feet and footsteps. Films made with `v2`, and films made in the editor, play as they did before. A revise never changes the level of a project.

- **Cuts.** The camera can cut at once between wide, medium and close shots, on the same stage. In a scene with two or more people, a long talking stretch is shown from the speaker: the player cuts to the speaker when the stretch starts and back to the wide shot when it ends. Shorter stretches keep the slow push-in.
- **Walks.** A walk is paced by the distance covered, so the feet stay on the ground. After a walk the legs settle for 0.35 seconds. Enters and exits take 0.6 to 2.0 seconds, depending on the distance.
- **Footsteps.** With automatic sound effects switched on (`auto_sfx`), walks on carpet, wood, concrete and grass play footsteps by themselves. Abstract-tech scenes and the board stay silent.
- **Advice.** The check and the issues list add three advice codes. None of them blocks a film:
  - `pop`: the picture jumps within one frame, without a cut. Let the change run over at least 0.3 seconds, or hide it behind a cut.
  - `shot_monotony`: all shots of the film have about the same length. Mix short and long shots.
  - `establishing_missing`: a scene with a cut opens a new place without a wide shot. Show the new place whole first.
- **Logline and intent.** The outline can carry a logline, one sentence of up to 160 characters, and an intent of up to 80 characters for each scene. Both are optional. The words wide, medium or close in an intent steer that scene's framing. Text that is too long is cut at a word, and the answer says so.

## Continue in Video Studio

A finished export with stems offers **Open in Video Studio** when Video Studio is on, FFmpeg is
ready and the desktop is writable. The action creates a Video Studio project, copies the MP4 and each
stem into it, and opens it. The film sits on a video track with its own sound detached, and each
stem gets its own audio track (see [Chapter 26](./26-video-studio.md)).

This also works after you left the project or closed the Storymaker window: open the project again and
choose **Show the last export** in the export panel. If you ticked **Open in Video Studio** and only
left the project during the render, the handoff starts by itself when you open the project again in
the same window. A failed handoff fills the same Video Studio project; if it holds clips by then, a
new one is created, so your edits stay. Unsaved work is saved first.

## When Something Goes Wrong

| Problem | What helps |
|---------|------------|
| The app is not in the start menu | `storymaker.enabled` is off. An administrator can switch it on under **Config → Apps & workspaces → Virtual Desktop** → Storymaker. |
| "Export is not ready yet (FFmpeg or browser missing)" | Install FFmpeg on the server, or set its path in the Video Studio settings (`video_studio.ffmpeg_path`). Without a browser the first export downloads a pinned Chromium; set `storymaker.render.browser_path` to an installed Chrome or Chromium if the download does not work, for example inside the Docker image. |
| The export is refused | The panel names what is missing: errors in the story, a video longer than `max_duration_seconds`, narration audio that is missing, or a missing music file. The panel opens the tab that fixes it. |
| The export is very slow or stopped by the timeout | The export draws every frame in a headless browser. On a CPU-only machine an installed Chrome is faster than the provisioned Chromium. Longer videos get more time automatically, so a higher `storymaker.render.timeout_seconds` is the fix. |
| The AI author does not start | `storymaker.agent.enabled` is off, no AI model is available, or the model is too small. The card names the reason. If the daily limit `storymaker.agent.max_daily_jobs` is used up, try again tomorrow or raise the limit. |
| "Eight agent jobs are already waiting" | The agent queue is full. Wait for one to finish. |
| The finished export shows a sound warning | Warnings never stop an export. The list on the finished export says what to change, and the sound warnings above explain each one. |
| The narration was never generated | No Phonon voice is ready for that language, or its runtime or voice is missing or corrupt; the readiness error names the problem. Repair the Phonon voice, then press **Generate narration**, or press **Export without voice**. |
| Deleting a project is refused with `project_busy` | A job of the project did not stop in time, so the project stays. Wait a moment and delete it again. While a delete runs, new jobs for the project are refused with `project_deleting`. |
| The narration is missing a character | The error `glyph_missing` names the text. That character is in no bundled font; rewrite the word or choose another language. |
| The music or the sound is missing in the export | The music file or track is gone, or nothing was prepared; choose a source again in the Music tab. A film without narration, music and sound effects exports with a silent track, and the export panel says so before you start. |
| **Open in Video Studio** is not offered | The export has no stems, Video Studio is off, FFmpeg is missing, or the desktop is read-only. |

---

**See also:** [Chapter 4: Web UI](./04-webui.md) · [Chapter 22: Internal Tools](./22-internal-tools.md) · [Chapter 26: Video Studio](./26-video-studio.md) · [Chapter 14: Security](./14-security.md) · [Chapter 16: Troubleshooting](./16-troubleshooting.md)

---

**Previous Chapter:** [Chapter 33: Aura Drift](./33-aura-drift.md)
**Next Chapter:** [Chapter 36: Synth Studio](./36-synth-studio.md)
