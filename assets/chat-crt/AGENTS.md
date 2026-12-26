# Retro CRT terminal authoring

## Purpose
Own the control parts, synthesized effects and music of the Retro CRT chat theme.

## Ownership
- Authoring: `build_parts.py` (Blender: keys, knob, round button, meter, well, disk drive, vent, screw, badge),
  `pack_parts.py` (joins the frames, writes WebP), `build_sounds.py` (room, tube and scene sounds),
  `scores.py` and `build_music.py` (three arrangements and instruments).
- Runtime payload: `ui/img/crt/*.webp` and `ui/img/soundscapes/retro-crt/`. The pack's `LICENSE.txt`
  identifies the ElevenLabs effects and the four-bar excerpt in `opening.ogg` from the original first track.
- Runtime code: `ui/js/chat/crt-*.js` and the theme styles, owned by `ui/AGENTS.md`.

## Local Contracts
- Blender 5.3: `blender -b --factory-startup -P build_parts.py -- --out DIR [--only key,knob] [--samples N]`, then
  `python pack_parts.py --in DIR --out ui/img/crt`. No textures and no downloads; the only font is the shipped one.
- One CSS pixel is 0.01 Blender units, pictures are written at 2x. Light comes from the upper left, like the light of
  the housing in `crt-tube.js`. Change both together.
- Frames are part of the contract with the CSS: keys and round button 2 (up, pressed) one above the other, knob 9 side
  by side (stops are 0, 4 and 8), drive 2 (open and empty, disk in), screw 2. The needle, all lamps, icons and texts are
  drawn by the page, never baked in.
- The housing itself is no picture: `crt-tube.js` computes it for every window size.
- `poster-<color>.webp` are captures of the running scene, one per phosphor, not Blender output.
- `python build_sounds.py DIR [names]` renders effects with NumPy and SciPy. `python build_music.py DIR [music-1 music-2 music-3]`
  renders stereo WAVs offline with the same dependencies and FFmpeg for the opening of `music-1`.
- Keep the quiet synth and chip timbres. Develop the melody and accompaniment through the piece. Use the opening once
  and give short arpeggios room between phrases. Check for long repeats inside each track as well as across the playlist.
- Apply constant gain per master to reach -18 LUFS integrated, encode with FFmpeg
  `-c:a libvorbis -q:a 5 -fflags +bitexact -flags:a +bitexact`, then check the decoded level, duration,
  size and hash against `documentation/chat-soundscapes.md`.

## Verification
- `go test -count=1 ./ui -run '(?i)(crt|soundscape)'`.

## Child DOX Index
None.
