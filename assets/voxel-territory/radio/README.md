# Archived Voxel Territory radio calls

These notes refer to the former Piper performances. See [the active catalog](../soundtrack.json)
for the current mix. Legacy renders default to `disposable/_vt_legacy_audio/radio/`.

This folder owns the original call text, offline authoring script, source-model pins, output manifest, and voice attribution. The game loads the pre-rendered mono Ogg Vorbis files from `ui/3d/voxel-territory/radio/` and does not need Piper or network access at runtime.

## Rebuild

Use Python 3.12, FFmpeg with `libvorbis`, and the exact `piper-tts` environment in `requirements.lock.txt`. On Windows, from the repository root:

```powershell
py -3.12 -m venv disposable/_vtradio/venv
disposable/_vtradio/venv/Scripts/python.exe -m pip install -r assets/voxel-territory/radio/requirements.lock.txt
disposable/_vtradio/venv/Scripts/python.exe assets/voxel-territory/radio/build_radio.py --download
```

`--download` fetches only the pinned Piper model, config, and model-card files from the exact Hugging Face commit in `manifest.json`; SHA-256 and file-size checks must pass. Model weights stay under ignored `disposable/_vtradio/models/`. Once fetched, rendering is offline. Use `--overwrite` only when intentionally regenerating existing clips.

Synthesis sets both stochastic noise inputs to zero for repeatable output. FFmpeg applies a 280 Hz high-pass, 3.3 kHz low-pass, a small presence lift, light compression, 40 ms lead silence, 60 ms tail silence, and loudness/true-peak control before encoding 48 kHz mono Ogg Vorbis. No static or extra radio stings mask the words.

The full German and English transcripts, per-clip speaker mapping, source revision, hashes, durations, and audio format are in `manifest.json`. License credit for the CC BY 4.0 Hi-Fi TTS base is in `ATTRIBUTION.md`. QA scope and measured Earshot readings are in `QA.md`.
