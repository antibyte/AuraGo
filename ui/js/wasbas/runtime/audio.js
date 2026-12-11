// WasBas sound (P3 Part 0 §7.3, §7.9). Classic script loaded after core.js, console.js, gfx2d.js and input.js:
// the sound handles, the checks and the 6 imports of module "wb_snd", plus the runner's Web Audio device.
// DOM-free at load time, so Node loads it through vm. Without options.audioDevice (Node) the imports keep
// handles and validation only. With the device, effects play on up to 32 voices (a new one stops the oldest)
// and tones queue behind each other without blocking (P3-17).
(function () {
  'use strict';

  const R = (globalThis.WasBasRuntime = globalThis.WasBasRuntime || {});
  R.modules = R.modules || {};

  const VOICES_MAX = 32;
  const TONE_GAIN = 0.15;
  const RAMP_S = 0.005;
  const BLOCKED_AFTER_MS = 250;
  const SOUND_SECONDS_MAX = 120;
  const SOUND_PROBE_TIMEOUT_MS = 10000;
  const WAVES = ['square', 'triangle', 'sine', 'sawtooth'];

  function clampOr(v, lo, hi, fallback) {
    return v !== v ? fallback : v < lo ? lo : v > hi ? hi : v;
  }

  // soundDuration reads the length from the container only, through an <audio> element, so a highly compressed
  // long sound is refused before decodeAudioData expands it into memory. It rejects on an unreadable file.
  function soundDuration(bytes) {
    return new Promise(function (resolve, reject) {
      const el = document.createElement('audio');
      el.preload = 'metadata';
      const url = URL.createObjectURL(new Blob([bytes]));
      let timer = 0;
      const done = function (duration, err) {
        clearTimeout(timer);
        el.onloadedmetadata = null;
        el.onerror = null;
        el.removeAttribute('src');
        el.load();
        URL.revokeObjectURL(url);
        if (err) reject(err);
        else resolve(duration);
      };
      el.onloadedmetadata = function () {
        done(el.duration, null);
      };
      el.onerror = function () {
        done(0, new Error('sound metadata failed'));
      };
      timer = setTimeout(function () {
        done(0, new Error('sound metadata timeout'));
      }, SOUND_PROBE_TIMEOUT_MS);
      el.src = url;
    });
  }

  function installAudio(host, options) {
    const opts = options || {};
    const dev = opts.audioDevice || null;
    const sounds = new Map();
    const s = { sounds: sounds, nextSound: 1, used: false, listener: 0 };
    host.snd = s;
    const def = function (name, sig, fn) {
      R.defineImport(host, 'wb_snd', name, sig, fn);
    };

    // wake marks the run as using sound and starts the audio context on the first sound call (P3-18).
    function wake() {
      s.used = true;
      if (dev) dev.start();
    }

    // addSound registers a decoded sound for the runner's LoadSound and returns the new handle (null buffer:
    // the runner has no audio device, so the sound is silent).
    s.addSound = function (buffer) {
      const id = s.nextSound++;
      sounds.set(id, { buffer: buffer || null });
      return id;
    };
    // The headless LoadSound (P6 Part 0 §4.2): with an asset loader (host.assetBytes) a sound that exists gets a
    // silent handle, as Go's LoadSound with an asset loader does; otherwise the fetch raises 53.
    host.assetPerformers.sound = function (request) {
      const bytes = typeof host.assetBytes === 'function' ? host.assetBytes(request.path) : null;
      if (!bytes) {
        R.assetMissing(host, request);
        return;
      }
      host.result.i32 = s.addSound(null);
    };

    def('load_sound', 'st', function (path, stmt) {
      if (!R.validAssetPath(path)) throw new R.WasBasRuntimeError(52, stmt);
      host.pending = { kind: 'asset', type: 'sound', path: path, stmt: stmt };
      return 1;
    });
    def('play_sound', 'iddd', function (snd, volume, pan, pitch) {
      const sound = sounds.get(snd);
      if (!sound) return 5;
      wake();
      if (dev) dev.play(sound.buffer, clampOr(volume, 0, 4, 1), clampOr(pan, -1, 1, 0), clampOr(pitch, 0.25, 4, 1), snd);
      return 0;
    });
    def('stop_sound', 'i', function (snd) {
      if (!sounds.has(snd)) return 5;
      if (dev) dev.stopOwner(snd);
      return 0;
    });
    def('free_sound', 'i', function (snd) {
      if (!sounds.has(snd)) return 5;
      if (dev) dev.stopOwner(snd);
      sounds.delete(snd);
      return 0;
    });
    def('tone', 'dii', function (freq, ms, wave) {
      if (!(freq === 0 || (freq >= 20 && freq <= 20000)) || ms < 1 || ms > 10000 || wave < 0 || wave > 3) return 5;
      wake();
      if (dev) dev.tone(freq, ms, wave);
      return 0;
    });
    def('beep', '', function () {
      wake();
      if (dev) dev.tone(800, 250, 0);
    });

    // Positional voices (P6 Part 0 §5.3, Part B contract B.7). An entity is live while the 3D scene holds its handle;
    // host.g3d is never created here. D2 places the voices in RenderWorld through s.spatial.
    function liveEntity(h) {
      return !!host.g3d && host.g3d.entities.has(h);
    }
    // freeEntity stops the looping voices of a freed entity (called by gfx3d-scene.js; D2 adds dev.stopEntity).
    s.freeEntity = function (h) {
      if (dev && typeof dev.stopEntity === 'function') dev.stopEntity(h);
    };
    def('emit_sound', 'iiddit', function (snd, h, volume, pitch, looped, stmt) {
      const sound = sounds.get(snd);
      if (!sound || !liveEntity(h)) throw new R.WasBasRuntimeError(5, stmt);
      wake();
      if (dev) dev.play(sound.buffer, clampOr(volume, 0, 4, 1), 0, clampOr(pitch, 0.25, 4, 1), snd, { entity: h, loop: looped !== 0 });
    });
    def('sound_listener', 'it', function (h, stmt) {
      if (h !== 0 && !liveEntity(h)) throw new R.WasBasRuntimeError(5, stmt);
      s.listener = h;
    });
  }

  // createAudioDevice() is the runner's Web Audio device, or null without Web Audio. The context is created on
  // first use. A fresh context reports "suspended" until it starts, so blocked() is true only while it is still
  // suspended BLOCKED_AFTER_MS after its creation; resume() (a key or pointer press in the runner) resumes it.
  // reset() stops every voice and tone. Browser only: Node never calls it.
  function createAudioDevice() {
    const Ctx = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (typeof Ctx !== 'function') return null;
    let ctx = null;
    let master = null;
    let createdAt = 0;
    let toneEnd = 0;
    const voices = [];
    const tones = [];

    function ensure() {
      if (ctx) return;
      ctx = new Ctx();
      master = ctx.createGain();
      master.connect(ctx.destination);
      createdAt = performance.now();
    }

    function resumeContext() {
      if (ctx && ctx.state === 'suspended') ctx.resume().catch(function () {});
    }

    function remove(list, item) {
      const i = list.indexOf(item);
      if (i >= 0) list.splice(i, 1);
    }

    function stopNode(node) {
      try {
        node.stop();
      } catch (err) {
        // Not started or already stopped.
      }
    }

    function stopVoice(voice) {
      remove(voices, voice);
      stopNode(voice.src);
    }

    return {
      start: function () {
        ensure();
        resumeContext();
      },
      blocked: function () {
        return ctx !== null && ctx.state === 'suspended' && performance.now() - createdAt >= BLOCKED_AFTER_MS;
      },
      resume: resumeContext,
      decodeSound: function (bytes) {
        ensure();
        return soundDuration(bytes).then(function (seconds) {
          if (!isFinite(seconds) || seconds <= 0 || seconds > SOUND_SECONDS_MAX) throw new Error('sound length out of range');
          return ctx.decodeAudioData(bytes);
        });
      },
      play: function (buffer, volume, pan, pitch, owner) {
        if (!buffer) return;
        ensure();
        if (voices.length >= VOICES_MAX) stopVoice(voices[0]);
        const src = ctx.createBufferSource();
        src.buffer = buffer;
        src.playbackRate.value = pitch;
        const gain = ctx.createGain();
        gain.gain.value = volume;
        src.connect(gain);
        if (typeof ctx.createStereoPanner === 'function') {
          const panner = ctx.createStereoPanner();
          panner.pan.value = pan;
          gain.connect(panner);
          panner.connect(master);
        } else {
          gain.connect(master);
        }
        const voice = { src: src, owner: owner };
        voices.push(voice);
        src.onended = function () {
          remove(voices, voice);
        };
        src.start();
      },
      stopOwner: function (owner) {
        for (const voice of voices.slice()) if (voice.owner === owner) stopVoice(voice);
      },
      // tone queues freq Hz for ms milliseconds behind the previous tone (or now); freq 0 is a rest.
      tone: function (freq, ms, wave) {
        ensure();
        const t0 = Math.max(ctx.currentTime, toneEnd);
        const t1 = t0 + ms / 1000;
        toneEnd = t1;
        if (freq <= 0) return;
        const ramp = Math.min(RAMP_S, (t1 - t0) / 4);
        const osc = ctx.createOscillator();
        osc.type = WAVES[wave];
        osc.frequency.value = freq;
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0, t0);
        gain.gain.linearRampToValueAtTime(TONE_GAIN, t0 + ramp);
        gain.gain.setValueAtTime(TONE_GAIN, t1 - ramp);
        gain.gain.linearRampToValueAtTime(0, t1);
        osc.connect(gain);
        gain.connect(master);
        tones.push(osc);
        osc.onended = function () {
          remove(tones, osc);
        };
        osc.start(t0);
        osc.stop(t1);
      },
      reset: function () {
        for (const voice of voices.slice()) stopVoice(voice);
        for (const osc of tones.slice()) {
          remove(tones, osc);
          stopNode(osc);
        }
        toneEnd = 0;
      },
    };
  }

  R.createAudioDevice = createAudioDevice;
  R.modules.audio = installAudio;
})();
