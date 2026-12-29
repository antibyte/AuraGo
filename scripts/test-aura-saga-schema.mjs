// AuraSaga schema suite: a valid inline pack passes, each error class is reported with file, path and message.
import assert from 'node:assert/strict';
import { loadCore, check, summary } from './aura-saga-test-kit.mjs';

const SG = loadCore(['core', 'pack-schema']);
const j = (v) => JSON.parse(JSON.stringify(v));

function validPack() {
    return {
        story: {
            v: 1, id: 'fix', sourceLocale: 'de',
            start: { place: 'steg', beat: 'prolog' },
            meters: { watches: { min: 0, max: 6, start: 6, hud: 'counter' } },
            sets: { words: ['wasser', 'licht'] },
            slots: { tasche: { cap: 2, pool: ['brief', 'lampe'] } },
            items: ['schluessel'],
            records: { fahrt: ['wahr', 'schonend'] },
            chapters: [{ id: 'abend', phases: ['daemmerung', 'nacht'] }],
            verbs: { pfeifen: { target: 'none' } },
            endings: ['ueberfahrt', 'nacht'],
            grades: {}, music: {}, synth: 'calm'
        },
        places: {
            steg: {
                image: 'steg',
                exits: { n: { to: 'haus' }, down: { to: 'ufer', when: { flag: 'leiter' }, cost: { watches: 1 } } },
                things: ['glocke'],
                people: [{ id: 'faehrmann', when: { phase: 'daemmerung' } }],
                variants: [{ id: 'flut', when: { meter: 'watches', lte: 2 }, text: true, exits: { down: null } }]
            },
            haus: { open: { phase: 'daemmerung' }, exits: { s: { to: 'steg' } } },
            ufer: { exits: { up: { to: 'steg' } } }
        },
        things: {
            glocke: {
                verbs: {
                    use: [{ with: 'schluessel', cost: { watches: 1 }, do: [{ set: 'gelaeutet' }], say: 'laut' }, {}],
                    take: [{ with: 'brief', do: [{ give: 'lampe' }] }]
                }
            },
            pfeifen: { verbs: { pfeifen: [{ when: { phase: 'nacht' }, do: [{ add: { watches: -1 } }, { beat: 'prolog' }] }] } }
        },
        people: { faehrmann: { dialogue: 'faehrmann', ai: 'faehrmann' } },
        dialogue: {
            faehrmann: {
                greet: [{ when: { seen: 'beat:prolog' }, say: 'wieder' }, { say: 'erst' }],
                topics: [{ id: 'fahrt', once: true, cost: { watches: 1 }, lines: 2,
                    do: [{ record: { entry: 'fahrt', variant: 'wahr' } }] }]
            }
        },
        beats: {
            prolog: { lines: 2, choices: [{ id: 'bleiben', when: { slot: 'tasche', contains: 'brief' }, do: [{ ending: 'nacht' }] }] }
        },
        rules: [{ id: 'dunkel', when: { meter: 'watches', lte: 3 }, do: [{ advance: 'phase' }] }],
        windows: {
            begegnung: {
                trigger: 'enter', at: ['steg'], when: { visited: 'haus' }, instances: 1,
                cast: ['faehrmann'], bundles: { mut: [{ add: { watches: 1 } }] },
                fallbacks: [{ id: 'a', lines: 2, options: [{ id: 'ja', bundle: 'mut' }, { id: 'nein' }] }, { id: 'b' }]
            }
        },
        ai: {
            tone: 'ruhig', world: ['Fluss'],
            persons: { faehrmann: { persona: 'alt', knows: [{ fact: 'Er war Lotse.', unlockedBy: 'topic:faehrmann.fahrt' }] } },
            windows: { begegnung: { purpose: 'treffen', brief: 'kurz' } },
            secrets: [{ fact: 'Die Fähre ist alt.', unlockedBy: 'beat:prolog' }]
        }
    };
}

function expectError(mutate, file, fragment) {
    const files = validPack();
    mutate(files);
    const errors = j(SG.packSchema.check(files));
    assert.ok(errors.some((e) => e.startsWith(file + ': ') && e.includes(fragment)),
        'expected "' + fragment + '" in ' + file + ', got:\n' + errors.join('\n'));
}

await check('valid pack has no errors', () => {
    assert.deepEqual(j(SG.packSchema.check(validPack())), []);
});

await check('story.music: an object of up to 16 cue ids with audio/<name>.ogg files', () => {
    const errorsOf = (music) => {
        const files = validPack();
        files.story.music = music;
        return j(SG.packSchema.check(files));
    };
    assert.deepEqual(errorsOf({ thema: 'audio/thema.ogg', other_1: 'audio/a-b_c.ogg' }), []);
    assert.deepEqual(errorsOf({}), []);
    const has = (errors, fragment) => errors.some((e) => e.startsWith('story.json: ') && e.includes(fragment));
    assert.ok(has(errorsOf([]), 'music: must be an object'));
    for (const bad of ['thema.ogg', 'audio/thema.mp3', 'audio/../a.ogg', 'audio/A.ogg', 'audio/a/b.ogg', 'https://x.test/a.ogg', 5, null]) {
        assert.ok(has(errorsOf({ thema: bad }), 'music.thema: must be a file like audio/name.ogg'), String(bad));
    }
    assert.ok(has(errorsOf({ 'Bad-Id': 'audio/a.ogg' }), 'invalid cue id "Bad-Id"'));
    const many = {};
    for (let i = 0; i < 17; i++) many['s' + i] = 'audio/s' + i + '.ogg';
    assert.ok(has(errorsOf(many), 'at most 16'));
});

await check('exports file and node lists', () => {
    assert.deepEqual(j(SG.packSchema.FILES), ['story', 'places', 'things', 'people', 'dialogue', 'beats', 'rules', 'windows', 'ai']);
    assert.equal(SG.packSchema.CONDITIONS.length, 16);
    assert.ok(SG.packSchema.CONDITIONS.includes('chance'));
    assert.equal(SG.packSchema.EFFECTS.length, 16);
    assert.ok(SG.packSchema.EFFECTS.includes('slotPut'));
});

await check('check never throws on garbage', () => {
    const errors = j(SG.packSchema.check(null));
    assert.equal(errors.length, 9);
    assert.ok(errors.every((e) => e.endsWith(': (root): missing file')));
    const wrong = j(SG.packSchema.check(Object.assign(validPack(), { rules: {} })));
    assert.ok(wrong.includes('rules.json: (root): must be an array'));
});

await check('error: missing file', () => expectError((f) => { delete f.ai; }, 'ai.json', 'missing file'));

await check('error: bad id', () => expectError((f) => { f.places['Bad-Id'] = {}; }, 'places.json', 'invalid id "Bad-Id"'));

await check('error: unknown condition node', () => expectError((f) => {
    f.places.steg.exits.n.when = { flg: 'x' };
}, 'places.json', 'steg.exits.n.when: unknown condition node (flg)'));

await check('error: unknown effect node', () => expectError((f) => {
    f.rules[0].do = [{ explode: true }];
}, 'rules.json', '[0].do[0]: unknown effect node (explode)'));

await check('error: dangling exit', () => expectError((f) => {
    f.places.haus.exits.s.to = 'nirgends';
}, 'places.json', 'haus.exits.s.to: unknown place "nirgends"'));

await check('error: unknown meter in a cost', () => expectError((f) => {
    f.things.glocke.verbs.use[0].cost = { gold: 1 };
}, 'things.json', 'unknown meter "gold"'));

await check('topic lines: 0 needs a beat effect, negative is refused', () => {
    const errorsOf = (topic) => {
        const files = validPack();
        files.dialogue.faehrmann.topics.push(topic);
        return j(SG.packSchema.check(files));
    };
    assert.deepEqual(errorsOf({ id: 'stumm', lines: 0, do: [{ beat: 'prolog' }] }), []);
    assert.ok(errorsOf({ id: 'stumm', lines: 0 }).some((e) => e.includes('a topic with no lines must play a beat')));
    assert.ok(errorsOf({ id: 'stumm', lines: 0, do: [{ set: 'x' }] }).some((e) => e.includes('a topic with no lines must play a beat')));
    assert.ok(errorsOf({ id: 'stumm', lines: -1, do: [{ beat: 'prolog' }] }).some((e) => e.includes('must be a whole number >= 0')));
});

await check('look ids are unique across things, people and inventory, including items granted from a pool', () => {
    expectError(f => { f.things.faehrmann = {}; }, 'things.json', 'faehrmann: look:faehrmann');
    expectError(f => { f.story.items.push('glocke'); }, 'things.json', 'glocke: look:glocke');
    expectError(f => { f.story.items.push('faehrmann'); }, 'people.json', 'faehrmann: look:faehrmann');
    expectError(f => { f.things.lampe = {}; }, 'things.json', 'lampe: look:lampe');
    const files = validPack();
    files.things.brief = {};
    assert.deepEqual(j(SG.packSchema.check(files)), [], 'a slot-only find has no inventory look command');
});

await check('explicit and default enter windows require places, phase windows do not', () => {
    expectError(f => { f.windows.begegnung.at = []; }, 'windows.json', 'begegnung.at: enter');
    expectError(f => {
        delete f.windows.begegnung.trigger;
        delete f.windows.begegnung.at;
    }, 'windows.json', 'begegnung.at: enter');
    expectError(f => { f.windows.begegnung.at = ['fern']; }, 'windows.json', 'unknown place "fern"');
    const files = validPack();
    files.windows.begegnung.trigger = 'phase';
    delete files.windows.begegnung.at;
    assert.deepEqual(j(SG.packSchema.check(files)), []);
});

await check('story verbs belong to the declared target kind and targetless cases to their own entry', () => {
    expectError(f => {
        f.story.verbs.fragen = { target: 'person' };
        f.things.glocke.verbs.fragen = [{}];
    }, 'things.json', 'glocke.verbs.fragen:');
    expectError(f => {
        f.story.verbs.drehen = { target: 'thing' };
        f.people.faehrmann.verbs = { drehen: [{}] };
    }, 'people.json', 'faehrmann.verbs.drehen:');
    expectError(f => { f.things.glocke.verbs.pfeifen = [{}]; }, 'things.json', 'glocke.verbs.pfeifen:');
    const files = validPack();
    files.story.verbs.fragen = { target: 'person' };
    files.people.faehrmann.verbs = { fragen: [{}] };
    assert.deepEqual(j(SG.packSchema.check(files)), []);
});

await check('a targetless verb needs at least one case that can run without an item', () => {
    for (const entry of [undefined, {}, { verbs: { pfeifen: [] } }, { verbs: { pfeifen: [{ with: 'schluessel' }] } }]) {
        expectError(f => {
            if (entry) f.things.pfeifen = entry;
            else delete f.things.pfeifen;
        }, 'story.json', 'verbs.pfeifen:');
    }
});

await check('error: too few fallbacks', () => expectError((f) => {
    f.windows.begegnung.fallbacks = [{ id: 'a' }];
}, 'windows.json', 'needs at least 2 fallbacks, has 1'));

await check('error: bad unlockedBy', () => expectError((f) => {
    f.ai.persons.faehrmann.knows[0].unlockedBy = 'quest:x';
}, 'ai.json', 'invalid unlockedBy "quest:x"'));

await check('error: the entry of a story verb cannot stand in a place', () => expectError((f) => {
    f.places.steg.variants[0].things = [{ id: 'pfeifen' }];
}, 'places.json', 'steg.variants[0].things[0]: thing pfeifen is the entry of a story verb and cannot stand in a place'));

summary();
