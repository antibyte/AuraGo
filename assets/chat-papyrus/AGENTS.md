# Living papyrus authoring

## Purpose
Own the build of the painted papyrus, its figures and signs and the sounds of the Papyrus chat theme.

## Ownership
- Pictures: `sheets/` (the painted sheets, the only picture source in the repository) and `build_art.py`.
- Sounds: `build_sounds.py` (cuts, tunes, loops, levels and writes the pack).
- Runtime payload: `ui/img/papyrus/` and `ui/img/soundscapes/papyrus/`; `CREDITS.md` and `LICENSE.txt` name the origins.
- Runtime code: `ui/js/chat/papyrus-*.js` and the theme styles, owned by `ui/AGENTS.md`.

## Local Contracts
- The scene stays a flat painting: figures in profile, black outlines, mineral colours, no meshes, no perspective.
- `python -I build_art.py` needs numpy and Pillow, reads only `sheets/` and uses the helpers of `../chat-sandstorm/build_art.py`. It writes
  the pictures and `world.json` (atlas boxes and the size of the sky goddess). `poster.webp` is a capture of the scene itself without the
  chat, not an output of the builder; renew it after a visible change.
- Paint figures in neutral daylight without age marks. The page adds cracks, worn paint, fibres, gold and the light of the hour.
- Hieroglyphs are single ink shapes named after their sound (`sign-*`); `papyrus-script.js` spells with them. Keep the names.
- `python -I build_sounds.py <takes> <songs> <pack>` needs numpy, scipy and ffmpeg and uses the helpers of `../chat-8bit/build_sounds.py`.
  Takes and songs are masters outside the repository.
- Music must reach its own ending. YuE2 cuts a piece hard at the requested duration: ask for 600 s, reject every result marked as
  truncated and shorten a finished piece only inside, at the places named in `SONGS`.
- Scene sounds keep the names the scene emits. The bed `night` carries `hours`, so the crickets sing only after sunset. After any
  change run the size and hash rule in `documentation/chat-soundscapes.md`.

## Verification
- `go test -count=1 ./ui -run '(?i)(papyrus|soundscape)'`.

## Child DOX Index
None.
