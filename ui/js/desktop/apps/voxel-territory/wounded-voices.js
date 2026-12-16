// Presentation only. Replayed snapshots, paused frames and local sound settings
// must never consume random numbers from the simulation or alert a bot.
export const painTakes = 10;

export function woundedVoices(context, bus, buffer, random = Math.random) {
    const heard = new Map(), bag = [];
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
        heard.clear();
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
        // A queued radio call can outlast the entire cue. Start it ducked
        // in that case, using the same gain as a call during playback.
        for (const a of actors) {
            if (a.hp !== 0 || !(a.down > time) || !(a.painAt > 0)) {
                heard.delete(a.id);
                continue;
            }
            if (voice) {
                if (voice.id !== a.id || voice.at !== a.painAt) continue;
            } else if (time < quietUntil || heard.get(a.id) === a.painAt || a.down - time < 3 ||
                time < a.painAt || time - a.painAt > 1.25) continue;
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
            heard.set(candidate.id, candidate.painAt);
            const pending = { id: candidate.id, at: candidate.painAt };
            voice = pending;
            buffer(take()).then(data => { pending.data = data; });
            return;
        }
        if (voice.data === undefined) return;
        const now = context.currentTime;
        const dx = candidate.x - listener.x, dz = candidate.z - listener.z;
        const pan = (dz * Math.cos(listener.yaw) - dx * Math.sin(listener.yaw)) / (nearest + 0.5);
        const separated = tunnel && (candidate.y < -1) !== (listener.y < -1);
        const nearGain = 1 - 0.24 * Math.max(0, 1 - nearest / 3);
        const level = 0.72 * nearGain * (1 - nearest / 18) / (1 + nearest * 0.13) *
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
