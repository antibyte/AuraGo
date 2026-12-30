(function () {
    'use strict';

    const instances = new Map();
    const FX_STORAGE_KEY = 'aurago.desktop.livespeech.fx';

    function fxEnabledDefault() {
        try { return localStorage.getItem(FX_STORAGE_KEY) !== '0'; } catch (_) { return true; }
    }

    function hostFor(windowId, context) {
        const runtime = context && context.__desktopRuntime;
        if (runtime && typeof runtime.contentEl === 'function') return runtime.contentEl(windowId);
        const win = document.querySelector('.vd-window[data-window-id="' + String(windowId).replace(/"/g, '\\"') + '"]');
        return win && win.querySelector('[data-window-content]');
    }

    function render(windowId, context) {
        dispose(windowId, { keepSession: true });
        const host = hostFor(windowId, context || {});
        if (!host) throw new Error(text('desktop.load_failed'));
        host.innerHTML = `<div class="vd-live-speech-app">
            <canvas class="vd-live-speech-fx" aria-hidden="true"></canvas>
            <div class="vd-live-speech-content">
                <header class="vd-live-speech-header">
                    <h2 data-i18n="desktop.live_speech_title">Live Speech</h2>
                    <div class="vd-live-speech-header-actions">
                        <span data-live-speech-audio-controls></span>
                        <button type="button" class="vd-live-speech-fx-toggle" data-live-speech-fx-toggle aria-pressed="true">
                            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l1.7 4.6L18 9.3l-4.3 1.7L12 15.6l-1.7-4.6L6 9.3l4.3-1.7z"/><path d="M18.5 14.5l.9 2.3 2.3.9-2.3.9-.9 2.3-.9-2.3-2.3-.9 2.3-.9z"/></svg>
                        </button>
                    </div>
                </header>
                <div class="vd-live-speech-lab" data-live-speech-lab hidden>
                    <p data-live-speech-lab-status></p>
                    <div class="vd-live-speech-lab-actions">
                        <button type="button" class="wh-btn wh-btn-sm" data-live-speech-lab-start hidden></button>
                        <button type="button" class="wh-btn wh-btn-sm" data-live-speech-lab-activate hidden></button>
                        <a href="/config#speech_lab" data-live-speech-lab-config></a>
                    </div>
                </div>
                <div data-live-speech-panel></div>
            </div>
        </div>`;
        if (typeof window.applyI18n === 'function') window.applyI18n(host);

        const canvas = host.querySelector('.vd-live-speech-fx');
        let fxEnabled = fxEnabledDefault();
        const fx = window.LiveSpeechFX
            ? window.LiveSpeechFX.create({ canvas, runtime: window.AuraRealtimeSpeech, enabled: fxEnabled })
            : null;
        // While the background FX run, the panel and header turn into glass
        // (see desktop-app-live-speech.css) so the microphone visualisation
        // stays visible through them; with FX off they are opaque again.
        const appRoot = host.querySelector('.vd-live-speech-app');
        const applyFxClass = () => {
            if (appRoot) appRoot.classList.toggle('is-fx-on', fxEnabled && !!fx);
        };
        applyFxClass();
        const fxToggle = host.querySelector('[data-live-speech-fx-toggle]');
        if (fxToggle) {
            fxToggle.title = text('desktop.live_speech_fx_toggle', 'Background effects');
            fxToggle.setAttribute('aria-label', text('desktop.live_speech_fx_toggle', 'Background effects'));
            fxToggle.setAttribute('aria-pressed', String(fxEnabled));
            fxToggle.addEventListener('click', () => {
                fxEnabled = !fxEnabled;
                try { localStorage.setItem(FX_STORAGE_KEY, fxEnabled ? '1' : '0'); } catch (_) { }
                fxToggle.setAttribute('aria-pressed', String(fxEnabled));
                if (fx) fx.setEnabled(fxEnabled);
                applyFxClass();
            });
        }

        const panel = host.querySelector('[data-live-speech-panel]');
        const speechLabReadiness = { state: 'checking' };
        const unmount = window.AuraRealtimeSpeechUI.mount(panel, {
            surface: 'desktop',
            compact: true,
            audioControls: host.querySelector('[data-live-speech-audio-controls]'),
            chatSessionId: 'virtual-desktop',
            speechLabReadiness
        });
        const stopLab = bindSpeechLabStatus(host, speechLabReadiness);
        instances.set(String(windowId), { host, unmount, stopLab, fx });
    }

    function text(key, fallback) {
        const value = typeof window.t === 'function' ? window.t(key) : '';
        return value && value !== key ? value : (fallback || key);
    }

    function bindSpeechLabStatus(host, readiness) {
        const box = host.querySelector('[data-live-speech-lab]');
        const status = host.querySelector('[data-live-speech-lab-status]');
        const start = host.querySelector('[data-live-speech-lab-start]');
        const activate = host.querySelector('[data-live-speech-lab-activate]');
        const configLink = host.querySelector('[data-live-speech-lab-config]');
        if (!box || !status) return function () {};
        if (configLink) configLink.textContent = text('desktop.live_speech_lab_open_config', 'Speech Lab settings');
        if (start) start.textContent = text('desktop.live_speech_lab_start', 'Start Speech Lab container');
        if (activate) activate.textContent = text('desktop.live_speech_lab_activate', 'Use in Live Speech');
        let timer = 0;
        let starting = false;
        let activating = false;
        let refreshRevision = 0;
        let disposed = false;

        function setReadiness(state) {
            if (readiness) readiness.state = state;
            if (window.AuraRealtimeSpeechUI && typeof window.AuraRealtimeSpeechUI.refresh === 'function') {
                window.AuraRealtimeSpeechUI.refresh();
            }
        }

        async function refresh() {
            const revision = ++refreshRevision;
            try {
                const [statusResult, realtimeResult] = await Promise.allSettled([
                    fetch('/api/desktop/integrations/speech-lab/status', { credentials: 'same-origin', cache: 'no-store' }),
                    window.AuraRealtimeSpeech.initialize()
                ]);
                if (disposed || revision !== refreshRevision) return;
                if (statusResult.status !== 'fulfilled') throw statusResult.reason;
                const response = statusResult.value;
                if (!response.ok) {
                    const body = await response.json().catch(() => ({}));
                    throw new Error(body.message || body.error || ('HTTP ' + response.status));
                }
                const data = await response.json();
                if (disposed || revision !== refreshRevision) return;
                box.hidden = false;
                const managed = !!(data.deployment && data.deployment.managed);
                const deployState = String((data.deployment && data.deployment.state) || '');
                const realtime = realtimeResult.status === 'fulfilled' ? realtimeResult.value : null;
                const realtimeConfig = realtime && realtime.config;
                const configurationUnavailable = realtimeResult.status === 'rejected';
                const configurationNotice = configurationUnavailable
                    ? ' · ' + text('desktop.live_speech_config_unavailable', 'Live Speech configuration is unavailable.')
                    : '';
                const selectable = !!(realtimeConfig && realtimeConfig.enabled &&
                    (realtimeConfig.profiles || []).some(profile => profile.enabled && profile.provider === 'speech_lab'));
                if (!data.enabled) {
                    setReadiness('disabled');
                    status.textContent = text('desktop.live_speech_lab_disabled', 'Speech Lab is disabled. Enable it under Speech & telephony → Speech Lab.') + configurationNotice;
                    if (start) start.hidden = true;
                    if (activate) activate.hidden = true;
                    return;
                }
                if (window.AuraRealtimeSpeechUI.speechLabCanStart(data)) {
                    setReadiness(configurationUnavailable ? 'unavailable' : 'ready');
                    const voice = data.voice ? ' · ' + data.voice : '';
                    status.textContent = text('desktop.live_speech_lab_ready', 'Speech Lab container is ready') + voice + configurationNotice;
                    if (start) start.hidden = true;
                    if (activate) {
                        activate.hidden = selectable || activating || configurationUnavailable;
                        activate.disabled = configurationUnavailable;
                    }
                    return;
                }
                setReadiness(configurationUnavailable ? 'unavailable' : (starting || deployState === 'running' || deployState === 'starting' ? 'starting' : 'not_ready'));
                status.textContent = starting
                    ? text('desktop.live_speech_lab_starting', 'Starting the Speech Lab container…')
                    : text('desktop.live_speech_lab_not_ready', 'Speech Lab is not ready. Start the container or check Speech & telephony → Speech Lab.') + configurationNotice;
                if (start) start.hidden = !(managed && !starting && deployState !== 'running' && deployState !== 'starting');
                if (activate) activate.hidden = true;
            } catch (_) {
                if (disposed || revision !== refreshRevision) return;
                setReadiness('unavailable');
                box.hidden = false;
                status.textContent = text('desktop.live_speech_lab_not_ready', 'Speech Lab is not ready. Start the container or check Speech & telephony → Speech Lab.');
                if (activate) activate.hidden = true;
            }
        }

        if (start) {
            start.addEventListener('click', async () => {
                starting = true;
                refreshRevision++;
                setReadiness('starting');
                start.hidden = true;
                status.textContent = text('desktop.live_speech_lab_starting', 'Starting the Speech Lab container…');
                try {
                    const response = await fetch('/api/desktop/integrations/speech-lab/deployment/start', {
                        method: 'POST',
                        credentials: 'same-origin',
                        headers: { 'Content-Type': 'application/json' },
                        body: '{}'
                    });
                    if (!response.ok) {
                        const body = await response.json().catch(() => ({}));
                        throw new Error(body.message || body.error || ('HTTP ' + response.status));
                    }
                } catch (error) {
                    status.textContent = error.message || text('desktop.live_speech_lab_not_ready', 'Speech Lab is not ready.');
                } finally {
                    starting = false;
                    void refresh();
                }
            });
        }
        if (activate) {
            activate.addEventListener('click', async () => {
                activating = true;
                activate.hidden = true;
                try {
                    const response = await fetch('/api/desktop/integrations/realtime-speech/speech-lab/activate', {
                        method: 'POST',
                        credentials: 'same-origin',
                        headers: { 'Content-Type': 'application/json' },
                        body: '{}'
                    });
                    if (!response.ok) {
                        const body = await response.json().catch(() => ({}));
                        throw new Error(body.message || body.error || ('HTTP ' + response.status));
                    }
                    const body = await response.json();
                    await window.AuraRealtimeSpeech.initialize(true);
                    if (window.AuraRealtimeSpeechUI && typeof window.AuraRealtimeSpeechUI.refresh === 'function') {
                        window.AuraRealtimeSpeechUI.refresh();
                    }
                    const profile = host.querySelector('[data-realtime-profile]');
                    if (profile && body.profile_id) profile.value = body.profile_id;
                } catch (error) {
                    status.textContent = error.message || text('desktop.live_speech_lab_not_ready', 'Speech Lab is not ready.');
                } finally {
                    activating = false;
                    void refresh();
                }
            });
        }
        void refresh();
        timer = window.setInterval(() => void refresh(), 8000);
        return function () {
            disposed = true;
            refreshRevision++;
            window.clearInterval(timer);
        };
    }

    function dispose(windowId, options) {
        const key = String(windowId || '');
        const instance = instances.get(key);
        if (instance && typeof instance.stopLab === 'function') {
            try { instance.stopLab(); } catch (_) { }
        }
        if (instance && typeof instance.unmount === 'function') {
            try { instance.unmount(); } catch (_) { }
        }
        if (instance && instance.fx && typeof instance.fx.dispose === 'function') {
            try { instance.fx.dispose(); } catch (_) { }
        }
        instances.delete(key);
        if (!(options && options.keepSession) && window.AuraRealtimeSpeech && window.AuraRealtimeSpeech.sessionId) {
            void window.AuraRealtimeSpeech.stop();
        }
    }

    window.LiveSpeechApp = { render, dispose };
})();
