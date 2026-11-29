# Living chess figures

The Desktop chess app can show a second 3D piece set, "Living figures", next to
the classic kit. Each square holds a rigged human figure instead of a static
piece. There are twelve figures, six per army:

- pawn: a young foot soldier
- rook: a castle warden in plate armour with a crenellated battlement crown
- knight: an armoured knight on foot with a horse-head helmet crest
- bishop and queen: robed figures, redrawn without capes or lace hems
- king: the king piece

The figures walk across the board, strike and fall. The runtime is
`ui/js/desktop/apps/chess-3d-figures.js`. The player chooses the set with the
localStorage key `aurago.desktop.chess.pieceSet`, whose values are `classic`
and `figures`. The built pack is `ui/3d/chess/figures-v1/`.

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

   Bishops and queens have no attack clip. No gesture in the catalog suited
   robed figures.

5. assemble.py (Blender). Builds `<figure>/source.blend` from the raw VARCO
   rig GLB and one GLB per animation. Each clip becomes an NLA track and the
   textures are packed into the file.

6. build.py (Blender). For every figure it:
   - decimates the body to 6,000 triangles and keeps skin weights,
   - limits the weights to 4 per vertex and normalises them,
   - shrinks the base colour texture to 1024 px and the normal map to 512 px,
     and exports both as WebP at quality 75,
   - sets roughness to 0.78,
   - scales the T-pose so the figure has its target height,
   - stands the feet on the origin, with the figure looking along glTF +Z,
   - measures `walk_speed` from the planted foot during the walk clip,
   - exports every NLA track as a glTF animation,
   - rewrites `ui/3d/chess/figures-v1/manifest.json`.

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
stops with an error if it does not. At the time of writing the pack is about
10 MB, or 0.75 to 0.92 MB per figure.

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
