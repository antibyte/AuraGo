// Verifies the pictures and models of the Orbit desktop theme in ui/img/themes/orbit (built by assets/desktop-theme-orbit).
// No dependencies: reads the WebP headers and the model file directly and checks what the scene relies on.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'ui', 'img', 'themes', 'orbit');
const files = { 'planet.webp': 1500000, 'flow.webp': 120000, 'speck.webp': 140000, 'models.bin': 2200000, 'models.json': 4000 };   // largest size in bytes
assert.deepEqual(readdirSync(dir).sort(), Object.keys(files).sort(), 'the pack holds exactly these files');
const read = Object.fromEntries(Object.keys(files).map(name => [name, readFileSync(path.join(dir, name))]));
for (const [name, limit] of Object.entries(files)) assert.ok(read[name].length > 200 && read[name].length <= limit, `${name}: ${read[name].length} bytes, at most ${limit}`);

function webpSize(bytes) {
  assert.equal(bytes.toString('latin1', 0, 4) + bytes.toString('latin1', 8, 12), 'RIFFWEBP');
  const kind = bytes.toString('latin1', 12, 16);
  if (kind === 'VP8 ') return [bytes.readUInt16LE(26) & 0x3fff, bytes.readUInt16LE(28) & 0x3fff];
  if (kind === 'VP8L') { const b = bytes.readUInt32LE(21); return [(b & 0x3fff) + 1, ((b >>> 14) & 0x3fff) + 1]; }
  return [bytes.readUIntLE(24, 3) + 1, bytes.readUIntLE(27, 3) + 1];
}
const power = n => n > 0 && (n & (n - 1)) === 0;
const planet = webpSize(read['planet.webp']), speck = webpSize(read['speck.webp']);
assert.ok(power(planet[0]) && planet[0] >= 2048 && planet[0] <= 4096, `planet.webp is ${planet} wide: every WebGL2 device takes up to 4096`);
assert.deepEqual(speck, [512, 512], 'speck.webp repeats');
assert.equal(webpSize(read['flow.webp'])[0], 512);

const { stride, parts, points } = JSON.parse(read['models.json']), bin = read['models.bin'];
assert.equal(stride, 16);
assert.deepEqual(Object.keys(parts), ['rotor', 'body', 'ship', 'ice0', 'ice1', 'ice2', 'ice3']);
const budget = { rotor: 9000, body: 38000, ship: 6000 };                 // triangles; the rotor is drawn six times
let end = 0;
for (const [name, part] of Object.entries(parts)) {
  const size = part.wide ? 4 : 2;
  assert.ok(part.scale > 0 && part.indices % 3 === 0 && part.indices / 3 <= (budget[name] || 1500), `${name}: ${part.indices / 3} triangles`);
  assert.ok(part.wide || part.vertices <= 65536, `${name} needs wide indices`);
  assert.ok(part.vertexOffset >= end && part.indexOffset >= part.vertexOffset + part.vertices * stride && part.indexOffset % size === 0, `${name} overlaps`);
  end = part.indexOffset + part.indices * size;
  assert.ok(end <= bin.length, `${name} ends behind the file`);
  for (let i = 0; i < part.indices; i++) { const at = part.indexOffset + i * size, index = size === 4 ? bin.readUInt32LE(at) : bin.readUInt16LE(at); if (index >= part.vertices) assert.fail(`${name}: index ${index} of ${part.vertices} vertices`); }
}
for (const name of ['hangar', 'hangarOut', 'mast', 'wingRed', 'wingGreen', 'keel', ...points.engines.keys()]) {
  const p = typeof name === 'number' ? points.engines[name] : points[name];
  assert.ok(Array.isArray(p) && p.length === 3 && p.every(Number.isFinite), `point ${name}`);
}
console.log(`Orbit assets OK: planet ${planet.join('x')}, ${Object.values(parts).reduce((n, p) => n + p.indices / 3, 0)} triangles, ${Math.round(Object.values(read).reduce((n, b) => n + b.length, 0) / 1024)} KB`);
