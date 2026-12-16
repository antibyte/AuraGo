# Archived Voxel Territory score sources

These notes describe the former YuE2 score. The current score uses
[`master.py`](../master.py). Legacy renders default to `disposable/_vt_legacy_audio/music/`.

“Die letzte Wache” is the 64-bar D-minor menu theme. `title.json` records the ABC score,
local model and exact `song_create` request for YuE2 Studio over MCP. The 315-second
generation budget allows a complete coda. The performance ends naturally after
9,615,296 stereo frames at 48 kHz. `die-letzte-wache.flac` is the 24-bit take
with library tags and artwork removed losslessly. Keep this master so that builds
work offline without the model or the studio.

`compose.py` verifies the master, smooths only the first and last 40 ms, adds
32,704 silent frames and masters the full 201-second loop at a target of −18 LUFS.
`composition.json` holds the related “Lanterns on the Map” motif and the two
result cues. The sample renderer applies the University of York room response
to these performances. It keeps `lanterns-reference.wav` in the scratch directory.
The three game tracks are Ogg Vorbis files under `ui/3d/voxel-territory/music/`.

## Rebuild

Use Python with NumPy, SciPy and SoundFile, plus FFmpeg with `libvorbis` and `ffprobe` on `PATH`.

```powershell
python -B assets/voxel-territory/music/prepare_sources.py --verify
python -B assets/voxel-territory/music/compose.py
npm run build:voxel-territory
npm run test:voxel-territory
```

To restore missing samples, `prepare_sources.py --download` fetches the selected
recordings from the pinned VSCO 2 Community Edition commit.
It records each URL, sample path, size, license and SHA-256 in `source_manifest.json`. The verification checks the bundled
recordings and the OpenAIR room response before rendering. `ui/3d/voxel-territory/music/manifest.json` records the
render toolchain and hashes of the finished tracks. The current tool versions are recorded there.

See `ui/3d/voxel-territory/music/LICENSE.md` for the final audio attribution and the CC BY 4.0 impulse-response
change notice. Upstream license texts and pinned recorded source files are kept beside this score.
