# Voxel Territory score sources

`composition.json` is the original score and orchestration for “Lanterns on the Map,” a 24-bar D-minor theme at
76 BPM, plus one-bar victory and defeat variations. `compose.py` performs the notes from recorded samples, applies
the licensed University of York room impulse response, creates the loop crossfade, normalizes, and encodes the
three Ogg Vorbis files in `ui/3d/voxel-territory/music/`.

## Rebuild

Use Python with NumPy, SciPy, and SoundFile, plus FFmpeg with `libvorbis` and `ffprobe` on `PATH`:

```powershell
python -B assets/voxel-territory/music/prepare_sources.py --download
python -B assets/voxel-territory/music/prepare_sources.py --verify
python -B assets/voxel-territory/music/compose.py
```

The source downloader fetches only samples selected by the score from the pinned VSCO 2 Community Edition commit.
It records each URL, sample path, size, license, and SHA-256 in `source_manifest.json`; `--verify` checks the bundled
recordings and the OpenAIR room response before rendering. `ui/3d/voxel-territory/music/manifest.json` records the
render toolchain and hashes of the finished tracks. The current tool versions are recorded there.

See `ui/3d/voxel-territory/music/LICENSE.md` for the final audio attribution and the CC BY 4.0 impulse-response
change notice. Upstream license texts and pinned recorded source files are kept beside this score.
