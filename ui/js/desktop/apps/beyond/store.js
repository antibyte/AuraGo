/* Beyond run controls and the server cursor. Keep only a paused run's reference in this tab. */
(function (root) {
    'use strict';
    const BY = root.Beyond = root.Beyond || {};
    const core = BY.core;
    const TERMINAL = Object.freeze({ finished: true, failed: true, stopped: true });

    const KEY = 'aurago.beyond.paused.v1';
    const kinds = ['incognito', 'oracle', 'stuhkreis', 'robinson'];
    let bookmarks;

    function saved() {
        if (!bookmarks) {
            try { bookmarks = core.asArray(JSON.parse(root.sessionStorage.getItem(KEY))); }
            catch (_) { bookmarks = []; }
        }
        return bookmarks.filter((b) => b && kinds.includes(b.kind) && typeof b.id === 'string' &&
            /^[a-zA-Z0-9_-]{1,80}$/.test(b.id) && Number.isFinite(b.until) && b.until > Date.now());
    }

    function remember(id, kind, until) {
        bookmarks = saved().filter((b) => b.id !== id);
        if (until) bookmarks.push({ id, kind, until });
        try {
            if (bookmarks.length) root.sessionStorage.setItem(KEY, JSON.stringify(bookmarks));
            else root.sessionStorage.removeItem(KEY);
        } catch (_) { /* Window reopen still works without session storage. */ }
    }

    function create(session, h) {
        const { ctx, viewName: kind } = session;
        const s = { id: '', status: 'idle', reason: '', seq: 0, active: false, paused: false, pending: false,
            playing: false, reconnecting: false, restoring: false, error: '', until: 0 };
        let closed = false, generation = 0, timer = 0, failures = 0, stopping = null;
        const update = () => { if (!closed) session.updateRun(store); };
        const emit = function (name, a, b) {
            try {
                if (typeof h[name] === 'function') h[name](a, b);
            } catch (err) {
                // A view error must not stop the poll loop.
            }
        };

        function freeze(value) {
            if (value === s.paused) return;
            s.paused = value;
            emit('onPause', value);
        }

        function status(value, reason = '') {
            if (TERMINAL[value]) {
                s.active = false;
                if (s.until) remember(s.id);
                s.until = 0;
            }
            if (s.status !== value || s.reason !== reason) {
                s.status = value;
                s.reason = reason;
                emit('onStatus', value, reason);
            }
            update();
        }

        function schedule(ms) {
            root.clearTimeout(timer);
            if (s.active && !closed) timer = root.setTimeout(poll, ms);
        }

        function poll() {
            if (closed || !s.active) return;
            const epoch = ++generation;
            BY.net.run(ctx, s.id, s.seq).then(function (res) {
                if (closed || epoch !== generation || !s.active) return;
                if (!res.ok || !res.value?.status) {
                    if (!res.status || res.status >= 500 || res.status === 408 || res.status === 429 || res.ok) {
                        // Retry only reads. Keep the last accepted cursor and Stop available.
                        s.reconnecting = true;
                        update();
                        schedule(Math.min(8000, BY.POLL_MS * 2 ** Math.min(failures++, 3)));
                        return;
                    }
                    s.active = false;
                    s.reconnecting = false;
                    if (res.status === 404) remember(s.id);
                    else if (!s.paused) BY.net.stop(ctx, s.id);
                    emit('onError', res);
                    freeze(false);
                    update();
                    return;
                }
                failures = 0;
                s.reconnecting = false;
                s.restoring = false;
                const v = res.value;
                if (v.status === 'paused') {
                    // A missing POST reply is ambiguous. Recover the bookmark
                    // from an authoritative read without repeating the write.
                    if (!s.paused) s.error = '';
                    if (!s.until && v.pause_remaining_ms > 0) {
                        s.until = Date.now() + v.pause_remaining_ms;
                        remember(s.id, kind, s.until);
                    }
                    freeze(true);
                    // A poll racing the pause can contain unplayed events. Keep
                    // the cursor so the same window receives them on resume.
                    if (s.seq) {
                        status('paused');
                        schedule(5000);
                        return;
                    }
                } else if (s.paused) {
                    remember(s.id);
                    s.error = '';
                    s.until = 0;
                    freeze(false);
                }
                const events = core.asArray(v.events).filter(function (ev) {
                    return core.isObj(ev) && typeof ev.seq === 'number' && ev.seq > s.seq;
                });
                if (core.isObj(v.snapshot)) {
                    // The first answer and every resync carry the whole state, and their events are already part
                    // of it: the view rebuilds from both instead of replaying them.
                    events.forEach(function (ev) {
                        if (ev.seq > s.seq) s.seq = ev.seq;
                    });
                    if (typeof v.seq === 'number' && v.seq > s.seq) s.seq = v.seq;
                    emit('onRebuild', v.snapshot, events);
                } else {
                    events.forEach(function (ev) {
                        s.seq = ev.seq;
                        emit('onEvent', ev);
                    });
                }
                status(v.status, v.reason);
                schedule(s.paused ? 5000 : BY.POLL_MS);
            });
        }

        const store = {
            state: s,
            attach(id, bookmark) {
                s.id = id;
                s.active = true;
                if (bookmark) {
                    s.restoring = true;
                    s.until = bookmark.until;
                    freeze(true);
                }
                status(s.paused ? 'paused' : 'starting');
                poll();
            },
            playback(playing) {
                if (closed || s.playing === playing) return;
                s.playing = playing;
                if (!playing && !s.active) freeze(false);
                update();
            },
            async toggle() {
                if (closed || s.pending || s.restoring || stopping) return;
                if (!s.active) {
                    if (s.playing) freeze(!s.paused);
                    update();
                    return;
                }
                const pause = !s.paused;
                const epoch = ++generation;
                root.clearTimeout(timer);
                s.pending = true;
                s.error = '';
                update();
                const res = await BY.net.pause(ctx, s.id, pause);
                if (closed || epoch !== generation) return;
                s.pending = false;
                if (res.ok) {
                    s.until = pause ? Date.now() + res.value.remaining_ms : 0;
                    remember(s.id, kind, s.until);
                    freeze(pause);
                    status(pause ? 'paused' : 'running');
                } else if (res.status !== 409) s.error = session.errorText(res);
                update();
                poll();
            },
            stop() {
                if (stopping) return stopping;
                if (closed || !s.active) return Promise.resolve({ ok: true });
                ++generation;
                root.clearTimeout(timer);
                s.pending = true;
                update();
                stopping = BY.net.stop(ctx, s.id).then((res) => {
                    if (res.ok) remember(s.id);
                    else stopping = null;
                    if (!closed) {
                        s.pending = false;
                        if (res.ok) status('stopping');
                        update();
                        poll();
                    }
                    return res;
                });
                return stopping;
            },
            resume() {
                if (closed || !s.id) return;
                root.clearTimeout(timer);
                s.active = true;
                stopping = null;
                status('running');
                poll();
            },
            close() {
                if (closed) return;
                // Only an acknowledged pause may outlive the window.
                if (s.active && (!s.paused || s.pending) && !stopping) store.stop();
                closed = true;
                s.active = false;
                root.clearTimeout(timer);
            },
            isActive: () => s.active
        };
        return store;
    }

    BY.store = { create, saved, TERMINAL };
})(typeof window !== 'undefined' ? window : globalThis);
