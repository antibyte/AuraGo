import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const sandbox = { console, Math, Number, String, Boolean, Array, Object, Map, Set, JSON, Date, Uint8Array };
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
vm.createContext(sandbox);

const MODULES = ['biomes', 'fx', 'physics', 'behaviors', 'bosses', 'variety', 'profile', 'runes', 'zones', 'zones-extra', 'gauntlets', 'swing', 'puzzles', 'dragons',
    'npcs', 'npc-story', 'npc-story-late', 'dialogue', 'trade', 'duel-patterns', 'duel', 'place-rooms', 'interior-mobs', 'interior-things', 'interior', 'places', 'folk', 'folk-story',
    'village-rooms', 'place-rooms-deep', 'village', 'dice', 'levels', 'combat', 'sim', 'music'];
for (const m of MODULES) {
    const abs = path.join(rootDir, `ui/js/desktop/apps/runenpfad/${m}.js`);
    if (fs.existsSync(abs)) vm.runInContext(fs.readFileSync(abs, 'utf8'), sandbox, { filename: abs });
}

const Sim = sandbox.RunenpfadSim;
const Rooms = sandbox.RunenpfadPlaceRooms;
const Mobs = sandbox.RunenpfadInteriorMobs;
const Interior = sandbox.RunenpfadInterior;
const Things = sandbox.RunenpfadInteriorThings;
const Profile = sandbox.RunenpfadProfile;
const Dice = sandbox.RunenpfadDice;
const Music = sandbox.RunenpfadMusic;
assert.ok(Sim && Rooms && Mobs && Interior && Things && Profile && Dice && Music, 'modules loaded');

const STEP = Sim.STEP;
const DT = 1 / 60;
let passed = 0;
function check(name, fn) {
    try {
        fn();
        passed += 1;
    } catch (err) {
        console.error('FAILED: ' + name);
        throw err;
    } finally {
        delete Rooms.ROOMS.t_room;
        delete Rooms.PLACES.t_place;
    }
}

function newSim(opts) {
    const sim = Sim.createSimulation(opts || { levelId: 3 });
    for (let i = 0; i < 30; i++) Sim.stepSimulation(sim, STEP * 1.000001, {});
    return sim;
}

const ROWS = ['############', '#..........#', '#..........#', '#..........#', '#..........#', '#..........#', '#.....S....#', '#####D######'];

function start(things, extra) {
    Rooms.PLACES.t_place = { id: 't_place', nameKey: 'x', kind: 'house', entry: 't_room', facade: { clip: 'fac-village-b.f1', h: 200, dx: 0 }, rooms: ['t_room'], world: 0 };
    Rooms.ROOMS.t_room = Object.assign({
        theme: 'wood', floor: 0, floorAlt: 1, wall: 2, dark: 0, music: 'in_cozy', spawn: 'S', exits: { D: { to: 'out' } }, map: ROWS.slice(), things: things || []
    }, extra || {});
    const sim = newSim();
    const it = Interior.create(sim, 't_place', null);
    sim.interior = it;
    return { sim, it };
}

function run(sim, it, secs) {
    const n = Math.round(secs / DT);
    for (let i = 0; i < n; i++) Interior.step(sim, it, {}, DT);
}

function thing(it, id) { return it.things.filter((t) => t.id === id)[0]; }

// ---- 1: interior danger follows hurtT and ignores dead mobs ----
check('interior music danger rises with hurtT and ignores dead interior mobs', () => {
    const { sim, it } = start([]);
    it.mobs = [];
    it.hero.hurtT = 0;
    const calm = Music.intensityFor(sim).danger;
    it.hero.hurtT = 0.4;
    assert.ok(Music.intensityFor(sim).danger >= 0.72 && Music.intensityFor(sim).danger > calm, 'hurtT lifts the danger');
    it.hero.hurtT = 0;
    const mob = Mobs.create('rat', 'm_0', it.hero.x + 20, it.hero.y, 0);
    it.mobs = [mob];
    const near = Music.intensityFor(sim).danger;
    assert.ok(near > calm, 'a live mob nearby adds danger');
    mob.state = 'dead';
    assert.equal(Music.intensityFor(sim).danger, calm, 'a dead mob adds nothing');
});

// ---- 2: blocks return to their start cell when the room is entered again ----
check('a pushed block returns to its start on re-entry', () => {
    const { sim, it } = start([{ at: 'B', block: 'crate' }, { at: 'P', plate: 'p1' }],
        { map: ['############', '#..........#', '#..B.......#', '#..........#', '#.........P#', '#..........#', '#.....S....#', '#####D######'] });
    const b = thing(it, 'block_0');
    const startCell = { cx: b.cx, cy: b.cy };
    b.cx += 1;
    b.x += 48;
    it.room.solid[b.cy * it.room.cols + b.cx] = 1;
    Interior.enterRoom(sim, it, 't_room', 'S');
    const again = thing(it, 'block_0');
    assert.deepEqual({ cx: again.cx, cy: again.cy }, startCell, 'block is back at its start cell');
    assert.equal(it.room.solid[startCell.cy * it.room.cols + startCell.cx], 1, 'its start cell is solid again');
    assert.equal(it.room.solid[startCell.cy * it.room.cols + startCell.cx + 1], 0, 'the cell it was pushed to is free');
    // solved room: the gate state survives (rs.solved), the block still starts at home
    Things.step(sim, it, {}, DT);
    assert.ok(Things && sim.stage.placeState.t_place.things.t_room, 'room state is kept per run');
});

// ---- 3: dice purse persists, refills on a campaign win, is clamped on import ----
check('the dice purse persists across stages, refills by 20 on a win and clamps on import', () => {
    const prof = Profile.createDefaultProfile();
    prof.coins = 100;
    assert.equal(JSON.stringify(prof.dicePurse), '{}', 'default profile has no stored purses');
    const a = Sim.createSimulation({ mode: 'campaign', levelId: 1, hero: 'knight', profile: prof });
    const st = Dice.create(a, 'gambler');
    assert.equal(Dice.purse(st), 60);
    st.phase = 'rolled';
    st.stake = 20;
    st.mine = [6, 6];
    st.theirs = [1, 1];
    Dice.hold(st);
    assert.equal(st.result, 'win');
    assert.equal(a.profile.dicePurse.gambler, 40, 'the purse is written to the profile');
    const b = Sim.createSimulation({ mode: 'campaign', levelId: 2, hero: 'knight', profile: a.profile });
    assert.equal(Dice.purse(Dice.create(b, 'gambler')), 40, 'a new stage does not refill it');
    // a campaign win refills by 20 (cap 60)
    const w = Sim.createSimulation({ mode: 'campaign', levelId: 1, hero: 'knight', profile: a.profile });
    w.stage.enemies.length = 0;
    w.hasKey = true;
    w.elapsed = 60;
    w.player.x = w.stage.portal.x;
    w.player.y = w.stage.portal.y + 20;
    Sim.stepSimulation(w, STEP, {});
    assert.equal(w.state, 'won');
    assert.equal(w.profile.dicePurse.gambler, undefined, 'a win refills 40 + 20 to full');
    assert.ok(!('gambler' in w.profile.dicePurse), 'a full purse is not stored');
    // import: missing field defaults, values clamp
    const old = JSON.parse(JSON.stringify(Profile.createDefaultProfile()));
    delete old.dicePurse;
    assert.equal(JSON.stringify(Profile.importProfile(old).dicePurse), '{}', 'old saves load with full purses');
    old.dicePurse = { gambler: 999, barkeep: -4, bad: 'x', 'Bad Id': 3 };
    const imp = Profile.importProfile(old).dicePurse;
    assert.equal(imp.gambler, undefined, 'over the cap means full');
    assert.equal(imp.barkeep, 0);
    assert.equal(imp.bad, undefined);
    assert.ok(!('Bad Id' in imp));
});

// ---- 4: killed interior mobs stay dead after leaving and re-entering ----
check('a killed interior mob stays dead after re-entering the room', () => {
    const { sim, it } = start([{ at: 'M', mob: 'rat' }, { at: 'N', mob: 'rat' }],
        { map: ['############', '#..........#', '#.M.....N..#', '#..........#', '#..........#', '#..........#', '#.....S....#', '#####D######'] });
    assert.equal(it.mobs.length, 2);
    const victim = it.mobs[0];
    Mobs.hit(sim, it, victim, 99, 1, 0);
    assert.equal(victim.state, 'dead');
    run(sim, it, 0.1);
    Interior.enterRoom(sim, it, 't_room', 'S');
    assert.equal(it.mobs.length, 1, 'only the surviving rat is back');
    assert.equal(it.mobs[0].id, 'm_1');
    Mobs.hit(sim, it, it.mobs[0], 99, 1, 0);
    run(sim, it, 0.1);
    Interior.enterRoom(sim, it, 't_room', 'S');
    assert.equal(it.mobs.length, 0, 'no mobs once both were killed');
});

console.log(`runenpfad polish: ${passed} checks passed`);
