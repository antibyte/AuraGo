# Original Voxel Territory Foley

The game uses eight CC0 recordings from this pack. The active
[catalog](../soundtrack.json) maps each runtime name to its `cc0_id`.
`shot1`–`shot3`, `crack` and `splash` retain their names. `shot-hit`,
`blast-stone` and `blast-metal` use `hit`, `stone1` and `metal` so they
can coexist with the newer movement and interaction sounds.

`blasts.json` supplies two layered CC0 effects, `blast-heavy` and
`blast-dry`. `render_blasts.py` combines a field recording of a demolition, outdoor cracks, thunder
and falling stone using the source hashes, timing, filtering and fades in
the recipe. The active master encodes the mixes as 48 kHz mono Vorbis
quality 5, with a -2 dBFS input sample-peak target. The original
19-sound historical recipe remains separate.

Run `python assets/voxel-territory/master.py --check` to verify the active mix.
The separate `prepare.mjs` recipe below reconstructs the complete historical
pack in `disposable/_vt_legacy_audio/foley/`.

## Material contacts and head passes

The `strike-*` and `near-head` WAVs are original OpenAI Sound effects edited
for this game. The 48 kHz mono masters for wood, metal and stone contain six
distinct performances each. The other banks contain five each. Use 24,000
samples per slot. Keep the attack inside the first 40 ms and the last
37.5 ms quiet. The game plays 480 ms from one slot with a short gain envelope.
This keeps each shuffle independent without fetching 43 files. Regenerate
the eight Vorbis banks from the edited masters with the standard recipe.

## Original ordnance and reload recordings

OpenAI Sound supplied the five Panzerfaust and five mortar impacts, the mortar
launch with a short metal slide and five reloads. Preserve the approved 48 kHz
mono edits in `../masters/foley/`. The impacts use the base name for take one
and suffixes `-2` through `-5`. Reload names follow the weapon profiles.

## Supplied grenade and rocket recordings

The four supplied `small_but_intense_ex_#…` MP3s map in take order to
`hand-grenade`, `hand-grenade-2`, `hand-grenade-3` and `hand-grenade-4`.
Trim the quiet lead with the percussive gate, retain the full decay and
master each take at the same −16 LUFS target for normal-speed playback.
The separate landing take uses 0.192 to 2.89 seconds of its supplied MP3
to retain the first clink and rattle. The shoulder launcher uses 0.635 to 4.65
seconds of its MP3 to preserve the attack and natural decay. Master hashes
identify all six inputs.

The smoke grenade recording was supplied via freesound_community
on Pixabay under the [Pixabay Content License](https://pixabay.com/service/license-summary/).

- Smoke grenade — [Gas Grenade by Themiwa100 (Freesound)](https://pixabay.com/sound-effects/film-special-effects-gas-grenade-95255/)

Keep all seven original MP3s outside the tree. Place
`freesound_community-gas-grenade-95255.mp3` in a local directory and use
`python assets/voxel-territory/master.py --check --pixabay-dir DIR --hand-grenade TAKE1 TAKE2 TAKE3 TAKE4 --grenade-impact LANDING --rocket-launch LAUNCH`
to compare all seven mono effects. Omit `--check`
to render. Ordinary builds verify the shipped audio and need no external files.

## CC0 sources and credits

The recordings and source collections in this table are marked CC0 1.0 by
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
| Blast attack | Explosion #1 and #2 — Joseph SARDIN | [CC0 #1](https://bigsoundbank.com/explosion-1-s1807.html), [CC0 #2](https://bigsoundbank.com/explosion-2-s1808.html) |
| Blast body and scatter | Thunder #1 and Fall of Stone — Joseph SARDIN | [CC0 thunder](https://bigsoundbank.com/thunder-s2718.html), [CC0 stone](https://bigsoundbank.com/fall-of-stone-s1022.html) |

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

Earshot rated the heavy and dry mixes strong matches for their explosion
descriptions, with z scores of 3.76 and 3.56. Realness remained uncertain
at 0.76 and 0.54. The mixes contain recorded material only. Source pages
establish CC0 licensing independently of the audio classifier.
