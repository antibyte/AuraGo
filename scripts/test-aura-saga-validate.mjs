// AuraSaga AI validation suite: window and talk payloads against the pack whitelists, script check per locale.
import assert from 'node:assert/strict';
import { loadCore, check, summary } from './aura-saga-test-kit.mjs';

const SG = loadCore(['pack', 'text', 'ai-validate']);
const plain = (v) => JSON.parse(JSON.stringify(v));

const FILES = {
    story: {
        v: 1, id: 'valfix', sourceLocale: 'de', start: { place: 'steg' },
        meters: { mut: { min: 0, max: 5, start: 0, hud: 'pips' } },
        chapters: [{ id: 'abend', phases: ['tag'] }],
        endings: ['ende'],
        grades: { nacht: { tint: '#1a2a4a', mode: 'multiply', amount: 0.55, vignette: 0.35 } }
    },
    places: { steg: { image: 'steg', people: ['faehrmann', 'kind'] } },
    things: {},
    people: { faehrmann: { dialogue: 'faehrmann', ai: 'faehrmann' }, kind: { dialogue: 'kind' } },
    dialogue: {
        faehrmann: { greet: [{ say: 'erst' }], topics: [{ id: 'fahrt', lines: 1 }] },
        kind: { greet: [{ say: 'erst' }], topics: [] }
    },
    beats: {}, rules: [],
    windows: {
        begegnung: {
            trigger: 'enter', at: ['steg'], images: ['steg'], sprites: ['reiher'],
            bundles: { mut: [{ add: { mut: 1 } }] },
            fallbacks: [{ id: 'a', lines: 1 }, { id: 'b', lines: 1 }]
        }
    },
    ai: {
        tone: 'ruhig', world: [], secrets: [],
        persons: {
            faehrmann: {
                persona: 'Ein wortkarger Fährmann.', knows: [], topics: ['fahrt'],
                talkBundles: { vertrauen: [{ add: { mut: 1 } }] }, fragments: {}
            }
        },
        windows: { begegnung: { purpose: 'Erste Begegnung', brief: 'kurz' } }
    }
};
const pack = SG.pack.build(FILES);

const GOOD = {
    paragraphs: ['  Der Nebel hebt sich über dem Steg.  ', 'Der Fährmann nickt dir zu.'],
    image: ' steg ',
    sprites: [{ sheet: 'reiher', clip: 'idle', slot: 'links', z: 9 }],
    grade: 'nacht',
    options: [{ label: ' Mitgehen ', bundle: 'mut' }, { label: 'Bleiben' }],
    fact: ' Der Fährmann hat genickt. ',
    extra: 'weg'
};

const GOOD_TALK = { reply: '  Die Fahrt kostet eine Münze.  ', mood: 'warm', topic: 'fahrt', bundle: 'vertrauen', end: false, extra: 1 };

function expectOneError(r, sub, label) {
    assert.equal(r.ok, false, label);
    assert.equal(r.errors.length, 1, `${label}: ${r.errors.join('; ')}`);
    assert.ok(r.errors[0].includes(sub), `${label}: "${r.errors[0]}" lacks "${sub}"`);
}

await check('window payload passes and is cleaned', () => {
    const r = plain(SG.aiValidate.window(pack, 'begegnung', GOOD, 'de'));
    assert.deepEqual(r, {
        ok: true,
        errors: [],
        value: {
            paragraphs: ['Der Nebel hebt sich über dem Steg.', 'Der Fährmann nickt dir zu.'],
            image: 'steg',
            sprites: [{ sheet: 'reiher', clip: 'idle', slot: 'links' }],
            grade: 'nacht',
            options: [{ label: 'Mitgehen', bundle: 'mut' }, { label: 'Bleiben' }],
            fact: 'Der Fährmann hat genickt.'
        }
    });
});

await check('window payload errors, one class at a time', () => {
    const cases = [
        ['gibtsnicht', {}, 'unknown window'],
        ['begegnung', { paragraphs: undefined }, 'paragraphs: missing or empty'],
        ['begegnung', { paragraphs: [] }, 'paragraphs: missing or empty'],
        ['begegnung', { paragraphs: ['Eins.', 'Zwei.', 'Drei.', 'Vier.', 'Fünf.'] }, 'paragraphs: more than 4'],
        ['begegnung', { paragraphs: ['Gut.', 42] }, 'not a string'],
        ['begegnung', { paragraphs: ['Erste Zeile\nzweite Zeile'] }, 'line break'],
        ['begegnung', { paragraphs: [Array(141).fill('Wort').join(' ')] }, 'words, limit 140'],
        ['begegnung', { image: 'mond' }, 'image: not allowed'],
        ['begegnung', { sprites: [{ sheet: 'krake', clip: 'idle' }] }, 'sheet not allowed'],
        ['begegnung', { grade: 'tag' }, 'grade: unknown'],
        ['begegnung', { options: [{ label: 'A' }, { label: 'B' }, { label: 'C' }] }, 'options: more than 2'],
        ['begegnung', { options: [{ label: '   ' }] }, 'empty label'],
        ['begegnung', { options: [{ label: 'L'.repeat(61) }] }, 'label longer than 60'],
        ['begegnung', { options: [{ label: 'Gehen', bundle: 'gold' }] }, 'bundle not allowed'],
        ['begegnung', { fact: 'F'.repeat(141) }, 'fact: longer than 140'],
        ['begegnung', { paragraphs: ['渡し守は待っている。'] }, 'script']
    ];
    for (const [id, change, sub] of cases) {
        expectOneError(plain(SG.aiValidate.window(pack, id, { ...GOOD, ...change }, 'de')), sub, `${id} ${sub}`);
    }
});

await check('talk payload passes and is cleaned', () => {
    const r = plain(SG.aiValidate.talk(pack, 'faehrmann', GOOD_TALK, 'de'));
    assert.deepEqual(r, {
        ok: true,
        errors: [],
        value: { reply: 'Die Fahrt kostet eine Münze.', mood: 'warm', topic: 'fahrt', bundle: 'vertrauen', end: false }
    });
});

await check('talk payload errors, one class at a time', () => {
    const cases = [
        ['niemand', {}, 'unknown person'],
        ['kind', {}, 'has no ai'],
        ['faehrmann', { reply: undefined }, 'reply: missing or empty'],
        ['faehrmann', { reply: '   ' }, 'reply: missing or empty'],
        ['faehrmann', { reply: 'Erste Zeile\nzweite' }, 'reply: line break'],
        ['faehrmann', { reply: Array(81).fill('Wort').join(' ') }, 'reply: 81 words'],
        ['faehrmann', { mood: 'happy' }, 'mood: unknown'],
        ['faehrmann', { topic: 'wetter' }, 'topic: not allowed'],
        ['faehrmann', { bundle: 'gold' }, 'bundle: not allowed'],
        ['faehrmann', { reply: 'ただの日本語です。' }, 'script']
    ];
    for (const [id, change, sub] of cases) {
        expectOneError(plain(SG.aiValidate.talk(pack, id, { ...GOOD_TALK, ...change }, 'de')), sub, `${id} ${sub}`);
    }
});

await check('scriptOk per writing system', () => {
    const samples = {
        de: ['Der Fährmann wartet am Steg.', 'Der Fährmann 渡し守は待っている'],
        ja: ['渡し守は待っている。', 'The ferryman waits.'],
        zh: ['摆渡人在等待。', 'わたしもりはまっている'],
        el: ['Ο βαρκάρης περιμένει.', 'The ferryman waits.'],
        hi: ['नाविक प्रतीक्षा कर रहा है।', 'The ferryman waits.']
    };
    for (const [locale, [good, bad]] of Object.entries(samples)) {
        assert.equal(SG.aiValidate.scriptOk(good, locale), true, `${locale} good`);
        assert.equal(SG.aiValidate.scriptOk(bad, locale), false, `${locale} bad`);
    }
});

const CP = (n) => String.fromCodePoint(n);

await check('V1 free text may not hold control characters or markers', () => {
    const win = (change) => plain(SG.aiValidate.window(pack, 'begegnung', { ...GOOD, ...change }, 'de'));
    expectOneError(win({ fact: 'Erst' + CP(10) + 'zweit' }), 'fact', 'fact line feed');
    expectOneError(win({ paragraphs: ['Der Wert {meter:x} steigt.'] }), 'marker character', 'paragraph marker');
    expectOneError(win({ options: [{ label: 'Gehen' + CP(0x202e) + 'nein' }] }), 'control character', 'label bidi');
    expectOneError(plain(SG.aiValidate.talk(pack, 'faehrmann', { ...GOOD_TALK, reply: 'Ja' + CP(9) + 'nein' }, 'de')), 'reply: control character', 'reply tab');
});

await check('V2 character limits next to the word limits', () => {
    const long = 'a'.repeat(5000);
    const r = plain(SG.aiValidate.window(pack, 'begegnung', { ...GOOD, paragraphs: [long] }, 'de'));
    assert.ok(r.errors.some((e) => e.startsWith('paragraphs: 5000 characters, limit 2240')), r.errors.join('; '));
    const t = plain(SG.aiValidate.talk(pack, 'faehrmann', { ...GOOD_TALK, reply: long }, 'de'));
    assert.ok(t.errors.some((e) => e.startsWith('reply: 5000 characters, limit 1280')), t.errors.join('; '));
});

await check('V3 sprites are bounded', () => {
    const win = (sprites) => plain(SG.aiValidate.window(pack, 'begegnung', { ...GOOD, sprites }, 'de'));
    const ok = { sheet: 'reiher' };
    assert.ok(win([ok, ok, ok, ok, ok, ok]).errors.includes('sprites: more than 4'));
    assert.ok(win([{ sheet: 'reiher', clip: 'x'.repeat(100) + ' ' }]).errors.some((e) => e.includes('clip is not an id')));
    assert.ok(win([{ sheet: 'reiher', slot: 1.5 }]).errors.some((e) => e.includes('slot not allowed')));
    const good = win([{ sheet: 'reiher', clip: 'walk', slot: 2 }]);
    assert.equal(good.ok, true, good.errors.join('; '));
});

await check('V4 script check counts every foreign letter', () => {
    const s = SG.aiValidate.scriptOk;
    assert.equal(s('Это почти полностью русское предложение про паром и Fährmann', 'de'), false, 'cyrillic in de');
    assert.equal(s('The ferryman waits at the pier, ' + CP(0x6e21), 'ja'), false, 'english in ja');
    assert.equal(s('渡し守のHansは鍵を待っている。', 'ja'), true, 'latin name in ja');
    assert.equal(s('Der Fährmann wartet am Steg und sagt zu dem müden Reisenden nur ein einziges Wort: ' + CP(0x3b1), 'de'), true, 'one greek letter in de');
});

await check('intent choice is an integer from 0 to n', () => {
    assert.deepEqual(plain(SG.aiValidate.intent({ choice: 2, extra: 1 }, 3)), { ok: true, errors: [], value: { choice: 2 } });
    assert.equal(SG.aiValidate.intent({ choice: 0 }, 3).value.choice, 0);
    for (const bad of [{ choice: 4 }, { choice: -1 }, { choice: 1.5 }, { choice: '2' }, { choice: null }, {}, null, 'x']) {
        const r = plain(SG.aiValidate.intent(bad, 3));
        assert.equal(r.ok, false, JSON.stringify(bad));
        assert.equal(r.errors.length, 1);
    }
    assert.equal(SG.aiValidate.intent({ choice: 1 }, 0).ok, false, 'no sentences offered');
});

summary();
