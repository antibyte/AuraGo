import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Matrix4, Scene, Vector3 } from 'three';
import { createMatch, snapshot, step } from '../ui/js/desktop/apps/voxel-territory/match.js';
import { incapacitate } from '../ui/js/desktop/apps/voxel-territory/rules.js';
import { clear, floorAt } from '../ui/js/desktop/apps/voxel-territory/world.js';
import { armory } from '../ui/js/desktop/apps/voxel-territory/units.js';
import { woundEffects } from '../ui/js/desktop/apps/voxel-territory/wounds.js';
import { aftermathFlight } from '../ui/js/desktop/apps/voxel-territory/outro.js';

function trickle() {
    const kit = armory(JSON.parse(readFileSync('ui/3d/voxel-territory/kit.json')));
    const g = createMatch({ index: 0 }), s = snapshot(g), actor = s.actors[1];
    const model = kit.soldier(actor.team, actor.role, 1);
    const models = [null, model], parent = new Scene();
    const fx = woundEffects(parent), marks = parent.getObjectByName('Wound trickles');
    const matrix = new Matrix4(), read = i => {
        marks.getMatrixAt(i, matrix);
        return new Vector3().setFromMatrixPosition(matrix);
    };
    Object.assign(actor, { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, hp: 51, hit: 1 });
    model.update(actor, 1, false, () => 0);
    model.root.updateMatrixWorld(true);
    // Pick a real point on the lower leg, away from the torso and boots.
    const shin = model.root.children[1].children[0];
    const contact = shin.localToWorld(new Vector3(0, -0.085, -0.09));
    const hit = { type: 'shot', hit: true, victim: 1, time: 1, tx: contact.x, ty: contact.y, tz: contact.z };
    const draw = (time, events = [], reduced = false) => {
        s.time = time;
        fx.draw(s, models, events, reduced);
        return marks.count;
    };
    assert.equal(draw(1, [hit]), 1);
    const start = read(0);
    assert.ok(start.distanceTo(contact) < 0.06);
    const local = shin.worldToLocal(start.clone());
    assert.equal(draw(1.16), 1);
    assert.ok(draw(2.5) >= 5);
    assert.ok(read(4).y < start.y - 0.035 && read(4).y > start.y - 0.08);
    // Reorient the bone and move the root as in a fall or crawl.
    model.root.position.x += 1.3;
    shin.rotation.x -= 1.1;
    draw(2.6);
    assert.ok(read(0).distanceTo(shin.localToWorld(local)) < 0.0001);
    const stain = draw(2.7, [], true);
    assert.ok(stain >= 5);
    assert.equal(draw(2.7), stain + 1, 'reduced motion omits the moving bead');
    shin.parent.visible = false;
    assert.equal(draw(2.75), 0);
    shin.parent.visible = true;
    s.player = actor.id;
    assert.equal(draw(2.8), 0);
    s.player = -1;
    assert.ok(draw(2.9) > 1);
    actor.received = { time: 3, hp: 20 };
    assert.equal(draw(3), 0);
    actor.hp = 0;
    actor.down = 34;
    assert.equal(draw(4, [{ ...hit, time: 4 }]), 1);
    Object.assign(actor, { hp: 50, hit: -5, down: 0 });
    assert.equal(draw(4.1), 0);
    actor.hit = 5;
    assert.ok(draw(5, Array.from({ length: 10 }, () => ({ ...hit, time: 5 }))) <= 2);
    actor.life++;
    assert.equal(draw(5.2), 0);
    // A spectator can switch out of a moving bot's viewpoint long after impact.
    model.root.position.x = 0;
    shin.rotation.x += 1.1;
    s.player = actor.id;
    assert.equal(draw(6, [{ ...hit, time: 6 }]), 0);
    actor.x = model.root.position.x = 8;
    s.player = -1;
    assert.ok(draw(7) > 1);
    assert.ok(read(0).distanceTo(start.clone().add(new Vector3(8, 0, 0))) < 0.001);
    fx.dispose();
    assert.ok(!parent.getObjectByName('Wound trickles'));
    kit.dispose();
}

function closingShot() {
    for (const index of [0, 1, 2, 3, 4, 5, 6]) {
        const g = createMatch({ index, botsOnly: true }), w = g.world;
        const [x, z, kind, path] = w.site.route[2];
        const [tx, tz] = path?.at(-1) ?? [x, z];
        Object.assign(g, { winner: g.attack, time: 150, stage: 2,
            objective: { x: tx, z: tz, kind, path, part: path?.length } });
        // Initial spawns can be over 90 m behind the final objective.
        // Set up the escorts in walkable space beside the destination.
        let placed = 0;
        for (let i = 0; i < 32 && placed < 6; i++) {
            const x = tx + 5.5 * Math.cos(i * 2.4), z = tz + 5.5 * Math.sin(i * 2.4);
            if (clear(w, x, z, 0, 0.8) && !floorAt(w, x, z) &&
                !g.actors.some(o => Math.hypot(o.x - x, o.z - z) < 1.4))
                Object.assign(g.actors[placed++], { x, z, y: 0 });
        }
        assert.ok(placed >= 2);
        const s = snapshot(g), original = structuredClone(s);
        const movie = aftermathFlight(s);
        const first = movie.advance(w, 0, false).camera;
        assert.ok(first.y > 8);
        assert.equal(movie.target.x, tx);
        assert.equal(movie.target.z, tz);
        assert.ok(Math.cos(first.yaw) * (tx - first.x) + Math.sin(first.yaw) * (tz - first.z) > 5);
        for (let i = 0; i < 72; i++) movie.advance(w, 0.14, false);
        const late = structuredClone(movie.scene.actors);
        assert.ok(late.slice(0, placed).some((a, i) => Math.hypot(a.x - s.actors[i].x, a.z - s.actors[i].z) > 1));
        for (const [i, a] of late.entries()) if (s.actors[i].x !== a.x || s.actors[i].z !== a.z) {
            assert.ok(clear(w, a.x, a.z, a.y, 0.36, a.height));
            assert.ok(Math.abs(floorAt(w, a.x, a.z, a.y, false, 0.34) - a.y) < 0.01);
        }
        assert.ok(movie.scene.camera.y > first.y);
        movie.advance(w, 0.14, false);
        assert.deepEqual(movie.scene.actors, late);
        assert.deepEqual(s, original, 'outro changed the terminal state');
        const still = aftermathFlight(s);
        const camera = still.advance(w, 0, true).camera;
        assert.deepEqual(still.advance(w, 0.1, true).camera, camera);
    }
    const g = createMatch({ index: 3, mode: 'survival', botsOnly: true });
    const losers = g.actors.filter(a => a.team === 1), last = losers.at(-1);
    for (const a of losers) incapacitate(g, a, g.actors[0], false);
    const location = { x: last.x, y: last.y + 1, z: last.z };
    for (let i = 0; i < 6; i++) step(g);
    assert.equal(g.winner, 0);
    assert.deepEqual(aftermathFlight(snapshot(g)).target, location);
}

export function checkClosingScene() {
    trickle();
    closingShot();
}
