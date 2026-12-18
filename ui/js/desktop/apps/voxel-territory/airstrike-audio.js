// Each bomb already has a natural reflection tail. Keep the pressure
// wave and hearing effect separate from the recorded report.
export function airstrikeReport(e, distance, pan, sheltered, emit) {
    const near = 1 / Math.hypot(1, distance / 37);
    const level = (0.32 + 0.81 * near) * (sheltered ? 0.7 : 1);
    const side = pan * (0.58 + 0.28 * near);
    const pitch = 1 + 0.047 * Math.sin(e.x * 2.71 + e.z * 1.36);
    // About 1.5 dB more presence through the existing peak limiter.
    emit('blast-heavy', level * 2, side, 0, 0.86 * pitch);
}

function hold(param, time) {
    if (param.cancelAndHoldAtTime) param.cancelAndHoldAtTime(time);
    else {
        const value = param.value;
        param.cancelScheduledValues(time);
        param.setValueAtTime(value, time);
    }
}

// Two paths under the same volume control and peak limiter. Further
// impacts remain audible through the temporary loss of high frequencies.
export function hearing(context, master) {
    const world = context.createBiquadFilter(), blast = context.createBiquadFilter();
    const level = context.createGain(), ring = context.createGain();
    for (const filter of [world, blast]) {
        filter.type = 'lowpass';
        filter.frequency.value = 20000;
        filter.Q.value = -3;
    }
    world.connect(level).connect(master);
    blast.connect(master);
    ring.gain.value = 0;
    ring.connect(master);
    let tone, end = 0, listener, life;
    const paths = [[world.frequency, 20000, 640, 2100], [level.gain, 1, 0.24, 0.51],
        [blast.frequency, 20000, 1320, 3600]];

    function clear() {
        if (!end) return;
        const now = context.currentTime;
        for (const [param, normal] of paths) {
            param.cancelScheduledValues(now);
            param.setValueAtTime(normal, now);
        }
        ring.gain.cancelScheduledValues(now);
        ring.gain.setValueAtTime(0, now);
        tone?.stop(now);
        tone = null;
        end = 0;
    }

    function deafen() {
        const now = context.currentTime;
        const fresh = !tone || now >= end;
        end = now + 10;
        for (const [param, normal, muffled, recovering] of paths) {
            hold(param, now);
            if (fresh) param.setValueAtTime(normal, now + 0.066);
            param.linearRampToValueAtTime(muffled, now + 0.125);
            param.setValueAtTime(muffled, now + 5.7);
            param.linearRampToValueAtTime(recovering, now + 8.45);
            param.linearRampToValueAtTime(normal, end);
        }
        if (fresh) {
            const source = tone = context.createOscillator();
            source.frequency.setValueAtTime(2840, now);
            source.frequency.linearRampToValueAtTime(2480, now + 2.8);
            source.connect(ring);
            source.onended = () => {
                source.disconnect();
                if (tone === source) tone = null;
            };
            source.start(now);
        }
        // A whole stick of bombs refreshes one restrained ringing tail.
        hold(ring.gain, now);
        ring.gain.linearRampToValueAtTime(0.015, now + 0.27);
        ring.gain.linearRampToValueAtTime(0.007, now + 3.2);
        ring.gain.linearRampToValueAtTime(0, end);
        tone.stop(end);
    }
    return {
        world, blast, deafen, clear,
        listen(id, spawn) {
            if (id !== listener || life !== spawn) clear();
            listener = id;
            life = spawn;
        },
    };
}
