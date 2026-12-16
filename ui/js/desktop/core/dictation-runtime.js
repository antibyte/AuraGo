// Shared dictation button for desktop inputs that give an agent or an AI a task.
// Bundled between desktop-foundation.js and sdk-events-bootstrap.js, so t(), esc() and
// showDesktopNotification() come from the shared desktop scope; every use is guarded for pages without it.
(function () {
    'use strict';
    if (window.AuraDictation) return;

    const SHORT_LIMIT_MS = 115 * 1000; // the Speech Lab server rejects more than 120 s
    const LONG_LIMIT_MS = 5 * 60 * 1000;
    const MAX_RESTARTS = 50;
    const STOP_WAIT_MS = 1500;
    const LANGS = {
        de: 'de-DE', en: 'en-US', es: 'es-ES', fr: 'fr-FR', it: 'it-IT', pt: 'pt-BR', nl: 'nl-NL', pl: 'pl-PL',
        cs: 'cs-CZ', da: 'da-DK', el: 'el-GR', hi: 'hi-IN', ja: 'ja-JP', no: 'nb-NO', sv: 'sv-SE', zh: 'zh-CN'
    };
    const MIME_TYPES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/ogg', 'audio/mp4'];

    let session = null;
    let sequence = 0;
    let pill = null;

    const tr = key => (typeof t === 'function' ? t(key) : key);
    const escape = value => (typeof esc === 'function' ? esc(value) : String(value == null ? '' : value).replace(/[&<>"']/g, ch => '&#' + ch.charCodeAt(0) + ';'));

    function notify(key) {
        if (typeof showDesktopNotification === 'function') showDesktopNotification({ message: tr(key) });
    }

    function recognitionClass() {
        return window.SpeechRecognition || window.webkitSpeechRecognition || null;
    }

    function supported() {
        return !!(window.isSecureContext && navigator.mediaDevices && navigator.mediaDevices.getUserMedia &&
            (recognitionClass() || (window.MediaRecorder && window.OfflineAudioContext)));
    }

    function buttonMarkup(options) {
        const o = options || {};
        const ok = supported();
        const title = tr(ok ? 'desktop.dictate_start' : 'desktop.chat_voice_unavailable');
        // Inline SVG: always visible, takes the button colour in every theme.
        const icon = '<svg class="vd-dictate-icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3M9 21h6"/></svg>';
        const cls = ['vd-dictate', o.className || '', ok ? '' : 'is-unavailable'].filter(Boolean).join(' ');
        return `<button type="button" class="${escape(cls)}" data-vd-dictate data-dictate-target="${escape(o.target || '')}" data-dictate-scope="${escape(o.scope || 'form')}" data-state="idle" aria-pressed="false"${ok ? '' : ' aria-disabled="true"'}${o.disabled ? ' disabled' : ''} title="${escape(title)}" aria-label="${escape(title)}">${icon}</button>`;
    }

    function createButton(options) {
        const holder = document.createElement('template');
        holder.innerHTML = buttonMarkup(options);
        return holder.content.firstElementChild;
    }

    function fieldOf(button) {
        const scope = button.closest(button.dataset.dictateScope || 'form');
        const field = scope && scope.querySelector(button.dataset.dictateTarget || 'textarea, input');
        return field && (field.tagName === 'TEXTAREA' || field.tagName === 'INPUT') ? field : null;
    }

    function rootOf(button) {
        return button.closest('.vd-window, .vd-widget') || document.body;
    }

    function fieldUsable(field) {
        return !!field && !field.disabled && !field.readOnly;
    }

    // ---- button and pill painting ----

    function paintButton(s) {
        const b = s.button;
        if (!b) return;
        const active = s.phase === 'starting' || s.phase === 'listening';
        b.dataset.state = s.phase;
        b.setAttribute('aria-pressed', active ? 'true' : 'false');
        const label = tr(s.phase === 'idle' ? 'desktop.dictate_start' : 'desktop.dictate_stop');
        b.title = label;
        b.setAttribute('aria-label', label);
    }

    function resetButton(button) {
        if (!button || !button.isConnected) return;
        button.dataset.state = 'idle';
        button.setAttribute('aria-pressed', 'false');
        const ok = supported();
        const label = tr(ok ? 'desktop.dictate_start' : 'desktop.chat_voice_unavailable');
        button.title = label;
        button.setAttribute('aria-label', label);
    }

    function formatElapsed(ms) {
        const seconds = Math.max(0, Math.floor(ms / 1000));
        return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
    }

    function ensurePill(s) {
        if (pill && pill.isConnected) return pill;
        pill = document.createElement('div');
        pill.className = 'vd-dictate-pill';
        pill.setAttribute('role', 'status');
        pill.innerHTML = '<span class="vd-dictate-pill-dot" aria-hidden="true"></span><span class="vd-dictate-pill-state"></span><span class="vd-dictate-pill-interim" aria-hidden="true"></span><span class="vd-dictate-pill-time" aria-hidden="true"></span>';
        // A modal <dialog> lives in the top layer; only a popover opened after it can sit above it.
        if (typeof pill.showPopover === 'function') {
            pill.popover = 'manual';
            document.body.appendChild(pill);
            try { pill.showPopover(); } catch (_) { /* stays a plain fixed element */ }
        } else {
            (s.button.closest('dialog[open]') || document.body).appendChild(pill);
        }
        return pill;
    }

    function removePill() {
        if (pill) {
            try { if (pill.matches(':popover-open')) pill.hidePopover(); } catch (_) { /* already hidden */ }
            pill.remove();
        }
        pill = null;
    }

    function paintPill(s) {
        // No pill while the permission prompt may still be open.
        if (!session || session !== s || s.phase === 'starting') return;
        const el = ensurePill(s);
        const stateText = tr(s.phase === 'transcribing' ? 'desktop.dictate_transcribing' : 'desktop.dictate_listening');
        const stateEl = el.querySelector('.vd-dictate-pill-state');
        if (stateEl.textContent !== stateText) stateEl.textContent = stateText;
        const interim = s.phase === 'listening' ? s.interim.trim().slice(-60) : '';
        el.querySelector('.vd-dictate-pill-interim').textContent = interim;
        el.classList.toggle('has-interim', !!interim);
        el.querySelector('.vd-dictate-pill-time').textContent = s.phase === 'transcribing' ? '' : formatElapsed(Date.now() - s.startedAt);
        placePill(s, el);
    }

    // First place that fits the viewport and keeps the typed text visible: above, left, below, right.
    function placePill(s, el) {
        const button = s.button;
        if (!button || !button.isConnected) return;
        const anchor = button.getBoundingClientRect();
        const field = s.field && s.field.isConnected ? s.field.getBoundingClientRect() : null;
        const w = el.offsetWidth;
        const h = el.offsetHeight;
        const vw = document.documentElement.clientWidth || window.innerWidth;
        const vh = document.documentElement.clientHeight || window.innerHeight;
        const gap = 8;
        const centerX = Math.max(gap, Math.min(anchor.left + anchor.width / 2 - w / 2, vw - w - gap));
        const centerY = Math.max(gap, Math.min(anchor.top + anchor.height / 2 - h / 2, vh - h - gap));
        const overlapsField = (x, y) => !!field && x < field.right && x + w > field.left && y < field.bottom && y + h > field.top;
        const inView = (x, y) => x >= gap && y >= gap && x + w <= vw - gap && y + h <= vh - gap;
        const clearOfControls = (x, y) => [x + 1, x + w / 2, x + w - 1].every(px => {
            const hit = document.elementFromPoint(px, y + h / 2);
            return !hit || !hit.closest('button, input, textarea, select');
        });
        const candidates = [
            { x: centerX, y: anchor.top - h - gap },
            { x: anchor.left - w - gap, y: centerY, check: true },
            { x: centerX, y: anchor.bottom + gap },
            { x: anchor.right + gap, y: centerY }
        ];
        const pick = candidates.find(c => inView(c.x, c.y) && !overlapsField(c.x, c.y) && (!c.check || clearOfControls(c.x, c.y))) || candidates[0];
        el.style.left = Math.round(Math.max(gap, Math.min(pick.x, vw - w - gap))) + 'px';
        el.style.top = Math.round(Math.max(gap, pick.y)) + 'px';
    }

    function setPhase(s, phase) {
        if (s.dead) return;
        s.phase = phase;
        paintButton(s);
        paintPill(s);
    }

    // ---- session lifecycle ----

    function releaseLease(s) {
        const lease = s.lease;
        s.lease = null;
        if (lease && window.AuraBrowserAudioLease) {
            try { window.AuraBrowserAudioLease.release(lease.token); } catch (_) { /* nothing left to release */ }
        }
    }

    // Stops everything that holds the microphone. Safe to call twice.
    function stopCapture(s) {
        if (s.rec) {
            const rec = s.rec;
            s.rec = null;
            rec.onresult = null; rec.onerror = null; rec.onend = null;
            try { rec.abort(); } catch (_) { /* already stopped */ }
        }
        if (s.recorder) {
            const recorder = s.recorder;
            s.recorder = null;
            recorder.ondataavailable = null; recorder.onerror = null;
            try { if (recorder.state !== 'inactive') recorder.stop(); } catch (_) { /* already stopped */ }
        }
        if (s.stream) {
            const stream = s.stream;
            s.stream = null;
            stream.getTracks().forEach(track => { try { track.stop(); } catch (_) { /* ended */ } });
        }
        releaseLease(s);
    }

    function end(s) {
        if (s.dead) return;
        s.dead = true;
        s.phase = 'idle';
        clearInterval(s.timer);
        if (s.abort) { try { s.abort.abort(); } catch (_) { /* nothing to abort */ } }
        stopCapture(s);
        if (s.stopWaiter) s.stopWaiter();
        if (session === s) {
            session = null;
            removePill();
        }
        if (s.root.isConnected) refresh(s);
        resetButton(s.button);
    }

    function cancel() {
        if (session) end(session);
    }

    // Finds field and button again after the app re-rendered its panel. False when they are gone.
    function refresh(s) {
        if (s.field && s.field.isConnected && s.button && s.button.isConnected) return true;
        const root = s.root;
        if (!root || !root.isConnected) return false;
        for (const candidate of root.querySelectorAll('[data-vd-dictate]')) {
            if (candidate.dataset.dictateTarget !== s.targetSel || candidate.dataset.dictateScope !== s.scopeSel) continue;
            const field = fieldOf(candidate);
            if (!field) continue;
            s.button = candidate;
            s.field = field;
            paintButton(s);
            return true;
        }
        return false;
    }

    function tick(s) {
        if (s.dead) return;
        if (!s.root.isConnected || !refresh(s) || !fieldUsable(s.field) || (s.inserted && s.field.value === '')) {
            end(s);
            return;
        }
        if (s.phase === 'listening' && Date.now() - s.startedAt >= s.limitMs) finish(s);
        else paintPill(s);
    }

    function fail(s, key) {
        if (s.dead) return;
        end(s);
        notify(key);
    }

    function errorKey(err) {
        const name = err && err.name;
        if (name === 'NotAllowedError' || name === 'SecurityError') return 'desktop.dictate_denied';
        return 'desktop.dictate_failed';
    }

    // ---- insertion ----

    function insert(s, raw) {
        if (s.dead || !refresh(s) || !fieldUsable(s.field)) return;
        const field = s.field;
        // The app emptied the field after sending the message: nothing may land in it now.
        if (s.inserted && field.value === '') { end(s); return; }
        let text = String(raw || '').trim();
        if (field.tagName === 'INPUT') text = text.replace(/\s*[\r\n]+\s*/g, ' ');
        if (!text) return;
        const value = field.value;
        let from;
        let to;
        if (document.activeElement === field) {
            from = field.selectionStart;
            to = field.selectionEnd;
        } else {
            from = to = s.pos == null ? value.length : Math.min(s.pos, value.length);
        }
        if (from == null) from = to = value.length;
        if (!/^(ja|zh)/i.test(document.documentElement.lang || '')) {
            const before = value.charAt(from - 1);
            const after = value.charAt(to);
            if (before && !/[\s(\[{]/.test(before) && !/^[.,;:!?)\]}]/.test(text)) text = ' ' + text;
            if (after && !/\s/.test(after) && !/[.,;:!?)\]}]/.test(after)) text += ' ';
        }
        if (field.maxLength > 0) {
            const room = field.maxLength - (value.length - (to - from));
            if (room <= 0) return;
            text = text.slice(0, room);
        }
        try {
            field.setRangeText(text, from, to, 'end');
        } catch (_) {
            field.value = value.slice(0, from) + text + value.slice(to);
        }
        s.pos = from + text.length;
        s.inserted = true;
        field.dispatchEvent(new Event('input', { bubbles: true }));
    }

    function flushInterim(s) {
        const text = s.interim.trim();
        s.interim = '';
        if (text) insert(s, text);
    }

    // ---- browser engine ----

    function startRecognition(s) {
        const Recognition = recognitionClass();
        const rec = new Recognition();
        rec.continuous = false;
        rec.interimResults = true;
        rec.maxAlternatives = 1;
        const lang = document.documentElement.lang || '';
        if (LANGS[lang] || lang) rec.lang = LANGS[lang] || lang;
        s.rec = rec;
        s.doneIndex = 0;
        rec.onresult = event => {
            if (s.dead || s.rec !== rec) return;
            let interim = '';
            for (let i = 0; i < event.results.length; i++) {
                const result = event.results[i];
                if (result.isFinal) {
                    if (i >= s.doneIndex) {
                        s.doneIndex = i + 1;
                        insert(s, result[0].transcript);
                    }
                } else {
                    interim += result[0].transcript;
                }
            }
            s.interim = interim;
            paintPill(s);
        };
        rec.onerror = event => {
            if (s.dead || s.rec !== rec) return;
            const code = event && event.error;
            if (code === 'no-speech' || code === 'aborted') return;
            fail(s, code === 'not-allowed' || code === 'service-not-allowed' ? 'desktop.dictate_denied' : 'desktop.dictate_failed');
        };
        rec.onend = () => {
            if (s.dead || s.rec !== rec) return;
            if (!s.stopping && s.restarts < MAX_RESTARTS) {
                s.restarts++;
                flushInterim(s);
                s.doneIndex = 0; // a restarted recognition starts with a fresh result list
                try { rec.start(); return; } catch (_) { /* fall through to finish */ }
            }
            if (s.stopWaiter) s.stopWaiter();
            else finish(s);
        };
        rec.start();
    }

    async function finishBrowser(s) {
        s.stopping = true;
        const rec = s.rec;
        if (rec) {
            const ended = new Promise(resolve => { s.stopWaiter = resolve; });
            try { rec.stop(); } catch (_) { s.stopWaiter(); }
            await Promise.race([ended, new Promise(resolve => setTimeout(resolve, STOP_WAIT_MS))]);
            s.stopWaiter = null;
        }
        flushInterim(s);
    }

    // ---- recorder engine ----

    async function startRecorder(s) {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
        if (s.dead) {
            stream.getTracks().forEach(track => track.stop());
            return;
        }
        s.stream = stream;
        const mime = MIME_TYPES.find(type => typeof MediaRecorder.isTypeSupported !== 'function' || MediaRecorder.isTypeSupported(type)) || '';
        const recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
        s.chunks = [];
        recorder.ondataavailable = event => { if (event.data && event.data.size > 0) s.chunks.push(event.data); };
        recorder.onerror = () => fail(s, 'desktop.dictate_failed');
        s.recorder = recorder;
        recorder.start(100);
    }

    // 16 kHz mono PCM16 WAV, as voice-recorder.js builds it.
    async function toWav(blob) {
        const decoder = new OfflineAudioContext(1, 1, 16000);
        const audio = await decoder.decodeAudioData(await blob.arrayBuffer());
        if (!audio.length || audio.duration > 305) throw new Error('invalid_duration');
        const buffer = new ArrayBuffer(44 + audio.length * 2);
        const view = new DataView(buffer);
        new Uint8Array(buffer).set([
            82, 73, 70, 70, 0, 0, 0, 0, 87, 65, 86, 69, 102, 109, 116, 32,
            16, 0, 0, 0, 1, 0, 1, 0, 128, 62, 0, 0, 0, 125, 0, 0,
            2, 0, 16, 0, 100, 97, 116, 97
        ]);
        view.setUint32(4, buffer.byteLength - 8, true);
        view.setUint32(40, buffer.byteLength - 44, true);
        const channels = Array.from({ length: audio.numberOfChannels }, (_, i) => audio.getChannelData(i));
        for (let i = 0; i < audio.length; i++) {
            let value = 0;
            for (const channel of channels) value += channel[i];
            value = Math.max(-1, Math.min(1, value / channels.length));
            view.setInt16(44 + i * 2, value * (value < 0 ? 32768 : 32767), true);
        }
        return new Blob([buffer], { type: 'audio/wav' });
    }

    async function finishRecorder(s) {
        const recorder = s.recorder;
        const type = (recorder && recorder.mimeType) || 'audio/webm';
        if (recorder && recorder.state !== 'inactive') {
            await new Promise(resolve => {
                recorder.onstop = resolve;
                try { recorder.stop(); } catch (_) { resolve(); }
            });
        }
        stopCapture(s);
        if (s.dead) return;
        const blob = new Blob(s.chunks, { type });
        if (!blob.size) {
            notify('desktop.dictate_no_speech');
            return;
        }
        let upload = blob;
        try {
            upload = await toWav(blob);
        } catch (_) {
            if (s.mode === 'speech_lab') { notify('desktop.dictate_failed'); return; }
        }
        if (s.dead) return;
        const form = new FormData();
        form.append('audio', upload, upload.type === 'audio/wav' ? 'recording.wav' : 'recording.webm');
        s.abort = new AbortController();
        let text = '';
        try {
            const response = await fetch('/api/upload-voice', {
                method: 'POST',
                headers: s.mode === 'cohere_nano' ? { 'X-AuraGo-ASR': 'cohere_nano' } : {},
                body: form,
                signal: s.abort.signal
            });
            if (!response.ok) {
                const failure = await response.json().catch(() => ({}));
                const code = failure.error || failure.code || '';
                notify(code === 'speech_lab_no_speech' ? 'desktop.dictate_no_speech'
                    : (response.status === 503 || code === 'gpu_reserved') ? 'desktop.dictate_not_ready'
                        : 'desktop.dictate_failed');
                return;
            }
            const data = await response.json();
            text = String(data.transcription || '').trim();
        } catch (_) {
            if (!s.dead) notify('desktop.dictate_failed');
            return;
        }
        if (s.dead) return;
        if (!text) { notify('desktop.dictate_no_speech'); return; }
        insert(s, text);
    }

    // ---- start / finish ----

    async function jsonGet(url, s) {
        const response = await fetch(url, { cache: 'no-store', credentials: 'same-origin', signal: s.abort.signal });
        if (!response.ok) throw new Error('http_' + response.status);
        return response.json();
    }

    async function start(button) {
        const field = fieldOf(button);
        if (!fieldUsable(field)) return;
        if (!supported()) { notify('desktop.chat_voice_unavailable'); return; }
        const s = {
            id: ++sequence, button, field, root: rootOf(button),
            targetSel: button.dataset.dictateTarget, scopeSel: button.dataset.dictateScope,
            phase: 'starting', startedAt: Date.now(), limitMs: LONG_LIMIT_MS, mode: 'browser', engine: '',
            dead: false, lease: null, abort: new AbortController(), interim: '', pos: null, inserted: false,
            stopping: false, restarts: 0, doneIndex: 0, chunks: [], rec: null, recorder: null, stream: null, stopWaiter: null, finishing: null
        };
        session = s;
        s.timer = setInterval(() => tick(s), 250);
        paintButton(s);
        paintPill(s);
        try {
            if (window.AuraBrowserAudioLease) {
                const lease = await window.AuraBrowserAudioLease.acquire('dictation', 'dictation-' + s.id + '-' + Math.random().toString(36).slice(2));
                s.lease = lease;
                if (s.dead) { releaseLease(s); return; }
            }
            const policy = await jsonGet('/api/voice/input', s);
            if (s.dead) return;
            s.mode = ['browser', 'speech_lab', 'cohere_nano'].includes(policy.mode) ? policy.mode : 'browser';
            if (s.mode === 'speech_lab') {
                const status = await jsonGet('/api/speech-lab/status', s);
                if (s.dead) return;
                if (!(status.enabled && status.chat_input_enabled && (status.asr_ok || status.asr_on_demand))) {
                    fail(s, 'desktop.dictate_not_ready');
                    return;
                }
                s.limitMs = SHORT_LIMIT_MS;
            }
            s.startedAt = Date.now();
            if (s.mode === 'browser' && recognitionClass()) {
                s.engine = 'browser';
                startRecognition(s);
            } else {
                s.engine = 'recorder';
                await startRecorder(s);
            }
            if (s.dead) return;
            setPhase(s, 'listening');
        } catch (err) {
            if (s.dead) return;
            fail(s, err && err.code === 'audio_session_busy' ? 'desktop.dictate_busy' : errorKey(err));
        }
    }

    function finish(s) {
        if (s.dead) return Promise.resolve();
        // A second Esc or click while transcribing cancels, so a hanging upload cannot hold the session.
        if (s.finishing) { end(s); return s.finishing; }
        if (s.phase === 'starting') { end(s); return Promise.resolve(); }
        setPhase(s, 'transcribing');
        s.finishing = (async () => {
            try {
                if (s.engine === 'browser') await finishBrowser(s);
                else await finishRecorder(s);
                if (!s.dead && refresh(s) && fieldUsable(s.field) && !(window.matchMedia && window.matchMedia('(pointer: coarse)').matches)) {
                    try { s.field.focus({ preventScroll: true }); } catch (_) { /* field is gone */ }
                }
            } catch (_) {
                if (!s.dead) notify('desktop.dictate_failed');
            } finally {
                end(s);
            }
        })();
        return s.finishing;
    }

    async function onClick(button) {
        const field = fieldOf(button);
        if (session && session.field === field) { finish(session); return; }
        if (session) await finish(session);
        if (button.getAttribute('aria-disabled') === 'true') {
            if (supported()) { resetButton(button); button.classList.remove('is-unavailable'); button.removeAttribute('aria-disabled'); }
            else { notify('desktop.chat_voice_unavailable'); return; }
        }
        await start(button);
    }

    document.addEventListener('click', event => {
        const button = event.target && event.target.closest ? event.target.closest('[data-vd-dictate]') : null;
        if (!button) return;
        event.preventDefault();
        event.stopPropagation();
        if (button.disabled) return;
        onClick(button);
    }, true);

    // Keeps the caret and focus in the field when the button is pressed.
    document.addEventListener('mousedown', event => {
        if (event.target && event.target.closest && event.target.closest('[data-vd-dictate]')) event.preventDefault();
    }, true);

    document.addEventListener('keydown', event => {
        if (!session || event.key !== 'Escape') return;
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
        finish(session);
    }, true);

    // Esc in a modal <dialog> also fires its cancel event; finishing a dictation must not close the dialog.
    document.addEventListener('cancel', event => { if (session) event.preventDefault(); }, true);

    window.addEventListener('pagehide', cancel);

    window.AuraDictation = Object.freeze({ buttonMarkup, createButton, cancel });
}());
