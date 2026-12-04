// AuraSaga simulator suite: a tiny story is searched completely (proof), the probe story by budget and walks
// (evidence), and broken copies are caught.
import assert from 'node:assert/strict';
import { check, summary, readPackFiles, readTable, ROOT_DIR } from './aura-saga-test-kit.mjs';
import { simulateFiles, simulateStory } from './aura-saga-sim.mjs';

const FILES = readPackFiles('ui/3d/aura-saga/v1/probe');
const TABLE = readTable('ui/lang/aura-saga/probe/de.json');
const clone = (v) => JSON.parse(JSON.stringify(v));
let probe = null;

// Two places and one rule: walking east ends the story. Small enough for a complete search.
function tiny() {
    return {
        story: {
            v: 1, id: 'winzig', sourceLocale: 'de', start: { place: 'a' },
            meters: {}, sets: {}, slots: {}, items: [], records: {},
            chapters: [{ id: 'tag', phases: ['morgen'] }], verbs: {}, endings: ['ziel'],
        },
        places: { a: { image: 'a', exits: { e: { to: 'b' } } }, b: { image: 'b', exits: { w: { to: 'a' } } } },
        things: {}, people: {}, dialogue: {}, beats: {},
        rules: [{ id: 'ankunft', when: { at: 'b' }, do: [{ ending: 'ziel' }] }],
        windows: {},
        ai: { tone: '', world: [], persons: {}, windows: {}, secrets: [] },
    };
}

await check('a complete search proves the ending and finds no dead end', () => {
    const report = simulateFiles(tiny(), {}, { walks: 20 });
    assert.deepEqual(report.errors, []);
    assert.equal(report.truncated, false);
    assert.equal(report.states, 2);
    assert.deepEqual(report.endings.ziel, { reachable: true, by: 'search', shortest: ['go:e'] });
    assert.deepEqual(report.unreachableEndings, []);
    assert.deepEqual(report.deadEnds, []);
    assert.equal(report.walks.stuck + report.walks.unfinished, 0);
    assert.equal(report.walks.endings.ziel, 20);
});

await check('a complete search finds a dead end, and a walk into it never ends', () => {
    const files = tiny();
    files.places.a.exits.down = { to: 'grube' };
    files.places.grube = { image: 'grube', exits: {} };
    const report = simulateFiles(files, {}, { walks: 20, maxTurns: 40 });
    assert.deepEqual(report.errors, []);
    assert.equal(report.truncated, false);
    assert.deepEqual(report.deadEnds, [{ path: ['go:down'] }]);
    assert.ok(report.walks.unfinished > 0, JSON.stringify(report.walks.endings));
    assert.equal(report.walks.stuck, 0);
    assert.equal(report.walks.problems[0].kind, 'unfinished');
    assert.equal(report.walks.problems[0].tail.length, 12);
});

await check('probe: every ending is found within a small budget', () => {
    probe = simulateFiles(clone(FILES), TABLE, { seed: 'sim', maxStates: 3000, walks: 200 });
    console.log(`NOTE probe: ${probe.states} states${probe.truncated ? ' (search incomplete)' : ''}; per walk `
        + `${probe.walks.avgTurns.toFixed(1)} turns, ${Math.round(probe.walks.avgWords)} words, `
        + `${probe.walks.avgMinutes.toFixed(1)} minutes`);
    assert.deepEqual(probe.errors, []);
    for (const id of ['ueberfahrt', 'bleiben', 'nacht']) {
        assert.ok(probe.endings[id], `ending ${id} is reported`);
        assert.equal(probe.endings[id].reachable, true, `ending ${id} is reachable`);
        assert.ok(probe.endings[id].shortest.length > 0, `ending ${id} has a path`);
    }
    assert.deepEqual(probe.unreachableEndings, []);
    assert.deepEqual(probe.deadEnds, []);
});

await check('probe: no walk gets stuck or runs out of turns', () => {
    assert.equal(probe.walks.count, 200);
    assert.equal(probe.walks.stuck, 0, JSON.stringify(probe.walks.problems));
    assert.equal(probe.walks.unfinished, 0, JSON.stringify(probe.walks.problems));
    const ended = Object.values(probe.walks.endings).reduce((sum, n) => sum + n, 0);
    assert.equal(ended, 200, JSON.stringify(probe.walks.endings));
});

await check('probe: an ending that nothing sets any more is reported', () => {
    const files = clone(FILES);
    const before = files.rules.length;
    files.rules = files.rules.filter((rule) => !(Array.isArray(rule.do) && rule.do.some((e) => e && e.ending === 'nacht')));
    assert.ok(files.rules.length < before, 'probe has a rule that ends the story with nacht');
    const report = simulateFiles(files, TABLE, { maxStates: 1500, walks: 20, maxTurns: 80 });
    const bySchema = report.errors.some((e) => e.startsWith('schema:'));
    assert.ok(bySchema || report.unreachableEndings.includes('nacht'),
        JSON.stringify({ errors: report.errors, unreachable: report.unreachableEndings }));
});

await check('a budget of 5 states truncates the search', () => {
    const report = simulateStory('probe', { root: ROOT_DIR, maxStates: 5, walks: 0 });
    assert.equal(report.truncated, true);
    assert.equal(report.states, 5);
    assert.deepEqual(report.deadEnds, []);
});

summary();
