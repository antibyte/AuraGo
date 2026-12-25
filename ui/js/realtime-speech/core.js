(function () {
    'use strict';

    const Common = window.AuraRealtimeProviderCommon;
    const MAX_WAKE_SAMPLES = (window.AuraRealtimeAudio && window.AuraRealtimeAudio.constants.WAKE_BUFFER_SAMPLES) || 48000;
    const CLIENT_ID_KEY = 'aurago.realtimeSpeech.clientId.v1';
    const CHANNEL_NAME = 'aurago-realtime-speech-v1';
    const PEER_PROBE_TIMEOUT_MS = 500;

    function text(key, fallback, vars) {
        let value = typeof window.t === 'function' ? window.t(key, vars) : '';
        if (!value || value === key) value = fallback || key;
        if (vars && typeof value === 'string') {
            Object.keys(vars).forEach(name => {
                value = value.replaceAll('{{' + name + '}}', String(vars[name]));
            });
        }
        return value;
    }

    function clientID() {
        let value = '';
        try { value = localStorage.getItem(CLIENT_ID_KEY) || ''; } catch (_) { }
        if (!value) {
            value = Common.randomID('browser');
            try { localStorage.setItem(CLIENT_ID_KEY, value); } catch (_) { }
        }
        return value;
    }

    function activeWebSessionID() {
        if (typeof window.activeSessionId === 'function') {
            try {
                const value = window.activeSessionId();
                if (value) return value;
            } catch (_) { }
        }
        try { return localStorage.getItem('aurago-session-id') || 'default'; } catch (_) { return 'default'; }
    }

    async function readError(response) {
        const contentType = response.headers.get('content-type') || '';
        try {
            if (contentType.includes('application/json')) {
                const body = await response.json();
                const error = new Error(body.error || body.message || ('HTTP ' + response.status));
                error.status = response.status;
                error.body = body;
                return error;
            }
            const body = await response.text();
            const error = new Error(body || ('HTTP ' + response.status));
            error.status = response.status;
            return error;
        } catch (_) {
            const error = new Error('HTTP ' + response.status);
            error.status = response.status;
            return error;
        }
    }

    function cleanTranscript(value) {
        return String(value || '')
            .replace(/<\/?(?:thinking|think)>/gi, '')
            .replace(/<done\s*\/?>/gi, '')
            .replace(/\u0000/g, '')
            .trim();
    }

    function safeErrorMessage(value) {
        const raw = value && value.message ? value.message : value;
        return String(raw || 'Realtime Speech failed.')
            .replace(/([?&](?:access_token|api_key|key)=)[^&\s]+/gi, '$1[redacted]')
            .replace(/\bAIza[A-Za-z0-9_-]{20,}\b/g, '[redacted]')
            .replace(/\bsk-[A-Za-z0-9_-]{12,}\b/g, '[redacted]')
            .replace(/\u0000/g, '')
            .trim()
            .slice(0, 1000);
    }

    // progressDestination routes progress narration (stream 1) through the
    // shared output so a server headset hears it too.
    function progressDestination(context) {
        const output = window.AuraRealtimeAudioOutput;
        return output ? output.destination(context, 1) : context.destination;
    }

    const HEADSET_ERROR_TEXT = {
        headset_busy: ['chat.realtime_audio_busy', 'The headset is being used by another browser.'],
        headset_unknown: ['chat.realtime_audio_unknown', 'The headset is no longer paired with the server.'],
        headset_profile_unavailable: ['chat.realtime_audio_profile_unavailable', 'The headset offers no microphone.'],
        headset_audio_unavailable: ['chat.realtime_audio_unavailable', 'Server audio is not available.']
    };

    function headsetErrorMessage(code) {
        const entry = HEADSET_ERROR_TEXT[code];
        return entry ? text(entry[0], entry[1]) : '';
    }

    function eventContent(payload) {
        if (!payload || typeof payload !== 'object') return '';
        const choices = Array.isArray(payload.choices) ? payload.choices : [];
        if (choices[0] && choices[0].delta && typeof choices[0].delta.content === 'string') {
            return choices[0].delta.content;
        }
        if (payload.event === 'llm_stream_delta' && typeof payload.content === 'string') return payload.content;
        return '';
    }

	function finalEventContent(payload) {
		if (!payload || typeof payload !== 'object') return '';
		if (payload.event === 'final_response') return String(payload.detail || payload.content || '');
		return '';
	}

    // Machine-readable error codes let a surface choose its own reaction (the
    // System World phone booth picks a tone). DOMException has a read-only
    // numeric code, so the property is defined, not assigned.
    function tagError(error, code) {
        if (error && typeof error === 'object') {
            try { Object.defineProperty(error, 'code', { value: code, configurable: true, writable: true }); } catch (_) { }
        }
        return error;
    }

    function codedError(code, message) {
        return tagError(new Error(message), code);
    }

    function errorCode(error) {
        if (!error) return '';
        if (typeof error.code === 'string' && error.code) return error.code;
        if (error.status === 429) return 'rate_limited';
        if (error.status === 401 || error.status === 403) return 'forbidden';
        if (error.status >= 500) return 'server_error';
        if (error.status) return 'request_failed';
        // fetch() rejects with a TypeError when the server cannot be reached.
        if (error.name === 'TypeError' && /fetch|network|load failed/i.test(String(error.message))) return 'offline';
        return '';
    }

    function cancelledError() {
        return codedError('cancelled', 'The live speech start was cancelled.');
    }

    function microphoneCode(error) {
        const name = error && error.name;
        if (name === 'NotAllowedError' || name === 'SecurityError') return 'mic_denied';
        if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'mic_missing';
        if (name === 'NotReadableError' || name === 'AbortError') return 'mic_unavailable';
        return errorCode(error) || 'mic_unavailable';
    }

    class RealtimeSpeechRuntime extends EventTarget {
        constructor() {
            super();
            this.clientId = clientID();
            this.tabId = Common.randomID('tab');
            this.channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel(CHANNEL_NAME) : null;
            this.config = null;
            this.catalog = null;
            this.profile = null;
            this.surface = 'webchat';
            this.chatSessionId = '';
            this.sessionId = '';
            this.adapter = null;
            this.audioGate = null;
            this.audioLease = null;
            this.state = 'idle';
            this.muted = false;
            this.userSpeaking = false;
            this.providerSpeaking = false;
            this.actionActive = false;
            this.currentAction = null;
            this.actionProgressPlayback = null;
            this.progressOutputContext = null;
            this.progressOutputAnalyser = null;
            this.progressOutputBuffer = null;
            this.lastActivityAt = Date.now();
            this.parkTimer = null;
            this.wakeFrames = [];
            this.wakeSamples = 0;
            this.wakeExpired = false;
            this.wakeDeadline = null;
            this.pendingEndTurn = false;
            this.resumePromise = null;
            this.pendingUserTranscript = '';
            this.pendingUserTurnId = '';
            this.pendingAssistantTranscript = '';
            this.directFinalizeTimer = null;
            this.toolTurn = false;
            this.suppressNextAssistantChat = false;
            this.usage = null;
            this.audioDevice = '';
            this.headsetBridge = null;
            this.headsetActive = false;
            this.headsetPending = false;
            this.headsetError = '';
            this.headsetNotice = '';
            this.headsetNoticeTimer = null;
            this.boundVisibleMessage = event => this.syncVisibleMessage(event);

            if (this.channel) this.channel.addEventListener('message', event => this.handleChannelMessage(event.data));
            window.addEventListener('aurago:chat-visible-message', this.boundVisibleMessage);
            if (window.AuraDesktopModules) document.addEventListener('aurago:desktop-policy', event => {
                if (event.detail && (event.detail.readonly || event.detail.enabled === false)) void this.stop();
            });
            window.addEventListener('beforeunload', () => {
                if (this.sessionId) {
                    const url = '/api/realtime-speech/sessions/' + encodeURIComponent(this.sessionId) +
                        '?client_id=' + encodeURIComponent(this.clientId);
                    try {
                        void Common.apiFetch(url, {
                            method: 'DELETE',
                            credentials: 'same-origin',
                            keepalive: true,
                            headers: { 'X-Realtime-Speech-Client-ID': this.clientId }
                        });
                    } catch (_) { }
                }
                void this.stop({ notifyServer: false });
            });
        }

        emit(type, detail) {
            this.dispatchEvent(new CustomEvent(type, { detail: detail || {} }));
        }

        setState(state, detail) {
            this.state = state;
            const stateDetail = Object.assign({
                state,
                active: !['idle', 'closed'].includes(state),
                muted: this.muted,
                profile: this.profile
            }, detail || {});
            if (state === 'connecting') this.lastErrorMessage = '';
            if (state === 'error') {
                stateDetail.code = errorCode(stateDetail.error) || stateDetail.code || '';
                this.lastErrorMessage = safeErrorMessage(stateDetail.message || stateDetail.error);
                stateDetail.message = this.lastErrorMessage;
                if (window.console && typeof window.console.error === 'function') {
                    window.console.error('[RealtimeSpeech] ' + this.lastErrorMessage);
                }
            }
            this.emit('state', stateDetail);
            this.schedulePark();
            if (this.sessionId) {
                const telemetry = state === 'error' ? { error_message: this.lastErrorMessage } : undefined;
                return this.syncServerState(state, telemetry);
            }
            return Promise.resolve();
        }

        async syncServerState(state, telemetry) {
            if (!this.sessionId) return;
            const allowed = new Set(['connecting', 'listening', 'speaking', 'executing', 'parked', 'reconnecting', 'error']);
            if (!allowed.has(state)) return;
            try {
                const response = await Common.apiFetch('/api/realtime-speech/sessions/' + encodeURIComponent(this.sessionId) +
                    '?client_id=' + encodeURIComponent(this.clientId), {
                    method: 'PATCH',
                    credentials: 'same-origin',
                    cache: 'no-store',
                    headers: {
                        'Content-Type': 'application/json',
                        'X-Realtime-Speech-Client-ID': this.clientId
                    },
                    body: JSON.stringify(Object.assign({
                        state,
                        conversation_id: this.adapter && this.adapter.conversationId || '',
                        resumption_handle: this.adapter && this.adapter.resumptionHandle || ''
                    }, telemetry || {}))
                });
                if (!response.ok) throw await readError(response);
            } catch (error) {
                if (window.console && typeof window.console.warn === 'function') {
                    window.console.warn('[RealtimeSpeech] Session state could not be synchronized: ' + safeErrorMessage(error));
                }
            }
        }

        touch() {
            this.lastActivityAt = Date.now();
            this.schedulePark();
        }

        async initialize(force) {
            if (!force && this.config && this.catalog) return { config: this.config, catalog: this.catalog };
            const [configResponse, catalogResponse] = await Promise.all([
                Common.apiFetch('/api/realtime-speech/config', { credentials: 'same-origin', cache: 'no-store' }),
                Common.apiFetch('/api/realtime-speech/catalog', { credentials: 'same-origin', cache: 'no-store' })
            ]);
            if (!configResponse.ok) throw await readError(configResponse);
            if (!catalogResponse.ok) throw await readError(catalogResponse);
            this.config = await configResponse.json();
            this.catalog = await catalogResponse.json();
            this.emit('config', { config: this.config, catalog: this.catalog });
            return { config: this.config, catalog: this.catalog };
        }

        profileByID(id) {
            const profiles = (this.config && this.config.profiles) || [];
            return profiles.find(profile => profile.id === id) || null;
        }

        // With noTakeover, start() never joins or moves a session that someone
        // else holds: it rejects with code session_active (this page) or
        // session_busy (another tab or feature) and asks nothing.
        async start(options) {
            options = options || {};
            try {
                await this.initialize();
            } catch (error) {
                throw tagError(error, errorCode(error));
            }
            if (!this.config.enabled) throw codedError('disabled', text('chat.realtime_disabled', 'Realtime Speech is disabled.'));
            if (options.noTakeover && (this.sessionId || this.adapter)) {
                throw codedError('session_active', text('chat.realtime_takeover_title', 'Microphone already in use'));
            }
            if (this.sessionId) {
                if (options.surface) {
                    this.surface = options.surface === 'desktop' ? 'desktop' : 'webchat';
                    this.chatSessionId = this.surface === 'desktop' ? 'virtual-desktop' : (options.chatSessionId || activeWebSessionID());
                }
                this.emit('state', { state: this.state, active: true, muted: this.muted, profile: this.profile });
                return;
            }

            const profileId = options.profileId || this.config.default_profile;
            const profile = this.profileByID(profileId);
            if (!profile || !profile.enabled) throw codedError('profile_unavailable', text('chat.realtime_profile_unavailable', 'The selected live speech profile is unavailable.'));
            const keyless = profile.provider === 'speech_lab';
            if (!keyless && !profile.api_key_set) throw codedError('key_missing', text('chat.realtime_profile_key_missing', 'The selected profile has no API key.'));
            const Adapter = window.AuraRealtimeProviders && window.AuraRealtimeProviders[profile.provider];
            if (!Adapter) throw codedError('unsupported_provider', 'Unsupported realtime speech provider: ' + profile.provider);

            this.surface = options.surface === 'desktop' ? 'desktop' : 'webchat';
            this.chatSessionId = this.surface === 'desktop' ? 'virtual-desktop' : (options.chatSessionId || activeWebSessionID());
            this.profile = profile;
            this.setState('connecting');
            this.adapter = new Adapter({ profile, state: 'connecting', clientId: this.clientId });
            this.bindAdapter(this.adapter);
            this.audioGate = new window.AuraRealtimeAudio.RealtimeAudioGate();
            this.bindAudioGate(this.audioGate);
            this.audioDevice = String(options.audioDevice || '');
            // stop() may run while this start still waits for a permission
            // prompt or the server; whatever arrives afterwards is released.
            const adapter = this.adapter;
            const gate = this.audioGate;
            const assertCurrent = () => { if (this.adapter !== adapter) throw cancelledError(); };

            try {
                if (window.AuraBrowserAudioLease) {
                    try {
                        const lease = await window.AuraBrowserAudioLease.acquire('realtime-speech', 'realtime-speech:' + this.clientId);
                        if (this.adapter !== adapter) {
                            window.AuraBrowserAudioLease.release(lease.token);
                            throw cancelledError();
                        }
                        this.audioLease = lease;
                    } catch (leaseError) {
                        if (leaseError && leaseError.code === 'audio_session_busy') {
                            throw codedError('session_busy', text('chat.realtime_takeover_title', 'Microphone already in use'));
                        }
                        throw leaseError;
                    }
                }
                // With a server headset the browser microphone stays closed until
                // the bridge reports the headset lost.
                try {
                    assertCurrent();
                    await gate.start({ input: this.audioDevice ? 'external' : 'browser' });
                } catch (error) {
                    throw tagError(error, errorCode(error) || microphoneCode(error));
                }
                assertCurrent();
                await this.connectAdapter(!!options.takeover);
                this.channelPost({ type: 'active', sessionId: this.sessionId });
                this.touch();
            } catch (error) {
                if (this.adapter !== adapter) {
                    try { await gate.stop(); } catch (_) { }
                    try { await adapter.close(); } catch (_) { }
                    throw cancelledError();
                }
                if (error && error.status === 409 && error.body && error.body.takeover_available && !options.takeover) {
                    const conflictSessionId = String(error.body.active_session_id || '');
                    const peerActive = await this.probeActiveSession(conflictSessionId);
                    // A session nobody answers for is stale; taking it over harms nobody.
                    const takeOver = peerActive === false ? true : !options.noTakeover && await this.confirmTakeover();
                    if (takeOver) {
                        await this.stop({ notifyServer: false });
                        this.channelPost({ type: 'takeover', sessionId: conflictSessionId });
                        return this.start(Object.assign({}, options, { takeover: true }));
                    }
                }
                if (error && error.status === 409 && error.body && error.body.takeover_available) tagError(error, 'session_busy');
                await this.setState('error', { error, message: safeErrorMessage(error) });
                await this.stop();
                this.setState('error', { error, message: safeErrorMessage(error) });
                throw error;
            }
        }

        async connectAdapter(takeover) {
            const adapter = this.adapter;
            const response = await adapter.connect({
                createSession: async extra => {
                    const created = await this.createSession(extra, takeover);
                    if (this.adapter !== adapter) {
                        void this.deleteSession(created.session_id);
                        throw cancelledError();
                    }
                    this.sessionId = created.session_id;
                    this.openHeadsetBridge();
                    return created;
                },
                conversationId: '',
                resumptionHandle: ''
            });
            if (this.adapter !== adapter) throw cancelledError();
            this.sessionId = response.session_id;
            this.openHeadsetBridge();
            this.setState('listening');
            return response;
        }

        sessionPayload(extra, takeover) {
            return Object.assign({
                session_id: this.sessionId,
                client_id: this.clientId,
                profile_id: this.profile && this.profile.id,
                surface: this.surface,
                chat_session_id: this.chatSessionId,
                takeover: !!takeover,
                state: this.state === 'parked' ? 'parked' : 'connecting'
            }, extra || {});
        }

        async createSession(extra, takeover) {
            const response = await Common.apiFetch('/api/realtime-speech/sessions', {
                method: 'POST',
                credentials: 'same-origin',
                cache: 'no-store',
                headers: {
                    'Content-Type': 'application/json',
                    'X-Realtime-Speech-Client-ID': this.clientId,
                    'X-Session-ID': this.chatSessionId
                },
                body: JSON.stringify(this.sessionPayload(extra, takeover))
            });
            if (!response.ok) throw await readError(response);
            return response.json();
        }

        bindAdapter(adapter) {
            adapter.addEventListener('state', event => {
                const detail = event.detail || {};
                if (detail.state === 'metadata') return;
                if (detail.state === 'disconnected' && this.state !== 'parked' && this.state !== 'closed') {
                    this.setState('error', { code: 'connection_lost', message: text('chat.realtime_connection_lost', 'The live speech connection was interrupted.') });
                    return;
                }
                if (detail.state && detail.state !== 'closed') this.setState(detail.state, detail);
            });
            adapter.addEventListener('transcript', event => this.handleTranscript(event.detail || {}));
            adapter.addEventListener('audio', event => {
                const active = !!(event.detail && event.detail.active);
                this.providerSpeaking = active;
                if (active) this.stopActionProgress();
                if (active && !this.actionActive) this.setState('speaking');
                else if (!active && !this.userSpeaking && !this.actionActive && this.state !== 'parked') this.setState('listening');
                this.touch();
            });
            adapter.addEventListener('toolCall', event => void this.handleToolCall(event.detail || {}));
            adapter.addEventListener('usage', event => {
                this.usage = event.detail && event.detail.usage;
                this.emit('usage', event.detail || {});
                if (this.sessionId && this.usage && typeof this.usage === 'object') {
                    void this.syncServerState(this.state, { usage: this.usage });
                }
            });
            adapter.addEventListener('error', event => {
                const error = event.detail && event.detail.error ? event.detail.error : new Error('Realtime provider error');
                this.setState('error', { error, message: error.message, code: 'provider_error' });
            });
        }

        bindAudioGate(gate) {
            gate.addEventListener('speechstart', event => void this.handleSpeechStart(event.detail.audio));
            gate.addEventListener('level', event => this.emit('level', event.detail || {}));
            gate.addEventListener('audio', event => {
                const detail = event.detail || {};
                if (typeof detail.rms === 'number') {
                    this.emit('level', { speech: detail.speech === true, probability: detail.speech === true ? 1 : 0, rms: detail.rms });
                }
                if (detail.speech === true) this.handleAudio(detail.audio);
            });
            gate.addEventListener('speechend', () => this.handleSpeechEnd());
            gate.addEventListener('error', event => {
                const error = event.detail && event.detail.error;
                this.emit('error', { error, message: error && error.message, code: errorCode(error) });
            });
        }

        async handleSpeechStart(audio) {
            if (this.muted || !this.adapter) return;
            this.stopActionProgress();
            const needsResume = this.state === 'parked' || !this.adapter.connected;
            this.userSpeaking = true;
            this.touch();
            if (this.providerSpeaking) {
                this.adapter.interruptOutput();
                if (window.AuraRealtimeAudioOutput) window.AuraRealtimeAudioOutput.flush(0);
                this.providerSpeaking = false;
            }
            if (needsResume) {
                this.appendWakeAudio(audio);
                await this.resumeProvider();
                return;
            }
            this.setState(this.actionActive ? 'executing' : 'listening', { userSpeaking: true });
            this.adapter.sendAudio(audio);
        }

        handleAudio(audio) {
            if (this.muted || !this.adapter || !audio || !audio.length) return;
            this.touch();
            if (this.resumePromise || !this.adapter.connected) {
                this.appendWakeAudio(audio);
                return;
            }
            this.adapter.sendAudio(audio);
        }

        handleSpeechEnd() {
            this.userSpeaking = false;
            this.touch();
            if (this.resumePromise || !this.adapter || !this.adapter.connected) {
                this.pendingEndTurn = true;
                return;
            }
            this.adapter.endTurn();
            if (!this.actionActive) this.setState('listening');
        }

        appendWakeAudio(audio) {
            if (!audio || !audio.length || this.wakeExpired) return;
            const remaining = MAX_WAKE_SAMPLES - this.wakeSamples;
            if (remaining <= 0) return;
            const frame = audio.length > remaining ? audio.slice(0, remaining) : audio.slice();
            this.wakeFrames.push(frame);
            this.wakeSamples += frame.length;
        }

        beginWakeDeadline() {
            window.clearTimeout(this.wakeDeadline);
            this.wakeExpired = false;
            this.wakeDeadline = window.setTimeout(() => {
                if (!this.resumePromise) return;
                this.wakeExpired = true;
                this.wakeFrames = [];
                this.wakeSamples = 0;
                this.emit('repeat', {
                    message: text('chat.realtime_repeat_after_reconnect', 'I could not reconnect in time. Please repeat what you said.')
                });
            }, 3000);
        }

        async resumeProvider() {
            if (this.resumePromise) return this.resumePromise;
            const wakeStartedAt = Date.now();
            this.setState('reconnecting');
            this.beginWakeDeadline();
            this.resumePromise = (async () => {
                try {
                    await this.adapter.resume({
                        createSession: extra => this.createSession(extra, false)
                    });
                    window.clearTimeout(this.wakeDeadline);
                    if (!this.wakeExpired) {
                        this.wakeFrames.forEach(frame => this.adapter.sendAudio(frame));
                        if (this.pendingEndTurn) this.adapter.endTurn();
                    }
                    this.wakeFrames = [];
                    this.wakeSamples = 0;
                    this.pendingEndTurn = false;
                    this.setState(this.userSpeaking ? 'listening' : 'listening');
                    void this.syncServerState('listening', {
                        wake_latency_ms: Math.max(0, Date.now() - wakeStartedAt)
                    });
                    this.touch();
                } catch (error) {
                    this.setState('error', { error, message: error.message });
                    this.emit('repeat', {
                        message: text('chat.realtime_repeat_after_reconnect', 'I could not reconnect in time. Please repeat what you said.')
                    });
                    throw error;
                } finally {
                    this.resumePromise = null;
                }
            })();
            return this.resumePromise;
        }

        schedulePark() {
            window.clearTimeout(this.parkTimer);
            this.parkTimer = null;
            if (!this.sessionId || !this.adapter || this.state !== 'listening') return;
            if (this.userSpeaking || this.providerSpeaking || this.actionActive || this.resumePromise) return;
            const seconds = Math.max(5, Math.min(60, Number((this.config && this.config.park_after_seconds) || 5)));
            const delay = Math.max(0, seconds * 1000 - (Date.now() - this.lastActivityAt));
            this.parkTimer = window.setTimeout(() => void this.park(), delay);
        }

        async park() {
            if (!this.adapter || this.userSpeaking || this.providerSpeaking || this.actionActive || this.state !== 'listening') return;
            try {
                await this.adapter.park();
                this.setState('parked', { microphoneLocal: true });
            } catch (error) {
                this.setState('error', { error, message: error.message });
            }
        }

        setMuted(muted) {
            this.muted = !!muted;
            if (this.audioGate) this.audioGate.setMuted(this.muted || !!(this.actionProgressPlayback && this.actionProgressPlayback.audio));
            this.emit('mute', { muted: this.muted });
            this.emit('state', { state: this.state, active: !!this.sessionId, muted: this.muted, profile: this.profile });
        }

        handleTranscript(detail) {
            const speaker = detail.speaker === 'assistant' ? 'assistant' : 'user';
            const transcript = cleanTranscript(detail.text);
            this.emit('transcript', Object.assign({}, detail, { speaker, text: transcript }));
            if (!detail.final || !transcript) return;
            this.touch();
            if (speaker === 'user') {
                this.pendingUserTranscript = transcript;
                this.pendingUserTurnId = detail.turnId || Common.randomID('turn');
                this.emitDisplay('user', transcript, 'direct');
                return;
            }
            this.pendingAssistantTranscript = transcript;
            if (this.suppressNextAssistantChat || this.toolTurn || this.actionActive) {
                this.suppressNextAssistantChat = false;
                this.pendingAssistantTranscript = '';
                this.toolTurn = false;
                return;
            }
            window.clearTimeout(this.directFinalizeTimer);
            this.directFinalizeTimer = window.setTimeout(() => void this.finalizeDirectTurn(), 350);
        }

        async finalizeDirectTurn() {
            const user = this.pendingUserTranscript;
            const assistant = this.pendingAssistantTranscript;
            if (!user || !assistant || this.toolTurn || this.actionActive || this.suppressNextAssistantChat) return;
            const turnId = this.pendingUserTurnId || Common.randomID('turn');
            this.pendingUserTranscript = '';
            this.pendingUserTurnId = '';
            this.pendingAssistantTranscript = '';
            this.emitDisplay('assistant', assistant, 'direct');
            try {
                const response = await Common.apiFetch('/api/realtime-speech/turns', {
                    method: 'POST',
                    credentials: 'same-origin',
                    cache: 'no-store',
                    headers: {
                        'Content-Type': 'application/json',
                        'X-Realtime-Speech-Client-ID': this.clientId
                    },
                    body: JSON.stringify({
                        session_id: this.sessionId,
                        client_id: this.clientId,
                        turn_id: turnId,
                        user_transcript: user,
                        assistant_transcript: assistant
                    })
                });
                if (!response.ok) throw await readError(response);
            } catch (error) {
                this.emit('error', { error, message: error.message });
            }
        }

        emitDisplay(role, content, kind) {
            const detail = {
                role,
                content,
                kind: kind || 'direct',
                source: 'realtime-speech',
                surface: this.surface,
                chatSessionId: this.chatSessionId
            };
            this.emit('display', detail);
            window.dispatchEvent(new CustomEvent('aurago:realtime-speech-display', { detail }));
        }

        async handleToolCall(call) {
            window.clearTimeout(this.directFinalizeTimer);
            this.directFinalizeTimer = null;
            this.pendingAssistantTranscript = '';
            this.toolTurn = true;
            if (call.name === 'aurago_cancel_current_task') {
                const result = await this.cancelCurrentAction();
                this.adapter.sendToolResult(call, result);
                return;
            }
            if (call.name !== 'aurago_execute') {
                this.adapter.sendToolResult(call, {
                    status: 'error',
                    error: 'Only AuraGo actions are available in this speech session.'
                });
                return;
            }
            const request = cleanTranscript(call.arguments && call.arguments.request);
            if (!request) {
                this.adapter.sendToolResult(call, { status: 'error', error: 'The AuraGo request was empty.' });
                return;
            }
            const result = await this.executeAction(request);
            this.suppressNextAssistantChat = true;
            this.adapter.sendToolResult(call, result);
        }

        stopActionProgress() {
            const playback = this.actionProgressPlayback;
            if (!playback) return;
            if (window.AuraRealtimeAudioOutput) window.AuraRealtimeAudioOutput.flush(1);
            this.actionProgressPlayback = null;
            playback.controller.abort();
            if (playback.audio) {
                try { playback.audio.pause(); } catch (_) { }
                if (typeof playback.audio.onended === 'function') playback.audio.onended();
            }
            if (playback.source) {
                try { playback.source.disconnect(); } catch (_) { }
            }
            if (playback.url) URL.revokeObjectURL(playback.url);
            if (this.audioGate) this.audioGate.setMuted(this.muted);
        }

        async attachActionProgressTap(playback) {
            try {
                const AudioContextClass = window.AudioContext || window.webkitAudioContext;
                if (!AudioContextClass) return;
                if (!this.progressOutputContext) {
                    this.progressOutputContext = new AudioContextClass({ latencyHint: 'interactive' });
                    this.progressOutputAnalyser = this.progressOutputContext.createAnalyser();
                    this.progressOutputAnalyser.fftSize = 256;
                    this.progressOutputAnalyser.connect(progressDestination(this.progressOutputContext));
                    this.progressOutputBuffer = new Float32Array(this.progressOutputAnalyser.fftSize);
                }
                await this.progressOutputContext.resume();
                if (this.progressOutputContext.state !== 'running' || this.actionProgressPlayback !== playback) return;
                playback.source = this.progressOutputContext.createMediaElementSource(playback.audio);
                playback.source.connect(this.progressOutputAnalyser);
            } catch (_) {
                if (playback.source && this.progressOutputContext) {
                    try { playback.source.connect(progressDestination(this.progressOutputContext)); } catch (_) { }
                }
            }
        }

        getProgressOutputLevel() {
            const playback = this.actionProgressPlayback;
            const audio = playback && playback.audio;
            if (!playback || !playback.source || !audio || audio.paused || audio.ended || audio.muted ||
                audio.volume === 0 || !this.progressOutputContext || this.progressOutputContext.state !== 'running') return 0;
            return Common.analyserLevel(this.progressOutputAnalyser, this.progressOutputBuffer);
        }

        // Microphone visualisation taps for local display only (Live Speech
        // FX background). They delegate to the audio gate's analyser and
        // waveform ring; neither tap sends audio anywhere or affects the
        // provider stream. Without a running gate they report unavailable.
        getInputSpectrum(target) {
            const gate = this.audioGate;
            if (!gate || typeof gate.getInputSpectrum !== 'function') return false;
            try { return gate.getInputSpectrum(target) === true; } catch (_) { return false; }
        }

        getInputWaveform(target) {
            const gate = this.audioGate;
            if (!gate || typeof gate.getInputWaveform !== 'function') return false;
            try { return gate.getInputWaveform(target) === true; } catch (_) { return false; }
        }

        async playActionProgress(action, kind, message) {
            if (!this.sessionId || !this.adapter || !this.adapter.connected || this.userSpeaking ||
                this.providerSpeaking || this.actionProgressPlayback) return;
            const playback = { controller: new AbortController(), audio: null, url: '' };
            this.actionProgressPlayback = playback;
            try {
                const response = await Common.apiFetch('/api/realtime-speech/progress-audio', {
                    method: 'POST',
                    credentials: 'same-origin',
                    cache: 'no-store',
                    signal: playback.controller.signal,
                    headers: {
                        'Content-Type': 'application/json',
                        'X-Realtime-Speech-Client-ID': this.clientId
                    },
                    body: JSON.stringify({ session_id: this.sessionId, client_id: this.clientId, request_id: action.requestId, kind, message })
                });
                if (!response.ok) return;
                const blob = await response.blob();
                if (this.actionProgressPlayback !== playback || this.currentAction !== action ||
                    action.cancelled || this.userSpeaking || this.providerSpeaking) return;
                playback.url = URL.createObjectURL(blob);
                playback.audio = new Audio(playback.url);
                await this.attachActionProgressTap(playback);
                if (this.actionProgressPlayback !== playback) return;
                if (this.audioGate) this.audioGate.setMuted(true);
                await new Promise(resolve => {
                    playback.audio.onended = resolve;
                    playback.audio.onerror = resolve;
                    void playback.audio.play().catch(resolve);
                });
            } catch (_) { /* captions remain available if synthesis or playback fails */ }
            finally {
                if (this.actionProgressPlayback === playback) this.stopActionProgress();
            }
        }

        async executeAction(request) {
            const requestId = Common.randomID('voice-action');
            const surface = this.surface;
            const action = { requestId, request, cancelled: false };
            this.actionActive = true;
            this.currentAction = action;
            this.setState('executing', { requestId });
            this.emit('action', { phase: 'started', requestId, request });
            let resultText = '';
            let finalText = '';
            let status = 'completed';
            try {
                const response = await Common.apiFetch('/api/realtime-speech/actions', {
                    method: 'POST',
                    credentials: 'same-origin',
                    cache: 'no-store',
                    headers: {
                        'Content-Type': 'application/json',
                        'X-Realtime-Speech-Client-ID': this.clientId,
                        'X-Session-ID': this.chatSessionId
                    },
                    body: JSON.stringify({
                        session_id: this.sessionId,
                        client_id: this.clientId,
                        request_id: requestId,
                        request
                    })
                });
                if (!response.ok) throw await readError(response);
                const reader = response.body && response.body.getReader();
                if (!reader) throw new Error('AuraGo action stream is unavailable');
                const decoder = new TextDecoder();
                let buffer = '';
                while (true) {
                    const chunk = await reader.read();
                    buffer += decoder.decode(chunk.value || new Uint8Array(), { stream: !chunk.done });
                    const blocks = buffer.split(/\r?\n\r?\n/);
                    buffer = blocks.pop() || '';
                    blocks.forEach(block => {
                        const data = block.split(/\r?\n/)
                            .filter(line => line.startsWith('data:'))
                            .map(line => line.slice(5).trim())
                            .join('\n');
                        if (!data || data === '[DONE]') return;
                        const payload = Common.safeJSON(data);
                        if (!payload) return;
                        if (surface === 'desktop' && this.surface === surface && this.currentAction === action && !action.cancelled &&
                            payload.type === 'virtual_desktop_event' && payload.payload && payload.payload.id) {
                            window.dispatchEvent(new CustomEvent('aurago:desktop-event', { detail: payload.payload }));
                        }
                        const delta = eventContent(payload);
                        if (delta) resultText += delta;
                        const final = finalEventContent(payload);
                        if (final) finalText = final;
                        const eventName = String(payload.event || '').toLowerCase();
                        if (eventName === 'progress' && typeof payload.detail === 'string' && payload.detail.trim()) {
                            const kind = action.progressCount ? 'wait' : 'ack';
                            action.progressCount = (action.progressCount || 0) + 1;
                            this.emit('action', { phase: 'progress', requestId, message: payload.detail });
                            void this.playActionProgress(action, kind, payload.detail);
                        }
                        if (eventName.includes('question') || eventName.includes('needs_input')) status = 'needs_input';
                        else if (eventName.includes('cancel') || eventName.includes('interrupt')) status = 'cancelled';
                        else if (eventName.includes('error') || eventName.includes('failed')) status = 'error';
                        this.emit('action', { phase: 'event', requestId, event: payload });
                    });
                    if (chunk.done) break;
                }
                if (action.cancelled) status = 'cancelled';
                const displayText = cleanTranscript(finalText || resultText);
                if (status === 'cancelled' && !displayText) {
                    this.emit('action', { phase: 'cancelled', requestId, status });
                    return {
                        status,
                        request_id: requestId,
                        text: 'The current AuraGo task was cancelled.',
                        artifacts: []
                    };
                }
                if (!displayText) throw new Error('AuraGo completed without a displayable result');
                this.emitDisplay('assistant', displayText, 'action');
                this.emit('action', { phase: 'completed', requestId, status, text: displayText });
                return {
                    status,
                    request_id: requestId,
                    text: displayText.length > 8000 ? displayText.slice(0, 8000) + '\n\nThe complete result is visible in the chat.' : displayText,
                    artifacts: []
                };
            } catch (error) {
                status = action.cancelled || (error && error.name === 'AbortError') ? 'cancelled' : 'error';
                const message = cleanTranscript(error && error.message) || 'AuraGo action failed';
                this.emit('action', { phase: status, requestId, status, error: message });
                return { status, request_id: requestId, error: message, artifacts: [] };
            } finally {
                this.stopActionProgress();
                this.actionActive = false;
                this.currentAction = null;
                if (this.sessionId && this.state !== 'parked') this.setState(this.providerSpeaking ? 'speaking' : 'listening');
                this.touch();
            }
        }

        async cancelCurrentAction() {
            const action = this.currentAction;
            if (!action) return { status: 'cancelled', request_id: '', text: 'There is no active AuraGo task.' };
            action.cancelled = true;
            this.stopActionProgress();
            try {
                const response = await Common.apiFetch('/api/realtime-speech/actions/' + encodeURIComponent(action.requestId) +
                    '?client_id=' + encodeURIComponent(this.clientId), {
                    method: 'DELETE',
                    credentials: 'same-origin',
                    cache: 'no-store',
                    headers: { 'X-Realtime-Speech-Client-ID': this.clientId }
                });
                if (!response.ok) throw await readError(response);
                return { status: 'cancelled', request_id: action.requestId, text: 'The current task was cancelled.' };
            } catch (error) {
                action.cancelled = false;
                return { status: 'error', request_id: action.requestId, error: error.message };
            }
        }

        async syncVisibleMessage(event) {
            const detail = event && event.detail;
            if (!detail || detail.source === 'realtime-speech' || !this.adapter || !this.adapter.connected) return;
            if (detail.surface && detail.surface !== this.surface) return;
            const role = detail.role === 'assistant' || detail.role === 'agent' || detail.role === 'bot' ? 'assistant' : 'user';
            const content = cleanTranscript(detail.content || detail.text);
            if (!content) return;
            try {
                await this.adapter.sendContextMessage({ role, content });
            } catch (error) {
                this.emit('error', { error, message: error.message });
            }
        }

        channelPost(payload) {
            if (!this.channel) return;
            try { this.channel.postMessage(Object.assign({ tabId: this.tabId }, payload || {})); } catch (_) { }
        }

        probeActiveSession(sessionId) {
            const targetSessionId = String(sessionId || '');
            if (!targetSessionId) return Promise.resolve(false);
            if (!this.channel) return Promise.resolve(null);
            return new Promise(resolve => {
                let settled = false;
                let timer = null;
                const finish = active => {
                    if (settled) return;
                    settled = true;
                    window.clearTimeout(timer);
                    this.channel.removeEventListener('message', onMessage);
                    resolve(active);
                };
                const onMessage = event => {
                    const message = event && event.data;
                    if (!message || message.tabId === this.tabId || message.type !== 'active') return;
                    if (String(message.sessionId || '') !== targetSessionId) return;
                    finish(true);
                };
                this.channel.addEventListener('message', onMessage);
                timer = window.setTimeout(() => finish(false), PEER_PROBE_TIMEOUT_MS);
                this.channelPost({ type: 'probe', sessionId: targetSessionId });
            });
        }

        handleChannelMessage(message) {
            if (!message || message.tabId === this.tabId) return;
            if (message.type === 'takeover' && this.sessionId &&
                (!message.sessionId || message.sessionId === this.sessionId)) {
                void this.stop({ notifyServer: false });
                this.emit('takeover', {
                    message: text('chat.realtime_taken_over', 'The microphone session was moved to another tab.')
                });
            }
            if (message.type === 'probe' && this.sessionId) this.channelPost({ type: 'active', sessionId: this.sessionId });
        }

        confirmTakeover() {
            return new Promise(resolve => {
                const overlay = document.createElement('div');
                overlay.className = 'realtime-speech-modal-backdrop';
                overlay.innerHTML = `<div class="realtime-speech-modal" role="dialog" aria-modal="true" aria-labelledby="realtime-speech-takeover-title">
                    <h3 id="realtime-speech-takeover-title">${text('chat.realtime_takeover_title', 'Microphone already in use')}</h3>
                    <p>${text('chat.realtime_takeover_message', 'Realtime Speech is active in another AuraGo tab. Move the microphone session here?')}</p>
                    <div class="realtime-speech-modal-actions">
                        <button type="button" data-cancel>${text('common.btn_cancel', 'Cancel')}</button>
                        <button type="button" class="primary" data-confirm>${text('chat.realtime_takeover', 'Move here')}</button>
                    </div>
                </div>`;
                document.body.appendChild(overlay);
                const finish = value => {
                    overlay.remove();
                    resolve(value);
                };
                overlay.querySelector('[data-cancel]').addEventListener('click', () => finish(false));
                overlay.querySelector('[data-confirm]').addEventListener('click', () => finish(true));
                overlay.addEventListener('click', event => {
                    if (event.target === overlay) finish(false);
                });
                overlay.querySelector('[data-confirm]').focus();
            });
        }

        // Server headset (Bluetooth on the AuraGo host): the bridge streams its
        // microphone into the audio gate and takes the provider output. Without
        // a ready headset everything runs on this browser's devices.
        openHeadsetBridge() {
            const Bridge = window.AuraRealtimeHeadsetBridge && window.AuraRealtimeHeadsetBridge.HeadsetBridge;
            if (!Bridge || !this.audioDevice || !this.sessionId || this.headsetBridge) return;
            const bridge = new Bridge({ sessionId: this.sessionId, clientId: this.clientId, device: this.audioDevice });
            this.headsetBridge = bridge;
            this.headsetPending = true;
            bridge.addEventListener('frame', event => {
                if (this.headsetBridge === bridge && this.headsetActive && this.audioGate) {
                    this.audioGate.pushExternalFrame(event.detail.frame);
                }
            });
            bridge.addEventListener('device', event => {
                if (this.headsetBridge === bridge) void this.applyHeadsetState(event.detail || {});
            });
            bridge.open();
            this.emitHeadset();
        }

        async applyHeadsetState(detail) {
            const gate = this.audioGate;
            const output = window.AuraRealtimeAudioOutput;
            this.headsetPending = false;
            if (detail.ready) {
                this.headsetActive = true;
                this.headsetError = '';
                if (output) output.setBridge(this.headsetBridge);
                if (gate) await gate.useExternalInput();
                this.showHeadsetNotice(text('chat.realtime_audio_headset_connected', 'Headset connected.'));
                return;
            }
            const wasActive = this.headsetActive;
            this.headsetActive = false;
            this.headsetError = String(detail.error || '');
            if (output) output.setBridge(null);
            if (gate) {
                try {
                    await gate.useBrowserInput();
                } catch (error) {
                    this.setState('error', { error, message: safeErrorMessage(error) });
                }
            }
            let message = headsetErrorMessage(this.headsetError);
            if (!message && wasActive) {
                message = detail.reason === 'bridge'
                    ? text('chat.realtime_audio_bridge_lost', 'Connection to the server headset was interrupted – using this device.')
                    : text('chat.realtime_audio_headset_lost', 'Headset disconnected – using this device.');
            }
            this.showHeadsetNotice(message);
        }

        async setAudioDevice(address) {
            const next = String(address || '');
            if (next === this.audioDevice) return;
            this.audioDevice = next;
            if (this.sessionId) {
                await this.closeHeadsetBridge({ restoreInput: true });
                this.openHeadsetBridge();
            }
            this.emitHeadset();
        }

        async closeHeadsetBridge(options) {
            const restoreInput = !options || options.restoreInput !== false;
            const bridge = this.headsetBridge;
            const gate = this.audioGate;
            const needsBrowserInput = this.headsetActive || (gate && gate.inputMode === 'external');
            this.headsetBridge = null;
            this.headsetActive = false;
            this.headsetPending = false;
            this.headsetError = '';
            if (window.AuraRealtimeAudioOutput) window.AuraRealtimeAudioOutput.setBridge(null);
            if (bridge) bridge.close();
            if (restoreInput && gate && needsBrowserInput) {
                try {
                    await gate.useBrowserInput();
                } catch (error) {
                    this.setState('error', { error, message: safeErrorMessage(error) });
                }
            }
        }

        showHeadsetNotice(message) {
            window.clearTimeout(this.headsetNoticeTimer);
            this.headsetNotice = message || '';
            if (this.headsetNotice) {
                this.headsetNoticeTimer = window.setTimeout(() => {
                    this.headsetNotice = '';
                    this.emitHeadset();
                }, 6000);
            }
            this.emitHeadset();
        }

        headsetStatusText() {
            if (this.headsetNotice) return this.headsetNotice;
            if (this.headsetPending && this.headsetBridge) return text('chat.realtime_audio_connecting', 'Connecting headset…');
            return headsetErrorMessage(this.headsetError);
        }

        emitHeadset() {
            this.emit('headset', {
                device: this.audioDevice,
                active: this.headsetActive,
                pending: this.headsetPending,
                error: this.headsetError,
                notice: this.headsetNotice
            });
        }

        async deleteSession(sessionId) {
            try {
                await Common.apiFetch('/api/realtime-speech/sessions/' + encodeURIComponent(sessionId) +
                    '?client_id=' + encodeURIComponent(this.clientId), {
                    method: 'DELETE',
                    credentials: 'same-origin',
                    cache: 'no-store',
                    headers: { 'X-Realtime-Speech-Client-ID': this.clientId },
                    keepalive: true
                });
            } catch (_) { }
        }

        async stop(options) {
            options = Object.assign({ notifyServer: true }, options || {});
            this.stopActionProgress();
            await this.closeHeadsetBridge({ restoreInput: false });
            window.clearTimeout(this.headsetNoticeTimer);
            this.headsetNotice = '';
            const progressContext = this.progressOutputContext;
            this.progressOutputContext = null;
            this.progressOutputAnalyser = null;
            this.progressOutputBuffer = null;
            if (progressContext) {
                if (window.AuraRealtimeAudioOutput) window.AuraRealtimeAudioOutput.release(progressContext);
                try { await progressContext.close(); } catch (_) { }
            }
            window.clearTimeout(this.parkTimer);
            window.clearTimeout(this.wakeDeadline);
            window.clearTimeout(this.directFinalizeTimer);
            const sessionId = this.sessionId;
            const adapter = this.adapter;
            const gate = this.audioGate;
            const audioLease = this.audioLease;
            this.sessionId = '';
            this.adapter = null;
            this.audioGate = null;
            this.audioLease = null;
            this.actionActive = false;
            this.currentAction = null;
            this.userSpeaking = false;
            this.providerSpeaking = false;
            this.resumePromise = null;
            this.wakeFrames = [];
            this.wakeSamples = 0;
            if (adapter) {
                try { await adapter.close(); } catch (_) { }
            }
            if (gate) {
                try { await gate.stop(); } catch (_) { }
            }
            if (audioLease && window.AuraBrowserAudioLease) {
                window.AuraBrowserAudioLease.release(audioLease.token);
            }
            if (options.notifyServer && sessionId) await this.deleteSession(sessionId);
            this.profile = null;
            this.setState('idle');
            this.channelPost({ type: 'stopped', sessionId });
        }
    }

    const runtime = new RealtimeSpeechRuntime();
    window.AuraRealtimeSpeech = runtime;
    window.AuraRealtimeSpeechRuntime = RealtimeSpeechRuntime;
})();
