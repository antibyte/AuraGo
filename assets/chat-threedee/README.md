# ThreeDee duel robots

Rigged, optimised versions of the two robots of the ThreeDee chat theme. They are derivatives of the existing
artwork `ui/3d/robot.glb` (white) and `ui/3d/redrobot.glb` (red), which stay in the repository as sources: the
System World robot is made from the white one as well.

## Files

| Path | Role |
| --- | --- |
| `build_robot.py` | Decimates the source, splits it into parts, bakes the textures, adds the bones and exports |
| `check_robot.py` | Poses the exported file and renders contact sheets, side by side with the source |
| `../../ui/3d/chat-threedee/v1/robot-white.glb`, `robot-red.glb` | Runtime models |
| `../../ui/3d/chat-threedee/v1/poster.webp`, `poster-medium.webp`, `poster-portrait.webp` | Still pictures, captured from the running scene |

## Run

```powershell
& 'D:/Blender 5.2/blender.exe' -b --factory-startup -P assets/chat-threedee/build_robot.py -- white
& 'D:/Blender 5.2/blender.exe' -b --factory-startup -P assets/chat-threedee/check_robot.py -- white turn compare
```

Use `red` for the other robot. The build starts its geometry step with `py -3.13` (needs numpy, scipy and Pillow).
A folder after the robot name sends the model there instead of into `ui/`; `check_robot.py` reads a model from such a
folder too. A rebuild gives the same geometry and bones but packs the texture islands differently, so the file is
never byte-identical. Look at the sheets before replacing a shipped model. Intermediate files and sheets go to
`<temp>/aurago-chat-threedee`.

## Rig

Front +Z, up +Y, the robot's own left is +X, height 1.0, origin in the middle of the rest-pose bounding box. No
animation clips; the rest pose is the source pose. The runtime (`ui/js/chat/threedee/robot-rig.js`,
`robot-animator.js`, `poses.js`) moves the bones.

### Using the axes

All axes are the bone's **own local** axes. Apply a pose on top of the rest rotation:

```js
const rest = new Map(); gltf.scene.traverse(o => { if (o.isBone) rest.set(o, o.quaternion.clone()); });
bone.quaternion.copy(rest.get(bone)).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'XYZ')));
// or, from rest: bone.rotateX(angle)
```

Local +Y runs along the bone to its child.

### Bones, meaning of each axis, sensible limits (degrees, 0 = rest)

`side` is `l` or `r`. Where a sign differs between the sides it is written `l / r`.

| Bone | local X (+) | local Y (+) | local Z (+) | Limits |
| --- | --- | --- | --- | --- |
| `root` | tip forward | yaw to robot's left | roll: left side up, so it leans to the right | free |
| `torso` | bow forward | twist to robot's left | lean to the right | X -10..20, Y -30..30 (red), Z -10..10 |
| `head` | nod down | turn to robot's left | tilt to the right | X -20..25, Y -45..45, Z -12..12 |
| `antenna1`, `antenna2` (white) | bend forward | - | bend sideways | +-20 each |
| `antenna1` (red) | bend forward | - | bend sideways | +-30 |
| `shoulder_side` (red) | swing forward | - | lift outwards: `+ / -` | X -10..20, Z 0..30 |
| `upper_arm_side` | swing forward and up | roll | lift outwards: `+ / -` | X -35..85, Z -8..80 (`l`), mirrored for `r` |
| `forearm_side` | **elbow flexion (natural)** | forearm roll | - | X -15..95 |
| `hand_side` | curl forward | wrist roll | wave | X -35..45, Y -60..60, Z -20..20 |
| `pelvis` (red) | tip forward | yaw | roll | X -15..15 |
| `thigh_side` (red) | **leg forward / up (hip flexion)** | roll | abduct: `+ / -` | X -25..70, Z -5..15 |
| `shin_side` (red) | **knee flexion (natural, foot goes back)** | - | - | X 0..95 |
| `foot_side` (red) | toes up | - | roll | X -25..30 |

Lift of the red arm looks best shared: 30 % on `shoulder_side`, 70 % on `upper_arm_side` (that is what the sheets use).
Elbows and hands are already slightly bent in the rest pose (it is today's pose).

### Empties (glTF nodes; `getWorldDirection()` = their local +Z)

| Node | Parent | +Z points |
| --- | --- | --- |
| `muzzle_l`, `muzzle_r` | `hand_*` | out of the fist, in the direction of the forearm (positions and directions are mirrored) |
| `jet_c` (white) | `torso` | straight down |
| `jet_l`, `jet_r` (red) | `foot_*` | straight down out of the sole |
| `chest_lamp` | `torso` | forward, on the lamp surface |

Aiming: rotate `upper_arm` / `forearm` until the muzzle's +Z points at the target.

### Meshes and materials

- `body` (skinned, material `robot`): base colour, normal, ORM (G roughness, B metalness; R unused, 1.0), emissive; all 2048 WebP.
- `visor` (skinned to `head`, material `visor`): glossy black, no textures. UV as three.js reads `geometry.attributes.uv`:
  `u` = 0 at the robot's right edge of the glass to 1 at its left edge (left to right for the viewer), `v` = 0 at the
  bottom to 1 at the top. Planar front projection over the glass outline; the outer hidden overlap is clamped to 0..1.
  This is meant for a shader. An ordinary texture assigned as `material.map` needs `texture.flipY = true`.
- Lamps: `material.emissive` arrives as grey 0.45 with the emissive map; pulse `material.emissiveIntensity`
  (1 = as exported, about 2.2 = full lamp colour). One material per robot, so all lamps of a robot pulse together.
- Both materials are double sided.

### Weights

Every vertex is rigid on one bone. Exception: red's black waist segments share `torso` and `pelvis`
(2 influences, up to 50/50 at the seam) so that a twist stays closed. Other joints are cut in the black rubber,
closed with dark caps and filled with a rubber ball at the pivot, so nothing stretches or collapses.
