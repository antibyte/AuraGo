// One set per WebGPU view. RT1 keeps direct sun and lamp shadows. Each
// higher budget buys another effect, with the most visible one first.
const INDIRECT = 1, MIRROR = 2, SHAFTS = 4;
const order = {
    outdoor: [MIRROR, INDIRECT],
    wet: [MIRROR, INDIRECT],
    indoor: [INDIRECT, MIRROR],
    sunset: [SHAFTS, MIRROR],
};

function lighting(world, eye, wet, sunHeight, night) {
    if (eye.y < -0.5 || world.exposure.ceiling(eye.x, eye.z) > eye.y + 0.34) return 'indoor';
    if (wet >= 0.4) return 'wet';
    if (!night && sunHeight < 0.48) return 'sunset';
    return 'outdoor';
}

export function rayQuality() {
    let profile, candidate, since, last;
    const weights = new Float32Array(4);
    const state = { tier: 0, profile: '', weights };
    return function update(tier, world, eye, wet, sunHeight, night, now, reset, manual) {
        const scene = lighting(world, eye, wet, sunHeight, night);
        if (scene !== candidate) {
            candidate = scene;
            since = now;
        }
        // Doorways, passing under an awning and swaying near cover should
        // not switch expensive passes in and out on consecutive frames.
        if (reset || !profile || now - since >= 750) profile = scene;
        const [first, second] = order[profile];
        const wanted = tier === 4 ? 7 : tier === 3 ? first | second : tier === 2 ? first : 0;
        const step = reset || manual || last === undefined ? 1 : Math.max(0, Math.min(1, (now - last) / 450));
        last = now;
        // A newly enabled pass has no valid previous frame, even when the
        // camera did not move. Leave the other histories intact.
        let restart = 0;
        for (let i = 0; i < 3; i++) {
            const bit = 1 << i, old = weights[i];
            weights[i] = wanted & bit ? Math.min(1, old + step) : Math.max(0, old - step);
            if (weights[i] && (!old || reset)) restart |= bit;
        }
        weights[3] = restart;
        state.profile = profile;
        state.tier = tier;
        return state;
    };
}
