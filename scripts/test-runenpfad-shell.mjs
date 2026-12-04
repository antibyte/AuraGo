import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

// Fake browser bits: a pad list the tests rewrite and a document with an active element.
const pads = [];
const sandbox = { console, Math, Number, String, Boolean, Array, Object, Map, Set, JSON, Date, Uint8Array, Promise };
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
sandbox.navigator = { getGamepads: function () { return pads; } };
sandbox.document = { activeElement: null };
vm.createContext(sandbox);

// Profile needs the level tables; same order as module-loader.js up to levels.
const MODULES = ['biomes', 'fx', 'physics', 'behaviors', 'bosses', 'variety', 'profile', 'runes', 'zones', 'zones-extra', 'gauntlets', 'swing', 'puzzles', 'dragons',
    'npcs', 'npc-story', 'npc-story-late', 'dialogue', 'trade', 'duel-patterns', 'duel', 'place-rooms', 'interior-mobs', 'interior', 'places', 'folk', 'folk-story', 'village-rooms', 'village',
    'cutscenes', 'levels', 'input', 'gamepad', 'hud'];
for (const m of MODULES) {
    const abs = path.join(rootDir, `ui/js/desktop/apps/runenpfad/${m}.js`);
    if (fs.existsSync(abs)) vm.runInContext(fs.readFileSync(abs, 'utf8'), sandbox, { filename: abs });
}
const Profile = sandbox.RunenpfadProfile;
const Gamepad = sandbox.RunenpfadGamepad;
const Hud = sandbox.RunenpfadHud;
assert.ok(Profile && Gamepad, 'modules loaded');
assert.ok(Hud && typeof Hud.cardKeys === 'function', 'hud.js exports the round card keys');

let passed = 0;
function check(name, fn) {
    try {
        fn();
        passed++;
        console.log(`PASS ${name}`);
    } catch (err) {
        console.error(`FAIL ${name}`);
        console.error(err && err.stack ? err.stack : err);
        process.exitCode = 1;
    }
}

function makePad(extra) {
    const buttons = [];
    for (let i = 0; i < 17; i++) buttons.push({ pressed: false, value: 0 });
    return Object.assign({ connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: buttons }, extra || {});
}
function setButton(pad, i, on) { pad.buttons[i].pressed = on; pad.buttons[i].value = on ? 1 : 0; }

function rig(opts) {
    const log = [];
    const gp = Gamepad.create(Object.assign({
        root: {}, press: function (c) { log.push('+' + c); }, release: function (c) { log.push('-' + c); },
        activeDialog: function () { return null; }, cardOpen: function () { return false; }, reduced: function () { return false; }
    }, opts || {}));
    return { gp: gp, log: log };
}

check('no pad: poll makes no calls and the pad stays unseen', () => {
    pads.length = 0;
    pads.push(null);
    const { gp, log } = rig();
    gp.poll(); gp.poll();
    assert.deepEqual(log, []);
    assert.equal(gp.seen(), false);
});

check('a non-standard pad is ignored', () => {
    pads.length = 0;
    const pad = makePad({ mapping: '' });
    setButton(pad, 0, true);
    pads.push(pad);
    const { gp, log } = rig();
    gp.poll();
    assert.deepEqual(log, []);
});

check('button A: exactly one press and one release', () => {
    pads.length = 0;
    const pad = makePad();
    pads.push(pad);
    const { gp, log } = rig();
    gp.poll();
    assert.deepEqual(log, []);
    assert.equal(gp.seen(), true);
    setButton(pad, 0, true);
    gp.poll(); gp.poll(); gp.poll();
    assert.deepEqual(log, ['+Space']);
    setButton(pad, 0, false);
    gp.poll(); gp.poll();
    assert.deepEqual(log, ['+Space', '-Space']);
});

check('button map: X J, B K, Y Q, LB and RB E, Start P', () => {
    pads.length = 0;
    const pad = makePad();
    pads.push(pad);
    const { gp, log } = rig();
    [[2, 'KeyJ'], [1, 'KeyK'], [3, 'KeyQ'], [4, 'KeyE'], [5, 'KeyE'], [9, 'KeyP']].forEach(([i, code]) => {
        log.length = 0;
        setButton(pad, i, true); gp.poll();
        setButton(pad, i, false); gp.poll();
        assert.deepEqual(log, ['+' + code, '-' + code], `button ${i}`);
    });
});

check('stick left: one press, one release; inside the dead zone nothing', () => {
    pads.length = 0;
    const pad = makePad();
    pads.push(pad);
    const { gp, log } = rig();
    pad.axes = [-0.3, 0, 0, 0]; gp.poll();
    assert.deepEqual(log, []);
    pad.axes = [-0.8, 0, 0, 0]; gp.poll(); gp.poll();
    assert.deepEqual(log, ['+ArrowLeft']);
    pad.axes = [0, 0, 0, 0]; gp.poll();
    assert.deepEqual(log, ['+ArrowLeft', '-ArrowLeft']);
});

check('weak diagonal push does not produce Up; a clear push does', () => {
    pads.length = 0;
    const pad = makePad();
    pads.push(pad);
    const { gp, log } = rig();
    pad.axes = [0.7, -0.6, 0, 0]; gp.poll(); // y below 0.7
    pad.axes = [0.85, -0.75, 0, 0]; gp.poll(); // y beats 0.7 but x dominates
    assert.ok(!log.includes('+ArrowUp'), log.join(','));
    assert.ok(log.includes('+ArrowRight'));
    pad.axes = [0, 0, 0, 0]; gp.poll();
    log.length = 0;
    pad.axes = [0.1, -0.9, 0, 0]; gp.poll();
    assert.deepEqual(log, ['+ArrowUp']);
    pad.axes = [0.1, 0.9, 0, 0]; gp.poll();
    assert.deepEqual(log, ['+ArrowUp', '-ArrowUp', '+ArrowDown']);
});

check('D-pad up is Up', () => {
    pads.length = 0;
    const pad = makePad();
    pads.push(pad);
    const { gp, log } = rig();
    setButton(pad, 12, true); gp.poll();
    assert.deepEqual(log, ['+ArrowUp']);
});

check('unplugging releases held keys', () => {
    pads.length = 0;
    const pad = makePad();
    pads.push(pad);
    const { gp, log } = rig();
    setButton(pad, 0, true); gp.poll();
    pads[0] = null; gp.poll();
    assert.deepEqual(log, ['+Space', '-Space']);
});

check('open dialog: D-pad walks focus, A clicks, B is Escape, no game keys', () => {
    pads.length = 0;
    const pad = makePad();
    pads.push(pad);
    const clicks = [];
    const mk = (name, extra) => {
        const n = Object.assign({ name: name, hidden: false, closest: () => null, focus() { sandbox.document.activeElement = n; }, click() { clicks.push(name); } }, extra || {});
        return n;
    };
    const nodes = [mk('resume'), mk('restart'), mk('hidden', { hidden: true }), mk('sound')];
    const dialog = { querySelectorAll: () => nodes };
    sandbox.document.activeElement = null;
    const { gp, log } = rig({ activeDialog: () => dialog });
    setButton(pad, 15, true); gp.poll(); // right -> first
    assert.equal(sandbox.document.activeElement.name, 'resume');
    setButton(pad, 15, false); gp.poll();
    setButton(pad, 13, true); gp.poll(); // down -> restart
    assert.equal(sandbox.document.activeElement.name, 'restart');
    setButton(pad, 13, false); gp.poll();
    setButton(pad, 13, true); gp.poll(); // down -> sound (hidden skipped)
    assert.equal(sandbox.document.activeElement.name, 'sound');
    setButton(pad, 13, false); gp.poll();
    setButton(pad, 12, true); gp.poll(); // up -> restart
    assert.equal(sandbox.document.activeElement.name, 'restart');
    setButton(pad, 12, false); gp.poll();
    setButton(pad, 0, true); gp.poll(); gp.poll();
    assert.deepEqual(clicks, ['restart']);
    setButton(pad, 0, false); gp.poll();
    setButton(pad, 1, true); gp.poll();
    setButton(pad, 1, false); gp.poll();
    assert.deepEqual(log, ['+Escape', '-Escape']);
});

check('a range input moves by its step with the D-pad and fires input and change', () => {
    pads.length = 0;
    const pad = makePad();
    pads.push(pad);
    const seen = [];
    sandbox.Event = function (type) { this.type = type; };
    const slider = { type: 'range', min: '0', max: '100', step: '5', value: '50', hidden: false, closest: () => null, focus() { sandbox.document.activeElement = slider; }, click() {}, dispatchEvent(ev) { seen.push(ev.type); } };
    const dialog = { querySelectorAll: () => [slider] };
    slider.focus();
    const { gp } = rig({ activeDialog: () => dialog });
    setButton(pad, 15, true); gp.poll();
    assert.equal(slider.value, '55');
    setButton(pad, 15, false); gp.poll();
    setButton(pad, 14, true); gp.poll();
    assert.equal(slider.value, '50');
    assert.deepEqual(seen, ['input', 'change', 'input', 'change']);
});

check('a key held while a dialog closes does not jump', () => {
    pads.length = 0;
    const pad = makePad();
    pads.push(pad);
    let dialog = {};
    dialog.querySelectorAll = () => [];
    let open = true;
    const { gp, log } = rig({ activeDialog: () => (open ? dialog : null) });
    setButton(pad, 0, true); gp.poll();
    open = false; gp.poll(); gp.poll();
    assert.deepEqual(log, []);
    setButton(pad, 0, false); gp.poll();
    setButton(pad, 0, true); gp.poll();
    assert.deepEqual(log, ['+Space']);
});

check('round card: B sends Escape', () => {
    pads.length = 0;
    const pad = makePad();
    pads.push(pad);
    const { gp, log } = rig({ cardOpen: () => true });
    setButton(pad, 1, true); gp.poll();
    assert.ok(log.includes('+Escape') && log.includes('-Escape'), log.join(','));
});

check('rumble: hurt and slam play dual-rumble, reduced motion and no actuator stay silent', () => {
    pads.length = 0;
    const effects = [];
    const pad = makePad({ vibrationActuator: { playEffect: (kind, p) => { effects.push([kind, p]); return Promise.reject(new Error('no')); } } });
    pads.push(pad);
    let calm = false;
    const { gp } = rig({ reduced: () => calm });
    gp.poll();
    gp.onEvents([{ type: 'jump' }]);
    assert.equal(effects.length, 0);
    gp.onEvents([{ type: 'player_hurt' }]);
    assert.equal(effects.length, 1);
    assert.equal(effects[0][0], 'dual-rumble');
    assert.equal(effects[0][1].duration, 140);
    assert.equal(effects[0][1].strongMagnitude, 0.6);
    gp.onEvents([{ type: 'slam_land' }]);
    assert.equal(effects[1][1].duration, 180);
    calm = true;
    gp.onEvents([{ type: 'boss_slam' }]);
    assert.equal(effects.length, 2);
    pads[0] = makePad();
    calm = false;
    gp.poll();
    gp.onEvents([{ type: 'player_hurt' }]); // no actuator: no throw
});

check('profile: defaults, clamping and rounding of both volumes', () => {
    const def = Profile.createDefaultProfile();
    assert.equal(def.sfxVol, 1);
    assert.equal(def.musicVol, 1);
    const base = Profile.exportProfile(def);
    const imp = (extra) => Profile.importProfile(Object.assign({}, base, extra));
    assert.equal(imp({}).sfxVol, 1);
    assert.equal(imp({ sfxVol: 0.5, musicVol: 0 }).sfxVol, 0.5);
    assert.equal(imp({ sfxVol: 0.5, musicVol: 0 }).musicVol, 0);
    assert.equal(imp({ sfxVol: 7 }).sfxVol, 1);
    assert.equal(imp({ sfxVol: -3 }).sfxVol, 0);
    assert.equal(imp({ sfxVol: 0.52 }).sfxVol, 0.5);
    assert.equal(imp({ sfxVol: 0.58 }).sfxVol, 0.6);
    ['x', null, NaN, Infinity, {}, [], '0.2', true].forEach((bad) => {
        assert.equal(imp({ sfxVol: bad }).sfxVol, 1, String(bad));
        assert.equal(imp({ musicVol: bad }).musicVol, 1, String(bad));
    });
});

check('profile: volumes survive export and the save key stays', () => {
    const p = Profile.createDefaultProfile();
    p.sfxVol = 0.35;
    p.musicVol = 0.8;
    const out = Profile.exportProfile(p);
    assert.equal(out.sfxVol, 0.35);
    assert.equal(out.musicVol, 0.8);
    assert.equal(out.v, 1);
    assert.equal(Profile.STORAGE_KEY, 'aurago.runenpfad.v1');
});

// ---- round card keys (hud.js owns the mapping, the shell keeps the card state) ----
check('round card keys map onto the card buttons', () => {
    const clicks = [];
    const btn = (name) => ({ click() { clicks.push(name); } });
    const ctx = (over) => Object.assign({
        kind: 'won',
        dialogOpen: () => false,
        now: () => 1000,
        shownAt: 0,
        primary: () => btn('primary'),
        winReplay: btn('winReplay'),
        loseRetry: btn('loseRetry'),
        winShop: btn('winShop'),
        loseShop: btn('loseShop'),
        levels: btn('levels')
    }, over || {});
    const ev = (code, over) => Object.assign({ code: code, repeat: false, preventDefault() { this.prevented = true; } }, over || {});
    assert.ok(Hud && typeof Hud.cardKeys === 'function', 'hud.js exports cardKeys');
    assert.equal(Hud.cardKeys(ev('Enter'), ctx()), true, 'the primary key is consumed');
    assert.deepEqual(clicks, ['primary']);
    clicks.length = 0;
    Hud.cardKeys(ev('KeyR'), ctx());
    Hud.cardKeys(ev('KeyB'), ctx());
    Hud.cardKeys(ev('Escape'), ctx());
    assert.deepEqual(clicks, ['winReplay', 'winShop', 'levels'], 'the won card maps R, B and Escape');
    clicks.length = 0;
    Hud.cardKeys(ev('KeyR'), ctx({ kind: 'lost' }));
    Hud.cardKeys(ev('KeyB'), ctx({ kind: 'lost' }));
    assert.deepEqual(clicks, ['loseRetry', 'loseShop'], 'the lost card maps R and B');
    clicks.length = 0;
    assert.equal(Hud.cardKeys(ev('Enter'), ctx({ kind: null })), false, 'no card, no key');
    assert.equal(Hud.cardKeys(ev('Enter'), ctx({ dialogOpen: () => true })), false, 'an open dialog wins');
    assert.equal(Hud.cardKeys(ev('KeyQ'), ctx()), false, 'an unrelated key is not consumed');
    clicks.length = 0;
    assert.equal(Hud.cardKeys(ev('Enter'), ctx({ shownAt: 900 })), true, 'the guard window still swallows the key');
    assert.equal(Hud.cardKeys(ev('Enter', { repeat: true }), ctx()), true, 'auto-repeat is swallowed');
    assert.equal(Hud.cardKeys(ev('KeyP'), ctx()), true, 'P is swallowed');
    assert.deepEqual(clicks, [], 'nothing is clicked inside the guard window');
});

check('input.js: held attack, jump edges, dialog gate', () => {
    const Input = sandbox.RunenpfadInput;
    assert.ok(Input, 'input.js exports RunenpfadInput');
    let dialog = false;
    const inp = Input.create({ dialogOpen: () => dialog });
    const down = (code, extra) => inp.keyDown(Object.assign({ code: code, repeat: false }, extra));
    down('KeyJ');
    let r = inp.read(false, null);
    assert.equal(r.attackHeld, true, 'KeyJ held gives attackHeld');
    assert.equal(r.attackPressed, true, 'the press edge is set too');
    assert.equal(r.moves, true, 'moves flag is on');
    inp.clearEdges();
    inp.keyUp({ code: 'KeyJ' });
    assert.equal(inp.read(false, null).attackHeld, false, 'release clears attackHeld');
    down('Space');
    r = inp.read(true, null);
    assert.equal(r.jumpPressed, true, 'Space sets jumpPressed');
    assert.equal(r.jumpKey, true, 'Space sets jumpKey');
    assert.equal(inp.read(false, null).jumpPressed, false, 'read(true) clears the edges');
    dialog = true;
    down('Enter');
    assert.equal(inp.read(false, null).attackPressed, false, 'attack edge is ignored while a dialog is open');
    inp.reset();
    assert.equal(inp.read(false, null).attackHeld, false, 'reset releases everything');
});

check('hero cycle follows the HERO_DEFS order and wraps', () => {
    const defs = sandbox.RunenpfadLevels.HERO_DEFS;
    const keys = Object.keys(defs);
    assert.deepEqual(keys.slice(0, 3), ['knight', 'ranger', 'runeweaver'], 'knight, ranger, runeweaver in this order');
    assert.equal(typeof Hud.nextHero, 'function');
    let id = 'knight';
    const walked = [];
    for (let k = 0; k < keys.length; k++) { id = Hud.nextHero(defs, id); walked.push(id); }
    assert.deepEqual(walked, keys.slice(1).concat(keys[0]), 'one lap visits every hero and ends on the first');
    assert.equal(Hud.nextHero(defs, 'nobody'), keys[0], 'an unknown id starts the cycle at the first hero');
});

check('restart asks twice only when the run has something to lose', () => {
    const run = (o) => Object.assign({ state: 'playing', stageScore: 0, elapsed: 0, gemCount: 0, hasKey: false, interior: null, stage: {} }, o);
    assert.equal(Hud.restartAtRisk(run({})), false, 'a fresh stage restarts at once');
    assert.equal(Hud.restartAtRisk(run({ stageScore: 10 })), true);
    assert.equal(Hud.restartAtRisk(run({ elapsed: 21 })), true);
    assert.equal(Hud.restartAtRisk(run({ gemCount: 1 })), true);
    assert.equal(Hud.restartAtRisk(run({ hasKey: true })), true);
    assert.equal(Hud.restartAtRisk(run({ state: 'lost', stageScore: 50 })), false, 'a finished stage has nothing to lose');
    assert.equal(Hud.restartAtRisk(run({ stageScore: 50, stage: { hub: true } })), false, 'the village is never at risk');
    const o = Hud.runOptions({ mode: 'endless', levelId: 3, endlessFloor: 3, seed: 20260301, daily: 20260301 });
    assert.equal(o.seed, 20260301);
    assert.equal(o.daily, 20260301, 'a restart keeps the seed and the daily date');
    assert.equal(Hud.runOptions({ mode: 'campaign', levelId: 4, endlessFloor: 0, seed: 9001, daily: 0 }).seed, undefined, 'campaign runs carry no seed');
});

console.log(`Runenpfad shell tests: ${passed} checks passed`);
