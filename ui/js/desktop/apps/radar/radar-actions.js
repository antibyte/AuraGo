/* radar-actions.js - side-effecting Radar actions: scan, export, probe, ping, Wake-on-LAN, quick connect, inventory, meta, copy */
(function () {
    'use strict';

    function downloadBlob(filename, content, mime) {
        const blob = new Blob([content], { type: mime || 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    // Returns the action functions; radar.js merges them into app.actions.
    function create(app) {
        const Core = window.RadarCore;
        const tr = app.tr;
        const state = app.state;
        const ctx = app.ctx;
        const client = app.client;

        // In-flight guard: a second call with the same key is ignored while the first one runs (double clicks, key repeat).
        const inflight = new Set();
        async function once(key, fn, whenBusy) {
            if (inflight.has(key)) return whenBusy;
            inflight.add(key);
            try {
                return await fn();
            } finally {
                inflight.delete(key);
            }
        }
        const runId = () => (state.currentRun && state.currentRun.id) || '';

        async function confirm(title, message) {
            if (ctx && typeof ctx.confirmDialog === 'function') return !!(await ctx.confirmDialog(title, message));
            return window.confirm(message);
        }

        async function startScan(modeOverride) {
            if (modeOverride === 'quick' || modeOverride === 'deep') {
                state.mode = modeOverride;
                app.refresh.controls();
            }
            if (state.readonly || state.scanning || state.starting || state.loading) return;
            app.actions.clearError();
            // Synchronous flag before the first await: Start is disabled while the request is in flight, and older responses are superseded.
            state.starting = true;
            app.nextRun();
            app.refresh.controls();
            const chosenSubnet = app.deck.getTarget();
            const payload = {
                mode: state.mode,
                subnet: chosenSubnet,
                port_profile: state.portProfile,
                custom_ports: app.deck.getCustomPorts(),
                speed: state.speed,
                enable_snmp: state.enableSnmp
            };
            try {
                const res = await client.startScan(payload);
                if (app.isDisposed() || !res || !res.id) return;
                state.scanning = true;
                state.cancelling = false;
                state.currentRun = { id: res.id, mode: state.mode, subnet: chosenSubnet, status: 'running', progress: { phase: 'init', percent: 2 }, hosts: [] };
                state.hostsByKey.clear();
                state.hosts = [];
                app.stage.setScanState(true, null);
                app.audio.pingSweep();
                app.refresh.pipeline();
                app.refresh.results();
                app.refresh.inspector();
                app.refresh.controls();
                app.actions.announce(tr('ctx_scanning'));
                app.subscribeToScan(res.id);
            } catch (err) {
                if (!app.isDisposed()) app.actions.reportError('scan', err, () => startScan());
            } finally {
                state.starting = false;
                if (!app.isDisposed()) app.refresh.controls();
            }
        }

        // Cancelling an active scan is intentionally still allowed in read-only mode (design record, decision 2): it only stops work that
        // is already running, the server route /scans/{id}/cancel has no read-only guard on purpose. Do not "fix" this.
        async function stopScan() {
            if (!state.scanning || state.cancelling) return;
            state.cancelling = true;
            app.refresh.controls();
            try {
                await client.cancelScan(state.currentRun ? state.currentRun.id : 'active');
            } catch (err) {
                if (app.isDisposed()) return;
                state.cancelling = false;
                app.refresh.controls();
                app.actions.reportError('scan', err);
            }
        }

        async function deleteScanNow() {
            if (state.readonly || !state.currentRun || state.scanning) return;
            const id = state.currentRun.id;
            const ok = await confirm(tr('delete_scan'), tr('delete_scan_confirm'));
            if (!ok || app.isDisposed() || state.scanning || runId() !== id) return;
            try {
                await client.deleteScan(id);
                if (app.isDisposed()) return;
                state.currentRun = null;
                state.hostsByKey.clear();
                state.hosts = [];
                state.selectedKey = '';
                await app.refreshState();
            } catch (err) {
                if (!app.isDisposed()) app.actions.reportError('delete', err);
            }
        }

        async function exportReportNow(fmt) {
            if (!state.currentRun) return;
            const stamp = (state.currentRun.id || 'scan').slice(0, 12);
            let name = 'radar-' + stamp + '.json';
            let content = '';
            let mime = 'application/json;charset=utf-8';
            if (fmt === 'csv') {
                name = 'radar-' + stamp + '.csv';
                content = Core.buildCSVReport(state.currentRun);
                mime = 'text/csv;charset=utf-8';
            } else if (fmt === 'md') {
                name = 'radar-' + stamp + '.md';
                content = Core.buildMarkdownReport(state.currentRun);
                mime = 'text/markdown;charset=utf-8';
            } else {
                content = Core.buildJSONReport(state.currentRun);
            }
            if (ctx && typeof ctx.saveFileDialog === 'function' && !state.readonly) {
                const picked = await ctx.saveFileDialog({ defaultName: name, title: tr('export'), confirmOverwrite: false });
                if (!picked || picked.canceled || app.isDisposed()) return;
                const targetPath = typeof picked === 'string' ? picked : picked.path;
                if (!targetPath) return;
                try {
                    const fileUrl = '/api/desktop/file?path=' + encodeURIComponent(targetPath);
                    const probe = await fetch(fileUrl, { method: 'HEAD', credentials: 'same-origin', cache: 'no-store' });
                    const headers = { 'Content-Type': 'application/json' };
                    if (probe.ok) {
                        const etag = probe.headers.get('ETag');
                        if (!etag) throw new Error('missing ETag');
                        headers['If-Match'] = etag;
                    } else if (probe.status === 404) {
                        headers['If-None-Match'] = '*';
                    } else {
                        throw new Error('HTTP ' + probe.status);
                    }
                    const writeFn = typeof ctx.api === 'function' ? ctx.api : null;
                    if (writeFn) {
                        await writeFn('/api/desktop/file', {
                            method: 'PUT',
                            headers,
                            body: JSON.stringify({ path: targetPath, content })
                        });
                    } else {
                        const resp = await fetch('/api/desktop/file', {
                            method: 'PUT',
                            credentials: 'same-origin',
                            headers,
                            body: JSON.stringify({ path: targetPath, content })
                        });
                        if (!resp.ok) throw new Error('HTTP ' + resp.status);
                    }
                    app.actions.notify(tr('export_saved', { path: targetPath }), 'success');
                } catch (err) {
                    if (!app.isDisposed()) app.actions.reportError('export', err);
                }
                return;
            }
            downloadBlob(name, content, mime);
        }

        async function deepProbeNow(host) {
            if (state.readonly) return;
            const startedOn = runId();
            state.probingIp = host.ip;
            app.refresh.inspector();
            try {
                const updated = await client.probeHost({
                    host: host.ip,
                    port_profile: state.portProfile,
                    custom_ports: app.deck.getCustomPorts(),
                    speed: state.speed,
                    enable_snmp: state.enableSnmp
                });
                if (app.isDisposed()) return;
                // The probe result belongs to the run it was started on; another run is showing now: tell the user, change nothing.
                if (runId() !== startedOn) {
                    app.actions.notify(tr('probe_done', { ip: host.ip }), 'success');
                    return;
                }
                app.upsertHost(updated, false);
                state.selectedKey = Core.hostKey(updated);
                app.refresh.results();
                app.actions.notify(tr('probe_done', { ip: host.ip }), 'success');
            } catch (err) {
                if (!app.isDisposed()) app.actions.reportError('probe', err);
            } finally {
                if (!app.isDisposed()) {
                    state.probingIp = '';
                    app.refresh.inspector();
                }
            }
        }

        async function livePing(host) {
            if (state.readonly) return;
            state.pingingIp = host.ip;
            state.pingReport = null;
            app.refresh.inspector();
            try {
                const rep = await client.livePing(host.ip, 10);
                if (app.isDisposed()) return;
                state.pingReport = rep;
            } catch (err) {
                if (!app.isDisposed()) app.actions.reportError('ping', err);
            } finally {
                if (!app.isDisposed()) {
                    state.pingingIp = '';
                    app.refresh.inspector();
                }
            }
        }

        async function wakeOnLanNow(host) {
            if (state.readonly || !host.mac) return false;
            const ok = await confirm(tr('action_wol'), tr('action_wol_confirm', { mac: host.mac }));
            if (!ok || app.isDisposed()) return false;
            try {
                await client.sendWoL(host.mac, '');
                if (app.isDisposed()) return false;
                app.actions.notify(tr('action_wol_sent', { mac: host.mac }), 'success');
                return true;
            } catch (err) {
                if (!app.isDisposed()) app.actions.reportError('wol', err);
                return false;
            }
        }

        function quickConnect(host) {
            if (ctx && typeof ctx.openApp === 'function') {
                ctx.openApp('quick-connect', {
                    device_id: host.inventory_id || '',
                    host: host.ip,
                    name: host.display_name || host.ip
                });
            }
        }

        async function importInventoryNow(host) {
            if (state.readonly) return;
            try {
                await client.importInventory({
                    name: host.custom_label || host.display_name || host.ip,
                    ip: host.ip,
                    mac: host.mac || '',
                    category: host.category || 'device',
                    description: host.vendor || host.os_guess || ''
                });
                if (app.isDisposed()) return;
                app.actions.notify(tr('action_import_done'), 'success');
            } catch (err) {
                if (!app.isDisposed()) app.actions.reportError('inventory', err);
            }
        }

        async function saveMetaNow(host, meta) {
            if (state.readonly) return;
            const startedOn = runId();
            try {
                const saved = await client.updateHostMeta(Core.hostKey(host), meta);
                if (app.isDisposed()) return;
                if (runId() !== startedOn) {
                    // another run is showing: the note is stored on the server, the shown hosts are not touched
                    app.actions.notify(tr('meta_saved'), 'success');
                    return;
                }
                const updated = Object.assign({}, host, {
                    custom_label: saved.custom_label || '',
                    notes: saved.notes || '',
                    trusted: !!saved.trusted,
                    display_name: saved.custom_label || host.display_name
                });
                app.upsertHost(updated, false);
                app.actions.clearDraft(Core.hostKey(host));
                app.refresh.results();
                app.refresh.inspector();
                app.actions.notify(tr('meta_saved'), 'success');
            } catch (err) {
                if (!app.isDisposed()) app.actions.reportError('meta', err);
            }
        }

        const deleteScan = () => once('delete', deleteScanNow);
        const exportReport = (fmt) => once('export', () => exportReportNow(fmt));
        const deepProbe = (host) => once('probe', () => deepProbeNow(host));
        const wakeOnLan = (host) => once('wol', () => wakeOnLanNow(host), false);
        const importInventory = (host) => once('inventory', () => importInventoryNow(host));
        const saveMeta = (host, meta) => once('meta', () => saveMetaNow(host, meta));

        function copyText(text) {
            const value = String(text || '');
            const done = () => app.actions.notify(tr('copied'), 'success');
            if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(value).then(done).catch(() => { if (legacyCopy(value)) done(); });
            } else if (legacyCopy(value)) {
                done();
            }
        }

        // Fallback for contexts without the async clipboard API.
        function legacyCopy(value) {
            const ta = document.createElement('textarea');
            ta.value = value;
            ta.setAttribute('readonly', '');
            ta.className = 'rdr-sr-only';
            app.root.appendChild(ta);
            ta.select();
            let ok = false;
            try { ok = document.execCommand('copy'); } catch (_) { ok = false; }
            ta.remove();
            return ok;
        }

        // openWeb(host) opens the first web port; openWeb(host, port) a given port number or port object.
        function openWeb(host, port) {
            let url = '';
            if (port === undefined || port === null) {
                url = Core.firstWebUrl(host);
            } else {
                const entry = typeof port === 'object' ? port : (host.ports || []).find(p => p.port === Number(port));
                url = entry ? Core.safeWebUrl(host, entry) : '';
            }
            if (url) window.open(url, '_blank', 'noopener,noreferrer');
        }

        return {
            startScan, stopScan, deleteScan, exportReport, deepProbe, livePing, wakeOnLan, quickConnect, importInventory, saveMeta, copyText, openWeb,
            monitorHost: (host) => app.monitors.open(host),
            showMonitors: () => app.monitors.open()
        };
    }

    window.RadarActions = { create };
})();
