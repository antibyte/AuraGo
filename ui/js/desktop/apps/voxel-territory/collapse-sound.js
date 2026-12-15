import { random } from './maps.js';

// Short, mono structure cues. A band-limited rumble under the existing
// wood and stone recordings ties the start of failure to the final impact.
// Keep the sample rate independent of the output device and cache per window.
export function structureSound(context, cue) {
    const timber = cue === 'timber', stress = cue === 'strain', impact = cue === 'impact';
    const rate = 24000, length = (timber || cue === 'branches') ? 1.57 : stress ? 0.62 : impact ? 1.58 : 2.16;
    const buffer = context.createBuffer(1, Math.ceil(rate * length), rate);
    const out = buffer.getChannelData(0);
    const rand = random(7139 + out.length);
    if (timber || cue === 'branches') timberBreak(out, rate, rand, !timber);
    else masonry(out, rate, rand, stress, impact);
    for (let i = 0; i < out.length; i++)
        out[i] = 0.84 * Math.tanh(out[i] * 1.65) * Math.min(1, i / 55, (out.length - 1 - i) / 1300);
    return buffer;
}

function masonry(out, rate, rand, stress, impact) {
    const turn = Math.PI * 2;
    let low = 0, bass = 0, mid = 0;
    for (let i = 0; i < out.length; i++) {
        const t = i / rate, q = i / out.length;
        const noise = rand() * 2 - 1;
        low += (noise - low) * 0.038;
        bass += (low - bass) * 0.016;
        mid += (noise - mid) * 0.18;
        const roll = impact ? Math.exp(-4.4 * q) : Math.sin(Math.PI * q) * (1 - 0.63 * q);
        out[i] = roll * ((low - bass) * (stress ? 0.49 : 2.6) + (mid - low) * 0.18);
        if (impact) out[i] += 0.47 * Math.exp(-7 * t) * Math.sin(turn * (39 * t + 5.2 * (1 - Math.exp(-8 * t))));
        if (stress) out[i] += 0.11 * roll * Math.sin(turn * (t * 79 - 25 * t * t)
            + 0.8 * Math.sin(61 * t) + 2.6 * mid);
    }
    const count = stress ? 9 : impact ? 42 : 72;
    for (let j = 0; j < count; j++) {
        const q = j === 0 ? 0 : rand() ** (impact ? 2 : 1);
        const start = Math.floor(out.length * q * 0.91);
        const pitch = (stress ? 390 : 112) * (1 + 3.2 * rand());
        const amp = (0.12 + rand() * 0.29) * (1 - q * 0.72);
        const decay = (stress ? 47 : 24) + rand() * 61;
        for (let k = 0; k < rate * 0.23 && start + k < out.length; k++) {
            const t = k / rate;
            const click = (rand() - 0.5) * 1.6 * Math.exp(-110 * t);
            const ring = Math.sin(turn * pitch * t) + 0.39 * Math.sin(turn * pitch * 1.74 * t);
            out[start + k] += amp * (click + ring * Math.exp(-decay * t));
        }
    }
}

// A cluster of fibres gives way in a few irregular bursts. Follow the
// fracture with foliage noise that grows as the crown picks up speed.
function timberBreak(out, rate, rand, drop) {
    let wind = 0, leaves = 0, air = 0;
    for (let i = 0; i < out.length; i++) {
        const t = i / rate, q = i / out.length;
        const n = rand() * 2 - 1;
        air += 0.41 * (n - air);
        leaves += 0.13 * (air - leaves);
        wind += 0.026 * (leaves - wind);
        const sway = 0.93 + 0.17 * Math.sin(17 * t) + 0.13 * Math.sin(31 * t);
        const sweep = drop ? 1.71 * Math.exp(-3.71 * q) : (0.06 + 0.68 * q ** 2) * Math.sin(Math.PI * q);
        out[i] = sweep * sway * (wind * 1.35 + (leaves - wind) * 0.45 + (air - leaves) * 0.14);
        if (drop) out[i] += (3.4 * wind + 0.45 * Math.sin(302 * t + 5.2 * (1 - Math.exp(-45 * t))))
            * Math.exp(-13 * t);
    }
    const breaks = drop ? [[0.08, 0.61], [0.17, 0.43], [0.32, 0.36], [0.57, 0.15]] :
        [[0, 0.87], [0.034, 0.52], [0.126, 1], [0.24, 0.84], [0.42, 0.41], [0.68, 0.33]];
    for (const [at, force] of breaks) {
        for (let j = 0; j < 21; j++) {
            const start = Math.floor((at + (j ? rand() ** 2 * 0.134 : 0)) * rate);
            const level = force * (j ? 0.09 + rand() * 0.31 : 0.78);
            const decay = j ? 160 + rand() * 340 : 41;
            let tick = 0, wood = 0, body = 0;
            for (let k = 0; k < rate * 0.19; k++) {
                const t = k / rate;
                tick += 0.41 * (rand() * 2 - 1 - tick);
                wood += 0.19 * (tick - wood);
                body += 0.057 * (wood - body);
                out[start + k] += 0.26 * level * ((tick - wood) * Math.exp(-185 * t)
                    + (wood + body * 1.8) * Math.exp(-decay * t));
            }
        }
    }
}
