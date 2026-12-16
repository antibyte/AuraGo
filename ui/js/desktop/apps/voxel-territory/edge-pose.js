import { clamp } from './maps.js';

function ease(t) {
    t = clamp(t, 0, 1);
    return t * t * (3 - 2 * t);
}

// Bring the eye past the outside face before dropping below the rim.
// The worker keeps the rescue point inside until a fall is committed.
export function edgeView(eye, a, time) {
    const { launch, ledge: e } = a.fall;
    const age = time - e.at;
    const follow = e.released ? ease((time - e.drop) / 0.34) : 0;
    if (follow === 1) return 0;
    const lean = ease(age / 0.45), hang = ease((age - 0.39) / 0.37);
    const reach = 0.54 - 0.23 * hang;
    const y = launch.y + launch.height * 0.9;
    const ox = launch.x + (e.x + e.nx * reach - launch.x) * lean;
    const oz = launch.z + (e.z + e.nz * reach - launch.z) * lean;
    const oy = y + (e.lip + 0.27 - y) * lean - 0.66 * hang;
    eye.x = ox + (eye.x - ox) * follow;
    eye.y = oy + (eye.y - oy) * follow;
    eye.z = oz + (eye.z - oz) * follow;
    return (0.45 * lean + 0.3 * hang) * (1 - follow);
}

// Transfer the load from the feet to the rim. Only the pelvis remains
// supported after the chest tips over. Gravity and contacts take the rest.
export function pivot(body, time) {
    const { p, velocity: v, pivot: { edge: e, initial } } = body;
    const age = time - e.at;
    if (time >= e.drop) {
        for (let i = 0; i < 40; i += 10) p[i + 3] = initial[i + 3];
        for (let i = 0; i < 170; i += 10) {
            const speed = i < 20 ? 2.85 : 1.65;
            v[i] += e.nx * speed;
            v[i + 2] += e.nz * speed;
        }
        body.pivot = null;
        return;
    }
    const slide = ease(age / 0.43), turn = ease(age / 0.32);
    const angle = 1.36 * ease((age - 0.045) / 0.42);
    const shift = e.drop ? 0.18 * ease((time - e.drop + 0.16) / 0.16) : 0;
    for (let side = 0; side < 2; side++) {
        const i = side * 10, j = i + 20, sign = side ? 1 : -1;
        p[i + 3] = 0;
        p[i] = initial[i] * (1 - slide) + (e.x - e.nz * sign * 0.108) * slide + e.nx * shift;
        p[i + 1] = initial[i + 1] * (1 - turn) + (e.lip + 0.175) * turn + 0.085 * Math.sin(slide * Math.PI);
        p[i + 2] = initial[i + 2] * (1 - slide) + (e.z + e.nx * sign * 0.108) * slide + e.nz * shift;
        v[i] = v[i + 1] = v[i + 2] = 0;
        if (age < 0.46) {
            p[j + 3] = 0;
            const forward = 0.485 * Math.sin(angle), width = sign * 0.122;
            p[j] = p[i] + (initial[j] - initial[i]) * (1 - turn) - e.nz * width * turn + e.nx * forward;
            p[j + 1] = p[i + 1] + 0.485 * Math.cos(angle);
            p[j + 2] = p[i + 2] + (initial[j + 2] - initial[i + 2]) * (1 - turn) + e.nx * width * turn + e.nz * forward;
        } else if (!p[j + 3]) {
            p[j + 3] = initial[j + 3];
            v[j] = e.nx * 0.65;
            v[j + 1] = -1.65;
            v[j + 2] = e.nz * 0.65;
        }
    }
}
