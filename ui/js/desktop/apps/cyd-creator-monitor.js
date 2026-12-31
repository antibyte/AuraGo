// CYD Creator serial monitor (plan 5): the dock tab "Monitor" (inst.dock.registerTab) shows the board's
// serial output through the shared connection manager (P.serial.manager, revocable owner "monitor": a
// flash takes the port over and the flasher hands it back). Baud rate, timestamps, filter, pause, clear,
// a 5000-line ring buffer, reset through DTR/RTS, "Decode" on ESP32 "Backtrace:" lines (POST
// /builds/{id}/decode-backtrace against the build last flashed from this browser) and "Attach log"
// (≤ 16 KiB of the selected or visible lines) into the agent chat. Pure helpers run in Node.
// Connecting follows the desktop serial policy (decision D2, P.serial.support): off or read-only
// disconnects and shows why. The agent panel is resolved when "Attach log" is used (it may not exist yet
// when the monitor attaches).
(function () {
    'use strict';

    const P = window.CYDCreatorParts = window.CYDCreatorParts || {};
    const MAX_LINES = 5000;
    const ATTACH_MAX_BYTES = 16 * 1024;
    const BAUD_RATES = [9600, 57600, 115200, 230400, 460800, 921600];
    const DEFAULT_BAUD = 115200;
    const PARTIAL_FLUSH_MS = 250;
    const RENDER_MS = 80;
    const BACKTRACE = /Backtrace:((?:\s+0x[0-9a-fA-F]{8}:0x[0-9a-fA-F]{8})+)/;
    const PREFS_KEY = 'aurago.cydcreator.monitor.v1';
    const STATUS_TONES = { connected: 'ok', flashing: 'warning', lost: 'danger', disconnected: '' };

    // Log level of an ESP-IDF ("E (123) tag:") or Arduino ("[   123][E][file]", "[E]") prefix; words
    // inside a message never colour a line. ANSI colour codes are not shown.
    const ANSI = /\x1b\[[0-9;]*m/g;
    const LEVEL = /^(?:([EWIDV]) \(\d+\)|\[\s*\d+\]\[([EWIDV])\]|\[([EWIDV])\])/;
    const LEVELS = { E: 'error', W: 'warn', I: 'info', D: 'debug', V: 'debug' };
    function levelOf(text) {
        const m = LEVEL.exec(String(text || '').replace(ANSI, ''));
        return m ? LEVELS[m[1] || m[2] || m[3]] : '';
    }

    // createRing keeps the newest max entries; dropped counts the removed ones.
    function createRing(max) {
        const limit = Math.max(1, Number(max) || MAX_LINES);
        let items = [];
        let dropped = 0;
        return {
            push(item) {
                items.push(item);
                if (items.length > limit) {
                    const extra = items.length - limit;
                    items = items.slice(extra);
                    dropped += extra;
                }
            },
            all: () => items.slice(),
            size: () => items.length,
            dropped: () => dropped,
            clear() { items = []; dropped = 0; }
        };
    }

    // createLineSplitter turns UTF-8 chunks into lines (CRLF and LF); flush() returns the partial line
    // a prompt without a newline leaves behind.
    function createLineSplitter() {
        const decoder = new TextDecoder('utf-8');
        let rest = '';
        return {
            push(chunk) {
                rest += decoder.decode(chunk, { stream: true });
                const parts = rest.split('\n');
                rest = parts.pop();
                return parts.map(line => line.replace(/\r$/, ''));
            },
            flush() {
                const line = rest.replace(/\r$/, '');
                rest = '';
                return line;
            },
            pending: () => rest.length > 0
        };
    }

    // parseBacktrace returns the program counters of an ESP32/ESP32-S3 panic "Backtrace:" line
    // (PC:SP pairs), at most 64, or [] for any other line.
    function parseBacktrace(line) {
        const m = BACKTRACE.exec(String(line || ''));
        if (!m) return [];
        return m[1].trim().split(/\s+/).map(pair => pair.split(':')[0].toLowerCase()).slice(0, 64);
    }

    function formatTime(ms) {
        const d = new Date(ms);
        const pad = (n, w) => String(n).padStart(w || 2, '0');
        return pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds()) + '.' + pad(d.getMilliseconds(), 3);
    }

    function byteLength(text) { return new TextEncoder().encode(text).length; }

    // attachText joins lines and keeps their end within ATTACH_MAX_BYTES (starting at a line break).
    function attachText(lines) {
        const text = lines.join('\n');
        if (byteLength(text) <= ATTACH_MAX_BYTES) return text;
        if (P.agent && typeof P.agent.tailBytes === 'function') return P.agent.tailBytes(text, ATTACH_MAX_BYTES);
        let out = text;
        while (byteLength(out) > ATTACH_MAX_BYTES) out = out.slice(out.indexOf('\n') + 1 || 1);
        return out;
    }

    // unsupportedKey is the notice for a support() reason: the desktop policy has its own sentences.
    function unsupportedKey(reason) {
        return reason === 'disabled' || reason === 'readonly' ? 'cyd_creator.flash.unsupported_' + reason : 'cyd_creator.monitor.unsupported';
    }

    function readPrefs() {
        try { return JSON.parse(localStorage.getItem(PREFS_KEY) || '{}') || {}; } catch (_) { return {}; }
    }
    function writePrefs(prefs) {
        try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch (_) { /* storage may be blocked */ }
    }

    // attach registers the Monitor tab for inst and returns the controller (inst.monitor). The serial
    // session lives in the controller, so output is buffered while the tab is hidden.
    function attach(inst) {
        const { el, bag } = P.util;
        const t = inst.t;
        const b = bag();
        const manager = P.serial.manager;
        const prefs = Object.assign({ baud: DEFAULT_BAUD, timestamps: false }, readPrefs());
        const ring = createRing(MAX_LINES);
        const state = { status: 'disconnected', lease: null, stopReader: null, splitter: null, paused: false, filter: '', seq: 0, rendered: 0, disposed: false, decoded: new Map() };
        // gen changes whenever a session is superseded (new connect, disconnect, revoke, lost port,
        // dispose); connecting is the latest connect() in flight and stopping the running stopSession().
        Object.assign(state, { gen: 0, connecting: null, stopping: null });
        let partialTimer = 0;
        let renderTimer = 0;
        let copyTimer = 0;

        const statusPill = el('span', { class: 'cydc-pill cydc-monitor-status', role: 'status', dataset: { ccMonitorStatus: 'disconnected' } });
        const tool = (action, key, icon, opts) => P.ui.button(Object.assign({ label: t(key), icon, small: true, dataset: { ccMonitorAction: action }, attrs: { title: t(key) } }, opts));
        const connectBtn = tool('connect', 'cyd_creator.monitor.connect', 'plug', { kind: 'primary' });
        const disconnectBtn = tool('disconnect', 'cyd_creator.monitor.disconnect', 'unplug');
        const resetBtn = tool('reset', 'cyd_creator.monitor.reset', 'reset', { kind: 'ghost' });
        const baudSelect = el('select', { class: 'cydc-select', dataset: { ccMonitorBaud: '' }, 'aria-label': t('cyd_creator.monitor.baud') },
            BAUD_RATES.map(rate => el('option', { value: String(rate), selected: rate === Number(prefs.baud), text: t('cyd_creator.monitor.baud_option', { baud: rate }) })));
        const stampBox = el('input', { type: 'checkbox', checked: !!prefs.timestamps, dataset: { ccMonitorTimestamps: '' } });
        const filterInput = el('input', { type: 'search', class: 'cydc-input cydc-monitor-filter', placeholder: t('cyd_creator.monitor.filter'), 'aria-label': t('cyd_creator.monitor.filter'), dataset: { ccMonitorFilter: '' } });
        const pauseBtn = tool('pause', 'cyd_creator.monitor.pause', 'pause', { kind: 'ghost' });
        pauseBtn.setAttribute('aria-pressed', 'false');
        const clearBtn = tool('clear', 'cyd_creator.monitor.clear', 'eraser', { kind: 'ghost' });
        const copyBtn = tool('copy', 'cyd_creator.monitor.copy', 'copy', { kind: 'ghost' });
        const attachBtn = tool('attach', 'cyd_creator.monitor.attach', 'attach');
        const noticeText = el('span', { class: 'cydc-banner-text' });
        const notice = el('div', { class: 'cydc-banner cydc-banner--warn cydc-monitor-notice', hidden: true, dataset: { ccMonitorNotice: '' } }, noticeText, P.ui.icon('alert'));
        const lines = el('div', { class: 'cydc-monitor-lines', role: 'log', 'aria-live': 'off', tabindex: '0', dataset: { ccMonitorLines: '' } });
        const emptyConnect = P.ui.button({ label: t('cyd_creator.monitor.connect'), icon: 'plug', small: true });
        const empty = P.ui.empty({ icon: 'terminal', title: t('cyd_creator.monitor.empty_title'), text: t('cyd_creator.monitor.empty'), actions: [emptyConnect], cls: 'cydc-monitor-empty', dataset: { ccMonitorEmpty: '' } });
        const emptyText = Array.from(empty.childNodes).find(n => n.className === 'cydc-empty-text');
        const noMatch = P.ui.empty({ icon: 'search', title: t('cyd_creator.monitor.no_match'), cls: 'cydc-monitor-empty', dataset: { ccMonitorNoMatch: '' } });
        noMatch.hidden = true;
        const group = (cls, ...nodes) => el('div', { class: 'cydc-monitor-group ' + cls }, nodes);
        const panel = el('div', { class: 'cydc-monitor' },
            el('div', { class: 'cydc-log-head cydc-monitor-head' },
                group('is-connection', statusPill, connectBtn, disconnectBtn, resetBtn, baudSelect),
                group('is-view',
                    el('label', { class: 'cydc-checkline cydc-monitor-stamps', title: t('cyd_creator.monitor.timestamps') }, stampBox, P.ui.icon('clock'), el('span', { text: t('cyd_creator.monitor.timestamps') })),
                    el('span', { class: 'cydc-monitor-search' }, P.ui.icon('search'), filterInput)),
                group('is-output', pauseBtn, clearBtn, copyBtn, attachBtn)),
            notice, empty, noMatch, lines);

        // The agent panel is created after the monitor (app.js): look it up when it is needed.
        const agent = () => (inst.agent && typeof inst.agent.attachLog === 'function' ? inst.agent : null);

        const connecting = () => !!state.connecting && state.connecting.gen === state.gen;
        // syncConnect disables both Connect buttons while a connect is in flight.
        function syncConnect() {
            const busy = connecting();
            const usable = manager.support().ok;
            [connectBtn, emptyConnect].forEach(button => {
                button.disabled = busy || !usable;
                P.ui.setBusy(button, busy);
            });
        }

        function setStatus(status, noticeKey, vars) {
            state.status = status;
            statusPill.dataset.ccMonitorStatus = status;
            if (STATUS_TONES[status]) statusPill.dataset.tone = STATUS_TONES[status];
            else delete statusPill.dataset.tone;
            statusPill.textContent = t('cyd_creator.monitor.status_' + status);
            const connected = status === 'connected';
            const support = manager.support();
            connectBtn.hidden = connected;
            syncConnect();
            disconnectBtn.hidden = !connected;
            resetBtn.disabled = !connected;
            attachBtn.hidden = !(agent() || (P.agent && typeof P.agent.create === 'function'));
            notice.hidden = !noticeKey && support.ok;
            noticeText.textContent = noticeKey ? t(noticeKey, vars) : (support.ok ? '' : t(unsupportedKey(support.reason)));
            // The empty view says what to do next.
            emptyConnect.hidden = connected || !support.ok;
            // Without serial access connecting is no next step; the notice says what is.
            if (emptyText) emptyText.hidden = !support.ok;
            if (emptyText) emptyText.textContent = t(connected ? 'cyd_creator.monitor.waiting' : 'cyd_creator.monitor.empty');
        }

        function showEmpty() {
            const none = ring.size() === 0;
            const unmatched = !none && !!state.filter && !lines.firstChild;
            empty.hidden = !none;
            noMatch.hidden = !unmatched;
            panel.classList.toggle('is-empty', none || unmatched);
        }

        // ── lines ──
        function visible(entry) {
            return !state.filter || entry.text.toLowerCase().includes(state.filter);
        }
        function lineNode(entry) {
            const level = levelOf(entry.text);
            const node = el('div', { class: 'cydc-monitor-line' + (level ? ' is-' + level : ''), dataset: { ccMonitorLine: String(entry.id) } },
                prefs.timestamps ? el('span', { class: 'cydc-monitor-time', text: formatTime(entry.time) + ' ' }) : null,
                el('span', { class: 'cydc-monitor-text', text: entry.text.replace(ANSI, '') }));
            const addresses = parseBacktrace(entry.text);
            if (addresses.length) {
                node.classList.add('is-backtrace');
                node.appendChild(P.ui.button({ label: t('cyd_creator.monitor.decode'), icon: 'search', small: true, dataset: { ccMonitorDecode: String(entry.id) }, attrs: { onClick: () => decode(entry, addresses, node) } }));
                const known = state.decoded.get(entry.id);
                if (known) node.appendChild(known);
            }
            return node;
        }
        function renderAll() {
            const entries = ring.all().filter(visible);
            lines.replaceChildren(...entries.map(lineNode));
            state.rendered = state.seq;
            showEmpty();
            lines.scrollTop = lines.scrollHeight;
        }
        function renderNew() {
            renderTimer = 0;
            if (state.paused || state.disposed) return;
            const fresh = ring.all().filter(entry => entry.id > state.rendered && visible(entry));
            state.rendered = state.seq;
            const stick = lines.scrollHeight - lines.scrollTop - lines.clientHeight < 24;
            fresh.forEach(entry => lines.appendChild(lineNode(entry)));
            while (lines.childElementCount > MAX_LINES) lines.firstElementChild.remove();
            showEmpty();
            if (stick) lines.scrollTop = lines.scrollHeight;
        }
        function addLine(text) {
            state.seq += 1;
            ring.push({ id: state.seq, time: Date.now(), text });
            if (!renderTimer && !state.disposed) renderTimer = setTimeout(renderNew, RENDER_MS);
        }
        function onData(splitter, chunk) {
            if (state.splitter !== splitter) return;
            state.splitter.push(chunk).forEach(addLine);
            clearTimeout(partialTimer);
            if (state.splitter.pending()) {
                partialTimer = setTimeout(() => { if (state.splitter && state.splitter.pending()) addLine(state.splitter.flush()); }, PARTIAL_FLUSH_MS);
            }
        }

        async function decode(entry, addresses, node) {
            const buildId = (P.flasher && P.flasher.lastFlashed(inst.projectId)) || ((inst.lastGreenBuild() || {}).id) || '';
            const box = el('div', { class: 'cydc-monitor-frames', dataset: { ccMonitorFrames: String(entry.id) } });
            const old = node.querySelector('.cydc-monitor-frames');
            if (old) old.remove();
            node.appendChild(box);
            if (!buildId) { box.textContent = t('cyd_creator.monitor.decode_no_build'); return; }
            box.textContent = t('cyd_creator.monitor.decoding');
            try {
                const frames = await P.api.decodeBacktrace(buildId, addresses);
                box.replaceChildren(el('p', { class: 'cydc-monitor-frames-head', text: t('cyd_creator.monitor.decoded_with', { build: buildId }) }),
                    el('ol', {}, frames.map(f => el('li', {},
                        el('code', { text: f.address }), ' ', el('strong', { text: f.function || '??' }),
                        f.file ? el('span', { class: 'cydc-monitor-where', text: ' ' + f.file + (f.line ? ':' + f.line : '') }) : null))));
                state.decoded.set(entry.id, box);
            } catch (err) {
                box.textContent = P.errors.message(t, err);
            }
        }

        // ── serial session ──
        // stopSession closes the current session. A call made while another one still runs waits for it.
        function stopSession() {
            clearTimeout(partialTimer);
            const { lease, stopReader, splitter } = state;
            state.lease = null;
            state.stopReader = null;
            const earlier = state.stopping;
            const done = (async () => {
                await earlier;
                if (stopReader) await stopReader();
                if (lease) await lease.release();
                if (splitter && splitter.pending()) addLine(splitter.flush());
                if (state.splitter === splitter) state.splitter = null;
            })();
            state.stopping = done.catch(() => {});
            return done;
        }
        function supersede() {
            state.gen += 1;
            syncConnect();
            return state.gen;
        }
        // endSession also cancels a connect in flight; the status is set unless something newer happened.
        async function endSession(status, noticeKey) {
            const gen = supersede();
            await stopSession();
            if (!state.disposed && gen === state.gen) setStatus(status, noticeKey);
        }
        // connect keeps one run in flight: further calls get its promise and add their reset request.
        function connect(opts) {
            const reset = !!(opts && opts.reset);
            if (state.disposed) return Promise.resolve(false);
            if (connecting()) {
                state.connecting.reset = state.connecting.reset || reset;
                return state.connecting.promise;
            }
            const prior = state.connecting ? state.connecting.promise : null;
            const run = { gen: supersede(), reset, promise: null };
            state.connecting = run;
            syncConnect();
            run.promise = runConnect(run, prior);
            return run.promise;
        }
        // runConnect opens one session. A superseded run only releases the lease it got itself and
        // leaves the newer state alone.
        async function runConnect(run, prior) {
            const stale = () => state.disposed || run.gen !== state.gen;
            const selectedBaud = () => Number(baudSelect.value) || DEFAULT_BAUD;
            let lease = null;
            const abandon = async () => {
                if (lease) await lease.release();
                return false;
            };
            try {
                // D2: the desktop serial policy (loaded first when not known yet) decides before any port.
                const support = await manager.ensure();
                if (stale()) return false;
                if (!support.ok) {
                    await stopSession();
                    if (!stale()) setStatus('disconnected', unsupportedKey(support.reason));
                    return false;
                }
                if (!manager.hasPort()) {
                    const port = await manager.request();
                    if (!port || stale()) return false;
                }
                // A cancelled run may still hold the monitor's lease: let it finish first.
                if (prior) await prior;
                for (;;) {
                    await stopSession();
                    if (stale()) return false;
                    lease = await manager.acquire('monitor', {
                        revocable: true,
                        onRevoke: () => endSession('flashing', 'cyd_creator.monitor.flashing')
                    });
                    if (stale()) return await abandon();
                    state.lease = lease;
                    const baud = selectedBaud();
                    await lease.open(baud);
                    if (stale()) return await abandon();
                    await lease.setSignals({ dataTerminalReady: false, requestToSend: false });
                    if (stale()) return await abandon();
                    // The rate changed while the port opened: open it once more with the new one.
                    if (baud !== selectedBaud()) continue;
                    const session = lease;
                    const splitter = createLineSplitter();
                    state.splitter = splitter;
                    state.stopReader = session.startReader(chunk => onData(splitter, chunk), (error, stopped) => {
                        if (stopped || state.disposed || state.lease !== session) return;
                        endSession(error ? 'lost' : 'disconnected', error ? 'cyd_creator.error.CYD_FLASH_DISCONNECTED' : '');
                    });
                    setStatus('connected');
                    if (run.reset) {
                        await lease.reset();
                        run.reset = false;
                        if (stale()) return await abandon();
                    }
                    if (baud === selectedBaud()) return true;
                }
            } catch (err) {
                if (stale()) return await abandon();
                await stopSession();
                if (stale()) return false;
                const code = P.serial.classify(err);
                const reason = err && err.details && err.details.reason;
                const key = code === 'CYD_SERIAL_UNSUPPORTED' && reason ? unsupportedKey(reason) : (code ? 'cyd_creator.error.' + code : 'cyd_creator.monitor.connect_failed');
                // A flash that took the port while this run waited is no error.
                if (code === 'CYD_FLASH_PORT_BUSY' && manager.owner() === 'flasher') setStatus('flashing', 'cyd_creator.monitor.flashing');
                else setStatus('disconnected', key);
                return false;
            } finally {
                if (state.connecting === run) {
                    state.connecting = null;
                    syncConnect();
                }
            }
        }
        function disconnect() {
            return endSession('disconnected');
        }

        b.on(connectBtn, 'click', () => connect({}));
        b.on(emptyConnect, 'click', () => connect({}));
        b.on(disconnectBtn, 'click', disconnect);
        b.on(resetBtn, 'click', async () => {
            if (!state.lease) return;
            try { await state.lease.reset(); } catch (err) { setStatus(state.status, 'cyd_creator.error.CYD_FLASH_DISCONNECTED'); }
        });
        b.on(baudSelect, 'change', () => {
            prefs.baud = Number(baudSelect.value) || DEFAULT_BAUD;
            writePrefs(prefs);
            if (state.status === 'connected') connect({});
        });
        b.on(stampBox, 'change', () => { prefs.timestamps = stampBox.checked; writePrefs(prefs); renderAll(); });
        b.on(filterInput, 'input', () => { state.filter = filterInput.value.trim().toLowerCase(); renderAll(); });
        b.on(pauseBtn, 'click', () => {
            state.paused = !state.paused;
            pauseBtn.setAttribute('aria-pressed', state.paused ? 'true' : 'false');
            const pauseLabel = t(state.paused ? 'cyd_creator.monitor.resume' : 'cyd_creator.monitor.pause');
            P.ui.setLabel(pauseBtn, pauseLabel);
            P.ui.setIcon(pauseBtn, state.paused ? 'play' : 'pause');
            pauseBtn.setAttribute('title', pauseLabel);
            if (!state.paused) renderAll();
        });
        b.on(clearBtn, 'click', () => { ring.clear(); state.decoded.clear(); renderAll(); });
        b.on(copyBtn, 'click', () => {
            const text = ring.all().filter(visible).map(e => (prefs.timestamps ? formatTime(e.time) + ' ' : '') + e.text).join('\n');
            if (!text.trim()) { setStatus(state.status, 'cyd_creator.monitor.attach_empty'); return; }
            if (typeof navigator === 'undefined' || !navigator.clipboard || typeof navigator.clipboard.writeText !== 'function') return;
            navigator.clipboard.writeText(text).then(() => {
                P.ui.setLabel(copyBtn, t('cyd_creator.dock.copied'));
                P.ui.setIcon(copyBtn, 'check');
                clearTimeout(copyTimer);
                copyTimer = setTimeout(() => { P.ui.setLabel(copyBtn, t('cyd_creator.monitor.copy')); P.ui.setIcon(copyBtn, 'copy'); }, 1500);
            }, () => {});
        });
        b.on(attachBtn, 'click', () => {
            const target = agent();
            if (!target) return;
            const selection = typeof window.getSelection === 'function' ? window.getSelection() : null;
            const selected = selection && !selection.isCollapsed && lines.contains(selection.anchorNode) ? String(selection) : '';
            const text = selected ? attachText(selected.split('\n')) : attachText(ring.all().filter(visible).map(e => e.text));
            if (!text.trim()) { setStatus(state.status, 'cyd_creator.monitor.attach_empty'); return; }
            target.attachLog(text);
        });
        b.add(manager.on((type, detail) => {
            if (state.disposed) return;
            if (type === 'disconnect' && state.lease && detail === manager.port()) {
                endSession('lost', 'cyd_creator.error.CYD_FLASH_DISCONNECTED');
            } else if (type === 'policy') {
                // D2: a policy that no longer allows Web Serial ends the session, like Quick Connect.
                const support = manager.support();
                if (!support.ok && (state.lease || connecting())) endSession('disconnected', unsupportedKey(support.reason));
                else setStatus(state.status);
            } else if (type === 'owner' && detail === '' && state.status === 'flashing' && !state.lease) {
                // The flash ended without handing the port back (monitor toggle off, failure, abort).
                setStatus('disconnected');
            }
        }));

        inst.dock.registerTab('monitor', { labelKey: 'cyd_creator.dock.monitor', mount: host => { host.appendChild(panel); setStatus(state.status); renderAll(); } });
        setStatus('disconnected');

        const controller = {
            connect,
            disconnect,
            status: () => state.status,
            lines: () => ring.all().map(e => e.text),
            dispose() {
                state.disposed = true;
                state.gen += 1;
                clearTimeout(partialTimer);
                clearTimeout(renderTimer);
                clearTimeout(copyTimer);
                stopSession();
                b.dispose();
            }
        };
        return controller;
    }

    P.monitor = { attach, createRing, createLineSplitter, parseBacktrace, attachText, formatTime, levelOf, MAX_LINES, ATTACH_MAX_BYTES, BAUD_RATES };
})();
