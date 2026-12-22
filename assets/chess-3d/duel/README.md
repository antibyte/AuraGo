# Chess capture duels

With the "Living figures" set in the Desktop chess app's 3D view, a capture is
a staged duel. The scene lasts about 5 seconds:

1. The camera drives in on the pair.
2. Time slows down.
3. The attacker's weapon hits the victim, and the hit freezes for a moment.
4. Blood comes out, and the victim cries out.
5. The body crumbles to glowing ash.
6. The winner steps onto the square.

A click on the board or Escape skips the scene. Reduced motion never plays
the scene. The piece just changes.

If the duel pack cannot be loaded, the figures fall back to the old walk-up,
slash and fall. The `attack` and `fall` clips of the figures do that. See
[../figures/README.md](../figures/README.md).

The classic piece set has a shorter strike: a hop, a slam, and the victim
shatters into shards. No severed body parts appear in any scene.

Six scenes exist, one per piece. The attacker's piece sets the scene:

| Attacker | Weapon     | Scene                                                        |
| -------- | ---------- | ------------------------------------------------------------ |
| pawn     | spear      | impales the victim, then kicks it off the blade              |
| knight   | longsword  | leaps and cuts twice                                         |
| rook     | war hammer | smashes the victim away                                      |
| bishop   | crozier    | calls fire on the victim                                     |
| queen    | none       | lifts the victim by magic, breaks it and slams it down       |
| king     | greatsword | brings the victim to its knees and executes it               |

## Runtime

The runtime is in `ui/js/desktop/apps/`. Each file's header comment names its
role.

| File                      | Purpose                                                                 |
| ------------------------- | ----------------------------------------------------------------------- |
| `chess-3d-duel.js`        | Conductor. `chess-3d-figures.js` hands over each capture as one sequence step. It runs the duel clock, the slow motion and freezes, the events, and the end of the victim and the winner's step. It also runs the classic set's short strike. |
| `chess-3d-duel-pack.js`   | Loads the pack and reads `clips.bin`. It builds each clip per figure when first needed, with variants per pair of figures. It also attaches the weapon to the right hand. |
| `chess-3d-duel-camera.js` | Takes the player's camera for one shot and gives it back in the same pose. It also sets the camera path, the shake, the dimming of the room with one spot on the pair, and the fading of figures in the way. |
| `chess-3d-duel-fx.js`     | Effects: blood, sparks, dust, shock ring, flash, weapon trail, glow, light beam, fire, magic ribbons and the burning of the victim. `fire()` starts an effect, `update()` advances it, `end()` removes it all. |
| `chess-3d-duel-kit.js`    | Building blocks for the effects: seeded random numbers, particles, shaders and surfaces. Without it, `create()` in `chess-3d-duel-fx.js` returns null. |
| `chess-3d-grip.js`        | Closed hands. It bends the fingers around the shaft and folds the thumb for the length of a duel. The loaded model is not changed. |
| `chess-3d-shatter.js`     | Classic set. It cuts the captured piece into shards and gives them rigid-body motion, with splinters and dust. Cutting runs in slices ahead of the impact. |

## The pack

The pack is `ui/3d/chess/duel-v1/`. It is about 4.15 MB.

| File             | Purpose                                                    |
| ---------------- | ---------------------------------------------------------- |
| `manifest.json`  | Scenes (camera, time, stops, events), clip index, sounds    |
| `clips.bin`      | Joint and weapon keys of all clips, little endian           |
| `weapons.glb`    | The five weapons                                           |
| `sounds/*.ogg`   | Sound effects and voice cries, Ogg Vorbis, mono, 48 kHz     |
| `NOTICE.txt`     | Licence notes, copied from this folder by `pack_build.py`   |

The test budget is 4.5 MiB (4,718,592 bytes). `scripts/test-chess-duel.mjs`
checks it. Run the test from the repository root:

```bash
npm run test:chess-duel
```

## Files in this folder

| File                 | Purpose                                                              |
| -------------------- | -------------------------------------------------------------------- |
| `scenes.py`          | Direction of the six scenes: camera, time, stops, effects, sounds    |
| `redirect.py`        | Puts a changed `scenes.py` into a built pack, clips untouched        |
| `duelrig.py`         | Pose solver. Reads `rest.json` from the work directory               |
| `duel_<piece>.py`    | Movement of one attacker, `build(attacker, victim)`                  |
| `bake.py`            | Saves one solved duel as `.npz`                                      |
| `bake_all.py`        | Solves many duels in one process                                     |
| `rest_dump.py`       | Writes `rest.json` from the rest pose of the figures                 |
| `reduce.py`          | Shared key frames of a clip, within a small error                    |
| `stick.py`           | Quick look at a duel as stick sheets, no Blender needed              |
| `weapons.py`         | Blender script that builds the weapons and their textures            |
| `pack_build.py`      | Writes the pack from the solved pairings, weapons and sounds         |
| `sfx_build.py`       | Raw ElevenLabs takes to trimmed, levelled Ogg files                  |
| `sounds.json`        | Prompts, generation IDs, seconds and the takes in use                |
| `NOTICE.txt`         | Licence notes, copied into the pack                                  |

## Coordinates and events

`scenes.py` gives positions as `[f, u, s]`, in metres from the victim's square:

- `f` runs from the attacker to the victim,
- `u` is up,
- `s` is to the attacker's right.

Times are on the duel clock of the authored movement in `duel_<piece>.py`.

Each scene has these keys:

- `weapon` and `grip`: the weapon and which hand holds it,
- `step_in`: the time at which the attacker walks onto the square. If it is 0
  or missing, the end of the attacker's clip is used,
- `time`: keys of `[duel time, playback speed]`. The speed is linearly
  interpolated between keys. Slow motion is a speed below 1.
- `stops`: freezes, each `{t, dur}`, where `dur` is the freeze in seconds,
- `camera`: keys of `{t, pos, look, fov, scale}`. `scale` is set on every key,
  so camera heights are written for a pawn and grow with the victim.
- `events`: a list of `{t, type, ...}` entries.

Event types:

| Type     | Fields (see `chess-3d-duel-fx.js` for units)                         |
| -------- | -------------------------------------------------------------------- |
| `sound`  | `kind`, `gain`, `armor`, `voice`, `who`, `rate`                       |
| `shake`  | `amp`, `dur`                                                         |
| `dim`    | `to`, `dur`                                                          |
| `blood`  | `bone`, `dir`, `amount`, `speed`, `spread`                           |
| `sparks` | `bone`, `dir`, `amount`                                              |
| `gush`   | `bone`, `dir`, `dur`, `rate`, `speed`                                |
| `grip`   | `who`, `hands`                                                       |
| `pool`   | `bone`, `radius`, `dur`                                              |
| `dust`   | `f`, `s`, `radius`, `amount`                                         |
| `dissolve` | `dur`                                                              |
| `trail`  | `to`                                                                 |
| `flash`, `shock`, `glow`, `beam`, `fire`, `magic` | effect-specific fields |

`sound` events name a sound kind with the `duel-` prefix, for example
`duel-slash`. The optional `armor` field names a second sound kind, the
armoured variant of the hit. A `voice` sound has a female (`-f`) and a male
(`-m`) take, and the pack holds both.

## Sounds

`sounds.json` lists every sound kind with its prompt for the ElevenLabs sound
effects service. Each take has its generation ID, its length and whether it is
used. The raw takes are not in the repository. Only the finished Ogg files are.

Five takes are left out. `SKIP` in `scenes.py` holds them: `choke-f-2`,
`choke-m-2`, `holy-1`, `magic-2` and `boom-2`. `GAIN` in `scenes.py` sets the
playback gain of each kind.

The sounds have no open-source licence. The ElevenLabs terms apply. See
`NOTICE.txt` before the files leave this repository.

## Build

Use a new, empty work directory outside the repository. The solver writes into
the directory it runs in. Run every command below from that directory, unless
it says otherwise. Commands use `<repo>` for the repository root.

Python needs numpy and Pillow. `sfx_build.py` needs `ffmpeg` on the path, with
the libvorbis encoder. Blender is needed for `weapons.py`. The figures were
built with Blender 5.3 LTS.

On Windows PowerShell, set the thread variable with
`$env:OPENBLAS_NUM_THREADS = "1"`. The bash form is shown below.

1. Read the rest pose of the figures. This writes `rest.json` into the work
   directory.

   ```bash
   python <repo>/assets/chess-3d/duel/rest_dump.py
   ```

2. Draft the movements as stick-figure sheets, for a quick look. The arguments
   are the attacker kinds, then an optional victim, which defaults to
   `black-pawn`. The npz files go to `baked/`, and the sheets to the work
   directory. The draft does not feed the pack.

   ```bash
   python <repo>/assets/chess-3d/duel/bake_all.py draft queen,bishop
   ```

3. Solve the final movements at 60 fps. Each piece has 10 pairings, so six
   pieces make 60. This is slow: several minutes per piece. The result goes to
   `final/<attacker>__<victim>.npz`, and the run prints a report for each pair.

   ```bash
   OPENBLAS_NUM_THREADS=1 python <repo>/assets/chess-3d/duel/bake_all.py final pawn,knight,rook,bishop,queen,king
   ```

   A rerun skips a pairing that is newer than its sources. Those sources are
   `duelrig.py`, `bake.py` and `duel_<kind>.py`.

4. Build the weapons. The output directory is `weapons`, which gives
   `weapons/weapons.glb`.

   ```bash
   blender --background --factory-startup --python-exit-code 1 --python <repo>/assets/chess-3d/duel/weapons.py -- weapons
   ```

5. Build the sounds. Pass the raw directory of the ElevenLabs takes, named
   `duel-<kind>-<n>.mp3`, and the output directory `sfx/ogg`. Each output file
   is `<name>.ogg`.

   ```bash
   python <repo>/assets/chess-3d/duel/sfx_build.py <raw dir> sfx/ogg
   ```

   To skip the raw takes, copy the finished files from the repository pack
   instead. They are the takes in use.

   ```bash
   mkdir -p sfx/ogg && cp <repo>/ui/3d/chess/duel-v1/sounds/*.ogg sfx/ogg/
   ```

6. Write the pack. The output directory is the repository pack.

   ```bash
   python <repo>/assets/chess-3d/duel/pack_build.py <repo>/ui/3d/chess/duel-v1
   ```

   `pack_build.py` reads `final/`, `weapons/weapons.glb` and `sfx/ogg/`
   relative to the work directory. It stops with an error when a sound has no
   take. It prints `missing` for each absent pairing. Check the output for
   `missing` lines.

7. Test, from the repository root.

   ```bash
   npm run test:chess-duel
   ```

### Changing the direction only

Use this for camera, slow motion, freezes, effects, sounds and shake. The clips
do not change.

1. Edit `scenes.py`.
2. Put the change into the built pack. The argument is the pack directory.

   ```bash
   python <repo>/assets/chess-3d/duel/redirect.py <repo>/ui/3d/chess/duel-v1
   ```

3. Run `npm run test:chess-duel`.

`redirect.py` updates the keys `weapon`, `grip`, `step_in`, `time`, `stops`,
`camera` and `events` of each duel. It asserts that each sound kind in the
events, other than voice sounds, is already in the pack. A new sound kind needs
its Ogg file first, then `pack_build.py`. `redirect.py` does not check voice
sounds, so a new voice kind also needs `pack_build.py`.

### Changing the movement

Use this for the poses of `duel_<piece>.py`, or for the solver.

1. Edit `duel_<piece>.py`. A change to `duelrig.py` or `bake.py` re-solves
   every piece on the next run.
2. Solve the changed piece again with `bake_all.py final <kinds>`.
3. If the hit moves in time, update the times in `scenes.py` to match.
4. Run `pack_build.py` for all six kinds.
5. Run `npm run test:chess-duel`.

`pack_build.py` writes only the kinds it is given. Always pass all six, or none,
so the pack keeps every duel. Otherwise the pack loses the other scenes.

## Traps

- The clips are solved against the rest pose of `figures-v1`. If a figure's
  rig or height changes, the clips no longer fit. Then rerun `rest_dump.py`
  in the work directory, and solve `bake_all.py final` again for every piece.
  `bake_all.py final` compares time stamps with the scripts only. It does not
  look at `rest.json`. Delete `final/` first, or the stale `.npz` files stay.
- `duelrig.py` reads `rest.json` from the current directory. Run it from the
  work directory that holds `rest.json`.
- `pack_build.py` with fewer than six kinds drops the other scenes from the
  pack.
- A missing `final/*.npz` pairing is skipped without an error. Check for the
  `missing` lines.
- Bake time is long. Expect several minutes per piece.
- The king is never a victim pairing, since kings are never captured.
- The pack budget is 4.5 MiB. Adding clips or sounds can push it over.
- The weapons are separate. After a change to `weapons.py`, run it again and
  then `pack_build.py`.
- `__pycache__/` in this folder is git-ignored.
- Never edit `manifest.json` or `clips.bin` by hand. Change the scripts and
  rebuild.
