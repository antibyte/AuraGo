// The handset EQ and gentle saturation are printed on each male take.
// A live noise floor follows the actual decoded line, including during
// pause/resume. Use a different point on the receiver bed on every call.
export function receiver(context, bus, world, buffer) {
    const active = new Set();
    let queue = Promise.resolve(), epoch = 0, next = 0, offset = 0;
    function emit(data, at, volume, length = 0, noise = false) {
        if (!data) return;
        const source = context.createBufferSource(), gain = context.createGain();
        source.buffer = data;
        source.connect(gain).connect(bus);
        gain.gain.value = volume;
        if (length) {
            gain.gain.setValueAtTime(0, at);
            gain.gain.linearRampToValueAtTime(volume, at + 0.012);
            gain.gain.setValueAtTime(volume, at + length - 0.042);
            gain.gain.linearRampToValueAtTime(0, at + length);
        }
        active.add(source);
        source.onended = () => {
            source.disconnect();
            active.delete(source);
        };
        if (noise) {
            source.loop = true;
            offset = (offset + 1.073) % data.duration;
        }
        source.start(at, noise ? offset : 0);
        if (length) source.stop(at + length);
    }

    function call(clip, delay) {
        const id = epoch, due = context.currentTime + delay;
        const ready = Promise.all([buffer('radio/' + clip), buffer('foley/static'), buffer('foley/switch')]);
        // A later line may come out of the decode cache before the first one.
        queue = queue.then(async () => {
            const [speech, noise, click] = await ready;
            if (id !== epoch || !speech || context.currentTime - due > 2.5) return;
            const start = Math.max(context.currentTime, due, next), end = start + 0.055 + speech.duration;
            world.gain.setTargetAtTime(0.54, start, 0.029);
            world.gain.setTargetAtTime(1, end + 0.035, 0.19);
            emit(noise, start, 0.074, speech.duration + 0.18, true);
            emit(click, start, 0.17, 0.105);
            emit(speech, start + 0.055, 0.96);
            emit(click, end, 0.105, 0.145);
            next = end + 0.18;
        });
    }

    function clear() {
        epoch++;
        queue = Promise.resolve();
        next = 0;
        world.gain.cancelScheduledValues(context.currentTime);
        world.gain.setTargetAtTime(1, context.currentTime, 0.025);
        for (const source of active) source.stop();
        active.clear();
    }
    return { call, clear };
}
