// WasBas 2D graphics (P3 Part 0 §7.1, §7.2, §7.5, §7.9). Classic script loaded after core.js and console.js: the
// screen, image and frame state, its checks and the imports of module "wb_gfx", plus the runner's Canvas2D
// device. DOM-free at load time, so Node loads it through vm. Without options.gfxDevice (Node) the imports keep
// only the state of §7.1, §7.2 and §7.5 and draw nothing; with the device (R.createCanvasDevice in the runner)
// they also draw into its back buffer. Flip suspends; host.performers.flip completes it (§7.5): headless at once
// through host.perform(), in the runner with the present time after the animation frame.
(function () {
  'use strict';

  const R = (globalThis.WasBasRuntime = globalThis.WasBasRuntime || {});
  R.modules = R.modules || {};

  const START_W = 640;
  const START_H = 360;
  const LIVE_W = 640; // the live camera image before the first frame
  const LIVE_H = 480;
  const SCREEN_MIN = 16;
  const SIDE_MAX = 2048;
  const IMAGES_MAX = 1024;
  const POLYGON_MAX = 4096;
  const FRAME_DT = 1 / 60;
  const ACC_MAX = 0.25;
  const STEP_EPS = 1e-9;
  const RGB_MASK = 0xffffff;
  const DEG = Math.PI / 180;
  const FLIP_REQUEST = Object.freeze({ kind: 'flip' });
  const BLENDS = ['source-over', 'lighter', 'multiply'];
  const IDENTITY = [1, 0, 0, 1, 0, 0];
  // The Canvas2D device's particle tint cache keeps at most TINTS_MAX canvases and TINT_TEXELS texels (P1-7).
  const TINTS_MAX = 256;
  const TINT_TEXELS = 8 * 1024 * 1024;

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function finite2(a, b) {
    return Number.isFinite(a) && Number.isFinite(b);
  }

  // cameraMatrix is the camera of §7.1 as a canvas matrix [a, b, c, d, e, f]: world (x, y) at the screen centre,
  // scaled by zoom and rotated by angle degrees clockwise.
  function cameraMatrix(cam, w, h) {
    const r = cam.angle * DEG;
    const a = cam.zoom * Math.cos(r);
    const b = cam.zoom * Math.sin(r);
    return [a, b, -b, a, w / 2 - (a * cam.x - b * cam.y), h / 2 - (b * cam.x + a * cam.y)];
  }

  // particleMask returns the alpha mask of a built-in particle image (particles Part 0 contract E, section 7.3) as
  // {w, h, alpha}, alpha a Uint8ClampedArray of w*h bytes, row by row. Kind 0 is the 64 x 64 soft dot, (1 - d)^2
  // inside the unit circle; kind -1 the 64 x 8 streak, (1 - u^2)(1 - v^2). It is pure and builds no canvas, so both
  // devices make their textures from it.
  function particleMask(kind) {
    const w = 64;
    const h = kind === 0 ? 64 : 8;
    const alpha = new Uint8ClampedArray(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (kind === 0) {
          const dx = (x + 0.5 - 32) / 32;
          const dy = (y + 0.5 - 32) / 32;
          const d = Math.sqrt(dx * dx + dy * dy);
          alpha[y * w + x] = Math.round(255 * (d < 1 ? (1 - d) * (1 - d) : 0));
        } else {
          const u = Math.abs(x + 0.5 - 32) / 32;
          const v = Math.abs(y + 0.5 - 4) / 4;
          alpha[y * w + x] = Math.round(255 * Math.max(0, 1 - u * u) * Math.max(0, 1 - v * v));
        }
      }
    }
    return { w: w, h: h, alpha: alpha };
  }

  function installGfx(host, options) {
    const opts = options || {};
    const dev = opts.gfxDevice || null;
    const images = new Map();
    const g = {
      width: START_W,
      height: START_H,
      open: false,
      lineWidth: 1,
      alpha: 1,
      blend: 0,
      textSize: 16,
      camera: null,
      frames: 0,
      dt: FRAME_DT,
      acc: 0,
      fps: 0,
      startMs: host.clockMs,
      runStart: dev ? dev.now() : 0,
      lastFlip: null,
      images: images,
      nextImage: 1,
    };
    host.gfx = g;
    const def = function (name, sig, fn) {
      R.defineImport(host, 'wb_gfx', name, sig, fn);
    };

    function style() {
      if (dev) dev.style(g.alpha, g.blend, g.lineWidth);
    }

    function updateCamera() {
      if (dev) dev.camera(g.camera ? cameraMatrix(g.camera, g.width, g.height) : null);
    }

    function addPixels(w, h, pixels) {
      const id = g.nextImage++;
      images.set(id, { w: w, h: h, pixels: pixels, fw: w, fh: h, cols: 1, count: 1, token: dev ? dev.newImage(w, h) : null, dirty: true });
      return id;
    }

    // sync uploads changed pixels to the device before an image is drawn. A live image with a fresh camera frame
    // uploads the bitmap and keeps its pixels stale until something reads them (materialize).
    function sync(im) {
      if (!im.dirty) return;
      if (im.bitmap && im.stale) dev.uploadBitmap(im.token, im.bitmap, im.w, im.h);
      else dev.upload(im.token, im.pixels, im.w, im.h);
      im.dirty = false;
    }

    // materialize makes the pixel mirror of an image match its latest camera frame. Without a bitmap or a device
    // it does nothing.
    function materialize(im) {
      if (!im.stale) return;
      if (!im.bitmap || !dev) {
        im.stale = false;
        return;
      }
      im.pixels = dev.readBitmap(im.bitmap, im.w, im.h);
      im.stale = false;
    }
    g.materialize = materialize;

    // addLiveImage creates the live camera image (plan G18): 640 x 480, opaque black, the next image handle. It is
    // error 7 at the image limit.
    g.liveHandle = 0;
    g.addLiveImage = function (stmt) {
      if (g.liveHandle !== 0 && images.has(g.liveHandle)) return g.liveHandle;
      if (images.size >= IMAGES_MAX) throw new R.WasBasRuntimeError(7, stmt);
      const id = addPixels(LIVE_W, LIVE_H, new Int32Array(LIVE_W * LIVE_H));
      images.get(id).live = true;
      g.liveHandle = id;
      return id;
    };

    // addImage registers a decoded image for the runner's LoadImage (§7.2, §7.7). rgba is laid out as
    // getImageData returns it; alpha >= 128 is opaque (P3-7). A side outside 1…2048 or missing pixels is
    // error 53, a 1025th live image error 7. It returns the new handle.
    g.addImage = function (w, h, rgba, stmt) {
      if (!(w >= 1 && w <= SIDE_MAX && h >= 1 && h <= SIDE_MAX) || !rgba || rgba.length < w * h * 4) throw new R.WasBasRuntimeError(53, stmt);
      if (images.size >= IMAGES_MAX) throw new R.WasBasRuntimeError(7, stmt);
      const pixels = new Int32Array(w * h);
      for (let i = 0, j = 0; i < pixels.length; i++, j += 4) {
        pixels[i] = rgba[j + 3] >= 128 ? (rgba[j] << 16) | (rgba[j + 1] << 8) | rgba[j + 2] : -1;
      }
      return addPixels(w, h, pixels);
    };

    // The flip performer completes a Flip in the order of §7.5. now is the present time in ms in the runner;
    // host.perform() passes the request object instead, which means headless: the clock advances and the key
    // script runs.
    host.performers.flip = function (now) {
      const headless = typeof now !== 'number';
      if (host.maxFrames > 0 && g.frames === host.maxFrames) throw new R.WasBasFrameLimit();
      g.frames++;
      let dt = FRAME_DT;
      if (headless) {
        host.clockMs += Math.floor((g.frames * 1000) / 60) - Math.floor(((g.frames - 1) * 1000) / 60);
      } else {
        if (g.lastFlip !== null) dt = clamp((now - g.lastFlip) / 1000, 0, ACC_MAX);
        g.lastFlip = now;
      }
      g.dt = dt;
      g.acc = Math.min(g.acc + dt, ACC_MAX);
      if (headless && host.input) host.input.script(g.frames);
    };
    // The headless LoadImage: with an asset loader (host.assetBytes) a file whose header says PNG, GIF, JPEG, WebP or
    // BMP and a side of 1...SIDE_MAX gets an opaque black image of that size (no decoder here, so the pixels are not
    // the file's); anything else, or a size above the limit, raises 53 as a missing asset, before any allocation.
    host.assetPerformers.image = function (request) {
      const bytes = typeof host.assetBytes === 'function' ? host.assetBytes(request.path) : null;
      const size = bytes ? imageHeaderSize(bytes) : null;
      if (!size || !(size.width >= 1 && size.width <= SIDE_MAX && size.height >= 1 && size.height <= SIDE_MAX)) {
        R.assetMissing(host, request);
        return;
      }
      const rgba = new Uint8Array(size.width * size.height * 4);
      for (let i = 3; i < rgba.length; i += 4) rgba[i] = 255;
      host.result.i32 = g.addImage(size.width, size.height, rgba, request.stmt);
    };

    if (dev) {
      dev.resize(g.width, g.height);
      style();
      updateCamera();
    }

    def('screen', 'ii', function (w, h) {
      g.open = true;
      if (!(w >= SCREEN_MIN && w <= SIDE_MAX && h >= SCREEN_MIN && h <= SIDE_MAX)) return 5;
      g.width = w;
      g.height = h;
      if (dev) {
        dev.resize(w, h);
        style();
        updateCamera();
      }
      return 0;
    });
    def('screen_width', '', function () {
      return g.width;
    });
    def('screen_height', '', function () {
      return g.height;
    });
    def('clear', 'i', function (color) {
      g.open = true;
      if (dev) dev.clear(color & RGB_MASK);
    });
    def('pset', 'ddi', function (x, y, color) {
      g.open = true;
      if (dev && finite2(x, y)) dev.pset(Math.floor(x), Math.floor(y), color & RGB_MASK);
    });
    def('line', 'ddddi', function (x1, y1, x2, y2, color) {
      g.open = true;
      if (dev && finite2(x1, y1) && finite2(x2, y2)) dev.line(x1, y1, x2, y2, color & RGB_MASK);
    });
    def('rect', 'ddddii', function (x, y, w, h, color, filled) {
      g.open = true;
      if (dev && finite2(x, y) && finite2(w, h) && w > 0 && h > 0) dev.rect(x, y, w, h, color & RGB_MASK, filled !== 0);
    });
    def('circle', 'dddii', function (x, y, r, color, filled) {
      g.open = true;
      if (dev && finite2(x, y) && Number.isFinite(r) && r > 0) dev.ellipse(x, y, r, r, color & RGB_MASK, filled !== 0);
    });
    def('ellipse', 'ddddii', function (x, y, rx, ry, color, filled) {
      g.open = true;
      if (dev && finite2(x, y) && finite2(rx, ry) && rx > 0 && ry > 0) dev.ellipse(x, y, rx, ry, color & RGB_MASK, filled !== 0);
    });
    def('triangle', 'ddddddii', function (x1, y1, x2, y2, x3, y3, color, filled) {
      g.open = true;
      if (dev && finite2(x1, y1) && finite2(x2, y2) && finite2(x3, y3)) dev.triangle(x1, y1, x2, y2, x3, y3, color & RGB_MASK, filled !== 0);
    });
    def('polygon', 'sii', function (blob, color, filled) {
      g.open = true;
      const xy = R.blob.readPoints(blob, POLYGON_MAX);
      if (!xy) return 5;
      const n = xy.length / 2;
      if (n < 3 || !dev) return 0;
      const xs = new Array(n);
      const ys = new Array(n);
      for (let i = 0; i < n; i++) {
        if (!finite2(xy[2 * i], xy[2 * i + 1])) return 0;
        xs[i] = xy[2 * i];
        ys[i] = xy[2 * i + 1];
      }
      dev.polygon(xs, ys, color & RGB_MASK, filled !== 0);
      return 0;
    });
    def('line_width', 'd', function (w) {
      g.lineWidth = w !== w ? 1 : clamp(w, 0.1, 64);
      style();
    });
    def('set_alpha', 'd', function (a) {
      g.alpha = a !== a ? 1 : clamp(a, 0, 1);
      style();
    });
    def('set_blend', 'i', function (mode) {
      if (mode < 0 || mode > 2) return 5;
      g.blend = mode;
      style();
      return 0;
    });
    def('text_size', 'i', function (px) {
      if (px < 6 || px > 128) return 5;
      g.textSize = px;
      return 0;
    });
    def('draw_text', 'ddsi', function (x, y, text, color) {
      g.open = true;
      if (dev && finite2(x, y)) dev.text(x, y, text, color & RGB_MASK, g.textSize);
    });
    def('camera', 'dddd', function (x, y, zoom, angle) {
      if (!(Number.isFinite(zoom) && zoom > 0)) return 5;
      g.camera = { x: x, y: y, zoom: zoom, angle: angle };
      updateCamera();
      return 0;
    });
    def('camera_off', '', function () {
      g.camera = null;
      updateCamera();
    });
    def('load_image', 'st', function (path, stmt) {
      if (!R.validAssetPath(path)) throw new R.WasBasRuntimeError(52, stmt);
      host.pending = { kind: 'asset', type: 'image', path: path, stmt: stmt };
      return 1;
    });
    def('create_image', 'iit', function (w, h, stmt) {
      if (!(w >= 1 && w <= SIDE_MAX && h >= 1 && h <= SIDE_MAX)) throw new R.WasBasRuntimeError(5, stmt);
      if (images.size >= IMAGES_MAX) throw new R.WasBasRuntimeError(7, stmt);
      return addPixels(w, h, new Int32Array(w * h).fill(-1));
    });
    def('free_image', 'i', function (img) {
      const im = images.get(img);
      if (!im || im.live) return 5;
      images.delete(img);
      if (dev) dev.freeImage(im.token);
      return 0;
    });
    def('image_pixels', 'it', function (img, stmt) {
      const im = images.get(img);
      if (!im) throw new R.WasBasRuntimeError(5, stmt);
      materialize(im);
      return host.writeStr(R.blob.pixels(im.w, im.h, im.pixels));
    });
    def('set_image_pixels', 'is', function (img, blob) {
      const im = images.get(img);
      if (!im) return 5;
      const px = R.blob.readPixels(blob, im.w, im.h);
      if (!px) return 5;
      const data = px.data;
      for (let i = 0; i < data.length; i++) data[i] = data[i] < 0 ? -1 : data[i] & RGB_MASK;
      im.pixels = data;
      im.stale = false;
      im.dirty = true;
      return 0;
    });
    def('image_width', 'it', function (img, stmt) {
      const im = images.get(img);
      if (!im) throw new R.WasBasRuntimeError(5, stmt);
      return im.w;
    });
    def('image_height', 'it', function (img, stmt) {
      const im = images.get(img);
      if (!im) throw new R.WasBasRuntimeError(5, stmt);
      return im.h;
    });
    function sheet(img, stmt) {
      const im = images.get(img);
      if (!im) throw new R.WasBasRuntimeError(5, stmt);
      return im;
    }
    def('frame_width', 'it', (img, stmt) => sheet(img, stmt).fw);
    def('frame_height', 'it', (img, stmt) => sheet(img, stmt).fh);
    def('frame_count', 'it', (img, stmt) => sheet(img, stmt).count);
    def('draw_sprite_quad', 'iddddddddi', function (img, ax, ay, bx, by, cx, cy, dx, dy, frame) {
      g.open = true;
      const im = images.get(img);
      if (!im || frame < 0 || frame >= im.count) return 5;
      if (dev && finite2(ax, ay) && finite2(bx, by) && finite2(cx, cy) && finite2(dx, dy)) {
        sync(im);
        dev.spriteQuad(im.token, (frame % im.cols) * im.fw, Math.floor(frame / im.cols) * im.fh,
          im.fw, im.fh, ax, ay, bx, by, cx, cy, dx, dy);
      }
      return 0;
    });
    def('set_frames', 'iii', function (img, fw, fh) {
      const im = images.get(img);
      if (!im || fw < 1 || fw > im.w || fh < 1 || fh > im.h) return 5;
      im.fw = fw;
      im.fh = fh;
      im.cols = Math.floor(im.w / fw);
      im.count = im.cols * Math.floor(im.h / fh);
      return 0;
    });
    def('draw_image', 'idd', function (img, x, y) {
      g.open = true;
      const im = images.get(img);
      if (!im) return 5;
      if (dev && finite2(x, y)) {
        sync(im);
        dev.drawImage(im.token, x, y);
      }
      return 0;
    });
    def('draw_image_rect', 'idddd', function (img, x, y, w, h) {
      g.open = true;
      const im = images.get(img);
      if (!im) return 5;
      if (dev && finite2(x, y) && finite2(w, h) && w > 0 && h > 0) {
        sync(im);
        dev.drawImageRect(im.token, x, y, w, h);
      }
      return 0;
    });
    def('draw_sprite', 'iddddi', function (img, x, y, angle, scale, frame) {
      g.open = true;
      const im = images.get(img);
      if (!im || frame < 0 || frame >= im.count) return 5;
      if (dev) {
        sync(im);
        dev.sprite(im.token, (frame % im.cols) * im.fw, Math.floor(frame / im.cols) * im.fh, im.fw, im.fh, x, y, angle, scale);
      }
      return 0;
    });
    // draw_particle draws one particle (particles Part 0 contract E): image 0 is the soft dot, -1 the streak (frame
    // 0 only), else a frame of a live image. alpha is clamped to 0-1 and multiplied by SetAlpha; blend 0-2 applies
    // to this draw only. A bad blend, image or frame gives 5; the call opens the screen either way.
    def('draw_particle', 'iddddiidi', function (img, x, y, angle, size, frame, rgb, alpha, blend) {
      g.open = true;
      if (blend !== 0 && blend !== 1 && blend !== 2) return 5;
      let im = null;
      if (img === 0 || img === -1) {
        if (frame !== 0) return 5;
      } else {
        im = images.get(img);
        if (!im || frame < 0 || frame >= im.count) return 5;
      }
      if (!dev) return 0;
      const a = (alpha > 0 ? Math.min(alpha, 1) : 0) * g.alpha;
      if (!(a > 0) || !finite2(x, y) || !Number.isFinite(angle) || !(size > 0 && size < Infinity)) return 0;
      if (im) {
        sync(im);
        dev.particle(im.token, (frame % im.cols) * im.fw, Math.floor(frame / im.cols) * im.fh, im.fw, im.fh, x, y, angle, size, size * im.fh / im.fw, rgb & RGB_MASK, a, blend);
      } else {
        dev.particle(img, 0, 0, 0, 0, x, y, angle, size, img === 0 ? size : Math.max(1, size / 8), rgb & RGB_MASK, a, blend);
      }
      return 0;
    });
    def('set_pixel', 'iiii', function (img, x, y, color) {
      const im = images.get(img);
      if (!im) return 5;
      if (x >= 0 && x < im.w && y >= 0 && y < im.h) {
        materialize(im);
        im.pixels[y * im.w + x] = color < 0 ? -1 : color & RGB_MASK;
        im.dirty = true;
      }
      return 0;
    });
    def('get_pixel', 'iiit', function (img, x, y, stmt) {
      const im = images.get(img);
      if (!im) throw new R.WasBasRuntimeError(5, stmt);
      if (x < 0 || x >= im.w || y < 0 || y >= im.h) return -1;
      materialize(im);
      return im.pixels[y * im.w + x];
    });
    def('flip', '', function () {
      host.pending = FLIP_REQUEST;
      return 1;
    });
    def('set_fps', 'i', function (n) {
      if (n < 0 || n > 1000) return 5;
      g.fps = n;
      return 0;
    });
    def('delta_time', '', function () {
      return g.dt;
    });
    def('fixed_step', 'dt', function (step, stmt) {
      if (!(Number.isFinite(step) && step > 0)) throw new R.WasBasRuntimeError(5, stmt);
      if (g.acc + STEP_EPS >= step) {
        g.acc -= step;
        return -1;
      }
      return 0;
    });
    def('simd_active', '', function () {
      return host.exports && host.exports.wb_simd && host.exports.wb_simd.value === -1 ? -1 : 0;
    });
    def('millisecs', '', function () {
      return (dev ? Math.floor(dev.now() - g.runStart) : host.clockMs - g.startMs) | 0;
    });
  }

  // createCanvasDevice(canvas) is the runner's Canvas2D device (P3-2, P3-5). Drawing goes to an off-screen back
  // buffer of the screen size; present() copies it to canvas, which CSS scales to the viewport. Images are
  // canvases filled from the binary-alpha pixels (P3-7). A sprite sets its own transform; the next drawing call
  // restores the camera. A particle also sets its own alpha, blend and smoothing (styleDirty); the next ordinary
  // draw restores the program's style (restyle). Browser only: Node never calls it.
  function createCanvasDevice(canvas) {
    const doc = canvas.ownerDocument;
    const back = doc.createElement('canvas');
    const ctx = back.getContext('2d');
    const view = canvas.getContext('2d');
    let w = START_W;
    let h = START_H;
    let alpha = 1;
    let blend = 0;
    let lineWidth = 1;
    let matrix = null;
    let skip = false;
    let worldSet = false;
    let fillRgb = -1;
    let strokeRgb = -1;
    let font = '';
    let scratch = null;
    // Particle state (particles Part 0 contract E, P1-7), filled by the first particle call (tint): the white masks,
    // the tint cache (Map insertion order is the LRU order) and its texel sum, the image versions (bump) and the
    // draw source tint picks. styleDirty is set while a particle's alpha, blend and smoothing (pAlpha, pBlend,
    // pSmooth) are on ctx.
    let dotMask = null;
    let streakMask = null;
    let tints = null;
    let tintTexels = 0;
    let marks = null;
    let nextMark = 1;
    let tintSrc = null;
    let tintX = 0;
    let tintY = 0;
    let tintW = 0;
    let tintH = 0;
    let styleDirty = false;
    let pAlpha = -1;
    let pBlend = -1;
    let pSmooth = false;

    function css(rgb) {
      return '#' + (0x1000000 | rgb).toString(16).slice(1);
    }

    function fill(rgb) {
      if (rgb === fillRgb) return;
      fillRgb = rgb;
      ctx.fillStyle = css(rgb);
    }

    function stroke(rgb) {
      if (rgb === strokeRgb) return;
      strokeRgb = rgb;
      ctx.strokeStyle = css(rgb);
    }

    // applyStyle sets the program's alpha, blend and line width, turns smoothing off and clears styleDirty: after it
    // the context holds the program's style, whatever particles set before (change request 1 of particles Part 1).
    function applyStyle() {
      ctx.globalAlpha = alpha;
      ctx.globalCompositeOperation = BLENDS[blend];
      ctx.lineWidth = lineWidth;
      ctx.imageSmoothingEnabled = false;
      styleDirty = false;
    }

    // restyle puts the program's style back when a particle changed it.
    function restyle() {
      if (styleDirty) applyStyle();
    }

    // bump retires every tinted copy of the image canvas c: its pixels changed or it was freed.
    function bump(c) {
      const mk = marks && marks.get(c);
      if (mk) mk.ver++;
    }

    // maskCanvas draws the built-in particle mask of kind (particleMask) white into a new canvas.
    function maskCanvas(kind) {
      const mk = particleMask(kind);
      const c = doc.createElement('canvas');
      c.width = mk.w;
      c.height = mk.h;
      const mc = c.getContext('2d');
      const data = mc.createImageData(mk.w, mk.h);
      const d = data.data;
      d.fill(255);
      for (let i = 0; i < mk.alpha.length; i++) d[4 * i + 3] = mk.alpha[i];
      mc.putImageData(data, 0, 0);
      return c;
    }

    // tint leaves in tintSrc and (tintX, tintY, tintW, tintH) what a particle draws. White, after quantizing to 5
    // bits per channel, skips the cache: the white mask or the frame itself. Any other colour uses the LRU tint
    // cache, keyed by image identity and version, frame and colour: a mask is coloured with source-in, an image
    // frame with multiply and then destination-in with the frame, which keeps its binary alpha. Evicted canvases
    // are reused. The first call creates the masks and the cache.
    function tint(token, sx, sy, sw, sh, rgb) {
      if (!tints) {
        tints = new Map();
        marks = new WeakMap();
        dotMask = maskCanvas(0);
        streakMask = maskCanvas(-1);
      }
      const own = token === 0 || token === -1;
      const src = token === 0 ? dotMask : token === -1 ? streakMask : token;
      const q = (rgb & 0xf8f8f8) | ((rgb >> 5) & 0x070707);
      if (q === RGB_MASK) {
        tintSrc = src;
        tintX = own ? 0 : sx;
        tintY = own ? 0 : sy;
        tintW = own ? src.width : sw;
        tintH = own ? src.height : sh;
        return;
      }
      let key = (token === 0 ? 0 : 0x1000000) + q;
      if (!own) {
        let mk = marks.get(token);
        if (!mk) {
          mk = { id: nextMark++, ver: 0 };
          marks.set(token, mk);
        }
        key = mk.id + ':' + mk.ver + ':' + sx + ',' + sy + ',' + sw + ',' + sh + ':' + q;
      }
      let c = tints.get(key);
      if (c) {
        tints.delete(key);
      } else {
        const tw = own ? src.width : sw;
        const th = own ? src.height : sh;
        while (tints.size > 0 && (tints.size >= TINTS_MAX || tintTexels + tw * th > TINT_TEXELS)) {
          const oldest = tints.keys().next().value;
          const old = tints.get(oldest);
          tints.delete(oldest);
          tintTexels -= old.width * old.height;
          if (c) c.width = 0;
          c = old;
        }
        if (!c) c = doc.createElement('canvas');
        c.width = tw;
        c.height = th;
        tintTexels += tw * th;
        const tc = c.getContext('2d');
        tc.drawImage(src, own ? 0 : sx, own ? 0 : sy, tw, th, 0, 0, tw, th);
        tc.globalCompositeOperation = own ? 'source-in' : 'multiply';
        tc.fillStyle = css(q);
        tc.fillRect(0, 0, tw, th);
        if (!own) {
          tc.globalCompositeOperation = 'destination-in';
          tc.drawImage(src, sx, sy, sw, sh, 0, 0, sw, sh);
        }
      }
      tints.set(key, c);
      tintSrc = c;
      tintX = 0;
      tintY = 0;
      tintW = c.width;
      tintH = c.height;
    }

    // world restores the program's style after particles and the camera transform after a sprite or particle;
    // false means a camera with a non-finite entry, which draws nothing.
    function world() {
      restyle();
      if (skip) return false;
      if (!worldSet) {
        const m = matrix || IDENTITY;
        ctx.setTransform(m[0], m[1], m[2], m[3], m[4], m[5]);
        worldSet = true;
      }
      return true;
    }

    function shape(rgb, filled) {
      if (filled) {
        fill(rgb);
        ctx.fill();
      } else {
        stroke(rgb);
        ctx.stroke();
      }
    }

    return {
      now: function () {
        return performance.now();
      },
      // resize sets the back buffer and the canvas to nw × nh, which resets both contexts, and clears to black.
      resize: function (nw, nh) {
        w = nw;
        h = nh;
        back.width = w;
        back.height = h;
        canvas.width = w;
        canvas.height = h;
        fillRgb = -1;
        strokeRgb = -1;
        font = '';
        worldSet = false;
        ctx.imageSmoothingEnabled = false;
        ctx.textBaseline = 'top';
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, w, h);
        applyStyle();
        view.imageSmoothingEnabled = false;
        view.globalCompositeOperation = 'copy';
      },
      style: function (a, b, lw) {
        alpha = a;
        blend = b;
        lineWidth = lw;
        applyStyle();
      },
      camera: function (m) {
        matrix = m;
        skip = m !== null && !m.every(Number.isFinite);
        worldSet = false;
      },
      clear: function (rgb) {
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';
        ctx.fillStyle = css(rgb);
        ctx.fillRect(0, 0, w, h);
        ctx.restore();
      },
      pset: function (x, y, rgb) {
        if (!world()) return;
        fill(rgb);
        ctx.fillRect(x, y, 1, 1);
      },
      line: function (x1, y1, x2, y2, rgb) {
        if (!world()) return;
        stroke(rgb);
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      },
      rect: function (x, y, rw, rh, rgb, filled) {
        if (!world()) return;
        if (filled) {
          fill(rgb);
          ctx.fillRect(x, y, rw, rh);
        } else {
          stroke(rgb);
          ctx.strokeRect(x, y, rw, rh);
        }
      },
      ellipse: function (x, y, rx, ry, rgb, filled) {
        if (!world()) return;
        ctx.beginPath();
        ctx.ellipse(x, y, rx, ry, 0, 0, 2 * Math.PI);
        shape(rgb, filled);
      },
      triangle: function (x1, y1, x2, y2, x3, y3, rgb, filled) {
        if (!world()) return;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.lineTo(x3, y3);
        ctx.closePath();
        shape(rgb, filled);
      },
      // text draws with the generic monospace family at size pixels, baseline top (P3-6).
      text: function (x, y, text, rgb, size) {
        if (!world()) return;
        const f = size + 'px monospace';
        if (f !== font) {
          font = f;
          ctx.font = f;
        }
        fill(rgb);
        ctx.fillText(text, x, y);
      },
      newImage: function (iw, ih) {
        const c = doc.createElement('canvas');
        c.width = iw;
        c.height = ih;
        return c;
      },
      // upload writes the pixels (RGB or -1) into the image canvas: opaque or fully transparent.
      upload: function (c, pixels, iw, ih) {
        bump(c);
        const x = c.getContext('2d');
        const data = x.createImageData(iw, ih);
        const d = data.data;
        for (let i = 0, j = 0; i < pixels.length; i++, j += 4) {
          const p = pixels[i];
          if (p < 0) continue;
          d[j] = (p >> 16) & 255;
          d[j + 1] = (p >> 8) & 255;
          d[j + 2] = p & 255;
          d[j + 3] = 255;
        }
        x.putImageData(data, 0, 0);
      },
      drawImage: function (c, x, y) {
        if (!world()) return;
        ctx.drawImage(c, x, y);
      },
      // drawImageRect draws the whole image c scaled into the rectangle (x, y, rw, rh) under the camera.
      drawImageRect: function (c, x, y, rw, rh) {
        if (!world()) return;
        ctx.drawImage(c, x, y, rw, rh);
      },
      // polygon fills (nonzero rule) or strokes the closed path through (xs[i], ys[i]) under the camera.
      polygon: function (xs, ys, rgb, filled) {
        if (!world()) return;
        ctx.beginPath();
        ctx.moveTo(xs[0], ys[0]);
        for (let i = 1; i < xs.length; i++) ctx.lineTo(xs[i], ys[i]);
        ctx.closePath();
        if (filled) {
          fill(rgb);
          ctx.fill('nonzero');
        } else {
          stroke(rgb);
          ctx.stroke();
        }
      },
      // uploadBitmap paints a camera frame into the image canvas, scaled to iw x ih.
      uploadBitmap: function (c, bitmap, iw, ih) {
        bump(c);
        const x = c.getContext('2d');
        x.globalCompositeOperation = 'copy';
        x.drawImage(bitmap, 0, 0, iw, ih);
        x.globalCompositeOperation = 'source-over';
      },
      // readBitmap returns the pixels (RGB) of a frame scaled to iw x ih.
      readBitmap: function (bitmap, iw, ih) {
        if (!scratch) scratch = doc.createElement('canvas');
        scratch.width = iw;
        scratch.height = ih;
        const x = scratch.getContext('2d', { willReadFrequently: true });
        x.imageSmoothingEnabled = false;
        x.globalCompositeOperation = 'copy';
        x.drawImage(bitmap, 0, 0, iw, ih);
        const d = x.getImageData(0, 0, iw, ih).data;
        const out = new Int32Array(iw * ih);
        for (let i = 0, j = 0; i < out.length; i++, j += 4) out[i] = (d[j] << 16) | (d[j + 1] << 8) | d[j + 2];
        return out;
      },
      // Match the A-C diagonal and UVs used by WebGL and Sprite2D.Hits.
      // Keep ordinary rotation, scale and shear on a single unclipped blit.
      spriteQuad: function (image, sx, sy, sw, sh, ax, ay, bx, by, cx, cy, dx, dy) {
        if (!world()) return;
        function blit(ux, uy, vx, vy, side) {
          if (ux * vy === uy * vx) return;
          ctx.save();
          if (side) {
            ctx.beginPath();
            ctx.moveTo(ax, ay);
            ctx.lineTo(side === 1 ? bx : dx, side === 1 ? by : dy);
            ctx.lineTo(cx, cy);
            ctx.closePath();
            ctx.clip();
          }
          ctx.transform(ux / sw, uy / sw, vx / sh, vy / sh, ax, ay);
          ctx.drawImage(image, sx, sy, sw, sh, 0, 0, sw, sh);
          ctx.restore();
        }
        if (Math.abs(ax + cx - bx - dx) + Math.abs(ay + cy - by - dy) < 1e-8) {
          blit(bx - ax, by - ay, dx - ax, dy - ay, 0);
        } else {
          blit(bx - ax, by - ay, cx - bx, cy - by, 1);
          blit(cx - dx, cy - dy, dx - ax, dy - ay, 2);
        }
      },
      // sprite draws the frame (sx, sy, sw, sh) of c centred on (x, y), rotated by angle degrees clockwise and
      // scaled by scale, under the camera: one setTransform and one drawImage, no allocation.
      sprite: function (c, sx, sy, sw, sh, x, y, angle, scale) {
        if (skip || !(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(angle) && Number.isFinite(scale) && scale > 0)) return;
        restyle();
        const r = angle * DEG;
        const cs = Math.cos(r) * scale;
        const sn = Math.sin(r) * scale;
        const m = matrix || IDENTITY;
        ctx.setTransform(m[0] * cs + m[2] * sn, m[1] * cs + m[3] * sn, m[2] * cs - m[0] * sn, m[3] * cs - m[1] * sn, m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]);
        worldSet = false;
        ctx.drawImage(c, sx, sy, sw, sh, -sw / 2, -sh / 2, sw, sh);
      },
      effect: function (kind, x, y, pw, ph, angle, t, rgb, a) {
        if (skip) return;
        if (kind >= 28) {
          const lens = R.distortionLens(matrix || IDENTITY, w, h, kind, x, y, pw, ph, angle, t, a);
          if (lens) R.distortCanvas(ctx, lens);
          return;
        }
        ctx.save();
        ctx.setTransform(...(matrix || IDENTITY));
        ctx.translate(x, y);
        ctx.rotate(angle * DEG);
        ctx.scale(pw / 2, ph / 2);
        ctx.globalAlpha = Math.min(1, a);
        ctx.globalCompositeOperation = 'lighter';
        R.canvasEffect(ctx, kind, t, rgb);
        ctx.restore();
      },
      // particle draws one particle (particles Part 0 contract E): the mask or frame that tint picks, as a pw x ph
      // world rectangle centred on (x, y) and turned by angle degrees clockwise under the camera, at the final alpha
      // a in blend mode mode. Alpha, blend and smoothing (on for the built-ins) change only when they differ from the
      // last particle's; styleDirty makes the next ordinary draw restore the program's style.
      particle: function (token, sx, sy, sw, sh, x, y, angle, pw, ph, rgb, a, mode) {
        if (skip) return;
        tint(token, sx, sy, sw, sh, rgb);
        const smooth = token === 0 || token === -1;
        if (!styleDirty || a !== pAlpha) {
          ctx.globalAlpha = a;
          pAlpha = a;
        }
        if (!styleDirty || mode !== pBlend) {
          ctx.globalCompositeOperation = BLENDS[mode];
          pBlend = mode;
        }
        if (!styleDirty || smooth !== pSmooth) {
          ctx.imageSmoothingEnabled = smooth;
          pSmooth = smooth;
        }
        styleDirty = true;
        const r = angle * DEG;
        const cs = Math.cos(r);
        const sn = Math.sin(r);
        const m = matrix || IDENTITY;
        ctx.setTransform(m[0] * cs + m[2] * sn, m[1] * cs + m[3] * sn, m[2] * cs - m[0] * sn, m[3] * cs - m[1] * sn, m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]);
        worldSet = false;
        ctx.drawImage(tintSrc, tintX, tintY, tintW, tintH, -pw / 2, -ph / 2, pw, ph);
      },
      freeImage: function (c) {
        bump(c);
        c.width = 0;
        c.height = 0;
      },
      present: function () {
        view.drawImage(back, 0, 0);
      },
      // decodeImage turns asset bytes into {width, height, data} with data as getImageData returns it, or data
      // null for a side over 2048 (P3-10), judged from the header before any decode. A failed decode rejects.
      // maxSide (3D textures pass 4096) replaces the 2048 limit.
      decodeImage: function (bytes, maxSide) {
        const limit = maxSide > 0 ? maxSide : SIDE_MAX;
        const size = imageHeaderSize(bytes);
        if (!size) return Promise.reject(new Error('unknown image header'));
        if (size.width < 1 || size.height < 1 || size.width > limit || size.height > limit) return Promise.resolve({ width: size.width, height: size.height, data: null });
        return createImageBitmap(new Blob([bytes]), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }).then(function (bitmap) {
          const iw = bitmap.width;
          const ih = bitmap.height;
          if (iw < 1 || ih < 1 || iw > limit || ih > limit) {
            bitmap.close();
            return { width: iw, height: ih, data: null };
          }
          const c = doc.createElement('canvas');
          c.width = iw;
          c.height = ih;
          const x = c.getContext('2d', { willReadFrequently: true });
          x.drawImage(bitmap, 0, 0);
          bitmap.close();
          const data = x.getImageData(0, 0, iw, ih).data;
          c.width = 0;
          c.height = 0;
          return { width: iw, height: ih, data: data };
        });
      },
    };
  }

  // imageHeaderSize reads the pixel size from the header bytes only (PNG, GIF, JPEG, WebP, BMP), so the browser
  // never decodes a file before its size is known. It returns {width, height}, or null for an unknown or truncated header.
  function imageHeaderSize(input) {
    const b = input instanceof Uint8Array ? input : new Uint8Array(input);
    const n = b.length;
    const be16 = function (i) {
      return (b[i] << 8) | b[i + 1];
    };
    const le16 = function (i) {
      return b[i] | (b[i + 1] << 8);
    };
    const le24 = function (i) {
      return b[i] | (b[i + 1] << 8) | (b[i + 2] << 16);
    };
    const le32 = function (i) {
      return (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0;
    };
    const tag = function (i, s) {
      for (let k = 0; k < s.length; k++) if (b[i + k] !== s.charCodeAt(k)) return false;
      return true;
    };
    if (n >= 24 && b[0] === 0x89 && tag(1, 'PNG') && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a && tag(12, 'IHDR')) {
      return { width: ((b[16] << 24) | (b[17] << 16) | (b[18] << 8) | b[19]) >>> 0, height: ((b[20] << 24) | (b[21] << 16) | (b[22] << 8) | b[23]) >>> 0 };
    }
    if (n >= 10 && (tag(0, 'GIF87a') || tag(0, 'GIF89a'))) return { width: le16(6), height: le16(8) };
    if (n >= 4 && b[0] === 0xff && b[1] === 0xd8) {
      let i = 2;
      while (i + 4 <= n) {
        if (b[i] !== 0xff) return null;
        const m = b[i + 1];
        if (m === 0xff) {
          i++;
          continue;
        }
        if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) {
          i += 2;
          continue;
        }
        if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
          if (i + 9 > n) return null;
          return { width: be16(i + 7), height: be16(i + 5) };
        }
        if (m === 0xd9 || m === 0xda) return null;
        i += 2 + be16(i + 2);
      }
      return null;
    }
    if (n >= 16 && tag(0, 'RIFF') && tag(8, 'WEBP')) {
      if (tag(12, 'VP8 ')) {
        if (n < 30 || b[23] !== 0x9d || b[24] !== 0x01 || b[25] !== 0x2a) return null;
        return { width: le16(26) & 0x3fff, height: le16(28) & 0x3fff };
      }
      if (tag(12, 'VP8L')) {
        if (n < 25 || b[20] !== 0x2f) return null;
        const bits = le32(21);
        return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
      }
      if (tag(12, 'VP8X')) {
        if (n < 30) return null;
        return { width: le24(24) + 1, height: le24(27) + 1 };
      }
      return null;
    }
    if (n >= 26 && b[0] === 0x42 && b[1] === 0x4d) {
      const w = le32(18) | 0;
      const h = le32(22) | 0;
      return { width: Math.abs(w), height: Math.abs(h) };
    }
    return null;
  }

  R.imageHeaderSize = imageHeaderSize;
  R.particleMask = particleMask;
  R.createCanvasDevice = createCanvasDevice;
  R.modules.gfx2d = installGfx;
})();
