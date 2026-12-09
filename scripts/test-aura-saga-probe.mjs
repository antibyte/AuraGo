// AuraSaga probe suite: the test story "Die letzte Fähre" builds, its compiled text is current, and three scripted
// walkthroughs reach the endings ueberfahrt, bleiben and nacht under the frozen P1 contract.
import assert from 'node:assert/strict';
import { loadCore, check, summary, readJson, readPackFiles, readTable, ROOT_DIR } from './aura-saga-test-kit.mjs';
import { compileStory, checkOutput } from './aura-saga-text.mjs';

const SG = loadCore(['core', 'pack', 'rules', 'text', 'world', 'state', 'dialogue', 'commands', 'engine', 'triggers',
    'lexicon', 'parser', 'director']);
const SEED = 'probe-walkthrough';
const table = readTable('ui/3d/aura-saga/v1/probe/text/de.json');
// SG.text and SG.commands.names take a list of flat tables (plan section 2.9).
const tables = [table];
const plain = (value) => JSON.parse(JSON.stringify(value === undefined ? null : value));
let pack = null;

// Every story text key that an event names must exist in the compiled table.
function assertKeys(events, where) {
    for (const e of events) {
        const keys = [];
        if (typeof e.key === 'string') keys.push(e.key);
        if (Array.isArray(e.options)) for (const o of e.options) if (typeof o.key === 'string') keys.push(o.key);
        for (const k of keys) {
            if (k.startsWith('saga.probe.')) {
                assert.ok(typeof table[k] === 'string' && table[k] !== '', `${where}: missing text ${k}`);
            }
        }
    }
}

// Apply one command id; it must not be refused. Window events are answered with the fallback that
// SG.director.pickFallback chooses and the option named in answers[windowId] (required when the fallback has options).
function step(state, id, answers) {
    const res = SG.engine.apply(pack, state, id);
    let events = plain(res.events);
    const refused = events.find((e) => e.t === 'refuse');
    assert.equal(refused, undefined, `${id} was refused: ${JSON.stringify(refused)}`);
    assertKeys(events, id);
    let next = res.state;
    let windows = events.filter((e) => e.t === 'window');
    for (let guard = 0; windows.length; guard += 1) {
        assert.ok(guard < 4, `${id}: window events do not settle`);
        const w = windows[0];
        const fb = plain(SG.director.pickFallback(pack, next, w.id));
        assert.ok(fb && fb.id, `${id}: no fallback for window ${w.id}`);
        const wanted = answers[w.id];
        assert.ok(fb.options.length === 0 || wanted !== undefined, `${id}: window ${w.id} needs an answer`);
        const option = fb.options.find((o) => o.id === wanted) || null;
        if (fb.options.length) assert.ok(option, `${id}: window ${w.id} fallback ${fb.id} has no option ${wanted}`);
        const out = SG.engine.applyOption(pack, next, w.id, { bundle: option ? option.bundle : null, fallback: fb.id, fact: null });
        const more = plain(out.events);
        assert.equal(more.find((e) => e.t === 'refuse'), undefined, `${id} > ${w.id}: refused`);
        assertKeys(more, `${id} > ${w.id}`);
        events = events.concat(more);
        next = out.state;
        windows = more.filter((e) => e.t === 'window');
    }
    return { state: next, events };
}

// Steps are command ids or { mark: name } entries that snapshot the state at that point.
function run(steps, answers = {}) {
    const started = SG.engine.start(pack, SEED);
    assertKeys(plain(started.events), 'start');
    let state = started.state;
    const marks = {};
    for (const entry of steps) {
        if (typeof entry === 'string') state = step(state, entry, answers).state;
        else marks[entry.mark] = state;
    }
    return { state, marks };
}

// Walkthrough "ueberfahrt" (ferry route). Start: watches 6, tide 0, helfer 0, phase daemmerung. No step costs a watch.
// go:n -> haus (open at dusk) | use:buch -> beat eintrag waits | choose:schonend -> records.fahrt = schonend
// take:lampe -> found_lampe | slot:tasche+lampe -> tasche [lampe]
// go:s -> steg; window begegnung (visited haus) answered 'ja' -> bundle mut -> helfer 1          [mark back: helfer 1]
// talk:faehrmann -> topic fahrt offered (record written) | topic:fahrt -> rule faehre: ende, move drueben, ending
// ueberfahrt. End: watches 6, tide 0, helfer 1, place drueben.
const walkUeberfahrt = ['go:n', 'use:buch', 'choose:schonend', 'take:lampe', 'slot:tasche+lampe', 'go:s', { mark: 'back' },
    'talk:faehrmann', 'topic:fahrt'];

// Walkthrough "bleiben". warten x3 at steg: watches 6 -> 5 -> 4 -> 3; at 3 rule nacht_faellt: phase nacht, tide 1,
// window traum (no options)                                                     [mark nacht: watches 3, tide 1, phase 1]
// pfeifen -> night case: gehoert, count 1, beat antwort waits                   [mark antwort: count 1, beat antwort]
// choose:bleiben -> ende, ending bleiben. End: watches 3, tide 1, count 1.
const walkBleiben = ['warten', 'warten', 'warten', { mark: 'nacht' }, 'pfeifen', { mark: 'antwort' }, 'choose:bleiben'];

// Walkthrough "nacht". go:n (6) | use:schrank -> schluessel, watches 5 | go:in -> kammer | take:brief | slot:tasche+brief
// go:down -> ufer (back stairs) | talk:kind                                     [mark vor_wort: words []]
// topic:wasser -> learn wasser                                                  [mark nach_wort: words [wasser]]
// topic:licht -> learn licht | leave | warten -> 4 | warten -> 3: nacht_faellt (phase nacht, tide 1), window traum
// warten -> 2: rule flut, tide 2                                                [mark flut: watches 2, tide 2]
// warten -> 1 | warten -> 0: rule wache_aus -> ending nacht. End: watches 0, tide 2, phase 1, place ufer.
const walkNacht = ['go:n', 'use:schrank', 'go:in', 'take:brief', 'slot:tasche+brief', 'go:down', 'talk:kind',
    { mark: 'vor_wort' }, 'topic:wasser', { mark: 'nach_wort' }, 'topic:licht', 'leave', 'warten', 'warten', 'warten',
    { mark: 'flut' }, 'warten', 'warten'];

let nachtRun = null;

await check('probe: the pack builds', () => {
    pack = SG.pack.build(readPackFiles('ui/3d/aura-saga/v1/probe'));
    assert.equal(pack.id, 'probe');
    assert.deepEqual(plain(Object.keys(pack.places)).sort(), ['drueben', 'haus', 'kahn', 'kammer', 'steg', 'ufer']);
    assert.deepEqual(plain(pack.story.endings), ['ueberfahrt', 'bleiben', 'nacht']);
});

await check('probe: the compiled text is current', () => {
    const result = compileStory('probe', null, ROOT_DIR);
    assert.deepEqual(result.errors, []);
    assert.equal(result.locale, 'de');
    assert.equal(checkOutput(result), null);
});

await check('probe: start puts the player on the landing with the prologue', () => {
    const { state, events } = SG.engine.start(pack, SEED);
    const ev = plain(events);
    assert.equal(state.place, 'steg');
    assert.equal(state.beat, null);
    assert.equal(state.meters.watches, 6);
    assert.ok(ev.some((e) => e.t === 'place' && e.id === 'steg'));
    assert.ok(ev.some((e) => e.t === 'text' && e.key === 'saga.probe.beat.prolog.1'));
    assert.ok(ev.some((e) => e.t === 'text' && e.key === 'saga.probe.beat.prolog.3'));
    assertKeys(ev, 'start');
});

await check('probe: walkthrough reaches ueberfahrt and quotes the record', () => {
    const { state, marks } = run(walkUeberfahrt, { begegnung: 'ja' });
    assert.equal(marks.back.meters.helfer, 1);
    assert.equal(marks.back.windows.begegnung.played, 1);
    assert.equal(state.ending, 'ueberfahrt');
    assert.equal(state.place, 'drueben');
    assert.equal(state.meters.watches, 6);
    assert.equal(state.records.fahrt, 'schonend');
    assert.deepEqual(plain(state.slots.tasche), ['lampe']);
    const segments = SG.text.segments(table['saga.probe.ending.ueberfahrt.1'], { pack, state, tables });
    const text = SG.text.plain(segments);
    assert.ok(text.includes(table['saga.probe.record.fahrt.schonend']), `ending text lacks the record: ${text}`);
});

await check('probe: walkthrough reaches bleiben through the night whistle', () => {
    const { state, marks } = run(walkBleiben);
    assert.equal(marks.nacht.meters.watches, 3);
    assert.equal(marks.nacht.meters.tide, 1);
    assert.equal(marks.nacht.phase, 1);
    assert.equal(marks.nacht.windows.traum.played, 1);
    assert.equal(marks.antwort.beat.id, 'antwort');
    assert.equal(marks.antwort.meters.count, 1);
    assert.equal(marks.antwort.flags.gehoert, true);
    assert.equal(state.ending, 'bleiben');
    assert.equal(state.meters.watches, 3);
});

await check('probe: walkthrough reaches nacht when the watches run out', () => {
    nachtRun = run(walkNacht);
    const { state } = nachtRun;
    assert.equal(state.ending, 'nacht');
    assert.equal(state.place, 'ufer');
    assert.equal(state.meters.watches, 0);
    assert.equal(state.meters.tide, 2);
    assert.equal(state.phase, 1);
    assert.deepEqual(plain(state.items), ['schluessel']);
    assert.deepEqual(plain(state.slots.tasche), ['brief']);
    assert.deepEqual(plain(state.sets.words), ['wasser', 'licht']);
});

await check('probe: the flooded bank has the boat and no way up', () => {
    const st = nachtRun.marks.flut;
    assert.equal(st.meters.tide, 2);
    assert.equal(st.meters.watches, 2);
    const view = plain(SG.world.view(pack, st));
    const variantId = view.variant && typeof view.variant === 'object' ? view.variant.id : view.variant;
    assert.equal(view.place, 'ufer');
    assert.equal(variantId, 'flut');
    assert.ok(String(view.descKey).endsWith('place.ufer.variant.flut'));
    const dirs = view.exits.map((e) => e.dir);
    assert.ok(dirs.includes('boat'));
    assert.equal(dirs.includes('up'), false);
    const list = SG.commands.list(pack, st);
    assert.equal(plain(SG.commands.find(list, 'go:boat')).enabled, true);
    assert.equal(plain(SG.commands.find(list, 'go:up')), null);
});

await check("probe: the word wasser is unknown before the child's topic and glossed after", () => {
    const src = table['saga.probe.place.kahn.desc'];
    const word = (st) => plain(SG.text.segments(src, { pack, state: st, tables }))
        .find((s) => s.t === 'word' && s.set === 'words' && s.id === 'wasser');
    const before = word(nachtRun.marks.vor_wort);
    assert.ok(before, 'kahn description has no wasser word segment');
    assert.equal(before.known, false);
    const after = word(nachtRun.marks.nach_wort);
    assert.equal(after.known, true);
    assert.equal(after.v, table['saga.probe.set.words.wasser.gloss']);
});

// The one place where the parts meet: the command list and its names (commands.js), the German word list
// (lexicon.js) and the parser, on real story text.
await check('probe: free text reaches the commands through names, lexicon and parser', () => {
    const lex = SG.lexicon.build('de', readJson('assets/aura-saga/lexicon/de.json'));
    const start = SG.engine.start(pack, SEED).state;
    const parse = (state, input) => plain(SG.parser.parse(input, lex, SG.commands.list(pack, state),
        SG.commands.names(pack, state, tables)));
    const one = (state, input, id) => assert.deepEqual(parse(state, input), { kind: 'one', id }, input);
    one(start, 'geh nach norden', 'go:n');
    one(start, 'ins fährhaus', 'go:n');
    one(start, 'schau dich um', 'look');
    one(start, 'sieh dir den fluss an', 'look:fluss');
    one(start, 'benutze die bank', 'use:bank');
    one(start, 'sprich mit dem fährmann', 'talk:faehrmann');
    one(start, 'pfeife', 'pfeifen');
    one(start, 'warte', 'warten');
    assert.deepEqual(parse(start, 'tanze'), { kind: 'none' });
    const talking = SG.engine.apply(pack, start, 'talk:faehrmann').state;
    one(talking, '1', 'topic:wer');
    one(talking, 'wer bist du', 'topic:wer');
    one(talking, 'tschüss', 'leave');
});

summary();
