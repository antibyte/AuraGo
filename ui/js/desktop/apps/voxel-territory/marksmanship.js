import { clamp, wrap } from './maps.js';

// Adjust the intended duel before tracing the shot. Stray rounds still hit normally.
const unmodified = { delay: 0, spread: 1 };
const againstPlayer = [
    { delay: 0.08, spread: 1.06 },
    { delay: 0.05, spread: 1.03 },
    unmodified,
];

export function botAimAdjustment(target, difficulty) {
    return target?.human ? againstPlayer[difficulty] ?? unmodified : unmodified;
}

// The camera and the simulation sample the same breath. Keep the input
// angles untouched, otherwise mouse motion would integrate the sway.
export function breath(a, time) {
    const scale = a.height < 1 ? 0.065 : a.height < 1.6 ? 0.48 : 1;
    return {
        yaw: scale * (0.0045 * Math.sin(time * 1.68) + 0.0012 * Math.sin(time * 3.53)),
        pitch: scale * (0.0028 * Math.cos(time * 2.15) - 0.0007 * Math.cos(time * 3.89)),
    };
}

// Degrees of rise per round, with a reproducible lateral pull. This is
// independent of both random dispersion and the view model's animation.
const rise = { heavy: 0.94, compact: 0.68, carbine: 1.54, scope: 1.85, pistol: 1.16 };
const drift = [0.09, 0.31, 0.45, 0.27, -0.15, -0.52, -0.61, -0.37, -0.17, 0.32, 0.51, 0.17];

export function impulse(a, gun, time, zoom) {
    if (a.mounted) return;
    const r = a.recoil ??= { x: 0, y: 0, dx: 0, dy: 0 };
    r.round = r.key === gun.key && time - a.lastShot < gun.delay + 0.115 ? r.round + 1 : 0;
    r.key = gun.key;
    // Keep the engineer's sight picture moving even when the stock is
    // shouldered. Quick follow-up shots arrive before it has settled.
    const carbine = gun.key === 'carbine';
    const scale = carbine
        ? (zoom ? 0.91 : 1) * (a.prone ? 0.43 : a.height < 1.5 ? 0.72 : 1)
        : (zoom ? 0.66 : 1) * (a.prone ? 0.29 : a.height < 1.5 ? 0.64 : 1);
    const climb = carbine ? Math.min(3, r.round) * 0.15 : Math.min(5, r.round) * 0.065;
    const radians = (1 + climb) * Math.PI / 180;
    const kick = rise[gun.key] * scale;
    // At 4x magnification the rifle should lift decisively even on a rest.
    // Preserve the smaller lateral drift and the unscoped impulse.
    const vertical = zoom && gun.key === 'scope'
        ? (a.prone ? 1.8 : a.height < 1.5 ? 2.5 : 3.3)
        : kick;
    r.dx += radians * kick * drift[r.round % drift.length];
    r.dy += radians * vertical;
    r.rest = time + Math.min(0.18, gun.delay + 0.04);
}

// Fixed 120 Hz. Apply only the incremental displacement so players can
// counter-steer. Return the actual climb even against the pitch stop.
export function recoverAim(a, time) {
    const r = a.recoil;
    if (!r) return;
    const dx = 0.38 * r.dx, dy = 0.38 * r.dy;
    r.dx -= dx;
    r.dy -= dy;
    const settle = time > r.rest ? 0.079 : 0.012;
    const x = dx - r.x * settle, y = clamp(a.pitch + dy - r.y * settle, -1.42, 1.42) - a.pitch;
    a.yaw = wrap(a.yaw + x);
    a.pitch += y;
    r.x += x;
    r.y += y;
    if (time > r.rest && Math.abs(r.x) + Math.abs(r.y) < 0.00001) a.recoil = null;
}

// Only commit the heat after a round actually leaves the barrel.
export function bloom(a, gun, time) {
    if (gun.key !== 'heavy' && gun.key !== 'heavyMG') return 0;
    if (gun.key !== a.mgKey || time - a.lastShot > gun.delay + 0.085) return 0;
    return Math.min(7, a.mgHeat + 1);
}
