# Video Studio

Video Studio is the optional multitrack video editor in the Virtual Desktop.
It edits copied project media, keeps the timeline as JSON, and exports an MP4
with server-side FFmpeg. AI clip generation is optional; editing and exporting
do not require an AI provider.

## Enable and check

Enable the Virtual Desktop, then enable **Video Studio** in its configuration
section. Save the settings and select **Check Video Studio**. The app also
explains unavailable capabilities when opened from the Desktop.

```yaml
video_studio:
  enabled: false
  readonly: false
  ffmpeg_path: ""
  max_asset_size_mb: 4096
  max_project_size_mb: 16384
  max_export_size_mb: 8192
  render_timeout_seconds: 7200
  hardware_encoding: auto
  hardware_device: ""
  plan:
    enabled: true
    agent_provider: ""
    agent_model: ""
    max_daily_jobs: 20
    job_timeout_seconds: 900
```

An empty executable path discovers `ffmpeg` and `ffprobe` on the AuraGo server's
PATH. A custom FFmpeg path uses FFprobe in the same directory. Both programs,
H.264 encoding (`libx264`), AAC encoding, and the editor's required filters must
be available. The regular AuraGo Docker image already includes FFmpeg; Video
Studio does not create another container. Native installations must provide a
compatible FFmpeg build separately.

Some effects and transitions need further FFmpeg filters. **Check Video Studio** and the editor report what the
server's FFmpeg lacks; the editor greys those choices out, and an export or range check of a project that uses one
stops at once with a message saying so.

Size settings use MiB (1,048,576 bytes). The asset limit is 1–32768 MiB; the
project limit must be at least the asset limit and at most 65536 MiB. The export
limit is at least 512 MiB (a smaller value from an older configuration is raised to
512 MiB) and never exceeds the project limit. The render timeout is 30–14400 seconds. These are admission and job limits, not operating
system memory isolation. FFmpeg runs under the AuraGo server account; allow
enough free disk space for source copies, staging, previews, and exports.
The project quota includes its cached previews. Uploads have an overall read
window of at least fifteen minutes (longer for large asset limits, sized for
4 MiB/s) and a thirty-second idle deadline.

**Plan mode.** Plan mode is on by default and has its own block in the Video Studio part of the Virtual Desktop
configuration, under the heading **Plan mode**. The agent turns an idea into a storyboard of scenes that you review and
edit in the **Plan** workspace. Planning only uses the LLM: it generates no images, voices or videos, and it needs Video
Generation with MiniMax or Google Veo. Its five settings are **Enable plan mode**, **Planning provider** (the LLM
provider for planning jobs: **Main LLM** uses the main route with its configured failover, a chosen provider is pinned
to the job without failover), **Planning model (optional)** (replaces the model for planning jobs; empty is the model of
the provider), **Planning jobs per day** (new plans and scene revisions, between 1 and 1000) and **Planning time limit
(seconds)** (a planning job that runs longer stops and keeps the scenes planned so far, between 120 and 3600).

## Editing

**Start page.** Under **New project** choose a shape: **Landscape**, **Portrait**, **Square** or **Feed** (4:5). A dialog
asks for name, size and frame rate; **Create project** opens the project. **Plan with the agent** starts a project with a
storyboard and appears when plan mode is available. Below that, **Projects** lists your projects (see Media and projects).

Sizes are landscape 720p, 1080p, 1440p and 4K, portrait 720p, 1080p and 4K, square 720p, 1080p and 2160p, and 4:5 at
1080 × 1350. Frame rates are 24, 25, 30, 50 and 60 fps and the NTSC rates 23.976, 29.97 and 59.94 fps. **Project
settings** change the name, size and frame rate later. A frame-rate change rounds every clip time to the new rate in one
undoable step. The timeline supports up to sixty minutes, eight video, eight audio and eight overlay tracks, and 2000
clips.

**Header.** It shares the title bar of the window with the menus **Project**, **Edit** and **Window** and the window
buttons, so the editor gets the height. Drag a free place in it to move the window. In a narrow window words give way to
icons, and the menus become one menu button. From left to right:
- The project button with the project's name. It opens a panel to rename the project and to reach **Project settings**,
  **Versions**, **Duplicate project**, the recently opened projects, **New project** and **All projects**.
- The save state: **Saved**, **Not saved**, **Saving…**, **Save failed** or **Changed elsewhere**. Click it to save now,
  to try again, or to choose which version to keep.
- The workspaces **Plan** (with plan mode), **Edit** and **Color**. A workspace is an arrangement of the window for one
  kind of work; all of them show the same project.
- Undo and redo, and **Search commands**.
- **Background jobs**, a round button with the number of tasks. It appears while there is something to show.
- **Export**, which opens the export workspace.

The window menus **Project** and **Edit** hold the same project and clipboard commands.

**Command search.** Press `Ctrl+K` or click **Search commands** and type what you want to do. The list finds commands,
clips and markers, shows the shortcut of each command, and says why a command is not possible at the moment. Every
effect, transition and sticker is in the list too.

**Edit workspace.** The library is on the left, the viewer in the middle, the inspector (the settings of the selected
clip) on the right and the timeline below. Drag the borders between them to change their size; double-click a border for
the standard size. Tabs at the window's edges close and reopen the library and the inspector. In narrow windows the
inspector opens above the timeline when you select a clip.

**On a phone.** The picture stays at the top. The bar at the bottom opens **Media**, **Titles**, **Effects** and **Clip**
as sheets; **More** holds everything else, for example stickers, transitions, the plan, color and the settings. Pull a
sheet down to close it. In the timeline, swipe to scroll, tap a clip to select it and drag its white ends to trim it. Hold
a clip for its menu, or hold and move to carry it to another place. Two fingers zoom. Turned on its side, the phone shows
the picture on the left and the timeline on the right.

The library has the tabs **Media**, **Titles**, **Stickers**, **Effects**, **Transitions** and, when the server can
generate clips or read text aloud, **AI**.
- Import with **Import** → **Upload…** or **From files…** (files that are already on the Desktop), or drop files into the
  window. Imports are copied; editing never modifies the original file.
- **+** on a library item places it at the playhead. You can also drag an item onto a track. Video tracks take still
  images as well as videos.
- A click on a title (**Title**, **Subtitle**, **Lower third**, **Credits**) or a sticker puts it at the playhead on a
  free overlay track. An overlay track holds titles, stickers and other pictures.

Uploaded JPEG and GIF pictures are stored as PNG; a GIF gives its first picture. The **From files…** dialog offers video,
audio, PNG and WebP pictures and `.cube` files. Videos wider or taller than 16:1 are refused on import. Export, range
render and frame export refuse a timeline that uses such a video, with a message. Still images are not limited. A very
wide or tall still on a **Cover** clip is trimmed around its center to at most 16 times the clip's shape before scaling;
the clip shows the same picture and the export does not run out of memory.

**Viewer.** The bar above the picture switches between **Source** and **Program** (the timeline), and offers the project
format, the preview quality (**Auto**, **Full**, **Half**, **Quarter**) and full screen. The preview quality trades
detail for smooth playback and does not affect exports (see Preview engine, proxies and range check). The eye button
opens the view menu: **Safe area**, **Title area** and **Center lines** draw guides on the picture that are never
exported, **Scopes** opens the measuring instruments, and **Export current frame (PNG)** saves the whole picture at the
playhead with all tracks, titles, masks and effects.

Under the picture:
- Click the time, or press `Ctrl+G`, to go to a timecode.
- Drag the wheel next to it to move frame by frame (`Shift`: ten frames).
- The other buttons go to the start and the end, step one frame, play, set the in and out points, loop, add a marker,
  open the scopes and render a range exactly.

Click a picture, title or sticker to select it. Drag it to move it (`Shift`: along one axis) and drag a corner to scale
it (`Shift`: width and height freely, `Ctrl`: around its center). It snaps to the edges, the middle and the guides; `Alt`
switches snapping off while you drag, and `Esc` takes the drag back.

**Inspector.** It has tabs for the kind of clip: **Picture**, **Color**, **Motion**, **Sound** and **Clip**, and **Text**
for titles. Sections fold with a click on their heading. Drag a value sideways to change it (`Shift`: faster, `Alt`:
finer), or click it and type. Time fields take seconds or minutes and seconds (`4,5` or `1:04.5`). Double-click a value
to reset it. The arrow on a section heading resets the section. Right-click a value for **Reset** and the keyframe
commands. With several clips selected, the inspector offers what they have in common. Without a selection it shows the
project, the in and out points with **Set in** and **Set out**, and the list of markers.

Text is rasterized by the browser before import, so preview and export use the same pixels; the text and its style stay
editable in the project. Double-click a title on the timeline to edit its text. The **Text** tab sets font, size, color,
alignment, background and outline.

If a source's audio continues after its video ends, both preview and export hold
the final video frame for the remaining clip duration, including trimmed tails.

**Timeline tools.** Selection (`V`), Trim (`T`) and Blade (`B`). A line in the timeline says what the mouse and the
modifier keys do at the pointer.
- *Selection:* dragging or dropping a clip overwrites what lies underneath. Hold `Ctrl` to insert instead, which moves
  later clips on every unlocked track. Drag an edge to trim; with `Shift` the gap closes too. Locked tracks never change.
- *Trim:* dragging the cut between two clips rolls it, so one clip gets longer and the other shorter (hold `Shift` to
  ripple that edge instead). A free edge ripples the rest of the track. Dragging the middle of a clip slips its content,
  and with `Alt` slides the clip between its neighbors. The viewer shows the edited frame while you drag.
- *Blade:* a click cuts the clip (`Shift`: every unlocked track, `Alt`: without its linked sound).

`Esc` takes back a drag that is still running. Select several clips with `Shift`/`Ctrl`+click, a frame drawn on empty
track space or `Ctrl+A`. `Del` deletes, and `Shift+Del` deletes and closes the gap. The **Magnetic: close gaps** button
closes gaps whenever clips are moved or deleted, and **Snapping (N)** makes edits stick to clips, the playhead, markers
and the in and out points. Right-click a clip or empty track space (or press `Shift+F10` on a focused clip) for a menu; a
command that is not possible stays gray and says why.

`S` splits the selected clips at the playhead. `Q` and `W` trim the start or the end of the clip under the playhead to
it. `Ctrl+C`, `Ctrl+X` and `Ctrl+V` copy, cut and paste at the playhead (`Ctrl+Shift+V` inserts). `Ctrl+Alt+V` pastes
chosen attributes onto the selected clips. `Ctrl+D` duplicates, and `Alt+←`/`Alt+→` move clips by one frame (`Shift`:
ten).

**Sound on the timeline.** A clip with its own sound has two grips for fading in and out (up to five seconds). Audio
clips also have a line for the volume: drag it (`Shift`: finer) or double-click it for 100 %. The same values are in the
**Sound** tab. The meter beside the timeline shows the level in dB; the loudspeaker above it switches only the playback
sound in the browser, never the export.

**Moving around.** `Space` plays and stops. `J`, `K` and `L` play backwards, stop and play forwards; repeated presses
double the speed up to eight times, and `K` with `J` or `L` steps one frame. `←` and `→` step one frame (`Shift`: one
second), and `Home` and `End` go to the start and the end. `↑` and `↓` jump to the previous or next edit point on the
unlocked, visible tracks. `I` and `O` set the in and out points at the playhead, `Shift+I` and `Shift+O` go to them and
`Alt+X` clears both; you can also drag the points in the ruler. The loop button plays from in to out, or the whole
timeline when they are not set.

`Ctrl`+wheel zooms at the pointer, `Shift`+wheel scrolls sideways and `Shift+Z` shows the whole project. The overview strip
above the ruler shows the whole project: drag the window to scroll, its edges to zoom.

**Markers.** `M` adds a marker at the playhead; a second `M` on a marker opens it. `Shift+M` and `Ctrl+Shift+M` step to
the next and the previous marker. Markers are flags in the ruler: click to go there, drag to move, double-click to edit
name, color, note and duration. Right-click a flag for more commands.

**Tracks.** The icon at the start of a track header makes the track the target for pasting and for the source monitor
(one track per kind). Next to the name are mute, hide, lock and, on audio tracks, **Solo**. Solo changes only what the
preview plays and is not saved. The `…` menu, also on right-click, renames and moves the track, adds a track above or
below, sets the height (small, medium or large) and deletes the track. An empty track goes at once; a track with clips
asks first, and a locked track must be unlocked first. The deletion can be undone. Double-click a name to rename the
track. Drag a header onto another header of the same kind to change the order. Heights and targets are remembered in this
browser for each project.

**Linked clips.** `Ctrl+L` links the selected clips, or unlinks them when they already share a link. Clicking a linked
clip selects its whole link group; hold `Alt` while clicking to select the clip alone, or switch off **Select picture and
sound together** above the timeline. Dragging a selected clip moves the selection (`Alt` when you start the drag: only that clip);
trims and cuts follow the link group (`Alt`: one clip alone, for example to let the sound start earlier than the
picture). **Detach audio** in the inspector or the clip menu moves a video clip's sound to an audio clip on a free audio
track, and **Reattach audio** removes that audio clip again (if the audio clip was deleted on its own, it gives the video
clip its sound back; a copy pasted without its audio clip keeps its sound). A link group holds up to 16 clips; cuts,
overwrites and inserts inside linked clips put the parts after the cut into a new group, and a cut inside a transition is
refused for the whole group.

**Speed, reverse and freeze frame.** These are in the inspector's **Clip** tab and the clip menu.
- **Speed** plays a clip faster or slower, from 0.25 to 16×. The clip keeps its source range and changes length; **Keep
  duration** changes the source range instead. Audio keeps its pitch up to 4× and is silent above that.
- **Reverse** (**Play backwards** in the inspector) works on up to five minutes of a clip, counted together with its
  linked parts of the same media, and imports a media item marked as reversed. Reversing a reversed clip again gives back
  the plain name. The clip keeps its place and its linked parts of the same media are mirrored around it, so picture and
  sound stay in sync; if a mirrored part would not fit on its track, Reverse is refused until you make room or unlink it.
- **Freeze frame** inserts a two-second still at the playhead.
- **Export frame as PNG** saves the original source frame of the clip at the playhead. The download appears in
  **Background jobs**. **Export current frame (PNG)** in the view menu saves the finished picture of all tracks instead.
- `Shift+E` disables or enables the selected clips: a disabled clip stays on the timeline but is neither shown nor
  exported. A label gives a clip a color on the timeline.

**Overlaps.** Transitions (24 types, see Transitions and animation) belong to the outgoing clip. Adjacent clips overlap
by exactly the transition duration; arbitrary overlap on the same track is rejected. Place simultaneous elements on
separate tracks.

**Saving.** The project saves itself; `Ctrl+S` saves at once. `Ctrl+Z` undoes and `Ctrl+Y` or `Ctrl+Shift+Z` redoes, up to 30
steps, also in the Plan workspace. Project saves use strong ETags. A second window cannot silently overwrite a
newer save. The editor retains a small local timeline draft for recovery and offers it when it is newer than the saved
project; copied media stays on the server. Closing the editor waits for its save guard.

`?` or the command **Keyboard shortcuts** opens the list of all shortcuts. Editing keys work in the Edit workspace.

### Source monitor

Here you look at one library item and choose the part you need before it goes onto the timeline. Double-click an item in
the library, or choose **Open in source monitor** in its menu. **Source** and **Program** above the picture switch
between the item and the timeline; `Esc` returns to the timeline. The source has its own transport with `J`/`K`/`L`, in
and out marks with `I`/`O` (`Shift+I`/`Shift+O` go to them, `Alt+X` clears them) and a strip with pictures or a waveform.
Playback stops at the end of the item. Marks are remembered per item in this browser.

**Insert** (`,`) inserts and **Overwrite** (`.`) overwrites the item on the target tracks (the video, audio and overlay
targets); the item stays loaded when you return to the timeline, so both keys work there too. With timeline in and out
set, the item lands at in with out − in frames, and its in mark decides where the source starts; nothing is stretched, so
a source too short for that length is refused. With only in set, it lands at in with its full length; with only out set,
it ends at out; with neither, it lands at the playhead. Afterwards the playhead moves to the end of the edit. Images last
5 s unless the in and out points define the length. A video with sound lands as a linked pair (picture detached from its
sound, sound on the audio target) when an audio target is active, otherwise as one clip with its sound.

Drag the picture onto a track to place the item, or drag the **Picture only** or **Sound only** handle to place only that
part at the drop point (`Ctrl` inserts). A drop places the marked range, or the whole item, and ignores the timeline in
and out points; the picture needs a track that accepts it and the sound needs an audio track, otherwise the drop is
refused and nothing changes. A picture-only video clip keeps its embedded sound silent.

The handles also work from the keyboard and with a plain click: `Enter`, `Space` or a click places that part at the edit
position on the matching target track (picture on the video target, or on the overlay target when that one takes the
media; sound on the audio target), overwriting what is there; `Ctrl+Enter` (or a `Ctrl`-click) inserts instead. The same
rules as for `,` and `.` apply (timeline in and out, the playhead, the marks), the same refusals appear, and the playhead
moves to the end of the edit.

## Media and projects

**Find media.** The search field looks through every folder. **Filter by kind** shows only videos, audio, images or LUTs
(color tables). **View and sorting** switches between **Tiles** and **List** and sets the order; in the list, click a
column header to sort and click again to reverse. Move the pointer over a video tile to look through it. The inspector
shows the metadata of the selected media.

**Folders.** **New folder** is in the **Import** menu and below the media (use `/` for subfolders, up to four levels).
Rename and delete folders from their right-click menu; deleting a folder moves its media and subfolders to the folder
above after a confirm. Drag media onto a folder, or onto a name in the path above the media, to move it, or use **Move to
folder…** in the item menu.

**Item menu.** Right-click an item to open it in the source monitor, add it to the timeline, show the clips that use it
(**Show in timeline**), rename it (`F2`), move it, create a preview proxy, or remove it (`Del`). `Enter` adds the focused
item at the playhead. Select several items with `Ctrl` or `Shift`+click: a bar at the bottom adds, moves or removes them
together.

**Clips from the Camera app.** **Send to Video Studio** in the Camera app opens Video Studio with the dialog **Add this
clip**. Choose a project, or start one with **New project**. The clip goes into the project's media; the timeline stays as
it is. The video itself stays in the Desktop's `Videos` folder, also when you cancel.

**Remove media.** Removing media that the timeline uses first takes its clips off the timeline
(one undo step, gaps stay) and then deletes the file; **Remove unused media** deletes every item no clip uses. While the
files are deleted, editing and undo wait a moment. If a removal is interrupted (for example by a restart), the media is
already gone from the bin; removing it again finishes the job, and so do the next start and the next time the bin loads,
which also clears files that interrupted imports left behind. A window that has the same project open drops removed media it does not
use the next time it saves; if its timeline still uses that media, it asks which version to keep, and **Replace the latest
version** keeps its changes without the removed media and the clips that used it. Visual media gets a poster when it is
imported; media without one gets it in the background (while no export or other task runs) and shows it the next time the
bin loads.

**Versions.** Each project keeps automatic versions: when you save and the newest version is at least ten minutes old, the
previous saved state is kept (up to 20). Open **Versions** from the project button. **Save version now** keeps a copy with
an optional label (up to 10). Versions count toward the project's storage limit. **Restore** first saves your changes and
keeps the current state as a version, then reloads the restored project; a version that uses media you have since removed
cannot be restored.

**Projects.** **All projects** in the panel of the project button, or in the **Project** menu, opens the start page. Each
card shows the project's picture, length, shape, last change and storage. Click a card to open the project. Search by
name and sort by **Last changed** or name. The `…` button or a right-click opens, renames (`F2`), duplicates or deletes
(`Del`) a project and opens its versions; `Esc` returns to the open project. A duplicate copies the project file, its
media and posters (not exports, previews or versions) in the background; a copy that the server could not finish (it
stopped during the copy) is removed when it starts again. Deleting a project asks you first and cancels its running
tasks.

## Keyframes and speed ramps

**Animate a clip.** A keyframe stores a value at one moment; between two keyframes the value changes by itself. Position,
width, height, rotation, opacity, crop, mask and most effect values can change over time. To animate a value:
1. Move the playhead into the selected clip.
2. Click the empty diamond next to the value in the inspector. The current value becomes the first keyframe.
3. Move the playhead and change the value. Every change at the playhead sets a keyframe there: a field, a position
   button, **Full frame** or dragging the box in the viewer.

The diamond adds or removes a keyframe at the playhead, and the arrows beside it jump to the previous or next keyframe. A
new keyframe takes the easing of the keyframe before it. To stop animating, right-click the value and choose **End the
animation, keep the value**: this removes its keyframes and keeps the value at the playhead. The keyframe controls work
only while the playhead is inside the selected clip.

**Keyframes stay with the picture.** A keyframe belongs to a frame of the source, not to a place on the timeline.
Trimming, splitting, slipping, sliding and speed changes keep every keyframe on the same picture content. A split copies
the keyframes to both parts, so the motion continues across the cut. Keyframes outside the visible part of a clip are
kept. Reverse mirrors them, Freeze frame takes the values at the frozen frame, and a frame-rate change rescales them.
Paste attributes has a Keyframes group that copies them with the same timing relative to the clip start. Its Picture
group writes a key at the playhead for each animated value and changes the field only for static values; an animated
value is skipped while the playhead is outside the clip. With the Keyframes group in the same paste, the target's keys
are replaced instead.

**Easing.** Between two keyframes the easing (the curve) of the first one applies:
- Linear.
- Ease in, Ease out, and Ease in and out (smooth cubic curves).
- Hold: the value jumps at the next keyframe.

Before the first and after the last keyframe the value stays constant. A property holds up to 64 keyframes and a clip
up to 512.

**Keyframe rows on the timeline.** Click the diamond in the head of a clip, or choose **Show the keyframes below the
clip** in the clip menu, to open rows below the clip. The summary row has a diamond for every frame that holds keyframes,
and the chevron shows one row per property and the speed lane. A mark's shape shows its easing: a diamond for Linear, a
circle for the smooth curves, a square for Hold.
- Click a diamond to select it; `Shift` adds to the selection.
- Drag a diamond along the timeline in whole frames; with snapping on, it snaps to the playhead.
- `←`/`→` move the selection by one frame (`Shift`: ten), and `Del` deletes it. `Del` never deletes the clip there.
- Double-click a diamond to put the playhead on it.
- Right-click a diamond, or press `Shift+F10`, for its easing, **Copy keyframes**, **Paste keyframes at the playhead**
  and **Delete the selected keyframes**.

Copied keyframes can be pasted on another picture clip with the same spacing.

**Speed ramps.** A speed ramp changes the speed within a clip. A video clip on a video track has a **Speed ramp** section
in the inspector's **Motion** tab:
- **Ramp up:** up to twice the speed, easing in and out.
- **Ramp down:** from twice the speed down.
- **Slow middle:** a quarter of the speed between 40 % and 60 % of the clip.
- **Custom:** a flat ramp that you shape in the speed lane.
- **None:** back to 1×.

Presets start from the clip's speed (1× when it already has a ramp). They keep the clip's source range and move the
later clips on the track, like a speed change. With **Keep duration** on they keep the clip's length and use more
or less of the source, which needs enough media.

**Edit in the timeline** opens the speed lane (**Speed over time**). It draws the speed on a logarithmic scale, from 0.25×
at the bottom to 16× at the top. In the lane:
- Drag a point sideways to move it, and up or down to change its speed.
- `←`/`→` move the point by a frame (`Shift`: ten), and `↑`/`↓` change its speed (`Shift`: by a factor of two).
- Double-click the lane to add a point, and press `Del` to remove one.
- Right-click a point for its easing.

A ramp holds up to 16 points. An edit the media cannot hold is not applied.

While a clip has a ramp, its Speed field shows **Ramp**. Entering a number replaces the ramp with that
constant speed; undo brings the ramp back. Slip and Reverse are not available on a ramped clip: reverse it first, then
add the ramp. Reverse is also unavailable when another clip of the same media that is linked to this one has a ramp;
its menu item and button are disabled. Freeze frame and Export frame as PNG take the frame the ramp shows at the playhead.

**Sound of ramped clips.** A ramped clip's own sound is muted in the preview and in the export. The inspector says so,
and the clip shows a ramp badge with a crossed-out speaker. Use **Detach audio** to
keep the sound: the detached audio clip plays at normal speed and is not ramped.

**Shortcuts.**
- `Alt+K` adds or removes keyframes of every animated property of the selected clip at the playhead.
- `Alt+↑` and `Alt+↓` jump to the previous or next keyframe.
- `Del` in the keyframe rows deletes the selected keyframes.

The shortcuts also work on keyboards where Option or AltGr changes the typed character, and while a button has focus.
In a text or number field they keep their usual meaning there. The keyboard overview lists them.

**Preview and export.** The preview shows keyframes and ramps with the same formulas as the export, in the WebGL2 and in
the 2D drawing; golden tests compare both with FFmpeg's frames. The export moves and turns animated pictures exactly on
every frame, whatever segments it renders in. Exports of keyframed clips need FFmpeg's `sendcmd` filter, which the
FFmpeg 5.1 builds of supported systems include. When it is missing, **Check Video Studio** reports it and such an export
stops with a message.

## Color and picture

**The Color workspace.** Click **Color** in the header to correct the color of the film clip by clip. It works on the
selected picture clip under the playhead, otherwise on the topmost one there.
- **Choose a clip** in the film strip below the picture. A click goes to the clip; a sideways drag runs through it.
- **Choose a look** on the left: **No look**, one of the eight built-in looks or one of your **Own LUTs**. Point at a
  tile to see it in the viewer; click to use it. The strength is set above the tiles. **Load LUT** adds your own `.cube`
  file.
- **Adjust the color** below the picture. The three wheels are Lift (**Shadows**), Gamma (**Midtones**) and Gain
  (**Highlights**). Drag the point of a wheel towards a color, and turn the dial below it for the brightness (`Shift`:
  finer, double-click: reset). Beside them, **Exposure and color** holds exposure, contrast, saturation, temperature and
  tint. The color effect is added by itself with the first change.
- **Effects, Mask and Key** are at the right end of the same area. **+** adds an effect.
- **Compare** with the buttons above the picture. **Before** shows the picture without color correction: click to switch,
  or hold the button or the `#` key to look only briefly. The button beside it splits the picture into before and after;
  drag the line, or double-click it to put it back in the middle. If the computer cannot paint both halves in time, the
  split picture waits until playback stops.
- **Measure** with the scopes on the right: waveform, RGB parade and vectorscope. The button **Scopes to show** chooses
  which are open.

The inspector's **Color** tab in the Edit workspace has the same exposure, look and wheels in a smaller form, and **Open
in the Color workspace** leads here.

**Crop and flip.** The **Crop** section in the inspector's **Picture** tab crops a video, image or sticker by percent of
its source on each side (left, top, right and bottom; at most 95 % per side and per pair of opposite sides) and flips it
horizontally or vertically. Crop values always refer to the unflipped source, so a flip keeps the crop on the same
content. Titles take no crop or flip.

**Crop in the picture** shows the crop in the viewer. A dashed outline marks the whole source, and the crop has
handles on its corners and edges. Use the button while the playhead is inside
the clip. Cropping ends when you select another clip, move the playhead out of the clip, or press `Enter` or `Esc`.
- Drag a handle to crop, or drag inside the crop to move it. `Shift` keeps the shape at a corner and one axis while
  moving; `Ctrl` moves the opposite edge too.
- With the crop focused, the arrow keys move it by 1 % (`Shift`: 10 %); on a focused handle they move that edge.
- Each drag and each key press is one undo step.

Crop values have keyframes like the position: while a crop value is animated, a drag or key at the playhead sets a
keyframe there.

**Effects.** The **Effects** section of the **Picture** tab holds up to 8 effects per visual clip, titles and stickers
included, applied from top to bottom. **Add effect** lists the effects by category. Each effect can be folded, switched
off, reset and removed. Drag its grip, or press `Alt+↑` or `Alt+↓` on its header, to change the order. Every number except
the blur radius can have keyframes, with the same diamonds as the position.
- **Color:** exposure (in stops), contrast, saturation, temperature (in kelvin; higher values warm the picture), tint
  (positive values add magenta), and three color wheels for lift (shadows), gamma (midtones) and gain (highlights).
  Drag on a wheel to set its point: the angle is the hue and the distance from the center is the strength. The arrow
  keys move the point (`Shift`: larger steps), and a double-click or `Del` resets it. Each wheel's level has its own
  control.
- **LUT:** a look table with an intensity. Its **Look** offers none (no change), the eight built-in looks (Warm,
  Cool, Teal and orange, Black and white, Faded film, High contrast, Vintage, Bleach bypass) and the project's LUTs.
  **Upload .cube** imports a file and selects it for that effect.
- **Blur:** a soft blur. Its radius is a share of the picture height (up to 5 %), so it looks the same at every size.
- **Sharpen:** contrast-adaptive sharpening with a strength.
- **Vignette:** darkens towards the corners, with an amount and a size (a share of the picture height).

**Crop before or after the effects.** With a fixed crop, the effects see only the cropped picture. When the crop has
keyframes, the effects run on the whole picture first and the crop follows. The Effects section says so: a vignette
then centers on the uncropped picture, and a blur uses the full picture height.

**LUT files.** Import `.cube` files like other media: upload them, drop them into the window, pick them from the
Desktop files, or use **Load LUT** in the Color workspace or **Upload .cube** in a LUT effect. Video Studio accepts 3D
LUTs:
- 2 to 65 points per axis (`LUT_3D_SIZE`), optionally with `DOMAIN_MIN`/`DOMAIN_MAX` or `LUT_3D_INPUT_RANGE`;
- at most 16 MB per file and 32 LUTs per project.

1D LUTs and unknown keywords are refused, and a file that cannot be parsed names the bad line. A render refuses more than
64 LUT effects playing at the same time (only enabled clips on visible tracks count), with a message that too many LUT
effects play at the same time in one part of the timeline. In the library a LUT
shows as a tile with its colors, with its own **LUTs** filter while the project has LUTs. Drag it onto a clip to add a LUT
effect with it, or press its **+** to add it to the selected clip. A LUT that an effect uses counts as used. Removing
it asks first, removes those effects in the same undo step, and then deletes the file.

**Effects in the library.** The **Effects** tab shows the effects (**Color and picture**) and the built-in looks
(**Looks**) on a picture of your project. Click one, or press `Enter` or `Space`, to put it on the selected clip, or drag
it onto any clip in the timeline. The search field above the tiles filters them while you type. Effects that the server's
FFmpeg lacks are greyed out. The transitions have their own tab with its own search (see Transitions and animation).

**Paste attributes** has two more groups: **Crop, flip, blend mode and mask** (the crop, the flips, the blend mode and
the mask; mask values that the target animates get a keyframe at the playhead, and a source without a mask removes the
target's mask) and **Effects** (the whole stack with its keyframes, timed relative to the clip start).

**Preview and export.** The WebGL2 preview draws every effect with the same formulas as the export, and golden tests
compare it with FFmpeg's frames. The 2D drawing shows crop and flip but no effects, and its notice says so. If the
graphics driver cannot draw an effect, the preview leaves that effect out and a notice says so; the export is not
affected. Effects the server's FFmpeg lacks are still drawn in the preview and marked **No export** in the inspector.
An export that needs them stops with a message, and **Check Video Studio** lists the missing filters.
- The export applies effects at the source's resolution. Sizes such as the blur radius and the vignette scale with
  the picture, so preview and export match.
- Sharpening has no radius and works on pixels, so at preview size a large source can look sharper in the preview
  than in the export.
- In the **Auto**, **Half** and **Quarter** preview qualities, the WebGL2 preview runs the effects at the size the
  picture is drawn, at most 1280 pixels on the long edge. That makes playback much lighter (see Preview engine,
  proxies and range check), and fine detail after sharpening or a key may look slightly different. **Full** runs the
  effects at the source's size, up to the preview's size: it is the exact preview.
- A blur or sharpening on a picture that the preview enlarges looks a little weaker in the preview than in the export,
  because the browser enlarges pictures with a simpler filter than FFmpeg. At the picture's own size the two match.
- A keyframed LUT intensity and a keyframed vignette make that step of the export about 20 and 12 times slower; a
  fixed intensity below 100 % about 4 times. Use them where they matter.

## Compositing

**Blend modes.** The **Blend mode** list in the section **Blend and mask** (inspector, **Picture** tab) decides how a
visual clip mixes with the tracks below it. Titles and stickers have the list too. The modes are **Normal** (the
default), **Multiply**, **Screen**, **Overlay**, **Soft light**, **Hard light**, **Darken**, **Lighten**, **Difference**,
**Exclusion**, **Add**, **Subtract**, **Color dodge** and **Color burn**.
- The clip's opacity, its mask and its transparent areas still count. Where the clip is half transparent, the result
  lies halfway between the picture below and the blended picture.
- Gaps and fully transparent parts change nothing in any mode.
- During a transition between two clips with the same mode, the overlap blends with that mode. When the modes differ,
  the overlap uses Normal, and the inspector says so.
- A mode that the server's FFmpeg cannot export is greyed out in the list. A clip that already uses one keeps it, and
  an export that needs it stops with a message; **Check Video Studio** lists the missing filters.

**Masks.** A mask shows one part of a visual clip and hides the rest. The same section offers **None**, **Rectangle** and
**Ellipse** as **Mask shape**; the Color workspace has them in the **Mask** tab. Choosing a shape adds a mask in the
middle of the clip; **None** removes the mask with its keyframes. The mask belongs to the clip's box: moving, resizing or
rotating the clip carries the mask along, while crop, flips and effects change only the picture under it.
- X and Y place the top left corner of the unrotated mask, as percentages of the clip box's width and
  height. Width and height set its size in the same way. Rotation turns the mask about its center.
- **Feather** softens the edge: it is the width of the soft band, centered on the outline, in percent of the clip box
  height (0 to 50 %).
- **Invert mask** shows the outside instead of the inside.
- Position, size, rotation and feather can have keyframes, with the same diamonds as the position.

**Edit in the picture** shows the mask in the viewer while the playhead is inside the clip:
- Drag inside the outline to move the mask, or drag a corner or edge handle to resize it while the opposite side stays
  in place. The round handle above the mask rotates it, and the handle below it softens the edge.
- `Shift` keeps to one axis while moving, keeps the shape at a corner and rotates in steps of 15°. `Ctrl` moves the
  opposite edge too.
- With the mask focused, the arrow keys move it by 1 % of the box (`Shift`: 10 %). On a focused size handle they move
  that edge; on the rotate handle they turn the mask by 1° (`Shift`: 15°); on the feather handle they change the
  feather by 0.1 % (`Shift`: 1 %).
- `Enter` or `Esc` ends mask editing; so do selecting another clip and moving the playhead out of the clip. Mask
  editing and **Crop in the picture** replace each other.
- Each drag and each key press is one undo step. While a mask value is animated, a drag or key at the playhead sets a
  keyframe there.

**Chroma key.** The **Chroma key** effect makes a colored background transparent, for example a green screen. It is
in the **Key** category of **Add effect** and in the library's **Effects** tab; in the Color workspace, use **Add a key**
in the **Key** tab. A new chroma key goes to the top of the effect stack, so it sees the camera picture before any color
effect.
- **Key color** is the background color. Pick it, press **Green screen** or **Blue screen** in the inspector, or use
  **Pick in the picture** in the Color workspace and click the background.
- **Similarity** sets how close a color must be to the key color to disappear; raise it until the background is gone.
- **Smoothness** softens the step between kept and removed colors; 0 makes a hard edge.
- **Spill suppression** (**Color fringe** in the Color workspace) removes the green or blue cast that the background
  leaves on edges and hair. Other key colors use whichever of green and blue is stronger in them.
- Similarity, smoothness and spill suppression can have keyframes. The key color cannot.

**Editing.** Splitting, duplicating, copying and pasting a clip keep its blend mode, mask and mask keyframes.
**Reverse** reverses mask keyframes like the other keyframes. **Freeze frame** keeps the blend mode and the mask as they
are at that frame, without keyframes. **Detach audio** gives the sound clip neither.

**Preview and export.** The WebGL2 preview draws blend modes, masks and chroma keys with the export's formulas. Golden
tests compare it with FFmpeg's frames, and each of these cases also checks that the change the preview makes follows the
change the export makes. The 2D drawing shows none of them, and its notice says so; mask editing still works there and
shows the outline. If the graphics driver cannot draw a blend mode or a mask, the preview shows the clip in Normal or
without its mask, and a notice says so; the export is not affected.
- A mask with keyframes is computed for every frame at a quarter of the clip box's resolution and then scaled up. A
  very hard edge (feather 0) can therefore sit up to about 1.3 pixels away from the preview's edge.
- Export cost at 1080p, measured with FFmpeg 8.1 and FFmpeg 5.1:
  - a mask with keyframes adds about 15 ms per frame on FFmpeg 8.1 and about 37 ms on FFmpeg 5.1;
  - a mask without keyframes on a clip that does not move is computed once per export segment and costs about 0.2 to
    0.4 seconds (measured: 3.2 ms per frame on FFmpeg 8.1 and 6.9 ms on FFmpeg 5.1 over a 50-frame clip);
  - each blend mode other than Normal adds about 3 to 8 ms per frame and track; a layer that mixes three modes with
    Normal adds about 16 to 31 ms per frame;
  - a chroma key adds about 4 to 6 ms per frame.

  Keyframed masks cost the most, so use them where they matter. Many keyframed masks playing at the same time make an
  export noticeably slower. If the server's FFmpeg lacks a filter that blend modes or masks need, the export stops with
  a message, and **Check Video Studio** lists the filter.

**Videos with their own alpha channel.** A video with an alpha channel, such as WebM VP9 with alpha, is treated as
opaque in the export, because FFmpeg's built-in VP9 decoder drops the alpha. The browser preview may still show the
transparency. This also applies when such a clip is keyed.

## Transitions and animation

**Transitions.** A transition joins a clip to the clip after it on the same video or overlay track. It belongs to the
outgoing clip, and the two clips overlap by its length. In the inspector's **Motion** tab, the **Transition to next clip**
section has a button that shows the current type; its tooltip says **Choose a transition**. Press it to open the list. It
starts with **None**, then four groups. Choosing a type applies it and closes the list. `Esc` closes the list without a
change and returns the focus to the button. `Tab`, `Enter` and `Space` work in the list, and the arrow keys move between
the types:
- `←` and `→` go to the previous or next type.
- `↑` and `↓` go to the type above or below, also into the group before or after.
- `Home` and `End` go to the first or last type.

Types that the server's FFmpeg lacks are skipped, and the keys stop at the ends of the list.

**Length** sets the overlap. It moves in steps of about a tenth of a second, goes up to three seconds, and stays shorter
than both clips. It is off while the clip has no transition. Choosing a type from **None** gives the transition half a
second, or less when the clips are short, as the library does. Only clips too short for any transition refuse
it, with a notice. On the timeline, click the transition mark to open these settings, press `Del` to remove the
transition, or right-click it for **Edit transition** and **Remove transition**.
- **Basic transitions:**
  - **Dissolve** is a cross-fade.
  - **Through black** and **Through white** pass through that color.
  - **Through grayscale** turns the outgoing picture gray, then brings the incoming one in from gray.
  - **Pixelate** cross-fades through square blocks that are largest in the middle.
- **Wipes:**
  - **Wipe from left**, **Wipe from right**, **Wipe from bottom** and **Wipe from top** move a hard edge across the
    picture; the name says where the incoming clip enters.
  - **Soft wipe from right** and **Soft wipe from left** use a soft edge.
  - **Diagonal from bottom right** and **Diagonal from top left** start in that corner and sweep a soft edge diagonally
    across the picture.
  - **Clock wipe** sweeps clockwise from 12 o'clock.
- **Push and zoom:**
  - **Push from right**, **Push from left**, **Push from bottom** and **Push from top** slide the incoming clip in and
    push the outgoing one out.
  - **Squeeze vertically** squeezes the outgoing picture into a band across the middle of the frame, with the incoming
    picture showing above and below it.
  - **Zoom in** magnifies the outgoing picture about its center until the frame shows only its center, then cross-fades
    to the incoming clip.
- **Shapes:**
  - **Circle opens** opens the incoming clip from the center, with a soft edge.
  - **Circle closes** shrinks the outgoing picture into a circle at the center, while the incoming clip fills the frame
    from the corners.
  - **Circle through black** and **Rectangle through black**: the outgoing picture shrinks into black, then the incoming
    one grows out of it.

Every type has a small picture in the list. Blue is the outgoing clip, orange the incoming one, and white arrows show
the direction.
- **Through black**, **Through white**, **Circle through black** and **Rectangle through black** are opaque. On an
  overlay track their color covers the tracks below, as in FFmpeg. **Through grayscale** keeps each picture's own
  transparency, so the transparent parts of an overlay clip stay transparent during it.
- **Through grayscale** needs an FFmpeg that computes it correctly. When Video Studio checks the server's FFmpeg, it
  renders a tiny test of this transition. FFmpeg 5.1 (as in Debian 12) fails the test, so the type is greyed out there
  and **Check Video Studio** lists it as missing. A clip that already uses it keeps it, but its export stops with a
  message. FFmpeg 8.1 passes the test. If the test cannot finish (it times out or the check is cancelled), the type is
  greyed out too, and an export that uses it stops with a message.
- A type that the server's FFmpeg lacks is greyed out in the list and in the library. A clip that already uses one
  keeps it.

**Transitions in the library.** The **Transitions** tab lists the types in the same four groups. Point at one to see it
move.
- Click a transition, or press `Enter` or `Space` on it, to set it between the selected clip and the clip after
  it. The selected clip must be on a video or overlay track; without one, a notice asks you to select the clip before
  the cut or to drop the transition on a cut. As in the inspector, the later clips on the track move so that the two
  clips overlap by the transition's length.
- Drag one onto the cut between two clips that touch or overlap on one track. The half of the clip under the pointer
  decides which cut, and that cut is marked while you drag. Dropping anywhere else changes nothing, and a notice
  explains where to drop.
- A new transition is half a second long, or shorter when the clips are short. A transition that is already there
  keeps its length. Each drop or click is one undo step and selects the outgoing clip.

**In and out animations.** Every picture, title and sticker has an **Animation** section in the **Motion** tab with the
lists **At the start** and **At the end**. Each has a preset and a **Length** from 0.2 to 3 seconds; a new animation is
half a second long. The presets:
- **Fade** fades the clip in or out.
- **Slide up**, **Slide down**, **Slide left** and **Slide right** move the clip in that direction. The in animation
  arrives from 15 % of the frame's width (left and right) or height (up and down) away, and slows down as it lands. The
  out animation leaves the same way. Both fade at the same time.
- **Pop** grows the clip from 60 % to a little over its size (108 %) and settles it back to 100 %. It fades in over the
  first 30 % of the animation. As an out animation, the clip grows to 108 % over its first 30 %, shrinks to 60 %, and
  fades out over its last 30 %.
- **Wipe** reveals the clip's box from left to right; as an out animation it hides the box from left to right.
- **Blur** starts strongly blurred and fades in while it sharpens; as an out animation it blurs while it fades out.

Timing and composition:
- The length counts timeline frames from the clip's edge, so speed changes and speed ramps do not change it. The first
  frame of an in animation and the last frame of an out animation are fully hidden.
- On a short clip, each animation plays over at most half of the clip, and the inspector says how long it really plays.
  The stored length stays, so the animation gets its full length again when the clip grows.
- Animations add to keyframes. Opacity multiplies, slides move the box that the keyframes give, and Pop scales it about
  its center; the keyframe values themselves never change. A slide or pop may take the clip partly outside the frame.
- A mask moves and scales with the animated box. The wipe works on the clip's box after the mask.
- Blend modes see the animated opacity. Inside a transition, each clip plays its own animation, and the transition
  mixes the two.

**Editing.**
- Splitting a clip (also with the blade) and clearing a range keep each animation only on the piece that keeps the
  matching edge of the clip: the in animation on the piece that starts the clip, the out animation on the piece that ends
  it.
- Trims, slips, slides and speed changes keep both.
- Duplicating, copying, pasting and **Reverse** keep both; Reverse does not swap them.
- **Freeze frame** gives the still no animation, and **Detach audio** gives the sound clip none.
- A frame-rate change keeps each length in seconds as closely as the new rate allows.
- **Paste attributes** has an **In and out animations** group. A side that the source lacks is removed from the target.

**Preview and export.** The WebGL2 preview draws every transition and every animation with the export's numbers. Golden
tests compare both with FFmpeg's frames, and each case also checks that the preview changes the picture as much as the
export does. The simpler 2D drawing shows Dissolve, Through black and the left and right wipes as in the export, and all
other transitions as a dissolve. It shows Fade, the slides, Pop and Wipe, but no blur: Blur only fades there.
- Costs at 1080p with four filter threads (the export's setting), in milliseconds per frame, as FFmpeg 8.1 / FFmpeg 5.1.
  The figures are the fastest of three runs and carry about 10 ms of noise on 8.1. A transition's figure is the extra
  time per overlap frame over the same two clips cut without it. An animation's figure is the extra time per frame over
  the same clip without the animation.
  - **Transitions:** Dissolve 20 / 24; Circle opens 46 / 27; Clock wipe 45 / 38; Pixelate 38 / 30; Push from right 25 /
    29; Zoom in 33 / 33. The other types were not timed.
  - **Fade:** about 6 / 8 during the animation; outside it, within the noise.
  - **Slide:** about 2 to 7 / 7 to 9 during the slide. Slides and Pop move the whole clip onto the moving-picture path,
    which adds about 0 to 14 / 4 to 6 for every frame of the clip (one run measured 35 for Slide left outside its span).
  - **Pop:** about 21 / 12 during the animation, and about 7 / 6 for every frame of the clip outside it. A masked clip
    with a slide or pop also computes its mask for every frame.
  - **Wipe:** about 1 / 5 during the animation; outside it, within the noise.
  - **Blur:** about 36 / 47 during the animation. On a still, 56 / 76 during the animation and 15 / 19 outside it. On
    video, the figure outside the animation (9 / 11) is about the noise level.

## Preview engine, proxies and range check

**Preview engine.** The timeline preview draws with WebGL2 when the browser offers it. It shows what the export
renders for position, size, rotation, opacity, **Contain** / **Cover**, the effects, blend modes, masks and keys, every
transition and the in and out animations; the
opaque transitions (through black or white, and the circle and rectangle through black) cover the tracks below as well,
like the export. When WebGL2 is missing, fails to start, or the browser loses the graphics
context three times within a minute, the preview switches to a simpler 2D drawing and shows a notice in the preview
area; editing and exporting are not affected. A single lost context is restored without a notice. The source monitor
always uses the 2D drawing because it shows the media unchanged.

Troubleshooting a graphics driver: the hidden browser setting `aurago.videoStudio.previewEngine` forces the 2D
drawing. In the browser's developer console run `localStorage.setItem('aurago.videoStudio.previewEngine', '2d')` and
reopen Video Studio; `localStorage.removeItem('aurago.videoStudio.previewEngine')` turns it off again. Only the value
`2d` has an effect. The setting applies to this browser only and has no control in the editor.

Known differences between preview and export:
- Hold last frame: while a video seeks or buffers, the WebGL2 preview keeps the clip's last frame. The 2D drawing skips
  a clip that has no decoded frame yet.
- Sources without color tags: browsers and FFmpeg may convert untagged video with different color matrices (FFmpeg
  assumes BT.601 for untagged input). Such sources can look slightly different in the preview than in the export;
  BT.709-tagged sources, which cameras and phones write for HD video, match.
- Fade through black uses the curve measured from FFmpeg's `fadeblack` output. Go, the preview and the golden tests
  share the same numbers, so preview and export agree within two brightness steps of 255 on the FFmpeg versions tested
  (5.1 and 8.1).

**Scopes.** Scopes are instruments that measure brightness and color. In the Edit workspace, the scopes button below the
picture or **Scopes** in the view menu opens a panel beside the picture:
- **Histogram:** how many pixels have each brightness, from dark on the left to bright on the right. Red, green and blue
  are colored bars, and luma (BT.709 weights) is the white line. Pure black and pure white may reach the top without
  flattening the rest.
- **Waveform:** the luma of every column of the picture, from left to right, with 0 % at the bottom and 100 % at the
  top. The lines mark 0, 25, 50, 75 and 100 %.
- **Vectorscope:** the color of every pixel, as BT.709 Cb to the right and Cr upwards. Gray sits in the center, and
  stronger colors lie further out. Two circles help judge saturation, the small squares mark the 75 % color bars (red,
  yellow, green, cyan, blue and magenta), and the skin-tone line points to the upper left.

The buttons in the panel show or hide each one; at least one stays shown. This browser remembers whether
the panel is open and which scopes it shows. `Esc` in the panel closes it. The Color workspace has its own scopes
(waveform, RGB parade and vectorscope) on the right.
- The scopes read a small copy of the finished frame (256 × 144 pixels): at most ten times a second while playing, and
  while paused after every change to the picture. A closed panel costs nothing.
- They show the timeline preview only. The source monitor has no scopes, and the panel hides there.
- With the simpler 2D drawing they show that drawing, which has no effects.
- While **Render range exactly** compares, they show the live preview, not the rendered video.
- Full screen shows only the picture.

**Proxies.** A proxy is a small copy of a video for smooth playback. As soon as a video's import finishes, the editor asks
the server for one: at most 960 × 540 at the
source frame rate (at most 60 fps; an unknown rate uses 30 fps). Proxies are made one at a time per project so exports
are not held up. The library marks videos whose proxy is waiting, in progress or failed. The preview quality decides what plays: **Full** plays the originals, and
**Auto**, **Half** and **Quarter** play the proxy once it is ready. If a proxy fails, the original plays. The source
monitor always plays originals. **Create preview proxy** in the item menu makes one for a video that has none. Proxies
count toward the project's storage.

**Performance.** Video Studio was measured in Chrome with a 1080p project at 30 fps: four full-frame video layers, each
with two effects (color and blur; a look and a vignette; sharpening and color; a chroma key and a vignette). A
preview is smooth when every layer shows all 30 frames per second.
- A discrete graphics card (Intel Arc B580) plays the project smoothly at every preview quality, from the originals
  too.
- Integrated graphics (an Intel UHD chip, and the AMD Radeon graphics of a Ryzen 5 5500U) play it smoothly in **Auto**
  once the proxies are ready: 30.0 and 30.0 frames per second. Proxies are made as soon as an import finishes, so this
  is the usual case.
- **Auto**, **Half** and **Quarter** run the effects at the size the picture is drawn, at most 1280 pixels on the long
  edge. With the 1080p originals (before the proxies are ready) the Intel chip then shows 30.0 and the AMD chip 29.1 of
  30 frames per second. The AMD chip's limit is decoding the four 1080p videos in software.
- **Full** plays the originals and runs the effects at the full picture size. It is the exact preview; the integrated
  chips show 27.8 and 25.4 frames per second there. Use **Full** to judge fine detail, and **Auto** (once the proxies are
  ready) for smooth playback on weak graphics. **Half** is smooth on the Intel UHD chip but not quite on the AMD chip.
- Export: an export of the same project, 60 seconds long, takes about 300 seconds with FFmpeg 8.1 and 321 seconds with
  FFmpeg 5.1 (6.0 and 5.6 frames per second, about 5 times the length of the video). The effects take 80 % and 63 % of
  that time. Exports always apply the effects at the source's full resolution; the preview settings never change an
  export.

**Render range exactly.** This button below the picture renders a short part of the timeline through the
export pipeline, so you can check what the export will show: the in/out range when both points are set, otherwise
5 seconds around the playhead. It renders at 540 lines (the width follows the project's aspect ratio) with the export
encoder, falling back to the CPU like an export. A range longer than 60 seconds is refused with a notice; nothing is
shortened. The project is saved first. While the range renders, the viewer shows the progress; then the rendered picture
lies over the preview and follows the timeline.
- **Rendered** shows the rendered video with its sound, **Live preview** the preview, and **Split** both halves at the
  same frame; drag the line between them or move it with the arrow keys.
- **Out of date** appears after an edit inside the range; **Render again** renders it anew, also after a failure.
- `Esc` or **Close the comparison** ends the comparison and cancels a render that is
  still running; closing the window lets it finish like other jobs.

Each project keeps one temporary result in its preview folder: it counts toward the project's storage, is
replaced by the next range check, and is removed with the project or when old jobs are cleaned up. It is never listed
among exports.

**Project version 3.** Projects are saved in format version 3. Projects and saved versions in an older format are
upgraded step by step to version 3 when they are opened, restored or saved. The step from version 2 to 3 changes no
content; version 1 projects first get the version 2 duration backfill and open at 30 fps. The upgrade is one-way: older
AuraGo builds cannot open version 3 projects, so update every AuraGo installation that opens the same projects.

## Exports and background jobs

**Export a video.**
1. Click **Export** in the header. The button needs at least one clip on the timeline.
2. Choose a card: **Project size**, **Full HD**, **4K**, **Portrait** (1080 × 1920), **Square** (1080 × 1080) or **Sound
   only** (an `.m4a` file with AAC sound). A size other than the project's changes the project to that size when the
   export starts; one undo brings the old size back.
3. Set what you need: the resolution, the video quality (**Draft (fast)**, **Standard (balanced)**, **High**, **Master
   (visually lossless)**), the audio quality (128, 192, 256 or 320 kbit/s), the file name and **Normalize loudness**
   (−14 LUFS after EBU R128, a usual level for online video).
4. For a part of the project choose **In to out** as the range. You can drag the two grips on the film strip or move them
   with the arrow keys (`Shift`: ten frames).
5. Check length, format and estimated size, then click **Start export**.

The list **Exports** on the right has three groups. **Running** shows the progress and the time left, and can cancel an
export. **Not finished** names the reason and offers **Start again**. **Finished** plays the video, downloads it and,
when email is set up on the Desktop, sends it. An export of a range without a file name of its own is downloaded as
`<project> (in-out).mp4`. You can go on editing while an export runs.

Exports are rendered in segments of about ten seconds. Every clip is read from its own position in the
source, so late clips in long recordings start quickly. Audio is mixed for the whole export and encoded once.
The server needs free space for the segments, the mixed audio (about 1.4 GB per hour) and the final file; an
export stops early with a clear message when the space is missing. A failed export names the part of the
timeline where it failed. `max_export_size_mb` limits one export file (at most the project limit); a bigger
export stops with a message that names the export size limit or the project storage limit.

The result is an H.264 / AAC MP4 (or an AAC `.m4a`) in the Desktop project files. Preview proxies,
import probing, rendering, range checks, frame exports, project duplication, voiceovers and AI generation are background
jobs; proxies and range checks show where they are used (the library and the viewer), not in the job list. Closing an
app window does not cancel a job. Reopening the project reattaches to its status, and **Background jobs** offers explicit
cancellation. For AI generation the list offers **Stop tracking**, because the provider may go on working.

Shutdown interrupts unfinished work. Interrupted imports and renders are not
reported as successful. An interrupted AI request may already have incurred a
provider charge; its status is uncertain and AuraGo does not repeat it
automatically. Cancelling local work does not guarantee that a remote provider
cancels or refunds its generation.

The app's read-only switch and Desktop permissions prevent new mutations.
Stopping an existing job remains possible after write access is revoked.
Publication is checked again before a completed background job writes its result.

## Hardware encoding

`hardware_encoding: auto` tests the graphics hardware once (VAAPI, Intel Quick Sync and NVIDIA NVENC on Linux;
NVENC, Quick Sync and AMD AMF on Windows) and uses the first encoder that works for exports, range checks and preview
proxies. `off` always uses the CPU (libx264); `vaapi`, `qsv`, `nvenc` or `amf` test only that encoder.
`hardware_device` selects the render node for VAAPI and Quick Sync on Linux (default `/dev/dri/renderD128`).
Decoding and picture composition stay on the CPU; the GPU only encodes. When the GPU
fails during an export, the export restarts once on the CPU; the finished job's result records the encoder
(`encoder`) and the fallback (`encoder_fallback: true`).
**Check Video Studio** shows the chosen encoder. The test result is kept for ten minutes or until the
configuration changes; an export that had to fall back to the CPU tests again next time.
Preview proxies may grow to 2 GiB, enough for hour-long sources.

The Docker image includes VA drivers for AMD (Mesa) and, on amd64, for Intel (iHD for Broadwell and newer,
i965 for older GPUs). Intel Quick Sync (QSV) additionally needs the oneVPL/Media SDK runtime, which the image
does not include, so Intel GPUs encode through VAAPI in the container. Pass the render node into the
container and add the group that owns it:

```yaml
services:
  aurago:
    devices:
      - /dev/dri:/dev/dri
    group_add:
      - "110"   # numeric GID of /dev/dri/renderD128 on the host: stat -c %g /dev/dri/renderD128
```

Native installations: install the VA driver for your GPU (for example `mesa-va-drivers` for AMD,
`intel-media-va-driver` or `i965-va-driver` for Intel) and add the AuraGo service user to the `render` group.

## Optional AI clips

Configure the existing **Video Generation** integration and its provider first; the library then has the **AI** tab.
Write what the clip should show under **Describe a clip**, choose aspect ratio and duration if they are offered, and
click **Generate a clip**. **Start from a picture…** opens a dialog in which you can also choose a start image, when the
provider supports it.

Video Studio uses the configured model, provider credentials in the Vault,
generation limits, and the existing video-generation budget category. The provider determines the durations and
start-image support shown by the editor. Generated clips are imported into the project library and
can be cut like uploaded clips.

A project that has already reached its storage quota cannot start a paid
generation. The quota is checked again before importing the result because
other edits may have used space in the meantime. Local storage or import errors
are reported separately from provider failures; they do not imply a refund.
Video Studio shows a confirmed provider rejection with its HTTP status when
available. If the outcome is unclear, check it with the provider before
submitting another paid request.

MiniMax and Veo can receive a supported local start image through their existing
provider-specific image payloads. Agnes Video 2.5 supports 4–12 second text-to-video
clips in this app. The automatic Agnes model is Video 2.5 Flash at 720P when
the provider profile uses a chat model. Local project files are kept private. Images leave the server only after the user submits a supported AI request.
MiniMax has no independent aspect-ratio control in the current adapter, so the
editor does not offer that selection for MiniMax generation. The project's
landscape, portrait, or square export format remains independently selectable.

## Voiceover (Vertonung)

A voiceover reads a text aloud and turns it into an audio file. Open it with **Import** → **Create a voiceover…** or with
**Create a voiceover** in the **AI** tab. Both appear when the text-to-speech voice for Video Studio is ready. Enter
up to 5000 characters; a blank line makes a longer pause. **Create voiceover** starts the job. The text is split at the
provider's limit and each piece is synthesized separately. Pieces pause 150 ms after a split, 350 ms after a sentence and
800 ms at a blank line. The
result is one `.m4a` file (AAC, 48 kHz mono) in the media library, named after the first words, for example
`Voiceover – Es war einmal ein alter Fischer, der….m4a`. With **Place at the playhead** ticked (the default), it is
also placed on the timeline at the playhead captured when you start the job.

The voice picker appears only for providers with a voice list: Phonon (installed voices), Piper, Supertonic and
OpenAI. Every other provider, xAI included, speaks its configured voice. The dialog names the provider and voice
before you start.

In the Plan workspace, **Style and sound** has a narration voice field, and each scene with narration text offers **Read
aloud** (**Read again** once it has audio). Its player and measured length show beside the scene; a length that would not
fit the scene is marked red. **Read all aloud** voices the scenes that have text but no audio, one after another. Pending
edits are saved before a voiceover starts. Changing a scene's narration text drops that scene's stored audio, because
the audio no longer matches the text.

Each voiceover is a job in **Background jobs** and can be cancelled between pieces. Starting one needs write access to Video
Studio. Local providers (Phonon, Piper, Sanotts, Supertonic and speech_lab) need nothing more. Cloud providers (ElevenLabs,
Google, MiniMax, Mistral, OpenAI, Resemble, StepFun and xAI) bill per use, so they need admin rights as generation does;
a write token gets 403 `desktop_scope_required`. A read-only setup refuses both. Restoring a version is refused while a
voiceover runs. The cloud provider bills the request to your account. Video Studio adds no character budget beyond the
5000-character limit per job.

## Scope and verification

Video Studio focuses on short videos. It does not include animated stickers, automatic subtitles, or an AI editing
assistant. Provider credentials and runtime state are never stored in project JSON. No agent tool is added by enabling
the editor.

Local verification includes model validation, real FFmpeg video/audio fixtures, file and job permission tests, conflict
handling, and browser flows. Golden-frame tests render the same frames in the WebGL2 preview and through FFmpeg and
compare them: every effect, blend mode, mask, key, transition and animation. Most cases also check that the preview
changes the picture as much as the export does. The FFmpeg tests run on FFmpeg 8.1 and on FFmpeg 5.1 (as in Debian 12).
Six opt-in benchmarks sit behind `AURAGO_VIDEO_STUDIO_BENCHMARK=1`: the preview's frame rate on several graphics chips,
the export speed (see Preview engine, proxies and range check), the per-frame share of effects and blend modes, the
animation and transition costs, the compositing costs and the peak memory of a blend split. A local pass does not
establish rendering speed on a particular home-lab server or acceptance of a paid generation by an external provider.
