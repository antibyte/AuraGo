import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Vector3 } from 'three';
import { bulletHit, bulletPass, bulletStep } from '../ui/js/desktop/apps/voxel-territory/bullet-response.js';
import { bodyHit, damageOpacity, stepView, viewHit } from '../ui/js/desktop/apps/voxel-territory/hit-reaction.js';
import { createMatch, fire, snapshot, step } from '../ui/js/desktop/apps/voxel-territory/match.js';
import { STEP } from '../ui/js/desktop/apps/voxel-territory/maps.js';
import { armory } from '../ui/js/desktop/apps/voxel-territory/units.js';
import { clear, floorAt } from '../ui/js/desktop/apps/voxel-territory/world.js';
import { crawlCycle, crawls } from '../ui/js/desktop/apps/voxel-territory/crawl-pace.js';
import { fallenContact } from '../ui/js/desktop/apps/voxel-territory/fallen-contact.js';

function range() {
    const g = createMatch({ index: 0, friendly: false });
    g.time = 10;
    g.tick = 1200;
    for (const a of g.actors) a.hp = a.down = a.respawn = 0;
    const place = (a, z) => Object.assign(a, {
        z, x: -56, y: 0, vy: 0, yaw: 0, pitch: 0, hp: 100, height: 1.75, shield: 0, next: 0, slot: 2, pistol: 8,
    });
    const victim = place(g.actors[g.player], 0);
    const shooter = place(g.actors.find(a => a.team !== victim.team), -4);
    shooter.yaw = Math.PI / 2;
    shooter.pitch = Math.atan2(1.05 - shooter.height * 0.9, 4);
    return { g, shooter, victim };
}

function ballistics() {
    const { g, shooter, victim } = range();
    const pass = (z, length, y = 1) => bulletPass(victim, -58, y, z, 1, 0, 0, length);
    assert.ok(pass(0.499, 4) > 0 && pass(-0.499, 4) < 0);
    assert.equal(pass(0.5, 4), undefined);
    assert.equal(pass(0.1, 1.99), undefined, 'stopped by cover');
    assert.equal(pass(0, 4, 2.26), undefined, 'overhead');
    const miss = range();
    miss.shooter.x += 0.46;
    miss.shooter.pitch = 0;
    fire(miss.g, miss.shooter);
    assert.ok(miss.g.events.some(e => e.type === 'shot' && e.headPass && e.pass != null));
    assert.equal(miss.victim.hp, 100);
    function byEar(offset, height, pose = {}, block = false) {
        const { g, shooter, victim } = range();
        Object.assign(victim, pose, { yaw: Math.PI / 2 });
        Object.assign(shooter, { yaw: 0, x: -59, z: offset, y: height - shooter.height * 0.9, pitch: 0 });
        if (block) Object.assign(g.actors.find(a => a !== shooter && a !== victim),
            { x: -57, y: 0, z: offset, hp: 100, height: 1.75, shield: 0 });
        fire(g, shooter);
        return g.events.find(e => e.type === 'shot');
    }
    assert.ok(byEar(0.56, 1.59).headPass);
    assert.ok(!byEar(0.58, 1.59).headPass, 'outside 50 cm of head centre');
    assert.ok(!byEar(0.46, 0.76).headPass, 'leg-height pass');
    assert.ok(byEar(0.56, 1.17, { height: 1.3 }).headPass);
    assert.ok(byEar(1.95, 0.29, { height: 0.5, prone: true }).headPass);
    assert.ok(!byEar(0.46, 1.59, {}, true).headPass, 'nearer actor intercepted bullet');
    assert.equal(byEar(0.07, 1.59).pass, undefined, 'direct hit');
    for (const hp of [0, 6, 100]) assert.equal(damageOpacity({ hp }, 4, 3, false), 0);
    for (const hp of [1, 5]) {
        const critical = { hp, hit: 2 };
        const peak = damageOpacity(critical, 3.34, 1, false);
        assert.ok(peak > 0.35 && peak > damageOpacity(critical, 3.95, 1, false));
        assert.ok(damageOpacity(critical, 3.34, 1, true) < 0.2);
        assert.equal(damageOpacity(critical, 2, 1, false), 0.82);
    }
    const hurt = { hit: 4 };
    assert.equal(damageOpacity(hurt, 4, 3, false), 0.82);
    assert.equal(damageOpacity(hurt, 4.1, 4.05, false), 0, 'old hit after changing POV');
    assert.equal(damageOpacity(hurt, 4.31, 3, false), 0);
    assert.equal(damageOpacity(null, 4, 3, false), 0);
    assert.ok(damageOpacity(hurt, 4, 3, true) < 0.25);
    const gait = { speed: 4, air: 0, crouch: 0, prone: 0, aid: 0, step: 1, support: 1, bob: 1 };
    const walk = stepView(gait), sprint = stepView({ ...gait, speed: 9 });
    assert.ok(walk.side > 0.005 && sprint.side > walk.side && sprint.side < 0.011);
    assert.ok(walk.roll < -0.002 && sprint.roll < walk.roll && Math.abs(sprint.roll) < Math.PI / 720);
    assert.ok(sprint.pitch > walk.pitch && sprint.pitch < 0.0016);
    for (const pose of ['air', 'prone', 'aid'])
        assert.ok(Object.values(stepView({ ...gait, [pose]: 1 })).every(v => v === 0));
    const team = shooter.team;
    victim.shield = 11;
    fire(g, shooter);
    assert.ok(!victim.bullet && victim.hp === 100, 'spawn protection');
    victim.shield = 0;
    shooter.next = 0;
    shooter.team = victim.team;
    fire(g, shooter);
    assert.ok(!victim.bullet && victim.hp === 100, 'friendly fire disabled');
    shooter.team = team;
    shooter.next = 0;
    fire(g, shooter);
    const b = snapshot(g).actors[victim.id].bullet;
    assert.ok(b.dz > 0.98 && b.dy < 0 && b.part === 'arm' && b.side === -1);
    assert.ok(!shooter.bullet);
    const angles = [victim.pitch, victim.yaw];
    const peak = viewHit(victim, 10.023);
    assert.ok(peak.yaw < -0.006 && Math.abs(peak.roll) < 0.012);
    const rig = bodyHit(victim, 10.045, victim.yaw);
    assert.ok(Math.abs(rig.weight - 1.1 * b.strength) < 1e-8);
    assert.ok(Math.abs(peak.yaw + 1.65 * 0.007 * rig.right) < 1e-8);
    assert.equal(viewHit({ ...victim, yaw: Math.PI }, 10.023).yaw, -peak.yaw);
    assert.equal(viewHit(victim, 10.2), null);
    assert.deepEqual(angles, [victim.pitch, victim.yaw]);
    shooter.hp = 0;
    for (let i = 0; i < 12; i++) step(g);
    assert.ok(Math.abs(victim.x + 56) < 1e-8 && victim.z > 0.025 && victim.z < 0.05, 'lateral push');
    assert.ok(Math.abs(victim.z - 0.05 * b.strength * b.dz) < 1e-8);
    const z = victim.z;
    for (let i = 0; i < 22; i++) step(g);
    assert.equal(victim.z, z);
    assert.equal(victim.bullet, null);
    assert.deepEqual(angles, [victim.pitch, victim.yaw]);
}

function shove() {
    const { g, victim: a } = range();
    function travel(changes) {
        Object.assign(a, { human: false, height: 1.75, x: -56, z: 0, mounted: false, climbing: false, ...changes });
        const x = a.x;
        const start = g.time;
        for (let n = 0; n < 6; n++) bulletHit(a, start, 'body', { tx: x, tz: 0 }, -1, 0, 0, 60);
        for (let i = 1; i <= 12; i++) {
            g.time = start + i * STEP;
            if (a.bullet) bulletStep(g, a);
        }
        return x - a.x;
    }
    const standing = travel({}), low = travel({ height: 1.23 }), prone = travel({ height: 0.51 });
    assert.ok(standing < 0.06 && standing > low && low > prone && prone > 0, 'bounded impulse and stance');
    assert.equal(travel({ mounted: true }), 0);
    assert.equal(travel({ climbing: true }), 0);
    assert.equal(travel({ x: -58.5 }), 0, 'pushed beyond the map');
    assert.equal(travel({ hp: 0 }), 0);
    assert.equal(a.bullet, null);
}

function poses() {
    const { g } = range();
    const actor = snapshot(g).actors[g.player];
    const kit = armory(JSON.parse(readFileSync('ui/3d/voxel-territory/kit.json')));
    const pos = n => n.getWorldPosition(new Vector3());
    for (const side of [-1, 1]) {
        function sample(zone, reduced = false, age = 0.045) {
            const a = { ...actor, hit: 10, yaw: Math.PI / 2 };
            const rig = kit.soldier(0, 0, 0);
            if (zone) bulletHit(a, 10, zone, { tx: a.x - side * 0.24, tz: 0 }, 0, 0, 1, 35);
            const draw = () => rig.update(a, 10 + age, false, () => 0, undefined, reduced);
            draw();
            const arm = rig.body.children[side < 0 ? 3 : 4];
            const other = rig.body.children[side < 0 ? 4 : 3];
            const boot = rig.root.children[side < 0 ? 1 : 2].children[0].children[0];
            const first = pos(arm);
            draw();
            assert.ok(first.distanceTo(pos(arm)) < 1e-8, 'repeated pose drift');
            return { arm: pos(arm).z, other: pos(other).z, boot: pos(boot).z, head: rig.body.children[2].rotation.x };
        }
        const rest = sample(null);
        const arm = sample('body');
        assert.ok(arm.arm - rest.arm > arm.other - rest.other + 0.024, 'wrong shoulder');
        assert.ok(sample('legs').boot > rest.boot + 0.036, 'boot did not recoil');
        assert.ok(sample('head').head < rest.head - 0.08, 'head did not recoil');
        assert.deepEqual(sample('body', true), sample(null, true));
        assert.deepEqual(sample('body', false, 0.32), sample(null, false, 0.32));
    }
    kit.dispose();
}

function woundedShots() {
    const { g, shooter, victim } = range();
    Object.assign(victim, { hp: 0, down: 36, hitAt: 6, integrity: 40, fall: { from: 0, speed: 0, vy: 0 } });
    shooter.pitch = Math.atan2(0.19 - shooter.height * 0.9, 4);
    const kit = armory(JSON.parse(readFileSync('ui/3d/voxel-territory/kit.json')));
    const actor = () => snapshot(g).actors[victim.id];
    const idle = kit.soldier(0, 0, 0), hit = kit.soldier(0, 0, 0);
    const head = rig => rig.body.children[2].getWorldPosition(new Vector3());
    function delta(a, t, events, reduced = false) {
        idle.update(a, t, false, () => 0, undefined, reduced);
        hit.update(a, t, false, () => 0, undefined, reduced, null, events);
        assert.ok(idle.root.position.distanceTo(hit.root.position) < 1e-8, 'hit displaced support');
        return head(hit).distanceTo(head(idle));
    }
    delta(actor(), 9.9, []);
    for (let i = 0; i < 3; i++) {
        g.time = 10 + i * 0.42;
        fire(g, shooter);
        const shot = g.events.find(e => e.type === 'shot');
        assert.ok(shot.hit && shot.victim === victim.id && shot.code === 'down');
        const a = actor();
        assert.equal(a.hit, 6);
        assert.equal(a.down, i < 2 ? 36 : 0);
        assert.equal(delta(a, g.time - 0.01, [shot]), 0, 'queued hit played early');
        const kick = delta(a, g.time + 0.05, []);
        assert.ok(kick > 0.048 && kick < 0.10, 'missing or excessive flinch ' + kick);
        assert.ok(Math.abs(delta(a, g.time + 0.05, [shot]) - kick) < 1e-7, 'one shot counted twice');
        assert.ok(delta(a, g.time + 0.27, []) < 1e-7, 'flinch left pose drift');
        assert.equal(delta(a, g.time + 0.29, [{ ...shot, time: g.time + 0.26, victim: shooter.id }]), 0);
        assert.equal(delta(a, g.time + 0.32, [{ ...shot, time: g.time + 0.29 }], true), 0);
    }
    // Aim at the actual mesh, independent of how the worker approximates it.
    const lane = range();
    const target = lane.victim, gunner = lane.shooter, world = lane.g.world;
    const ground = (x, z, y) => floorAt(world, x, z, y);
    const room = (x, z, y) => clear(world, x, z, y, 0.28, 0.55);
    const position = node => node.getWorldPosition(new Vector3());
    function checkPose(height, fall, x = -56) {
        Object.assign(target, { hp: 0, down: 40, hitAt: 6, life: 1, deaths: 1, integrity: 1000, x, height, fall });
        const a = snapshot(lane.g).actors[target.id], rig = kit.soldier(0, 0, 0);
        rig.update(a, 10, false, ground, room, false, world, []);
        const pelvis = position(rig.body), neck = head(rig);
        for (const to of [pelvis, pelvis.clone().lerp(neck, 0.68), neck]) {
            const ray = to.clone().sub(new Vector3(gunner.x, gunner.height * 0.9, gunner.z)).normalize();
            assert.equal(fallenContact(lane.g, gunner, target, ray.x, ray.y, ray.z, 1), undefined, 'through cover');
            gunner.yaw = Math.atan2(ray.z, ray.x);
            gunner.pitch = Math.asin(ray.y);
            gunner.next = 0;
            gunner.pistol = 8;
            lane.g.events = [];
            fire(lane.g, gunner);
            assert.ok(lane.g.events.some(e => e.hit && e.victim === target.id && e.code === 'down'),
                'missed visible casualty at ' + [height, fall.from, fall.speed, fall.crawl?.style, ...to.toArray()]);
        }
        assert.equal(fallenContact(lane.g, gunner, target, 0, 0, 1, 10), undefined, 'overhead');
    }
    for (const height of [1.75, 1.22, 0.51]) for (const speed of [0, 5.8])
        for (const from of [0, 0.9, 1.57, 2.4, 3.14, -1.57]) checkPose(height, { from, speed, vy: 0 });
    for (const [style, pace] of crawls.entries()) {
        const crawl = { x: -56, y: 0, z: 0, yaw: 0, style, start: 7, stop: 12, end: 13 };
        checkPose(1.75, { from: 0, speed: 0, vy: 0, crawl }, crawl.x + pace.stride * crawlCycle(crawl, 10));
    }
    kit.dispose();
}

export function checkBullets() {
    ballistics();
    shove();
    poses();
    woundedShots();
}
