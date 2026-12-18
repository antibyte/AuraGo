// The HUD and the private audio loop use the same phase, including when
// entering a low-health soldier's view partway through a match.
const period = 1.12;
export const critical = a => a?.hp > 0 && a.hp <= 5;

function phase(a, time, since) {
    return Math.max(0, time - Math.max(a.hit || 0, since || 0)) % period;
}

export function heartTint(a, time, since, reduced) {
    if (!critical(a)) return 0;
    if (reduced) return 0.11;
    const t = phase(a, time, since);
    const beat = t < 0.22 ? 0.5 - 0.5 * Math.cos(Math.PI * t / 0.22)
        : 0.5 + 0.5 * Math.cos(Math.PI * (t - 0.22) / (period - 0.22));
    return 0.065 + 0.34 * beat;
}

// Two muted chest resonances with a softer, shorter second valve sound.
// Generate a single mono cycle once. Leave the end silent for a clean loop.
function heartbeatBuffer(context) {
    const rate = context.sampleRate || 48000;
    const buffer = context.createBuffer(1, Math.round(period * rate), rate);
    const samples = buffer.getChannelData(0);
    function beat(offset, hz, decay, gain) {
        const first = Math.round(offset * rate);
        for (let i = first; i < first + rate * 0.36; i++) {
            const t = (i - first) / rate;
            const envelope = (1 - Math.exp(-t * 270)) * Math.exp(-t * decay);
            const angle = 2 * Math.PI * (hz * t + 0.98 * (1 - Math.exp(-t * 37)));
            samples[i] += gain * envelope * (Math.sin(angle) + 0.31 * Math.sin(angle * 1.82) +
                0.14 * Math.sin(angle * 2.95 + 0.3));
        }
    }
    beat(0.014, 54, 22, 0.85);
    beat(0.22, 69, 32, 0.59);
    return buffer;
}

export function heartbeat(context, output) {
    let source, gain, buffer, id, life, origin;
    function stop() {
        if (!source) return;
        const now = context.currentTime;
        gain.gain.setTargetAtTime(0, now, 0.012);
        source.stop(now + 0.065);
        source = null;
    }
    function update(a, time, since) {
        if (!critical(a)) return stop();
        const offset = phase(a, time, since), now = context.currentTime;
        if (source && a.id === id && a.life === life) {
            const drift = Math.abs((now - origin) % period - offset);
            if (Math.min(drift, period - drift) < 0.15) return;
        }
        stop();
        buffer ??= heartbeatBuffer(context);
        const node = source = context.createBufferSource();
        gain = context.createGain();
        gain.gain.value = 0;
        gain.gain.setTargetAtTime(0.18, now, 0.009);
        node.buffer = buffer;
        node.loop = true;
        node.connect(gain).connect(output);
        node.onended = () => node.disconnect();
        node.start(now, offset);
        id = a.id;
        life = a.life;
        origin = now - offset;
    }
    return { update, stop };
}
