// WasBas WebGL2 graphics device (P5b Part 0 §17.7, P5b-8). Classic script loaded after gfx2d.js. It touches no DOM at
// load time, so node-host.mjs loads it with vm and the Node tests drive it with a fake context.
//   - R.createWebGLDevice(canvas) is the WebGL2 twin of R.createCanvasDevice (gfx2d.js): the same device methods with the
//     same semantics, or null when the canvas gives no WebGL2 context. It draws into a persistent multisampled back
//     buffer of the screen size; present() resolves it and blits it to the canvas.
//   - Every draw becomes triangles in one vertex stream. A batch ends only when the texture or the blend mode changes
//     or the stream is full, so the sprites of one image are one draw call. Alpha and the camera are applied to the
//     vertices on the CPU and never end a batch. Shapes use a 1x1 white texture, so a shape after a sprite run ends
//     that run and program order holds. Text is a Canvas2D glyph texture per (string, size, colour).
//   - Images are textures filled from the Int32Array mirrors of gfx2d.js, which stay the source of truth. After
//     webglcontextrestored the device rebuilds its GL objects and fills every live image again; the screen is black
//     until the next draws. The texture of an image the program can no longer reach is deleted
//     (FinalizationRegistry): a new run drops the images of the last one without FreeImage.
//   - R.createGfxDevice(canvas, mode) picks the runner's device. Mode '2d' takes Canvas2D; any other mode ('auto',
//     the default, or 'webgl2') tries WebGL2 first. A fallback to Canvas2D puts a fresh canvas with the same
//     attributes in place of canvas, because a canvas asked for a WebGL context cannot give a 2D one. It returns
//     {device, kind: 'webgl2' | '2d', canvas}.
//   - P6 (P6 Part 0 §7.1): the WebGL2 device also lends its context to three's WebGLRenderer (gfx3d-render.js).
//     context() gives it; beginExternal() draws the batch and unbinds the vertex array; endExternal() restores the
//     device's GL state; drawLayer(tex, w, h) draws a foreign texture over the whole back buffer at once.
(function () {
  'use strict';

  const R = (globalThis.WasBasRuntime = globalThis.WasBasRuntime || {});

  const START_W = 640;
  const START_H = 360;
  const DEG = Math.PI / 180;
  const IDENTITY = [1, 0, 0, 1, 0, 0];
  const CONTEXT = { alpha: false, antialias: false, premultipliedAlpha: true, preserveDrawingBuffer: false };
  // A vertex is x, y, u, v (float32) and its premultiplied colour (4 bytes, R first): WORDS 32-bit words. The stream
  // holds BATCH_VERTS vertices (16,384 quads); a full stream is drawn and the batch goes on.
  const WORDS = 5;
  const BATCH_VERTS = 6 * 16384;
  const SAMPLES = 4;
  // The glyph cache keeps at most GLYPHS_MAX textures and GLYPH_TEXELS texels; the least recently used go first.
  const GLYPHS_MAX = 256;
  const GLYPH_TEXELS = 8 * 1024 * 1024;
  const GLYPH_PAD = 2;
  // An ellipse is a polygon whose chords lie at most CHORD_ERROR screen pixels inside the curve.
  const CHORD_ERROR = 0.25;
  const SEGMENTS_MIN = 8;
  const SEGMENTS_MAX = 256;
  // Canvas2D's default miter limit: a sharper corner of a stroked triangle moves by half the line width instead.
  const MITER_LIMIT = 10;
  // Shapes sample the middle of the 1x1 white texture.
  const SHAPE_UV = 0.5;

  // Positions are screen pixels (y down); the vertex shader maps them to clip space.
  const VERTEX_SHADER = [
    '#version 300 es',
    'layout(location = 0) in vec2 a_pos;',
    'layout(location = 1) in vec2 a_uv;',
    'layout(location = 2) in vec4 a_color;',
    'uniform vec2 u_size;',
    'centroid out vec2 v_uv;',
    'out vec4 v_color;',
    'void main() {',
    '  v_uv = a_uv;',
    '  v_color = a_color;',
    '  gl_Position = vec4(a_pos.x / u_size.x * 2.0 - 1.0, 1.0 - a_pos.y / u_size.y * 2.0, 0.0, 1.0);',
    '}',
  ].join('\n');

  // Texels are premultiplied; the vertex colour carries the alpha (and the colour of shapes), premultiplied too.
  const FRAGMENT_SHADER = [
    '#version 300 es',
    'precision highp float;',
    'uniform sampler2D u_tex;',
    'centroid in vec2 v_uv;',
    'in vec4 v_color;',
    'out vec4 o_color;',
    'void main() {',
    '  o_color = texture(u_tex, v_uv) * v_color;',
    '}',
  ].join('\n');

  // premul packs colour rgb at alpha a into the premultiplied RGBA bytes of a vertex word (little-endian: R first).
  function premul(rgb, a) {
    const r = Math.round(((rgb >> 16) & 255) * a);
    const g = Math.round(((rgb >> 8) & 255) * a);
    const b = Math.round((rgb & 255) * a);
    return (Math.round(255 * a) << 24) | (b << 16) | (g << 8) | r;
  }

  function css(rgb) {
    return '#' + (0x1000000 | rgb).toString(16).slice(1);
  }

  // segments is the number of chords of an ellipse whose larger radius is r screen pixels.
  function segments(r) {
    if (!(r > 1)) return SEGMENTS_MIN;
    const n = Math.ceil(Math.PI / Math.acos(1 - CHORD_ERROR / r));
    return n < SEGMENTS_MIN ? SEGMENTS_MIN : n > SEGMENTS_MAX ? SEGMENTS_MAX : n;
  }

  // earClip triangulates the simple polygon (xs, ys) by ear clipping and returns the corner indices of the
  // triangles into the cleaned point list as {xs, ys, tris}: repeated neighbours and a closing duplicate are
  // dropped, fewer than 3 points give no triangles, and the order is made counter-clockwise (positive shoelace
  // area). A polygon that crosses itself has no ears left at some point: the rest is drawn as a fan, so the
  // result there depends on the renderer. For a bowtie (0,0), (4,4), (4,0), (0,4) this device fills more than the
  // 2D device's nonzero rule does; for simple polygons, collinear points included, both devices agree.
  function earClip(xs, ys) {
    const px = [];
    const py = [];
    for (let i = 0; i < xs.length; i++) {
      if (px.length > 0 && px[px.length - 1] === xs[i] && py[py.length - 1] === ys[i]) continue;
      px.push(xs[i]);
      py.push(ys[i]);
    }
    while (px.length > 1 && px[0] === px[px.length - 1] && py[0] === py[py.length - 1]) {
      px.pop();
      py.pop();
    }
    const n = px.length;
    if (n < 3) return { xs: px, ys: py, tris: [] };
    let area = 0;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      area += px[i] * py[j] - px[j] * py[i];
    }
    if (area < 0) {
      px.reverse();
      py.reverse();
    }
    const cross = function (a, b, c) {
      return (px[b] - px[a]) * (py[c] - py[a]) - (py[b] - py[a]) * (px[c] - px[a]);
    };
    const inside = function (p, a, b, c) {
      if ((px[p] === px[a] && py[p] === py[a]) || (px[p] === px[b] && py[p] === py[b]) || (px[p] === px[c] && py[p] === py[c])) return false;
      return cross(a, b, p) >= 0 && cross(b, c, p) >= 0 && cross(c, a, p) >= 0;
    };
    const idx = [];
    for (let i = 0; i < n; i++) idx.push(i);
    const tris = [];
    let start = 0;
    while (idx.length > 3) {
      const len = idx.length;
      let found = -1;
      for (let k = 0; k < len && found < 0; k++) {
        const i = (start + k) % len;
        const a = idx[(i + len - 1) % len];
        const b = idx[i];
        const c = idx[(i + 1) % len];
        if (!(cross(a, b, c) > 0)) continue;
        let ear = true;
        for (let m = 0; m < len; m++) {
          const p = idx[m];
          if (p !== a && p !== b && p !== c && inside(p, a, b, c)) {
            ear = false;
            break;
          }
        }
        if (ear) {
          tris.push(a, b, c);
          found = i;
        }
      }
      if (found < 0) {
        for (let k = 1; k + 1 < len; k++) tris.push(idx[0], idx[k], idx[k + 1]);
        return { xs: px, ys: py, tris: tris };
      }
      idx.splice(found, 1);
      start = found % idx.length;
    }
    tris.push(idx[0], idx[1], idx[2]);
    return { xs: px, ys: py, tris: tris };
  }

  function createWebGLDevice(canvas) {
    let gl = null;
    try {
      gl = canvas.getContext('webgl2', CONTEXT);
    } catch (err) {
      gl = null;
    }
    if (!gl) return null;
    const doc = canvas.ownerDocument;
    const stream = new ArrayBuffer(BATCH_VERTS * WORDS * 4);
    const f32 = new Float32Array(stream);
    const u32 = new Uint32Array(stream);
    const bytes = new Uint8Array(stream);
    // live holds a WeakRef per image token for a context restore; glyphs maps a text key to its texture, oldest first.
    const live = new Set();
    const glyphs = new Map();
    const finals = typeof FinalizationRegistry === 'function' ? new FinalizationRegistry(release) : null;
    let w = START_W;
    let h = START_H;
    let alpha = 1;
    let blend = 0;
    let lineWidth = 1;
    let matrix = null;
    let skip = false;
    let tint = premul(0xffffff, 1);
    let lost = false;
    let gpu = null;
    let count = 0;
    let batchTex = null;
    let batchBlend = 0;
    let glBlend = -1;
    let glyphTexels = 0;
    let glyphCanvas = null;
    let decoder = null;
    let scratch = new Uint8Array(0);
    // layer is the image token that drawLayer points at a foreign texture for one draw.
    const layer = { held: { tex: null, ref: null }, w: 0, h: 0, pixels: null };

    // release deletes the texture of an image token: FreeImage, or the token was collected (FinalizationRegistry).
    function release(held) {
      if (held.ref) live.delete(held.ref);
      if (held.tex) gl.deleteTexture(held.tex);
      held.tex = null;
    }

    // track registers a new image token for context restores and for deletion once it is collected.
    function track(token) {
      if (typeof WeakRef !== 'function') return;
      token.held.ref = new WeakRef(token);
      live.add(token.held.ref);
      if (finals) finals.register(token, token.held, token);
    }

    function texture(filter) {
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return tex;
    }

    // maskTexture makes the LINEAR texture of a built-in particle image (R.particleMask kind 0 dot, -1 streak) as a
    // token-like object: white texels with the mask as premultiplied alpha, so the vertex colour tints them.
    function maskTexture(kind) {
      const mk = R.particleMask(kind);
      const rgba = new Uint8Array(mk.w * mk.h * 4);
      for (let i = 0; i < mk.alpha.length; i++) rgba.fill(mk.alpha[i], 4 * i, 4 * i + 4);
      const tex = texture(gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, mk.w, mk.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
      return { held: { tex: tex, ref: null }, w: mk.w, h: mk.h, pixels: null };
    }

    function shader(type, source) {
      const s = gl.createShader(type);
      gl.shaderSource(s, source);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('gfx-webgl: ' + gl.getShaderInfoLog(s));
      return s;
    }

    // build creates the GL objects: the program, the vertex stream, the white texture of shapes, the dot and streak
    // textures of particles and the back buffer of the current size, cleared to black. It runs at creation and after
    // a context restore, and throws on failure.
    function build() {
      const vs = shader(gl.VERTEX_SHADER, VERTEX_SHADER);
      const fs = shader(gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
      const program = gl.createProgram();
      gl.attachShader(program, vs);
      gl.attachShader(program, fs);
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error('gfx-webgl: ' + gl.getProgramInfoLog(program));
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      gl.useProgram(program);
      gl.uniform1i(gl.getUniformLocation(program, 'u_tex'), 0);
      const vao = gl.createVertexArray();
      const vbo = gl.createBuffer();
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      const stride = WORDS * 4;
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, stride, 0);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 2, gl.FLOAT, false, stride, 8);
      gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, stride, 16);
      gl.activeTexture(gl.TEXTURE0);
      gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.enable(gl.BLEND);
      const white = texture(gl.NEAREST);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, Uint8Array.of(255, 255, 255, 255));
      const dot = maskTexture(0);
      const streak = maskTexture(-1);
      const samples = Math.max(0, Math.min(SAMPLES, gl.getParameter(gl.MAX_SAMPLES) | 0));
      gpu = {
        program: program,
        vao: vao,
        vbo: vbo,
        size: gl.getUniformLocation(program, 'u_size'),
        white: { held: { tex: white, ref: null }, w: 1, h: 1, pixels: null },
        dot: dot,
        streak: streak,
        maxTex: gl.getParameter(gl.MAX_TEXTURE_SIZE) | 0,
        samples: samples,
        back: gl.createFramebuffer(),
        backBuf: gl.createRenderbuffer(),
        resolve: samples > 0 ? gl.createFramebuffer() : null,
        resolveBuf: samples > 0 ? gl.createRenderbuffer() : null,
      };
      glBlend = -1;
      batchTex = null;
      count = 0;
      allocate();
      if (gpu.resolve) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, gpu.resolve);
        if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('gfx-webgl: the resolve buffer is incomplete');
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, gpu.back);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('gfx-webgl: the back buffer is incomplete');
    }

    // allocate gives the back buffer (and the resolve buffer) the size w x h, leaves the back buffer bound and clears
    // it to black.
    function allocate() {
      if (gpu.resolve) {
        gl.bindRenderbuffer(gl.RENDERBUFFER, gpu.resolveBuf);
        gl.renderbufferStorage(gl.RENDERBUFFER, gl.RGBA8, w, h);
        gl.bindFramebuffer(gl.FRAMEBUFFER, gpu.resolve);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, gpu.resolveBuf);
      }
      gl.bindRenderbuffer(gl.RENDERBUFFER, gpu.backBuf);
      if (gpu.samples > 0) gl.renderbufferStorageMultisample(gl.RENDERBUFFER, gpu.samples, gl.RGBA8, w, h);
      else gl.renderbufferStorage(gl.RENDERBUFFER, gl.RGBA8, w, h);
      gl.bindFramebuffer(gl.FRAMEBUFFER, gpu.back);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, gpu.backBuf);
      gl.viewport(0, 0, w, h);
      gl.uniform2f(gpu.size, w, h);
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }

    // setBlend applies blend mode 0 (source-over), 1 (lighter) or 2 (multiply) for a premultiplied source. Multiply
    // is exact because the back buffer is opaque.
    function setBlend(mode) {
      if (mode === glBlend) return;
      glBlend = mode;
      if (mode === 1) gl.blendFunc(gl.ONE, gl.ONE);
      else if (mode === 2) gl.blendFunc(gl.DST_COLOR, gl.ONE_MINUS_SRC_ALPHA);
      else gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    }

    // Effects have a separate instanced layout. Flush on the boundary in
    // either direction so text, sprites and effects keep BASIC draw order.
    function restoreStream() {
      gl.useProgram(gpu.program);
      gl.bindVertexArray(gpu.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, gpu.vbo);
    }

    // flush draws the stream with the batch's texture and blend mode.
    function flush() {
      if (gpu.effects && gpu.effects.count) {
        setBlend(0);
        gpu.effects.draw(w, h, matrix || IDENTITY);
        restoreStream();
      }
      if (count === 0) return;
      gl.bindTexture(gl.TEXTURE_2D, batchTex.held.tex);
      setBlend(batchBlend);
      gl.bufferData(gl.ARRAY_BUFFER, bytes.subarray(0, count * WORDS * 4), gl.STREAM_DRAW);
      gl.drawArrays(gl.TRIANGLES, 0, count);
      count = 0;
    }

    // begin makes room for need vertices drawn with token's texture in blend mode mode, or in the current blend mode
    // when mode is undefined (a particle passes its own, particles Part 0 contract E). Another texture or blend mode,
    // or a full stream, draws the batch first. It returns false while the context is lost.
    function begin(token, need, mode) {
      if (lost || !token.held.tex) return false;
      if (gpu.effects && gpu.effects.count) flush();
      const bm = mode === undefined ? blend : mode;
      if (count > 0 && (token !== batchTex || bm !== batchBlend || count + need > BATCH_VERTS)) flush();
      batchTex = token;
      batchBlend = bm;
      return true;
    }

    function put(x, y, u, v, col) {
      const i = count * WORDS;
      f32[i] = x;
      f32[i + 1] = y;
      f32[i + 2] = u;
      f32[i + 3] = v;
      u32[i + 4] = col;
      count++;
    }

    // quad puts the screen quad a b c d as the triangles a b c and a c d; a has the texture corner (u0, v0), c (u1, v1).
    function quad(ax, ay, bx, by, cx, cy, dx, dy, u0, v0, u1, v1, col) {
      put(ax, ay, u0, v0, col);
      put(bx, by, u1, v0, col);
      put(cx, cy, u1, v1, col);
      put(ax, ay, u0, v0, col);
      put(cx, cy, u1, v1, col);
      put(dx, dy, u0, v1, col);
    }

    // box puts the world rectangle (x0, y0)-(x1, y1), transformed by m, with the texture corners (u0, v0)-(u1, v1).
    function box(m, x0, y0, x1, y1, u0, v0, u1, v1, col) {
      quad(m[0] * x0 + m[2] * y0 + m[4], m[1] * x0 + m[3] * y0 + m[5], m[0] * x1 + m[2] * y0 + m[4], m[1] * x1 + m[3] * y0 + m[5], m[0] * x1 + m[2] * y1 + m[4], m[1] * x1 + m[3] * y1 + m[5], m[0] * x0 + m[2] * y1 + m[4], m[1] * x0 + m[3] * y1 + m[5], u0, v0, u1, v1, col);
    }

    function fillBox(m, x0, y0, x1, y1, col) {
      box(m, x0, y0, x1, y1, SHAPE_UV, SHAPE_UV, SHAPE_UV, SHAPE_UV, col);
    }

    // tri puts one triangle of world points, transformed by m, in the shape colour col.
    function tri(m, x1, y1, x2, y2, x3, y3, col) {
      put(m[0] * x1 + m[2] * y1 + m[4], m[1] * x1 + m[3] * y1 + m[5], SHAPE_UV, SHAPE_UV, col);
      put(m[0] * x2 + m[2] * y2 + m[4], m[1] * x2 + m[3] * y2 + m[5], SHAPE_UV, SHAPE_UV, col);
      put(m[0] * x3 + m[2] * y3 + m[4], m[1] * x3 + m[3] * y3 + m[5], SHAPE_UV, SHAPE_UV, col);
    }

    // band puts the world quad a b c d as two triangles.
    function band(m, ax, ay, bx, by, cx, cy, dx, dy, col) {
      tri(m, ax, ay, bx, by, cx, cy, col);
      tri(m, ax, ay, cx, cy, dx, dy, col);
    }

    // segment puts a line of width lw from (x1, y1) to (x2, y2) with butt caps, as Canvas2D strokes it; a line of
    // length 0 draws nothing.
    function segment(m, x1, y1, x2, y2, lw, col) {
      const len = Math.hypot(x2 - x1, y2 - y1);
      if (!(len > 0)) return;
      const nx = (-(y2 - y1) / len) * (lw / 2);
      const ny = ((x2 - x1) / len) * (lw / 2);
      band(m, x1 + nx, y1 + ny, x2 + nx, y2 + ny, x2 - nx, y2 - ny, x1 - nx, y1 - ny, col);
    }

    // outline strokes the closed polygon (xs, ys) with miter joins: each corner moves both ways along the bisector of
    // its two edge normals by hw / cos, and each edge becomes the band between the moved corners. A corner sharper
    // than MITER_LIMIT moves by hw. It returns false, drawing nothing, when two neighbouring points coincide.
    function outline(m, xs, ys, hw, col) {
      const n = xs.length;
      const ax = [];
      const ay = [];
      const bx = [];
      const by = [];
      for (let i = 0; i < n; i++) {
        const p = (i + n - 1) % n;
        const q = (i + 1) % n;
        const l0 = Math.hypot(xs[i] - xs[p], ys[i] - ys[p]);
        const l1 = Math.hypot(xs[q] - xs[i], ys[q] - ys[i]);
        if (!(l0 > 0 && l1 > 0)) return false;
        const n1x = -(ys[q] - ys[i]) / l1;
        const n1y = (xs[q] - xs[i]) / l1;
        let mx = -(ys[i] - ys[p]) / l0 + n1x;
        let my = (xs[i] - xs[p]) / l0 + n1y;
        const ml = Math.hypot(mx, my);
        let len = hw;
        if (ml > 1e-9) {
          mx /= ml;
          my /= ml;
          const cos = mx * n1x + my * n1y;
          if (cos * MITER_LIMIT > 1) len = hw / cos;
        } else {
          mx = n1x;
          my = n1y;
        }
        ax.push(xs[i] + mx * len);
        ay.push(ys[i] + my * len);
        bx.push(xs[i] - mx * len);
        by.push(ys[i] - my * len);
      }
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        band(m, ax[i], ay[i], ax[j], ay[j], bx[j], by[j], bx[i], by[i], col);
      }
      return true;
    }

    // shape makes room for a shape of need vertices with the white texture and returns the camera matrix, or null
    // when nothing is drawn (a camera with a non-finite entry, or a lost context).
    function shape(need) {
      if (skip || !begin(gpu.white, need)) return null;
      return matrix || IDENTITY;
    }

    // zoom is the scale of the camera: the square root of its determinant (1 without a camera).
    function zoom() {
      const m = matrix || IDENTITY;
      return Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));
    }

    // store fills token's texture from its mirror: -1 is transparent, any other value opaque RGB. A batch that draws
    // the token is drawn first, so those draws keep the old pixels, as with Canvas2D.
    function store(token) {
      if (token === batchTex) flush();
      if (!token.held.tex) token.held.tex = texture(gl.NEAREST);
      const pixels = token.pixels;
      const n = pixels.length;
      if (scratch.length < n * 4) scratch = new Uint8Array(n * 4);
      for (let i = 0, j = 0; i < n; i++, j += 4) {
        const p = pixels[i];
        if (p < 0) {
          scratch[j] = 0;
          scratch[j + 1] = 0;
          scratch[j + 2] = 0;
          scratch[j + 3] = 0;
        } else {
          scratch[j] = (p >> 16) & 255;
          scratch[j + 1] = (p >> 8) & 255;
          scratch[j + 2] = p & 255;
          scratch[j + 3] = 255;
        }
      }
      gl.bindTexture(gl.TEXTURE_2D, token.held.tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, token.w, token.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, scratch.subarray(0, n * 4));
    }

    // storeBitmap fills token's texture from its camera frame. A closed or unusable bitmap leaves the texture as it is.
    function storeBitmap(token) {
      if (!token.held.tex) token.held.tex = texture(gl.NEAREST);
      gl.bindTexture(gl.TEXTURE_2D, token.held.tex);
      try {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, token.bitmap);
      } catch (err) {
        token.bitmap = null;
      }
    }

    // trimGlyphs deletes the oldest glyph textures, never keep, while the cache is over GLYPHS_MAX entries or
    // GLYPH_TEXELS texels. A batch that may use one of them is drawn first.
    function trimGlyphs(keep) {
      while (glyphs.size > GLYPHS_MAX || (glyphTexels > GLYPH_TEXELS && glyphs.size > 1)) {
        const oldest = glyphs.keys().next().value;
        const g = glyphs.get(oldest);
        if (g === keep) return;
        flush();
        glyphs.delete(oldest);
        glyphTexels -= g.w * g.h;
        gl.deleteTexture(g.held.tex);
      }
    }

    // glyph returns the texture of text at size px in colour rgb, rendered once with Canvas2D (monospace, baseline
    // top, GLYPH_PAD pixels of margin), or null for text without width.
    function glyph(text, rgb, size) {
      const key = size + ' ' + rgb + ' ' + text;
      const hit = glyphs.get(key);
      if (hit) {
        glyphs.delete(key);
        glyphs.set(key, hit);
        return hit;
      }
      if (!glyphCanvas) glyphCanvas = typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(1, 1) : doc.createElement('canvas');
      const x = glyphCanvas.getContext('2d');
      const font = size + 'px monospace';
      x.font = font;
      const gw = Math.min(Math.ceil(x.measureText(text).width) + 2 * GLYPH_PAD, gpu.maxTex, 2048);
      const gh = Math.min(Math.ceil(size * 1.5) + 2 * GLYPH_PAD, gpu.maxTex);
      if (!(gw > 2 * GLYPH_PAD)) return null;
      glyphCanvas.width = gw;
      glyphCanvas.height = gh;
      x.font = font;
      x.textBaseline = 'top';
      x.fillStyle = css(rgb);
      x.fillText(text, GLYPH_PAD, GLYPH_PAD);
      const g = { held: { tex: texture(gl.LINEAR), ref: null }, w: gw, h: gh, pixels: null };
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, glyphCanvas);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      glyphs.set(key, g);
      glyphTexels += gw * gh;
      trimGlyphs(g);
      return g;
    }

    try {
      build();
    } catch (err) {
      return null;
    }
    canvas.addEventListener('webglcontextlost', function (event) {
      event.preventDefault();
      lost = true;
      count = 0;
    });
    canvas.addEventListener('webglcontextrestored', function () {
      glyphs.clear();
      glyphTexels = 0;
      try {
        build();
        for (const ref of Array.from(live)) {
          const token = ref.deref();
          if (!token) {
            live.delete(ref);
            continue;
          }
          token.held.tex = null;
          if (token.bitmap) storeBitmap(token);
          else if (token.pixels) store(token);
        }
        lost = false;
      } catch (err) {
        lost = true;
      }
    });

    return {
      now: function () {
        return performance.now();
      },
      // resize sets the back buffer and the canvas to nw x nh and clears to black; batched draws are dropped.
      resize: function (nw, nh) {
        w = nw;
        h = nh;
        count = 0;
        if (gpu.effects) gpu.effects.count = 0;
        canvas.width = w;
        canvas.height = h;
        if (!lost) allocate();
      },
      style: function (a, b, lw) {
        alpha = a;
        blend = b;
        lineWidth = lw;
        tint = premul(0xffffff, a);
      },
      camera: function (m) {
        if (!lost && gpu.effects && gpu.effects.count) flush();
        matrix = m;
        skip = m !== null && !m.every(Number.isFinite);
      },
      // clear fills the whole back buffer without alpha, blend or camera. It hides every batched draw, so the batch
      // is dropped instead of drawn.
      clear: function (rgb) {
        if (lost) return;
        count = 0;
        if (gpu.effects) gpu.effects.count = 0;
        gl.clearColor(((rgb >> 16) & 255) / 255, ((rgb >> 8) & 255) / 255, (rgb & 255) / 255, 1);
        gl.clear(gl.COLOR_BUFFER_BIT);
      },
      pset: function (x, y, rgb) {
        const m = shape(6);
        if (m) fillBox(m, x, y, x + 1, y + 1, premul(rgb, alpha));
      },
      line: function (x1, y1, x2, y2, rgb) {
        const m = shape(6);
        if (m) segment(m, x1, y1, x2, y2, lineWidth, premul(rgb, alpha));
      },
      // rect fills, or strokes centred on the edges with square corners (strokeRect's miter joins) in four bands
      // that do not overlap, so a translucent outline has one alpha everywhere.
      rect: function (x, y, rw, rh, rgb, filled) {
        const m = shape(filled ? 6 : 24);
        if (!m) return;
        const col = premul(rgb, alpha);
        const hw = lineWidth / 2;
        if (filled) {
          fillBox(m, x, y, x + rw, y + rh, col);
        } else if (rw <= lineWidth || rh <= lineWidth) {
          fillBox(m, x - hw, y - hw, x + rw + hw, y + rh + hw, col);
        } else {
          fillBox(m, x - hw, y - hw, x + rw + hw, y + hw, col);
          fillBox(m, x - hw, y + rh - hw, x + rw + hw, y + rh + hw, col);
          fillBox(m, x - hw, y + hw, x + hw, y + rh - hw, col);
          fillBox(m, x + rw - hw, y + hw, x + rw + hw, y + rh - hw, col);
        }
      },
      // ellipse fills a fan of chords from the centre, or strokes the ring between the radii minus and plus half the
      // line width.
      ellipse: function (x, y, rx, ry, rgb, filled) {
        const n = segments(Math.max(rx, ry) * zoom());
        const m = shape(filled ? 3 * n : 6 * n);
        if (!m) return;
        const col = premul(rgb, alpha);
        const hw = filled ? 0 : lineWidth / 2;
        const ox = rx + hw;
        const oy = ry + hw;
        const ix = Math.max(0, rx - hw);
        const iy = Math.max(0, ry - hw);
        let px = x + ox;
        let py = y;
        let qx = x + ix;
        let qy = y;
        for (let k = 1; k <= n; k++) {
          const a = (2 * Math.PI * k) / n;
          const cs = Math.cos(a);
          const sn = Math.sin(a);
          const nx = x + ox * cs;
          const ny = y + oy * sn;
          if (filled) {
            tri(m, x, y, px, py, nx, ny, col);
          } else {
            const mx = x + ix * cs;
            const my = y + iy * sn;
            band(m, px, py, nx, ny, mx, my, qx, qy, col);
            qx = mx;
            qy = my;
          }
          px = nx;
          py = ny;
        }
      },
      triangle: function (x1, y1, x2, y2, x3, y3, rgb, filled) {
        const m = shape(filled ? 3 : 18);
        if (!m) return;
        const col = premul(rgb, alpha);
        if (filled) {
          tri(m, x1, y1, x2, y2, x3, y3, col);
        } else if (!outline(m, [x1, x2, x3], [y1, y2, y3], lineWidth / 2, col)) {
          segment(m, x1, y1, x2, y2, lineWidth, col);
          segment(m, x2, y2, x3, y3, lineWidth, col);
          segment(m, x3, y3, x1, y1, lineWidth, col);
        }
      },
      // polygon fills by ear clipping (in the same triangle path as triangle) or strokes the closed outline.
      polygon: function (xs, ys, rgb, filled) {
        const m = shape(6 * xs.length);
        if (!m) return;
        const col = premul(rgb, alpha);
        if (filled) {
          const c = earClip(xs, ys);
          for (let i = 0; i < c.tris.length; i += 3) {
            const a = c.tris[i];
            const b = c.tris[i + 1];
            const d = c.tris[i + 2];
            tri(m, c.xs[a], c.ys[a], c.xs[b], c.ys[b], c.xs[d], c.ys[d], col);
          }
        } else if (!outline(m, xs, ys, lineWidth / 2, col)) {
          for (let i = 0; i < xs.length; i++) {
            const j = (i + 1) % xs.length;
            segment(m, xs[i], ys[i], xs[j], ys[j], lineWidth, col);
          }
        }
      },
      // text draws the glyph texture with its top left GLYPH_PAD pixels before (x, y), under the camera (P3-6).
      text: function (x, y, text, rgb, size) {
        if (skip || lost || !text) return;
        const g = glyph(text, rgb, size);
        if (g && begin(g, 6)) box(matrix || IDENTITY, x - GLYPH_PAD, y - GLYPH_PAD, x - GLYPH_PAD + g.w, y - GLYPH_PAD + g.h, 0, 0, 1, 1, tint);
      },
      newImage: function (iw, ih) {
        const token = { held: { tex: lost ? null : texture(gl.NEAREST), ref: null }, w: iw, h: ih, pixels: null };
        track(token);
        return token;
      },
      // upload keeps the pixel mirror (RGB or -1) for restores and fills the texture: opaque or fully transparent.
      upload: function (token, pixels, iw, ih) {
        token.pixels = pixels;
        token.bitmap = null;
        token.w = iw;
        token.h = ih;
        if (!lost) store(token);
      },
      // uploadBitmap fills the texture from a camera frame (opaque RGB). The bitmap is kept for a context restore
      // and the pixel mirror is dropped until the next upload.
      uploadBitmap: function (token, bitmap, iw, ih) {
        if (token === batchTex) flush();
        token.pixels = null;
        token.bitmap = bitmap;
        token.w = iw;
        token.h = ih;
        if (!lost) storeBitmap(token);
      },
      // readBitmap reads a frame back through a Canvas2D scratch canvas (the 2D device's reader).
      readBitmap: function (bitmap, iw, ih) {
        if (!decoder) decoder = R.createCanvasDevice(doc.createElement('canvas'));
        return decoder.readBitmap(bitmap, iw, ih);
      },
      drawImage: function (token, x, y) {
        if (skip || !begin(token, 6)) return;
        box(matrix || IDENTITY, x, y, x + token.w, y + token.h, 0, 0, 1, 1, tint);
      },
      // drawImageRect draws the whole image scaled into the rectangle (x, y, rw, rh).
      drawImageRect: function (token, x, y, rw, rh) {
        if (skip || !begin(token, 6)) return;
        box(matrix || IDENTITY, x, y, x + rw, y + rh, 0, 0, 1, 1, tint);
      },
      // A warped sprite shares the regular texture batch and camera.
      spriteQuad: function (token, sx, sy, sw, sh, ax, ay, bx, by, cx, cy, dx, dy) {
        if (skip || !begin(token, 6)) return;
        const m = matrix || IDENTITY;
        quad(m[0]*ax + m[2]*ay + m[4], m[1]*ax + m[3]*ay + m[5],
          m[0]*bx + m[2]*by + m[4], m[1]*bx + m[3]*by + m[5],
          m[0]*cx + m[2]*cy + m[4], m[1]*cx + m[3]*cy + m[5],
          m[0]*dx + m[2]*dy + m[4], m[1]*dx + m[3]*dy + m[5],
          sx / token.w, sy / token.h, (sx + sw) / token.w, (sy + sh) / token.h, tint);
      },
      // sprite draws the frame (sx, sy, sw, sh) of token centred on (x, y), rotated by angle degrees clockwise and
      // scaled by scale, under the camera: the transform of the 2D device, applied to the four corners.
      sprite: function (token, sx, sy, sw, sh, x, y, angle, scale) {
        if (skip || !(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(angle) && Number.isFinite(scale) && scale > 0)) return;
        if (!begin(token, 6)) return;
        const r = angle * DEG;
        const cs = Math.cos(r) * scale;
        const sn = Math.sin(r) * scale;
        const m = matrix || IDENTITY;
        const a = m[0] * cs + m[2] * sn;
        const b = m[1] * cs + m[3] * sn;
        const c = m[2] * cs - m[0] * sn;
        const d = m[3] * cs - m[1] * sn;
        const e = m[0] * x + m[2] * y + m[4];
        const f = m[1] * x + m[3] * y + m[5];
        const hx = sw / 2;
        const hy = sh / 2;
        quad(e - a * hx - c * hy, f - b * hx - d * hy, e + a * hx - c * hy, f + b * hx - d * hy, e + a * hx + c * hy, f + b * hx + d * hy, e - a * hx + c * hy, f - b * hx + d * hy, sx / token.w, sy / token.h, (sx + sw) / token.w, (sy + sh) / token.h, tint);
      },
      effect: function (kind, x, y, pw, ph, angle, t, rgb, a) {
        if (skip || lost) return;
        if (kind >= 28) {
          const lens = R.distortionLens(matrix || IDENTITY, w, h, kind, x, y, pw, ph, angle, t, a);
          if (!lens) return;
          flush();
          if (!gpu.distort) gpu.distort = R.createDistortionPass(gl, shader, texture);
          setBlend(0);
          gpu.distort(gpu.back, w, h, lens);
          restoreStream();
          return;
        }
        if (count) flush();
        if (!gpu.effects) {
          gpu.effects = R.createEffectBatch(gl, shader);
          restoreStream();
        }
        if (gpu.effects.count === gpu.effects.capacity) flush();
        gpu.effects.add(kind, x, y, pw, ph, angle, t, rgb, a);
      },
      // particle draws one particle (particles Part 0 contract E): token is an image token with the frame (sx, sy,
      // sw, sh), or 0 (the soft dot) or -1 (the streak), which use their whole texture. The quad is pw x ph world
      // units centred on (x, y), turned by angle degrees clockwise under the camera, in the colour premul(rgb, a).
      // Its blend mode applies to this quad only, so a run of one texture and mode stays one batch.
      particle: function (token, sx, sy, sw, sh, x, y, angle, pw, ph, rgb, a, mode) {
        if (skip || lost) return;
        const own = token === 0 || token === -1;
        const tex = token === 0 ? gpu.dot : token === -1 ? gpu.streak : token;
        if (!begin(tex, 6, mode)) return;
        const r = angle * DEG;
        const cs = Math.cos(r);
        const sn = Math.sin(r);
        const m = matrix || IDENTITY;
        const ta = m[0] * cs + m[2] * sn;
        const tb = m[1] * cs + m[3] * sn;
        const tc = m[2] * cs - m[0] * sn;
        const td = m[3] * cs - m[1] * sn;
        const e = m[0] * x + m[2] * y + m[4];
        const f = m[1] * x + m[3] * y + m[5];
        const hx = pw / 2;
        const hy = ph / 2;
        const u0 = own ? 0 : sx / tex.w;
        const v0 = own ? 0 : sy / tex.h;
        const u1 = own ? 1 : (sx + sw) / tex.w;
        const v1 = own ? 1 : (sy + sh) / tex.h;
        quad(e - ta * hx - tc * hy, f - tb * hx - td * hy, e + ta * hx - tc * hy, f + tb * hx - td * hy, e + ta * hx + tc * hy, f + tb * hx + td * hy, e - ta * hx + tc * hy, f - tb * hx + td * hy, u0, v0, u1, v1, premul(rgb, a));
      },
      freeImage: function (token) {
        if (token === batchTex) flush();
        if (finals) finals.unregister(token);
        release(token.held);
        token.pixels = null;
        token.bitmap = null;
      },
      // present draws the batch, resolves the multisampled back buffer and blits it to the canvas.
      present: function () {
        if (lost) return;
        flush();
        // After the runner waits for an animation frame, Chromium can present black
        // if RenderWorld or Clear left no batch to flush. Initialize only the discarded
        // canvas before the blits. The persistent back buffer must survive Flip.
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.clear(gl.COLOR_BUFFER_BIT);
        if (gpu.resolve) {
          gl.bindFramebuffer(gl.READ_FRAMEBUFFER, gpu.back);
          gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, gpu.resolve);
          gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
          gl.bindFramebuffer(gl.READ_FRAMEBUFFER, gpu.resolve);
        } else {
          gl.bindFramebuffer(gl.READ_FRAMEBUFFER, gpu.back);
        }
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
        gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
        gl.bindFramebuffer(gl.FRAMEBUFFER, gpu.back);
      },
      // decodeImage is the 2D device's decoder (header check, createImageBitmap, getImageData) on a detached canvas.
      decodeImage: function (bytes, maxSide) {
        if (!decoder) decoder = R.createCanvasDevice(doc.createElement('canvas'));
        return decoder.decodeImage(bytes, maxSide);
      },
      // context is the WebGL2 context an external renderer may use, or null while it is lost (P6 Part 0 §7.1).
      context: function () {
        return lost ? null : gl;
      },
      // beginExternal draws the batch; the caller may then change any GL state. The vertex array is unbound, so the
      // caller's buffer uploads never touch the device's (P6 Part C, CR-C4).
      beginExternal: function () {
        if (lost) return;
        flush();
        gl.bindVertexArray(null);
      },
      // endExternal restores the state the device's draws rely on, so the next 2D draw works unchanged.
      endExternal: function () {
        if (lost) return;
        gl.useProgram(gpu.program);
        gl.bindVertexArray(gpu.vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, gpu.vbo);
        gl.activeTexture(gl.TEXTURE0);
        gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        gl.enable(gl.BLEND);
        gl.blendEquation(gl.FUNC_ADD);
        gl.disable(gl.DEPTH_TEST);
        gl.disable(gl.CULL_FACE);
        gl.disable(gl.SCISSOR_TEST);
        gl.disable(gl.STENCIL_TEST);
        gl.colorMask(true, true, true, true);
        glBlend = -1;
        batchTex = null;
        gl.bindFramebuffer(gl.FRAMEBUFFER, gpu.back);
        gl.viewport(0, 0, w, h);
      },
      // drawLayer draws the WebGLTexture tex (lw x lh, origin bottom-left, display-ready sRGB bytes) over the whole
      // back buffer: no 2D camera, white, blend mode 0, drawn at once. v runs from 1 at the top to 0 at the bottom.
      drawLayer: function (tex, lw, lh) {
        if (lost || !tex) return;
        flush();
        layer.held.tex = tex;
        layer.w = lw;
        layer.h = lh;
        batchTex = layer;
        batchBlend = 0;
        quad(0, 0, w, 0, w, h, 0, h, 0, 1, 1, 0, premul(0xffffff, 1));
        flush();
        layer.held.tex = null;
        batchTex = null;
      },
    };
  }

  // freshCanvas puts a new canvas with the attributes of canvas (class, hidden, tabindex) in its place.
  function freshCanvas(canvas) {
    const fresh = canvas.ownerDocument.createElement('canvas');
    for (const attr of Array.from(canvas.attributes || [])) fresh.setAttribute(attr.name, attr.value);
    if (canvas.parentNode) canvas.replaceWith(fresh);
    return fresh;
  }

  function createGfxDevice(canvas, mode) {
    let target = canvas;
    if (mode !== '2d') {
      const device = createWebGLDevice(target);
      if (device) return { device: device, kind: 'webgl2', canvas: target };
      target = freshCanvas(target);
    }
    return { device: R.createCanvasDevice(target), kind: '2d', canvas: target };
  }

  R.earClip = earClip;
  R.createWebGLDevice = createWebGLDevice;
  R.createGfxDevice = createGfxDevice;
})();
