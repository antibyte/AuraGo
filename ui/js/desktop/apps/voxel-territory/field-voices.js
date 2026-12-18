import { takeRotation } from './audio-takes.js';

// These are local performances, not radio commands. Remember the action
// even when it started out of earshot, so walking up cannot roll it again.
export function fieldVoices(context, bus, buffer, random = Math.random) {
    const ten = Array.from({ length: 10 }, (_, i) => i + 1);
    const effort = takeRotation(ten, random), cry = takeRotation([1, 2, 3], random);
    const phrases = [takeRotation(ten, random), takeRotation(ten, random)];
    const states = new Map(), active = new Map();
    let last = -1;

    function stop(v) {
        active.delete(v.id);
        v.cancel?.();
        if (!v.source) return;
        const now = context.currentTime;
        v.gain.setTargetAtTime(0, now, 0.012);
        v.source.stop(now + 0.06);
    }
    function reset() {
        for (const v of active.values()) stop(v);
        states.clear();
        last = -1;
    }
    function spatial(v, a, ear) {
        const x = a.x - ear.x, z = a.z - ear.z;
        const d = Math.hypot(x, a.y - ear.y, z);
        if (!(d < v.radius)) return false;
        if (v.kind === 'medic') {
            // The medic and the patient's origins are often 1.5 m apart.
            // Keep the words clear across that gap, then fade at the edge.
            const fade = Math.max(0, (d - 1.6) / (v.radius - 1.6));
            v.level = v.volume * (1 - fade * fade * (3 - 2 * fade)) / (1 + d * 0.1);
        } else v.level = v.volume * (1 - (d / v.radius) ** 2) ** 2 / (1 + d * 0.13);
        v.pan = (z * Math.cos(ear.yaw) - x * Math.sin(ear.yaw)) / (d + 0.32);
        if (v.source) {
            v.gain.setTargetAtTime(v.level, context.currentTime, 0.025);
            v.panner.pan.setTargetAtTime(v.pan, context.currentTime, 0.025);
        }
        return true;
    }
    function say(a, ear, kind, path, volume, radius, subtitle) {
        const v = { id: a.id, life: a.life, kind, volume, radius, time: last, patient: a.work?.patient };
        if (!spatial(v, a, ear)) return;
        const previous = active.get(a.id);
        if (previous) stop(previous);
        if (active.size >= 4) return;
        active.set(a.id, v);
        buffer(path).then(data => {
            if (active.get(a.id) !== v) return;
            if (!data || last - v.time > 0.45) return stop(v);
            const source = v.source = context.createBufferSource();
            const gain = context.createGain();
            v.gain = gain.gain;
            v.panner = context.createStereoPanner();
            source.buffer = data;
            v.gain.value = v.level;
            v.panner.pan.value = v.pan;
            source.connect(gain).connect(v.panner).connect(bus);
            source.onended = () => {
                source.disconnect();
                if (active.get(a.id) === v) {
                    active.delete(a.id);
                    v.cancel?.();
                }
            };
            if (kind === 'medic') v.cancel = subtitle?.({ type: 'medic', path, time: last, duration: data.duration });
            source.start();
        });
    }
    function update(s, ear, subtitle) {
        if (s.time < last) reset();
        last = s.time;
        for (const v of active.values()) {
            const a = s.actors[v.id];
            if (!a?.hp || a.life !== v.life || !spatial(v, a, ear) ||
                (v.kind === 'medic' && (a.work?.kind !== 'syringe' || a.work.patient !== v.patient)) ||
                (v.kind === 'fall' && !a.plunge)) stop(v);
        }
        for (const a of s.actors) {
            if (!a?.hp) {
                if (a) states.delete(a.id);
                continue;
            }
            let state = states.get(a.id);
            if (!state || state.life !== a.life) {
                state = { life: a.life };
                states.set(a.id, state);
            }
            if (a.plunge && !state.falling) say(a, ear, 'fall', 'pain/fall-' + cry(), 0.69, 26);
            state.falling = a.plunge;
            const rise = a.fall?.launch?.riseAt;
            if (rise != null && s.time >= rise && state.rise !== rise) {
                state.rise = rise;
                if (s.time - rise < 0.33) say(a, ear, 'rise', 'pain/rise-' + effort(), 0.17, 4.5);
            }
            const aid = a.work?.kind === 'syringe' ? a.work : null;
            if (aid && (aid.patient !== state.patient || aid.left > state.left + 0.15)) {
                if (aid.left > 2.7 && random() < 0.3) {
                    const path = 'medic/' + (a.team ? 'de-' : 'en-') + phrases[a.team]();
                    say(a, ear, 'medic', path, 0.64, 2.85, subtitle);
                }
            }
            state.patient = aid?.patient;
            state.left = aid?.left;
        }
    }
    return { reset, update };
}
