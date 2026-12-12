// Audio is unlocked by a user gesture and scoped to one window.
export function createAudio(asset, options) {
    let context,
        bus,
        filter,
        compressor,
        loop,
        selected = '',
        generation = 0,
        dead = false,
        radioUntil = 0;
    const cache = new Map(),
        active = new Set();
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
            bus.connect(filter).connect(compressor).connect(context.destination);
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
    async function play(path, amount, pan = 0, repeat = false, delay = 0, rate = 1, room = false) {
        if (!context || dead || !options.volume || active.size >= 42) return;
        const id = generation,
            data = await buffer(path);
        if (!data || id !== generation || dead || context.state === 'suspended' || active.size >= 42) return;
        const source = context.createBufferSource(),
            gain = context.createGain(),
            panner = context.createStereoPanner();
        gain.gain.value = amount;
        panner.pan.value = Math.min(1, Math.max(-1, pan));
        source.buffer = data;
        source.loop = repeat;
        source.playbackRate.value = rate;
        source.connect(panner).connect(gain).connect(bus);
        if (room) {
            const echo = context.createDelay(0.3),
                decay = context.createGain();
            echo.delayTime.value = 0.092;
            decay.gain.value = 0.18;
            gain.connect(echo).connect(decay).connect(bus);
        }
        active.add(source);
        source.onended = () => {
            active.delete(source);
            source.disconnect();
        };
        source.start(context.currentTime + delay);
        if (repeat) loop = source;
    }
    function select(path) {
        if (!context || dead || (selected === path && loop)) return;
        selected = path;
        generation++;
        radioUntil = 0;
        for (const s of active) s.stop();
        active.clear();
        loop = null;
        if (path) play(path, path === 'music/theme' ? 0.46 : 0.28, 0, true);
    }
    function start(index) {
        unlock();
        select('foley/' + ['sea', 'wind', 'wind', 'rain', 'wind', 'wind'][index]);
        for (const id of ['shot1', 'shot2', 'shot3', 'click', 'hit', 'metal', 'stone1', 'stone2', 'crack'])
            if (context) buffer('foley/' + id);
    }
    function consume(events, s, world, subtitle) {
        const p = s.actors[s.player];
        const indoor = world.site.blocks.some(([x, z, w, d]) => Math.abs(p.x - x) < w / 2 && Math.abs(p.z - z) < d / 2);
        for (const e of events) {
            const dx = e.x - p.x,
                dz = e.z - p.z,
                dist = Math.hypot(dx, dz);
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
            } else if (e.type === 'shot' && dist < 53) {
                play(
                    'foley/shot' + (1 + (s.actors[e.id].role % 3)),
                    gain * 0.6,
                    pan,
                    false,
                    0,
                    0.98 + (e.id % 5) * 0.011,
                    indoor,
                );
                if (e.hit && e.id === p.id) play('foley/hit', 0.42);
                if (Math.hypot(e.tx - p.x, e.tz - p.z) < 4) play('foley/crack', 0.29, -pan);
                if (world.site.water && e.tz >= world.site.water && e.ty < 0.5) play('foley/splash', 0.18, pan);
            } else if (e.type === 'foot' && dist < 10) {
                const surface =
                    e.y > 0.4 ? 'wood' : s.index === 5 ? 'snow' : [1, 2].includes(s.index) ? 'sand' : 'stone';
                play(
                    'foley/' + surface + (1 + (Math.floor(s.actors[e.id].pace / 1.75) % 2)),
                    gain * 0.3,
                    pan,
                    false,
                    0,
                    0.95 + (e.id % 4) * 0.03,
                    indoor,
                );
            } else if (e.type === 'skill') play('foley/metal', gain * 0.18, pan);
        }
    }
    return {
        start,
        consume,
        volume,
        menu() {
            unlock();
            select('music/theme');
            play('foley/click', 0.25);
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
            for (const n of active) n.stop();
            active.clear();
            context?.close().catch(() => {});
        },
    };
}
