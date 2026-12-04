// AuraSaga linter suite: the probe story lints clean, and each mutated copy trips the check it targets.
import assert from 'node:assert/strict';
import { check, summary, readPackFiles, readTable, ROOT_DIR } from './aura-saga-test-kit.mjs';
import { lintFiles, lintStory } from './aura-saga-lint.mjs';

const BASE_FILES = readPackFiles('ui/3d/aura-saga/v1/probe');
const BASE_TABLE = readTable('ui/lang/aura-saga/probe/de.json');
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

summary();
