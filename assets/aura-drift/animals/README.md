# Rigged animals for Aura Drift

The five animals that cross the road in Aura Drift (cow, sheep, llama, penguin, crab) as rigged,
animated models. They replace the node models of `animals.glb` on the road; the roadside shows keep
the node models. Without the pack the race runs with the old models.

- Pack: `ui/3d/aura-drift/animals-v1/` (`<kind>.glb`, `manifest.json`, `NOTICE.txt`). The models are
  not MIT; see the notice.
- Runtime: `aura-drift-assets.js` loads the pack with the core assets, `aura-drift-animals.js` builds
  the instances (cloned skeleton, own mixer), `aura-drift-actors.js` places and drives them.
- Contract: [`AGENTS.md`](AGENTS.md), pack contract
  [`ui/3d/aura-drift/animals-v1/AGENTS.md`](../../../ui/3d/aura-drift/animals-v1/AGENTS.md).

## Where the models come from

Each animal is one Tripo Studio text-to-3D model (HD v3.5, 8000 face limit, 2K texture, no PBR) and
one Tripo rigging task (`quadruped`, `biped` or `octopod`). Mesh, skeleton and skin weights are used
unchanged. Prompt, task and model IDs and the SHA-256 of the raw download are in
`<id>/generation.json`. The raw downloads stay outside the repository.

## Build

```powershell
$blender = 'C:\Program Files\Blender Foundation\Blender 5.3\blender.exe'
& $blender --background --factory-startup --python-exit-code 1 --python <abs>\assets\aura-drift\animals\build.py -- `
    --raw <dir with <kind>_rig.glb> [--only kind,kind] [--review <dir>] [--stage analyze]
```

`--raw` is the folder with the raw Tripo exports (`cow_rig.glb`, ...). `--only` builds single animals,
`--review` writes review renders (rest pose plus four frames of every clip, side and three-quarter
view) to a scratch folder, `--stage analyze` only prints the leg analysis and clip speeds.

The script per animal:

1. imports the raw rig, turns the front to +X (`yaw`), scales it to its game size (`size`: height in
   metres, or span for the crab) and puts the footprint on the origin;
2. removes leaf bones no vertex is weighted to (the biped rig carries 36 helper bones);
3. authors the clips `idle`, `walk`, `trot` and `flail` on the Tripo skeleton;
4. exports `<kind>.glb` with skin, the clips as glTF animations and a 1024 px WebP texture;
5. rewrites `manifest.json` from the files that exist.

## Roster (`animals.json`)

| Key | Meaning |
| --- | --- |
| `size` | `["height", m]` or `["span", m]` (crab): the game size of the model. |
| `yaw` | Degrees about the vertical axis that turn the raw Tripo front to +X. |
| `gait` | `quadruped`, `biped` or `octopod`: selects the clip functions. |
| `root`, `head`, `tail`, `eyes` | Bones that carry the body, head, tail and eye motion. |
| `legs` | Leg key to bone chain, top joint first, foot last. |
| `flippers`, `claws` | Limb chains that wave (penguin, crab). |
| `level_foot` | Biped: thigh and calf swing, the foot is turned back so the sole stays flat. |
| `walk`, `trot` | `frames` (30 fps), `swing` (leg swing in degrees), `duty` (stance share), `lift` (knee bend in degrees). |

The bone names of Tripo are not reliable (`Head_2` belongs to the cow's front leg), so the chains are
assigned by hand from the vertices each bone dominates. The build prints the leg analysis (pivot, foot,
length, knee) for a check.

## Adding an animal

1. Generate and rig the model in Tripo, export the GLB without animations, download it into the raw
   folder and write `<id>/generation.json` (see the existing ones).
2. Add the animal to `animals.json`: size, yaw, gait and the bone chains. `--stage analyze` helps to
   find them.
3. Build with `--review` and look at the renders; adjust swing, lift and duty until the gait reads.
4. Add the kind to the runtime table in `aura-drift-animals.js`, to the test budgets in
   `scripts/test-aura-drift-animals.mjs` and to `NOTICE.txt`, then rebuild the whole pack.

## Checks

- `node scripts/test-aura-drift-animals.mjs`: pack contract (bytes, SHA-256, triangles, clips, skin)
  and the clip rate helper.
- `$env:AURAGO_RUN_BROWSER_SMOKE='1'; go test ./ui -run '^TestDesktopAuraDriftAnimalsBrowser$' -count=1 -v`:
  the animals in the live race renderer.
