# Beyond scene sound

`scene-sound.js` plays fixed, same-origin assets. The [ElevenLabs catalogue](../../../../../assets/beyond/sound.json) records the prompts, models, edits and hashes for the music, surf and short effects. Generation happens during authoring. Playback never sends data to ElevenLabs. The separate [CC0 recording inventory](../../../../img/beyond/sound/provenance.json) covers the field recordings, original collections and three local excerpts.

## Playback contract

The module exposes `window.Beyond.sceneSound.create()`, returning:

- `start(scene)` starts the music and ambience for one of the scenes below. Start from a user gesture. An invalid name stops playback and returns `false`.
- `stop()` releases all audio and clears the scene. The studio uses `finish()` after the last local line to release the loops and play applause once.
- `setEnabled(false)` releases all audio but remembers the scene. Select the next scene before enabling sound again.
- `setLevels(ambience, effects, music)` accepts independent gains from 0 to 1 and returns the resulting gains. Missing or non-finite values leave the corresponding gain unchanged.
- `cue(id)` plays an effect from the table below. It returns `false` when disabled, before a scene starts or for an unknown cue.
- `duck(true)` lowers music and ambience to 32% of their selected levels during speech. Effects retain their own level.
- `dispose()`: stop playback, clear media sources and make the instance inert. The owning Beyond view must call this when it is replaced or disposed.

Scene changes stop the former loops and start the new set. One-shots use fresh media elements so overlapping cues remain possible; at most 12 effect voices are retained. Ended, failed, disabled and disposed elements release their sources. A scene start resets active one-shots. The source URL table is allowlisted in code and rejects any URL outside the same origin.

## Scene beds and limits

Each scene also plays a score at half the selected music level. Incognito shares one 24 s score across its five missions. The Oracle uses 28 s, Stuhlkreis 24 s and Robinson 26⅔ s. Bed levels below are relative to the ambience gain.

| Scene | Bed | What the recordings provide | Limit |
| --- | --- | --- | --- |
| `stuhkreis` | City at 0.14 and restaurant at 0.09 | Quiet room tone and audience murmur | The audience effect uses dining-room chatter. |
| `restaurant` | Berlin restaurant at 0.29 | Guests, plates and cutlery | The field recording includes indistinct voices. |
| `kindergarten` | City birds at 0.34 and tree wind at 0.20 | A quiet outdoor schoolyard/garden | No recorded children or classroom sound; the bird loop is not a school recording. |
| `apartment` | Low-level city/room texture at 0.16 and soft rain at 0.24 | A quiet rainy nighttime atmosphere | The city clip may read as room tone/crickets; there is no verified indoor HVAC recording. |
| `driving` | Car interior at 0.28 | A Mazda idling inside the cabin | Fixed engine speed. |
| `wedding` | Restaurant at 0.16 and garden birds at 0.13 | A reception with open windows | The cheer is a separate crowd recording. |
| `village` | City birds at 0.40 and tree wind at 0.28 | A calm rural garden/trees texture | No village conversation, livestock or market ambience. |
| `robinson` | Surf at 0.45 | Generated 9.8 s breaking-wave loop | Level stays constant across tides. |

The apartment uses the city clip at low gain. Earshot detected a quiet room and crickets with uncertain whole-loop realness (0.728). The restaurant and driving scenes have dedicated CC0 recordings. See the provenance file for sources, loop processing, scores and measurements.

## Foley cues

| Cue | Source |
| --- | --- |
| `step` | Alternating recorded wood steps indoors, stone for kindergarten/driving and sand for village/wedding/island. |
| `rustle` | ElevenLabs coat in Incognito and paper notes in Stuhlkreis. The island and village use recorded leaves. |
| `knock` / `door` | Recorded wood impacts for knocking and an ElevenLabs latch for village doors. |
| `clink` | Recorded CC0 metal impact. |
| `stumble` / `failure` | ElevenLabs trip for the raccoons, recorded impact for failure. |
| `reveal` | Recorded Short Whoosh fit. |
| `applause` | Three-second CC0 teen crowd cheer/applause recording. |
| `bell` / `success` | ElevenLabs microphone switch when the studio opens. Other bells use CC0 recordings. |
| `rain` | ElevenLabs 2 s shower. The apartment keeps the CC0 rain loop. |
| `splash` | Recorded short water splash. |
| `bird` | 349 ms excerpt from the recorded city-garden bird loop. |
| `magic` | ElevenLabs shimmer for village wonders. |
| `dig` / `craft` / `fire` | ElevenLabs shovel, double wooden tap and lighter strike. |

Robinson dispatches effects at the start of each displayed step. With reduced motion live actions play immediately. Rebuilding the island from a snapshot stays silent. The island releases its loops after the last visible action or immediately on cancellation, failure or disposal.

Source pack details:

- System World recordings: [`assets/system-world/audio-sources.json`](../../../../../assets/system-world/audio-sources.json), shipped hashes in [`ui/3d/system-world/audio/manifest.json`](../../../../../ui/3d/system-world/audio/manifest.json).
- Voxel Territory Foley: [`assets/voxel-territory/foley/README.md`](../../../../../assets/voxel-territory/foley/README.md), [`assets/voxel-territory/foley/sources.json`](../../../../../assets/voxel-territory/foley/sources.json) and shipped [`ui/3d/voxel-territory/foley/manifest.json`](../../../../../ui/3d/voxel-territory/foley/manifest.json).
- Aura Drift's selected recordings and their CC0 source members: [`assets/aura-drift/audio/README.md`](../../../../../assets/aura-drift/audio/README.md) and [`assets/aura-drift/audio/sources.json`](../../../../../assets/aura-drift/audio/sources.json). Other Aura Drift audio groups are synthesized and are not used here.
- Storymaker recording fits and source links: [`assets/storymaker/README.md`](../../../../../assets/storymaker/README.md).

## Verification

Run `node --check ui/js/desktop/apps/beyond/scene-sound.js`, `go test ./ui -run TestBeyondSoundAssets -count=1` and the Beyond browser suite. Probe the files with FFprobe and decode with FFmpeg. Use Earshot to check the levels and cues.
