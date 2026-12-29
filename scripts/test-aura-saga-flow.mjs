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
const TABLE = readJson('ui/3d/aura-saga/v1/probe/text/de.json');
const SHELF_FILE = readJson('ui/3d/aura-saga/v1/shelf.json');
// the suite drives the dev interim: the probe alone on the shelf (a public story hides it)
const SHELF = Object.assign({}, SHELF_FILE, { stories: SHELF_FILE.stories.filter((e) => e.id === 'probe') });
const FILES = readPackFiles(DIR);

function setup(opts) {
    const env = loadApp(NEED, Object.assign({ language: 'en' }, opts));
    env.json('/3d/aura-saga/v1/shelf.json', SHELF);
    Object.keys(FILES).forEach((name) => { if (name !== 'ai') env.json('/3d/aura-saga/v1/probe/' + name + '.json', FILES[name]); });
    env.json('/lang/aura-saga/en.json', EN);
    env.json('/lang/aura-saga/de.json', DE);
    env.json('/3d/aura-saga/v1/probe/text/de.json', TABLE);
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

await check('shelf cover: paint first, art once loaded, paint on a failure', async () => {
    const shelfWith = (art) => Object.assign({}, SHELF, { stories: SHELF.stories.map((e) => (e.id === 'probe' ? Object.assign({}, e, { art, atlas: false }) : e)) });
    const coverUrl = '/3d/aura-saga/v1/probe/art/cover.webp';
    const good = setup();
    good.env.json('/3d/aura-saga/v1/shelf.json', shelfWith(['cover']));
    good.env.images.set(coverUrl, { w: 1600, h: 900 });
    await open(good);
    assert.equal(good.env.byData(rootOf(good), 'story', 'probe').getAttribute('data-sg-cover'), 'art');
    const canvas = good.env.find(good.env.byData(rootOf(good), 'story', 'probe'), 'sg-cover-art');
    assert.ok(canvas.getContext('2d').images.some((a) => a[0] && a[0].naturalWidth === 1600), 'the picture is drawn on the cover');
    good.app.dispose('w1');
    const bad = setup();
    bad.env.json('/3d/aura-saga/v1/shelf.json', shelfWith(['cover']));
    bad.env.images.set(coverUrl, { error: true });
    await open(bad);
    assert.equal(bad.env.byData(rootOf(bad), 'story', 'probe').getAttribute('data-sg-cover'), 'paint');
    bad.app.dispose('w1');
    const none = setup();
    none.env.json('/3d/aura-saga/v1/shelf.json', shelfWith([]));
    await open(none);
    assert.equal(none.env.byData(rootOf(none), 'story', 'probe').getAttribute('data-sg-cover'), 'paint', 'no cover listed: no request');
    assert.equal(none.env.images.requests.length, 0);
    none.app.dispose('w1');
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
    assert.deepEqual(Object.keys(s).sort(), ['art', 'frames', 'meterIds', 'mode', 'music', 'placeId', 'queueBusy', 'saveStatus', 'screen', 'storyId', 'turns'].sort());
    assert.deepEqual(Object.keys(s.art).sort(), ['drawn', 'picture', 'pictureDrawn', 'sheets']);
    assert.deepEqual(Object.keys(s.music).sort(), ['id', 'kind', 'status']);
    assert.equal(s.mode, 'explore');
    assert.equal(s.placeId, 'steg');
    assert.deepEqual(plain(s.meterIds), ['watches', 'tide', 'helfer']);
    // crossing the width limit re-marks the tabs: no tab is selected in the narrow layout until the drawer opens
    const tabsOf = () => ctx.env.findAll(root, 'sg-tab');
    assert.equal(tabsOf()[0].getAttribute('aria-selected'), 'true', 'wide: the first tab is selected');
    ctx.env.resize(root, 800, 600);
    assert.equal(root.getAttribute('data-sg-layout'), 'narrow');
    assert.ok(tabsOf().every((t) => t.getAttribute('aria-selected') === 'false'), 'narrow: the tabs are re-marked');
    ctx.env.resize(root, 1280, 800);
    assert.equal(root.getAttribute('data-sg-layout'), 'wide');
    assert.equal(tabsOf()[0].getAttribute('aria-selected'), 'true', 'wide again: the first tab is selected');
    ctx.app.dispose('w1');
    // another window is active: neither the start of the story nor the end of the typing takes the keyboard
    const other = setup();
    other.env.setActive(false);
    let flow = null;
    const make = other.SG.flow.create;
    other.SG.flow.create = (session) => { flow = make(session); return flow; };
    await open(other);
    other.env.click(other.env.find(other.host, 'sg-btn--primary'));
    await other.env.settle();
    const away = () => {
        const a = other.env.document.activeElement;
        return a !== field(other) && !rootOf(other).contains(a);
    };
    assert.ok(away(), 'the story start leaves the keyboard alone');
    await idle(other);
    assert.ok(away(), 'the end of the typing leaves the keyboard alone');
    assert.equal(flow.canFocus(), false);
    other.env.setActive(true);
    assert.equal(flow.canFocus(), true);
    flow.play().resume();
    assert.equal(other.env.document.activeElement, field(other), 'resume focuses the command line again');
    other.app.dispose('w1');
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

// Records what the play flow tells the stage: meters first (start and resume), updates at every render step.
function spyStage(ctx) {
    const log = [];
    const make = ctx.SG.stage.create;
    ctx.SG.stage.create = (...a) => {
        const st = make(...a);
        const setMeter = st.setMeter;
        const update = st.update;
        const show = st.show;
        st.setMeter = (id, v) => { log.push('meter:' + id + '=' + v); return setMeter(id, v); };
        st.update = (scene) => { log.push('update:' + scene.place); return update(scene); };
        st.show = (scene, o) => { log.push('show:' + scene.place); return show(scene, o); };
        return st;
    };
    return log;
}

await check('meters reach the stage at start and resume; render steps update the stage', async () => {
    const ctx = setup();
    const log = spyStage(ctx);
    await begin(ctx);
    const first = log.findIndex((e) => !e.startsWith('meter:'));
    assert.ok(first >= 3, 'every meter is fed before the first show or update: ' + log.slice(0, 6).join(','));
    assert.deepEqual(log.slice(0, 3).map((e) => e.split(':')[1].split('=')[0]).sort(), ['helfer', 'tide', 'watches']);
    await say(ctx, 'gehe zu Fährhaus');
    assert.equal(log.filter((e) => e === 'update:haus').length > 0, true, 'the render step updates the stage with the new place');
    await say(ctx, 'Warten');
    ctx.env.advance(3000);
    await ctx.env.settle(4);
    ctx.app.dispose('w1');
    ctx.host.replaceChildren();
    log.length = 0;
    await open(ctx);
    const resume = ctx.env.byData(rootOf(ctx), 'act', 'resume');
    assert.ok(resume, 'the autosave offers Resume');
    ctx.env.click(resume);
    await ctx.env.settle();
    assert.ok(log.length >= 3 && log.slice(0, 3).every((e) => e.startsWith('meter:')), 'resume feeds the meters first: ' + log.slice(0, 5).join(','));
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
    let flow = null;
    const make = ctx.SG.flow.create;
    ctx.SG.flow.create = (session) => { flow = make(session); return flow; };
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
    assert.equal(flow.canFocus(), false, 'no focus for the command line under the menu');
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

await check('a click still writing when the menu opens cannot move the player or change a save', async () => {
    const c = setup();
    await begin(c);
    c.env.click(c.env.byData(rootOf(c), 'dir', 'n'));
    c.env.advance(60);
    assert.ok(field(c).value, 'the compass sentence is being written');
    c.env.pressKey(field(c), 'Escape');
    c.env.advance(300);
    await c.env.settle();
    assert.ok(menuOf(c));
    assert.equal(snap(c).turns, 0);
    assert.equal(field(c).value, '');
    c.env.click(c.env.findAll(menuOf(c), 'sg-menu-item')[1]);
    c.env.click(c.env.byData(menuOf(c), 'slot', '1'));
    const saved = JSON.parse(c.env.storage.get(slotKey('1'))).state;
    assert.deepEqual([saved.place, saved.turns], ['steg', 0]);
    c.app.dispose('w1');
});

await check('pausing a fade cancels buffered Enter but keeps the typed draft, even after a quick resume', async () => {
    for (const resumeEarly of [false, true]) {
        const c = setup();
        await begin(c);
        c.env.typeText(field(c), 'gehe zu Fährhaus');
        c.env.pressKey(field(c), 'Enter');
        c.env.advance(50);
        assert.equal(c.env.find(c.host, 'sg-cmd').getAttribute('data-sg-locked'), '1');
        c.env.typeText(field(c), 'gehe zu Steg');
        c.env.pressKey(field(c), 'Enter');
        c.env.click(c.env.find(c.host, 'sg-hud-menu'));
        const resume = () => c.env.pressKey(c.env.find(menuOf(c), 'sg-menu-item'), 'Escape');
        if (resumeEarly) resume();
        c.env.advance(800);
        await c.env.settle();
        assert.equal(snap(c).turns, 1);
        if (!resumeEarly) resume();
        await idle(c);
        assert.equal(snap(c).placeId, 'haus');
        assert.equal(field(c).value, 'gehe zu Steg');
        c.env.pressKey(field(c), 'Enter');
        await idle(c);
        assert.equal(snap(c).placeId, 'steg');
        c.app.dispose('w1');
    }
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
    assert.ok(snap(ctx).queueBusy);
    const lastTurn = snap(ctx).turns;
    ctx.env.typeText(field(ctx), 'quuxzzx');
    ctx.env.pressKey(field(ctx), 'Enter');
    await idle(ctx);
    assert.equal(snap(ctx).mode, 'ending');
    assert.equal(snap(ctx).turns, lastTurn);
    assert.ok(!logText(ctx).includes('quuxzzx'));
    assert.ok(!logText(ctx).includes(DE['saga.ui.parse.hint']));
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
    assert.equal(ctx.env.pendingTimers(), 0, 'no timer is pending right after the dispose');
    assert.equal(ctx.env.pendingFrames(), 0, 'no frame is requested');
    assert.equal(snap(ctx), null);
    assert.equal(ctx.env.find(ctx.host, 'sg-app'), null);
    await ctx.env.settle();
    assert.equal(ctx.env.pendingTimers(), 0);
});

summary();
