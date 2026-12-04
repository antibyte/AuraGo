import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const R = 'ui/js/desktop/apps/runenpfad/';

const sandbox = { console, Math, Number, String, Boolean, Array, Object, Map, Set, JSON, Date, Uint8Array };
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
vm.createContext(sandbox);

// Same order as sim.mjs / module-loader.js; levels-sky follows levels, moves (WP-B) sits before sim when present.
const MODULES = ['biomes', 'fx', 'physics', 'behaviors', 'bosses', 'variety', 'profile', 'runes', 'zones', 'zones-extra', 'gauntlets', 'swing', 'puzzles', 'dragons',
    'npcs', 'npc-story', 'npc-story-late', 'dialogue', 'trade', 'folk', 'folk-story', 'duel-patterns', 'duel', 'place-rooms', 'interior-mobs', 'interior', 'places',
    'village-rooms', 'village', 'levels', 'levels-sky', 'tower', 'combat', 'moves', 'sim'];
function load(m) {
    const abs = path.join(rootDir, R + m + '.js');
    if (fs.existsSync(abs)) vm.runInContext(fs.readFileSync(abs, 'utf8'), sandbox, { filename: abs });
}
MODULES.forEach(load);

const Levels = sandbox.RunenpfadLevels;
const Sim = sandbox.RunenpfadSim;
const Variety = sandbox.RunenpfadVariety;
const Bosses = sandbox.RunenpfadBosses;
assert.ok(Levels && Sim && Variety && Bosses, 'modules loaded');
const atlas = JSON.parse(fs.readFileSync(path.join(rootDir, 'ui/img/runenpfad/atlas.json'), 'utf8'));
const STEP = Sim.STEP;
let passed = 0;
function check(name, fn) {
    try {
        fn();
        passed += 1;
    } catch (err) {
        console.error('FAILED: ' + name);
        throw err;
    }
}

function tick(sim, n, input) {
    const out = [];
    for (let i = 0; i < n; i++) {
        Sim.stepSimulation(sim, STEP * 1.000001, input || {}).forEach((e) => out.push({ at: i * STEP, e }));
        sim.player.hp = 99;
    }
    return out;
}

// A level-30 sim with the hero in front of the eagle; `patterns` pins the boss to one attack list.
function eagleSim(patterns, seed) {
    const sim = Sim.createSimulation({ levelId: 30, hero: 'knight', seed: seed || 5 });
    const boss = sim.stage.enemies.find((e) => e.def.boss);
    sim.player.x = boss.x - 300;
    sim.player.y = sim.stage.groundY;
    if (patterns) Bosses.PATTERNS.boss_eagle.p1 = patterns;
    return { sim, boss };
}
const ORIGINAL_P1 = Array.from(Bosses.PATTERNS.boss_eagle.p1);
const restore = () => { Bosses.PATTERNS.boss_eagle.p1 = ORIGINAL_P1.slice(); };

check('world, defs and levels 26-30', () => {
    assert.equal(Levels.WORLDS[5].id, 'skyreach');
    assert.equal(Levels.WORLDS.length, 6);
    assert.equal(Levels.CAMPAIGN_LEVELS.length, 30);
    load('levels-sky');
    assert.equal(Levels.WORLDS.length, 6, 'a second load adds no world');
    assert.equal(Levels.CAMPAIGN_LEVELS.length, 30, 'a second load adds no level');
    for (const id of ['gale_sprite', 'thunder_ram', 'sky_sentinel', 'boss_eagle']) {
        const d = Levels.ENEMY_DEFS[id];
        assert.ok(d && atlas.sheets[d.art], `${id} art ${d && d.art} is in the atlas`);
        assert.ok(atlas.sheets[d.art].clips.idle, `${id} has an idle clip`);
    }
    assert.equal(Levels.ENEMY_DEFS.thunder_ram.stun, 0.5);
    assert.equal(Levels.ENEMY_DEFS.sky_sentinel.shotKind, 'wind_bolt');
    assert.equal(Levels.ENEMY_DEFS.boss_eagle.hp, 56);
    for (let id = 26; id <= 30; id++) {
        const cfg = Levels.CAMPAIGN_LEVELS.find((l) => l.id === id);
        assert.equal(cfg.worldIndex, 5);
        assert.equal(cfg.stageInWorld, id - 25);
        const stage = Levels.buildStage(id);
        assert.equal(stage.worldIndex, 5);
        assert.equal(stage.world.id, 'skyreach');
        assert.ok(id === 30 ? stage.enemies.some((e) => e.defId === 'boss_eagle') : stage.key, `level ${id} holds its key or boss`);
        assert.equal((stage.gauntlets || []).length, 1, `level ${id} holds its gauntlet`);
        assert.ok(stage.skyWind, `level ${id} has sky wind`);
    }
});

check('endless rotation keeps floors 1-6 and visits the sky on floor 7', () => {
    for (let f = 1; f <= 6; f++) assert.equal(Levels.createEndlessConfig(f, 9001).worldIndex, (f - 1) % 5);
    assert.equal(Levels.createEndlessConfig(7, 9001).worldIndex, 5);
    assert.equal(Levels.createEndlessConfig(21, 9001).boss, 'boss_eagle');
    assert.equal(Levels.buildStage({ mode: 'endless', endlessFloor: 7, seed: 9001 }).world.id, 'skyreach');
});

check('sky wind cycles warn then gust, headwind only', () => {
    const sim = Sim.createSimulation({ levelId: 26, hero: 'knight', seed: 3 });
    const types = tick(sim, 60 * 14).map((x) => x.e.type).filter((t) => /^gust/.test(t));
    assert.ok(types.length >= 4, 'several gust events: ' + types.join(','));
    assert.equal(types[0], 'gust_warn');
    assert.equal(types[1], 'gust');
    assert.equal(sim.wind.dir, -1);
    assert.ok(Variety.GUST_SKY.calmMax < Variety.GUST.calmMax, 'sky calms are shorter');
});

check('windPush is 0 in gauntlet spans and the hub, a headwind elsewhere', () => {
    const sim = Sim.createSimulation({ levelId: 26, hero: 'knight', seed: 3 });
    const g = sim.stage.gauntlets[0];
    sim.wind = { state: 'gust', t: 1, dur: 2, strength: 1, dir: -1 };
    sim.player.onGround = false;
    sim.player.x = (g.x0 + g.x1) / 2;
    assert.equal(Variety.windPush(sim, true), 0, 'inside the gauntlet');
    sim.player.x = g.x0 - 40;
    assert.equal(Variety.windPush(sim, true), 0, 'in the 48 px lead-in');
    sim.player.x = g.x0 - 120;
    assert.equal(Variety.windPush(sim, true), Variety.GUST_SKY.airPush);
    sim.player.onGround = true;
    assert.equal(Variety.windPush(sim, true), Variety.GUST_SKY.groundPush);
    assert.equal(Variety.windPush(sim, false), 0, 'braced on the ground');
    sim.stage = Object.assign({}, sim.stage, { hub: true });
    assert.equal(Variety.windPush(sim, true), 0, 'hub');
});

check('eagle gust: boss wind, pillars shelter, exposed heroes are pushed', () => {
    const { sim } = eagleSim(['gust']);
    try {
        const ev = tick(sim, 60 * 3);
        assert.ok(ev.some((x) => x.e.type === 'boss_telegraph' && x.e.detail.kind === 'gust'));
        assert.equal(sim.notice, 'runenpfad.notice.eagle_gust');
        assert.ok(sim.wind && sim.wind.boss && sim.wind.push === 300);
        assert.equal(sim.stage.skyPillars.length, 2);
        sim.stage.skyPillars.forEach((pl) => assert.deepEqual([pl.w, pl.h, pl.y], [30, 84, sim.stage.groundY]));
        assert.strictEqual(sim.wind.shelters, sim.stage.skyPillars);
        // run into the gust itself
        let guard = 0;
        while (sim.wind && sim.wind.state !== 'gust' && guard++ < 400) tick(sim, 1);
        tick(sim, 30);
        const w = sim.wind;
        assert.equal(w.state, 'gust');
        assert.equal(w.strength, 1);
        const pl = sim.stage.skyPillars[0];
        sim.player.onGround = true;
        sim.player.x = pl.x + w.dir * 20;
        assert.equal(Variety.windPush(sim, false), 0, 'sheltered behind the pillar');
        sim.player.x = pl.x - w.dir * 20;
        assert.equal(Variety.windPush(sim, false), w.dir * 300, 'exposed on the windward side');
        sim.player.x = pl.x + w.dir * 200;
        assert.equal(Variety.windPush(sim, false), w.dir * 300, 'too far behind the pillar');
        const end = tick(sim, 60 * 3).map((x) => x.e.type);
        assert.ok(end.includes('gust_end'));
    } finally {
        restore();
    }
});

check('eagle lightning: marked strikes land after 0.9 s', () => {
    const { sim } = eagleSim(['lightning'], 8);
    try {
        let tele = null;
        let hit = null;
        let guard = 0;
        while (!hit && guard++ < 60 * 12) {
            tick(sim, 1).forEach((x) => {
                if (x.e.type === 'boss_telegraph' && x.e.detail.kind === 'lightning' && !tele) tele = { at: guard, xs: sim.stage.enemies.find((e) => e.def.boss).telegraph.xs.slice() };
                if (x.e.type === 'boss_attack' && x.e.detail.pattern === 'lightning' && tele && !hit) hit = { at: guard, hz: sim.tempHazards.filter((h) => h.kind === 'lightning') };
            });
        }
        assert.ok(tele && hit, 'telegraph then strike');
        assert.ok(Math.abs((hit.at - tele.at) * STEP - 0.9) < 0.1, 'about 0.9 s apart');
        assert.equal(hit.hz.length, 3);
        assert.equal(tele.xs.length, 3);
        const xs = hit.hz.map((h) => h.x + 18).sort((a, b) => a - b);
        assert.ok(xs[1] - xs[0] >= 80 && xs[2] - xs[1] >= 80, 'marks are 80 px apart');
        hit.hz.forEach((h) => assert.deepEqual([h.w, h.h, h.damage, h.dur], [36, 220, 1, 0.35]));
    } finally {
        restore();
    }
});

check('eagle summon: gale sprites up to the cap of 3', () => {
    const { sim } = eagleSim(['summon', 'volley'], 11);
    try {
        tick(sim, 60 * 30);
        const sprites = sim.stage.enemies.filter((e) => e.summoned && !e.dead);
        assert.ok(sprites.length >= 1 && sprites.length <= 3, 'sprites alive: ' + sprites.length);
        sprites.forEach((e) => assert.equal(e.defId, 'gale_sprite'));
        assert.equal(Bosses.PATTERNS.boss_eagle.minionCap, 3);
    } finally {
        restore();
    }
});

check('a dead eagle takes its gust with it', () => {
    const { sim, boss } = eagleSim(['gust'], 5);
    try {
        tick(sim, 60 * 3);
        assert.ok(sim.wind && sim.wind.boss);
        Bosses.onDefeat(sim, boss);
        assert.equal(sim.wind, null);
    } finally {
        restore();
    }
});

check('ordinary sky wind pauses while the eagle is awake', () => {
    const { sim, boss } = eagleSim(['gust'], 5);
    try {
        sim.wind = { state: 'warn', t: 1, dur: 2, strength: 0, dir: -1 };
        boss.ai = { state: 'idle', t: 0, pattern: null, step: 0, cool: 99, last: null, enraged: false, n: 0 };
        const ev = tick(sim, 60 * 12).map((x) => x.e.type);
        assert.equal(sim.wind, null, 'no ordinary wind object while the eagle is engaged');
        assert.ok(!ev.some((t) => /^gust/.test(t)), 'no gust cues from the ordinary cycle: ' + ev.join(','));
        boss.ai.state = 'wait';
        boss.dead = false;
        sim.player.x = boss.x - 2000;
        assert.ok(tick(sim, 60 * 14).some((x) => x.e.type === 'gust_warn'), 'the ordinary cycle resumes while the eagle sleeps');
    } finally {
        restore();
    }
});

check('pickPattern never returns undefined when every pattern is filtered', () => {
    const { sim } = eagleSim(['summon'], 5);
    try {
        for (let i = 0; i < 40; i++) {
            tick(sim, 30);
            const boss = sim.stage.enemies.find((e) => e.def.boss);
            if (boss.ai && boss.ai.state === 'telegraph') assert.equal(boss.ai.pattern, 'summon');
        }
    } finally {
        restore();
    }
});

check('the eagle gust sounds once: plain gust events are tagged as boss', () => {
    const { sim } = eagleSim(['gust'], 5);
    try {
        const ev = tick(sim, 60 * 8);
        const g = ev.filter((x) => x.e.type === 'gust' || x.e.type === 'gust_end');
        assert.ok(g.length >= 2 && g.every((x) => x.e.detail.boss === true), 'boss gust events carry boss:true (audio skips them)');
        assert.ok(ev.some((x) => x.e.type === 'boss_attack' && x.e.detail.pattern === 'gust'));
    } finally {
        restore();
    }
});

console.log(`Runenpfad sky checks passed: ${passed} groups`);
