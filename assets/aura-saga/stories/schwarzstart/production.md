# Schwarzstart production notes

The public pack is `ui/3d/aura-saga/v1/schwarzstart`. The German source is in `text/de/`.
Use the repository root for the build and verification commands below.

## Story checks

- The distributor can power two of three districts. The initial call and the last traction cell are independent records.
  Every permanent connection needs the cell decision. The rotating schedule also requires the school timetable,
  the radio conference and three individual agreements with power connected to each speaker's district.
- The 168-turn reserve runs down on commands. Reading and choosing an interlude response use no reserve.
  The terminal choice locks the ending before the clock runs. The blackout can happen before the cell is assigned.
- The authored dialogue handles all progression. Each of the eight optional interludes has two offline versions.
  Their only game effect is a point towards a journal entry.
- Run `node scripts/aura-saga-text.mjs schwarzstart` after source edits. Run `npm run test:aura-saga` to check the
  compiled text, stories, assets, scripted routes and bounded simulations. The `rundgang` route visits all 20 locations.
  The browser test `TestDesktopAuraSagaBrowserSchwarzstart` needs `AURAGO_RUN_BROWSER_SMOKE=1`.

## Local music

Use the local YuE2 Studio MCP at `http://127.0.0.1:8791/mcp`. The instrumental takes used adapter
`yue2-instrumental` (AR 1, NAR 0), empty lyrics and a 360-second request. The studio can finish early.
The style and tempo fields in `songs.json` describe the generation request. The licence remains unverified.

| Cue | Studio title | Seed | LM seed | Excerpt from start |
| --- | --- | ---: | ---: | ---: |
| calm | Kunstsonne (Instrumental) | 2542313321 | 3015207247 | 83.5 s |
| see | Mitten im See (Instrumental) | 1944999959 | 1984413897 | 171.5 s |
| tense, end | Zwei von drei (Instrumental) | 1116367043 | 2368114805 | 143.5 s |

Keep 48 kHz, 24-bit FLAC studio exports in `C:/disposable/aura-saga-art/schwarzstart/songs/`.
Cut the excerpts into `loops/` under the same external work directory. The checked master hashes refer to those
excerpts. For example, from that directory with an empty `loops/` folder run

```sh
ffmpeg -n -i "songs/Kunstsonne (Instrumental).flac" -t 83.5 -map_metadata -1 -ar 48000 -fflags +bitexact -flags:a +bitexact -c:a flac -sample_fmt s32 -bits_per_raw_sample 24 loops/kunstsonne.flac
```

Use the same settings for `see.flac` and `zwei.flac` with the lengths above.
Run `node scripts/build-aura-saga-audio.mjs schwarzstart --songs C:/disposable/aura-saga-art/schwarzstart/loops`
from the repository root. The encoder trims silence, bakes the 3.5-second overlap and checks decoded levels.

## Illustration

The story uses Codex built-in image generation. See `art-spec.json` for the art direction, prompts, reference images
and animation timing. Keep original PNGs in the external `raw/` folder. Use the corresponding dark location as the
reference for each illuminated variant. Run `python -B scripts/build-aura-saga-art.py contact schwarzstart`
and inspect the sheets before building. The initial images used the built-in tool directly. To preserve that credit
when repacking these masters, use the standard builder with its provenance label set for this source.

```python
import importlib.util
import sys

spec = importlib.util.spec_from_file_location("art", "scripts/build-aura-saga-art.py")
art = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = art
spec.loader.exec_module(art)
art.PROVENANCE_TOOL = "Codex built-in image generation"
raise SystemExit(art.main(["build", "schwarzstart"]))
```
