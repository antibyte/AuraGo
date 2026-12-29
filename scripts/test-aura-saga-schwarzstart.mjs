// Schwarzstart: replay the public commands, including the authored options when no AI is configured.
import assert from 'node:assert/strict';
import { loadCore, check, summary, readPackFiles, readTable } from './aura-saga-test-kit.mjs';
import { readRoutes, replayRoute } from './aura-saga-sim.mjs';

const SG = loadCore(['core', 'pack', 'rules', 'text', 'world', 'state', 'dialogue', 'commands', 'engine',
    'triggers', 'director']);
const dir = 'ui/3d/aura-saga/v1/schwarzstart';
const pack = SG.pack.build(readPackFiles(dir));
const table = readTable(dir + '/text/de.json');
const { routes } = readRoutes('schwarzstart');
const key = k => 'saga.schwarzstart.' + k;
const enabled = state => Array.from(SG.commands.list(pack, state)).filter(c => c.enabled).map(c => c.id);
const replay = (route, seed = 'schwarzstart') => {
    const r = replayRoute(SG, pack, route, { seed });
    assert.ok(r.ok, r.error);
    return r;
};
const run = name => replay(routes[name]);
const step = (r, id) => r.steps.find(s => s.id === id);
const before = (r, id) => r.steps[r.steps.findIndex(s => s.id === id) - 1].state;

const outcomes = {
    see: ['karte', 'melden', 'bett', 'glas weiss'],
    antenne: ['stock', 'decken', 'lift', 'schacht weiss'],
    boje: ['gruen', 'melden', 'keim', 'glas schacht'],
    wechsel: ['schicht', 'decken', 'bett', 'glas weiss'],
    zelle_zuletzt: ['schicht', 'melden', 'keim', 'schacht weiss'],
    rundgang: ['schicht', 'decken', 'lift', 'glas schacht'],
    zeit: ['nacht', 'decken', undefined, 'glas weiss'],
};
for (const [name, [ending, ruf, zelle, pair]] of Object.entries(outcomes)) {
    await check(name + ' reaches ' + ending + ' with its own call, cell and circuits', () => {
        for (const seed of ['regen', 'trocken', 'flut']) {
            const result = replay(routes[name], seed);
            const state = result.steps.at(-1).state;
            assert.equal(state.ending, ending);
            assert.equal(state.records.ruf, ruf);
            assert.equal(state.records.zelle, zelle);
            assert.equal(Array.from(state.slots.netz).sort().join(' '), pair);
            assert.ok(state.flags.ende && state.flags['wahl_' + ending] && state.seen['beat:abgang']);
            assert.ok(state.journal.includes(key('journal.' + (ruf === 'melden' ? 'epi_trupp' : 'epi_falsch'))));
            assert.ok(state.seen['beat:bruch'] || ending === 'nacht');
            for (const s of result.steps) assert.ok(s.state.slots.netz.length <= 2);
            const music = [result.start, ...result.steps].flatMap(s => Array.from(s.events))
                .filter(e => e.t === 'cue' && e.kind === 'music').map(e => e.id);
            assert.deepEqual(music, ending === 'nacht' ? ['calm'] : ['calm', 'see', 'tense']);
            const prose = Object.keys(table).filter(k => k.startsWith(key('ending.' + ending + '.'))).map(k =>
                SG.text.plain(SG.text.segments(table[k], { pack, state, tables: [table] }))).join(' ');
            assert.ok(prose.includes(table[key('record.ruf.' + ruf)]));
            if (zelle) assert.ok(prose.includes(table[key('record.zelle.' + zelle)]));
            assert.doesNotMatch(prose, /\{record:|saga\.schwarzstart\./);
        }
    });
}

await check('every route to Jule crosses the pier, which unlocks the shaft before her testimony', () => {
    // Include even gated exits and every variant so a new shortcut cannot hide behind an unmet condition.
    const withoutPier = new Set([pack.story.start.place]);
    for (const id of withoutPier) {
        const place = pack.places[id];
        for (const view of [place, ...place.variants]) {
            assert.ok(!(view.people || []).some(p => p.id === 'jule'), 'Jule reachable without steg at ' + id);
            for (const exit of Object.values(view.exits || {})) {
                if (exit && exit.to !== 'steg') withoutPier.add(exit.to);
            }
        }
    }
    assert.ok(!withoutPier.has('sechs'));
    const r = run('see');
    const pier = r.steps.find(s => s.state.place === 'steg').state;
    assert.ok(pier.seen['beat:schwelle'] && pier.flags.found_schacht);
    assert.ok(before(r, 'topic:strasse').flags.found_schacht);
});

await check('the pier, third circuit and archive depend on the call and testimony', () => {
    const r = run('see');
    const kai = before(r, 'use:lot');
    assert.ok(!enabled(kai).includes('go:s'));
    assert.ok(enabled(step(r, 'use:lot').state).includes('go:s'));
    assert.ok(!kai.flags.found_schacht);
    assert.ok(!enabled(kai).includes('slot:netz+schacht'));
    const early = SG.engine.apply(pack, r.steps[0].state, 'go:down');
    assert.ok(!SG.engine.apply(pack, early.state, 'use:rolle').state.flags.bruch);
    assert.ok(step(r, 'topic:strasse').state.flags.zeugnis);
    assert.ok(step(r, 'use:rolle').state.flags.bruch);
    assert.equal(r.steps.at(-1).state.meters.hilfe, 0);
});

await check('switching a circuit changes light, shortcuts and who can agree', () => {
    const r = run('rundgang');
    const dark = before(r, 'topic:dunkel');
    assert.equal(dark.talk.person, 'ata');
    assert.ok(!enabled(dark).includes('topic:schicht'));
    const live = before(r, 'topic:schicht');
    assert.ok(enabled(live).includes('topic:schicht'));
    assert.ok(!enabled(step(r, 'topic:schicht').state).includes('topic:schicht'));
    assert.equal(SG.world.variant(pack, dark, 'treppe'), null);
    assert.equal(SG.world.variant(pack, live, 'treppe').image, 'treppe_an');
    assert.ok(SG.world.exits(pack, live, 'treppe').some(e => e.to === 'sender'));
    assert.equal(SG.world.variant(pack, live, 'haus'), null);
    assert.equal(SG.world.variant(pack, live, 'station').image, 'station_an');
    const last = r.steps.at(-1).state;
    assert.equal(SG.world.variant(pack, last, 'haus').image, 'haus_an');
    assert.equal(SG.world.variant(pack, last, 'station'), null);
    assert.equal(SG.world.variant(pack, last, 'sechs').id, 'lift');
});

await check('the distributor permits only the active pair and requires all three votes for a shift', () => {
    for (const [name, pair] of [['see', 'karte'], ['antenne', 'stock'], ['boje', 'gruen']]) {
        assert.deepEqual(enabled(step(run(name), 'use:pult').state).sort(), ['choose:' + pair, 'choose:zurueck']);
    }
    const r = run('zelle_zuletzt');
    assert.ok(!step(r, 'use:pult').state.beat);
    const ready = before(r, 'choose:zurueck');
    assert.ok(enabled(ready).includes('choose:schicht'));
    for (const person of ['sam', 'nuri', 'ata']) {
        const flags = { ...ready.flags, ['ja_' + person]: false };
        assert.ok(!enabled({ ...ready, flags }).includes('choose:schicht'));
    }
    const slot = before(r, 'slot:netz+schacht');
    assert.ok(slot.slots.netz.length === 1);
    const back = step(r, 'choose:zurueck').state;
    assert.ok(!back.ending && !back.flags.ende);
    const empty = SG.engine.apply(pack, back, 'slot:netz-glas').state;
    assert.ok(!SG.engine.apply(pack, empty, 'use:pult').state.beat);
});

await check('the full tour visits every location and resolves all eight interludes offline', () => {
    const state = replay(routes.rundgang, 'offline').steps.at(-1).state;
    assert.equal(Object.keys(state.visited).length, 20);
    assert.equal(Object.keys(state.windows).length, 8);
    assert.equal(state.meters.hilfe, 8);
    for (const win of Object.keys(state.windows)) {
        assert.equal(state.windows[win].played, 1);
        assert.ok(state.seen['fallback:' + win + '.a'] || state.seen['fallback:' + win + '.b']);
    }
    for (const id of ['epi_haende', 'epi_handschuh', 'epi_rot']) assert.ok(state.journal.includes(key('journal.' + id)));
});

await check('the reserve warns twice and runs out even before the archive', () => {
    const r = run('zeit');
    assert.equal(r.steps.length, 168);
    assert.ok(r.steps.at(-1).state.seen['beat:letzte']);
    assert.ok(r.steps.at(-1).state.seen['beat:warnung']);
    assert.equal(r.steps.at(-1).state.meters.reserve, 0);
    assert.ok(!r.steps.at(-1).state.flags.bruch);
});

await check('the last turn cannot open an unanswerable choice or replace a committed ending', () => {
    const r = run('see');
    for (const id of ['use:zelle', 'use:pult']) {
        const state = before(r, id);
        const result = SG.engine.apply(pack, { ...state, meters: { ...state.meters, reserve: 1 } }, id);
        assert.equal(result.state.ending, 'nacht');
        assert.equal(result.state.beat, null);
        assert.ok(!result.events.some(e => e.t === 'choices'));
    }
    const ready = before(r, 'use:pult');
    const last = SG.engine.apply(pack, { ...ready, meters: { ...ready.meters, reserve: 2 } }, 'use:pult');
    assert.equal(last.state.meters.reserve, 1);
    const chosen = SG.engine.apply(pack, last.state, 'choose:karte').state;
    assert.equal(chosen.ending, 'karte');
    assert.ok(!chosen.flags.wahl_nacht);
    assert.equal(SG.engine.apply(pack, last.state, 'choose:zurueck').state.ending, 'nacht');
});

summary();
