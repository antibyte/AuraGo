// Mailer action queue: moves wait for the end of an undo window before the server is told.
// No DOM and no translation here; the callbacks do that, so the logic runs under Node with a fake clock.
(function () {
    'use strict';

    const WINDOW_MS = 6000;       // undo window
    const RESUME_MS = 1200;       // least time left after a pause
    const LANES = 4;              // provider writes at the same time
    const RECENT_MS = 120000;     // how long a confirmed row can still be filtered out
    const QUIET_MS = 30000;       // how long Z undoes a star or read change that showed no toast
    const DELAYED = new Set(['archive', 'trash', 'junk', 'move', 'restore', 'snooze']);

    const keyOf = (kind, payload) => JSON.stringify([kind, payload.destination_folder_id || '', payload.until || '']);
    const unique = items => [...new Map((items || []).filter(Boolean).map(item => [item.id, item])).values()];

    // deps: send(id, action) -> Promise, unload(id, action), leave(batch, entries), back(batch, entries),
    //       show(batch), hide(batch), settled(batch, failed); optional now, setTimer, clearTimer, report.
    function create(deps) {
        const now = deps.now || (() => Date.now());
        const setTimer = deps.setTimer || ((run, ms) => setTimeout(run, ms));
        const clearTimer = deps.clearTimer || (id => clearTimeout(id));
        const report = deps.report || (error => setTimeout(() => { throw error; }));
        const held = new Map();        // thread id -> batch that is waiting or on its way
        const confirmed = new Map();   // thread id -> { at, seen, batch, entry }
        const latest = new Map();      // thread id -> entry of the newest action
        const flying = new Set();
        const runs = new Set();
        const holds = new Set();       // reasons to pause: pointer, focus
        let clock = 0, turn = 0, waiting = null, timer = 0, quiet = null, closed = false;

        // A callback that throws must not stop the queue half way through a change.
        const attempt = run => { try { run(); } catch (error) { report(error); } };
        const call = (name, ...args) => attempt(() => deps[name](...args));
        const actionOf = batch => Object.assign({ action: batch.kind }, batch.payload);
        const newBatch = (key, kind, payload, status) => ({
            key, kind, payload, status, entries: [], failed: [], left: 0, deadline: 0, paused: false, turn, opened: '', autoOpened: ''
        });

        function stopTimer() { if (timer) clearTimer(timer); timer = 0; }

        function arm(batch, ms) {
            stopTimer();
            batch.left = ms;
            batch.deadline = now() + ms;
            batch.paused = holds.size > 0;
            if (!batch.paused) timer = setTimer(() => { timer = 0; commit(); }, ms);
        }

        // Ends the waiting state. holds must be cleared: a toast that disappears under the pointer
        // never reports pointerleave, and the next batch would then wait forever.
        function takeDown(status) {
            const batch = waiting;
            stopTimer();
            holds.clear();
            waiting = null;
            if (batch) { batch.status = status; call('hide', batch); }
            return batch;
        }

        // Forgets that a batch holds a mail. An earlier confirmation counts again, because a list
        // answer that is older than it can still arrive.
        function letGo(batch, entry) {
            if (held.get(entry.id) !== batch) return;
            held.delete(entry.id);
            if (entry.prior) confirmed.set(entry.id, entry.prior);
        }

        function add(batch, items, carried) {
            const entries = items.map(item => ({ id: item.id, item, sent: false, prior: confirmed.get(item.id) || carried?.get(item.id) }));
            for (const entry of entries) {
                batch.entries.push(entry);
                held.set(entry.id, batch);
                latest.set(entry.id, entry);
                confirmed.delete(entry.id);
            }
            return entries;
        }

        // Takes mails out of the waiting batch without bringing their rows back: a newer action replaces it.
        function release(items) {
            const carried = new Map();
            if (!waiting) return carried;
            const drop = new Set(items.map(item => item.id).filter(id => held.get(id) === waiting));
            if (!drop.size) return carried;
            for (const entry of waiting.entries) if (drop.has(entry.id)) { carried.set(entry.id, entry.prior); held.delete(entry.id); }
            waiting.entries = waiting.entries.filter(entry => !drop.has(entry.id));
            if (waiting.entries.length) call('show', waiting); else takeDown('replaced');
            return carried;
        }

        function enqueue(kind, items, payload) {
            const extra = Object.assign({}, payload || {});
            if (closed || !DELAYED.has(kind)) return null;
            const key = keyOf(kind, extra);
            const accepted = unique(items).filter(item => {
                const batch = held.get(item.id);
                return !batch || (batch === waiting && batch.key !== key);
            });
            if (!accepted.length) return null;
            quiet = null;
            turn++;
            const carried = release(accepted);
            if (waiting && waiting.key !== key) commit();      // a different action ends the previous window
            if (!waiting) waiting = newBatch(key, kind, extra, 'waiting');
            const batch = waiting;                             // the same action joins
            batch.turn = turn;
            const entries = add(batch, accepted, carried);
            arm(batch, WINDOW_MS);
            call('leave', batch, entries);
            if (waiting === batch) call('show', batch);
            return batch;
        }

        // Sent at once, but filtered and rolled back like a delayed action (delete, unsnooze).
        function dispatch(kind, items, payload) {
            const accepted = unique(items).filter(item => !held.has(item.id) || held.get(item.id) === waiting);
            if (closed || !accepted.length) return Promise.resolve(null);
            quiet = null;
            turn++;
            const carried = release(accepted);
            commit();
            const extra = Object.assign({}, payload || {});
            const batch = newBatch(keyOf(kind, extra), kind, extra, 'flying');
            const entries = add(batch, accepted, carried);
            call('leave', batch, entries);
            return run(batch, entries, LANES);
        }

        // Call when a change starts that is offered for undo only after the server answered.
        function begin() { return ++turn; }

        // An action that is already done and has an opposite. quiet: no toast, only Z.
        // turn: from begin() or batch.turn; an offer that comes after a newer action is dropped,
        // so a slow answer never cuts the undo window of what the user did since.
        function offer(kind, items, revert, options) {
            const set = options || {};
            if (closed || !items.length || (set.turn !== undefined && set.turn !== turn)) return false;
            if (set.turn === undefined) turn++;
            if (set.quiet) { quiet = { at: now(), revert }; return true; }
            commit();
            quiet = null;
            const batch = waiting = newBatch('sent:' + kind, kind, {}, 'sent');
            batch.revert = revert;
            batch.entries = items.map(item => ({ id: item.id, item, sent: true }));
            arm(batch, WINDOW_MS);
            call('show', batch);
            return true;
        }

        function pause(reason) {
            if (!waiting) return;
            holds.add(reason);
            if (waiting.paused) return;
            stopTimer();
            waiting.left = Math.max(0, waiting.deadline - now());
            waiting.paused = true;
            call('show', waiting);
        }

        function resume(reason) {
            holds.delete(reason);
            if (!waiting || !waiting.paused || holds.size) return;
            arm(waiting, Math.max(RESUME_MS, waiting.left));
            call('show', waiting);
        }

        // all: the page may die soon, so nothing waits for its turn.
        function commit(options) {
            const all = !!options?.all;
            if (all) for (const batch of flying) batch.hurry?.();
            const batch = takeDown('flying');
            if (!batch) return Promise.resolve(null);
            if (batch.revert) { batch.status = 'done'; return Promise.resolve(batch); }
            const entries = batch.entries.slice();
            return run(batch, entries, all ? entries.length : LANES);
        }

        function run(batch, entries, size) {
            const task = send(batch, entries, size);
            runs.add(task);
            task.finally(() => runs.delete(task));
            return task;
        }

        async function send(batch, entries, size) {
            flying.add(batch);
            batch.status = 'flying';
            const failed = [], todo = entries.slice(), lanes = [];
            const next = () => {
                for (let entry = todo.shift(); entry; entry = todo.shift()) if (!entry.sent) return entry;
                return null;
            };
            const one = async entry => {
                entry.sent = true;                             // set before the request: never sent twice
                try {
                    await deps.send(entry.id, actionOf(batch));
                    if (held.get(entry.id) === batch) held.delete(entry.id);
                    confirmed.set(entry.id, { at: ++clock, seen: now(), batch, entry });
                } catch (error) { failed.push({ entry, error }); }
            };
            const lane = async () => { for (let entry = next(); entry; entry = next()) await one(entry); };
            batch.hurry = () => { for (let entry = next(); entry; entry = next()) lanes.push(one(entry)); };
            for (let i = 0; i < size; i++) lanes.push(lane());
            for (let i = 0; i < lanes.length; i++) await lanes[i];     // hurry() may add more
            flying.delete(batch);
            batch.hurry = null;
            for (const entry of entries) letGo(batch, entry);          // failed, or handed to unload()
            batch.failed = failed;
            batch.status = failed.length ? 'failed' : 'done';
            call('settled', batch, failed);
            return batch;
        }

        function undo() {
            if (waiting) {
                const batch = takeDown('cancelled');
                if (batch.revert) { attempt(batch.revert); return true; }
                for (const entry of batch.entries) letGo(batch, entry);
                call('back', batch, batch.entries);
                return true;
            }
            const last = quiet;
            quiet = null;
            if (!last || now() - last.at > QUIET_MS) return false;
            attempt(last.revert);
            return true;
        }

        // Only after the user pressed "try again"; nothing is ever repeated by itself. Each failure
        // can be retried once, and not after the mail had a newer action.
        function retry(batch, entries) {
            const again = entries.filter(entry => latest.get(entry.id) === entry && !held.has(entry.id)
                && batch.failed.some(failure => failure.entry === entry));
            if (closed || !again.length) return Promise.resolve(null);
            batch.failed = batch.failed.filter(failure => !again.includes(failure.entry));
            batch.turn = ++turn;
            for (const entry of again) {
                entry.sent = false;
                entry.prior = confirmed.get(entry.id);
                held.set(entry.id, batch);
                confirmed.delete(entry.id);
            }
            call('leave', batch, again);
            return run(batch, again, LANES);
        }

        // The page is going away: everything unsent leaves with keepalive, no answer is awaited.
        function flushUnload() {
            const batches = [...flying];
            const last = takeDown('flying');
            if (last && !last.revert) batches.push(last);
            for (const batch of batches) for (const entry of batch.entries) {
                if (entry.sent) continue;
                entry.sent = true;
                call('unload', entry.id, actionOf(batch));
            }
        }

        // Call mark() before a list request and pass the value to filter() with its answer. A row stays
        // hidden while its action waits or flies, and also when the answer is older than the confirmation.
        function mark() { return clock; }

        function filter(rows, since, leaves) {
            for (const [id, done] of confirmed) if (now() - done.seen > RECENT_MS) confirmed.delete(id);
            const kept = rows.filter(row => {
                const batch = held.get(row.id);
                if (batch) return !leaves(batch);
                const done = confirmed.get(row.id);
                return !(done && done.at > since && leaves(done.batch));
            });
            return { rows: kept, hidden: rows.length - kept.length };
        }

        // Mails the counters of an answer do not know about yet.
        function outstanding(since) {
            const list = [];
            for (const [id, batch] of held) { const entry = batch.entries.find(item => item.id === id); if (entry) list.push({ entry, batch }); }
            for (const done of confirmed.values()) if (done.at > since) list.push({ entry: done.entry, batch: done.batch });
            return list;
        }

        // The page came back from the back/forward cache after flushUnload().
        function reset() {
            takeDown('replaced');
            held.clear(); confirmed.clear(); latest.clear(); flying.clear();
            quiet = null;
        }

        function finish() { commit(); return Promise.allSettled([...runs]); }

        // Closing the window: the page lives on, so the normal request path is safe.
        function dispose() { const task = finish(); closed = true; return task; }

        return {
            enqueue, dispatch, begin, offer, pause, resume, commit, undo, retry, flushUnload, mark, filter, outstanding, reset, finish, dispose,
            pendingKind: id => held.get(id)?.kind || '',
            // busy: the request is on its way, so a new move or delete for this mail is refused.
            busy: id => held.has(id) && held.get(id) !== waiting,
            isDirty: () => flying.size > 0 || !!(waiting && !waiting.revert)
        };
    }

    window.MailerQueue = { create, DELAYED, WINDOW_MS };
})();
