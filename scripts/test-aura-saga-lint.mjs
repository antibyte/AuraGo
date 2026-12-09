// AuraSaga linter suite: the probe story lints clean, and each mutated copy trips the check it targets.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { check, summary, readPackFiles, readTable, ROOT_DIR } from './aura-saga-test-kit.mjs';
import { lintFiles, lintStory, optionValue } from './aura-saga-lint.mjs';

const BASE_FILES = readPackFiles('ui/3d/aura-saga/v1/probe');
const BASE_TABLE = readTable('ui/3d/aura-saga/v1/probe/text/de.json');
const START = BASE_FILES.story.start.place;
const PREFIX = `saga.${BASE_FILES.story.id}.`;
const DESC = `${PREFIX}place.${START}.desc`;

function mutate(change, options = { locale: 'de', artFiles: null }) {
    const files = JSON.parse(JSON.stringify(BASE_FILES));
    const table = JSON.parse(JSON.stringify(BASE_TABLE));
    change(files, table);
    return lintFiles(files, table, options);
}

function expectError(result, test, label) {
    assert.ok(result.errors.some(test), `${label}; errors were:\n${result.errors.join('\n')}`);
}

await check('probe lints without errors', () => {
    const result = lintStory('probe', { locale: 'de', root: ROOT_DIR });
    console.log(`NOTE probe lint warnings: ${result.warnings.length}`);
    assert.deepEqual(result.errors, []);
});

await check('a removed text key is an error', () => {
    const key = `${PREFIX}place.${START}.name`;
    assert.ok(key in BASE_TABLE, `probe table has ${key}`);
    const result = mutate((files, table) => {
        delete table[key];
    });
    expectError(result, (e) => e.includes(`missing key ${key}`), 'missing key reported');
});

await check('an unknown marker is an error', () => {
    const result = mutate((files, table) => {
        table[DESC] = `${table[DESC]} {foo:bar}`;
    });
    expectError(result, (e) => e.includes('unknown marker {foo:bar}'), 'unknown marker reported');
});

await check('a 100-word place description is an error', () => {
    const result = mutate((files, table) => {
        table[DESC] = Array(100).fill('Wort').join(' ');
    });
    expectError(result, (e) => e.includes(`${DESC} has 100 words (max 90)`), 'word cap reported');
});

await check('a bundle with an ending effect is an error', () => {
    const windowId = Object.keys(BASE_FILES.windows)
        .find((id) => Object.keys(BASE_FILES.windows[id].bundles || {}).length > 0);
    assert.ok(windowId, 'probe has a window with a bundle');
    const bundleId = Object.keys(BASE_FILES.windows[windowId].bundles)[0];
    const result = mutate((files) => {
        files.windows[windowId].bundles[bundleId].push({ ending: files.story.endings[0] });
    });
    expectError(result, (e) => e.includes('forbidden effect ending')
        || (e.startsWith('schema:') && e.includes(bundleId)), 'forbidden bundle effect reported');
});

await check('a window without an AI brief is an error', () => {
    const windowId = Object.keys(BASE_FILES.windows)[0];
    const result = mutate((files) => {
        delete files.ai.windows[windowId];
    });
    expectError(result, (e) => e.includes(`window ${windowId} missing in ai.windows`), 'missing brief reported');
});

await check('a window may read what its trigger does not change', () => {
    const result = mutate((files) => {
        files.windows.begegnung.reads.push('chapter');
        files.windows.traum.reads.push('place');
    });
    assert.ok(!result.errors.some((e) => e.includes(' reads ')), `errors were:\n${result.errors.join('\n')}`);
});

await check('an enter window reading place and a phase window reading phase are errors', () => {
    const result = mutate((files) => {
        files.windows.begegnung.reads.push('place');
        files.windows.traum.reads.push('phase');
    });
    expectError(result, (e) => e === 'windows.json: window begegnung reads place: an enter window must not read what its trigger changes', 'enter window reading place reported');
    expectError(result, (e) => e === 'windows.json: window traum reads phase: a phase window must not read what its trigger changes', 'phase window reading phase reported');
});

await check('an unreachable place is an error', () => {
    const result = mutate((files) => {
        files.places.zz_insel = JSON.parse(JSON.stringify(files.places[START]));
    });
    expectError(result, (e) => e.includes('place zz_insel is unreachable'), 'unreachable place reported');
});

await check('a missing art file is an error', () => {
    const result = mutate((files) => {
        files.places[START].image = 'zz_bild';
    }, { locale: 'de', artFiles: [] });
    expectError(result, (e) => e.includes('zz_bild.webp missing'), 'missing art reported');
});

await check('a stock phrase is a warning', () => {
    const result = mutate((files, table) => {
        table[DESC] = 'Plötzlich knarrt der Steg unter deinen Füßen.';
    });
    assert.ok(result.warnings.some((w) => w.includes(`${DESC} contains stock phrase "plötzlich"`)),
        result.warnings.join('\n'));
});

await check('a beat whose choices all cost something is an error', () => {
    const beatId = Object.keys(BASE_FILES.beats).find((id) => (BASE_FILES.beats[id].choices || []).length > 0);
    assert.ok(beatId, 'probe has a beat with choices');
    const meter = Object.keys(BASE_FILES.story.meters)[0];
    const result = mutate((files) => {
        for (const choice of files.beats[beatId].choices) choice.cost = { [meter]: 1 };
    });
    expectError(result, (e) => e.includes(`beats.json: beat ${beatId} has no choice without when and cost`),
        'skippable decision reported');
});

await check('two places that only lead to each other are unreachable', () => {
    const result = mutate((files) => {
        files.places.insel_a = { exits: { n: { to: 'insel_b' } } };
        files.places.insel_b = { exits: { s: { to: 'insel_a' } } };
    });
    for (const id of ['insel_a', 'insel_b']) {
        expectError(result, (e) => e.includes(`place ${id} is unreachable`), `${id} reported`);
    }
});

await check('a record marker counts as its longest variant text', () => {
    const entry = Object.keys(BASE_FILES.story.records)[0];
    const result = mutate((files, table) => {
        for (const variant of files.story.records[entry]) {
            table[`${PREFIX}record.${entry}.${variant}`] = Array(10).fill('Wort').join(' ');
        }
        table[DESC] = `${Array(85).fill('Wort').join(' ')} {record:${entry}}`;
    });
    expectError(result, (e) => e.includes(`${DESC} has 95 words (max 90)`), 'marker words counted');
});

await check('an ending line over 160 words is an error, 160 passes', () => {
    const id = BASE_FILES.story.endings[0];
    const key = `${PREFIX}ending.${id}.1`;
    assert.ok(key in BASE_TABLE, `probe table has ${key}`);
    const ok = mutate((files, table) => { table[key] = Array(160).fill('Wort').join(' '); });
    assert.ok(!ok.errors.some((e) => e.includes(key)), `160 words pass; errors: ${ok.errors.join(' | ')}`);
    const bad = mutate((files, table) => { table[key] = Array(161).fill('Wort').join(' '); });
    expectError(bad, (e) => e.includes(`${key} has 161 words (max 160)`), 'ending cap reported');
});

await check('a broken table file is a clean lint error', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aura-saga-lint-'));
    try {
        fs.cpSync(path.join(ROOT_DIR, 'ui', '3d', 'aura-saga', 'v1', 'probe'),
            path.join(root, 'ui', '3d', 'aura-saga', 'v1', 'probe'), { recursive: true });
        const tableDir = path.join(root, 'ui', '3d', 'aura-saga', 'v1', 'probe', 'text');
        fs.mkdirSync(tableDir, { recursive: true });
        fs.writeFileSync(path.join(tableDir, 'de.json'), '{ broken');
        const result = lintStory('probe', { root });
        assert.equal(result.errors.length, 1, result.errors.join('\n'));
        assert.ok(result.errors[0].startsWith('table: '), result.errors[0]);
    } finally {
        fs.rmSync(root, { recursive: true, force: true });
    }
});

await check('optionValue needs a real value', () => {
    assert.throws(() => optionValue(['--locale', '--root'], 0, '--locale'), /--locale needs a value/);
    assert.throws(() => optionValue(['--seed'], 0, '--seed'), /--seed needs a value/);
    assert.equal(optionValue(['--locale', 'en'], 0, '--locale'), 'en');
});

summary();
