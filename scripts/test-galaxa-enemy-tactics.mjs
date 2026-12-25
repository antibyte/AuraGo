// Behavioral tests for Galaxa Deluxe enemy tactics, squadron synergies,
// special projectiles, dive paths, quirks, and bounded FX pools.

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const root = new URL('../ui/', import.meta.url);
const context = vm.createContext({ window: {}, console, Math, Set, Map, Infinity, Number });
for (const file of [
    'js/desktop/apps/galaxa-constants.js',
    'js/desktop/apps/galaxa-campaign.js',
    'js/desktop/apps/galaxa-enemy-tactics.js',
    'js/desktop/apps/galaxa-entities-behaviors.js',
    'js/desktop/apps/galaxa-entities-rewards.js'
]) {
    vm.runInContext(await readFile(new URL(file, root), 'utf8'), context, { filename: file });
}
const GC = context.window.GalaxaCore;

function makeCtx(overrides = {}) {
    const events = [];
    const scheduled = [];
    const part = [];
    const ctx = Object.assign(Object.create(GC), {
        G: {
            chal: false, st: 'PLAYING', stage: 10, simTime: 0, runGeneration: 1,
            enemies: [], bul: [], ebul: [], exp: [], part, scorePopups: [], combatText: [],
            p: { x: 270, y: 600, alive: true, vx: 0, vy: 0, inv: 0 },
            freezeT: 0, timeScale: 1, fTmr: 0, dTmr: 1e9,
            score: 0, credits: 0, killCount: 0, stageKills: 0, weaponXP: 0, weaponLv: 1,
            combo: 0, comboMult: 1, animTime: 0, bossKillTotal: 0
        },
        settings: { mode: 'classic', diff: 'normal', particles: 'high', reducedMotion: false },
        state: { disposed: false },
        W: 540, H: 720, FTOP: 60, EB_SPEED: 260, DIVE_SPD: 180, PB_SPEED: 500,
        ATTACK_PATTERNS: GC.ATTACK_PATTERNS,
        PTS: GC.PTS,
        SFX: new Proxy({}, { get: (_t, name) => (...args) => events.push(['sfx:' + String(name), args[0]]) }),
        random: () => 0.1,
        scheduleGame: (fn, ms) => scheduled.push({ fn, ms }),
        diffMod: () => 1,
        modesIsMirrorPermanent: () => false,
        getParticle: p => p,
        enemySpriteFor: () => ({ sp: { key: 'bee.idle', time: 0 } }),
        drawAnimation: () => {},
        addScore: (pts, x, y, col) => { ctx.G.score += pts; events.push(['score', pts, x, y, col]); },
        registerKill: (x, y) => { events.push(['registerKill', x, y]); if (ctx.onEnemyKilled) ctx.onEnemyKilled(x, y); },
        boom: () => {},
        dropPU: () => {},
        grantWeaponLevel: () => {},
        checkWeaponEvo: () => {},
        unlockAchievement: () => {},
        maybeSmolder: () => false,
        hit: () => false,
        getShipHitbox: () => ({ x: 265, y: 595, w: 10, h: 10 }),
        hitAsteroidEnemyShot: () => false,
        ...overrides
    });
    GC.createCampaign(ctx);
    ctx.scheduleGame = (fn, ms) => scheduled.push({ fn, ms });
    ctx.random = overrides.random || (() => 0.1);
    GC.createEnemyTactics(ctx);
    GC.createEntitiesBehaviors(ctx);
    GC.createEnemyRewards(ctx);

    // Wrap tactic FX callbacks to record invocations while keeping real pool updates.
    for (const fnName of [
        'fxEscortLaunch', 'fxLeaderBreak', 'fxAegisLink', 'fxAegisBreak',
        'fxMirageClone', 'fxMartyrWarn', 'fxMartyrBurst', 'fxTurnWhip', 'fxOrbSplit', 'fxSpeciesHit'
    ]) {
        const orig = ctx[fnName];
        ctx[fnName] = (...args) => { events.push([fnName, ...args]); return orig(...args); };
    }
    return { ctx, events, scheduled };
}

function makeEnemy(type, x, y, extra = {}) {
    return Object.assign({
        type, x, y, fx: x, fy: y, r: 0, col: 0, hp: 2, maxHp: 2,
        st: 'FORM', eTmr: 0, dTmr: 5000, sTmr: 99999,
        hitF: 0, shootPh: 0, animTime: 0, spawnAnim: 400, spawnDur: 400,
        rowPhase: 0, bobAmp: 0, quirk: null, bossPhase: 0, bossPhaseTransition: 0
    }, extra);
}

// 1. boomerang_shot curves inward after curveAfterMs and mirrors curveDir.
{
    const { ctx } = makeCtx();
    const pair = GC.ATTACK_PATTERNS.boomerang_shot({ x: 270, y: 120 }, 0.48, 260);
    assert.equal(pair.length, 2);
    const left = pair[0], right = pair[1];
    assert.ok(left.vx < 0 && left.curveDir > 0, 'left crescent launches left and curves right');
    assert.ok(right.vx > 0 && right.curveDir < 0, 'right crescent launches right and curves left');
    const vx0 = left.vx;
    left.t = 100;
    ctx.stepSpecialEnemyBullet(left, 1 / 60, 16.6, 260);
    assert.equal(left.vx, vx0, 'must not curve before curveAfterMs');
    left.t = 350;
    ctx.stepSpecialEnemyBullet(left, 1 / 60, 16.6, 260);
    assert.ok(left.vx > vx0, 'left crescent must curve inward after curveAfterMs');

    // Mirror mode flips curveDir on enemyFire output.
    const { ctx: mCtx } = makeCtx({ random: () => 0.1 });
    mCtx.modesIsMirrorPermanent = () => true;
    const sp = makeEnemy('spinner', 200, 120, { shotReady: true });
    mCtx.enemyFire(sp);
    const mirrored = mCtx.G.ebul.filter(b => b.kind === 'boomerang');
    assert.equal(mirrored.length, 2, 'spinner should fire boomerang_shot under variant roll');
    assert.ok(mirrored[0].curveDir < 0 && mirrored[1].curveDir > 0, 'mirrorBullet must flip curveDir');
}

// 2. burst_orb splits into 4 diagonal plasma bolts at splitMs, blocked by asteroid without split.
{
    const { ctx, events } = makeCtx();
    const [orb] = GC.ATTACK_PATTERNS.burst_orb({ x: 250, y: 150 }, 0.36, 260);
    orb.t = 200;
    assert.equal(ctx.stepSpecialEnemyBullet(orb, 1 / 60, 16.6, 260), 'handled');
    assert.equal(ctx.G.ebul.length, 0);
    orb.t = 760;
    assert.equal(ctx.stepSpecialEnemyBullet(orb, 1 / 60, 16.6, 260), 'remove');
    assert.equal(ctx.G.ebul.length, 4, 'burst_orb must split into 4 diagonal bolts');
    assert.ok(ctx.G.ebul.every(b => b.kind === 'plasma' && b.vx !== 0 && b.vy !== 0));
    assert.ok(events.some(ev => ev[0] === 'fxOrbSplit'), 'burst_orb split must trigger fxOrbSplit');

    // Asteroid hit prevents split.
    const { ctx: aCtx, events: aEvents } = makeCtx();
    aCtx.hitAsteroidEnemyShot = () => true;
    const [blockedOrb] = GC.ATTACK_PATTERNS.burst_orb({ x: 250, y: 150 }, 0.36, 260);
    blockedOrb.t = 760;
    assert.equal(aCtx.stepSpecialEnemyBullet(blockedOrb, 1 / 60, 16.6, 260), 'remove');
    assert.equal(aCtx.G.ebul.length, 0, 'asteroid-blocked orb must not split');
    assert.ok(!aEvents.some(ev => ev[0] === 'fxOrbSplit'), 'asteroid-blocked orb must not fire fxOrbSplit');
}

// 3. boomerang dive path plunges, triggers fxTurnWhip, climbs upward, and enters RETURN.
{
    const { ctx, events } = makeCtx();
    const e = makeEnemy('bee', 180, 100, { st: 'DIVING', dTmr: 6000, dPath: { ph: 0, kind: 'boomerang', amp: 30, vx: 0 } });
    ctx.G.enemies = [e];
    let sawUTurn = false, sawReturn = false, minYAfterTurn = Infinity;
    for (let i = 0; i < 260; i++) {
        ctx.updateE(1 / 60);
        if (e.dPath && e.dPath.uTurn) {
            sawUTurn = true;
            minYAfterTurn = Math.min(minYAfterTurn, e.y);
        }
        if (e.st === 'RETURN') { sawReturn = true; break; }
    }
    assert.ok(sawUTurn, 'boomerang dive must execute U-turn');
    assert.ok(events.some(ev => ev[0] === 'fxTurnWhip'), 'boomerang U-turn must trigger fxTurnWhip');
    assert.ok(minYAfterTurn < ctx.H * 0.5, 'boomerang must climb upward after U-turn');
    assert.ok(sawReturn, 'boomerang must return to formation after climbing');
}

// 4. flank_cut dive path hugs margin, cuts horizontally across lane, and triggers fxTurnWhip.
{
    const { ctx, events } = makeCtx();
    const e = makeEnemy('butterfly', 180, 120, { st: 'DIVING', dTmr: 6000, dPath: { ph: 0, kind: 'flank_cut', amp: 30, vx: 0 } });
    ctx.G.enemies = [e];
    let sawCut = false, maxX = e.x;
    for (let i = 0; i < 260; i++) {
        ctx.updateE(1 / 60);
        if (e.dPath && e.dPath.cutting) sawCut = true;
        maxX = Math.max(maxX, e.x);
    }
    assert.ok(sawCut || maxX > 420, 'flank_cut must cut across the field horizontally');
    assert.ok(events.some(ev => ev[0] === 'fxTurnWhip'), 'flank_cut must trigger fxTurnWhip');
    assert.ok(maxX > 420, 'left-side flank_cut must slash toward right side');
}

// 5. ESCORT_DIVE recruits up to 2 non-shy FORM wingmates, tracks leader V-offset, and killing leader breaks escort.
{
    const { ctx, events } = makeCtx({ random: () => 0.05 });
    const leader = makeEnemy('hunter', 260, 100, { diveReady: true, hp: 3, maxHp: 3 });
    const w1 = makeEnemy('bee', 220, 110);
    const w2 = makeEnemy('bee', 300, 110);
    const w3 = makeEnemy('bee', 330, 110);
    const shy = makeEnemy('bee', 250, 108, { quirk: 'shy' });
    ctx.G.enemies = [leader, w1, w2, w3, shy];
    ctx.startDive(leader);
    assert.equal(leader.st, 'DIVING');
    const escorts = ctx.G.enemies.filter(o => o.escortOf === leader);
    assert.equal(escorts.length, 2, 'leader must recruit exactly 2 nearest non-shy escorts');
    assert.ok(!escorts.includes(shy), 'shy ally must never be recruited as escort');
    assert.ok(events.some(ev => ev[0] === 'fxEscortLaunch'), 'escort launch must emit fxEscortLaunch');

    // Verify V-offset tracking.
    leader.x = 290; leader.y = 220;
    for (let i = 0; i < 40; i++) ctx.updateE(1 / 60);
    const leftEsc = escorts.find(o => o.escortSlot === -1);
    const rightEsc = escorts.find(o => o.escortSlot === 1);
    assert.ok(Math.abs(leftEsc.x - (leader.x - GC.ESCORT_DIVE.offsetX)) < 6, 'left escort tracks -offsetX');
    assert.ok(Math.abs(rightEsc.x - (leader.x + GC.ESCORT_DIVE.offsetX)) < 6, 'right escort tracks +offsetX');

    // Kill leader: must scatter escorts, call fxLeaderBreak, and award leaderBreakBonus.
    const scoreBefore = ctx.G.score;
    leader.hp = 0;
    ctx.finishEnemyKill(leader, { noSmolder: true });
    assert.ok(escorts.every(o => o.escortOf === null && o.dPath.kind === 'swoop'), 'escorts must scatter when leader dies');
    assert.ok(events.some(ev => ev[0] === 'fxLeaderBreak'), 'killing leader must call fxLeaderBreak');
    assert.ok(ctx.G.score >= scoreBefore + GC.ESCORT_DIVE.leaderBreakBonus, 'leader break bonus must be awarded');
    assert.ok(ctx.G.combatText.some(t => t.text === 'LEADER BREAK!'), 'leader break popup must appear');
}

// 6. AEGIS_LINK links a FORM ally, halves ward damage, severs on hit, and severs when guardian dies.
{
    const { ctx, events } = makeCtx({ random: () => 0.2 });
    const guard = makeEnemy('shield_bee', 200, 120, { hp: 3, maxHp: 3, guardCd: 1, guardT: 0 });
    const ward = makeEnemy('hunter', 240, 120, { hp: 4, maxHp: 4 });
    ctx.G.enemies = [guard, ward];
    ctx.updateE(1 / 60);
    assert.equal(guard.aegisWard, ward, 'guarding shield_bee must link nearby ally');
    assert.equal(ward.aegisBy, guard, 'ward must reference guarding shield_bee');
    assert.ok(events.some(ev => ev[0] === 'fxAegisLink'), 'aegis link must fire fxAegisLink');

    const dmg = ctx.damageEnemy(ward, 2);
    assert.equal(dmg, 1, 'aegis link must halve ward damage');
    assert.equal(ward.hp, 3);
    assert.equal(guard.guardT, 0, 'absorbing hit breaks guardian stance');
    assert.equal(guard.aegisWard, null, 'absorbing hit clears guardian ward link');
    assert.equal(ward.aegisBy, null, 'absorbing hit clears ward back-reference');
    assert.ok(events.some(ev => ev[0] === 'fxAegisBreak'), 'absorbing hit must trigger fxAegisBreak');

    // Link again and kill guardian: link must sever cleanly.
    guard.guardT = 1000; guard.aegisWard = ward; ward.aegisBy = guard;
    events.length = 0;
    guard.hp = 0;
    ctx.finishEnemyKill(guard, { noSmolder: true });
    assert.equal(ward.aegisBy, null, 'guardian death must sever ward link');
    assert.ok(events.some(ev => ev[0] === 'fxAegisBreak'), 'guardian death must trigger fxAegisBreak');
}

// 7. flicker quirk shifts laterally once mid-dive, clears trail, calls fxMirageClone, stays in bounds.
{
    const { ctx, events } = makeCtx({ random: () => 0.1 });
    const e = makeEnemy('stalker', 50, 260, {
        st: 'DIVING', quirk: 'flicker', mirageUsed: false, dTmr: 4000,
        dPath: { ph: 0, kind: 'sine', amp: 0, vx: 0 },
        trail: [{ x: 50, y: 250, rot: 0 }]
    });
    ctx.G.enemies = [e];
    ctx.updateE(1 / 60);
    assert.equal(e.mirageUsed, true, 'flicker must fire mid-dive');
    assert.ok(e.x >= 36 && e.x <= ctx.W - 36, 'flicker target must stay in screen bounds');
    assert.equal(e.trail, null, 'flicker must clear motion trail on blink');
    assert.ok(events.some(ev => ev[0] === 'fxMirageClone'), 'flicker must call fxMirageClone');
    const countAfterFirst = events.filter(ev => ev[0] === 'fxMirageClone').length;
    ctx.updateE(1 / 60);
    assert.equal(events.filter(ev => ev[0] === 'fxMirageClone').length, countAfterFirst, 'flicker must only trigger once per dive');
}

// 8. martyr quirk triggers fxMartyrWarn + scheduled 4-bolt burst on normal kill; silent on easy/chal/freeze.
{
    const { ctx, events, scheduled } = makeCtx();
    const e = makeEnemy('bomber', 220, 180, { hp: 0, quirk: 'martyr' });
    ctx.G.enemies = [e];
    assert.equal(ctx.finishEnemyKill(e, { noSmolder: true }), true);
    assert.ok(events.some(ev => ev[0] === 'fxMartyrWarn'), 'martyr kill must trigger warning');
    assert.equal(scheduled.length, 1, 'martyr kill must schedule delayed burst');
    scheduled[0].fn();
    assert.equal(ctx.G.ebul.length, 4, 'martyr burst must fire 4 diagonal bolts');
    assert.ok(events.some(ev => ev[0] === 'fxMartyrBurst'), 'martyr burst must trigger fxMartyrBurst');

    for (const [label, mut] of [
        ['easy', c => { c.settings.diff = 'easy'; }],
        ['chal', c => { c.G.chal = true; }],
        ['freeze', c => { c.G.freezeT = 500; }]
    ]) {
        const sub = makeCtx();
        mut(sub.ctx);
        const me = makeEnemy('bomber', 220, 180, { hp: 0, quirk: 'martyr' });
        sub.ctx.G.enemies = [me];
        sub.ctx.finishEnemyKill(me, { noSmolder: true });
        assert.ok(!sub.events.some(ev => ev[0] === 'fxMartyrWarn'), 'martyr must stay silent on ' + label);
        assert.equal(sub.scheduled.length, 0, 'martyr must not schedule on ' + label);
    }
}

// 9. updateEnemyTactics / drawEnemyTacticsWorld clear pools outside combat and honor reducedMotion + FX_CAPS.
{
    const { ctx } = makeCtx();
    ctx.settings.particles = 'low';
    for (let i = 0; i < 15; i++) {
        ctx.fxMartyrWarn(100 + i, 100, 500);
        ctx.fxMirageClone(makeEnemy('bee', 100, 100), 100 + i, 100);
        ctx.fxTurnWhip(100 + i, 100, 1, 0, '#ffaa44');
    }
    const calls = { fillRect: 0, stroke: 0 };
    const fakeC = new Proxy({}, {
        get: (_t, k) => {
            if (k === 'fillRect') return () => { calls.fillRect++; };
            if (k === 'stroke') return () => { calls.stroke++; };
            if (k === 'save' || k === 'restore' || k === 'beginPath' || k === 'closePath'
                || k === 'moveTo' || k === 'lineTo' || k === 'arc' || k === 'setLineDash'
                || k === 'translate' || k === 'rotate') return () => {};
            return undefined;
        }
    });
    // Low particles must emit zero sparks into G.part.
    assert.equal(ctx.G.part.length, 0, 'low particles must skip tactic sparks');
    ctx.drawEnemyTacticsWorld(fakeC);
    assert.ok(calls.stroke > 0, 'tactics draw must render active marks/beacons');

    // Reduced motion draws static rings without emitting particles.
    ctx.settings.reducedMotion = true;
    ctx.settings.particles = 'high';
    ctx.G.part.length = 0;
    ctx.fxLeaderBreak(200, 200, []);
    ctx.fxOrbSplit(200, 200);
    assert.equal(ctx.G.part.length, 0, 'reducedMotion must skip tactic sparks');
    ctx.drawEnemyTacticsWorld(fakeC);

    // Leaving combat clears all pools so nothing freezes over menus.
    ctx.G.st = 'SHOP';
    ctx.updateEnemyTactics(1 / 60);
    ctx.G.st = 'PLAYING';
    calls.stroke = 0; calls.fillRect = 0;
    ctx.drawEnemyTacticsWorld(fakeC);
    assert.equal(calls.stroke, 0, 'leaving combat must clear all tactic marks/mirages/martyrs');
    assert.equal(calls.fillRect, 0, 'leaving combat must clear all mirage bars');
}

console.log('galaxa enemy tactics checks passed');
