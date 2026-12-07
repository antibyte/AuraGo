/* Beyond store: the client's view of one server run. It polls, keeps the events and tells the view. DOM-free. */
(function (root) {
    'use strict';
    const BY = root.Beyond = root.Beyond || {};
    const core = BY.core;
    const TERMINAL = Object.freeze({ finished: true, failed: true, stopped: true });

    // create(ctx, handlers) returns the store of one run. handlers: onEvent(event), onRebuild(snapshot, events),
    // onStatus(status, reason), onError(code).
    function create(ctx, handlers) {
        const h = handlers || {};
        const s = { id: '', status: 'idle', reason: '', seq: 0, events: [], snapshot: null, active: false, timer: 0, closed: false };
        const emit = function (name, a, b) {
            try {
                if (typeof h[name] === 'function') h[name](a, b);
            } catch (err) {
                // A view error must not stop the poll loop.
            }
        };

        function poll() {
            if (s.closed || !s.active) return;
            BY.net.run(ctx, s.id, s.seq).then(function (res) {
                if (s.closed || !s.active) return;
                if (!res.ok) {
                    s.active = false;
                    emit('onError', res.code || 'network');
                    return;
                }
                const v = core.isObj(res.value) ? res.value : {};
                const events = core.asArray(v.events).filter(function (ev) {
                    return core.isObj(ev) && typeof ev.seq === 'number' && ev.seq > s.seq;
                });
                const hasSnapshot = core.isObj(v.snapshot);
                if (hasSnapshot) s.snapshot = v.snapshot;
                if (hasSnapshot) {
                    // The first answer and every resync carry the whole state, and their events are already part
                    // of it: the view rebuilds from both instead of replaying them.
                    s.events = events.slice();
                    events.forEach(function (ev) {
                        if (ev.seq > s.seq) s.seq = ev.seq;
                    });
                    if (typeof v.seq === 'number' && v.seq > s.seq) s.seq = v.seq;
                    emit('onRebuild', s.snapshot, s.events.slice());
                } else {
                    events.forEach(function (ev) {
                        s.seq = ev.seq;
                        s.events.push(ev);
                        emit('onEvent', ev);
                    });
                }
                if (typeof v.status === 'string' && v.status !== '') {
                    const reason = typeof v.reason === 'string' ? v.reason : '';
                    const changed = v.status !== s.status || reason !== s.reason;
                    s.status = v.status;
                    s.reason = reason;
                    // The view renders its idle controls from isActive(), so the end must be visible before the event.
                    if (TERMINAL[s.status]) s.active = false;
                    if (changed) emit('onStatus', s.status, s.reason);
                }
                if (TERMINAL[s.status]) {
                    // The run is over and no poll waits for it: the timer is free again, so a run that
                    // got more steps can go on with resume().
                    s.timer = 0;
                    return;
                }
                s.timer = root.setTimeout(poll, BY.POLL_MS);
            });
        }

        return {
            state: s,
            // attach starts polling a new run; the first answer carries the whole event list and the snapshot.
            attach: function (id) {
                if (s.closed) return;
                if (s.timer) root.clearTimeout(s.timer);
                s.id = String(id || '');
                s.status = 'starting';
                s.reason = '';
                s.seq = 0;
                s.events = [];
                s.snapshot = null;
                s.active = s.id !== '';
                emit('onStatus', s.status, s.reason);
                if (s.active) poll();
            },
            // stop asks the server to end the run; the poll goes on until the run reports its end.
            stop: function () {
                if (s.closed || !s.active || s.id === '') return Promise.resolve({ ok: false, status: 0, code: '' });
                return BY.net.stop(ctx, s.id);
            },
            // resume starts the poll again after the run went on: the run filled up its steps and waits
            // for the next one.
            resume: function () {
                if (s.closed || s.id === '') return;
                s.active = true;
                if (!s.timer) poll();
            },
            // close ends the polling without touching the server.
            close: function () {
                s.closed = true;
                s.active = false;
                if (s.timer) {
                    root.clearTimeout(s.timer);
                    s.timer = 0;
                }
            },
            isActive: function () {
                return s.active;
            }
        };
    }

    BY.store = { create: create, TERMINAL: TERMINAL };
})(typeof window !== 'undefined' ? window : globalThis);
