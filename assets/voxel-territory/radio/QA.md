# Radio pack QA

## Pack integrity

- 30 Ogg Vorbis files are present: 15 calls in German and 15 in English, with both `de-here.ogg` and `en-here.ogg` included.
- Every file decodes as mono 48 kHz Vorbis; durations are 0.80–1.86 seconds. The payload totals 397,629 bytes.
- All 30 SHA-256 hashes match `manifest.json`. A second complete build produced the same 30 hashes and the same manifest hash (`58b536330e4d91b3c2e389c2b20b66a5c1d1c19aaa4a31b46c08f16981c18275`). FFmpeg's random Ogg serials/checksums are normalized after encoding so repeated builds are byte-identical; audio packets are unchanged.

## Earshot readings

Representative clips from all four models were checked with local Earshot. Speech probability is the AudioSet Speech score; the level values are measured from the final radio-filtered Ogg.

| Clip | Duration | Speech | Integrated level | True peak |
|---|---:|---:|---:|---:|
| `de-start.ogg` (Thorsten) | 1.37 s | 0.72 | -16.3 LUFS | -3.0 dBTP |
| `de-supply.ogg` (Kerstin) | 1.44 s | 0.77 | -17.0 LUFS | -3.5 dBTP |
| `en-start.ogg` (John) | 0.83 s | 0.80 | -19.0 LUFS | -3.3 dBTP |
| `en-medic.ogg` (Kristin) | 1.55 s | 0.84 | -15.0 LUFS | -3.1 dBTP |

Earshot consistently classified these as speech; its weaker secondary labels varied on the short synthetic clips. Earshot does not recognize the spoken words or judge pronunciation. The text in `manifest.json` is the exact synthesis input; no independent speech-to-text pass was run.
