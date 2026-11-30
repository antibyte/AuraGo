/* AuraGo chess - stage assets for the 3D board.
 *
 * Pure builders for the textures and the studio environment that chess-3d.js
 * composes: square and frame grain, the piece-coordinate sprites, the lamp
 * pool on the floor and the image-based lighting of the Staunton pieces.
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

  function createGrainTexture(THREE, contrast, streaks) {
    const surface = canvas2d(128, 128);
    if (!surface) return null;
    const ctx = surface.ctx;
    ctx.fillStyle = '#f4f4f4';
    ctx.fillRect(0, 0, 128, 128);
    let seed = 0x9e3779b9;
    const rnd = () => {
      seed ^= seed << 13; seed >>>= 0;
      seed ^= seed >> 17; seed >>>= 0;
      seed ^= seed << 5; seed >>>= 0;
      return (seed >>> 0) / 4294967296;
    };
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
    ctx.font = '700 34px system-ui, -apple-system, Segoe UI, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 32, 34);
    return srgbTexture(THREE, surface.canvas);
  }

  /* White lamp pool for the floor's emissive map: the material's emissive
     colour tints it, so one texture serves every board skin. The falloff is
     computed per pixel instead of drawn as a canvas gradient, which dithers
     when the floor magnifies it. */
  function createPoolTexture(THREE) {
    const size = 256;
    const surface = canvas2d(size, size);
    if (!surface) return null;
    const image = surface.ctx.createImageData(size, size);
    const data = image.data;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const fall = 1 - Math.min(1, Math.hypot((x + 0.5) / size - 0.5, (y + 0.5) / size - 0.5) * 2);
        const index = (y * size + x) * 4;
        data[index] = data[index + 1] = data[index + 2] = Math.round(255 * fall * fall * (1.6 - 0.6 * fall));
        data[index + 3] = 255;
      }
    }
    surface.ctx.putImageData(image, 0, 0);
    const tex = srgbTexture(THREE, surface.canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    /* The floor is 4 m wide; 3.2 repeats and this offset centre a 1.25 m tile,
       so the pool reaches about 0.3 m past the board before it fades out. */
    tex.repeat.set(3.2, 3.2);
    tex.offset.set((1 - 1 / 3.2) / 2, (1 - 1 / 3.2) / 2);
    return tex;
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
    createCoordTexture,
    createPoolTexture,
    SKINS,
    PIECE_MATERIALS,
    squareName,
    squareCoords,
    parsePosition,
    kingSquare
  };
})();
