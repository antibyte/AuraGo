import { STEP } from './maps.js';

// Receiving a snapshot does not mean the player has seen it. A blocked main
// thread can leave the last movement keys held in the worker indefinitely.
// Bound the entire interval since the last frame, not each timer callback.
const lead = 6; // 50 ms, at most 43 cm of sprinting

export function simulationClock() {
    let drawn = 0, last = 0, fraction = 0;
    function reset(now) {
        drawn = fraction = 0;
        last = now;
    }
    function resume(now) {
        last = now;
    }
    function presented(game, tick, leg) {
        if (game.leg === leg && Number.isInteger(tick) && tick > drawn && tick <= game.tick) drawn = tick;
    }
    function due(game, now) {
        const elapsed = Math.max(0, Math.min(120, now - last));
        last = now;
        fraction += elapsed / (1000 * STEP);
        const ticks = Math.floor(fraction + 1e-9);
        // Discard unseen wall time. Replaying a backlog with the old inputs
        // after a stall would merely postpone the jump until the next frame.
        fraction -= ticks;
        return game.botsOnly ? ticks : Math.min(ticks, Math.max(0, drawn + lead - game.tick));
    }
    function boundary(remaining) {
        return last - (fraction + remaining) * 1000 * STEP;
    }
    return { reset, resume, presented, due, boundary };
}
