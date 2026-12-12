// Play the shipped modules in desktop order. No DOM, real-time clock or renderer required.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const read = file => fs.readFileSync(new URL('../ui/' + file, import.meta.url), 'utf8');
const loader = read('js/desktop/core/module-loader.js').split('runenpfad: {')[1].split(']')[0];
const context = vm.createContext({ console });
for (const [, file] of loader.matchAll(/\/(js\/desktop\/apps\/runenpfad\/[^']+\.js)/g)) {
    vm.runInContext(read(file), context, { filename: file });
}

const E = context.RunenpfadEcho;
const S = context.RunenpfadSim;
const tick = s => S.stepSimulation(s, S.STEP, {});
const save = s => S.importProfile(JSON.parse(JSON.stringify(S.exportProfile(s.profile))));
const paths = [
    [0, 4, 8],
    [9, 5, 7],
    [3, 3, 3, 0, 3, 0, 1, 1, 2, 3],
    [4, 5, 6, 9, 13],
    [24, 4, 0, 15, 18, 8, 6],
    [0, 0, 3, 3, 3, 0, 0, 2, 3, 0, 3, 2, 3, 0, 0, 1, 1, 3]
];

function finish(index, moves = paths[index]) {
    const b = E.create(index);
    assert.equal(b.par, paths[index].length);
    for (const k of moves) assert.ok(E.play(b, k), 'valid move on board ' + index);
    assert.ok(b.won);
    assert.ok(!E.play(b, moves[0]));
    E.undo(b);
    assert.ok(b.won);
    return b;
}

const s = S.createSimulation({ levelId: 1 });
const initial = s.profile.coins;
assert.equal(E.trials.length, paths.length);
assert.ok(!E.choose(s, E.FREE));
assert.ok(!E.claim(s, E.create(0)));
assert.ok(!E.claim(s, finish(1)));
for (let i = 0; i < paths.length; i++) {
    const b = E.create(i);
    const original = b.state;
    assert.ok(!E.play(b, -1));
    assert.ok(E.play(b, paths[i][0]));
    E.undo(b);
    assert.equal(b.steps, 0);
    assert.equal(b.state, original);
    assert.ok(b.actions.some(k => k !== paths[i][0] && E.play(b, k)));
    // A hint must track the actual board after a detour.
    for (let j = 0; !b.won && j < 50; j++) {
        const hint = E.solve(b);
        if (!hint) E.undo(b);
        else assert.ok(E.play(b, hint[0]));
    }
    assert.ok(b.won);
    if (!i) {
        assert.ok(E.claim(s, finish(0, [1, 1, ...paths[0]])));
        assert.ok(!E.mastered(s, 0));
    }
    assert.ok(E.claim(s, finish(i)));
    assert.ok(E.claim(s, finish(i)));
    assert.equal(E.progress(s), i + 1);
    assert.ok(E.mastered(s, i));
    assert.equal(s.profile.coins, initial + 12 * (i + 1));
}
assert.equal(save(s).npcFlags['echo.stars'], 63);
assert.ok(!E.choose(s, 9));
const packed = S.createSimulation();
for (let i = 0; i < 96; i++) packed.profile.npcFlags['old.' + i] = 1;
assert.equal(E.claim(packed, finish(0)), false);
assert.equal(packed.profile.coins, initial);

function crossCheckpoint(sim) {
    const cp = sim.stage.checkpoints[0];
    sim.player.x = cp.x;
    sim.player.y = cp.y + sim.stage.tileSize;
    return tick(sim);
}

for (const hero of Object.keys(context.RunenpfadLevels.HERO_DEFS)) {
    // Reach the first finish through real movement and combat, without positioning the player.
    const runner = S.createSimulation({ levelId: 1, hero, profile: save(s) });
    for (let frame = 0; frame < 1100 && !runner.echoRace?.finished; frame++) {
        const p = runner.player;
        const leap = p.onGround && p.x > 335 && p.x < 1765;
        S.stepSimulation(runner, S.STEP, { right: true, jump: leap, jumpPressed: leap, attackPressed: frame % 13 === 0 });
    }
    assert.ok(runner.echoRace?.won, hero + ' can beat the comet on the first stage');
    for (const ending of [E.STAY, E.FREE]) {
        const base = S.createSimulation({ profile: save(s), hero });
        assert.ok(E.choose(base, ending));
        assert.ok(!E.choose(base, ending === E.STAY ? E.FREE : E.STAY));
        const sim = S.createSimulation({ profile: save(base), hero });
        assert.equal(E.progress(sim), ending);
        sim.player.hp = 1;
        sim.player.x += 200;
        assert.ok(tick(sim).some(e => e.type === 'echo_race'));
        const before = sim.stageScore;
        const events = crossCheckpoint(sim);
        assert.ok(events.some(e => e.type === 'echo_gift'));
        assert.ok(events.some(e => e.type === 'echo_win'));
        assert.ok(sim.echoRace.won);
        assert.equal(sim.stageScore, before + E.BONUS);
        assert.equal(sim.profile.coins, base.profile.coins + (ending === E.FREE ? 5 : 0));
        assert.equal(sim.player.hp, ending === E.STAY ? 3 : 2);
        const snapshot = () => [sim.profile.coins, sim.player.hp, sim.stageScore];
        const rewards = snapshot();
        assert.ok(!crossCheckpoint(sim).some(e => e.type.startsWith('echo_')));
        assert.deepEqual(snapshot(), rewards);
    }
}

for (let levelId = 1; levelId <= 30; levelId++) {
    const stage = S.createSimulation({ levelId, profile: save(s) });
    assert.ok(E.near(stage));
    stage.player.x += 200;
    tick(stage);
    assert.ok(!E.near(stage) && stage.echoRace.duration > 3);
    stage.elapsed = stage.echoRace.deadline + 1;
    const points = stage.stageScore;
    tick(stage);
    assert.ok(stage.echoRace.finished && !stage.echoRace.won);
    assert.equal(stage.stageScore, points);
    assert.equal(stage.state, 'playing');
}
for (const options of [{ levelId: 0 }, { mode: 'endless' }, { mode: 'endless', daily: 20261212 }]) {
    const sim = S.createSimulation({ ...options, profile: save(s) });
    assert.ok(!E.near(sim) && !E.choose(sim, E.STAY));
    sim.profile.npcFlags['echo.path'] = E.FREE;
    E.checkpoint(sim, { x: 0, y: 0 });
    assert.equal(sim.profile.coins, s.profile.coins);
    sim.player.x += 200;
    tick(sim);
    assert.ok(!sim.echoRace);
}
const fresh = S.createSimulation();
fresh.player.x += 200;
tick(fresh);
assert.ok(!fresh.echoRace);

const music = context.RunenpfadMusic;
for (const layer of ['pad', 'arp', 'bass', 'melody', 'perc']) {
    assert.ok(music.composeBar('seventh_echo', layer, 1, 1).length > 0, layer);
}
for (const key of ['open', 'hint', 'lights', 'beam', 'twins', 'block', 'solve', 'stay', 'free', 'gift', 'race', 'win']) {
    const id = 'echo_' + key;
    assert.equal(context.RunenpfadSfx.CUES[id].synth, id);
    assert.equal(typeof context.RunenpfadSfx.SYNTHS[id], 'function');
    assert.ok(Number.isFinite(context.RunenpfadAudioMix.TRIM[id]));
}
for (const id of ['pickup_gem', 'pickup_key', 'checkpoint', 'enemy_kill']) {
    assert.ok(context.RunenpfadSfx.CUES[id].also.some(e => e.synth === 'echo_' + id));
}
const locales = 'cs da de el en es fr hi it ja nl no pl pt sv zh'.split(' ');
const keys = 'title lights beam twins moves hint undo intro memory1 memory2 memory3 memory4 memory5 memory6 stay free confirm home sky full race';
for (const lang of locales) {
    const raw = read('lang/runenpfad/' + lang + '.json');
    const strings = JSON.parse(raw);
    assert.equal(raw.match(/"runenpfad\.echo\.[^"]+":/g).length, keys.split(' ').length, lang);
    for (const key of keys.split(' ')) assert.ok(strings['runenpfad.echo.' + key]?.trim(), lang + ' ' + key);
}
console.log('Seventh Echo OK: six boards, hints, mastery, two endings, all heroes, 30 races, saves, audio, 16 locales.');
