import { aircraft } from './airstrike.js';
import { intensity } from './heat.js';

// Moving beds live for a single scene. Keep one node per emitter kind even
// while decoding, so a busy render loop never starts a chorus of engines.
export function ambience(context, output, buffer) {
    const beds = new Map(), drops = new Set();
    let railTravel, time;
    function bed(id, amount, side = 0, speed = 1, ease = 0.13, cloud = null) {
        const key = cloud ? [cloud.born, cloud.x, cloud.y, cloud.z].join('/') : id;
        let entry = beds.get(key);
        const now = context.currentTime;
        if (!entry) {
            if (!amount) return;
            const source = context.createBufferSource(), gain = context.createGain(), pan = context.createStereoPanner();
            source.connect(gain).connect(pan).connect(output);
            source.loop = !cloud;
            gain.gain.value = 0;
            entry = { source, gain: gain.gain, side: pan.pan };
            beds.set(key, entry);
            buffer('foley/' + id).then(data => {
                if (beds.get(key) !== entry) return;
                if (!data) {
                    beds.delete(key);
                    source.disconnect();
                    return;
                }
                // The canister empties once. A late listener joins at the
                // current position in the recording, even after a slow decode.
                const offset = cloud ? Math.max(0, time - cloud.born) : 0;
                if (offset >= data.duration) return;
                source.buffer = data;
                source.start(0, offset);
                entry.started = true;
            });
        }
        if (cloud) entry.lastSeen = time;
        // Avoid piling automation commands onto the audio thread every frame.
        if (Math.abs(entry.level - amount) > 0.001 || entry.level === undefined || (!amount && entry.level)) {
            entry.gain.setTargetAtTime(amount, now, ease);
            entry.level = amount;
        }
        if (!amount) return;
        if (entry.pan === undefined || Math.abs(entry.pan - side) > 0.006) {
            entry.side.setTargetAtTime(side, now, 0.085);
            entry.pan = side;
        }
        if (entry.rate === undefined || Math.abs(entry.rate - speed) > 0.004) {
            entry.source.playbackRate.setTargetAtTime(speed, now, 0.18);
            entry.rate = speed;
        }
    }

    function clearSmoke(keepTime) {
        for (const [key, entry] of beds) {
            if (entry.source.loop || entry.lastSeen === keepTime) continue;
            if (entry.started) entry.source.stop();
            entry.source.disconnect();
            beds.delete(key);
        }
    }

    function update(s, p, world, inside, play) {
        time = s.time;
        const tank = s.objective;
        const cos = Math.cos(p.yaw), sin = Math.sin(p.yaw);
        const pan = (dx, dz, d) => (dz * cos - dx * sin) / (d + 0.1);
        if (world.pass || world.tunnel) bed(s.index === 0 ? 'crypt' : 'passage', inside ? 0.56 : 0, 0, 1, 0.23);
        if (world.pass && tank?.tank && !tank.broken) {
            const dx = tank.x - p.x, dz = tank.z - p.z, d = Math.hypot(dx, dz, p.y - (tank.y ?? 0) - 1);
            const level = (tank.moving ? 0.77 : 0.43) * (inside ? 1.15 : 1);
            const falloff = 1 / (1 + d * d * 0.017);
            bed('motor', level * falloff, pan(dx, dz, d), tank.moving ? 1.21 : 0.88);
            bed('tracks', tank.moving && d < 36 ? 0.29 * falloff : 0, pan(dx, dz, d), 0.87);
        } else {
            bed('motor', 0);
            bed('tracks', 0);
        }
        if (tank?.path && !tank.tank && !tank.broken) {
            const dx = tank.x - p.x, dz = tank.z - p.z, d = Math.hypot(dx, dz, p.y);
            if (!railTravel || railTravel.stage !== s.stage) railTravel = { stage: s.stage };
            else if (Math.hypot(tank.x - railTravel.x, tank.z - railTravel.z) > 0.0001) railTravel.until = time + 0.14;
            railTravel.x = tank.x;
            railTravel.z = tank.z;
            const gain = railTravel.until > time && d < 32 ? (inside ? 0.06 : 0.45) / (1 + d * d * 0.025) : 0;
            bed('wheels', gain, pan(dx, dz, d), 0.81);
        } else {
            railTravel = null;
            bed('wheels', 0);
        }

        // Track the point of release, not the thrower or the spreading edge.
        for (const cloud of s.smoke || []) {
            if (time < cloud.born || time >= cloud.until) continue;
            const dx = cloud.x - p.x, dz = cloud.z - p.z, y = cloud.y - 1.2;
            const d = Math.hypot(dx, dz, y - p.y);
            const floor = world.tunnel && (y < -1) !== inside;
            const gain = (floor ? 0.045 : 0.42) * Math.max(0, 1 - d / 19) / (1 + d * 0.15);
            bed('gas-grenade', gain, pan(dx, dz, d), 1, 0.045, cloud);
        }
        clearSmoke(time);

        let loudest = 0, firePan = 0;
        for (const fires of [world.burning, s.debris ?? world.debris]) {
            if (!fires) continue;
            for (const f of fires) {
                const dx = f.x - p.x, dz = f.z - p.z;
                const d = Math.hypot(dx, dz, p.y - f.y);
                if (d >= 18) continue;
                const floor = world.tunnel && (f.y < -1) !== inside;
                // Bring out the close crackle without stacking copies of the same loop.
                const near = Math.max(0, 1 - d / 8);
                const amount = intensity(f, time) * (floor ? 0.12 : 1) *
                    (0.58 * (1 - d / 18) / (1 + d * 0.18) + 0.56 * near);
                if (amount <= loudest) continue;
                loudest = amount;
                firePan = pan(dx, dz, d);
            }
        }
        bed('fire', loudest, firePan);

        let closest, distance = Infinity;
        for (const f of s.flights || []) {
            if (time < f.arrival - 5) continue;
            const at = aircraft(f, time), dx = at.x - p.x, dz = at.z - p.z;
            const d = Math.hypot(dx, dz, at.y - p.y);
            if (d < distance) {
                closest = { side: pan(dx, dz, d), radial: (dx * f.dx + dz * f.dz) / (d + 0.1) };
                distance = d;
            }
            // One coherent descending tone per formation, following the first visible release.
            if (f.bombs.length && !drops.has(f.arrival)) {
                drops.add(f.arrival);
                const b = f.bombs[0], x = b.tx - p.x, z = b.tz - p.z;
                const r = Math.hypot(x, z);
                if (r < 58 && time - b.drop < 0.45)
                    play('foley/airfall', (inside ? 0.13 : 0.56) / (1 + r * 0.04), pan(x, z, r));
            }
        }
        if (closest) bed('prop', (inside ? 0.19 : 0.83) / (1 + (distance / 38) ** 2),
            closest.side, 1.03 - 0.15 * closest.radial, 0.18);
        else bed('prop', 0);
    }

    function clear() {
        for (const { source, started } of beds.values()) {
            if (started) source.stop();
            source.disconnect();
        }
        beds.clear();
        railTravel = null;
        drops.clear();
    }
    return { update, clear, clearSmoke };
}
