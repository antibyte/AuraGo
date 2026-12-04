import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

// Runenpfad round 13 hero moves: wall slide/jump, ledge, charge, blink, bolt homing, stun. Synthetic stage, no art, no DOM.
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const sandbox = { console, Math, Number, String, Boolean, Array, Object, Map, Set, JSON, Date };
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
['biomes', 'fx', 'physics', 'behaviors', 'bosses', 'variety', 'profile', 'runes', 'zones', 'zones-extra', 'gauntlets', 'swing', 'puzzles', 'dragons',
    'npcs', 'npc-story', 'npc-story-late', 'dialogue', 'trade', 'levels', 'combat', 'moves', 'sim'].forEach((name) => {
    const file = path.join(rootDir, 'ui/js/desktop/apps/runenpfad', name + '.js');
    vm.runInContext(fs.readFileSync(file, 'utf8'), sandbox, { filename: file });
});
const Sim = sandbox.RunenpfadSim;
const Moves = sandbox.RunenpfadMoves;
const Combat = sandbox.RunenpfadCombat;
assert.ok(Moves && Combat.performChargedAttack, 'moves and charged attack loaded');

const TILE = 48;
const FLOOR_Y = 12 * TILE; // top of the floor row
const MOVES = { moves: true, jumpCut: true };

// Flat stage: floor rows 12..15, nothing else. cols = extra solid tiles [tx, ty0, ty1].
function mk(hero, cols) {
    const sim = Sim.createSimulation({ mode: 'campaign', levelId: 1, hero: hero || 'knight' });
    const st = sim.stage;
    st.solidMap = {};
    for (let tx = 0; tx < st.widthTiles; tx++) for (let ty = 12; ty < 16; ty++) st.solidMap[tx + ',' + ty] = true;
    (cols || []).forEach(([tx, a, b]) => { for (let ty = a; ty <= b; ty++) st.solidMap[tx + ',' + ty] = true; });
    ['platforms', 'movingPlatforms', 'enemies', 'crates', 'hazards', 'cannons', 'boulders', 'ladders', 'ropes', 'collectibles', 'skyRays', 'gauntlets', 'swings']
        .forEach((k) => { st[k] = []; });
    sim.player.x = 400;
    sim.player.y = FLOOR_Y;
    sim.player.onGround = true;
    sim.notice = '';
    return sim;
}

function tick(sim, input, n, log) {
    for (let i = 0; i < (n || 1); i++) {
        const ev = Sim.stepSimulation(sim, 1 / 60, Object.assign({}, MOVES, input || {}));
        if (log) {
            log.n = log.n || 0;
            ev.forEach((e) => log.push({ type: e.type, detail: e.detail, i: log.n }));
            log.n += 1;
        }
    }
}
const types = (log) => log.map((e) => e.type);
const side = (sim, col, dir) => { // hero hugging a wall column on its right (dir 1) or left (-1), mid-air
    const p = sim.player;
    p.x = dir > 0 ? col * TILE - p.w / 2 - 0.01 : (col + 1) * TILE + p.w / 2 + 0.01;
    p.y = 5 * TILE;
    p.vx = 0;
    p.vy = 0;
    p.onGround = false;
};
const WALL = [10, 0, 11];

// 1. Wall slide caps the fall at 150 only with moves:true.
{
    const sim = mk('knight', [WALL]);
    side(sim, 10, 1);
    const log = [];
    let maxVy = 0;
    for (let i = 0; i < 25; i++) { tick(sim, { right: true }, 1, log); maxVy = Math.max(maxVy, sim.player.vy); }
    assert.ok(maxVy <= 150.001 && maxVy > 100, 'slide speed capped at 150, got ' + maxVy);
    assert.equal(sim.player.animState, 'wall');
    assert.equal(sim.player.wall, 1);
    assert.equal(sim.player.facing, -1, 'faces away from the wall');
    assert.equal(types(log).filter((t) => t === 'wall_slide').length, 2, 'slide cue throttled to every 0.3 s (25 ticks)');
    tick(sim, { right: true }, 20, log);
    assert.equal(types(log).filter((t) => t === 'wall_slide').length, 3, 'slide cue repeats');

    const off = mk('knight', [WALL]);
    side(off, 10, 1);
    let offMax = 0;
    for (let i = 0; i < 25; i++) { tick(off, { right: true, moves: false }, 1); offMax = Math.max(offMax, off.player.vy); }
    assert.ok(offMax > 300, 'without moves the old free fall stays: ' + offMax);
    assert.equal(off.player.wall, 0);
    assert.notEqual(off.player.animState, 'wall');

    const hub = mk('knight', [WALL]);
    hub.stage.hub = true;
    side(hub, 10, 1);
    let hubMax = 0;
    for (let i = 0; i < 25; i++) { tick(hub, { right: true }, 1); hubMax = Math.max(hubMax, hub.player.vy); }
    assert.ok(hubMax > 300 && hub.player.wall === 0, 'no wall slide in the hub');

    // Standing at the stage edge (x < 0 column) is no wall.
    const edge = mk('knight');
    edge.player.x = 14.01;
    edge.player.y = 5 * TILE;
    edge.player.onGround = false;
    let edgeMax = 0;
    for (let i = 0; i < 25; i++) { tick(edge, { left: true }, 1); edgeMax = Math.max(edgeMax, edge.player.vy); }
    assert.ok(edgeMax > 300 && edge.player.wall === 0, 'the stage edge is not a wall');
}

// 2. Wall jump vector, input lock and the wall coyote.
{
    const sim = mk('knight', [WALL]);
    side(sim, 10, 1);
    tick(sim, { right: true }, 15);
    const st = sim.stats;
    const log = [];
    tick(sim, { right: true, jumpPressed: true }, 1, log);
    const p = sim.player;
    assert.ok(Math.abs(p.vy + st.jumpVel * 0.92) < 30, 'wall jump vy about -jumpVel*0.92 got ' + p.vy);
    assert.ok(Math.abs(p.vx + st.speed * 1.05) < 1, 'wall jump vx away from the wall');
    assert.equal(p.facing, -1);
    assert.ok(types(log).includes('wall_jump'));
    assert.ok(p.wallLock > 0 && p.wallJumpTimer > 0);
    assert.equal(p.animState, 'walljump');
    tick(sim, { right: true }, 6);
    assert.ok(sim.player.vx < -st.speed * 0.9, 'holding toward the wall does not pull back during the lock: ' + sim.player.vx);
    tick(sim, { right: true }, 30);
    assert.ok(sim.player.vx > -st.speed, 'after the lock steering works again');

    // Coyote: 4 ticks (0.067 s) after letting go still jumps, 10 ticks (0.167 s) do not.
    [[4, true], [10, false]].forEach(([wait, ok]) => {
        const s = mk('knight', [WALL]);
        side(s, 10, 1);
        tick(s, { right: true }, 15);
        tick(s, {}, wait);
        const l = [];
        tick(s, { jumpPressed: true }, 1, l);
        assert.equal(types(l).includes('wall_jump'), ok, 'wall coyote after ' + wait + ' ticks');
    });
}

// 3. Ledge: grab, climb onto the tile, drop, no grab on one-way platforms.
{
    const block = [[10, 8, 11], [11, 8, 11]]; // top at y = 384
    const sim = mk('knight', block);
    const p = sim.player;
    p.x = 10 * TILE - p.w / 2 - 0.01;
    p.y = 384 + 44 - 30;
    p.vy = 0;
    p.onGround = false;
    const log = [];
    tick(sim, { right: true }, 14, log);
    assert.ok(p.ledge && p.ledge.phase === 'hang', 'grabbed the ledge');
    assert.ok(types(log).includes('ledge_grab'));
    assert.equal(p.animState, 'ledge');
    assert.equal(p.facing, 1);
    const hangY = p.y;
    tick(sim, { right: true }, 20);
    assert.equal(p.y, hangY, 'no gravity while hanging');
    assert.equal(p.vy, 0);
    tick(sim, { right: true, up: true }, 1, log);
    assert.equal(p.ledge.phase, 'up');
    assert.equal(p.animState, 'ledge_up');
    assert.ok(types(log).includes('ledge_climb'));
    tick(sim, {}, 17);
    assert.equal(p.ledge, null, 'climb done');
    assert.equal(p.onGround, true);
    assert.ok(Math.abs(p.y - 384) < 0.5 && Math.abs(p.x - (10 * TILE + TILE / 2)) < 1, 'stands on the tile: ' + p.x + ',' + p.y);
    tick(sim, {}, 5);
    assert.equal(p.onGround, true);
    assert.ok(Math.abs(p.y - 384) < 0.5, 'stays standing');

    const drop = mk('knight', block);
    const d = drop.player;
    d.x = 10 * TILE - d.w / 2 - 0.01;
    d.y = 384 + 44 - 30;
    d.vy = 0;
    d.onGround = false;
    tick(drop, { right: true }, 14);
    assert.ok(d.ledge);
    tick(drop, { right: true, down: true }, 1);
    assert.equal(d.ledge, null, 'down drops');
    assert.ok(d.ledgeCool > 0);
    tick(drop, { right: true }, 5);
    assert.equal(d.ledge, null, 'no regrab inside the cooldown');
    assert.ok(d.y > 384 + 44 - 30 + 5, 'falls after the drop');

    const oneWay = mk('knight');
    oneWay.stage.platforms = [{ x: 10 * TILE, y: 384, w: 96, h: 16, solid: true, kind: 'platform' }];
    const o = oneWay.player;
    o.x = 10 * TILE - o.w / 2 - 0.01;
    o.y = 384 + 44 - 30;
    o.vy = 0;
    o.onGround = false;
    tick(oneWay, { right: true }, 14);
    assert.equal(o.ledge, null, 'no grab on a one-way platform');

    const hub = mk('knight', block);
    hub.stage.hub = true;
    hub.player.x = 10 * TILE - 14.01;
    hub.player.y = 384 + 44 - 30;
    hub.player.vy = 0;
    hub.player.onGround = false;
    tick(hub, { right: true }, 14);
    assert.equal(hub.player.ledge, null, 'no ledge in the hub');

    const noMoves = mk('knight', block);
    noMoves.player.x = 10 * TILE - 14.01;
    noMoves.player.y = 384 + 44 - 30;
    noMoves.player.onGround = false;
    tick(noMoves, { right: true, moves: false }, 14);
    assert.equal(noMoves.player.ledge, null, 'no ledge without moves');
}

// 4. Charge: a tap is a normal attack; a hold gives charge_start at 0.18 s and charge_full at 0.45 s; speed is 0.55x.
{
    const tap = mk('knight');
    const tl = [];
    tick(tap, { attackPressed: true }, 1, tl);
    tick(tap, {}, 40, tl);
    assert.ok(types(tl).includes('attack_melee') && !types(tl).includes('charge_start') && !types(tl).includes('charge_release'));

    const sim = mk('knight');
    const log = [];
    tick(sim, { attackPressed: true, attackHeld: true }, 1, log);
    tick(sim, { attackHeld: true }, 39, log);
    const start = log.find((e) => e.type === 'charge_start');
    const full = log.find((e) => e.type === 'charge_full');
    assert.ok(start && start.i >= 10 && start.i <= 12, 'charge_start about 0.18 s, tick ' + (start && start.i));
    assert.ok(full && full.i >= 26 && full.i <= 28, 'charge_full about 0.45 s, tick ' + (full && full.i));
    assert.equal(sim.player.animState, 'charge');
    assert.equal(sim.player.chargeFull, true);
    tick(sim, {}, 1, log);
    const rel = log.find((e) => e.type === 'charge_release');
    assert.ok(rel && rel.detail.kind === 'melee', 'release fires the charged attack');
    assert.equal(sim.player.releaseTimer > 0, true);
    assert.equal(sim.player.animState, 'release');
    assert.equal(sim.player.charge, 0);

    // moves off (dialogue, door, duel...): a full charge is dropped and never fires later
    const off = mk('knight');
    tick(off, { attackPressed: true, attackHeld: true }, 1);
    tick(off, { attackHeld: true }, 39);
    assert.equal(off.player.chargeFull, true);
    Sim.stepSimulation(off, 1 / 60, {});
    assert.ok(off.player.charge === 0 && !off.player.chargeFull, 'charge cleared while moves are off');
    const offLog = [];
    tick(off, {}, 5, offLog);
    assert.ok(!types(offLog).includes('charge_release'), 'no ghost release after moves come back');

    const early = mk('knight');
    const el = [];
    tick(early, { attackPressed: true, attackHeld: true }, 1, el);
    tick(early, { attackHeld: true }, 20, el);
    tick(early, {}, 3, el);
    assert.ok(!types(el).includes('charge_release') && early.player.charge === 0, 'an early release does nothing');

    const slow = mk('knight');
    tick(slow, { attackPressed: true, attackHeld: true, right: true }, 1);
    tick(slow, { attackHeld: true, right: true }, 40);
    assert.ok(Math.abs(slow.player.vx - slow.stats.speed * 0.55) < 1, 'charging walks at 0.55x: ' + slow.player.vx);
    const fast = mk('knight');
    tick(fast, { right: true }, 41);
    assert.ok(Math.abs(fast.player.vx - fast.stats.speed) < 1);
}

// 5. Charged releases per hero (projectiles stepped directly, enemies placed by hand).
function foe(sim, id, x, hp, extra) {
    const e = Object.assign({
        id: id, defId: 'slime', def: { id: 'slime', hp: hp, speed: 0, damage: 1, behavior: 'turret', score: 10, scale: 1, hitSound: 'impact-flesh' },
        x: x, y: FLOOR_Y, spawnX: x, spawnY: FLOOR_Y, vx: 0, vy: 0, hp: hp, maxHp: hp, facing: -1, onGround: true, animState: 'idle', animTime: 0,
        hurtTimer: 0, shootTimer: 9, phase: 1, phased: false, dead: false, deathTimer: 0
    }, extra || {});
    sim.stage.enemies.push(e);
    return e;
}
function fly(sim, n) { for (let i = 0; i < n; i++) Combat.stepProjectiles(sim, 1 / 60); }
{
    // Knight: cleave (x2) plus a piercing wave that skips the cleave victims.
    const sim = mk('knight');
    const dmg = sim.stats.damage;
    const a = foe(sim, 'a', 460, 4);
    const b = foe(sim, 'b', 560, 20);
    const c = foe(sim, 'c', 610, 20);
    sim.events = [];
    Combat.performChargedAttack(sim);
    const rel = sim.events.find((e) => e.type === 'charge_release');
    assert.equal(rel.detail.kind, 'melee');
    assert.equal(a.dead, true, 'the cleave (reach 96, x2) kills a 4 hp foe');
    const kill = sim.events.find((e) => e.type === 'enemy_kill');
    assert.equal(kill.detail.charged, true, 'enemy_kill carries charged');
    const wave = sim.projectiles.find((q) => q.shape === 'wave');
    assert.ok(wave && wave.charged && wave.hitIds.includes('a'), 'wave seeded with the cleave victims');
    assert.equal(b.hp, 20);
    fly(sim, 12);
    assert.equal(b.hp, 20 - dmg, 'wave hits b once');
    assert.equal(wave.dead, false);
    fly(sim, 12);
    assert.equal(c.hp, 20 - dmg, 'wave pierces on to c');
    assert.equal(b.hp, 20 - dmg, 'no double hit');
    // Normal kill later is not flagged charged.
    sim.events = [];
    const d = foe(sim, 'd', 440, 1);
    sim.stage.enemies = [d];
    sim.player.attackCooldown = 0;
    Combat.performPlayerAttack(sim, {});
    assert.equal(sim.events.find((e) => e.type === 'enemy_kill').detail.charged, undefined);
}
{
    // Ranger: charged arrow x2, pierce 3 (three extra hits), then it stops.
    const sim = mk('ranger');
    const dmg = sim.stats.damage;
    const foes = [0, 1, 2, 3, 4].map((i) => foe(sim, 'r' + i, 480 + i * 70, 50));
    Combat.performChargedAttack(sim);
    const arrow = sim.projectiles[0];
    assert.ok(arrow.charged && arrow.pierce === 3 && !arrow.shape && arrow.vx === 720);
    fly(sim, 30);
    assert.deepEqual(foes.map((e) => 50 - e.hp), [dmg * 2, dmg * 2, dmg * 2, dmg * 2, 0], 'arrow pierces three extra foes');
    assert.equal(arrow.dead, true);
}
{
    // Rune-weaver: big bolt, x2 on the target, x1 splash within 60 px, bolt_hit.
    const sim = mk('runeweaver');
    assert.equal(sim.stats.def.attackKind, 'bolt');
    const dmg = sim.stats.damage;
    const t = foe(sim, 't', 560, 50);
    const near = foe(sim, 'n', 580, 50);
    const far = foe(sim, 'f', 700, 50);
    sim.events = [];
    Combat.performChargedAttack(sim);
    const bolt = sim.projectiles[0];
    assert.ok(bolt.shape === 'bolt' && bolt.big && bolt.charged && bolt.radius === 12 && bolt.splash === 60 && bolt.homing === 2.5);
    fly(sim, 20);
    assert.equal(50 - t.hp, dmg * 2, 'target takes x2');
    assert.equal(50 - near.hp, dmg, 'neighbour takes the x1 splash');
    assert.equal(far.hp, 50, 'out of splash range');
    const hit = sim.events.find((e) => e.type === 'bolt_hit');
    assert.ok(hit && hit.detail.big === true);
    assert.equal(bolt.dead, true);
    assert.ok(sim.events.some((e) => e.type === 'charge_release' && e.detail.kind === 'bolt') && !sim.events.some((e) => e.type === 'attack_bolt'), 'a charged bolt casts once: charge_release only');

    // Normal bolt: 430 px/s, 1.1 s life, homes toward a foe above its line.
    const h = mk('runeweaver');
    foe(h, 'up', 560, 50, { y: FLOOR_Y - 130 });
    h.player.attackCooldown = 0;
    Combat.performPlayerAttack(h, {});
    const shot = h.projectiles[0];
    assert.ok(shot.shape === 'bolt' && shot.vx === 430 && shot.life === 1.1 && shot.radius === 8 && shot.damage === h.stats.damage);
    assert.ok(h.events.some((e) => e.type === 'attack_bolt' && e.detail.charged === false));
    fly(h, 10);
    assert.ok(shot.vy < -40, 'the bolt turns toward the foe above: vy ' + shot.vy);
    assert.ok(Math.abs(Math.hypot(shot.vx, shot.vy) - 430) < 1, 'speed kept');
    const flat = mk('runeweaver');
    flat.player.attackCooldown = 0;
    Combat.performPlayerAttack(flat, {});
    fly(flat, 10);
    assert.equal(flat.projectiles[0].vy, 0, 'no foe, no turn');
}

// 6. Blink: 112 px, stopped by rock, invulnerability, cooldown. Not gated by moves.
{
    const sim = mk('runeweaver');
    const p = sim.player;
    const log = [];
    tick(sim, { moves: false, dashPressed: true }, 1, log);
    assert.ok(Math.abs(p.x - 512) < 0.5, 'blinked 112 px: ' + p.x);
    const ev = log.find((e) => e.type === 'blink');
    assert.ok(ev && ev.detail.dir === 1 && ev.detail.x0 === 400 && Math.abs(ev.detail.x - 512) < 0.5);
    assert.ok(p.invulnTimer >= 0.29, 'invulnerable 0.3 s');
    assert.ok(p.blinkCooldown > 0.85);
    assert.equal(p.animState, 'blink');
    tick(sim, { moves: false, dashPressed: true }, 10, log);
    assert.equal(types(log).filter((t) => t === 'blink').length, 1, 'cooldown holds');
    tick(sim, { moves: false }, 50);
    tick(sim, { moves: false, dashPressed: true }, 1, log);
    assert.equal(types(log).filter((t) => t === 'blink').length, 2, 'ready again after 0.9 s');

    const wall = mk('runeweaver', [[10, 0, 11]]); // rock edge at x = 480
    wall.player.x = 400;
    const wl = [];
    tick(wall, { dashPressed: true }, 1, wl);
    assert.ok(wall.player.x > 400 + 8 && wall.player.x <= 480 - 14, 'stops before the wall: ' + wall.player.x);
    assert.ok(wall.player.x < 512);
    const stuck = mk('runeweaver', [[9, 0, 11]]);
    stuck.player.x = 9 * TILE - 14 - 3;
    const sl = [];
    tick(stuck, { dashPressed: true }, 1, sl);
    assert.ok(!types(sl).includes('blink') && stuck.player.blinkCooldown === 0, 'under 8 px: no blink, no cooldown');

    const knight = mk('knight');
    const kl = [];
    tick(knight, { dashPressed: true }, 1, kl);
    assert.ok(!types(kl).includes('blink') && knight.player.x === 400);
}

// 7. Stun: an enemy def with stun strips jump, steer and attack for its duration.
{
    const sim = mk('knight');
    const e = foe(sim, 'ram', 400, 99, { def: { id: 'ram', hp: 99, speed: 0, damage: 1, behavior: 'turret', score: 5, scale: 1, hitSound: 'impact-flesh', stun: 0.5 } });
    e.x = 400;
    const log = [];
    tick(sim, {}, 2, log);
    assert.ok(types(log).includes('player_stun'), 'contact stuns');
    const stun = log.find((q) => q.type === 'player_stun').detail;
    assert.equal(stun.t, 0.5);
    sim.stage.enemies = [];
    sim.player.attackCooldown = 0;
    sim.player.onGround = true;
    const after = [];
    tick(sim, { right: true, jumpPressed: true, attackPressed: true, attackHeld: true, dashPressed: true }, 3, after);
    assert.ok(sim.player.stunTimer > 0);
    assert.ok(!types(after).includes('attack_melee') && !types(after).includes('jump'), 'no attack or jump while stunned');
    tick(sim, {}, 30);
    assert.equal(sim.player.stunTimer, 0);
    const free = [];
    tick(sim, { attackPressed: true }, 1, free);
    assert.ok(types(free).includes('attack_melee'), 'attacks again after the stun');
}

// 8. Hero stats with tower modifiers, daily option and victory pose.
{
    const prof = Sim.createDefaultProfile();
    const base = Sim.heroStatsFor('ranger', prof, null);
    assert.equal(base.maxAirJumps, 1);
    const fx = Sim.heroStatsFor('ranger', prof, { towerFx: { hpCap: 2, damageMul: 3, noAirJumps: true } });
    assert.equal(fx.maxHp, 2);
    assert.equal(fx.damage, base.damage * 3);
    assert.equal(fx.maxAirJumps, 0);
    assert.equal(base.maxHp, Sim.heroStats('ranger', prof).maxHp, 'no towerFx leaves the stats alone');
    const d = Sim.createSimulation({ mode: 'endless', endlessFloor: 2, seed: 77, daily: 20261204 });
    assert.equal(d.daily, 20261204);
    assert.equal(Sim.createSimulation({ levelId: 1 }).daily, 0);
    const w = mk('knight');
    w.stage.portal = { x: w.player.x, y: FLOOR_Y, w: 40, h: 60 };
    w.hasKey = true;
    w.state = 'playing';
    tick(w, {}, 60);
    assert.equal(w.state, 'won', 'portal win reached');
    assert.equal(w.player.animState, 'victory');
}

['constructor', 'toString', '__proto__'].forEach((bad) => assert.equal(Sim.createSimulation({ levelId: 1, hero: bad }).heroId, 'knight', 'prototype keys are no hero ids: ' + bad));
console.log('Runenpfad moves checks passed: wall slide/jump/coyote, ledge, charge, charged hits per hero, bolt homing, blink, stun, tower stats.');
