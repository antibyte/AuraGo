// The same clip identifiers drive the build, the radio clock and the player.
export const radioClips = id => [id, id + '-2', id + '-3', id + '-4'];
const lead = 0.095, tail = 0.222;
export const radioPadding = lead + tail;

// Each message in each language keeps its place across rounds. Only the
// presentation consumes this randomness, never a simulation or bot.
export function radioRotation(random = Math.random) {
    const groups = new Map();
    return id => {
        if (!groups.has(id)) groups.set(id, { bag: [] });
        const group = groups.get(id);
        if (!group.bag.length) group.bag = radioClips(id);
        const previous = group.bag.indexOf(group.last);
        let index = Math.floor(random() * (group.bag.length - Number(previous >= 0)));
        if (previous >= 0 && index >= previous) index++;
        group.last = group.bag.splice(index, 1)[0];
        return group.last;
    };
}

// The handset filter is baked into the voice. Open the carrier before the
// first word and let the squelch break through after the last syllable.
export function receiver(context, bus, world, buffer) {
    const active = new Set();
    let queue = Promise.resolve(), epoch = 0, next = 0, offset = 0;
    function emit(data, at, volume, length = 0, noise = false) {
        if (!data) return;
        const source = context.createBufferSource(), gain = context.createGain();
        source.buffer = data;
        source.connect(gain).connect(bus);
        gain.gain.value = volume;
        if (noise) {
            gain.gain.setValueAtTime(0, at);
            gain.gain.linearRampToValueAtTime(0.42, at + 0.012);
            gain.gain.linearRampToValueAtTime(0.34, at + lead * 0.68);
            gain.gain.linearRampToValueAtTime(volume, at + lead + 0.026);
            const release = at + length - tail;
            gain.gain.setValueAtTime(volume, release - 0.04);
            gain.gain.linearRampToValueAtTime(0.47, release + 0.034);
            gain.gain.linearRampToValueAtTime(0.29, release + 0.118);
            gain.gain.linearRampToValueAtTime(0, at + length);
        } else if (length) {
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
            const start = Math.max(context.currentTime, due, next), end = start + lead + speech.duration;
            world.gain.setTargetAtTime(0.54, start, 0.029);
            world.gain.setTargetAtTime(1, end + 0.035, 0.19);
            emit(noise, start, 0.15, speech.duration + radioPadding, true);
            emit(click, start, 0.38, 0.105);
            emit(speech, start + lead, 0.96);
            emit(click, end, 0.28, 0.145);
            next = end + tail;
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
