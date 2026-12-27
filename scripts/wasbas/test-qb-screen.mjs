// QB presentation owns the hash snapshot and passes independent RGBA copies to the device.
import assert from 'node:assert/strict';

export function checkQbScreen(newHost) {
  const fnvRef = (bytes) => {
    let h = 0xcbf29ce484222325n;
    for (const b of bytes) h = ((h ^ BigInt(b)) * 0x100000001b3n) & 0xffffffffffffffffn;
    return h.toString(16).padStart(16, '0');
  };
  assert.equal(fnvRef([97]), 'af63dc4c8601ec8c');
  const shown = [];
  const host = newHost({ qbDevice: { present: (w, h, rgba) => shown.push([w, h, rgba ? Array.from(rgba.subarray(0, 8)) : null]) } });
  const pal = Array.from({ length: 768 }, (_, i) => i % 251);
  new Uint16Array(host.memory.buffer, 16, 4).set([1, 15, 0x1ff, 4]);
  new Uint16Array(host.memory.buffer, 64, 768).set(pal);
  assert.equal(host.qbScreen.hash, '');
  host.imports.wb_gfx.qb_present(16, 4, 2, 2, 64, 768);
  assert.equal(host.qbScreen.hash, fnvRef([2, 0, 2, 0, 1, 15, 0xff, 4, ...pal]));
  assert.deepEqual([host.qbScreen.w, host.qbScreen.h, host.qbScreen.presents], [2, 2, 1]);
  assert.deepEqual(shown, [[2, 2, [3, 4, 5, 255, 45, 46, 47, 255]]]);
  assert.throws(() => host.imports.wb_gfx.qb_present(16, 3, 2, 2, 64, 768), /qb_present/);
  host.imports.wb_gfx.qb_present(16, 0, 0, 0, 64, 0);
  assert.deepEqual([host.qbScreen.w, host.qbScreen.hash], [0, '']);
  assert.deepEqual(shown[shown.length - 1], [0, 0, null]);

  // Scratch belongs to Wasm again immediately on return. A late read of the
  // hash must see the presented bytes, even after overwrites and memory growth.
  for (const recordCommands of [false, true]) {
    const saved = [];
    const h = newHost({ recordCommands, qbDevice: { present: (w, height, rgba) => saved.push(rgba) } });
    const draw = h.imports.wb_gfx.qb_present;
    const pixels = Array.from({ length: 256 }, (_, i) => 0x100 + i);
    const palette = pal.map(c => 0x300 | c);
    new Uint16Array(h.memory.buffer, 16, 256).set(pixels);
    new Uint16Array(h.memory.buffer, 1024, 768).set(palette);
    draw(16, 256, 16, 16, 1024, 768);
    new Uint16Array(h.memory.buffer).fill(0);
    h.memory.grow(1);
    const first = fnvRef([16, 0, 16, 0, ...pixels.map(x => x & 255), ...pal]);
    assert.equal(h.qbScreen.hash, first);
    assert.equal(h.qbScreen.hash, first);
    if (recordCommands) assert.equal(h.commands.last[0].args[0].charCodeAt(0), pixels[0]);
    else assert.deepEqual(h.commands.last, []);
    draw(16, 256, 16, 16, 1024, 768);
    assert.equal(h.qbScreen.hash, fnvRef([16, 0, 16, 0, ...Array(1024).fill(0)]));
    assert.deepEqual(Array.from(saved[0]), pixels.flatMap((_, i) => [...pal.slice(i * 3, i * 3 + 3), 255]));
    assert.deepEqual(Array.from(saved[1].slice(0, 4)), [0, 0, 0, 255]);
  }
}
