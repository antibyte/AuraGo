// The call from the phone booth: Live Speech through a telephone line, tones, captions, failure cases.
// NS.createPhone(inst) -> {start(), hangUp(), dispose()}
// start() follows E at the booth; it calls inst.city.setBooth(true) and setDuck. hangUp() (also when the city ends
// the booth view) calls inst.city.setBooth(false) and setDuck(0); it must be harmless when no call runs.
// Tones and filter load on demand (loader entry 'system-world-phone'), the speech runtime with entry 'live-speech'.
// The booth shows the call from NS.boothLine (sysworld-booth.js documents its shape).
// The microphone is asked for only inside start(), and only this file's own Live Speech session is ever stopped.
(function () {
    'use strict';
    const NS = window.SysWorld = window.SysWorld || {};

    const DUCK = .55, DIGITS = '247';
    // Milliseconds. The agent picks up after at least one full ring and never in the middle of a ring tone.
    const MIN_RING = 2200, RING_CYCLE = 5000, RING_TONE = 1150, LIFT_PATIENCE = 2800;
    const BUSY_TONE = 6000, NONE_TONE = 4500, ENDED_TONE = 2800, LINGER = 7000, CONNECTED_NOTE = 5000, PROMPT_AFTER = 2500;
    const CAPTIONS_KEY = 'aurago.desktop.sysworld.phone.captions';
    const CHANNELS_KEY = 'aurago.desktop.sysworld.channels';
    // Kept by the Live Speech panel; the booth calls with the same profile and headset.
    const PROFILE_KEY = 'aurago.realtimeSpeech.profileId.v1', AUDIO_KEY = 'aurago.realtimeSpeech.audioDevice.v1';
    const LOOK_SPEED = .0028, LOOK_STEP = .14, LOOK = { yaw: .8, up: .3, down: .42 };

    // Failure code -> [text key, English]. Codes are those of realtime-speech/core.js plus 'insecure'.
    const BUSY = ['busy', 'You are already talking to the agent somewhere else. End that call, then ring again.'];
    const NOT_SET_UP = ['not_set_up', 'No number yet: set up a Live Speech profile in the settings.'];
    const FAILURES = {
        session_active: BUSY, session_busy: BUSY, cancelled: BUSY,
        disabled: ['disabled', 'Live Speech is switched off. Switch it on in the settings.'],
        profile_unavailable: NOT_SET_UP, unsupported_provider: NOT_SET_UP,
        key_missing: ['key_missing', 'The Live Speech profile has no API key yet. Add it in the settings.'],
        mic_denied: ['mic_denied', 'Your browser may not use the microphone. Allow it in the address bar and ring again.'],
        mic_missing: ['mic_missing', 'There is no microphone. Plug one in and ring again.'],
        mic_unavailable: ['mic_unavailable', 'The microphone does not answer. Close other programs that use it and ring again.'],
        offline: ['offline', 'The server cannot be reached. Check the connection and ring again.'],
        server_error: ['server_error', 'The server has a problem. Try again in a moment.'],
        rate_limited: ['rate_limited', 'Too many calls in a short time. Wait a moment, then ring again.'],
        forbidden: ['forbidden', 'You are not allowed to call from here. Sign in again.'],
        request_failed: ['no_connection', 'The call did not go through. Try again in a moment.'],
        connection_lost: ['connection_lost', 'The connection was lost.'],
        provider_error: ['provider_error', 'The speech service ended the call.'],
        ended: ['ended', 'The call was ended.'],
        insecure: ['insecure', 'This page is not secure, so the browser gives no microphone. Open AuraGo with https.'],
    };
    const BUSY_CODES = new Set(['session_active', 'session_busy', 'cancelled']);
    const SETUP_CODES = new Set(['disabled', 'profile_unavailable', 'unsupported_provider', 'key_missing']);

    const ICONS = {
        mic: '<rect x="9" y="3.5" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3M8.5 21h7"/>',
        micOff: '<path d="M9 8v3.5a3 3 0 0 0 5 2.2M15 10.5v-4a3 3 0 0 0-5.7-1.3M5.5 11.5a6.5 6.5 0 0 0 10.6 5M18.5 11.5a6.5 6.5 0 0 1-.4 2.2M12 18v3M8.5 21h7M4 4l16 16"/>',
        captions: '<rect x="3.5" y="5.5" width="17" height="13" rx="3"/><path d="M10.5 10.3a2.2 2.2 0 1 0 0 3.4M17 10.3a2.2 2.2 0 1 0 0 3.4"/>',
        hangUp: '<path d="M2.8 14.4c5.1-5 13.3-5 18.4 0l-2 2.6-3.7-1.7v-2.7c-2.3-.8-4.7-.8-7 0v2.7L4.8 17z"/>',
    };
    const svg = name => '<svg class="sw-glyph" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + ICONS[name] + '</svg>';

    const stored = key => { try { return localStorage.getItem(key); } catch (_) { return null; } };
    const store = (key, value) => { try { if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value); } catch (_) { } };
    const clamp = (v, low, high) => v < low ? low : v > high ? high : v;

    // The last sentence of a growing transcript, short enough for one or two caption lines.
    function lastSentence(value, limit = 150) {
        const parts = String(value || '').replace(/\s+/g, ' ').trim().split(/(?<=[.!?…])\s+|(?<=[。！？])/).filter(Boolean);
        let sentence = (parts[parts.length - 1] || '').trim();
        if (sentence.length <= limit) return sentence;
        sentence = sentence.slice(-limit);
        const space = sentence.indexOf(' ');
        return '…' + (space >= 0 && space < limit / 2 ? sentence.slice(space + 1) : sentence);
    }

    function errorCode(error) {
        if (error && typeof error.code === 'string' && error.code) return error.code;
        const status = error && error.status;
        if (status === 429) return 'rate_limited';
        if (status === 401 || status === 403) return 'forbidden';
        if (status >= 500) return 'server_error';
        if (status) return 'request_failed';
        return error && error.name === 'TypeError' ? 'offline' : 'request_failed';
    }

    NS.createPhone = function (inst) {
        let call = null, disposed = false, lingering = null, tonesContext = null;

        function text(key, fallback) {
            const full = 'sysworld.phone.' + key, value = inst.L ? inst.L(full) : '';
            return value && value !== full ? value : fallback;
        }
        const alive = c => call === c && !c.over;
        const now = () => performance.now();
        const later = (c, ms, run) => {
            const id = window.setTimeout(() => { c.timers.delete(id); run(); }, ms);
            c.timers.add(id);
        };
        const wait = (c, ms) => new Promise(resolve => later(c, ms, resolve));
        const clearTimers = c => { c.timers.forEach(id => window.clearTimeout(id)); c.timers.clear(); };

        // --- tones ----------------------------------------------------------------------------------------------------
        // Their own context: the city's master is ducked during the call. Its mute switch and volume count here too.
        function toneLevel() {
            const sound = inst.sound;
            if (!sound) return 1;
            if (sound.enabled && !sound.enabled()) return 0;
            const volume = sound.stats?.().volume;
            return Number.isFinite(volume) ? Math.min(1.5, volume / .34) : 1;
        }
        function closeAudio(context = tonesContext) {
            if (!context) return;
            if (context === tonesContext) tonesContext = null;
            if (context.state !== 'closed') void context.close()?.catch?.(() => { });
        }
        function openAudio(c) {
            const AudioContextClass = window.AudioContext || window.webkitAudioContext;
            if (!AudioContextClass) return;
            try {
                closeAudio();
                tonesContext = c.context = new AudioContextClass({ latencyHint: 'interactive' });
                c.gain = c.context.createGain();
                c.gain.gain.value = 0;
                c.gain.connect(c.context.destination);
                void c.context.resume()?.catch?.(() => { });
            } catch (_) { c.context = null; }
        }
        function tone(c, name, argument) {
            if (!c.tones) return;
            c.gain.gain.value = toneLevel();
            c.tones[name](argument);
        }

        // --- the city around the call ---------------------------------------------------------------------------------
        // The music channel is silent for the call only; the stored mix stays as the user left it.
        function hushMusic(c) {
            const sound = inst.sound, before = sound?.stats?.().channels?.music;
            if (!sound?.setChannel || !(before > 0)) return;
            const saved = stored(CHANNELS_KEY);
            sound.setChannel('music', 0);
            store(CHANNELS_KEY, saved);
            c.music = before;
        }
        function restoreMusic(c) {
            // A slider the user moved during the call wins.
            if (c.music && inst.sound?.stats?.().channels?.music === 0) {
                const saved = stored(CHANNELS_KEY);
                inst.sound.setChannel('music', c.music);
                store(CHANNELS_KEY, saved);
            }
            c.music = 0;
        }

        // --- on the screen: one caption line and a small button row ---------------------------------------------------
        function button(name, run) {
            const node = document.createElement('button');
            node.type = 'button';
            node.className = 'sw-phone-btn sw-phone-' + name;
            node.addEventListener('click', run);
            return node;
        }
        function label(node, value) { node.setAttribute('aria-label', value); node.title = value; }
        function buildView(c) {
            const view = document.createElement('div');
            view.className = 'sw-phone';
            view.setAttribute('data-sw-own-keys', '');
            const caption = document.createElement('p');
            caption.className = 'sw-phone-caption sw-glass';
            caption.setAttribute('aria-live', 'polite');
            caption.setAttribute('aria-atomic', 'true');
            const who = document.createElement('span'), words = document.createElement('span');
            who.className = 'sw-phone-who';
            words.className = 'sw-phone-words';
            caption.append(who, words);
            const row = document.createElement('div');
            row.className = 'sw-phone-row sw-glass';
            row.setAttribute('role', 'group');
            row.setAttribute('aria-label', text('controls', 'Telephone'));
            const mute = button('mute', () => toggleMute(c));
            const captions = button('captions', () => {
                c.captions = !c.captions;
                store(CAPTIONS_KEY, c.captions ? '1' : '0');
                renderButtons(c);
                renderCaption(c);
            });
            const hang = button('hangup', () => hangUp(false));
            hang.innerHTML = svg('hangUp');
            label(hang, text('hangup', 'Hang up')); hang.title += ' (E)'; hang.setAttribute('aria-keyshortcuts', 'E');
            row.append(mute, captions, hang);
            view.append(caption, row);
            c.view = { view, caption, who, words, row, mute, captions, hang };
            renderButtons(c);
            renderCaption(c);
            inst.root.append(view);
            inst.root.classList.add('sw-phone-call');
            fit();
        }
        // Short wide windows put caption and buttons side by side.
        function fit() {
            const root = inst.root;
            root.classList.toggle('sw-phone-short', root.clientHeight > 0 && root.clientHeight < 520 && root.clientWidth >= 640);
        }
        function renderButtons(c) {
            if (!c.view) return;
            const { mute, captions } = c.view;
            mute.innerHTML = svg(c.userMuted ? 'micOff' : 'mic');
            mute.setAttribute('aria-pressed', String(c.userMuted));
            label(mute, c.userMuted ? text('unmute', 'Switch microphone on') : text('mute', 'Switch microphone off'));
            captions.innerHTML = svg('captions');
            captions.setAttribute('aria-pressed', String(c.captions));
            label(captions, c.captions ? text('captions_off', 'Hide captions') : text('captions_on', 'Show captions'));
        }
        // kind: 'status' and 'said' follow the captions switch; 'notice' (what went wrong, what to do) always shows.
        function say(c, kind, words, who = '') {
            c.said = { kind, words, who };
            renderCaption(c);
        }
        // The element stays in the page (only emptied), so that screen readers hear what appears in it.
        function renderCaption(c) {
            if (!c.view) return;
            const { caption, who, words } = c.view, line = c.said;
            const show = !!line?.words && (c.captions || line.kind === 'notice');
            caption.classList.toggle('sw-phone-empty', !show);
            caption.setAttribute('data-kind', show ? line.kind : '');
            who.textContent = show && line.who ? line.who + ' ' : '';
            words.textContent = show ? line.words : '';
        }
        // One button where it helps.
        function offer(c, code) {
            let node = null;
            if (SETUP_CODES.has(code)) {
                node = document.createElement('a');
                node.href = '/config#realtime_speech';
                node.target = '_blank';
                node.rel = 'noopener';
                node.textContent = text('settings', 'Open settings');
            } else if (code === 'session_active' && inst.ctx?.openApp) {
                node = button('open', () => inst.ctx.openApp('live-speech'));
                node.textContent = text('open_live', 'Open Live Speech');
            }
            if (!node) return;
            node.className = 'sw-phone-btn sw-phone-action';
            c.view.row.insertBefore(node, c.view.hang);
        }
        function endLinger() {
            if (!lingering) return;
            window.clearTimeout(lingering.timer);
            lingering.node.remove();
            lingering = null;
        }

        // --- keys and pointer -----------------------------------------------------------------------------------------
        function look(c, dx, dy) {
            c.line.lookX = clamp(c.line.lookX + dx, -LOOK.yaw, LOOK.yaw);
            c.line.lookY = clamp(c.line.lookY + dy, -LOOK.down, LOOK.up);
        }
        function listen(c) {
            const on = (node, type, run, options) => {
                if (!node?.addEventListener) return;
                node.addEventListener(type, run, options);
                c.cleanup.push(() => node.removeEventListener(type, run, options));
            };
            const canvas = inst.city?.canvas;
            on(inst.root, 'keydown', event => {
                if (event.ctrlKey || event.metaKey || event.altKey) return;
                const mine = !!c.view?.view.contains(event.target), scene = event.target === canvas;
                const stop = () => { event.preventDefault(); event.stopPropagation(); };
                if ((event.key === 'm' || event.key === 'M') && !event.target.closest?.('input,select,textarea,[contenteditable]')) {
                    stop();
                    if (!event.repeat) toggleMute(c);
                } else if (mine && (event.key === 'Escape' || event.code === 'KeyE')) {
                    stop();
                    if (!event.repeat) hangUp(false);
                } else if (scene && /^Arrow(Left|Right|Up|Down)$/.test(event.code)) {
                    stop();
                    look(c, event.code === 'ArrowLeft' ? LOOK_STEP : event.code === 'ArrowRight' ? -LOOK_STEP : 0,
                        event.code === 'ArrowUp' ? LOOK_STEP : event.code === 'ArrowDown' ? -LOOK_STEP : 0);
                    // Nobody walks or hops while on the telephone.
                } else if (scene && /^(Key[WASDC]|Space|ShiftLeft)$/.test(event.code)) stop();
            }, true);
            // The pointer turns the head: drag, or move while it is locked.
            let drag = null;
            on(canvas, 'pointerdown', event => { drag = { id: event.pointerId, x: event.clientX, y: event.clientY }; });
            on(canvas, 'pointermove', event => {
                if (document.pointerLockElement === canvas) { look(c, -event.movementX * LOOK_SPEED, -event.movementY * LOOK_SPEED); return; }
                if (!drag || drag.id !== event.pointerId) return;
                look(c, -(event.clientX - drag.x) * LOOK_SPEED, -(event.clientY - drag.y) * LOOK_SPEED);
                drag.x = event.clientX; drag.y = event.clientY;
            });
            const drop = () => { drag = null; };
            on(canvas, 'pointerup', drop);
            on(canvas, 'pointercancel', drop);
            on(window, 'pagehide', () => hangUp(false));
            // The desktop window can change size without the browser window changing.
            if (window.ResizeObserver) {
                const observer = new ResizeObserver(fit);
                observer.observe(inst.root);
                c.cleanup.push(() => observer.disconnect());
            }
        }
        function toggleMute(c) {
            if (!alive(c)) return;
            c.userMuted = !c.userMuted;
            // While it rings the microphone stays closed; the choice applies when the agent picks up.
            if (c.line.state === 'talk') c.runtime.setMuted(c.userMuted);
            renderButtons(c);
        }

        // --- the speech session ---------------------------------------------------------------------------------------
        async function check(c, loaded) {
            try { await loaded; } catch (_) { return { code: 'offline' }; }
            if (!alive(c)) return { code: 'cancelled' };
            if (window.isSecureContext === false || !navigator.mediaDevices?.getUserMedia) return { code: 'insecure' };
            const runtime = window.AuraRealtimeSpeech;
            if (!runtime) return { code: 'offline' };
            c.runtime = runtime;
            if (runtime.sessionId || runtime.adapter) return { code: 'session_active' };
            try { await runtime.initialize(true); } catch (error) { return { code: errorCode(error) }; }
            const config = runtime.config || {};
            if (!config.enabled) return { code: 'disabled' };
            const enabled = (config.profiles || []).filter(p => p.enabled);
            const usable = enabled.filter(p => p.provider === 'speech_lab' || p.api_key_set);
            if (!usable.length) return { code: enabled.length ? 'key_missing' : 'profile_unavailable' };
            const wanted = [stored(PROFILE_KEY), config.default_profile].find(id => usable.some(p => p.id === id));
            return { profileId: wanted || usable[0].id };
        }
        function bind(c) {
            const runtime = c.runtime;
            const on = (type, run) => {
                const handler = event => { if (alive(c) && c.connected) run(event.detail || {}); };
                runtime.addEventListener(type, handler);
                c.unbind.push(() => runtime.removeEventListener(type, handler));
            };
            on('state', detail => {
                if (detail.state === 'error') ended(c, detail.code || 'connection_lost');
                // Stopped from the Live Speech window, another tab or the desktop's policy.
                else if ((detail.state === 'idle' || detail.state === 'closed') && runtime.adapter !== c.adapter) ended(c, 'ended');
            });
            on('takeover', () => ended(c, 'ended'));
            on('mute', () => {
                if (c.line.state !== 'talk') return;
                c.userMuted = !!runtime.muted;
                renderButtons(c);
            });
            on('transcript', detail => {
                const words = c.line.state === 'talk' ? lastSentence(detail.text) : '';
                if (words) say(c, 'said', words, detail.speaker === 'user' ? text('you', 'You:') : text('agent', 'Agent:'));
            });
            on('action', detail => {
                const words = detail.phase === 'progress' && c.line.state === 'talk' ? lastSentence(detail.message) : '';
                if (words) say(c, 'status', words);
            });
            on('repeat', () => say(c, 'notice', text('repeat', 'That got lost. Please say it again.')));
        }
        function ring(c, profileId) {
            const runtime = c.runtime, output = window.AuraRealtimeAudioOutput;
            if (runtime.sessionId || runtime.adapter) { fail(c, 'session_active'); return; }
            c.line.state = 'ring';
            c.ringAt = now();
            say(c, 'status', text('ringing', 'It is ringing …'));
            // The telephone line is there before the first sound of the agent.
            if (output && window.AuraRealtimePhoneLine) { output.setLine(window.AuraRealtimePhoneLine); c.lineSet = true; }
            tone(c, 'ring');
            bind(c);
            c.mutedBefore = !!runtime.muted;
            c.tried = c.pending = true;
            // Nothing is heard while it rings.
            runtime.setMuted(true);
            const started = runtime.start({ surface: 'desktop', noTakeover: true, profileId, audioDevice: stored(AUDIO_KEY) || '' });
            // The runtime creates its adapter and microphone gate a moment after the call of start().
            later(c, 0, () => {
                c.adapter = runtime.adapter;
                runtime.audioGate?.setMuted(true);
            });
            later(c, PROMPT_AFTER, () => { if (c.pending) void promptHint(c); });
            started.then(() => {
                c.pending = false;
                if (alive(c)) connected(c);
                // Hung up while the session was being made: it must not live on.
                else if (!call || call === c || !call.tried) void runtime.stop();
            }, error => {
                c.pending = false;
                if (alive(c)) fail(c, error && typeof error.code === 'string' && error.code ? error.code : 'request_failed');
            });
        }
        async function promptHint(c) {
            let state = 'prompt';
            try { state = (await navigator.permissions.query({ name: 'microphone' })).state; } catch (_) { }
            if (alive(c) && c.pending && state === 'prompt') say(c, 'notice', text('mic_prompt', 'Allow the microphone, so that the agent can hear you.'));
        }
        // The session stands; the agent picks up in the rhythm of the ringing.
        function connected(c) {
            c.adapter = c.runtime.adapter;
            c.connected = true;
            c.runtime.setMuted(true);
            const since = now() - c.ringAt;
            let pause = Math.max(0, MIN_RING - since);
            const phase = (since + pause) % RING_CYCLE;
            if (phase < RING_TONE) pause += RING_TONE - phase;
            later(c, pause, () => pickUp(c));
        }
        function pickUp(c) {
            c.line.state = 'talk';
            c.line.since = now();
            tone(c, 'click');
            c.runtime.setMuted(c.userMuted);
            const words = text('connected', 'Connected. Just talk.');
            say(c, 'status', words);
            later(c, CONNECTED_NOTE, () => { if (c.said?.words === words) say(c, 'status', ''); });
        }

        // Ends this call's session, microphone and telephone line. Never touches a session of someone else.
        function releaseSpeech(c) {
            c.unbind.forEach(undo => undo());
            c.unbind.length = 0;
            if (!c.tried || c.released) return;
            c.released = true;
            const runtime = c.runtime, output = window.AuraRealtimeAudioOutput;
            // While our start() runs, whatever the runtime holds comes from it (it may replace a stale session's adapter).
            const own = c.pending || (!!c.adapter && runtime.adapter === c.adapter);
            // A start that failed leaves the runtime in its error state: reset it, so that the desktop looks as before.
            const spent = !runtime.sessionId && !runtime.adapter && runtime.state === 'error';
            const done = own || spent ? runtime.stop() : null;
            // At once, so that a new call reads the user's own choice. No audio is processed in between.
            runtime.setMuted(c.mutedBefore);
            const unline = () => { if (c.lineSet && !(call && call !== c && call.lineSet)) output?.setLine(null); };
            if (done) void Promise.resolve(done).then(unline, unline);
            else unline();
        }

        // --- the call -------------------------------------------------------------------------------------------------
        function explain(code) {
            const entry = FAILURES[code] || FAILURES.request_failed;
            return text(entry[0], entry[1]);
        }
        function settle(c, state) {
            c.over = true;
            clearTimers(c);
            c.line.state = state;
            c.line.key = '';
            releaseSpeech(c);
            c.view.mute.hidden = c.view.captions.hidden = true;
        }
        // No connection: the visitor stays in the booth with the reason until they hang up.
        function fail(c, code) {
            if (!alive(c)) return;
            settle(c, 'fail');
            const busy = BUSY_CODES.has(code);
            tone(c, busy ? 'busy' : 'none');
            later(c, busy ? BUSY_TONE : NONE_TONE, () => c.tones?.stop());
            say(c, 'notice', explain(code));
            offer(c, code);
        }
        // The other side is gone: a short busy tone, then the receiver goes back by itself.
        function ended(c, code) {
            if (!alive(c)) return;
            if (c.line.state !== 'talk') { fail(c, code); return; }
            c.line.until = now();
            settle(c, 'end');
            tone(c, 'click');
            later(c, 180, () => tone(c, 'busy'));
            say(c, 'notice', explain(code));
            later(c, ENDED_TONE, () => hangUp(true));
        }

        async function dial(c, checked) {
            const from = now();
            while (!c.line.lifted && now() - from < LIFT_PATIENCE) await wait(c, 100);
            c.lifted = true;
            tone(c, 'dial');
            say(c, 'status', text('dialling', 'Dialling …'));
            await wait(c, 900);
            for (const digit of DIGITS) {
                c.line.key = digit;
                c.line.dialled += digit;
                tone(c, 'key', digit);
                await wait(c, 140);
                c.line.key = '';
                await wait(c, 110);
            }
            await wait(c, 350);
            const result = await checked;
            if (!alive(c)) return;
            if (result.code) fail(c, result.code);
            else ring(c, result.profileId);
        }

        function start() {
            if (disposed || call || !inst.city) return;
            endLinger();
            const c = call = {
                timers: new Set(), cleanup: [], unbind: [], over: false, connected: false, pending: false, tried: false, released: false,
                lineSet: false, lifted: false, userMuted: !!window.AuraRealtimeSpeech?.muted, mutedBefore: false, music: 0, ringAt: 0,
                captions: stored(CAPTIONS_KEY) !== '0', runtime: null, adapter: null, context: null, gain: null, tones: null, view: null, said: null,
                line: { state: 'dial', dialled: '', key: '', since: 0, until: 0, lookX: 0, lookY: 0, lifted: false, voice: null },
            };
            c.line.voice = () => {
                const adapter = c.adapter;
                if (!c.connected || c.over || !adapter) return 0;
                const level = adapter.getOutputLevel ? adapter.getOutputLevel() : adapter.player?.getOutputLevel?.() || 0;
                return Math.max(level, c.runtime.getProgressOutputLevel?.() || 0);
            };
            // Inside the key press: the browser lets the tones sound.
            openAudio(c);
            NS.boothLine = c.line;
            inst.city.setBooth(true);
            inst.city.setDuck(DUCK);
            hushMusic(c);
            buildView(c);
            listen(c);
            const modules = window.AuraDesktopModules;
            const load = id => modules?.loadAppScript ? modules.loadAppScript(id) : Promise.reject(new Error('no loader'));
            const tones = load('system-world-phone').then(() => {
                if (call === c && c.context) c.tones = NS.createPhoneTones(c.context, c.gain);
            });
            const checked = check(c, Promise.all([tones, load('live-speech')]));
            tones.catch(() => { }).then(() => { if (alive(c)) return dial(c, checked); }).catch(error => {
                console.warn('[SystemWorld] phone call failed: ' + (error && error.message));
                fail(c, 'request_failed');
            });
        }

        // linger keeps the sentence on the screen for a moment after the receiver went back by itself.
        function hangUp(linger) {
            const c = call;
            if (!c) return;
            call = null;
            c.over = true;
            clearTimers(c);
            c.cleanup.forEach(undo => undo());
            releaseSpeech(c);
            c.tones?.stop();
            if (c.lifted) tone(c, 'click');
            // The click has to sound before the context goes.
            const context = c.context;
            if (context) window.setTimeout(() => closeAudio(context), 250);
            c.line.key = '';
            c.line.until ||= now();
            if (NS.boothLine === c.line) NS.boothLine = null;
            const focused = !!c.view?.view.contains(document.activeElement);
            inst.root.classList.remove('sw-phone-call', 'sw-phone-short');
            if (linger && c.view) {
                c.view.row.remove();
                lingering = { node: c.view.view, timer: window.setTimeout(endLinger, LINGER) };
            } else c.view?.view.remove();
            c.view = null;
            restoreMusic(c);
            inst.city?.setDuck(0);
            // Last: the city answers with onStop, which calls hangUp() again and finds no call.
            inst.city?.setBooth(false);
            if (focused) inst.city?.canvas?.focus?.({ preventScroll: true });
        }

        return {
            start,
            hangUp: () => hangUp(false),
            dispose() {
                if (disposed) return;
                hangUp(false);
                disposed = true;
                endLinger();
                closeAudio();
            },
        };
    };
    NS.phoneText = { lastSentence };
})();
