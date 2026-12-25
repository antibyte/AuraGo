import { rank } from './maps.js';

// Arcade game values. The simulation owns ammunition even while another item is selected.
export const primary = [
    { key: 'heavy', clip: 60, delay: 0.116, power: 18, spread: 1.55 },
    { key: 'compact', clip: 36, delay: 0.15, power: 18, spread: 1 },
    { key: 'carbine', clip: 20, delay: 0.245, power: 22, spread: 0.65 },
    { key: 'compact', clip: 36, delay: 0.15, power: 18, spread: 1 },
    { key: 'scope', clip: 10, delay: 0.53, power: 37, spread: 0.47 },
];
const sidearm = { key: 'pistol', clip: 8, delay: 0.23, power: 15, spread: 1.15 };
const mounted = { key: 'heavyMG', delay: 1 / 12, power: 48, spread: 0.82 };
export const profile = (a) => a.mounted ? mounted : a.slot === 2 ? sidearm : primary[a.role];
export const items = [
    { 5: 'launcher', 6: 'mortar' },
    { 5: 'syringe', 6: 'health', 8: 'adrenaline' },
    { 5: 'tool', 6: 'bomb', 10: 'mine' },
    { 6: 'ammo', 7: 'binoculars' },
    { 5: 'smoke', 6: 'satchel', 7: 'binoculars' },
];
export const tankCapacity = 240;
export const hasFlame = a => a.role === 0 && !a.launcherOnly && (a.flame ?? rank(a.xp?.[0]) >= 2);
export const gear = (a) =>
    a.slot === 5 && hasFlame(a) ? 'flame' :
    a.slot === 1
        ? 'knife'
        : a.slot === 7
          ? 'binoculars'
          : a.slot === 4
            ? 'grenade'
            : items[a.role][a.slot] || profile(a).key;
export const slots = (role, xp) => [
    1,
    2,
    3,
    4,
    ...(role === 3 ? [] : [5]),
    6,
    ...(role === 2 ? [10] : []),
    ...(role === 4 || role === 3 || rank(xp[6]) >= 1 ? [7] : []),
];
export const LAUNCH_INTERVAL = 0.95;
export function loadout(a, extra) {
    const { clip } = primary[a.role];
    const only = a.launcherOnly;
    return {
        slot: only ? 5 : 3,
        mgKey: null, mgHeat: 0, burst: null,
        ammo: only ? 0 : clip,
        capacity: only ? 0 : clip * (3 + extra),
        reserve: only ? 0 : clip * (a.role === 1 ? extra : 2 + extra),
        pistol: only ? 0 : 8,
        spare: only ? 0 : 24,
        rockets: only ? Infinity : a.role === 0 && !hasFlame(a) ? 3 : 0,
        fuel: !only && a.role === 0 ? tankCapacity : 0,
        jet: null, charred: false, heatFraction: 0, cryUntil: 0, flameHit: -1,
        shells: !only && a.role === 0 ? 3 : 0,
        swing: -5,
        loft: -5,
        scan: 0,
        focusMine: null,
        perch: null,
        perchUntil: 0,
        seekAt: 0,
        deviceAt: 0,
        tryAt: 0,
        showUntil: 0,
        showSlot: 3,
        retreat: null,
        climbing: false,
    };
}
export function reload(a) {
    const second = a.slot === 2;
    if ((a.ammo < primary[a.role].clip && a.reserve > 0 && !second) || (second && a.pistol < 8 && a.spare > 0)) {
        if (a.reload) return;
        a.second = second;
        a.reload = a.reloadTotal = (second ? 0.96 : a.role === 0 ? 2 : 1.45) * (rank(a.xp[5]) >= 2 ? 0.65 : 1);
    }
}
export function finishReload(a) {
    if (a.second) {
        const n = Math.min(8 - a.pistol, a.spare);
        a.pistol += n;
        a.spare -= n;
    } else {
        const n = Math.min(primary[a.role].clip - a.ammo, a.reserve);
        a.ammo += n;
        a.reserve -= n;
    }
}
export function resupply(a, p) {
    if (a.launcherOnly) return;
    const type = primary[a.role];
    const factor = p.amount === 72 ? 2 : 1;
    a.reserve = Math.min(a.capacity, a.reserve + type.clip * factor);
    a.spare = Math.min(24, a.spare + 8 * factor);
    if (a.role === 0) {
        if (hasFlame(a)) a.fuel = Math.min(tankCapacity, a.fuel + tankCapacity / 3);
        else a.rockets = Math.min(3, a.rockets + 1);
        a.shells = Math.min(3, a.shells + 1);
    }
    a.syringes = Math.min(a.limit, a.syringes + 1);
    if (!a.mounted && ((a.slot === 3 && !a.ammo) || (a.slot === 2 && !a.pistol))) reload(a);
}
