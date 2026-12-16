import { clamp, wrap } from './maps.js';

// Camera selection is presentation-only. Never pass the teammate ID to the worker.
export function follow(s, previous = -1, direction = 0) {
    const self = s.actors[s.player];
    if (self.hp || self.down) return -1;
    const living = s.actors.filter((a) => a.team === self.team && a.hp && a.id !== s.player);
    if (!living.length) return -1;
    const index = living.findIndex((a) => a.id === previous);
    return living[index < 0 ? 0 : (index + direction + living.length) % living.length].id;
}

// A shared slope keeps the motion continuous across poses. Flatten it at
// stops and reversals so an eased corner cannot carry a bot past its cover.
function slope(incoming, outgoing) {
    return incoming * outgoing <= 0 ? 0 : 2 * incoming * outgoing / (incoming + outgoing);
}

function tween(track, j, t, key) {
    const prev = track[j - 1], left = track[j], right = track[j + 1], next = track[j + 2];
    const start = left.pose[key];
    if (!right || t === 0) return start;
    const delta = (a, b) => {
        const d = b.pose[key] - a.pose[key];
        return key === 'yaw' ? wrap(d) : d;
    };
    const d = delta(left, right);
    if (!d || left.pose.climbing || right.pose.climbing) return start + d * t;
    const span = right.tick - left.tick;
    const enter = prev ? slope(delta(prev, left) * span / (left.tick - prev.tick), d) : d;
    const leave = next ? slope(d, delta(right, next) * span / (next.tick - right.tick)) : d;
    return start + t * d + t * (1 - t) * ((1 - t) * (enter - d) + t * (d - leave));
}

// The simulation advances a different quarter of the squad on each tick.
// Keep the two surrounding actual poses instead of interpolating duplicate
// snapshots. The local view and all life transitions remain immediate.
export function playback() {
    const tracks = [];
    let renderTick, previousFrame, received, latest;
    function push(s, now) {
        if (!latest || s.leg !== latest.leg || s.tick < latest.tick) {
            tracks.length = 0;
            renderTick = previousFrame = undefined;
        }
        latest = s;
        received = now;
        for (const a of s.actors) {
            if (!s.botsOnly && a.id === s.player) continue;
            const track = (tracks[a.id] ??= []);
            const last = track.at(-1);
            const tick = Math.max(0, s.tick - ((s.tick - (a.id % 4) + 4) % 4));
            if (
                !a.hp ||
                (last &&
                    (last.pose.life !== a.life ||
                        tick - last.tick > 16 ||
                        Math.hypot(a.x - last.pose.x, a.z - last.pose.z) > 2.6))
            ) {
                track.length = 0;
            } else if (last && tick === last.tick) continue;
            if (!a.hp) continue;
            // Ease a stand/crouch over 200 ms on the worker timeline. A
            // reversal starts at the displayed height, even at a low frame rate.
            let height = a.height, stance;
            if (track.length && !a.climbing && !last.pose.climbing && height >= 1 && last.pose.height >= 1) {
                stance = last.pose.height === height ? last.stance : { start: last.tick, from: last.height };
                if (stance) {
                    const t = (tick - stance.start) / 24;
                    if (t >= 1) stance = undefined;
                    else height = stance.from + (height - stance.from) * t * t * (3 - 2 * t);
                }
            }
            track.push({ tick, pose: a, height, stance });
            if (track.length > 6) track.shift();
        }
    }
    function sample(now) {
        const target = latest.tick + clamp((now - received) * 0.12, 0, 3) - 6;
        const delta = previousFrame === undefined ? 0 : Math.max(0, (now - previousFrame) * 0.12);
        previousFrame = now;
        if (renderTick === undefined || delta > 14 || Math.abs(target - renderTick) > 14) renderTick = target;
        else renderTick += clamp(target - renderTick, delta * 0.75, delta * 1.25);
        renderTick = Math.min(latest.tick, renderTick);
        const actors = latest.actors.map((a) => {
            const track = tracks[a.id];
            if ((!latest.botsOnly && a.id === latest.player) || !a.hp || !track?.length) return a;
            let j = 0;
            while (j + 1 < track.length && track[j + 1].tick < renderTick) j++;
            const left = track[j],
                right = track[j + 1] || left,
                b = left.pose,
                c = right.pose;
            const t = clamp((renderTick - left.tick) / Math.max(1, right.tick - left.tick), 0, 1);
            const blend = (k) => b[k] + (c[k] - b[k]) * t;
            return {
                ...a,
                // Sample foot contacts on the same timeline as position, including
                // frames between worker messages and held poses during stalls.
                poseTime: latest.time - (latest.tick - clamp(renderTick, left.tick, right.tick)) / 120,
                // Start the reach as soon as the ladder pulls the actor into
                // alignment. That displacement is not part of a stride.
                climbing: b.climbing ? t < 0.5 || c.climbing : t > 0 && c.climbing,
                ladderYaw: b.climbing ? b.ladderYaw : c.ladderYaw,
                ladder: b.climbing ? b.ladder : c.ladder,
                x: tween(track, j, t, 'x'),
                y: blend('y'),
                z: tween(track, j, t, 'z'),
                pitch: tween(track, j, t, 'pitch'),
                height: left.height + (right.height - left.height) * t,
                yaw: tween(track, j, t, 'yaw'),
                pace: blend('pace'),
                speed: blend('speed'),
                lean: blend('lean'),
            };
        });
        return { ...latest, actors };
    }
    return { push, sample };
}
