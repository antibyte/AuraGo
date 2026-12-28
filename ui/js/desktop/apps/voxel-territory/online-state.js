import { makeWorld, sweep, floorAt, clear } from './world.js';
import { STEP, arena, clamp, wrap } from './maps.js';
import { stride } from './physics.js';
import { placeConvoy } from './convoy.js';
import { applyCut, PAVING, RUBBLE, LADDER, DECOR } from './erosion.js';
import { mapVersion, unpack } from './online-wire.js';

// The renderer and predictor append rubble in local delivery order. Wire
// references instead use the authoritative birth order across all regions.
export function landscape(info) {
    const world = makeWorld(info.index, info.mode === 'panzerfaust');
    if (mapVersion(world) !== info.checksum) throw Error('version');
    const fixed = world.walls.length, versions = new Map(), rubble = new Map();
    let received = 0, broken = 0;
    function apply(m) {
        if (m.world !== info.world || m.n !== ++received) throw Error('sync');
        for (const [region, from, to, , first, cuts] of m.batch) {
            if ((versions.get(region) || 0) !== from || to !== from + 1) throw Error('sync');
            let born = first;
            for (const c of cuts) {
                for (let k = 6; k < c.length; k++) if (c[k] === null) c[k] = undefined;
                if (c[7] === RUBBLE) rubble.set(born++, world.walls.length);
                else if (c[6] >= fixed && c[7] !== PAVING && c[7] !== LADDER && c[7] !== DECOR) {
                    if (!rubble.has(c[6])) throw Error('sync');
                    c[6] = rubble.get(c[6]);
                }
                applyCut(world, c);
            }
            versions.set(region, to);
        }
    }
    function sync(data) {
        world.open = data.stage >= 2 || arena(info.mode);
        if (world.pass && data.shutter != null) world.pass.door.y = data.shutter;
        if (data.broken) while (broken < data.broken.length) {
            const id = data.broken[broken++];
            const item = world.fragile[id];
            if (item) item.gone = true;
        }
        placeConvoy(world, data.objective);
    }
    return { world, apply, sync, ready: n => n === received };
}

// Only movement is speculative. Hits, player separation, ladder capture,
// knockback, ammunition, supplies and the destruction log stay authoritative.
export function predict(world, state, rows) {
    if (!state?.hp || state.fall || state.mounted || state.climbing) return;
    const p = { ...state };
    let dx = 0, dy = 0, dz = 0, travel = 0;
    let crouched = p.crouched, prone = p.height < 1;
    for (const row of rows) {
        const c = unpack(row);
        if (!c) continue;
        p.yaw = wrap(p.yaw + c.lookX);
        p.pitch = clamp(p.pitch + c.lookY, -1.42, 1.42);
        if (c.prone) { prone = !prone; crouched = false; }
        else if (c.toggleDuck) { crouched = !crouched; prone = false; }
        const height = prone ? .68 : crouched || c.duck ? 1.18 : 1.75;
        if (height <= p.height || clear(world, p.x, p.z, p.y, .34, height)) p.height = height;
        const f = +c.up - c.down, side = +c.right - c.left;
        const sprint = c.sprint && p.energy > .03 && p.height > 1.5 && f > 0;
        const d = stride(p.height, prone, sprint, !!(f && side)) * STEP;
        const cos = Math.cos(p.yaw), sin = Math.sin(p.yaw);
        if (c.jump && p.vy === 0 && p.energy >= .15 && p.y <= floorAt(world, p.x, p.z, p.y, false, .34) + .05)
            p.vy = 6.1;
        const startX = p.x, startY = p.y, startZ = p.z, walked = p.pace;
        for (let n = 0; n < 2; n++) {
            const x = p.x, z = p.z;
            sweep(world, p, (cos * f - sin * side) * d, (sin * f + cos * side) * d);
            p.pace += Math.hypot(p.x - x, p.z - z);
            const floor = floorAt(world, p.x, p.z, p.y, false, .34);
            p.vy -= 19 * STEP;
            p.y += p.vy * STEP;
            if (p.y <= floor) { p.y = floor; p.vy = 0; }
            if (p.vy > 0 && !clear(world, p.x, p.z, p.y, .32, p.height)) {
                p.y -= p.vy * STEP;
                p.vy = 0;
            }
        }
        dx = p.x - startX;
        dy = p.y - startY;
        dz = p.z - startZ;
        travel = p.pace - walked;
    }
    return { x: p.x, y: p.y, z: p.z, yaw: p.yaw, pitch: p.pitch, height: p.height, pace: p.pace,
        dx, dy, dz, travel };
}

export function hiddenActor(id, size) {
    return { id, hidden: true, hp: 0, team: Math.floor(id / size), role: 0, name: '', x: 0, y: -100, z: 0,
        pitch: 0, yaw: 0, height: 1.75, kills: 0, deaths: 0, revives: 0, points: 0, life: 0, ranks: [0,0,0] };
}
