import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dir = path.join(path.resolve(__dirname, '..'), 'ui/js/desktop/apps/runenpfad');

const sandbox = { console, Math, Number, String, Boolean, Array, Object, Map, Set, JSON, Uint8Array };
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
// levels-sky and the sim-side modules arrive from other work packages; missing files are skipped.
const MODULES = ['biomes', 'fx', 'physics', 'behaviors', 'bosses', 'variety', 'profile', 'chronicle', 'levels', 'levels-sky', 'tower'];
for (const m of MODULES) {
    const abs = path.join(dir, `${m}.js`);
    if (fs.existsSync(abs)) vm.runInContext(fs.readFileSync(abs, 'utf8'), sandbox, { filename: abs });
}
const T = sandbox.RunenpfadTower;
const Levels = sandbox.RunenpfadLevels;
const Profile = sandbox.RunenpfadProfile;
assert.ok(T && Levels && Profile, 'modules loaded');
const hasSky = Levels.CAMPAIGN_LEVELS.length >= 26;

let passed = 0;
function check(name, fn) {
    try { fn(); passed += 1; } catch (err) { console.error('FAILED: ' + name); throw err; }
}
const prof = (extra) => Profile.importProfile(Object.assign({ v: 1 }, extra || {}));
function deq(a, b, msg) { assert.deepEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)), msg); }
const ids = (mods) => mods.map((m) => m.id);
const endless = (floor, daily) => Levels.buildStage({ mode: 'endless', endlessFloor: floor, seed: 9001, daily: daily || 0 });
const cfgOf = (floor, daily) => Object.assign(Levels.createEndlessConfig(floor, 9001), { daily: daily || 0 });
// Same stage without the tower module: the baseline for mutation checks.
function plain(floor) {
    const keep = sandbox.RunenpfadTower;
    sandbox.RunenpfadTower = null;
    try { return endless(floor); } finally { sandbox.RunenpfadTower = keep; }
}

check('module surface and badge table', () => {
    assert.equal(T.FLOOR_MODS.length, 8);
    assert.equal(T.BADGES.length, 20);
    assert.equal(new Set(T.BADGE_IDS).size, 20);
    T.BADGE_IDS.forEach((id) => assert.ok(Profile.BADGE_RE.test(id), id));
    ['page_title', 'count', 'earned_toast', 'reward', 'locked'].forEach((id) => assert.ok(!T.BADGE_IDS.includes(id)));
    assert.equal(T.DAILY_FLOORS, 5);
    assert.equal(T.DAILY_REWARD, 60);
});

check('floorModsFor: none below floor 4, deterministic, daily gives two distinct', () => {
    [1, 2, 3].forEach((f) => assert.equal(T.floorModsFor(cfgOf(f)).length, 0));
    assert.equal(T.floorModsFor({ mode: 'campaign', id: 4 }).length, 0);
    deq(ids(T.floorModsFor(cfgOf(4))), ['glass']);
    deq(ids(T.floorModsFor(cfgOf(12))), ['glass']);
    deq(ids(T.floorModsFor(cfgOf(5))), ids(T.floorModsFor(cfgOf(5))));
    for (let d = 20260101; d < 20260131; d++) {
        const m = T.floorModsFor(cfgOf(1, d));
        assert.equal(m.length, 2);
        assert.notEqual(m[0].id, m[1].id, 'day ' + d);
        deq(ids(m), ids(T.floorModsFor(cfgOf(1, d))));
    }
    assert.equal(T.floorModsFor(cfgOf(1, 20261340)).length, 0, 'invalid date gives no daily mods');
});

check('applyToStage: fx merge and stage mutations', () => {
    const byMod = {};
    for (let d = 20260101; d < 20260301 && Object.keys(byMod).length < 8; d++) {
        T.floorModsFor(cfgOf(1, d)).forEach((m) => { if (!byMod[m.id]) byMod[m.id] = d; });
    }
    assert.equal(Object.keys(byMod).length, 8, 'every mod is reachable through a daily');
    assert.equal(plain(8).floorMods, undefined);
    const s4 = endless(4);
    deq(s4.floorMods.map((m) => m.id), ['glass']);
    assert.equal(s4.towerFx.damageMul, 2);
    assert.equal(s4.towerFx.hpCap, 2);
    assert.equal(s4.daily, 0);
    assert.equal(endless(2).towerFx, null);
    deq(endless(2).floorMods, []);
    deq(ids(endless(5).floorMods), ['lowgrav']);
    assert.equal(endless(5).towerFx.gravityMul, 0.72);
    deq(ids(endless(7).floorMods), ['thinair']);
    assert.equal(endless(7).towerFx.noAirJumps, true);
    // swarm: floor 6 -> index 2
    const sw = endless(6);
    deq(ids(sw.floorMods), ['swarm']);
    const pb = plain(6);
    const eligible = pb.enemies.filter((e) => !e.dead && !e.gauntlet && !e.summoned && !(e.def && e.def.boss)).length;
    assert.equal(sw.enemies.length, pb.enemies.length + Math.ceil(eligible / 2));
    const clone = sw.enemies.find((e) => /_sw$/.test(e.id));
    assert.ok(clone && clone.x >= clone.minX && clone.x <= clone.maxX);
    // coinrain floor 8, gloom 9, frail 10, haste 11
    assert.equal(endless(8).coinValue, plain(8).coinValue * 2);
    assert.ok(endless(9).darkness >= 0.42);
    const fr = endless(10);
    deq(ids(fr.floorMods), ['frail']);
    fr.platforms.filter((p) => p.kind === 'trapdoor').forEach((p) => assert.equal(p.crumbleTime, 0.22));
    const ha = endless(11);
    const pa = plain(11);
    deq(ids(ha.floorMods), ['haste']);
    ha.enemies.forEach((e, i) => assert.ok(Math.abs(e.def.speed - pa.enemies[i].def.speed * 1.3) < 1e-9));
    assert.equal(pa.enemies[0].def.speed, plain(11).enemies[0].def.speed, 'shared defs stay untouched');
    // daily merge
    const dg = endless(1, byMod.glass);
    assert.equal(dg.daily, byMod.glass);
    assert.equal(dg.floorMods.length, 2);
    assert.equal(dg.towerFx.damageMul >= 2, true);
    assert.equal(Levels.buildStage(2).towerFx, null, 'campaign stages carry no tower fx');
});

check('prevDay and validYmd', () => {
    assert.equal(T.prevDay(20260301), 20260228);
    assert.equal(T.prevDay(20240301), 20240229);
    assert.equal(T.prevDay(20260101), 20251231);
    assert.equal(T.prevDay(20260415), 20260414);
    assert.equal(T.prevDay(20260501), 20260430);
    assert.ok(T.validYmd(20240229) && !T.validYmd(20260229) && !T.validYmd(20261301) && !T.validYmd(18991231) && !T.validYmd(20260100) && !T.validYmd(1.5));
});

check('recordDaily: best-of, one reward per day, streak and gap reset', () => {
    const p = prof({ coins: 0 });
    let r = T.recordDaily(p, 20260301, 2, 100);
    assert.ok(r.newBest && r.reward === 0 && p.dailyDate === 20260301);
    deq(p.dailyBest, { f: 2, t: 100 });
    assert.equal(T.recordDaily(p, 20260301, 1, 10).newBest, false);
    assert.equal(T.recordDaily(p, 20260301, 2, 120).newBest, false);
    assert.equal(T.recordDaily(p, 20260301, 2, 90).newBest, true);
    assert.equal(T.recordDaily(p, 20260301, 0, 5).newBest, false);
    r = T.recordDaily(p, 20260301, 5, 400);
    assert.equal(r.reward, 60);
    assert.equal(r.streak, 1);
    assert.equal(p.coins, 60 + 30, 'reward plus the daily_clear badge');
    assert.ok(r.badges.includes('daily_clear'));
    r = T.recordDaily(p, 20260301, 5, 300);
    assert.ok(r.newBest && r.reward === 0, 'a second clear pays nothing');
    r = T.recordDaily(p, 20260302, 5, 500);
    assert.equal(r.streak, 2);
    deq(p.dailyBest, { f: 5, t: 500 }, 'a new day resets the best');
    r = T.recordDaily(p, 20260303, 5, 500);
    assert.equal(r.streak, 3);
    assert.ok(r.badges.includes('daily_streak3'));
    r = T.recordDaily(p, 20260306, 5, 500);
    assert.equal(r.streak, 1, 'a gap resets the streak');
    deq(T.recordDaily(p, 99, 5, 1), { newBest: false, reward: 0, streak: 1, badges: [] });
    deq(Profile.importProfile(JSON.parse(JSON.stringify(p))), p);
});

check('checkBadges: idempotent, pays once, world rules', () => {
    const p = prof({ coins: 0, endlessBestFloor: 20 });
    deq(T.checkBadges(p), ['tower_10', 'tower_20']);
    assert.equal(p.coins, 60);
    deq(T.checkBadges(p), []);
    assert.equal(p.coins, 60);
    const stars = {};
    Levels.CAMPAIGN_LEVELS.filter((l) => l.worldIndex === 0).forEach((l) => { stars[l.id] = 3; });
    const q = prof({ coins: 0, starsByLevel: stars, unlockedLevel: 6 });
    const got = T.checkBadges(q);
    assert.ok(got.includes('world_1') && got.includes('stars_world') && got.includes('bosses_all') === false);
    assert.ok(!got.includes('world_2') && !got.includes('stars_all'));
    const all = {};
    Levels.CAMPAIGN_LEVELS.forEach((l) => { all[l.id] = 3; });
    const z = prof({ coins: 0, starsByLevel: all, unlockedLevel: Levels.CAMPAIGN_LEVELS.length });
    const gz = T.checkBadges(z);
    ['world_1', 'world_5', 'stars_world', 'stars_all', 'bosses_all'].forEach((id) => assert.ok(gz.includes(id), id));
    assert.equal(gz.includes('world_6'), hasSky, 'world_6 depends on the level data');
    deq(z.badges, z.badges.slice().sort());
    const f = prof({ npcFlags: { 'dr.fate': 3, 'x.beaten': 1 } });
    const gf = T.checkBadges(f);
    assert.ok(gf.includes('brandur') && gf.includes('duel_won'));
    const st = T.badgeState(f);
    assert.equal(st.length, 20);
    assert.ok(st.find((b) => b.id === 'brandur').earned && !st.find((b) => b.id === 'world_1').earned);
    assert.equal(st[0].nameKey, 'runenpfad.badge.world_1');
    assert.equal(st[0].descKey, 'runenpfad.badge.world_1_desc');
});

check('track: feats, hero bits, badge_earned, no npcFlags', () => {
    const p = prof({ coins: 0 });
    const sim = { profile: p, heroId: 'ranger', events: [], storyDirty: false };
    sim.events.push({ type: 'wall_jump', detail: {} }, { type: 'enemy_kill', detail: { charged: true } }, { type: 'enemy_kill', detail: {} });
    T.track(sim, sim.events);
    assert.equal(p.feats.wj, 1);
    assert.equal(p.feats.ck, 1);
    assert.equal(sim.storyDirty, true);
    p.feats.wj = 24;
    sim.events = [{ type: 'wall_jump', detail: {} }];
    T.track(sim, sim.events);
    for (let i = 0; i < 30 && !p.badges.includes('wall_jumps'); i++) { sim.events = []; T.track(sim, sim.events); }
    assert.ok(p.badges.includes('wall_jumps'));
    assert.ok(p.coins >= 20);
    sim.events = [{ type: 'portal_win', detail: {} }];
    T.track(sim, sim.events);
    assert.equal(p.feats.hr, 2);
    ['knight', 'runeweaver'].forEach((h) => { sim.heroId = h; sim.events = [{ type: 'portal_win', detail: {} }]; T.track(sim, sim.events); });
    assert.equal(p.feats.hr, 7);
    assert.ok(p.badges.includes('heroes_all'));
    assert.ok(sim.events.some((e) => e.type === 'badge_earned' && e.detail.id === 'heroes_all' && e.detail.coins === 20));
    deq(p.npcFlags, {});
    assert.equal(Object.keys(p.npcFlags).length, 0);
});

check('importProfile: tower fields clamp, unknown badges drop, migration', () => {
    const p = prof({ badges: ['tower_10', 'nope_x', 'Bad', 'tower_10', 'world_1'], feats: { wj: 99999, ck: -4, hr: 12 }, dailyDate: 20260301, dailyBest: { f: 9, t: 999999 }, dailyStreak: 123456, dailyLast: 'x' });
    deq(p.badges, ['tower_10', 'world_1']);
    deq(p.feats, { wj: 9999, ck: 0, hr: 7 });
    deq(p.dailyBest, { f: 5, t: 86400 });
    assert.equal(p.dailyStreak, 9999);
    assert.equal(p.dailyLast, 0);
    const d = prof({});
    deq(d.feats, { wj: 0, ck: 0, hr: 0 });
    deq(d.badges, []);
    const fin = prof({ unlockedLevel: 25, starsByLevel: { 25: 1 } });
    assert.equal(fin.unlockedLevel, hasSky ? 26 : 25);
    assert.equal(prof({ unlockedLevel: 25 }).unlockedLevel, 25, 'no stars on 25: stays');
    assert.equal(prof({ unlockedLevel: 24, starsByLevel: { 25: 1 } }).unlockedLevel, 24);
    deq(Profile.importProfile(JSON.parse(JSON.stringify(p))), p);
});

check('a maximal profile with all tower fields stays under the save limit', () => {
    const flags = {};
    for (let i = 0; i < 96; i++) flags['abcdefghijklmno' + (i % 10) + '.' + 'x'.repeat(22) + String(i).padStart(2, '0').slice(-1) + String.fromCharCode(97 + (i % 26))] = 99;
    const lootIds = Array.from({ length: 48 }, (_, i) => 'loot_' + 'x'.repeat(14) + String(i).padStart(4, '0'));
    const seen = Array.from({ length: 24 }, (_, i) => 'seen_' + 'x'.repeat(9) + String(i).padStart(2, '0'));
    const stars = {};
    const bt = {};
    for (let i = 1; i <= Levels.CAMPAIGN_LEVELS.length; i++) { stars[i] = 3; bt[i] = 123.4; }
    const p = prof({ npcFlags: flags, loot: lootIds, seen, inventory: Profile.STORY_ITEMS, quests: { active: Profile.QUEST_IDS, done: Profile.QUEST_IDS }, starsByLevel: stars, bestTimeByLevel: bt,
        badges: T.BADGE_IDS, feats: { wj: 9999, ck: 9999, hr: 7 }, dailyDate: 20261231, dailyBest: { f: 5, t: 86400 }, dailyStreak: 9999, dailyLast: 20261231, coins: 9999999, totalScore: 99999999 });
    assert.equal(p.badges.length, 20);
    assert.ok(JSON.stringify(p).length < 16384, 'size ' + JSON.stringify(p).length);
    deq(Profile.importProfile(JSON.parse(JSON.stringify(p))), p, 'round trip');
});

console.log(`PASS ${passed} checks`);
