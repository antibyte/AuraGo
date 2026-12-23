// KaggleKit event hub: one EventSource per window, job merging and reconnect. It never repeats a request
// that changes something; after a lost stream it only reads jobs and status again.
(function () {
    'use strict';

    const ACTIVE = ['queued', 'running', 'remote_running', 'cancel_requested'];
    const BACKOFF = [1000, 2000, 5000, 10000, 30000];
    const SILENCE = 20000;
    const FINISHED_LIMIT = 200;
    const FORWARDED = ['session', 'cell'];

    window.KaggleKit.extend(kit => {
        const listeners = new Map();
        const sourceListeners = new Map();
        let rows = new Map();
        let snapshot = null;
        let buffered = [];
        let source = null;
        let cursor = 0;
        let attempt = 0;
        let retryTimer = null;
        let silenceTimer = null;
        let batchTimer = null;
        let interrupted = false;
        let live = false;

        function emit(type, value) {
            for (const listener of [...(listeners.get(type) || [])]) {
                try { listener(value); } catch (error) { console.error(error); }
            }
        }

        function forward(type, data) {
            for (const listener of [...(sourceListeners.get(type) || [])]) {
                try { listener({ type, data }); } catch (error) { console.error(error); }
            }
        }

        // RFC 3339 drops trailing zeros of the fraction; padding makes the strings comparable.
        const stamp = job => String(job.updated || '').replace(/Z$/, '').padEnd(29, '0');

        function merge(job) {
            const previous = rows.get(job.id);
            if (!previous || !job.updated || stamp(previous) <= stamp(job)) rows.set(job.id, job);
            return rows.get(job.id);
        }

        function sorted() {
            const list = [...rows.values()].sort((a, b) => String(b.created || '').localeCompare(String(a.created || '')));
            for (const job of list.slice(FINISHED_LIMIT)) {
                if (!ACTIVE.includes(job.status) && job.status !== 'unknown') rows.delete(job.id);
            }
            return list.filter(job => rows.has(job.id));
        }

        // Many events in one tick lead to one redraw.
        function publish() {
            if (batchTimer || kit.disposed) return;
            batchTimer = setTimeout(() => {
                batchTimer = null;
                emit('jobs', sorted());
            }, 120);
        }

        function put(job) {
            if (!job || !job.id || !job.status) return;
            if (snapshot) buffered.push(job);
            const merged = merge(job);
            emit('job', merged);
            publish();
        }

        function load() {
            if (snapshot) return snapshot;
            buffered = [];
            snapshot = kit.api('/jobs')
                .then(list => {
                    rows = new Map((list || []).map(job => [job.id, job]));
                    buffered.forEach(merge);
                    const jobs = sorted();
                    hub.loaded = true;
                    emit('jobs', jobs);
                    return jobs;
                })
                .finally(() => {
                    snapshot = null;
                    buffered = [];
                });
            return snapshot;
        }

        function resync() {
            Promise.all([load(), kit.refreshStatus()]).catch(error => { if (!kit.disposed) emit('error', error); });
        }

        function setLive(value) {
            if (live === value) return;
            live = value;
            emit('live', live);
        }

        function close() {
            clearTimeout(silenceTimer);
            silenceTimer = null;
            if (!source) return;
            source.onopen = null;
            source.onerror = null;
            source.close();
            source = null;
        }

        function reconnect() {
            close();
            if (retryTimer || kit.disposed) return;
            const delay = BACKOFF[Math.min(attempt, BACKOFF.length - 1)];
            attempt++;
            retryTimer = setTimeout(() => {
                retryTimer = null;
                connect();
            }, delay);
        }

        function connect() {
            if (kit.disposed || source) return;
            const stream = new EventSource('/api/kaggle/events?after=' + cursor);
            source = stream;
            const remember = event => { if (event.lastEventId) cursor = Number(event.lastEventId) || cursor; };
            stream.addEventListener('job', event => {
                remember(event);
                let job = null;
                try { job = JSON.parse(event.data); } catch (_) {}
                if (job && job.id && job.status) put(job);
                else resync();
            });
            for (const type of FORWARDED) {
                stream.addEventListener(type, event => {
                    remember(event);
                    forward(type, event.data);
                    if (!listeners.get(type)?.size) return;
                    try { emit(type, JSON.parse(event.data)); } catch (error) { console.error(error); }
                });
            }
            stream.addEventListener('reset', event => {
                remember(event);
                forward('reset', event.data);
                emit('reset', null);
                resync();
            });
            stream.onopen = () => {
                clearTimeout(silenceTimer);
                silenceTimer = null;
                attempt = 0;
                setLive(true);
                forward('open', '');
                if (interrupted) resync();
                interrupted = false;
            };
            stream.onerror = () => {
                if (source !== stream) return;
                interrupted = true;
                setLive(false);
                forward('error', '');
                if (stream.readyState === EventSource.CLOSED) reconnect();
                else if (!silenceTimer) silenceTimer = setTimeout(reconnect, SILENCE);
            };
        }

        const hub = {
            loaded: false,
            on(type, listener) {
                if (!listeners.has(type)) listeners.set(type, new Set());
                listeners.get(type).add(listener);
                return () => listeners.get(type).delete(listener);
            },
            emit,
            put,
            load,
            start(after) {
                if (source || retryTimer) return;
                cursor = Number(after) || 0;
                connect();
            },
            jobs: () => sorted(),
            job: id => rows.get(id) || null,
            active: () => sorted().filter(job => ACTIVE.includes(job.status)),
            isActive: job => ACTIVE.includes(job.status),
            get live() { return live; },
            // Stable stand-in for the EventSource: listeners stay when the connection is replaced.
            source: {
                addEventListener(type, listener) {
                    if (!sourceListeners.has(type)) sourceListeners.set(type, new Set());
                    sourceListeners.get(type).add(listener);
                },
                removeEventListener(type, listener) {
                    sourceListeners.get(type)?.delete(listener);
                }
            }
        };
        kit.hub = hub;

        kit.onDispose(() => {
            clearTimeout(retryTimer);
            clearTimeout(batchTimer);
            close();
            listeners.clear();
            sourceListeners.clear();
        });
    });
})();
