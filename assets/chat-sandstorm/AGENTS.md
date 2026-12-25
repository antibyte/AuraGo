# Sandstorm voyage authoring

## Purpose
Own the build of the painted desert, the sand ship, its figures and the sounds of the Sandstorm chat theme.

## Ownership
- Pictures: `sheets/` (the painted sheets, the only picture source in the repository) and `build_art.py`.
- Sounds: `build_sounds.py` (cuts, levels, computes the wind and writes the pack).
- Runtime payload: `ui/img/sandstorm/` and `ui/img/soundscapes/sandstorm/`; `CREDITS.md` and `LICENSE.txt` name the origins.
- Runtime code: `ui/js/chat/sandstorm-*.js` and the theme styles, owned by `ui/AGENTS.md`.

## Local Contracts
- The scene stays flat: painted layers and sprites, no meshes and no camera.
- `python -I build_art.py` needs numpy and Pillow and reads only `sheets/`. It writes the pictures and `world.json` (atlas boxes, ship size, crest
  lines and places of the dunes). `poster.webp` is a capture of the scene itself, not an output of the builder; renew it after a visible change.
- The dune layers and the sky repeat sideways without a seam. A seam painted by a picture tool is removed by rolling the strip by half
  and repainting the middle, not by a crossfade.
- The pictures are painted in neutral daylight. The page colours them for every hour, so do not paint evening light into a sheet.
- `python build_sounds.py <takes> <songs> <pack>` needs numpy, scipy and ffmpeg and uses the helpers of `../chat-8bit/build_sounds.py`. Takes and
  songs are masters outside the repository.
- Music must reach its own ending. YuE2 cuts a piece hard at the requested duration: ask for far more time than the piece needs, reject
  every result marked as truncated and shorten a finished piece only inside, at the places named in `SONGS`.
- Scene sounds keep the names the scene emits. After any change run the size and hash rule in `documentation/chat-soundscapes.md`.

## Verification
- `go test -count=1 ./ui -run '(?i)(sandstorm|soundscape)'`.

## Child DOX Index
None.
