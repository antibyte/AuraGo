# 8-bit adventure authoring

## Purpose
Own the build of the pixel world, the figures, the control icons and the sounds of the 8bit chat theme.

## Ownership
- Pictures: `snap_sheets.py` (painted sheet to one real pixel per art pixel), `pixelgrid.py` (grid search, OKLab palette,
  helpers), `sheets/` (the 24 snapped sheets, the only picture source in the repository) and `build_world.py`.
- Sounds: `build_music.py` (chip music, computed) and `build_sounds.py` (trims, levels and writes the pack).
- Runtime payload: `ui/img/8bit/` and `ui/img/soundscapes/8bit/`; `CREDITS.md` and `LICENSE.txt` name the origins.
- Runtime code: `ui/js/chat/8bit-*.js` and the theme styles, owned by `ui/AGENTS.md`.

## Local Contracts
- `python -I build_world.py [output directory] [world | frame]` needs numpy and Pillow, reads only `sheets/` and always
  writes the same bytes. `world` writes the five layers, `sprites.png` and `world.json`; `frame` writes `icons.webp` and
  `faces.webp`. `snap_sheets.py` is only needed for newly painted sheets; the paintings are not part of the repository.
- Everything has the same pixel size. Never scale a sprite or a layer by a fraction, never smooth, rotate or blend it. New
  art must be snapped first.
- All world PNGs are palette pictures that share the palette in `world.json`. The page recolours that palette for every hour,
  so the index ranges are a contract with `8bit-world.js`: general colours, falling water (`fall`), standing water (`lake`)
  and light (`glow`). Do not optimise these PNGs with a tool that reorders the palette.
- `OWN` general colours belong to the slime alone. A figure whose tones nothing else has needs its own share as well;
  otherwise it takes over the colours of its neighbours.
- Only real window panes and lamps carry the light mark. `lit()` gets one box per window; a box around a whole house also
  marks walls and roof tiles, which then turn blue by day.
- `world.json`: `palette`, the three ranges, `layers` (size, waterfalls, lakes), `places` (windmill hub, mill wheel,
  chimneys, lighthouse lamp, in pixels of their layer), `surface` (walking line in `ground.png`) and `sprites`
  (`[x, y, width, height]`). After a change of the village height check that all `places` still sit on their buildings.
- Layers repeat sideways without a seam. The world stays below 300 KB.
- `build_music.py` computes every note from oscillators; the pieces are original and contain no recording. The effects are
  generations of the Codex sound tool, cut and levelled by `build_sounds.py`, which also computes the meadow and the
  crickets. Encode the music with at least quality 4: low rates cut the edges off the square waves. After any change run the size and hash rule in
  `documentation/chat-soundscapes.md`.

## Verification
- `go test -count=1 ./ui -run '(?i)(8bit|eightbit|soundscape)'`.

## Child DOX Index
None.
