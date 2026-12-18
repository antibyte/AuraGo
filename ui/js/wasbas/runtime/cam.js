// The camera (plan S1-T11, rows wb_cam.*). The parent owns the device and sends ImageBitmap frames through
// host.camDev.frame; this file keeps them as the live image of gfx2d.js (plan G18) and feeds 3D textures made from it.
(function (R) {
  'use strict';
  const START_W = 640;
  const START_H = 480;
  R.modules.cam = function (host, opts) {
    host.imports.wb_cam = {};
    const def = (name, sig, fn) => R.defineImport(host, 'wb_cam', name, sig, fn);
    let state = 'off';
    let frames = 0;
    let waiters = [];
    let want = null; // the box of the request in flight
    let box = null; // the box the camera is on with

    host.awaiters = host.awaiters || {};

    function post(msg) {
      const send = opts && typeof opts.device === 'function' ? opts.device : host.device;
      if (typeof send === 'function') send(msg);
    }
    function answer(done, value) {
      host.result.i32 = value;
      done(value);
    }
    function live() {
      const g = host.gfx;
      return g && g.liveHandle ? g.images.get(g.liveHandle) : undefined;
    }
    function ensureLive(stmt) {
      return host.gfx.addLiveImage(stmt);
    }
    function drawTexture(im, bmp) {
      const c = im.texCanvas;
      if (c.width !== im.w) c.width = im.w;
      if (c.height !== im.h) c.height = im.h;
      c.getContext('2d').drawImage(bmp, 0, 0, im.w, im.h);
    }

    host.camDev = {
      state(s) {
        state = s === 'on' || s === 'denied' || s === 'unavailable' ? s : 'off';
        const list = waiters;
        waiters = [];
        if (state === 'on') box = want || box;
        else box = null;
        want = null;
        for (const done of list) answer(done, state === 'on' ? -1 : 0);
      },
      frame(bmp, w, h, seq) {
        const im = live();
        if (!im) {
          if (bmp && typeof bmp.close === 'function') bmp.close();
          post({ type: 'wb:cam-ack', seq });
          return;
        }
        if (im.bitmap && im.bitmap !== bmp && typeof im.bitmap.close === 'function') im.bitmap.close();
        im.bitmap = bmp;
        // A texture that holds a bitmap (WebGL) must not keep the one just closed for a context restore.
        if (im.token && im.token.bitmap) im.token.bitmap = bmp;
        if (w !== im.w || h !== im.h) {
          im.w = im.fw = w;
          im.h = im.fh = h;
          im.cols = im.count = 1; // the frame grid of an earlier SetFrames no longer fits
          im.pixels = new Int32Array(w * h);
          if (im.token && typeof im.token.getContext === 'function') {
            im.token.width = w;
            im.token.height = h;
          }
        }
        im.stale = true;
        im.dirty = true;
        frames++;
        if (im.textures && im.textures.length && im.texCanvas) {
          drawTexture(im, bmp);
          for (const tex of im.textures) tex.needsUpdate = true;
        }
        post({ type: 'wb:cam-ack', seq });
      },
    };

    host.awaiters.cam = function (request, done) {
      if (request.op !== 'request') return answer(done, 0);
      if (state === 'on' && box && box.width === request.width && box.height === request.height) return answer(done, -1);
      if (state === 'denied' || state === 'unavailable') return answer(done, 0);
      waiters.push(done);
      want = { width: request.width, height: request.height };
      post({ type: 'wb:device-request', kind: 'cam', width: request.width, height: request.height });
    };
    host.performers.cam = function () {
      host.result.i32 = 0;
    };

    def('request', 'iit', function (width, height, stmt) {
      if (!(width >= 16 && width <= 1280 && height >= 16 && height <= 960)) throw new R.WasBasRuntimeError(5, stmt);
      ensureLive(stmt);
      host.pending = { kind: 'cam', op: 'request', width, height, stmt };
      return 1;
    });
    def('state', '', () => (state === 'on' ? -1 : 0));
    def('off', '', function () {
      post({ type: 'wb:device-release', kind: 'cam' });
      host.camDev.state('off');
    });
    def('image', 't', function (stmt) {
      return ensureLive(stmt);
    });
    def('frame', '', () => frames);
    def('snapshot', 't', function (stmt) {
      const g = host.gfx;
      const im = g.images.get(ensureLive(stmt));
      g.materialize(im);
      const n = im.w * im.h;
      const rgba = new Uint8Array(n * 4);
      for (let i = 0, j = 0; i < n; i++, j += 4) {
        const px = im.pixels[i];
        rgba[j] = (px >> 16) & 255;
        rgba[j + 1] = (px >> 8) & 255;
        rgba[j + 2] = px & 255;
        rgba[j + 3] = 255;
      }
      return g.addImage(im.w, im.h, rgba, stmt);
    });
    def('width', '', () => {
      const im = live();
      return im ? im.w : START_W;
    });
    def('height', '', () => {
      const im = live();
      return im ? im.h : START_H;
    });
  };
})(globalThis.WasBasRuntime);
