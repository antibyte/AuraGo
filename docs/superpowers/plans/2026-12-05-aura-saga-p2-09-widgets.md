### Task 9: Play widgets: `ui-log`, `ui-input`, `ui-actions`, `ui-hud`, `ui-panels`, `ui-page`

Six widgets make the play screen. `ui-log` is the story page with the typewriter, glyph words and candidate chips. `ui-input` is the command line with history, completion and the ghost of a pending sentence. `ui-actions` holds the chips, the compass, the verb keys and the inventory; verbs and targets light each other, and a click writes the sentence into the command line before the turn runs. `ui-hud` shows meters, place and save marks. `ui-panels` shows slots, word sets, journal and records, but only the ones the story has. `ui-page` is the sheet over the stage for choices, interlude options and endings.

The widgets know nothing of the engine. They render what `offers` gives them and call back. Section "Part F" of the notes in the contract file lists the calls the flow of Task 10 makes. Contract: sections 3, 4 and 18.

**Files:**
- Modify: `ui/js/desktop/apps/aura-saga/ui-log.js` (replaces the stub)
- Modify: `ui/js/desktop/apps/aura-saga/ui-input.js` (replaces the stub)
- Modify: `ui/js/desktop/apps/aura-saga/ui-actions.js` (replaces the stub)
- Modify: `ui/js/desktop/apps/aura-saga/ui-hud.js` (replaces the stub)
- Modify: `ui/js/desktop/apps/aura-saga/ui-panels.js` (replaces the stub)
- Modify: `ui/js/desktop/apps/aura-saga/ui-page.js` (replaces the stub)
- Test: `scripts/test-aura-saga-ui.mjs`

- [ ] **Step 1: Write the failing suite**

The suite replaces the stub of Task 1. Its checks are the complete test list of this task.

File: `scripts/test-aura-saga-ui.mjs`

```js
// AuraSaga ui suite: ui-log, ui-input, ui-actions, ui-hud, ui-panels and ui-page against the fake browser.
import assert from 'node:assert/strict';
import { check, summary, readPackFiles, probeLang } from './aura-saga-test-kit.mjs';
import { loadApp } from './aura-saga-dom-kit.mjs';

const NEED = ['kit', 'stage-paint', 'ui-log', 'ui-input', 'ui-actions', 'ui-hud', 'ui-panels', 'ui-page'];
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
    page.dispose();
});

summary();
```

- [ ] **Step 2: Run the suite and see it fail**

It fails because the modules of this task are still the empty stubs of Task 1.

Run: `node scripts/test-aura-saga-ui.mjs`

Expected: FAIL (exit code not 0). The output contains a line like: `FAIL log types segments; unknown glyph; known gloss`

- [ ] **Step 3: Write `ui-log.js`: the story page**

File: `ui/js/desktop/apps/aura-saga/ui-log.js`

```js
/* AuraSaga ui-log: story log: typewriter, segments, glyph words, speaker lines, marks and candidate chips. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const LIVE_MAX = 400;
    const CAND_MAX = 9;
    const SR_MAX = 8;
    const TICK_MS = 30;
    const GLYPH_PX = 22;
    const STICK_PX = 48;
    const CLASSES = ['line', 'desc', 'speech', 'beat', 'window', 'journal', 'refuse', 'sys', 'echo', 'mark', 'ending'];
    const EMPTY_STATE = { sets: {}, meters: {}, records: {}, slots: {} };

    function create(parent, session) {
        const kit = SG.kit;
        const T = session.T;
        const section = kit.el('section', 'sg-log');
        kit.attr(section, 'aria-label', T.p('a11y.log'));
        const scroll = kit.el('div', 'sg-log-scroll');
        const cands = kit.el('div', 'sg-cands');
        kit.attr(cands, 'hidden', true);
        const sr = kit.el('div', 'sg-sr');
        kit.attr(sr, 'aria-live', 'polite');
        kit.attr(sr, 'aria-relevant', 'additions');
        section.appendChild(scroll);
        section.appendChild(cands);
        section.appendChild(sr);
        parent.appendChild(section);

        const rows = [];
        const active = [];
        let lastState = EMPTY_STATE;
        let disposed = false;

        // ---- text of an entry -------------------------------------------------------------------

        function lookText(key) {
            const hit = T.text(key);
            return typeof hit === 'string' ? hit : null;
        }

        function markText(e) {
            const pack = session.pack || null;
            if (e.t === 'item') {
                return T.p(e.a === 'take' ? 'mark.item_take' : 'mark.item_give', { name: T.name('item', e.b) });
            }
            if (e.t === 'learn') {
                const gloss = pack ? lookText(SG.pack.textKey(pack, 'set', e.a, e.b, 'gloss')) : null;
                return T.p('mark.learn', { word: gloss === null ? e.b : gloss });
            }
            if (e.t === 'slot') {
                return T.p(e.b === 'remove' ? 'mark.slot_remove' : 'mark.slot_put', {
                    slot: T.name('slot', e.a), name: T.name('slot', e.a + '.' + e.c)
                });
            }
            if (e.t === 'record') {
                const label = pack ? lookText(SG.pack.textKey(pack, 'record', e.a, 'label')) : null;
                return T.p('mark.record', { label: label === null ? e.a : label });
            }
            return '';
        }

        function classOf(e) {
            if (e.k === 'c') return 'echo';
            if (e.k === 'm') return 'mark';
            if (e.k === 'u') return /(^|\.)(refuse|parse)\./.test(e.key) ? 'refuse' : 'sys';
            if (e.k === 't' && typeof e.cls === 'string' && CLASSES.indexOf(e.cls) >= 0) return e.cls;
            return e.k === 't' && e.sp ? 'speech' : 'line';
        }

        // The form for the screen reader region: unknown words read as the generic unknown sign.
        function spoken(items) {
            return items.map(function (it) {
                if (!it.seg) return it.text;
                return it.seg.known ? it.seg.v : T.p('word.unknown');
            }).join('');
        }

        // items = [{ text } | { seg }], seg is a word segment of SG.text.segments
        function itemsOf(e, state) {
            const items = [];
            if (e.k === 't') {
                const segs = T.segments(e.key, state);
                if (segs.length) {
                    segs.forEach(function (s) {
                        if (s.t === 'word') items.push({ seg: s });
                        else if (s.v) items.push({ text: String(s.v) });
                    });
                } else {
                    const fallback = T.p(e.key);
                    if (fallback) items.push({ text: fallback });
                }
            } else {
                let text = '';
                if (e.k === 'c') text = e.s;
                else if (e.k === 'u') text = T.p(e.key, e.p);
                else if (e.k === 'm') text = markText(e);
                else if (e.k === 'ai') text = (Array.isArray(e.p) ? e.p : []).join(' ');
                if (text) items.push({ text: text });
            }
            return items;
        }

        // ---- nodes ------------------------------------------------------------------------------

        function lookOf() {
            return session.look || null;
        }

        function wordNode(seg) {
            if (seg.known) {
                const known = kit.el('span', 'sg-word sg-word--known', seg.v);
                kit.attr(known, 'data-sg-set', seg.set);
                kit.attr(known, 'data-sg-id', seg.id);
                return known;
            }
            const unknown = kit.el('span', 'sg-word sg-word--unknown');
            const glyph = kit.canvas(GLYPH_PX, GLYPH_PX);
            glyph.className = 'sg-glyph';
            if (SG.stagePaint) SG.stagePaint.glyph(glyph, seg.set, seg.id, lookOf());
            unknown.appendChild(glyph);
            kit.attr(unknown, 'role', 'img');
            kit.attr(unknown, 'aria-label', T.p('word.unknown'));
            kit.attr(unknown, 'data-sg-set', seg.set);
            kit.attr(unknown, 'data-sg-id', seg.id);
            return unknown;
        }

        function fillAll(body, items) {
            kit.clear(body);
            items.forEach(function (it) {
                body.appendChild(it.seg ? wordNode(it.seg) : kit.el('span', null, it.text));
            });
        }

        function signature(items) {
            return items.filter(function (it) { return it.seg; }).map(function (it) {
                return it.seg.set + ':' + it.seg.id + ':' + (it.seg.known ? '1' : '0');
            }).join('|');
        }

        function headingNode(e) {
            const h = kit.el('h3', 'sg-log-place');
            const look = lookOf();
            const kind = look && look.ornament ? look.ornament : 'rule';
            const left = kit.canvas(96, 14);
            left.className = 'sg-orn';
            const right = kit.canvas(96, 14);
            right.className = 'sg-orn';
            if (SG.stagePaint) {
                SG.stagePaint.ornament(left, kind, look);
                SG.stagePaint.ornament(right, kind, look);
            }
            h.appendChild(left);
            h.appendChild(kit.el('span', 'sg-text', T.name('place', e.place)));
            h.appendChild(right);
            return h;
        }

        // ---- scrolling and the screen reader region ---------------------------------------------

        function atEnd() {
            return scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight <= STICK_PX;
        }

        function scrollToEnd() {
            scroll.scrollTop = scroll.scrollHeight;
        }

        function announce(text) {
            if (!text) return;
            sr.appendChild(kit.el('p', null, text));
            while (sr.children.length > SR_MAX) sr.removeChild(sr.children[0]);
        }

        // ---- rows -------------------------------------------------------------------------------

        function dropRow(row) {
            if (row.stop) row.stop();
            if (row.node && row.node.parentNode) row.node.parentNode.removeChild(row.node);
        }

        function newRow(entry, state) {
            const e = SG.util.clone(entry);
            const row = { entry: e, node: null, body: null, items: null, sig: '', typing: false, stale: false, stop: null };
            if (e.k === 'h') {
                row.node = headingNode(e);
            } else if (!(e.k === 'm' && e.t === 'journal')) {
                const items = itemsOf(e, state);
                const p = kit.el('p', 'sg-line sg-line--' + classOf(e));
                if (e.k === 't' && e.sp) p.appendChild(kit.el('span', 'sg-speaker', T.name('person', e.sp)));
                row.body = kit.el('span', 'sg-text');
                p.appendChild(row.body);
                row.node = p;
                row.items = items;
                row.sig = signature(items);
            }
            return row;
        }

        function pushRow(row) {
            rows.push(row);
            if (row.node) scroll.appendChild(row.node);
            while (rows.length > LIVE_MAX) dropRow(rows.shift());
        }

        function makeHandle() {
            let finished = false;
            const waiting = [];
            const h = {
                finish: function () {},
                done: function () { return finished; },
                onDone: function (fn) {
                    if (typeof fn !== 'function') return;
                    if (finished) fn();
                    else waiting.push(fn);
                }
            };
            return {
                handle: h,
                complete: function () {
                    if (finished) return;
                    finished = true;
                    waiting.splice(0).forEach(function (fn) { fn(); });
                }
            };
        }

        function forgetActive(h) {
            const at = active.indexOf(h);
            if (at >= 0) active.splice(at, 1);
        }

        function refreshRow(row, state) {
            if (!row.node || !row.body || row.entry.k !== 't') return;
            if (row.typing) {
                row.stale = true;
                return;
            }
            const items = itemsOf(row.entry, state);
            const sig = signature(items);
            if (sig === row.sig) return;
            row.items = items;
            row.sig = sig;
            fillAll(row.body, items);
        }

        function typeRow(row, cps) {
            const made = makeHandle();
            const items = row.items || [];
            const units = items.map(function (it) { return it.seg ? null : Array.from(it.text); });
            let total = 0;
            units.forEach(function (u) { total += u ? u.length : 1; });
            let idx = 0;
            let off = 0;
            let shown = 0;
            let cur = null;
            let cancel = null;
            const startAt = kit.clock.now();
            const stick = atEnd();

            const reveal = function (target) {
                while (shown < target && idx < items.length) {
                    if (items[idx].seg) {
                        row.body.appendChild(wordNode(items[idx].seg));
                        idx += 1;
                        shown += 1;
                        continue;
                    }
                    if (!cur) {
                        cur = kit.el('span');
                        row.body.appendChild(cur);
                    }
                    const chars = units[idx];
                    const take = Math.min(chars.length - off, target - shown);
                    off += take;
                    shown += take;
                    cur.textContent = chars.slice(0, off).join('');
                    if (off >= chars.length) {
                        idx += 1;
                        off = 0;
                        cur = null;
                    }
                }
            };
            const end = function () {
                if (made.handle.done()) return;
                if (cancel) cancel();
                cancel = null;
                reveal(total);
                row.typing = false;
                row.stop = null;
                forgetActive(made.handle);
                announce(spoken(items));
                if (row.stale) {
                    row.stale = false;
                    refreshRow(row, lastState);
                }
                if (stick) scrollToEnd();
                made.complete();
            };
            const tick = function () {
                cancel = null;
                if (disposed) return;
                reveal(Math.floor((kit.clock.now() - startAt) * cps / 1000) + 1);
                if (stick) scrollToEnd();
                if (shown >= total) end();
                else cancel = kit.clock.after(TICK_MS, tick);
            };
            made.handle.finish = end;
            row.typing = true;
            row.stop = function () {
                if (cancel) cancel();
                cancel = null;
                row.typing = false;
                forgetActive(made.handle);
                made.complete();
            };
            if (!(cps > 0) || total === 0) {
                end();
            } else {
                active.push(made.handle);
                cancel = kit.clock.after(TICK_MS, tick);
            }
            return made.handle;
        }

        function defaultCps() {
            const speed = session.settings && session.settings.textSpeed;
            const table = SG.pacing && SG.pacing.CPS ? SG.pacing.CPS : null;
            return table && typeof table[speed] === 'number' ? table[speed] : 45;
        }

        function accept(entry) {
            return entry !== null && typeof entry === 'object' && typeof entry.k === 'string';
        }

        function finishedHandle() {
            const made = makeHandle();
            made.complete();
            return made.handle;
        }

        function clearCands() {
            kit.clear(cands);
            kit.attr(cands, 'hidden', true);
        }

        function open(entry, opts, typed) {
            if (disposed || !accept(entry)) return finishedHandle();
            if (opts && opts.state) lastState = opts.state;
            if (entry.k === 'c') clearCands();
            const stick = atEnd();
            const row = newRow(entry, lastState);
            pushRow(row);
            if (row.body && typed) return typeRow(row, opts && typeof opts.cps === 'number' ? opts.cps : defaultCps());
            if (row.body) {
                fillAll(row.body, row.items);
                if (entry.k !== 'c') announce(spoken(row.items));
            } else if (row.node) {
                announce(T.name('place', entry.place));
            }
            if (stick) scrollToEnd();
            return finishedHandle();
        }

        // ---- public -----------------------------------------------------------------------------

        const log = {
            el: section,
            type: function (entry, opts) {
                const typed = accept(entry) && (entry.k === 't' || entry.k === 'u' || entry.k === 'ai');
                return open(entry, opts, typed);
            },
            add: function (entry, state) {
                return open(entry, state ? { state: state } : null, false);
            },
            restore: function (entries, state) {
                log.clear();
                if (state) lastState = state;
                (Array.isArray(entries) ? entries : []).forEach(function (e) {
                    if (!accept(e) || e.k === 'pres') return;
                    pushRow(newRow(e, lastState));
                });
                rows.forEach(function (row) {
                    if (row.body) fillAll(row.body, row.items);
                });
                scrollToEnd();
            },
            refreshWords: function (state) {
                if (state) lastState = state;
                rows.forEach(function (row) { refreshRow(row, lastState); });
            },
            candidates: function (offers, onPick) {
                clearCands();
                const list = (Array.isArray(offers) ? offers : []).slice(0, CAND_MAX);
                if (!list.length) return;
                list.forEach(function (offer, i) {
                    const b = kit.el('button', 'sg-chip sg-chip--cand');
                    kit.attr(b, 'type', 'button');
                    kit.attr(b, 'data-sg-id', offer.id);
                    kit.attr(b, 'data-sg-num', i + 1);
                    b.appendChild(kit.el('span', 'sg-chip-num', i + 1));
                    b.appendChild(kit.el('span', 'sg-chip-name', offer.sentence || offer.label));
                    kit.on(b, 'click', function () {
                        clearCands();
                        if (typeof onPick === 'function') onPick(offer);
                    });
                    cands.appendChild(b);
                });
                kit.attr(cands, 'hidden', false);
            },
            skip: function () {
                const list = active.slice();
                list.forEach(function (h) { h.finish(); });
                return list.length > 0;
            },
            typing: function () { return active.length > 0; },
            clear: function () {
                rows.splice(0).forEach(dropRow);
                active.splice(0);
                clearCands();
                kit.clear(sr);
            },
            entries: function () {
                return rows.map(function (r) { return SG.util.clone(r.entry); });
            },
            scrollToEnd: scrollToEnd,
            scrollPage: function (dir) {
                const step = Math.max(1, Math.round((scroll.clientHeight || 200) * 0.9));
                scroll.scrollTop = Math.max(0, scroll.scrollTop + (dir < 0 ? -step : step));
            },
            dispose: function () {
                if (disposed) return;
                disposed = true;
                rows.forEach(function (r) { if (r.stop) r.stop(); });
                rows.length = 0;
                active.length = 0;
                if (section.parentNode) section.parentNode.removeChild(section);
            }
        };
        return log;
    }

    SG.uiLog = { create: create };
})(typeof window !== 'undefined' ? window : globalThis);
```

- [ ] **Step 4: Write `ui-input.js`: the command line**

File: `ui/js/desktop/apps/aura-saga/ui-input.js`

```js
/* AuraSaga ui-input: the command line: history, Tab completion, pending ghost and writing a sentence. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const MAX_CHARS = 200;
    const HISTORY_MAX = 50;
    const WRITE_MS = 160;
    const BUFFER_MS = 600;
    const PULSE_MS = 600;
    const KIND_RE = /^[a-z]{1,16}$/;

    function chars(text) {
        return Array.from(typeof text === 'string' ? text : '');
    }

    function create(parent, session, cb) {
        const kit = SG.kit;
        const T = session.T;
        const handlers = cb || {};
        const wrap = kit.el('div', 'sg-cmd');
        const prompt = kit.el('span', 'sg-cmd-prompt', String.fromCodePoint(0x203a));
        kit.attr(prompt, 'aria-hidden', 'true');
        const field = kit.el('input', 'sg-cmd-input');
        kit.attr(field, 'type', 'text');
        kit.attr(field, 'maxlength', MAX_CHARS);
        kit.attr(field, 'autocomplete', 'off');
        kit.attr(field, 'autocapitalize', 'off');
        kit.attr(field, 'spellcheck', 'false');
        kit.attr(field, 'aria-label', T.p('input.label'));
        const ghost = kit.el('span', 'sg-cmd-ghost');
        kit.attr(ghost, 'aria-hidden', 'true');
        wrap.appendChild(prompt);
        wrap.appendChild(field);
        wrap.appendChild(ghost);
        parent.appendChild(wrap);

        const history = [];
        let cursor = -1;
        let draft = '';
        let names = [];
        let cycle = null;
        let pendingText = null;
        let locked = false;
        let buffered = false;
        let cancelBuffer = null;
        let cancelWrite = null;
        let cancelPulse = null;
        let writing = null;
        let disposed = false;
        const offs = [];

        function reduced() {
            return kit.reduced(session.settings);
        }

        // Stops the animation; a handle that was still writing ends as cancelled and never calls its onDone functions.
        function stopWrite() {
            if (cancelWrite) cancelWrite();
            cancelWrite = null;
            const w = writing;
            writing = null;
            if (w) w.cancel();
        }

        function showGhost() {
            const typed = field.value;
            let rest = '';
            if (pendingText) {
                if (!typed) rest = pendingText;
                else if (pendingText.toLowerCase().indexOf(typed.toLowerCase()) === 0) rest = pendingText.slice(typed.length);
            }
            ghost.textContent = rest;
        }

        function setValue(text) {
            field.value = chars(text).slice(0, MAX_CHARS).join('');
            showGhost();
        }

        // ---- submit and history -----------------------------------------------------------------

        function remember(text) {
            if (history[history.length - 1] !== text) history.push(text);
            while (history.length > HISTORY_MAX) history.shift();
            cursor = -1;
        }

        function doSubmit() {
            const text = field.value.trim();
            if (!text) return;
            remember(text);
            stopWrite();
            setValue('');
            cycle = null;
            if (typeof handlers.submit === 'function') handlers.submit(text);
        }

        function enter() {
            if (writing) writing.finish();
            if (!field.value.trim()) return false;
            if (!locked) {
                doSubmit();
                return true;
            }
            // A lock holds the line for a short while; one Enter is remembered and sent when the lock ends.
            buffered = true;
            if (cancelBuffer) cancelBuffer();
            cancelBuffer = kit.clock.after(BUFFER_MS, function () {
                buffered = false;
                cancelBuffer = null;
            });
            return true;
        }

        function walk(dir) {
            if (!history.length) return;
            if (cursor < 0) {
                if (dir > 0) return;
                draft = field.value;
                cursor = history.length - 1;
            } else {
                cursor += dir > 0 ? 1 : -1;
                if (cursor < 0) cursor = 0;
                if (cursor >= history.length) {
                    cursor = -1;
                    setValue(draft);
                    return;
                }
            }
            setValue(history[cursor]);
        }

        // ---- Tab completion ---------------------------------------------------------------------

        function commonPrefix(list) {
            let out = chars(list[0]);
            list.forEach(function (s) {
                const c = chars(s);
                let n = 0;
                while (n < out.length && n < c.length && out[n].toLowerCase() === c[n].toLowerCase()) n += 1;
                out = out.slice(0, n);
            });
            return out.join('');
        }

        // The earliest word start of the input from which the rest is a prefix of some name wins (longest fragment).
        function complete() {
            const value = field.value;
            if (cycle && cycle.result === value) {
                cycle.at = (cycle.at + 1) % cycle.list.length;
                cycle.result = cycle.base + cycle.list[cycle.at];
                setValue(cycle.result);
                return true;
            }
            cycle = null;
            const lower = value.toLowerCase();
            for (let i = 0; i < value.length; i += 1) {
                if (i > 0 && value.charAt(i - 1) !== ' ') continue;
                const frag = lower.slice(i);
                if (!frag.trim()) continue;
                const hits = names.filter(function (n) { return n.toLowerCase().indexOf(frag) === 0; });
                if (!hits.length) continue;
                const base = value.slice(0, i);
                const common = commonPrefix(hits);
                if (hits.length === 1 || common.length > frag.length) {
                    setValue(base + (hits.length === 1 ? hits[0] : common));
                    if (hits.length > 1) cycle = { base: base, list: hits, at: -1, result: field.value };
                } else {
                    cycle = { base: base, list: hits, at: 0, result: base + hits[0] };
                    setValue(cycle.result);
                }
                return true;
            }
            return false;
        }

        // ---- events -----------------------------------------------------------------------------

        offs.push(kit.on(field, 'keydown', function (ev) {
            if (disposed) return;
            if (typeof handlers.key === 'function' && handlers.key(ev) === true) return;
            if (ev.isComposing) return;
            if (ev.key === 'Enter') {
                if (enter()) ev.preventDefault();
            } else if (ev.key === 'ArrowUp' || ev.key === 'ArrowDown') {
                if (!ev.defaultPrevented) {
                    walk(ev.key === 'ArrowUp' ? -1 : 1);
                    ev.preventDefault();
                }
            } else if (ev.key === 'Tab' && !ev.shiftKey && field.value.trim()) {
                if (complete()) ev.preventDefault();
            }
        }, session.signal));

        offs.push(kit.on(field, 'input', function () {
            stopWrite();
            cycle = cycle && cycle.result === field.value ? cycle : null;
            if (chars(field.value).length > MAX_CHARS) field.value = chars(field.value).slice(0, MAX_CHARS).join('');
            showGhost();
        }, session.signal));

        // ---- public -----------------------------------------------------------------------------

        const input = {
            el: wrap,
            field: field,
            value: function () { return field.value; },
            // The sentence appears letter by letter within WRITE_MS (at once with reduced motion). The handle tells
            // the caller when the whole sentence is in the line; typing into the line cancels the animation.
            write: function (sentence) {
                stopWrite();
                cycle = null;
                const text = chars(sentence).slice(0, MAX_CHARS);
                const waiting = [];
                let finished = false;
                let dead = false;
                const done = function () {
                    if (finished) return;
                    finished = true;
                    waiting.splice(0).forEach(function (fn) { fn(); });
                };
                const handle = {
                    done: function () { return finished; },
                    cancelled: function () { return dead; },
                    cancel: function () {
                        if (finished || dead) return;
                        dead = true;
                        waiting.length = 0;
                        if (writing === handle) stopWrite();
                    },
                    onDone: function (fn) {
                        if (typeof fn !== 'function' || dead) return;
                        if (finished) fn();
                        else waiting.push(fn);
                    },
                    finish: function () {
                        if (finished || dead) return;
                        if (writing === handle) {
                            if (cancelWrite) cancelWrite();
                            cancelWrite = null;
                            writing = null;
                        }
                        setValue(text.join(''));
                        done();
                    }
                };
                if (reduced() || text.length < 2) {
                    handle.finish();
                    return handle;
                }
                writing = handle;
                const start = kit.clock.now();
                setValue('');
                const step = function () {
                    const n = Math.min(text.length, Math.ceil(((kit.clock.now() - start) / WRITE_MS) * text.length));
                    setValue(text.slice(0, n).join(''));
                    if (n >= text.length) {
                        cancelWrite = null;
                        writing = null;
                        done();
                    } else {
                        cancelWrite = kit.clock.after(20, step);
                    }
                };
                cancelWrite = kit.clock.after(20, step);
                return handle;
            },
            // True while a sentence is still being written into the line: a flow ignores further clicks until it is in.
            writing: function () { return writing !== null; },
            clear: function () {
                stopWrite();
                cycle = null;
                cursor = -1;
                setValue('');
            },
            focus: function () { field.focus(); },
            hint: function (text) { kit.attr(field, 'placeholder', text || null); },
            pending: function (text) {
                pendingText = typeof text === 'string' && text ? text : null;
                showGhost();
            },
            complete: function (list) {
                names = (Array.isArray(list) ? list : []).filter(function (n) { return typeof n === 'string' && n; });
                cycle = null;
            },
            pulse: function (kind) {
                if (!KIND_RE.test(String(kind))) return;
                if (cancelPulse) cancelPulse();
                kit.attr(wrap, 'data-sg-pulse', kind);
                wrap.classList.add('sg-pulse');
                cancelPulse = kit.clock.after(PULSE_MS, function () {
                    cancelPulse = null;
                    kit.attr(wrap, 'data-sg-pulse', null);
                    wrap.classList.remove('sg-pulse');
                });
            },
            // The line is never disabled: a lock only holds Enter back (one press is remembered for BUFFER_MS).
            lock: function (on) {
                locked = !!on;
                kit.attr(wrap, 'data-sg-locked', locked ? '1' : null);
                if (!locked && buffered) {
                    buffered = false;
                    if (cancelBuffer) cancelBuffer();
                    cancelBuffer = null;
                    doSubmit();
                }
            },
            history: function () { return history.slice(); },
            dispose: function () {
                if (disposed) return;
                disposed = true;
                stopWrite();
                if (cancelBuffer) cancelBuffer();
                if (cancelPulse) cancelPulse();
                offs.forEach(function (off) { off(); });
                if (wrap.parentNode) wrap.parentNode.removeChild(wrap);
            }
        };
        return input;
    }

    SG.uiInput = { create: create };
})(typeof window !== 'undefined' ? window : globalThis);
```

- [ ] **Step 5: Write `ui-actions.js`: chips, compass, verbs, inventory**

File: `ui/js/desktop/apps/aura-saga/ui-actions.js`

```js
/* AuraSaga ui-actions: chips, compass, verb bar, inventory and talk topics. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const PULSE_MS = 600;
    const WHY_MS = 4000;
    const TOPIC_MAX = 9;
    const PULSE_PARTS = {
        target: ['chips'], unknown: ['chips'], chips: ['chips'], full: ['chips'],
        closed: ['compass'], exit: ['compass'], compass: ['compass'],
        cost: ['verbs'], verbs: ['verbs'],
        hint: ['chips', 'compass'], all: ['chips', 'compass', 'verbs']
    };

    function setClass(node, cls, on) {
        if (on) node.classList.add(cls);
        else node.classList.remove(cls);
    }

    function samePick(a, b) {
        return a.kind === b.kind && a.id === b.id;
    }

    // parent is an element, or { chips, rail } with one mount point for the chip row and one for the rail parts.
    function create(parent, session, cb) {
        const kit = SG.kit;
        const T = session.T;
        const handlers = cb || {};
        const chipsMount = parent && parent.chips ? parent.chips : parent;
        const railMount = parent && parent.rail ? parent.rail : parent;

        const chipsEl = kit.el('div', 'sg-chips');
        const whyEl = kit.el('span', 'sg-chips-why');
        kit.attr(whyEl, 'role', 'status');
        kit.attr(whyEl, 'hidden', true);
        const compass = kit.el('nav', 'sg-compass');
        kit.attr(compass, 'aria-label', T.p('a11y.compass'));
        const lookBtn = kit.el('button', 'sg-compass-look');
        kit.attr(lookBtn, 'type', 'button');
        kit.attr(lookBtn, 'hidden', true);
        const extra = kit.el('div', 'sg-exit-extra');
        const verbsEl = kit.el('div', 'sg-verbs');
        const storyEl = kit.el('div', 'sg-verbs-story');
        const inv = kit.el('div', 'sg-inv');
        kit.attr(inv, 'role', 'group');
        kit.attr(inv, 'aria-label', T.p('area.carried'));
        chipsMount.appendChild(chipsEl);
        chipsEl.appendChild(whyEl);
        railMount.appendChild(compass);
        railMount.appendChild(verbsEl);
        railMount.appendChild(storyEl);
        railMount.appendChild(inv);

        const parts = { chips: chipsEl, compass: compass, verbs: verbsEl, story: storyEl, inv: inv };
        const maps = { chips: new Map(), compass: new Map(), verbs: new Map(), story: new Map(), inv: new Map() };
        const offs = [];
        const timers = [];
        let set = null;
        let ctx = null;
        let mode = 'explore';
        let pending = null;
        let hinted = null;
        let focused = null;
        let whyCancel = null;
        let disposed = false;

        // ---- small helpers ----------------------------------------------------------------------

        function recOf(partName, node) {
            const b = node && typeof node.closest === 'function' ? node.closest('button') : null;
            if (!b || !parts[partName].contains(b)) return null;
            const rec = maps[partName].get(b);
            return rec ? { node: b, rec: rec } : null;
        }

        function button(partName, host, cls, text, rec) {
            const b = kit.el('button', cls, text);
            kit.attr(b, 'type', 'button');
            host.appendChild(b);
            maps[partName].set(b, rec);
            return b;
        }

        function off(b, on, why) {
            kit.attr(b, 'aria-disabled', on ? 'true' : null);
            kit.attr(b, 'data-sg-why', on && why ? why : null);
        }

        function resetPart(partName) {
            maps[partName] = new Map();
            kit.clear(parts[partName]);
            if (partName === 'chips') chipsEl.appendChild(whyEl);
        }

        function showWhy(text) {
            if (whyCancel) whyCancel();
            whyCancel = null;
            if (!text) {
                kit.attr(whyEl, 'hidden', true);
                whyEl.textContent = '';
                return;
            }
            whyEl.textContent = text;
            kit.attr(whyEl, 'hidden', false);
            whyCancel = kit.clock.after(WHY_MS, function () {
                whyCancel = null;
                kit.attr(whyEl, 'hidden', true);
                whyEl.textContent = '';
            });
        }

        function ctxOf() {
            return ctx || (set ? set.ctx : null) || undefined;
        }

        function pend(verb, picks) {
            return SG.offers.pend(set, verb, picks, ctxOf());
        }

        // ---- building ---------------------------------------------------------------------------

        function entityButton(partName, host, entity, cls) {
            const b = button(partName, host, cls, null, { kind: 'entity', entity: entity });
            kit.attr(b, 'data-sg-kind', entity.kind);
            kit.attr(b, 'data-sg-id', entity.id);
            b.appendChild(kit.el('span', 'sg-chip-name', entity.name));
            if (entity.primary && entity.primary.enabled === false) off(b, true, entity.primary.why);
            return b;
        }

        function group(name, label) {
            const g = kit.el('div', 'sg-chip-group');
            kit.attr(g, 'data-sg-group', name);
            kit.attr(g, 'role', 'group');
            kit.attr(g, 'aria-label', label);
            chipsEl.insertBefore(g, whyEl);
            return g;
        }

        function offerButton(partName, host, cls, offer, num) {
            const b = button(partName, host, cls, null, { kind: 'offer', offer: offer });
            if (num) {
                kit.attr(b, 'data-sg-num', num);
                b.appendChild(kit.el('span', 'sg-chip-num', num));
            }
            kit.attr(b, 'data-sg-id', offer.id);
            b.appendChild(kit.el('span', 'sg-chip-name', offer.label));
            const note = offer.enabled === false ? offer.whyText : offer.costText;
            if (note) b.appendChild(kit.el('span', 'sg-chip-cost', note));
            if (offer.enabled === false) off(b, true, offer.why);
            return b;
        }

        function buildChips() {
            resetPart('chips');
            if (mode === 'talk') {
                const g = group('topics', T.p('area.actions'));
                (set.topics || []).slice(0, TOPIC_MAX).forEach(function (o, i) {
                    const b = offerButton('chips', g, 'sg-chip', o, i + 1);
                    kit.attr(b, 'data-sg-kind', 'topic');
                });
                if (set.leave) {
                    const b = offerButton('chips', g, 'sg-chip sg-chip--leave', set.leave, 0);
                    kit.attr(b, 'data-sg-kind', 'leave');
                }
                return;
            }
            if (mode !== 'explore') return;
            if (set.things.length) {
                const g = group('things', T.p('area.here'));
                set.things.forEach(function (e) { entityButton('chips', g, e, 'sg-chip'); });
            }
            if (set.people.length) {
                const g = group('people', T.p('area.people'));
                set.people.forEach(function (e) { entityButton('chips', g, e, 'sg-chip'); });
            }
        }

        function buildInv() {
            resetPart('inv');
            set.items.forEach(function (e) { entityButton('inv', inv, e, 'sg-chip sg-chip--item'); });
        }

        function buildCompass() {
            resetPart('compass');
            kit.clear(extra);
            const lookOffer = set.look;
            maps.compass.set(lookBtn, { kind: 'offer', offer: lookOffer });
            lookBtn.textContent = T.p('verb.look_around');
            kit.attr(lookBtn, 'hidden', !lookOffer);
            set.exits.forEach(function (o) {
                const host = o.custom ? extra : compass;
                const b = button('compass', host, o.custom ? 'sg-exit sg-exit--custom' : 'sg-exit', null, { kind: 'offer', offer: o });
                kit.attr(b, 'data-sg-dir', o.dir);
                if (!o.custom) b.appendChild(kit.el('span', 'sg-exit-dir', T.p('dir_short.' + o.dir)));
                b.appendChild(kit.el('span', 'sg-exit-to', o.custom ? o.label : o.toName));
                const note = o.enabled === false ? o.whyText : o.costText;
                b.appendChild(kit.el('span', 'sg-exit-cost', note));
                if (o.enabled === false) off(b, true, o.why);
            });
            compass.appendChild(lookBtn);
            compass.appendChild(extra);
            maps.compass.set(lookBtn, { kind: 'offer', offer: lookOffer });
        }

        function buildVerbs() {
            resetPart('verbs');
            resetPart('story');
            set.verbs.forEach(function (v) {
                const b = button('verbs', verbsEl, 'sg-verb', v.label, { kind: 'verb', verb: v });
                kit.attr(b, 'data-sg-verb', v.verb);
            });
            set.storyVerbs.forEach(function (o) {
                const b = button('story', storyEl, 'sg-verb sg-verb--story', o.label, { kind: 'offer', offer: o });
                kit.attr(b, 'data-sg-verb', o.verb);
                const note = o.enabled === false ? o.whyText : o.costText;
                b.appendChild(kit.el('span', 'sg-verb-cost', note));
                if (o.enabled === false) off(b, true, o.why);
            });
        }

        // ---- states -----------------------------------------------------------------------------

        function verbDim(rec) {
            if (mode !== 'explore' || !rec.verb.any) return true;
            return !!hinted && !hinted.verbs.some(function (o) { return o.verb === rec.verb.verb; });
        }

        function paint() {
            const rest = mode !== 'explore';
            maps.verbs.forEach(function (rec, b) {
                const on = !!pending && pending.verb === rec.verb.verb;
                setClass(b, 'sg-verb--pending', on);
                setClass(b, 'sg-verb--dim', verbDim(rec));
                kit.attr(b, 'aria-pressed', on ? 'true' : 'false');
                kit.attr(b, 'aria-disabled', rest ? 'true' : null);
            });
            ['story', 'compass', 'inv'].forEach(function (partName) {
                maps[partName].forEach(function (rec, b) {
                    const closed = rec.offer ? rec.offer.enabled === false : (rec.entity && rec.entity.primary && rec.entity.primary.enabled === false);
                    kit.attr(b, 'aria-disabled', rest || closed ? 'true' : null);
                });
            });
            kit.attr(lookBtn, 'aria-disabled', rest || (set && set.look && set.look.enabled === false) ? 'true' : null);
            const picks = pending ? pending.picks : [];
            [maps.chips, maps.inv].forEach(function (map) {
                map.forEach(function (rec, b) {
                    if (rec.kind !== 'entity') return;
                    const e = rec.entity;
                    const picked = picks.some(function (p) { return samePick(p, e); });
                    const lit = !!pending && (picked || pending.next.some(function (n) { return samePick(n, e); }));
                    setClass(b, 'sg-chip--lit', lit);
                    setClass(b, 'sg-chip--dim', !!pending && !lit);
                    kit.attr(b, 'aria-pressed', pending ? (picked ? 'true' : 'false') : null);
                });
            });
        }

        function announcePending(res) {
            if (typeof handlers.pend === 'function') handlers.pend(pending ? pending.verb : null, res || null);
        }

        function cancel() {
            if (!pending) return false;
            pending = null;
            paint();
            announcePending(null);
            return true;
        }

        function pickEntity(entity) {
            if (typeof handlers.pick === 'function') handlers.pick(entity);
            showWhy('');
            if (!pending) {
                const o = SG.offers.primary(entity);
                if (!o) return;
                if (o.enabled === false) {
                    showWhy(o.whyText);
                    return;
                }
                run(o);
                return;
            }
            const was = pending.picks;
            const next = was.some(function (p) { return samePick(p, entity); })
                ? was.filter(function (p) { return !samePick(p, entity); })
                : was.concat([{ kind: entity.kind, id: entity.id }]);
            const res = pend(pending.verb, next);
            if (res.done) {
                pending = null;
                paint();
                announcePending(null);
                run(res.done);
                return;
            }
            pending.picks = res.picks;
            pending.next = res.next;
            if (res.blocked) {
                showWhy(res.blocked.whyText);
                if (typeof handlers.blocked === 'function') handlers.blocked(res.blocked);
            }
            paint();
            announcePending(res);
        }

        function toggleVerb(v) {
            showWhy('');
            if (pending && pending.verb === v.verb) {
                cancel();
                return;
            }
            const res = pend(v.verb, []);
            pending = { verb: v.verb, picks: [], next: res.next };
            paint();
            announcePending(res);
        }

        function run(offer) {
            if (typeof handlers.run === 'function') handlers.run(offer);
        }

        function runOffer(o) {
            if (o.enabled === false) {
                showWhy(o.whyText);
                return;
            }
            showWhy('');
            if (pending) {
                pending = null;
                paint();
                announcePending(null);
            }
            run(o);
        }

        function onClick(partName) {
            return function (ev) {
                if (disposed || mode === 'ended' || mode === 'beat') return;
                const hit = recOf(partName, ev.target);
                if (!hit) return;
                const rec = hit.rec;
                if (rec.kind === 'entity') {
                    if (mode === 'explore') pickEntity(rec.entity);
                } else if (rec.kind === 'verb') {
                    if (mode === 'explore') toggleVerb(rec.verb);
                } else if (rec.offer && (mode === 'explore' || partName === 'chips')) {
                    runOffer(rec.offer);
                }
            };
        }

        function onHint(partName) {
            return function (ev) {
                const hit = recOf(partName, ev.target);
                if (hit && hit.rec.kind === 'entity') api.hint(hit.rec.entity);
            };
        }

        // ---- focus ------------------------------------------------------------------------------

        function keyOf(b) {
            return ['data-sg-kind', 'data-sg-id', 'data-sg-verb', 'data-sg-dir'].map(function (n) { return b.getAttribute(n) || ''; }).join('|');
        }

        function restoreFocus(was) {
            if (!was) return;
            const host = parts[was.part];
            const all = host.querySelectorAll('button');
            let hit = null;
            for (let i = 0; i < all.length && !hit; i += 1) if (keyOf(all[i]) === was.key) hit = all[i];
            if (!hit && was.part === 'compass') hit = lookBtn;
            if (!hit) hit = all[0] || null;
            if (hit) hit.focus();
            else api.focusFirst();
        }

        // ---- public -----------------------------------------------------------------------------

        const api = {
            el: chipsEl,
            parts: parts,
            render: function (offerSet, pendState) {
                if (disposed || !offerSet) return;
                const was = focused;
                set = offerSet;
                mode = offerSet.mode;
                if (pendState && pendState.ctx) ctx = pendState.ctx;
                if (pendState && pendState.verb) pending = { verb: pendState.verb, picks: pendState.picks || [], next: [] };
                hinted = null;
                buildChips();
                if (mode === 'explore') {
                    buildCompass();
                    buildVerbs();
                    buildInv();
                    if (pending) {
                        const res = pend(pending.verb, pending.picks);
                        pending.picks = res.picks;
                        pending.next = res.next;
                    }
                } else {
                    pending = null;
                }
                paint();
                restoreFocus(was);
            },
            pulse: function (kind, ids) {
                const names = PULSE_PARTS[kind] || PULSE_PARTS.all;
                const want = Array.isArray(ids) && ids.length ? ids : null;
                names.forEach(function (partName) {
                    maps[partName].forEach(function (rec, b) {
                        if (want && want.indexOf(b.getAttribute('data-sg-id') || b.getAttribute('data-sg-dir')) < 0) return;
                        b.classList.add('sg-pulse');
                        timers.push(kit.clock.after(PULSE_MS, function () { b.classList.remove('sg-pulse'); }));
                    });
                });
                if (kind === 'target' || kind === 'unknown') maps.inv.forEach(function (rec, b) {
                    b.classList.add('sg-pulse');
                    timers.push(kit.clock.after(PULSE_MS, function () { b.classList.remove('sg-pulse'); }));
                });
            },
            // Verbs and targets light each other: an entity dims the verbs that do not apply to it.
            hint: function (entity) {
                hinted = entity || null;
                paint();
            },
            focusFirst: function () {
                const order = ['chips', 'compass', 'verbs', 'story', 'inv'];
                for (let i = 0; i < order.length; i += 1) {
                    const b = parts[order[i]].querySelector('button');
                    if (b) {
                        b.focus();
                        return true;
                    }
                }
                return false;
            },
            cancel: cancel,
            pending: function () { return pending ? pending.verb : null; },
            names: function () {
                if (!set) return [];
                return [].concat(set.things, set.people, set.items).map(function (e) { return e.name; })
                    .concat((set.topics || []).map(function (o) { return o.label; }));
            },
            dispose: function () {
                if (disposed) return;
                disposed = true;
                offs.forEach(function (o) { o(); });
                timers.forEach(function (t) { t(); });
                if (whyCancel) whyCancel();
                [chipsEl, compass, verbsEl, storyEl, inv].forEach(function (n) { if (n.parentNode) n.parentNode.removeChild(n); });
            }
        };

        Object.keys(parts).forEach(function (partName) {
            const host = parts[partName];
            offs.push(kit.on(host, 'click', onClick(partName), session.signal));
            offs.push(kit.on(host, 'focusin', function (ev) {
                const b = ev.target && typeof ev.target.closest === 'function' ? ev.target.closest('button') : null;
                focused = b && host.contains(b) ? { part: partName, key: b === lookBtn ? '|||' : keyOf(b) } : null;
                onHint(partName)(ev);
            }, session.signal));
            offs.push(kit.on(host, 'focusout', function () { focused = null; }, session.signal));
            offs.push(kit.on(host, 'pointerover', onHint(partName), session.signal));
            offs.push(kit.on(host, 'pointerout', function () { if (hinted) api.hint(null); }, session.signal));
        });
        return api;
    }

    SG.uiActions = { create: create };
})(typeof window !== 'undefined' ? window : globalThis);
```

- [ ] **Step 6: Write `ui-hud.js`: meters, place, marks**

File: `ui/js/desktop/apps/aura-saga/ui-hud.js`

```js
/* AuraSaga ui-hud: meter strip, place and phase label and save marks. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const FLASH_MS = 400;
    const PIP_MAX = 20;
    const MARKS = { save: 'hud.save_failed', nosave: 'hud.storage_off' };

    function own(o, k) {
        return o !== null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k);
    }

    // The optional third argument carries `menu()`, called by the menu button.
    function create(parent, session, cb) {
        const kit = SG.kit;
        const T = session.T;
        const header = kit.el('header', 'sg-hud');
        const placeEl = kit.el('span', 'sg-hud-place');
        const phaseEl = kit.el('span', 'sg-hud-phase');
        kit.attr(phaseEl, 'hidden', true);
        const metersEl = kit.el('div', 'sg-meters');
        const marksEl = kit.el('span', 'sg-hud-marks');
        const menuBtn = kit.el('button', 'sg-hud-menu', T.p('hud.menu'));
        kit.attr(menuBtn, 'type', 'button');
        header.appendChild(placeEl);
        header.appendChild(phaseEl);
        header.appendChild(metersEl);
        marksEl.appendChild(kit.el('span', 'sg-mark sg-mark--save'));
        marksEl.appendChild(kit.el('span', 'sg-mark sg-mark--nosave'));
        header.appendChild(marksEl);
        header.appendChild(menuBtn);
        parent.appendChild(header);

        const marks = { save: marksEl.children[0], nosave: marksEl.children[1] };
        Object.keys(marks).forEach(function (k) {
            kit.attr(marks[k], 'role', 'img');
            kit.attr(marks[k], 'aria-label', T.p(MARKS[k]));
            kit.attr(marks[k], 'hidden', true);
        });

        let meters = Object.create(null);
        let defs = null;
        let lang = null;
        let pack = null;
        const timers = [];
        let disposed = false;
        const offs = [kit.on(menuBtn, 'click', function () {
            if (cb && typeof cb.menu === 'function') cb.menu();
        }, session.signal)];

        function flash(node) {
            node.classList.add('sg-flash');
            timers.push(kit.clock.after(FLASH_MS, function () { node.classList.remove('sg-flash'); }));
        }

        function span(def) {
            return Math.max(0, Math.min(PIP_MAX, def.max - def.min));
        }

        function label(id, value, def) {
            return T.p('hud.meter', { meter: SG.words.name(lang, pack, 'meter', id), value: value, max: def.max });
        }

        function paintMeter(m, value) {
            const def = m.def;
            m.value = value;
            kit.attr(m.node, 'aria-label', label(m.id, value, def));
            kit.attr(m.node, 'data-sg-value', value);
            if (m.valueEl) m.valueEl.textContent = String(value);
            m.pips.forEach(function (p, i) { setPip(p, i < value - def.min); });
            if (m.fill) {
                const range = def.max - def.min;
                const pct = range > 0 ? Math.max(0, Math.min(100, ((value - def.min) / range) * 100)) : 0;
                m.fill.style.width = pct + '%';
            }
        }

        function setPip(p, on) {
            if (on) p.classList.add('sg-pip--on');
            else p.classList.remove('sg-pip--on');
        }

        function build(id, def) {
            const hud = def.hud === 'pips' || def.hud === 'gauge' ? def.hud : 'counter';
            const node = kit.el('div', 'sg-meter sg-meter--' + hud);
            kit.attr(node, 'data-sg-meter', id);
            kit.attr(node, 'role', 'img');
            const m = { id: id, def: def, node: node, valueEl: null, pips: [], fill: null, value: null };
            node.appendChild(kit.el('span', 'sg-meter-name', SG.words.name(lang, pack, 'meter', id)));
            if (hud === 'pips') {
                for (let i = 0; i < span(def); i += 1) {
                    const p = kit.el('span', 'sg-pip');
                    m.pips.push(p);
                    node.appendChild(p);
                }
            } else if (hud === 'gauge') {
                const g = kit.el('span', 'sg-gauge');
                m.fill = kit.el('span', 'sg-gauge-fill');
                g.appendChild(m.fill);
                node.appendChild(g);
            } else {
                m.valueEl = kit.el('span', 'sg-meter-value');
                node.appendChild(m.valueEl);
            }
            return m;
        }

        function valueOf(state, id, def) {
            const v = state && state.meters && own(state.meters, id) ? state.meters[id] : def.start;
            return typeof v === 'number' && isFinite(v) ? v : def.start;
        }

        const hud = {
            el: header,
            // Hidden meters (hud: 'hidden') get no node at all.
            render: function (packArg, state, langArg) {
                if (disposed) return;
                pack = packArg;
                lang = langArg;
                const all = pack && pack.story && pack.story.meters ? pack.story.meters : {};
                const ids = Object.keys(all).filter(function (id) { return all[id].hud !== 'hidden'; });
                const same = defs === all && ids.length === Object.keys(meters).length;
                if (!same) {
                    kit.clear(metersEl);
                    meters = Object.create(null);
                    defs = all;
                    ids.forEach(function (id) {
                        meters[id] = build(id, all[id]);
                        metersEl.appendChild(meters[id].node);
                    });
                }
                ids.forEach(function (id) { paintMeter(meters[id], valueOf(state, id, all[id])); });
            },
            // from/to are the values before and after; `pay` marks a payment (the flash is the same).
            meter: function (id, from, to, pay) {
                if (disposed || !own(meters, id)) return;
                const m = meters[id];
                paintMeter(m, typeof to === 'number' ? to : m.value);
                kit.attr(m.node, 'data-sg-change', typeof from === 'number' && typeof to === 'number' ? (to < from ? 'down' : 'up') : null);
                kit.attr(m.node, 'data-sg-pay', pay ? '1' : null);
                flash(m.node);
            },
            place: function (name, phaseName) {
                placeEl.textContent = typeof name === 'string' ? name : '';
                phaseEl.textContent = typeof phaseName === 'string' ? phaseName : '';
                kit.attr(phaseEl, 'hidden', !phaseName);
            },
            mark: function (kind, on) {
                if (own(marks, kind)) kit.attr(marks[kind], 'hidden', !on);
            },
            dispose: function () {
                if (disposed) return;
                disposed = true;
                offs.forEach(function (o) { o(); });
                timers.forEach(function (t) { t(); });
                if (header.parentNode) header.parentNode.removeChild(header);
            }
        };
        return hud;
    }

    SG.uiHud = { create: create };
})(typeof window !== 'undefined' ? window : globalThis);
```

- [ ] **Step 7: Write `ui-panels.js`: slots, words, journal, records**

File: `ui/js/desktop/apps/aura-saga/ui-panels.js`

```js
/* AuraSaga ui-panels: tabs for slots, word sets, journal and records. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const FLASH_MS = 600;
    const GLYPH_PX = 24;

    function own(o, k) {
        return o !== null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k);
    }

    function create(parent, session, cb) {
        const kit = SG.kit;
        const T = session.T;
        const handlers = cb || {};
        const wrap = kit.el('div', 'sg-panels');
        const tabsEl = kit.el('div', 'sg-tabs');
        kit.attr(tabsEl, 'role', 'tablist');
        wrap.appendChild(tabsEl);
        parent.appendChild(wrap);

        let list = [];          // [{ id, label }]
        let current = null;     // tab id or null (all closed)
        let drawer = false;     // narrow layout: the player has opened the drawer (the wide layout always shows the panel)
        let started = false;
        const tabNodes = Object.create(null);
        const panelNodes = Object.create(null);
        const timers = [];
        const offs = [];
        let lastSlots = [];
        let focused = null;
        let journalScan = { tables: null, has: false };
        let disposed = false;

        function lookup(lang, key) {
            return SG.text.lookup(lang.tables, key);
        }

        function plainOf(lang, pack, state, key) {
            const source = lookup(lang, key);
            if (source === null) return '';
            return SG.text.plain(SG.text.segments(source, { pack: pack, state: state, tables: lang.tables }));
        }

        function hasJournal(lang, pack, state) {
            if (Array.isArray(state.journal) && state.journal.length) return true;
            if (journalScan.tables !== lang.tables) {
                const prefix = 'saga.' + pack.id + '.journal.';
                const found = (lang.tables || []).some(function (t) {
                    return Object.keys(t).some(function (k) { return k.indexOf(prefix) === 0; });
                });
                journalScan = { tables: lang.tables, has: found };
            }
            return journalScan.has;
        }

        function tabList(pack, state, lang) {
            const story = pack.story;
            const out = [];
            Object.keys(story.slots || {}).forEach(function (id) {
                out.push({ id: 'slots:' + id, label: SG.words.name(lang, pack, 'slot', id) });
            });
            Object.keys(story.sets || {}).forEach(function (id) {
                const key = SG.pack.textKey(pack, 'set', id, 'name');
                out.push({ id: 'words:' + id, label: SG.words.has(lang, pack, key) ? SG.words.name(lang, pack, 'set', id) : T.p('panel.words') });
            });
            if (hasJournal(lang, pack, state)) out.push({ id: 'journal', label: T.p('panel.journal') });
            if (Object.keys(story.records || {}).length) out.push({ id: 'records', label: T.p('panel.records') });
            return out;
        }

        function resolve(tab) {
            if (typeof tab !== 'string') return null;
            const ids = list.map(function (t) { return t.id; });
            if (ids.indexOf(tab) >= 0) return tab;
            for (let i = 0; i < ids.length; i += 1) if (ids[i].indexOf(tab + ':') === 0) return ids[i];
            return null;
        }

        function narrow() {
            return !!session.root && session.root.getAttribute('data-sg-layout') === 'narrow';
        }

        function mark() {
            kit.attr(wrap, 'data-sg-drawer', drawer ? 'open' : null);
            list.forEach(function (t) {
                const on = t.id === current && (drawer || !narrow());
                kit.attr(tabNodes[t.id], 'aria-selected', on ? 'true' : 'false');
                kit.attr(tabNodes[t.id], 'tabindex', on || (current === null && t.id === list[0].id) ? '0' : '-1');
                kit.attr(panelNodes[t.id], 'hidden', t.id !== current);
            });
        }

        function buildTabs() {
            Object.keys(tabNodes).forEach(function (id) { delete tabNodes[id]; });
            kit.clear(tabsEl);
            list.forEach(function (t) {
                const b = kit.el('button', 'sg-tab', t.label);
                kit.attr(b, 'type', 'button');
                kit.attr(b, 'role', 'tab');
                kit.attr(b, 'data-sg-tab', t.id);
                tabNodes[t.id] = b;
                tabsEl.appendChild(b);
            });
        }

        // ---- panel bodies -----------------------------------------------------------------------

        function slotsBody(panel, pack, state, lang, id) {
            const def = pack.story.slots[id];
            const have = state.slots && Array.isArray(state.slots[id]) ? state.slots[id] : [];
            const group = lastSlots.filter(function (s) { return s.slot === id; })[0] || { items: [] };
            const byId = Object.create(null);
            group.items.forEach(function (it) { byId[it.id] = it; });
            kit.attr(panel, 'role', 'group');
            kit.attr(panel, 'aria-label', T.p('panel.slot_count', { used: have.length, cap: def.cap }));
            for (let i = 0; i < def.cap; i += 1) {
                const item = have[i];
                if (item === undefined) {
                    panel.appendChild(kit.el('div', 'sg-slot-cell', T.p('panel.slot_free')));
                    continue;
                }
                const entry = own(byId, item) ? byId[item] : null;
                const name = SG.words.name(lang, pack, 'slot', id + '.' + item);
                if (entry && entry.offer) {
                    const b = kit.el('button', 'sg-slot-cell sg-slot-cell--full', name);
                    kit.attr(b, 'type', 'button');
                    kit.attr(b, 'data-sg-id', item);
                    kit.on(b, 'click', function () { act(entry.offer); });
                    panel.appendChild(b);
                } else {
                    panel.appendChild(kit.el('div', 'sg-slot-cell sg-slot-cell--full', name));
                }
            }
            group.items.forEach(function (it) {
                if (it.inSlot || !it.offer) return;
                const b = kit.el('button', 'sg-slot-cell sg-slot-cell--put', it.name);
                kit.attr(b, 'type', 'button');
                kit.attr(b, 'data-sg-id', it.id);
                if (it.offer.enabled === false) {
                    b.appendChild(kit.el('span', 'sg-gloss', it.offer.whyText));
                    kit.attr(b, 'aria-disabled', 'true');
                }
                kit.on(b, 'click', function () { act(it.offer); });
                panel.appendChild(b);
            });
        }

        function wordsBody(panel, pack, state, lang, id) {
            const members = pack.story.sets[id];
            const learned = state.sets && Array.isArray(state.sets[id]) ? state.sets[id] : [];
            let known = 0;
            members.forEach(function (m) {
                const row = kit.el('div', 'sg-word-row');
                const g = kit.canvas(GLYPH_PX, GLYPH_PX);
                g.className = 'sg-glyph';
                if (SG.stagePaint) SG.stagePaint.glyph(g, id, m, session.look || null);
                row.appendChild(g);
                const isKnown = learned.indexOf(m) >= 0;
                if (isKnown) known += 1;
                const gloss = isKnown ? lookup(lang, SG.pack.textKey(pack, 'set', id, m, 'gloss')) : null;
                row.appendChild(kit.el('span', 'sg-gloss', isKnown ? (gloss === null ? m : gloss) : T.p('word.unknown')));
                kit.attr(row, 'data-sg-id', m);
                panel.appendChild(row);
            });
            kit.attr(panel, 'role', 'group');
            kit.attr(panel, 'aria-label', T.p('panel.words_count', { known: known, total: members.length }));
        }

        function journalBody(panel, pack, state, lang) {
            const keys = Array.isArray(state.journal) ? state.journal : [];
            if (!keys.length) {
                panel.appendChild(kit.el('p', 'sg-jline', T.p('panel.journal_empty')));
                return;
            }
            keys.forEach(function (key) {
                panel.appendChild(kit.el('p', 'sg-jline', plainOf(lang, pack, state, key) || key));
            });
        }

        function recordsBody(panel, pack, state, lang) {
            const dl = kit.el('dl', 'sg-rec');
            Object.keys(pack.story.records).forEach(function (entry) {
                const label = lookup(lang, SG.pack.textKey(pack, 'record', entry, 'label'));
                dl.appendChild(kit.el('dt', null, label === null ? entry : label));
                const variant = state.records && own(state.records, entry) ? state.records[entry] : null;
                const text = typeof variant === 'string' ? lookup(lang, SG.pack.textKey(pack, 'record', entry, variant)) : null;
                dl.appendChild(kit.el('dd', null, text === null ? T.p('panel.record_unwritten') : text));
            });
            panel.appendChild(dl);
        }

        function act(offer) {
            if (offer.enabled === false) return;
            if (typeof handlers.run === 'function') handlers.run(offer);
        }

        function keyOf(b) {
            const host = b.closest('.sg-panel');
            return (host ? host.getAttribute('data-sg-tab') : '') + '|' + (b.getAttribute('data-sg-id') || '');
        }

        // ---- public -----------------------------------------------------------------------------

        const panels = {
            el: wrap,
            render: function (pack, state, offerSet, lang) {
                if (disposed || !pack || !state || !lang) return;
                const was = focused;
                if (offerSet && Array.isArray(offerSet.slots) && offerSet.slots.length) lastSlots = offerSet.slots;
                const next = tabList(pack, state, lang);
                const changed = next.map(function (t) { return t.id + '=' + t.label; }).join('|') !==
                    list.map(function (t) { return t.id + '=' + t.label; }).join('|');
                list = next;
                if (changed) {
                    buildTabs();
                    Object.keys(panelNodes).forEach(function (id) {
                        if (panelNodes[id].parentNode) panelNodes[id].parentNode.removeChild(panelNodes[id]);
                        delete panelNodes[id];
                    });
                }
                list.forEach(function (t) {
                    let panel = panelNodes[t.id];
                    if (!panel) {
                        panel = kit.el('div', 'sg-panel');
                        kit.attr(panel, 'data-sg-tab', t.id);
                        kit.attr(panel, 'role', 'tabpanel');
                        panelNodes[t.id] = panel;
                        wrap.appendChild(panel);
                    }
                    kit.clear(panel);
                    const at = t.id.indexOf(':');
                    const kind = at < 0 ? t.id : t.id.slice(0, at);
                    const id = at < 0 ? '' : t.id.slice(at + 1);
                    if (kind === 'slots') slotsBody(panel, pack, state, lang, id);
                    else if (kind === 'words') wordsBody(panel, pack, state, lang, id);
                    else if (kind === 'journal') journalBody(panel, pack, state, lang);
                    else recordsBody(panel, pack, state, lang);
                });
                if (!list.length) {
                    current = null;
                } else if (!started || (current !== null && !list.some(function (t) { return t.id === current; }))) {
                    current = list[0].id;
                    started = true;
                }
                if (list.length) mark();
                if (was) {
                    const all = wrap.querySelectorAll('button');
                    for (let i = 0; i < all.length; i += 1) {
                        if (keyOf(all[i]) === was) {
                            all[i].focus();
                            break;
                        }
                    }
                }
            },
            show: function (tab) {
                const id = resolve(tab);
                if (id === null) return;
                current = id;
                drawer = true;
                mark();
            },
            toggle: function (tab) {
                const id = resolve(tab);
                if (id === null) return;
                // A closed drawer only holds the default tab; pressing any tab opens it.
                current = current === id && (drawer || !narrow()) ? null : id;
                drawer = current !== null;
                mark();
            },
            // Narrow layout: closes an open drawer and says whether there was one, so Esc can stop there.
            closeDrawer: function () {
                if (!drawer || !narrow()) return false;
                drawer = false;
                const inside = current !== null && panelNodes[current] && panelNodes[current].contains(wrap.ownerDocument.activeElement);
                mark();
                if (inside && tabNodes[current]) tabNodes[current].focus();
                return true;
            },
            flash: function (tab) {
                const id = resolve(tab);
                if (id === null) return;
                const node = tabNodes[id];
                node.classList.add('sg-flash');
                timers.push(kit.clock.after(FLASH_MS, function () { node.classList.remove('sg-flash'); }));
            },
            tabs: function () { return list.map(function (t) { return t.id; }); },
            current: function () { return current; },
            dispose: function () {
                if (disposed) return;
                disposed = true;
                offs.forEach(function (o) { o(); });
                timers.forEach(function (t) { t(); });
                if (wrap.parentNode) wrap.parentNode.removeChild(wrap);
            }
        };

        offs.push(kit.on(tabsEl, 'click', function (ev) {
            const b = ev.target && typeof ev.target.closest === 'function' ? ev.target.closest('button') : null;
            if (b && tabsEl.contains(b)) panels.toggle(b.getAttribute('data-sg-tab'));
        }, session.signal));
        offs.push(kit.on(tabsEl, 'keydown', function (ev) {
            if (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight') return;
            const b = ev.target && typeof ev.target.closest === 'function' ? ev.target.closest('button') : null;
            const ids = list.map(function (t) { return t.id; });
            const at = b ? ids.indexOf(b.getAttribute('data-sg-tab')) : -1;
            if (at < 0) return;
            const to = ids[(at + (ev.key === 'ArrowRight' ? 1 : ids.length - 1)) % ids.length];
            panels.show(to);
            tabNodes[to].focus();
            ev.preventDefault();
        }, session.signal));
        offs.push(kit.on(wrap, 'focusin', function (ev) {
            const b = ev.target && typeof ev.target.closest === 'function' ? ev.target.closest('button') : null;
            focused = b && b.closest('.sg-panel') ? keyOf(b) : null;
        }, session.signal));
        offs.push(kit.on(wrap, 'focusout', function () { focused = null; }, session.signal));
        return panels;
    }

    SG.uiPanels = { create: create };
})(typeof window !== 'undefined' ? window : globalThis);
```

- [ ] **Step 8: Write `ui-page.js`: the sheet for choices and endings**

File: `ui/js/desktop/apps/aura-saga/ui-page.js`

```js
/* AuraSaga ui-page: in-world pages over the stage: beat choices, interlude options, continue and ending. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const STAGGER_MS = 40;
    const KINDS = ['beat', 'window', 'ending'];

    // Callbacks: pick(index) with a 0-based index; optional type(ev) for a printable key the page does not use, so the
    // flow can move focus to the command line while that same key event is still being handled.
    function create(stageWrap, session, cb) {
        const kit = SG.kit;
        const T = session.T;
        const handlers = cb || {};
        const el = kit.el('div', 'sg-page');
        kit.attr(el, 'hidden', true);
        kit.attr(el, 'role', 'dialog');
        kit.attr(el, 'aria-modal', 'false');
        stageWrap.appendChild(el);

        let open = false;
        let kind = 'beat';
        let lines = [];
        let at = 0;
        let prev = null;
        let inside = false;
        let timers = [];
        let disposed = false;
        const offs = [];
        const focusRoot = session.root || stageWrap;

        function inPage(node) {
            return !!node && (node === el || el.contains(node));
        }

        function stopTimers() {
            timers.forEach(function (t) { t(); });
            timers = [];
        }

        function reset(nextKind) {
            stopTimers();
            kit.clear(el);
            lines = [];
            at = 0;
            kind = KINDS.indexOf(nextKind) >= 0 ? nextKind : 'beat';
            kit.attr(el, 'data-sg-page', kind);
            kit.attr(el, 'hidden', false);
            open = true;
        }

        function revealAll() {
            stopTimers();
            lines.forEach(function (l) { kit.attr(l.li, 'hidden', false); });
        }

        function textOf(label) {
            if (typeof label === 'string') return label;
            if (label && typeof label.key === 'string') return T.p(label.key);
            if (label && typeof label.text === 'string') return label.text;
            return '';
        }

        function lineNode(list, i, label, note, enabled) {
            const li = kit.el('li');
            const b = kit.el('button', 'sg-page-line');
            kit.attr(b, 'type', 'button');
            kit.attr(b, 'data-sg-index', i);
            b.appendChild(kit.el('span', 'sg-page-num', i + 1));
            b.appendChild(kit.el('span', 'sg-page-text', label));
            b.appendChild(kit.el('span', 'sg-page-cost', note));
            if (!enabled) kit.attr(b, 'aria-disabled', 'true');
            li.appendChild(b);
            list.appendChild(li);
            lines.push({ li: li, btn: b, enabled: enabled });
        }

        function focusLine(i) {
            if (!lines.length) return;
            at = Math.max(0, Math.min(lines.length - 1, i));
            kit.attr(lines[at].li, 'hidden', false);
            lines[at].btn.focus();
        }

        function firePick(i) {
            const line = lines[i];
            if (!open || !line || !line.enabled) return false;
            if (typeof handlers.pick === 'function') handlers.pick(i);
            return true;
        }

        function stagger() {
            if (kit.reduced(session.settings)) return;
            lines.forEach(function (l, i) {
                if (i === 0) return;
                kit.attr(l.li, 'hidden', true);
                timers.push(kit.clock.after(STAGGER_MS * i, function () { kit.attr(l.li, 'hidden', false); }));
            });
        }

        // ---- public -----------------------------------------------------------------------------

        const page = {
            el: el,
            // items: { id, label: string | { key }, costText?, whyText?, enabled? }
            choices: function (items, opts) {
                if (disposed) return;
                reset(opts && opts.kind === 'window' ? 'window' : 'beat');
                const list = kit.el('ol', 'sg-page-lines');
                el.appendChild(list);
                (Array.isArray(items) ? items : []).forEach(function (it, i) {
                    const enabled = it.enabled !== false;
                    const note = enabled ? (it.costText || '') : (it.whyText ? T.p('page.disabled', { why: it.whyText }) : '');
                    lineNode(list, i, textOf(it.label), note, enabled);
                });
                stagger();
                let first = 0;
                while (first < lines.length - 1 && !lines[first].enabled) first += 1;
                focusLine(first);
            },
            cont: function () {
                if (disposed) return;
                reset('window');
                const b = kit.el('button', 'sg-page-cont', T.p('page.continue'));
                kit.attr(b, 'type', 'button');
                kit.attr(b, 'data-sg-index', 0);
                el.appendChild(b);
                lines.push({ li: b, btn: b, enabled: true });
                b.focus();
            },
            // endView: { title, lines: [string], found, total, isNew }. Lines 1 and 2 are "begin again" and "back to the shelf".
            ending: function (view) {
                if (disposed) return;
                const v = view || {};
                reset('ending');
                el.appendChild(kit.el('h2', 'sg-page-title', v.title || ''));
                (Array.isArray(v.lines) ? v.lines : []).forEach(function (t) {
                    el.appendChild(kit.el('p', 'sg-page-text', t));
                });
                if (v.isNew) el.appendChild(kit.el('p', 'sg-page-text', T.p('ending.new')));
                const list = kit.el('ol', 'sg-page-lines');
                el.appendChild(list);
                lineNode(list, 0, T.p('ending.again'), '', true);
                lineNode(list, 1, T.p('ending.shelf'), '', true);
                const tally = kit.el('div', 'sg-page-tally');
                const total = Math.max(0, Math.min(32, Number(v.total) || 0));
                const found = Math.max(0, Math.min(total, Number(v.found) || 0));
                kit.attr(tally, 'role', 'img');
                kit.attr(tally, 'aria-label', T.p('ending.found', { found: found, total: total }));
                for (let i = 0; i < total; i += 1) {
                    tally.appendChild(kit.el('span', i < found ? 'sg-tally-dot sg-tally-dot--found' : 'sg-tally-dot'));
                }
                el.appendChild(tally);
                focusLine(1);
            },
            hide: function () {
                if (!open) return;
                open = false;
                const wasInside = inside;
                stopTimers();
                kit.clear(el);
                lines = [];
                kit.attr(el, 'hidden', true);
                if (wasInside && prev && prev.isConnected !== false) prev.focus();
            },
            move: function (d) {
                if (!open || !lines.length) return;
                revealAll();
                focusLine(at + (d < 0 ? -1 : 1));
            },
            pickFocused: function () { return firePick(at); },
            pickNumber: function (n) { return firePick(n - 1); },
            isOpen: function () { return open; },
            dispose: function () {
                if (disposed) return;
                disposed = true;
                stopTimers();
                offs.forEach(function (o) { o(); });
                if (el.parentNode) el.parentNode.removeChild(el);
            }
        };

        offs.push(kit.on(focusRoot, 'focusin', function (ev) {
            inside = inPage(ev.target);
            if (!inside) prev = ev.target;
            else if (ev.relatedTarget && !inPage(ev.relatedTarget)) prev = ev.relatedTarget;
        }, session.signal));
        offs.push(kit.on(focusRoot, 'focusout', function (ev) {
            if (inPage(ev.target)) inside = false;
        }, session.signal));
        offs.push(kit.on(el, 'focusin', function (ev) {
            const b = ev.target && typeof ev.target.closest === 'function' ? ev.target.closest('button') : null;
            const i = b ? Number(b.getAttribute('data-sg-index')) : NaN;
            if (Number.isInteger(i) && i >= 0 && i < lines.length) at = i;
        }, session.signal));
        offs.push(kit.on(el, 'click', function (ev) {
            const b = ev.target && typeof ev.target.closest === 'function' ? ev.target.closest('button') : null;
            if (!b || !el.contains(b)) return;
            const i = Number(b.getAttribute('data-sg-index'));
            if (Number.isInteger(i)) firePick(i);
        }, session.signal));
        offs.push(kit.on(el, 'keydown', function (ev) {
            if (!open || ev.ctrlKey || ev.metaKey || ev.altKey) return;
            const k = ev.key;
            let handled = true;
            if (/^[1-9]$/.test(k)) {
                if (!firePick(Number(k) - 1)) handled = lines.length >= Number(k);
            } else if (k === 'ArrowUp' || k === 'ArrowLeft') page.move(-1);
            else if (k === 'ArrowDown' || k === 'ArrowRight') page.move(1);
            else if (k === 'Home') {
                revealAll();
                focusLine(0);
            } else if (k === 'End') {
                revealAll();
                focusLine(lines.length - 1);
            } else {
                handled = false;
                if (typeof k === 'string' && k.length === 1 && typeof handlers.type === 'function') handlers.type(ev);
            }
            if (handled) {
                ev.preventDefault();
                if (typeof ev.stopPropagation === 'function') ev.stopPropagation();
            }
        }, session.signal));
        return page;
    }

    SG.uiPage = { create: create };
})(typeof window !== 'undefined' ? window : globalThis);
```

- [ ] **Step 9: Run the suite and see it pass**

Run: `node scripts/test-aura-saga-ui.mjs`

Expected: exit code 0 and 10 lines that start with `PASS`.

- [ ] **Step 10: Run the whole AuraSaga chain and the Go guards**

Run: `npm run test:aura-saga`

Expected: exit code 0 and 285 lines that start with `PASS`.

Run: `go test ./ui -run "(?i)(AuraSaga)" -count=1`

Expected: exit code 0. The output ends with a line that starts with `ok` and names `aurago/ui`.

- [ ] **Step 11: Commit**

Run the graph check of section 0 first. `git diff --cached --name-only` must list only files of this task.

```bash
git add ui/js/desktop/apps/aura-saga/ui-log.js ui/js/desktop/apps/aura-saga/ui-input.js ui/js/desktop/apps/aura-saga/ui-actions.js ui/js/desktop/apps/aura-saga/ui-hud.js ui/js/desktop/apps/aura-saga/ui-panels.js ui/js/desktop/apps/aura-saga/ui-page.js scripts/test-aura-saga-ui.mjs
git diff --cached --name-only
git commit -m "feat(aura-saga): play widgets" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>" -- ui/js/desktop/apps/aura-saga/ui-log.js ui/js/desktop/apps/aura-saga/ui-input.js ui/js/desktop/apps/aura-saga/ui-actions.js ui/js/desktop/apps/aura-saga/ui-hud.js ui/js/desktop/apps/aura-saga/ui-panels.js ui/js/desktop/apps/aura-saga/ui-page.js scripts/test-aura-saga-ui.mjs
```
