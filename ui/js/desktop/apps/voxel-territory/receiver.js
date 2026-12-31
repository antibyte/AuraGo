import { fourTakes, takeRotation } from './audio-takes.js';

// Each side has three distinct airstrike warnings and five closing calls per outcome.
export function radioClips(id) {
    if (id.endsWith('-airstrike')) return [id, id + '-2', id + '-3'];
    const clips = fourTakes(id);
    if (/-(thirty|win|defeat)$/.test(id)) clips.push(id + '-5');
    return clips;
}
export const missionCalls = ['tank-repair', 'tank-stop', 'wagon-repair', 'wagon-stop', 'depot-guard', 'depot-defuse'];
const lead = 0.095, tail = 0.222;
export const radioPadding = lead + tail;

// Each message in each language keeps its place across rounds. Only the
// presentation consumes this randomness, never a simulation or bot.
export function radioRotation(random = Math.random) {
    const groups = new Map();
    function choose(id) {
        const clip = choose.peek(id);
        groups.get(id).next = null;
        return clip;
    }
    // Load deadline and result lines ahead of time. A replay, a switch of
    // faction or an early win must not consume any unheard recordings.
    choose.peek = id => {
        if (!groups.has(id)) groups.set(id, { pick: takeRotation(radioClips(id), random) });
        const group = groups.get(id);
        return group.next ??= group.pick();
    };
    return choose;
}

// The handset filter is baked into the voice. Open the carrier before the
// first word and let the squelch break through after the last syllable.
export function receiver(context, bus, world, buffer) {
    const active = new Set();
    let queue = Promise.resolve(), epoch = 0, next = 0, offset = 0;
    function emit(line, data, at, volume, length = 0, noise = false) {
        if (!data) return;
        const source = context.createBufferSource(), gain = context.createGain();
        source.buffer = data;
        source.connect(gain).connect(line.channel);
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
        line.sources.add(source);
        source.onended = () => {
            source.disconnect();
            line.sources.delete(source);
            if (!line.sources.size) {
                line.channel.disconnect();
                active.delete(line);
            }
        };
        if (noise) {
            source.loop = true;
            offset = (offset + 1.073) % data.duration;
        }
        source.start(at, noise ? offset : 0);
        if (length) source.stop(at + length);
    }

    // Work backwards so a short third call cannot bring back the first over the second.
    function mix(at) {
        let coveredUntil = at;
        for (const line of [...active].reverse()) {
            if (line.until <= at) continue;
            const level = line.channel.gain;
            level.cancelScheduledValues(at);
            if (coveredUntil > at) level.setTargetAtTime(0.28, at, 0.02);
            if (coveredUntil < line.until) level.setTargetAtTime(1, coveredUntil, 0.07);
            coveredUntil = Math.max(coveredUntil, line.until);
        }
        world.gain.cancelScheduledValues(at);
        if (coveredUntil > at) {
            world.gain.setTargetAtTime(0.54, at, 0.029);
            world.gain.setTargetAtTime(1, Math.max(at, coveredUntil - tail + 0.035), 0.19);
        } else world.gain.setTargetAtTime(1, at, 0.025);
    }

    function call(clip, delay, priority = false) {
        if (priority) reset(true);
        const id = epoch, due = context.currentTime + delay;
        const ready = Promise.all([buffer('radio/' + clip), buffer('foley/static'), buffer('foley/switch')]);
        // A later line may come out of the decode cache before the first one.
        queue = queue.then(async () => {
            const [speech, noise, click] = await ready;
            if (id !== epoch || !speech || context.currentTime - due > 2.5) return;
            const start = Math.max(context.currentTime, due, next), end = start + lead + speech.duration;
            const line = { channel: context.createGain(), sources: new Set(), start, until: end + tail };
            line.channel.connect(bus);
            active.add(line);
            mix(start);
            emit(line, noise, start, 0.15, speech.duration + radioPadding, true);
            emit(line, click, start, 0.38, 0.105);
            emit(line, speech, start + lead, 0.96);
            emit(line, click, end, 0.28, 0.145);
            next = line.until;
            return next;
        });
        return queue;
    }

    function reset(keepPlaying) {
        epoch++;
        queue = Promise.resolve();
        next = 0;
        const now = context.currentTime;
        for (const line of active) {
            if (keepPlaying && line.start <= now) continue;
            for (const source of line.sources) source.stop();
            active.delete(line);
        }
        mix(now);
    }
    return { call, clear: () => reset(false) };
}
