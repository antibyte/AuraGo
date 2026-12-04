// AuraSaga kit suite: namespace, util helpers, rng streams, module list, static core scan and sandbox guard.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT_DIR, APP_DIR, MODULES, loadCore, check, summary, scanCore, readJson } from './aura-saga-test-kit.mjs';

const SG = loadCore(['core', 'rng']);
const j = (v) => JSON.parse(JSON.stringify(v));

const EXPECTED_MODULES = ['core', 'rng', 'pack-schema', 'pack', 'rules', 'text', 'world', 'state', 'dialogue',
    'commands', 'engine', 'triggers', 'lexicon', 'parser', 'director', 'ai-validate', 'save-core'];

await check('namespace constants', () => {
    assert.equal(SG.VERSION, 1);
    assert.equal(SG.PACK_FORMAT, 1);
    assert.equal(SG.APP_ID, 'aura-saga');
    assert.equal(SG.STORAGE_PREFIX, 'aurago.desktop.aura-saga.');
    assert.deepEqual(j(SG.DIRS), ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw', 'up', 'down', 'in', 'out']);
    assert.deepEqual(j(SG.BASE_VERBS), ['look', 'take', 'use', 'talk', 'give']);
});

await check('util.clamp', () => {
    const { clamp } = SG.util;
    assert.equal(clamp(5, 0, 3), 3);
    assert.equal(clamp(-2, 0, 3), 0);
    assert.equal(clamp(2, 0, 3), 2);
});

await check('util.clone is deep', () => {
    const src = { a: [1, { b: 2 }] };
    const copy = SG.util.clone(src);
    copy.a[1].b = 9;
    assert.equal(src.a[1].b, 2);
    assert.deepEqual(j(copy), { a: [1, { b: 9 }] });
});

await check('util.plainLine makes one clean line', () => {
    const { plainLine } = SG.util;
    const lf = String.fromCharCode(10);
    const raw = 'a' + lf + lf + 'b' + String.fromCharCode(0) + ' {meter:x} [[word:a.b]] ' + String.fromCharCode(0x202e) + 'c';
    assert.equal(plainLine(raw, 100), 'a b meter:x word:a.b c');
    const emoji = String.fromCodePoint(0x1f600);
    assert.equal(plainLine('ab' + emoji + 'cd', 3), 'ab' + emoji);
    assert.equal(plainLine(42, 5), '');
});

await check('util.isId and isObj', () => {
    const { isId, isObj } = SG.util;
    assert.equal(isId('steg'), true);
    assert.equal(isId('a_1'), true);
    assert.equal(isId('1a'), false);
    assert.equal(isId('Steg'), false);
    assert.equal(isId('a-b'), false);
    assert.equal(isId('a'.repeat(40)), true);
    assert.equal(isId('a'.repeat(41)), false);
    assert.equal(isId(7), false);
    assert.equal(isObj({}), true);
    assert.equal(isObj([]), false);
    assert.equal(isObj(null), false);
});

await check('util.asArray', () => {
    const { asArray } = SG.util;
    assert.deepEqual(j(asArray(undefined)), []);
    assert.deepEqual(j(asArray(null)), []);
    assert.deepEqual(j(asArray('x')), ['x']);
    const list = [1, 2];
    assert.equal(asArray(list), list);
});

await check('util.deepFreeze', () => {
    const v = SG.util.deepFreeze({ a: { b: [1, { c: 2 }] } });
    assert.equal(Object.isFrozen(v), true);
    assert.equal(Object.isFrozen(v.a.b), true);
    assert.equal(Object.isFrozen(v.a.b[1]), true);
});

await check('util.stableStringify ignores key order', () => {
    const { stableStringify } = SG.util;
    assert.equal(stableStringify({ b: 1, a: { d: [2, 1], c: null } }), stableStringify({ a: { c: null, d: [2, 1] }, b: 1 }));
    assert.equal(stableStringify({ b: 1, a: 2 }), '{"a":2,"b":1}');
    assert.notEqual(stableStringify([1, 2]), stableStringify([2, 1]));
});

await check('rng streams repeat per seed and labels', () => {
    const take = (s) => [s.next(), s.next(), s.next(), s.next(), s.next()];
    const a = take(SG.rng.fromSeed('seed-1', 'fallback', 'traum', 0));
    const b = take(SG.rng.fromSeed('seed-1', 'fallback', 'traum', 0));
    const c = take(SG.rng.fromSeed('seed-1', 'fallback', 'traum', 1));
    assert.deepEqual(a, b);
    assert.notDeepEqual(a, c);
    assert.ok(a.every((x) => x >= 0 && x < 1));
    assert.equal(SG.rng.hash32('abc'), SG.rng.hash32('abc'));
    assert.equal(SG.rng.seedOf('s', 'x'), SG.rng.seedOf('s', 'x'));
});

await check('rng int range and pick', () => {
    const s = SG.rng.fromSeed('seed-2', 'int');
    const hits = new Set();
    for (let i = 0; i < 300; i++) {
        const n = s.int(6);
        assert.ok(Number.isInteger(n) && n >= 0 && n < 6);
        hits.add(n);
    }
    assert.equal(hits.size, 6);
    assert.equal(s.int(0), 0);
    const list = ['a', 'b', 'c'];
    for (let i = 0; i < 20; i++) assert.ok(list.includes(s.pick(list)));
    assert.equal(s.pick([]), undefined);
});

await check('modules.json lists the 17 core modules in order', () => {
    const manifest = readJson('assets/aura-saga/modules.json');
    assert.equal(manifest.version, 1);
    assert.equal(manifest.base, '/js/desktop/apps/aura-saga/');
    assert.deepEqual(manifest.modules.map((m) => m.file), EXPECTED_MODULES.map((n) => n + '.js'));
    assert.ok(manifest.modules.every((m) => m.kind === 'core'));
    assert.deepEqual(MODULES, EXPECTED_MODULES);
});

await check('scanCore finds no violation in existing modules', () => {
    const present = MODULES.filter((n) => fs.existsSync(path.join(ROOT_DIR, APP_DIR, n + '.js')));
    assert.ok(present.includes('core') && present.includes('rng'));
    for (const name of present) assert.deepEqual(scanCore(name), [], name);
});

await check('sandbox blocks Math.random and Date.now', () => {
    const SandboxFunction = SG.util.clamp.constructor;
    assert.throws(() => SandboxFunction('return Math.random()')(), /Math\.random in core/);
    assert.throws(() => SandboxFunction('return Date.now()')(), /Date\.now in core/);
    assert.throws(() => SandboxFunction('return new Date()')(), /Date\.now in core/);
    assert.equal(SandboxFunction('return new Date(0).getTime()')(), 0);
});

summary();
