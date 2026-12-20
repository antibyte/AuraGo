import { random } from './maps.js';

// Hull strike and receding ricochet. Each mix changes the plate resonance,
// pitch drop, separation and tail. Render once per take, never per round.
const armour = [
    [0.61, 1.16, 0.008, 0.34, 0.21],
    [0.72, 0.91, 0.016, 0.49, 0.25],
    [0.54, 1.29, 0.004, 0.42, 0.18],
    [0.79, 1.04, 0.012, 0.57, 0.28],
    [0.66, 0.82, 0.006, 0.28, 0.23],
];
export const armourTakes = armour.map((_, i) => 'mechanical/armour-' + (i + 1));

export function armourBuffer(context, name, plate, glance) {
    if (!plate || !glance) return plate || glance;
    const [pitch, speed, delay, mix, tail] = armour[Number(name.at(-1)) - 1];
    const rate = context.sampleRate || 48000;
    const buffer = context.createBuffer(1, Math.round(tail * rate), rate);
    const out = buffer.getChannelData(0), hit = plate.getChannelData(0), ring = glance.getChannelData(0);
    function sample(data, index) {
        const n = Math.floor(index);
        return n + 1 < data.length ? data[n] + (data[n + 1] - data[n]) * (index - n) : 0;
    }
    let peak = 0.01;
    for (let i = 0; i < out.length; i++) {
        const t = i / rate, u = t - delay;
        const contact = sample(hit, t * pitch * plate.sampleRate);
        const ricochet = u < 0 ? 0 : sample(ring, u * speed * (1 - 0.21 * u / tail) * glance.sampleRate);
        out[i] = ((1 - mix) * contact + mix * ricochet) * Math.min(1, i / 8, (1 - t / tail) * 2.2);
        peak = Math.max(peak, Math.abs(out[i]));
    }
    for (let i = 0; i < out.length; i++) out[i] *= 0.78 / peak;
    return buffer;
}

// Short, dry contacts rendered once per audio context. Each contact has its
// own noise transient and three independently damped material resonances.
const profiles = {
    tick: [[0, 0.9, 2150, 0.004], [0.009, 0.48, 1320, 0.007]],
    tock: [[0, 0.83, 1520, 0.005], [0.012, 0.52, 970, 0.008]],
    release: [[0.008, 0.82, 610, 0.009], [0.022, 0.41, 1430, 0.006], [0.066, 0.69, 318, 0.012]],
    seat: [[0.025, 0.43, 510, 0.008], [0.057, 1, 202, 0.019], [0.068, 0.64, 810, 0.009],
        [0.087, 0.32, 1110, 0.012]],
    slide: [[0, 0.73, 395, 0.012], [0.018, 0.32, 860, 0.007], [0.118, 1, 270, 0.017],
        [0.128, 0.74, 780, 0.01], [0.157, 0.31, 1260, 0.009]],
};

// A steel guide sticks and slips during the 450 ms stroke. The latch
// releases at the start and the heavier impact lands on the end stop.
function shutterBuffer(context, opening, metal, latch) {
    const rate = 48000, buffer = context.createBuffer(1, Math.round(0.89 * rate), rate);
    const out = buffer.getChannelData(0), rnd = random(opening ? 3169 : 7943);
    const plate = metal?.getChannelData(0), lock = latch?.getChannelData(0);
    let phase = 0, drag = 0, slip = 0, peak = 0.01;
    for (let i = 0; i < out.length; i++) {
        const t = i / rate, u = Math.min(1, t / 0.45), impact = t - 0.442;
        const noise = rnd() * 2 - 1;
        drag += (noise - drag) * 0.18;
        slip += (drag - slip) * 0.025;
        const bend = opening ? 735 + 208 * u : 790 - 161 * u;
        phase += 2 * Math.PI / rate * (bend + 43 * Math.sin(8 * u) + 17 * Math.sin(154 * u) + 208 * slip);
        const rasp = 0.54 + 0.22 * Math.sin(u * 64) + 0.22 * Math.sin(u * 27 + 0.5);
        let value = Math.sin(Math.PI * u) ** 0.54 * (drag * 0.24 + slip * 0.92 + rasp *
            (Math.sin(phase) * 0.143 + Math.sin(2.03 * phase) * 0.069 + Math.sin(3.08 * phase) * 0.036));
        if (lock) value += (lock[Math.floor(t * latch.sampleRate * 0.77)] || 0) * 0.7 * Math.exp(-t * 13);
        if (impact >= 0) {
            const contact = plate?.[Math.floor(impact * metal.sampleRate * (opening ? 0.82 : 0.62))] || 0;
            value += contact * 0.59 + Math.exp(-impact * 21) *
                (0.37 * Math.sin(impact * 642) + 0.12 * Math.sin(impact * 2304) + drag * 0.53);
        }
        // Short reflections from the two walls of the recessed entrance.
        value += (out[i - 1559] || 0) * 0.24 + (out[i - 3671] || 0) * 0.18;
        out[i] = value * Math.min(1, (out.length - i) / 1800);
        peak = Math.max(peak, Math.abs(out[i]));
    }
    for (let i = 0; i < out.length; i++) out[i] *= 0.84 / peak;
    return buffer;
}

export function mechanicalBuffer(context, name, metal, latch) {
    if (name.startsWith('shutter-')) return shutterBuffer(context, name === 'shutter-up', metal, latch);
    const rate = 48000, contacts = profiles[name], clock = contacts.length === 2;
    const buffer = context.createBuffer(1, Math.ceil((contacts.at(-1)[0] + (clock ? 0.065 : 0.22)) * rate), rate);
    const out = buffer.getChannelData(0), rnd = random(contacts[0][2]);
    // Mix short sections of the existing metal and switch recordings.
    // The dry synthesized layer also works if a download was interrupted.
    const bed = name === 'seat' ? latch : metal;
    const track = !clock && bed?.getChannelData?.(0);
    const speed = name === 'seat' ? 0.82 : name === 'release' ? 1.09 : 0.86;
    let low = 0, mid = 0, peak = 0;
    for (let i = 0; i < out.length; i++) {
        const t = i / rate, noise = rnd() * 2 - 1;
        mid += (noise - mid) * 0.55;
        low += (mid - low) * 0.14;
        // A little sliding friction between the heavier contacts.
        const u = Math.min(1, t / contacts.at(-1)[0]);
        let v = clock ? 0 : (mid - low * 0.72) * Math.sin(u * Math.PI) *
            (0.18 + 0.07 * Math.cos(2 * Math.PI * u * (4 + 8 * u)));
        for (const [at, gain, hz, decay] of contacts) {
            const dt = t - at;
            if (dt < 0) continue;
            const angle = dt * hz * 2 * Math.PI, env = Math.exp(-dt / decay);
            v += gain * env * (Math.sin(angle) * 0.27 + Math.sin(angle * 2.71) * 0.14 +
                Math.sin(angle * 4.24) * env * 0.11 + (0.92 * mid + 0.31 * noise - low * 0.58) * env);
        }
        if (track) {
            const j = t * bed.sampleRate * speed, k = Math.floor(j);
            const sample = (track[k] || 0) * (1 - (j - k)) + (track[k + 1] || 0) * (j - k);
            const tail = name === 'release' ? Math.min(1, Math.max(0, (0.137 - t) / 0.033)) :
                Math.min(1, (out.length - i) / (rate * 0.045));
            v = v * 0.48 + sample * tail;
        }
        out[i] = v;
        peak = Math.max(peak, Math.abs(v));
    }
    for (let i = 0; i < out.length; i++) out[i] *= 0.86 / peak;
    return buffer;
}

// Follow simulation time, never queue future events on a real-time timer.
// Aborting an action, defusing, pausing and camera changes cannot replay it.
export function mechanicalCues() {
    const reloads = new Map(), clocks = new Map();
    function reset() {
        reloads.clear();
        clocks.clear();
    }
    function update(s, ear, play) {
        const emit = (a, name, radius, gain, own = false, rate = 1) => {
            const dx = a.x - ear.x, dz = a.z - ear.z;
            const d = Math.hypot(dx, a.y - ear.y, dz);
            if (!(d < radius)) return;
            const pan = (dz * Math.cos(ear.yaw) - dx * Math.sin(ear.yaw)) / (d + 0.5);
            play('mechanical/' + name, gain * (1 - d / radius) ** 1.4, pan, false, 0, rate, false, own);
        };
        for (const device of s.devices || []) {
            if (device.kind !== 'bomb' || !(device.until > s.time)) continue;
            const phase = Math.ceil((device.until - s.time) * 2);
            const key = device.until + '/' + device.x + '/' + device.z;
            if (clocks.get(key)?.phase !== phase) {
                clocks.set(key, { phase, until: device.until });
                emit(device, phase % 2 ? 'tock' : 'tick', 5.5, 0.137);
            }
        }
        for (const [key, cue] of clocks) if (cue.until <= s.time) clocks.delete(key);
        for (const a of s.actors) {
            if (!a.hp || !(a.reload > 0)) {
                reloads.delete(a.id);
                continue;
            }
            let state = reloads.get(a.id);
            if (!state || state.life !== a.life || a.reload > state.total) {
                state = { life: a.life, total: a.reload, phase: -1 };
                reloads.set(a.id, state);
            }
            const ratio = a.reload / state.total;
            const phase = ratio > 0.47 ? 0 : ratio > 0.19 ? 1 : 2;
            if (phase <= state.phase) continue;
            state.phase = phase;
            const own = a.id === ear.id;
            emit(a, ['release', 'seat', 'slide'][phase], 9, own ? 0.61 : 0.25, own,
                a.slot === 2 ? 1.15 : state.total > 1.8 ? 0.91 : 1);
        }
    }
    return { reset, update };
}

// Only the active engineer owns this loop. Start the three layers on the
// same audio sample, including after a cold decode, and move them together.
export function repairTools(context, output, buffer) {
    return equipmentLoop(context, output, buffer, [['ratchet', 0.39], ['handsaw', 0.25], ['hammer', 0.31]],
        13, a => a.role === 2 && a.work?.kind === 'repair' && a.work.left > 0);
}

export function jetSound(context, output, buffer) {
    return equipmentLoop(context, output, buffer, [['flame-jet', 0.66]], 21,
        (a, time) => a.jet?.until > time);
}

// Follow only the most audible user of each tool. Switching perspectives,
// muting or ending a round cancels pending decodes as well as running loops.
function equipmentLoop(context, output, buffer, layers, radius, working) {
    let job;
    function stop() {
        if (!job) return;
        const now = context.currentTime;
        job.gain.setTargetAtTime(0, now, 0.014);
        for (const source of job.sources) source.stop(now + 0.07);
        job = null;
    }
    function start(worker) {
        const gain = context.createGain(), pan = context.createStereoPanner();
        gain.connect(pan).connect(output);
        gain.gain.value = 0;
        const task = { id: worker.id, life: worker.life, sources: [], gain: gain.gain, pan: pan.pan };
        Promise.all(layers.map(([name]) => buffer('foley/' + name))).then(clips => {
            if (job !== task) return;
            const at = context.currentTime + 0.012;
            for (const [i, clip] of clips.entries()) {
                if (!clip) continue;
                const source = context.createBufferSource(), level = context.createGain();
                level.gain.value = layers[i][1];
                source.connect(level).connect(gain);
                source.loop = true;
                source.buffer = clip;
                source.onended = () => source.disconnect();
                source.start(at);
                task.sources.push(source);
            }
        });
        return task;
    }
    function update(s, ear, tunnel) {
        // A distant job must not mute a closer one. Prefer our own tools
        // and avoid restarting the loops when two workers are equally close.
        let a, d, level, best = 0;
        for (const worker of s.actors) {
            if (!worker.hp || !working(worker, s.time)) continue;
            const distance = Math.hypot(worker.x - ear.x, (worker.y ?? 0) - (ear.y ?? 0), worker.z - ear.z);
            if (distance >= radius) continue;
            const muffled = tunnel && (worker.y < -1) !== (ear.y < -1);
            const gain = (muffled ? 0.14 : 1) * (1 - distance / radius) ** 1.5;
            const score = worker === ear ? 2 : gain * (job?.id === worker.id ? 1.08 : 1);
            if (score <= best) continue;
            a = worker;
            best = score;
            d = distance;
            level = gain;
        }
        if (!a) return stop();
        const dx = a.x - ear.x, dz = a.z - ear.z;
        if (job?.id !== a.id || job.life !== a.life) {
            stop();
            job = start(a);
        }
        const pan = (dz * Math.cos(ear.yaw) - dx * Math.sin(ear.yaw)) / (d + 0.5);
        if (job.level === undefined || Math.abs(level - job.level) > 0.002)
            job.gain.setTargetAtTime(job.level = level, context.currentTime, 0.034);
        if (job.side === undefined || Math.abs(pan - job.side) > 0.006)
            job.pan.setTargetAtTime(job.side = pan, context.currentTime, 0.05);
    }
    return { update, stop };
}
