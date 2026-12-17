# Aura Drift audio

Every sound of Aura Drift 3D is shipped as Ogg Vorbis under `ui/3d/aura-drift/audio/` and described by
`ui/3d/aura-drift/audio/manifest.json` (the file the game reads). Four origins:

- **ElevenLabs generations** (sound effects, and `eleven_music_v2_5` for the music; made by the account holder under a paid
  plan, nothing is downloaded at run time): the 32 engine loops, 159 sound effects and the four songs menu, results,
  harbour ("Night Harbour", 116 BPM) and metro ("Midnight Metropolis", 172 BPM). The raw generations were cut, pitched, looped and
  levelled offline into 48 kHz WAV masters; those masters and the song FLACs are **not committed**. The pins are
  `elevenlabs-masters.json` (per file: group or car and layer, loop, channels, `masterSha256`, source names; per source: generation
  id, prompt, SHA-256 of the raw generation; `trimDb` per group) and `elevenlabs-songs.json` (title, BPM, `sourceSha256`, loop
  points in samples at 44.1 kHz; the song prompts were not kept, so `prompt` is empty).
- **CC0 recordings** (9 sfx groups: `animal.cow`, `animal.sheep`, `crowd.cheer`, `impact.light`, `prop.hay`, `prop.barrel`,
  `amb.forest`, `amb.machinery`, `amb.desert`), hash-pinned in `sources.json`, credited in `ui/3d/aura-drift/audio/LICENSE.txt`.
- **Own synthesis** (seeded JavaScript DSP, no random numbers, no clock): stingers, fanfares, ui and the remaining groups.
- **YuE2 Studio race songs** (six biomes, licence not verified, see "Race songs").

- Build and verification: `scripts/build-aura-drift-audio.mjs`
- Synthesis code: `scripts/aura-drift-synth/*.mjs` (`dsp.mjs` toolkit, `kit.mjs` shared sound parts,
  `engines.mjs`, `sfx-world.mjs`, `sfx-weapons.mjs`, `sfx-comic.mjs`, `sfx-polish.mjs` (five
  feedback stinger groups, 12 variants), `sfx-weather.mjs` (four weather groups, 11 variants),
  `music*.mjs`, `registry.mjs`)
- Song encoder: `scripts/aura-drift-song-encode.mjs`; song record: `assets/aura-drift/audio/yue2-songs.json`
- Data input: `assets/aura-drift/audio/sources.json` (`sources`: 8 hash-pinned CC0 downloads, `overrides`: 9 sfx groups), `elevenlabs-masters.json`, `elevenlabs-songs.json`, `yue2-songs.json`
- Contract test: `scripts/test-aura-drift-audio.mjs`

## Commands

| Command | Purpose |
| --- | --- |
| `node scripts/build-aura-drift-audio.mjs [--check]` | Read-only verification of the committed pack (no ffmpeg). Fails when a file, hash, budget or the synth scripts changed without a rebuild. |
| `node scripts/build-aura-drift-audio.mjs --write [--sources DIR]` | Renders everything with worker threads, encodes with ffmpeg 8 or newer (libvorbis, bit-exact) and replaces the pack. `--sources` is needed because `overrides` is not empty; each download sits in `DIR/<source id>/<file>` (or directly in `DIR/<file>`). Archives need bsdtar or the Windows `tar.exe`. |
| `node scripts/build-aura-drift-audio.mjs --songs DIR` | Re-encodes every song whose master is in `DIR`: `<biome>.flac` for the six YuE2 Studio race songs (`yue2-songs.json`), `<name>-loop.flac` for the ElevenLabs loops menu, results, harbour and metro (`elevenlabs-songs.json`; size and SHA-256 must match). A song without a master stays as committed. Updates the manifest records and leaves every other file untouched, then verifies the pack. Needs ffmpeg 8 or newer with libvorbis. `--write` keeps the committed songs and masters as they are (it does not need them). |
| `node scripts/build-aura-drift-audio.mjs --masters DIR` | Re-encodes the 191 ElevenLabs sfx and engine files from the 48 kHz WAV masters `DIR/sfx/<name>.wav` and `DIR/engine/<name>.wav` (SHA-256 pinned in `elevenlabs-masters.json`). Encodes as is (`libvorbis -q:a 4` for sfx, `-q:a 3` for engines, 48 kHz, mono or stereo as the master); only when the decoded file would exceed the ceiling (sfx -1 dBFS, engine -3 dBFS) the gain is lowered and recorded as `gainDb`. Every loop must keep its sample count and a decoded wrap-point step of at most 8x a typical step, else the build fails. |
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
  encoded at 44.1 kHz without resampling). A biome listed in `yue2-songs.json` or `elevenlabs-songs.json` is ONE stereo looping song file (`music/<biome>-song.ogg`, string entry,
  not adaptive). A biome without a song would have three stereo stems of 16 bars at the tempo of `aura-drift-music.js`,
  exactly the same length, seamless loops (object entry, adaptive drive / peak layering); today all eight biomes have
  songs, so no stems are shipped. `menu` and `results` are stereo 8-bar loops.

## Loudness

- sfx: peak -1 dBFS, engine: peak -3 dBFS (ceilings; the ElevenLabs masters are levelled against the files they replaced, so they are
  not stretched to the ceiling). Dense sounds overshoot after lossy coding, so the build decodes every sfx and engine file and lowers
  the gain until the decoded peak honours the ceiling. `AD.GROUP_GAIN_DB` carries the old trim plus `trimDb` of the masters.
- recordings: peak -1 dBFS like the synthesis, so a replaced group needs a new `AD.GROUP_GAIN_DB` trim in
  `ui/js/desktop/apps/aura-drift-audio-bank.js`: old trim plus the active-RMS difference between the old synthesis and the recording
  (frames within 30 dB of the loudest 20 ms frame), capped at +4 dB. `impact.heavy` hits that cap and sits about 0.3 dB under its target.
- music: **one gain per biome**. Songs: chosen so that the looped song measures -16 LUFS integrated, limited so the decoded
  peak stays at or under -1 dBFS (`glacier` and `industry` are peak-limited and land at -16.6 LUFS); the gain is recorded as
  `gainDb` in the file's manifest entry. Stems (not used at the moment): the three stems playing together measure -16 LUFS,
  relative balance kept.

## Race songs (YuE2 Studio)

- Origin: `origin: "YuE2 Studio (local generation)"`, instrumental (empty lyrics, chain of thought "full", 120 s requested).
  Title, style prompt and BPM of every song are in `yue2-songs.json` and copied into the manifest entry together with the
  SHA-256 of the FLAC master. The 48 kHz stereo FLAC masters (15-24 MB each) are **not committed**; keep them outside the repo.
- **OPEN ITEM, licence not verified:** the model and licence terms of YuE2 Studio for commercial or game use are not known. The
  manifest marks the files `license: "unverified"`. Do not release the pack publicly or commercially until the terms are checked
  or the songs are replaced. `ui/3d/aura-drift/audio/LICENSE.txt` says so as well.
- Encoding (`aura-drift-song-encode.mjs`): decode to float stereo 48 kHz, trim digital silence at both ends (10 ms windows under
  -50 dBFS, 20 ms margin), then bake the loop: the last `loopFade` = 3.5 s of the song is blended (equal power, cos / sin) with
  its first 3.5 s and the file starts after those 3.5 s, so the wrap point runs from the blended end straight into the
  continuing song (sample-continuous, no click; the intro is heard only inside the blend). One gain per song (see Loudness),
  `libvorbis -b:a 96k`, bit-exact, no metadata. 96 kbps is what fits the 10 MiB music budget with all eight songs (about 9.7 MB
  with menu and results); 112-128 kbps would need about 11-12 MB.
- The song scene replaces the stems in `aura-drift-music.js`: `pack.scene(biome)` returns `{ bed, adaptive: false }`; the
  adaptive drive / peak layering and the disco low-pass do not apply; stingers, ambience beds, ducking, crossfades, view changes
  and the live-synth fallback (when the file fails to load) work as before.

## Synthesis notes

- Engines: a train of firing events (one pulse per cylinder with its own amplitude and timing error, crank-angle
  order, bank layout) driven through exhaust-pipe resonators, plus diesel knock, intake noise, valve ticks, turbo whistle
  and a mechanical wash. Per car class: wedge turbo (four-cylinder, whistle), GT six (smooth, intake rasp), muscle V8
  (cross-plane order over two banks), rally boxer (unequal-length headers), van diesel (knock), mower two-stroke (one firing
  per revolution, idle misfires, blade whirr), sofa electric whine with spring squeaks, truck big diesel.
  Everything is computed circularly, so the 2 s loop closes without a crossfade.
- Weapons and comic sounds are built from formant voices (duck, cow, sheep, crowd), modal bells, plucked strings and noise.
- Music: sixteenth-note arranger with swing, sidechain pumping derived from the kick pattern (applied to pads, bass, arps and
  stabs in every stem), drum synthesis (kick, snare, clap, hats, toms, darbuka, anvil), filtered supersaw pads, bass voices,
  reeds, plucks, bells and a lead hook per biome with eight two-bar slots over 16 bars. Reverb and delay tails wrap around the loop.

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
stay own work (dynamic stems need exact alignment). The race songs are the one non-CC0 input and are recorded in `yue2-songs.json`.

## Budgets (enforced by `--check`)

sfx at most 7 MiB, engine at most 2.5 MiB, music at most 12.5 MiB (the four ElevenLabs songs at 96 kbps need about 4.5 MB next to the six 96 kbps YuE2 songs), manifest at most 192 KiB.
