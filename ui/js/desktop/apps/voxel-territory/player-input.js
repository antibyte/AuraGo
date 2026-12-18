import { STEP } from './maps.js';

const tickMS = 1000 * STEP;

// Pointer lock can report an isolated cursor warp in the middle of a flick.
// Check individual device reports before adding them, never the angle of a
// whole frame. A fast turn made up of normal reports must keep its full travel.
export function mouseAim() {
    let previous = -Infinity;
    function read(event, samples, factor, emit) {
        let x = 0, y = 0, start, end;
        // Some browsers expose stationary screen coordinates in the pointer
        // samples under lock, but supply relative motion on the mouse event.
        if (!samples?.some(s => s.movementX || s.movementY)) samples = [event];
        for (const s of samples) {
            const { movementX: dx, movementY: dy, timeStamp: at } = s;
            if (!Number.isFinite(at) || at < previous || (!dx && !dy)) continue;
            const distance = Math.hypot(dx, dy);
            // Allow more travel on a low-polling mouse or a merged report.
            // A rejected warp must not change the baseline for the next one.
            const limit = Math.min(0.78, 0.18 + (at - previous) * 0.055);
            if (!Number.isFinite(distance) || distance > 560 || distance * factor > limit) continue;
            previous = at;
            if (start !== undefined && at - start >= tickMS) {
                emit(x * factor, -y * factor, end);
                x = y = 0;
                start = undefined;
            }
            start ??= at;
            end = at;
            x += dx;
            y += dy;
        }
        if (x || y) emit(x * factor, -y * factor, end);
    }
    return { read, reset(at) { previous = at; } };
}

// Browser event timestamps are relative to the window. The worker has its
// own time origin. Merge key edges and mouse samples on one timeline even
// when a coalesced pointer event arrives after a newer keyboard event.
export function controlQueue(apply) {
    const pending = [];
    function push(data, now) {
        data.at = Number.isFinite(data.at) ? Math.min(data.at, now) : now;
        // Bound memory during a render stall. Fold old button states so a
        // release cannot be lost, and do not bank camera turns for later.
        if (pending.length >= 128) {
            const oldest = pending.shift();
            if (oldest.kind !== 'look') apply(oldest);
        }
        let i = pending.length;
        while (i && pending[i - 1].at > data.at) i--;
        pending.splice(i, 0, data);
    }
    function advance(until, now) {
        while (pending.length && pending[0].at <= until) {
            const data = pending.shift();
            if (data.kind === 'look' && now - data.at > 6 * tickMS) continue;
            apply(data);
        }
    }
    return { push, advance, clear() { pending.length = 0; } };
}
