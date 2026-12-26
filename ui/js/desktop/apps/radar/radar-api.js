/* radar-api.js - REST & SSE client for /api/desktop/radar */
(function () {
    'use strict';

    const BASE = '/api/desktop/radar';

    function createClient(deps) {
        const apiFn = deps && typeof deps.api === 'function' ? deps.api : null;
        let disposed = false;
        let activeStream = null;
        let pollTimer = null;
        let streamGen = 0;

        async function request(path, options) {
            const url = BASE + path;
            if (apiFn) {
                return apiFn(url, options);
            }
            const opts = Object.assign({ credentials: 'same-origin', cache: 'no-store' }, options || {});
            const resp = await fetch(url, opts);
            if (resp.status === 204) return null;
            const text = await resp.text();
            let body = {};
            if (text) {
                try { body = JSON.parse(text); } catch (_) { body = { error: text }; }
            }
            if (!resp.ok) {
                const err = new Error(body.error || ('HTTP ' + resp.status));
                err.status = resp.status;
                err.code = body.error || '';
                throw err;
            }
            return body;
        }

        function stopStream() {
            streamGen++;
            if (activeStream) {
                try { activeStream.close(); } catch (_) {}
                activeStream = null;
            }
            if (pollTimer) {
                clearTimeout(pollTimer);
                pollTimer = null;
            }
        }

        // What a snapshot shows; equal signatures mean there is nothing new to render.
        function runSig(run) {
            const p = run.progress || {};
            return [run.status, p.phase || '', p.percent || 0, (run.hosts || []).length, run.updated_at || run.finished_at || ''].join('|');
        }

        // Chained polling: the next request starts only after the previous one answered. Five failures in a row or a 404 end it with
        // handlers.onPollFail(err), so the app can leave the "scanning" state and offer a retry.
        function startPollFallback(scanId, gen, handlers) {
            if (pollTimer || disposed || gen !== streamGen) return;
            let failures = 0;
            let lastSig = '';
            const fail = (err) => {
                stopStream();
                if (handlers.onPollFail) handlers.onPollFail(err);
            };
            const poll = async () => {
                pollTimer = null;
                if (disposed || gen !== streamGen) return;
                try {
                    const run = await request('/scans/' + encodeURIComponent(scanId));
                    if (disposed || gen !== streamGen) return;
                    failures = 0;
                    if (run) {
                        const terminal = run.status === 'completed' || run.status === 'cancelled' || run.status === 'failed';
                        const sig = runSig(run);
                        if (sig !== lastSig && handlers.onSnapshot) {
                            lastSig = sig;
                            handlers.onSnapshot(run);
                        }
                        if (terminal) {
                            stopStream();
                            if (handlers.onTerminal) handlers.onTerminal(run.status === 'failed' ? 'error' : run.status, { summary: run.summary, error: run.error });
                            return;
                        }
                    }
                } catch (err) {
                    if (disposed || gen !== streamGen) return;
                    failures++;
                    if (err && (err.status === 404 || err.code === 'not_found') || failures >= 5) {
                        fail(err);
                        return;
                    }
                }
                if (!disposed && gen === streamGen) pollTimer = setTimeout(poll, 1200);
            };
            pollTimer = setTimeout(poll, 1200);
        }

        function subscribeScan(scanId, handlers) {
            stopStream();
            if (disposed || !scanId) return;
            const gen = streamGen;
            if (typeof EventSource === 'undefined') {
                startPollFallback(scanId, gen, handlers);
                return;
            }
            const url = BASE + '/scans/' + encodeURIComponent(scanId) + '/stream';
            const es = new EventSource(url, { withCredentials: true });
            activeStream = es;
            let gotTerminal = false;

            const safeParse = (ev) => {
                try { return JSON.parse(ev.data || '{}'); } catch (_) { return null; }
            };

            es.addEventListener('snapshot', (ev) => {
                if (disposed || gen !== streamGen) return;
                const data = safeParse(ev);
                if (data && handlers.onSnapshot) handlers.onSnapshot(data);
            });
            ['phase', 'progress', 'probe_active', 'host_discovered', 'host_updated'].forEach(type => {
                es.addEventListener(type, (ev) => {
                    if (disposed || gen !== streamGen) return;
                    const data = safeParse(ev);
                    if (data && handlers.onEvent) handlers.onEvent(type, data);
                });
            });
            ['completed', 'cancelled', 'error'].forEach(type => {
                es.addEventListener(type, (ev) => {
                    if (disposed || gen !== streamGen) return;
                    // A native connection error is also dispatched as "error" without data: es.onerror starts the polling fallback.
                    if (type === 'error' && typeof ev.data !== 'string') return;
                    gotTerminal = true;
                    const data = safeParse(ev) || {};
                    stopStream();
                    if (handlers.onTerminal) handlers.onTerminal(type, data);
                });
            });
            es.onerror = () => {
                if (disposed || gen !== streamGen || gotTerminal) return;
                try { es.close(); } catch (_) {}
                if (activeStream === es) activeStream = null;
                startPollFallback(scanId, gen, handlers);
            };
        }

        function jsonPost(path, body, method) {
            return request(path, {
                method: method || 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body || {})
            });
        }

        return {
            getState: () => request('/state'),
            monitors: () => request('/monitors'),
            monitorOptions: () => request('/monitors/options'),
            saveMonitor: (id, body) => id ? jsonPost('/monitors/' + encodeURIComponent(id), body, 'PUT') : jsonPost('/monitors', body),
            deleteMonitor: (id, revision) => request('/monitors/' + encodeURIComponent(id) + '?revision=' + revision, { method: 'DELETE' }),
            monitorHistory: (id, before) => request('/monitors/' + encodeURIComponent(id) + '/events' + (before ? '?before=' + before : '')),
            startScan: (payload) => jsonPost('/scans', payload, 'POST'),
            getScan: (id) => request('/scans/' + encodeURIComponent(id)),
            cancelScan: (id) => request('/scans/' + encodeURIComponent(id || 'active') + '/cancel', { method: 'POST' }),
            deleteScan: (id) => request('/scans/' + encodeURIComponent(id), { method: 'DELETE' }),
            probeHost: (payload) => jsonPost('/hosts/probe', payload, 'POST'),
            livePing: (host, count) => jsonPost('/hosts/ping', { host, count: count || 10 }, 'POST'),
            sendWoL: (mac, broadcastIp) => jsonPost('/hosts/wol', { mac, broadcast_ip: broadcastIp || '' }, 'POST'),
            updateHostMeta: (hostKey, meta) => jsonPost('/hosts/' + encodeURIComponent(hostKey) + '/meta', meta, 'PUT'),
            importInventory: (payload) => jsonPost('/hosts/import-inventory', payload, 'POST'),
            subscribeScan,
            stopStream,
            dispose: () => {
                disposed = true;
                stopStream();
            }
        };
    }

    window.RadarAPI = { createClient };
})();
