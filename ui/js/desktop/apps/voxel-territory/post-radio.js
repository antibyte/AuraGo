import { arena } from './maps.js';

// Site IDs stay stable even when the campaign order changes.
const stations = ['tripoli', 'tripoli', 'tripoli', 'rhein', 'rhein', 'alpen', 'alpen'];

// Each band follows the match clock, even while out of earshot.
function speaker(context, output, buffer) {
    let source, ready, request, retry = 0, level = 0, side = 0, phase = 0;
    let gain, pan, tuned;

    function stop() {
        request = null;
        if (!source) return;
        const now = context.currentTime;
        gain.gain.cancelScheduledValues(now);
        gain.gain.setTargetAtTime(0, now, 0.008);
        source.stop(now + 0.04);
        source = null;
    }
    function start() {
        const node = source = context.createBufferSource();
        node.buffer = ready;
        node.loop = true;
        // A fast camera switch may re-enter range during the previous fade.
        // Leave that source's gain automation independent until it stops.
        const volume = gain = context.createGain(), stereo = pan = context.createStereoPanner();
        volume.gain.value = 0;
        node.connect(stereo);
        stereo.connect(volume).connect(output);
        node.onended = () => {
            node.disconnect();
            stereo.disconnect();
            volume.disconnect();
        };
        const now = context.currentTime;
        pan.pan.value = side;
        gain.gain.setTargetAtTime(level, now, 0.032);
        node.start(now, phase % ready.duration);
    }
    function update(path, time, ear, set, d, radius, volume) {
        if (tuned !== path) {
            stop();
            ready = null;
            retry = 0;
            tuned = path;
        }
        phase = time;
        const t = Math.max(0, 2 * d / radius - 1);
        level = volume * (1 - 0.025 * d) * (1 - t * t * (3 - 2 * t));
        side = ((set.z - ear.z) * Math.cos(ear.yaw) - (set.x - ear.x) * Math.sin(ear.yaw)) / (0.45 + d);
        const now = context.currentTime;
        if (source) {
            gain.gain.setTargetAtTime(level, now, 0.028);
            pan.pan.setTargetAtTime(side, now, 0.032);
        } else if (ready) start();
        else if (!request && now >= retry) {
            const token = request = {};
            buffer(path).then(clip => {
                if (request !== token) return;
                request = null;
                if (!clip) retry = context.currentTime + 1;
                else {
                    ready = clip;
                    start();
                }
            });
        }
    }
    return { update, stop };
}

export function postReceiver(context, output, buffer) {
    const field = speaker(context, output, buffer), music = speaker(context, output, buffer);
    function stop() {
        field.stop();
        music.stop();
    }
    function update(s, ear, world) {
        if (s.winner >= 0) return stop();
        const y = ear.y + (s.camera ? 0 : (ear.height ?? 1.7) * 0.9);
        const post = s.post;
        const d = post && !arena(s.mode)
            ? Math.hypot(post.x - ear.x, (post.y ?? 0) + 1.18 - y, post.z - ear.z) : Infinity;
        if (d < 4) field.update('foley/post-radio', s.time, ear, post, d, 4, 1.12);
        else field.stop();

        // All domestic sets carry the same broadcast. Two nearby sets must
        // not double the level or create a second, slightly delayed copy.
        const radios = world?.carving?.radios, station = stations[world?.index];
        if (!station || !radios?.size) return music.stop();
        let nearest, range2 = 9;
        for (const set of radios.keys()) {
            const dx = set.x - ear.x, dy = set.y - y, dz = set.z - ear.z;
            const distance2 = dx * dx + dy * dy + dz * dz;
            if (distance2 < range2) {
                nearest = set;
                range2 = distance2;
            }
        }
        if (!nearest) return music.stop();
        music.update('music/valve-' + station, s.time, ear, nearest, Math.sqrt(range2), 3, 0.68);
    }
    return { update, stop };
}
