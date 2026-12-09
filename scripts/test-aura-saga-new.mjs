// AuraSaga scaffold suite: a new story lints clean, simulates to both endings, and bad or taken ids are refused.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { check, summary } from './aura-saga-test-kit.mjs';
import { scaffoldStory } from './aura-saga-new.mjs';
import { lintFiles, readStoryFiles, readStoryTable, PACK_FILES } from './aura-saga-lint.mjs';
import { simulateFiles } from './aura-saga-sim.mjs';

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'aura-saga-new-'));
process.on('exit', () => fs.rmSync(TMP, { recursive: true, force: true }));

await check('scaffold writes pack, source text and table', () => {
    scaffoldStory('beispiel', { root: TMP, title: 'Beispiel' });
    for (const name of PACK_FILES) {
        assert.ok(fs.existsSync(path.join(TMP, 'ui/3d/aura-saga/v1/beispiel', `${name}.json`)), `${name}.json`);
    }
    assert.ok(fs.existsSync(path.join(TMP, 'assets/aura-saga/stories/beispiel/text/de/story.md')), 'story.md');
    const table = readStoryTable('beispiel', 'de', TMP);
    assert.equal(String(table['saga.beispiel.title']).trim(), 'Beispiel');
});

await check('scaffold lints without errors', () => {
    const result = lintFiles(readStoryFiles('beispiel', TMP), readStoryTable('beispiel', 'de', TMP),
        { locale: 'de', artFiles: null });
    assert.deepEqual(result.errors, []);
});

await check('scaffold reaches both endings without dead ends', () => {
    const report = simulateFiles(readStoryFiles('beispiel', TMP), readStoryTable('beispiel', 'de', TMP),
        { seed: 'sim', maxStates: 1000, walks: 20 });
    assert.equal(report.truncated, false);
    assert.deepEqual(report.errors, []);
    assert.equal(report.endings.angekommen && report.endings.angekommen.reachable, true, 'angekommen');
    assert.equal(report.endings.zu_spaet && report.endings.zu_spaet.reachable, true, 'zu_spaet');
    assert.deepEqual(report.deadEnds, []);
});

await check('invalid id is refused', () => {
    assert.throws(() => scaffoldStory('Beispiel', { root: TMP }), /invalid story id/);
});

await check('existing story is refused', () => {
    assert.throws(() => scaffoldStory('beispiel', { root: TMP }), /already exists/);
});

await check('a title that would break the text file is refused before anything is written', () => {
    assert.throws(() => scaffoldStory('titelfehler', { root: TMP, title: '# Titel' }), /invalid title/);
    assert.equal(fs.existsSync(path.join(TMP, 'ui/3d/aura-saga/v1/titelfehler')), false);
    assert.equal(fs.existsSync(path.join(TMP, 'assets/aura-saga/stories/titelfehler')), false);
});

await check('a reserved Windows file name is refused as an id', () => {
    assert.throws(() => scaffoldStory('con', { root: TMP }), /reserved file name on Windows/);
});

await check('an existing table file (inside the pack folder) stops the scaffold and creates no sources', () => {
    const table = path.join(TMP, 'ui/3d/aura-saga/v1/fremd/text/de.json');
    fs.mkdirSync(path.dirname(table), { recursive: true });
    fs.writeFileSync(table, '{}\n');
    assert.throws(() => scaffoldStory('fremd', { root: TMP }), /already exists/);
    assert.deepEqual(fs.readdirSync(path.join(TMP, 'ui/3d/aura-saga/v1/fremd')), ['text']);
    assert.equal(fs.existsSync(path.join(TMP, 'assets/aura-saga/stories/fremd')), false);
});

fs.rmSync(TMP, { recursive: true, force: true });
summary();
