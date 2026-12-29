// AuraSaga engine suite: start, every command kind, refusals, rules, beats, windows, endings and applyOption.
import assert from 'node:assert/strict';
import { loadCore, check, summary, scanCore } from './aura-saga-test-kit.mjs';

const SG = loadCore(['core', 'rng', 'pack-schema', 'pack', 'rules', 'text', 'world', 'state', 'dialogue', 'commands',
    'engine', 'triggers']);

const plain = (v) => JSON.parse(JSON.stringify(v));
const ids = (list) => plain(list).map((c) => c.id);

const FILES = {
    story: {
        v: 1, id: 'engfx', sourceLocale: 'de',
        start: { place: 'steg', beat: 'prolog' },
        meters: {
            kraft: { min: 0, max: 5, start: 1, hud: 'counter' },
            mut: { min: 0, max: 3, start: 0, hud: 'pips' }
        },
        sets: {},
        slots: { tasche: { cap: 1, pool: ['brief', 'lampe'] } },
        items: ['schluessel'],
        records: { log: ['wahr', 'falsch'] },
        chapters: [{ id: 'abend', phases: ['daemmerung', 'nacht'] }],
        verbs: { pfeifen: { target: 'none' } },
        endings: ['nacht'],
        music: { thema: 'audio/thema.ogg' }
    },
    places: {
        steg: {
            image: 'steg',
            exits: { n: { to: 'haus' }, e: { to: 'ufer', cost: { kraft: 1 } } },
            things: [{ id: 'kiste', when: { not: { has: 'schluessel' } } }, 'tuer'],
            people: ['faehrmann']
        },
        haus: { image: 'haus', open: { phase: 'daemmerung' }, exits: { s: { to: 'steg' } }, things: [], people: [] },
        ufer: { image: 'ufer', exits: { w: { to: 'steg' } }, things: [], people: [] }
    },
    things: {
        kiste: { verbs: { take: [{ do: [{ give: 'schluessel' }] }] } },
        tuer: {
            verbs: {
                look: [{ when: { flag: 'tuer_offen' }, say: 'offen' }],
                use: [{ with: 'schluessel', do: [{ set: 'tuer_offen' }], say: 'auf' }]
            }
        },
        pfeifen: {
            verbs: { pfeifen: [{ when: { not: { flag: 'gepfiffen' } }, do: [{ set: 'gepfiffen' }, { advance: 'phase' }] }] }
        }
    },
    people: { faehrmann: { dialogue: 'faehrmann' } },
    dialogue: {
        faehrmann: {
            greet: [{ say: 'erst' }],
            topics: [{ id: 'fahrt' }, { id: 'name', once: true, lines: 2, do: [{ add: { mut: 1 } }] }]
        }
    },
    beats: {
        prolog: { lines: 2, scene: { music: 'thema' } },
        eintrag: {
            lines: 1,
            choices: [
                { id: 'wahr', do: [{ record: { entry: 'log', variant: 'wahr' } }] },
                { id: 'falsch', do: [{ record: { entry: 'log', variant: 'falsch' } }] }
            ]
        },
        arm: { lines: 1, choices: [{ id: 'zahlen', cost: { mut: 1 }, do: [] }] }
    },
    rules: [
        { id: 'haus_beat', when: { at: 'haus' }, do: [{ beat: 'eintrag' }] },
        { id: 'warn', when: { meter: 'kraft', lte: 0 }, do: [{ journal: 'warn' }] },
        { id: 'ende', when: { all: [{ flag: 'gepfiffen' }, { meter: 'kraft', lte: 0 }] }, do: [{ ending: 'nacht' }] },
        { id: 'arm_beat', when: { flag: 'arm_an' }, do: [{ beat: 'arm' }] },
        { id: 'steg_beat', when: { all: [{ at: 'steg' }, { flag: 'steg_an' }] }, do: [{ beat: 'eintrag' }] },
        { id: 'tick', once: false, when: { flag: 'tick_an' }, do: [{ add: { mut: 1 } }] },
        { id: 'tock', when: { flag: 'tick_an' }, do: [{ journal: 'tock' }] }
    ],
    windows: {
        begegnung: {
            trigger: 'enter', at: ['steg'], when: { visited: 'haus' }, instances: 1, cooldown: 0,
            reads: ['place'], cast: ['faehrmann'], images: [], sprites: [],
            bundles: { mut: [{ add: { mut: 1 } }] }, maxWords: 140,
            fallbacks: [{ id: 'a', lines: 1 }, { id: 'b', lines: 1 }]
        },
        traum: {
            trigger: 'phase', at: [], when: { phase: 'nacht' }, instances: 2, cooldown: 0,
            reads: ['phase'], cast: [], images: [], sprites: [], bundles: {}, maxWords: 140,
            fallbacks: [{ id: 'a', lines: 1 }, { id: 'b', lines: 1 }]
        }
    },
    ai: {
        tone: 'ruhig', world: ['Ein Steg am Fluss.'], persons: {},
        windows: { begegnung: { purpose: 'Begegnung am Steg', brief: 'Kurz.' }, traum: { purpose: 'Ein Traum', brief: 'Kurz.' } },
        secrets: []
    }
};

const pack = SG.pack.build(FILES);
const list = (state) => SG.commands.list(pack, state);
const find = (state, id) => plain(SG.commands.find(list(state), id));
const START_IDS = ['go:n', 'go:e', 'look', 'look:kiste', 'take:kiste', 'look:tuer', 'talk:faehrmann', 'look:faehrmann', 'pfeifen'];

let steps = 0;

// Every apply goes through here: the input state must be deep-equal before and after.
function step(state, command) {
    const before = JSON.stringify(state);
    const out = SG.engine.apply(pack, state, command);
    assert.equal(JSON.stringify(state), before, 'apply mutated its input state for ' + command);
    steps += 1;
    return out;
}

function option(state, windowId, choice) {
    const before = JSON.stringify(state);
    const out = SG.engine.applyOption(pack, state, windowId, choice);
    assert.equal(JSON.stringify(state), before, 'applyOption mutated its input state');
    steps += 1;
    return out;
}

function brief(events) {
    return plain(events).map((e) => {
        switch (e.t) {
            case 'text': return 'text ' + e.key + (e.speaker ? '@' + e.speaker : '');
            case 'place': return 'place ' + e.id;
            case 'meter': return 'meter ' + e.id + ' ' + e.from + '->' + e.to;
            case 'item': return 'item ' + e.id;
            case 'slot': return 'slot ' + e.slot + ' ' + e.id;
            case 'record': return 'record ' + e.entry + ' ' + e.variant;
            case 'journal': return 'journal ' + e.key;
            case 'cue': return 'cue ' + e.kind + ' ' + e.id;
            case 'phase': return 'phase';
            case 'choices': return 'choices ' + e.beat + ' ' + e.options.map((o) => o.id).join(',');
            case 'talk': return 'talk ' + e.person + ' ' + e.on;
            case 'topics': return 'topics ' + e.person + ' ' + e.options.map((o) => o.id).join(',');
            case 'window': return 'window ' + e.id + ' ' + e.instance;
            case 'refuse': return 'refuse ' + e.why + ' ' + e.key;
            case 'ending': return 'ending ' + e.id;
            default: return e.t;
        }
    });
}

const journals = (events) => brief(events).filter((line) => line.startsWith('journal '));

let s0;
let s0json;
let s1;
let s2;
let c1;
let c2;
let t1;
let p1;

await check('start emits the place, its description and the start beat', () => {
    s0 = SG.engine.start(pack, 'seed-1');
    s0json = JSON.stringify(s0.state);
    assert.deepEqual(brief(s0.events), ['place steg', 'text saga.engfx.place.steg.desc',
        'text saga.engfx.beat.prolog.1', 'text saga.engfx.beat.prolog.2', 'cue music thema']);
    assert.equal(s0.state.turns, 0);
    assert.equal(s0.state.place, 'steg');
    assert.equal(s0.state.seen['beat:prolog'], true);
    assert.deepEqual(plain(s0.state.queue), []);
    assert.equal(s0.state.beat, null);
    assert.deepEqual(ids(list(s0.state)), START_IDS);
});

await check('a valid move enters the place and plays its beat', () => {
    s1 = step(s0.state, 'go:n');
    assert.deepEqual(brief(s1.events), ['place haus', 'text saga.engfx.place.haus.desc',
        'text saga.engfx.beat.eintrag.1', 'choices eintrag wahr,falsch']);
    assert.equal(s1.state.place, 'haus');
    assert.equal(s1.state.turns, 1);
    assert.deepEqual(plain(s1.state.beat), { id: 'eintrag' });
});

await check('an unknown exit is refused and the state stays unchanged', () => {
    const r = step(s0.state, 'go:w');
    assert.deepEqual(brief(r.events), ['refuse unknown saga.ui.refuse.unknown']);
    assert.equal(JSON.stringify(r.state), JSON.stringify(s0.state));
    assert.equal(r.state.turns, 0);
});

await check('look describes the place again', () => {
    const r = step(s0.state, 'look');
    assert.deepEqual(brief(r.events), ['text saga.engfx.place.steg.desc']);
    assert.equal(r.state.turns, 1);
});

await check('a cost is paid and refused at the minimum', () => {
    c1 = step(s0.state, 'go:e');
    assert.deepEqual(brief(c1.events), ['meter kraft 1->0', 'place ufer', 'text saga.engfx.place.ufer.desc',
        'journal saga.engfx.journal.warn']);
    assert.equal(c1.state.meters.kraft, 0);
    c2 = step(c1.state, 'go:w');
    assert.deepEqual(brief(c2.events), ['place steg', 'text saga.engfx.place.steg.desc']);
    assert.equal(find(c2.state, 'go:e').enabled, false);
    const r = step(c2.state, 'go:e');
    assert.deepEqual(brief(r.events), ['refuse cost saga.ui.refuse.cost']);
    assert.equal(JSON.stringify(r.state), JSON.stringify(c2.state));
    assert.equal(r.state.turns, 2);
});

await check('take gives the item and the thing disappears through its when', () => {
    t1 = step(s0.state, 'take:kiste');
    assert.deepEqual(brief(t1.events), ['item schluessel', 'text saga.engfx.thing.kiste.take.default']);
    assert.deepEqual(plain(t1.state.items), ['schluessel']);
    assert.deepEqual(ids(list(t1.state)), ['go:n', 'go:e', 'look', 'look:tuer', 'talk:faehrmann', 'look:faehrmann',
        'look:schluessel', 'use:tuer>schluessel', 'pfeifen']);
});

await check('a use case with an item and look cases', () => {
    const before = step(t1.state, 'look:tuer');
    assert.deepEqual(brief(before.events), ['text saga.engfx.thing.tuer.look.default']);
    const used = step(t1.state, 'use:tuer>schluessel');
    assert.deepEqual(brief(used.events), ['text saga.engfx.thing.tuer.use.auf']);
    assert.equal(used.state.flags.tuer_offen, true);
    const after = step(used.state, 'look:tuer');
    assert.deepEqual(brief(after.events), ['text saga.engfx.thing.tuer.look.offen']);
    const item = step(t1.state, 'look:schluessel');
    assert.deepEqual(brief(item.events), ['text saga.engfx.item.schluessel.look']);
});

await check('a story verb advances the phase and a phase window becomes due', () => {
    p1 = step(s0.state, 'pfeifen');
    assert.deepEqual(brief(p1.events), ['phase', 'text saga.engfx.thing.pfeifen.pfeifen.default', 'window traum 1']);
    assert.equal(SG.state.phaseId(pack, p1.state), 'nacht');
    assert.equal(p1.state.flags.gepfiffen, true);
    assert.deepEqual(plain(SG.triggers.windowsDue(pack, p1.state, { kind: 'phase' })), [{ id: 'traum', instance: 1 }]);
    assert.equal(find(p1.state, 'pfeifen'), null);
    const again = step(p1.state, 'pfeifen');
    assert.deepEqual(brief(again.events), ['refuse unknown saga.ui.refuse.unknown']);
    assert.equal(again.state.turns, 1);
});

await check('a closed place is refused with its closed key', () => {
    assert.equal(find(p1.state, 'go:n').enabled, false);
    const r = step(p1.state, 'go:n');
    assert.deepEqual(brief(r.events), ['refuse closed saga.engfx.place.haus.closed']);
    assert.equal(JSON.stringify(r.state), JSON.stringify(p1.state));
    assert.equal(r.state.turns, 1);
});

await check('a topic checks its meter before payment and runs its lines and effects exactly once', () => {
    const files = plain(FILES);
    files.dialogue.faehrmann.topics[1].when = { meter: 'kraft', gte: 1 };
    files.dialogue.faehrmann.topics[1].cost = { kraft: 1 };
    const p = SG.pack.build(files);
    const talking = SG.engine.apply(p, SG.engine.start(p, 's').state, 'talk:faehrmann').state;
    const r = SG.engine.apply(p, talking, 'topic:name');
    assert.equal(talking.meters.kraft, 1);
    assert.equal(r.state.turns, talking.turns + 1);
    assert.equal(r.state.meters.kraft, 0);
    assert.equal(r.state.seen['topic:faehrmann.name'], true);
    assert.deepEqual(brief(r.events), ['meter kraft 1->0', 'text saga.engfx.topic.faehrmann.name.1@faehrmann',
        'text saga.engfx.topic.faehrmann.name.2@faehrmann', 'meter mut 0->1', 'topics faehrmann fahrt', 'journal saga.engfx.journal.warn']);
    assert.equal(SG.engine.apply(p, r.state, 'topic:name').state, r.state);
});

await check('talk mode offers topics, drops a once topic and leaves', () => {
    const a = step(s0.state, 'talk:faehrmann');
    assert.deepEqual(brief(a.events), ['talk faehrmann true', 'text saga.engfx.greet.faehrmann.erst@faehrmann',
        'topics faehrmann fahrt,name']);
    assert.deepEqual(ids(list(a.state)), ['topic:fahrt', 'topic:name', 'leave']);
    const b = step(a.state, 'topic:name');
    assert.deepEqual(brief(b.events), ['text saga.engfx.topic.faehrmann.name.1@faehrmann',
        'text saga.engfx.topic.faehrmann.name.2@faehrmann', 'meter mut 0->1', 'topics faehrmann fahrt']);
    assert.equal(b.state.seen['topic:faehrmann.name'], true);
    assert.deepEqual(ids(list(b.state)), ['topic:fahrt', 'leave']);
    const c = step(b.state, 'leave');
    assert.deepEqual(brief(c.events), ['talk faehrmann false']);
    assert.equal(c.state.talk, null);
    assert.deepEqual(ids(list(c.state)), START_IDS);
});

await check('a beat with choices limits the list and a choice writes a record', () => {
    assert.deepEqual(ids(list(s1.state)), ['choose:wahr', 'choose:falsch']);
    const blocked = step(s1.state, 'go:s');
    assert.deepEqual(brief(blocked.events), ['refuse unknown saga.ui.refuse.unknown']);
    s2 = step(s1.state, 'choose:falsch');
    assert.deepEqual(brief(s2.events), ['record log falsch']);
    assert.equal(s2.state.beat, null);
    assert.equal(s2.state.turns, 2);
    assert.equal(SG.rules.test(pack, s2.state, { record: 'log', is: 'falsch' }, {}), true);
    assert.deepEqual(ids(list(s2.state)), ['go:s', 'look', 'pfeifen']);
});

await check('slot put, remove and full', () => {
    const st = plain(s0.state);
    st.flags.found_brief = true;
    st.flags.found_lampe = true;
    assert.deepEqual(ids(list(st)).slice(-2), ['slot:tasche+brief', 'slot:tasche+lampe']);
    const put = step(st, 'slot:tasche+brief');
    assert.deepEqual(brief(put.events), ['slot tasche brief']);
    assert.deepEqual(plain(put.state.slots.tasche), ['brief']);
    assert.deepEqual(ids(list(put.state)).slice(-2), ['slot:tasche-brief', 'slot:tasche+lampe']);
    assert.equal(find(put.state, 'slot:tasche+lampe').enabled, false);
    const full = step(put.state, 'slot:tasche+lampe');
    assert.deepEqual(brief(full.events), ['refuse full saga.ui.refuse.full']);
    assert.equal(JSON.stringify(full.state), JSON.stringify(put.state));
    const out = step(put.state, 'slot:tasche-brief');
    assert.deepEqual(brief(out.events), ['slot tasche brief']);
    assert.deepEqual(plain(out.state.slots.tasche), []);
});

await check('a rule fires once and a second rule ends the story', () => {
    assert.deepEqual(journals(c1.events), ['journal saga.engfx.journal.warn']);
    assert.deepEqual(journals(c2.events), []);
    assert.equal(c2.state.seen['rule:warn'], true);
    const e = step(c2.state, 'pfeifen');
    assert.deepEqual(brief(e.events), ['phase', 'text saga.engfx.thing.pfeifen.pfeifen.default', 'ending nacht']);
    assert.equal(e.state.ending, 'nacht');
    assert.equal(e.state.seen['rule:ende'], true);
    assert.deepEqual(ids(list(e.state)), []);
});

await check('an enter window is due once and applyOption plays it', () => {
    const s3 = step(s2.state, 'go:s');
    assert.deepEqual(brief(s3.events), ['place steg', 'text saga.engfx.place.steg.desc', 'window begegnung 1']);
    assert.deepEqual(plain(SG.triggers.windowsDue(pack, s3.state, { kind: 'enter' })), [{ id: 'begegnung', instance: 1 }]);
    const s4 = option(s3.state, 'begegnung', { bundle: 'mut', fallback: 'a', fact: 'Der Faehrmann nickte.' });
    assert.deepEqual(brief(s4.events), ['meter mut 0->1']);
    assert.deepEqual(plain(s4.state.windows.begegnung), { played: 1, last: 3 });
    assert.equal(s4.state.turns, 3);
    assert.equal(s4.state.meters.mut, 1);
    assert.equal(s4.state.seen['window:begegnung'], true);
    assert.equal(s4.state.seen['fallback:begegnung.a'], true);
    const chronicle = plain(s4.state.chronicle);
    assert.ok(chronicle[chronicle.length - 1].includes('Der Faehrmann nickte.'));
    assert.deepEqual(plain(SG.triggers.windowsDue(pack, s4.state, { kind: 'enter' })), []);
    const back = step(step(s4.state, 'go:n').state, 'go:s');
    assert.deepEqual(brief(back.events), ['place steg', 'text saga.engfx.place.steg.desc']);
});

await check('a beat whose only choice cannot be paid does not wait', () => {
    const st = plain(s0.state);
    st.flags.arm_an = true;
    const r = step(st, 'look');
    assert.equal(r.state.beat, null);
    assert.ok(!plain(r.events).some((e) => e.t === 'choices'), 'choices event emitted');
    assert.ok(brief(r.events).includes('text saga.engfx.beat.arm.1'));
    assert.ok(ids(list(r.state)).includes('look'));
});

await check('a blocked enter window waits in pending and opens after the choice', () => {
    const st = plain(s2.state);
    st.flags.steg_an = true;
    const a = step(st, 'go:s');
    const types = plain(a.events).map((e) => e.t);
    assert.ok(types.includes('choices') && !types.includes('window'), brief(a.events).join(' | '));
    assert.deepEqual(plain(a.state.pending), ['enter']);
    const b = step(a.state, 'choose:wahr');
    assert.ok(brief(b.events).includes('window begegnung 1'), brief(b.events).join(' | '));
    assert.deepEqual(plain(b.state.pending), []);
});

await check('applyOption refuses after an ending and for a used-up window', () => {
    const ended = step(c2.state, 'pfeifen').state;
    assert.equal(ended.ending, 'nacht');
    const r = option(ended, 'begegnung', { bundle: 'mut' });
    assert.equal(r.state, ended);
    assert.deepEqual(brief(r.events), ['refuse unknown saga.ui.refuse.unknown']);
    const w = step(s2.state, 'go:s').state;
    const once = option(w, 'begegnung', { bundle: 'mut' });
    assert.equal(once.state.windows.begegnung.played, 1);
    const twice = option(once.state, 'begegnung', { bundle: 'mut' });
    assert.equal(twice.state, once.state);
    assert.deepEqual(brief(twice.events), ['refuse unknown saga.ui.refuse.unknown']);
    assert.equal(twice.state.windows.begegnung.played, 1);
});

await check('a repeating rule ticks once per command and not after a window option', () => {
    const st = plain(s0.state);
    st.flags.tick_an = true;
    const a = step(st, 'look');
    assert.equal(a.state.meters.mut, 1);
    assert.deepEqual(journals(a.events), ['journal saga.engfx.journal.tock']);
    const b = step(a.state, 'look');
    assert.equal(b.state.meters.mut, 2);
    assert.deepEqual(journals(b.events), []);
    const c = option(b.state, 'begegnung', {});
    assert.equal(c.state.meters.mut, 2);
});

await check('apply never mutates its input state', () => {
    assert.equal(JSON.stringify(s0.state), s0json);
    assert.ok(steps >= 20, 'only ' + steps + ' steps ran');
});

// ---- move ends a talk --------------------------------------------------------------------------

function moveTalkPack() {
    const files = plain(FILES);
    files.dialogue.faehrmann.topics.push({ id: 'reise', do: [{ beat: 'weg' }] }, { id: 'rat', do: [{ beat: 'still' }] });
    files.beats.weg = { lines: 1, choices: [{ id: 'los', do: [{ move: 'ufer' }] }] };
    files.beats.still = { lines: 1, choices: [{ id: 'ok', do: [] }] };
    return SG.pack.build(files);
}

await check('a move in a beat choice played from a topic ends the talk', () => {
    const mp = moveTalkPack();
    const talking = SG.engine.apply(mp, SG.engine.start(mp, 's').state, 'talk:faehrmann').state;
    const a = SG.engine.apply(mp, talking, 'topic:reise');
    assert.deepEqual(plain(a.state.talk), { person: 'faehrmann' }, 'the talk is still open while the beat waits');
    const b = SG.engine.apply(mp, a.state, 'choose:los');
    assert.equal(b.state.talk, null);
    assert.equal(b.state.place, 'ufer');
    assert.ok(plain(b.events).some((e) => e.t === 'talk' && e.person === 'faehrmann' && e.on === false), 'talk-off event emitted');
});

await check('a silent topic (lines 0) plays its beat and logs no speaker line', () => {
    const files = plain(FILES);
    files.dialogue.faehrmann.topics.push({ id: 'stumm', lines: 0, do: [{ beat: 'still' }] });
    files.beats.still = { lines: 1, choices: [{ id: 'ok', do: [] }] };
    const mp = SG.pack.build(files);
    const talking = SG.engine.apply(mp, SG.engine.start(mp, 's').state, 'talk:faehrmann').state;
    const a = SG.engine.apply(mp, talking, 'topic:stumm');
    const texts = plain(a.events).filter((e) => e.t === 'text');
    assert.ok(texts.length >= 1 && texts.every((e) => !e.key.includes('topic.faehrmann.stumm') && e.speaker !== 'faehrmann'),
        JSON.stringify(texts));
});

await check('a beat without a move played from a topic leaves the talk open', () => {
    const mp = moveTalkPack();
    const talking = SG.engine.apply(mp, SG.engine.start(mp, 's').state, 'talk:faehrmann').state;
    const a = SG.engine.apply(mp, talking, 'topic:rat');
    const b = SG.engine.apply(mp, a.state, 'choose:ok');
    assert.deepEqual(plain(b.state.talk), { person: 'faehrmann' });
    assert.equal(b.state.place, 'steg');
});

// ---- applyTalk --------------------------------------------------------------------------------

function talkPack() {
    const files = plain(FILES);
    files.people.faehrmann.ai = 'fae';
    files.ai.persons = { fae: { persona: 'Wortkarg.', talkBundles: { vertrauen: [{ add: { mut: 1 } }], zu: [{ set: 'zu_an' }] } } };
    return SG.pack.build(files);
}

await check('applyTalk applies a bundle once per person and run, and sets the seen key', () => {
    const tp = talkPack();
    const talking = SG.engine.apply(tp, SG.engine.start(tp, 's').state, 'talk:faehrmann').state;
    assert.deepEqual(plain(talking.talk), { person: 'faehrmann' });
    const before = JSON.stringify(talking);
    const a = SG.engine.applyTalk(tp, talking, { bundle: 'vertrauen' });
    assert.equal(JSON.stringify(talking), before, 'applyTalk mutated its input');
    assert.deepEqual(brief(a.events), ['meter mut 0->1']);
    assert.equal(a.state.meters.mut, 1);
    assert.equal(a.state.seen['talk:faehrmann.vertrauen'], true);
    assert.equal(a.state.turns, talking.turns);
    assert.deepEqual(plain(a.state.talk), { person: 'faehrmann' });
    const again = SG.engine.applyTalk(tp, a.state, { bundle: 'vertrauen' });
    assert.equal(again.state, a.state);
    assert.deepEqual(plain(again.events), []);
    // The seen key survives normalise; an unknown bundle or person does not.
    const kept = SG.state.normalise(tp, Object.assign(plain(a.state), { seen: { 'talk:faehrmann.vertrauen': true, 'talk:faehrmann.nope': true, 'talk:ghost.vertrauen': true } }));
    assert.deepEqual(Object.keys(kept.seen), ['talk:faehrmann.vertrauen']);
    assert.deepEqual(Object.keys(SG.state.normalise(pack, { seen: { 'talk:faehrmann.vertrauen': true } }).seen), []);
});

await check('normalise keeps a talk key while the persona data is missing, drops it for a person without a persona', () => {
    const keys = { seen: { 'talk:faehrmann.vertrauen': true, 'talk:faehrmann.nope': true } };
    const seenOf = (p, s) => Object.keys(SG.state.normalise(p, s).seen);
    // talk bundles loaded: a missing bundle is dropped
    assert.deepEqual(seenOf(talkPack(), keys), ['talk:faehrmann.vertrauen']);
    // the persona is known but its talkBundles are empty: both keys stay
    const empty = plain(FILES);
    empty.people.faehrmann.ai = 'fae';
    empty.ai.persons = { fae: { persona: 'Wortkarg.', talkBundles: {} } };
    assert.deepEqual(seenOf(SG.pack.build(empty), keys), ['talk:faehrmann.vertrauen', 'talk:faehrmann.nope']);
    // no ai file at all: both keys stay
    assert.deepEqual(seenOf(Object.assign({}, talkPack(), { ai: null }), keys), ['talk:faehrmann.vertrauen', 'talk:faehrmann.nope']);
    // a person without an ai reference: dropped
    assert.deepEqual(seenOf(pack, keys), []);
});

await check('applyTalk ends the talk, runs bundle and end together, and ignores an empty result', () => {
    const tp = talkPack();
    const talking = SG.engine.apply(tp, SG.engine.start(tp, 's').state, 'talk:faehrmann').state;
    const e = SG.engine.applyTalk(tp, talking, { end: true });
    assert.equal(e.state.talk, null);
    assert.deepEqual(brief(e.events), ['talk faehrmann false']);
    assert.equal(e.state.turns, talking.turns);
    const both = SG.engine.applyTalk(tp, talking, { bundle: 'zu', end: true });
    assert.deepEqual(brief(both.events), ['talk faehrmann false']);
    assert.equal(both.state.flags.zu_an, true);
    assert.equal(both.state.talk, null);
    for (const none of [{}, { bundle: 'unbekannt' }, { bundle: null, end: false }, null]) {
        const r = SG.engine.applyTalk(tp, talking, none);
        assert.equal(r.state, talking);
        assert.deepEqual(plain(r.events), []);
    }
});

await check('applyTalk refuses without a talk, without a persona and after an ending', () => {
    const tp = talkPack();
    const idle = SG.engine.start(tp, 's').state;
    const none = SG.engine.applyTalk(tp, idle, { bundle: 'vertrauen' });
    assert.equal(none.state, idle);
    assert.deepEqual(brief(none.events).length, 1);
    assert.equal(plain(none.events)[0].t, 'refuse');
    // The plain pack has a person without a persona.
    const talking = step(s0.state, 'talk:faehrmann').state;
    const r = SG.engine.applyTalk(pack, talking, { bundle: 'vertrauen', end: true });
    assert.equal(r.state, talking);
    assert.equal(plain(r.events)[0].t, 'refuse');
    const ended = Object.assign(plain(SG.engine.apply(tp, idle, 'talk:faehrmann').state), { ending: 'nacht' });
    assert.equal(plain(SG.engine.applyTalk(tp, ended, { end: true }).events)[0].t, 'refuse');
});

await check('triggers and engine pass the core scan', () => {
    assert.deepEqual(scanCore('triggers').concat(scanCore('engine')), []);
});

summary();
