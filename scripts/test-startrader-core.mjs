// WP-A suite: foundation helpers, seeded randomness, name generators and the four static catalogues.
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {
    CORE, SEED, APP_DIR, loadCore, checkLoaderOrder, check, skip, summary, scanCore, lineCount, fakeStorage,
    assertJsonSafe, jsonClone, readFragment, createSandbox, loadInto, fittedFuelRange
} from './startrader-test-kit.mjs';

const A_MODULES = CORE.slice(0, 7);
// Sandbox values live in another realm, so compare them as JSON.
const deq = (a, b, msg) => assert.deepEqual(jsonClone(a), jsonClone(b), msg);
const ST = loadCore([], { need: A_MODULES });
const { util, rng, names, goods, hulls, equipment, species } = ST;

function deepFrozen(o, where) {
    if (o === null || typeof o !== 'object') return;
    assert.ok(Object.isFrozen(o), 'not frozen: ' + where);
    for (const k of Object.keys(o)) deepFrozen(o[k], where + '.' + k);
}

/** Number of draws a function consumed, derived from the mulberry32 state step. */
function draws(fn) {
    const r = rng.stream(SEED, 'draws');
    const before = r.state();
    fn(r);
    const after = r.state();
    for (let k = 0; k < 400; k++) {
        if (((before + Math.imul(k, 0x6D2B79F5)) >>> 0) === after) return k;
    }
    return -1;
}

await check('kit.sandbox', () => {
    const sb = createSandbox();
    const res = loadInto(sb, A_MODULES, { need: A_MODULES });
    deq(res.loaded, A_MODULES);
    assert.equal(typeof sb.window, 'undefined');
    assert.equal(typeof sb.document, 'undefined');
    assert.equal(typeof sb.setTimeout, 'undefined');
    assert.equal(typeof sb.StarTrader.util.clamp, 'function');
    const r = loadInto(createSandbox(), ['core'], { need: ['core'] });
    deq(r.missing, []);
    assert.throws(() => loadInto(createSandbox(), ['no-such-module'], { need: ['no-such-module'] }), /missing module/);
});

await check('kit.sandbox-guards', () => {
    const sb = createSandbox();
    assert.throws(() => vm.runInContext('Math.random()', sb), /Math\.random in core/);
    assert.throws(() => vm.runInContext('Date.now()', sb), /Date\.now in core/);
    assert.throws(() => vm.runInContext('new Date()', sb), /Date\.now in core/);
    assert.equal(vm.runInContext('new Date(0).getTime()', sb), 0);
    assert.equal(vm.runInContext('typeof window + typeof fetch + typeof requestAnimationFrame', sb),
        'undefinedundefinedundefined');
    assert.equal(vm.runInContext('Math.floor(2.5)', sb), 2);
});

const loaderState = checkLoaderOrder();
if (loaderState.ok === null) {
    skip('kit.loader-order', 'no startrader entry in module-loader.js yet');
} else {
    await check('kit.loader-order', () => {
        assert.equal(loaderState.ok, true, JSON.stringify({ unknown: loaderState.unknown, misordered: loaderState.misordered }));
    });
}

await check('kit.json-safe', () => {
    assert.throws(() => assertJsonSafe({ f() {} }, 'w'), /w\.f/);
    assert.throws(() => assertJsonSafe({ a: new Float32Array(2) }), /typed array/);
    assert.throws(() => assertJsonSafe({ n: NaN }), /non-finite/);
    assert.throws(() => assertJsonSafe({ m: new Map() }), /Map/);
    assert.throws(() => assertJsonSafe([1, undefined]), /undefined/);
    const loop = { a: {} };
    loop.a.back = loop;
    assert.throws(() => assertJsonSafe(loop), /cycle/);
    const sb = createSandbox();
    const nested = jsonClone({ a: [1, { b: 'x' }] });
    assertJsonSafe(nested);
    loadInto(sb, ['core'], { need: ['core'] });
    assertJsonSafe(sb.StarTrader.util.deepCopy({ a: [1, { b: 2 }], c: null }), 'sandbox object');
    assertJsonSafe(vm.runInContext('({ a: [1, { b: "x" }], c: null })', sb), 'sandbox plain object');
    assertJsonSafe(ST.util.text('startrader.x.y', { n: 1 }), 'textref');
    assertJsonSafe(ST.hulls.get('sparrow'), 'hull');
});

await check('kit.storage', () => {
    const s = fakeStorage({ a: '1' }, { quotaBytes: 20 });
    assert.equal(s.get('a'), '1');
    assert.equal(s.get('none'), null);
    s.set('b', 22);
    assert.equal(s.get('b'), '22');
    deq(s.keys().sort(), ['a', 'b']);
    s.remove('a');
    assert.equal(s.get('a'), null);
    const before = JSON.stringify(s.dump());
    assert.throws(() => s.set('c', 'x'.repeat(30)), (e) => e.name === 'QuotaExceededError');
    assert.equal(JSON.stringify(s.dump()), before);
    s.set('b', 'y');
    assert.equal(s.get('b'), 'y');
    assert.equal(s.bytes(), 2);
});

await check('static.core-rules', () => {
    for (const name of A_MODULES) {
        deq(scanCore(name), [], name);
        assert.ok(lineCount(APP_DIR + '/' + name + '.js') < 1000, name + ' too long');
    }
});

await check('util.angles', () => {
    const PI = Math.PI;
    let x = 12345;
    for (let i = 0; i < 10000; i++) {
        x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
        const a = (x / 4294967296 - 0.5) * 200;
        const w = util.wrapAngle(a);
        assert.ok(w > -PI && w <= PI, 'wrap ' + a + ' -> ' + w);
    }
    assert.equal(util.wrapAngle(-PI), PI);
    assert.equal(util.wrapAngle(PI), PI);
    assert.equal(util.wrapAngle(3 * PI), PI);
    assert.equal(util.wrapAngle(NaN), 0);
    assert.equal(util.wrapAngle(Infinity), 0);
    assert.ok(Math.abs(util.angleDiff(3, -3) - (2 * PI - 6)) < 1e-12);
    assert.ok(Math.abs(util.turnToward(0, 1, 0.25) - 0.25) < 1e-12);
    assert.ok(Math.abs(util.turnToward(0, -1, 0.25) + 0.25) < 1e-12);
    assert.ok(Math.abs(util.turnToward(3, -3, 0.1) - 3.1) < 1e-12, 'short way is upwards');
    assert.ok(Math.abs(util.turnToward(3, -3, 0.5) + 3) < 1e-12, 'reaches the target across the seam');
    assert.ok(Math.abs(util.turnToward(3, -2.9, 0.2) - (3.2 - 2 * Math.PI)) < 1e-12, 'wraps while turning across the seam');
    assert.ok(Math.abs(util.turnToward(-3, 3, 0.1) + 3.1) < 1e-12, 'short way is downwards');
    assert.equal(util.turnToward(0.5, 0.9, -1), 0.5);
    assert.equal(util.turnToward(0.5, 0.6, 5), 0.6);
});

await check('util.math', () => {
    assert.equal(util.clamp(5, 0, 3), 3);
    assert.equal(util.clamp(-1, 0, 3), 0);
    assert.equal(util.clamp(2, 3, 0), 3);
    assert.equal(util.lerp(10, 20, 0.5), 15);
    assert.equal(util.lerp(10, 20, 2), 30);
    assert.equal(util.invLerp(10, 20, 15), 0.5);
    assert.equal(util.invLerp(4, 4, 9), 0);
    assert.equal(util.smooth(-1), 0);
    assert.equal(util.smooth(2), 1);
    assert.equal(util.smooth(0.5), 0.5);
    assert.equal(util.round(1.005 * 1000, 0), 1005);
    assert.equal(util.round(2.5), 3);
    assert.equal(util.round(1.23456, 3), 1.235);
    assert.equal(util.round(7.6), 8);
    assert.equal(util.sum([1, 2, 3]), 6);
    assert.equal(util.sum([{ v: 2 }, { v: 5 }], (o) => o.v), 7);
    assert.equal(util.sum([], (o) => o), 0);
    assert.equal(util.dist(0, 0, 3, 4), 5);
    assert.equal(util.dist2(0, 0, 3, 4), 25);
    assert.equal(util.angleTo(0, 0, 0, 1), Math.PI / 2);
});

await check('util.colour', () => {
    for (const c of [[0, 0, 0], [255, 255, 255], [12, 200, 99], [1, 2, 3]]) {
        deq(Array.from(util.rgb(util.hex(c[0], c[1], c[2]))), c);
    }
    assert.equal(util.hex(300, -5, 127.6), '#ff0080');
    deq(Array.from(util.rgb('#abc')), [0xaa, 0xbb, 0xcc]);
    deq(Array.from(util.rgb('#ABCDEF')), [0xab, 0xcd, 0xef]);
    deq(Array.from(util.rgb('nope')), [0, 0, 0]);
    deq(Array.from(util.rgb('#12345')), [0, 0, 0]);
    assert.equal(util.mixHex('#102030', '#f0e0d0', 0), '#102030');
    assert.equal(util.mixHex('#102030', '#f0e0d0', 1), '#f0e0d0');
    assert.equal(util.mixHex('#000000', '#ffffff', 0.5), '#808080');
    assert.equal(util.mixHex('#000000', '#ffffff', 9), '#ffffff');
    assert.equal(util.shadeHex('#336699', 1), '#ffffff');
    assert.equal(util.shadeHex('#336699', -1), '#000000');
    assert.equal(util.shadeHex('#336699', 0), '#336699');
});

await check('util.misc', () => {
    assert.throws(() => util.byId([{ id: 'a' }, { id: 'a' }]), /duplicate id a/);
    const map = util.byId([{ id: 'a', v: 1 }, { id: 'b', v: 2 }]);
    assert.equal(map.b.v, 2);
    const src = { a: [1, { b: 2 }] };
    const copy = util.deepCopy(src);
    copy.a[1].b = 9;
    assert.equal(src.a[1].b, 2);
    assert.equal(util.deepCopy(undefined), undefined);
    const t = util.text('startrader.x.y');
    assert.equal(t.key, 'startrader.x.y');
    assert.equal(Object.keys(t.params).length, 0);
    deq(JSON.parse(JSON.stringify(util.text('k', { n: 3 }))), { key: 'k', params: { n: 3 } });
    assert.equal(ST.VERSION, 1);
    assert.equal(ST.APP_ID, 'startrader');
    assert.equal(ST.STORAGE_PREFIX, 'aurago.desktop.startrader.');
});

await check('rng.golden', () => {
    assert.equal(rng.hash32('startrader'), 2770511852);
    assert.equal(rng.seedOf(SEED, 'galaxy', 3), 1078572525);
    const r = rng.stream(SEED);
    const first = [r.next(), r.next(), r.next(), r.next(), r.next()];
    deq(first, [0.5048984372988343, 0.5185568111483008, 0.18624245701357722, 0.14154125470668077,
        0.053930039750412107]);
});

await check('rng.determinism', () => {
    const run = (r) => { const out = []; for (let i = 0; i < 1000; i++) out.push(r.next()); return out.join(','); };
    assert.equal(run(rng.stream(SEED, 'market', 4)), run(rng.stream(SEED, 'market', 4)));
    assert.notEqual(run(rng.stream(SEED, 'market', 4)), run(rng.stream(SEED, 'market', 5)));
    assert.notEqual(run(rng.stream(SEED, 'market')), run(rng.stream(SEED, 'galaxy')));
    assert.notEqual(rng.seedOf(SEED, 3), rng.seedOf(SEED, '3'));
    assert.equal(rng.seedOf(5, 'x'), rng.seedOf(5, 'x'));
    assert.equal(rng.seedOf(SEED), rng.hash32(SEED));
    assert.ok(Number.isInteger(rng.mix(1, 2)) && rng.mix(1, 2) >= 0 && rng.mix(1, 2) < 4294967296);
    assert.notEqual(rng.mix(1, 2), rng.mix(2, 1));
});

await check('rng.state', () => {
    const r = rng.stream(SEED, 'state');
    for (let i = 0; i < 137; i++) r.next();
    const copy = rng.fromState(r.state());
    for (let i = 0; i < 500; i++) assert.equal(r.next(), copy.next());
    assert.equal(r.state(), copy.state());
});

await check('rng.distribution', () => {
    const r = rng.stream(SEED, 'dist');
    const N = 100000;
    let sum = 0;
    for (let i = 0; i < N; i++) sum += r.next();
    assert.ok(Math.abs(sum / N - 0.5) < 0.01, 'mean ' + sum / N);
    const buckets = new Array(10).fill(0);
    for (let i = 0; i < N; i++) buckets[r.int(10)] += 1;
    for (const b of buckets) assert.ok(Math.abs(b / N - 0.1) < 0.01, 'bucket ' + b);
    let m = 0;
    let sq = 0;
    for (let i = 0; i < N; i++) { const g = r.gauss(); m += g; sq += g * g; }
    const mean = m / N;
    const sd = Math.sqrt(sq / N - mean * mean);
    assert.ok(Math.abs(mean) < 0.02, 'gauss mean ' + mean);
    assert.ok(Math.abs(sd - 1) < 0.02, 'gauss sd ' + sd);
});

await check('rng.draw-counts', () => {
    assert.equal(draws((r) => r.next()), 1);
    assert.equal(draws((r) => r.int(7)), 1);
    assert.equal(draws((r) => r.int(0)), 1);
    assert.equal(draws((r) => r.range(1, 5)), 1);
    assert.equal(draws((r) => r.irange(2, 9)), 1);
    assert.equal(draws((r) => r.chance(0.3)), 1);
    assert.equal(draws((r) => r.pick([1, 2, 3])), 1);
    assert.equal(draws((r) => r.pick([])), 0);
    assert.equal(draws((r) => r.weighted([1, 2, 3], (v) => v)), 1);
    assert.equal(draws((r) => r.weighted([1, 2, 3], () => 0)), 1);
    assert.equal(draws((r) => r.weighted([], () => 1)), 0);
    assert.equal(draws((r) => r.gauss()), 2);
    assert.equal(draws((r) => r.shuffle([1, 2, 3, 4, 5])), 4);
    assert.equal(draws((r) => r.shuffle([])), 0);
    assert.equal(draws((r) => r.shuffle([1])), 0);
    assert.equal(draws((r) => r.sample([1, 2, 3, 4, 5], 3)), 3);
    assert.equal(draws((r) => r.sample([1, 2], 9)), 2);
});

await check('rng.helpers', () => {
    const r = rng.stream(SEED, 'helpers');
    const hits = [0, 0, 0, 0];
    for (let i = 0; i < 4000; i++) hits[r.weighted([0, 1, 2, 3], () => 0)] += 1;
    for (const h of hits) assert.ok(h > 800 && h < 1200, 'uniform fallback ' + h);
    const w = [0, 0, 0];
    for (let i = 0; i < 4000; i++) w[r.weighted([0, 1, 2], (v) => [0, 1, 3][v])] += 1;
    assert.equal(w[0], 0);
    assert.ok(w[2] > w[1] * 2, 'weights ' + w);
    assert.equal(r.weighted([5, 6], () => NaN) !== undefined, true);
    const base = [1, 2, 3, 4, 5, 6, 7, 8];
    const sh = r.shuffle(base);
    deq(sh.slice().sort((a, b) => a - b), base);
    deq(base, [1, 2, 3, 4, 5, 6, 7, 8]);
    const sa = r.sample(base, 5);
    assert.equal(new Set(sa).size, 5);
    assert.ok(sa.every((v) => base.includes(v)));
    assert.equal(r.sample(base, 99).length, 8);
    assert.equal(r.pick([]), undefined);
    for (let i = 0; i < 200; i++) {
        const v = r.irange(3, 5);
        assert.ok(v >= 3 && v <= 5 && Number.isInteger(v));
        const f = r.range(2, 4);
        assert.ok(f >= 2 && f < 4);
    }
    assert.equal(r.int(-3), 0);
});

const MAX = names.MAX;
const CHARSET = /^[A-Za-z0-9' -]+$/;
const BLOCK = names.BLOCK;

function assertName(s, max, label) {
    assert.equal(typeof s, 'string', label);
    assert.ok(s.length > 0 && s.length <= max, label + ' length ' + s.length + ' ' + s);
    assert.ok(CHARSET.test(s), label + ' charset ' + s);
    assert.ok(/^[A-Z]/.test(s), label + ' first letter ' + s);
    assert.ok(s === s.trim() && !s.includes('  ') && !s.includes('--') && !s.includes("''"), label + ' shape ' + s);
    assert.ok(!/(.)\1\1/i.test(s), label + ' triple ' + s);
    const letters = s.toLowerCase().replace(/[^a-z]/g, '');
    for (const b of BLOCK) assert.ok(!letters.includes(b), label + ' blocked ' + b + ' in ' + s);
}

const PLACES = ['Quinarex Prime', 'Ixon', 'Cedxarum-482', 'Tau', 'Xaelarium Reach'];
const ARCHETYPES = ['league', 'empire', 'republic', 'technocracy', 'theocracy', 'syndicate', 'union', 'nomads', 'clans'];
const ROLES = ['trader', 'police', 'pirate', 'navy', 'hunter', 'civ', 'player'];

function everyGenerator(r, n, fn) {
    for (let i = 0; i < n; i++) fn(r, i);
}

await check('names.charset-length', () => {
    const r = rng.stream(SEED, 'names');
    everyGenerator(r, 2000, () => assertName(names.galaxy(r), MAX.galaxy, 'galaxy'));
    everyGenerator(r, 2000, () => assertName(names.system(r), MAX.system, 'system'));
    everyGenerator(r, 2000, (_, i) => assertName(names.body(r, names.system(r), i % 9), MAX.body, 'body'));
    everyGenerator(r, 2000, () => assertName(names.station(r, names.system(r)), MAX.station, 'station'));
    for (const arch of ARCHETYPES) {
        everyGenerator(r, 300, () => {
            const f = names.faction(r, arch);
            assertName(f.name, MAX.faction, 'faction');
            assert.ok(f.short.length === 3 && /^[A-Z]{3}$/.test(f.short) && f.short.length <= MAX.short, 'short ' + f.short);
            assert.ok(f.name.includes(f.root), 'root in name');
        });
    }
    assert.equal(names.faction(r, 'bogus').name.length > 0, true);
    everyGenerator(r, 2000, () => {
        const c = names.clan(r);
        assertName(c.name, MAX.clan, 'clan');
        assert.ok(/^[A-Z]{3}$/.test(c.short), 'clan short ' + c.short);
    });
    for (const s of species.LIST.map((x) => x.id).concat(['unknown'])) {
        everyGenerator(r, 2000, () => assertName(names.person(r, s), MAX.person, 'person ' + s));
    }
    for (const role of ROLES.concat(['bogus'])) {
        everyGenerator(r, 500, () => assertName(names.ship(r, role), MAX.ship, 'ship ' + role));
    }
    for (const c of goods.LIST) {
        everyGenerator(r, 60, (_, i) => assertName(names.specialty(r, c.id, PLACES[i % PLACES.length]), MAX.specialty, 'specialty ' + c.id));
    }
    assert.equal(names.CULTURES.length, 11);
    for (const c of names.CULTURES) everyGenerator(r, 2000, () => assertName(names.root(r, c), MAX.person, 'root ' + c));
    assertName(names.root(r), MAX.person, 'root default');
    assert.equal(names.roman(1), 'I');
    assert.equal(names.roman(9), 'IX');
    assert.equal(names.roman(1994), 'MCMXCIV');
    assert.equal(names.roman(4000), '4000');
    assert.equal(names.roman(0), '0');
});

function everyName(r) {
    const out = [];
    out.push(names.galaxy(r), names.system(r), names.body(r, 'Quinarex', 4), names.station(r, 'Quinarex'));
    for (const a of ARCHETYPES) out.push(JSON.stringify(names.faction(r, a)));
    out.push(JSON.stringify(names.clan(r)));
    for (const s of species.LIST) out.push(names.person(r, s.id));
    for (const role of ROLES) out.push(names.ship(r, role));
    out.push(names.specialty(r, 'ore', 'Quinarex'), names.specialty(r, 'gems', 'Quinarex'));
    for (const c of names.CULTURES) out.push(names.root(r, c));
    return out.join('|');
}

await check('names.determinism', () => {
    for (let k = 0; k < 20; k++) {
        const seedLabel = 'det' + k;
        assert.equal(everyName(rng.stream(SEED, seedLabel)), everyName(rng.stream(SEED, seedLabel)));
    }
    assert.notEqual(everyName(rng.stream(SEED, 'a')), everyName(rng.stream(SEED, 'b')));
    const r = rng.stream(SEED, 'det-state');
    everyName(r);
    const copy = rng.fromState(r.state());
    assert.equal(everyName(r), everyName(copy));
});

await check('names.unique', () => {
    const r = rng.stream(SEED, 'unique');
    const used = new Set();
    const seen = [];
    for (let i = 0; i < 400; i++) {
        const n = names.unique(() => names.system(r), used, 8, MAX.system);
        assertName(n, MAX.system, 'unique system');
        seen.push(n.toLowerCase());
    }
    assert.equal(new Set(seen).size, 400);
    assert.equal(used.size, 400);
    const forced = new Set();
    const got = [];
    for (let i = 0; i < 5; i++) got.push(names.unique(() => 'Abc', forced, 3, 12));
    deq(got, ['Abc', 'Abc II', 'Abc III', 'Abc IV', 'Abc V']);
    const tight = new Set();
    const cut = [];
    for (let i = 0; i < 4; i++) cut.push(names.unique(() => 'Abcdefgh', tight, 2, 10));
    assert.ok(cut.every((n) => n.length <= 10), cut.join());
    assert.equal(new Set(cut).size, 4);
    const dflt = new Set();
    const d = [];
    for (let i = 0; i < 3; i++) d.push(names.unique(() => 'Abcdefghijkl', dflt, 2));
    assert.ok(d.every((n) => n.length <= MAX.system), d.join());
    assert.equal(new Set(d).size, 3);
    const kind = new Set();
    const k = [];
    for (let i = 0; i < 3; i++) k.push(names.unique(() => 'Abcdefghijklmnop', kind, 2, 'station'));
    assert.ok(k.every((n) => n.length <= MAX.station), k.join());
});

await check('names.blocklist', () => {
    assert.equal(BLOCK.length, 24);
    assert.ok(Object.isFrozen(BLOCK));
    const r = rng.stream(SEED, 'block');
    let n = 0;
    while (n < 20000) {
        for (const part of everyName(r).split('|')) {
            const letters = part.toLowerCase().replace(/[^a-z]/g, '');
            for (const b of BLOCK) assert.ok(!letters.includes(b), b + ' in ' + part);
            n += 1;
        }
    }
});

await check('goods.catalogue', () => {
    assert.equal(goods.LIST.length, 36);
    deq(goods.CATEGORIES, ['basics', 'raw', 'refined', 'manufactured', 'luxury', 'hightech', 'restricted', 'illegal']);
    assert.equal(goods.ECONOMIES.length, 11);
    goods.LIST.forEach((c, i) => {
        deq(Array.from(c.icon), ['goods-' + (1 + Math.floor(i / 6)), i % 6], c.id);
        assert.ok(goods.CATEGORIES.includes(c.cat), c.id);
        assert.ok(c.base > 0 && c.vol > 0 && c.vol < 1 && c.techMin >= 0 && c.techMin <= 9, c.id);
        const want = c.cat === 'restricted' ? 'restricted' : (c.cat === 'illegal' ? 'illegal' : 'legal');
        assert.equal(c.legal, want, c.id);
        assert.equal(goods.get(c.id), c);
        assert.equal(goods.BY_ID[c.id], c);
        assert.equal(goods.nameKey(c.id), 'startrader.goods.' + c.id + '.name');
    });
    deq(goods.LIST.slice(0, 3).map((c) => c.id), ['water', 'grain', 'protein']);
    assert.equal(goods.LIST[35].id, 'forbidden_relics');
    const byBase = goods.LIST.slice().sort((a, b) => a.base - b.base);
    assert.equal(byBase[0].id, 'water');
    assert.equal(byBase[35].id, 'antimatter');
    assert.equal(goods.get('nope'), null);
    assert.equal(goods.bias('nope', 'agri'), 0);
    assert.equal(goods.bias('water', 'agri'), -2);
    assert.equal(goods.bias('water', 'refinery'), 2);
    assert.equal(goods.byCategory('illegal').length, 3);
    assert.equal(goods.byCategory('restricted').length, 3);
});

await check('goods.routes', () => {
    for (const c of goods.LIST) {
        const p = Object.keys(c.prod);
        const k = Object.keys(c.cons);
        assert.ok(p.length > 0 && k.length > 0, c.id + ' empty');
        deq(p.filter((e) => k.includes(e)), [], c.id + ' overlap');
        for (const e of p.concat(k)) assert.ok(goods.ECONOMIES.includes(e), c.id + ' economy ' + e);
        for (const w of Object.values(c.prod).concat(Object.values(c.cons))) assert.ok(w >= 1 && w <= 3 && Number.isInteger(w));
        for (const e of goods.ECONOMIES) assert.ok(Math.abs(goods.bias(c.id, e)) <= 3);
    }
    for (const e of goods.ECONOMIES) {
        const exports = goods.LIST.filter((c) => c.prod[e] > 0);
        const wanted = exports.filter((c) => Object.keys(c.cons).some((o) => o !== e && c.cons[o] >= 2));
        assert.ok(wanted.length >= 1, e + ' has no export that others want');
        const imports = goods.LIST.filter((c) => c.cons[e] >= 2);
        assert.ok(imports.length >= 3, e + ' imports ' + imports.length);
    }
});

const HULL_IDS = ['sparrow', 'mule', 'drifter', 'packhorse', 'caravel', 'leviathan', 'argosy', 'stiletto', 'wasp',
    'corsair', 'marauder', 'lancer', 'warden', 'bastion'];

const LIVERY = {
    sparrow: { a: '#d8d4c8', b: '#e0752d', glow: '#ffb060' },
    mule: { a: '#c9b48a', b: '#3d6e8c', glow: '#ffc070' },
    drifter: { a: '#2b2f3a', b: '#d94f8a', glow: '#ff6fd0' },
    packhorse: { a: '#b7b9b0', b: '#e2b02e', glow: '#ffd080' },
    caravel: { a: '#e6dfcf', b: '#2f7d5b', glow: '#9effc0' },
    leviathan: { a: '#8e8a7c', b: '#c4462d', glow: '#ff9050' },
    argosy: { a: '#efe6d2', b: '#b8862b', glow: '#ffe0a0' },
    stiletto: { a: '#f2f0ea', b: '#2c5fa8', glow: '#8fd0ff' },
    wasp: { a: '#c7c2b0', b: '#d8322a', glow: '#ff7050' },
    corsair: { a: '#2a2622', b: '#c8302a', glow: '#ff4030' },
    marauder: { a: '#3b3530', b: '#e0a020', glow: '#ff6020' },
    lancer: { a: '#e8e8e8', b: '#1f4fa0', glow: '#60a0ff' },
    warden: { a: '#d0d4d8', b: '#1f4fa0', glow: '#60a0ff' },
    bastion: { a: '#a8adb4', b: '#28334a', glow: '#80b0ff' }
};

await check('hulls.catalogue', () => {
    deq(hulls.LIST.map((h) => h.id), HULL_IDS);
    const cargo = [10, 28, 18, 55, 45, 130, 220, 16, 4, 14, 36, 6, 20, 40];
    const radius = [9, 14, 13, 22, 20, 42, 50, 16, 9, 15, 28, 11, 24, 60];
    hulls.LIST.forEach((h, i) => {
        assert.equal(h.cargo, cargo[i], h.id + ' cargo');
        assert.equal(h.radius, radius[i], h.id + ' radius');
        assert.ok(h.size >= 1 && h.size <= 4, h.id);
        assert.ok(h.speed >= 90 && h.speed <= 260, h.id + ' speed');
        deq(h.livery, LIVERY[h.id], h.id + ' livery');
        assert.ok(['any', 'shady', 'faction'].includes(h.sale), h.id);
        assert.ok(h.yardTier >= 1 && h.yardTier <= 3, h.id);
        assert.ok(h.npcRoles.length >= 1, h.id);
        assert.equal(h.repMin > 0, ['lancer', 'warden', 'bastion'].includes(h.id), h.id + ' repMin');
        assert.equal(h.sale === 'faction', h.repMin > 0, h.id + ' sale');
        assert.equal(hulls.get(h.id), h);
        assert.ok(Math.abs(h.fuelRate * 100 - Math.round(h.fuelRate * 100)) < 1e-9);
    });
    assert.equal(hulls.get('sparrow').price, 1500);
    assert.equal(hulls.get('argosy').price, 4500000);
    assert.equal(hulls.get('bastion').price, 9000000);
    assert.equal(hulls.get('drifter').hidden, 6);
    assert.equal(hulls.get('nope'), null);
    assert.equal(hulls.get('wasp').turn, 3.4);
    const slots = { sparrow: [1, 0, 0, 2], leviathan: [1, 1, 2, 5], bastion: [4, 3, 4, 7], caravel: [3, 1, 1, 4] };
    for (const [id, s] of Object.entries(slots)) {
        const h = hulls.get(id);
        deq([h.slots.primary, h.slots.secondary, h.slots.turret, h.slots.utility], s, id);
    }
    assert.equal(hulls.RULES.tankHops, 2);
    assert.equal(hulls.RULES.rangeMin, 60);
    assert.equal(hulls.RULES.rangeMax, 220);
    assert.equal(hulls.RULES.cargoMass, 0.5);
    assert.equal(hulls.roleKey('mule'), 'startrader.hull.mule.role');
});

await check('hulls.rankMin', () => {
    const want = { leviathan: ['trade', 4], argosy: ['trade', 6], marauder: ['combat', 3], warden: ['combat', 5], bastion: ['combat', 7] };
    for (const h of hulls.LIST) {
        if (want[h.id]) deq(h.rankMin, { kind: want[h.id][0], index: want[h.id][1] }, h.id);
        else assert.equal(h.rankMin, null, h.id + ' has no rank gate');
        deepFrozen(h, 'hull ' + h.id);
    }
});

// The contract's printed listPrice column disagrees with "hull price plus the fit0 item prices" for 7 hulls;
// the rule's own definition is what is pinned here (see the work package report).
const LIST_PRICE = { sparrow: 2400, mule: 14900, drifter: 39800, packhorse: 77400, caravel: 180300,
    leviathan: 659400, argosy: 4563000, stiletto: 276400, wasp: 32300, corsair: 72300, marauder: 501300,
    lancer: 166900, warden: 595300, bastion: 9341000 };

await check('hulls.fit0', () => {
    for (const h of hulls.LIST) {
        let price = h.price;
        const counts = {};
        const groups = {};
        for (const slot of equipment.SLOTS) {
            assert.equal(h.fit0[slot].length, h.slots[slot], h.id + ' ' + slot + ' length');
            for (const itemId of h.fit0[slot]) {
                if (itemId === null) continue;
                const item = equipment.get(itemId);
                assert.ok(item, h.id + ' unknown ' + itemId);
                assert.equal(item.slot, slot, h.id + ' ' + itemId + ' slot');
                price += item.price;
                counts[itemId] = (counts[itemId] || 0) + 1;
                if (item.group) groups[item.group] = (groups[item.group] || 0) + 1;
                assert.ok(counts[itemId] <= item.max, h.id + ' max ' + itemId);
            }
        }
        for (const [g, n] of Object.entries(groups)) assert.equal(n, 1, h.id + ' group ' + g);
        assert.equal(hulls.listPrice(h.id), price, h.id);
        assert.equal(hulls.listPrice(h.id), LIST_PRICE[h.id], h.id + ' pinned');
    }
    assert.equal(hulls.listPrice('nope'), 0);
    deq(Array.from(hulls.get('stiletto').fit0.utility), ['shield_1', 'jump_drive_1', null, null]);
    deq(Array.from(hulls.get('sparrow').fit0.utility), [null, null]);
});

// [fuel, 2 * range * fuelRate rounded to 0.1] for no drive, jump_drive_1, _2, _3 (ST.hulls rule 8).
const FUEL_TABLE = {
    sparrow: [[14, 14.0], [18, 18.0], [24, 23.0], [32, 30.0]],
    mule: [[22, 16.9], [26, 22.1], [32, 28.6], [40, 37.7]],
    drifter: [[20, 16.2], [24, 19.8], [30, 24.3], [38, 30.6]],
    packhorse: [[30, 21.0], [34, 27.0], [40, 34.5], [48, 45.0]],
    caravel: [[34, 23.8], [38, 29.4], [44, 36.4], [52, 46.2]],
    leviathan: [[50, 26.4], [54, 35.2], [60, 46.2], [68, 61.6]],
    argosy: [[80, 40.0], [84, 50.0], [90, 62.5], [98, 80.0]],
    stiletto: [[40, 22.4], [44, 25.6], [50, 29.6], [58, 35.2]],
    wasp: [[12, 12.0], [16, 16.0], [22, 21.0], [30, 28.0]],
    corsair: [[20, 18.7], [24, 23.1], [30, 28.6], [38, 36.3]],
    marauder: [[36, 22.5], [40, 28.5], [46, 36.0], [54, 46.5]],
    lancer: [[18, 16.0], [22, 20.0], [28, 25.0], [36, 32.0]],
    warden: [[36, 23.8], [40, 29.4], [46, 36.4], [54, 46.2]],
    bastion: [[90, 54.0], [94, 66.0], [100, 81.0], [108, 102.0]]
};

await check('fuel.jump-invariant', () => {
    const drives = [[], ['jump_drive_1'], ['jump_drive_2'], ['jump_drive_3']];
    let cells = 0;
    for (const h of hulls.LIST) {
        drives.forEach((drive, di) => {
            const f = fittedFuelRange(ST, h.id, drive);
            const bound = hulls.RULES.tankHops * f.range * f.fuelRate;
            assert.ok(f.fuel >= bound - 1e-6, h.id + ' drive ' + di + ' tank ' + f.fuel + ' < ' + bound);
            assert.ok(f.range >= hulls.RULES.rangeMin && f.range <= hulls.RULES.rangeMax, h.id + ' range ' + f.range);
            const [wantFuel, wantBound] = FUEL_TABLE[h.id][di];
            assert.equal(f.fuel, wantFuel, h.id + ' fuel');
            assert.ok(Math.abs(bound - wantBound) < 0.051, h.id + ' bound ' + bound + ' vs ' + wantBound);
            assert.equal(f.fuelRate, h.fuelRate);
            cells += 1;
            if (ST.ships && ST.ships.stats) {
                const ship = ST.ships.create(h.id, {});
                ship.fit.utility = ship.fit.utility.map(() => null);
                if (drive.length) ship.fit.utility[0] = drive[0];
                const s = ST.ships.stats(ship);
                assert.equal(s.fuel, f.fuel, h.id + ' ships.stats fuel');
                assert.equal(s.range, f.range, h.id + ' ships.stats range');
                assert.equal(s.fuelRate, f.fuelRate, h.id + ' ships.stats fuelRate');
            }
        });
    }
    assert.equal(cells, 56);
    assert.equal(fittedFuelRange(ST, 'wasp', []).range, 60);
    assert.equal(fittedFuelRange(ST, 'stiletto', ['jump_drive_3']).range, 220);
});

await check('fuel.only-jump-items', () => {
    for (const item of equipment.LIST) {
        const keys = Object.keys(item.stats);
        assert.ok(!keys.includes('fuelRate'), item.id + ' fuelRate');
        if (item.group !== 'jump') {
            assert.ok(!keys.includes('range') && !keys.includes('fuel'), item.id + ' range/fuel outside jump group');
        } else {
            assert.ok(item.stats.range > 0 && item.stats.fuel > 0, item.id);
            assert.ok(item.stats.fuel >= 2 * item.stats.range * 0.10 - 1e-6, item.id + ' drive tank margin');
        }
    }
    assert.ok(!('fuelRate' in equipment.STAT_KEYS));
});

await check('equipment.catalogue', () => {
    assert.equal(equipment.LIST.length, 46);
    const slotCounts = { primary: 7, secondary: 5, turret: 2, utility: 32 };
    for (const [s, n] of Object.entries(slotCounts)) assert.equal(equipment.forSlot(s).length, n, s);
    deq(equipment.forSlot('secondary').map((i) => i.id), ['seeker_missile', 'torpedo', 'emp_missile', 'mine', 'brood_rack']);
    deq(equipment.forSlot('turret').map((i) => i.id), ['gun_turret', 'point_defence']);
    deq(Array.from(equipment.SLOTS), ['primary', 'secondary', 'turret', 'utility']);
    const icons = new Set();
    let order = [];
    for (const item of equipment.LIST) {
        const key = item.icon.join(':');
        assert.ok(!icons.has(key), 'duplicate icon ' + key);
        icons.add(key);
        order.push(item.icon);
        assert.equal(equipment.get(item.id), item);
        assert.ok(item.tier >= 1 && item.tier <= 3 && item.mass > 0 && item.techMin >= 0, item.id);
        // only the trophies of the legends have no price
        assert.ok(item.unique ? item.price === 0 && item.max === 1 : item.price > 0, item.id + ' price');
        assert.ok(item.max >= 1);
    }
    for (const s of Object.values(equipment.SERVICES)) icons.add(s.icon.join(':'));
    assert.equal(icons.size, 49);
    deq(equipment.LIST.filter((i) => i.unique).map((i) => i.id), ['kettle_core', 'ram_prow', 'brood_rack', 'storm_coil', 'porcelain_drone', 'abbots_lantern']);
    let expected = 0;
    for (const item of equipment.LIST) {
        if (expected === 39) expected += 3; // the last three frames of sheet 7 belong to the services
        assert.equal(item.icon[0], 'equip-' + (1 + Math.floor(expected / 6)), item.id + ' sheet');
        assert.equal(item.icon[1], expected % 6, item.id + ' frame');
        expected += 1;
    }
    deq(Array.from(equipment.SERVICES.gate_pass.icon), ['equip-7', 3]);
    deq(Array.from(equipment.SERVICES.paint_job.icon), ['equip-7', 4]);
    deq(Array.from(equipment.SERVICES.repair_kit.icon), ['equip-7', 5]);
    assert.equal(equipment.SERVICES.paint_job.nameKey, 'startrader.service.paint_job.name');
    assert.equal(equipment.get('cargo_rack').max, 4);
    assert.equal(equipment.get('hidden_compartment').max, 2);
    assert.equal(equipment.get('jump_drive_2').group, 'jump');
    assert.equal(equipment.get('nope'), null);
    assert.equal(equipment.RULES.maxMinesPerOwner, 8);
    assert.equal(equipment.RULES.ionDisableFrac, 0.5);
});

await check('equipment.weapons', () => {
    let weapons = 0;
    for (const item of equipment.LIST) {
        const w = item.weapon;
        if (!['primary', 'secondary', 'turret'].includes(item.slot)) {
            assert.equal(w, null, item.id + ' non-weapon');
            continue;
        }
        weapons += 1;
        assert.ok(w, item.id);
        for (const k of ['dmg', 'ion', 'rate', 'speed', 'range', 'energy', 'arc', 'ammo', 'ammoPrice', 'homing', 'blast']) {
            assert.ok(Number.isFinite(w[k]) && w[k] >= 0, item.id + ' ' + k);
        }
        assert.ok(['bolt', 'beam', 'missile', 'mine'].includes(w.kind), item.id);
        assert.ok(/^#[0-9a-f]{6}$/.test(w.color), item.id + ' colour');
        if (w.kind !== 'mine') assert.ok(w.range >= 250 && w.range <= 900, item.id + ' range ' + w.range);
        const ammo = w.kind === 'missile' || w.kind === 'mine';
        assert.equal(w.ammo > 0 && w.ammoPrice > 0, ammo, item.id + ' ammo');
        if (!ammo) assert.ok(w.ammo === 0 && w.ammoPrice === 0, item.id);
        if (w.kind === 'beam') assert.ok(w.rate === 0 && w.speed === 0);
        if (item.slot === 'turret') assert.ok(w.arc >= Math.PI, item.id + ' turret arc');
    }
    assert.equal(weapons, 14);
    assert.equal(equipment.get('mine').weapon.range, 70);
    assert.equal(equipment.get('railgun').weapon.speed, 1600);
    assert.equal(equipment.get('torpedo').weapon.blast, 60);
    assert.equal(equipment.get('flak_cannon').weapon.blast, 60);
    assert.equal(equipment.get('flak_cannon').weapon.range, 380);
    assert.equal(equipment.get('railgun').weapon.dmg, 68);
    assert.equal(equipment.get('mine').weapon.ammo, 8);
    assert.deepEqual(['flak_cannon', 'railgun', 'mine'].map((id) => equipment.get(id).price), [3000, 30000, 8000]);
    assert.equal(equipment.get('seeker_missile').weapon.ammo, 8);
});

await check('ships.energyBudget', () => {
    assert.equal(hulls.RULES.energyRegenFrac, 0.14);
    const wasp = ST.ships.energyBudget(ST.ships.stats(ST.ships.create('wasp')));
    assert.deepEqual([wasp.use, wasp.regen, wasp.net], [24, 19.6, -4.4]);
    const none = ST.ships.energyBudget(null);
    assert.deepEqual([none.use, none.regen, none.net], [0, 0, 0]);
    const mar = ST.ships.create('marauder');
    assert.deepEqual(Array.from(hulls.get('marauder').fit0.secondary), ['seeker_missile', 'mine']);
    assert.ok(ST.ships.energyBudget(ST.ships.stats(mar)).use > 0);
});

await check('equipment.stats', () => {
    const kinds = Object.values(equipment.STAT_KEYS);
    assert.equal(kinds.filter((k) => k === 'add').length, 14);
    assert.equal(kinds.filter((k) => k === 'mul').length, 7);
    assert.equal(kinds.filter((k) => k === 'max').length, 13);
    for (const item of equipment.LIST) {
        for (const [k, v] of Object.entries(item.stats)) {
            assert.ok(equipment.STAT_KEYS[k], item.id + ' unknown stat ' + k);
            assert.ok(Number.isFinite(v), item.id + ' ' + k);
            if (equipment.STAT_KEYS[k] === 'mul') assert.ok(v > 0, item.id + ' mul ' + k);
        }
    }
    assert.equal(equipment.get('point_defence').stats.pd, 1);
    assert.equal(equipment.get('engine_3').stats.turnMul, 1.1);
    assert.equal(equipment.get('shield_3').stats.shield, 360);
});

await check('species.catalogue', () => {
    assert.equal(species.LIST.length, 10);
    const ids = Object.keys(species.CHARACTERS);
    assert.equal(ids.length, 40);
    assert.equal(new Set(ids).size, 40);
    const roleCount = {};
    let listed = 0;
    for (const s of species.LIST) {
        assert.equal(s.culture, s.id);
        assert.equal(s.nameKey, 'startrader.species.' + s.id + '.name');
        assert.ok(s.weight > 0 && s.voice.pitch > 0 && s.voice.rate > 0);
        for (const [role, list] of Object.entries(s.portraitRoles)) {
            assert.ok(species.ROLES.includes(role), role);
            for (const charId of list) {
                listed += 1;
                const m = /^([a-z])-([a-z]+)-(\d+)$/.exec(charId);
                assert.ok(m, charId);
                assert.equal(m[1], species.ROLE_PREFIX[role], charId + ' prefix');
                assert.equal(m[2], s.id, charId + ' species');
                deq(JSON.parse(JSON.stringify(species.CHARACTERS[charId])), { species: s.id, role });
                assert.equal(species.sheetOf(charId), 'char-' + charId);
                roleCount[role] = (roleCount[role] || 0) + 1;
            }
        }
    }
    assert.equal(listed, 40);
    for (const role of species.ROLES) assert.ok(roleCount[role] >= 1, role + ' has no character');
    assert.equal(species.MOODS.length, 4);
    assert.equal(species.ROLES.length, 8);
    deq(Object.keys(species.ROLE_PREFIX).sort(), species.ROLES.slice().sort());
});

await check('species.pickChar', () => {
    const r1 = rng.stream(SEED, 'pick');
    assert.equal(draws((r) => { species.pickChar(r, 'merchant', 'human', 'agri'); }), 1);
    const direct = species.pickChar(r1, 'merchant', 'saurid', 'agri');
    assert.equal(direct.species, 'saurid');
    assert.ok(['m-saurid-1', 'm-saurid-2'].includes(direct.char));
    assert.equal(draws((r) => { species.pickChar(r, 'bartender', 'saurid', 'agri'); }), 2);
    assert.equal(draws((r) => { species.pickChar(r, 'merchant', undefined, 'agri'); }), 2);
    const r2 = rng.stream(SEED, 'pick2');
    const seen = new Set();
    for (let i = 0; i < 400; i++) {
        const p = species.pickChar(r2, 'bartender', 'saurid', 'tourism');
        assert.equal(species.CHARACTERS[p.char].species, p.species, 'species follows portrait');
        assert.equal(species.CHARACTERS[p.char].role, 'bartender');
        assert.notEqual(p.species, 'saurid');
        seen.add(p.species);
    }
    deq(Array.from(seen).sort(), ['human', 'myrr', 'ossari']);
    const fallback = species.pickChar(rng.stream(SEED, 'pick3'), 'wizard', 'human');
    assert.equal(species.CHARACTERS[fallback.char].role, 'merchant');
    const counts = {};
    const r3 = rng.stream(SEED, 'pick4');
    for (let i = 0; i < 6000; i++) {
        const p = species.pickChar(r3, 'merchant', null, 'trade_hub');
        counts[p.species] = (counts[p.species] || 0) + 1;
    }
    assert.ok(counts.aveni > counts.chitari, 'econBias lifts aveni at trade hubs');
});

await check('species.tempers', () => {
    deq(Array.from(species.TEMPERS), ['generous', 'greedy', 'shrewd', 'naive', 'hothead', 'jovial']);
    for (const t of species.TEMPERS) {
        const info = species.TEMPER_INFO[t];
        assert.ok(info, t);
        for (const k of ['spread', 'haggleWin', 'haggleInsult', 'bluff', 'aggression', 'mood0']) {
            assert.ok(Number.isFinite(info[k]), t + ' ' + k);
        }
        assert.ok(info.haggleWin + info.haggleInsult < 1, t);
        assert.ok(info.aggression >= 0 && info.aggression <= 1);
        assert.ok(info.mood0 >= -1 && info.mood0 <= 1);
        assert.equal(species.temperKey(t), 'startrader.temper.' + t);
    }
    assert.equal(species.TEMPER_INFO.hothead.aggression, 0.7);
    assert.equal(species.TEMPER_INFO.naive.bluff, 0.25);
});

await check('catalogue.frozen', () => {
    deepFrozen(goods.LIST, 'goods.LIST');
    deepFrozen(hulls.LIST, 'hulls.LIST');
    deepFrozen(equipment.LIST, 'equipment.LIST');
    deepFrozen(species.LIST, 'species.LIST');
    deepFrozen(species.CHARACTERS, 'species.CHARACTERS');
    deepFrozen(hulls.RULES, 'hulls.RULES');
    deepFrozen(equipment.RULES, 'equipment.RULES');
    deepFrozen(equipment.STAT_KEYS, 'equipment.STAT_KEYS');
    deepFrozen(species.TEMPER_INFO, 'species.TEMPER_INFO');
    assert.ok(Object.isFrozen(goods.BY_ID) && Object.isFrozen(hulls.BY_ID) && Object.isFrozen(equipment.BY_ID));
    assert.throws(() => { 'use strict'; hulls.LIST[0].price = 1; }, TypeError);
    assertJsonSafe(hulls.LIST, 'hulls');
    assertJsonSafe(goods.LIST, 'goods');
    assertJsonSafe(equipment.LIST, 'equipment');
    assertJsonSafe(species.LIST, 'species');
});

await check('keys.fragment', () => {
    const frag = readFragment('a');
    const keys = Object.keys(frag);
    for (const k of keys) {
        assert.ok(k.startsWith('startrader.'), k);
        assert.ok(typeof frag[k] === 'string' && frag[k].trim().length > 0, 'empty ' + k);
        if (k.endsWith('.desc')) assert.ok(frag[k].length <= 160, 'desc too long ' + k);
    }
    const need = [];
    for (const c of goods.LIST) need.push(goods.nameKey(c.id), goods.descKey(c.id));
    for (const c of goods.CATEGORIES) need.push(goods.catKey(c));
    for (const e of goods.ECONOMIES) need.push(goods.econKey(e));
    for (const l of ['legal', 'restricted', 'illegal']) need.push('startrader.legal.' + l);
    for (const h of hulls.LIST) need.push(hulls.nameKey(h.id), hulls.descKey(h.id), hulls.roleKey(h.id));
    for (const i of equipment.LIST) need.push(equipment.nameKey(i.id), equipment.descKey(i.id));
    for (const s of Object.values(equipment.SERVICES)) need.push(s.nameKey);
    for (const s of equipment.SLOTS) need.push('startrader.slot.' + s);
    for (const k of Object.keys(equipment.STAT_KEYS)) need.push('startrader.stat.' + k);
    for (const k of ['speed', 'accel', 'turn', 'mass', 'dps', 'slots', 'tech']) need.push('startrader.stat.' + k);
    for (const s of species.LIST) need.push(s.nameKey, 'startrader.species.' + s.id + '.desc');
    for (const t of species.TEMPERS) need.push(species.temperKey(t), species.temperKey(t) + '.desc');
    for (const r of species.ROLES) need.push('startrader.role.' + r);
    for (const m of species.MOODS) need.push('startrader.mood.' + m);
    for (const k of [...Object.keys(equipment.STAT_KEYS), 'speed', 'accel', 'turn', 'mass', 'dps', 'slots', 'tech']) need.push('startrader.statinfo.' + k);
    need.push('startrader.yard.energy_budget');
    const missing = need.filter((k) => !(k in frag));
    deq(missing, []);
    assert.equal(new Set(need).size, need.length, 'duplicate expected keys');
    assert.equal(keys.length, need.length, 'a.json has keys nobody asks for');
    const wanted = need.slice();
    deq(keys, wanted, 'keys are in the order they are introduced');
    // jump drives mention both effects
    for (const id of ['jump_drive_1', 'jump_drive_2', 'jump_drive_3']) {
        const d = frag[equipment.descKey(id)].toLowerCase();
        assert.ok(d.includes('jump') && d.includes('tank'), id);
    }
});

await check('registry.hulls-saleok', () => {
    assert.equal(typeof hulls.saleOk, 'function');
    const calm = { government: 'democracy', services: { blackMarket: false } };
    const rough = { government: 'anarchy', services: { blackMarket: false } };
    const pirate = { government: 'pirate', services: {} };
    const shadyDock = { government: 'corporate', services: { blackMarket: true } };
    assert.equal(hulls.saleOk('any', calm, null), true);
    assert.equal(hulls.saleOk('shady', calm, null), false);
    assert.equal(hulls.saleOk('shady', rough, null), true);
    assert.equal(hulls.saleOk('shady', pirate, null), true);
    assert.equal(hulls.saleOk('shady', shadyDock, null), true);
    assert.equal(hulls.saleOk('faction', calm, 'g27-f0'), true);
    assert.equal(hulls.saleOk('faction', calm, null), false);
    assert.equal(hulls.saleOk('faction', rough, 'g27-f0'), false);
    assert.equal(hulls.saleOk('faction', pirate, 'g27-f0'), false);
    deq(hulls.get('lancer').npcRoles, ['police', 'navy']);
    for (const h of hulls.LIST) {
        assert.ok(/^#[0-9a-f]{6}$/.test(h.livery.a) && /^#[0-9a-f]{6}$/.test(h.livery.b) && /^#[0-9a-f]{6}$/.test(h.livery.glow), h.id + ' livery');
    }
});

await check('registry.equipment-additions', () => {
    assert.equal(equipment.RULES.ecmRange, 400);
    for (const item of equipment.LIST) {
        if (item.weapon) assert.equal(item.weapon.pd, item.id === 'point_defence', item.id + ' pd');
    }
    deq(Object.keys(equipment.get('pulse_laser').weapon).sort(),
        ['ammo', 'ammoPrice', 'arc', 'blast', 'color', 'dmg', 'energy', 'homing', 'ion', 'kind', 'pd', 'range', 'rate', 'speed']);
    assert.equal(fittedFuelRange(ST, 'sparrow', []).fuel, 14);
});

// damaged saves: a file without a place to continue from is broken in the slot list, every save the game writes is not
await check('save.slots-damaged-no-dock', () => {
    const W = loadCore([], { need: ['core', 'rng', 'names', 'data-goods', 'data-hulls', 'data-equipment', 'data-species', 'galaxy', 'ships', 'economy', 'economy-trade', 'events', 'npc', 'player', 'player-services', 'world', 'save-clamp', 'save'] });
    const world = () => jsonClone(W.world.create({ seed: SEED, scenario: 'trader', name: 'Tester' }));
    const store = fakeStorage();
    const key = (slot) => 'aurago.desktop.startrader.save.' + slot + '.v1';
    const row = (slot) => W.save.slots(store).find((x) => x.slot === slot);
    // a good save at a dock
    assert.equal(W.save.write(store, '1', world(), { now: 1 }).ok, true);
    assert.equal(row('1').exists, true);
    assert.notEqual(row('1').broken, true, 'a docked save is good');
    // a hub state saved on close after a flight (the launch flags stay in the world) and a hard career saved before the launch
    const closed = world();
    closed.flags.launchFrom = closed.loc.dock;
    closed.flags.lastDock = closed.loc.dock;
    assert.equal(W.save.write(store, '2', closed, { now: 2 }).ok, true);
    assert.notEqual(row('2').broken, true, 'the hub state saved on close is good');
    const hard = world();
    hard.settings.difficulty = 'hard';
    hard.flags.inFlight = true;
    assert.equal(W.save.write(store, 'auto', hard, { now: 3 }).ok, true);
    assert.notEqual(row('auto').broken, true, 'a hard save made at the moment of the launch is good');
    // writing refuses a world in flight, so no good file lacks a dock
    const flying = world();
    flying.loc.dock = null;
    assert.equal(W.save.write(store, '3', flying).reason, 'in_flight');
    assert.equal(row('3').exists, false);
    // a file whose world has no dock, with the stale launch flag (the clamp cannot find a place)
    const damaged = (mutate) => {
        const file = JSON.parse(store.get(key('1')));
        mutate(file.world);
        return JSON.stringify(file);
    };
    store.set(key('3'), damaged((w) => { w.loc.dock = null; w.flags.launchFrom = w.flags.launchFrom || 'x'; }));
    assert.equal(row('3').exists, true);
    assert.equal(row('3').broken, true, 'no dock and no way to find one: the slot is broken');
    assert.equal(W.save.read(store, '3').ok === true && !W.save.read(store, '3').world.loc.dock, true, 'the load would fail the same way');
    // the same file as a stale entry of an older index (matching size) is judged anew
    const text = store.get(key('3'));
    store.set('aurago.desktop.startrader.saves.v1', JSON.stringify({ v: 1, slots: { 3: { slot: '3', exists: true, bytes: text.length, savedAt: 4, name: 'Tester' } } }));
    assert.equal(row('3').broken, true, 'an older index entry does not hide the damage');
    // no dock but no launch flag: the clamp puts the player at the first dock, the save is good
    store.set(key('2'), damaged((w) => { w.loc.dock = null; delete w.flags.launchFrom; }));
    assert.notEqual(row('2').broken, true, 'a file the clamp can repair is good');
    // a dock of another system with the launch flag cannot be repaired either
    store.set(key('2'), damaged((w) => { w.loc.dock = 'g0-s999-b0'; w.flags.launchFrom = 'x'; }));
    assert.equal(row('2').broken, true);
    // the pick for Continue skips the broken slots: only good slots are offered
    const good = W.save.slots(store).filter((x) => x.exists && !x.broken).map((x) => x.slot);
    assert.deepEqual(jsonClone(good).sort(), ['1', 'auto']);
});

summary();
