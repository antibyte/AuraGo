import { arena } from './maps.js';

// One receiver belongs to the physical set on the table. Follow the local
// listener, including free flight, without restarting a loop on every entry.
export function postReceiver(context, output, buffer) {
    let source, ready, request, retry = 0, level = 0, side = 0, phase = 0;
    let gain, pan;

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
    function update(s, ear) {
        const post = s.post;
        if (!post || arena(s.mode) || s.winner >= 0) return stop();
        const dx = post.x - ear.x, dz = post.z - ear.z;
        const dy = (post.y ?? 0) + 1.18 - ear.y - (s.camera ? 0 : (ear.height ?? 1.7) * 0.9);
        const d = Math.hypot(dx, dy, dz);
        if (!(d < 4)) return stop();
        phase = s.time;
        // Keep the receiver audible over the map bed at the interaction
        // distance. Fade the last two metres smoothly to the same cutoff.
        const t = Math.max(0, (d - 2) / 2);
        level = 1.12 * (1 - 0.025 * d) * (1 - t * t * (3 - 2 * t));
        side = (dz * Math.cos(ear.yaw) - dx * Math.sin(ear.yaw)) / (0.45 + d);
        const now = context.currentTime;
        if (source) {
            gain.gain.setTargetAtTime(level, now, 0.028);
            pan.pan.setTargetAtTime(side, now, 0.032);
        } else if (ready) start();
        else if (!request && now >= retry) {
            const token = request = {};
            buffer('foley/post-radio').then(clip => {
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
