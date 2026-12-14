// Audio is unlocked by a user gesture and scoped to one window.
// The three mono recordings have similar peaks but very different decay times.
// Bring the short attacks forward without raising the spatial mix or radio.
const closeGain = [2.95, 1.12, 2.24];
const headroom = 3;
const theme = 'music/theme';

export function createAudio(asset, options) {
    let context,
        bus,
        close,
        filter,
        compressor,
        loop,
        titleLevel,
        selected = '',
        generation = 0,
        dead = false,
        radioUntil = 0;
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
            volume();
        }
        if (context.state === 'suspended') context.resume().catch(() => {});
    }
    function volume() {
        if (!bus) return;
        bus.gain.setTargetAtTime(options.volume, context.currentTime, 0.025);
        if (options.volume && selected && !loop) select(selected);
    }
    function buffer(path) {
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
        const limit = own ? 16 : 42;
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
        }
    }
    function stopAll(fade = false) {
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
        titleLevel = null;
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
        select('foley/' + ['sea', 'wind', 'wind', 'rain', 'wind', 'wind'][index]);
        for (const id of ['shot1', 'shot2', 'shot3', 'click', 'hit', 'metal', 'stone1', 'stone2', 'crack'])
            if (context) buffer('foley/' + id);
    }
    function consume(events, s, world, subtitle) {
        const p = s.camera ?? s.actors[s.player];
        const indoor = world.site.blocks.some(([x, z, w, d]) => Math.abs(p.x - x) < w / 2 && Math.abs(p.z - z) < d / 2);
        for (const e of events) {
            const dx = e.x - p.x,
                dz = e.z - p.z,
                dist = Math.hypot(dx, dz, s.camera ? p.y - e.y : 0);
            const pan = (dz * Math.cos(p.yaw) - dx * Math.sin(p.yaw)) / (dist + 0.5);
            const gain = 1 / (1 + dist * 0.17);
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
                const surface =
                    e.y > 0.4 ? 'wood' : s.index === 5 ? 'snow' : [1, 2].includes(s.index) ? 'sand' : 'stone';
                play('foley/' + surface + e.side, gain * 0.3, pan, false, 0, 0.95 + (e.id % 4) * 0.03, indoor);
            } else if (e.type === 'pickup' && e.id === s.player) {
                play(e.code === 'health' ? 'foley/click' : 'foley/metal', 0.38, 0);
            } else if (e.type === 'skill') play('foley/metal', gain * 0.18, pan);
        }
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
