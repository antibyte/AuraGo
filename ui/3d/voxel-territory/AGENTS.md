# Voxel Territory payloads

## Purpose

Ship the same-origin figure kit, printed artwork, effects, faction and wounded voices and score.

## Ownership

`kit.json` contains the indexed voxel parts. `foley/`, `music/`, `briefing/`, `radio/`, `warning/` and `tunnel/`
contain Vorbis assets and their applicable credits. `pain/` ships 47 male performances
in mono Ogg Opus (40 kbit/s VBR) and their credit. Source records and preparation
live in `assets/voxel-territory/`. For the 24 wounded lines, share the first 16 and keep two
spoken pleas and two breathless reactions per language. Preserve all five
cloth impacts and the body near miss in `foley/`. Shuffle six mono excerpts
each for `strike-wood`, `strike-metal` and `strike-stone`, and five each for
the other four `strike-*` banks and `near-head`.
The additional `foley/blast-heavy` and `foley/blast-dry` clips mix CC0
demolition, outdoor cracks, thunder and stone scatter. Keep metallic ringing out of
these blasts. Source credits are in `foley/CREDITS.md`.

## Local Contracts

- Figure quads encode axis, normal sign, plane, two offsets, width, height and
  palette index in that order. The runtime converts centimetres into metres.
  Include the six `bare-*` replacements for uniform theft. Retain the same
  face and hand geometry across outfits.
- `posters.webp` is the 1536 × 1024 sRGB poster atlas from the authoring area.
  Preserve its 3 × 2 layout for the UVs in `inscriptions.js` and its digest in
  the runtime manifest. The same module paints site-specific enamel plates.
- `newspapers.webp` holds four 768 × 512 px front pages in a 2 × 2 atlas.
  Keep the ordering, manifest digest and offline preview in sync.
- `portraits.webp` is a transparent 4 × 4 head atlas. Preserve the crop coordinates
  in `instruments.js`, manifest digest and offline preview.
- Keep audio filenames aligned with `audio.js` and the radio event identifiers.
  Each faction has three airstrike warnings, 19 four-take calls and three
  five-take calls. Use only the base, `-2` and `-3` for `airstrike`. Use the base
  name and suffixes `-2`, `-3` and `-4`, adding `-5` for `thirty`, `win` and `defeat`. Keep `pain/1.ogg` through `pain/16.ogg`
  available on demand to both teams. Keep three falling cries, ten
  recovery efforts, two burn cries and eight short `hit-*` reflexes in `pain/`, separate from
  the wounded rotation. Keep ten quiet lines per faction in `medic/` and the
  switch and body landing in `foley/`. Ship the necessary credits with the files.
- Ship twenty-five `radio/en-aside-*` and twenty-five `radio/de-aside-*` lines,
  plus seven travel and six combat `tunnel/` lines per language. Credit both sets in `radio/LICENSE.md`.
- Keep ten mono `briefing/` narrations per language (seven maps, two
  alternative rule sets and the optional class film), credited in `radio/LICENSE.md`.
  Ship the short and full stereo march as `music/briefing.ogg` and `music/training.ogg`
  with a looping mono `foley/projector.ogg`.
- Ship 507 audio files, including five mono OpenAI Sound gunshots, five collapse
  mixes (`foley/fall.ogg`, then `fall-2` through `fall-5`), ten ordnance impacts,
  five weapon reloads, a mortar launch, eight contact banks, ten CC0 effects
  and 456 mixes from 455 ElevenLabs recordings
  (including four distinct male grenade shouts per language in `warning/` and
  48 urgent mission reports in `radio/`), with voice credits in `radio/LICENSE.md`,
  six supplied effects for the launcher, four hand grenade blasts and landing,
  and the Pixabay smoke hiss. `foley/dry-fire.ogg` is one
  short click. `music/promotion.ogg` is a three-second stereo rank cue.
  The three `music/valve-*.ogg` radio broadcasts are positional mono loops
  of exactly 30 seconds. Keep them distinct from the stereo score.
  Keep `rocket-launch`, the four
  `hand-grenade` takes (base name and suffixes `-2`, `-3`, `-4`),
  `grenade-impact`, `mortar-impact` and `gas-grenade` mono with separate
  source credits in `foley/CREDITS.md` and distinct from mine and overheating audio. Keep the 201-second `music/theme.ogg`, 15-second
  `music/dawn.ogg` and `music/iron.ogg`, seven outdoor and two indoor beds in
  stereo. Verify the coda and quiet loop boundary. Keep positional effects
  and voices mono, including the six distant `foley/far-*.ogg` one-shots.
  Keep `foley/post-radio.ogg` gapless at 10 seconds and ship all five
  `foley/bulb-1.ogg` through `foley/bulb-5.ogg` one-shots.
  Keep the mono ElevenLabs `grenade-soft` thud separate from the supplied hard landing.
  Keep `rocket-impact` and `mortar-impact` (base and suffixes `-2` through `-5`)
  distinct from either launch and `blast-heavy`. Match all mono reloads to `audio-takes.js`.
  Keep the trunk fracture, pressure hit and two pack throws distinct and mono.
  Keep both mud contacts and the continuous flame jet mono in `foley/`.
  Keep vehicle wheel and track loops positional, and retain separate contact,
  movement, kit, treatment, tool, smoke, map and projectile effects.
  Keep the mono ratchet, handsaw and hammer loops equal in length and the
  helmet cue below a quarter second. Keep the five `shot-*` firearm reports
  separate from the three CC0 fallback shots, crack, splash, `shot-hit`,
  `blast-metal` and `blast-stone` separate from footsteps and other effects.
  `foley/static.ogg` and `foley/switch.ogg` accompany radio only.
- Keep outputs local and lazily loaded. Do not add a per-app size limit.

## Work Guidance

Regenerate outputs from the source area, preserve attribution and update the
vendor manifest with `npm run build:voxel-territory`.

## Verification

Run `npm run test:voxel-territory` and `TestDesktopVoxelTerritoryBrowser` with
browser smoke enabled. Verify the complete resource pack after payload changes.

## Child DOX Index

None.
