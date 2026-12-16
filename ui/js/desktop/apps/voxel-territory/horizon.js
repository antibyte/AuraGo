const takes = [['booms', 'rumble'], ['bursts', 'echo'], ['flight', 'formation']];

// One background event at a time. Its bearing stays in world space even
// when the listener turns, switches shoulders or moves into a tunnel.
export function distantLayers(context, output, buffer, random = Math.random) {
    let current, clock, leg, site, next, last;
    const bag = [], variants = [];
    function clear() {
        current?.source?.stop();
        current = clock = last = undefined;
        bag.length = variants.length = 0;
    }
    function choose() {
        if (!bag.length) {
            bag.push(0, 1, 2);
            for (let i = 2; i > 0; i--) {
                const j = Math.floor(random() * (i + 1));
                [bag[i], bag[j]] = [bag[j], bag[i]];
            }
            if (bag[2] === last) [bag[0], bag[2]] = [bag[2], bag[0]];
        }
        last = bag.pop();
        variants[last] = variants[last] === undefined ? Math.floor(random() * 2) : 1 - variants[last];
        return takes[last][variants[last]];
    }
    function update(s, p, inside, indoor, radioUntil) {
        if (!Number.isFinite(s.time) || s.winner >= 0) return clear();
        if (clock === undefined || clock > s.time || site !== s.index || leg !== s.leg) {
            clear();
            site = s.index;
            leg = s.leg;
            next = s.time + 8 + random() * 9;
        }
        clock = s.time;
        const busy = s.flights?.length > 0;
        if (!current && clock >= next && !busy && clock >= radioUntil) {
            const name = choose();
            const cue = current = {
                angle: random() * Math.PI * 2, sweep: last === 2 ? (random() < 0.5 ? -1.8 : 1.8) : 0,
                rate: 0.945 + random() * 0.1, level: [0.35, 0.26, 0.31][last] * (0.85 + random() * 0.28),
            };
            next = clock + 18 + random() * 24;
            buffer('foley/far-' + name).then(data => {
                if (current !== cue) return;
                if (!data?.duration) {
                    current = null;
                    return;
                }
                const source = cue.source = context.createBufferSource();
                const gain = context.createGain(), pan = context.createStereoPanner();
                cue.gain = gain.gain;
                cue.pan = pan.pan;
                cue.gain.value = cue.amount;
                cue.pan.value = cue.position;
                source.buffer = data;
                source.playbackRate.value = cue.rate;
                cue.start = clock;
                cue.length = data.duration / cue.rate;
                next = Math.max(next, clock + 18) + cue.length;
                source.connect(pan).connect(gain).connect(output);
                source.onended = () => {
                    source.disconnect();
                    pan.disconnect();
                    gain.disconnect();
                    if (current === cue) current = null;
                };
                source.start();
            });
        }
        if (!current) return;
        const c = current, phase = c.length ? Math.min(1, (clock - c.start) / c.length) : 0;
        c.position = 0.72 * Math.sin(c.angle + phase * c.sweep - p.yaw);
        c.amount = c.level * (inside ? 0.08 : indoor ? 0.36 : 1) * (busy || clock < radioUntil ? 0.25 : 1);
        c.pan?.setTargetAtTime(c.position, context.currentTime, 0.09);
        c.gain?.setTargetAtTime(c.amount, context.currentTime, 0.21);
    }
    return { clear, update };
}
