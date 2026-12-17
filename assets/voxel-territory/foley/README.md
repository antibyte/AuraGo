# Original Voxel Territory Foley

The game uses eight CC0 recordings from this pack. The active
[catalog](../soundtrack.json) maps each runtime name to its `cc0_id`.
`shot1`–`shot3`, `crack` and `splash` retain their names. `shot-hit`,
`blast-stone` and `blast-metal` use `hit`, `stone1` and `metal` so they
can coexist with the newer movement and interaction sounds.

`blasts.json` supplies two additional CC0 effects, `blast-heavy` and
`blast-dry`. The active master encodes these source WAVs as 48 kHz mono
Vorbis quality 5, with a -2 dBFS input sample-peak target. The original
19-sound historical recipe remains separate.

Run `python assets/voxel-territory/master.py --check` to verify the active mix.
The separate `prepare.mjs` recipe below reconstructs the complete historical
pack in `disposable/_vt_legacy_audio/foley/`.

## Sources and credits

All source recordings and source collections used here are marked CC0 1.0 by
their source pages. Attribution is not required under CC0, but these credits
are retained for provenance:

| Sounds | Work and credit | License and source |
| --- | --- | --- |
| `shot1`–`shot3` | The Free Firearm Sound Library — Ben Jaszczak, Brian Nelson, Kevin Heras, Matthew Nanney | [CC0 on OpenGameArt](https://opengameart.org/content/the-free-firearm-sound-library) |
| `stone1`, `stone2`, `sand1`, `sand2` | Fantozzi's Footsteps — Fantozzi, submitted by qubodup | [CC0 on OpenGameArt](https://opengameart.org/content/fantozzis-footsteps-grasssand-stone) |
| `wood1`, `wood2` | Different Steps on Wood, Stone, Leaves, Gravel and Mud — TinyWorlds; the page credits pdsounds.org recordings | [CC0 on OpenGameArt](https://opengameart.org/node/5701) |
| `snow1`, `snow2` | 4 Dry Snow Steps — qubodup | [CC0 on OpenGameArt](https://opengameart.org/content/4-dry-snow-steps) |
| `hit` | 37 Hits/Punches — Independent.nu, submitted by qubodup | [CC0 on OpenGameArt](https://opengameart.org/content/37-hitspunches) |
| `metal`, `crack` | 100 CC0 Metal and Wood SFX — rubberduck | [CC0 on OpenGameArt](https://opengameart.org/content/100-cc0-metal-and-wood-sfx) |
| `click` | 16 Button Clicks — Independent.nu, submitted by qubodup | [CC0 on OpenGameArt](https://opengameart.org/content/16-button-clicks) |
| `splash` | 6 Short Water Splashes — ezwa, edited by qubodup | [CC0 on OpenGameArt](https://opengameart.org/content/6-short-water-splashes) |
| `wind` | Wind in the Trees — Joseph SARDIN | [CC0 on BigSoundBank](https://bigsoundbank.com/forest-wind-in-the-trees-s0904.html) |
| `sea` | Beach: Small Waves — DenisChardonnet | [CC0 on BigSoundBank](https://bigsoundbank.com/beach-small-waves-s0265.html) |
| `rain` | Rain Under an Umbrella — Pierre SIBANARCO | [CC0 on BigSoundBank](https://bigsoundbank.com/rain-under-an-umbrella-s2679.html) |
| `blast-heavy` | dull_explosion — Julie Damsgaard / Spring Spring | [CC0 on OpenGameArt](https://opengameart.org/content/various-sound-effects-0) |
| `blast-dry` | Mechanical Explosion — Spring Spring | [CC0 on OpenGameArt](https://opengameart.org/content/mechanical-explosion) |

The shot effects are short, generic game sounds. Source archive member names are
not copied into the runtime pack or its asset manifest.

## Files and reproducibility

- `sources.json` is the hand-edited recipe. It records source pages, CC0 status,
  downloaded archive sizes and SHA-256 hashes, selected input hashes, loop
  windows, output targets, and encoding settings.
- `source/` contains only the reviewed source audio needed by this pack. Whole
  source archives are not included. The preparation script verifies every
  included source file by SHA-256 before encoding.
- `prepare.mjs` regenerates the 19 Ogg Vorbis files and writes
  `disposable/_vt_legacy_audio/foley/manifest.json` with output hashes, durations,
  loop flags, source IDs, and CC0 license metadata.

Requirements: Node.js 20 or newer and FFmpeg 8.1.1 with libvorbis. From the
repository root:

```powershell
node assets/voxel-territory/foley/prepare.mjs --write
node assets/voxel-territory/foley/prepare.mjs --check
```

The build decodes the chosen source windows to 48 kHz mono float PCM, trims and
crossfades ambience loops with a 1.5 second equal-power crossfade, applies the
per-asset sample-peak target in `sources.json`, and encodes Vorbis quality 5.
The build recipe strips source metadata. The committed output is small gameplay
audio; the source recordings stay under `assets/voxel-territory/foley/source/`.

## Review

Earshot ranked the candidate samples against each sound description, then
checked selected excerpts with `describe`, `find`, `realness`, and `measure`.
The final pack was checked for mono channel count, 48 kHz rate, expected
durations, sample peak, decoded silence, and loop boundary continuity. These are
game-effect checks; film loudness or picture-synchronization criteria do not
apply.

The additional heavy blast measures -20.2 LUFS, -1.9 dBTP and 2.48 s decay
with Earshot realness uncertain (0.747). The mechanical blast measures
-14.4 LUFS, -1.3 dBTP and 0.99 s decay with realness 0.935. Earshot A/B
favored the heavy and mechanical candidates over the old stone and metal
clips for explosion descriptions, respectively. Their source pages establish
CC0 licensing independently of the audio classifier.
