// WasBas QB screen (P4c Part 0 sections 8.2-8.5, P4b-25). Classic script loaded after audio.js: the import
// wb_gfx.qb_present of the QB framebuffer and its pixel hash. The prelude module qbscreen.bas keeps the
// framebuffer as palette indexes and calls qb_present(pix, w, h, pal) from __QbFlush; this file only checks the
// frame, hashes it and shows it. DOM-free at load time, so Node loads it through vm. host.qbScreen holds
// {w, h, hash, presents}. With options.qbDevice (the runner, Part G) every present also hands the device an RGBA
// copy: device.present(w, h, rgba) with rgba a Uint8ClampedArray of w*h*4 bytes, and device.present(0, 0, null)
// when the program returns to SCREEN 0.
(function () {
  'use strict';

  const R = (globalThis.WasBasRuntime = globalThis.WasBasRuntime || {});
  R.modules = R.modules || {};

  const SIDE_MAX = 2048;
  const PAL_UNITS = 768;

  function hex4(v) {
    return (v + 0x10000).toString(16).slice(1);
  }

  // frameBytes is the hashed byte stream of section 8.4: w and h as 2 bytes little-endian each, the low byte of
  // every pixel unit row by row, then the low byte of the 768 palette units.
  function frameBytes(pix, w, h, pal) {
    const n = w * h;
    const out = new Uint8Array(4 + n + PAL_UNITS);
    out[0] = w & 0xff;
    out[1] = w >>> 8;
    out[2] = h & 0xff;
    out[3] = h >>> 8;
    for (let i = 0; i < n; i++) out[4 + i] = pix.charCodeAt(i) & 0xff;
    for (let i = 0; i < PAL_UNITS; i++) out[4 + n + i] = pal.charCodeAt(i) & 0xff;
    return out;
  }

  // fnv1a64Hex is FNV-1a 64 (offset basis 0xcbf29ce484222325, prime 0x100000001b3) as 16 lowercase hex digits.
  // The state is four 16-bit limbs h0 (low) to h3, so every product stays exact in a double: times the prime is
  // h * 435 plus h shifted left by 40 bits, which adds h0 * 256 to limb 2 and h1 * 256 to limb 3.
  function fnv1a64Hex(bytes) {
    let h0 = 0x2325;
    let h1 = 0x8422;
    let h2 = 0x9ce4;
    let h3 = 0xcbf2;
    for (let i = 0; i < bytes.length; i++) {
      h0 ^= bytes[i];
      const t0 = h0 * 435;
      const t1 = h1 * 435 + (t0 >>> 16);
      const t2 = h2 * 435 + h0 * 256 + (t1 >>> 16);
      const t3 = h3 * 435 + h1 * 256 + (t2 >>> 16);
      h0 = t0 & 0xffff;
      h1 = t1 & 0xffff;
      h2 = t2 & 0xffff;
      h3 = t3 & 0xffff;
    }
    return hex4(h3) + hex4(h2) + hex4(h1) + hex4(h0);
  }

  // frameRGBA turns the stream of frameBytes into opaque RGBA pixels for a device.
  function frameRGBA(bytes, w, h) {
    const n = w * h;
    const rgba = new Uint8ClampedArray(n * 4);
    const palAt = 4 + n;
    for (let i = 0; i < n; i++) {
      const p = palAt + bytes[4 + i] * 3;
      rgba[i * 4] = bytes[p];
      rgba[i * 4 + 1] = bytes[p + 1];
      rgba[i * 4 + 2] = bytes[p + 2];
      rgba[i * 4 + 3] = 255;
    }
    return rgba;
  }

  function installQbScreen(host, options) {
    const opts = options || {};
    const dev = opts.qbDevice || null;
    const state = { w: 0, h: 0, hash: '', presents: 0 };
    host.qbScreen = state;
    const def = function (name, sig, fn) {
      R.defineImport(host, 'wb_gfx', name, sig, fn);
    };
    // qb_present(pix, w, h, pal): w = 0 hides the QB screen and forgets the hash. Otherwise 1 <= w, h <= 2048,
    // pix holds w*h units and pal 768 units, else the run traps (a qbscreen.bas bug).
    def('qb_present', 'siis', function (pix, w, h, pal) {
      state.presents++;
      if (w === 0) {
        state.w = 0;
        state.h = 0;
        state.hash = '';
        if (dev) dev.present(0, 0, null);
        return;
      }
      if (w < 1 || h < 1 || w > SIDE_MAX || h > SIDE_MAX || pix.length !== w * h || pal.length !== PAL_UNITS) {
        throw new Error('wasbas: qb_present: bad frame ' + w + 'x' + h + ' with ' + pix.length + ' pixels and ' + pal.length + ' palette units');
      }
      const bytes = frameBytes(pix, w, h, pal);
      state.w = w;
      state.h = h;
      state.hash = fnv1a64Hex(bytes);
      if (dev) dev.present(w, h, frameRGBA(bytes, w, h));
    });
  }

  R.modules['qb-screen'] = installQbScreen;
})();
