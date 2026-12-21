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
                clearInterval(pollTimer);
                pollTimer = null;
            }
        }

        function startPollFallback(scanId, gen, handlers) {
            if (pollTimer || disposed || gen !== streamGen) return;
            pollTimer = setInterval(async () => {
                if (disposed || gen !== streamGen) {
                    stopStream();
                    return;
                }
                try {
                    const run = await request('/scans/' + encodeURIComponent(scanId));
                    if (disposed || gen !== streamGen || !run) return;
                    if (handlers.onSnapshot) handlers.onSnapshot(run);
                    if (run.status === 'completed' || run.status === 'cancelled' || run.status === 'failed') {
                        stopStream();
                        if (handlers.onTerminal) handlers.onTerminal(run.status, { summary: run.summary, error: run.error });
                    }
                } catch (_) {
                    // keep polling briefly until scan completes or window closes
                }
            }, 1200);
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
