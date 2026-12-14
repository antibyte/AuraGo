# Beyond scene sound

`scene-sound.js` plays only fixed, same-origin recordings and loops. It does not generate audio or request network sources. The full source links, license records, file hashes, Earshot checks and the three local excerpts are documented in [`ui/img/beyond/sound/provenance.json`](../../../../img/beyond/sound/provenance.json). The source collections remain authoritative for their original archives and processing.

## Playback contract

The module exposes `window.Beyond.sceneSound.create()`, returning:

- `start(scene)` starts the scene's ambience. Call it from a trusted user gesture for audible playback. Valid names are `restaurant`, `kindergarten`, `apartment`, `driving`, `wedding`, `village` and `stuhkreis`. An invalid name stops playback and returns `false`.
- `finish()` releases the ambience and plays applause once. The studio calls it after the last local line finishes. The opening uses a bell and the summary a paper rustle. Stopping or closing cancels all remaining audio.
- `setEnabled(bool)`: stop and release all audio when disabled; resume the remembered ambience scene when enabled. Call from the sound toggle's user gesture.
- `setLevels(ambience, effects)`: independently set ambience and effect gains from 0 to 1. Non-finite or non-number arguments leave that gain unchanged. Returns the resulting gains.
- `cue(id)`: play one of `step`, `rustle`, `knock`, `clink`, `stumble`, `reveal`, `applause`, `door`, `bell`, `rain`, `splash`, `bird`, `magic`, `success` or `failure`. Returns `false` when disabled, before a scene starts, or for an unknown cue.
- `duck(bool)`: lower ambience to 32% while true; effect level stays independent.
- `dispose()`: stop playback, clear media sources and make the instance inert. The owning Beyond view must call this when it is replaced or disposed.

Scene changes stop the former loops and start the new set. One-shots use fresh media elements so overlapping cues remain possible; at most 12 effect voices are retained. Ended, failed, disabled and disposed elements release their sources. A scene start resets active one-shots. The source URL table is allowlisted in code and rejects any URL outside the same origin.

## Scene beds and limits

Bed levels below are relative to the independently configurable ambience gain. Every listed loop is from the cited recording packs.

| Scene | Bed | What the recordings provide | Limit |
| --- | --- | --- | --- |
| `stuhkreis` | City at 0.14 and restaurant at 0.09 | Quiet room tone and audience murmur | The audience effect uses dining-room chatter. |
| `restaurant` | Berlin restaurant at 0.29 | Guests, plates and cutlery | The field recording includes indistinct voices. |
| `kindergarten` | City birds at 0.34 and tree wind at 0.20 | A quiet outdoor schoolyard/garden | No recorded children or classroom sound; the bird loop is not a school recording. |
| `apartment` | Low-level city/room texture at 0.16 and soft rain at 0.24 | A quiet rainy nighttime atmosphere | The city clip may read as room tone/crickets; there is no verified indoor HVAC recording. |
| `driving` | Car interior at 0.28 | A Mazda idling inside the cabin | Fixed engine speed. |
| `wedding` | Restaurant at 0.16 and garden birds at 0.13 | A reception with open windows | The cheer is a separate crowd recording. |
| `village` | City birds at 0.40 and tree wind at 0.28 | A calm rural garden/trees texture | No village conversation, livestock or market ambience. |

The apartment uses the city clip at low gain. Earshot detected a quiet room and crickets with uncertain whole-loop realness (0.728). The restaurant and driving scenes have dedicated CC0 recordings. See the provenance file for sources, loop processing, scores and measurements.

## Foley cues

| Cue | Recording used |
| --- | --- |
| `step` | Alternating recorded wood steps indoors; stone for kindergarten/driving; sand for village/wedding. |
| `rustle` | BigSoundBank feet in leaves. |
| `knock` / `door` | Recorded wood impacts. These are knock-like accents, not a full door opening or latch. |
| `clink` | Recorded CC0 metal impact. |
| `stumble` / `failure` | Recorded impact accent; no voice or synthesized fall effect. |
| `reveal` | Recorded Short Whoosh fit. |
| `applause` | Three-second CC0 teen crowd cheer/applause recording. |
| `bell` / `success` | CC0 small-bell recording fits. |
| `rain` | One pass of the 26-second recorded rain excerpt. The apartment loop uses the separately loop-processed CC0 rain file. |
| `splash` | Recorded short water splash. |
| `bird` | 349 ms excerpt from the recorded city-garden bird loop. |
| `magic` | A recorded whoosh and a recorded bell layered together. |

Source pack details:

- System World recordings: [`assets/system-world/audio-sources.json`](../../../../../assets/system-world/audio-sources.json), shipped hashes in [`ui/3d/system-world/audio/manifest.json`](../../../../../ui/3d/system-world/audio/manifest.json).
- Voxel Territory Foley: [`assets/voxel-territory/foley/README.md`](../../../../../assets/voxel-territory/foley/README.md), [`assets/voxel-territory/foley/sources.json`](../../../../../assets/voxel-territory/foley/sources.json) and shipped [`ui/3d/voxel-territory/foley/manifest.json`](../../../../../ui/3d/voxel-territory/foley/manifest.json).
- Aura Drift's selected recordings and their CC0 source members: [`assets/aura-drift/audio/README.md`](../../../../../assets/aura-drift/audio/README.md) and [`assets/aura-drift/audio/sources.json`](../../../../../assets/aura-drift/audio/sources.json). Other Aura Drift audio groups are synthesized and are not used here.
- Storymaker recording fits and source links: [`assets/storymaker/README.md`](../../../../../assets/storymaker/README.md).

## Verification

Run `node --check ui/js/desktop/apps/beyond/scene-sound.js`, parse `ui/img/beyond/sound/provenance.json` as JSON, and decode each referenced media file with `ffprobe`. Earshot realness checks for the selected takes and the ambiguous city trims are recorded in the provenance file or their collection metadata.
