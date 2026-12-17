import { track } from './convoy.js';
import { event, joinWave } from './rules.js';

// At 20 Hz the tank advances at most 3 cm. Sweep the two contact strips
// between poses in vehicle space, including the lateral motion on bends.
export function trackContact(g, previous, vehicle) {
    const distance = Math.hypot(vehicle.x - previous.x, vehicle.z - previous.z);
    if (!distance || distance > 0.25) return;
    for (const a of g.actors) {
        if (a.hp || !a.fall || a.fall.overrun || a.shock ||
            Math.abs(a.x - vehicle.x) > 3.2 || Math.abs(a.z - vehicle.z) > 3.2) continue;
        const dx = a.x - vehicle.x, dz = a.z - vehicle.z;
        const u = dx * vehicle.c + dz * vehicle.s, v = dz * vehicle.c - dx * vehicle.s;
        const height = a.y - vehicle.y - u * vehicle.st / vehicle.ct;
        if (height < -0.34 || height > 0.26) continue;
        const x = a.x - previous.x, z = a.z - previous.z;
        const oldU = x * previous.c + z * previous.s, oldV = z * previous.c - x * previous.s;
        const side = Math.sign(v), strip = side * track.gauge;
        const length = track.half + 0.19, width = track.width / 2 + 0.19;
        if (Math.min(u, oldU) > length || Math.max(u, oldU) < -length ||
            Math.min(v, oldV) > strip + width || Math.max(v, oldV) < strip - width) continue;
        const alive = a.down > g.time;
        if (alive) joinWave(g, a);
        a.crawlAt = 0;
        const overrun = { at: g.time, dx: vehicle.c, dz: vehicle.s, side };
        a.fall = { ...a.fall, overrun };
        event(g, 'overrun', a, '', { ...overrun, alive });
    }
}
