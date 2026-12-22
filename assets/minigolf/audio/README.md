# AuraGolf audio sources

The shipped sound effects, ambience beds and music in `ui/3d/minigolf/audio/`
come from two kinds of source, and every file in the manifest carries the licence
of its source:

- `CC0-1.0`: public-domain recordings (a part of the sound effects).
- `elevenlabs-plan`: audio generated with ElevenLabs (all music, the ambience beds
  and most sound effects). Generated audio, no third-party recordings; usage terms
  of the account holder's paid ElevenLabs plan apply. It is **not** CC0.

The raw downloads and generated takes are not committed; the shipped Ogg Vorbis
files are reproducible from them. The sparse ambience details, interface sounds,
synthesised cues and reverb impulse responses are made at runtime and need no
source material.

- Recipe and provenance data: `assets/minigolf/audio/sources.json` (sources,
  per-group members, cuts, fades, loop regions, level trims).
- Prompts of the generated takes: `assets/minigolf/audio/elevenlabs.json` (take,
  generation id, model, prompt, SHA-256 of the raw file).
- Build and verification script: `scripts/build-minigolf-audio.mjs`.
- Generated pack (committed): `sfx/*.ogg`, `music/*.ogg` and `manifest.json`
  below `ui/3d/minigolf/audio/`.

## CC0 sources

License: [CC0 1.0 Universal](https://creativecommons.org/publicdomain/zero/1.0/).

| Used for | Work | Author | Page | Download | Source SHA-256 |
| --- | --- | --- | --- | --- | --- |
| `impact.wood.light`, `impact.wood.medium`, `impact.wood.heavy`, `impact.metal.light`, `impact.metal.medium`, `impact.metal.heavy`, `impact.soft.light`, `impact.soft.heavy`, `cup.rim`, `cup.rattle` | Impact Sounds | Kenney | https://kenney.nl/assets/impact-sounds | https://kenney.nl/media/pages/assets/impact-sounds/87b4ddecda-1677589768/kenney_impact-sounds.zip | `029d734af1582474edf3a694d1b0cebc97c1c152f2f39fa34d4c2bafc5de77f8` |
| `cannon.boom` | Sci-Fi Sounds | Kenney | https://kenney.nl/assets/sci-fi-sounds | https://kenney.nl/media/pages/assets/sci-fi-sounds/6b296f9ecf-1677589334/kenney_sci-fi-sounds.zip | `119340f351a5098ad814f78719438c0da355a9ce8a4c8a3af6a8d48aa3d49e04` |
| `splash` | 6 Short Water Splashes | ezwa (cut by qubodup) | https://opengameart.org/content/6-short-water-splashes | https://opengameart.org/sites/default/files/ezwa-water_splash.7z | `6187fa510cb7b5e8c3ac7c79f294ddc0e44d07472758bf6ecf2628a372ae9a26` |

## ElevenLabs takes

Licence `elevenlabs-plan`. Each take has its generation id, size and SHA-256 in
`sources.json` and its prompt in `elevenlabs.json`.

| Used for | Raw file | Generation id |
| --- | --- | --- |
| `strike` | `strike-firm-1.mp3` | `4Sqg0cjbSS26FBBF2RNM` |
| `strike` | `strike-firm-3.mp3` | `hb9WCoEAprsFjxCdy2Kg` |
| `strike` | `strike-firm-4.mp3` | `LEpVosh6HpDcBvKVmvpX` |
| `strike` | `multi-strike-firm-1.mp3` | `IgTmjO6uypoSJvdcLABj` |
| `strike.soft` | `multi-strike-soft-1.mp3` | `gpxBTWfoYuWR8NytmKGe` |
| `strike.soft` | `multi-strike-soft-2.mp3` | `6YGIrm0PhBfv2e6ICGXZ` |
| `strike.soft` | `strike-soft-2.mp3` | `cnkaq92bhav0rvskeoBO` |
| `strike.firm` | `multi-strike-firm-2.mp3` | `Vry8E0wEIbjbmwyodqcK` |
| `impact.wood.medium` | `multi-impact-wood-1.mp3` | `F6s9H89gi3NJsS5rcCb3` |
| `impact.wood.medium` | `multi-impact-wood-2.mp3` | `wRhpRSDvCMoatThHJiEX` |
| `impact.wood.heavy` | `impact-wood-1.mp3` | `zDTdyXCJd7eARZgvPxFX` |
| `impact.wood.heavy` | `impact-wood-2.mp3` | `K68pTJ7fCqv3pYLoVo6W` |
| `impact.stone` | `impact-stone-2.mp3` | `NCeJGz1kKtx48orzNKML` |
| `impact.stone` | `impact-stone-4.mp3` | `Cpdqa0Zge59OMWQfw6gJ` |
| `impact.stone` | `multi-impact-stone-1.mp3` | `slrXhltKHP3giRW21ms4` |
| `impact.stone` | `multi-impact-stone-2.mp3` | `xFB4DTfEJEAHTUswSQck` |
| `impact.metal.medium` | `impact-metal-3.mp3` | `7E4otCE3aSWpiyuhei43` |
| `impact.metal.medium` | `impact-metal-4.mp3` | `gIcMQL8dc7fyUzzpnN6N` |
| `impact.metal.medium` | `multi-impact-metal-1.mp3` | `rvpsXHTxtDDYsQM0SJNs` |
| `impact.metal.medium` | `multi-impact-metal-2.mp3` | `NT2UgJFpwKECldozh848` |
| `cup.drop` | `cup-drop-1.mp3` | `2hyF0LVNlrcr769y3Wg0` |
| `cup.drop` | `cup-drop-2.mp3` | `P2R9vRt87HxQND6FFSdM` |
| `cup.drop` | `cup-drop-3.mp3` | `FaRrLyDWO2TwMCfB8baj` |
| `cup.drop` | `cup-drop-4.mp3` | `9BqGY8G1rTjJxfHWJUT1` |
| `splash` | `splash-1.mp3` | `Z2BerOWOldH9InffSPU0` |
| `splash` | `splash-4.mp3` | `H1G7L3IIbTLWpdh3zx8w` |
| `splash` | `pond-1.mp3` | `IlymFBmAJWxEWhiZbRlc` |
| `splash` | `pond-2.mp3` | `77ZLVqpozCAud8JEkHzS` |
| `cannon` | `cannon-1.mp3` | `xXM2TJhZKI4djZ4uEGGd` |
| `cannon` | `cannon-2.mp3` | `gNahlz1TPFB141vqD0X2` |
| `boost` | `boost-1.mp3` | `3dZVEBqFDce8AdgPUOa5` |
| `boost` | `boost-2.mp3` | `nbiINFRTDmOL6KID55LD` |
| `teleport` | `teleport-1.mp3` | `F5Rm7ygfsXVvIz7UIJRE` |
| `teleport` | `teleport-2.mp3` | `nPpfeXoUxjHDvWa3x9qq` |
| `crowd.cheer` | `crowd-cheer-1.mp3` | `oyVIq1BIfv277t4avuso` |
| `crowd.cheer` | `crowd-cheer-2.mp3` | `XQOKJ8aevU6pBbr5Pmfn` |
| `crowd.cheer` | `crowd-cheer-3.mp3` | `TJyhI6Jd0Ozuv42TFOqr` |
| `crowd.applause` | `crowd-clap-1.mp3` | `OdvDIxW3uYiZisW3CVGs` |
| `crowd.applause` | `crowd-clap-2.mp3` | `AFyP7ppTuPqktrtQWhPm` |
| `crowd.aww` | `crowd-aww-1.mp3` | `UdjqWsTLYCgbIM4LFvkh` |
| `crowd.aww` | `crowd-aww-2.mp3` | `bbRSf6eZIcaRmrwoTnYW` |
| `crowd.aww` | `crowd-aww-3.mp3` | `G0MGOyM31dCoK4bGAxq2` |
| `crowd.gasp` | `crowd-gasp-1.mp3` | `zeSgfBqJ6zPZaYeWXqbB` |
| `crowd.gasp` | `crowd-gasp-2.mp3` | `sA6BYgP9ax1C0JIGP7Ja` |
| `crowd.gasp` | `crowd-gasp-3.mp3` | `rNGWkzlXcm1i44VOIzxJ` |
| `firework` | `firework-1.mp3` | `kXd4E4Py9HTnaAqkjRlH` |
| `firework` | `firework-2.mp3` | `3tqE4W1qn0v41k63pLUs` |
| `firework` | `firework-3.mp3` | `Ovo6bKzgpSSeY5KcrehJ` |
| `rocket` | `rocket-1.mp3` | `J0qZ53cegbvq5zR1HZIM` |
| `rocket` | `rocket-2.mp3` | `nmpqZrajdtllcyAXe4gr` |
| `whoosh` | `whoosh-1.mp3` | `Nyyd1gLdq9kdF8IGrZFd` |
| `whoosh` | `whoosh-2.mp3` | `1KQZUSQ8ze0djlM1hgqv` |
| `slowmo` | `bullet-1.mp3` | `4cK0tSSPxuBFVCO8QAXx` |
| `slowmo` | `bullet-2.mp3` | `TFQLUnGqHaCmQk1orMd3` |
| `slowmo.sub` | `slowmo-1.mp3` | `ezUhdVH5KJfywhXVdqyp` |
| `flag` | `flag-1.mp3` | `0htRUzKcoztDmMNPQxF1` |
| `flag` | `flag-2.mp3` | `z7KeT0nx6P6Bldz37zxb` |
| `flag` | `flag-3.mp3` | `zF3jd1PmcsA9TSnJKTEO` |
| `ice` | `ice-1.mp3` | `wjWKo1laq1XBbnjGKvhd` |
| `ice` | `ice-2.mp3` | `eGsypAoiW3DoDmgyaRcc` |
| `ice` | `ice-3.mp3` | `2HiKsCGMGqMGxModvAWi` |
| `lava` | `lava-1.mp3` | `hAmfg6N4Q9Mhh2GDTZe9` |
| `lava` | `lava-2.mp3` | `3pnBUmZp9q1lPZha36oH` |
| `lava` | `lava-3.mp3` | `b4qu7mcqKpHwB70WwuWT` |
| `win.pirate` | `win-pirate-1.mp3` | `FYtxhryTpCvyphxwFmd9` |
| `win.temple` | `win-temple-1.mp3` | `BkGSVGhqoFuVBsLm0i8U` |
| `win.moon` | `win2-moon-1.mp3` | `uiceJ6Lbnn3zYhqDXwOs` |
| `win.volcano` | `win2-volcano-2.mp3` | `QJGqZwx7kP3Sp8EIulcx` |
| `win.frost` | `win-frost-2.mp3` | `V3SMfqz7VEiojVmQRIe9` |
| `win.mars` | `win2-mars-1.mp3` | `EU3jSpcfiqk3gaph4gt3` |
| `win.ace` | `win-ace-2.mp3` | `4ZEpYOZT8XcqzzV3gA3G` |
| `roll.soft` | `roll-soft-2.mp3` | `9xV86SrJuEHnGGmjEaBG` |
| `roll.hard` | `roll-hard-2.mp3` | `azKhbw4ocRKeXYj4TkmS` |
| `ambience.pirate` | `amb-pirate-2.mp3` | `JSFNeGnklVmyvzFudOu7` |
| `ambience.temple` | `amb-temple-2.mp3` | `zNT7NcMiqxSJxayYgeiK` |
| `ambience.volcano` | `amb-volcano-1.mp3` | `qFRSADmAfrHGYylDhIGg` |
| `ambience.frost` | `amb-frost-1.mp3` | `i9ArFqxrDqn4gO3Gdz7O` |
| `ambience.mars` | `amb-mars-2.mp3` | `WCUEK6hW0nDfefpPzaaY` |
| music `menu` | `music-menu-1.mp3` | `lc0QGVEhNqch0QWC2BJt` |
| music `pirate` | `music-pirate-1.mp3` | `y3PlBJisV15FQrt9RdFi` |
| music `temple` | `music-temple-2.mp3` | `KnPVisBcyh3KiJfiunMN` |
| music `moon` | `music-moon-1.mp3` | `COT2wmBkHbJRMbr1SqNj` |
| music `volcano` | `music-volcano-2.mp3` | `5M1r9b5P4ozVI4v2hH8L` |
| music `frost` | `music-frost-2.mp3` | `JtjUfRbD677RWZDoZltO` |
| music `mars` | `music-mars-1.mp3` | `fHfi1JNlZN781QYDIzsq` |

## Processing

Every output is decoded with ffmpeg, resampled to 44.1 kHz, cut, faded or
loop-baked as `sources.json` says, normalised and encoded with libvorbis. Where
an entry names `highpass` (Hz), low-frequency rumble under the hit is filtered
out first.

- Sound effects: mono, peak-normalised to -1 dBFS, quality 4 unless the entry
  says otherwise. `trimDb` levels a take against the other variants of its group:
  it does not change the file, the manifest lists it under `trim` and the game
  applies it at playback. Names are `sfx/<group with dots replaced by dashes>-<n>.ogg`;
  `n` counts through all entries of a group.
- Ambience beds (`ambience.<world>`): mono, -26 LUFS, quality 1, loop baked.
  The game loads them per world.
- Music: stereo, -16 LUFS integrated (lowered if the peak would exceed -1 dBFS),
  names `music/<id>.ogg`.
- Loops (rolling, ambience, music): for a region `[a, b)` and crossfade `C` the
  file is the crossfade of `[a+C, b)` into `[a, a+C)` with square-root gains. It
  is `b-a-C` seconds long and its end flows into its start. Music cuts keep
  leading silence (`trimSilence: false`) so that the measured beat times stay
  valid. Each music loop period is a whole number of bars: the onset curve of
  the take at `a+P` matches the one at `a` (checked by cross-correlation).
- Metadata is stripped and the encoder runs in bit-exact mode, so a rebuild with
  the same ffmpeg version reproduces identical files.

Budgets enforced by `--check`: sound effects and ambience at most 2 MiB, music
at most 5.2 MiB, the whole pack at most 7 MiB, manifest at most 128 KiB.

## Rebuild

Requirements: Node.js 22 or newer, ffmpeg 8 or newer built with libvorbis, and
bsdtar for `.zip`/`.7z` archives (on Windows the built-in
`%SystemRoot%\System32\tar.exe`; Git Bash's GNU tar cannot read 7z).

1. Put into one folder, under the names of the `file` field in `sources.json`,
   the CC0 downloads of the table above and the ElevenLabs takes (`<take>.mp3`).
   The takes exist only in the account holder's ElevenLabs history and local
   copies; generating again from the same prompt gives different audio.
2. Rebuild from the repository root:

   ```bash
   node scripts/build-minigolf-audio.mjs --write --sources <folder>
   ```

   The script verifies the size and SHA-256 of every source first. Archives are
   listed before extraction (members with `..` or absolute paths are rejected)
   and unpacked into a temporary directory outside the repository. Stale `.ogg`
   files are replaced.
3. Verify the committed pack at any time (read-only, no ffmpeg needed):

   ```bash
   node scripts/build-minigolf-audio.mjs --check
   ```

   It checks the manifest, size and SHA-256 of every file, the Ogg Vorbis headers,
   licence and provenance fields, the prompt record, the recipe consistency, stale
   files and the size budgets. `npm run build:minigolf` runs it before bundling.
