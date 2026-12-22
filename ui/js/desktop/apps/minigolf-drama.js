// Cup drama: decides when a putt is exciting enough for slow motion and a closer camera.
// Pure math on [x, y, z] arrays so Node tests can run it. It only scales the time the caller
// hands to physics.step, so the fixed steps, and with them the shot, stay exactly the same.
import { CUP_SPEED, rollDistance } from './minigolf-physics.js';

export const SLOW_SCALE = .35;
// Real seconds: the whole effect, how long the drop stays slow, and the last stretch that eases out.
export const DRAMA_MAX = 1.6;
const DROP_HOLD = .45, EASE_OUT = .3;
// A putt starting closer than this is a tap-in without suspense.
export const DRAMA_MIN_START = 1;
const TRIGGER_DISTANCE = 1.45, AIM_SLACK = .16, SHORT_SLACK = .3, CATCH_MARGIN = 1.15, PASSED = .3;
// The flag stick stands in the middle of the cup.
const STICK_REACH = .12, STICK_HEIGHT = .7;

// Speed left after rolling `distance` metres on flat grass, 0 when the ball stops before that.
export function speedAfter(speed, distance, wetness = 0) {
    const rest = rollDistance(speed, 'grass', wetness) - distance;
    if (!(rest > 0)) return 0;
    let low = 0, high = speed;
    for (let i = 0; i < 24; i++) {
        const middle = (low + high) / 2;
        if (rollDistance(middle, 'grass', wetness) < rest) low = middle; else high = middle;
    }
    return (low + high) / 2;
}

// True while the straight line of the rolling ball reaches the cup closely and slowly enough to drop or lip out.
export function cupBound(position, velocity, cup, cupRadius = .32, wetness = 0) {
    const tx = cup[0] - position[0], tz = cup[2] - position[2], distance = Math.hypot(tx, tz);
    const speed = Math.hypot(velocity[0], velocity[2]);
    if (!(speed > .2) || !(distance < TRIGGER_DISTANCE) || Math.abs(position[1] - cup[1] - .16) > .35) return false;
    const along = (tx * velocity[0] + tz * velocity[2]) / speed;
    if (!(along > 0)) return false;
    if (Math.abs(tx * velocity[2] - tz * velocity[0]) / speed > cupRadius + AIM_SLACK) return false;
    if (rollDistance(speed, 'grass', wetness) < along - cupRadius - SHORT_SLACK) return false;
    return speedAfter(speed, Math.max(0, along - cupRadius), wetness) <= CUP_SPEED * CATCH_MARGIN;
}

export function createDrama() {
    let allowed = false, used = true, active = false, framed = false, dropped = false, passedStick = false, time = 0, drop = 0, scale = 1, wet = 0;
    const out = { scale: 1, blend: 0, active: false, started: false, flag: false };
    function reset() { allowed = false; used = true; active = framed = false; dropped = false; scale = 1; out.scale = 1; out.blend = 0; out.active = out.started = out.flag = false; }
    return {
        reset,
        get scale() { return scale; },
        // One call per stroke; `reduced` keeps real time for the whole shot.
        begin({ from, cup, reduced = false, wetness = 0 }) {
            reset();
            allowed = !reduced && !!cup && Math.hypot(from[0] - cup[0], from[2] - cup[2]) >= DRAMA_MIN_START;
            used = !allowed; passedStick = false; time = 0; drop = 0; wet = wetness;
        },
        // The shot ended: a drop stays slow for a moment, everything else eases out at once.
        finish(sunk = false) {
            if (!active && !framed) { used = true; return; }
            if (sunk) { dropped = true; drop = 0; } else active = framed = false;
        },
        update(dt, ball, cup, cupRadius = .32) {
            out.started = out.flag = false;
            const position = ball?.position, velocity = ball?.velocity;
            if (position && velocity && cup && ball.moving) {
                const dx = cup[0] - position[0], dz = cup[2] - position[2], distance = Math.hypot(dx, dz);
                if (!passedStick && distance < STICK_REACH && position[1] < cup[1] + STICK_HEIGHT && Math.hypot(velocity[0], velocity[2]) > .5) passedStick = out.flag = true;
                if (!used && cupBound(position, velocity, cup, cupRadius, wet)) { used = true; active = true; out.started = true; }
                else if (active && !dropped && distance > cupRadius + PASSED && dx * velocity[0] + dz * velocity[2] < 0) active = framed = false;
                // The close-up outlasts the slow motion while the ball is still on its way into the cup.
                if (framed && !active && !dropped && !(distance < cupRadius || (distance < TRIGGER_DISTANCE && dx * velocity[0] + dz * velocity[2] > 0))) framed = false;
            } else if (!dropped) active = framed = false;
            if (active) framed = true;
            if (dropped && framed) { drop += dt; if (drop >= DROP_HOLD) framed = false; }
            if (active) {
                time += dt;
                if (time >= DRAMA_MAX - EASE_OUT || drop >= DROP_HOLD) active = false;
            }
            const goal = active ? SLOW_SCALE : 1;
            scale += (goal - scale) * (1 - Math.exp(-(active ? 14 : 10) * dt));
            if (Math.abs(scale - goal) < .004) scale = goal;
            out.scale = scale; out.active = active; out.blend = framed ? 1 : 0;
            return out;
        }
    };
}
