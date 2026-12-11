// Generates internal/wasbas/host/testdata/g3d_transforms.json for TestG3dTransformsMatchThree (P6 Part 0 §13, Part B
// task B5a). Thirteen wb_g3d sequences, which cover every row of Part 0 §6.1, run through gfx3d.js in model mode on
// the real three of the vendor bundle three-core.iife.js; the Go model replays them through G3d.Call. The scene
// helper gives every entity rotation.reorder('YXZ') with its handle (P6-9, decision D7), and the script checks that
// every entity ends a case in the order YXZ. Each case runs on a fresh host, so its handles count from 1. A step is
// {op, args} with the BASIC arguments in order (the statement id is left out); a step whose import returns a value
// also has want. The output is deterministic. Run after scripts/build-wasbas-vendor.mjs:
//   node scripts/wasbas/g3d-capture.mjs
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { REPO_ROOT, RUNTIME_DIR, VENDOR_DIR, loadRuntime } from './node-host.mjs';

const OUT = path.join(REPO_ROOT, 'internal', 'wasbas', 'host', 'testdata', 'g3d_transforms.json');
const STMT = 0;

// xyz reads the local (global 0) or world (global 1) position of h; pyr reads its angles in degrees.
const xyz = (h, global) => [['entity_x', h, global], ['entity_y', h, global], ['entity_z', h, global]];
const pyr = (h) => [['entity_pitch', h], ['entity_yaw', h], ['entity_roll', h]];

// CASES are [name, steps]; a step is [op, ...BASIC arguments]. The comment above a case names the §6.1 rows it covers.
const CASES = [
  // PositionEntity local; EntityX/Y/Z local and global.
  ['position_local', [['create_pivot'], ['position_entity', 1, 1.5, -2.25, 3.125, 0], ...xyz(1, 0), ['entity_x', 1, 1]]],
  // PositionEntity global below a turned, scaled parent (Object3D.worldToLocal).
  ['position_global', [
    ['create_pivot'],
    ['rotate_entity', 1, 20, 35, -10],
    ['scale_entity', 1, 2, 2, 2],
    ['position_entity', 1, 4, -1, 2.5, 0],
    ['create_pivot'],
    ['entity_parent', 2, 1, 0],
    ['position_entity', 2, 5, 6, 7, 1],
    ...xyz(2, 0),
    ...xyz(2, 1),
  ]],
  // RotateEntity keeps the angles as set (EntityPitch/Yaw/Roll).
  ['rotate', [['create_pivot'], ['rotate_entity', 1, 30, 45, 60], ...pyr(1), ['rotate_entity', 1, -120, 200, 15], ...pyr(1)]],
  // TurnEntity multiplies the quaternion; three re-derives the angles.
  ['turn', [
    ['create_pivot'],
    ['rotate_entity', 1, 10, 20, 30],
    ['turn_entity', 1, 5, -15, 25],
    ...pyr(1),
    ['turn_entity', 1, 25, -40, 15],
    ...pyr(1),
  ]],
  // A pitch near 90 degrees takes the second branch of the YXZ case (Euler.js:225-228).
  ['turn_steep', [['create_pivot'], ['turn_entity', 1, 89.99, 30, 0], ...pyr(1), ['rotate_entity', 1, 90, 30, 0], ...pyr(1)]],
  // MoveEntity moves along the entity's own axes (translateX/Y/Z).
  ['move', [
    ['create_pivot'],
    ['rotate_entity', 1, 0, 90, 0],
    ['move_entity', 1, 1, 2, 3],
    ...xyz(1, 0),
    ['rotate_entity', 1, 30, 60, 90],
    ['move_entity', 1, -1, 0.5, 2],
    ...xyz(1, 0),
  ]],
  // TranslateEntity adds to the position; ScaleEntity scales the space of the children.
  ['translate_scale', [
    ['create_pivot'],
    ['rotate_entity', 1, 45, 45, 45],
    ['scale_entity', 1, 0.5, 3, 1.25],
    ['translate_entity', 1, 1, 2, 3],
    ['translate_entity', 1, -0.25, 0, 0.75],
    ...xyz(1, 0),
    ['create_pivot'],
    ['entity_parent', 2, 1, 0],
    ['position_entity', 2, 1, 1, 1, 0],
    ...xyz(2, 1),
  ]],
  // LookAt with the camera branch: a plain view, straight down (up and z parallel) and at the eye itself.
  ['look_at', [
    ['create_camera', 60],
    ['position_entity', 1, 3, 4, 5, 0],
    ['look_at', 1, 0, 0, 0],
    ...pyr(1),
    ['look_at', 1, 3, -6, 5],
    ...pyr(1),
    ['look_at', 1, 3, 4, 5],
    ...pyr(1),
  ]],
  // PointEntity of a child of a turned parent (its world rotation is divided out); EntityDistance.
  ['point_entity', [
    ['create_pivot'],
    ['rotate_entity', 1, 0, 50, 10],
    ['position_entity', 1, -2, 1, 0, 0],
    ['create_pivot'],
    ['entity_parent', 2, 1, 0],
    ['position_entity', 2, 0, 0, 2, 0],
    ['create_pivot'],
    ['position_entity', 3, 5, 1, -3, 0],
    ['point_entity', 2, 3],
    ...pyr(2),
    ['entity_distance', 2, 3],
  ]],
  // EntityParent with keepWorld (Object3D.attach) into a turned, scaled parent and back to the scene.
  ['parent_keep_world', [
    ['create_pivot'],
    ['position_entity', 1, 1, 2, 3, 0],
    ['rotate_entity', 1, 10, 20, 30],
    ['create_pivot'],
    ['position_entity', 2, -4, 5, 0.5, 0],
    ['rotate_entity', 2, 0, 45, 0],
    ['scale_entity', 2, 2, 2, 2],
    ['entity_parent', 1, 2, 1],
    ...xyz(1, 0),
    ...xyz(1, 1),
    ...pyr(1),
    ['entity_parent', 1, 0, 1],
    ...xyz(1, 0),
    ...pyr(1),
  ]],
  // EntityParent without keepWorld (Object3D.add): a chain of three, then a turn of the middle one.
  ['parent_chain', [
    ['create_pivot'],
    ['create_pivot'],
    ['create_pivot'],
    ['position_entity', 1, 1, 0, 0, 0],
    ['rotate_entity', 1, 0, 30, 0],
    ['position_entity', 2, 0, 2, 0, 0],
    ['rotate_entity', 2, 15, 0, 0],
    ['position_entity', 3, 0, 0, -3, 0],
    ['entity_parent', 2, 1, 0],
    ['entity_parent', 3, 2, 0],
    ...xyz(3, 1),
    ['turn_entity', 2, 0, 90, 0],
    ...xyz(3, 1),
    ['entity_distance', 1, 3],
  ]],
  // CopyEntity of a child is a top-level copy with the local transform; FreeEntity frees the subtree, and the
  // handle counter goes on.
  ['copy_free', [
    ['create_pivot'],
    ['position_entity', 1, 1, 1, 1, 0],
    ['rotate_entity', 1, 15, 25, 35],
    ['scale_entity', 1, 1, 3, 1],
    ['create_pivot'],
    ['entity_parent', 1, 2, 0],
    ['copy_entity', 1],
    ...xyz(3, 1),
    ...pyr(3),
    ['free_entity', 2],
    ['create_pivot'],
  ]],
  // EntityDistance of two top-level entities.
  ['distance', [
    ['create_pivot'],
    ['create_pivot'],
    ['position_entity', 1, 0.1, 0.2, 0.3, 0],
    ['position_entity', 2, -1.7, 2.9, 4.4, 0],
    ['entity_distance', 1, 2],
  ]],
];

// loadG3d runs the scripts that wb_g3d needs in model mode (the vendor three, gfx3d-scene.js and gfx3d.js) in this
// context, as the Node host does.
function loadG3d(R) {
  globalThis.self ??= globalThis;
  for (const item of R.scriptsFor(['wb_g3d'], false)) {
    const filename = path.join(item.dir === 'vendor' ? VENDOR_DIR : RUNTIME_DIR, item.file);
    vm.runInThisContext(readFileSync(filename, 'utf8'), { filename });
    R.loadedScripts.add(item.dir + '/' + item.file);
  }
}

// run calls the steps on a fresh model-mode host and returns them with the values the imports gave.
function run(R, name, steps) {
  const host = R.createHost({ g3dModel: true });
  const g3d = host.imports.wb_g3d;
  const out = steps.map(function (step, i) {
    const [op, ...args] = step;
    if (typeof g3d[op] !== 'function') throw new Error(name + ' step ' + i + ': no import wb_g3d.' + op);
    const value = g3d[op](...args, STMT);
    const rec = { op, args };
    if (value !== undefined) {
      if (!Number.isFinite(value)) throw new Error(name + ' step ' + i + ': ' + op + ' gave ' + value);
      rec.want = value;
    }
    return rec;
  });
  for (const rec of host.g3d.entities.values()) {
    if (rec.obj.rotation.order !== 'YXZ') throw new Error(name + ': entity ' + rec.h + ' has the Euler order ' + rec.obj.rotation.order);
  }
  return out;
}

const R = loadRuntime();
loadG3d(R);
const cases = CASES.map(([name, steps]) => ({ name, steps: run(R, name, steps) }));
const lines = ['{', '  "revision": ' + JSON.stringify(String(globalThis.WasBasThree.REVISION)) + ',', '  "cases": ['];
cases.forEach(function (c, i) {
  lines.push('    {"name": ' + JSON.stringify(c.name) + ', "steps": [');
  c.steps.forEach(function (s, j) {
    lines.push('      ' + JSON.stringify(s) + (j < c.steps.length - 1 ? ',' : ''));
  });
  lines.push('    ]}' + (i < cases.length - 1 ? ',' : ''));
});
lines.push('  ]', '}', '');
mkdirSync(path.dirname(OUT), { recursive: true });
writeFileSync(OUT, lines.join('\n'));
const total = cases.reduce((n, c) => n + c.steps.length, 0);
console.log('wrote ' + path.relative(REPO_ROOT, OUT).split(path.sep).join('/') + ' (' + cases.length + ' cases, ' + total + ' steps)');
