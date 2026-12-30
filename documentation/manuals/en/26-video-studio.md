# Chapter 26: Video Studio – edit videos in the Virtual Desktop

Video Studio is the multitrack video editor in the Virtual Desktop. You arrange clips, music and pictures on a timeline,
add titles, effects and transitions, and export an MP4 file that AuraGo renders on the server with FFmpeg. It is meant
for projects of up to 60 minutes. It is not a camera app, a subtitle generator or an AI editing assistant, and it is off
by default.

Technical details for administrators are in the [operator reference](../../video-studio.md).

## Table of Contents
1. [Switching It On](#switching-it-on)
2. [First Steps](#first-steps)
3. [Media and the Timeline](#media-and-the-timeline)
4. [Keyframes and Speed Ramps](#keyframes-and-speed-ramps)
5. [Color, Effects, Masks and Keying](#color-effects-masks-and-keying)
6. [Transitions and Animations](#transitions-and-animations)
7. [Preview, Range Check and Export](#preview-range-check-and-export)
8. [Projects and Versions](#projects-and-versions)
9. [Optional AI Clips](#optional-ai-clips)
10. [Good to Know: Limits](#good-to-know-limits)
11. [Keyboard Shortcuts](#keyboard-shortcuts)
12. [Privacy and Safety](#privacy-and-safety)
13. [When Something Goes Wrong](#when-something-goes-wrong)

---

## Switching It On

Video Studio is off by default. An administrator switches it on under **Config → Apps & workspaces → Virtual Desktop**:

- **Enable Virtual Desktop** must be on first. The Video Studio settings appear only then.
- **Config → Apps & workspaces → Virtual Desktop** → Video Studio → "Enable Video Studio" (`video_studio.enabled`, default `false`). The
  configuration page asks for no restart; the server reads the saved values on each request.
- **Read-only projects** (`video_studio.readonly`, default `false`) opens every project read-only, as does the Virtual
  Desktop's **Read-only mode**. You can still play and stop running tasks, but nothing changes.
- **Check Video Studio** reports whether the server is ready. Save first. A good result says "Video Studio is ready."
  and names the encoder.
- **FFmpeg:** the Docker image includes FFmpeg and FFprobe. Native installations need both on the `PATH`, or a path set
  under **FFmpeg executable (empty: automatic)** (`video_studio.ffmpeg_path`). Effects and transitions that the
  server's FFmpeg cannot render are greyed out in the editor.
- **Agent access:** enabling Video Studio adds no agent tool, so the agent cannot open or change your projects. AI
  clips use the separate Video Generation integration.

While it is off, the app still appears in the start menu (category **Creative**). It then shows "Video Studio is
disabled in Settings."

## First Steps

1. Open **Video Studio** from the start menu (category **Creative**). It opens maximized and shows the start page or your
   project.
2. Under **New project**, click a shape: **Landscape**, **Portrait**, **Square** or **Feed**. Choose a name, size and
   frame rate, then click **Create project**. Sizes are landscape 720p, 1080p, 1440p or 4K; portrait 720p, 1080p or 4K;
   square 720p, 1080p or 2160p; and 4:5 at 1080 × 1350. Frame rates are 24, 25, 30, 50 and 60 fps, plus the NTSC rates
   23.976, 29.97 and 59.94 fps.
3. Add media with **Upload media** or **Choose from Files** (files on the Desktop), or drop files into the window. Later
   you find both under **Import** in the library.
4. Press **+** on a library item to place it at the playhead, or drag it onto a track. `Space` plays and stops.
5. Click **Export** at the top right when the video is done.

**The window.** The header has the project button, the save state, the workspaces and **Search commands**. It lies in the
title bar, together with the menus and the window buttons, so the editor gets more room. Drag a free place in it to move
the window. In a narrow window the menus become one menu button. A workspace is
an arrangement of the window for one kind of work:

- **Plan** turns an idea into a storyboard (see [Plan Mode](#plan-mode)). It appears only when plan mode is available. On
  the start page, **Plan with the agent** begins a project this way.
- **Edit** has the library on the left, the picture in the middle, the inspector on the right and the timeline below. The
  inspector shows the settings of the selected clip.
- **Color** is for correcting the color.
- **Export** turns the project into a file.

Drag the borders between the panels to change their size.

**On a phone** the picture stays at the top. The bar at the bottom opens **Media**, **Titles**, **Effects** and **Clip**;
**More** holds everything else, for example stickers, transitions, the plan, color and the settings. Pull an open panel
down to close it. In the timeline, swipe to scroll, tap a clip to select it, and drag its white ends to trim it. Hold a
clip to open its menu, or hold and move it to carry it to another place. Two fingers zoom.

**Can't find something?** Press `Ctrl+K` or click **Search commands** and type what you want to do. The list runs the
command, shows its shortcut and says why something is not possible at the moment. It also finds clips and markers. `?`
opens the list of all shortcuts.

The project saves itself. The header shows **Saved**; `Ctrl+S` saves at once. `Ctrl+Z` undoes a step.

## Media and the Timeline

Imports are copied into the project, so your original file never changes. Under **Import** you find **Upload…** for files
from your device and **From files…** for files on the Desktop. Common formats work, for example MP4, MOV, MKV, WebM, MP3,
WAV, FLAC, PNG, JPEG and WebP, and `.cube` files with color tables. A GIF gives its first picture. JPEG and GIF pictures
go through **Upload…** or into the window by drag and drop. A video whose longer side is more than 16 times its shorter
side is refused.

- **Keep order:** **New folder** is under **Import**. Drag media onto a folder. **Filter by kind** shows only one kind of
  media, and **View and sorting** switches between tiles and list.
- **Several items:** select them with `Ctrl` or `Shift`+click. A bar adds, moves or removes them together. A right-click
  opens the menu of an item.
- **From the Camera app:** **Send to Video Studio** there adds a recorded video to a project of your choice. It appears in
  the media; the timeline stays as it is.

The timeline has up to eight video, eight audio and eight overlay tracks, with up to 2000 clips. Dropping a clip
overwrites what lies under it. Hold `Ctrl` while dropping to insert it instead. Each track header has mute, hide and
lock buttons and a `…` menu, for example for the height, the target track and deletion. Double-click the name to rename
the track.

- **Tools:** Selection tool (`V`), Trim tool (`T`) and Blade tool (`B`). With Selection, drag the edge of a clip to
  shorten or lengthen it. With Trim, drag a cut to move it, or drag a free edge so that the rest of the track follows.
  With Blade, click a clip to cut it. A line in the timeline says what the mouse does at the moment.
- **Editing:** `S` splits the selected clip at the playhead. `Del` deletes, `Shift+Del` deletes and closes the gap.
  **Snapping (N)** makes clips stick to other clips, the playhead, markers and the in and out points. **Magnetic: close
  gaps** closes gaps when you move or delete clips.
- **Sound:** drag the line on an audio clip to change its volume, and the grips at its ends to fade in and out. `Ctrl+L`
  links the selected clips, so a video and its sound move together (again to unlink). **Detach audio** gives the sound
  its own clip, and **Reattach audio** brings it back.
- **Speed:** you find it in the inspector's **Clip** tab, from 0.25× to 16×. Audio keeps its pitch up to 4×. **Play
  backwards** and **Freeze frame** are there too.
- **Position and size:** click a picture and drag it, or drag its corners. Exact values are in the inspector's
  **Picture** tab. Stack video tracks to show a small picture in a large one.
- **Titles and stickers:** a click on **Title**, **Subtitle**, **Lower third**, **Credits** or a sticker puts it at the
  playhead on an overlay track. Double-click a title on the timeline to change its text. Stickers do not move by
  themselves.
- **Markers:** `M` sets a marker at the playhead. Double-click the flag to give it a name, a color and a note.
- **Source monitor:** double-click a library item to look at it first. **Source** and **Program** above the picture switch
  between the item and your timeline. `I` and `O` mark the part you need. **Insert** (`,`) and **Overwrite** (`.`) put it
  on the target tracks, which you choose with the icon at the start of a track header. Drag **Picture only** or **Sound
  only** onto a track to place one part.

In the inspector, drag a value sideways to change it, or click it and type. A double-click resets it.

## Keyframes and Speed Ramps

A keyframe stores a value at one moment. Between two keyframes the value changes by itself, so a picture can move or
grow. Position, size, rotation, opacity, crop, mask and most effect values can change over time:

1. Place the playhead in the selected clip.
2. Click the empty diamond next to a value in the inspector. The current value becomes the first keyframe.
3. Move the playhead and change the value. This adds the next keyframe.

The diamond adds or removes a keyframe, and the arrows beside it jump between them. To stop the animation, right-click the
value and choose **End the animation, keep the value**. **Show the keyframes below the clip** in the clip menu opens rows
in which you can drag the keyframes. A right-click there sets how the movement starts and ends. Keyframes stay with the
picture, so trims and splits keep them on the same frame. A property holds 64 keyframes, a clip 512.

Speed ramps change the speed within a clip. They are in the **Motion** tab of a video clip: **Ramp up**, **Ramp down**,
**Slow middle**, **Custom** and **None**. **Keep duration** keeps the clip's length. For a custom curve, choose **Edit in
the timeline** and drag the points in the speed lane. A ramp holds up to 16 points. A ramped clip's own sound is muted;
**Detach audio** keeps it.

## Color, Effects, Masks and Keying

**Correct the color.** Click **Color** in the header.

1. Choose a clip in the film strip below the picture.
2. If you like, choose a look on the left. Point at a tile to see it, click to use it, and set its strength above the
   tiles. **Load LUT** adds your own `.cube` file, a table that converts colors.
3. Adjust the picture below. The three wheels color the **Shadows**, **Midtones** and **Highlights**; the dial below each
   wheel makes them brighter or darker. **Exposure and color** has exposure, contrast, saturation, temperature and tint.
4. Compare with **Before**, or split the picture into before and after with the button beside it.

The scopes on the right measure brightness and color, so you do not depend on your screen alone.

**Use effects.** The library's **Effects** tab shows the effects and looks on a picture of your project. A click puts one
on the selected clip; you can also drag it onto a clip. The settings are in the inspector's **Picture** tab under
**Effects**. A clip holds up to eight effects, which work from top to bottom.

- **Color:** exposure, contrast, saturation, temperature, tint and the three color wheels.
- **LUT:** one of eight built-in looks or your own file. Only 3D `.cube` files work: 2 to 65 points per axis, at most
  16 MB each, 32 per project.
- **Blur**, **Sharpen** and **Vignette** are the other basic effects.
- **Chroma key** makes a color transparent, for example a green screen. Set the **Key color** (or press **Green screen**
  or **Blue screen**; in the Color workspace, **Pick in the picture** takes it from the picture). Raise **Similarity**
  until the background is gone, then soften the edge with **Smoothness**. **Spill suppression** removes color fringes.

**Crop and flip** are in the **Picture** tab under **Crop**. **Crop in the picture** lets you drag the edges on the
picture; `Enter` finishes.

**Blend and mask** is in the same tab. The **Blend mode** list mixes a clip with the tracks below it: Normal, Multiply,
Screen, Overlay, Soft light, Hard light, Darken, Lighten, Difference, Exclusion, Add, Subtract, Color dodge and Color
burn. **Mask shape** offers **None**, **Rectangle** and **Ellipse** and shows only a part of the clip. **Edit in the
picture** lets you drag the mask, **Feather** softens its edge and **Invert mask** shows the outside. The mask follows
its clip when you move, scale or rotate it.

The normal preview (WebGL2) draws effects, blend modes, masks and keying with the export's formulas. The simple 2D
preview shows crop and flip, but no effects, blend modes or masks, and says so.

## Transitions and Animations

A transition joins a clip to the next clip on the same video or overlay track. The clips overlap by its length, and the
transition belongs to the outgoing clip. There are 24 types in four groups: **Basic transitions** (Dissolve, Through
black, Through white, Through grayscale, Pixelate), **Wipes**, **Push and zoom** and **Shapes**.

- In the library's **Transitions** tab, click a type to put it behind the selected clip, or drag it onto a cut.
- In the inspector's **Motion** tab, **Transition to next clip** changes the type and the length.
- Click the mark on the timeline to change a transition, or press `Del` to remove it.

A new transition is half a second long, up to three seconds, and shorter than both clips. Types that the server's FFmpeg
cannot render are greyed out.

Pictures, titles and stickers can also appear and disappear with an animation. In the **Motion** tab under **Animation**,
choose **At the start** and **At the end**: **Fade**, **Slide up**, **Slide down**, **Slide left**, **Slide right**,
**Pop**, **Wipe** and **Blur**. Each lasts 0.2 to 3 seconds, half a second by default.

## Preview, Range Check and Export

**Preview.** The preview uses WebGL2, the browser's fast graphics, when the browser offers it. If it is missing or fails,
the preview switches to a simpler 2D drawing and shows a notice. Editing and export are not affected. **Preview quality**
above the picture plays the originals with **Full**; **Auto**, **Half** and **Quarter** play small copies (proxies, at
most 960 × 540) that are made in the background after an import. If a proxy fails, the original plays.

The eye button above the picture shows guides (**Safe area**, **Title area**, **Center lines**) and the scopes, and saves
the finished picture at the playhead with **Export current frame (PNG)**.

**Range check.** **Render range exactly** below the picture renders the in and out range, or five seconds around the
playhead, exactly like the export. Ranges over 60 seconds are refused. Compare with **Rendered**, **Split** and **Live
preview**; `Esc` closes the comparison.

**Export.**

1. Click **Export** in the header.
2. Choose a card: **Project size**, **Full HD**, **4K**, **Portrait**, **Square** or **Sound only**. Another size also
   changes the project; one undo brings the old size back.
3. Set video quality, audio quality and file name if you like. **Normalize loudness** brings the sound to a usual level.
4. Choose **Whole project** or, with in and out points set, **In to out** as the range.
5. Click **Start export**. You see the estimated size before you start.

The result is an H.264 / AAC MP4, or an M4A file with **Sound only**. Exports are rendered on the server in the
background, so you can keep editing. The list on the right shows them under **Running**, **Not finished** and
**Finished**. There you cancel an export, start it again, play it or download it. Closing the window does not cancel an
export. The server needs free disk space for the parts, the mixed audio and the output file. Other tasks are under
**Background jobs**, the round button in the header.

Admins set **Hardware encoding** (`video_studio.hardware_encoding`). **Automatic**, the default, tests the graphics
hardware and uses the first encoder that works; the result is kept for ten minutes. The GPU only encodes. If a GPU
export fails, it restarts once on the CPU. **Off (CPU only)** always uses the processor.

## Projects and Versions

The project button at the left of the header opens a panel: rename the project, open **Project settings** or **Versions**,
duplicate the project, or switch to a recently opened one. **All projects** opens the start page with every project. There
you can search, sort, open, rename, duplicate or delete projects; the `…` button on a card opens its menu. A copy keeps
the project file, its media and posters, but not exports or versions. Deleting a project removes its media, exports and
versions and cancels its tasks. This cannot be undone.

When you save and the newest version is at least ten minutes old, the previous state is kept as an automatic version (up
to 20). **Save version now** adds a version with an optional label. Up to 10 manual versions are kept. **Restore** saves
your changes first. A version that uses media you have since removed cannot be restored.

## Optional AI Clips

The **AI** tab in the library creates short clips from a text prompt through the provider set under
**Config → Media → Video Generation** (`video_generation.enabled`, default `false`). Video Studio's own switch is not enough: the
integration must be on, with a provider and its API key. Otherwise the tab offers no clip generation or does not appear.

Write what the clip should show under **Describe a clip** and click **Generate a clip**. **Start from a picture…** lets
you add a start image if the provider supports it. The provider also decides which durations you can pick. Generation uses
the existing `video_generation` budget and stops when the budget is used up or the project is at its storage limit.
Finished clips appear in the library. Agnes Video 2.5 generates text-to-video clips from 4 to 12 seconds here. If the
provider profile uses a chat model, the automatic choice is Agnes Video 2.5 Flash at 720p.

**Voiceover.** When text to speech is set up, **Create a voiceover** in the same tab, or **Create a voiceover…** under
**Import**, reads up to 5000 characters aloud. The sound lands in the media and, if you like, at the playhead. Cloud
voices can cost money.

### Plan Mode

The **Plan** workspace in the header turns your idea into a storyboard: a list of scenes with picture, action, narration
and length. It appears as soon as a project is open and plan mode is available. The agent plans, and you review and edit.
Planning only uses the language model; it generates no images, voices or videos.

- **Create plan**: describe your idea (at most 4000 characters) and pick the **Target length**. The agent plans; the board
  names the phase: *Scene outline*, *Scene details*, *Checking the plan* or *Revising a scene*. While the agent works,
  nothing on the storyboard can be changed.
- **Plan again…** has the agent plan a new storyboard; it replaces the current plan and your edits.
- **Stop** ends the running planning. The plan keeps what was planned so far.
- **Let the agent revise the scene…** gives the agent a job for exactly one scene and its transitions. **Add scene**,
  **Remove scene**, **Move up** and **Move down** change the storyboard. You can also drag a scene by its grip.
- Click a title, an action or a narration to change it. The panel on the right shows the rest of the chosen scene: the
  **Start image**, the **Transition to the next scene**, the image prompt, the **Negative prompt** and the lengths
  **Generate** and **Use**.
- **Style and sound** in the same panel applies to the whole plan: **Style**, **Characters**, **Music**, the narration
  voice, **Clip sound** and the **Target length**. With text to speech set up, **Read aloud** and **Read all aloud** speak
  the narration.
- Video Studio saves your edits in the project's plan shortly after the last input; **Save plan** saves at once. If
  another window edits the plan, the view shows the latest version.
- The bar at the bottom names the total length, the number of scenes and the open problems, for example "3 problems to
  fix". Click it to go to the first one. A problem stands at the scene it belongs to, such as a missing title, a prompt
  that is too long or a length the provider cannot generate.

**Limits.** A plan holds at most 12 scenes and 6 characters. The idea takes at most 4000 characters, the title 120, the
style 2000, the narration 600, a character's description 600 and the note of a revision 1000. The target length lies
between 5 and 120 seconds. The total length may reach 120 seconds and deviate from the target by at most 15 %, and at most
4 scenes may follow each other seamlessly. The plan document itself holds at most 256 KiB.

**Configuration.** Under **Config → Apps & workspaces → Virtual Desktop** → Video Studio → **Plan mode**:
- **Enable plan mode** (`video_studio.plan.enabled`, on by default) switches plan mode on.
- **Planning provider** (`video_studio.plan.agent_provider`) picks the language model; empty means the main LLM.
- **Planning model (optional)** (`video_studio.plan.agent_model`) replaces its model; empty means the model of the
  provider.
- **Planning jobs per day** (`video_studio.plan.max_daily_jobs`, 20 by default, 1–1000) limits new plans and scene
  revisions per day.
- **Planning time limit (seconds)** (`video_studio.plan.job_timeout_seconds`, 900 by default, 120–3600) ends a planning
  job that runs longer; the scenes planned so far stay.

Plan mode needs a video provider that supports it, such as MiniMax or Google Veo, and a configured video generation;
otherwise the view shows "Plan mode is not available". If the agent has no language model, it says "No language model is
available for planning.", and if the daily limit is reached, "Today's planning limit is reached. Try again tomorrow."

## Good to Know: Limits

| Item | Limit |
|---|---|
| Project length | 60 minutes |
| Tracks | 8 video, 8 audio, 8 overlay |
| Clips and markers | 2000 clips, 500 markers per project |
| Media file | 4096 MB by default (`max_asset_size_mb`, 1–32768) |
| Project storage | 16384 MB by default (`max_project_size_mb`, 1–65536), including previews and versions |
| Export file | 8192 MB by default (`max_export_size_mb`, at least 512 MB) |
| Render timeout | 7200 seconds by default (`render_timeout_seconds`, 30–14400) |
| Source picture | 16384 px per side, 64 megapixels; longer side at most 16 times the shorter side |
| Frame rates | 24, 25, 30, 50, 60 fps; NTSC 23.976, 29.97, 59.94 fps |
| Speed | 0.25× to 16× |
| Effects, keyframes, ramp points | 8 effects per clip; 64 keyframes per property, 512 per clip; 16 ramp points |
| Reverse | up to 5 minutes of source |
| Range check | up to 60 seconds |
| LUT files | 3D `.cube`, 2–65 points per axis, 16 MB each, 32 per project |

- Projects are saved in format version 3. Older AuraGo builds cannot open them, so update every installation that uses
  the same projects.
- Not available: animated stickers, automatic subtitles and an AI editing assistant.

## Keyboard Shortcuts

`?` shows this list in the app. The editing keys work in the **Edit** workspace.

| Key | Action |
|---|---|
| `Ctrl+K`, `?` | Search commands; show the shortcuts |
| `Space` | Play or pause |
| `J`, `K`, `L` | Play backwards, stop, play forwards (again: faster) |
| `←`, `→` | One frame back or forward (with Shift: one second) |
| `Home`, `End` | Go to the start or the end |
| `↑`, `↓` | Previous or next edit point |
| `I`, `O` | Set the in or out point at the playhead |
| `Shift+I`, `Shift+O`, `Alt+X` | Go to the in or out point; clear both |
| `M`, `Shift+M`, `Ctrl+Shift+M` | Add a marker; next marker; previous marker |
| `Ctrl+G` | Go to a timecode |
| `V`, `T`, `B` | Selection, Trim and Blade tools |
| `N`, `S` | Toggle snapping; split the selected clips at the playhead |
| `Q`, `W` | Trim the start or the end of the clip to the playhead |
| `Del`, `Shift+Del` | Delete; with Shift, close the gap too |
| `Ctrl+C`, `Ctrl+X`, `Ctrl+V` | Copy, cut, paste at the playhead (`Ctrl+Shift+V` inserts) |
| `Ctrl+Alt+V` | Paste attributes such as picture, sound or effects onto the selected clips |
| `Ctrl+D`, `Ctrl+A`, `Ctrl+L` | Duplicate; select all; link or unlink clips |
| `Alt+←`, `Alt+→` | Move the selection one frame (with Shift: ten frames) |
| `Alt+K`, `Alt+↑`, `Alt+↓` | Set or remove keyframes; previous or next keyframe |
| `Shift+E`, `Shift+F10` | Disable or enable the selected clips; open the clip menu |
| `+`, `-`, `Shift+Z` | Zoom the timeline in or out; fit the timeline |
| `Ctrl`+wheel, `Shift`+wheel | Zoom at the pointer; scroll the timeline sideways |
| `,`, `.` | Insert or overwrite the source monitor item |
| `#` (hold) | Show the picture without color correction in the **Color** workspace |
| `Ctrl+Z`, `Ctrl+Y`, `Ctrl+S` | Undo; redo (also `Ctrl+Shift+Z`); save |

## Privacy and Safety

- **Local processing.** Imports are copied. Editing, proxies, range checks and exports run on your AuraGo server with
  FFmpeg. The browser only draws the preview.
- **Storage.** Project media, posters, exports and versions live in the Desktop files under
  `Documents/Video Studio/<project-id>/`, by default inside `agent_workspace/virtual_desktop/`. Job state and preview
  files are kept under `data/video_studio/`.
- **Leaving the machine.** Only requests that you start leave the server: an AI clip sends your prompt and the start image
  you chose, planning sends your idea and the plan to the language model, and a voiceover with a cloud voice sends its
  text. Provider keys are never written into project files.
- **Audit and agent.** Video Studio writes no audit entries of its own, and the agent has no tool for it; plan mode only
  works on the plan. The read-only switches block every change. Stopping a running task still works.

## When Something Goes Wrong

| Message | What helps |
|---|---|
| "Video Studio is disabled in Settings." | An administrator turns on **Enable Video Studio** and **Enable Virtual Desktop**. |
| "FFmpeg is not available on this server." | Install FFmpeg and FFprobe, or set the path under **FFmpeg executable**, then click **Check Video Studio**. |
| "Enable Video Studio and install FFmpeg/FFprobe on the server. Open the app for details." | The check failed. Fix the two points above, save, and check again. |
| "Read-only mode prevents editing." | Read-only projects or the desktop's **Read-only mode** is on. An administrator must turn it off. |
| "Save failed" | Check the connection, then click the message in the header to save again. |
| "Changed elsewhere" | Another window changed the project and autosave is paused. Click the message and choose the version to keep. |
| "The project changed again. Review the conflict and try again." | Choose the version to keep, then try again. |
| "Could not load the project. Check your connection and try again." | Check the connection and reload the window. |
| "Could not import this media." | Check that another player opens the file. Video Studio reads it with FFprobe. |
| "This file is larger than the server limit." | Use a smaller file, or ask an administrator to raise the media size limit. |
| "This project has reached its storage limit. Remove media or use another project." | Remove unused media (**Remove unused media**) or use another project. |
| "This video is too wide or too tall. Its longer side may be at most 16 times its shorter side." | Crop or convert the video outside the editor, then import it again. |
| "The project reached its 60-minute limit." / "This project reached its clip limit." | Shorten the timeline or remove unused clips. |
| "Render range exactly works on up to 60 seconds. Move the in and out points closer together." | Shorten the in and out range. |
| "Rendering failed between … and …. Check the clips there and try again." | Check the clips in that part, then export again. |
| "The video is larger than the export size limit set in the Video Studio settings." | Export only a range, or ask an administrator to raise the export size limit. |
| "The server does not have enough free disk space for this export." | Ask an administrator to free disk space on the server. |
| "This task could not be completed." | Open **Background jobs** or the export list, check the entry and try again. |
| "The server's FFmpeg lacks a filter this project needs. Update FFmpeg or remove that effect or transition." | Remove that effect or transition, or ask an administrator to update FFmpeg. |
| The **AI** tab is missing or offers no clip generation | An administrator configures **Video Generation**. |
| "The video generation budget is used up for now." | Wait, or ask an administrator to check the budget. |
| "The provider status is unclear; it may still be processing. Check its status before making another paid request." | Check the provider's status before you start another paid generation. |
| "This .cube file cannot be used: line … is not valid." | Use a 3D `.cube` file with 2 to 65 points per axis. |
| "Preview proxy failed; the original plays" | The original plays. Use **Create preview proxy** in the item menu to try again. |

If the preview is slow or shows graphics errors, you can force the simple 2D preview in this browser only. In the browser's
developer console, run `localStorage.setItem('aurago.videoStudio.previewEngine', '2d')` and reopen Video Studio.
`localStorage.removeItem('aurago.videoStudio.previewEngine')` turns it off again.

---

**See also:** [Chapter 4: Web UI](./04-webui.md) · [Chapter 8: Integrations](./08-integrations.md) · [Chapter 14: Security](./14-security.md) · [Chapter 16: Troubleshooting](./16-troubleshooting.md)

---

**Previous Chapter:** [Chapter 25: CYD Creator](./25-cyd-creator.md)
**Next Chapter:** [Chapter 27: Bookshelf](./27-bookshelf.md)
