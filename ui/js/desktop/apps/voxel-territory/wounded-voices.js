// Presentation only. Replayed snapshots, paused frames and local sound settings
// must never consume random numbers from the simulation or alert a bot.
const shared = 16;
export const painTakes = shared + 4;
export const painName = (take, team) => take <= shared ? String(take) : (team ? 'de-' : 'en-') + take;
export const painFiles = Array.from({ length: painTakes }, (_, i) =>
    i < shared ? [String(i + 1)] : [painName(i + 1, 0), painName(i + 1, 1)]).flat();

export function woundedVoices(context, bus, buffer, random = Math.random) {
    const heard = new Map(), bag = [];
    let voice, leg, previous, quietUntil = 0, last = 0;

    function take(failed) {
        if (!bag.length) for (let i = 1; i <= painTakes; i++) bag.push(i);
        let index = Math.floor(random() * bag.length);
        while (bag.length > 2 && (bag[index] === previous || bag[index] === failed)) index = (index + 1) % bag.length;
        return bag[index];
    }

    function stop() {
        voice?.cancel?.();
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
        quietUntil = last = 0;
    }

    function load(pending) {
        pending.data = undefined;
        pending.take = take(pending.take);
        buffer('pain/' + painName(pending.take, pending.team)).then(data => { pending.data = data; }, () => { pending.data = null; });
    }

    function update(s, listener, tunnel, radioUntil, subtitle, volume = 1) {
        const { time, actors } = s;
        if (leg !== s.leg || time < last) {
            reset();
            leg = s.leg;
        }
        last = time;
        let current, distance = 23, candidate, nearest = 23;
        // Keep recent cues eligible while a nearby casualty finishes a line.
        // Decode reservations are not proof that a source actually started.
        for (const a of actors) {
            if (a.hp !== 0 || !(a.down > time) || !(a.painAt > 0)) {
                heard.delete(a.id);
                continue;
            }
            if (time - Math.max(a.hit ?? 0, a.fall?.launch?.at ?? 0, a.fall?.slide?.at ?? 0) < 1.25) continue;
            const d = Math.hypot(a.x - listener.x, a.y - listener.y, a.z - listener.z);
            if (d >= 23) continue;
            const active = voice?.id === a.id && voice.at === a.painAt;
            if (!active || !voice.source) {
                if (heard.get(a.id) === a.painAt || a.down - time < 0.6 ||
                    time < a.painAt || time - a.painAt > 4.5 || (active && time - voice.queued > 2.5)) continue;
            }
            if (active) {
                current = a;
                distance = d;
            } else if (d < nearest) {
                nearest = d;
                candidate = a;
            }
        }
        // Do not chatter between similar distances. A fresh close cry can
        // replace a distant one after its attack, including a change of POV.
        if (voice && !current) {
            if (voice.source) quietUntil = time + 0.85;
            stop();
        } else if (current && candidate && (candidate.id === listener.id || (nearest < 5 && nearest + 5 < distance)) &&
            (!voice.source || time - voice.started > 0.8)) {
            stop();
            quietUntil = time + 0.07;
        }
        if (!voice) {
            // Leave room for nearby calls in a crowded match. A far cry
            // never reserves the channel during this extra breathing space.
            const pause = nearest < 5 ? 0 : 0.23 + nearest * 0.03;
            if (!candidate || (quietUntil && time < quietUntil + pause)) return;
            voice = { id: candidate.id, team: candidate.team, at: candidate.painAt, queued: time, retries: 2 };
            load(voice);
            return;
        }
        if (voice.data === undefined) return;
        if (!voice.data) {
            if (voice.retries-- > 0) {
                bag.splice(bag.indexOf(voice.take), 1);
                load(voice);
            }
            else {
                stop();
                quietUntil = time + 0.85;
            }
            return;
        }
        const now = context.currentTime;
        const dx = current.x - listener.x, dz = current.z - listener.z;
        const pan = (dz * Math.cos(listener.yaw) - dx * Math.sin(listener.yaw)) / (distance + 0.5);
        const separated = tunnel && (current.y < -1) !== (listener.y < -1);
        const nearGain = 1 - 0.24 * Math.max(0, 1 - distance / 3);
        // Preserve the close mix. Ease the middle distance down more slowly
        // so dialogue and firefights do not mask most off-camera casualties.
        const falloff = distance <= 3 ? (1 - distance / 18) / (1 + distance * 0.13)
            : (1 - 3 / 18) / 1.39 * (23 - distance) / 20 / (1 + (distance - 3) * 0.047);
        const level = 0.72 * nearGain * falloff * (separated ? 0.16 : 1) * (time < radioUntil ? 0.45 : 1);
        if (!voice.source) {
            const source = context.createBufferSource(), gain = context.createGain(), panner = context.createStereoPanner();
            source.buffer = voice.data;
            source.connect(panner).connect(gain).connect(bus);
            voice.source = source;
            voice.level = gain.gain;
            voice.pan = panner.pan;
            voice.level.value = level;
            voice.pan.value = pan;
            voice.started = time;
            source.onended = () => {
                source.disconnect();
                if (voice?.source === source) {
                    voice.cancel?.();
                    voice = null;
                    quietUntil = last + 0.85;
                }
            };
            source.start();
            previous = voice.take;
            bag.splice(bag.indexOf(previous), 1);
            heard.set(current.id, current.painAt);
        } else {
            voice.level.setTargetAtTime(level * Math.min(1, (current.down - time) / 0.28), now, 0.045);
            voice.pan.setTargetAtTime(pan, now, 0.045);
        }
        // A faint cry can carry further than intelligible speech. Check
        // the current listener on every frame, including spectator changes.
        // Hysteresis prevents flicker while hovering near the cutoff.
        if (voice.take !== 17 && voice.take !== 18) return;
        const mixed = level * volume * Math.min(1, (current.down - time) / 0.28);
        const clear = !separated && distance <= (voice.captioned ? 9 : 8) &&
            mixed >= (voice.captioned ? 0.078 : 0.095);
        if (!clear && voice.captioned) {
            voice.cancel?.();
            voice.cancel = null;
            voice.captioned = false;
        }
        const remaining = voice.data.duration - (time - voice.started);
        if (clear && !voice.captioned && subtitle && remaining >= 0.55) {
            voice.captioned = true;
            const cancel = subtitle({ type: 'pain', time, duration: remaining,
                path: voice.take === 17 ? 'pain-help' : 'pain-die' });
            if (typeof cancel === 'function') voice.cancel = cancel;
        }
    }

    return { update, reset };
}
