import { clamp, random } from './maps.js';

// One cycle is a full left/right pair. The simulation and the rig share
// the same non-uniform advance, so a pause also holds the planted limbs.
export const crawls = [
    { lead: -1, stride: 0.43, cycles: 3, seconds: 1.24, brace: 1.16, rest: 0.86 },
    { lead: 1, stride: 0.36, cycles: 3, seconds: 1.46, brace: 1.38, rest: 0.94 },
    { lead: -1, stride: 0.35, cycles: 4, seconds: 1.09, brace: 1.02, rest: 0.8 },
    { lead: 1, stride: 0.48, cycles: 3, seconds: 1.62, brace: 1.29, rest: 1.02 },
];

export function crawlDelay(a) {
    // Independent of the gameplay and voice streams. A new casualty on
    // the same life gets another draw even after an immediate revival.
    const roll = random((a.seed * 0x100000000) ^ Math.imul(a.deaths, 0x9e3779b9) ^ a.id);
    return roll() < 0.62 ? 4.7 + 4.6 * roll() : 0;
}

export function crawlCycle(c, time) {
    const p = crawls[c.style];
    const t = clamp((Math.min(time, c.stop) - c.start - p.brace) / p.seconds, 0, p.cycles);
    const n = Math.floor(t);
    let f = t - n;
    if (c.style === 1) f = f < 0.36 ? f * 0.5 / 0.36 : 0.5 + (f - 0.36) * 0.5 / 0.64;
    if (c.style === 2) f = Math.min(1, f * (n % 2 ? 1.45 : 1.12));
    if (c.style === 3 && n === 1) f = clamp((f - 0.27) / 0.73, 0, 1);
    return n + f - Math.sin(f * 4 * Math.PI) * (c.style === 0 ? 0.035 : 0.074);
}

export function haltCrawl(a, time, immediate = false) {
    const c = a.fall?.crawl;
    a.crawlAt = 0;
    if (!c || time >= c.end) return;
    const stop = Math.min(time, c.stop);
    const end = immediate ? time : Math.min(c.end, stop + crawls[c.style].rest);
    a.fall = { ...a.fall, crawl: { ...c, stop, end } };
}
