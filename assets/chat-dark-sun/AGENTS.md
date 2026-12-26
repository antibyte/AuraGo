# Dark Sun observatory authoring

## Purpose
Own the build of the coast, the bronze, the sky maps and the sounds of the Dark Sun chat theme.

## Ownership
- Coast: `coast_shapes.py` (basalt, stairs, terrace, bowls, needles, volcano), `coast_look.py` (stone and light), `build_coast.py`
  (Blender scene, one picture per light) and `pack_coast.py` (crops, scales and packs them).
- Maps: `maps.py` (corona, clouds, lava crust, engraved bronze). `source/`: the titan, the emblems and the glyphs.
- Sounds: `build_sounds.py` (cuts, tunes, loops, levels and writes the pack).
- Runtime payload: `ui/img/dark-sun/` and `ui/img/soundscapes/dark-sun/`; `CREDITS.md` and `LICENSE.txt` name the origins.
- Runtime code: `ui/js/chat/dark-sun-*.js` and the theme styles, owned by `ui/AGENTS.md`.

## Local Contracts
- `blender -b --factory-startup -P build_coast.py -- --work DIR --statue source/titan.glb` renders the 4K channels (Cycles, minutes to an
  hour, outside the repository); `--look` gives a quick picture. Then `python -I pack_coast.py --work DIR --out ui/img/dark-sun`.
- `source/titan.glb` is a compact Draco copy of the figure; the shipped lights were rendered from the finer master.
- Every light source stays a channel of its own, in neutral grey. The page colours and adds them. `coast.json` is the book of both:
  camera, places of sphere, bowls and falls, plates and offsets. The scene takes positions only from there.
- The camera of the picture and of the page are the same one (`eye`, `half`, `horizon`). Moving it means rendering again.
- `python -I maps.py corona|clouds|crust|bronze --out ui/img/dark-sun` needs numpy, scipy and Pillow. The corona takes minutes. In
  `corona.webp` the first row is the edge of the sun.
- Posters are captures of the scene without the chat at 14:00 and 23:00 (2560x1440 and 1080x1920); renew them after a visible change.
- `python -I build_sounds.py <takes> <songs> <pack>` needs numpy, scipy and ffmpeg and uses the helpers of `../chat-8bit/build_sounds.py`.
  Takes and songs are masters outside the repository.
- Music must reach its own ending. YuE2 cuts a piece hard at the requested duration: ask for 600 s and reject truncated results.
  A looping pattern (hammered dulcimer, clockwork) never ended by itself in three takes; a solo melody with an intro, a verse, a
  chorus and an outro, asked for as a short piece with one long last note, ended every time.
- Scene sounds keep the names the scene emits. After any change run the size and hash rule in `documentation/chat-soundscapes.md`.

## Verification
- `go test -count=1 ./ui -run '(?i)(darksun|soundscape)'`.

## Child DOX Index
None.
