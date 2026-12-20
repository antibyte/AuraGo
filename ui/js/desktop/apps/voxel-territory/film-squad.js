import { clear, floorAt } from './world.js';
import { arena, sites } from './maps.js';
import { personnel } from './personnel.js';
import { trainingCast } from './training-cast.js';

// Use the game's articulated actors on short, preflighted tracks. No worker
// input, simulated kills or tactical contacts are created for the film.
export function stagedSquad(group, rig, floor, room) {
    let scene, shot, actors, mode, training;
    function blocking(s, w) {
        const [x, z, kind, path] = sites[s.index].route[s.shot - 1];
        const pass = !!w.pass;
        const tank = pass && s.shot === 1;
        const escort = path && !arena(s.mode);
        const work = !arena(s.mode) && ['build', 'transmit', 'demolish'].includes(kind);
        const start = tank ? -35 : pass && s.shot === 2 ? 29 : x;
        const distance = tank ? 6 : pass ? 0 : escort ? 5 : 3.4;
        const actors = [];
        for (const [i, side] of [-1, 1, -1].entries()) {
            const using = !i && work;
            const role = s.mode === 'panzerfaust' ? 0 : using ? 2 : i === 1 ? 1 : 0;
            const a = { id: i, life: s.shot, team: s.attack, role, hp: 100, helmet: true,
                height: using ? 1.21 : 1.76, lean: 0, pitch: using ? -0.37 : 0, yaw: 0,
                using, reload: 0, slot: s.mode === 'panzerfaust' ? 5 : 3, climbing: false };
            const from = using ? start - 0.86 : start - (escort ? 0.9 : 3.65) - [0, 0.71, 2.71][i];
            const offset = using ? 0.23 : side * (pass && escort ? 2.24 : i === 2 ? 2.3 : 1.58);
            const track = [];
            for (let j = 0; j <= 24; j++) {
                const u = j / 24;
                const px = from + (using ? 0 : u * distance);
                const pz = (tank ? -3 - u : z) + offset;
                const y = floorAt(w, px, pz);
                if (!clear(w, px, pz, y, 0.32, a.height) || Math.abs(y - (track.at(-1)?.y ?? y)) > 0.3) break;
                track.push({ x: px, z: pz, y });
            }
            if (track.length < 25) continue;
            const model = rig.soldier(s.attack, role, personnel(s.index, s.attack)[i].appearance);
            group.add(model.root);
            actors.push({ a, model, track, yaw: using ? -0.25 : tank ? -0.17 : 0 });
        }
        return actors;
    }
    function cast(s, w, time, reduced) {
        if (w !== scene || s.shot !== shot || s.mode !== mode) {
            group.clear();
            scene = w;
            shot = s.shot;
            mode = s.mode;
            if (s.training) {
                training ??= trainingCast(rig, floor, room);
                training.enter(group, shot);
            } else actors = blocking(s, w);
        }
        if (s.training) return training.draw(s, w, time, reduced);
        const t = reduced ? 0 : time;
        for (const { a, model, track, yaw } of actors) {
            const f = s.progress * 24, i = Math.min(23, Math.floor(f));
            for (const k of ['x', 'y', 'z'])
                a[k] = track[i][k] + (track[i + 1][k] - track[i][k]) * (f - i);
            a.yaw = yaw + Math.sin(t * 2.2 + a.id * 2) * (a.using ? 0.04 : 0.22);
            model.update(a, t, false, floor, room, reduced, w, []);
        }
    }
    cast.dispose = dispose => { if (training) dispose(training.props); };
    return cast;
}
