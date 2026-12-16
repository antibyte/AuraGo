# Retro Speech engine sources: provenance

`src/mame/` holds speech chip cores adapted from MAME (https://github.com/mamedev/mame) at commit
`ff00703ad65a44f4f4a5762bf5495f78423fdf56`, under MAME's BSD-3-Clause licence. Each file keeps MAME's licence and
copyright lines; line 3 names the original file. `src/aurago/` is AuraGo code (MIT).
`scripts/build-speech-vendor.mjs` builds `ui/js/vendor/speech/speech.wasm` from these files.

## Original MAME files

| File | Raw URL | Bytes | SHA-256 |
|---|---|---|---|
| sp0256.cpp | https://raw.githubusercontent.com/mamedev/mame/ff00703ad65a44f4f4a5762bf5495f78423fdf56/src/devices/sound/sp0256.cpp | 53435 | 8ed31375adb42893d159a430f0ce2572faf6c425e652307cfccca582e1824d39 |
| sp0256.h | https://raw.githubusercontent.com/mamedev/mame/ff00703ad65a44f4f4a5762bf5495f78423fdf56/src/devices/sound/sp0256.h | 4552 | 16fef8368cd2a8d652ac0b81509c7bff51d89b353dbaac5d2278acad9045e7ab |
| tms5110r.hxx | https://raw.githubusercontent.com/mamedev/mame/ff00703ad65a44f4f4a5762bf5495f78423fdf56/src/devices/sound/tms5110r.hxx | 24919 | 43b114437812a94073804617f78a4fd72e9874292dc9be44660cf7b8904f6480 |
| tms5220.cpp | https://raw.githubusercontent.com/mamedev/mame/ff00703ad65a44f4f4a5762bf5495f78423fdf56/src/devices/sound/tms5220.cpp | 85255 | d8756ae20310e4808b2eecf50199740b26c82ffd07b8c87b7d05c4ec7fcce3fe |
| tms5220.h | https://raw.githubusercontent.com/mamedev/mame/ff00703ad65a44f4f4a5762bf5495f78423fdf56/src/devices/sound/tms5220.h | 10268 | 560454e7a2e38cc0c81b922933002e15fc213ff6c04b66ff93f142e64f5f129e |
| votrax.cpp | https://raw.githubusercontent.com/mamedev/mame/ff00703ad65a44f4f4a5762bf5495f78423fdf56/src/devices/sound/votrax.cpp | 34411 | 59f54b78864d195c49419262e7c6675919996039e7bd37de3a23a754992c684b |
| votrax.h | https://raw.githubusercontent.com/mamedev/mame/ff00703ad65a44f4f4a5762bf5495f78423fdf56/src/devices/sound/votrax.h | 8154 | 01cd952c80ad2bc48291a9e81eefc527fcdbc5a1881c8976dfa18c70c4c0b3ca |

## Adapted files

The adaptation was made in the Retro Speech feasibility probe (2026-12-10). Plan 1 Task 1 copied the
four large files from the probe with LF line ends; the SHA-256 below is of each copy before the plan 1
edits. Plan 1 wrote the three headers from its own text (the probe headers with the plan 1 edits).

| File | Origin | SHA-256 as copied |
|---|---|---|
| src/mame/sp0256.cpp | probe adapted/sp0256.cpp | 9827b3428d952c350c20e1d1c3cabd615bb91a98296d29a1529ffcb004e5e41b |
| src/mame/votrax.cpp | probe adapted/votrax.cpp | 63d712bd4abadbb17ece1a9600e6e4a9aff625557bf3458f0d22d4e93c841058 |
| src/mame/tms5220.cpp | probe adapted/tms5220.cpp | 285ad5603164d17fad58e56f95908e4d18c8b2c27da84c5a5cd89e37ad92be5d |
| src/mame/tms5110r.hxx | probe adapted/tms5110r.hxx | d92977e5c69f88b365909ccc0999b8ed493e2a75e38953f2ce77ef1af5d28301 |
| src/mame/sp0256.h | plan 1 text, from probe adapted/sp0256.h | - |
| src/mame/votrax.h | plan 1 text, from probe adapted/votrax.h | - |
| src/mame/tms5220.h | plan 1 text, from probe adapted/tms5220.h | - |
| src/aurago/* | AuraGo (MIT) | - |

SHA-256 of the twelve probe files this plan started from (probe `adapted/`, LF content):

| Probe file | SHA-256 |
|---|---|
| adapted/sp0256.cpp | 9827b3428d952c350c20e1d1c3cabd615bb91a98296d29a1529ffcb004e5e41b |
| adapted/votrax.cpp | 63d712bd4abadbb17ece1a9600e6e4a9aff625557bf3458f0d22d4e93c841058 |
| adapted/tms5220.cpp | 285ad5603164d17fad58e56f95908e4d18c8b2c27da84c5a5cd89e37ad92be5d |
| adapted/tms5110r.hxx | d92977e5c69f88b365909ccc0999b8ed493e2a75e38953f2ce77ef1af5d28301 |
| adapted/sp0256.h | 435b0c1ea10044f5042468fe475ee2639f108c93c2f5410208d8b313467da13d |
| adapted/votrax.h | c3c3282a99192c6c6d9d27efa90ad57f49f7630fdbcc304c2eeda41eec02316d |
| adapted/tms5220.h | 2c4f6a6800eee2cffd7d6362ca0002699c3acc5b2836980f611badbad8dc0143 |
| adapted/mame_shim.h | 9dcd8bb02d1c3e3b88cbcae12ea89eccca381024d35cf994b4f512a203cdcc74 |
| adapted/rs_abi.h | f24a72da0e774365d3bd9b02c806c3abea3e3957f94af1c14e65072f40a6731b |
| adapted/rs_abi.cpp | bf24ae4c9e52280f512848e6ae3ff0309a356151a79fc39090a9baac802340cb |
| adapted/rs_resample.h | 436cfbd7cd3b568f508659d01c59acef93c58e771b1e00a3cd0febbf2b4d4235 |
| adapted/rs_resample.cpp | aa855a14322116acd2984f1809c3bb040730fbec0eadd5ab60bbfb4d0498fa01 |

## AuraGo changes

- All cores: the MAME device framework (device_t, sound streams, timers, save states, memory regions,
  logging) is replaced by `src/aurago/mame_shim.h` and plain constructors. The caller renders one native
  sample at a time and owns the ROM bytes.
- sp0256: pitch override (D3). A 32-bit phase accumulator fires the impulses, each split over two samples
  by its fractional phase. New coefficients wait for the next target impulse. The native cnt/per counter
  keeps driving rpt, so allophone lengths stay native. `utterance_reset()` restarts the sequencer (P5, P6).
- votrax: pitch override (D2). A 32-bit phase accumulator restarts a 16-bit pitch counter; the filter
  commit and the noise gate read an 8-bit shadow counter at the native period. `utterance_reset()` (P5).
  Voicing start (P5): the glottis stays silent after the reset and the glottal cycle starts at the first
  filter commit with voice, so the vowel onset no longer depends on where the target f0 grid puts the pulses.
  Utterance start (P5): `utterance_reset()` first settles the formants on the idle STOP targets, so the commit cadence
  and the onset do not depend on how far the previous phone or the power-on state had moved them.
- tms5220: pitch override (D3). A phase accumulator replaces the pitch counter compare, and the chirp is
  read at the fractional position. `utterance_reset()` (P5). `aurago_cd2501e_coeffs()` exposes the tables.
- tms5110r.hxx: unchanged apart from line 3.
