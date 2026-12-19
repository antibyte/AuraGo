import { clamp, random } from './maps.js';
import { clear, floorAt } from './world.js';
import { insideConvoy } from './convoy.js';

// Draw once on the worker, independently of aim, pathfinding and voice rolls.
// The same record drives live views, late observers and the bullet volumes.
export function woundFall(g, a) {
    const roll = random(g.seed ^ Math.imul(g.tick + 1, 0x61c88647) ^ Math.imul(a.id + 1, 0x45d9f3b));
    const draw = roll();
    if (draw >= 0.75) return; // Retain the original directional fall.
    const side = roll() < 0.5 ? -1 : 1;
    if (draw < 0.25) return { kind: 'loose', side, release: 0.055, angle: roll() * Math.PI * 2, spin: roll() };
    const steps = draw < 0.5;
    const dx = Math.cos(a.yaw), dz = Math.sin(a.yaw);
    const distance = steps ? 1.47 : 1.13;
    // Both feet need an actual floor. Never walk into a wall, down a shaft,
    // onto another casualty or through a moving vehicle.
    for (let i = 0; i <= 5; i++) {
        const x = a.x + dx * distance * i / 5, z = a.z + dz * distance * i / 5;
        if (!clear(g.world, x, z, a.y, 0.37, 1.52) ||
            insideConvoy(g.world.convoy, x, z, a.y, 1.52, 0.37)) return;
        for (const k of [-0.16, 0.16])
            if (Math.abs(floorAt(g.world, x - dz * k, z + dx * k, a.y) - a.y) > 0.055) return;
    }
    for (const b of g.actors) {
        if (b.id === a.id || Math.abs(b.y - a.y) > 0.95) continue;
        const x = b.x - a.x, z = b.z - a.z, d = clamp(x * dx + z * dz, 0, distance);
        const width = b.hp && !b.fall?.launch ? 0.48 : 0.98;
        if ((x - d * dx) ** 2 + (z - d * dz) ** 2 < width * width) return;
    }
    return { kind: steps ? 'steps' : 'knees', side, release: steps ? 0.82 : 0.79 };
}

// Resting pelvis relative to the rescue point, measured on the flat rig.
// A crawl or blast takes over the frame in its own direction.
export function forwardLanding(fall) {
    if (!fall?.wound || fall.launch || fall.slide || fall.crawl) return 0;
    return fall.wound.kind === 'steps' ? 0.75 : fall.wound.kind === 'knees' ? 0.65 : 0;
}

function phase(t, start, end) {
    const f = clamp((t - start) / (end - start), 0, 1);
    return f * f * (3 - 2 * f);
}

// Local metres along the view axis. The first boot plants before the
// second leaves the ground. A kneeling soldier briefly catches his weight.
export function woundPose(plan, age) {
    const steps = plan.kind === 'steps';
    const first = phase(age, 0.055, 0.375), second = phase(age, 0.385, 0.73);
    const sink = phase(age, steps ? 0.60 : 0.075, steps ? 0.98 : 0.49);
    const tip = phase(age, steps ? 0.65 : 0.61, 1.01);
    const wave = steps ? Math.sin(Math.PI * first) - Math.sin(Math.PI * second) : Math.sin(sink * Math.PI);
    const advance = steps ? 0.48 * phase(age, 0.04, 0.91) : 0.21 * sink + 0.10 * tip;
    const height = steps ? 0.9 - 0.135 * phase(age, 0, 0.25) - 0.038 * Math.abs(wave) - 0.33 * sink
        : 0.9 - 0.365 * sink + 0.018 * Math.sin(phase(age, 0.49, 0.63) * Math.PI) - 0.025 * tip;
    const lean = steps ? 0.53 * phase(age, 0, 0.27) + 0.62 * tip
        : 0.2 * phase(age, 0, 0.23) + 0.14 * Math.sin(sink * Math.PI) + 1.06 * tip;
    return { steps, first, second, sink, tip, wave, advance, height, lean };
}
