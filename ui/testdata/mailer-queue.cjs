const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.resolve(__dirname, '../js/desktop/apps/mailer-queue.js'), 'utf8');
const context = { window: {}, setTimeout, clearTimeout };
vm.createContext(context);
vm.runInContext(source, context);
const { create, WINDOW_MS, DELAYED } = context.window.MailerQueue;

// Arrays made inside the vm realm have another prototype, so compare plain copies.
const same = (actual, expected, message) => assert.deepStrictEqual(JSON.parse(JSON.stringify(actual)), expected, message);
const tick = () => new Promise(resolve => setImmediate(resolve));

function clock() {
    let time = 1000, next = 1;
    const timers = new Map();
    return {
        now: () => time,
        setTimer(run, ms) { const id = next++; timers.set(id, { run, at: time + ms }); return id; },
        clearTimer(id) { timers.delete(id); },
        async advance(ms) {
            const end = time + ms;
            for (;;) {
                const due = [...timers].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
                if (!due) break;
                timers.delete(due[0]);
                time = due[1].at;
                due[1].run();
                await tick();
            }
            time = end;
            await tick();
        }
    };
}

function rig(options = {}) {
    const time = clock();
    const log = { sent: [], unloaded: [], left: [], back: [], shown: [], hidden: 0, settled: [], errors: [] };
    const pending = [];
    const hooks = {
        send(id, action) {
            log.sent.push({ id, action: JSON.parse(JSON.stringify(action)) });
            if (options.manual) return new Promise((resolve, reject) => pending.push({ id, resolve, reject }));
            const error = options.fail && options.fail(id, action);
            return error ? Promise.reject(error) : Promise.resolve({ ok: true });
        },
        unload: (id, action) => log.unloaded.push({ id, action: action.action }),
        leave: (batch, entries) => log.left.push(entries.map(e => e.id)),
        back: (batch, entries) => log.back.push(entries.map(e => e.id)),
        show: batch => log.shown.push({ kind: batch.kind, count: batch.entries.length, paused: batch.paused, left: batch.left }),
        hide: () => { log.hidden++; },
        settled: (batch, failed) => log.settled.push({ batch, failed: failed.map(f => f.entry.id), entries: failed.map(f => f.entry) })
    };
    const queue = create(Object.assign(hooks, { now: time.now, setTimer: time.setTimer, clearTimer: time.clearTimer, report: error => log.errors.push(error) }, options.deps || {}));
    const ids = list => list.map(x => x.id);
    // Answers pending requests until none is left, also those started by the answers.
    const answer = async (how = () => null) => {
        while (pending.length) {
            const request = pending.shift();
            const error = how(request.id);
            if (error) request.reject(error); else request.resolve({ ok: true });
            await tick();
        }
    };
    return { queue, time, log, pending, answer, sentIds: () => ids(log.sent) };
}

const mail = id => ({ id, unread: true, folder_id: 'inbox' });
const mails = (...ids) => ids.map(mail);
const leaves = () => true;
const shownIds = (queue, ids, since = queue.mark()) => queue.filter(mails(...ids), since, leaves).rows.map(r => r.id);

const cases = [];
const test = (name, run) => cases.push({ name, run });

test('sent after 6 s and not before', async () => {
    const r = rig();
    assert.equal(WINDOW_MS, 6000);
    assert.ok(DELAYED.has('archive') && !DELAYED.has('delete'));
    r.queue.enqueue('archive', mails('a'));
    same(r.log.left, [['a']]);
    await r.time.advance(5999);
    same(r.sentIds(), []);
    assert.equal(r.queue.isDirty(), true);
    await r.time.advance(1);
    same(r.log.sent, [{ id: 'a', action: { action: 'archive' } }]);
    assert.equal(r.log.settled.length, 1);
    assert.equal(r.log.hidden, 1);
    assert.equal(r.queue.isDirty(), false);
});

test('same action joins and restarts the window', async () => {
    const r = rig();
    r.queue.enqueue('archive', mails('a'));
    await r.time.advance(4000);
    r.queue.enqueue('archive', mails('b', 'c'));
    assert.equal(r.log.shown.at(-1).count, 3);
    await r.time.advance(5999);
    same(r.sentIds(), []);
    await r.time.advance(1);
    same(r.sentIds(), ['a', 'b', 'c']);
    assert.equal(r.log.settled.length, 1);
});

test('another action commits the previous one first', async () => {
    const r = rig();
    r.queue.enqueue('archive', mails('a'));
    r.queue.enqueue('trash', mails('b'));
    await tick();
    same(r.sentIds(), ['a']);
    r.queue.enqueue('move', mails('c'), { destination_folder_id: 'x' });
    r.queue.enqueue('move', mails('d'), { destination_folder_id: 'y' });
    await tick();
    same(r.log.sent.map(s => [s.id, s.action.action, s.action.destination_folder_id || '']), [['a', 'archive', ''], ['b', 'trash', ''], ['c', 'move', 'x']]);
});

test('pause keeps the mail, resume gives at least 1.2 s', async () => {
    const r = rig();
    r.queue.enqueue('archive', mails('a'));
    await r.time.advance(5800);
    r.queue.pause('pointer');
    r.queue.pause('focus');
    assert.equal(r.log.shown.at(-1).paused, true);
    await r.time.advance(60000);
    r.queue.resume('pointer');
    await r.time.advance(60000);
    same(r.sentIds(), [], 'one reason is still holding');
    r.queue.resume('focus');
    await r.time.advance(1199);
    same(r.sentIds(), []);
    await r.time.advance(1);
    same(r.sentIds(), ['a']);
});

test('hiding under the pointer does not block the next batch', async () => {
    const r = rig();
    r.queue.enqueue('archive', mails('a'));
    r.queue.pause('pointer');
    r.queue.enqueue('trash', mails('b'));          // no pointerleave ever arrives
    await r.time.advance(6000);
    same(r.sentIds(), ['a', 'b']);
    r.queue.pause('pointer');                      // a toast that is already gone
    r.queue.enqueue('archive', mails('c'));
    await r.time.advance(6000);
    same(r.sentIds(), ['a', 'b', 'c']);
});

test('undo sends nothing and brings the rows back', async () => {
    const r = rig();
    r.queue.enqueue('archive', mails('a', 'b'));
    same(shownIds(r.queue, ['a', 'b', 'c']), ['c']);
    assert.equal(r.queue.undo(), true);
    await r.time.advance(60000);
    same(r.sentIds(), []);
    same(r.log.back, [['a', 'b']]);
    same(shownIds(r.queue, ['a', 'b', 'c']), ['a', 'b', 'c']);
});

test('undo after commit returns false and changes nothing', async () => {
    const r = rig();
    r.queue.enqueue('archive', mails('a'));
    await r.time.advance(6000);
    assert.equal(r.queue.undo(), false);
    same(r.log.back, []);
    same(r.sentIds(), ['a']);
});

test('a late list answer does not bring a row back, a later one shows the truth', async () => {
    const r = rig({ manual: true });
    r.queue.enqueue('archive', mails('a'));
    const early = r.queue.mark();                  // list requested while the action waits
    await r.time.advance(6000);
    const flying = r.queue.mark();
    same(shownIds(r.queue, ['a', 'b'], early), ['b']);
    await r.answer();
    same(shownIds(r.queue, ['a', 'b'], early), ['b'], 'answer older than the confirmation');
    same(shownIds(r.queue, ['a', 'b'], flying), ['b']);
    same(shownIds(r.queue, ['a', 'b']), ['a', 'b'], 'the server says it is there');
    assert.equal(r.queue.outstanding(early).length, 1);
    assert.equal(r.queue.outstanding(r.queue.mark()).length, 0);
});

test('refusal and partial action are reported once and never repeated by themselves', async () => {
    const partial = Object.assign(new Error('partial_action'), { status: 409 });
    const r = rig({ fail: id => id === 'a' ? new Error('refused') : id === 'b' ? partial : null });
    r.queue.enqueue('trash', mails('a', 'b', 'c'));
    await r.time.advance(6000);
    same(shownIds(r.queue, ['a', 'b', 'c'], 0), ['a', 'b'], 'refused rows are visible again, the moved one stays gone');
    await r.time.advance(600000);
    same(r.sentIds(), ['a', 'b', 'c']);
    assert.equal(r.log.settled.length, 1);
    same(r.log.settled[0].failed.sort(), ['a', 'b']);
});

test('retry repeats a failure once, only on request', async () => {
    let broken = true;
    const r = rig({ fail: () => broken ? new Error('refused') : null });
    r.queue.enqueue('archive', mails('a'));
    await r.time.advance(6000);
    broken = false;
    const { batch, entries } = r.log.settled[0];
    r.queue.retry(batch, entries);
    r.queue.retry(batch, entries);                 // a second click
    await tick();
    r.queue.retry(batch, entries);                 // and one after the answer
    await tick();
    same(r.sentIds(), ['a', 'a']);
});

test('retry is void once the mail had a newer action', async () => {
    const r = rig({ fail: (id, action) => action.action === 'trash' ? new Error('refused') : null });
    r.queue.enqueue('trash', mails('a'));
    await r.time.advance(6000);
    const { batch, entries } = r.log.settled[0];
    r.queue.enqueue('archive', mails('a'));
    await r.time.advance(6000);
    r.queue.retry(batch, entries);
    await tick();
    same(r.log.sent.map(s => s.action.action), ['trash', 'archive']);
});

test('flushUnload sends each mail exactly once, also in the middle of 10', async () => {
    const r = rig({ manual: true });
    const ten = Array.from({ length: 10 }, (_, i) => 'm' + i);
    r.queue.enqueue('archive', mails(...ten));
    await r.time.advance(6000);
    assert.equal(r.log.sent.length, 4);
    r.queue.flushUnload();
    r.queue.flushUnload();
    await r.answer();
    const all = r.sentIds().concat(r.log.unloaded.map(u => u.id));
    same(all.sort(), ten.slice().sort());
});

test('flushUnload sends what still waits', async () => {
    const r = rig();
    r.queue.enqueue('archive', mails('a', 'b'));
    r.queue.flushUnload();
    await r.time.advance(60000);
    same(r.log.unloaded, [{ id: 'a', action: 'archive' }, { id: 'b', action: 'archive' }]);
    same(r.sentIds(), []);
});

test('flushUnload then pageshow: reset shows the server rows and the queue works again', async () => {
    const r = rig({ manual: true });
    r.queue.enqueue('archive', mails('a', 'b', 'c', 'd', 'e'));
    await r.time.advance(6000);
    r.queue.enqueue('trash', mails('f'));
    r.queue.flushUnload();
    r.queue.reset();
    same(shownIds(r.queue, ['a', 'e', 'f']), ['a', 'e', 'f']);
    r.queue.enqueue('trash', mails('a'));
    await r.answer();
    await r.time.advance(6000);
    await r.answer();
    assert.equal(r.sentIds().filter(id => id === 'a').length, 2);
    assert.equal(r.sentIds().filter(id => id === 'e').length, 0);
});

test('commit all pushes out the groups that still wait their turn', async () => {
    const r = rig({ manual: true });
    const ten = Array.from({ length: 10 }, (_, i) => 'm' + i);
    r.queue.enqueue('archive', mails(...ten));
    await r.time.advance(6000);
    assert.equal(r.log.sent.length, 4);
    r.queue.commit({ all: true });                 // the phone hides the page
    assert.equal(r.log.sent.length, 10);
    await r.answer();
    same(r.sentIds().sort(), ten.slice().sort());
    assert.equal(r.log.settled.length, 1);
});

test('dispose still sends and refuses new work', async () => {
    const r = rig({ manual: true });
    r.queue.enqueue('archive', mails('a', 'b', 'c', 'd', 'e'));
    let done = false;
    r.queue.dispose().then(() => { done = true; });
    assert.equal(r.queue.enqueue('archive', mails('z')), null);
    await tick();
    assert.equal(done, false);
    await r.answer();
    same(r.sentIds(), ['a', 'b', 'c', 'd', 'e']);
    assert.equal(done, true);
});

test('a second action on a waiting mail replaces the first', async () => {
    const r = rig();
    r.queue.enqueue('archive', mails('a', 'b'));
    r.queue.enqueue('trash', mails('a'));
    await tick();
    same(r.sentIds(), ['b'], 'the rest of the first batch is committed');
    await r.time.advance(6000);
    same(r.log.sent.map(s => [s.id, s.action.action]), [['b', 'archive'], ['a', 'trash']]);
});

test('delete replaces a waiting action and is sent at once', async () => {
    const r = rig();
    r.queue.enqueue('archive', mails('a'));
    await r.queue.dispatch('delete', mails('a'));
    same(r.log.sent.map(s => [s.id, s.action.action]), [['a', 'delete']]);
    await r.time.advance(60000);
    assert.equal(r.log.sent.length, 1);
});

test('the same mail twice in one call is sent once', async () => {
    const r = rig();
    r.queue.enqueue('archive', mails('a', 'a'));
    await r.time.advance(6000);
    await r.queue.dispatch('delete', mails('b', 'b'));
    same(r.sentIds(), ['a', 'b']);
});

test('a batch that joins while the first group flies', async () => {
    const r = rig({ manual: true });
    r.queue.enqueue('archive', mails('a', 'b', 'c', 'd', 'e', 'f'));
    await r.time.advance(6000);
    assert.equal(r.log.sent.length, 4);
    r.queue.enqueue('archive', mails('g'));
    await r.time.advance(6000);
    await r.answer();
    same(r.sentIds().sort(), ['a', 'b', 'c', 'd', 'e', 'f', 'g']);
    assert.equal(r.log.settled.length, 2);
});

test('an action on a mail whose request is flying is refused', async () => {
    const r = rig({ manual: true });
    r.queue.enqueue('archive', mails('a'));
    await r.time.advance(6000);
    assert.equal(r.queue.enqueue('trash', mails('a')), null);
    assert.equal(r.queue.enqueue('archive', mails('a')), null);
    assert.equal(await r.queue.dispatch('delete', mails('a')), null);
    assert.equal(r.queue.pendingKind('a'), 'archive');
    assert.equal(r.queue.busy('a'), true);
    await r.answer();
    assert.equal(r.queue.busy('a'), false);
    await r.time.advance(60000);
    same(r.sentIds(), ['a']);
});

test('archived, undone, archived again', async () => {
    const r = rig();
    r.queue.enqueue('archive', mails('a'));
    r.queue.undo();
    r.queue.enqueue('archive', mails('a'));
    same(shownIds(r.queue, ['a']), []);
    await r.time.advance(6000);
    same(r.sentIds(), ['a']);
    r.queue.enqueue('archive', mails('a'));       // it came back with a new message
    await r.time.advance(6000);
    same(r.sentIds(), ['a', 'a']);
});

test('undo of a second action keeps the confirmation of the first', async () => {
    const r = rig();
    const stale = r.queue.mark();
    r.queue.enqueue('archive', mails('a'));
    await r.time.advance(6000);
    r.queue.enqueue('trash', mails('a'));
    r.queue.undo();
    same(shownIds(r.queue, ['a'], stale), []);
});

test('offer then a new delayed action', async () => {
    const r = rig();
    let reverted = 0;
    r.queue.offer('star', mails('a', 'b'), () => reverted++);
    assert.equal(r.queue.isDirty(), false);
    r.queue.enqueue('archive', mails('a'));
    await r.time.advance(6000);
    same(r.sentIds(), ['a']);
    assert.equal(reverted, 0);
    assert.equal(r.queue.undo(), false);
});

test('a late answer to a star change does not end a newer undo window', async () => {
    const r = rig();
    let reverted = 0;
    const turn = r.queue.begin();                  // the star requests start
    r.queue.enqueue('archive', mails('c'));        // the user goes on
    r.queue.offer('star', mails('a', 'b'), () => reverted++, { turn });
    r.queue.offer('star', mails('a'), () => reverted++, { quiet: true, turn });
    same(r.sentIds(), [], 'the archive still waits');
    r.queue.undo();
    assert.equal(reverted, 0);
    same(r.log.back, [['c']]);
    assert.equal(r.queue.undo(), false);
});

test('quiet change is undone by Z for 30 s only', async () => {
    const r = rig();
    let reverted = 0;
    r.queue.offer('star', mails('a'), () => reverted++, { quiet: true, turn: r.queue.begin() });
    assert.equal(r.log.shown.length, 0);
    assert.equal(r.queue.undo(), true);
    assert.equal(r.queue.undo(), false);
    r.queue.offer('star', mails('a'), () => reverted++, { quiet: true });
    await r.time.advance(30001);
    assert.equal(r.queue.undo(), false);
    assert.equal(reverted, 1);
});

test('two queues do not disturb each other', async () => {
    const one = rig(), two = rig();
    one.queue.enqueue('archive', mails('a'));
    two.queue.enqueue('archive', mails('a'));
    one.queue.undo();
    same(shownIds(two.queue, ['a']), []);
    await one.time.advance(6000);
    await two.time.advance(6000);
    same(one.sentIds(), []);
    same(two.sentIds(), ['a']);
});

test('throwing callbacks do not leave the queue stuck', async () => {
    const boom = () => { throw new Error('boom'); };
    const r = rig({ deps: { leave: boom, back: boom, show: boom, hide: boom, settled: boom } });
    r.queue.enqueue('archive', mails('a'));
    await r.time.advance(6000);
    r.queue.enqueue('trash', mails('b'));
    r.queue.undo();
    r.queue.offer('star', mails('c'), boom);
    r.queue.undo();
    r.queue.enqueue('trash', mails('d'));
    await r.queue.finish();
    same(r.sentIds(), ['a', 'd']);
    same(shownIds(r.queue, ['a', 'b', 'd']), ['a', 'b', 'd']);
    assert.equal(r.queue.isDirty(), false);
    assert.ok(r.log.errors.length >= 8);
});

test('a send that throws at once and an unload that throws', async () => {
    const r = rig({ deps: { send: () => { throw new Error('sync'); }, unload: id => { if (id === 'b') throw new Error('unload'); r.log.unloaded.push(id); } } });
    r.queue.enqueue('archive', mails('a'));
    await r.time.advance(6000);
    same(r.log.settled[0].failed, ['a']);
    r.queue.enqueue('archive', mails('b', 'c'));
    r.queue.flushUnload();
    same(r.log.unloaded, ['c']);
});

(async () => {
    let failed = 0;
    for (const { name, run } of cases) {
        try { await run(); console.log('PASS ' + name); }
        catch (error) { failed++; console.log('FAIL ' + name + '\n  ' + error.message.split('\n').slice(0, 8).join('\n  ')); }
    }
    console.log(`${cases.length - failed} of ${cases.length} passed`);
    if (failed) process.exitCode = 1;
})();
