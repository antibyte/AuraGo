# Black Matrix city authoring

## Purpose
Own the build of the painted city, its light maps, figures and sounds of the Black Matrix chat theme.

## Ownership
- Pictures: `sheets/` (the painted sheets, the only picture source in the repository) and `build_art.py`.
- Sounds: `build_sounds.py` (cuts, tunes, loops, levels and writes the pack).
- Runtime payload: `ui/img/black-matrix/` and `ui/img/soundscapes/black-matrix/`; `CREDITS.md` and `LICENSE.txt` name the origins.
- Runtime code: `ui/js/chat/black-matrix-*.js` and the theme styles, owned by `ui/AGENTS.md`.

## Local Contracts
- The scene stays a flat drawing: ink outlines, plain colours, side view, no meshes.
- `python -I build_art.py` needs numpy, scipy and Pillow, reads only `sheets/` and uses the helpers of `../chat-sandstorm/build_art.py`. It
  writes the pictures, their light maps and `world.json`. `poster.webp` is a capture of the scene itself without the chat, not an
  output of the builder; renew it after a visible change.
- In the sheets every window is lit and the walls show no cast light. The builder finds the windows by their glow, numbers them
  (1 to 255 over all sheets) and measures their colour. After a change of a sheet look at the numbers: laundry, metal and
  posters must not become windows (`hot`, `clean`).
- Strips repeat sideways. The clock on the tower has no hands; the page draws them.
- `python -I build_sounds.py <takes> <songs> <pack>` needs numpy, scipy and ffmpeg and uses the helpers of `../chat-8bit/build_sounds.py`.
  Takes and songs are masters outside the repository.
- Music must reach its own ending. YuE2 cuts a piece hard at the requested duration: ask for 600 s, reject every result marked as
  truncated and shorten a finished piece only inside, at the places named in `SONGS`.
- Scene sounds keep the names the scene emits. After any change run the size and hash rule in `documentation/chat-soundscapes.md`.

## Verification
- `go test -count=1 ./ui -run '(?i)(blackmatrix|soundscape)'`.

## Child DOX Index
None.
