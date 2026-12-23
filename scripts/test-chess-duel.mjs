// Asset test of the capture duel pack ui/3d/chess/duel-v1/ (built by assets/chess-3d/duel/pack_build.py).
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pack = path.join(root, 'ui/3d/chess/duel-v1');
const BUDGET = 4.5 * 1024 * 1024;
const manifest = JSON.parse(await readFile(path.join(pack, 'manifest.json'), 'utf8'));
const figures = JSON.parse(await readFile(path.join(root, 'ui/3d/chess/figures-v1/manifest.json'), 'utf8')).figures;
const kinds = ['pawn', 'knight', 'rook', 'bishop', 'queen', 'king'];
const victims = ['pawn', 'knight', 'bishop', 'rook', 'queen'];

assert.ok(!manifest.stub, 'the placeholder pack must not ship');
assert.equal(manifest.fps, 60);
assert.deepEqual(Object.keys(manifest.duels).sort(), kinds.slice().sort(), 'one duel per attacking piece');
assert.ok((await readFile(path.join(pack, 'NOTICE.txt'))).length > 0, 'NOTICE.txt must not be empty');

// Clips: key indices (uint16), quaternions (int16 x 4 per joint), hips (float32 x 3), weapon rotation and place.
const clips = await readFile(path.join(pack, manifest.clips_file));
const pad = n => (n + 3) & ~3;
let end = 0;
for (const [name, clip] of Object.entries(manifest.clips)) {
  assert.ok(figures[clip.ref], `${name}: unknown reference figure ${clip.ref}`);
  assert.equal(clip.offset, end, `${name}: clips must lie back to back`);
  assert.ok(clip.keys >= 2 && clip.keys <= clip.frames, `${name}: ${clip.keys} keys of ${clip.frames} frames`);
  const keys = Array.from({ length: clip.keys }, (_, i) => clips.readUInt16LE(clip.offset + i * 2));
  assert.ok(keys[0] === 0 && keys.at(-1) === clip.frames - 1 && keys.every((k, i) => !i || k > keys[i - 1]), `${name}: key frames must rise from 0 to the last frame`);
  const rotations = clip.offset + pad(clip.keys * 2);
  const hips = rotations + pad(clip.keys * manifest.joints.length * 8);
  for (let at = rotations; at < hips; at += 8) {
    const q = [0, 2, 4, 6].map(o => clips.readInt16LE(at + o) / 32767);
    assert.ok(Math.abs(Math.hypot(...q) - 1) < 0.001, `${name}: rotation at byte ${at} is not normalised`);
  }
  for (let at = hips; at < hips + clip.keys * 12; at += 4) assert.ok(Math.abs(clips.readFloatLE(at)) < 5, `${name}: wild hip position`);
  end = hips + clip.keys * 12 + (clip.weapon ? pad(clip.keys * 8) + clip.keys * 12 : 0);
}
assert.equal(end, clips.length, 'clips.bin must end with the last clip');

// Every capture has its own pair of clips, in both colours.
const glb = await readFile(path.join(pack, manifest.weapons_file));
const weapons = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString('utf8'));
const nodes = new Set(weapons.nodes.map(node => node.name));
const sound = name => assert.ok(manifest.sounds[name]?.length && manifest.sound_gain[name] > 0, `no sound for ${name}`);
let pairs = 0;
for (const kind of kinds) {
  const duel = manifest.duels[kind];
  if (duel.weapon) assert.ok(nodes.has(duel.weapon) && nodes.has(`${duel.weapon}_tip`), `${kind}: weapon ${duel.weapon} is missing`);
  for (const side of ['white', 'black']) {
    for (const piece of victims) {
      const victim = `${side === 'white' ? 'black' : 'white'}-${piece}`;
      const variant = duel.variants.find(v => v.attackers.includes(`${side}-${kind}`) && v.victims.includes(victim));
      assert.ok(variant, `${side}-${kind} x ${victim}: no variant`);
      assert.equal(manifest.clips[variant.attacker].ref, `${side}-${kind}`);
      assert.equal(manifest.clips[variant.victim].ref, victim);
      pairs += 1;
    }
  }
  for (const list of [duel.time.map(k => k[0]), duel.camera.map(k => k.t), duel.events.map(e => e.t)]) {
    assert.ok(list.every((t, i) => !i || t >= list[i - 1]), `${kind}: times must rise`);
  }
  for (const event of duel.events.filter(e => e.type === 'sound')) {
    for (const name of [event.kind, event.armor].filter(Boolean)) {
      if (event.voice) { sound(`${name}-m`); sound(`${name}-f`); } else sound(name);
    }
  }
  assert.equal(duel.events.filter(e => e.type === 'dissolve').length, 1, `${kind}: the victim leaves the board exactly once`);
}

const listed = Object.values(manifest.sounds).flat().sort();
assert.deepEqual((await readdir(path.join(pack, 'sounds'))).map(f => `sounds/${f}`).sort(), listed, 'sounds/ and the manifest must match');
let bytes = clips.length + glb.length + (await readFile(path.join(pack, 'manifest.json'))).length;
for (const file of listed) {
  const data = await readFile(path.join(pack, file));
  assert.equal(data.toString('ascii', 0, 4), 'OggS', `${file} must be Ogg`);
  bytes += data.length;
}
assert.ok(bytes <= BUDGET, `pack ${bytes} bytes exceeds ${BUDGET}`);
console.log(`chess duel pack ok: ${pairs} pairs, ${Object.keys(manifest.clips).length} clips, ${listed.length} sounds, ${bytes} bytes`);
