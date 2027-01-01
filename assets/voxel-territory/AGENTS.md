# Voxel Territory authoring

## Purpose

Maintain offline source material and reproducible preparation for the original game.

## Ownership

- `posters.png` is the original OpenAI ImageGen master for six fictional wartime
  posters, arranged in two rows of three 512 px squares. The themes of factory
  work, discretion and civilian service draw on the US National Archives
  [Powers of Persuasion](https://www.archives.gov/exhibits/powers-of-persuasion) exhibit.
  The illustrations and printed wear were created for this game.
- `newspapers.png` is the OpenAI ImageGen master for four fictional period
  front pages in German and French. Keep the 2 × 2 order of the 768 × 512 px
  sheets when encoding `newspapers.webp` with the same settings as the posters.
- `portraits.png` is the transparent OpenAI ImageGen master for the player's
  face. Keep the 16 crops aligned with `instruments.js`. See [portraits.md](portraits.md)
  for the generation prompt and row order.
- `figures.py` generates the figure kit in Blender. It also supports an editable review scene.
  Keep the scout optic hollow with a 4 cm aperture centred 8 cm above the rifle.
  Match its end rings at −28 cm and −10 cm to the inset glass in `rifle-optics.js`.
- `masters/` contains 457 ElevenLabs MP3 deliveries, including 48 objective
  transmissions, six airstrike warnings and 30 closing calls in `radio/`.
  Keep only the first trigger impulse from `foley/dry-fire.mp3` and preserve
  the stereo cadence of Field Salute in `music/promotion.mp3`.
  Keep the three original `music/valve-*.mp3` performances full length.
  `master.py` mixes each through the cabinet filter to a 30-second mono loop.
  Record three distinct airstrike lines with different male voices per side.
  Mix the field radio noise with keyed Morse and tuning whistles in
  `master.py`. Preserve the 10-second seamless loop and five distinct
  glass takes. Reuse the fifth take's pop on the two quieter glass breaks.
  Keep five distinct readings
  per language for the 30-second warning and each outcome. Keep five fabric
  impacts with individual cuts and a quiet 32 ms air lead. Preserve the
  separate private bullet pass. Use four distinct urgent male voices per language
  for each vehicle and depot order. Preserve the wording of the captions.
  Keep four different male voices per
  language in `warning/`. Use short, frightened shouts, check the German
  stress on the second syllable of “Granate!” and retain the whole release.
  `soundtrack.json`
  records prompts, models, generation and voice IDs, source and encoded hashes,
  channel counts, peaks and exact durations. `master.py` prepares the local Ogg pack.
  Keep ten male lines per language in `masters/medic/`. Retain one effort
  per `rise-*` and one continuous cry per `fall-*` in `masters/pain/`.
  For `hit-1` through `hit-8`, preserve eight distinct male voices. Use each
  catalog entry's `cut_ms` bounds to retain one short pain reflex, with no second breath.
  The mine switch adds a seeded air release after the mechanical click.
  Trim the leading silence on the pressure hit, trunk fracture and both pack throws.
  Trim the `foley/grenade-soft` onset and roll off above 1550 Hz to retain the soil scuff.
  The former `foley/rocket-impact.mp3` and `foley/fall.mp3` are archival.
  The active catalog uses 455 ElevenLabs originals.
  Keep ten male narrations per language in `masters/briefing/`. Preserve
  the cut points in `briefing.js` and `training.js`. Master both the 20.3-second
  mission edit and the full 38.8-second class march from `music/briefing.mp3`.
  Preserve the closing chord and seamless mono projector loop. The runtime applies
  the optical soundtrack effect to the film mix only.
- Keep the seven supplied MP3s external. Pass `--hand-grenade FILE1 FILE2 FILE3 FILE4`
  for the four numbered blasts. Trim just the quiet lead on each and preserve
  its decay. Use `--grenade-impact FILE` for the clink and
  rattle on landing, `--rocket-launch FILE` for the Panzerfaust report
  and `--pixabay-dir DIR` for the smoke hiss. See `foley/README.md` for the
  source names. Pin inputs and outputs in `soundtrack.json` and credit the
  smoke recording. Without originals, `master.py` verifies the shipped encodes in place.
- Keep seven 48 kHz mono material banks and one near-head bank as edited
  OpenAI Sound masters. Use six isolated half-second slots for wood, metal
  and stone and five for each other bank. Keep the tails silent. See
  `foley/README.md` for alignment and playback.
- Preserve the approved mono OpenAI Sound WAVs at 48 kHz for five rocket
  impacts, five mortar impacts, five weapon reloads and the mortar launch.
  Encode the complete edits at Vorbis quality 6. Keep the 220 ms metal slide
  before ignition and the quiet reload cuts aligned with the game.
- Preserve the five mono OpenAI Sound `masters/foley/shot-*.wav` originals at
  48 kHz. Only the MG 42 gets a short treble envelope before Vorbis quality 6
  encoding. Check its attack and hiss at both firing rates.
- Keep the five stereo OpenAI Sound `masters/foley/fall*.wav` originals separate
  from the archived `fall.mp3` and the player landing sound. The mono collapse
  mixes use the third take for weight and CC0 stone contacts from `foley/blasts.json`.
  Keep the per-take edits, WAV and Ogg digests in `soundtrack.json`. Check the
  initial fracture and quiet release after Vorbis encoding.
- `foley/sources.json` and `foley/source/` supply the eight original CC0 effects
  for shots and explosions. `soundtrack.json` maps their runtime names to `cc0_id`.
  `foley/blasts.json` records the CC0 demolition, outdoor crack, thunder and stone layers
  for `blast-heavy` and `blast-dry`. `render_blasts.py` renders the layers
  and `master.py` encodes mono 48 kHz Vorbis. Keep the heavy rolling tail
  distinct from the short dry crack and avoid metallic ringing.
  The full historical pack and the `radio/`, `pain/` and `music/` recipes default
  to `disposable/_vt_legacy_audio/` for archival use.

## Local Contracts

- Author in centimetres, +Y up, −Z forward. Keep one-centimetre faces and gloves,
  two-centimetre clothing and indexed palette slots in sync with `units.js`.
  The six `bare-*` parts share the clothed joint pivots. Use skin slot 6
  and cotton trim, waist stripe and fabric slots 10–12 for the boxers.
- Keep original artwork and the complete instrumental menu performance. Use
  only male voices. Preserve both languages, sixteen shared nonverbal takes,
  four added wound cues per language and two
  distinct orchestral endings. Keep signed URLs and credentials out of the tree.
- Keep approved ElevenLabs takes in `masters/` and original CC0 source files in
  `foley/source/`. A normal build needs no model access.

## Work Guidance

Regenerate with `python assets/voxel-territory/master.py` or append `--check`
for a read-only comparison. The reference render uses Python 3.12, SoundFile 0.14.0,
NumPy 2.5.4, SciPy 1.18.1, pyloudnorm 0.2.0 and FFmpeg 8.1.1 with libvorbis and
libopus. Preserve stereo ambience, speech consonants, the music release and
single-contact boot sounds. Check the decoded fourfold oversampled peak before
publishing. Keep four distinct readings per standard tactical message and language, with the
original filename and suffixes `-2`, `-3` and `-4`. Apply the 435–2680 Hz
handset filter and microphone saturation only to radio. The runtime adds
switch clicks and a stronger burst of static around each line. Keep twenty-five
radio asides per side, seven unfiltered travel remarks and six combat taunts
per language. Master the rail and track loops in mono for positional playback. Keep the two
additional screams and two whimpers in the same level range as other pain takes.
Keep both male `burn-*` cries at two seconds, outside the wound rotation.
Use separate mono mud contacts and a loopable mono flame jet.
Keep ratchet, handsaw and hammer as synchronized mono loops. Trim the
helmet transient to 190 ms with its release intact.
Keep six mono `far-*` takes at a target of −21 LUFS with distance filtering
and longer fades for aircraft. Preserve the eight original 48 kHz mono effects and their encoded hashes.
Check rapid fire, nearby and distant blasts and indoor returns in the game mixer.

Run Blender in background mode with `--factory-startup --python-exit-code 1 --python assets/voxel-territory/figures.py`.
Use `-- --review` only with an existing ignored `disposable/_vt` directory. Run the
mastering check above when changing audio.

Keep the original paper texture and tile order. Encode the runtime poster atlas with
`ffmpeg -i assets/voxel-territory/posters.png -c:v libwebp -quality 91 -compression_level 6 ui/3d/voxel-territory/posters.webp`.

## Verification

Append `-- --check` to the Blender invocation for a byte comparison. Rebuild with
`npm run build:voxel-territory` and verify with `npm run test:voxel-territory`.
Review the five roles and both teams at game scale.

## Child DOX Index

None.
