# Chat soundscapes and the Ocean aquarium

Developer reference for two parts of the chat UI: the soundscape system, which gives any chat theme an optional sound pack, and the live aquarium that backs the Ocean theme. The user view is in the web UI chapter of the manuals ([English](manuals/en/04-webui.md), [Deutsch](manuals/de/04-webui.md)).

## Soundscapes

### Files

| File | Role |
| --- | --- |
| `ui/js/chat/soundscape.js` | Controller. Holds the registry `packs`, the header button, the panel, the settings, the tab claim and the reaction to theme changes. Part of `chat-runtime.bundle.js`. |
| `ui/js/chat/soundscape-engine.js` | Web Audio engine. Loaded on demand (`AuraLazyAssets.loadScript`) only when the switch is on and the active theme has a pack. Not part of the bundle. |
| `ui/js/chat/chat-activity.js` | Emits the chat events and the audio transitions. Part of `chat-runtime.bundle.js`. |
| `ui/img/soundscapes/<pack>/` | One folder per pack: `manifest.json`, `LICENSE.txt` and the audio files. Shipped with the packaged web assets. |
| `ui/lang/chat/*.json`, `ui/lang/common/*.json` | Labels. The panel texts use `chat.soundscape_*`, the button label uses `chat.aria_soundscape` (in `lang/common`). |
| `ui/chat_soundscape_test.go` | `TestChatSoundscapeManifestsAndRegistry`: registry, manifests, hashes, size budget, licence note, button placement. |
| `scripts/test-soundscape-scheduler.mjs` | Node test of the scheduler, event gate, scene gap, event detail clamping, ducking, clip curve and reverb impulse. |

The controller hides the header button for any theme without a pack. The button sits left of the theme picker and right of the speaker toggle. On a theme change the controller stops the engine with a 1.2 s fade when the new theme has no pack, and switches to the new pack when it has one.

### Give another theme a soundscape

1. Create the folder `ui/img/soundscapes/<id>/`. `<id>` is the value of `data-theme` for that chat theme.
2. Add the audio files. The engine decodes them with `decodeAudioData`, so any format the browser decodes works. The shipped pack uses Ogg Vorbis (`.ogg`). Music tracks stream through an HTML audio element and are not decoded.
3. Add `manifest.json` (schema below).
4. Add `LICENSE.txt`. The Go test requires the phrase `no third-party recordings` in it. State the origin of every file there.
5. Add one line to the registry in `ui/js/chat/soundscape.js`:

   ```js
   const packs = {
       ocean: '/img/soundscapes/ocean/manifest.json',
       forest: '/img/soundscapes/forest/manifest.json'
   };
   ```

   The key is the theme id and must match `[a-z0-9-]+`. The entry must be a quoted key, a colon, a quoted path under `/img/soundscapes/` ending in `/manifest.json`, and a comma when another entry follows. The Go test reads the first entry and requires it to be `ocean`, so keep `ocean` first. `window.AuraChatSoundscapes.register(theme, url)` adds an entry at run time, but the registry line is the supported way.
6. Rebuild the chat runtime bundle with `npm run build:ui`, because `soundscape.js` is part of it. Engine edits (`soundscape-engine.js`) need no rebuild.
7. Run the tests in [Testing](#testing).

A new soundscape is data: a folder, a manifest and the registry line. The engine itself does not change. One exception exists in the controller: the status line names a sound only for the ids in the `SOUNDS` list of `soundscape.js` (for example `whale`, `train` or `radar`). The name comes from `random[].id`, `events.<name>.name` or, without those, the file name of a random or scene sound. Any other name is announced as "ambient sounds". A new sound name therefore also needs an entry in `SOUNDS` and a `chat.soundscape_sound_<name>` key in every `ui/lang/chat/*.json` file.

### Manifest schema

The engine reads only the fields below. It refuses any manifest whose `schema` is not `1`. Values written as `[min, max]` are drawn uniformly from the range each time they are used. A single number is used as it is. Units are seconds (s), decibels (dB), hertz (Hz) and a 0 to 1 linear factor where noted.

| Field | Type, unit | Default | Use |
| --- | --- | --- | --- |
| `schema` | number | required | Must be `1`. |
| `id` | string | none | Not read by the engine. Keep it equal to the registry key. |
| `gainDb` | dB | 0 | Pack gain. Multiplies the master slider. |
| `space.decayS` | s | 2.5 | Length of the generated reverb impulse. |
| `space.lowpassHz` | Hz | 3000 | Low pass of the reverb impulse. |
| `space.wet` | 0 to 1 | 0 | Reverb send for shots that do not set `wet`. |
| `sceneGapS` | s | 0 | Minimum time between any two scene sounds (`scene:*`) of the pack, whatever their name. |
| `beds[].id` | string | none | Name in the stats. Must match `busy.bed` for the busy-only bed. |
| `beds[].src` | file name | required | Looped ambience. Started at a random offset. |
| `beds[].gainDb` | dB | 0 | Level of the bed. |
| `beds[].busyDb` | dB | 0 | Added while the chat is busy. |
| `beds[].busyOnly` | boolean | false | Bed is silent unless the chat is busy. |
| `beds[].hours` | `[from, to]` | always | Local hours in which the bed is heard, for example `[20.1, 5.5]` for the night. The range may run over midnight. The engine looks at the clock every 20 s and fades within 8 s. |
| `beds[].lfo.depthDb` | dB | none | Total swing of a slow level modulation, from minus half to plus half of the value. The LFO is used only when `depthDb` and `periodS` are both set. |
| `beds[].lfo.periodS` | s | none | Period of the modulation. |
| `music.gainDb` | dB | 0 | Level of all music. |
| `music.fadeS` | s | 10 | Crossfade length. Shortened to one third of the track length when that is shorter. |
| `music.gapS` | s or `[min, max]` | 0 | Silence between tracks. 0 means an equal-power crossfade into the next track. A value above 0 fades out, waits, then starts the next track. |
| `music.order` | string | shuffle | `"sequence"` plays in list order. Any other value, or none, shuffles. A shuffle never repeats a track back to back. |
| `music.tracks[].src` | file name | required | One track. |
| `music.tracks[].seconds` | s | 60 | Length used until the browser reports the duration. |
| `random[].id` | string | file name without number | Name in the status line (see the `SOUNDS` note above). |
| `random[].src` | file name or list | required | Entries without `src` are skipped. Each play takes the next file from a shuffled bag. |
| `random[].everyS` | `[min, max]` s | `[30, 60]` | Gap between plays. A single number is not read and the default applies. |
| `random[].gainDb` | dB or `[min, max]` | -18 | Level of each play. |
| `random[].pan` | -1 to 1 or `[min, max]` | 0 | Stereo position. |
| `random[].rate` | factor or `[min, max]` | 1 | Playback rate. |
| `random[].lowpassHz` | Hz or `[min, max]` | none | Low pass. Absent means no filter. |
| `random[].wet` | 0 to 1 or `[min, max]` | `space.wet` | Reverb send. |
| `events` | object | none | Keyed by event name, see below. |
| `events.<name>.src` | file name or list | required | One play is picked from a shuffled bag. |
| `events.<name>.gainDb` | dB | -18 | Level. |
| `events.<name>.rate` | factor or `[min, max]` | random 0.97 to 1.03 per play | Playback rate. |
| `events.<name>.lowpassHz` | Hz or `[min, max]` | none | Low pass. |
| `events.<name>.wet` | 0 to 1 or `[min, max]` | `space.wet` | Reverb send. |
| `events.<name>.minGapS` | s | see below | Minimum time between two plays of this event. |
| `events.<name>.priority` | boolean | false | The scene sound ignores `sceneGapS`. Its own `minGapS` still applies, and playing it restarts the pack-wide gap. |
| `events.<name>.name` | string | scene sounds: file name without number | Name in the status line while this event sounds, like `random[].id`. |
| `busy.attackS` | s | 1.8 | Fade time of the beds when the chat becomes busy. |
| `busy.releaseS` | s | 5 | Fade time of the beds when the chat becomes idle. |
| `busy.bed` | bed id | none | Bed that is silent unless busy (same as `busyOnly`). |
| `license` | file name | none | Not read by the engine. The Go test requires the file to exist. |
| `files` | object | none | Size and hash of every file (see the size and hash rule). `seconds` and `lufs` are recorded for reference only. Neither the engine nor the test reads them. |

Event names: `enter` is started by the engine, once, when the pack is ready and the page is visible. `sent`, `start`, `received`, `done` and `error` come from the chat. `scene:<name>` comes from the scene of the active theme. The chat-activity keys `busy` and `idle` are not sound events. They are passed to the event path too, so an entry with one of these names would also play, but no pack defines them.

Default minimum gap per event name (`EVENT_GAP_S` in the engine): `sent` 0.25 s, `received` 0.25 s, `start` 1 s, `done` 1 s, `error` 1 s. All other names (`enter`, `scene:*`) use 0.25 s. `minGapS` replaces the default when it is above 0. A scene sound that is refused (its own gap, `sceneGapS` or the voice limit) does not restart its gap and does not take a file from its shuffled bag.

### Event detail

`window.AuraChatActivity.emit(type, detail)` may change the one shot it starts, for example `emit('scene:laser', {pan: -0.4})`. Only finite numbers count; anything else is ignored.

| Field | Range (clamped) | Effect |
| --- | --- | --- |
| `pan` | -1 to 1 | Stereo position. Replaces the manifest `pan` (center when there is none). |
| `gainDb` | -24 to 6 | Added to the manifest `gainDb`. |
| `rate` | 0.5 to 2 | Multiplies the playback rate. |

Limits and timing taken from the engine:

- At most 3 random one shots play at once, and each entry has at most one voice. When an entry is still playing, the limit of three is reached, the tab is hidden or the mix is silenced, the entry is planned again 3 to 8 s later.
- At most 6 event voices play at once, of which scene sounds may use 4, so chat sounds still find a voice. A sound whose file is still loading already counts.
- The first random play of an entry comes between 0.3 times its minimum and 0.6 times its maximum after start. Later plays come between its minimum and maximum.
- An event sound that arrives more than 1.5 s after it was requested is dropped. The event belonged to a moment that had passed.
- `received` and `done` share one answer chime. After a `received` or `done`, further `received` or `done` events are dropped for 4 s. An `error` also opens that 4 s window, so an answer within 4 s after an error is dropped.
- Beds fade in to their target over 1.2 s when they start.

### Registry and events from the chat

The chat emits events through `window.AuraChatActivity.emit(type, detail)`. Each call becomes an `aurago:chat-activity` event with `{type}` plus the fields of `detail`. The bus skips repeats:

| Type | Emitted when | Source |
| --- | --- | --- |
| `sent` | A user message is submitted. Resets the `start` gate. | `main/network-submit.js`, `main.js` |
| `busy` | A request is submitted, or the stream reports `thinking`, `tool_start`, `co_agent_spawn`, `coding` or `progress`. Sent once until `idle`. | `main/network-submit.js`, `main.js`, `chat-streaming.js` |
| `start` | The first text of a streamed answer appears. Sent once per busy phase. | `chat-streaming.js` |
| `received` | An answer is complete: a non-streamed response is rendered, a streamed answer with text ends, or the last answer is restored from history. | `main/network-submit.js`, `main.js`, `chat-streaming.js`, `chat-history.js` |
| `done` | A streamed turn ends. Followed by `idle`. | `chat-streaming.js` |
| `error` | A request fails or times out. | `main/network-submit.js`, `main.js`, `chat-streaming.js` |
| `idle` | A request ends, and the chat is not busy any more. | `main/network-submit.js`, `main.js`, `chat-streaming.js`, `chat-history.js` |

`received` from one source is ignored when another `received` arrived less than 1.5 s before.

Audio transitions arrive as `aurago:chat-audio` events with `{state: "start" | "end", kind}`. Listeners see only balanced transitions for each kind. The kinds:

| Kind | Meaning | Source |
| --- | --- | --- |
| `tts` | A spoken reply is queued or played. | `main.js`, `main/feedback-audio-plan.js` |
| `player` | The chat audio player is playing. | `audio-player.js` |
| `media` | An `<audio>` or `<video>` in the page is audible: not paused, not ended, not muted, volume above 0. | `chat-activity.js` (play and playing events) |
| `realtime` | A realtime speech session holds the shared browser audio lease (`realtime-speech`). | `chat-activity.js` (lease) |
| `record` | The microphone is captured: `stt`, `voice`, `speech-lab`, or any other audio lease, for example `dictation`. | `modules/speech-to-text.js`, `modules/voice-recorder.js`, `modules/speech-lab-recorder.js`, `desktop/core/dictation-runtime.js` |

### Ducking

- `tts`, `player` and `media` duck the whole mix (beds, music and effects) by -18 dB (`DUCK_DB`).
- `realtime` and `record` silence the mix (gain 0). Silence wins over ducking when several reasons are active.
- Ducking goes down in 0.4 s (exponential) and comes back in 1.2 s (linear).
- While the mix is silenced, no event starts and no random one shot starts.
- `busy` does not duck. It raises the bed levels by `busyDb` and changes them over `busy.attackS` and `busy.releaseS`.
- A hidden tab, or a tab that lost the claim (see Testing), fades the output out over 1.5 s. The context is suspended 3 s later.
- Only one tab plays. The last focused tab with the switch on claims the sound through a `BroadcastChannel` named `aurago-soundscape`.

### Level advice

Signal path in the engine: master slider times `10^(gainDb/20)` of the pack, then the bus gains (atmosphere, music, effects), then the duck, then the output, a limiter (threshold -3 dB, ratio 20:1, attack 3 ms, release 250 ms), a trim, and a soft clip that is unity up to 0.7 and never exceeds about -2 dBFS. Peaks above the limiter threshold are reduced by the limiter, so keep the sum of the gains below it.

Default sliders: master 0.6, atmosphere 1, music 0.7, effects 0.8 (the same defaults as `soundscape.js`).

The shipped Ocean pack uses these values, which are a useful starting point:

- Pack `gainDb` 7.
- Beds at -12 to -13 dB, because they play all the time. Recorded loudness of the bed files: -24 to -30 LUFS.
- Random one shots at -23 to -13 dB by entry. Recorded loudness of the one-shot files: -20 to -23 LUFS.
- Music at -13 dB. Recorded loudness of the tracks: -18 LUFS.
- Event sounds at -11 to -14 dB. Recorded loudness of the event files: -19 to -21 LUFS.

For a scene that fires several sounds per second, start with `sceneGapS` 0.15 to 0.3, `minGapS` 0.4 to 1 on the frequent events, their level a few dB below the chat sounds, and `priority` only on rare decisive moments.

A simulated 100 s mix of the shipped pack with chat events measured about -28 LUFS in total at the default sliders. No test in the repository repeats this measurement. The per-file values are the `lufs` fields in `files`.

### ThreeDee pack

The ThreeDee pack (`ui/img/soundscapes/threedee/`, registry key `threedee`) is the second shipped pack, for the ThreeDee duel theme. It uses the same schema and the same file set as the Ocean pack. Its `LICENSE.txt` names one origin for all files: ElevenLabs generations made by the account holder, with no third-party recordings. The masters are not part of the repository.

The shipped values, read from `manifest.json`:

- Pack `gainDb` 7, `sceneGapS` 0.3, `space` decay 3.0 s, low pass 3600 Hz, wet 0.22.
- Beds: `space` at -13 dB with an LFO of 2.5 dB over 61 s, `sea` at -9 dB with an LFO of 3 dB over 43 s, and `reactor` at -15 dB, silent unless the chat is busy. `busy` uses attack 1.8 s, release 5 s and the bed `reactor`. Recorded loudness of the bed files: -24 to -28 LUFS.
- Music: three tracks of 180 s at -13 dB, shuffled, with a 10 s fade and 15 to 45 s of silence between tracks. Recorded loudness of the tracks: -18 LUFS.
- Random: one entry, `rumble`, with two files, every 90 to 240 s, at -26 to -20 dB, pan -0.7 to 0.7, rate 0.7 to 0.85, low pass 260 to 480 Hz and wet 0.7.
- Chat events: `enter`, `start`, `error` with one file each, `sent` and `received` with three files each, and `done` with two. Levels -13 to -17 dB.
- Scene events: 17 `scene:*` sounds (`laser`, `plasma`, `rocket`, `beam`, `hit`, `shield`, `dash`, `blink`, `mine`, `fire`, `nova`, `emp`, `servo`, `splash`, `cheer`, `laugh`, `sad`). All of them have `name` `duel`, so the status line names the duel (`chat.soundscape_sound_duel`) while they sound. Levels -11 to -19 dB. `minGapS` runs from 0.7 s (`scene:hit`) to 12 s (`scene:nova`). `scene:nova`, `scene:emp`, `scene:cheer`, `scene:laugh` and `scene:sad` set `priority`.
- `rumble` and `scene:nova` use the same two files (`nova-1.ogg`, `nova-2.ogg`).
- Size: the `files` entries add up to about 8.6 MB of the 9,500,000 byte budget, of which the three music tracks are about 5.5 MB.

### Galaxy pack

The Galaxy pack (`ui/img/soundscapes/galaxy/`, registry key `galaxy`) is the third shipped pack, for the event horizon theme. It uses the same schema and file set. Its `LICENSE.txt` names one origin for all files: ElevenLabs generations made by the account holder, with no third-party recordings. The masters are not part of the repository.

The shipped values, read from `manifest.json`:

- Pack `gainDb` 7, `sceneGapS` 0.3, `space` decay 4.5 s, low pass 3200 Hz, wet 0.35.
- Beds: `void` at -11 dB, `ship` at -9 dB and `disk` at -14 dB, silent unless the chat is busy (`busy.bed` is `disk`).
- Music: three tracks of 180 s at -13 dB, shuffled, with a 10 s fade and 15 to 45 s of silence between tracks.
- Random: `hull` (creaking plates, every 70 to 170 s) and `signal` (distant radio, every 80 to 200 s).
- Chat events: `enter`, `sent`, `start`, `received`, `done`, `error`, levels -13 to -17 dB.
- Scene events: `scene:probe`, `scene:flare`, `scene:wave` and `scene:star`, each with its own name in the status line. `scene:wave` and `scene:star` set `priority`.
- The masters of `wave` are almost pure sub bass. Overtones were added so that small speakers can play them.
- Size: the `files` entries add up to about 9.0 MB of the 9,500,000 byte budget.

### Lollipop pack

The Lollipop pack (`ui/img/soundscapes/lollipop/`, registry key `lollipop`) is the fourth shipped pack, for the candy valley theme. It uses the same schema and file set. Its `LICENSE.txt` names one origin for all files: ElevenLabs generations made by the account holder, with no third-party recordings. The masters are not part of the repository.

The shipped values, read from `manifest.json`:

- Pack `gainDb` 8, `sceneGapS` 0.2, `space` decay 2.2 s, low pass 5200 Hz, wet 0.28.
- Beds: `valley` at -9 dB, `chocolate` at -14 dB and `toy` at -15 dB, silent unless the chat is busy (`busy.bed` is `toy`).
- Music: two tracks of 180 s at -13 dB, shuffled, with an 8 s fade and 20 to 60 s of silence between tracks.
- Random: `whistle` (the distant train, every 150 to 340 s) and `giggle` (every 80 to 210 s). Both reuse files of the scene events.
- Chat events: `enter`, `sent`, `start`, `received`, `done`, `error`, levels -13 to -18 dB.
- Scene events: `scene:whistle`, `scene:train`, `scene:arrive`, `scene:sprinkles`, `scene:plop`, `scene:giggle`, `scene:boing` and `scene:yawn`, each with its own name in the status line. The first five set `priority`.
- Size: the `files` entries add up to about 8.2 MB of the 9,500,000 byte budget.

### Cyberwar pack

The Cyberwar pack (`ui/img/soundscapes/cyberwar/`, registry key `cyberwar`) is the fifth shipped pack, for the situation room theme. It uses the same schema and file set. Its `LICENSE.txt` names one origin for all files: ElevenLabs generations made by the account holder, with no third-party recordings. The masters are not part of the repository.

The shipped values, read from `manifest.json`:

- Pack `gainDb` 8, `sceneGapS` 0.18, `space` decay 2.6 s, low pass 3400 Hz, wet 0.24.
- Beds: `room` (the hum of the room) at -9 dB, `gear` (relays) at -13 dB and `work` at -14 dB, silent unless the chat is busy (`busy.bed` is `work`).
- `bed-work.ogg` and `start-*.ogg` are composed offline from single tones and relay strokes of the other generations.
- Music: two tracks of 180 s at -13 dB, shuffled, with a 10 s fade and 20 to 60 s of silence between tracks.
- Random: `radar` (every 38 to 95 s), `relay` (every 55 to 140 s) and `radio` (every 110 to 260 s).
- Chat events: `enter`, `sent`, `start`, `received`, `done`, `error`, levels -13 to -16 dB.
- Scene events: `scene:uplink`, `scene:link`, `scene:impact` and `scene:probe` (named `scan` in the status line, because `probe` is the Galaxy probe). `scene:uplink` and `scene:impact` set `priority`.
- Size: the `files` entries add up to about 6.5 MB of the 9,500,000 byte budget.

### Retro CRT pack

The Retro CRT pack (`ui/img/soundscapes/retro-crt/`, registry key `retro-crt`) is the sixth shipped pack, for the picture tube theme. Its `LICENSE.txt` identifies the ElevenLabs effects and the original synth opening. The remaining audio comes from `assets/chat-crt/build_sounds.py` and `build_music.py`. The latter renders the arrangements in `scores.py` and uses `opening.ogg` once. The pack contains no third-party recordings.

The shipped values, read from `manifest.json`:

- Pack `gainDb` 8, `sceneGapS` 0.15, `space` decay 1.5 s, low pass 3600 Hz, wet 0.2.
- Beds: `room` at -11 dB, `tube` (the hum of the tube) at -14 dB and `drive` (the disk drive) at -12 dB, silent unless the chat is busy (`busy.bed` is `drive`).
- Music plays at -15 dB with a 6 s equal-power crossfade and no scheduled silence. Each shuffle round plays all three pieces once and avoids consecutive repeats across rounds. *Afterglow* (162 s) develops the original four-bar synth opening. *Night Bus* (154 s) gives the chip melody a lower register and short answering phrases. *Pale Orbit* (153 s) pairs electric piano and synth in 6/8. All three are mastered to -18 LUFS.
- Random: `tube` (the glass ticks, every 35 to 100 s) and `modem` (every 180 to 420 s, far away).
- Chat events: `enter` (switch and tube), `sent` (keyboard), `start`, `received` (bell), `done` (printer), `error`, levels -10 to -17 dB.
- Scene events: `scene:pulse`, `scene:object`, `scene:spark`, `scene:glitch`, `scene:degauss`, `scene:saucer`, `scene:disk` and `scene:knob`. The first four are named `beam`, `model`, `sparks` and `static` in the status line. `scene:power` has no file, because `enter` already plays the switch.
- The pack uses 5,830,855 bytes of the 9,500,000 byte budget.

### 8bit pack

The 8bit pack (`ui/img/soundscapes/8bit/`, registry key `8bit`) is the seventh shipped pack, for the pixel adventure theme. It uses the same schema and file set. Its `LICENSE.txt` names two origins: generations of the Codex sound tool, and music, meadow and crickets computed by `assets/chat-8bit/build_music.py` and `build_sounds.py`. It has no third-party recordings. The masters are not part of the repository.

The shipped values, read from `manifest.json`:

- Pack `gainDb` 8, `sceneGapS` 0.15, `space` decay 1.2 s, low pass 4000 Hz, wet 0.12.
- Beds: only `meadow` (wind and a distant waterfall) at -12 dB, 1 dB quieter while the chat is busy. There is no busy bed.
- Music: four original chip pieces of 82, 86, 120 and 87 s at -13 dB, shuffled, with a 5 s fade and 15 to 45 s of silence between tracks.
- Random: none. Birds, crickets and the campfire come from the scene, so they are heard only when they fit the picture.
- Chat events: `enter`, `sent`, `start`, `received`, `done`, `error`, levels -10 to -15 dB.
- Scene events of the hero and the figures: `scene:coin`, `scene:jump`, `scene:stomp`, `scene:step`, `scene:slime`, `scene:laugh`, `scene:chest`, `scene:dizzy`, `scene:letter`, `scene:dragon`, `scene:crystal` and `scene:splash`. Coin, stomp and chest have priority.
- Scene events of the world: `scene:bird` by day, `scene:cricket` at night, and `scene:fire` every 4.5 s while the campfire burns. The status line calls all scene sounds of this pack ambient sounds.
- Size: the `files` entries add up to about 7.1 MB of the 9,500,000 byte budget.

### Sandstorm pack

The Sandstorm pack (`ui/img/soundscapes/sandstorm/`, registry key `sandstorm`) is the eighth shipped pack, for the voyage of the sand ship. It uses the same schema and file set. Its `LICENSE.txt` names three origins: effects made with the Codex sound tool, music generated locally with YuE2, and the desert wind and the whistles of the dolphins computed by `assets/chat-sandstorm/build_sounds.py`. It has no third-party recordings. The masters are not part of the repository.

The shipped values, read from `manifest.json`:

- Pack `gainDb` 8, `sceneGapS` 0.18, `space` decay 2.4 s, low pass 3600 Hz, wet 0.18.
- Beds: `wind` at -12 dB, 2 dB louder while the chat is busy, `ship` (wood, ropes and canvas) at -12 dB, and `storm` at -14 dB only while the chat is busy.
- Music: three instrumental pieces of 188, 155 and 171 s at -13 dB, shuffled, with a 6 s fade and 15 to 45 s of silence between tracks. Each piece keeps its own beginning and its own ending; only the middle is shortened.
- Random: none. All sounds of the desert come from the scene, so they are heard only when they fit the picture.
- Chat events: `enter`, `sent`, `start`, `received`, `done`, `error`, levels -11 to -15 dB.
- Scene events: `scene:flap`, `scene:thunder`, `scene:lantern`, `scene:skip`, `scene:dolphin`, `scene:creak`, `scene:bells`, `scene:whale` and `scene:falcon`, levels -14 to -18 dB. The lantern has priority.
- Size: the `files` entries add up to about 7.8 MB of the 9,500,000 byte budget.

### Papyrus pack

The Papyrus pack (`ui/img/soundscapes/papyrus/`, registry key `papyrus`) is the ninth shipped pack, for the living papyrus. It uses the same schema and file set. Its `LICENSE.txt` names three origins: effects and beds generated with the Codex sound tool, music generated locally with YuE2, and the low push under the seal computed by `assets/chat-papyrus/build_sounds.py`. It has no third-party recordings. The masters are not part of the repository.

The shipped values, read from `manifest.json`:

- Pack `gainDb` 8, `sceneGapS` 0.18, `space` decay 1.9 s, low pass 3800 Hz, wet 0.16.
- Beds: `river` at -12 dB, `night` (crickets and frogs far away) at -11 dB with `hours` 20.1 to 5.5, so it sounds only after sunset, and `writing` at -14 dB only while the chat is busy.
- Music: three instrumental pieces of 204, 188 and 239 s at -13 dB, shuffled, with a 6 s fade and 15 to 45 s of silence between tracks. Each piece keeps its own beginning and its own ending; one is shortened inside.
- Random: none. All sounds of the river come from the scene, so they are heard only when they fit the picture.
- Chat events: `enter`, `sent`, `start`, `received`, `done`, `error`, levels -11 to -14 dB.
- Scene events: `scene:seal`, `scene:pen`, `scene:gift`, `scene:procession`, `scene:spill`, `scene:startle`, `scene:hippo`, `scene:splash`, `scene:ibis`, `scene:frog`, `scene:cat`, `scene:oars`, `scene:scarab` and `scene:harp`, levels -12 to -20 dB. Seal, gift, spill and startle have priority.
- Size: the `files` entries add up to about 9.4 MB of the 9,500,000 byte budget.

### Dark Sun pack

The Dark Sun pack (`ui/img/soundscapes/dark-sun/`, registry key `dark-sun`) is the tenth shipped pack, for the observatory on the lava sea. It uses the same schema and file set. Its `LICENSE.txt` names two origins: effects and beds generated with the Codex sound tool, and music generated locally with YuE2. All files are cut, tuned, looped and levelled by `assets/chat-dark-sun/build_sounds.py`. It has no third-party recordings. The masters are not part of the repository.

The shipped values, read from `manifest.json`:

- Pack `gainDb` 8, `sceneGapS` 0.18, `space` decay 3.2 s, low pass 3400 Hz, wet 0.2.
- Beds: `lava` at -12 dB, `fire` (the bowls) at -15 dB, `night` (wind on the cliff) at -12 dB with `hours` 20.1 to 5.5, so it sounds only after sunset, and `gears` (the bronze clockwork) at -14 dB only while the chat is busy.
- Music: three instrumental pieces of 180, 156 and 206 s at -13 dB, shuffled, with a 6 s fade and 15 to 45 s of silence between tracks. Each piece keeps its own beginning and its own ending; all are shortened inside.
- Random: none. All sounds of the coast come from the scene, so they are heard only when they fit the picture.
- Chat events: `enter`, `sent`, `start`, `received`, `done`, `error`, levels -11 to -14 dB.
- Scene events: `scene:lens`, `scene:ravens`, `scene:rings`, `scene:ember`, `scene:ignite`, `scene:hiss`, `scene:diamond`, `scene:eruption`, `scene:comet` and `scene:lava`, levels -12 to -20 dB. Ignite, hiss, diamond and eruption have priority.
- Size: the `files` entries add up to about 8.9 MB of the 9,500,000 byte budget.

### Black Matrix pack

The Black Matrix pack (`ui/img/soundscapes/black-matrix/`, registry key `black-matrix`) is the eleventh shipped pack, for the rainy city made of code. It uses the same schema and file set. Its `LICENSE.txt` names two origins: effects and beds generated with the Codex sound tool, and music generated locally with YuE2. All files are cut, tuned, combined, looped and levelled by `assets/chat-black-matrix/build_sounds.py`. It has no third-party recordings. The masters are not part of the repository.

The shipped values, read from `manifest.json`:

- Pack `gainDb` 8, `sceneGapS` 0.18, `space` decay 2.4 s, low pass 3600 Hz, wet 0.2.
- Beds: `rain` at -12 dB, `gutter` (water running from the roofs) at -17 dB, `city` (distant traffic) at -13 dB with `hours` 5.5 to 22.5, so the streets are quieter at night, and `flaps` (a far-away board of turning signs) at -16 dB only while the chat is busy.
- Music: three instrumental pieces of 151, 186 and 181 s at -13 dB, shuffled, with a 6 s fade and 15 to 45 s of silence between tracks. Each piece keeps its own beginning and its own ending; all are shortened inside.
- Random: `drip`, a drop into the puddle every 7 to 26 s at -24 to -18 dB. All other sounds of the city come from the scene, so they are heard only when they fit the picture.
- Chat events: `enter`, `sent`, `start`, `received`, `done`, `error`, levels -12 to -16 dB.
- Scene events: `scene:sign`, `scene:fuse`, `scene:clear`, `scene:blackout`, `scene:power`, `scene:metro`, `scene:storm`, `scene:cat`, `scene:car`, `scene:airship`, `scene:pigeons` and `scene:tower` (the full hour), levels -12 to -19 dB. Sign, fuse, clear, blackout and power have priority.
- Size: the `files` entries add up to about 9.0 MB of the 9,500,000 byte budget.

### Size and hash rule

Enforced by `TestChatSoundscapeManifestsAndRegistry`:

- Every file named by `src` in `beds`, `random`, `music.tracks` and `events` must have an entry in `files`. A pack that references no sound fails.
- For each `files` entry, the file must have the recorded `bytes` and `sha256`. Any change to an audio file needs a new entry. Get the values with `Get-FileHash -Algorithm SHA256 <file>` and `(Get-Item <file>).Length` in PowerShell, or `sha256sum` and `stat`.
- The sum of all files listed in `files` must not exceed 9,500,000 bytes per pack.
- `LICENSE.txt` must exist and contain `no third-party recordings`.
- `schema` must be `1`.
- The button must be placed left of `#chat-theme-picker` in `index.html`.

### Minimal example

Four files. Add the real sizes and hashes. The placeholders below will fail the test.

```json
{
  "schema": 1,
  "id": "forest",
  "gainDb": 6,
  "space": { "decayS": 2.5, "lowpassHz": 3000, "wet": 0.2 },
  "beds": [
    { "id": "wind", "src": "bed-wind.ogg", "gainDb": -12, "busyDb": 1 }
  ],
  "random": [
    { "id": "bird", "src": ["bird-1.ogg", "bird-2.ogg"], "everyS": [20, 60], "gainDb": [-20, -14], "pan": [-0.8, 0.8] }
  ],
  "events": {
    "sent": { "src": "tick-1.ogg", "gainDb": -13 }
  },
  "license": "LICENSE.txt",
  "files": {
    "bed-wind.ogg": { "bytes": 123456, "sha256": "<64 hex characters>", "seconds": 40, "lufs": -24 },
    "bird-1.ogg": { "bytes": 20000, "sha256": "<64 hex characters>", "seconds": 2, "lufs": -20 },
    "bird-2.ogg": { "bytes": 21000, "sha256": "<64 hex characters>", "seconds": 2, "lufs": -20 },
    "tick-1.ogg": { "bytes": 9000, "sha256": "<64 hex characters>", "seconds": 0.5, "lufs": -20 }
  }
}
```

`music` is omitted, so the pack has no music.

### Testing

- `node scripts/test-soundscape-scheduler.mjs`: scheduler, event gate, ducking, clip curve and impulse.
- `go test ./ui -run TestChatSoundscapeManifestsAndRegistry`: registry, manifests, hashes, budget, licence, button placement.
- `npm run check:ui` also runs the bundle check for the chat runtime and the aquarium.
- With `AURAGO_RUN_BROWSER_SMOKE=1`, `go test ./ui -run TestRetroCRTBrowserSmoke -count=1` checks the switch, playback of the three real tracks, overlapping transitions, the next shuffle round and stopping. It seeks past the middle of each track.
- Also check speech and tab arbitration by hand. Send a message, let an answer finish, speak with the microphone, open a second tab and confirm the first one goes quiet, and reload to confirm the click is asked for again.

## Ocean aquarium

The Ocean theme (`data-theme="ocean"`) shows a live aquarium on a fixed canvas behind the chat. The theme CSS keeps a still poster as the page background, so the page is never blank.

### Files

| File | Role |
| --- | --- |
| `ui/js/chat/ocean-aquarium.js` | Loader and life cycle, loaded on demand through `theme-effects.js`. Owns the canvas, the animation loop, the quality governor and the chat events. Not in the bundle. |
| `ui/js/chat/ocean-aquarium/scene.js` | Entry of the renderer bundle. `createOceanAquarium()` reads the kit manifest and builds the renderer, the plates, the particles, the post chain and the animals. Returns `frame`, `stillFrame`, `resize`, `activity`, `setTier`, `stats` and `debug`. |
| `ui/js/chat/ocean-aquarium/behaviour.js` | Where every animal is and what it does: reef fish, schools, the large animals and the whale shark. Fixed step, seeded, no DOM or three.js. Tested by `scripts/test-chat-ocean-aquarium.mjs`. |
| `ui/js/chat/ocean-aquarium/fauna.js` | Loads the animal meshes and textures from the kit and draws them instanced. |
| `ui/js/chat/ocean-aquarium/rig.js` | Shader code: body bending, fin and flipper motion, and the lighting of the animals. |
| `ui/js/chat/ocean-aquarium/plates.js` | Draws the three reef plates (`reef-left`, `reef-right`, `seabed`) from their webp maps and places them by depth. |
| `ui/js/chat/ocean-aquarium/water.js`, `water-common.js` | The wave field, the caustics and the water colour. The uniforms and GLSL functions are shared by all shaders. |
| `ui/js/chat/ocean-aquarium/bubbles.js` | Air bubbles and marine snow as functions of time, plus the bubble burst for `sent`. |
| `ui/js/chat/ocean-aquarium/post.js` | Frame targets, light shafts, bloom, the glass pane and the final tone curve. |
| `ui/js/vendor/chat-ocean-aquarium/` | Built output: `ocean-aquarium.esm.js` (minified), `LICENSE.txt` (three.js MIT licence), `manifest.json` (three version, licence, entry, size and SHA-256 of the bundle). |
| `ui/3d/chat-ocean-aquarium/v1/` | Asset kit: `manifest.json`, `LICENSE.txt`, GLB meshes and webp textures. |
| `scripts/build-chat-ocean-aquarium.js` | Builds the bundle from `scene.js` with esbuild. |
| `scripts/test-chat-ocean-aquarium.mjs` | Node checks of the simulation: same seed gives the same sea, schools stay in their region, reef fish stay out of the reef, the whale shark appears on time, tiers change at run time. |

### Rebuild the renderer bundle

```
node scripts/build-chat-ocean-aquarium.js          # or: npm run build:chat-ocean-aquarium
node scripts/build-chat-ocean-aquarium.js --check  # fails if the committed output differs
```

The build needs `node_modules/three` at version 0.188.0 (the script throws for any other version) and `esbuild`. Rebuild after every edit under `ui/js/chat/ocean-aquarium/`. The loader `ocean-aquarium.js` is a separate file that is loaded as it is, so it needs no build. `npm run check:ui` runs the `--check` form, and `npm run test:chat-ocean-aquarium` runs the check followed by the Node test.

### Kit manifest

`ui/3d/chat-ocean-aquarium/v1/manifest.json` has `schema: 1`. The renderer reads these fields:

- `camera.fovY` and `camera.pitchDeg`: field of view and pitch of the camera.
- `surfaceY`: height of the water surface.
- `sun.direction` and `sun.shaftDirection`: light direction and direction of the light shafts.
- `depth.near` and `depth.far`: depth range of the plate shading (metres). `depth.encoding` is not read by the code.
- `plates[]`: `id`, `anchor` (`left`, `right`, `center`), `rect` (picture coordinates), `ambient`, `sun`, `data` (webp files), `size` (pixel size of the ambient map), `anemone` (position of an anemone used as a sway anchor).
- `fauna[]`: `id`, `mesh`, `color`, `normal` (GLB and webp files), `lengthM` (length in metres used for scale), `rig` (`fish`, `shark`, `manta`, `turtle`, `whale`), `roughness`, and an optional `lod` with its own `mesh` and `color`.
- `files`: size and SHA-256 of every file of the kit. `TestChatOceanAquariumKitAndBundle` in `ui/chat_ocean_aquarium_test.go` checks them and the bundle.

Not read by the code: `sandY`, `depth.encoding`, `plates[].dataSize`, `fauna[].triangles`, `fauna[].width` and `fauna[].height`.

### What the scene shows

- Six reef fish species (`tang-blue`, `clownfish`, `moorish-idol`, `butterflyfish`, `anthias`, `tang-yellow`) in small groups of up to 16 each, and a school of `scad` (the low detail model `scad-lod` for the far fish).
- Three large slots. Slots 0 and 1 cycle through `manta`, `turtle`, `shark-reef` and `shark-hammer`. Slot 1 is off on the low tier.
- The whale shark has its own slot. The first one comes after 70 s (the default `firstWhaleDelay`), and the next one 240 to 420 s after the last one left.
- Events to the sound pack (through `onEvent`): `school-turn` when the school turns, `big-pass` when a large animal comes within 8 m, and `whale-pass` when the whale shark crosses the view. The chat sound pack maps them to `scene:school-turn`, `scene:big-pass` and `scene:whale-pass`.

### Chat activity in the scene

- `sent`: a burst of bubbles rises from the bottom of the window.
- `done`: a band of light sweeps across the water (3.2 s).
- `busy` and `idle`: the animals' speed factor follows the state, up to 35 percent faster while busy. The change is smoothed with time constants of 1.4 s (rising) and 3.5 s (falling).
- These events reach the scene only while the animation runs. In reduced motion nothing reacts.

### Quality levels

Six steps, best first: high at pixel ratio 1.5, 1.25 and 1; medium at 1 and 0.8; low at 0.8. The pixel ratio is also capped by the device pixel ratio and by the pixel cap of the tier. The tier sets the number of marine snow particles (700 on high, 500 on medium, 320 on low), the school size and whether the second large slot is used (not on low).

- Start step: phones and small windows (width or height below 520 px, or a coarse pointer with a width below 900 px) start at the lowest step. Machines with 4 or fewer CPU threads start at the medium step at 1. Others start at high 1.5.
- Pixel cap per tier: high 5.2 million, medium 2.6 million, low 1.3 million pixels of canvas.
- Frame interval: about 13 ms (72 fps) on high and medium, 30 ms on low and when the window has no focus.
- Governor: every 4 s, after at least 20 frames, it steps down when the frames are late (average above 1.3 times the budget) and the GPU is not idle, or when the GPU time is above 95 percent of the budget. It steps up when the GPU time is below 30 percent of the budget and the frames are on time. A step up that had to be taken back is not tried again. Budget: 16.7 ms, or 33.4 ms on low.

### Fallbacks

- No WebGL2 (probed at start, with `failIfMajorPerformanceCaveat` unless `allowSoftware` is set): no canvas. The CSS poster stays (`poster.webp`, or `poster-portrait.webp` below aspect 3:4). The failure is kept until the theme changes away from Ocean.
- Kit or bundle fails to load, or a shader fails: the canvas is removed, the failure is kept, and the poster stays.
- Animals fail to load: the scene runs without animals and logs a warning.
- WebGL context lost: the canvas is hidden and the scene is freed. One restore is attempted. A second loss keeps the failure.
- Hidden tab: the loop stops and resumes when the tab shows again.
- Reduced motion: no loop. One still frame at scene time 7.5 s (or `freezeTime`) is drawn and shown, and redrawn on resize.
- The chat theme optics layer is hidden while the aquarium is on (`data-ocean-aquarium="on"`).

### Debug seams

- `window.__auraOceanAquariumDebug`: a plain object read each time the aquarium starts. It is not live. Fields:
  - `tier`: `"high"`, `"medium"` or `"low"`. Fixes the tier and turns the governor off.
  - `seed`: number. Default: random at each start.
  - `firstWhaleDelay`: seconds before the first whale shark. Default 70.
  - `freezeTime`: number. Freezes the scene time. The loop does not run, and a still frame is drawn at that time.
  - `allowSoftware`: boolean. Accepts a software WebGL2 renderer.
- `window.__auraOceanAquarium.stats()`: `running`, `reducedMotion`, `ready`, and when the scene exists also `tier`, `frames`, `dpr`, `time`, `size` (drawing buffer), `scriptMs`, `faunaMs`, `gpuMs` (GPU time, when the browser offers timer queries), `passes`, `geometries`, `textures`, `programs`, `creatures`, `species`, `whaleVisible`, `drawCalls`, `triangles`.
- `window.__auraOceanAquarium.debug()`: the scene's debug object, or `null` when no scene exists. Harness only: `set(name, value)` sets a water uniform (for example `uCausticGain`), `animals(on)` hides the animals, `profile(on)`, `caustics()`, `causticPicture(focus)`, `renderer()`, `finishFrame()` and `memory()`.

The Node test `scripts/test-chat-ocean-aquarium.mjs` drives the simulation directly through `createSimulation` in `behaviour.js` without a browser.
