// AuraSaga i18n suite: source tables, lexicon keys, generator output and the sentence round trip per locale.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { loadCore, check, summary, readJson, ROOT_DIR } from './aura-saga-test-kit.mjs';
import { syntheticScene, localeLang } from './aura-saga-sentence-scene.mjs';
import { LOCALES, MAX_BYTES, checkLocale, generate, mergedTable, mergedText, outPath } from './aura-saga-i18n.mjs';

// Part A covers de and en; Part A2 raises this list to all 16 locales.
const EXPECTED = ['de', 'en'];
const GENERATOR = path.join(ROOT_DIR, 'scripts', 'aura-saga-i18n.mjs');
const DIRS = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw', 'up', 'down', 'in', 'out'];
const SG = loadCore(['core', 'pack', 'rules', 'text', 'world', 'state', 'dialogue', 'commands', 'lexicon', 'parser', 'words', 'sentence']);
const plain = (v) => JSON.parse(JSON.stringify(v));
const uiOf = (locale) => readJson(`assets/aura-saga/i18n/${locale}.json`);
const lexOf = (locale) => readJson(`assets/aura-saga/lexicon/${locale}.json`);

await check("sources share en's key set and placeholders", () => {
    const en = uiOf('en');
    const keys = Object.keys(en);
    assert.ok(keys.length >= 200, 'en holds only ' + keys.length + ' keys');
    assert.ok(keys.every((k) => k.startsWith('saga.ui.')));
    for (const d of DIRS) {
        assert.ok(`saga.ui.dir.${d}` in en && `saga.ui.dir_short.${d}` in en, 'direction ' + d);
    }
    for (const l of LOCALES) assert.ok(`saga.ui.lang.${l}` in en, 'language name ' + l);
    for (const locale of EXPECTED) {
        const res = checkLocale(ROOT_DIR, locale, en);
        assert.deepEqual(res.errors, [], locale);
        const ui = uiOf(locale);
        assert.deepEqual(Object.keys(ui).sort(), keys.slice().sort(), locale + ' key set');
        for (const [key, value] of Object.entries(ui)) {
            assert.ok(!key.startsWith('saga.ui.meta.help') || !value.includes('?'), locale + ' help word with ?');
        }
    }
    // German narrator and interface lines: no exclamation marks.
    for (const [key, value] of Object.entries(uiOf('de'))) assert.ok(!value.includes('!'), 'de ' + key + ' has an exclamation mark');
});

await check('lex keys complete, mode valid', () => {
    for (const locale of EXPECTED) {
        const raw = lexOf(locale);
        const table = Object.assign({}, uiOf(locale), raw);
        const lex = SG.lexicon.build(locale, table);
        assert.ok(['space', 'nospace'].includes(raw['saga.lex.mode']), locale + ' mode');
        assert.equal(lex.mode, raw['saga.lex.mode']);
        for (const v of ['look', 'take', 'use', 'talk', 'give']) assert.ok(lex.verbs[v].length > 0, `${locale} verb ${v}`);
        for (const d of DIRS) assert.ok(lex.dirs[d].length > 0, `${locale} dir ${d}`);
        for (const f of ['go', 'lookAround', 'leave', 'stop', 'suffix']) assert.ok(lex[f].length > 0, `${locale} ${f}`);
        // Each direction word shown on a button is a word the parser knows for that direction.
        for (const d of DIRS) {
            const shown = SG.lexicon.normalise(table['saga.ui.dir.' + d]);
            assert.ok(lex.dirs[d].includes(shown), `${locale}: saga.ui.dir.${d} "${shown}" is not in saga.lex.dir.${d}`);
        }
        // Each template with an item holds a word of the verb it stands for.
        const withVerb = { look_with: 'look', take_with: 'take', use_with: 'use', talk_with: 'talk', give: 'give' };
        for (const [tplKey, verb] of Object.entries(withVerb)) {
            const text = ' ' + SG.lexicon.normalise(table['saga.ui.cmd.' + tplKey].replace(/\{[a-z]+\}/g, ' ')) + ' ';
            const compact = text.replace(/ /g, '');
            const hit = lex.verbs[verb].some((w) => (lex.mode === 'nospace' ? compact.includes(w.replace(/ /g, '')) : text.includes(' ' + w + ' ')));
            assert.ok(hit, `${locale}: saga.ui.cmd.${tplKey} holds no ${verb} word`);
        }
    }
});

function tmpRoot(locales) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aura-saga-i18n-'));
    for (const sub of ['assets/aura-saga/i18n', 'assets/aura-saga/lexicon', 'ui/lang/aura-saga/probe']) fs.mkdirSync(path.join(root, sub), { recursive: true });
    for (const l of locales) {
        fs.copyFileSync(path.join(ROOT_DIR, 'assets/aura-saga/i18n/en.json'), path.join(root, 'assets/aura-saga/i18n', l + '.json'));
        fs.copyFileSync(path.join(ROOT_DIR, 'assets/aura-saga/lexicon/en.json'), path.join(root, 'assets/aura-saga/lexicon', l + '.json'));
    }
    return root;
}

const runGenerator = (args) => spawnSync(process.execPath, [GENERATOR].concat(args), { encoding: 'utf8' });

await check('generated files equal --check output, each under 64 KB', () => {
    for (const locale of EXPECTED) {
        const text = mergedText(ROOT_DIR, locale);
        assert.ok(Buffer.byteLength(text, 'utf8') <= MAX_BYTES, locale + ' is over the size limit');
        assert.ok(text.endsWith('}\n') && !text.endsWith('\n\n'));
        const table = mergedTable(ROOT_DIR, locale);
        assert.deepEqual(Object.keys(table), Object.keys(table).slice().sort());
        assert.equal(text, JSON.stringify(JSON.parse(text), null, 2) + '\n');
        assert.deepEqual(Object.keys(table).sort(), Object.keys(Object.assign({}, uiOf(locale), lexOf(locale))).sort());
        assert.ok(Object.keys(table).every((k) => k.startsWith('saga.ui.') || k.startsWith('saga.lex.')));
    }
    // The real repository: the generator is clean, and while locales are missing nothing is generated yet.
    const gen = generate(ROOT_DIR);
    assert.deepEqual(gen.errors, []);
    const real = runGenerator(['--check']);
    assert.equal(real.status, 0, real.stdout + real.stderr);
    assert.match(real.stdout, /\d+ of 16 locales present/);
    if (!gen.complete) {
        for (const l of LOCALES) assert.equal(fs.existsSync(outPath(ROOT_DIR, l)), false, `${l} was generated too early`);
    }
    // Fewer than 16 locales: reports and exits 0; a generated file makes --check fail; nothing is written.
    const few = tmpRoot(['en', 'de']);
    try {
        let r = runGenerator(['--root', few]);
        assert.equal(r.status, 0, r.stdout + r.stderr);
        assert.match(r.stdout, /2 of 16 locales present/);
        assert.deepEqual(fs.readdirSync(path.join(few, 'ui/lang/aura-saga')), ['probe']);
        assert.equal(runGenerator(['--root', few, '--check']).status, 0);
        fs.writeFileSync(path.join(few, 'ui/lang/aura-saga/de.json'), '{}\n');
        assert.equal(runGenerator(['--root', few, '--check']).status, 1);
        // Sixteen locales: a run writes all files, --check agrees, and a changed file or a broken source fails.
        const all = tmpRoot(LOCALES);
        r = runGenerator(['--root', all, '--check']);
        assert.equal(r.status, 1, 'a missing generated file must fail --check');
        r = runGenerator(['--root', all]);
        assert.equal(r.status, 0, r.stdout + r.stderr);
        assert.equal(LOCALES.filter((l) => fs.existsSync(outPath(all, l))).length, 16);
        assert.equal(runGenerator(['--root', all, '--check']).status, 0);
        fs.appendFileSync(outPath(all, 'cs'), ' ');
        assert.equal(runGenerator(['--root', all, '--check']).status, 1);
        fs.writeFileSync(path.join(all, 'assets/aura-saga/i18n/cs.json'), JSON.stringify(Object.assign({}, uiOf('en'), { 'saga.ui.app.retry': '' })));
        assert.equal(runGenerator(['--root', all]).status, 1);
        const broken = Object.assign({}, uiOf('en'), { 'saga.ui.shelf.last': 'Last read' });
        fs.writeFileSync(path.join(all, 'assets/aura-saga/i18n/cs.json'), JSON.stringify(broken));
        r = runGenerator(['--root', all]);
        assert.equal(r.status, 1);
        assert.match(r.stderr, /placeholders/);
        fs.rmSync(all, { recursive: true, force: true });
    } finally {
        fs.rmSync(few, { recursive: true, force: true });
    }
});

await check('parser round trip synthetic scene, every locale', () => {
    for (const locale of EXPECTED) {
        const scene = syntheticScene(SG);
        const lang = localeLang(SG, locale, scene.tables);
        let forms = 0;
        for (const [name, state] of Object.entries(scene.states)) {
            const list = SG.commands.list(scene.pack, state);
            const names = SG.commands.names(scene.pack, state, lang.tables);
            const ctx = { pack: scene.pack, state, lang };
            for (const c of list) {
                const sentence = SG.sentence.build(ctx, c);
                assert.ok(sentence, `${locale} ${name}: ${c.id} has no sentence`);
                const parsed = plain(SG.parser.parse(sentence, lang.lex, list, names));
                assert.deepEqual(parsed, { kind: 'one', id: c.id }, `${locale} ${name}: "${sentence}" for ${c.id}`);
                const shown = plain(SG.sentence.resolve(ctx, sentence, list, names));
                assert.deepEqual(shown, { kind: 'one', id: c.id, via: 'match' }, `${locale} ${name}: match of "${sentence}"`);
                forms += 1;
            }
        }
        // The scene holds every form of contract 2.1.
        const all = [];
        for (const state of Object.values(scene.states)) SG.commands.list(scene.pack, state).forEach((c) => all.push(c.id));
        for (const d of DIRS) assert.ok(all.includes('go:' + d), `${locale}: no exit ${d}`);
        for (const id of ['look', 'look:xolo', 'look:brim', 'look:kesh', 'take:xolo', 'use:xolo', 'talk:brim', 'talk:xolo', 'use:xolo>kesh',
            'look:xolo>kesh', 'take:xolo>kesh', 'talk:xolo>kesh', 'give:brim>kesh', 'vimo', 'tuvo:xolo', 'tuvo:xolo>kesh', 'go:pelo',
            'topic:one', 'topic:two', 'leave']) {
            assert.ok(all.includes(id), `${locale}: scene lacks ${id}`);
        }
        assert.ok(forms >= 35, locale + ' checked ' + forms);
    }
});

await check('zh and ja nospace', () => {
    for (const locale of ['zh', 'ja']) {
        if (!EXPECTED.includes(locale)) continue;
        const scene = syntheticScene(SG);
        const lang = localeLang(SG, locale, scene.tables);
        assert.equal(lang.lex.mode, 'nospace', locale);
        const state = scene.states.explore;
        const list = SG.commands.list(scene.pack, state);
        const names = SG.commands.names(scene.pack, state, lang.tables);
        const ctx = { pack: scene.pack, state, lang };
        for (const c of list) {
            // A player may type the shown sentence with spaces between the characters.
            const spaced = Array.from(SG.sentence.build(ctx, c)).join(' ');
            const r = plain(SG.sentence.resolve(ctx, spaced, list, names));
            assert.deepEqual([r.kind, r.id], ['one', c.id], `${locale}: "${spaced}"`);
        }
    }
});

summary();
