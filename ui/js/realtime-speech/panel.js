(function () {
    'use strict';

    const runtime = window.AuraRealtimeSpeech;
    const mounts = new Map();
    const PROFILE_STORAGE_KEY = 'aurago.realtimeSpeech.profileId.v1';
    let preferredProfile = '';
    try { preferredProfile = localStorage.getItem(PROFILE_STORAGE_KEY) || ''; } catch (_) { }

    function rememberProfile(id) {
        preferredProfile = id;
        try { localStorage.setItem(PROFILE_STORAGE_KEY, id); } catch (_) { }
    }

    const AUDIO_STORAGE_KEY = 'aurago.realtimeSpeech.audioDevice.v1';
    let preferredAudio = '';
    try { preferredAudio = localStorage.getItem(AUDIO_STORAGE_KEY) || ''; } catch (_) { }
    let audioDevices = [];
    let audioLoad = null;

    function rememberAudio(id) {
        preferredAudio = id;
        try { localStorage.setItem(AUDIO_STORAGE_KEY, id); } catch (_) { }
    }

    // loadAudioDevices lists the server's Bluetooth headsets with a microphone.
    function loadAudioDevices() {
        const bridge = window.AuraRealtimeHeadsetBridge;
        if (!bridge || typeof bridge.listDevices !== 'function') return Promise.resolve();
        if (audioLoad) return audioLoad;
        audioLoad = bridge.listDevices().then(result => {
            audioDevices = Array.isArray(result && result.devices) ? result.devices : [];
        }).catch(() => {
            audioDevices = [];
        }).finally(() => {
            audioLoad = null;
            refreshAll();
        });
        return audioLoad;
    }

    function text(key, fallback) {
        const value = typeof window.t === 'function' ? window.t(key) : '';
        return value && value !== key ? value : fallback;
    }

    function escapeHTML(value) {
        return String(value == null ? '' : value)
            .replaceAll('&', '&amp;')
            .replaceAll('<', '&lt;')
            .replaceAll('>', '&gt;')
            .replaceAll('"', '&quot;')
            .replaceAll("'", '&#39;');
    }

    const stateLabels = {
        idle: ['chat.realtime_state_idle', 'Ready'],
        connecting: ['chat.realtime_state_connecting', 'Connecting'],
        listening: ['chat.realtime_state_listening', 'Listening'],
        speaking: ['chat.realtime_state_speaking', 'Speaking'],
        executing: ['chat.realtime_state_executing', 'Working'],
        parked: ['chat.realtime_state_parked', 'Parked'],
        reconnecting: ['chat.realtime_state_reconnecting', 'Reconnecting'],
        error: ['chat.realtime_state_error', 'Error']
    };

    function stateText(state) {
        const entry = stateLabels[state] || stateLabels.idle;
        return text(entry[0], entry[1]);
    }

    function enabledProfiles() {
        return ((runtime.config && runtime.config.profiles) || []).filter(profile => {
            if (!profile.enabled) return false;
            if (profile.provider === 'speech_lab') return true;
            return !!profile.api_key_set;
        });
    }

    function speechLabCanStart(data) {
        return data.enabled === true && data.reachable === true &&
            (data.asr_ok === true || data.asr_on_demand === true) &&
            (data.tts_ok === true || data.tts_on_demand === true) &&
            [data.asr_id, data.tts_id, data.voice].every(value => typeof value === 'string' && value.trim());
    }

    function canStopSession() {
        return !!runtime.sessionId || runtime.state === 'connecting';
    }

    function syncWebchatSpeechLab(options, profile) {
        const id = profile?.provider === 'speech_lab' && options.visible !== false && !document.hidden ? profile.id : '';
        if (options.speechLabReadiness?.id === id) return;
        options.speechLabReadiness?.dispose?.();
        const probe = { id, state: 'checking' };
        options.speechLabReadiness = probe;
        if (!id) return;

        let timer, request;
        probe.dispose = () => {
            clearTimeout(timer);
            request.abort();
            options.speechLabReadiness = null;
        };
        async function poll() {
            request = new AbortController();
            timer = setTimeout(() => request.abort(), 8000);
            let state = 'unavailable';
            try {
                const response = await fetch('/api/speech-lab/status', {
                    credentials: 'same-origin', cache: 'no-store', signal: request.signal
                });
                if (response.ok) state = speechLabCanStart(await response.json()) ? 'ready' : 'not_ready';
            } catch (_) { /* Keep start disabled until a successful check. */ }
            clearTimeout(timer);
            if (options.speechLabReadiness !== probe) return;
            probe.state = request.signal.aborted ? 'unavailable' : state;
            timer = setTimeout(poll, 8000);
            refreshAll();
        }
        void poll();
    }

    function speechLabReadiness(profile, options) {
        if (!profile || profile.provider !== 'speech_lab' || !options.speechLabReadiness) return null;
        const state = String(options.speechLabReadiness.state || 'checking');
        const labels = options.surface === 'webchat' ? {
            checking: ['chat.integration_checking', 'Checking availability…'],
            not_ready: ['chat.speech_lab_not_ready_settings', 'Speech Lab is not ready. Open settings and check the connection.'],
            unavailable: ['chat.realtime_profile_unavailable', 'The selected live speech profile is unavailable.'],
            ready: stateLabels.idle
        } : {
            checking: ['desktop.live_speech_profile_checking', 'Checking Speech Lab profile…'],
            starting: ['desktop.live_speech_lab_starting', 'Starting the Speech Lab container…'],
            not_ready: ['desktop.live_speech_lab_not_ready', 'Speech Lab is not ready. Start the container or check Speech & telephony → Speech Lab.'],
            disabled: ['desktop.live_speech_lab_disabled', 'Speech Lab is disabled. Enable it under Speech & telephony → Speech Lab.'],
            unavailable: ['desktop.live_speech_profile_status_unavailable', 'Speech Lab readiness could not be checked. Try again.'],
            ready: ['desktop.live_speech_profile_ready', 'Speech Lab profile is ready.']
        };
        const entry = labels[state] || labels.not_ready;
        return { ready: state === 'ready', label: text(entry[0], entry[1]), state };
    }

    function updatePanel(root, options) {
        const currentState = runtime.state || 'idle';
        const active = !!runtime.sessionId;
        const profiles = enabledProfiles();
        const selected = [runtime.profile && runtime.profile.id, preferredProfile,
            runtime.config && runtime.config.default_profile].find(id => profiles.some(profile => profile.id === id)) ||
            (profiles[0] && profiles[0].id) || '';
        const stoppable = canStopSession();
        const idleProfile = stoppable ? null : profiles.find(item => item.id === selected);
        if (options.surface === 'webchat') syncWebchatSpeechLab(options, idleProfile);
        const readiness = speechLabReadiness(idleProfile, options);
        const profileBlocked = !!(readiness && !readiness.ready);
        const errorMessage = currentState === 'error' ? String(runtime.lastErrorMessage || '') : '';
        const panel = root.querySelector('[data-realtime-panel]');
        if (!panel) return;

        panel.classList.toggle('compact', !!options.compact);
        panel.dataset.state = profileBlocked ? (readiness.state === 'unavailable' ? 'error' : 'connecting') : currentState;
        const privacy = root.querySelector('[data-realtime-privacy]');
        if (privacy) {
            privacy.textContent = active
                ? text('chat.realtime_privacy_active', 'The microphone is processed locally. Only detected speech is sent.')
                : text('chat.realtime_privacy_idle', 'Audio stays local until a live session is started.');
        }
        const state = root.querySelector('[data-realtime-state]');
        if (state) state.textContent = readiness ? readiness.label : stateText(currentState);

        const profile = root.querySelector('[data-realtime-profile]');
        if (profile) {
            const signature = profiles.map(item => [item.id, item.name, item.provider].join('\u0000')).join('\u0001');
            if (profile.dataset.signature !== signature) {
                profile.innerHTML = profiles.map(item =>
                    `<option value="${escapeHTML(item.id)}">${escapeHTML(item.name)} · ${escapeHTML(item.provider)}</option>`
                ).join('');
                profile.dataset.signature = signature;
            }
            profile.value = selected;
            profile.disabled = stoppable;
        }

        const audioField = root.querySelector('[data-realtime-audio-field]');
        const audio = root.querySelector('[data-realtime-audio]');
        if (audioField && audio) {
            const notConnected = text('chat.realtime_audio_not_connected', 'not connected');
            const chosen = active ? String(runtime.audioDevice || '') : preferredAudio;
            const entries = audioDevices.map(device => ({
                value: String(device.id || ''),
                label: String(device.name || device.id || '') + (device.connected ? '' : ' (' + notConnected + ')')
            })).filter(entry => entry.value);
            if (chosen && !entries.some(entry => entry.value === chosen)) {
                entries.push({ value: chosen, label: chosen + ' (' + notConnected + ')' });
            }
            const options = [{ value: '', label: text('chat.realtime_audio_this_device', 'This device') }].concat(entries);
            const signature = options.map(entry => entry.value + '\u0000' + entry.label).join('\u0001');
            if (audio.dataset.signature !== signature) {
                audio.innerHTML = options.map(entry =>
                    `<option value="${escapeHTML(entry.value)}">${escapeHTML(entry.label)}</option>`
                ).join('');
                audio.dataset.signature = signature;
            }
            audio.value = chosen;
        }
        if (options.audioButton && audio) {
            const label = text('chat.realtime_audio', 'Audio') + ': ' + audio.selectedOptions[0].textContent;
            options.audioButton.title = label;
            options.audioButton.setAttribute('aria-label', label);
        }
        const audioStatus = root.querySelector('[data-realtime-audio-status]');
        if (audioStatus) {
            const status = active && typeof runtime.headsetStatusText === 'function' ? runtime.headsetStatusText() : '';
            audioStatus.textContent = status;
            audioStatus.hidden = !status;
        }

        const start = root.querySelector('[data-realtime-start]');
        if (start) {
            start.disabled = !stoppable && (profiles.length === 0 || profileBlocked);
            const icon = start.querySelector('[data-realtime-start-icon]');
            const label = start.querySelector('[data-realtime-start-label]');
            if (icon) icon.textContent = stoppable ? '■' : '●';
            if (label) label.textContent = stoppable
                ? text('chat.realtime_stop', 'Stop')
                : text('chat.realtime_start', 'Start');
        }

        const mute = root.querySelector('[data-realtime-mute]');
        if (mute) {
            mute.disabled = !active;
            const icon = mute.querySelector('[data-realtime-mute-icon]');
            const label = mute.querySelector('[data-realtime-mute-label]');
            if (icon) icon.textContent = runtime.muted ? '🔇' : '🎙';
            if (label) label.textContent = runtime.muted
                ? text('chat.realtime_unmute', 'Unmute')
                : text('chat.realtime_mute', 'Mute');
        }

        const cancel = root.querySelector('[data-realtime-cancel]');
        if (cancel) cancel.disabled = !runtime.actionActive;
        const parkedNotice = root.querySelector('[data-realtime-notice]');
        if (parkedNotice) parkedNotice.hidden = currentState !== 'parked';
        const errorNotice = root.querySelector('[data-realtime-error]');
        if (errorNotice) {
            errorNotice.hidden = !errorMessage;
            const message = errorNotice.querySelector('[data-realtime-error-message]');
            if (message) message.textContent = errorMessage;
        }
    }

    function render(root, options) {
        root.innerHTML = `<section class="realtime-speech-panel" data-realtime-panel data-state="idle">
            <div class="realtime-speech-audio-toolbar" data-realtime-audio-toolbar>
                <button type="button" class="realtime-speech-audio-button" data-realtime-audio-open aria-haspopup="dialog">
                    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/></svg>
                </button>
            </div>
            <div class="realtime-speech-conversation">
                <div class="realtime-speech-avatar" data-realtime-avatar aria-hidden="true"></div>
                <div class="realtime-speech-conversation-text">
                    <div class="realtime-speech-status-row" role="status">
                        <span class="realtime-speech-state-dot" aria-hidden="true"></span>
                        <strong data-realtime-state></strong>
                    </div>
                    <div class="realtime-speech-live-caption" data-realtime-caption aria-live="polite" tabindex="0"></div>
                </div>
            </div>
            <label class="realtime-speech-profile-label">
                <span>${escapeHTML(text('chat.realtime_profile', 'Profile'))}</span>
                <select data-realtime-profile></select>
            </label>
            <p class="realtime-speech-privacy" data-realtime-audio-status role="status" hidden></p>
            <div class="realtime-speech-controls">
                <button type="button" class="realtime-speech-primary" data-realtime-start>
                    <span class="realtime-speech-control-icon" data-realtime-start-icon aria-hidden="true"></span>
                    <span data-realtime-start-label></span>
                </button>
                <button type="button" data-realtime-mute>
                    <span data-realtime-mute-icon aria-hidden="true"></span>
                    <span data-realtime-mute-label></span>
                </button>
                <button type="button" data-realtime-cancel>
                    <span aria-hidden="true">×</span>
                    <span>${escapeHTML(text('chat.realtime_cancel_task', 'Cancel task'))}</span>
                </button>
            </div>
            <p class="realtime-speech-privacy" data-realtime-privacy></p>
            <div class="realtime-speech-notice" data-realtime-notice hidden>
                <span aria-hidden="true">◉</span>
                ${escapeHTML(text('chat.realtime_parked_privacy', 'Parked: the provider connection is paused, while local voice detection keeps the microphone ready.'))}
            </div>
            <div class="realtime-speech-notice realtime-speech-error" data-realtime-error role="alert" hidden>
                <span aria-hidden="true">!</span>
                <span data-realtime-error-message></span>
            </div>
        </section>
        <dialog class="realtime-speech-modal realtime-speech-audio-dialog" data-realtime-audio-dialog aria-label="${escapeHTML(text('chat.realtime_audio', 'Audio'))}">
            <label class="realtime-speech-profile-label" data-realtime-audio-field>
                <span>${escapeHTML(text('chat.realtime_audio', 'Audio'))}</span>
                <select data-realtime-audio autofocus></select>
            </label>
            <div class="realtime-speech-modal-actions">
                <button type="button" data-realtime-audio-close>${escapeHTML(text('chat.close', 'Close'))}</button>
            </div>
        </dialog>`;

        const start = root.querySelector('[data-realtime-start]');
        const profile = root.querySelector('[data-realtime-profile]');
        const mute = root.querySelector('[data-realtime-mute]');
        const cancel = root.querySelector('[data-realtime-cancel]');
        const audio = root.querySelector('[data-realtime-audio]');
        const audioButton = options.audioButton = root.querySelector('[data-realtime-audio-open]');
        const audioDialog = root.querySelector('[data-realtime-audio-dialog]');
        if (options.audioControls) {
            options.audioControls.appendChild(audioButton);
            root.querySelector('[data-realtime-audio-toolbar]').remove();
        }
        options.disposeAudio = () => {
            audioDialog.close();
            audioButton.remove();
        };
        audioButton.addEventListener('click', () => {
            audioDialog.showModal();
            void loadAudioDevices();
        });
        root.querySelector('[data-realtime-audio-close]').addEventListener('click', () => audioDialog.close());
        audioDialog.addEventListener('keydown', event => {
            // Let the native dialog handle focus and Escape, without closing its parent overlay.
            if (event.key === 'Escape' || event.key === 'Tab') event.stopPropagation();
        });
        audio.addEventListener('change', () => {
            rememberAudio(audio.value);
            if (runtime.sessionId && typeof runtime.setAudioDevice === 'function') void runtime.setAudioDevice(audio.value);
            refreshAll();
        });
        profile.addEventListener('change', () => {
            rememberProfile(profile.value);
            refreshAll();
        });
        start.addEventListener('click', async () => {
            start.disabled = true;
            try {
                if (canStopSession()) await runtime.stop();
                else {
                    const selectedProfile = enabledProfiles().find(item => item.id === profile.value);
                    const readiness = speechLabReadiness(selectedProfile, options);
                    if (readiness && !readiness.ready) return;
                    rememberProfile(profile.value);
                    await runtime.start({
                        profileId: profile.value,
                        audioDevice: preferredAudio,
                        surface: options.surface || 'webchat',
                        chatSessionId: typeof options.chatSessionId === 'function' ? options.chatSessionId() : options.chatSessionId
                    });
                }
            } catch (error) {
                runtime.lastErrorMessage = String(runtime.lastErrorMessage || error && error.message || '');
            } finally {
                refreshAll();
            }
        });
        mute.addEventListener('click', () => {
            runtime.setMuted(!runtime.muted);
            refreshAll();
        });
        cancel.addEventListener('click', async () => {
            await runtime.cancelCurrentAction();
            refreshAll();
        });
        updatePanel(root, options);
    }

    function sessionActivity() {
        const state = runtime.state || 'idle';
        const session = !!runtime.sessionId;
        const connected = !!(runtime.adapter && runtime.adapter.connected);
        const active = session && connected && !['idle', 'closed', 'parked', 'error'].includes(state);
        return {
            state,
            session,
            active,
            transmitting: active && !!runtime.userSpeaking && !runtime.muted
        };
    }

    function refreshAll() {
        mounts.forEach((options, root) => {
            if (!root.isConnected) {
                options.unmount();
                return;
            }
            updatePanel(root, options);
        });
        const activity = sessionActivity();
        document.querySelectorAll('[data-realtime-speech-launcher]').forEach(button => {
            button.dataset.session = activity.session ? 'true' : 'false';
            button.dataset.active = activity.active ? 'true' : 'false';
            button.dataset.transmitting = activity.transmitting ? 'true' : 'false';
            button.dataset.state = activity.state;
            button.setAttribute('aria-pressed', activity.session ? 'true' : 'false');
            if (activity.state !== 'idle' && Object.hasOwn(stateLabels, activity.state)) {
                button.setAttribute('aria-description', stateText(activity.state));
            } else {
                button.removeAttribute('aria-description');
            }
        });
    }

    function updateCaption(detail) {
        mounts.forEach((_options, root) => {
            const caption = root.querySelector('[data-realtime-caption]');
            if (!caption) return;
            caption.textContent = detail && detail.text ? detail.text : '';
        });
    }

    function mount(root, options) {
        if (!root) return () => { };
        const previous = mounts.get(root);
        if (previous) previous.unmount();
        const mounted = Object.assign({ surface: 'webchat', compact: false }, options || {});
        let disposed = false;
        const unmount = () => {
            if (disposed) return;
            disposed = true;
            if (mounted.surface === 'webchat') {
                document.removeEventListener('visibilitychange', mounted.onVisibilityChange);
                mounted.speechLabReadiness?.dispose?.();
            }
            if (mounted.disposeAudio) mounted.disposeAudio();
            if (mounted.avatar) mounted.avatar.dispose();
            mounts.delete(root);
            root.innerHTML = '';
        };
        mounted.unmount = unmount;
        mounts.set(root, mounted);
        if (mounted.surface === 'webchat') {
            mounted.onVisibilityChange = () => updatePanel(root, mounted);
            document.addEventListener('visibilitychange', mounted.onVisibilityChange);
        }
        render(root, mounted);
        if (window.AuraRealtimeSpeechAvatar) mounted.avatar = window.AuraRealtimeSpeechAvatar.mount(
            root.querySelector('[data-realtime-avatar]'), { runtime, visible: mounted.visible });
        void runtime.initialize().catch(error => {
            if (disposed) return;
            unmount();
            root.innerHTML = `<div class="realtime-speech-load-error">${escapeHTML(error.message)}</div>`;
        }).finally(() => {
            refreshAll();
            void loadAudioDevices();
        });
        return unmount;
    }

    function setVisible(root, visible) {
        const mounted = mounts.get(root);
        if (!mounted) return;
        mounted.visible = !!visible;
        if (mounted.avatar) mounted.avatar.setVisible(visible);
        updatePanel(root, mounted);
    }

    runtime.addEventListener('state', refreshAll);
    runtime.addEventListener('config', refreshAll);
    runtime.addEventListener('mute', refreshAll);
    runtime.addEventListener('headset', refreshAll);
    runtime.addEventListener('action', event => {
        const detail = event.detail || {};
        if (detail.phase === 'progress') updateCaption({ text: detail.message });
        else if (['completed', 'cancelled', 'error'].includes(detail.phase)) updateCaption({ text: '' });
        refreshAll();
    });
    runtime.addEventListener('transcript', event => updateCaption(event.detail || {}));
    runtime.addEventListener('repeat', event => {
        mounts.forEach((_options, root) => {
            const notice = root.querySelector('[data-realtime-notice]');
            if (notice) {
                notice.hidden = false;
                notice.textContent = event.detail.message;
            }
        });
    });

    window.AuraRealtimeSpeechUI = { mount, setVisible, refresh: refreshAll, stateText, sessionActivity, speechLabCanStart };
})();
