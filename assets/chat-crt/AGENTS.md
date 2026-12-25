# Retro CRT terminal authoring

## Purpose
Own the build of the control parts and the computed sounds of the Retro CRT chat theme.

## Ownership
- Authoring: `build_parts.py` (Blender: keys, knob, round button, meter, well, disk drive, vent, screw, badge),
  `pack_parts.py` (joins the frames, writes WebP) and `build_sounds.py` (room and tube hum, scene sounds, chip music).
- Runtime payload: `ui/img/crt/*.webp` and the computed files of `ui/img/soundscapes/retro-crt/`; its `LICENSE.txt`
  names which files are computed here and which are ElevenLabs generations.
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
- `python build_sounds.py DIR [names]` needs numpy and scipy, reads nothing from the network and contains no recording.
  `music-2` is an original piece. After any change run the size and hash rule in `documentation/chat-soundscapes.md`.

## Verification
- `go test -count=1 ./ui -run '(?i)(crt|soundscape)'`.

## Child DOX Index
None.
