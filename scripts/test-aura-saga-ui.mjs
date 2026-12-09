// AuraSaga ui suite: ui-log, ui-input, ui-actions, ui-hud, ui-panels and ui-page against the fake browser.
import assert from 'node:assert/strict';
import { check, summary, readPackFiles, readJson, probeLang } from './aura-saga-test-kit.mjs';
import { loadApp } from './aura-saga-dom-kit.mjs';

const NEED = ['kit', 'stage-paint', 'ui-log', 'ui-input', 'ui-actions', 'ui-hud', 'ui-panels', 'ui-page', 'ui-menu', 'ui-shelf'];
const plain = (v) => JSON.parse(JSON.stringify(v));
const DIR = 'ui/3d/aura-saga/v1/probe';

function setup(opts) {
    const env = loadApp(NEED, opts);
    const SG = env.SG;
    const files = plain(readPackFiles(DIR));
    files.ai = { persons: { faehrmann: {} } };
    const pack = SG.pack.build(files);
    const lang = probeLang(SG);
    const state = SG.engine.start(pack, 'seed').state;
    // The chrome table (desktop language) must differ from the story table, so a widget that reads the wrong one shows.
    const chrome = {};
    Object.keys(lang.ui).forEach((k) => { chrome[k] = '[chrome] ' + lang.ui[k]; });
    const T = SG.i18n.make({ chrome, lang, pack });
    const host = env.mount();
    const ctl = new AbortController();
    const session = {
        shell: env.shell, signal: ctl.signal, settings: { motion: 'full', textSpeed: 'normal' },
        T, root: host, pack, look: SG.scene.look(pack)
    };
    const ctx = { pack, state, lang };
    const build = (st) => SG.offers.build({ pack, state: st || state, lang });
    return { env, SG, pack, lang, state, T, host, ctl, session, ctx, build };
}

const ALL = (env, root, cls) => env.findAll(root, cls);

await check('log types segments; unknown glyph; known gloss', () => {
    const { env, SG, session, host, lang, state } = setup();
    const log = SG.uiLog.create(host, session);
    const key = 'saga.probe.place.kahn.desc';
    const full = SG.text.plain(SG.text.segments(SG.text.lookup(lang.tables, key), { pack: session.pack, state, tables: lang.tables }));
    const h = log.type({ k: 't', key, cls: 'desc' }, { cps: 45, state });
    const line = env.find(log.el, 'sg-line');
    assert.ok(line.classList.contains('sg-line--desc'));
    assert.ok(!h.done());
    env.advance(300);
    const part = env.text(line).length;
    assert.ok(part > 0 && part < full.length, 'partly typed: ' + part + ' of ' + full.length);
    env.advance(30000);
    assert.ok(h.done(), 'typing ends');
    const unknown = env.findAll(line, 'sg-word--unknown');
    assert.equal(unknown.length, 1);
    const glyph = env.find(unknown[0], 'sg-glyph');
    assert.ok(glyph && glyph.getContext('2d').count('stroke') >= 2, 'glyph is painted');
    assert.equal(unknown[0].getAttribute('data-sg-id'), 'wasser');
    const learned = plain(state);
    learned.sets.words = ['wasser'];
    log.refreshWords(learned);
    assert.equal(env.findAll(line, 'sg-word--unknown').length, 0);
    const known = env.findAll(line, 'sg-word--known');
    assert.equal(known.length, 1);
    assert.equal(env.text(known[0]), 'Wasser, das wiederkommt');
    // class allow-list, speaker, receipts and the 400 entry limit
    log.add({ k: 't', key, cls: 'bogus' });
    assert.ok(ALL(env, log.el, 'sg-line--line').length === 1, 'unknown class becomes line');
    log.add({ k: 't', key: 'saga.probe.place.steg.desc', sp: 'faehrmann' });
    assert.equal(env.text(env.find(log.el, 'sg-speaker')), 'Der Fährmann');
    log.add({ k: 'm', t: 'item', a: 'give', b: 'schluessel' });
    assert.ok(env.text(env.find(log.el, 'sg-line--mark')).includes('Schlüssel'));
    for (let i = 0; i < 420; i += 1) log.add({ k: 'c', s: 'schau ' + i });
    assert.equal(log.entries().length, 400);
    assert.ok(ALL(env, log.el, 'sg-line').length <= 400);
    assert.equal(log.el.getAttribute('aria-label'), session.T.p('a11y.log'));
    assert.notEqual(session.T.t('a11y.log'), session.T.p('a11y.log'), 'the two tables differ');
    assert.ok(env.find(log.el, 'sg-sr').getAttribute('aria-live') === 'polite');
    // restore rebuilds without typing
    const saved = log.entries();
    log.restore(saved.slice(0, 5), state);
    assert.equal(ALL(env, log.el, 'sg-line').length, 5, 'restore shows the saved entries');
    log.dispose();
});

await check('skip finishes paragraph', () => {
    const { env, SG, session, host, lang, state } = setup();
    const log = SG.uiLog.create(host, session);
    const key = 'saga.probe.place.steg.desc';
    const full = SG.text.lookup(lang.tables, key);
    let ended = 0;
    const h = log.type({ k: 't', key }, { cps: 28, state });
    h.onDone(() => { ended += 1; });
    env.advance(200);
    assert.ok(!h.done() && env.text(env.find(log.el, 'sg-line')).length < full.length);
    assert.equal(log.skip(), true);
    assert.ok(h.done());
    assert.equal(ended, 1);
    assert.equal(env.text(env.find(log.el, 'sg-line')), full);
    assert.equal(log.skip(), false, 'nothing left to skip');
    env.advance(5000);
    assert.equal(ended, 1);
    assert.equal(env.pendingTimers(), 0, 'no timers are left');
    log.dispose();
});

await check('input history, Tab completion, 200 character limit', () => {
    const { env, SG, session, host } = setup();
    const sent = [];
    const input = SG.uiInput.create(host, session, { submit: (t) => sent.push(t) });
    const field = input.field;
    assert.equal(field.getAttribute('maxlength'), '200');
    env.typeText(field, 'abc');
    env.pressKey(field, 'Enter');
    env.typeText(field, 'xyz');
    env.pressKey(field, 'Enter');
    assert.deepEqual(sent, ['abc', 'xyz']);
    assert.equal(input.value(), '');
    env.typeText(field, 'dr');
    env.pressKey(field, 'ArrowUp');
    assert.equal(input.value(), 'xyz');
    env.pressKey(field, 'ArrowUp');
    assert.equal(input.value(), 'abc');
    env.pressKey(field, 'ArrowDown');
    env.pressKey(field, 'ArrowDown');
    assert.equal(input.value(), 'dr', 'the unsent draft comes back');
    let allow = false;
    const guarded = SG.uiInput.create(host, session, { canFocus: () => allow });
    guarded.focus();
    assert.notEqual(env.document.activeElement, guarded.field, 'focus() does nothing while canFocus says no');
    allow = true;
    guarded.focus();
    assert.equal(env.document.activeElement, guarded.field, 'focus() works when canFocus says yes');
    guarded.dispose();
    input.focus();
    assert.equal(env.document.activeElement, field, 'without a handler focus() works');
    input.clear();
    for (let i = 0; i < 55; i += 1) {
        input.write('n' + i);
        env.pressKey(field, 'Enter');
    }
    assert.equal(input.history().length, 50);
    // completion
    input.complete(['Fährmann', 'Fluss', 'Fluchtweg']);
    env.typeText(field, 'sprich mit Fä');
    env.pressKey(field, 'Tab');
    assert.equal(input.value(), 'sprich mit Fährmann');
    input.clear();
    env.typeText(field, 'Fl');
    env.pressKey(field, 'Tab');
    assert.equal(input.value(), 'Flu', 'common prefix first');
    env.pressKey(field, 'Tab');
    assert.equal(input.value(), 'Fluss');
    env.pressKey(field, 'Tab');
    assert.equal(input.value(), 'Fluchtweg');
    // the limit
    input.clear();
    field.value = 'x'.repeat(250);
    env.fire(field, 'input');
    assert.equal(input.value().length, 200);
    env.pressKey(field, 'y');
    assert.equal(input.value().length, 200);
    // never disabled; a lock holds Enter, typing still works
    input.clear();
    sent.length = 0;
    input.lock(true);
    assert.ok(!field.hasAttribute('disabled'));
    env.typeText(field, 'go');
    env.pressKey(field, 'Enter');
    assert.deepEqual(sent, []);
    assert.equal(input.value(), 'go');
    input.lock(false);
    assert.deepEqual(sent, ['go'], 'the buffered Enter is sent once');
    input.lock(true);
    env.typeText(field, 'late');
    env.pressKey(field, 'Enter');
    env.advance(700);
    input.lock(false);
    assert.deepEqual(sent, ['go'], 'an Enter older than 600 ms is dropped');
    input.dispose();
});

await check('click writes sentence and runs id', () => {
    const { env, SG, session, host, build, ctx, state, lang, pack } = setup();
    const ran = [];
    const input = SG.uiInput.create(host, session, { submit() {} });
    let written = null;
    const actions = SG.uiActions.create(host, session, {
        run(offer) { written = input.write(offer.sentence); ran.push(offer.id); }
    });
    const set = build();
    actions.render(set, { ctx });
    const bank = env.byData(actions.el, 'id', 'bank');
    assert.ok(bank, 'chip for bank');
    env.click(bank);
    assert.deepEqual(ran, ['look:bank']);
    env.advance(250);
    assert.ok(written.done());
    assert.equal(written.cancelled(), false);
    assert.equal(input.writing(), false, 'nothing is being written any more');
    const want = set.things.find((e) => e.id === 'bank').primary.sentence;
    assert.equal(input.value(), want);
    // the typed sentence is the same act
    const commands = SG.commands.list(pack, state);
    const names = SG.commands.names(pack, state, lang.tables);
    const res = SG.sentence.resolve(ctx, input.value(), commands, names);
    assert.equal(res.id, 'look:bank');
    assert.equal(res.via, 'match');
    // a new write stops the one before: that handle ends cancelled, never done, and never calls back
    let calls = 0;
    const first = input.write('untersuche Fluss');
    first.onDone(() => { calls += 1; });
    assert.equal(input.writing(), true);
    env.advance(40);
    const second = input.write('gehe nach Norden');
    assert.equal(first.cancelled(), true);
    assert.equal(first.done(), false);
    env.advance(250);
    assert.equal(calls, 0, 'a cancelled handle does not call back');
    assert.equal(second.done() && !second.cancelled(), true);
    assert.equal(input.value(), 'gehe nach Norden');
    const typed = input.write('untersuche Fluss');
    env.advance(40);
    env.typeText(input.field, 'x');
    assert.equal(typed.cancelled(), true, 'typing cancels the write');
    input.clear();
    // reduced motion writes at once
    const quick = setup({});
    quick.session.settings.motion = 'reduced';
    const input2 = quick.SG.uiInput.create(quick.host, quick.session, { submit() {} });
    input2.write('untersuche Fluss');
    assert.equal(input2.value(), 'untersuche Fluss');
    actions.dispose();
});

await check('pending verb then chip completes', () => {
    const { env, SG, session, host, build, ctx } = setup();
    const ran = [];
    const told = [];
    const actions = SG.uiActions.create(host, session, { run: (o) => ran.push(o.id), pend: (v) => told.push(v) });
    const set = plain(build());
    const target = set.things.find((e) => e.verbs.some((o) => o.verb === 'use'));
    assert.ok(target, 'a thing that can be used');
    actions.render(set, { ctx });
    const useBtn = env.byData(actions.parts.verbs, 'verb', 'use');
    env.click(useBtn);
    assert.equal(actions.pending(), 'use');
    assert.ok(useBtn.classList.contains('sg-verb--pending'));
    assert.equal(useBtn.getAttribute('aria-pressed'), 'true');
    const lit = env.byData(actions.el, 'id', target.id);
    assert.ok(lit.classList.contains('sg-chip--lit'));
    const other = set.things.concat(set.people).find((e) => !e.verbs.some((o) => o.verb === 'use'));
    if (other) assert.ok(env.byData(actions.el, 'id', other.id).classList.contains('sg-chip--dim'));
    env.click(lit);
    assert.deepEqual(ran, ['use:' + target.id]);
    assert.equal(actions.pending(), null);
    assert.deepEqual(told, ['use', null]);
    // a verb pressed again is cancelled
    env.click(env.byData(actions.parts.verbs, 'verb', 'look'));
    assert.equal(actions.pending(), 'look');
    env.click(env.byData(actions.parts.verbs, 'verb', 'look'));
    assert.equal(actions.pending(), null);
    // a blocked completion runs nothing and shows the reason
    const closed = plain(set);
    closed.things.find((e) => e.id === target.id).verbs.forEach((o) => {
        if (o.verb === 'use') Object.assign(o, { enabled: false, why: 'closed', whyText: 'Closed for now' });
    });
    ran.length = 0;
    actions.render(closed, { ctx });
    env.click(env.byData(actions.parts.verbs, 'verb', 'use'));
    env.click(env.byData(actions.el, 'id', target.id));
    assert.deepEqual(ran, []);
    assert.equal(env.text(env.find(actions.el, 'sg-chips-why')), 'Closed for now');
    assert.equal(actions.pending(), 'use', 'the pending verb stays');
    // story verbs without a target run at once
    actions.cancel();
    const warten = env.byData(actions.parts.story, 'verb', 'warten');
    assert.ok(env.text(warten).includes('Wachen'), 'cost on the story verb');
    env.click(warten);
    assert.deepEqual(ran, ['warten']);
    actions.dispose();
});

await check('topics shown as numbered chips in talk mode', () => {
    const { env, SG, session, host, build, state, pack } = setup();
    const ran = [];
    const actions = SG.uiActions.create(host, session, { run: (o) => ran.push(o.id) });
    actions.render(build());
    const talked = SG.engine.apply(pack, state, 'talk:faehrmann').state;
    const set = build(talked);
    assert.equal(set.mode, 'talk');
    assert.ok(set.topics.length >= 1 && set.leave);
    actions.render(set);
    const group = env.byData(actions.el, 'group', 'topics');
    assert.ok(group, 'topics group');
    const chips = env.findAll(group, 'sg-chip');
    assert.equal(chips.length, set.topics.length + 1);
    set.topics.forEach((t, i) => {
        assert.equal(chips[i].getAttribute('data-sg-num'), String(i + 1));
        assert.equal(env.text(env.find(chips[i], 'sg-chip-num')), String(i + 1));
        assert.equal(chips[i].getAttribute('data-sg-id'), t.id);
    });
    assert.ok(chips[chips.length - 1].classList.contains('sg-chip--leave'), 'leave chip is last');
    assert.equal(env.findAll(actions.el, 'sg-chip-group').length, 1, 'no things or people in talk mode');
    const verbs = env.findAll(actions.parts.verbs, 'sg-verb');
    assert.ok(verbs.length >= 5 && verbs.every((v) => v.classList.contains('sg-verb--dim')), 'rail verbs dim');
    env.click(verbs[0]);
    assert.equal(actions.pending(), null, 'a dimmed verb starts nothing');
    env.click(chips[0]);
    assert.deepEqual(ran, [set.topics[0].id]);
    actions.dispose();
});

await check('compass names, cost and closed reason', () => {
    const { env, SG, session, host, build, ctx } = setup();
    const ran = [];
    const actions = SG.uiActions.create(host, session, { run: (o) => ran.push(o.id) });
    const set = plain(build());
    const north = set.exits.find((e) => e.dir === 'n');
    const down = set.exits.find((e) => e.dir === 'down');
    north.costText = 'Wachen −1';
    Object.assign(down, { enabled: false, why: 'closed', whyText: 'Closed for now' });
    actions.render(set, { ctx });
    const nBtn = env.byData(actions.parts.compass, 'dir', 'n');
    const dBtn = env.byData(actions.parts.compass, 'dir', 'down');
    assert.equal(env.text(env.find(nBtn, 'sg-exit-to')), 'Das Fährhaus');
    assert.equal(env.text(env.find(nBtn, 'sg-exit-dir')), session.T.p('dir_short.n'));
    assert.equal(env.text(env.find(nBtn, 'sg-exit-cost')), 'Wachen −1');
    assert.equal(env.text(env.find(dBtn, 'sg-exit-to')), 'Das Ufer');
    assert.equal(env.text(env.find(dBtn, 'sg-exit-cost')), 'Closed for now');
    assert.equal(dBtn.getAttribute('aria-disabled'), 'true');
    assert.equal(dBtn.getAttribute('data-sg-why'), 'closed');
    assert.equal(env.findAll(actions.parts.compass, 'sg-exit').length, 2, 'only listed exits');
    env.click(dBtn);
    assert.deepEqual(ran, [], 'a closed way runs nothing');
    assert.equal(env.text(env.find(actions.el, 'sg-chips-why')), 'Closed for now');
    env.click(nBtn);
    env.click(env.find(actions.parts.compass, 'sg-compass-look'));
    assert.deepEqual(ran, ['go:n', 'look']);
    // focus survives a rebuild
    nBtn.focus();
    actions.render(set, { ctx });
    const after = env.document.activeElement;
    assert.equal(after.getAttribute('data-sg-dir'), 'n');
    assert.notEqual(after, nBtn);
    // a refusal pulses the compass for a moment
    actions.pulse('closed');
    assert.ok(env.byData(actions.parts.compass, 'dir', 'n').classList.contains('sg-pulse'));
    env.advance(700);
    assert.ok(!env.byData(actions.parts.compass, 'dir', 'n').classList.contains('sg-pulse'));
    actions.dispose();
});

await check('hud counter, pips, gauge, hidden', () => {
    const { env, SG, session, host, pack, lang, state } = setup();
    let menu = 0;
    const hud = SG.uiHud.create(host, session, { menu: () => { menu += 1; } });
    hud.render(pack, state, lang);
    const meters = env.findAll(hud.el, 'sg-meter');
    assert.equal(meters.length, 3, 'the hidden meter has no node');
    assert.equal(env.byData(hud.el, 'meter', 'count'), null);
    const watches = env.byData(hud.el, 'meter', 'watches');
    assert.ok(watches.classList.contains('sg-meter--counter'));
    assert.equal(env.text(env.find(watches, 'sg-meter-name')), 'Wachen');
    assert.equal(env.text(env.find(watches, 'sg-meter-value')), '6');
    const helfer = env.byData(hud.el, 'meter', 'helfer');
    assert.ok(helfer.classList.contains('sg-meter--pips'));
    assert.equal(env.findAll(helfer, 'sg-pip').length, 2);
    assert.equal(env.findAll(helfer, 'sg-pip--on').length, 0);
    const tide = env.byData(hud.el, 'meter', 'tide');
    assert.ok(tide.classList.contains('sg-meter--gauge'));
    assert.equal(env.find(tide, 'sg-gauge-fill').style.width, '0%');
    hud.meter('helfer', 0, 1, false);
    assert.equal(env.findAll(helfer, 'sg-pip--on').length, 1);
    assert.ok(helfer.classList.contains('sg-flash'));
    hud.meter('tide', 0, 3, false);
    assert.equal(env.find(tide, 'sg-gauge-fill').style.width, '100%');
    hud.meter('watches', 6, 5, true);
    assert.equal(env.text(env.find(watches, 'sg-meter-value')), '5');
    env.advance(500);
    assert.ok(!helfer.classList.contains('sg-flash'));
    hud.meter('count', 0, 1, false);
    assert.equal(env.findAll(hud.el, 'sg-meter').length, 3, 'a hidden meter stays hidden');
    hud.place('Der Steg', 'Prolog');
    assert.equal(env.text(env.find(hud.el, 'sg-hud-place')), 'Der Steg');
    assert.equal(env.text(env.find(hud.el, 'sg-hud-phase')), 'Prolog');
    const nosave = env.find(hud.el, 'sg-mark--nosave');
    assert.ok(nosave.hasAttribute('hidden'));
    hud.mark('nosave', true);
    assert.ok(!nosave.hasAttribute('hidden'));
    assert.equal(env.text(env.find(hud.el, 'sg-hud-menu')), session.T.p('hud.menu'), 'menu button is in the story language');
    env.click(env.find(hud.el, 'sg-hud-menu'));
    assert.equal(menu, 1);
    hud.dispose();
});

await check('panels only for what the story has', () => {
    const { env, SG, session, host, pack, lang, state, build } = setup();
    const ran = [];
    const panels = SG.uiPanels.create(host, session, { run: (o) => ran.push(o.id) });
    const panelOf = (id) => env.findAll(panels.el, 'sg-panel').find((p) => p.getAttribute('data-sg-tab') === id);
    panels.render(pack, state, build(), lang);
    assert.deepEqual(plain(panels.tabs()), ['slots:tasche', 'words:words', 'journal', 'records']);
    const tabs = env.findAll(panels.el, 'sg-tab');
    assert.equal(tabs.length, 4);
    assert.ok(env.text(tabs[2]).includes(session.T.p('panel.journal')) && !env.text(tabs[2]).includes('[chrome]'), 'tab label is in the story language');
    assert.equal(tabs[0].getAttribute('aria-selected'), 'true');
    const shown = env.findAll(panels.el, 'sg-panel').filter((p) => !p.hasAttribute('hidden'));
    assert.equal(shown.length, 1, 'closed panels carry hidden');
    assert.equal(env.findAll(shown[0], 'sg-slot-cell').length, 2);
    panels.show('words');
    const words = panelOf('words:words');
    assert.ok(!words.hasAttribute('hidden'));
    assert.equal(env.findAll(words, 'sg-word-row').length, 2);
    assert.equal(env.findAll(words, 'sg-glyph').length, 2);
    const learned = plain(state);
    learned.sets.words = ['wasser'];
    learned.journal = ['saga.probe.journal.eintrag'];
    learned.records = { fahrt: 'wahr' };
    panels.render(pack, learned, build(), lang);
    assert.ok(env.findAll(words, 'sg-gloss').some((g) => env.text(g) === 'Wasser, das wiederkommt'));
    assert.equal(env.text(env.find(panelOf('journal'), 'sg-jline')), 'Du hast dich ins Fährbuch eingetragen.');
    assert.equal(env.text(env.find(panelOf('records'), 'sg-rec').children[0]), 'Dein Eintrag im Fährbuch');
    panels.flash('journal');
    assert.ok(env.findAll(panels.el, 'sg-tab').find((t) => t.getAttribute('data-sg-tab') === 'journal').classList.contains('sg-flash'));
    panels.toggle('words');
    assert.ok(words.hasAttribute('hidden'), 'toggle closes the open panel');
    // narrow layout: the drawer stays closed until a tab is pressed; the open tab and Esc (closeDrawer) close it again
    assert.equal(panels.closeDrawer(), false, 'the wide layout has no drawer to close');
    host.setAttribute('data-sg-layout', 'narrow');
    panels.render(pack, learned, build(), lang);
    assert.equal(panels.el.getAttribute('data-sg-drawer'), null, 'closed as it opens');
    assert.equal(panels.closeDrawer(), false);
    const firstTab = env.findAll(panels.el, 'sg-tab')[0];
    env.click(firstTab);
    assert.equal(panels.el.getAttribute('data-sg-drawer'), 'open');
    assert.equal(firstTab.getAttribute('aria-selected'), 'true');
    env.click(firstTab);
    assert.equal(panels.el.getAttribute('data-sg-drawer'), null, 'pressing the open tab closes the drawer');
    env.click(firstTab);
    assert.equal(panels.closeDrawer(), true, 'Esc closes the open drawer');
    assert.equal(panels.el.getAttribute('data-sg-drawer'), null);
    assert.equal(firstTab.getAttribute('aria-selected'), 'false');
    // a change of the layout re-marks the tabs: an open drawer does not survive the wide layout
    const firstId = firstTab.getAttribute('data-sg-tab');
    env.click(firstTab);
    host.setAttribute('data-sg-layout', 'wide');
    panels.refresh();
    assert.equal(panels.el.getAttribute('data-sg-drawer'), null, 'the wide layout has no drawer');
    assert.equal(firstTab.getAttribute('aria-selected'), 'true', 'the current tab is selected in the wide layout');
    assert.ok(!panelOf(firstId).hasAttribute('hidden'), 'and its panel is shown');
    host.setAttribute('data-sg-layout', 'narrow');
    panels.refresh();
    assert.equal(panels.el.getAttribute('data-sg-drawer'), null, 'back to narrow: the drawer stays closed');
    assert.ok(env.findAll(panels.el, 'sg-tab').every((t) => t.getAttribute('aria-selected') === 'false'), 'no tab is selected');
    env.click(firstTab);
    env.click(firstTab);
    host.setAttribute('data-sg-layout', 'wide');
    panels.refresh();
    assert.equal(firstTab.getAttribute('aria-selected'), 'true', 'a closed drawer leaves the first tab current in the wide layout');
    assert.ok(!panelOf(firstId).hasAttribute('hidden'));
    host.setAttribute('data-sg-layout', 'wide');
    // a story without slots, sets, journal or records has no tabs
    const bare = { id: 'probe', story: { slots: {}, sets: {}, records: {}, meters: {} } };
    const bareLang = SG.words.lang('de', lang.ui, []);
    panels.render(bare, { sets: {}, slots: {}, journal: [], records: {} }, null, bareLang);
    assert.deepEqual(plain(panels.tabs()), []);
    assert.equal(env.findAll(panels.el, 'sg-tab').length, 0);
    panels.dispose();
});

await check('page numbers and keys pick', () => {
    const { env, SG, session, host } = setup();
    const wrap = env.find(host, 'sg-stage-wrap') || host.appendChild(SG.kit.el('div', 'sg-stage-wrap'));
    const field = SG.kit.el('input', 'sg-cmd-input');
    host.appendChild(field);
    field.focus();
    const picked = [];
    const typed = [];
    const page = SG.uiPage.create(wrap, session, { pick: (i) => picked.push(i), type: (ev) => typed.push(ev.key) });
    assert.ok(page.el.hasAttribute('hidden') && !page.isOpen());
    page.choices([
        { id: 'choose:a', label: 'Erste Zeile', costText: 'Wachen −1' },
        { id: 'choose:b', label: 'Zweite Zeile', enabled: false, whyText: 'Closed for now' },
        { id: 'choose:c', label: { text: 'Dritte Zeile' } }
    ], { kind: 'beat' });
    assert.ok(page.isOpen() && !page.el.hasAttribute('hidden'));
    assert.equal(page.el.getAttribute('data-sg-page'), 'beat');
    const lines = env.findAll(page.el, 'sg-page-line');
    assert.deepEqual(lines.map((l) => env.text(env.find(l, 'sg-page-num'))), ['1', '2', '3']);
    assert.equal(env.text(env.find(lines[0], 'sg-page-cost')), 'Wachen −1');
    assert.ok(env.text(env.find(lines[1], 'sg-page-cost')).includes('Closed for now'), 'reason on the disabled line');
    assert.equal(lines[1].getAttribute('aria-disabled'), 'true');
    assert.equal(env.document.activeElement, lines[0], 'focus moves to the page');
    env.advance(300);
    env.pressKey(null, '2');
    assert.deepEqual(picked, [], 'a disabled line does not pick');
    env.pressKey(null, 'ArrowDown');
    assert.equal(env.document.activeElement, lines[1], 'arrows reach disabled lines too');
    assert.equal(page.pickFocused(), false);
    env.pressKey(null, 'ArrowDown');
    env.pressKey(null, 'ArrowDown');
    assert.equal(env.document.activeElement, lines[2], 'arrows stop at the last line');
    assert.equal(page.pickFocused(), true);
    env.pressKey(null, '1');
    env.click(lines[0]);
    assert.deepEqual(picked, [2, 0, 0]);
    env.pressKey(null, 'x');
    assert.deepEqual(typed, ['x'], 'other keys are offered to the flow');
    page.hide();
    assert.ok(page.el.hasAttribute('hidden') && !page.isOpen());
    assert.equal(env.document.activeElement, field, 'focus returns to the line');
    // continue and ending
    page.cont();
    const cont = env.find(page.el, 'sg-page-cont');
    assert.equal(env.document.activeElement, cont);
    env.click(cont);
    assert.equal(picked[picked.length - 1], 0);
    page.hide();
    page.ending({ title: 'Ankunft', lines: ['Das Boot legt an.'], found: 1, total: 3, isNew: true });
    assert.equal(env.text(env.find(page.el, 'sg-page-title')), 'Ankunft');
    assert.equal(env.findAll(page.el, 'sg-tally-dot').length, 3);
    assert.equal(env.findAll(page.el, 'sg-tally-dot--found').length, 1);
    const ends = env.findAll(page.el, 'sg-page-line');
    assert.equal(ends.length, 2);
    assert.equal(env.document.activeElement, ends[1], 'default is back to the shelf');
    env.pressKey(null, 'ArrowLeft');
    assert.equal(env.document.activeElement, ends[0]);
    assert.equal(page.el.hasAttribute('data-sg-art'), false, 'no panel picture, the full page');
    page.ending({ title: 'Ankunft', lines: ['Das Boot legt an.'], found: 1, total: 3, isNew: false, art: true });
    assert.equal(page.el.getAttribute('data-sg-art'), '1', 'the ending page carries data-sg-art');
    page.choices([{ id: 'a', label: 'Weiter' }], { kind: 'beat' });
    assert.equal(page.el.hasAttribute('data-sg-art'), false, 'the next page drops it');
    page.ending({ title: 'Ankunft', lines: [], found: 0, total: 0, art: false });
    assert.equal(page.el.hasAttribute('data-sg-art'), false);
    page.dispose();
});

// ---- menu: the AI rows of the settings page and the model page (part C5) ----------------------------------------
const EN = readJson('ui/lang/aura-saga/en.json');
const SETTINGS = { music: 0.6, ambience: 0.7, sfx: 0.8, voice: 0.8, muted: false, textSpeed: 'normal', motion: 'system', ai: true, narrator: false };
const DOC = {
    choice: { provider: '', model: '' }, default: { provider: 'openrouter', model: 'main-model' }, fallback: false,
    providers: [{ id: 'openrouter', name: 'OpenRouter', model: 'x', models: ['x', 'y'] }]
};
const aiState = (over) => Object.assign({
    ai: { available: true, reason: '', model: 'main-model', fallback: false },
    narrator: { available: true, reason: '', local: true }, admin: true, readonly: false
}, over || {});

function menuSetup(stateOver, handlers) {
    const ctx = setup();
    const chrome = {};
    Object.keys(EN).forEach((k) => { chrome[k] = EN[k]; });
    const T = ctx.SG.i18n.make({ chrome, lang: ctx.lang, pack: ctx.pack });
    const session = Object.assign({}, ctx.session, { T });
    const calls = { patches: [], models: 0, set: [], refresh: 0 };
    const cb = Object.assign({
        close() {}, settings: () => SETTINGS, setSetting: (patch) => { calls.patches.push(patch); },
        ai: () => (stateOver === null ? null : aiState(stateOver))
    }, handlers || {});
    if (stateOver === null) delete cb.ai;
    const menu = ctx.SG.uiMenu.create(ctx.host, session, cb);
    return Object.assign(ctx, { menu, calls, cb, T });
}
const rowOf = (c, key) => c.env.byData(c.menu.el, 'set', key);
const entries = (c) => c.env.findAll(c.menu.el, 'sg-model-entry');
const msgOf = (c) => c.env.text(c.env.find(c.menu.el, 'sg-menu-msg'));
const deferred = () => { let resolve; const promise = new Promise((r) => { resolve = r; }); return { promise, resolve }; };

await check('menu settings: voice and AI rows, reasons, model row', () => {
    const c = menuSetup({ ai: { available: false, reason: 'budget', model: 'main-model', fallback: false } });
    c.menu.open('settings', { from: 'play' });
    const keys = c.env.findAll(c.menu.el, 'sg-set-row').map((n) => n.getAttribute('data-sg-set'));
    assert.deepEqual(keys, ['music', 'ambience', 'sfx', 'voice', 'muted', 'textSpeed', 'motion', 'ai', 'narrator', 'model']);
    assert.equal(c.env.text(c.env.find(rowOf(c, 'voice'), 'sg-set-label')), EN['saga.ui.set.voice']);
    const ai = rowOf(c, 'ai');
    assert.ok(ai.classList.contains('sg-set-row--off'));
    assert.equal(ai.getAttribute('aria-disabled'), 'true');
    assert.equal(c.env.text(c.env.find(ai, 'sg-set-why')), EN['saga.ui.set.why.budget']);
    assert.equal(c.env.text(c.env.find(ai, 'sg-set-value')), EN['saga.ui.set.off']);
    assert.ok(c.env.find(ai, 'sg-set-inc').hasAttribute('disabled') && c.env.find(ai, 'sg-set-dec').hasAttribute('disabled'));
    c.env.click(c.env.find(ai, 'sg-set-inc'));
    for (let i = 0; i < 7; i += 1) c.menu.move(1);
    c.menu.adjust(1);
    c.menu.activate();
    assert.deepEqual(plain(c.calls.patches), [], 'a row with a reason never changes the setting');
    const narrator = rowOf(c, 'narrator');
    assert.ok(!narrator.classList.contains('sg-set-row--off') && !narrator.getAttribute('aria-disabled'));
    c.env.click(c.env.find(narrator, 'sg-set-inc'));
    assert.deepEqual(plain(c.calls.patches), [{ narrator: true }]);
    // the row that acts on Enter: no buttons, the name of the model, and it opens the model page
    const model = rowOf(c, 'model');
    assert.ok(model.classList.contains('sg-set-row--enter'));
    assert.equal(c.env.findAll(model, 'sg-set-inc').length + c.env.findAll(model, 'sg-set-dec').length, 0);
    assert.equal(c.env.text(c.env.find(model, 'sg-set-value')), 'main-model');
    assert.equal(c.env.findAll(model, 'sg-set-why').length, 0);
    c.menu.open('settings', { from: 'play', at: 9 });
    c.menu.activate();
    assert.equal(c.menu.page(), 'model', 'Enter on the model row opens the model page');
    c.menu.back();
    assert.equal(c.menu.page(), 'settings', 'Back returns to the settings');
    c.menu.dispose();
});

await check('menu settings: fallback line, main model, reasons by state, no AI client', () => {
    const c = menuSetup({
        ai: { available: true, reason: '', model: 'gone', fallback: true },
        narrator: { available: false, reason: 'language', local: false }
    });
    c.menu.open('settings', { from: 'play' });
    const model = rowOf(c, 'model');
    assert.equal(c.env.text(c.env.find(model, 'sg-set-value')), EN['saga.ui.set.model_main']);
    assert.equal(c.env.text(c.env.find(model, 'sg-set-why')), EN['saga.ui.model.fallback']);
    assert.ok(!model.classList.contains('sg-set-row--off'), 'the model row is never off');
    assert.equal(c.env.text(c.env.find(rowOf(c, 'narrator'), 'sg-set-why')), EN['saga.ui.set.why.language']);
    assert.ok(!rowOf(c, 'ai').classList.contains('sg-set-row--off'));
    c.menu.dispose();
    const old = menuSetup(null);
    old.menu.open('settings', { from: 'play' });
    ['ai', 'narrator'].forEach((k) => {
        assert.ok(rowOf(old, k).classList.contains('sg-set-row--off'));
        assert.equal(old.env.text(old.env.find(rowOf(old, k), 'sg-set-why')), EN['saga.ui.set.why.offline']);
    });
    old.menu.dispose();
});

await check('menu model page: list, current mark, save, failure, stale answers', async () => {
    const list = deferred();
    const saved = deferred();
    const seen = { models: 0, set: [], refresh: 0 };
    let doc = DOC;
    const c = menuSetup({}, {
        models: () => { seen.models += 1; return list.promise; },
        setModel: (choice) => { seen.set.push(choice); return saved.promise; },
        refresh: () => { seen.refresh += 1; return Promise.resolve(aiState()); }
    });
    c.menu.open('model', { from: 'play' });
    assert.equal(c.env.text(c.env.find(c.menu.el, 'sg-menu-title')), EN['saga.ui.menu.model']);
    assert.equal(c.env.text(c.env.find(c.menu.el, 'sg-model-now')), 'main-model', 'the name from the state shows at once');
    assert.equal(entries(c).length, 0);
    assert.equal(seen.models, 1);
    list.resolve({ ok: true, value: doc });
    await c.env.settle();
    assert.equal(seen.models, 1, 'the list is asked once');
    assert.equal(entries(c).length, 3, 'the main model and two models of one provider');
    const main = c.env.byData(c.menu.el, 'choice', 'main');
    assert.ok(main.classList.contains('sg-model-entry--current') && main.getAttribute('aria-current') === 'true');
    assert.equal(c.env.text(c.env.find(main, 'sg-model-name')), EN['saga.ui.set.model_main']);
    const x = entries(c)[1];
    assert.equal(x.getAttribute('data-sg-provider'), 'openrouter');
    assert.equal(x.getAttribute('data-sg-model'), 'x');
    assert.equal(c.env.text(c.env.find(x, 'sg-model-name')), 'x');
    assert.equal(c.env.text(c.env.find(x, 'sg-model-provider')), 'OpenRouter');
    c.menu.move(1);
    c.menu.activate();
    assert.deepEqual(JSON.parse(JSON.stringify(seen.set)), [{ provider: 'openrouter', model: 'x' }]);
    doc = Object.assign({}, DOC, { choice: { provider: 'openrouter', model: 'x' } });
    saved.resolve({ ok: true, value: doc });
    await c.env.settle();
    assert.equal(msgOf(c), EN['saga.ui.model.saved']);
    assert.equal(seen.refresh, 1, 'the state is refreshed after saving');
    assert.ok(entries(c)[1].classList.contains('sg-model-entry--current'), 'the saved model is marked');
    assert.equal(c.env.text(c.env.find(c.menu.el, 'sg-model-now')), 'x');
    // a failed save shows the failed line and keeps the mark
    const bad = menuSetup({}, { models: () => Promise.resolve({ ok: true, value: DOC }), setModel: () => Promise.resolve({ ok: false, code: 'model_unavailable' }) });
    bad.menu.open('model', { from: 'play' });
    await bad.env.settle();
    bad.menu.move(2);
    bad.menu.activate();
    await bad.env.settle();
    assert.equal(msgOf(bad), EN['saga.ui.model.failed']);
    assert.ok(bad.env.byData(bad.menu.el, 'choice', 'main').classList.contains('sg-model-entry--current'));
    // an answer that arrives after the page was left does nothing
    const late = deferred();
    const gone = menuSetup({}, { models: () => late.promise });
    gone.menu.open('model', { from: 'play' });
    gone.menu.back();
    late.resolve({ ok: true, value: DOC });
    await gone.env.settle();
    assert.equal(gone.menu.page(), 'settings');
    assert.equal(entries(gone).length, 0);
    const closed = deferred();
    const shut = menuSetup({}, { models: () => closed.promise });
    shut.menu.open('model', { from: 'play' });
    shut.menu.dispose();
    closed.resolve({ ok: true, value: DOC });
    await shut.env.settle();
    assert.equal(shut.menu.isOpen(), false);
    [c, bad, gone, shut].forEach((m) => m.menu.dispose());
});

await check('menu model page: read-only and non-administrator', async () => {
    let asked = 0;
    const ro = menuSetup({ readonly: true }, {
        models: () => Promise.resolve({ ok: true, value: DOC }),
        setModel: () => { asked += 1; return Promise.resolve({ ok: true, value: DOC }); }
    });
    ro.menu.open('model', { from: 'play' });
    await ro.env.settle();
    assert.equal(entries(ro).length, 3);
    assert.ok(entries(ro).every((e) => e.getAttribute('aria-disabled') === 'true' && e.classList.contains('sg-model-entry--off')));
    assert.ok(ro.env.findAll(ro.menu.el, 'sg-model-note').some((n) => ro.env.text(n) === EN['saga.ui.model.readonly']));
    ro.menu.move(1);
    ro.menu.activate();
    await ro.env.settle();
    assert.equal(asked, 0, 'read-only never saves');
    let listed = 0;
    const user = menuSetup({ admin: false }, { models: () => { listed += 1; return Promise.resolve({ ok: true, value: DOC }); } });
    user.menu.open('model', { from: 'play' });
    await user.env.settle();
    assert.equal(listed, 0, 'no list is asked for without administrator rights');
    assert.equal(entries(user).length, 0);
    assert.ok(user.env.findAll(user.menu.el, 'sg-model-note').some((n) => user.env.text(n) === EN['saga.ui.model.admin']));
    ro.menu.dispose();
    user.menu.dispose();
});

await check('input busy mark: the attributes appear, flip on the fake clock, and go with the timer', () => {
    const { env, SG, session, host } = setup();
    const input = SG.uiInput.create(host, session, {});
    const line = input.el;
    assert.equal(line.hasAttribute('data-sg-busy'), false);
    input.busy(true);
    assert.equal(line.getAttribute('data-sg-busy'), '1');
    assert.equal(line.getAttribute('aria-busy'), 'true');
    assert.ok(env.text(line).includes(session.T.p('input.pending')), 'announced once');
    input.busy(true);
    assert.equal(env.pendingTimers(), 1, 'a second call starts no second timer');
    env.advance(1299);
    assert.equal(line.getAttribute('data-sg-busy'), '1');
    env.advance(1);
    assert.equal(line.getAttribute('data-sg-busy'), '2');
    env.advance(1300);
    assert.equal(line.getAttribute('data-sg-busy'), '1');
    input.pending('a ghost');
    assert.equal(line.getAttribute('data-sg-busy'), '1', 'the ghost of pending() is another thing');
    input.busy(false);
    assert.equal(line.hasAttribute('data-sg-busy'), false);
    assert.equal(line.hasAttribute('aria-busy'), false);
    assert.equal(env.pendingTimers(), 0, 'the timer is gone');
    env.advance(5000);
    assert.equal(line.hasAttribute('data-sg-busy'), false);
    input.busy(true);
    input.dispose();
    assert.equal(env.pendingTimers(), 0, 'dispose stops the timer');
});

await check('log shows an ai entry: speaker, class, plain text', () => {
    const { env, SG, session, host, state } = setup();
    const log = SG.uiLog.create(host, session);
    const bold = '<b>[[word:words.wasser]] {meter:watches}</b>';
    log.add({ k: 'ai', p: [bold], sp: 'faehrmann', cls: 'speech' }, state);
    log.add({ k: 'ai', p: ['Ohne Sprecher.'], cls: 'window' }, state);
    log.add({ k: 'ai', p: ['Nur Text.'] }, state);
    const rows = env.findAll(log.el, 'sg-line');
    assert.equal(rows.length, 3);
    assert.ok(rows[0].classList.contains('sg-line--speech'));
    assert.equal(env.text(env.find(rows[0], 'sg-speaker')), session.T.name('person', 'faehrmann'));
    assert.equal(env.text(env.find(rows[0], 'sg-text')), bold, 'no marker is read, no markup is made');
    assert.ok(rows[1].classList.contains('sg-line--window') && !env.find(rows[1], 'sg-speaker'));
    assert.ok(rows[2].classList.contains('sg-line--line'));
    const typed = log.type({ k: 'ai', p: ['Getippt.'], sp: 'faehrmann' }, { cps: 45, state });
    env.advance(30000);
    assert.ok(typed.done());
    assert.equal(env.findAll(log.el, 'sg-line--speech').length, 2, 'a speaker without a class is speech');
});

await check('unknown words are glyphs in ending page, journal and records; learned ones show the gloss', () => {
    const { env, SG, session, host, pack, lang, state, build } = setup();
    const own = {
        'saga.probe.journal.eintrag': 'Ein Zeichen im Buch: [[word:words.licht]].',
        'saga.probe.record.fahrt.wahr': 'Notiert wurde [[word:words.licht]].'
    };
    const lang2 = { ...lang, tables: [own, ...lang.tables] };
    const label = session.T.p('word.unknown');
    const check1 = (node, known, gloss) => {
        const text = env.text(node);
        assert.ok(!text.includes('licht'), 'no member id in: ' + text);
        const unknown = env.findAll(node, 'sg-word--unknown');
        assert.equal(unknown.length, known ? 0 : 1);
        if (!known) {
            assert.equal(unknown[0].getAttribute('aria-label'), label);
            assert.equal(env.findAll(unknown[0], 'sg-glyph').length, 1);
        } else {
            assert.ok(text.includes(gloss), 'gloss in: ' + text);
        }
    };
    const panels = SG.uiPanels.create(host, session, { run: () => {} });
    const panelOf = (id) => env.findAll(panels.el, 'sg-panel').find((p) => p.getAttribute('data-sg-tab') === id);
    const entered = plain(state);
    entered.journal = ['saga.probe.journal.eintrag'];
    entered.records = { fahrt: 'wahr' };
    panels.render(pack, entered, build(), lang2);
    check1(env.find(panelOf('journal'), 'sg-jline'), false);
    check1(env.find(panelOf('records'), 'sg-rec').children[1], false);
    const page = SG.uiPage.create(host, session, { pick: () => {}, type: () => {} });
    const segs = (st) => SG.text.segments('Das [[word:words.licht]] Ende', { pack, state: st, tables: lang.tables });
    page.ending({ title: segs(entered), lines: [segs(entered), 'schlichter Text'], found: 1, total: 2 });
    check1(env.find(page.el, 'sg-page-title'), false);
    check1(env.findAll(page.el, 'sg-page-text')[0], false);
    assert.equal(env.text(env.findAll(page.el, 'sg-page-text')[1]), 'schlichter Text');
    const learned = plain(entered);
    learned.sets.words = ['licht'];
    const gloss = SG.text.lookup(lang.tables, SG.pack.textKey(pack, 'set', 'words', 'licht', 'gloss'));
    panels.render(pack, learned, build(), lang2);
    check1(env.find(panelOf('journal'), 'sg-jline'), true, gloss);
    check1(env.find(panelOf('records'), 'sg-rec').children[1], true, gloss);
    page.ending({ title: segs(learned), lines: [segs(learned)], found: 1, total: 2 });
    check1(env.find(page.el, 'sg-page-title'), true, gloss);
});

await check('compass: long exit names get a size class by their longest word', () => {
    const { env, SG, session, host, build, ctx } = setup();
    const actions = SG.uiActions.create(host, session, { run() {} });
    const set = plain(build());
    const names = { n: 'Das Ufer', ne: 'Lampengang', e: 'Gezeitengrund', se: 'Rathalle der Müller zum Fluss', s: 'Schwellenhaus', sw: 'Brückenplatz' };
    set.exits = Object.keys(names).map((d) => Object.assign({}, set.exits[0], { dir: d, toName: names[d], enabled: true, custom: false }));
    actions.render(set, { ctx });
    const cls = (d) => env.find(env.byData(actions.parts.compass, 'dir', d), 'sg-exit-to').className.split(/\s+/).filter((c) => c.indexOf('sg-exit-to--') === 0);
    assert.deepEqual(cls('n'), [], 'short name');
    assert.deepEqual(cls('ne'), ['sg-exit-to--long'], '10 characters');
    assert.deepEqual(cls('e'), ['sg-exit-to--longer'], '13 characters');
    assert.deepEqual(cls('se'), [], 'a long name made of short words');
    assert.deepEqual(cls('s'), ['sg-exit-to--longer'], 'Schwellenhaus is 13');
    assert.deepEqual(cls('sw'), ['sg-exit-to--long'], 'Brückenplatz is 12 characters (umlaut counts once)');
    actions.dispose();
});

await check('shelf: Enter opens the focused cover, arrows still move', () => {
    const { env, SG, session, host } = setup();
    const opened = [];
    const shelf = SG.uiShelf.create(host, session, { open: (id, mode) => opened.push(id + ':' + mode) });
    const entry = (id) => ({ id, look: {}, title: { en: id }, sourceLocale: 'en', endings: 1, tagline: { en: '' }, shelf: 'main' });
    shelf.render([entry('aaa'), entry('bbb'), entry('ccc')], { stories: {} }, {}, []);
    const covers = env.findAll(shelf.el, 'sg-cover');
    assert.equal(covers.length, 3);
    covers[1].focus();
    shelf.activate();
    assert.deepEqual(opened, ['bbb:new'], 'the focused cover opens');
    env.find(covers[2], 'sg-btn').focus();
    shelf.activate();
    assert.deepEqual(opened, ['bbb:new', 'ccc:new'], 'focus inside a cover counts too');
    shelf.move(-1);
    assert.equal(env.document.activeElement, covers[1], 'arrow keys move from the focused cover');
    shelf.move(1);
    shelf.move(1);
    assert.equal(env.document.activeElement, covers[0], 'and wrap');
    shelf.dispose();
});

summary();
