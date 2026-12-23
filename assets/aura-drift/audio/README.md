# Aura Drift audio

Every sound of Aura Drift 3D is shipped as Ogg Vorbis under `ui/3d/aura-drift/audio/` and described by
`ui/3d/aura-drift/audio/manifest.json` (the file the game reads). Two origins:

- **ElevenLabs generations** (sound effects, and `eleven_music_v2_5` for the music; made by the account holder under a paid
  plan, nothing is downloaded at run time): the 32 engine loops, 218 sound effects and the ten songs menu, results and one loop
  per track. The raw generations were cut, pitched, looped and levelled offline into 48 kHz WAV masters; those masters and the
  song FLACs are **not committed**. The pins are `elevenlabs-masters.json` (per file: group or car and layer, loop, channels,
  `masterSha256`, source names; per source: generation id, prompt, SHA-256 of the raw generation; `trimDb` per group) and
  `elevenlabs-songs.json` (title, BPM, prompt, `sourceSha256`, loop points in samples at 44.1 kHz; the six songs added last
  also record the generation id). Four masters are marked `layeredWithReplacedSynth` (`ui-count-1`, `ui-go-1`,
  `sting-hit-streak-1/-2`): the earlier own synthesised cue is mixed under the new recording.
- **CC0 recordings** (9 sfx groups: `animal.cow`, `animal.sheep`, `crowd.cheer`, `impact.light`, `prop.hay`, `prop.barrel`,
  `amb.forest`, `amb.machinery`, `amb.desert`), hash-pinned in `sources.json`, credited in `ui/3d/aura-drift/audio/LICENSE.txt`.

No file of the pack is synthesised by the build any more.

- Build and verification: `scripts/build-aura-drift-audio.mjs`
- Synthesis code (nothing of it ships): `scripts/aura-drift-synth/*.mjs`. `sfx-world.mjs` holds the recipes of the nine groups
  the CC0 overrides fill (the build takes the group names and variant count from them; `--preview` can render them), `music*.mjs`
  the arranger behind the stem scenes, `registry.mjs` the job list; `dsp.mjs` and `kit.mjs` are their toolkit.
- Song encoder: `scripts/aura-drift-song-encode.mjs` (`encodeLoopSong`; its `encodeSong` crossfade encoder is used by the Aura
  Saga tools)
- Data input: `assets/aura-drift/audio/sources.json` (`sources`: 8 hash-pinned CC0 downloads, `overrides`: 9 sfx groups),
  `elevenlabs-masters.json`, `elevenlabs-songs.json`
- Contract test: `scripts/test-aura-drift-audio.mjs`

## Commands

| Command | Purpose |
| --- | --- |
| `node scripts/build-aura-drift-audio.mjs [--check]` | Read-only verification of the committed pack (no ffmpeg). Fails when a file, hash, budget or the synth scripts changed without a rebuild. |
| `node scripts/build-aura-drift-audio.mjs --write [--sources DIR]` | Renders everything with worker threads, encodes with ffmpeg 8 or newer (libvorbis, bit-exact) and replaces the pack. `--sources` is needed because `overrides` is not empty; each download sits in `DIR/<source id>/<file>` (or directly in `DIR/<file>`). Archives need bsdtar or the Windows `tar.exe`. |
| `node scripts/build-aura-drift-audio.mjs --songs DIR` | Re-encodes every song whose master `<name>-loop.flac` is in `DIR` (`elevenlabs-songs.json`; size and SHA-256 must match). A song without a master stays as committed. Updates the manifest records and leaves every other file untouched, then verifies the pack. Needs ffmpeg 8 or newer with libvorbis. `--write` keeps the committed songs and masters as they are (it does not need them). |
| `node scripts/build-aura-drift-audio.mjs --masters DIR` | Re-encodes the ElevenLabs sfx and engine files whose 48 kHz WAV master is at `DIR/sfx/<name>.wav` or `DIR/engine/<name>.wav` (SHA-256 pinned in `elevenlabs-masters.json`). A file without a master in `DIR` stays as committed (its record must carry the pinned hash), so new or changed masters need only their own WAVs. Encodes as is (`libvorbis -q:a 4` for sfx, `-q:a 3` for engines, 48 kHz, mono or stereo as the master); only when the decoded file would exceed the ceiling (sfx -1 dBFS, engine -3 dBFS) the gain is lowered and recorded as `gainDb`. Every loop must keep its sample count and a decoded wrap-point step of at most 8x a typical step, else the build fails. |
| `node scripts/build-aura-drift-audio.mjs --preview DIR [--only REGEX]` | Writes normalised float WAVs for listening or analysis, nothing in the repo changes. Job ids look like `sfx:weapon.horn_blast:0`, `engine:vektor:mid`, `music:alpine`. |
| `node scripts/build-aura-drift-audio.mjs --list` | Prints every job id. |
| `node scripts/test-aura-drift-audio.mjs [--fast]` | Manifest groups against the runtime contract, engine set, aligned music stems, budgets, decoded peak and loudness checks. |

`--write` overwrites the committed `.ogg` files in place and removes only files that no recipe
produces any more. A rebuild therefore never mass-deletes the shipped pack, and a failed run
cannot leave it half empty.

## Pack layout

Output names match `^(sfx|engine|music)/[a-z0-9-]+\.ogg$`.

```
{ version: 1, synth: <sha256 of the synth scripts>,
  sfx:    { "<group>": ["sfx/<group with . and _ as ->-<n>.ogg", ...] },
  engine: { "<carId>": { idle, low, mid, high } },
  music:  { "<biome>": "music/<biome>-song.ogg"  (a song)  |  { bed, drive, peak }  (three aligned stems),
            menu: "music/menu.ogg", results: "music/results.ogg" },
  files:  [ { path, bytes, sha256, seconds, channels, loop, origin, license, member? } ],
  sources: [...], overrides: [...] }
```

- `sfx`: mono one-shots and loops (`loop: true`: `scrape.metal`, `tyre.squeal`, `weapon.flame_loop`,
  `weapon.hole_loop`, all `amb.*`). Stingers and fanfares (`stinger.*`, `fanfare.*`) are stereo and live in the
  `sfx` map too, so the runtime plays them like any other group. Groups with several members are variants: pick one at random.
- `engine`: 8 cars x 4 layers, recorded mono loops of 2.4 to 4.2 s, seamless (checked after Vorbis). Layer rpm: idle 1000, low 2600,
  mid 4600, high 6600. The couch is a V-twin.
- `music`: a song file may carry loop points (`loopStart`, `loopEnd` in seconds and as samples in the manifest entry): the file runs
  from 0 to `loopEnd` once, then loops `loopStart`..`loopEnd` (the crossfade is baked in, the file ends exactly at the loop end,
  encoded at 44.1 kHz without resampling). A biome listed in `elevenlabs-songs.json` is ONE stereo looping song file (`music/<biome>-song.ogg`, string entry,
  not adaptive). A biome without a song would have three stereo stems of 16 bars at the tempo of `aura-drift-music.js`,
  exactly the same length, seamless loops (object entry, adaptive drive / peak layering); today all eight biomes have
  songs, so no stems are shipped. `menu` and `results` are stereo 8-bar loops.

## Loudness

- sfx: peak -1 dBFS, engine: peak -3 dBFS (ceilings; the ElevenLabs masters are levelled against the files they replaced, so they are
  not stretched to the ceiling). Dense sounds overshoot after lossy coding, so the build decodes every sfx and engine file and lowers
  the gain until the decoded peak honours the ceiling. `trimDb` is a record only: nothing reads it at run
  time, `AD.GROUP_GAIN_DB` in `aura-drift-audio-bank.js` has to carry the old trim plus `trimDb`.
- recordings: peak -1 dBFS like the synthesis, so a replaced group needs a new `AD.GROUP_GAIN_DB` trim in
  `ui/js/desktop/apps/aura-drift-audio-bank.js`: old trim plus the active-RMS difference between the old synthesis and the recording
  (frames within 30 dB of the loudest 20 ms frame), capped at +4 dB. `impact.heavy` hits that cap and sits about 0.3 dB under its target.
- music: **one gain per biome**. Songs: chosen so that the looped song measures -16 LUFS integrated, limited so the decoded
  peak stays at or under -1 dBFS; the gain is recorded as
  `gainDb` in the file's manifest entry. Stems (not used at the moment): the three stems playing together measure -16 LUFS,
  relative balance kept.

## Race songs

- All ten songs are ElevenLabs loops (`eleven_music_v2_5`), instrumental, one stereo file each. Every FLAC master ends exactly
  at `loopEndSample`: playback runs from 0 to the loop end once, then repeats `loopStartSample`..`loopEndSample` (the crossfade
  is baked into the master). The masters (10-25 MB each, 44.1 kHz) are **not committed**; keep them outside the repo.
- Encoding (`encodeLoopSong`): one gain per song (see Loudness), `libvorbis -b:a 102k` for all ten, 44.1 kHz, bit-exact, no
  metadata. 102 kbps is what fits the 12.5 MiB music budget.
- The song scene replaces the stems in `aura-drift-music.js`: `pack.scene(biome)` returns `{ bed, adaptive: false }`; the
  adaptive drive / peak layering and the disco low-pass do not apply; stingers, ambience beds, ducking, crossfades, view changes
  and the live-synth fallback (when the file fails to load) work as before.

## Synthesis notes

- Nothing in the pack is synthesised by the build: engines, tyres, wind, stingers, fanfares, ui cues and everything else are
  **recordings** (ElevenLabs masters or CC0). At run time the engine is four crossfaded rpm layers per car (idle, low, mid,
  high) with equal-power windows and a pitch clamp of 0.7 to 1.3; the turbo whistle and the gear whine are only live
  oscillators while a car's samples are still loading.
- The game keeps the old live Web Audio recipes (`SYNTH_FALLBACK`, `SYNTH_LOOPS` in `aura-drift-audio-bank.js`) as the fallback
  for a sample that fails to load, so the game plays without the pack.

## Replacing a group with an approved CC0 recording

Add the download to `sources` (hash-pinned, same fields as `assets/minigolf/audio/sources.json`) and one entry to `overrides`:

```json
{ "sources": [ { "id": "kenney-impact", "title": "Impact Sounds", "author": "Kenney", "page": "https://kenney.nl/assets/impact-sounds",
                 "download": "https://...", "file": "kenney_impact-sounds.zip", "bytes": 800850, "sha256": "...", "license": "CC0-1.0",
                 "licenseUrl": "https://creativecommons.org/publicdomain/zero/1.0/" } ],
  "overrides": [ { "group": "impact.metal", "source": "kenney-impact", "members": ["Audio/impactMetal_light_000.ogg", "Audio/impactMetal_light_001.ogg"],
                  "start": 0, "end": 1.2, "fadeOut": { "start": 0.9, "duration": 0.3 }, "crossfade": 0, "trimSilence": true, "loop": false } ] }
```

Then run `node scripts/build-aura-drift-audio.mjs --write --sources <dir with the downloads>`. For that group the recording wins
over the synth recipe: members become `sfx/<group>-<n>.ogg` (mono, 44.1 kHz, peak -1 dBFS, optional trim, fades or a baked equal-power
loop crossfade exactly like AuraGolf) and the manifest records source, archive member and license. Archive members are checked for
absolute or `..` paths, and the download must match the pinned size and SHA-256. Only explicitly CC0 works are acceptable; every
source in `sources` must list `license: "CC0-1.0"`. Overrides apply to `sfx` groups only; engines and the menu / results music
stay as they are (dynamic stems need exact alignment).

## Budgets (enforced by `--check`)

sfx at most 7 MiB, engine at most 2.5 MiB, music at most 12.5 MiB (the ten loop songs at 102 kbps), manifest at most 192 KiB.
