// Presentation only. Replayed snapshots, paused frames and local sound settings
// must never consume random numbers from the simulation or alert a bot.
export const painTakes = 10;

export function woundedVoices(context, bus, buffer, random = Math.random) {
    const timers = new Map(), bag = [];
    let voice, leg, previous, quietUntil = 0;

    function take() {
        if (!bag.length) for (let i = 1; i <= painTakes; i++) bag.push(i);
        let index = Math.floor(random() * bag.length);
        if (bag[index] === previous) index = (index + 1) % bag.length;
        previous = bag.splice(index, 1)[0];
        return 'pain/' + previous;
    }

    function stop() {
        if (voice?.source) {
            const now = context.currentTime;
            voice.level.setTargetAtTime(0, now, 0.012);
            voice.source.stop(now + 0.065);
        }
        voice = null;
    }

    function reset() {
        stop();
        timers.clear();
        quietUntil = 0;
    }

    function update(s, listener, tunnel, radioUntil) {
        const { time, actors } = s;
        if (leg !== s.leg) {
            reset();
            leg = s.leg;
        }
        let candidate, nearest = 18;
        // Hold one slot even while its clip is decoding. Recheck the latest
        // snapshot before starting it, including a revive during the fetch.
        const busy = voice || time < quietUntil || time < radioUntil;
        for (const a of actors) {
            if (a.hp !== 0 || !(a.down > time)) {
                timers.delete(a.id);
                continue;
            }
            let timer = timers.get(a.id);
            if (timer?.down !== a.down) {
                timer = { down: a.down, next: time + 2.5 + random() * 3.5 };
                timers.set(a.id, timer);
            }
            if (busy ? timer !== voice?.timer : time < timer.next || a.down - time < 3) continue;
            if (time - Math.max(a.hit ?? 0, a.fall?.launch?.at ?? 0, a.fall?.slide?.at ?? 0) < 1.25) continue;
            const distance = Math.hypot(a.x - listener.x, a.y - listener.y, a.z - listener.z);
            if (distance < nearest) {
                nearest = distance;
                candidate = a;
            }
        }
        if (!candidate) {
            if (voice) {
                stop();
                quietUntil = time + 3;
            }
            return;
        }

        if (!voice) {
            const timer = timers.get(candidate.id);
            timer.next = time + 14 + random() * 6;
            const pending = { timer };
            voice = pending;
            buffer(take()).then(data => { pending.data = data; });
            return;
        }
        if (voice.data === undefined) return;
        const now = context.currentTime;
        const dx = candidate.x - listener.x, dz = candidate.z - listener.z;
        const pan = (dz * Math.cos(listener.yaw) - dx * Math.sin(listener.yaw)) / (nearest + 0.5);
        const separated = tunnel && (candidate.y < -1) !== (listener.y < -1);
        const level = 0.72 * (1 - nearest / 18) / (1 + nearest * 0.13) *
            (separated ? 0.16 : 1) * (time < radioUntil ? 0.28 : 1);
        if (!voice.source) {
            if (!voice.data || time + voice.data.duration > candidate.down) {
                voice = null;
                return;
            }
            const source = context.createBufferSource(), gain = context.createGain(), panner = context.createStereoPanner();
            source.buffer = voice.data;
            source.connect(panner).connect(gain).connect(bus);
            voice.source = source;
            voice.level = gain.gain;
            voice.pan = panner.pan;
            voice.level.value = level;
            voice.pan.value = pan;
            quietUntil = time + voice.data.duration + 3 + random() * 3;
            source.onended = () => {
                source.disconnect();
                if (voice?.source === source) voice = null;
            };
            source.start();
        } else {
            voice.level.setTargetAtTime(level, now, 0.045);
            voice.pan.setTargetAtTime(pan, now, 0.045);
        }
    }

    return { update, reset };
}
