// Behaviour checks for the Galaxa Deluxe attacker polish round.
//
// The Go marker tests in ui/galaxa_attacker_polish_test.go pin the wiring;
// this script pins the two attacker contracts that a marker cannot see:
//
//   1. Quirk "volley" answers with exactly one shot ("returns fire once").
//   2. Quirk "fakeout" runs a longer tell than an ordinary shot.
//
// Both run against the real galaxa-entities-behaviors.js module in a VM with
// a small context stub, so a later refactor cannot quietly turn them back into
// a permanent stream or a default-length tell.

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const root = new URL('../ui/', import.meta.url);
const context = vm.createContext({ window: {}, console });
vm.runInContext(await readFile(new URL('js/desktop/apps/galaxa-constants.js', root), 'utf8'), context, { filename: 'galaxa-constants.js' });
vm.runInContext(await readFile(new URL('js/desktop/apps/galaxa-entities-behaviors.js', root), 'utf8'), context, { filename: 'galaxa-entities-behaviors.js' });
const GC = context.window.GalaxaCore;

// --- Context stub ---------------------------------------------------------
// Only the surface that enemyFire() actually touches is implemented; every
// SFX name resolves to a recorder so the test can assert which cue fired.
function makeCtx() {
    const sfxCalls = [];
    const scheduled = [];
    const ctx = {
        G: {
            chal: false, st: 'PLAYING', stage: 12, ebul: [], part: [], exp: [], enemies: [],
            p: { x: 160, y: 520, alive: true, vx: 0, vy: 0 },
            freezeT: 0, timeScale: 1, fTmr: 0
        },
        settings: { diff: 'normal', particles: 'high', reducedMotion: false },
        W: 540, H: 640,
        EB_SPEED: 260,
        ATTACK_PATTERNS: GC.ATTACK_PATTERNS,
        SFX: new Proxy({}, { get: (_t, name) => (...args) => sfxCalls.push([String(name), args[0]]) }),
        random: () => 0.5,
        scheduleGame: (fn, ms) => { scheduled.push({ fn, ms }); },
        diffMod: () => 1,
        modesIsMirrorPermanent: () => false,
        state: { disposed: false },
        fxVolleyReturn: x => { sfxCalls.push(['fxVolleyReturn', x]); }
    };
    GC.createEntitiesBehaviors(ctx);
    return { ctx, sfxCalls, scheduled };
}

function bee(quirk) {
    return { type: 'bee', quirk, x: 100, y: 100, st: 'FORM', shotReady: true, shotPending: false, shotWarning: 0 };
}
const aimedShots = ctx => ctx.G.ebul.filter(b => b.kind === 'hunter').length;

// --- 1. The return volley fires exactly once ------------------------------
{
    const { ctx, sfxCalls } = makeCtx();
    const e = bee('volley');
    ctx.enemyFire(e);
    assert.equal(aimedShots(ctx), 1, 'a volley bee must answer with exactly one aimed shot');
    assert.equal(e.volleySpent, true, 'the return volley must be spent after the first shot');
    assert.ok(sfxCalls.some(c => c[0] === 'fxVolleyReturn'), 'the return volley must play its flare');

    ctx.enemyFire(e);
    assert.equal(aimedShots(ctx), 1, 'the return volley must not repeat on the next shot');
}

// --- 2. The fake-out tell runs longer than an ordinary shot --------------
{
    const { ctx } = makeCtx();
    const plain = bee('');
    plain.shotReady = false;
    ctx.enemyFire(plain);
    const fake = bee('fakeout');
    fake.shotReady = false;
    ctx.enemyFire(fake);

    assert.equal(plain.shotWarning, 500, 'an ordinary shot must warn for the base time');
    assert.ok(fake.shotWarning > plain.shotWarning, 'the fake-out tell must run longer than an ordinary shot');
    assert.equal(fake.shotWarnTotal, fake.shotWarning, 'the muzzle charge bloom needs the total warning time');
    assert.equal(plain.shotWarnTotal, plain.shotWarning, 'every attacker must publish its warning total');
}

// --- 3. The charge cue fires for a normal attacker ------------------------
{
    const { ctx, sfxCalls } = makeCtx();
    const e = bee('');
    e.shotReady = false;
    ctx.enemyFire(e);
    assert.ok(sfxCalls.some(c => c[0] === 'muzzleCharge'), 'a charging attacker must play the charge cue');
}

// --- 4. The tuning tables carry the new values ---------------------------
assert.ok(GC.MUZZLE_CHARGE && GC.MUZZLE_CHARGE.radius > 0, 'GC.MUZZLE_CHARGE must carry the bloom radius');
assert.ok(GC.FAKEOUT && GC.FAKEOUT.warningMult > 1, 'GC.FAKEOUT must lengthen the tell');
assert.ok(GC.SHY && GC.SHY.noticeMs > 0 && GC.SHY.radius > 0, 'GC.SHY must carry the notice and the radius');
assert.ok(GC.BERSERK && GC.BERSERK.hpFrac > 0 && GC.BERSERK.hpFrac < 1, 'GC.BERSERK must carry the hull trigger');
assert.ok(GC.ENEMY_CHARGE_TINT && GC.ENEMY_CHARGE_TINT.default, 'GC.ENEMY_CHARGE_TINT must have a default tint');
for (const level of ['low', 'medium', 'high']) {
    assert.ok(GC.FX_CAPS[level].charge > 0, 'FX_CAPS.' + level + ' must cap the muzzle charge bloom');
}

console.log('galaxa attacker polish checks passed');
