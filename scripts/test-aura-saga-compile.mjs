// AuraSaga text compiler suite: Markdown block rules, the four error classes, key prefixing and sorting, and the
// --check logic on a temporary story under os.tmpdir().
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { check, summary } from './aura-saga-test-kit.mjs';
import { parseMarkdown, compileStory, formatTable, writeOutput, checkOutput, main } from './aura-saga-text.mjs';

// A tiny story in a fresh temporary root: story.json (sourceLocale de) and the given Markdown files.
function tempStory(files) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aura-saga-compile-'));
    const storyDir = path.join(root, 'ui', '3d', 'aura-saga', 'v1', 'tiny');
    fs.mkdirSync(storyDir, { recursive: true });
    fs.writeFileSync(path.join(storyDir, 'story.json'), JSON.stringify({ v: 1, id: 'tiny', sourceLocale: 'de' }));
    const textDir = path.join(root, 'assets', 'aura-saga', 'stories', 'tiny', 'text', 'de');
    fs.mkdirSync(textDir, { recursive: true });
    for (const [name, body] of Object.entries(files)) fs.writeFileSync(path.join(textDir, name), body);
    return { root, textDir };
}

function removeRoot(root) {
    fs.rmSync(root, { recursive: true, force: true });
}

await check('parse: two paragraphs and a soft line break', () => {
    const src = '### place.steg.desc\n\nErste Zeile\nzweite Zeile.\n\n\nNeuer Absatz.\n\n';
    const { entries, errors } = parseMarkdown(src, 'a.md');
    assert.deepEqual(errors, []);
    assert.deepEqual(entries, [{ key: 'place.steg.desc', text: 'Erste Zeile zweite Zeile.\nNeuer Absatz.', line: 1 }]);
});

await check('parse: comments and structure headings are ignored', () => {
    const src = [
        '# Orte',
        '<!-- Kommentar vor dem ersten Schlüssel -->',
        '## Steg',
        '### a.b',
        'Text',
        '<!-- mitten im Absatz -->',
        'weiter',
        '## Nächster Abschnitt',
        '### c',
        'Zwei',
    ].join('\n');
    const { entries, errors } = parseMarkdown(src, 'a.md');
    assert.deepEqual(errors, []);
    assert.deepEqual(entries, [
        { key: 'a.b', text: 'Text weiter', line: 4 },
        { key: 'c', text: 'Zwei', line: 9 },
    ]);
});

await check('parse: a heading without a space is an error and does not join the block above', () => {
    const { entries, errors } = parseMarkdown('### a\nErster Text\n###zweiter.key\nZweiter Text\n', 'x.md');
    assert.ok(errors.some((e) => /^x\.md:3: a line that starts with # must be a heading/.test(e)), errors.join('\n'));
    assert.ok(!entries[0].text.includes('zweiter'), entries[0].text);
});

await check('parse: a comment over two lines is an error and its text stays out', () => {
    const { entries, errors } = parseMarkdown('### a\nText\n<!-- Anfang\nEnde -->\nMehr\n', 'x.md');
    assert.ok(errors.some((e) => /^x\.md:3: a comment must be one whole line/.test(e)), errors.join('\n'));
    assert.ok(entries.every((e) => !e.text.includes('-->')), JSON.stringify(entries));
});

await check('parse: text before the first key is an error', () => {
    const { entries, errors } = parseMarkdown('Streuner\n### a\nText', 'x.md');
    assert.equal(errors.length, 1);
    assert.match(errors[0], /^x\.md:1: text before the first key/);
    assert.deepEqual(entries.map((e) => e.key), ['a']);
});

await check('parse: an invalid key is an error', () => {
    const { entries, errors } = parseMarkdown('### Place.Steg\nText\n### ok\nJa', 'x.md');
    assert.equal(errors.length, 1);
    assert.match(errors[0], /^x\.md:1: invalid key/);
    assert.deepEqual(entries.map((e) => e.key), ['ok']);
});

await check('parse: an empty block is an error', () => {
    const { entries, errors } = parseMarkdown('### a\n\n<!-- nur ein Kommentar -->\n\n### b\nText', 'x.md');
    assert.equal(errors.length, 1);
    assert.match(errors[0], /^x\.md:1: empty block a/);
    assert.deepEqual(entries.map((e) => e.key), ['b']);
});

await check('compile: a duplicate key across files is an error', () => {
    const { root } = tempStory({ '01-a.md': '### a\nEins\n', '02-b.md': '### a\nZwei\n' });
    try {
        const result = compileStory('tiny', 'de', root);
        assert.equal(result.errors.length, 1);
        assert.match(result.errors[0], /02-b\.md:1: duplicate key a /);
        assert.match(result.errors[0], /01-a\.md:1/);
    } finally {
        removeRoot(root);
    }
});

await check('compile: keys are prefixed and sorted', () => {
    const { root } = tempStory({ '01-a.md': '### z.last\nZ\n\n### b\nB\n', '02-b.md': '### a.first\nA\n' });
    try {
        const result = compileStory('tiny', 'de', root);
        assert.deepEqual(result.errors, []);
        assert.deepEqual(Object.keys(result.table), ['saga.tiny.a.first', 'saga.tiny.b', 'saga.tiny.z.last']);
        const text = formatTable(result.table);
        assert.equal(text, '{\n  "saga.tiny.a.first": "A",\n  "saga.tiny.b": "B",\n  "saga.tiny.z.last": "Z"\n}\n');
        assert.equal(text.includes('\r'), false);
    } finally {
        removeRoot(root);
    }
});

await check('compile: the check sees a missing, a current and a stale file', () => {
    const { root, textDir } = tempStory({ '01-a.md': '### title\nDie Probe\n' });
    try {
        const first = compileStory('tiny', null, root);
        assert.deepEqual(first.errors, []);
        assert.equal(first.locale, 'de');
        assert.equal(path.relative(root, first.outPath).split(path.sep).join('/'), 'ui/3d/aura-saga/v1/tiny/text/de.json');
        assert.match(checkOutput(first), /is missing/);
        writeOutput(first);
        assert.equal(checkOutput(first), null);
        assert.equal(checkOutput(compileStory('tiny', null, root)), null);
        fs.writeFileSync(path.join(textDir, '01-a.md'), '### title\nDie andere Probe\n');
        const second = compileStory('tiny', null, root);
        assert.deepEqual(second.errors, []);
        assert.match(checkOutput(second), /is out of date/);
    } finally {
        removeRoot(root);
    }
});

await check('compile: a table over 512 KiB is refused and names story, locale and size', () => {
    const big = '### a\n' + 'x'.repeat(300000) + '\n\n### b\n' + 'y'.repeat(300000) + '\n';
    const { root } = tempStory({ '01-big.md': big });
    try {
        const result = compileStory('tiny', null, root);
        assert.equal(result.errors.length, 1, result.errors.join(' | '));
        assert.match(result.errors[0], /story tiny, locale de: the table is \d+ bytes, over the cap of 524288/);
        assert.equal(main(['tiny', '--root', root]), 1);
        assert.equal(fs.existsSync(result.outPath), false);
    } finally {
        removeRoot(root);
    }
});

summary();
