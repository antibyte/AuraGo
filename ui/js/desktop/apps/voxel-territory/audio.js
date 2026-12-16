import { maxActors } from './maps.js';
import { aircraft } from './airstrike.js';
import { west, east } from './frostpass.js';
import { structureSound } from './collapse-sound.js';
import { groundSurface, stepBuffer, stepCue } from './footsteps.js';
import { woundedVoices } from './wounded-voices.js';

// Audio is unlocked by a user gesture and scoped to one window.
// The three mono recordings have similar peaks but very different decay times.
// Bring the short attacks forward without raising the spatial mix or radio.
const closeGain = [2.95, 1.12, 2.24];
const headroom = 3;
const theme = 'music/theme';

// A short seamless resonance bed. Soft water drops leave irregular returns
// in the vault, while the works carry a slower metallic beat.
function tunnelAmbience(context, crypt) {
    const rate = 16000,
        data = context.createBuffer(1, rate * 16, rate);
    const out = data.getChannelData(0);
    const turn = Math.PI * 2;
    for (let i = 0; i < out.length; i++) {
        const t = i / rate;
        const swell = 0.6 - 0.4 * Math.cos((turn * t) / 8);
        const low = crypt ? 84.25 : 61.5;
        out[i] =
            (0.023 * Math.sin(turn * t * low) +
                0.018 * Math.sin(turn * t * (low + 0.3125)) +
                0.013 * swell * Math.sin(turn * t * (crypt ? 127.5 : 123))) *
            swell;
    }
    const times = crypt ? [0.4, 2.87, 3.28, 8.73, 11.9, 14.13] : [1, 4.93, 8.96, 13];
    for (const [j, at] of times.entries()) {
        for (let i = 0; i < rate; i++) {
            const t = i / rate;
            const note = crypt ? 759 + j * 69 + 262 * (1 - Math.exp(-t * 16)) : 216;
            const ring = Math.sin(turn * note * t) + 0.37 * Math.sin(turn * note * t * 1.93);
            const v = 0.069 * ring * (1 - Math.exp(-t * 550)) * Math.exp(-t * (crypt ? 20 : 8));
            const offset = Math.round(at * rate) + i;
            out[offset] += v;
            out[offset + 2192] += v * 0.35;
            out[offset + 5024] += v * 0.16;
        }
    }
    return data;
}

// A periodic low pulse with a lighter, irregular tread rattle. The carrier
// and its modulation complete whole cycles, so the motor can idle indefinitely.
function motorLoop(context) {
    const rate = 16000, data = context.createBuffer(1, rate * 4, rate);
    const out = data.getChannelData(0), tau = 2 * Math.PI;
    let seed = 719, low = 0, body = 0;
    for (let i = 0; i < out.length; i++) {
        const t = i / rate, phase = tau * 19 * t + 0.21 * Math.sin(tau * t * 1.25);
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        const noise = seed / 2147483648 - 1;
        low += (noise - low) * 0.28;
        body += (low - body) * 0.043;
        const beat = (0.6 + 0.4 * Math.cos(phase)) ** 4;
        const seam = Math.min(1, i / 160, (out.length - 1 - i) / 160);
        out[i] = 0.24 * Math.sin(phase * 2) + 0.16 * Math.sin(phase * 3) +
            0.075 * Math.sin(phase * 6) + seam * (body * 0.56 + beat * (low - body) * 0.28);
    }
    return data;
}

export function createAudio(asset, options) {
    let context,
        bus,
        close,
        filter,
        compressor,
        loop,
        titleLevel,
        outsideLevel,
        passage,
        engine,
        flyby,
        wounded,
        below = false,
        selected = '',
        generation = 0,
        dead = false,
        radioUntil = 0;
    const steps = new Uint32Array(maxActors);
    const cache = new Map(),
        active = new Set(),
        personal = new Set();
    function unlock() {
        if (dead || !window.AudioContext) return;
        if (!context) {
            context = new AudioContext();
            bus = context.createGain();
            filter = context.createBiquadFilter();
            filter.type = 'lowpass';
            filter.frequency.value = 20000;
            compressor = context.createDynamicsCompressor();
            compressor.threshold.value = -12;
            compressor.ratio.value = 5;
            // An entire squad can arrive in the same worker snapshot. Leave
            // quieter samples linear and catch peaks faster than compressor attack.
            const ceiling = context.createWaveShaper();
            ceiling.curve = Float32Array.from({ length: 2049 }, (_, i) => {
                const x = i / 1024 - 1;
                if (Math.abs(x) <= 0.5) return x;
                return Math.sign(x) * (0.5 + 0.31 * Math.tanh((Math.abs(x) - 0.5) / 0.31));
            });
            ceiling.oversample = '2x';
            bus.connect(filter).connect(compressor).connect(ceiling).connect(context.destination);
            close = context.createWaveShaper();
            // Transparent at low levels, round the first few milliseconds of
            // overlapping transients before the master compressor responds.
            close.curve = Float32Array.from({ length: 2049 }, (_, i) => {
                const x = i / 1024 - 1;
                return 0.94 * Math.tanh((headroom * x) / 0.94);
            });
            close.oversample = '2x';
            close.connect(bus);
            wounded = woundedVoices(context, bus, buffer);
            volume();
        }
        if (context.state === 'suspended') context.resume().catch(() => {});
    }
    function volume() {
        if (!bus) return;
        if (!options.volume) wounded.reset();
        bus.gain.setTargetAtTime(options.volume, context.currentTime, 0.025);
        if (options.volume && selected && !loop) select(selected);
    }
    function buffer(path) {
        if (path.startsWith('steps/') && !cache.has(path)) {
            const surface = path.slice(6, -1), take = Number(path.at(-1));
            const clips = [surface + '1', surface + '2', 'wood1'].map(id => buffer('foley/' + id));
            cache.set(path, Promise.all(clips).then(([a, b, heel]) =>
                dead ? null : stepBuffer(context, surface, take, a, b, heel)));
        }
        if (path.startsWith('structure/') && !cache.has(path))
            cache.set(path, structureSound(context, path.slice(10)));
        if (!cache.has(path)) {
            cache.set(
                path,
                fetch(asset(path + '.ogg'), { signal: cancel.signal })
                    .then((r) => {
                        if (!r.ok) throw Error(path);
                        return r.arrayBuffer();
                    })
                    .then((b) => context.decodeAudioData(b))
                    .catch(() => null),
            );
        }
        return cache.get(path);
    }
    const cancel = new AbortController();
    async function play(path, amount, pan = 0, repeat = false, delay = 0, rate = 1, room = false, own = false) {
        // A 1.56 s tail can span thirteen local events. Other actors cannot
        // exhaust this pool, even when a whole wave enters the same room.
        const voices = own ? personal : active;
        const limit = own ? 16 : path.startsWith('structure/') ? 48 : 42;
        if (!context || dead || !options.volume || voices.size >= limit) return;
        const id = generation,
            data = await buffer(path);
        if (!data || id !== generation || dead || context.state === 'suspended' || voices.size >= limit) return;
        const source = context.createBufferSource(),
            gain = context.createGain(),
            panner = context.createStereoPanner(),
            output = own ? close : bus;
        gain.gain.value = own ? amount / headroom : amount;
        panner.pan.value = Math.min(1, Math.max(-1, pan));
        source.buffer = data;
        source.loop = repeat;
        source.playbackRate.value = rate;
        source.connect(panner).connect(gain).connect(output);
        if (room) {
            const echo = context.createDelay(0.3),
                decay = context.createGain();
            echo.delayTime.value = 0.092;
            decay.gain.value = 0.18;
            gain.connect(echo).connect(decay).connect(output);
        }
        voices.add(source);
        source.onended = () => {
            voices.delete(source);
            source.disconnect();
        };
        source.start(context.currentTime + delay);
        if (repeat) {
            loop = source;
            if (path === theme) titleLevel = gain.gain;
            else {
                outsideLevel = gain.gain;
                if (below) outsideLevel.value = 0.044;
            }
        }
    }
    function stopAll(fade = false) {
        wounded?.reset();
        for (const voices of [active, personal]) {
            for (const source of voices) {
                if (fade && source === loop && titleLevel) {
                    const now = context.currentTime;
                    titleLevel.setValueAtTime(titleLevel.value, now);
                    titleLevel.linearRampToValueAtTime(0, now + 0.45);
                    source.stop(now + 0.46);
                } else source.stop();
            }
            voices.clear();
        }
        engine?.source.stop();
        engine = null;
        flyby?.source.stop();
        flyby = null;
        passage?.source.stop();
        passage = outsideLevel = titleLevel = null;
        below = false;
        loop = null;
    }
    function select(path) {
        if (!context || dead || (selected === path && loop)) return;
        selected = path;
        generation++;
        radioUntil = 0;
        stopAll(true);
        if (path) play(path, path === theme ? 0.56 : 0.28, 0, true);
    }
    function start(index) {
        unlock();
        steps.fill(0);
        wounded?.reset();
        if (context) for (const surface of [groundSurface(index), 'wood'])
            for (let take = 0; take < 4; take++) buffer('steps/' + surface + take);
        // Adjacent missions can share the same outdoor loop.
        if (passage || engine || flyby) select('');
        select('foley/' + ['sea', 'wind', 'wind', 'rain', 'wind', 'wind', 'wind'][index]);
        for (const id of ['shot1', 'shot2', 'shot3', 'click', 'hit', 'metal', 'stone1', 'stone2', 'crack'])
            if (context) buffer('foley/' + id);
    }
    function shelter(inside, crypt) {
        if (!context || dead || below === inside || !options.volume) return;
        below = inside;
        if (!passage) {
            const source = context.createBufferSource(),
                gain = context.createGain();
            source.buffer = tunnelAmbience(context, crypt);
            source.loop = true;
            gain.gain.value = 0;
            source.connect(gain).connect(bus);
            source.start();
            passage = { source, level: gain.gain };
        }
        passage.level.setTargetAtTime(inside ? 1 : 0, context.currentTime, 0.23);
        outsideLevel?.setTargetAtTime(inside ? 0.044 : 0.28, context.currentTime, 0.23);
    }
    function motor(tank, p, inside) {
        if (!context || dead || !options.volume) return;
        if (!engine && tank) {
            const source = context.createBufferSource(), gain = context.createGain();
            const pan = context.createStereoPanner();
            source.buffer = motorLoop(context);
            source.loop = true;
            gain.gain.value = 0;
            source.connect(gain).connect(pan).connect(bus);
            source.start();
            engine = { source, level: gain.gain, pan: pan.pan };
        }
        if (!engine) return;
        const now = context.currentTime;
        if (!tank || tank.broken) {
            engine.level.setTargetAtTime(0, now, 0.12);
            return;
        }
        const dx = tank.x - p.x, dz = tank.z - p.z, d = Math.hypot(dx, dz, p.y - 1);
        const angle = (dz * Math.cos(p.yaw) - dx * Math.sin(p.yaw)) / (d + 0.8);
        const gain = (tank.moving ? 0.55 : 0.31) * (inside ? 1.22 : 1);
        engine.pan.setTargetAtTime(angle, now, 0.09);
        engine.level.setTargetAtTime(gain / (1 + d * d * 0.017), now, 0.13);
        engine.source.playbackRate.setTargetAtTime(tank.moving ? 1.46 : 0.92, now, 0.24);
    }
    function overhead(s, p, inside) {
        if (!context || dead) return;
        let closest, distance = Infinity;
        for (const f of s.flights || []) {
            if (s.time < f.arrival - 5) continue;
            const at = aircraft(f, s.time), dx = at.x - p.x, dz = at.z - p.z;
            const d = Math.hypot(dx, dz, at.y - p.y);
            if (d >= distance) continue;
            closest = { dx, dz, radial: (dx * f.dx + dz * f.dz) / (d + 0.1) };
            distance = d;
        }
        const now = context.currentTime;
        if (!closest || !options.volume) {
            if (flyby) {
                flyby.level.setTargetAtTime(0, now, 0.06);
                flyby.source.stop(now + 0.3);
                flyby = null;
            }
            return;
        }
        if (!flyby) {
            const source = context.createBufferSource(), gain = context.createGain(), pan = context.createStereoPanner();
            source.buffer = motorLoop(context);
            source.loop = true;
            gain.gain.value = 0;
            source.connect(gain).connect(pan).connect(bus);
            source.start();
            flyby = { source, level: gain.gain, pan: pan.pan };
        }
        const { dx, dz, radial } = closest;
        flyby.source.playbackRate.setTargetAtTime(2.28 - 0.27 * radial, now, 0.16);
        flyby.level.setTargetAtTime((inside ? 0.16 : 0.66) / (1 + (distance / 38) ** 2), now, 0.18);
        flyby.pan.setTargetAtTime((dz * Math.cos(p.yaw) - dx * Math.sin(p.yaw)) / (distance + 0.1), now, 0.08);
    }
    function consume(events, s, world, subtitle) {
        const p = s.camera ?? s.actors[s.player];
        const inside = (!!world.tunnel && p.y < -1) ||
            (!!world.pass && p.x > west && p.x < east && p.y < 5.3);
        if (world.tunnel || world.pass) shelter(inside, s.index === 0);
        if (world.pass) motor(s.objective?.tank && s.objective, p, inside);
        if (s.flights?.length || flyby) overhead(s, p, inside);
        const indoor =
            inside || world.site.blocks.some(([x, z, w, d]) => Math.abs(p.x - x) < w / 2 && Math.abs(p.z - z) < d / 2);
        for (const e of events) {
            const dx = e.x - p.x,
                dz = e.z - p.z,
                dist = Math.hypot(dx, dz, s.camera ? p.y - e.y : 0);
            const pan = (dz * Math.cos(p.yaw) - dx * Math.sin(p.yaw)) / (dist + 0.5);
            const acrossFloor = world.tunnel && e.y < -1 !== inside;
            const gain = (acrossFloor ? 0.16 : 1) / (1 + dist * 0.17);
            if (e.type === 'radio') {
                if (e.team !== p.team || (e.time + 1 < radioUntil && e.code === 'contact')) continue;
                const wait = Math.max(e.delay || 0, radioUntil - e.time, 0);
                if (wait > 3) continue;
                const clip = (e.team ? 'de-' : 'en-') + e.code;
                radioUntil = e.time + wait + VT_RADIO_SECONDS[clip] + 0.12;
                subtitle(e, wait);
                play('radio/' + clip, 0.95, 0, false, wait);
            } else if ((e.type === 'launch' || e.type === 'blast') && dist < 62) {
                const blast = e.type === 'blast';
                const own = !blast && e.id === p.id;
                play(
                    blast ? 'foley/shot3' : 'foley/shot2',
                    own ? 0.98 : Math.min(0.96, gain * 1.65),
                    pan,
                    false,
                    0,
                    blast ? 0.48 : e.code === 'mortar' ? 0.51 : 0.73,
                    true,
                    own,
                );
                if (blast) {
                    if (e.code === 'fuel' && dist < 30)
                        play('foley/metal', gain * 0.55, pan, false, 0.19, 0.61, indoor);
                    play('foley/stone1', gain * 0.83, pan, false, 0.079, 0.69, true);
                    if (dist < 24) play('foley/shot1', Math.min(0.72, gain * 1.25), pan, false, 0.046, 0.33, true);
                }
            } else if ((e.type === 'strain' || e.type === 'timber') && dist < 45) {
                play('structure/' + e.type, gain * 1.21, pan, false, 0, 0.94 + Math.abs(e.z % 5) * 0.029, indoor);
                if (e.type === 'timber') play('foley/crack', gain * 1.45, pan, false, 0, 0.95, indoor);
                else play('foley/wood2', gain * 0.46, pan, false, 0.083, 0.78);
            } else if (e.type === 'glass') {
                let nearest = 28, side = 0;
                for (const { tx, ty, tz } of e.panes) {
                    const x = tx - p.x, z = tz - p.z, d = Math.hypot(x, ty - p.y, z);
                    if (d >= nearest) continue;
                    nearest = d;
                    side = (z * Math.cos(p.yaw) - x * Math.sin(p.yaw)) / (d + 0.1);
                }
                if (nearest < 28) {
                    play('foley/metal', 0.55 / (1 + nearest * 0.16), side, false, 0.07, 2.26, indoor);
                    play('foley/stone2', 0.38 / (1 + nearest * 0.16), side, false, 0.21, 2.72, indoor);
                }
            } else if (e.type === 'collapse' && dist < (e.whole ? 78 : 42)) {
                play('structure/fall', gain * (e.whole ? 1.75 : 0.83), pan, false, 0,
                    Math.min(1.48, 1.87 / e.duration), indoor);
                if (e.panes.length) play('foley/metal', gain * 0.35, pan, false, 0.05, 2.3, indoor);
                play('foley/wood2', gain * 0.62, pan, false, 0, 0.52, true);
                play('foley/stone1', gain * 0.91, pan, false, 0.15, 0.44, true);
                play('foley/stone2', gain * 0.63, pan * 0.92, false, e.duration * 0.64, 0.58, indoor);
            } else if (e.type === 'settle' && e.code === 'timber' && dist < 38) {
                play('structure/branches', gain * 0.87, pan, false, 0, 0.99);
                play('foley/crack', gain * 0.89, pan, false, 0.033, 0.77, indoor);
            } else if (e.type === 'settle' && dist < (e.whole ? 78 : 42)) {
                play('structure/impact', gain * (e.whole ? 1.72 : 0.86), pan, false, 0, e.whole ? 0.92 : 1.19);
                play('foley/stone2', gain, pan, false, 0, 0.35, true);
                play('foley/stone1', gain * 0.51, pan, false, 0.18, 0.85, indoor);
            } else if (e.type === 'splinter' && dist < 24) {
                const rate = 0.74 + ((e.cover + e.stage) % 5) * 0.064;
                const level = e.stage === 4 ? 0.64 : 0.42;
                play('foley/wood' + (1 + (e.stage % 2)), gain * level, pan, false, 0, rate, indoor);
            } else if (e.type === 'land' && dist < 12) {
                play('foley/stone2', gain * 0.61, pan, false, 0, 0.68, indoor);
                if (e.id === s.player) play('foley/hit', 0.49, 0, false, 0.038, 0.74);
            } else if (e.type === 'uniform' && (e.id === p.id || (e.code === 'exposed' && e.source === p.id))) {
                play('foley/click', 0.37, 0, false, 0, e.code === 'exposed' ? 0.81 : 1.26);
            } else if (e.type === 'swing' && dist < 10) {
                play('foley/metal', gain * 0.26, pan, false, 0, 1.63);
                if (e.hit) play('foley/hit', gain * 0.48, pan, false, 0.065, 0.83);
            } else if (e.type === 'shot' && dist < 53) {
                const own = e.id === s.player;
                const clip = s.actors[e.id].role % 3;
                play(
                    'foley/shot' + (1 + clip),
                    own ? closeGain[clip] : gain * 0.6,
                    own ? 0 : pan,
                    false,
                    0,
                    0.98 + (e.id % 5) * 0.011,
                    indoor,
                    own,
                );
                if (e.hit && e.id === p.id) play('foley/hit', 0.42);
                if (Math.hypot(e.tx - p.x, e.tz - p.z) < 4) play('foley/crack', 0.29, -pan);
                if (world.site.water && e.tz >= world.site.water && e.ty < 0.5) play('foley/splash', 0.18, pan);
            } else if (e.type === 'foot' && dist < 10) {
                const cue = stepCue(s.actors[e.id], s.index, steps[e.id]++, e.y);
                // One impact per planted foot. The room slap used by loud
                // events would add a second click 92 ms after every contact.
                play(cue.path, gain * cue.level, pan, false, 0, cue.rate);
            } else if (e.type === 'pickup' && e.id === s.player) {
                play(e.code === 'health' ? 'foley/click' : 'foley/metal', 0.38, 0);
            } else if (e.type === 'skill') play('foley/metal', gain * 0.18, pan);
        }
        if (options.volume && context?.state === 'running') wounded.update(s, p, world.tunnel, radioUntil);
    }
    return {
        start,
        consume,
        volume,
        menu(enabled, click = true) {
            unlock();
            select(enabled ? theme : '');
            if (click) play('foley/click', 0.25);
        },
        end(won, team) {
            select('');
            if (won == null) return;
            play('radio/' + (team ? 'de-' : 'en-') + (won ? 'win' : 'defeat'), 0.87);
            play(won ? 'music/win' : 'music/defeat', 0.54, 0, false, 0.55);
        },
        pause(value) {
            if (context && !dead) (value ? context.suspend() : context.resume()).catch(() => {});
        },
        dispose() {
            dead = true;
            cancel.abort();
            generation++;
            cache.clear();
            stopAll();
            context?.close().catch(() => {});
        },
    };
}
