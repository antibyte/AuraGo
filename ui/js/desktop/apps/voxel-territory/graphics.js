// Storage IDs 0–2 predate Ultra and automatic selection. Only the user's
// choice belongs to the profile. A window's measurements stay local to it.
export const ULTRA = 3,
    AUTO = 4,
    RAYTRACING = 5,
    TARGET_FPS = 50;
export const qualityNames = ['low', 'normal', 'high', 'ultra', 'automatic', 'raytracing'];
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
// Conservative admission estimates relative to full tracing. Once running,
// only measured frame times steer the tier, at the same pixel count.
const RAY_COST = 2.4, RAY_MS = 22, RAY_LIMIT = 45;
const tierCosts = [0, 0.66, 0.79, 0.9, 1];
function rayGate() {
    let tier = 0, tries = 0, held = false, restart = false, inMenu = false, since, strikes = 0, samples = [];
    function rest() {
        since = undefined;
        strikes = 0;
        samples = [];
    }
    function turn(value) {
        tier = value;
        rest();
    }
    return {
        rest,
        get tier() { return tier; },
        change: turn,
        reset() {
            turn(0);
            tries = 0;
            held = restart = false;
        },
        retry() {
            rest();
            tries = 0;
            held = restart = false;
        },
        close(recover = false) {
            turn(0);
            tries++;
            held = true;
            restart = recover;
        },
        watch(now, menu, renderMs, ready, fast, requestRays) {
            // After overload, re-enter at shadows only. Catastrophic adapter
            // failures must wait for another menu, even at a high classic FPS.
            if (menu && !inMenu && tries < 3) held = false;
            inMenu = menu;
            const on = tier > 0;
            if (!ready) {
                if (on || samples.length) turn(0);
                return;
            }
            if (held && restart && tries < 3 && fast >= 8 * tries) held = false;
            since ??= now + 0.65;
            // Only the flyover may jump straight to the estimated tier.
            // Deploying before it has enough samples starts on classic Ultra.
            if (!menu && !on && fast < 8) return;
            if (held || now < since || !(renderMs > 0)) return;
            samples.push(renderMs);
            if (samples.length < (on ? 3 : 16) || (on && now - since < 1)) return;
            samples.sort((a, b) => a - b);
            // Other programs disturb single frames. The quick quarter tells
            // what the card can do, the median of a second what it does.
            const usual = samples[samples.length >> 1];
            if (!on) {
                const ms = samples[4] * RAY_COST;
                let fit = tries || !menu ? 1 : 4;
                while (fit && ms * tierCosts[fit] > RAY_MS) fit--;
                if (fit && requestRays) {
                    // Compile off the critical path. Recheck spare time before
                    // switching to shadows, even if compilation was very fast.
                    requestRays();
                    return rest();
                }
                if (fit) return turn(fit);
            }
            // In play let the tier controller shed optional passes first.
            strikes = on && usual > RAY_LIMIT && (menu || usual > 3 * RAY_LIMIT)
                ? strikes + (usual > 3 * RAY_LIMIT ? 2 : 1) : 0;
            if (strikes > 1) return this.close();
            samples = [];
            since = now;
        },
    };
}

export function graphicsControl(ultraAvailable, software = false) {
    const standard = ultraAvailable ? 1 : firstClassic;
    const initial = software ? (ultraAvailable ? firstClassic - 1 : steps.length - 1) : standard;
    // Back off only at the boundary that proved too expensive.
    const failures = new Uint8Array(steps.length), rayFailures = new Uint8Array(5);
    let best = standard;
    let choice,
        step = initial,
        fps = 0,
        scale = 1,
        level = steps[initial].level;
    let start, previous, warmup, frames, longest, slow, fast, spare, rayFast;
    let width,
        height,
        density,
        promoted = -Infinity;
    const rays = rayGate();
    // Sample the browser before the menu/film throttle and GPU queue limit.
    // A throttled menu on a 60 Hz screen must never look like a 20 Hz display.
    const gaps = new Float64Array(16);
    let lastRefresh, count = 0, cadence = 0;
    function refresh(now) {
        if (cadence >= 47) return;
        const dt = now - lastRefresh;
        lastRefresh = now;
        if (!(dt > 0) || dt > 125) {
            count = 0;
            return;
        }
        gaps[count++] = dt;
        if (count === gaps.length) {
            // Keep the fastest sustained cadence across quality changes.
            cadence = Math.max(cadence, 1000 / gaps.sort()[3]);
            count = 0;
        }
    }

    function suspend() {
        start = previous = warmup = undefined;
        frames = longest = slow = fast = spare = rayFast = 0;
    }
    function switchPath(index) {
        step = index;
        failures.fill(0);
        rayFailures.fill(0);
        promoted = -Infinity;
        suspend();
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
        // Compare against callback cadence even if some frames were skipped.
        // Cheap GPU frames alone must not mask a drop from e.g. 60 to 42 FPS.
        const tier = rays.tier;
        const hasHeadroom = sustained >= 24 && (tier
            ? cadence >= 24 && cadence < 47 && sustained >= cadence * 0.945
            : spare >= 0.84 * frames);
        start = now;
        frames = longest = spare = 0;
        if (choice !== AUTO) return;
        slow = !hasHeadroom && sustained + 0.001 < (tier ? 47 : TARGET_FPS * 0.945) ? slow + 1 : 0;
        rayFast = fps > 55.001 ? rayFast + 1 : 0;
        if (tier) {
            if (now - promoted > 25) rayFailures[tier] = 0;
            if (slow >= (sustained + 0.001 < 30 ? 1 : 3)) {
                if (now - promoted < 6) rayFailures[tier] = Math.min(5, rayFailures[tier] + 1);
                if (tier === 1) rays.close(true);
                else rays.change(sustained < 20 ? 1 : tier - 1);
                promoted = -Infinity;
                suspend();
            } else if (tier < 4 && rayFast >= 8 + 10 * rayFailures[tier + 1]) {
                rays.change(tier + 1);
                promoted = now;
                suspend();
            }
            return;
        }
        fast = hasHeadroom || fps >= TARGET_FPS * 0.978 ? fast + 1 : 0;
        if (now - promoted > 25) failures[step] = 0;
        const severe = sustained < TARGET_FPS * 0.68;
        if (slow >= (severe ? (software ? 1 : 2) : 3)) {
            if (step >= steps.length - 1) return;
            if (now - promoted < 6) failures[step] = Math.min(5, failures[step] + 1);
            // Under acute pressure skip an intermediate resolution.
            step = software && sustained < 32 ? steps.length - 1
                : Math.min(steps.length - 1, step + (sustained < 32 ? 2 : 1));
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
    // traceable: the renderer could draw this frame with rays.
    function frame(selected, now, w, h, dpr, menu, renderMs, traceable = false, requestRays) {
        if (choice !== selected) {
            choice = selected;
            fps = 0;
            rays.reset();
            switchPath(!software && ultraAvailable && dpr > 1 ? 0 : initial);
        }
        if (w !== width || h !== height || density !== dpr) {
            density = dpr;
            best = ultraAvailable && density > 1 && w * h < 3317760 ? 0 : standard;
            width = w;
            height = h;
            switchPath(rays.tier ? best : Math.max(step, best));
            rays.retry();
        }
        if (menu) suspend();
        else measure(now, renderMs);
        if (choice === AUTO) {
            const before = rays.tier;
            // A cold Automatic profile never prepares shaders in the menu or a film.
            const request = !menu && !traceable && requestRays;
            rays.watch(now, menu, renderMs, (traceable || request) && step === best, rayFast, request);
            if (before !== rays.tier) switchPath(best);
            level = steps[step].level;
            scale = automaticScale(step);
            if (!rays.tier && software && step === initial) scale = 0.5;
        } else {
            // Both fixed presets use Ultra geometry and renderer level 3.
            level = selected >= ULTRA ? (ultraAvailable ? ULTRA : 2) : selected;
            scale = level === 0 ? 0.73 : level === 1 ? 1 : Math.min(1.6, dpr || 1);
        }
        const tier = choice === RAYTRACING && traceable && level === ULTRA ? 4 : rays.tier;
        return { level, scale, rays: tier > 0, tier };
    }
    const frameRate = () => Math.round(fps);
    const status = () => ({ choice, level, scale, fps: frameRate(), ultraAvailable });
    return { frame, refresh, status, frameRate, suspend() {
        suspend();
        lastRefresh = undefined;
        count = cadence = 0;
        rays.rest();
    } };
}
