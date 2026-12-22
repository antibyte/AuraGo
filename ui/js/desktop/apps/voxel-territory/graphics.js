// Storage IDs 0–2 predate Ultra and automatic selection. Only the user's
// choice belongs to the profile. A window's measurements stay local to it.
export const ULTRA = 3,
    AUTO = 4,
    TARGET_FPS = 50;
export const qualityNames = ['low', 'normal', 'high', 'ultra', 'automatic'];
// Automatic starts with the best supported effects and a bounded pixel budget.
const steps = [
    { level: ULTRA, scale: 1.6 },
    { level: ULTRA, scale: 1 },
    { level: ULTRA, scale: 0.86 },
    { level: ULTRA, scale: 0.73 },
    { level: 2, scale: 1 },
    { level: 1, scale: 0.84 },
    { level: 0, scale: 0.73 },
    { level: 0, scale: 0.6 },
    { level: 0, scale: 0.5 },
];
const firstClassic = steps.findIndex((step) => step.level !== ULTRA);

// Reduce only the atmosphere pass during a dense, slow barrage. Ignore a
// single upload stall and allow brief gaps between impacts without toggling.
export function smokeBudget() {
    let previous, debt = 0, until = 0;
    const target = 1000 / TARGET_FPS;
    return (now, ms, automatic, clouds, eye) => {
        const dt = now - previous;
        previous = now;
        if (!automatic || dt > 500 || !clouds.length) {
            debt = until = 0;
            return false;
        }
        let load = 0;
        for (const c of clouds) {
            const d2 = (c[0] - eye.x) ** 2 + (c[1] - eye.y) ** 2 + (c[2] - eye.z) ** 2;
            load += Math.min(1, c[5] * Math.max(c[4], c[6]) / Math.max(0.01, d2));
            if (load >= 1.5) break;
        }
        // Two submissions can finish together. Account for the time lost
        // across the pair instead of resetting on its one fast frame.
        if (load < 1.5 || !(ms > target) || !(dt > 0)) debt = 0;
        else debt = Math.max(0, Math.min(40, debt + Math.min(12, dt - target)));
        if (debt >= 40) until = now + 900;
        return now < until && load >= 0.6;
    };
}

// Rays cost two to three classic Ultra frames on a fast card and ten on an
// integrated one. Automatic lets them in after quick classic frames only, and
// out again once they prove too slow. This also works behind the menu, where the
// resolution steps rest. Submitted frames count from their first CPU work.
const RAY_COST = 2.4, RAY_MS = 22, RAY_LIMIT = 45;
function rayGate() {
    let on = false, tries = 0, held = false, inMenu = false, since, strikes = 0, samples = [],
        previous, gaps = [], cadence = 0;
    function rest() {
        since = previous = undefined;
        gaps = [];
        strikes = 0;
        samples = [];
    }
    function turn(value) {
        on = value;
        rest();
    }
    return {
        rest,
        open: () => on,
        // Frames per second the display allowed the quick frames before the
        // rays. Fewer pixels cannot make a capped display faster.
        cadence: () => on ? cadence : Infinity,
        reset() {
            turn(false);
            tries = 0;
            held = false;
        },
        retry() {
            rest();
            tries = 0;
            held = false;
        },
        close() {
            turn(false);
            tries++;
            held = true;
        },
        // join picks a resolution for the expected cost, or refuses.
        watch(now, menu, renderMs, ready, join) {
            // A new look in the middle of a fight distracts: after a failure
            // wait for the next menu, and give up after three.
            if (menu && !inMenu && tries < 3) held = false;
            inMenu = menu;
            if (!ready) {
                if (on || samples.length) turn(false);
                return;
            }
            since ??= now + 0.65;
            if (held || now < since || !(renderMs > 0)) return;
            samples.push(renderMs);
            if (previous !== undefined) gaps.push(now - previous);
            previous = now;
            if (samples.length < (on ? 3 : 16) || (on && now - since < 1)) return;
            samples.sort((a, b) => a - b);
            // Other programs disturb single frames. The quick quarter tells
            // what the card can do, the median of a second what it does.
            const usual = samples[samples.length >> 1];
            if (!on && join(samples[4] * RAY_COST)) {
                gaps.sort((a, b) => a - b);
                cadence = 1 / gaps[gaps.length >> 1];
                return turn(true);
            }
            strikes = on && usual > RAY_LIMIT ? strikes + (usual > 3 * RAY_LIMIT ? 2 : 1) : 0;
            if (strikes > 1) return this.close();
            samples = [];
            gaps = [];
            since = now;
        },
    };
}

export function graphicsControl(ultraAvailable, software = false) {
    const standard = ultraAvailable ? 1 : firstClassic;
    const initial = software ? (ultraAvailable ? firstClassic - 1 : steps.length - 1) : standard;
    // Back off only at the boundary that proved too expensive.
    const failures = new Uint8Array(steps.length);
    let best = standard;
    let choice,
        step = initial,
        fps = 0,
        scale = 1,
        level = steps[initial].level;
    let start, previous, warmup, frames, longest, slow, fast, spare;
    let width,
        height,
        density,
        promoted = -Infinity;
    const rays = rayGate();

    function suspend() {
        start = previous = warmup = undefined;
        frames = longest = slow = fast = spare = 0;
    }
    function measure(now, renderMs) {
        if (warmup === undefined) warmup = now + 0.65;
        if (now < warmup) return;
        if (previous === undefined || now < previous) {
            start = previous = now;
            return;
        }
        const dt = now - previous;
        previous = now;
        longest = Math.max(longest, dt);
        frames++;
        if (renderMs > 0 && renderMs < 900 / TARGET_FPS) spare++;
        const elapsed = now - start;
        if (elapsed < 1 || frames < 2) return;
        fps = frames / elapsed;
        // A single shader compile or other isolated stall must not lower detail.
        const sustained = (frames - 1) / Math.max(0.001, elapsed - longest);
        // When display callbacks arrive at e.g. 30 Hz, dropping resolution
        // cannot help if the CPU and GPU both finish inside the target frame budget.
        // Keep reporting the actual cadence, including on capped displays.
        const hasHeadroom = sustained >= 24 &&
            (spare >= 0.84 * frames || sustained >= rays.cadence() * 0.945);
        start = now;
        frames = longest = spare = 0;
        if (choice !== AUTO) return;
        slow = !hasHeadroom && sustained < TARGET_FPS * 0.945 ? slow + 1 : 0;
        fast = hasHeadroom || fps >= TARGET_FPS * 0.978 ? fast + 1 : 0;
        if (now - promoted > 25) failures[step] = 0;
        const severe = sustained < TARGET_FPS * 0.68;
        if (slow >= (severe ? (software ? 1 : 2) : 3)) {
            if (step >= steps.length - 1) return;
            if (now - promoted < 6) failures[step] = Math.min(5, failures[step] + 1);
            // Under acute pressure skip an intermediate resolution.
            const next =
                software && sustained < 32
                    ? steps.length - 1
                    : Math.min(steps.length - 1, step + (sustained < 32 ? 2 : 1));
            // Give up the rays before the rest of Ultra.
            if (rays.open() && next >= firstClassic) {
                rays.close();
                step = best;
            } else step = next;
            promoted = -Infinity;
            suspend();
        } else if (step > best && fast >= (fps > 75 ? 5 : 10) + 10 * failures[step - 1]) {
            // Also probe on 60 Hz displays where vsync hides excess headroom.
            step--;
            promoted = now;
            suspend();
        }
    }
    // Bound automatic supersampling on HiDPI/4K panels. Preserve
    // manual pixel density and native-size DOM text.
    const automaticScale = i => Math.min(i ? steps[i].scale : Math.min(steps[0].scale, density),
        Math.max(0.5, Math.sqrt(3317760 / Math.max(1, width * height))));
    // Start the rays at the finest resolution that should hold the target.
    function join(ms) {
        const current = automaticScale(step);
        for (let i = step; i < firstClassic; i++) {
            if (ms * (automaticScale(i) / current) ** 2 > RAY_MS) continue;
            step = i;
            suspend();
            return true;
        }
        return false;
    }
    // traceable: the renderer could draw this frame with rays.
    function frame(selected, now, w, h, dpr, menu, renderMs, traceable = false) {
        if (choice !== selected) {
            choice = selected;
            step = !software && ultraAvailable && dpr > 1 ? 0 : initial;
            fps = 0;
            failures.fill(0);
            promoted = -Infinity;
            rays.reset();
            suspend();
        }
        if (w !== width || h !== height || density !== dpr) {
            density = dpr;
            best = ultraAvailable && density > 1 && w * h < 3317760 ? 0 : standard;
            step = Math.max(step, best);
            failures.fill(0);
            width = w;
            height = h;
            rays.retry();
            suspend();
        }
        if (menu) suspend();
        else measure(now, renderMs);
        if (choice === AUTO) {
            const before = rays.open();
            rays.watch(now, menu, renderMs, traceable && step < firstClassic, join);
            if (before && !rays.open()) {
                step = Math.min(step, best);
                suspend();
            }
            level = steps[step].level;
            scale = automaticScale(step);
            if (software && step === initial) scale = 0.5;
        } else {
            level = selected === ULTRA && !ultraAvailable ? 2 : selected;
            scale = level === 0 ? 0.73 : level === 1 ? 1 : Math.min(1.6, dpr || 1);
        }
        return { level, scale, rays: choice === ULTRA || rays.open() };
    }
    const frameRate = () => Math.round(fps);
    const status = () => ({ choice, level, scale, fps: frameRate(), ultraAvailable });
    return { frame, status, frameRate, suspend() {
        suspend();
        rays.rest();
    } };
}
