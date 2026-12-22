/* AuraGo chess - stage assets for the 3D board.
 *
 * Pure builders for the textures, the table and the studio environment that
 * chess-3d.js composes: square and frame grain, the piece-coordinate sprites,
 * the table of solid wood the board stands on, the contact shadow under the
 * board, the room behind it and the image-based lighting of the pieces.
 * The board skins, piece materials and the FEN helpers (square names, position
 * map, king square) live here too: they are pure data and parsing.
 * Nothing here touches the scene; every function returns a disposable resource.
 */
(function () {
  'use strict';

  function canvas2d(width, height) {
    if (typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    return ctx ? { canvas, ctx } : null;
  }

  function srgbTexture(THREE, canvas) {
    const tex = new THREE.CanvasTexture(canvas);
    if ('colorSpace' in tex && THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  /* xorshift32: the same seed gives the same sequence, so the grain of a board
     looks the same on every start. */
  function makeRandom(seed) {
    let state = seed >>> 0;
    return () => {
      state ^= state << 13; state >>>= 0;
      state ^= state >> 17; state >>>= 0;
      state ^= state << 5; state >>>= 0;
      return (state >>> 0) / 4294967296;
    };
  }

  function createGrainTexture(THREE, contrast, streaks) {
    const surface = canvas2d(128, 128);
    if (!surface) return null;
    const ctx = surface.ctx;
    ctx.fillStyle = '#f4f4f4';
    ctx.fillRect(0, 0, 128, 128);
    const rnd = makeRandom(0x9e3779b9);
    for (let y = 0; y < 128; y++) {
      const wave = Math.sin((y / 128) * Math.PI * (streaks || 6)) * 0.5 + 0.5;
      const shade = Math.round(244 - wave * contrast - rnd() * (contrast * 0.45));
      ctx.fillStyle = 'rgb(' + shade + ',' + shade + ',' + shade + ')';
      ctx.fillRect(0, y, 128, 1);
    }
    const tex = new THREE.CanvasTexture(surface.canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    if ('colorSpace' in tex && THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  /* Four offsets of one grain so neighbouring squares are not copies. The
     clones share the uploaded image, so this costs no extra texture memory. */
  function createGrainVariants(THREE, contrast, streaks) {
    const base = createGrainTexture(THREE, contrast, streaks);
    if (!base) return [];
    const variants = [base];
    [[0.37, 0.61], [0.74, 0.18], [0.12, 0.86]].forEach(([x, y]) => {
      const variant = base.clone();
      variant.needsUpdate = true;
      variant.offset.set(x, y);
      variants.push(variant);
    });
    return variants;
  }

  /* Warm key softbox + cool rim softbox for crisp Staunton collar highlights */
  function createStudioEnvironment(THREE, renderer) {
    if (!THREE.PMREMGenerator) return null;
    const surface = canvas2d(256, 128);
    if (!surface) return null;
    const ctx = surface.ctx;
    const bg = ctx.createLinearGradient(0, 0, 0, 128);
    bg.addColorStop(0, '#2a3548');
    bg.addColorStop(0.48, '#18202c');
    bg.addColorStop(0.52, '#10131a');
    bg.addColorStop(1, '#090b10');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 256, 128);

    const warm = ctx.createRadialGradient(74, 30, 4, 74, 30, 46);
    warm.addColorStop(0, 'rgba(255, 244, 224, 0.92)');
    warm.addColorStop(0.5, 'rgba(255, 226, 185, 0.28)');
    warm.addColorStop(1, 'rgba(255, 226, 185, 0)');
    ctx.fillStyle = warm;
    ctx.fillRect(0, 0, 256, 90);

    const cool = ctx.createRadialGradient(196, 38, 4, 196, 38, 40);
    cool.addColorStop(0, 'rgba(185, 214, 255, 0.72)');
    cool.addColorStop(1, 'rgba(185, 214, 255, 0)');
    ctx.fillStyle = cool;
    ctx.fillRect(120, 0, 136, 90);

    const equirect = srgbTexture(THREE, surface.canvas);
    equirect.mapping = THREE.EquirectangularReflectionMapping;
    try {
      const pmrem = new THREE.PMREMGenerator(renderer);
      pmrem.compileEquirectangularShader();
      const target = pmrem.fromEquirectangular(equirect);
      equirect.dispose();
      pmrem.dispose();
      return target;
    } catch (e) {
      equirect.dispose();
      return null;
    }
  }

  function createCoordTexture(THREE, text, color) {
    const surface = canvas2d(64, 64);
    if (!surface) return null;
    const ctx = surface.ctx;
    ctx.clearRect(0, 0, 64, 64);
    ctx.fillStyle = color || '#efe4c8';
    ctx.font = '700 38px system-ui, -apple-system, Segoe UI, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 32, 34);
    return srgbTexture(THREE, surface.canvas);
  }

  /* The letters and numbers on the rim of the board. The flat plane carries its
     texture top towards the camera, and the board group turns a further half
     turn when black is at the bottom, so the glyphs need the opposite half turn
     to read upright for the player. */
  function createCoordLabels(THREE, size) {
    const group = new THREE.Group();
    const items = [];
    const geometry = new THREE.PlaneGeometry(size.rim * 0.72, size.rim * 0.72);
    geometry.rotateX(-Math.PI / 2);
    const edge = (size.board + size.rim) / 2;

    function clear() {
      items.splice(0).forEach((item) => {
        group.remove(item.mesh);
        item.material.dispose();
        item.texture.dispose();
      });
    }

    function add(text, color, x, z, turn) {
      const texture = createCoordTexture(THREE, text, color);
      if (!texture) return;
      const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, opacity: 0.9, depthWrite: false });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(x, size.y, z);
      mesh.rotation.y = turn;
      group.add(mesh);
      items.push({ mesh, material, texture });
    }

    return {
      group,
      set(color, orientation) {
        clear();
        const side = orientation === 'b' ? 1 : -1;
        const turn = orientation === 'b' ? 0 : Math.PI;
        for (let i = 0; i < 8; i += 1) {
          add('ABCDEFGH'[i], color, (3.5 - i) * size.square, side * edge, turn);
          add(String(i + 1), color, -side * edge, (i - 3.5) * size.square, turn);
        }
      },
      dispose() {
        clear();
        geometry.dispose();
      }
    };
  }

  /* ---- solid wood table -------------------------------------------------- */

  const WOOD_LIGHT = [142, 110, 82];
  const WOOD_DARK = [70, 50, 37];
  const WOOD_SPAN = [WOOD_LIGHT[0] - WOOD_DARK[0], WOOD_LIGHT[1] - WOOD_DARK[1], WOOD_LIGHT[2] - WOOD_DARK[2]];
  const WOOD_EDGE = 0x3a2a1f;
  /* Height of the lamp above the table in metres: its light falls off with the
     cube of the distance, which is the pool baked into the wood. */
  const LAMP_HEIGHT = 0.75;

  function noiseRow(rnd, count) {
    const values = new Float32Array(count);
    for (let i = 0; i < count; i += 1) values[i] = rnd();
    return values;
  }

  /* Smooth noise over a row of random values that wraps around. */
  function sample1d(values, x) {
    const mask = values.length - 1;
    const i = Math.floor(x);
    const f = x - i;
    const a = values[i & mask];
    const b = values[(i + 1) & mask];
    return a + (b - a) * (f * f * (3 - 2 * f));
  }

  /* The same on a lattice of cellsX x cellsY random values. */
  function lattice2d(rnd, cellsX, cellsY) {
    const side = cellsX + 2;
    const values = new Float32Array(side * (cellsY + 2));
    for (let i = 0; i < values.length; i += 1) values[i] = rnd();
    return (x, y) => {
      const ix = Math.floor(x);
      const iy = Math.floor(y);
      const fx = x - ix;
      const fy = y - iy;
      const sx = fx * fx * (3 - 2 * fx);
      const sy = fy * fy * (3 - 2 * fy);
      const i = iy * side + ix;
      const a = values[i];
      const b = values[i + 1];
      const c = values[i + side];
      const d = values[i + side + 1];
      return a + (b - a) * sx + (c - a + (a - b - c + d) * sx) * sy;
    };
  }

  /* One row of one plank. The plank hands its numbers and profiles over in
     `wood`. The row loop is a small function of its own on purpose: the engine
     optimises it within the first rows, so the first table is not painted by
     the interpreter. */
  function paintWoodRow(wood, py) {
    const low = wood.low;
    const warp = wood.warp;
    const rowWarp = wood.rowWarp;
    const row = py - wood.y0;
    const gy = py * 0.25;
    const iy = gy | 0;
    const fy = gy - iy;
    const wRow = iy * low;
    for (let i = 0; i < low; i += 1) rowWarp[i] = warp[wRow + i] + (warp[wRow + low + i] - warp[wRow + i]) * fy;
    /* The joint between two planks: one dark line, one soft shoulder. */
    const edge = Math.min(row, wood.height - 1 - row);
    const seam = edge === 0 ? 0.6 : edge === 1 ? 0.88 : 1;
    const bandValue = wood.band[row + wood.pad];
    const dy = (py - wood.centre) / wood.metres / LAMP_HEIGHT;
    const rowFall = 1 + dy * dy;
    const fibreBase = row + wood.pad;
    const acrossBase = row - wood.pith;
    const fine = wood.fine;
    const line = wood.line;
    const fineDrift = wood.fineDrift;
    const lineDrift = wood.lineDrift;
    const wobble = wood.wobble;
    const strength = wood.strength;
    const columnFall = wood.columnFall;
    const pixels = wood.pixels;
    const roughPixels = wood.roughPixels;
    const wideSize = wood.wideSize;
    const depth = wood.depth;
    const tilt = wood.tilt * 4;
    const taper = wood.taper * 4;
    const ringScale = wood.ringScale;
    const phase = wood.phase;
    const redK = wood.redK;
    const blueK = wood.blueK;
    let index = (py * wideSize) << 2;
    for (let px = 0; px < wideSize; px += 1, index += 4) {
      const bend = rowWarp[px];
      const across = acrossBase + bend;
      const dep = depth + tilt * px + bend * 0.7;
      const raw = (Math.sqrt(across * across + dep * dep) - px * taper) * ringScale + phase;
      const whole = raw | 0;
      let ring = raw + wobble[whole] + (wobble[whole + 1] - wobble[whole]) * (raw - whole);
      const number = ring | 0;
      ring -= number;
      const early = ring;
      if (ring > 0.82) ring *= (1 - ring) * 5.5556;
      /* No two rings are equally dark. */
      ring *= strength[number & 255];
      const fibre = fine[fibreBase + fineDrift[px]];
      const streak = line[fibreBase + lineDrift[px]];
      let v = ring * 0.46 + (streak - 0.5) * 0.6 + (fibre - 0.5) * 0.3 + (bandValue - 0.5) * 0.3;
      if (v < 0) v = 0; else if (v > 1) v = 1;
      const fall = rowFall + columnFall[px];
      const shade = seam / (fall * Math.sqrt(fall));
      pixels[index] = (WOOD_LIGHT[0] - WOOD_SPAN[0] * v) * shade * redK;
      pixels[index + 1] = (WOOD_LIGHT[1] - WOOD_SPAN[1] * v) * shade;
      pixels[index + 2] = (WOOD_LIGHT[2] - WOOD_SPAN[2] * v) * shade * blueK;
      pixels[index + 3] = 255;
      roughPixels[index] = roughPixels[index + 1] = roughPixels[index + 2] = (0.72 - early * 0.1 + (0.5 - fibre) * 0.14) * 255;
      roughPixels[index + 3] = 255;
    }
  }

  /* The table top as one picture: straight planks of one solid wood, every
     plank with its own tone and its own cut through the growth rings (the
     shallow cut of a flat-sawn board draws arches, a deep one leaves straight
     lines), long fibres and a tight joint. The lamp above the board is part
     of the picture: the wood is brightest under the board and sinks into the
     dark of the room towards the rim. Per-pixel work from a seeded generator,
     so the table looks the same on every start.
     The grain is long: rings, fibres and streaks all run along the plank and
     change slowly in that direction. The picture is therefore computed at a
     quarter of the width and stretched, and only what is short along the plank
     (pores, the finest fibres) is drawn on top at full size. Returns the colour
     map and a roughness map (latewood is denser and smoother than earlywood). */
  function createWoodTextures(THREE, size, radius) {
    const wideSize = size >> 2;
    const half = size >> 1;
    const base = canvas2d(wideSize, size);
    const baseRough = canvas2d(wideSize, size);
    const surface = canvas2d(size, size);
    const roughSurface = canvas2d(half, half);
    if (!base || !baseRough || !surface || !roughSurface) return null;
    const rnd = makeRandom(0x2f6e2b1d);
    const colour = base.ctx.createImageData(wideSize, size);
    const rough = baseRough.ctx.createImageData(wideSize, size);
    const pixels = colour.data;
    const roughPixels = rough.data;
    const metres = size / (radius * 2);
    const centre = size / 2;

    /* A wobble that rings and fibres follow: a wide one bends the grain, a
       narrow one keeps it from looking ruled. Both stretch along the plank.
       Kept at a quarter of the resolution and read back per row. */
    const low = (size >> 2) + 1;
    const wide = lattice2d(rnd, 4, 8);
    const narrow = lattice2d(rnd, 32, 128);
    const warp = new Float32Array(low * low);
    for (let y = 0; y < low; y += 1) {
      for (let x = 0; x < low; x += 1) {
        warp[y * low + x] = (wide(x / 128, y / 64) - 0.5) * 14 + (narrow(x / 16, y / 5) - 0.5) * 1.6;
      }
    }
    const lineNoise = noiseRow(rnd, 256);
    const bandNoise = noiseRow(rnd, 64);
    const driftNoise = noiseRow(rnd, 256);
    /* Rings are not evenly wide: a slow offset on the ring number. */
    const wobble = new Float32Array(1026);
    const wobbleA = rnd() * 6.283;
    const wobbleB = rnd() * 6.283;
    for (let i = 0; i < wobble.length; i += 1) {
      wobble[i] = 0.42 * Math.sin(i * 0.61 + wobbleA) + 0.2 * Math.sin(i * 1.73 + wobbleB);
    }
    const strength = new Float32Array(256);
    for (let i = 0; i < strength.length; i += 1) strength[i] = 0.5 + 0.5 * rnd();
    /* Squared distance of every column from the lamp, in units of its height. */
    const columnFall = new Float32Array(wideSize);
    for (let px = 0; px < wideSize; px += 1) {
      const dx = (px * 4 - centre) / metres / LAMP_HEIGHT;
      columnFall[px] = dx * dx;
    }
    const rowWarp = new Float32Array(low);
    const pad = 48;
    const planks = [];

    let top = 0;
    while (top < size) {
      const rows = Math.max(96, Math.round(size * (0.066 + rnd() * 0.04)));
      /* The last plank takes what is left instead of leaving a sliver. */
      const y1 = size - top - rows < 96 ? size : top + rows;
      const height = y1 - top;
      planks.push({ y0: top, height: height });
      const flat = rnd() < 0.55;
      const tone = 1 + (rnd() - 0.5) * 0.11;
      const warm = (rnd() - 0.5) * 0.05;
      const offsetA = rnd() * 256;
      const offsetB = rnd() * 256;
      const offsetC = rnd() * 256;

      /* Fibres run along the plank: each row is a profile that the whole
         plank shares, shifted a little from column to column. */
      const fine = new Float32Array(height + pad * 2);
      const line = new Float32Array(height + pad * 2);
      const band = new Float32Array(height + pad * 2);
      for (let i = 0; i < fine.length; i += 1) {
        fine[i] = (rnd() + rnd() + rnd()) / 3;
        line[i] = sample1d(lineNoise, i / 13 + offsetA) * 0.65 + sample1d(lineNoise, i / 5 + offsetB) * 0.35;
        band[i] = sample1d(bandNoise, i / 80 + offsetC);
      }
      const fineDrift = new Int32Array(wideSize);
      const lineDrift = new Int32Array(wideSize);
      for (let px = 0; px < wideSize; px += 1) {
        fineDrift[px] = Math.round((sample1d(driftNoise, px / 38 + offsetB) - 0.5) * 24 + (sample1d(driftNoise, px / 10 + offsetC) - 0.5) * 5);
        lineDrift[px] = Math.round((sample1d(driftNoise, px / 108 + offsetA) - 0.5) * 56);
      }

      /* A flat-sawn board is cut close to the trunk axis and shows arches; a
         rift-sawn one is cut far from it and shows fine, nearly straight lines.
         The generator is called in this order for every plank. */
      const pith = flat ? height * (0.15 + rnd() * 0.7) : (rnd() < 0.5 ? -1 : 1) * height * (1.8 + rnd() * 2.2);
      const depth = flat ? 12 + rnd() * 70 : 40 + rnd() * 120;
      const tilt = (rnd() - 0.5) * 0.1;
      const ringScale = 1 / (5 + rnd() * 6);
      const phase = rnd() * 8 + 64;
      /* The rings open up or close along the plank; a flat-sawn board does it faster. */
      const taper = tilt + (flat ? 0.03 + rnd() * 0.05 : 0.004 + rnd() * 0.012);

      const wood = {
        y0: top,
        height: height,
        pad: pad,
        pith: pith,
        depth: depth,
        tilt: tilt,
        taper: taper,
        ringScale: ringScale,
        phase: phase,
        redK: tone * (1 + warm),
        blueK: tone * (1 - warm),
        fine: fine,
        line: line,
        band: band,
        fineDrift: fineDrift,
        lineDrift: lineDrift,
        pixels: pixels,
        roughPixels: roughPixels,
        wideSize: wideSize,
        low: low,
        warp: warp,
        rowWarp: rowWarp,
        wobble: wobble,
        strength: strength,
        columnFall: columnFall,
        metres: metres,
        centre: centre
      };
      for (let py = top; py < y1; py += 1) paintWoodRow(wood, py);
      top = y1;
    }
    base.ctx.putImageData(colour, 0, 0);
    baseRough.ctx.putImageData(rough, 0, 0);

    /* Stretch the grain over the whole top, then draw what is short along the
       plank on top of it: pores, and a few of the finest fibres. Multiply
       keeps the lamp in the picture - the darker the wood, the less the
       pores show. */
    const ctx = surface.ctx;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(base.canvas, 0, 0, size, size);
    ctx.globalCompositeOperation = 'multiply';
    [0.07, 0.12, 0.18].forEach((alpha) => {
      ctx.fillStyle = 'rgba(34, 22, 15, ' + alpha + ')';
      ctx.beginPath();
      planks.forEach((plank) => {
        const count = Math.round(plank.height * size * 0.004);
        for (let i = 0; i < count; i += 1) {
          const y = plank.y0 + 1 + Math.floor(rnd() * (plank.height - 2));
          const x = Math.floor(rnd() * (size - 12));
          ctx.rect(x, y, 3 + Math.floor(rnd() * 6), 1);
        }
      });
      ctx.fill();
    });
    ctx.lineWidth = 1;
    [0.07, 0.12].forEach((alpha, pass) => {
      ctx.strokeStyle = 'rgba(40, 26, 18, ' + alpha + ')';
      ctx.beginPath();
      planks.forEach((plank) => {
        for (let i = 0; i < (pass ? 70 : 150); i += 1) {
          const y = plank.y0 + 2 + rnd() * (plank.height - 4);
          const x = rnd() * size;
          const length = 40 + rnd() * 260;
          ctx.moveTo(x, y);
          ctx.lineTo(x + length, y + (rnd() - 0.5) * length * 0.04);
        }
      });
      ctx.stroke();
    });
    ctx.globalCompositeOperation = 'source-over';

    const roughCtx = roughSurface.ctx;
    roughCtx.imageSmoothingEnabled = true;
    roughCtx.imageSmoothingQuality = 'high';
    roughCtx.drawImage(baseRough.canvas, 0, 0, half, half);
    return { map: srgbTexture(THREE, surface.canvas), roughness: new THREE.CanvasTexture(roughSurface.canvas) };
  }

  /* The table the board stands on: a round top of solid wood with a softened
     edge. It returns the group and everything it owns, so the view adds it in
     one call and drops it in one call. */
  function createWoodTable(THREE, options) {
    const config = options || {};
    const radius = config.radius || 0.8;
    const thickness = config.thickness || 0.036;
    const bevel = 0.006;
    const anisotropy = config.anisotropy || 1;
    const textures = createWoodTextures(THREE, 2048, radius);
    if (textures) {
      textures.map.anisotropy = anisotropy;
      textures.roughness.anisotropy = anisotropy;
    }
    const topGeometry = new THREE.CircleGeometry(radius - bevel, 96);
    topGeometry.rotateX(-Math.PI / 2);
    const topMaterial = new THREE.MeshStandardMaterial({
      color: textures ? 0xffffff : 0x6a523c,
      map: textures ? textures.map : null,
      roughnessMap: textures ? textures.roughness : null,
      roughness: textures ? 1 : 0.6,
      metalness: 0,
      envMapIntensity: 0.4
    });
    const top = new THREE.Mesh(topGeometry, topMaterial);
    top.receiveShadow = true;

    /* The edge is a profile turned around the top. It runs upwards from the
       centre of the underside, so the lathe faces outwards. */
    const profile = [new THREE.Vector2(0.001, -thickness)];
    for (let i = 0; i <= 6; i += 1) {
      const angle = (Math.PI / 2) * (i / 6);
      profile.push(new THREE.Vector2(radius - bevel + Math.sin(angle) * bevel, -thickness + bevel - Math.cos(angle) * bevel));
    }
    for (let i = 0; i <= 6; i += 1) {
      const angle = (Math.PI / 2) * (i / 6);
      profile.push(new THREE.Vector2(radius - bevel + Math.cos(angle) * bevel, -bevel + Math.sin(angle) * bevel));
    }
    const edgeGeometry = new THREE.LatheGeometry(profile, 96);
    /* Along the rim the grain runs around the table, not across it. */
    const edgeGrain = createGrainTexture(THREE, 26, 9);
    if (edgeGrain) edgeGrain.repeat.set(18, 1);
    const edgeMaterial = new THREE.MeshStandardMaterial({
      color: WOOD_EDGE, map: edgeGrain, roughness: 0.62, metalness: 0, envMapIntensity: 0.3
    });
    const edge = new THREE.Mesh(edgeGeometry, edgeMaterial);

    const group = new THREE.Group();
    group.add(top);
    group.add(edge);
    group.position.y = config.y || 0;
    return {
      group: group,
      dispose: function () {
        topGeometry.dispose();
        edgeGeometry.dispose();
        topMaterial.dispose();
        edgeMaterial.dispose();
        if (textures) {
          textures.map.dispose();
          textures.roughness.dispose();
        }
        if (edgeGrain) edgeGrain.dispose();
      }
    };
  }

  /* Soft dark square that grounds the board on the table: black with the
     falloff in the alpha channel. The shape is drawn outside the canvas and
     only its blur lands inside, so the shadow has no hard edge at all. */
  function createShadowTexture(THREE) {
    const size = 256;
    const surface = canvas2d(size, size);
    if (!surface) return null;
    const ctx = surface.ctx;
    ctx.clearRect(0, 0, size, size);
    ctx.shadowColor = 'rgba(0, 0, 0, 1)';
    ctx.shadowBlur = 22;
    ctx.shadowOffsetX = size;
    ctx.fillStyle = 'rgba(0, 0, 0, 1)';
    /* The blurred square covers the middle 55 % of the texture: a plane sized
       to the board divided by that share shows it under the whole board. */
    ctx.fillRect(58 - size, 58, size - 116, size - 116);
    return srgbTexture(THREE, surface.canvas);
  }

  /* Vertical gradient for the room behind the table: darkness overhead, a
     quiet warm haze around the horizon and the dim floor of the room under it,
     so the table stands in a room instead of a void. One colour per row and no
     speckle at all: the dome magnifies every texel into a band, and the
     material dithers the ramp when it draws. */
  function createBackdropTexture(THREE, floorHex) {
    const width = 8;
    const height = 512;
    const surface = canvas2d(width, height);
    if (!surface) return null;
    const hex = new THREE.Color(floorHex).getHex();
    const floor = [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
    const warm = [255, 214, 170];
    /* [row from the zenith, share of the room colour, share of the warm haze] */
    const stops = [
      [0, 0.35, 0],
      [0.3, 0.8, 0],
      [0.42, 1.1, 0.03],
      [0.5, 1.2, 0.1],
      [0.58, 0.9, 0],
      [0.75, 0.5, 0],
      [1, 0.2, 0]
    ];
    const image = surface.ctx.createImageData(width, height);
    const data = image.data;
    for (let y = 0; y < height; y += 1) {
      const t = y / (height - 1);
      let at = 0;
      while (at < stops.length - 2 && t > stops[at + 1][0]) at += 1;
      const from = stops[at];
      const to = stops[at + 1];
      const share = Math.min(1, Math.max(0, (t - from[0]) / (to[0] - from[0])));
      for (let channel = 0; channel < 3; channel += 1) {
        const value = floor[channel] * (from[1] + (to[1] - from[1]) * share) * (1 - from[2] - (to[2] - from[2]) * share)
          + warm[channel] * (from[2] + (to[2] - from[2]) * share);
        for (let x = 0; x < width; x += 1) {
          const index = (y * width + x) * 4;
          data[index + channel] = value;
          data[index + 3] = 255;
        }
      }
    }
    surface.ctx.putImageData(image, 0, 0);
    return srgbTexture(THREE, surface.canvas);
  }

  const FILES = 'abcdefgh';

  /* Square, frame, brass, coordinate and floor colours mirror the skin
     variable sets of css/desktop-app-chess.css. */
  const SKINS = {
    green: { light: 0xececcf, dark: 0x6f9059, frame: 0x5d3d25, frameHi: 0x8a6239, brass: 0xdcbd7c, coord: '#efdcb0', floor: 0x0f1713 },
    blue: { light: 0xdfe7ef, dark: 0x7391b3, frame: 0x33261e, frameHi: 0x55402f, brass: 0xd3dae3, coord: '#e3e9f1', floor: 0x0e141c },
    'chess-club': { light: 0xe7d3ae, dark: 0x9b6641, frame: 0x4a2f1b, frameHi: 0x74502f, brass: 0xd7b877, coord: '#f1e0b9', floor: 0x17120e },
    default: { light: 0xf0d9b5, dark: 0xb58863, frame: 0x523924, frameHi: 0x7a5636, brass: 0xd9ba7a, coord: '#f0dfb8', floor: 0x12161d },
    marble: { light: 0xe7e5e0, dark: 0x2f3238, frame: 0x26232a, frameHi: 0x3a3540, brass: 0xe3e7ee, coord: '#d9dde6', floor: 0x0b0b0e },
    slate: { light: 0xb8c0ca, dark: 0x4b5564, frame: 0x343941, frameHi: 0x4b515c, brass: 0xc8d0da, coord: '#e2e7ee', floor: 0x0c0e12 }
  };

  /* Boxwood and ebony with a satin oil finish; the rougher values keep the
     highlights soft instead of plastic. */
  const PIECE_MATERIALS = {
    w: { color: 0xf6f0e2, roughness: 0.4, metalness: 0.02, pad: 0x265c42 },
    b: { color: 0x24262e, roughness: 0.36, metalness: 0.06, pad: 0x6b2626 }
  };

  function squareName(file, rank) {
    return FILES[file] + (rank + 1);
  }

  function squareCoords(name) {
    return { file: FILES.indexOf(name.charAt(0)), rank: Number(name.charAt(1)) - 1 };
  }

  function parsePosition(fen) {
    const map = new Map();
    const rows = String(fen || '').split(' ')[0].split('/');
    rows.forEach((row, rowIndex) => {
      let file = 0;
      for (const ch of row) {
        if (ch >= '1' && ch <= '8') {
          file += Number(ch);
          continue;
        }
        if (file > 7) break;
        map.set(squareName(file, 7 - rowIndex), ch);
        file += 1;
      }
    });
    return map;
  }

  /* Square of the king of `color` ('w' | 'b') in a FEN, or null. */
  function kingSquare(fen, color) {
    const rows = String(fen || '').split(' ')[0].split('/');
    const boardRows = color === 'b' ? rows : rows.slice().reverse();
    for (let row = 0; row < 8; row += 1) {
      let file = 0;
      for (const ch of boardRows[row]) {
        if (ch >= '1' && ch <= '8') {
          file += Number(ch);
          continue;
        }
        const mine = color === 'b' ? ch === 'k' : ch === 'K';
        if (mine) return squareName(file, color === 'b' ? 7 - row : row);
        file += 1;
      }
    }
    return null;
  }

  window.ChessStage3D = {
    createGrainTexture,
    createGrainVariants,
    createStudioEnvironment,
    createCoordLabels,
    createWoodTextures,
    createWoodTable,
    createShadowTexture,
    createBackdropTexture,
    SKINS,
    PIECE_MATERIALS,
    squareName,
    squareCoords,
    parsePosition,
    kingSquare
  };
})();
