/* StarTrader music: host side of the sandboxed Strudel frame (lazy frame, queue, debounce, volume, suspend, unlock). */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const PROTOCOL = 1;
    const STATES = Object.freeze(['off', 'loading', 'playing', 'blocked', 'suspended', 'error', 'unavailable']);
    const DEFAULT_SRC = '/api/desktop/startrader/strudel';
    const DEBOUNCE_MS = 400;
    const DOWNGRADE_HOLD_MS = 6000;
    const READY_TIMEOUT_MS = 15000;
    const ACK_TIMEOUT_MS = 8000;
    const STOP_DELAY_MS = 300;
    const SUSPEND_REMOVE_MS = 60000;
    const GAIN_DEBOUNCE_MS = 250;
    const MAX_FAILURES = 3;
    const INTENSITY = Object.freeze({ cruise: 0, tension: 1, combat: 2, combat_heavy: 3 });
    const IMMEDIATE = Object.freeze(['title', 'win', 'loss', 'hyper']);

    function clamp(v, lo, hi) {
        const n = Number(v);
        if (!Number.isFinite(n)) return lo;
        return n < lo ? lo : (n > hi ? hi : n);
    }

    function defaultTimers() {
        return {
            setTimeout: function (fn, ms) { return root.setTimeout(fn, ms); },
            clearTimeout: function (id) { return root.clearTimeout(id); },
            now: function () { return root.performance && root.performance.now ? root.performance.now() : Date.now(); }
        };
    }

    function create(opts) {
        const o = opts || {};
        const timers = Object.assign(defaultTimers(), o.timers || {});
        // The frame address is fixed: no option can change it. A test supplies a fake frame through o.host's document only.
        const src = DEFAULT_SRC;
        const label = typeof o.label === 'string' ? o.label : '';
        const frameTitle = typeof o.title === 'string' ? o.title : '';
        const control = typeof root.AbortController === 'function' ? new root.AbortController() : null;

        let volume = clamp(o.volume === undefined ? 0.6 : o.volume, 0, 1);
        let muted = o.muted === true;
        let stateName = 'off';
        let frame = null, ready = false, gainMode = null;
        let situation = null, wantParams = null, target = null;       // the applied target
        let scheduled = null;                                         // { name, params, code, deadline, downgrade }
        let request = 0, inflight = 0, ackedRequest = 0, inflightCode = null, ackedCode = null;
        let pendingPlay = null, playedCode = null, quickNext = false;   // quickNext: the next play must not wait for a bar
        let failures = 0, suspended = false, disposed = false;
        const badCodes = new Set();
        const warned = new Set();
        const t = { ready: null, ack: null, change: null, stop: null, suspend: null, gain: null };

        function level() { return muted ? 0 : volume * volume * 0.85; }

        function clear(name) {
            if (t[name] !== null) { timers.clearTimeout(t[name]); t[name] = null; }
        }

        function snapshot() {
            return {
                state: stateName, situation: situation, target: target, request: request, gainMode: gainMode,
                frame: !!frame, volume: volume, muted: muted, failures: failures
            };
        }

        function notify() {
            if (typeof o.onChange !== 'function') return;
            try { o.onChange(snapshot()); } catch (e) { /* a listener must not break the music */ }
        }

        function setState(next) {
            if (stateName === next) return;
            stateName = next;
            notify();
        }

        function post(msg) {
            if (!frame) return false;
            try {
                const w = frame.contentWindow;
                if (!w) return false;
                w.postMessage(Object.assign({ startrader: PROTOCOL }, msg), '*');
                return true;
            } catch (e) {
                return false;
            }
        }

        // A stop supersedes any request still in flight, so its acknowledgement is no longer awaited.
        function postStop() {
            clear('ack');
            inflight = 0;
            inflightCode = null;
            post({ type: 'stop', request: request });
        }

        function compile(name, params) {
            const p = gainMode === 'code' ? Object.assign({}, params, { master: level() }) : params;
            return ST.musicTracks.build(name, p);
        }

        function setBlockedView(blocked) {
            if (!frame) return;
            // Never display none or visibility hidden: a browser holds such a frame back for seconds (or for good) and the
            // music would start late. The host's own size and opacity hide the frame while it needs no click.
            frame.ariaHidden = blocked ? 'false' : 'true';
            frame.tabIndex = blocked ? 0 : -1;
            frame.className = blocked ? 'stt-music-frame stt-music-unlock' : 'stt-music-frame';
        }

        function removeFrame() {
            clear('ready');
            clear('ack');
            if (frame) {
                try { if (typeof frame.remove === 'function') frame.remove(); else if (frame.parentNode) frame.parentNode.removeChild(frame); } catch (e) { /* already gone */ }
            }
            frame = null;
            ready = false;
            inflight = 0;
            inflightCode = null;
            pendingPlay = null;
            playedCode = null;
        }

        function fail() {
            removeFrame();
            failures++;
            setState(failures >= MAX_FAILURES ? 'unavailable' : 'error');
        }

        function createFrame() {
            const doc = (o.host && o.host.ownerDocument) || root.document;
            if (!doc || !o.host) return false;
            const f = doc.createElement('iframe');
            f.sandbox = 'allow-scripts';
            f.allow = 'autoplay';
            f.referrerPolicy = 'no-referrer';
            f.className = 'stt-music-frame';
            f.title = frameTitle;
            f.ariaHidden = 'true';
            f.tabIndex = -1;
            f.src = src;
            frame = f;
            ready = false;
            // The first load is the player page. A second load of the same frame means the document inside navigated away:
            // such a document must never receive play messages, so the session ends.
            let loads = 0;
            if (typeof f.addEventListener === 'function') {
                f.addEventListener('load', function () {
                    if (frame !== f || disposed) return;
                    loads++;
                    if (loads > 1) fail();
                });
            }
            o.host.appendChild(f);
            t.ready = timers.setTimeout(function () { t.ready = null; if (frame === f && !ready) fail(); }, READY_TIMEOUT_MS);
            setState('loading');
            return true;
        }

        function audible() { return !disposed && !suspended && stateName !== 'unavailable' && level() > 0; }

        function sendPlay(code) {
            if (!frame || !ready || code === null) return;
            if (badCodes.has(code) || code === playedCode) return;
            if (inflight) { pendingPlay = code; return; }
            request++;
            inflight = request;
            inflightCode = code;
            playedCode = code;
            pendingPlay = null;
            post({ type: 'play', request: request, code: code, label: label, quick: quickNext });
            quickNext = false;
            clear('ack');
            const mine = request;
            t.ack = timers.setTimeout(function () { t.ack = null; if (inflight === mine) fail(); }, ACK_TIMEOUT_MS);
            if (stateName !== 'blocked' && stateName !== 'playing') setState('loading');
            else notify();
        }

        function ensurePlaying() {
            if (!audible() || target === null) return;
            if (badCodes.has(target)) return;
            if (!frame) {
                if (!createFrame()) return;
                pendingPlay = target;
                return;
            }
            if (!ready) { pendingPlay = target; return; }
            sendPlay(target);
        }

        function applyScheduled() {
            clear('change');
            const s = scheduled;
            scheduled = null;
            if (!s || disposed) return;
            situation = s.name;
            quickNext = s.quick === true;
            wantParams = s.params;
            target = s.code;
            notify();
            ensurePlaying();
        }

        function setSituation(name, params, opt) {
            if (disposed) return false;
            const track = ST.musicTracks;
            if (typeof name !== 'string' || !track || track.SITUATIONS.indexOf(name) < 0) return false;
            let code;
            try { code = compile(name, params); } catch (e) { return false; }
            if (code === target) {
                // the request returned to what already plays: drop any pending change
                if (scheduled) { scheduled = null; clear('change'); }
                return false;
            }
            const now = timers.now();
            const oo = opt || {};
            const next = INTENSITY[name], cur = situation === null ? undefined : INTENSITY[situation];
            let delay = DEBOUNCE_MS;
            let downgrade = false;
            let deadline = now + delay;
            if (oo.immediate !== true && next !== undefined && cur !== undefined && next < cur) {
                downgrade = true;
                deadline = scheduled && scheduled.downgrade ? scheduled.deadline : now + DOWNGRADE_HOLD_MS;
                delay = Math.max(0, deadline - now);
            } else if (oo.immediate === true || IMMEDIATE.indexOf(name) >= 0) {
                delay = 0;
            }
            clear('change');
            scheduled = { name: name, params: params, code: code, deadline: deadline, downgrade: downgrade, quick: oo.quick === true || delay <= 0 && IMMEDIATE.indexOf(name) >= 0 };
            if (delay <= 0) applyScheduled();
            else t.change = timers.setTimeout(applyScheduled, delay);
            return true;
        }

        function rebuildForGain() {
            if (!situation || !wantParams) return;
            try { target = compile(situation, wantParams); } catch (e) { return; }
        }

        function postLevel() {
            if (frame && ready) post({ type: 'volume', request: request, value: Math.min(1, level()) });
        }

        function levelChanged(wasAudible) {
            if (disposed) return;
            if (level() <= 0) {
                // muted or silent: fade out in the frame, then stop the scheduler
                clear('gain');
                if (frame && ready) {
                    postLevel();
                    clear('stop');
                    t.stop = timers.setTimeout(function () {
                        t.stop = null;
                        if (level() > 0) return;
                        postStop();
                        playedCode = null;
                    }, STOP_DELAY_MS);
                }
                return;
            }
            clear('stop');
            if (gainMode === 'code') {
                rebuildForGain();
                clear('gain');
                if (!wasAudible) {
                    playedCode = null;
                    ensurePlaying();
                } else {
                    t.gain = timers.setTimeout(function () { t.gain = null; playedCode = null; ensurePlaying(); }, GAIN_DEBOUNCE_MS);
                }
                return;
            }
            postLevel();
            if (!wasAudible) ensurePlaying();
        }

        function setVolume(value) {
            if (disposed) return;
            const was = level() > 0;
            volume = clamp(value, 0, 1);
            levelChanged(was);
        }

        function setMuted(value) {
            if (disposed) return;
            const was = level() > 0;
            muted = value === true;
            levelChanged(was);
        }

        function suspend() {
            if (disposed || suspended) return;
            suspended = true;
            clear('stop');
            clear('gain');
            if (frame) postStop();
            playedCode = null;
            setState('suspended');
            clear('suspend');
            t.suspend = timers.setTimeout(function () {
                t.suspend = null;
                if (!suspended) return;
                removeFrame();
                setState('off');
            }, SUSPEND_REMOVE_MS);
        }

        function resume() {
            if (disposed || !suspended) return;
            suspended = false;
            clear('suspend');
            if (stateName === 'suspended') setState('off');
            playedCode = null;
            if (frame && ready && audible()) postLevel();
            ensurePlaying();
        }

        function unlock() {
            if (disposed || suspended) return;
            // A gesture changes nothing while the wanted track plays or was already sent to a ready player that is not held back
            // by the browser: a second send would restart the track and repaint the screens under the pressed button.
            if (target !== null && playedCode === target && ready && stateName !== 'blocked' && stateName !== 'error') return;
            if (stateName === 'blocked' || stateName === 'error') playedCode = null;
            ensurePlaying();
        }

        // The in-flight request is answered: remember it as the last acknowledged one.
        function settle() {
            clear('ack');
            ackedRequest = inflight;
            ackedCode = inflightCode;
            inflight = 0;
            inflightCode = null;
        }

        // A newer code that arrived while a request was in flight is sent now.
        function flushPending() {
            if (pendingPlay === null) return;
            if (pendingPlay === playedCode || badCodes.has(pendingPlay)) { pendingPlay = null; return; }
            if (audible()) sendPlay(pendingPlay);
        }

        function acknowledge(kind) {
            settle();
            if (kind === 'playing') {
                setBlockedView(false);
                setState('playing');
            } else {
                setBlockedView(true);
                setState('blocked');
            }
            flushPending();
        }

        function onError(data) {
            const wasInflight = inflight !== 0 && data.request === inflight;
            const code = wasInflight ? inflightCode : ackedCode;
            const text = typeof data.message === 'string' ? data.message.slice(0, 500) : '';
            const key = situation || '';
            if (!warned.has(key)) {
                warned.add(key);
                if (root.console && root.console.warn) root.console.warn('[startrader] music', text);
            }
            if (code) badCodes.add(code);
            if (wasInflight) settle();
            postStop();
            playedCode = null;
            setBlockedView(false);
            setState('error');
            flushPending();
        }

        function onMessage(event) {
            if (disposed || !frame || !event) return;
            const data = event.data;
            if (event.source !== frame.contentWindow || event.origin !== 'null') return;
            if (!data || typeof data !== 'object' || data.startrader !== PROTOCOL) return;
            const type = data.type;
            // The player's own origin check failed (a proxy that rewrites the Host header) or its scripts are missing:
            // the music cannot work in this session, so it is reported as unavailable at once instead of loading for ever.
            if (type === 'origin') {
                failures = MAX_FAILURES;
                removeFrame();
                setState('unavailable');
                return;
            }
            if (type === 'failed') { fail(); return; }
            if (type === 'ready') {
                if (ready) return;
                ready = true;
                clear('ready');
                gainMode = data.message === 'gain:code' ? 'code' : 'native';
                if (gainMode === 'code') rebuildForGain();
                if (!audible()) { notify(); return; }
                postLevel();
                pendingPlay = null;
                notify();
                if (target !== null) sendPlay(target);
                return;
            }
            if (type !== 'playing' && type !== 'sound' && type !== 'error' && type !== 'runtime') return;
            if (!Number.isSafeInteger(data.request)) return;
            const current = inflight !== 0 && data.request === inflight;
            const lastAcked = ackedRequest !== 0 && data.request === ackedRequest;
            if (type === 'runtime') {
                // A scheduler or synth log line during playback: noted once per situation, never a reason to silence the code for good.
                const key = 'runtime:' + (situation || '');
                if ((current || lastAcked) && !warned.has(key)) {
                    warned.add(key);
                    if (root.console && root.console.warn) root.console.warn('[startrader] music', typeof data.message === 'string' ? data.message.slice(0, 500) : '');
                }
                return;
            }
            if (type === 'error') {
                if (current || lastAcked) onError(data);
                return;
            }
            if (current) { acknowledge(type); return; }
            if (type === 'playing' && lastAcked) {
                setBlockedView(false);
                setState('playing');
            }
        }

        if (control && typeof root.addEventListener === 'function') {
            root.addEventListener('message', onMessage, { signal: control.signal });
        }

        function dispose() {
            if (disposed) return;
            if (frame) postStop();
            disposed = true;
            Object.keys(t).forEach(clear);
            removeFrame();
            if (control) control.abort();
            scheduled = null;
            setState('off');
        }

        return {
            setSituation: setSituation, setVolume: setVolume, setMuted: setMuted, suspend: suspend, resume: resume,
            unlock: unlock, state: snapshot, dispose: dispose
        };
    }

    ST.music = {
        create: create, PROTOCOL: PROTOCOL, STATES: STATES,
        DEBOUNCE_MS: DEBOUNCE_MS, DOWNGRADE_HOLD_MS: DOWNGRADE_HOLD_MS
    };
})(typeof window !== 'undefined' ? window : globalThis);
