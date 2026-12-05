// AuraSaga parser suite: lexicon build, normalisation and the golden phrases of the 16 locales.
import assert from 'node:assert/strict';
import { loadCore, check, summary, readJson } from './aura-saga-test-kit.mjs';

const SG = loadCore(['lexicon', 'parser']);
const plain = (v) => JSON.parse(JSON.stringify(v));
const LOCALES = ['cs', 'da', 'de', 'el', 'en', 'es', 'fr', 'hi', 'it', 'ja', 'nl', 'no', 'pl', 'pt', 'sv', 'zh'];
const MIN = { de: 40, en: 25, ja: 25 };
const MIN_NEW = 24;
const lexOf = (locale) => SG.lexicon.build(locale, readJson(`assets/aura-saga/lexicon/${locale}.json`));
const goldenOf = (locale) => readJson(`assets/aura-saga/parser-golden/${locale}.json`);

function expected(p) {
    if (p.one) return { kind: 'one', id: p.one };
    if (p.many) return { kind: 'many', ids: p.many };
    return { kind: 'none' };
}

for (const locale of LOCALES) {
    await check(`golden phrases ${locale}`, () => {
        const lex = lexOf(locale);
        const golden = goldenOf(locale);
        assert.ok(golden.phrases.length >= (MIN[locale] || MIN_NEW), `${locale}: only ${golden.phrases.length} phrases`);
        for (const p of golden.phrases) {
            const sceneName = p.scene || 'scene';
            const scene = golden[sceneName];
            const got = plain(SG.parser.parse(p.in, lex, scene.commands, scene.names));
            assert.deepEqual(got, expected(p), `${locale} [${sceneName}] "${p.in}"`);
        }
    });
}

await check('normalise folds case, width, punctuation and spaces', () => {
    const de = lexOf('de');
    const ja = lexOf('ja');
    assert.equal(SG.lexicon.normalise('  Geh  nach NORDEN!!  Große Äpfel, Ｆｕｌｌ… ', de), 'geh nach norden große äpfel full');
    assert.equal(SG.lexicon.normalise('「北へ　行く」', ja), '北へ 行く');
    assert.equal(de.mode, 'space');
    assert.equal(ja.mode, 'nospace');
    assert.ok(de.dirs.n.includes('norden'));
    assert.ok(de.go.includes('begib dich'));
});

await check('nospace matching finds a name inside a Japanese sentence', () => {
    const golden = goldenOf('ja');
    const got = plain(SG.parser.parse('ねえ、渡し守さん、ちょっといいですか', lexOf('ja'), golden.scene.commands, golden.scene.names));
    assert.deepEqual(got, { kind: 'one', id: 'talk:faehrmann' });
});

await check('parser returns only ids from the command list', () => {
    const extra = ['', '   ', '!!!', 'n s e w', 'geh geh geh', 'glocke kiste schlüssel fährmann', '鐘箱鍵渡し守', 'give key bell chest', '0', '1', '99'];
    for (const locale of LOCALES) {
        const lex = lexOf(locale);
        const golden = goldenOf(locale);
        const inputs = golden.phrases.map((p) => p.in).concat(extra);
        for (const sceneName of ['scene', 'talk']) {
            const scene = golden[sceneName];
            for (const commands of [scene.commands, scene.commands.filter((c, i) => i % 2 === 0)]) {
                const ids = new Set(commands.map((c) => c.id));
                for (const input of inputs) {
                    const r = plain(SG.parser.parse(input, lex, commands, scene.names));
                    const got = r.kind === 'one' ? [r.id] : (r.kind === 'many' ? r.ids : []);
                    assert.ok(['one', 'many', 'none'].includes(r.kind), `${locale}: "${input}" kind ${r.kind}`);
                    if (r.kind === 'many') assert.ok(got.length >= 2 && got.length <= 4, `${locale}: "${input}" many ${got.length}`);
                    for (const id of got) assert.ok(ids.has(id), `${locale} ${sceneName}: "${input}" gave ${id}`);
                }
            }
        }
    }
});

await check('V7 very long input is refused', () => {
    const golden = goldenOf('de');
    const lex = lexOf('de');
    const long = plain(SG.parser.parse('a'.repeat(401), lex, golden.scene.commands, golden.scene.names));
    assert.deepEqual(long, { kind: 'none' });
    const ok = plain(SG.parser.parse('schau', lex, golden.scene.commands, golden.scene.names));
    assert.deepEqual(ok, { kind: 'one', id: 'look' });
});

await check('V8 a keyword picks a topic, shared keywords give many', () => {
    const lex = lexOf('de');
    const commands = [
        { id: 'topic:preis', verb: 'topic', enabled: true },
        { id: 'topic:fahrt', verb: 'topic', enabled: true },
        { id: 'topic:name', verb: 'topic', enabled: true },
        { id: 'leave', verb: 'leave', enabled: true }
    ];
    const names = [
        { kind: 'topic', id: 'preis', names: ['der Preis der Fahrt'] },
        { kind: 'topic', id: 'fahrt', names: ['die Fahrt dauert', 'Dauer der Fahrt'] },
        { kind: 'topic', id: 'name', names: ['dein Name'] }
    ];
    assert.deepEqual(plain(SG.parser.parse('Preis', lex, commands, names)), { kind: 'one', id: 'topic:preis' });
    assert.deepEqual(plain(SG.parser.parse('Fahrt', lex, commands, names)), { kind: 'many', ids: ['topic:preis', 'topic:fahrt'] });
});

summary();
