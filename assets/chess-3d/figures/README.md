# Living chess figures

The Desktop chess app can show a second 3D piece set, "Living figures", next to
the classic kit. Each square holds a rigged human figure instead of a static
piece. There are twelve figures, six per army:

- pawn: a young foot soldier
- rook: a castle warden in plate armour with a crenellated battlement crown
- knight: an armoured knight on foot with a horse-head helmet crest
- bishop and queen: robed figures, redrawn without capes or lace hems
- king: the king piece

The figures walk across the board and strike. A capture is a duel, a staged
scene of about 5 seconds, described in [../duel/README.md](../duel/README.md).
The `attack` and `fall` clips in the table below are the fallback, used when
the duel pack cannot be loaded. The runtime is
`ui/js/desktop/apps/chess-3d-figures.js`. The player chooses the set with the
localStorage key `aurago.desktop.chess.pieceSet`, whose values are `classic`
and `figures`. The built pack is `ui/3d/chess/figures-v1/`.

**Victory celebration.** When a side wins in the living-figures 3D view
(checkmate, resignation or time), every figure of that side plays `cheer` then
`cheer_loop` (staggered start, slight speed variation, about 9 s). The cheer
sound plays, and the result dialog appears about 3 s later. Draws do not
celebrate. Reduced motion skips it.

These figures are not MIT licensed. See `ui/3d/chess/figures-v1/NOTICE.txt`.

## Pipeline

1. Reference paintings. Codex CLI built-in image generation draws one lineup
   painting per army, then one single-figure A-pose reference per figure,
   drawn from the lineup. The queens and bishops were redrawn without capes
   and lace hems, because VARCO turned open capes and lace into frayed
   geometry. Each reference is alpha-trimmed and centred on a transparent
   1024 px square with a 5 % margin.

2. Generate3D. VARCO image-to-3D with 50,000 polygons, tri topology, a 2048 px
   texture, `tPose=1`, `useAlpha=1`, `PRIVATE` visibility and 200 points.

3. Auto-rig. VARCO humanoid rig with 23 joints and 0 points.

4. Animate. VARCO Animate in place (`inPlace=1`), 0 points. The runtime clips
   map to these VARCO catalog keys:

   | Runtime clip | VARCO key                          | Used by                  |
   | ------------ | ---------------------------------- | ------------------------ |
   | idle         | `standing_idle_1_looping`          | all figures              |
   | walk         | `walk_looping`                     | all except queens        |
   | walk         | `feminine_walk_looping`            | queens                   |
   | fall         | `hit_fall`                         | all figures              |
   | attack       | `sword_slash`, frames 1-40         | pawn, rook, knight, king |
   | cheer        | `cheer`                            | all figures              |
   | cheer_loop   | `cheer`, frames 44-103             | all figures              |

   Bishops and queens have no attack clip. No gesture in the catalog suited
   robed figures.

   `cheer` is VARCO's victory celebration (arms raised and waving, small hops),
   played once when the figure's side wins. `cheer_loop` is its seamless
   arms-up section, found by the smallest pose distance between two arms-up
   frames (frames 44 and 103 at 24 fps, 0.027 summed quaternion distance). It
   loops after `cheer` until the celebration ends. Animate cost 0 points. One
   probe compared `cheer`, `arm_wave_dance`, `wave_hand_looping` and
   `jump_in_place` on the white pawn first. `cheer` was the only one with both
   arms raised and waving.

5. assemble.py (Blender). Builds `<figure>/source.blend` from the raw VARCO
   rig GLB and one GLB per animation. Each clip becomes an NLA track and the
   textures are packed into the file.

6. build.py (Blender). For every figure it:
   - decimates the body to 6,000 triangles, or 12,000 for the two kings, whose
     capes and hair fray in the duel close-ups, and keeps skin weights,
   - limits the weights to 4 per vertex and normalises them,
   - shrinks the base colour texture to 1024 px and the normal map to 512 px,
     and exports both as WebP at quality 75,
   - sets roughness to 0.78,
   - scales the T-pose so the figure has its target height,
   - stands the feet on the origin, with the figure looking along glTF +Z,
   - measures `walk_speed` from the planted foot during the walk clip,
   - exports every NLA track as a glTF animation,
   - derives the sound events from the clips (see Sounds),
   - rewrites `ui/3d/chess/figures-v1/manifest.json`, including the sound
     fields.

Target heights, in metres, on a 0.055 m board square:

| Piece  | Height  |
| ------ | ------- |
| pawn   | 0.068   |
| rook   | 0.080   |
| knight | 0.082   |
| bishop | 0.084   |
| queen  | 0.080   |
| king   | 0.090   |

## Files

| File                            | Purpose                                 |
| ------------------------------- | --------------------------------------- |
| `figures.txt`                   | Figure name, raw prefix and clip list   |
| `assemble.py`                   | Raw downloads to `source.blend`         |
| `build.py`                      | `source.blend` to GLBs and manifest     |
| `<figure>/reference.png`        | Reference painting for the generation   |
| `<figure>/reference-prompt.txt` | Exact Codex prompt for the reference    |
| `<figure>/generation.json`      | VARCO IDs, options and hashes           |
| `<figure>/source.blend`         | Local only, git-ignored                 |

`figures.txt` gives each figure its raw prefix. The knight and the bishop and
queen downloads use different names (for example `white-knight-foot` and
`white-queen2`), so always take the prefix from that file.

Raw VARCO downloads are not committed. Each is about 12 MB. Their SHA-256 hashes
are recorded in `generation.json`.

The per-figure `source.blend` files are not committed either. They are about
159 MB in total and stay local, git-ignored through
`assets/chess-3d/figures/*/source.blend`. Committed per figure are only
`reference.png`, `reference-prompt.txt` and `generation.json`. `build.py` needs
the local `source.blend` files, so a fresh checkout must rebuild them first.

## Regenerating

Use Blender 5.3 LTS. The raw downloads go in one directory, named
`<prefix>-rig.glb` and `<prefix>-anim-<key>.glb`.

To rebuild from scratch:

1. Re-download the raw VARCO rig GLB and the animation GLBs by the node IDs in
   the figure's `generation.json`, as described in
   `documentation/handoff-varco-3d.md` section 6. This spends no points and
   does not regenerate anything.
2. Run `assemble.py` to recreate `<figure>/source.blend`.
3. Run `build.py` to recreate the shipped GLBs and the manifest.

Never regenerate in VARCO just to recover a download.

Recreate one figure's `source.blend` from its raw downloads. Take the arguments
from `figures.txt`:

```bash
blender --background --factory-startup --python-exit-code 1 \
  --python assets/chess-3d/figures/assemble.py -- \
  --raw <dir> --figure white-knight --source white-knight-foot \
  --clip walk=walk_looping --clip idle=standing_idle_1_looping \
  --clip fall=hit_fall --clip attack=sword_slash@1-40
```

Build the shipped pack. Pass `--figure` to build a subset, and `--review <dir>`
to write orthographic PNG checks of idle, walk, fall and attack:

```bash
blender --background --factory-startup --python-exit-code 1 \
  --python assets/chess-3d/figures/build.py -- [--figure white-rook ...] \
  [--review <dir>]
```

Then run the checks:

```bash
node scripts/test-chess-figures.mjs
go test ./ui/ -run TestDesktopChess
```

The pack must stay under its 12 MiB budget (12,582,912 bytes). `build.py`
stops with an error if it does not. At the time of writing the pack is
11,543,129 of 12,582,912 bytes (was 10,340,068), or about 0.85 to 1.0 MB per
figure.

## Sounds

The figures make sounds: footsteps, sword swings, hits, falls and victory
cheers. The runtime files are in `ui/3d/chess/figures-v1/sounds/`: 25 Ogg
Vorbis files, mono, 48 kHz, about 413 KB in total. Each file is named `<kind>-<n>.ogg`.

| Kind       | Files | Figure steps or body                                   |
| ---------- | ----- | ------------------------------------------------------ |
| step-armor | 3     | steps of figures with `step` armor                     |
| step-boots | 3     | steps of figures with `step` boots                     |
| step-soft  | 4     | steps of figures with `step` soft                      |
| swing      | 3     | sword swing, played before the attack hit              |
| hit-armor  | 2     | hit on a victim with `body` armor                      |
| hit-cloth  | 3     | hit on a victim with `body` cloth                      |
| fall-armor | 2     | fall of a victim with `body` armor                     |
| fall-cloth | 2     | fall of a victim with `body` cloth                     |
| cheer      | 3     | victory cheer of one army, played once, centred, about 0.5 s into the celebration |

Mapping of figures to kinds:

| Figure | step  | body  |
| ------ | ----- | ----- |
| pawn   | boots | cloth |
| rook   | armor | armor |
| knight | armor | armor |
| bishop | soft  | cloth |
| queen  | soft  | cloth |
| king   | boots | cloth |

### Sources

- step-armor: Kenney "footstep_wood_000" (CC0), taken from
  `internal/gamemaker/asset_packs/aurago-sounds/sounds/step-wood.wav`, which
  records its provenance. Pitched down, plus a synthesized low thump and a
  synthesized plate-armour and mail rattle. The recipe is the same as the
  armoured steps in Runenpfad.
- step-boots: Kenney "footstep_wood_000" or "footstep_concrete_000" (CC0),
  re-pitched and EQed, plus a synthesized low thump.
- step-soft: earshot bank "swipe/cloth" (code-synthesized), plus the CC0 Kenney
  wooden footstep, low-passed.
- swing: earshot bank "swish/blade" (code-synthesized).
- hit-armor and fall-armor: fully synthesized with earshot.forge.dsp modal
  synthesis.
- hit-cloth: Kenney "impactPunch_heavy_000" (CC0), re-pitched, plus the earshot
  bank "swipe/cloth".
- fall-cloth: Kenney "impactPunch_heavy_000" (CC0), pitched down three times,
  plus synthesized floor thumps and the earshot bank "swipe/velvet".
- cheer: real CC0 recordings, not synthesized. A bed of BigSoundBank "Shouts
  and Applauses of Teens #1" and "#2" (teens shouting "yeah" while clapping),
  with a -6 dB high shelf at 4 kHz to tame the claps, since the figures wave
  rather than clap. Single CC0 shouts are mixed on top from OpenGameArt
  "Female Warrior Cheer" (SkyRae) and "Voice Clip Pack - Male Adventurer RPG"
  (wolfwoot / Brandon Song; "yes0", also re-pitched x0.84 and x1.09). Single
  shouts were not used on their own because earshot heard them as ambiguous (a
  lone shout read as a fear scream or a groan). The kind's playback gain is
  0.578 (target -19 LUFS).

Synthesized parts were preferred. CC0 recordings were used only where the
synthesized version measured clearly less real. The licence record is
`ui/3d/chess/figures-v1/NOTICE.txt` and the source take of every file is in
`sounds.json`.

### Authoring

The scripts are in `assets/chess-3d/figures/sounds/`:

- `synth.py` renders every take with `earshot.forge.dsp` and the earshot bank.
  Run it with the Python of the local earshot install.
- `evaluate.py` scores the takes with earshot: match against alternatives,
  realness and AudioSet tags.
- `package.py` chooses the takes, encodes the Ogg files with ffmpeg
  libvorbis at quality 4, and writes `gains.json` and `sounds.json`.
- `gains.json` holds the gain per kind, from integrated loudness targets.
- `sounds.json` holds each file's source take, byte size and loudness.
- `cheer_cut.py` trims the downloaded cheer recordings.
- `cheer_mix.py` mixes the three cheer takes. A limiter at -1.9 dBFS, no
  makeup gain.
- The cheer downloads are pinned in `sounds/sounds.json` by URL, bytes and
  SHA-256. `package.py` encodes the cheer takes with the other kinds.

Rebuild order: `synth.py`, then `evaluate.py`, then `package.py`, then
`build.py`. The cheer takes come from `cheer_cut.py` and `cheer_mix.py`, which
run before `package.py`.

### Events

`build.py` derives the event times in Blender from the clips. Nothing is set
by hand.

- `steps`: foot landings in the walk clip. A landing is a local minimum of the
  foot's forward position, found after a swing of at least a third of that
  foot's range. Heights are not used, because the in-place walk slides the
  planted foot back and the figure bobs.
- `attack_hit`: the fastest frame of either hand in the attack clip.
- `fall_impact`: the first frame in the fall clip where the hips are within
  12 % of their lowest height.

Current values: steps about every 0.58 s (queens about 0.63 s), `attack_hit`
1.042 s and `fall_impact` 0.933 s.

`build.py` writes the `sounds` list from the files present and `sound_gain`
from `gains.json` into the manifest. The pack total includes the sounds:
11,543,129 of 12,582,912 bytes (was 10,340,068).

### Measurements

Measured with earshot for the chosen takes. `z` is the match score (3 or more
is strong). `p_real` is the realness probability. Pairs are per file in the
kind's order.

- Synthesized boot steps measured `p_real` 0.06 to 0.56. The Kenney steps
  measured 0.74 to 0.76, so the Kenney steps were used. Synthesized punches
  measured 0.02 to 0.03 against 0.95 for the Kenney punch.
- swing: `z` 3.6 to 3.75, `p_real` 0.87 to 0.92.
- hit-armor: `z` 3.4 and 2.81, `p_real` 0.93 and 0.95.
- fall-armor: `z` 3.59 and 3.38, `p_real` 0.78 and 0.91.
- fall-cloth: `z` 3.06 and 2.44, `p_real` 0.90 and 0.87.
- step-soft: `p_real` 0.92 to 0.97.
- step-boots: `p_real` 0.69 to 0.87.
- step-armor: `p_real` up to 0.84.
- cheer: `z` 4.38, 4.81 and 4.66 for "a group of people cheering and shouting
  with joy". Forced choice against "applause only" 0.80, 0.63 and 0.73.
  `p_real` 0.98, 0.96 and 0.97.

No human listening test has been done yet. These numbers are model
measurements only.

## Traps

- Frayed capes and lace. VARCO turns open capes and lace hems into frayed
  geometry. Draw the references without them, as the queen and bishop
  references were.
- Shifted animation rests. Each animation download rests on the ground plane,
  shifted by its clip's start offset. The bone orientations match, so the
  local keys transfer unchanged. `assemble.py` checks this and fails if the
  rests differ. Do not move the keys by hand to make them line up.
- Unsuitable VARCO animations. `push` is a 5 s looping shove. `two_hand_attack`
  is a 32 s combo. Neither fits a single-clip attack.
- `magic_left_hand_attack` makes robed figures lunge. No figure uses it.
- Raw downloads are about 12 MB each and stay out of git. Request them again by
  node ID when they are needed.
- Codex's command filter once blocked a download. Do not run the generation
  again to get around the block. That spends points and creates new IDs. Request
  the file again by node ID instead.
- `source.blend` is local only. A new checkout has none, so run the re-download
  and `assemble.py` steps before `build.py`.
- Queen walks are longer than the others (5.4 s against 4.533 s), so queens
  use `feminine_walk_looping`.
- Never hand-edit a GLB. Change `source.blend` or `build.py` and run the build.
