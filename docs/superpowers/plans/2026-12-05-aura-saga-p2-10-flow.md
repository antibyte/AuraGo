### Task 10: Flow and screens: `ui-shelf`, `ui-menu`, `flow-queue`, `flow-play`, `flow`, `app`

This task connects everything into a playable app. `ui-shelf` shows the stories with begin and resume. `ui-menu` is the overlay for save, load, settings and help; a destructive action arms on the first press and acts on the second. `flow-queue` plays the steps of `pacing.plan` with the typewriter, pauses and fades, and can be skipped, paused and resumed. `flow-play` runs a turn: text or a clicked offer goes through `sentence.resolve` and the engine, the events update the sticky presentation and become steps, an AI window plays its hand-written fallback, an ending is recorded, and the game is autosaved. `flow` owns the screens (boot, shelf, loading, play, the two error screens), routes keys by the table of contract section 3, and declares `SG.ports`. `app` is the desktop entry with one session per window.

The suite drives the whole app through the fake browser with real clicks and typed text, from the shelf to an ending of the test story. Contract: sections 2, 3, 5, 8, 9 and 18, and the section "Part F" of the build notes.

**Files:**
- Modify: `ui/js/desktop/apps/aura-saga/ui-shelf.js` (replaces the stub)
- Modify: `ui/js/desktop/apps/aura-saga/ui-menu.js` (replaces the stub)
- Modify: `ui/js/desktop/apps/aura-saga/flow-queue.js` (replaces the stub)
- Modify: `ui/js/desktop/apps/aura-saga/flow-play.js` (replaces the stub)
- Modify: `ui/js/desktop/apps/aura-saga/flow.js` (replaces the stub)
- Modify: `ui/js/desktop/apps/aura-saga/app.js` (replaces the stub)
- Test: `scripts/test-aura-saga-flow.mjs`
- Modify: `ui/i18n_lint_test.go` (one entry in `skipDirs` of `TestFrontend_StaticI18nKeysExistInEnglishBundle`)

- [ ] **Step 1: Write the failing suite**

The suite replaces the stub of Task 1. Its checks are the complete test list of this task.

File: `scripts/test-aura-saga-flow.mjs`

```js
// AuraSaga flow suite: the whole app (shelf, loading, play, menu, saves, endings) driven through the fake browser.
import assert from 'node:assert/strict';
import { check, summary, readJson, readPackFiles, probeLang } from './aura-saga-test-kit.mjs';
import { loadApp } from './aura-saga-dom-kit.mjs';

const NEED = ['app', 'flow', 'flow-play', 'flow-queue', 'ui-shelf', 'ui-menu', 'stage', 'audio'];
const DIR = 'ui/3d/aura-saga/v1/probe';
const PREFIX = 'aurago.desktop.aura-saga.';
const plain = (v) => JSON.parse(JSON.stringify(v));
const EN = readJson('ui/lang/aura-saga/en.json');
const DE = readJson('ui/lang/aura-saga/de.json');
const TABLE = readJson('ui/lang/aura-saga/probe/de.json');
const SHELF = readJson('ui/3d/aura-saga/v1/shelf.json');
const FILES = readPackFiles(DIR);

function setup(opts) {
    const env = loadApp(NEED, Object.assign({ language: 'en' }, opts));
    env.json('/3d/aura-saga/v1/shelf.json', SHELF);
    Object.keys(FILES).forEach((name) => { if (name !== 'ai') env.json('/3d/aura-saga/v1/probe/' + name + '.json', FILES[name]); });
    env.json('/lang/aura-saga/en.json', EN);
    env.json('/lang/aura-saga/de.json', DE);
    env.json('/lang/aura-saga/probe/de.json', TABLE);
    const host = env.mount();
    env.shell.setWindowBeforeClose = () => {};
    return { env, host, app: env.sandbox.AuraSagaApp, SG: env.SG };
}

async function open(ctx) {
    ctx.app.render(ctx.host, 'w1', ctx.env.shell);
    await ctx.env.settle();
    return ctx;
}

const snap = (ctx) => ctx.app.debug.snapshot('w1');
const rootOf = (ctx) => ctx.env.find(ctx.host, 'sg-app');

// Runs the fake clock in slices until the queue has nothing left to show (a page or the command line may wait).
async function idle(ctx, limitMs = 60000) {
    for (let t = 0; t < limitMs; t += 100) {
        ctx.env.advance(100);
        await ctx.env.settle(2);
        const s = snap(ctx);
        if (s && !s.queueBusy && s.screen === 'play') {
            ctx.env.advance(100);
            await ctx.env.settle(2);
            return;
        }
    }
    throw new Error('the queue never went idle: ' + JSON.stringify(snap(ctx)));
}

async function begin(ctx) {
    await open(ctx);
    ctx.env.click(ctx.env.find(ctx.host, 'sg-btn--primary'));
    await ctx.env.settle();
    await idle(ctx);
}

const logText = (ctx) => ctx.env.text(ctx.env.find(ctx.host, 'sg-log'));
const field = (ctx) => ctx.env.find(ctx.host, 'sg-cmd-input');

async function say(ctx, text) {
    ctx.env.typeText(field(ctx), text);
    ctx.env.pressKey(field(ctx), 'Enter');
    await idle(ctx);
}

function pack(ctx) {
    const files = plain(FILES);
    files.ai = { persons: { faehrmann: {} } };
    return ctx.SG.pack.build(files);
}

function plainText(ctx, key) {
    const p = pack(ctx);
    const lang = probeLang(ctx.SG);
    const state = ctx.SG.engine.start(p, 'x').state;
    return ctx.SG.text.plain(ctx.SG.text.segments(ctx.SG.text.lookup(lang.tables, key), { pack: p, state, tables: lang.tables }));
}

const chipOf = (ctx, id) => ctx.env.allByData(ctx.host, 'id', id).find((n) => n.classList.contains('sg-chip')) || null;
const pageOf = (ctx) => ctx.env.find(ctx.host, 'sg-page');
const menuOf = (ctx) => ctx.env.find(ctx.host, 'sg-menu');
const ctxText = (c, node, cls) => c.env.text(c.env.find(node, cls));
const slotKey = (slot) => PREFIX + 'save.probe.' + slot + '.v1';

// Esc, then Save (second item of the main page), then the slot: the way a player saves a page.
function saveToPage(ctx, slot) {
    ctx.env.pressKey(field(ctx), 'Escape');
    assert.ok(menuOf(ctx), 'Esc opens the menu');
    ctx.env.click(ctx.env.findAll(menuOf(ctx), 'sg-menu-item')[1]);
    ctx.env.click(ctx.env.byData(menuOf(ctx), 'slot', slot));
    return ctx.env.text(ctx.env.find(menuOf(ctx), 'sg-menu-msg'));
}

await check('boot shows probe in dev interim', async () => {
    const ctx = setup();
    await open(ctx);
    const root = rootOf(ctx);
    assert.equal(root.getAttribute('data-sg-screen'), 'shelf');
    const cover = ctx.env.byData(root, 'story', 'probe');
    assert.ok(cover, 'the probe cover is on the shelf');
    assert.equal(ctx.env.text(ctx.env.find(cover, 'sg-cover-title')), 'Die letzte Fähre');
    assert.equal(ctx.env.text(ctx.env.find(cover, 'sg-cover-ribbon')), EN['saga.ui.shelf.test']);
    assert.ok(ctx.env.text(ctx.env.find(cover, 'sg-cover-tag')).includes('Lampe'));
    assert.equal(ctx.env.text(ctx.env.find(cover, 'sg-btn--primary')), EN['saga.ui.shelf.begin']);
    assert.equal(ctx.env.text(ctx.env.find(root, 'sg-shelf-note')), EN['saga.ui.shelf.coming']);
    assert.equal(snap(ctx).screen, 'shelf');
    assert.ok(ctx.env.fetches.every((f) => !f.path.endsWith('/ai.json')), 'ai.json is never requested');
    ctx.app.dispose('w1');
});

await check('begin plays prolog then explore with offers', async () => {
    const ctx = setup();
    await open(ctx);
    ctx.env.click(ctx.env.find(ctx.host, 'sg-btn--primary'));
    await ctx.env.settle();
    // the play screen takes the focus itself, and Enter finishes the first text without a click before
    const active = ctx.env.document.activeElement;
    assert.ok(active === field(ctx) || rootOf(ctx).contains(active), 'focus is inside the app once the play screen shows');
    ctx.env.advance(300);
    const early = logText(ctx).length;
    ctx.env.pressKey(null, 'Enter');
    assert.ok(logText(ctx).length > early + 20, 'Enter finishes the typing');
    await idle(ctx);
    const root = rootOf(ctx);
    assert.equal(ctx.env.document.activeElement, field(ctx), 'the command line has the focus when the prolog is over');
    // the play screen runs in the story language, the shelf and menu in the desktop language
    assert.equal(ctx.env.text(ctx.env.find(root, 'sg-hud-menu')), DE['saga.ui.hud.menu']);
    assert.notEqual(DE['saga.ui.hud.menu'], EN['saga.ui.hud.menu']);
    assert.equal(root.getAttribute('data-sg-screen'), 'play');
    assert.equal(root.getAttribute('data-sg-story'), 'probe');
    assert.equal(root.getAttribute('data-sg-type'), 'serif');
    assert.equal(root.getAttribute('data-sg-ornament'), 'wave');
    assert.equal(root.style.getPropertyValue('--sg-ink'), '#1d2730');
    assert.equal(root.getAttribute('data-sg-mode'), 'explore');
    const text = logText(ctx);
    const first = plainText(ctx, 'saga.probe.beat.prolog.1').slice(0, 24);
    const third = plainText(ctx, 'saga.probe.beat.prolog.3').slice(0, 20);
    assert.ok(text.includes(first), 'the first prolog line is in the log');
    assert.ok(text.indexOf(third) > text.indexOf(first), 'the lines come in order');
    assert.ok(ctx.env.text(ctx.env.find(ctx.env.find(ctx.host, 'sg-log'), 'sg-log-place')).includes('Der Steg'));
    assert.ok(chipOf(ctx, 'fluss'), 'the things of the place are chips');
    assert.ok(ctx.env.byData(root, 'dir', 'n'), 'the compass has an exit north');
    assert.ok(ctx.env.byData(root, 'meter', 'watches'), 'the HUD shows the watches');
    const s = snap(ctx);
    assert.deepEqual(Object.keys(s).sort(), ['frames', 'meterIds', 'mode', 'placeId', 'queueBusy', 'saveStatus', 'screen', 'storyId', 'turns'].sort());
    assert.equal(s.mode, 'explore');
    assert.equal(s.placeId, 'steg');
    assert.deepEqual(plain(s.meterIds), ['watches', 'tide', 'helfer']);
    ctx.app.dispose('w1');
});

await check('typed walkthrough to ueberfahrt', async () => {
    const ctx = setup();
    await begin(ctx);
    await say(ctx, 'gehe zu Fährhaus');
    assert.equal(snap(ctx).placeId, 'haus');
    await say(ctx, 'benutze Fährbuch');
    assert.equal(snap(ctx).mode, 'beat');
    assert.equal(pageOf(ctx).getAttribute('data-sg-page'), 'beat');
    await say(ctx, 'Es weicher schreiben');
    assert.equal(snap(ctx).mode, 'explore');
    await say(ctx, 'nimm Sturmlampe');
    await say(ctx, 'stecke Sturmlampe in Tasche');
    await say(ctx, 'gehe zu Steg');
    assert.equal(snap(ctx).mode, 'window');
    await say(ctx, '1');
    assert.equal(snap(ctx).mode, 'explore');
    await say(ctx, 'sprich mit Fährmann');
    assert.equal(snap(ctx).mode, 'talk');
    const topic = chipOf(ctx, 'topic:fahrt');
    assert.ok(topic, 'the topic about the crossing is offered');
    await say(ctx, ctx.env.text(ctx.env.find(topic, 'sg-chip-name')));
    const s = snap(ctx);
    assert.equal(s.mode, 'ending');
    assert.equal(s.placeId, 'drueben');
    assert.equal(pageOf(ctx).getAttribute('data-sg-page'), 'ending');
    assert.ok(ctx.env.text(pageOf(ctx)).includes(plainText(ctx, 'saga.probe.ending.ueberfahrt.title')));
    ctx.app.dispose('w1');
});

await check('begegnung plays a fallback and applies mut', async () => {
    const ctx = setup();
    await begin(ctx);
    await say(ctx, 'gehe zu Fährhaus');
    await say(ctx, 'gehe zu Steg');
    assert.equal(snap(ctx).mode, 'window');
    assert.equal(pageOf(ctx).getAttribute('data-sg-page'), 'window');
    assert.equal(ctx.env.findAll(ctx.env.find(ctx.host, 'sg-log'), 'sg-line--window').length, 2, 'the two fallback lines are in the log');
    assert.equal(ctx.env.findAll(pageOf(ctx), 'sg-page-line').length, 2, 'two options');
    const helfer = () => ctx.env.findAll(ctx.env.byData(rootOf(ctx), 'meter', 'helfer'), 'sg-pip--on').length;
    assert.equal(helfer(), 0);
    ctx.env.pressKey(ctx.env.find(pageOf(ctx), 'sg-page-line'), '1');
    await idle(ctx);
    assert.equal(snap(ctx).mode, 'explore');
    assert.equal(pageOf(ctx).hasAttribute('hidden'), true);
    assert.equal(helfer(), 1, 'mut adds one helper');
    ctx.app.dispose('w1');
    // a chip clicked while the turn before still types: the flush may open the window, and the click is dropped
    const busy = setup();
    await begin(busy);
    await say(busy, 'gehe zu Fährhaus');
    const chipOf = (id) => busy.env.allByData(busy.host, 'id', id).find((n) => n.classList.contains('sg-chip'));
    const echoes = () => busy.env.findAll(busy.env.find(busy.host, 'sg-log'), 'sg-line--echo').length;
    const echoes0 = echoes();
    busy.env.typeText(field(busy), 'gehe zu Steg');
    busy.env.pressKey(field(busy), 'Enter');
    busy.env.advance(60);
    assert.equal(snap(busy).queueBusy, true);
    busy.env.click(chipOf('buch'));
    await busy.env.settle();
    busy.env.advance(3000);
    await busy.env.settle(4);
    assert.equal(snap(busy).mode, 'window');
    assert.equal(pageOf(busy).hasAttribute('hidden'), false, 'the window page stays open');
    assert.equal(busy.env.findAll(pageOf(busy), 'sg-page-line').length, 2);
    assert.equal(field(busy).value, '', 'the stale sentence is gone');
    assert.equal(echoes(), echoes0 + 1, 'only the typed command was echoed');
    busy.app.dispose('w1');
    // two chip clicks within the writing time of the first: the first one wins
    const twice = setup();
    await begin(twice);
    await say(twice, 'gehe zu Fährhaus');
    const log2 = twice.env.find(twice.host, 'sg-log');
    const echoes2 = () => twice.env.findAll(log2, 'sg-line--echo').map((n) => n.textContent);
    const before2 = echoes2().length;
    const turns2 = snap(twice).turns;
    const chip2 = (id) => twice.env.allByData(twice.host, 'id', id).find((n) => n.classList.contains('sg-chip'));
    twice.env.click(chip2('buch'));
    twice.env.advance(50);
    twice.env.click(chip2('lampe'));
    await idle(twice);
    assert.equal(snap(twice).turns, turns2 + 1, 'one turn');
    const added = echoes2().slice(before2);
    assert.equal(added.length, 1, 'one echo');
    assert.equal(added[0], 'untersuche Fährbuch', 'the first click ran');
    twice.app.dispose('w1');
});

await check('save page 1, reload, resume restores state, log and grade', async () => {
    const ctx = setup();
    await begin(ctx);
    await say(ctx, 'Warten');
    await say(ctx, 'Warten');
    await say(ctx, 'Warten');
    assert.equal(snap(ctx).mode, 'window', 'the dream window waits on its page');
    const msg = saveToPage(ctx, '1');
    assert.equal(msg, EN['saga.ui.save.done'].replace('{n}', '1'));
    const saved = JSON.parse(ctx.env.storage.get(slotKey('1')));
    const pres = saved.log[saved.log.length - 1];
    assert.equal(pres.k, 'pres');
    assert.equal(pres.grade, 'nacht');
    assert.deepEqual(plain(pres.win), { id: 'traum', instance: 1 });
    const turns = snap(ctx).turns;
    const lineCount = () => ctx.env.findAll(ctx.env.find(ctx.host, 'sg-log'), 'sg-line').length;
    const before = lineCount();
    ctx.app.dispose('w1');
    // reload: the same storage, a new window
    ctx.host.replaceChildren();
    await open(ctx);
    const primary = ctx.env.find(ctx.host, 'sg-btn--primary');
    assert.equal(ctx.env.text(primary), EN['saga.ui.shelf.resume']);
    ctx.env.click(primary);
    await ctx.env.settle();
    await idle(ctx);
    const s = snap(ctx);
    assert.equal(s.placeId, 'steg');
    assert.equal(s.turns, turns);
    assert.equal(s.mode, 'window', 'the window that was open comes back');
    assert.ok(logText(ctx).includes('Warten'), 'the log is restored');
    assert.equal(lineCount(), before + 1, 'every line is back, plus the line that says where you left off');
    // the grade lives on: a new save carries it again
    saveToPage(ctx, '2');
    const again = JSON.parse(ctx.env.storage.get(slotKey('2')));
    assert.equal(again.log[again.log.length - 1].grade, 'nacht');
    assert.equal(again.state.turns, turns);
    ctx.app.dispose('w1');
    // a beat page open at the save: the echo of a picked line is its label, as on the way without a reload
    const beat = setup();
    await begin(beat);
    for (let i = 0; i < 3; i += 1) await say(beat, 'Warten');
    beat.env.click(beat.env.find(pageOf(beat), 'sg-page-cont'));
    await idle(beat);
    await say(beat, 'Pfeifen');
    assert.equal(snap(beat).mode, 'beat');
    const label = beat.env.text(beat.env.find(pageOf(beat), 'sg-page-text'));
    beat.env.advance(3000);
    await beat.env.settle(4);
    beat.app.dispose('w1');
    beat.host.replaceChildren();
    await open(beat);
    beat.env.click(beat.env.find(beat.host, 'sg-btn--primary'));
    await beat.env.settle();
    await idle(beat);
    assert.equal(snap(beat).mode, 'beat');
    const lines0 = beat.env.findAll(beat.env.find(beat.host, 'sg-log'), 'sg-line').length;
    beat.env.click(beat.env.findAll(pageOf(beat), 'sg-page-line')[0]);
    await idle(beat);
    const echo = beat.env.findAll(beat.env.find(beat.host, 'sg-log'), 'sg-line')[lines0];
    assert.equal(echo.textContent, label, 'the echo shows the label of the picked line');
    beat.app.dispose('w1');
});

await check('quota line, game continues', async () => {
    const ctx = setup({ storage: 'quota' });
    await begin(ctx);
    await say(ctx, 'gehe zu Fährhaus');
    assert.ok(logText(ctx).includes(DE['saga.ui.save.quota']), 'one line says that saving failed');
    assert.equal(snap(ctx).saveStatus, 'failed');
    const mark = ctx.env.find(ctx.env.find(ctx.host, 'sg-hud'), 'sg-mark--save');
    assert.equal(mark.hasAttribute('hidden'), false, 'the HUD mark shows');
    const turns = snap(ctx).turns;
    await say(ctx, 'sieh dich um');
    assert.equal(snap(ctx).turns, turns + 1, 'the game goes on');
    const lines = ctx.env.findAll(ctx.env.find(ctx.host, 'sg-log'), 'sg-line').filter((p) => p.textContent === DE['saga.ui.save.quota']);
    assert.equal(lines.length, 1, 'the line comes once');
    ctx.app.dispose('w1');
});

await check('damaged autosave: note, Begin only', async () => {
    const ctx = setup();
    ctx.env.storage.set(slotKey('auto'), '{ not a save');
    await open(ctx);
    const root = rootOf(ctx);
    assert.equal(ctx.env.text(ctx.env.byData(root, 'note', 'damaged')), EN['saga.ui.error.auto_damaged']);
    const buttons = ctx.env.findAll(ctx.env.find(root, 'sg-cover-actions'), 'sg-btn');
    assert.equal(buttons.length, 1, 'only one start button');
    assert.equal(ctx.env.text(buttons[0]), EN['saga.ui.shelf.begin']);
    assert.ok(ctx.env.storage.get(slotKey('auto') + '.bak'), 'the damaged text is kept as a backup');
    ctx.env.click(buttons[0]);
    await ctx.env.settle();
    await idle(ctx);
    assert.equal(snap(ctx).screen, 'play');
    ctx.app.dispose('w1');
    // a slot that decodes but cannot be read (state is not an object): the shelf calls it damaged, too
    const cut = setup();
    await begin(cut);
    await say(cut, 'Warten');
    cut.env.advance(3000);
    await cut.env.settle(4);
    const good = cut.env.storage.get(slotKey('auto'));
    const raw = JSON.stringify(Object.assign(JSON.parse(good), { state: 'broken' }));
    cut.env.storage.set(slotKey('auto'), raw);
    cut.app.dispose('w1');
    cut.host.replaceChildren();
    await open(cut);
    assert.equal(cut.env.text(cut.env.byData(rootOf(cut), 'note', 'damaged')), EN['saga.ui.error.auto_damaged']);
    assert.equal(cut.env.findAll(cut.env.find(rootOf(cut), 'sg-cover-actions'), 'sg-btn').length, 1, 'no Resume');
    assert.equal(cut.env.storage.get(slotKey('auto') + '.bak'), raw);
    cut.app.dispose('w1');
    // the slot goes bad after the shelf was drawn: Resume must not start a game over it
    const late = setup();
    late.env.storage.set(slotKey('auto'), good);
    await open(late);
    const resume = late.env.find(late.host, 'sg-btn--primary');
    assert.equal(late.env.text(resume), EN['saga.ui.shelf.resume']);
    late.env.storage.set(slotKey('auto'), raw);
    late.env.click(resume);
    await late.env.settle();
    late.env.advance(5000);
    await late.env.settle(4);
    assert.equal(snap(late).screen, 'shelf', 'back on the shelf, no game');
    assert.equal(late.env.storage.get(slotKey('auto')), raw, 'the slot is untouched');
    assert.equal(late.env.storage.get(slotKey('auto') + '.bak'), raw, 'and its text is kept');
    assert.equal(late.env.text(late.env.byData(rootOf(late), 'note', 'damaged')), EN['saga.ui.error.auto_damaged']);
    late.app.dispose('w1');
    // a manual load of such a slot stays in the menu and says so
    const man = setup();
    await begin(man);
    saveToPage(man, '1');
    man.env.pressKey(field(man), 'Escape');
    man.env.click(man.env.findAll(menuOf(man), 'sg-menu-item')[2]);
    const page1 = man.env.storage.get(slotKey('1'));
    const bad1 = JSON.stringify(Object.assign(JSON.parse(page1), { state: [] }));
    man.env.storage.set(slotKey('1'), bad1);
    man.env.click(man.env.byData(menuOf(man), 'slot', '1'));
    await man.env.settle();
    man.env.advance(5000);
    await man.env.settle(4);
    assert.ok(menuOf(man), 'the menu stays open');
    assert.equal(snap(man).screen, 'play', 'and the game goes on');
    assert.equal(man.env.text(man.env.find(menuOf(man), 'sg-menu-msg')), EN['saga.ui.save.damaged']);
    assert.equal(man.env.storage.get(slotKey('1')), bad1, 'the slot is untouched');
    man.app.dispose('w1');
});

await check('Esc: talk leaves, explore opens menu and pauses the queue, menu closes and resumes', async () => {
    const ctx = setup();
    await begin(ctx);
    await say(ctx, 'sprich mit Fährmann');
    assert.equal(snap(ctx).mode, 'talk');
    ctx.env.pressKey(field(ctx), 'Escape');
    await idle(ctx);
    assert.equal(snap(ctx).mode, 'explore', 'Esc in a talk says goodbye');
    assert.equal(menuOf(ctx), null, 'no menu opened');
    // a long turn: go to the ferry house and open the menu while it plays
    ctx.env.typeText(field(ctx), 'gehe zu Fährhaus');
    ctx.env.pressKey(field(ctx), 'Enter');
    ctx.env.advance(60);
    ctx.env.pressKey(field(ctx), 'Escape');
    assert.ok(menuOf(ctx), 'Esc in explore opens the menu');
    assert.equal(ctx.env.text(ctx.env.findAll(menuOf(ctx), 'sg-menu-item')[1]), EN['saga.ui.menu.save'], 'the menu stays in the desktop language');
    const desc = plainText(ctx, 'saga.probe.place.haus.desc').slice(0, 20);
    const frozen = logText(ctx);
    ctx.env.advance(8000);
    await ctx.env.settle();
    assert.equal(logText(ctx), frozen, 'nothing is typed under the menu');
    assert.equal(logText(ctx).includes(desc), false);
    ctx.env.pressKey(ctx.env.find(ctx.host, 'sg-menu-item'), 'Escape');
    assert.equal(menuOf(ctx), null, 'Esc closes the menu on its main page');
    assert.equal(ctx.env.document.activeElement, field(ctx), 'the focus returns to the command line');
    await idle(ctx);
    assert.ok(logText(ctx).includes(desc), 'the description plays after the menu closed');
    // Enter on a focused button does what a click on it does: the minus button lowers the value
    ctx.env.pressKey(field(ctx), 'Escape');
    ctx.env.click(ctx.env.findAll(menuOf(ctx), 'sg-menu-item')[3]);
    const music = () => ctx.env.text(ctx.env.find(ctx.env.byData(menuOf(ctx), 'set', 'music'), 'sg-set-value'));
    const before = music();
    const dec = ctx.env.find(ctx.env.byData(menuOf(ctx), 'set', 'music'), 'sg-set-dec');
    dec.focus();
    ctx.env.pressKey(dec, 'Enter');
    assert.equal(Number.parseInt(music(), 10), Number.parseInt(before, 10) - 10, 'Enter on minus lowers: ' + before + ' -> ' + music());
    const inc = ctx.env.find(ctx.env.byData(menuOf(ctx), 'set', 'music'), 'sg-set-inc');
    inc.focus();
    ctx.env.pressKey(inc, 'Enter');
    assert.equal(music(), before, 'Enter on plus raises it again');
    ctx.app.dispose('w1');
});

await check('ending records progress, removes autosave', async () => {
    const ctx = setup();
    await begin(ctx);
    await say(ctx, 'Warten');
    assert.ok(ctx.env.storage.get(slotKey('auto')), 'the turn was autosaved');
    await say(ctx, 'Warten');
    await say(ctx, 'Warten');
    assert.equal(snap(ctx).mode, 'window');
    ctx.env.click(ctx.env.find(pageOf(ctx), 'sg-page-cont'));
    await idle(ctx);
    assert.equal(snap(ctx).mode, 'explore');
    await say(ctx, 'Pfeifen');
    assert.equal(snap(ctx).mode, 'beat');
    ctx.env.pressKey(ctx.env.find(pageOf(ctx), 'sg-page-line'), '1');
    await idle(ctx);
    assert.equal(snap(ctx).mode, 'ending');
    const progress = JSON.parse(ctx.env.storage.get(PREFIX + 'progress.v1'));
    assert.deepEqual(plain(progress.stories.probe.endings), ['bleiben']);
    assert.equal(progress.stories.probe.runs, 1);
    assert.equal(ctx.env.storage.get(slotKey('auto')), null, 'the autosave is gone');
    ctx.env.pressKey(field(ctx), 'Escape');
    await ctx.env.settle();
    assert.equal(snap(ctx).screen, 'shelf', 'Esc on the ending page goes back to the shelf');
    const meta = ctx.env.text(ctx.env.find(ctx.host, 'sg-cover-meta'));
    assert.ok(meta.includes(EN['saga.ui.shelf.endings'].replace('{found}', '1').replace('{total}', '3')), meta);
    assert.equal(ctx.env.findAll(ctx.host, 'sg-btn--primary').length, 1);
    assert.equal(ctx.env.text(ctx.env.find(ctx.host, 'sg-btn--primary')), EN['saga.ui.shelf.begin'], 'the shelf offers Begin again');
    ctx.app.dispose('w1');
    // closing the window during the ending turn keeps the state before it
    const toBeat = async () => {
        const c = setup();
        await begin(c);
        for (let i = 0; i < 3; i += 1) await say(c, 'Warten');
        c.env.click(c.env.find(pageOf(c), 'sg-page-cont'));
        await idle(c);
        await say(c, 'Pfeifen');
        assert.equal(snap(c).mode, 'beat');
        return c;
    };
    const mid = await toBeat();
    const beatTurns = snap(mid).turns;
    mid.env.pressKey(mid.env.find(pageOf(mid), 'sg-page-line'), '1');
    mid.env.advance(30);
    await mid.env.settle(2);
    mid.app.dispose('w1');
    const kept = JSON.parse(mid.env.storage.get(slotKey('auto')));
    assert.equal(kept.state.turns, beatTurns, 'the autosave holds the turn before the ending');
    assert.equal(kept.state.ending, null);
    // a page saved on the ending screen loads as the ending screen again
    const fin = await toBeat();
    fin.env.pressKey(fin.env.find(pageOf(fin), 'sg-page-line'), '1');
    await idle(fin);
    assert.equal(snap(fin).mode, 'ending');
    fin.env.click(fin.env.find(fin.host, 'sg-hud-menu'));
    await fin.env.settle();
    fin.env.click(fin.env.findAll(menuOf(fin), 'sg-menu-item')[1]);
    fin.env.click(fin.env.byData(menuOf(fin), 'slot', '1'));
    fin.env.click(fin.env.findAll(menuOf(fin), 'sg-menu-item').slice(-1)[0]);
    await fin.env.settle();
    fin.env.click(fin.env.find(fin.host, 'sg-btn--primary'));
    await fin.env.settle();
    await idle(fin);
    fin.env.click(fin.env.find(fin.host, 'sg-hud-menu'));
    await fin.env.settle();
    fin.env.click(fin.env.findAll(menuOf(fin), 'sg-menu-item')[2]);
    fin.env.click(fin.env.byData(menuOf(fin), 'slot', '1'));
    await fin.env.settle();
    await idle(fin);
    assert.equal(snap(fin).mode, 'ending', 'the loaded ending is the ending screen');
    const endPage = pageOf(fin);
    assert.equal(endPage.hasAttribute('hidden'), false);
    assert.ok(ctxText(fin, endPage, 'sg-page-title'), 'title shown');
    assert.equal(fin.env.findAll(endPage, 'sg-page-line').length, 2, 'the two buttons');
    assert.ok(fin.env.find(endPage, 'sg-page-tally'), 'tally shown');
    assert.deepEqual(plain(JSON.parse(fin.env.storage.get(PREFIX + 'progress.v1')).stories.probe.endings), ['bleiben'], 'the ending is not recorded again');
    assert.equal(fin.env.text(endPage).includes(EN['saga.ui.ending.new']), false, 'and not announced as new');
    fin.env.advance(5000);
    await fin.env.settle(4);
    assert.equal(fin.env.storage.get(slotKey('auto')), null, 'no autosave');
    fin.app.dispose('w1');
    assert.equal(fin.env.storage.get(slotKey('auto')), null, 'none on close either');
});

await check('dispose stops loop, audio and timers', async () => {
    const ctx = setup();
    await begin(ctx);
    ctx.env.pressKey(field(ctx), 'x');
    ctx.env.pressKey(field(ctx), 'Backspace');
    const audio = ctx.env.audio.last();
    assert.ok(audio, 'the first key unlocked the audio');
    await say(ctx, 'gehe zu Fährhaus');
    ctx.env.typeText(field(ctx), 'untersuche Schrank');
    ctx.env.pressKey(field(ctx), 'Enter');
    ctx.env.advance(50);
    assert.ok(ctx.env.pendingTimers() > 0, 'something runs before the dispose');
    assert.ok(snap(ctx).frames > 0, 'the stage drew frames');
    ctx.app.dispose('w1');
    assert.ok(audio.calls.includes('close'), 'the audio context is closed');
    // The fake audio sources keep their scheduled "ended" callbacks after stop(); they die out on their own.
    assert.ok(ctx.env.pendingTimers() <= 4, 'only the fake source end callbacks are left');
    assert.equal(ctx.env.pendingFrames(), 0, 'no frame is requested');
    assert.equal(snap(ctx), null);
    assert.equal(ctx.env.find(ctx.host, 'sg-app'), null);
    ctx.env.advance(5000);
    await ctx.env.settle();
    assert.equal(ctx.env.pendingTimers(), 0);
});

summary();
```

- [ ] **Step 2: Run the suite and see it fail**

It fails because the modules of this task are still the empty stubs of Task 1.

Run: `node scripts/test-aura-saga-flow.mjs`

Expected: FAIL (exit code not 0). The output contains a line like: `FAIL boot shows probe in dev interim`

- [ ] **Step 3: Write `ui-shelf.js`: the shelf of stories**

File: `ui/js/desktop/apps/aura-saga/ui-shelf.js`

```js
/* AuraSaga ui-shelf: covers, begin and resume, notes. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const ARM_MS = 2500;
    const COVER_W = 320;
    const COVER_H = 180;

    function own(o, k) {
        return o !== null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k);
    }

    // handlers: open(storyId, mode) with mode 'new' or 'resume'; settings() opens the settings page.
    function create(parent, session, handlers) {
        const kit = SG.kit;
        const T = session.T;
        const cb = handlers || {};
        const el = kit.el('div', 'sg-screen sg-shelf');
        const head = kit.el('header', 'sg-shelf-head');
        head.appendChild(kit.el('h1', null, T.t('shelf.heading')));
        head.appendChild(kit.el('p', 'sg-shelf-sub', T.t('shelf.hint')));
        const row = kit.el('div', 'sg-shelf-row');
        const notesEl = kit.el('div', 'sg-shelf-notes');
        const settingsBtn = kit.el('button', 'sg-btn sg-btn--quiet', T.t('shelf.settings'));
        kit.attr(settingsBtn, 'type', 'button');
        el.appendChild(head);
        el.appendChild(row);
        el.appendChild(notesEl);
        el.appendChild(settingsBtn);
        parent.appendChild(el);

        let covers = [];      // [{ node, primary, id }]
        let at = 0;
        const timers = [];
        const offs = [kit.on(settingsBtn, 'click', function () {
            if (typeof cb.settings === 'function') cb.settings();
        }, session.signal)];

        function titleOf(entry) {
            const t = entry.title && typeof entry.title === 'object' ? entry.title : {};
            const loc = SG.i18n.storyLocale(entry, session.uiLocale);
            const pick = own(t, session.uiLocale) ? t[session.uiLocale] : (own(t, loc) ? t[loc] : t[entry.sourceLocale]);
            return typeof pick === 'string' && pick ? pick : entry.id;
        }

        function textOf(map, entry) {
            const m = map && typeof map === 'object' ? map : {};
            const pick = own(m, session.uiLocale) ? m[session.uiLocale] : m[entry.sourceLocale];
            return typeof pick === 'string' ? pick : '';
        }

        function metaOf(entry, rec) {
            const parts = [];
            const found = rec ? rec.endings.length : 0;
            parts.push(found > 0 ? T.t('shelf.endings', { found: found, total: entry.endings || 0 }) : T.t('shelf.endings_none'));
            if (rec && rec.last !== null) parts.push(T.t('shelf.last', { when: kit.date(rec.last, session.uiLocale) }));
            parts.push(T.t('shelf.told_in', { language: T.t('lang.' + SG.i18n.storyLocale(entry, session.uiLocale)) }));
            return parts.filter(Boolean).join(' ' + String.fromCodePoint(0xb7) + ' ');
        }

        function button(host, cls, text) {
            const b = kit.el('button', cls, text);
            kit.attr(b, 'type', 'button');
            host.appendChild(b);
            return b;
        }

        // A destructive start arms on the first press and acts on a second press within ARM_MS.
        function armed(b, normal, again, act) {
            let on = false;
            let cancel = null;
            const reset = function () {
                on = false;
                cancel = null;
                b.textContent = normal;
                b.classList.remove('sg-btn--armed');
            };
            offs.push(kit.on(b, 'click', function () {
                if (on) {
                    if (cancel) cancel();
                    reset();
                    act();
                    return;
                }
                on = true;
                b.textContent = again;
                b.classList.add('sg-btn--armed');
                cancel = kit.clock.after(ARM_MS, reset);
                timers.push(cancel);
            }, session.signal));
        }

        function coverNode(entry, prog, slots) {
            const title = titleOf(entry);
            const look = SG.scene.look({ story: { look: entry.look } });
            const node = kit.el('article', 'sg-cover');
            kit.attr(node, 'data-sg-story', entry.id);
            kit.attr(node, 'tabindex', 0);
            kit.attr(node, 'aria-label', title);
            const art = kit.canvas(COVER_W, COVER_H);
            art.className = 'sg-cover-art';
            SG.stagePaint.cover(art, { look: look, title: title, seed: entry.id });
            node.appendChild(art);
            if (entry.shelf === 'dev') node.appendChild(kit.el('span', 'sg-cover-ribbon', T.t('shelf.test')));
            node.appendChild(kit.el('h2', 'sg-cover-title', title));
            node.appendChild(kit.el('p', 'sg-cover-tag', textOf(entry.tagline, entry)));
            node.appendChild(kit.el('p', 'sg-cover-meta', metaOf(entry, prog)));
            const actions = kit.el('div', 'sg-cover-actions');
            node.appendChild(actions);
            const auto = slots && slots[0] ? slots[0].status : 'empty';
            const open = function (mode) { if (typeof cb.open === 'function') cb.open(entry.id, mode); };
            const primary = button(actions, 'sg-btn sg-btn--primary', auto === 'ok' ? T.t('shelf.resume') : T.t('shelf.begin'));
            kit.attr(primary, 'data-sg-act', auto === 'ok' ? 'resume' : 'begin');
            if (auto === 'ok') {
                offs.push(kit.on(primary, 'click', function () { open('resume'); }, session.signal));
                const again = button(actions, 'sg-btn', T.t('shelf.begin'));
                kit.attr(again, 'data-sg-act', 'begin');
                armed(again, T.t('shelf.begin'), T.t('shelf.begin_again'), function () { open('new'); });
            } else {
                offs.push(kit.on(primary, 'click', function () { open('new'); }, session.signal));
            }
            const rec = { node: node, primary: primary, id: entry.id, resume: auto === 'ok' };
            return rec;
        }

        const shelf = {
            el: el,
            // entries: shelf.json entries; progress: prefs progress; saves: { <story>: [slotInfo] }; notes: [{ id, text }]
            render: function (entries, progress, saves, notes) {
                timers.splice(0).forEach(function (t) { t(); });
                kit.clear(row);
                kit.clear(notesEl);
                covers = [];
                const list = Array.isArray(entries) ? entries : [];
                const stories = progress && progress.stories ? progress.stories : {};
                const all = Array.isArray(notes) ? notes.slice() : [];
                if (!list.length) all.push({ id: 'empty', text: T.t('shelf.empty') });
                list.forEach(function (entry) {
                    const slots = saves && own(saves, entry.id) ? saves[entry.id] : null;
                    const rec = coverNode(entry, own(stories, entry.id) ? stories[entry.id] : null, slots);
                    if (slots && slots[0] && slots[0].status === 'damaged') all.push({ id: 'damaged', text: T.t('error.auto_damaged') });
                    row.appendChild(rec.node);
                    covers.push(rec);
                });
                all.forEach(function (n) {
                    const p = kit.el('p', 'sg-shelf-note', n.text);
                    kit.attr(p, 'data-sg-note', n.id);
                    notesEl.appendChild(p);
                });
                at = Math.min(at, Math.max(0, covers.length - 1));
            },
            move: function (dx) {
                if (!covers.length) return;
                at = (at + (dx < 0 ? -1 : 1) + covers.length) % covers.length;
                covers[at].node.focus();
            },
            activate: function () {
                const c = covers[at];
                if (c) c.primary.click();
            },
            focus: function () {
                if (covers[at]) covers[at].node.focus();
                else settingsBtn.focus();
            },
            dispose: function () {
                timers.splice(0).forEach(function (t) { t(); });
                offs.forEach(function (o) { o(); });
                if (el.parentNode) el.parentNode.removeChild(el);
            }
        };
        return shelf;
    }

    SG.uiShelf = { create: create };
})(typeof window !== 'undefined' ? window : globalThis);
```

- [ ] **Step 4: Write `ui-menu.js`: the overlay menu**

File: `ui/js/desktop/apps/aura-saga/ui-menu.js`

```js
/* AuraSaga ui-menu: overlay menu: main, save, load, settings and help, with press-again arming for destructive actions. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const ARM_MS = 2500;
    const VOLUME_STEP = 0.1;
    const SPEEDS = ['slow', 'normal', 'fast', 'instant'];
    const MOTIONS = ['system', 'full', 'reduced'];
    const VOLUMES = ['music', 'ambience', 'sfx'];
    const FAIL_KEYS = { quota: 'save.quota', off: 'save.off', size: 'save.failed', slot: 'save.failed' };

    function stepOf(list, value, d) {
        const i = Math.max(0, list.indexOf(value));
        return list[(i + (d < 0 ? list.length - 1 : 1)) % list.length];
    }

    // handlers: close(), resume(), slots() -> [slotInfo of auto, 1, 2, 3], save(slot) -> { ok, reason },
    //   load(slot), restart(), shelf(), settings() -> settings, setSetting(patch), help() -> [keys]
    function create(parent, session, handlers) {
        const kit = SG.kit;
        const T = session.T;
        const cb = handlers || {};
        const el = kit.el('div', 'sg-menu');
        const card = kit.el('div', 'sg-menu-card');
        el.appendChild(card);

        let opened = false;
        let current = 'main';
        let origin = 'play';
        let items = [];
        let at = 0;
        let msg = '';
        let armedItem = null;
        let focused = null;
        let cancelArm = null;

        function disarm() {
            if (cancelArm) cancelArm();
            cancelArm = null;
            if (armedItem) {
                armedItem.node.classList.remove('sg-menu-item--armed');
                if (armedItem.label) armedItem.node.textContent = armedItem.label;
            }
            armedItem = null;
        }

        // First press arms (the button shows the "again" text), a second press within ARM_MS acts.
        function press(item) {
            if (!item.again) {
                disarm();
                item.act();
                return;
            }
            if (armedItem === item) {
                disarm();
                item.act();
                return;
            }
            disarm();
            armedItem = item;
            item.node.classList.add('sg-menu-item--armed');
            if (item.label) item.node.textContent = item.again;
            else msg = item.again;
            if (!item.label) renderMsg();
            cancelArm = kit.clock.after(ARM_MS, function () {
                cancelArm = null;
                disarm();
                msg = '';
                renderMsg();
            });
        }

        let msgEl = null;
        function renderMsg() {
            if (msgEl) msgEl.textContent = msg;
        }

        function addItem(host, node, spec) {
            const index = items.length;
            const item = Object.assign({ node: node, label: null, again: null, adjust: null }, spec);
            items.push(item);
            kit.attr(node, 'type', 'button');
            kit.on(node, 'click', function () {
                at = index;
                press(item);
            }, session.signal);
            host.appendChild(node);
            return item;
        }

        function menuButton(host, text, spec) {
            const b = kit.el('button', 'sg-menu-item', text);
            return addItem(host, b, Object.assign({ label: text }, spec));
        }

        function listHost() {
            const ul = kit.el('ul', 'sg-menu-list');
            card.appendChild(ul);
            return function (text, spec) {
                const li = kit.el('li');
                ul.appendChild(li);
                return menuButton(li, text, spec);
            };
        }

        // ---- pages ------------------------------------------------------------------------------

        function mainPage() {
            const add = listHost();
            add(T.t('menu.resume'), { act: function () { cb.resume(); } });
            add(T.t('menu.save'), { act: function () { menu.open('save', { from: 'play' }); } });
            add(T.t('menu.load'), { act: function () { menu.open('load', { from: 'play' }); } });
            add(T.t('menu.settings'), { act: function () { menu.open('settings', { from: 'play' }); } });
            add(T.t('menu.help'), { act: function () { menu.open('help', { from: 'play' }); } });
            add(T.t('menu.restart'), { again: T.t('menu.restart_again'), act: function () { cb.restart(); } });
            add(T.t('menu.shelf'), { act: function () { cb.shelf(); } });
            card.appendChild(kit.el('p', 'sg-menu-hint', T.t('menu.hint')));
        }

        function slotsPage(kind) {
            const infos = typeof cb.slots === 'function' ? cb.slots() : [];
            const box = kit.el('div', 'sg-slots');
            card.appendChild(box);
            infos.forEach(function (info) {
                if (kind === 'save' && info.slot === 'auto') return;
                const b = kit.el('button', 'sg-slot');
                kit.attr(b, 'data-sg-slot', info.slot);
                const name = info.slot === 'auto' ? T.t('save.auto') : T.t('save.page', { n: info.slot });
                b.appendChild(kit.el('span', 'sg-slot-name', name));
                const what = info.status === 'ok' ? info.title : (info.status === 'damaged' ? T.t('save.damaged') : T.t('save.empty'));
                b.appendChild(kit.el('span', 'sg-slot-title', what));
                b.appendChild(kit.el('span', 'sg-slot-when', info.status === 'ok' ? kit.date(info.at, session.uiLocale) : ''));
                const inert = kind === 'load' && info.status !== 'ok';
                if (inert) kit.attr(b, 'aria-disabled', 'true');
                addItem(box, b, {
                    again: kind === 'save' && info.status !== 'empty' ? T.t('save.overwrite') : null,
                    act: function () {
                        if (inert) return;
                        if (kind === 'load') {
                            const res = cb.load(info.slot);
                            if (res && res.ok === false) {
                                msg = T.t(res.error === 'empty' ? 'save.empty' : 'save.damaged');
                                menu.open('load', { from: origin, keepMsg: true, at: at });
                            }
                            return;
                        }
                        const res = cb.save(info.slot);
                        msg = res && res.ok ? T.t('save.done', { n: info.slot }) : T.t(FAIL_KEYS[res && res.reason] || 'save.failed');
                        menu.open('save', { from: origin, keepMsg: true, at: at });
                    }
                });
            });
        }

        function settingRow(host, key, label, valueText, change) {
            const row = kit.el('div', 'sg-set-row');
            kit.attr(row, 'data-sg-set', key);
            row.appendChild(kit.el('span', 'sg-set-label', label));
            const dec = kit.el('button', 'sg-set-dec', String.fromCodePoint(0x2212));
            const val = kit.el('span', 'sg-set-value', valueText);
            const inc = kit.el('button', 'sg-set-inc', '+');
            row.appendChild(dec);
            row.appendChild(val);
            row.appendChild(inc);
            host.appendChild(row);
            const index = items.length;
            const item = { node: row, label: null, again: null, adjust: change, dec: dec, act: function () { change(1); } };
            items.push(item);
            [[dec, -1], [inc, 1]].forEach(function (pair) {
                kit.attr(pair[0], 'type', 'button');
                kit.on(pair[0], 'click', function () {
                    at = index;
                    change(pair[1]);
                }, session.signal);
            });
        }

        function settingsPage() {
            const s = typeof cb.settings === 'function' ? cb.settings() : SG.prefs.SETTINGS;
            const box = kit.el('div', 'sg-set');
            card.appendChild(box);
            const apply = function (patch) {
                cb.setSetting(patch);
                menu.open('settings', { from: origin, keepMsg: true, at: at });
            };
            VOLUMES.forEach(function (k) {
                settingRow(box, k, T.t('set.' + k), T.t('set.volume', { value: Math.round(s[k] * 100) }), function (d) {
                    const next = Math.round(Math.max(0, Math.min(1, s[k] + (d < 0 ? -VOLUME_STEP : VOLUME_STEP))) * 20) / 20;
                    const patch = {};
                    patch[k] = next;
                    apply(patch);
                });
            });
            settingRow(box, 'muted', T.t('set.mute'), s.muted ? T.t('set.off') : T.t('set.on'), function () { apply({ muted: !s.muted }); });
            settingRow(box, 'textSpeed', T.t('set.text_speed'), T.t('set.speed_' + s.textSpeed), function (d) {
                apply({ textSpeed: stepOf(SPEEDS, s.textSpeed, d) });
            });
            settingRow(box, 'motion', T.t('set.motion'), T.t('set.motion_' + s.motion), function (d) {
                apply({ motion: stepOf(MOTIONS, s.motion, d) });
            });
        }

        function helpPage() {
            const keys = typeof cb.help === 'function' ? cb.help() : [];
            keys.forEach(function (text) { card.appendChild(kit.el('p', 'sg-menu-line', text)); });
        }

        const TITLES = { main: 'menu.title', save: 'menu.save', load: 'menu.load', settings: 'set.title', help: 'menu.help' };

        function build(page, data) {
            disarm();
            kit.clear(card);
            items = [];
            focused = null;
            current = page;
            card.appendChild(kit.el('h2', 'sg-menu-title', T.t(TITLES[page])));
            msgEl = kit.el('p', 'sg-menu-msg');
            kit.attr(msgEl, 'role', 'status');
            card.appendChild(msgEl);
            if (!(data && data.keepMsg)) msg = '';
            renderMsg();
            if (page === 'main') mainPage();
            else if (page === 'save' || page === 'load') slotsPage(page);
            else if (page === 'settings') settingsPage();
            else helpPage();
            if (page !== 'main') menuButton(card, T.t('menu.back'), { act: function () { menu.back(); } });
        }

        // A pointer or Tab focus moves the cursor, so the arrow keys continue from there.
        kit.on(el, 'focusin', function (ev) {
            focused = ev.target;
            for (let i = 0; i < items.length; i += 1) {
                if (items[i].node === ev.target || (items[i].node.contains && items[i].node.contains(ev.target))) { at = i; return; }
            }
        }, session.signal);

        function focusItem() {
            at = Math.max(0, Math.min(items.length - 1, at));
            if (items[at]) {
                const target = items[at].node;
                const inner = items[at].adjust && target.querySelector ? target.querySelector('button') : null;
                (inner || target).focus();
            }
        }

        const menu = {
            el: el,
            open: function (page, data) {
                const p = TITLES[page] ? page : 'main';
                const d = data || {};
                if (!opened) {
                    parent.appendChild(el);
                    opened = true;
                }
                if (typeof d.from === 'string') origin = d.from;
                at = typeof d.at === 'number' ? d.at : 0;
                build(p, d);
                focusItem();
            },
            close: function () {
                if (!opened) return;
                opened = false;
                disarm();
                if (el.parentNode) el.parentNode.removeChild(el);
            },
            isOpen: function () { return opened; },
            page: function () { return opened ? current : null; },
            move: function (d) {
                if (!items.length) return;
                disarm();
                at = (at + (d < 0 ? items.length - 1 : 1)) % items.length;
                focusItem();
            },
            adjust: function (d) {
                const item = items[at];
                if (item && item.adjust) item.adjust(d < 0 ? -1 : 1);
            },
            // Enter does what a click on the focused button does: on the minus button of a settings row it lowers the value.
            activate: function () {
                const item = items[at];
                if (!item) return;
                if (item.dec && focused === item.dec) item.adjust(-1);
                else press(item);
            },
            back: function () {
                if (!opened) return;
                if (current === 'main' || origin === 'shelf') cb.close();
                else menu.open('main', { from: origin });
            },
            dispose: function () {
                menu.close();
            }
        };
        return menu;
    }

    SG.uiMenu = { create: create };
})(typeof window !== 'undefined' ? window : globalThis);
```

- [ ] **Step 5: Write `flow-queue.js`: plays the steps of a turn**

File: `ui/js/desktop/apps/aura-saga/flow-queue.js`

```js
/* AuraSaga flow-queue: plays presentation steps with timers: typewriter, pauses, fades, marks, skip, flush, pause and resume. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const MAX_STEPS = 200;
    const INPUT_STEPS = ['choices', 'topics', 'window', 'windowPage', 'ending'];

    // parts.exec(step, opts) shows one step. It returns null for an instant step, or a handle { finish(), done(), onDone(fn) }
    // for a step that takes time (a typed line, a fade). opts.instant asks for the finished form at once.
    function create(session, parts) {
        const kit = SG.kit;
        const steps = [];
        const idleFns = [];
        let current = null;       // { step, handle, cancel, left, startedAt }
        let running = false;      // inside pump()
        let paused = false;
        let inputOpen = false;
        let disposed = false;
        let wasBusy = false;

        function exec(step, instant) {
            try {
                return parts.exec(step, { instant: !!instant }) || null;
            } catch (err) {
                if (typeof console !== 'undefined' && console && typeof console.warn === 'function') console.warn('aura-saga: step failed ' + String(step && step.s));
                return null;
            }
        }

        function notifyIdle() {
            if (!wasBusy) return;
            wasBusy = false;
            idleFns.slice().forEach(function (fn) { fn(); });
        }

        function markInput(step) {
            if (step.wait === 'input' && INPUT_STEPS.indexOf(step.s) >= 0) inputOpen = step.s !== 'topics';
            else if (step.s === 'say' || step.s === 'heading' || step.s === 'refuse') inputOpen = false;
        }

        function startPause(ms) {
            const mine = { step: { s: 'pause' }, handle: null, cancel: null, left: ms, startedAt: kit.clock.now() };
            current = mine;
            mine.cancel = kit.clock.after(ms, function () {
                if (current !== mine) return;
                current = null;
                next();
            });
        }

        function next() {
            if (disposed || paused) return;
            pump();
        }

        function pump() {
            if (running || disposed || paused) return;
            running = true;
            while (steps.length && !paused && !disposed) {
                const step = steps.shift();
                if (step.s === 'pause') {
                    inputOpen = false;
                    startPause(step.ms);
                    break;
                }
                const handle = exec(step, false);
                markInput(step);
                if (handle && !handle.done()) {
                    const mine = { step: step, handle: handle, cancel: null, left: 0, startedAt: kit.clock.now() };
                    current = mine;
                    handle.onDone(function () {
                        if (current !== mine) return;
                        current = null;
                        next();
                    });
                    break;
                }
            }
            running = false;
            if (!current && !steps.length && !paused) notifyIdle();
        }

        const queue = {
            push: function (list) {
                if (disposed) return;
                const add = (Array.isArray(list) ? list : []).filter(function (s) { return s && typeof s.s === 'string'; });
                if (!add.length) return;
                wasBusy = true;
                inputOpen = false;
                add.forEach(function (s) { steps.push(s); });
                if (steps.length > MAX_STEPS) {
                    queue.flush();
                    return;
                }
                if (!current) pump();
            },
            // Ends the paragraph or fade that runs, or the pause that runs, and goes on with the next step.
            skip: function () {
                if (!current || disposed) return false;
                const c = current;
                current = null;
                if (c.cancel) c.cancel();
                if (c.handle && !c.handle.done()) c.handle.finish();
                next();
                return true;
            },
            // Everything that is left appears at once; marks and cues are applied in order.
            flush: function () {
                if (disposed) return;
                const c = current;
                current = null;
                if (c && c.cancel) c.cancel();
                if (c && c.handle && !c.handle.done()) c.handle.finish();
                running = true;
                while (steps.length) {
                    const step = steps.shift();
                    if (step.s === 'pause') continue;
                    exec(step, true);
                    markInput(step);
                }
                running = false;
                if (!paused) notifyIdle();
            },
            busy: function () { return !!current || steps.length > 0; },
            waiting: function () {
                if (current) {
                    if (current.step.s === 'pause') return 'pause';
                    return current.step.wait === 'fade' ? 'fade' : 'type';
                }
                if (steps.length) return 'type';
                return inputOpen ? 'input' : 'none';
            },
            onIdle: function (fn) {
                if (typeof fn === 'function') idleFns.push(fn);
            },
            clear: function () {
                steps.length = 0;
                if (current && current.cancel) current.cancel();
                current = null;
                inputOpen = false;
                wasBusy = false;
            },
            // Nothing advances until resume(). A typed paragraph is completed; a pause keeps its rest.
            pause: function () {
                if (paused || disposed) return;
                paused = true;
                const c = current;
                if (!c) return;
                if (c.step.s === 'pause') {
                    c.left = Math.max(0, c.left - (kit.clock.now() - c.startedAt));
                    if (c.cancel) c.cancel();
                    c.cancel = null;
                } else if (c.handle && !c.handle.done() && c.step.wait === 'type') {
                    c.handle.finish();
                }
            },
            resume: function () {
                if (!paused || disposed) return;
                paused = false;
                const c = current;
                if (c && c.step.s === 'pause') {
                    startPause(c.left);
                    return;
                }
                if (c && c.handle && !c.handle.done()) return;
                current = null;
                pump();
            },
            paused: function () { return paused; },
            dispose: function () {
                if (disposed) return;
                queue.clear();
                disposed = true;
                idleFns.length = 0;
            }
        };
        return queue;
    }

    // A handle that finishes with the promise (a stage fade), or after ms + 60 at the latest. `lock(on)` holds the command line meanwhile.
    function fadeHandle(promise, ms, lock) {
        let done = false;
        let cancel = null;
        const subs = [];
        const fin = function () {
            if (done) return;
            done = true;
            if (cancel) cancel();
            lock(false);
            subs.splice(0).forEach(function (fn) { fn(); });
        };
        lock(true);
        cancel = SG.kit.clock.after(ms + 60, fin);
        promise.then(fin);
        return { finish: fin, done: function () { return done; }, onDone: function (fn) { if (done) fn(); else subs.push(fn); } };
    }

    SG.flowQueue = { create: create, fadeHandle: fadeHandle };
})(typeof window !== 'undefined' ? window : globalThis);
```

- [ ] **Step 6: Write `flow-play.js`: the turn runner**

File: `ui/js/desktop/apps/aura-saga/flow-play.js`

```js
/* AuraSaga flow-play: the turn runner: input to engine to events to sticky to steps, interludes, endings and autosave. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const IDLE_HINT_MS = 45000;
    const MODES = ['explore', 'talk', 'beat', 'window', 'ending'];
    const FAIL_KEYS = { quota: 'saga.ui.save.quota' };
    const HINTS = { explore: 'input.hint', talk: 'input.hint_talk', beat: 'input.hint_choice', window: 'input.hint_choice', ending: 'input.hint_ending' };

    function own(o, k) {
        return o !== null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k);
    }

    function create(session) {
        const kit = SG.kit;
        const logCore = SG.logCore;
        let pack = null;
        let lang = null;
        let T = null;
        let state = null;
        let sticky = null;
        let offerSet = null;
        let view = null;           // interlude view while a window is on screen
        let winRef = null;         // { id, instance } of that window, saved with the log
        let pageItems = [];        // ids and labels of the page that is open
        let beatImage = null;
        let sceneShown = false;
        let lastId = null;
        let pendingSave = null;
        let ended = false;
        let started = false;
        let disposed = false;
        let saveWarned = false;
        let idleCancel = null;
        let playEl = null;
        let stage = null;
        let queue = null;
        let log = null;
        let hud = null;
        let actions = null;
        let input = null;
        let panels = null;
        let page = null;
        let autosaver = null;
        const counters = Object.create(null);

        function ctx() {
            return { pack: pack, state: state, lang: lang };
        }

        function cps() {
            const table = SG.pacing.CPS;
            const speed = session.settings && session.settings.textSpeed;
            return own(table, speed) ? table[speed] : table.normal;
        }

        function sfx(id) {
            if (session.audio) session.audio.sfx(id);
        }

        function plainOf(key) {
            const segs = T.segments(key, state);
            return segs.length ? SG.text.plain(segs) : T.p(key);
        }

        // key, key_2, key_3 ... in turn; the log stores the key that was used.
        function variantKey(base) {
            const list = [base];
            for (let n = 2; n <= 9 && SG.words.has(lang, pack, base + '_' + n); n += 1) list.push(base + '_' + n);
            const n = own(counters, base) ? counters[base] : 0;
            counters[base] = n + 1;
            return list[n % list.length];
        }

        function uiLine(base, params, vary) {
            const key = vary ? variantKey(base) : base;
            return log.type(logCore.ui(key, params), { cps: cps(), state: state });
        }

        function phaseName() {
            const key = SG.pack.textKey(pack, 'phase', SG.state.phaseId(pack, state), 'name');
            return SG.words.has(lang, pack, key) ? T.name('phase', SG.state.phaseId(pack, state)) : '';
        }

        function placeLabel(talkWith) {
            hud.place(T.name('place', state.place), talkWith ? T.p('talk.with', { name: T.name('person', talkWith) }) : phaseName());
        }

        function sceneDesc() {
            return SG.scene.describe(pack, state, sticky, { beatImage: beatImage });
        }

        function mode() {
            if (!started) return 'explore';
            if (state.ending && (ended || !queue.busy())) return 'ending';
            if (view) return 'window';
            if (state.beat) return 'beat';
            return state.talk ? 'talk' : 'explore';
        }

        function setMode() {
            const m = mode();
            kit.attr(session.root, 'data-sg-mode', m);
            input.hint(T.p(HINTS[m]));
            return m;
        }

        function offersById() {
            const map = Object.create(null);
            const add = function (o) { if (o && !own(map, o.id)) map[o.id] = o; };
            [offerSet.look, offerSet.leave].forEach(add);
            offerSet.exits.concat(offerSet.storyVerbs, offerSet.topics, offerSet.choices).forEach(add);
            [].concat(offerSet.things, offerSet.people, offerSet.items).forEach(function (e) { e.verbs.forEach(add); });
            offerSet.slots.forEach(function (g) { g.items.forEach(function (i) { add(i.offer); }); });
            return map;
        }

        function renderUi(withHud) {
            offerSet = SG.offers.build(ctx());
            actions.render(offerSet, { ctx: ctx() });
            input.complete(actions.names());
            if (withHud) hud.render(pack, state, lang);
            panels.render(pack, state, offerSet, lang);
            placeLabel(state.talk ? state.talk.person : null);
            setMode();
        }

        function titleOf() {
            const place = T.name('place', state.place);
            const ids = Object.keys(pack.story.meters).filter(function (id) { return pack.story.meters[id].hud !== 'hidden'; });
            if (!ids.length) return T.p('save.title_place', { place: place });
            const v = state.meters[ids[0]];
            return T.p('save.title', { place: place, meter: T.name('meter', ids[0]), value: typeof v === 'number' ? v : 0 });
        }

        function snapshotForSave() {
            return {
                pack: pack, state: state,
                meta: { at: kit.clock.now(), title: titleOf(), log: logCore.forSave(log.entries(), sticky, winRef) }
            };
        }

        function onSaved(res) {
            if (res && res.skipped) return;
            hud.mark('save', !(res && res.ok));
            session.saveStatus = res && res.ok ? 'saved' : 'failed';
            if ((res && res.ok) || saveWarned) return;
            saveWarned = true;
            log.add(logCore.ui(own(FAIL_KEYS, res && res.reason) ? FAIL_KEYS[res.reason] : 'saga.ui.save.failed'), state);
        }

        function autosave(kind) {
            if (!started || disposed || ended || state.ending) return;
            autosaver.request(snapshotForSave, kind === 'now' || kind === 'forced' ? kind : 'delayed');
        }

        function save(slot) {
            if (!started || disposed) return { ok: false, reason: 'slot' };
            const snap = snapshotForSave();
            const res = SG.save.write(session.store, pack, slot, state, snap.meta);
            if (res.ok) session.saveStatus = 'saved';
            return res;
        }

        function pageItemsOf(list) {
            return list.map(function (o) {
                return { id: o.id, label: o.label, costText: o.costText || '', whyText: o.whyText || '', enabled: o.enabled !== false };
            });
        }

        function showPage(items, kind) {
            pageItems = items;
            page.choices(items, { kind: kind });
            sfx('page');
        }

        function refuseLine(step) {
            const isUi = typeof step.key === 'string' && step.key.indexOf('saga.ui.') === 0;
            const key = !isUi && SG.words.has(lang, pack, step.key) ? step.key : variantKey('saga.ui.refuse.' + step.why);
            const entry = isUi || key !== step.key ? logCore.ui(key) : logCore.text(key, null, 'refuse');
            const h = log.type(entry, { cps: cps(), state: state });
            sfx('refuse');
            actions.pulse(own({ target: 1, unknown: 1, closed: 1, cost: 1, full: 1 }, step.why) ? step.why : 'unknown');
            return h;
        }

        function showEnding(id, isNew) {
            const text = SG.pacing.ending(pack, lang, id);
            ended = true;
            session.audio.music.play(SG.scene.musicOf(pack, { music: 'end' }));
            sfx('ending');
            page.ending({
                title: plainOf(text.titleKey), lines: text.lineKeys.map(plainOf), isNew: isNew,
                found: SG.prefs.found(session.progress, pack.id).length, total: pack.story.endings.length
            });
            setMode();
        }

        function endingStep(step) {
            const noted = SG.prefs.noteEnding(session.progress, pack.id, step.id, kit.clock.now());
            session.progress = SG.save.writeProgress(session.store, noted.progress).progress;
            autosaver.cancel();
            SG.save.remove(session.store, pack.id, 'auto');
            showEnding(step.id, noted.isNew);
        }

        function windowStep(step) {
            view = SG.interlude.open(pack, state, step.id, step.instance, null);
            if (!view) {
                applyOption(SG.interlude.empty(), step.id, null);
                return;
            }
            winRef = { id: step.id, instance: step.instance };
            const steps = view.lines.map(function (l) { return { s: 'say', wait: 'type', key: l.key, speaker: null, cls: 'window', words: 0 }; });
            steps.push({ s: 'windowPage', wait: 'input' });
            queue.push(steps);
            setMode();
        }

        function markStep(step) {
            let entry = null;
            if (step.t === 'item') {
                entry = logCore.mark('item', step.op, step.id);
                sfx(step.op === 'give' ? 'take' : 'drop');
            } else if (step.t === 'learn') {
                entry = logCore.mark('learn', step.set, step.id);
                sfx('learn');
                panels.flash('words');
                log.refreshWords(state);
            } else if (step.t === 'slot') {
                entry = logCore.mark('slot', step.slot, step.op, step.id);
                sfx(step.op === 'put' ? 'slot_put' : 'slot_remove');
            } else if (step.t === 'record') {
                entry = logCore.mark('record', step.entry, step.variant);
                sfx('quill');
                panels.flash('records');
            } else if (step.t === 'journal') {
                entry = logCore.mark('journal', step.key);
                sfx('pen');
                panels.flash('journal');
            }
            if (entry) log.add(entry, state);
        }

        function exec(step, opts) {
            const instant = !!(opts && opts.instant);
            switch (step.s) {
                case 'say':
                    return log.type(logCore.text(step.key, step.speaker, step.cls), { cps: instant ? 0 : cps(), state: state });
                case 'refuse':
                    return refuseLine(step);
                case 'heading': {
                    log.add(logCore.heading(step.place, step.variant), state);
                    const scene = sceneDesc();
                    const fade = instant || !sceneShown ? 0 : step.fadeMs;
                    sceneShown = true;
                    placeLabel(null);
                    session.audio.ambience.set(scene.ambience, pack);
                    sfx('step');
                    const p = stage.show(scene, { fadeMs: fade });
                    return fade > 0 ? SG.flowQueue.fadeHandle(p, fade, input.lock) : null;
                }
                case 'hud': {
                    hud.meter(step.meter, step.from, step.to, step.pay);
                    stage.setMeter(step.meter, step.to);
                    const def = own(pack.story.meters, step.meter) ? pack.story.meters[step.meter] : null;
                    if (def && def.hud !== 'hidden') sfx(step.to < step.from ? 'meter_down' : 'meter_up');
                    return null;
                }
                case 'mark': markStep(step); return null;
                case 'cue':
                    sticky = SG.scene.cue(pack, sticky, step);
                    if (step.kind === 'sfx') sfx(step.id);
                    else if (step.kind === 'music') session.audio.music.play(SG.scene.musicOf(pack, sticky));
                    else stage.update(sceneDesc());
                    return null;
                case 'card': {
                    const isUi = step.key.indexOf('saga.ui.') === 0;
                    stage.card(isUi ? T.p(step.key) : plainOf(step.key), step.ms);
                    placeLabel(state.talk ? state.talk.person : null);
                    sfx('phase');
                    return null;
                }
                case 'stageImage':
                    if (step.image !== beatImage) {
                        beatImage = step.image;
                        stage.update(sceneDesc());
                    }
                    return null;
                case 'talk':
                    sfx(step.on ? 'talk_on' : 'talk_off');
                    placeLabel(step.on ? step.person : null);
                    return null;
                case 'choices': {
                    offerSet = SG.offers.build(ctx());
                    const byId = offersById();
                    showPage(pageItemsOf(step.options.map(function (o) {
                        const offer = own(byId, o.id) ? byId[o.id] : null;
                        return { id: o.id, label: o.label, costText: offer ? offer.costText : '', whyText: offer ? offer.whyText : '', enabled: o.enabled };
                    })), 'beat');
                    setMode();
                    return null;
                }
                case 'window': windowStep(step); return null;
                case 'windowPage':
                    if (view) {
                        if (view.continueOnly) {
                            pageItems = [{ id: 'continue', label: '' }];
                            page.cont();
                        } else {
                            showPage(view.options.map(function (o) { return { id: 'choose:' + o.id, label: o.label, enabled: true }; }), 'window');
                        }
                        sfx('window');
                        railOff();
                        setMode();
                    }
                    return null;
                case 'ending': endingStep(step); return null;
                case 'render': renderUi(step.hud !== false); return null;
                default:
                    return null;
            }
        }

        function plan(events, command, prevChapter) {
            const steps = SG.pacing.plan(pack, lang, events, { command: command, reduced: kit.reduced(session.settings), prevChapter: prevChapter });
            const out = [];
            if (beatImage !== null) out.push({ s: 'stageImage', wait: 'none', image: null });
            let last = -1;
            steps.forEach(function (s, i) { if (s.wait === 'input' && s.s !== 'topics') last = i; });
            steps.forEach(function (s, i) {
                if (i === last) out.push({ s: 'render', wait: 'none', hud: true });
                out.push(s);
                if (s.s === 'heading') out.push({ s: 'render', wait: 'none', hud: false });
            });
            if (last < 0) out.push({ s: 'render', wait: 'none', hud: true });
            return out;
        }

        function beginTurn(res, command, forced) {
            const before = state;
            const accepted = res.state !== before;
            state = res.state;
            const steps = plan(res.events, command, SG.state.chapterId(pack, before));
            if (accepted) {
                const heading = steps.some(function (s) { return s.s === 'heading'; });
                pendingSave = forced || heading ? 'forced' : 'delayed';
            }
            queue.push(steps);
        }

        function armIdle() {
            if (idleCancel) idleCancel();
            idleCancel = kit.clock.after(IDLE_HINT_MS, function () {
                idleCancel = null;
                if (started && !disposed && mode() === 'explore' && !queue.busy()) actions.pulse('hint');
            });
        }

        // Chips, compass and verbs are dimmed while a page or window waits for a pick.
        function railOff() {
            actions.render(Object.assign({}, offerSet, { mode: 'beat' }), { ctx: ctx() });
        }

        function alive() { return started && !disposed && !ended; }

        function canAct() { return alive() && !view; }

        // After a flush the offer set is the current one: a page that opened meanwhile, or an offer that is gone, drops the click.
        function flushed(id) {
            if (!queue.busy()) return true;
            queue.flush();
            const m = mode();
            const ok = (m === 'explore' || m === 'talk') && own(offersById(), id);
            if (!ok) {
                input.clear();
                actions.cancel();
            }
            return ok;
        }

        function runCommand(id, echo) {
            if (!canAct() || !flushed(id)) return;
            const list = SG.commands.list(pack, state);
            const command = SG.commands.find(list, id);
            const res = SG.engine.apply(pack, state, id);
            // The autosave keeps the state before an ending turn: the window may close before the ending is recorded.
            if (res.state.ending && !state.ending) autosaver.request(snapshotForSave, 'now');
            page.hide();
            input.clear();
            actions.cancel();
            log.add(logCore.command(echo), state);
            if (res.state !== state && command && command.verb !== 'choose') lastId = id;
            armIdle();
            beginTurn(res, command, command && command.verb === 'choose');
        }

        function runOffer(offer) {
            if (!canAct() || !offer || offer.enabled === false || input.writing() || !flushed(offer.id)) return;
            page.hide();
            input.write(offer.sentence).onDone(function () { if (!disposed) runCommand(offer.id, offer.sentence); });
        }

        function applyOption(choice, windowId, echo) {
            const res = SG.engine.applyOption(pack, state, windowId, choice);
            if (res.state.ending && !state.ending) autosaver.request(snapshotForSave, 'now');
            view = null;
            winRef = null;
            page.hide();
            if (echo) log.add(logCore.command(echo), state);
            sfx('pick');
            beginTurn(res, null, true);
        }

        function chooseOption(optionId) {
            if (!view) return;
            const opt = view.options.filter(function (o) { return o.id === optionId; })[0] || null;
            applyOption(SG.interlude.choice(view, optionId), view.window, opt ? T.p(opt.label.key) : null);
        }

        function pick(index) {
            if (!started || disposed) return;
            if (ended) {
                if (index === 0) session.flow.openStory(pack.id, 'new');
                else session.flow.toShelf();
                return;
            }
            const item = pageItems[index];
            if (!item) return;
            if (view) {
                if (item.id === 'continue') chooseOption(null);
                else chooseOption(item.id.slice('choose:'.length));
            } else if (state.beat) {
                runCommand(item.id, typeof item.label === 'string' ? item.label : T.p(item.label.key));
            }
        }

        function candidates(ids, byId) {
            const list = ids.map(function (id) { return byId[id]; }).filter(Boolean);
            if (list.length < 2) return false;
            uiLine('saga.ui.parse.many', null, false);
            log.candidates(list, function (offer) { runCommand(offer.id, offer.sentence); });
            return true;
        }

        function meta(id) {
            if (id === 'inventory') {
                const names = state.items.map(function (i) { return T.name('item', i); });
                if (names.length) uiLine('saga.ui.meta.carried', { items: names.join(', ') }, false);
                else uiLine('saga.ui.chips.hands_empty', null, false);
                actions.pulse('target');
            } else if (id === 'journal') {
                panels.show('journal');
            } else if (id === 'again') {
                const cmd = lastId ? SG.commands.find(SG.commands.list(pack, state), lastId) : null;
                if (cmd && cmd.enabled) runCommand(cmd.id, SG.sentence.build({ pack: pack, state: state, lang: lang }, cmd));
                else uiLine('saga.ui.parse.again_none', null, false);
            } else {
                session.flow.openMenu(id === 'menu' ? 'main' : id);
            }
        }

        function noMatch(res) {
            const m = mode();
            if (res.why === 'long') uiLine('saga.ui.parse.too_long', null, false);
            else if (m === 'talk') uiLine('saga.ui.parse.talk', { name: T.name('person', state.talk.person) }, true);
            else if (m === 'beat' || m === 'window') uiLine('saga.ui.parse.choice', null, false);
            else {
                uiLine('saga.ui.parse.none', null, true);
                uiLine('saga.ui.parse.hint', null, false);
            }
            sfx('unknown');
            actions.pulse(m === 'explore' ? 'hint' : 'unknown');
            input.pulse('unknown');
        }

        function submit(text) {
            if (!alive() || typeof text !== 'string') return;
            if (queue.busy()) queue.flush();
            const m = mode();
            const inWindow = m === 'window';
            const commands = inWindow ? SG.interlude.commands(view) : SG.commands.list(pack, state);
            const names = inWindow ? SG.interlude.names(view, lang, pack) : SG.commands.names(pack, state, lang.tables);
            const res = SG.sentence.resolve(ctx(), text, commands, names);
            if (res.kind === 'one' && inWindow) {
                chooseOption(res.id.slice('choose:'.length));
                return;
            }
            if (res.kind === 'one') {
                runCommand(res.id, text);
                return;
            }
            log.add(logCore.command(text), state);
            input.clear();
            if (res.kind === 'meta') meta(res.id);
            else if (res.kind === 'many' && !inWindow && candidates(res.ids, offersById())) sfx('unknown');
            else noMatch(res.kind === 'none' ? res : { why: 'parse' });
        }

        function skip() {
            return queue.skip() || log.skip();
        }

        // Called for keys inside the play screen (the menu and other screens are the flow's).
        function key(ev) {
            if (!started || disposed) return false;
            const k = ev.key;
            const m = mode();
            const text = input.value().trim();
            if (k === 'Control' && queue.busy()) {
                queue.flush();
                return false;
            }
            if (k === 'Escape' && panels.closeDrawer()) return true;
            if (m === 'ending') {
                if (k === 'Escape') session.flow.toShelf();
                else if (k === 'Enter' || k === ' ') page.pickFocused();
                else return false;
                return true;
            }
            if (k === 'Escape') {
                if (actions.pending()) actions.cancel();
                else if (m === 'talk' && offerSet.leave && offerSet.leave.enabled !== false) runOffer(offerSet.leave);
                else session.flow.openMenu('main');
                return true;
            }
            if (k === 'PageUp' || k === 'PageDown') {
                log.scrollPage(k === 'PageUp' ? -1 : 1);
                return true;
            }
            if (text) return false;
            if (k === 'Enter' || k === ' ') {
                if (queue.busy() || log.typing()) return skip() || k === 'Enter';
                if (page.isOpen() && k === 'Enter') return page.pickFocused();
                return false;
            }
            if (k === 'Tab' && !ev.shiftKey) return actions.focusFirst();
            if ((k === 'ArrowUp' || k === 'ArrowDown') && page.isOpen()) {
                page.move(k === 'ArrowUp' ? -1 : 1);
                return true;
            }
            return false;
        }

        function onHit(hit, button) {
            if (!offerSet || mode() !== 'explore') return;
            let entity = null; let exit = null;
            if (hit && hit.kind === 'exit') exit = offerSet.exits.filter(function (o) { return o.dir === hit.id; })[0] || null;
            else if (hit) entity = (hit.kind === 'person' ? offerSet.people : offerSet.things).filter(function (e) { return e.id === hit.id; })[0] || null;
            if (button === -1) {
                actions.hint(entity);
                stage.hover(entity ? entity.name : (exit ? exit.toName : null));
            } else if (button === 0) {
                runOffer(exit || SG.offers.primary(entity));
            }
        }

        function buildDom() {
            playEl = kit.el('div', 'sg-screen sg-play');
            const main = kit.el('div', 'sg-main');
            const rail = kit.el('aside', 'sg-rail');
            playEl.appendChild(main);
            playEl.appendChild(rail);
            session.root.appendChild(playEl);
            return { main: main, rail: rail };
        }

        function buildWidgets(host, assets) {
            session.stage = stage = SG.stage.create(host.main, session, SG.art.create(pack.id, assets || {}, session.signal));
            stage.setPack(pack);
            log = SG.uiLog.create(host.main, session);
            hud = SG.uiHud.create(host.rail, session, { menu: function () { session.flow.openMenu('main'); } });
            actions = SG.uiActions.create({ chips: host.main, rail: host.rail }, session, {
                run: runOffer,
                pend: function (verb, res) { input.pending(verb && res ? res.sentence : null); },
                pick: function () { sfx('pick'); },
                blocked: function () { sfx('refuse'); }
            });
            input = SG.uiInput.create(host.main, session, { submit: submit, key: function (ev) { return session.flow.inputKey(ev); } });
            panels = SG.uiPanels.create(host.rail, session, { run: runOffer });
            page = SG.uiPage.create(stage.el, session, { pick: pick, type: function () { input.focus(); } });
            stage.onHit(onHit);
            queue = SG.flowQueue.create(session, { exec: exec });
            queue.onIdle(function () {
                log.refreshWords(state);
                if (pendingSave && !ended) autosave(pendingSave);
                pendingSave = null;
                if (!queue.busy() && mode() !== 'ending' && !(page.isOpen())) input.focus();
                armIdle();
            });
            autosaver = SG.save.autosaver(session.store, { onResult: onSaved });
        }

        function resumeFrom(loaded) {
            state = loaded.state;
            sticky = loaded.sticky;
            log.restore(loaded.entries, state);
            renderUi(true);
            sceneShown = true;
            const scene = sceneDesc();
            stage.show(scene, { fadeMs: 0 });
            session.audio.ambience.set(scene.ambience, pack);
            session.audio.music.play(SG.scene.musicOf(pack, sticky));
            log.add(logCore.ui('saga.ui.save.loaded'), state);
            const rec = loaded.win && own(state.windows, loaded.win.id) ? state.windows[loaded.win.id] : null;
            const played = rec && typeof rec.played === 'number' ? rec.played : 0;
            if (state.ending) showEnding(state.ending, false);
            else if (loaded.win && played === loaded.win.instance - 1) {
                view = SG.interlude.open(pack, state, loaded.win.id, loaded.win.instance, null);
                winRef = view ? { id: loaded.win.id, instance: loaded.win.instance } : null;
                if (view) queue.push([{ s: 'windowPage', wait: 'input' }]);
            } else if (state.beat) {
                showPage(pageItemsOf(offerSet.choices), 'beat');
            }
            setMode();
        }

        const play = {
            el: null,
            // opts: { seed, resume: result of save.read or null, assets: { art, atlas } }
            start: function (packArg, langArg, opts) {
                const o = opts || {};
                pack = packArg;
                lang = langArg;
                session.pack = pack;
                session.look = SG.scene.look(pack);
                session.T = T = SG.i18n.make({ chrome: session.chrome, lang: lang, pack: pack });
                const host = buildDom();
                play.el = playEl;
                buildWidgets(host, o.assets);
                session.audio.music.setStory(pack);
                hud.mark('nosave', !session.store.available);
                sticky = SG.scene.emptySticky();
                started = true;
                const noted = SG.prefs.noteStart(session.progress, pack.id, kit.clock.now());
                session.progress = SG.save.writeProgress(session.store, noted).progress;
                if (o.resume && o.resume.ok) {
                    resumeFrom(o.resume);
                } else {
                    const begun = SG.engine.start(pack, typeof o.seed === 'string' ? o.seed : 'seed');
                    state = begun.state;
                    hud.render(pack, state, lang);
                    pendingSave = 'forced';
                    queue.push(plan(begun.events, null, null));
                }
                if (!page.isOpen()) input.focus();
                armIdle();
            },
            submit: submit,
            run: runOffer,
            pick: pick,
            key: key,
            mode: mode,
            offers: function () { return offerSet; },
            save: save,
            autosave: autosave,
            pause: function () {
                if (!started || disposed) return;
                queue.pause();
                if (idleCancel) idleCancel();
                idleCancel = null;
            },
            resume: function () {
                if (!started || disposed) return;
                queue.resume();
                armIdle();
                if (!page.isOpen()) input.focus();
            },
            busy: function () { return started && queue.busy(); },
            snapshot: function () {
                return {
                    mode: mode(), storyId: pack ? pack.id : null, placeId: state ? state.place : null, turns: state ? state.turns : 0, queueBusy: started ? queue.busy() : false,
                    meterIds: pack ? Object.keys(pack.story.meters).filter(function (id) { return pack.story.meters[id].hud !== 'hidden'; }) : []
                };
            },
            dispose: function () {
                if (disposed) return;
                if (started && !ended) autosave('now');
                disposed = true;
                if (idleCancel) idleCancel();
                if (started) {
                    autosaver.cancel();
                    queue.dispose();
                    session.audio.ambience.set(null, pack);
                    session.audio.music.stop(300);
                    [page, panels, input, actions, hud, log].forEach(function (w) { if (w) w.dispose(); });
                    if (stage) stage.dispose();
                }
                session.stage = null;
                if (playEl && playEl.parentNode) playEl.parentNode.removeChild(playEl);
            }
        };
        return play;
    }

    SG.flowPlay = { create: create, MODES: MODES };
})(typeof window !== 'undefined' ? window : globalThis);
```

- [ ] **Step 7: Write `flow.js`: screens, boot, key routing**

File: `ui/js/desktop/apps/aura-saga/flow.js`

```js
/* AuraSaga flow: screen state machine: boot, shelf, loading, menu, errors and key routing. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    // Seams for the AI phase: declared here, never called in this phase.
    SG.ports = { ai: null, voice: null };

    const PACK_FILES = ['story', 'places', 'things', 'people', 'dialogue', 'beats', 'rules', 'windows'];
    const WIDE_MIN = 1100;
    const PALETTE = ['ink', 'paper', 'accent', 'shade', 'glow'];

    function own(o, k) {
        return o !== null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k);
    }

    function create(session) {
        const kit = SG.kit;
        const rootEl = session.root;
        const signal = session.signal;
        const packs = Object.create(null);
        let screen = 'boot';
        let overlay = null;
        let entries = [];
        let shelf = null;
        let menu = null;
        let play = null;
        let current = null;          // the element of the screen that is shown
        let bootT = null;
        let seq = 0;
        let seen = null;             // the key event the command line already passed to key()
        let disposed = false;
        let writer = null;

        // ---- root attributes --------------------------------------------------------------------

        function applyMotion() {
            const reduced = kit.reduced(session.settings);
            kit.attr(rootEl, 'data-sg-motion', reduced ? 'reduced' : 'full');
            if (session.stage) session.stage.setReduced(reduced);
        }

        function applyLook(entry, look) {
            if (!look) {
                ['data-sg-story', 'data-sg-type', 'data-sg-ornament'].forEach(function (n) { kit.attr(rootEl, n, null); });
                PALETTE.forEach(function (k) { rootEl.style.removeProperty('--sg-' + k); });
                return;
            }
            kit.attr(rootEl, 'data-sg-story', entry);
            kit.attr(rootEl, 'data-sg-type', look.type);
            kit.attr(rootEl, 'data-sg-ornament', look.ornament);
            PALETTE.forEach(function (k) { rootEl.style.setProperty('--sg-' + k, look.palette[k]); });
        }

        function show(name, el) {
            if (current && current.parentNode && current !== el) current.parentNode.removeChild(current);
            current = el;
            screen = name;
            kit.attr(rootEl, 'data-sg-screen', name);
        }

        function plainScreen(cls, text, button) {
            const el = kit.el('div', 'sg-screen ' + cls);
            const orn = kit.canvas(240, 22);
            orn.className = 'sg-orn';
            SG.stagePaint.ornament(orn, 'rule', SG.scene.look(null));
            el.appendChild(orn);
            el.appendChild(kit.el('p', 'sg-msg', text));
            if (button) {
                const b = kit.el('button', 'sg-btn sg-btn--primary', button.text);
                kit.attr(b, 'type', 'button');
                kit.on(b, 'click', button.act, signal);
                el.appendChild(b);
            }
            rootEl.appendChild(el);
            return el;
        }

        function showError(kind, text, button) {
            closeMenuNow();
            disposePlay();
            applyLook(null, null);
            show(kind === 'pack' ? 'error.pack' : 'error.boot', plainScreen('sg-error', text, button));
            const b = current.querySelector('button');
            if (b) b.focus();
        }

        // ---- boot and shelf ---------------------------------------------------------------------

        function cleanEntries(value) {
            const list = value && Array.isArray(value.stories) ? value.stories : [];
            const ok = list.filter(function (e) {
                return e && SG.util.isId(e.id) && Array.isArray(e.locales) && typeof e.sourceLocale === 'string' && (e.shelf === true || e.shelf === 'dev');
            });
            const real = ok.filter(function (e) { return e.shelf === true; });
            const showDev = !real.length || SG.save.dev(session.store);
            return ok.filter(function (e) { return e.shelf === true || showDev; }).sort(function (a, b) {
                return (a.order || 0) - (b.order || 0) || (a.id < b.id ? -1 : 1);
            });
        }

        function boot() {
            const mine = ++seq;
            closeMenuNow();
            disposePlay();
            applyLook(null, null);
            show('boot', plainScreen('sg-loading', ''));
            Promise.all([SG.i18n.loadUi(session.uiLocale, signal), SG.net.json(SG.net.paths.shelf(), { signal: signal })]).then(function (r) {
                if (disposed || mine !== seq) return;
                if (!r[0].ok) {
                    showError('boot', session.shell.t('desktop.aura_saga_load_failed'), null);
                    return;
                }
                session.chrome = r[0].table;
                session.T = bootT = SG.i18n.make({ chrome: r[0].table, lang: SG.i18n.lang(r[0].locale, {}, []) });
                entries = r[1].ok ? cleanEntries(r[1].value) : null;
                if (entries === null) {
                    showError('boot', bootT.t('app.failed'), { text: bootT.t('app.retry'), act: boot });
                    return;
                }
                toShelf();
            });
        }

        function toShelf() {
            seq += 1;
            closeMenuNow();
            disposePlay();
            applyLook(null, null);
            session.T = bootT;
            session.progress = SG.save.readProgress(session.store);
            if (shelf) shelf.dispose();
            shelf = SG.uiShelf.create(rootEl, session, { open: openStory, settings: function () { openMenu('settings'); } });
            const saves = {};
            entries.forEach(function (e) { saves[e.id] = SG.save.list(session.store, e.id); });
            const notes = [];
            if (!session.store.available) notes.push({ id: 'storage_off', text: bootT.t('app.storage_off') });
            if (entries.length && entries.every(function (e) { return e.shelf !== true; })) notes.push({ id: 'coming', text: bootT.t('shelf.coming') });
            shelf.render(entries, session.progress, saves, notes);
            show('shelf', shelf.el);
            shelf.focus();
        }

        // ---- loading a story --------------------------------------------------------------------

        function loadPack(entry) {
            if (own(packs, entry.id)) return Promise.resolve(packs[entry.id]);
            return Promise.all(PACK_FILES.map(function (f) {
                return SG.net.json(SG.net.paths.pack(entry.id, f), { signal: signal });
            })).then(function (res) {
                if (res.some(function (r) { return !r.ok; })) return null;
                const files = {};
                PACK_FILES.forEach(function (f, i) { files[f] = res[i].value; });
                const persons = {};
                Object.keys(files.people || {}).forEach(function (id) {
                    const ref = files.people[id] && files.people[id].ai;
                    if (typeof ref === 'string') persons[ref] = {};
                });
                files.ai = { persons: persons };
                try {
                    packs[entry.id] = SG.pack.build(files);
                } catch (err) {
                    return null;
                }
                return packs[entry.id];
            });
        }

        function newSeed() {
            let s = '';
            for (let i = 0; i < 8; i += 1) s += Math.floor(kit.random() * 36).toString(36);
            return s;
        }

        function openStory(storyId, mode) {
            const entry = entries.filter(function (e) { return e.id === storyId; })[0];
            if (!entry || disposed || screen === 'loading') return;
            const T = bootT;
            const names = entry.title && typeof entry.title === 'object' ? entry.title : {};
            const title = names[session.uiLocale] || names[entry.sourceLocale] || entry.id;
            const mine = ++seq;
            closeMenuNow();
            disposePlay();
            applyLook(null, null);
            session.T = T;
            show('loading', plainScreen('sg-loading', T.t('load.story', { title: title })));
            const locale = SG.i18n.storyLocale(entry, session.uiLocale);
            Promise.all([loadPack(entry), SG.i18n.loadStory(entry.id, locale, entry.sourceLocale, signal)]).then(function (r) {
                if (disposed || mine !== seq) return;
                if (!r[0]) {
                    showError('pack', T.t('load.pack_failed', { title: title }), { text: T.t('load.back'), act: toShelf });
                    return;
                }
                if (!r[1].ok) {
                    showError('pack', T.t('load.text_failed', { title: title }), { text: T.t('load.back'), act: toShelf });
                    return;
                }
                startPlay(entry, r[0], SG.i18n.lang(r[1].locale, r[1].ui, r[1].tables), mode);
            });
        }

        function startPlay(entry, pack, lang, mode) {
            let resume = null;
            if (mode === 'resume' || mode === '1' || mode === '2' || mode === '3') {
                const read = SG.save.read(session.store, pack, mode === 'resume' ? 'auto' : mode);
                // A save that cannot be read never starts a game: the first autosave would overwrite it.
                if (!read.ok) {
                    toShelf();
                    return;
                }
                if (read.ok) resume = read;
            }
            const look = SG.scene.look(pack);
            applyLook(entry.id, look);
            applyMotion();
            play = SG.flowPlay.create(session);
            show('play', null);
            play.start(pack, lang, { seed: newSeed(), resume: resume, assets: { art: Array.isArray(entry.art) ? entry.art : [], atlas: entry.atlas === true } });
            current = play.el;
            // The shelf is gone, so the focus is lost. When the command line could not take it, the root holds it so keys still arrive.
            if (!rootEl.contains(rootEl.ownerDocument.activeElement)) {
                kit.attr(rootEl, 'tabindex', '-1');
                rootEl.focus();
            }
        }

        function disposePlay() {
            if (!play) return;
            const p = play;
            play = null;
            p.dispose();
            session.pack = null;
        }

        // ---- menu -------------------------------------------------------------------------------

        function applySettings(patch) {
            session.settings = SG.prefs.cleanSettings(Object.assign({}, session.settings, patch));
            session.audio.setVolumes(session.settings);
            applyMotion();
            writer.set(patch);
        }

        function menuHandlers() {
            const storyId = function () { return session.pack ? session.pack.id : ''; };
            return {
                close: closeMenu,
                resume: closeMenu,
                slots: function () { return SG.save.list(session.store, storyId(), session.pack); },
                save: function (slot) { return play ? play.save(slot) : { ok: false, reason: 'slot' }; },
                load: function (slot) {
                    const id = storyId();
                    const read = SG.save.read(session.store, session.pack, slot);
                    if (!read.ok) return read;
                    closeMenuNow();
                    openStory(id, slot);
                },
                restart: function () {
                    const id = storyId();
                    closeMenuNow();
                    openStory(id, 'new');
                },
                shelf: function () {
                    closeMenuNow();
                    toShelf();
                },
                settings: function () { return session.settings; },
                setSetting: applySettings,
                help: function () { return [1, 2, 3].map(function (n) { return session.T.p('help.' + n); }); }
            };
        }

        function openMenu(page) {
            if (disposed || (screen !== 'play' && screen !== 'shelf')) return;
            const inPlay = screen === 'play' && !!play;
            if (!menu) {
                menu = SG.uiMenu.create(rootEl, session, menuHandlers());
                overlay = 'menu';
                if (inPlay) {
                    play.pause();
                    play.autosave('forced');
                }
                if (session.audio) session.audio.sfx('menu_open');
            }
            menu.open(inPlay ? page : 'settings', { from: inPlay ? 'play' : 'shelf' });
        }

        function closeMenuNow() {
            if (!menu) return false;
            menu.dispose();
            menu = null;
            overlay = null;
            return true;
        }

        function closeMenu() {
            if (!closeMenuNow()) return;
            if (session.audio) session.audio.sfx('menu_close');
            if (screen === 'play' && play) play.resume();
            else if (shelf) shelf.focus();
        }

        // ---- keys -------------------------------------------------------------------------------

        function menuKey(ev) {
            const k = ev.key;
            if (k === 'Escape') menu.back();
            else if (k === 'Enter') menu.activate();
            else if (k === 'ArrowUp' || k === 'ArrowDown') menu.move(k === 'ArrowUp' ? -1 : 1);
            else if (k === 'ArrowLeft' || k === 'ArrowRight') menu.adjust(k === 'ArrowLeft' ? -1 : 1);
            else return false;
            return true;
        }

        function shelfKey(ev) {
            const k = ev.key;
            if (k === 'ArrowLeft' || k === 'ArrowRight') shelf.move(k === 'ArrowLeft' ? -1 : 1);
            else if ((k === 'Enter' || k === ' ') && ev.target && ev.target.classList && ev.target.classList.contains('sg-cover')) shelf.activate();
            else return false;
            return true;
        }

        function key(ev) {
            if (disposed || !ev) return false;
            let handled = false;
            if (overlay === 'menu') handled = menuKey(ev);
            else if (screen === 'shelf') handled = shelfKey(ev);
            else if (screen === 'error.pack' && ev.key === 'Escape') {
                toShelf();
                handled = true;
            } else if (screen === 'play' && play) handled = play.key(ev);
            if (handled && typeof ev.preventDefault === 'function') ev.preventDefault();
            return handled;
        }

        const flow = {
            boot: boot,
            screen: function () { return screen; },
            overlay: function () { return overlay; },
            key: key,
            // The command line reports each key first; the same event is skipped when it reaches the root listener.
            inputKey: function (ev) {
                seen = ev;
                return key(ev);
            },
            openStory: openStory,
            openMenu: openMenu,
            closeMenu: closeMenu,
            toShelf: toShelf,
            play: function () { return play; },
            flushAutosave: function () {
                if (writer) writer.flush();
                if (play) play.autosave('now');
            },
            snapshot: function () {
                const p = play ? play.snapshot() : null;
                return {
                    screen: screen === 'error.pack' || screen === 'error.boot' ? 'error' : screen,
                    mode: p ? p.mode : null,
                    storyId: p ? p.storyId : null,
                    placeId: p ? p.placeId : null,
                    turns: p ? p.turns : 0,
                    frames: session.stage ? session.stage.frames() : 0,
                    queueBusy: p ? p.queueBusy : false,
                    saveStatus: !session.store.available ? 'off' : (session.saveStatus || 'none'),
                    meterIds: p ? p.meterIds : []
                };
            },
            dispose: function () {
                if (disposed) return;
                if (writer) writer.flush();
                disposePlay();
                disposed = true;
                closeMenuNow();
                if (shelf) shelf.dispose();
                shelf = null;
            }
        };

        writer = SG.save.settingsWriter(session.store, {
            onResult: function (res) {
                session.settings = res.settings;
                session.audio.setVolumes(res.settings);
                applyMotion();
            }
        });
        kit.attr(rootEl, 'data-sg-layout', 'wide');
        applyMotion();
        kit.on(rootEl, 'pointerdown', function () { session.audio.unlock(); }, signal);
        kit.on(rootEl, 'keydown', function (ev) {
            session.audio.unlock();
            if (ev === seen) return;
            key(ev);
        }, signal);
        kit.observeSize(rootEl, function (w) { kit.attr(rootEl, 'data-sg-layout', w >= WIDE_MIN ? 'wide' : 'narrow'); }, signal);
        kit.onMotion(applyMotion, signal);
        kit.watchActive(session.shell, rootEl, function (active) {
            session.audio.setActive(active);
            if (!active && play) play.autosave('now');
        }, signal);
        return flow;
    }

    SG.flow = { create: create };
})(typeof window !== 'undefined' ? window : globalThis);
```

- [ ] **Step 8: Write `app.js`: the desktop entry**

File: `ui/js/desktop/apps/aura-saga/app.js`

```js
/* AuraSaga app: desktop entry, sessions per window and debug snapshot. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};
    const sessions = Object.create(null);

    function own(o, k) {
        return o !== null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k);
    }

    function dispose(windowId) {
        const key = String(windowId);
        if (!own(sessions, key)) return;
        const session = sessions[key];
        delete sessions[key];
        session.disposed = true;
        session.flow.dispose();
        session.audio.dispose();
        session.controller.abort();
        if (session.root.parentNode) session.root.parentNode.removeChild(session.root);
    }

    // One session per window: the store, the settings and the audio belong to the window, not to the story.
    function render(host, windowId, shell) {
        const kit = SG.kit;
        const key = String(windowId);
        dispose(key);
        kit.clear(host);
        const rootEl = kit.el('div', 'sg-app');
        kit.attr(rootEl, 'data-sg-screen', 'boot');
        host.appendChild(rootEl);
        const controller = new AbortController();
        const store = SG.save.open();
        const session = {
            windowId: key, shell: shell, root: rootEl, signal: controller.signal, controller: controller, store: store,
            settings: SG.save.readSettings(store), progress: SG.save.readProgress(store), uiLocale: SG.i18n.pickLocale(shell),
            T: null, chrome: {}, audio: null, stage: null, flow: null, disposed: false, pack: null, look: null, saveStatus: 'none'
        };
        session.audio = SG.audio.create(session);
        session.flow = SG.flow.create(session);
        sessions[key] = session;
        if (shell && typeof shell.setWindowBeforeClose === 'function') {
            shell.setWindowBeforeClose(key, function () {
                session.flow.flushAutosave();
                return true;
            });
        }
        session.flow.boot();
    }

    // The snapshot of one window (the only or the last one when no id is given).
    function snapshot(windowId) {
        const ids = Object.keys(sessions);
        const key = windowId === undefined ? ids[ids.length - 1] : String(windowId);
        return key !== undefined && own(sessions, key) ? sessions[key].flow.snapshot() : null;
    }

    root.AuraSagaApp = { render: render, dispose: dispose, debug: { snapshot: snapshot } };
})(typeof window !== 'undefined' ? window : globalThis);
```

- [ ] **Step 9: Run the suite and see it pass**

Run: `node scripts/test-aura-saga-flow.mjs`

Expected: exit code 0 and 10 lines that start with `PASS`.

- [ ] **Step 10: Run the repository's static key lint and see it name this folder**

`TestFrontend_StaticI18nKeysExistInEnglishBundle` in `ui/i18n_lint_test.go` reads every `t('a.b')` call under `ui/js` as a key of the merged English table. The chrome modules of this task call `T.t('shelf.begin')`, which stands for `saga.ui.shelf.begin`, so the lint reports each of them as missing. The lint may also list keys of other apps; those are not part of this plan, which is why the command filters for this folder and turns the result round: exit code 0 means the lint names no file of this folder.

Run: `! go test ./ui -run '^TestFrontend_StaticI18nKeysExistInEnglishBundle$' -count=1 2>&1 | grep "apps/aura-saga/"`

Expected: FAIL (exit code not 0). The command prints the short keys of `ui-shelf.js`, `ui-menu.js` and `flow.js` (for example `shelf.begin`) and ends with exit code 1, because `grep` found them.

- [ ] **Step 11: Exempt the folder from that lint**

One entry in the `skipDirs` map of that one test. The folder keeps a stricter check of its own: `TestAuraSagaLiteralTextKeysExist` (Task 11) looks up every literal key of `T.t`, `T.p` and `T.line` in `ui/lang/aura-saga/en.json`. Impact check for the edited test function: no callers (a Go test is run by `go test` only; a text search finds its name in documents only). The file is shared with every other app: change nothing else in it. Apply the diff with `git apply` (save the block to a file outside the repository first). If it does not apply because the file has changed since this plan was written, make the same edits by hand.

```diff
diff --git a/ui/i18n_lint_test.go b/ui/i18n_lint_test.go
index 0df36a60f..a78899e83 100644
--- a/ui/i18n_lint_test.go
+++ b/ui/i18n_lint_test.go
@@ -453,6 +453,8 @@ func TestFrontend_StaticI18nKeysExistInEnglishBundle(t *testing.T) {
 		"vendor":     true,
 		"codemirror": true,
 		"monaco":     true,
+		// AuraSaga resolves its short keys under saga.ui. and is checked by TestAuraSagaLiteralTextKeysExist.
+		"aura-saga": true,
 	}
 	skipFiles := map[string]bool{
 		filepath.ToSlash(filepath.Join("js", "chat", "bundles", "chat-vendor.bundle.js")): true,
```

- [ ] **Step 12: Run the filtered lint again**

Run: `! go test ./ui -run '^TestFrontend_StaticI18nKeysExistInEnglishBundle$' -count=1 2>&1 | grep "apps/aura-saga/"`

Expected: exit code 0. It prints nothing.

- [ ] **Step 13: Run the whole AuraSaga chain and the Go guards**

Run: `npm run test:aura-saga`

Expected: exit code 0 and 295 lines that start with `PASS`.

Run: `go test ./ui -run "(?i)(AuraSaga)" -count=1`

Expected: exit code 0. The output ends with a line that starts with `ok` and names `aurago/ui`.

- [ ] **Step 14: Commit**

Run the graph check of section 0 first. `git diff --cached --name-only` must list only files of this task.

```bash
git add ui/js/desktop/apps/aura-saga/ui-shelf.js ui/js/desktop/apps/aura-saga/ui-menu.js ui/js/desktop/apps/aura-saga/flow-queue.js ui/js/desktop/apps/aura-saga/flow-play.js ui/js/desktop/apps/aura-saga/flow.js ui/js/desktop/apps/aura-saga/app.js scripts/test-aura-saga-flow.mjs ui/i18n_lint_test.go
git diff --cached --name-only
git commit -m "feat(aura-saga): shelf, menu and the play flow" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>" -- ui/js/desktop/apps/aura-saga/ui-shelf.js ui/js/desktop/apps/aura-saga/ui-menu.js ui/js/desktop/apps/aura-saga/flow-queue.js ui/js/desktop/apps/aura-saga/flow-play.js ui/js/desktop/apps/aura-saga/flow.js ui/js/desktop/apps/aura-saga/app.js scripts/test-aura-saga-flow.mjs ui/i18n_lint_test.go
```
