// WasBas sound (P3 Part 0 §7.3, §7.9). Classic script loaded after core.js, console.js, gfx2d.js and input.js:
// the shared sound handles, validation and imports of "wb_snd", plus the runner's Web Audio device.
// DOM-free at load time, so Node loads it through vm. Without options.audioDevice (Node) the imports keep
// handles and validation only. With the device, effects play on up to 32 voices (a new one stops the oldest)
// and tones queue behind each other without blocking (P3-17). P6 (Part 0 §8.2): an EmitSound voice goes through
// an HRTF PannerNode at its entity; RenderWorld moves the voices and the listener through host.snd.spatial.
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
    s.wake = wake;
    // Keep every decoder behind the same project asset request and error path.
    // A headless run validates paths and existence without decoding media.
    s.loader = function (type, decode) {
      host.assetPerformers[type] = request => host.assetPerformers.sound(request);
      host.assetKinds[type] = {
        decode: bytes => dev ? decode(bytes, dev.graph().ctx) : null,
        add: buffer => s.addSound(buffer),
      };
      return function (path, stmt) {
        if (!R.validAssetPath(path)) throw new R.WasBasRuntimeError(52, stmt);
        host.pending = { kind: 'asset', type, path, stmt };
        return 1;
      };
    };

    // addSound registers a decoded sound for the runner's LoadSound and returns the new handle (null buffer:
    // the runner has no audio device, so the sound is silent).
    // pcm is the sound's 16 kHz mono Float32Array (plan C6) or null; a decoded buffer may carry it as wbPcm.
    s.addSound = function (buffer, pcm) {
      const id = s.nextSound++;
      sounds.set(id, { buffer: buffer || null, pcm: pcm || (buffer && buffer.wbPcm) || null });
      return id;
    };
    // clip registers a recorded clip (a microphone recording) as a sound.
    s.clip = function (pcm) {
      return s.addSound(dev ? dev.bufferFromPCM(pcm) : null, pcm);
    };
    // pcmOf gives ai.js the 16 kHz PCM of a sound, or null (an unknown handle or a sound without PCM).
    s.pcmOf = function (snd) {
      const sound = sounds.get(snd);
      return sound && sound.pcm ? sound.pcm : null;
    };
    // The headless LoadSound (P6 Part 0 §4.2): with an asset loader (host.assetBytes) a sound that exists gets a
    // silent handle, as Go's LoadSound with an asset loader does; otherwise the fetch raises 53.
    host.assetPerformers.sound = function (request) {
      const bytes = typeof host.assetBytes === 'function' ? host.assetBytes(request.path) : null;
      if (!bytes) {
        R.assetMissing(host, request);
        return;
      }
      host.result.i32 = s.addSound(null, R.wav16k(bytes));
    };

    def('load_sound', 'st', function (path, stmt) {
      if (!R.validAssetPath(path)) throw new R.WasBasRuntimeError(52, stmt);
      host.pending = { kind: 'asset', type: 'sound', path: path, stmt: stmt };
      return 1;
    });
    function play(snd, volume, pan, pitch, looped) {
      const sound = sounds.get(snd);
      if (!sound) return 5;
      wake();
      if (dev) dev.play(sound.buffer, clampOr(volume, 0, 4, 1), clampOr(pan, -1, 1, 0), clampOr(pitch, 0.25, 4, 1), snd, null, looped);
      return 0;
    }
    def('play_sound', 'iddd', function (snd, volume, pan, pitch) {
      return play(snd, volume, pan, pitch, false);
    });
    def('loop_sound', 'iddd', function (snd, volume, pan, pitch) {
      return play(snd, volume, pan, pitch, true);
    });
    def('sound_level', 'i', function (band) {
      return dev && dev.level && band >= 0 && band < 4 ? dev.level(band) : 0;
    });
    def('mic_level', 'i', function (band) {
      return s.mic && band >= 0 && band < 4 ? s.mic[band] : -1;
    });
    def('sound_playing', 'i', snd => dev?.voice?.(snd) ? -1 : 0);
    def('sound_position', 'i', snd => dev?.voice?.(snd)?.position() || 0);
    def('sound_duration', 'i', function (snd) {
      const sound = sounds.get(snd);
      if (!sound) return 0;
      if (sound.buffer) return sound.buffer.duration || 0;
      return sound.pcm ? sound.pcm.length / 16000 : 0;
    });
    def('sound_samples', 'it', function (snd, stmt) {
      const sound = sounds.get(snd);
      if (!sound || !sound.pcm) throw new R.WasBasRuntimeError(5, stmt);
      return host.writeStr(R.blob.samples(sound.pcm));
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
    // freeEntity stops the looping voices of a freed entity (called by gfx3d-scene.js).
    s.freeEntity = function (h) {
      if (dev && typeof dev.stopEntity === 'function') dev.stopEntity(h);
    };
    // spatial moves every positional voice to its entity (posOf(h) is [x, y, z], or null for a freed entity) and the
    // listener to pose ({position, quaternion} or null); gfx3d.js calls it in every RenderWorld (contract B.7).
    s.spatial = function (posOf, pose) {
      if (dev && typeof dev.place === 'function') dev.place(posOf, pose);
    };
    def('emit_sound', 'iiddit', function (snd, h, volume, pitch, looped, stmt) {
      const sound = sounds.get(snd);
      if (!sound || !liveEntity(h)) throw new R.WasBasRuntimeError(5, stmt);
      wake();
      if (!dev) return;
      // The voice starts at the entity's world position (change request D3).
      const e = host.g3d.worldOf(host.g3d.entities.get(h).obj);
      const spatial = { entity: h, loop: looped !== 0, position: [e[12], e[13], e[14]] };
      dev.play(sound.buffer, clampOr(volume, 0, 4, 1), 0, clampOr(pitch, 0.25, 4, 1), snd, spatial);
    });
    def('sound_listener', 'it', function (h, stmt) {
      if (h !== 0 && !liveEntity(h)) throw new R.WasBasRuntimeError(5, stmt);
      s.listener = h;
    });
  }

  // createAudioDevice() is the runner's Web Audio device, or null without Web Audio. The context is created on
  // first use. A fresh context reports "suspended" until it starts, so blocked() is true only while it is still
  // suspended BLOCKED_AFTER_MS after its creation; resume() (a key or pointer press in the runner) resumes it.
  // reset() stops every voice and tone, stopLooped() only the looping voices. Browser only: Node never calls it.
  function createAudioDevice() {
    const Ctx = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (typeof Ctx !== 'function') return null;
    let ctx = null;
    let master = null;
    let bus = null;
    const sessions = new Set();
    let meter = null;
    let waveform, bins;
    let lastRead = -1;
    const levels = [0, 0, 0, 0];
    let createdAt = 0;
    let toneEnd = 0;
    const voices = [];
    const tones = [];

    function ensure() {
      if (ctx) return;
      ctx = new Ctx();
      master = ctx.createDynamicsCompressor ? ctx.createDynamicsCompressor() : ctx.createGain();
      if (master.threshold) {
        // Leave quiet signals alone and control peaks when chords, samples and drums coincide.
        master.threshold.value = -6;
        master.knee.value = 6;
        master.ratio.value = 16;
        master.attack.value = 0.002;
        master.release.value = 0.12;
      }
      bus = ctx.createGain();
      bus.connect(master);
      master.connect(ctx.destination);
      createdAt = performance.now();
    }

    // Tap the master in parallel. Reading a meter never starts audio. Cache
    // all four bands together so a BASIC loop cannot trigger an FFT per dot.
    function level(band) {
      if (!ctx || ctx.state !== 'running' || !ctx.createAnalyser) return 0;
      if (!meter) {
        meter = ctx.createAnalyser();
        meter.fftSize = 1024;
        meter.smoothingTimeConstant = 0.55;
        meter.maxDecibels = -12;
        meter.minDecibels = -78;
        waveform = new Float32Array(meter.fftSize);
        bins = new Uint8Array(meter.frequencyBinCount);
        master.connect(meter);
      }
      if (ctx.currentTime - lastRead >= 0.008) {
        lastRead = ctx.currentTime;
        meter.getFloatTimeDomainData(waveform);
        meter.getByteFrequencyData(bins);
        let energy = 0;
        for (const x of waveform) energy += x * x;
        levels[0] = Math.min(1, Math.sqrt(energy / waveform.length));
        levels[1] = levels[2] = levels[3] = 0;
        for (let i = 1; i < bins.length; i++) {
          const hz = i * ctx.sampleRate / meter.fftSize;
          const b = hz < 250 ? 1 : hz < 2500 ? 2 : 3;
          levels[b] = Math.max(levels[b], bins[i] / 255);
        }
      }
      return levels[band];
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

    // dropNodes disconnects a voice's source, gain and panner, so none of them stays attached to the master.
    function dropNodes(voice) {
      for (const node of [voice.src, voice.gain, voice.panner, voice.flat]) {
        if (!node) continue;
        try {
          node.disconnect();
        } catch (err) {
          // Already disconnected.
        }
      }
    }

    function stopVoice(voice) {
      remove(voices, voice);
      stopNode(voice.src);
      dropNodes(voice);
    }

    // setPosition places a PannerNode or the AudioListener through its position AudioParams, or through the older
    // setPosition method where they are missing. A non-finite position is skipped (an AudioParam would throw).
    function setPosition(node, x, y, z) {
      if (!Number.isFinite(x + y + z)) return;
      if (node.positionX) {
        node.positionX.value = x;
        node.positionY.value = y;
        node.positionZ.value = z;
      } else {
        node.setPosition(x, y, z);
      }
    }

    // listen puts the context listener at pose ({position: [3], quaternion: [x, y, z, w]}, contract B.7): forward is
    // the pose's -Z axis and up its +Y axis (Part 0 §8.2), through AudioParams where the browser has them, else
    // through setOrientation.
    function listen(pose) {
      const listener = ctx.listener;
      const q = pose.quaternion;
      const x = q[0];
      const y = q[1];
      const z = q[2];
      const w = q[3];
      const fx = -2 * (x * z + w * y);
      const fy = -2 * (y * z - w * x);
      const fz = 2 * (x * x + y * y) - 1;
      const ux = 2 * (x * y - w * z);
      const uy = 1 - 2 * (x * x + z * z);
      const uz = 2 * (y * z + w * x);
      if (!Number.isFinite(fx + fy + fz + ux + uy + uz)) return;
      setPosition(listener, pose.position[0], pose.position[1], pose.position[2]);
      if (listener.forwardX) {
        listener.forwardX.value = fx;
        listener.forwardY.value = fy;
        listener.forwardZ.value = fz;
        listener.upX.value = ux;
        listener.upY.value = uy;
        listener.upZ.value = uz;
      } else {
        listener.setOrientation(fx, fy, fz, ux, uy, uz);
      }
    }

    // spatialNode is the PannerNode of a positional voice (Part 0 §8.2), placed at position [x, y, z] when given.
    function spatialNode(position) {
      const panner = ctx.createPanner();
      panner.panningModel = 'HRTF';
      panner.distanceModel = 'inverse';
      panner.refDistance = 3;
      panner.rolloffFactor = 1;
      panner.maxDistance = 200;
      if (position) setPosition(panner, position[0], position[1], position[2]);
      return panner;
    }

    return {
      graph() {
        ensure();
        return { ctx, bus, master };
      },
      session(owner) {
        sessions.add(owner);
      },
      voice(owner) {
        for (let i = voices.length - 1; i >= 0; i--) {
          if (voices[i].owner === owner) return voices[i];
        }
        return null;
      },
      start: function () {
        ensure();
        resumeContext();
      },
      blocked: function () {
        return ctx !== null && ctx.state === 'suspended' && performance.now() - createdAt >= BLOCKED_AFTER_MS;
      },
      resume: resumeContext,
      level: level,
      decodeSound: function (bytes) {
        ensure();
        // The 16 kHz PCM is computed before decodeAudioData detaches the bytes and rides on the buffer.
        const pcm = R.wav16k(bytes);
        return soundDuration(bytes).then(function (seconds) {
          if (!isFinite(seconds) || seconds <= 0 || seconds > SOUND_SECONDS_MAX) throw new Error('sound length out of range');
          return ctx.decodeAudioData(bytes);
        }).then(function (buffer) {
          if (pcm) buffer.wbPcm = pcm;
          return buffer;
        });
      },
      // bufferFromPCM is an AudioBuffer at 16000 Hz holding mono Float32 pcm (a microphone clip).
      bufferFromPCM: function (pcm) {
        ensure();
        const buffer = ctx.createBuffer(1, Math.max(1, pcm.length), 16000);
        buffer.copyToChannel(pcm, 0);
        return buffer;
      },
      // play starts a voice; VOICES_MAX covers every voice. spatial ({entity, loop, position}, P6 EmitSound) routes it
      // through an HRTF PannerNode instead of the stereo panner, loops it when asked and ties it to its entity.
      play: function (buffer, volume, pan, pitch, owner, spatial, looped) {
        if (!buffer) return;
        ensure();
        if (voices.length >= VOICES_MAX) stopVoice(voices[0]);
        // A sequencer is a bounded, stoppable source with the same routing and
        // ownership rules as a buffer. Limit simultaneous full song players.
        if (buffer.source) {
          const songs = voices.filter(v => v.song);
          if (songs.length >= 4) stopVoice(songs[0]);
        }
        const src = buffer.source ? buffer.source(ctx) : ctx.createBufferSource();
        if (!buffer.source) src.buffer = buffer;
        src.loop = !!looped;
        src.playbackRate.value = pitch;
        const gain = ctx.createGain();
        gain.gain.value = volume;
        src.connect(gain);
        const voice = { src: src, gain: gain, owner: owner, entity: 0, panner: null, flat: null };
        voice.song = !!buffer.source;
        const started = ctx.currentTime;
        voice.position = () => {
          const t = Math.max(0, ctx.currentTime - started) * pitch;
          return src.loop ? t % buffer.duration : Math.min(t, buffer.duration);
        };
        if (spatial) {
          src.loop = !!spatial.loop;
          voice.entity = spatial.entity;
          voice.panner = spatialNode(spatial.position);
          gain.connect(voice.panner);
          voice.panner.connect(bus);
        } else if (typeof ctx.createStereoPanner === 'function') {
          const panner = ctx.createStereoPanner();
          panner.pan.value = pan;
          voice.flat = panner;
          gain.connect(panner);
          panner.connect(bus);
        } else {
          gain.connect(bus);
        }
        voices.push(voice);
        src.onended = function () {
          remove(voices, voice);
          dropNodes(voice);
        };
        src.start();
      },
      stopOwner: function (owner) {
        for (const voice of voices.slice()) if (voice.owner === owner) stopVoice(voice);
      },
      // stopEntity stops the looping voices of entity h (FreeEntity, ClearWorld); its one-shot voices play out.
      stopEntity: function (h) {
        for (const voice of voices.slice()) if (voice.entity === h && voice.src.loop) stopVoice(voice);
      },
      // stopLooped stops every voice whose source loops, whatever started it; the runner calls it when a run ends
      // normally, so a looped EmitSound does not outlive its program while one-shot voices and tones play out.
      stopLooped: function () {
        for (const voice of voices.slice()) if (voice.src.loop) stopVoice(voice);
        for (const owner of sessions) owner.finish?.();
      },
      // place moves every positional voice to posOf(entity) (null: the entity was freed and the voice keeps its last
      // position) and the listener to pose (null: unchanged). host.snd.spatial calls it in every RenderWorld.
      place: function (posOf, pose) {
        if (!ctx) return;
        for (const voice of voices) {
          if (!voice.panner) continue;
          const p = posOf(voice.entity);
          if (p) setPosition(voice.panner, p[0], p[1], p[2]);
        }
        if (pose) listen(pose);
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
        gain.connect(bus);
        tones.push(osc);
        osc.onended = function () {
          remove(tones, osc);
        };
        osc.start(t0);
        osc.stop(t1);
      },
      reset: function () {
        for (const owner of sessions) owner.dispose();
        sessions.clear();
        if (meter) {
          master.disconnect(meter);
          meter = waveform = bins = null;
          lastRead = -1;
        }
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
