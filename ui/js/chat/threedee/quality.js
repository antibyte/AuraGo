// Quality ladder and governor of the ThreeDee stage. The stage renders with LADDER[tier]; the governor walks
// finer rungs in between, so that the resolution goes down first and effects only afterwards.

export const LADDER = Object.freeze([
    Object.freeze({ name: 'high', dpr: 1.5, msaa: 4, reflection: 0.5, bloom: 5, bloomStep: 2 }),
    Object.freeze({ name: 'medium', dpr: 1.0, msaa: 2, reflection: 0.33, bloom: 3, bloomStep: 4 }),
    Object.freeze({ name: 'low', dpr: 0.75, msaa: 0, reflection: 0.25, bloom: 3, bloomStep: 4 })
]);

// [tier, highest pixel ratio], best first
const RUNGS = [[0, 1.5], [0, 1.25], [0, 1.0], [1, 1.0], [1, 0.85], [2, 0.75]];
const WINDOW_MS = 4000;
const SETTLE_MS = 1500;
const BUDGET = 16.7;
const LOW_BUDGET = 33.4;

// `tier`: where to start, `bestTier`: how far up it may go. sample() returns the tier to use after a step,
// otherwise null; `dpr` holds the pixel ratio cap of the current rung and changes with every step.
export function createGovernor(tier = 0, bestTier = 0) {
    const best = Math.max(0, RUNGS.findIndex(r => r[0] === bestTier));
    let rung = Math.max(best, RUNGS.findIndex(r => r[0] === tier));
    let ratio = 2;                  // of the device
    let time = -SETTLE_MS;          // pictures right after the start are not typical
    let frames = 0;
    let frameSum = 0;
    let gpuSum = 0;
    let gpuFrames = 0;
    let good = 0;
    let lastUp = false;
    let lockedUp = false;
    let disposed = false;

    function reset(wait) {
        time = -wait;
        frames = 0;
        frameSum = 0;
        gpuSum = 0;
        gpuFrames = 0;
    }

    // moves to the next rung that changes something on this screen
    function move(direction) {
        const [fromTier, fromCap] = RUNGS[rung];
        for (let i = rung + direction; i >= best && i < RUNGS.length; i += direction) {
            if (RUNGS[i][0] === fromTier && Math.min(ratio, RUNGS[i][1]) === Math.min(ratio, fromCap)) continue;
            // a step up that has to be taken back is never tried again
            if (direction > 0 && lastUp) lockedUp = true;
            lastUp = direction < 0;
            rung = i;
            good = 0;
            return RUNGS[i][0];
        }
        return null;
    }

    // gpuMs: newest GPU time of a picture or null. frameMs: time since the last picture.
    // hold: true during slow motion or while nothing representative is drawn.
    function sample(gpuMs, frameMs, hold) {
        if (disposed) return null;
        if (hold) {
            reset(500);
            return null;
        }
        // a stall (hidden tab, debugger) says nothing about the GPU
        if (!(frameMs > 0) || frameMs > 250) return null;
        time += frameMs;
        if (time < 0) return null;
        frames++;
        frameSum += frameMs;
        if (gpuMs > 0) {
            gpuSum += gpuMs;
            gpuFrames++;
        }
        if (time < WINDOW_MS || frames < 20) return null;

        const budget = RUNGS[rung][0] === 2 ? LOW_BUDGET : BUDGET;
        const average = frameSum / frames;
        const gpu = gpuFrames > frames / 4 ? gpuSum / gpuFrames : null;
        // late pictures with an idle GPU are not ours to fix (power saving, a busy page)
        const slow = gpu === null ? average > budget * 1.3 : gpu > budget * 0.9 || (average > budget * 1.3 && gpu > budget * 0.35);
        const idle = gpu === null ? average < budget * 1.04 : gpu < budget * 0.45 && average < budget * 1.1;
        // down after one bad window, up only after several good ones (the gap is the hysteresis)
        good = idle ? good + 1 : 0;
        reset(0);
        let result = null;
        if (slow) result = move(1);
        // without a timer a fast picture hides the reserve: wait much longer before trying more
        else if (!lockedUp && good >= (gpu === null ? 8 : 3)) result = move(-1);
        if (result !== null) reset(SETTLE_MS);
        return result;
    }

    return {
        sample,
        setDeviceRatio(value) { ratio = value > 0 ? value : 1; },
        get tier() { return RUNGS[rung][0]; },
        get dpr() { return RUNGS[rung][1]; },
        dispose() { disposed = true; }
    };
}

// GPU time of one picture through EXT_disjoint_timer_query_webgl2. begin() and end() go around all passes,
// read() returns the newest finished time in ms or null. Without the extension all calls do nothing.
export function createGpuTimer(gl) {
    const ext = gl && gl.getExtension('EXT_disjoint_timer_query_webgl2');
    const free = [];
    const pending = [];
    let active = null;
    let disposed = false;
    if (ext) for (let i = 0; i < 4; i++) free.push(gl.createQuery());

    return {
        begin() {
            if (disposed || active || !free.length) return;
            active = free.pop();
            gl.beginQuery(ext.TIME_ELAPSED_EXT, active);
        },
        end() {
            if (disposed || !active) return;
            gl.endQuery(ext.TIME_ELAPSED_EXT);
            pending.push(active);
            active = null;
        },
        read() {
            let latest = null;
            while (!disposed && pending.length && gl.getQueryParameter(pending[0], gl.QUERY_RESULT_AVAILABLE)) {
                const query = pending.shift();
                if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) latest = gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6;
                free.push(query);
            }
            return latest;
        },
        dispose() {
            if (disposed) return;
            disposed = true;
            if (active) {
                gl.endQuery(ext.TIME_ELAPSED_EXT);
                free.push(active);
                active = null;
            }
            for (const query of free.concat(pending)) gl.deleteQuery(query);
            free.length = pending.length = 0;
        }
    };
}
