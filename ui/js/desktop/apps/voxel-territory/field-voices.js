import { hitVoices, takeRotation } from './audio-takes.js';

// These are local performances, not radio commands. Remember the action
// even when it started out of earshot, so walking up cannot roll it again.
export function fieldVoices(context, bus, buffer, random = Math.random) {
    const ten = Array.from({ length: 10 }, (_, i) => i + 1);
    const effort = takeRotation(ten, random), cry = takeRotation([1, 2, 3], random);
    const phrases = [takeRotation(ten, random), takeRotation(ten, random)];
    const reflex = takeRotation(hitVoices, random);
    const states = new Map(), active = new Map();
    let last = -1, camera, tunnel;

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
        const hit = v.kind === 'hit';
        if (hit && tunnel && (a.y < -1) !== (ear.y < -1)) return false;
        // Free flight supplies eye height. Two soldiers use their base positions.
        const y = a.y + (hit && camera ? 0.85 * a.height : 0);
        const d = Math.hypot(x, y - ear.y, z);
        if (!(d < v.radius)) return false;
        if (hit) {
            const fade = Math.max(0, d - 1);
            v.level = v.volume * (a === ear ? 1 : 0.58 * (1 - fade * fade * (3 - 2 * fade)));
        } else if (v.kind === 'medic') {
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
        if (active.size >= 4 && !(a === ear && (kind === 'hit' || kind === 'fall'))) return;
        if (kind === 'hit') path = 'pain/' + reflex();
        active.set(a.id, v);
        buffer(path).then(data => {
            if (active.get(a.id) !== v) return;
            if (!data || last - v.time > (kind === 'hit' ? 0.12 : 0.45)) return stop(v);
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
            // Let the cloth impact lead the reflex by a few milliseconds.
            source.start(kind === 'hit' ? context.currentTime + 0.04 : 0);
        });
    }
    function update(s, ear, subtitle, events = [], hasTunnel = false) {
        if (s.time < last) reset();
        last = s.time;
        camera = s.camera;
        tunnel = hasTunnel;
        for (const v of active.values()) {
            const a = s.actors[v.id];
            if (!a || a.life !== v.life || (v.kind === 'fall' ? !a.plunge : !a.hp && v.kind !== 'hit') ||
                (v.kind === 'medic' && (a.work?.kind !== 'syringe' || a.work.patient !== v.patient)) ||
                !spatial(v, a, ear)) stop(v);
        }
        for (const a of s.actors) {
            if (!a?.hp && !a?.plunge) {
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
            if (a.plunge) continue;
            const rise = a.fall?.launch?.riseAt;
            if (rise != null && s.time >= rise && state.rise !== rise) {
                state.rise = rise;
                if (s.time - rise < 0.33) say(a, ear, 'rise', 'pain/rise-' + effort(), 0.17, 4.5);
            }
            const aid = a.work?.kind === 'syringe' ? a.work : null;
            if (aid && (aid.patient !== state.patient || aid.left > state.left + 0.15)) {
                if (aid.left > 2.7 && random() < 0.3) {
                    const path = 'medic/' + (a.team ? 'de-' : 'en-') + phrases[a.team]();
                    say(a, ear, 'medic', path, 1.32, 2.85, subtitle);
                }
            }
            state.patient = aid?.patient;
            state.left = aid?.left;
        }
        // Anchor the sound at the victim, even for a distant shooter. The
        // hit zone records whether the victim was active at the instant of impact.
        for (const e of events) {
            if (e.type !== 'shot' || !e.hit || e.code === 'down' || e.time < s.viewSince || last - e.time > 0.25) continue;
            const a = s.actors[e.victim];
            if (!a || a.plunge) continue;
            const state = states.get(a.id) ?? { life: a.life };
            if (e.time - (state.lastHit ?? -1) < 0.36) continue;
            state.lastHit = e.time;
            states.set(a.id, state);
            say(a, ear, 'hit', null, 0.82, 2);
        }
    }
    return { reset, update };
}
