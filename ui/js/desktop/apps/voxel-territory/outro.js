import { arena, clamp, dist, wrap } from './maps.js';
import { clear, floorAt, trace } from './world.js';
import { placeConvoy, insideConvoy } from './convoy.js';

function subject(s) {
    // In a timed escort this is where the convoy actually stopped.
    let p = s.objective;
    if (arena(s.mode)) {
        const survivors = s.actors.filter(a => a.hp && (s.winner === 2 || a.team === s.winner));
        p = s.decision ?? survivors.sort((a, b) => b.kills - a.kills)[0] ?? s.objective;
    }
    return { x: p.x, z: p.z, y: (p.y ?? 0) + (p.tank ? 2.4 : p.path ? 1.8 : 1) };
}

function visibility(w, eye, p) {
    const x = p.x - eye.x, y = p.y - eye.y, z = p.z - eye.z;
    const d = Math.hypot(x, y, z);
    return trace(w, eye.x, eye.y, eye.z, x / d, y / d, z / d, d) / d;
}

// Score a short crane move at both ends and along its arc. Prefer open
// sight lines over the roofs, with the winning squad in the same frame.
function framing(w, target, actors) {
    const nearby = actors.filter(a => a.hp && dist(a, target) < 11);
    let best = -Infinity, shot;
    for (const steep of [false, true]) for (let i = 0; i < 16; i++) {
        const sample = t => {
            const angle = i * Math.PI / 8 + (t - 0.5) * 0.38;
            const r = (steep ? 7 : 12) + 4.5 * t;
            const rise = (steep ? 14 : 9.8) + t * 5;
            return {
                x: target.x + Math.cos(angle) * r,
                y: Math.max(0, target.y) + rise,
                z: target.z + Math.sin(angle) * r,
                yaw: angle + Math.PI,
                // Sit above the centre of the frame, clear of the result card.
                pitch: -Math.atan2(rise + Math.max(0, -target.y), r) - 0.135,
            };
        };
        const eye = sample(0.5);
        let score = steep ? -1.5 : 0;
        for (const t of [0, 0.25, 0.5, 0.75, 1]) {
            const p = sample(t);
            const view = visibility(w, p, target);
            if (Math.abs(p.x) > 59 || Math.abs(p.z) > 38) score -= 20;
            if (view < 0.965) score -= 4 + 30 * (1 - view);
        }
        for (const a of nearby)
            if (visibility(w, eye, { x: a.x, z: a.z, y: a.y + 1.2 }) > 0.98) score++;
        if (score > best) { best = score; shot = sample; }
    }
    return shot;
}

// Walk only presentation copies. No AI orders, combat, scoring or inputs
// are restarted, and an actor on an unsupported surface stays in its pose.
export function aftermathFlight(final) {
    const actors = final.actors.map(a => ({ ...a, using: false, work: null, speed: 0 }));
    const scene = { ...final, actors, player: -1, watching: -1, placement: null, aerial: true };
    const target = subject(final), convoy = placeConvoy({}, final.objective);
    const walkers = actors.filter(a => (final.botsOnly || a.id !== final.player) && a.hp &&
        !a.fall && !a.climbing && a.height > 1 && dist(a, target) < 35).map(a => ({
        a, wait: (a.id % 5) * 0.15, stop: 5.2 + a.id * 2.19 % 3, angle: a.yaw, turn: 0,
    }));
    let elapsed = 0, path;
    function walk(w, dt) {
        for (const b of walkers) {
            const a = b.a;
            if (elapsed < b.wait || elapsed > b.stop) continue;
            const u = elapsed - b.wait;
            if (!b.turn) {
                const close = dist(a, target) < 4;
                b.angle = Math.atan2(target.z - a.z, target.x - a.x) +
                    (close ? 1.7 : a.team === final.winner ? 0.32 : 2.45) * (a.id % 2 ? 1 : -1);
                b.turn = 1;
            }
            a.yaw += clamp(wrap(b.angle - a.yaw), -2.6 * dt, 2.6 * dt);
            a.pitch *= Math.exp(-4 * dt);
            a.lean *= Math.exp(-5 * dt);
            const step = dt * (1.25 + a.id % 4 * 0.14) * Math.min(1, u * 2, (b.stop - elapsed) * 1.9);
            if (Math.abs(wrap(b.angle - a.yaw)) > 0.55) continue;
            const x = a.x + Math.cos(a.yaw) * step, z = a.z + Math.sin(a.yaw) * step;
            const y = floorAt(w, x, z, a.y, false, 0.34);
            if (Math.abs(a.y - y) > 0.21 || !clear(w, x, z, y, 0.36, a.height) ||
                insideConvoy(convoy, x, z, y, a.height) ||
                actors.some(o => a !== o && o.hp && Math.abs(y - o.y) < 1.4 && (x - o.x) ** 2 + (z - o.z) ** 2 < 0.61)) {
                if (++b.turn > 3) b.stop = elapsed;
                else b.angle += (a.id % 2 ? -1 : 1) * 1.28;
                continue;
            }
            Object.assign(a, { x, y, z });
        }
    }
    return {
        scene, target,
        advance(w, dt, reduced) {
            path ??= framing(w, target, actors);
            // Bound the integration step even when opening a background tab.
            let left = clamp(dt, 0, 0.16);
            while (left > 0) {
                const step = Math.min(1 / 30, left);
                elapsed += step;
                if (elapsed < 8.3) walk(w, step);
                left -= step;
            }
            scene.time = final.time + elapsed;
            const t = reduced ? 0.4 : Math.min(1, elapsed / 15);
            scene.camera = path(t * (2 - t));
            return scene;
        },
        inspect: () => ({ elapsed, camera: scene.camera, target }),
    };
}
