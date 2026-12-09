// AuraSaga walkthrough suite for the story "fantasy" (Das siebte Jahr): every route of
// assets/aura-saga/stories/fantasy/routes.json runs through the engine and must reach its ending for the reasons that make
// it that route (flags, records, the order of the beat chain), plus the special cases of treatment 13: the idle walk, the
// early ebbe, the closed siel, the fallback find, the water in the house, the warnings and the no-trap check.
import assert from 'node:assert/strict';
import { loadCore, check, summary, readPackFiles, readTable } from './aura-saga-test-kit.mjs';
import { readRoutes, replayRoute } from './aura-saga-sim.mjs';

const SG = loadCore(['core', 'pack', 'rules', 'text', 'world', 'state', 'dialogue', 'commands', 'engine', 'triggers',
    'director']);
const DIR = 'ui/3d/aura-saga/v1/fantasy';
const table = readTable(DIR + '/text/de.json');
const tables = [table];
const pack = SG.pack.build(readPackFiles(DIR));
const routes = readRoutes('fantasy').routes;
const WORDS = Array.from(pack.story.sets.flutworte);
const flag = (st, id) => Boolean(st.flags[id]);
const play = (commands, windows) => {
    const route = { ending: null, commands };
    if (windows) route.windows = windows;
    const r = replayRoute(SG, pack, route, { seed: 'fantasy-play' });
    // a partial run has no fixed ending: only an ending mismatch is tolerated here
    assert.ok(r.error === null || /the route ends with/.test(r.error), String(r.error));
    return r;
};
const finalState = (r) => (r.steps.length ? r.steps[r.steps.length - 1].state : r.start.state);
const allEvents = (r) => [{ events: r.start.events, state: r.start.state }].concat(r.steps)
    .flatMap((s) => s.events.map((e) => ({ e, state: s.state, id: s.id })));

// The beats in the order they first showed text.
function beatOrder(r) {
    const out = [];
    for (const { e } of allEvents(r)) {
        const m = e.t === 'text' && /^saga[.]fantasy[.]beat[.]([a-z0-9_]+)[.]\d+$/.exec(e.key);
        if (m && !out.includes(m[1])) out.push(m[1]);
    }
    return out;
}
const RANK = { prolog: 0, fund: 1, fund_tuer: 1, wohin_lampe: 2, wohin_wasser: 2, beschluss: 3, ebbe: 4, rat_offen: 5,
    rat_aufschub: 5, rat_zu: 5, sturm: 6, sturm_unten: 6, ruf: 7, siel_offen: 8, siel_zu: 8, siel_halb: 8,
    trek_gerettet: 9, trek_verloren: 9 };

// What makes each route that route. `beats` are the beats that must have played, `notBeats` those that must not.
// `warned` is true for trek_gerettet and false for trek_verloren.
const EXPECT = {
    geteiltes_jahr: { lir: 'verstecken', deich: 'streiten', beats: ['fund', 'wohin_lampe', 'rat_offen', 'sturm', 'siel_offen', 'sprecherin_2'],
        flags: ['gestaendnis', 'beweis_frueh', 'buecher_verstanden', 'pfandrecht', 'boot', 'odalys_ueberzeugt', 'deich_offen', 'sprecherin',
            'wahl_geteiltes_jahr'], notFlags: ['sabotiert', 'lir_mit'], warned: true, choice: 'tor', words: 7 },
    alter_pakt: { lir: 'hochweide', deich: 'sela', beats: ['wohin_lampe', 'sturm', 'siel_offen'], notBeats: ['rat_offen', 'rat_zu', 'rat_aufschub'],
        flags: ['trek_bereit', 'sela_weiss', 'sabotiert', 'sela_verrat', 'deich_offen', 'wahl_alter_pakt'], warned: true, choice: 'pakt',
        journal: ['epi_sela_verrat'] },
    ewiger_deich: { lir: 'verstecken', deich: 'streiten', beats: ['rat_zu', 'sturm', 'siel_zu'], flags: ['deich_zu', 'wahl_ewiger_deich'],
        notFlags: ['gestaendnis', 'pfandrecht', 'buecher_verstanden', 'gewarnt'], warned: false, choice: 'halten' },
    pfandkind: { lir: 'verstecken', deich: 'brannoch', beats: ['sturm', 'siel_offen'], notBeats: ['rat_zu', 'rat_offen', 'rat_aufschub'],
        flags: ['boot', 'brannoch_bereit', 'brannoch_verdacht', 'sabotiert', 'deich_offen', 'pfandrecht', 'herd_warm', 'wahl_pfandkind'],
        warned: false, choice: 'pfand', naehe: 2, journal: ['epi_brannoch_verdacht'] },
    rat_offen_halten: { lir: 'verstecken', deich: 'streiten', beats: ['rat_offen', 'sturm', 'siel_offen'],
        flags: ['gestaendnis', 'buecher_verstanden', 'pfandrecht', 'deich_offen', 'odalys_ueberzeugt', 'wahl_ewiger_deich'], notFlags: ['sabotiert'],
        warned: false, choice: 'halten' },
    halb_oeffnen: { lir: 'rat', deich: 'streiten', beats: ['rat_aufschub', 'sturm', 'siel_halb'], notBeats: ['rat_offen', 'rat_zu'],
        flags: ['lir_rat', 'dorf_weiss', 'grab_datum', 'buecher_verstanden', 'beweis_frueh', 'pfandrecht', 'deich_halb', 'wahl_alter_pakt'],
        notFlags: ['odalys_ueberzeugt'], warned: true, choice: 'oeffnen', journal: ['epi_dorf_weiss'] },
    halb_halten: { lir: 'verstecken', deich: 'streiten', beats: ['rat_aufschub', 'siel_halb'], notBeats: ['rat_offen', 'rat_zu'],
        flags: ['gestaendnis', 'buecher_verstanden', 'deich_halb', 'wahl_ewiger_deich'], notFlags: ['pfandrecht'], warned: false, choice: 'halten' },
    halb_pfand: { lir: 'verstecken', deich: 'streiten', beats: ['rat_aufschub', 'siel_halb'], notBeats: ['rat_offen', 'rat_zu'],
        flags: ['gestaendnis', 'pfandrecht', 'deich_halb', 'herd_warm', 'wahl_pfandkind'], notFlags: ['buecher_verstanden'], warned: false,
        choice: 'pfand', naehe: 2 },
    halb_tor: { lir: 'rat', deich: 'streiten', beats: ['rat_aufschub', 'siel_halb', 'sprecherin_2'], notBeats: ['rat_offen'],
        flags: ['lir_rat', 'deich_halb', 'odalys_ueberzeugt', 'sprecherin', 'wahl_geteiltes_jahr'], seen: ['topic:odalys.beweise'], warned: true,
        choice: 'tor', words: 7 },
    zu_oeffnen: { lir: 'verstecken', deich: 'schrein', beats: ['sturm_unten', 'siel_zu'], notBeats: ['sturm', 'rat_offen', 'rat_zu', 'rat_aufschub', 'sprecherin_1'],
        flags: ['boot', 'brannoch_bereit', 'deich_zu', 'wahl_alter_pakt'], warned: true, choice: 'oeffnen', seen: ['topic:lir.lampe'] },
    zu_pfand: { lir: 'verstecken', deich: 'streiten', beats: ['rat_zu', 'siel_zu'], flags: ['sela_weiss', 'pfandrecht', 'deich_zu', 'herd_warm', 'wahl_pfandkind'],
        notFlags: ['buecher_verstanden', 'gestaendnis'], warned: false, choice: 'pfand', naehe: 2 },
    zu_tor: { lir: 'verstecken', deich: 'schrein', beats: ['sturm_unten', 'siel_zu', 'sprecherin_2'], notBeats: ['sturm', 'rat_offen', 'rat_zu', 'rat_aufschub'],
        flags: ['deich_zu', 'odalys_ueberzeugt', 'sprecherin', 'wahl_geteiltes_jahr'], seen: ['topic:odalys.beweise'], warned: true, choice: 'tor', words: 7 },
    wilde_flut: { lir: 'rat', deich: 'streiten', beats: ['rat_zu', 'sturm', 'ruf', 'trek_verloren'], notBeats: ['siel_offen', 'siel_zu', 'siel_halb'],
        flags: ['ende', 'wahl_wilde_flut'], warned: false, sturmzeit: 40 },
    fund_tuer: { lir: 'rat', deich: 'streiten', beats: ['fund_tuer', 'rat_zu', 'siel_zu'], notBeats: ['fund', 'wohin_lampe', 'wohin_wasser'],
        flags: ['sela_weiss', 'lir_rat', 'dorf_weiss', 'wahl_alter_pakt'], notFlags: ['fund_ausloeser', 'gabe_gelegt'], warned: false, choice: 'oeffnen' },
    wohin_wasser: { lir: 'hochweide', deich: 'streiten', beats: ['fund', 'wohin_wasser', 'rat_zu', 'siel_zu'], notBeats: ['wohin_lampe'],
        flags: ['trek_bereit', 'lir_hochweide', 'herd_warm', 'gesungen'], warned: true, choice: 'halten' },
    warnt_glocke: { lir: 'verstecken', deich: 'streiten', beats: ['rat_zu', 'siel_zu'], flags: ['gewarnt', 'deich_zu'], notFlags: ['trek_bereit'],
        warned: true, choice: 'halten', warnedBy: 'use:glocke' },
    zu_spaet: { lir: 'verstecken', deich: 'streiten', beats: ['rat_zu', 'siel_zu'], flags: ['deich_zu'], notFlags: ['gewarnt', 'trek_bereit'],
        warned: false, choice: 'halten', lateBell: true },
    warnt_gwyll: { lir: 'verstecken', deich: 'streiten', beats: ['rat_zu', 'siel_zu'], flags: ['gewarnt', 'deich_zu'], notFlags: ['trek_bereit'],
        seen: ['topic:gwyll.warnen'], warned: true, choice: 'halten', warnedBy: 'topic:warnen' }
};

// Replays every route under two seeds: window fallbacks are chosen by the seed, the routes must not depend on it.
const RUNS = {};
for (const name of Object.keys(routes)) {
    RUNS[name] = replayRoute(SG, pack, routes[name], { seed: 'fantasy-one' });
}

function textKeys(ev) {
    const keys = [];
    if (typeof ev.key === 'string') keys.push(ev.key);
    if (Array.isArray(ev.options)) for (const o of ev.options) if (o && typeof o.key === 'string') keys.push(o.key);
    return keys;
}

await check('fantasy: the pack builds and the routes file lists every ending and every case of the treatment', () => {
    assert.equal(pack.id, 'fantasy');
    assert.deepEqual(Array.from(pack.story.endings).sort(), ['alter_pakt', 'ewiger_deich', 'geteiltes_jahr', 'pfandkind', 'wilde_flut']);
    assert.deepEqual(Object.keys(routes).sort(), Object.keys(EXPECT).sort(), 'routes.json and the expectations list the same routes');
    for (const id of pack.story.endings) {
        assert.ok(Object.values(routes).some((r) => r.ending === id), `a route reaches ${id}`);
    }
    // every branch option of the three branches
    const lirs = new Set(Object.values(EXPECT).map((x) => x.lir));
    assert.deepEqual(Array.from(lirs).sort(), ['hochweide', 'rat', 'verstecken']);
    const ebbes = new Set(Object.values(EXPECT).map((x) => x.deich));
    assert.deepEqual(Array.from(ebbes).sort(), ['brannoch', 'schrein', 'sela', 'streiten']);
    const rat = new Set(Object.values(EXPECT).flatMap((x) => x.beats.filter((b) => b.startsWith('rat_'))));
    assert.deepEqual(Array.from(rat).sort(), ['rat_aufschub', 'rat_offen', 'rat_zu']);
    const siel = new Set(Object.values(EXPECT).filter((x) => x.choice).map((x) => x.beats.find((b) => b.startsWith('siel_')) + ':' + x.choice));
    assert.deepEqual(Array.from(siel).sort(), ['siel_halb:halten', 'siel_halb:oeffnen', 'siel_halb:pfand', 'siel_halb:tor',
        'siel_offen:halten', 'siel_offen:pakt', 'siel_offen:pfand', 'siel_offen:tor',
        'siel_zu:halten', 'siel_zu:oeffnen', 'siel_zu:pfand', 'siel_zu:tor']);
});

for (const name of Object.keys(routes)) {
    const x = EXPECT[name];
    await check(`fantasy route ${name}: ends in ${routes[name].ending} for the right reasons`, () => {
        const r = RUNS[name];
        assert.equal(r.error, null, `${name}: ${r.error}`);
        const st = r.state;
        assert.equal(st.ending, routes[name].ending);
        assert.equal(st.records.lir, x.lir, 'record lir');
        assert.equal(st.records.deich, x.deich, 'record deich');
        assert.ok(flag(st, 'ende') && flag(st, `wahl_${routes[name].ending}`));
        for (const f of x.flags || []) assert.ok(flag(st, f), `flag ${f}`);
        for (const f of x.notFlags || []) assert.ok(!flag(st, f), `flag ${f} must not be set`);
        for (const s of x.seen || []) assert.ok(st.seen[s], `seen ${s}`);
        if (x.naehe) assert.ok(st.meters.naehe >= x.naehe, 'naehe ' + st.meters.naehe);
        if (x.sturmzeit) assert.ok(st.meters.sturmzeit >= x.sturmzeit, 'sturmzeit ' + st.meters.sturmzeit);
        if (x.words) assert.deepEqual(Array.from(st.sets.flutworte).sort(), WORDS.slice().sort(), 'all seven words');
        // the beat chain of treatment 3.3
        const order = beatOrder(r);
        for (const b of x.beats) assert.ok(order.includes(b), `beat ${b} played (${order.join(' ')})`);
        for (const b of x.notBeats || []) assert.ok(!order.includes(b), `beat ${b} must not play`);
        const chain = order.filter((b) => RANK[b] !== undefined);
        for (let i = 1; i < chain.length; i += 1) {
            assert.ok(RANK[chain[i]] >= RANK[chain[i - 1]], `chain order broken: ${chain.join(' ')}`);
        }
        assert.ok(order.includes('fund') !== order.includes('fund_tuer'), 'exactly one of fund and fund_tuer');
        assert.equal(order.filter((b) => b.startsWith('sturm')).length, 1, 'one storm beat');
        assert.equal(order.filter((b) => b.startsWith('trek_')).length, 1, 'one trek beat');
        assert.equal(order.filter((b) => b.startsWith('siel_') && b !== 'siel_lichter').length, name === 'wilde_flut' ? 0 : 1);
        assert.equal(order[order.length - 1], x.warned ? 'trek_gerettet' : 'trek_verloren');
        if (name !== 'wilde_flut') {
            assert.ok(!order.includes('sprecherin_1') || order.includes('sprecherin_2'));
        }
        // the records are written before the storm and before the ending, and the ending comes last
        const evs = allEvents(r).map((o) => o.e);
        const at = (pred) => evs.findIndex(pred);
        const lirAt = at((e) => e.t === 'record' && e.entry === 'lir');
        const deichAt = at((e) => e.t === 'record' && e.entry === 'deich');
        const stormAt = at((e) => e.t === 'text' && /beat[.]sturm(_unten)?[.]1$/.test(e.key));
        const endAt = at((e) => e.t === 'ending');
        assert.ok(lirAt >= 0 && deichAt > lirAt && stormAt > deichAt && endAt > stormAt, `records ${lirAt} ${deichAt} ${stormAt} ${endAt}`);
        assert.notEqual(endAt, -1, 'the route ends');
        assert.equal(endAt, evs.length - 1, 'nothing but the ending follows');
        // the route's last command is the choice, except where the clock ends the story
        if (x.choice) assert.equal(routes[name].commands[routes[name].commands.length - 1], `choose:${x.choice}`);
        // journal lines that the epilogue rules write
        const journal = evs.filter((e) => e.t === 'journal').map((e) => e.key.replace('saga.fantasy.journal.', ''));
        for (const j of x.journal || []) assert.ok(journal.includes(j), `journal ${j} (${journal.join(' ')})`);
        // the ending page quotes the Schwellenbuch with both records
        const lines = [1, 2, 3, 4].map((n) => table[`saga.fantasy.ending.${st.ending}.${n}`]);
        assert.ok(lines.every((l) => typeof l === 'string' && l !== ''));
        const text = SG.text.plain(SG.text.segments(lines.join(' '), { pack, state: st, tables }));
        assert.ok(!/[{][a-z]+:/.test(text), 'every marker of the ending resolves: ' + text.slice(0, 120));
        assert.ok(text.includes(table[`saga.fantasy.record.lir.${x.lir}`]), 'ending quotes record lir');
        assert.ok(text.includes(table[`saga.fantasy.record.deich.${x.deich}`]), 'ending quotes record deich');
        // inside the clock (the geteiltes_jahr claim of treatment 13 holds for every route that is not the wait)
        if (name !== 'wilde_flut') assert.ok(st.meters.stunde < 135 && st.meters.sturmzeit < 40, `clock ${st.meters.stunde}/${st.meters.sturmzeit}`);
    });
}

await check('fantasy: the routes do not depend on the seed', () => {
    for (const name of Object.keys(routes)) {
        const r = replayRoute(SG, pack, routes[name], { seed: 'fantasy-two' });
        assert.equal(r.error, null, `${name}: ${r.error}`);
        assert.equal(r.state.ending, routes[name].ending);
    }
});

await check('fantasy: the shortest informed route to geteiltes_jahr lies inside the clock', () => {
    const st = RUNS.geteiltes_jahr.state;
    assert.ok(routes.geteiltes_jahr.commands.length <= 80, 'commands ' + routes.geteiltes_jahr.commands.length);
    assert.ok(st.meters.stunde <= 90 && st.meters.sturmzeit <= 25, `${st.meters.stunde}/${st.meters.sturmzeit}`);
    const order = beatOrder(RUNS.geteiltes_jahr);
    assert.deepEqual(order.filter((b) => RANK[b] !== undefined),
        ['prolog', 'fund', 'wohin_lampe', 'beschluss', 'ebbe', 'rat_offen', 'sturm', 'ruf', 'siel_offen', 'trek_gerettet']);
});

await check('fantasy: wilde_flut ends on the storm clock, with the warning decided by what the player did', () => {
    const st = RUNS.wilde_flut.state;
    assert.equal(st.meters.sturmzeit, 40);
    assert.ok(st.meters.tide === 7);
    assert.ok(!flag(st, 'gewarnt'));
});

await check('fantasy: the late bell does not warn; the early bell and Gwyll do', () => {
    const late = RUNS.zu_spaet.steps.find((s) => s.id === 'use:glocke');
    assert.equal(late.state.meters.tide, 7);
    assert.ok(!flag(late.state, 'gewarnt'));
    const early = RUNS.warnt_glocke.steps.find((s) => s.id === 'use:glocke');
    assert.ok(early.state.meters.tide <= 6 && flag(early.state, 'gewarnt'));
    const before = RUNS.warnt_glocke.steps[RUNS.warnt_glocke.steps.indexOf(early) - 1];
    assert.ok(!flag(before.state, 'gewarnt') && before.state.chapter === 2);
    const gw = RUNS.warnt_gwyll.steps.find((s) => s.id === 'topic:warnen');
    assert.ok(flag(gw.state, 'gewarnt') && gw.state.meters.nachbarn <= 1);
    // no warning exists before the storm: the flag is unset when the route first reaches the tower
    const first = RUNS.warnt_glocke.steps.find((s) => s.state.place === 'turm');
    assert.ok(!flag(first.state, 'gewarnt'));
});

await check('fantasy: neighbours (two window bundles) and the trek flag warn by themselves', () => {
    const viaNeighbours = RUNS.geteiltes_jahr.steps.find((s) => flag(s.state, 'gewarnt'));
    assert.ok(viaNeighbours.state.meters.nachbarn >= 2 && !flag(viaNeighbours.state, 'trek_bereit'));
    assert.equal(viaNeighbours.state.chapter, 2, 'the rule waits for the storm');
    const viaTrek = RUNS.alter_pakt.steps.find((s) => flag(s.state, 'gewarnt'));
    assert.ok(flag(viaTrek.state, 'trek_bereit'));
    assert.ok(viaTrek.events.some((e) => e.t === 'journal' && e.key.endsWith('.warnung_treck')), 'the trek rule wrote the warning');
    assert.equal(viaTrek.state.chapter, 2);
});

await check('fantasy: the fallback find fund_tuer fires at hour 22 and carries the same three choices', () => {
    const r = RUNS.fund_tuer;
    const step = r.steps.find((s) => s.events.some((e) => e.t === 'text' && /beat[.]fund_tuer[.]1$/.test(e.key)));
    assert.equal(step.state.meters.stunde, 22);
    const ch = step.events.find((e) => e.t === 'choices');
    assert.deepEqual(Array.from(ch.options, (o) => o.id), ['verstecken', 'rat', 'hochweide']);
    assert.equal(step.state.chapter, 0);
    assert.equal(step.state.phase, 1, 'fund_tuer advances to the night like fund');
    assert.ok(!flag(step.state, 'fund_ausloeser'));
    // the choice moves Mirren and writes the record in one step
    const pick = r.steps[r.steps.indexOf(step) + 1];
    assert.equal(pick.id, 'choose:rat');
    assert.equal(pick.state.place, 'rathalle');
    assert.equal(pick.state.records.lir, 'rat');
    // looking at the nest in time prevents it
    const nest = play([...routes.geteiltes_jahr.commands.slice(0, 8), 'go:down', 'look:tangnest']);
    assert.ok(beatOrder(nest).includes('fund') && !beatOrder(nest).includes('fund_tuer'));
});

await check('fantasy: wohin_wasser plays when the water stands over the threshold and Mirren is still at the hearth', () => {
    const r = RUNS.wohin_wasser;
    const step = r.steps.find((s) => s.events.some((e) => e.t === 'text' && /beat[.]wohin_wasser[.]1$/.test(e.key)));
    assert.equal(step.state.place, 'schwellenhaus');
    assert.equal(step.state.meters.tide, 2);
    assert.equal(step.state.meters.stunde, 28);
    assert.ok(step.state.beat && step.state.beat.id === 'wohin_wasser');
    assert.ok(!beatOrder(r).includes('wohin_lampe'));
    // and the lamp variant does not play there: leaving first gives wohin_lampe
    const left = play([...routes.geteiltes_jahr.commands.slice(0, 11), 'go:up']);
    assert.ok(beatOrder(left).includes('wohin_lampe') && !beatOrder(left).includes('wohin_wasser'));
});

await check('fantasy: the early ebbe plays right after the Beschluss and never before it', () => {
    const cmds = routes.pfandkind.commands;
    const r = RUNS.pfandkind;
    const order = beatOrder(r);
    assert.ok(order.indexOf('beschluss') < order.indexOf('ebbe'));
    const ebbe = r.steps.find((s) => s.events.some((e) => e.t === 'text' && /beat[.]ebbe[.]1$/.test(e.key)));
    assert.equal(ebbe.id, 'topic:rat');
    assert.ok(ebbe.state.meters.stunde < 70, 'earlier than the clock fallback');
    assert.equal(ebbe.state.meters.tide, 4);
    assert.equal(ebbe.state.chapter, 1);
    assert.equal(ebbe.state.phase, 1);
    // before the Beschluss Odalys offers no topic rat
    const early = play([...cmds.slice(0, cmds.indexOf('warten')), 'talk:odalys']);
    assert.ok(finalState(early).meters.stunde < 42);
    const list = SG.commands.list(pack, finalState(early));
    assert.ok(!list.some((c) => c.id === 'topic:rat' && c.enabled), 'no topic rat before the Beschluss');
});

await check('fantasy: the ebbe choices are gated by what Mirren prepared', () => {
    const cmds = routes.ewiger_deich.commands;
    const upto = cmds.indexOf('topic:rat') + 1;
    const r = play(cmds.slice(0, upto), routes.ewiger_deich.windows);
    const ids = SG.commands.list(pack, finalState(r)).filter((c) => c.verb === 'choose' && c.enabled).map((c) => c.id);
    assert.deepEqual(Array.from(ids), ['choose:streiten']);
    const rich = RUNS.zu_oeffnen.steps.find((s) => s.events.some((e) => e.t === 'text' && /beat[.]ebbe[.]1$/.test(e.key)));
    const richIds = SG.commands.list(pack, rich.state).filter((c) => c.verb === 'choose' && c.enabled).map((c) => c.id);
    assert.ok(richIds.includes('choose:schrein') && richIds.includes('choose:brannoch') && !richIds.includes('choose:sela'), richIds.join(' '));
});

await check('fantasy: the siel before Pegel 6 decides nothing, and no choice is offered that the state forbids', () => {
    const cmds = routes.ewiger_deich.commands;
    const upto = cmds.indexOf('use:schuetz');
    const r = play([...cmds.slice(0, upto - 5), 'use:schuetz'], routes.ewiger_deich.windows);
    const st = finalState(r);
    assert.equal(st.place, 'siel');
    assert.ok(st.meters.tide <= 5);
    assert.equal(st.beat, null);
    assert.equal(st.ending, null);
    assert.ok(!beatOrder(r).some((b) => b.startsWith('siel_')));
    assert.ok(!flag(st, 'siel_gerufen'));
    const say = allEvents(r).filter((o) => o.id === 'use:schuetz').flatMap((o) => textKeys(o.e));
    assert.ok(say.some((k) => k.endsWith('.noch')), say.join(' '));
    // at the closed siel the choices that need other facts are not offered
    const closed = RUNS.ewiger_deich.steps.find((s) => s.id === 'use:schuetz').state;
    const ids = SG.commands.list(pack, closed).filter((c) => c.verb === 'choose' && c.enabled).map((c) => c.id);
    assert.deepEqual(Array.from(ids), ['choose:halten']);
    // sabotage takes `halten` away
    const sab = RUNS.alter_pakt.steps.find((s) => s.id === 'use:schuetz').state;
    const sabIds = SG.commands.list(pack, sab).filter((c) => c.verb === 'choose' && c.enabled).map((c) => c.id);
    assert.deepEqual(Array.from(sabIds), ['choose:pakt']);
});

await check('fantasy: the idle walk takes the first choice of every forced beat and ends in wilde_flut on the clock', () => {
    const commands = [];
    let r = play(commands);
    for (let guard = 0; guard < 260 && !finalState(r).ending; guard += 1) {
        const list = SG.commands.list(pack, finalState(r));
        const choose = list.find((c) => c.verb === 'choose' && c.enabled);
        commands.push(choose ? choose.id : 'warten');
        r = play(commands);
    }
    const st = finalState(r);
    assert.equal(st.ending, 'wilde_flut');
    assert.ok(st.meters.sturmzeit >= 40 || st.meters.stunde >= 135, `${st.meters.sturmzeit}/${st.meters.stunde}`);
    const order = beatOrder(r);
    assert.deepEqual(order.filter((b) => RANK[b] !== undefined),
        ['prolog', 'fund_tuer', 'beschluss', 'ebbe', 'rat_zu', 'sturm', 'ruf', 'trek_verloren']);
    assert.deepEqual(commands.filter((c) => c.startsWith('choose:')), ['choose:verstecken', 'choose:streiten']);
    const ebbe = r.steps.find((s) => s.events.some((e) => e.t === 'text' && /beat[.]ebbe[.]1$/.test(e.key)));
    assert.equal(ebbe.state.meters.stunde, 70, 'the ebbe falls back to hour 70');
    assert.equal(st.records.lir, 'verstecken');
    assert.equal(st.records.deich, 'streiten');
    assert.ok(commands.every((c) => c === 'warten' || c.startsWith('choose:')));
    assert.ok(commands.length < 130, 'commands ' + commands.length);
});

await check("fantasy: Sela's topic lir waits for the record, and the hearths of Tam and the council warm only for Lir's own place", () => {
    const topic = pack.dialogue.sela.topics.find((t) => t.id === 'lir');
    const cmds = routes.pfandkind.commands;
    const pending = play(cmds.slice(0, cmds.indexOf('choose:verstecken')));
    const before = finalState(pending);
    assert.ok(before.beat && before.beat.id === 'wohin_lampe' && before.records.lir === undefined);
    assert.equal(SG.rules.test(pack, before, topic.when), false, 'no topic before the choice');
    const after = play(cmds.slice(0, cmds.indexOf('choose:verstecken') + 1));
    assert.equal(SG.rules.test(pack, finalState(after), topic.when), true, 'topic after the choice');
    // Lir was hidden at Tam: the council hearth does nothing
    const rathalle = play([...cmds.slice(0, cmds.indexOf('choose:verstecken') + 1), 'go:n', 'use:herd_rathalle']);
    const rs = finalState(rathalle);
    assert.ok(!flag(rs, 'herd_warm') && rs.meters.naehe === finalState(after).meters.naehe);
    // Lir went to the council: Tam's hearth does nothing
    const rc = routes.halb_oeffnen.commands;
    const upto = rc.indexOf('choose:rat') + 1;
    const base = finalState(play(rc.slice(0, upto)));
    const tam = finalState(play([...rc.slice(0, upto), 'go:s', 'use:herd_tam']));
    assert.equal(tam.place, 'tam');
    assert.ok(!flag(tam, 'herd_warm') && tam.meters.naehe === base.meters.naehe);
    // and the right hearth warms once
    const warm = finalState(play([...rc.slice(0, upto), 'use:herd_rathalle', 'use:herd_rathalle']));
    assert.ok(flag(warm, 'herd_warm') && warm.meters.naehe === base.meters.naehe + 1);
});

// ---- the no-trap check -------------------------------------------------------------------------

function trapped(tide, boot) {
    const st = JSON.parse(JSON.stringify(SG.engine.start(pack, 'trap').state));
    st.meters.tide = tide;
    st.chapter = pack.story.chapters.findIndex((c) => c.id === (tide >= 5 ? 'sturm' : tide >= 3 ? 'deich' : 'uebergabe'));
    st.phase = 0;
    if (boot) st.flags.boot = true;
    const flood = (id) => {
        const v = SG.world.variant(pack, st, id);
        return Boolean(v) && v.id === 'flut';
    };
    const dry = (id) => !flood(id) && (boot || (id !== 'schrein' && id !== 'grund'));
    const afford = (e) => !e.cost || Object.keys(e.cost).every((m) => (st.meters[m] || 0) >= e.cost[m]);
    const out = { stuck: [], flooded: 0 };
    for (const start of Object.keys(pack.places)) {
        if (!SG.world.isOpen(pack, st, start)) continue;
        if (!boot && (start === 'schrein' || start === 'grund')) continue;
        if (flood(start)) out.flooded += 1;
        const seen = new Set([start]);
        let queue = [start];
        let ok = dry(start);
        while (queue.length && !ok) {
            const next = [];
            for (const p of queue) {
                for (const e of SG.world.exits(pack, st, p)) {
                    if (!e.open || !afford(e) || seen.has(e.to)) continue;
                    seen.add(e.to);
                    next.push(e.to);
                    if (dry(e.to)) ok = true;
                }
            }
            queue = next;
        }
        if (!ok) out.stuck.push(start);
    }
    return out;
}

await check('fantasy: no drowned place is a trap, with and without the boat, at every tide', () => {
    for (let tide = 2; tide <= 7; tide += 1) {
        for (const boot of [false, true]) {
            const res = trapped(tide, boot);
            assert.deepEqual(res.stuck, [], `tide ${tide} boot ${boot}: no dry place from ${res.stuck.join(', ')}`);
            if (tide >= 4) assert.ok(res.flooded >= 3, `tide ${tide}: the check sees drowned places (${res.flooded})`);
        }
    }
    const high = trapped(7, false);
    assert.ok(high.flooded >= 6, 'at tide 7 most of the lower village is under water: ' + high.flooded);
});

// ---- text checks -------------------------------------------------------------------------------

await check('fantasy: every text key a run shows exists, and no unknown word prints its member id', () => {
    const memberRe = new RegExp(`(^|[^A-Za-z])(${WORDS.join('|')})(?![A-Za-z])`, 'g');
    const MARKER = /\[\[[^\[\]]*\]\]|\{[^{}]*\}/g;
    for (const name of Object.keys(routes)) {
        const r = RUNS[name];
        for (const { e, state } of allEvents(r)) {
            for (const k of textKeys(e)) {
                assert.ok(typeof table[k] === 'string' && table[k] !== '', `${name}: missing text ${k}`);
            }
            if (e.t === 'ending') {
                for (const k of ['title', '1', '2', '3', '4']) assert.ok(table[`saga.fantasy.ending.${e.id}.${k}`], `${name}: ending text ${k}`);
            }
            if (e.t !== 'text' && e.t !== 'journal') continue;
            const source = table[e.key];
            const segs = SG.text.segments(source, { pack, state, tables });
            const shown = SG.text.plain(segs);
            const unknown = segs.filter((s) => s.t === 'word' && !s.known).map((s) => s.id);
            if (!unknown.length) continue;
            // a member id may appear only where the author wrote it as a plain German word outside the markers
            const outside = source.replace(MARKER, ' ');
            const count = (text) => (text.match(memberRe) || []).length;
            assert.ok(count(shown) <= count(outside) + 0, `${name}: ${e.key} prints a member id of an unknown word: ${shown.slice(0, 160)}`);
            for (const id of unknown) assert.ok(!shown.includes(`‹${id}›`), `${name}: ${e.key} shows <${id}>`);
        }
    }
});

summary();
