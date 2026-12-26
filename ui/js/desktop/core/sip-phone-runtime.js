    const sipPhoneShellState = {
        initialized: false,
        appState: null,
        phase: 'loading',
        error: '',
        eventSource: null,
        /* the server has a switched-on phone account; only then this tab holds the event stream */
        accountEnabled: false,
        peerConnection: null,
        localStream: null,
        localSender: null,
        remoteAudio: null,
        remoteAudioBlocked: false,
        browserSessionID: '',
        callID: '',
        muted: false,
        devices: { inputs: [], outputs: [] },
        lease: null,
        /* bumped by every teardown: a preparation that is still waiting then knows it was overtaken */
        mediaGeneration: 0,
        /* state requests are numbered so that a late answer never overwrites a newer one */
        refreshSeq: 0,
        appliedSeq: 0,
        /* the call this tab has seen and not yet written into lastCall */
        trackedCall: null,
        userEndedCallID: '',
        lastCall: null,
        dialing: null,
        dialPromise: null,
        answeringCallID: '',
        pending: new Map(),
        incomingNoticeCallID: '',
        informationalNoticeCallID: '',
        reconnectTimer: null,
        reconnectTries: 0,
        refreshTimer: null,
        refreshTries: 0,
        durationTimer: null,
        ringTimer: null,
        ringMode: '',
        ringStartedAt: 0,
        ringContext: null,
        ringOscillator: null,
        silencedCallID: '',
        levelContext: null,
        levelMic: null,
        levelSpeaker: null,
        levelTheirs: 0,
        levelMine: 0,
        levelAt: 0,
        trace: { step: 0.1, samples: [] },
        traceBucket: [],
        traceTimer: null,
        traceAt: 0,
        micTest: null,
        micTestLease: null,
        toneContext: null,
        toneTimer: null,
        /* what the media preparation is waiting for; a teardown ends every wait at once */
        mediaWaits: new Set(),
        listeners: new Set()
    };

    const sipPhonePreferenceKey = 'aurago.sip-phone.preferences.v1';
    const sipPhoneClientKey = 'aurago.sip-phone.client-id.v1';

    function sipPhoneText(key, fallback, params) {
        const translationKey = 'desktop.sip_phone_' + key;
        const value = t(translationKey, params || {});
        if (value !== translationKey) return value;
        return String(fallback).replace(/\{(\w+)\}/g, (all, name) => (params && name in params ? params[name] : all));
    }

    /* what the other side and this side are doing right now, in a few words */
    function sipPhoneCallStateLabel(call) {
        if (!call) return '';
        if (call.direction === 'outbound' && call.state === 'ringing') return sipPhoneText('outgoing_ringing', 'The other phone is ringing');
        if (call.direction === 'outbound' && call.state === 'connecting') return sipPhoneText('calling', 'Calling…');
        if (call.state === 'ringing') return sipPhoneText('ringing', 'Ringing');
        return sipPhoneText('call_active', 'Call active');
    }

    function sipPhoneEndReasonMessage(reason) {
        const messages = {
            authentication_failed: ['call_end_authentication_failed', 'The PBX rejected the call credentials. Check the SIP login.'],
            destination_not_found: ['call_end_destination_not_found', 'The destination was not found. Check the number.'],
            temporarily_unavailable: ['call_end_temporarily_unavailable', 'The destination is temporarily unavailable.'],
            busy: ['call_end_busy', 'The destination is busy.'],
            dial_timeout: ['call_end_dial_timeout', 'The PBX did not answer the call request in time.'],
            provider_unavailable: ['call_end_provider_unavailable', 'The PBX or telephone provider is currently unavailable.'],
            rejected: ['call_end_rejected', 'The PBX rejected the call.'],
            unreachable: ['call_end_unreachable', 'The PBX could not be reached.'],
            dial_failed: ['call_end_dial_failed', 'The call could not be established.'],
            ack_failed: ['call_end_dial_failed', 'The call could not be established.'],
            media_error: ['call_end_media_error', 'Telephone audio could not be established.'],
            browser_media_error: ['call_end_media_error', 'Telephone audio could not be established.']
        };
        const entry = messages[String(reason || '')];
        return entry ? sipPhoneText(entry[0], entry[1]) : '';
    }

    function sipPhoneTerminalEventMessage(rawEvent, expectedCallID) {
        if (!rawEvent || !expectedCallID) return '';
        try {
            const payload = JSON.parse(rawEvent);
            const call = payload && payload.call;
            if (!call || call.id !== expectedCallID || call.state !== 'ended') return '';
            return sipPhoneEndReasonMessage(call.end_reason);
        } catch (_) {
            return '';
        }
    }

    function sipPhonePreferences() {
        const defaults = { input_device: '', output_device: '', volume: 0.82, ringtone_enabled: true, favorites: [] };
        try {
            const stored = JSON.parse(localStorage.getItem(sipPhonePreferenceKey) || '{}');
            const result = Object.assign({}, defaults, stored || {});
            result.volume = Math.max(0, Math.min(1, Number(result.volume)));
            result.favorites = Array.isArray(result.favorites) ? result.favorites.slice(0, 24) : [];
            return result;
        } catch (_) {
            return defaults;
        }
    }

    function saveSIPPhonePreferences(patch) {
        const next = Object.assign({}, sipPhonePreferences(), patch || {});
        next.favorites = Array.isArray(next.favorites) ? next.favorites.slice(0, 24) : [];
        localStorage.setItem(sipPhonePreferenceKey, JSON.stringify(next));
        if (patch && 'ringtone_enabled' in patch) {
            if (next.ringtone_enabled) soundSIPPhoneCallTone();
            else hushSIPPhoneCallTone();
        }
        sipPhoneEmit();
        return next;
    }

    function sipPhoneClientID() {
        let value = '';
        try { value = sessionStorage.getItem(sipPhoneClientKey) || ''; } catch (_) {}
        if (!value) {
            if (window.crypto && typeof window.crypto.randomUUID === 'function') value = window.crypto.randomUUID();
            else {
                const bytes = new Uint8Array(16);
                window.crypto.getRandomValues(bytes);
                value = Array.from(bytes, item => item.toString(16).padStart(2, '0')).join('');
            }
            try { sessionStorage.setItem(sipPhoneClientKey, value); } catch (_) {}
        }
        return value;
    }

    function sipPhoneSnapshot() {
        const appState = sipPhoneShellState.appState || {};
        const dialing = sipPhoneShellState.dialing;
        return {
            appState,
            phase: sipPhoneShellState.phase,
            error: sipPhoneShellState.error,
            call: appState.active_call || null,
            dialing: dialing ? { target: dialing.target, at: dialing.at } : null,
            lastCall: sipPhoneShellState.lastCall ? Object.assign({}, sipPhoneShellState.lastCall) : null,
            silenced: sipPhoneSilenced(),
            ringStartedAt: sipPhoneShellState.ringStartedAt,
            muted: sipPhoneShellState.muted,
            audioPlaybackBlocked: sipPhoneShellState.remoteAudioBlocked,
            mediaOwned: !!sipPhoneShellState.peerConnection,
            observer: !!(appState.active_call && !sipPhoneShellState.peerConnection),
            devices: {
                inputs: sipPhoneShellState.devices.inputs.slice(),
                outputs: sipPhoneShellState.devices.outputs.slice()
            },
            preferences: sipPhonePreferences(),
            secureContext: secureSIPPhoneContext(),
            sinkSelectionSupported: !!(HTMLMediaElement.prototype && HTMLMediaElement.prototype.setSinkId)
        };
    }

    function sipPhoneEmit() {
        const snapshot = sipPhoneSnapshot();
        sipPhoneShellState.listeners.forEach(listener => {
            try { listener(snapshot); } catch (_) {}
        });
        window.dispatchEvent(new CustomEvent('aurago:sip-phone-state', { detail: snapshot }));
        renderSIPPhoneShellChrome(snapshot);
    }

    async function sipPhoneRequest(path, options) {
        const response = await fetch(path, Object.assign({
            credentials: 'same-origin',
            cache: 'no-store'
        }, options || {}));
        const body = await response.json().catch(() => ({}));
        if (!response.ok) {
            const error = new Error(body.message || body.error || ('HTTP ' + response.status));
            error.status = response.status;
            throw error;
        }
        return body;
    }

    /* The result of a call that is over, kept until it is dismissed or the next call starts. */
    function finishSIPPhoneCall(previous, recentCalls) {
        const record = (Array.isArray(recentCalls) ? recentCalls : []).find(item => item && item.id === previous.id) || previous;
        const direction = record.direction || previous.direction || '';
        const startedAt = record.started_at || previous.started_at || '';
        const answeredAt = record.answered_at || previous.answered_at || null;
        const endedAt = record.ended_at || new Date().toISOString();
        const reason = record.end_reason || '';
        const endedHere = sipPhoneShellState.userEndedCallID === previous.id;
        let outcome = 'ended';
        if (!answeredAt && direction === 'inbound') outcome = window.SipPhonePeople.refusedHere(reason) || endedHere ? 'declined' : 'missed';
        else if (!answeredAt) outcome = endedHere || reason === 'local_hangup' ? 'cancelled' : 'failed';
        const seconds = answeredAt ? Math.max(0, Math.round((Date.parse(endedAt) - Date.parse(answeredAt)) / 1000) || 0) : 0;
        sipPhoneShellState.lastCall = {
            id: previous.id,
            remote_party: record.remote_party || previous.remote_party || '',
            direction,
            started_at: startedAt,
            answered_at: answeredAt,
            ended_at: endedAt,
            end_reason: reason,
            seconds,
            outcome,
            message: outcome === 'failed' || outcome === 'ended' ? sipPhoneEndReasonMessage(reason) : ''
        };
    }

    /* the result of a dial attempt that never became a call */
    function unplacedSIPPhoneCall(attempt, outcome, message) {
        return {
            id: '',
            remote_party: attempt.target,
            direction: 'outbound',
            started_at: new Date(attempt.at).toISOString(),
            answered_at: null,
            ended_at: new Date().toISOString(),
            end_reason: outcome === 'failed' ? 'dial_failed' : 'local_hangup',
            seconds: 0,
            outcome,
            message
        };
    }

    function forgetSIPPhoneLastCall() {
        sipPhoneShellState.lastCall = null;
        sipPhoneShellState.trace = { step: 0.1, samples: [] };
        sipPhoneShellState.traceBucket = [];
    }

    function dismissSIPPhoneLastCall() {
        if (!sipPhoneShellState.lastCall) return;
        forgetSIPPhoneLastCall();
        sipPhoneEmit();
    }

    function applySIPPhoneAppState(appState) {
        const previousCall = sipPhoneShellState.appState && sipPhoneShellState.appState.active_call;
        const tracked = sipPhoneShellState.trackedCall;
        sipPhoneShellState.appState = appState;
        const call = appState.active_call;
        if (!call) {
            sipPhoneShellState.phase = sipPhoneShellState.dialing && !tracked ? 'preparing' : 'idle';
            sipPhoneShellState.callID = '';
            sipPhoneShellState.silencedCallID = '';
            stopSIPPhoneRinging();
            removeSIPPhoneIncomingNotice();
            if (tracked) {
                finishSIPPhoneCall(tracked, appState.recent_calls);
                sipPhoneShellState.trackedCall = null;
                sipPhoneShellState.dialing = null;
            }
            if ((previousCall || tracked) && sipPhoneShellState.peerConnection) teardownSIPPhoneMedia(false);
            return;
        }
        if ((!tracked || tracked.id !== call.id) && sipPhoneShellState.userEndedCallID !== call.id) forgetSIPPhoneLastCall();
        stopSIPPhoneMicTest();
        sipPhoneShellState.trackedCall = call;
        sipPhoneShellState.dialing = null;
        sipPhoneShellState.callID = call.id;
        sipPhoneShellState.phase = call.state || 'connecting';
        if (call.direction === 'inbound' && call.state === 'ringing') {
            handleSIPPhoneIncomingCall(call, appState.inbound_route);
        } else if (call.direction === 'outbound' && call.state === 'ringing') {
            removeSIPPhoneIncomingNotice();
            startSIPPhoneOutgoingRingback();
        } else {
            stopSIPPhoneRinging();
            removeSIPPhoneIncomingNotice();
        }
    }

    /* 2, 4, 8, 16 and then every 30 seconds */
    function sipPhoneBackoff(tries) {
        return Math.min(30000, 2000 * 2 ** Math.min(tries, 4));
    }

    async function refreshSIPPhoneState() {
        const sequence = ++sipPhoneShellState.refreshSeq;
        try {
            const appState = await sipPhoneRequest('/api/desktop/integrations/sip/app/state');
            if (sequence <= sipPhoneShellState.appliedSeq) return sipPhoneSnapshot();
            sipPhoneShellState.appliedSeq = sequence;
            clearTimeout(sipPhoneShellState.refreshTimer);
            sipPhoneShellState.refreshTries = 0;
            applySIPPhoneAppState(appState);
            syncSIPPhoneMicrophoneTrack();
            syncSIPPhoneTrace();
            sipPhoneShellState.error = '';
        } catch (error) {
            if (sequence <= sipPhoneShellState.appliedSeq) return sipPhoneSnapshot();
            sipPhoneShellState.appliedSeq = sequence;
            sipPhoneShellState.error = error.message || String(error);
            sipPhoneShellState.phase = 'unavailable';
            /* a quiet line sends no event that would ask again */
            clearTimeout(sipPhoneShellState.refreshTimer);
            sipPhoneShellState.refreshTimer = setTimeout(refreshSIPPhoneState, sipPhoneBackoff(sipPhoneShellState.refreshTries++));
        }
        sipPhoneEmit();
        return sipPhoneSnapshot();
    }

    /* requests still under way describe the time before the last action */
    function outdateSIPPhoneRefreshes() {
        sipPhoneShellState.appliedSeq = sipPhoneShellState.refreshSeq;
    }

    // These event types fire many times per second during an active call
    // (bridge queue diagnostics, agent voice turns, DTMF tones) and never
    // change the rendered call/registration state. Refreshing on them just
    // forces a full app re-render per event, which flickers the phone UI.
    const sipPhoneEventTypesWithoutUIImpact = new Set(['media_queue', 'voice', 'dtmf']);

    function sipPhoneEventNeedsRefresh(rawEvent) {
        try {
            return !sipPhoneEventTypesWithoutUIImpact.has(JSON.parse(rawEvent).type);
        } catch (_) {
            return true;
        }
    }

    function connectSIPPhoneEvents() {
        clearTimeout(sipPhoneShellState.reconnectTimer);
        if (sipPhoneShellState.eventSource) sipPhoneShellState.eventSource.close();
        const source = new EventSource('/api/desktop/integrations/sip/events', { withCredentials: true });
        sipPhoneShellState.eventSource = source;
        source.addEventListener('open', () => {
            sipPhoneShellState.reconnectTries = 0;
            refreshSIPPhoneState();
        });
        source.addEventListener('sip', event => {
            if (!sipPhoneEventNeedsRefresh(event.data)) return;
            const terminalMessage = sipPhoneTerminalEventMessage(event.data, sipPhoneShellState.callID);
            refreshSIPPhoneState().then(() => {
                if (!terminalMessage) return;
                sipPhoneShellState.error = terminalMessage;
                sipPhoneEmit();
            });
        });
        source.addEventListener('error', () => {
            if (sipPhoneShellState.eventSource !== source) return;
            sipPhoneShellState.phase = sipPhoneShellState.appState ? sipPhoneShellState.phase : 'reconnecting';
            sipPhoneEmit();
            /* a broken connection the browser repairs itself, a refused one (2 = closed) it does not */
            if (source.readyState !== 2) return;
            clearTimeout(sipPhoneShellState.reconnectTimer);
            sipPhoneShellState.reconnectTimer = setTimeout(connectSIPPhoneEvents, sipPhoneBackoff(sipPhoneShellState.reconnectTries++));
        });
    }

    function closeSIPPhoneEvents() {
        clearTimeout(sipPhoneShellState.reconnectTimer);
        sipPhoneShellState.reconnectTries = 0;
        if (sipPhoneShellState.eventSource) sipPhoneShellState.eventSource.close();
        sipPhoneShellState.eventSource = null;
    }

    /* Over plain http all tabs share six connections per host, so a desktop without a switched-on account holds none.
       A policy without the field (the desktop socket closed) says nothing about the phone. */
    function followSIPPhoneAccount(policy) {
        const enabled = policy && policy.sip_phone_enabled;
        if (typeof enabled !== 'boolean' || enabled === sipPhoneShellState.accountEnabled) return;
        sipPhoneShellState.accountEnabled = enabled;
        if (enabled) connectSIPPhoneEvents();
        else closeSIPPhoneEvents();
        refreshSIPPhoneState();
    }

    function canonicalSIPPhoneTarget(rawTarget, domain) {
        let target = String(rawTarget || '').trim();
        const dialDomain = String(domain || '').trim().toLowerCase();
        if (!target) throw new Error(sipPhoneText('error_target_required', 'Enter a SIP number or name.'));
        if (/[\r\n\x00]/.test(target)) throw new Error(sipPhoneText('error_target_invalid', 'This destination is not valid.'));
        if (/^sips:/i.test(target) || /[;?]/.test(target)) throw new Error(sipPhoneText('error_target_invalid', 'This destination is not valid.'));
        if (/^sip:/i.test(target)) target = target.slice(4);
        if (target.includes('@')) {
            const match = target.match(/^([A-Za-z0-9_.!~*'()%+\-]+)@([A-Za-z0-9.\-\[\]:]+)$/);
            if (!match) throw new Error(sipPhoneText('error_target_invalid', 'This destination is not valid.'));
            return 'sip:' + match[1] + '@' + match[2].toLowerCase();
        }
        if (!dialDomain) throw new Error(sipPhoneText('error_domain_missing', 'No SIP dial domain is configured.'));
        if (/^[+\d\s().-]+$/.test(target)) target = target.replace(/[\s().-]/g, '');
        if (!/^[A-Za-z0-9_.!~*'()%+\-]+$/.test(target)) {
            throw new Error(sipPhoneText('error_target_invalid', 'This destination is not valid.'));
        }
        return 'sip:' + target + '@' + dialDomain;
    }

    function secureSIPPhoneContext() {
        return !!(window.isSecureContext || ['localhost', '127.0.0.1', '::1'].includes(location.hostname));
    }

    async function waitForSIPPhoneICE(peerConnection) {
        if (peerConnection.iceGatheringState === 'complete') return;
        await new Promise((resolve, reject) => {
            const timeout = setTimeout(() => {
                peerConnection.removeEventListener('icegatheringstatechange', changed);
                reject(new Error(sipPhoneText('error_ice_timeout', 'Browser media negotiation timed out.')));
            }, 8000);
            function changed() {
                if (peerConnection.iceGatheringState !== 'complete') return;
                clearTimeout(timeout);
                peerConnection.removeEventListener('icegatheringstatechange', changed);
                resolve();
            }
            peerConnection.addEventListener('icegatheringstatechange', changed);
        });
    }

    async function refreshSIPPhoneDevices() {
        if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return;
        const devices = await navigator.mediaDevices.enumerateDevices();
        sipPhoneShellState.devices.inputs = devices.filter(device => device.kind === 'audioinput');
        sipPhoneShellState.devices.outputs = devices.filter(device => device.kind === 'audiooutput');
        sipPhoneEmit();
    }

    function sipPhoneSupersededError() {
        const error = new Error(sipPhoneText('error_call_missing', 'The incoming call is no longer available.'));
        error.superseded = true;
        return error;
    }

    function deleteSIPPhoneMediaSession(sessionID) {
        if (!sessionID) return;
        fetch('/api/desktop/integrations/sip/browser-media/sessions/' + encodeURIComponent(sessionID), {
            method: 'DELETE',
            credentials: 'same-origin',
            cache: 'no-store',
            keepalive: true,
            headers: { 'X-SIP-Client-ID': sipPhoneClientID() }
        }).catch(() => {});
    }

    function sipPhoneMicrophoneError(error) {
        if (error && ['NotAllowedError', 'NotFoundError', 'OverconstrainedError', 'SecurityError'].includes(error.name)) {
            return new Error(sipPhoneText('error_microphone', 'Microphone access was denied or no input device is available.'));
        }
        return error;
    }

    function sipPhoneLeaseError(error) {
        if (error && error.code === 'audio_session_busy') {
            return new Error(sipPhoneText('error_audio_busy', 'Live Speech or another telephone tab is using the microphone.'));
        }
        return error;
    }

    function sipPhoneMicrophoneConstraints(deviceID) {
        const audio = { channelCount: 1, echoCancellation: true, noiseSuppression: true };
        if (deviceID) audio.deviceId = { exact: deviceID };
        return { audio, video: false };
    }

    /* a remembered microphone may be unplugged: then the default one takes over */
    async function openSIPPhoneMicrophone(deviceID) {
        try {
            return await navigator.mediaDevices.getUserMedia(sipPhoneMicrophoneConstraints(deviceID));
        } catch (error) {
            if (!deviceID || !error || !['NotFoundError', 'OverconstrainedError'].includes(error.name)) throw error;
            return navigator.mediaDevices.getUserMedia(sipPhoneMicrophoneConstraints(''));
        }
    }

    /* Waits for something the user, the browser or the server takes time for. A teardown ends the wait at once, so an
       open microphone question never holds the phone; whatever still arrives later goes to `late`. */
    function sipPhoneWhileCurrent(promise, late) {
        const waits = sipPhoneShellState.mediaWaits;
        return new Promise((resolve, reject) => {
            const give = () => reject(sipPhoneSupersededError());
            waits.add(give);
            promise.then(value => {
                if (waits.delete(give)) resolve(value);
                else if (late) late(value);
            }, error => {
                if (waits.delete(give)) reject(error);
            });
        });
    }

    /* the media preconditions; returns the shared audio lease */
    function requireSIPPhoneMediaSupport(needsPeer) {
        if (!secureSIPPhoneContext()) throw new Error(sipPhoneText('error_insecure_context', 'Microphone access requires HTTPS or localhost.'));
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || (needsPeer && !window.RTCPeerConnection)) {
            throw new Error(sipPhoneText('error_media_unsupported', 'This browser cannot provide telephone audio.'));
        }
        const audioLease = window.AuraBrowserAudioLease;
        if (!audioLease) throw new Error(sipPhoneText('error_audio_lease', 'The shared audio session is unavailable.'));
        return audioLease;
    }

    async function prepareSIPPhoneMedia() {
        const audioLease = requireSIPPhoneMediaSupport(true);
        if (sipPhoneShellState.peerConnection) return;
        stopSIPPhoneMicTest();
        const generation = sipPhoneShellState.mediaGeneration;
        const ensureCurrent = () => {
            if (sipPhoneShellState.mediaGeneration !== generation) throw sipPhoneSupersededError();
        };
        await sipPhoneShellState.micTestLease;
        ensureCurrent();
        let lease;
        try {
            lease = await audioLease.acquire('sip-phone', 'sip-phone:' + sipPhoneClientID());
        } catch (error) {
            throw sipPhoneLeaseError(error);
        }
        if (sipPhoneShellState.mediaGeneration !== generation) {
            if (!sipPhoneShellState.lease || sipPhoneShellState.lease.token !== lease.token) audioLease.release(lease.token);
            throw sipPhoneSupersededError();
        }
        sipPhoneShellState.lease = lease;

        const preferences = sipPhonePreferences();
        let pendingLocalStream = null;
        let pendingPeerConnection = null;
        let pendingRemoteAudio = null;
        try {
            try {
                pendingLocalStream = await sipPhoneWhileCurrent(openSIPPhoneMicrophone(preferences.input_device),
                    stream => stream.getTracks().forEach(track => track.stop()));
            } catch (error) {
                throw sipPhoneMicrophoneError(error);
            }
            ensureCurrent();
            pendingPeerConnection = new RTCPeerConnection({ iceServers: [] });
            const track = pendingLocalStream.getAudioTracks()[0];
            if (!track) throw new Error(sipPhoneText('error_microphone', 'Microphone access was denied or no input device is available.'));
            // The SDP offer needs a microphone track, but no microphone audio
            // may leave the browser before the SIP dialog is active.
            track.enabled = false;
            const sender = pendingPeerConnection.addTrack(track, pendingLocalStream);
            const transceiver = pendingPeerConnection.getTransceivers().find(item => item.sender === sender);
            if (transceiver && typeof transceiver.setCodecPreferences === 'function' && window.RTCRtpReceiver) {
                const capabilities = RTCRtpReceiver.getCapabilities('audio');
                const pcmu = capabilities && capabilities.codecs
                    ? capabilities.codecs.filter(codec => String(codec.mimeType || '').toLowerCase() === 'audio/pcmu' && Number(codec.clockRate) === 8000)
                    : [];
                if (pcmu.length) transceiver.setCodecPreferences(pcmu);
            }
            pendingRemoteAudio = document.createElement('audio');
            pendingRemoteAudio.autoplay = true;
            pendingRemoteAudio.playsInline = true;
            pendingRemoteAudio.volume = preferences.volume;
            pendingRemoteAudio.hidden = true;
            pendingRemoteAudio.setAttribute('aria-hidden', 'true');
            pendingRemoteAudio.setAttribute('data-aurago-sip-audio', '');
            document.body.appendChild(pendingRemoteAudio);
            pendingPeerConnection.addEventListener('track', event => {
                pendingRemoteAudio.srcObject = event.streams && event.streams[0]
                    ? event.streams[0]
                    : new MediaStream([event.track]);
                startSIPPhoneRemoteAudio(pendingRemoteAudio);
                if (sipPhoneShellState.peerConnection === pendingPeerConnection) ensureSIPPhoneAnalysers();
            });
            pendingPeerConnection.addEventListener('connectionstatechange', () => {
                if (['failed', 'closed'].includes(pendingPeerConnection.connectionState) && sipPhoneShellState.peerConnection === pendingPeerConnection) {
                    sipPhoneShellState.error = sipPhoneText('error_media_disconnected', 'The browser audio connection ended.');
                    sipPhoneEmit();
                }
            });
            if (preferences.output_device && typeof pendingRemoteAudio.setSinkId === 'function') {
                await pendingRemoteAudio.setSinkId(preferences.output_device).catch(() => {});
            }
            await refreshSIPPhoneDevices();

            const offer = await pendingPeerConnection.createOffer();
            await pendingPeerConnection.setLocalDescription(offer);
            await sipPhoneWhileCurrent(waitForSIPPhoneICE(pendingPeerConnection));
            ensureCurrent();
            const session = await sipPhoneRequest('/api/desktop/integrations/sip/browser-media/sessions', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    client_id: sipPhoneClientID(),
                    offer_sdp: pendingPeerConnection.localDescription.sdp
                })
            });
            if (sipPhoneShellState.mediaGeneration !== generation) {
                deleteSIPPhoneMediaSession(session.session_id);
                throw sipPhoneSupersededError();
            }
            sipPhoneShellState.browserSessionID = session.session_id;
            await pendingPeerConnection.setRemoteDescription({ type: 'answer', sdp: session.answer_sdp });
            ensureCurrent();
            sipPhoneShellState.peerConnection = pendingPeerConnection;
            sipPhoneShellState.localStream = pendingLocalStream;
            sipPhoneShellState.localSender = sender;
            sipPhoneShellState.remoteAudio = pendingRemoteAudio;
            syncSIPPhoneMicrophoneTrack();
            ensureSIPPhoneAnalysers();
        } catch (error) {
            disposeSIPPhoneMediaResources(pendingPeerConnection, pendingLocalStream, pendingRemoteAudio);
            /* overtaken: whoever tore the media down has released everything, and a newer attempt may own the state */
            if (sipPhoneShellState.mediaGeneration !== generation) throw sipPhoneSupersededError();
            teardownSIPPhoneMedia(true);
            throw error;
        }
    }

    /* one running action per key: a second click gets the first one's result */
    function sipPhoneOnce(key, run) {
        const running = sipPhoneShellState.pending.get(key);
        if (running) return running;
        const promise = run().finally(() => sipPhoneShellState.pending.delete(key));
        sipPhoneShellState.pending.set(key, promise);
        return promise;
    }

    function sipPhoneBusyError() {
        return new Error(sipPhoneText('error_call_active', 'A call is already in progress.'));
    }

    function postSIPPhoneHangup(callID) {
        return sipPhoneRequest('/api/desktop/integrations/sip/calls/' + encodeURIComponent(callID) + '/hangup', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: '{}'
        }).catch(error => {
            if (error.status !== 404) throw error;
        });
    }

    async function dialSIPPhone(target) {
        const appState = sipPhoneShellState.appState || await refreshSIPPhoneState().then(value => value.appState);
        const canonicalTarget = canonicalSIPPhoneTarget(target, appState.dial_domain);
        const pending = sipPhoneShellState.dialing;
        if (pending) {
            if (pending.target === canonicalTarget) return sipPhoneShellState.dialPromise;
            throw sipPhoneBusyError();
        }
        if (sipPhoneShellState.answeringCallID || (sipPhoneShellState.appState && sipPhoneShellState.appState.active_call)) throw sipPhoneBusyError();
        const attempt = { target: canonicalTarget, at: Date.now(), cancelled: false };
        sipPhoneShellState.dialing = attempt;
        sipPhoneShellState.dialPromise = placeSIPPhoneCall(attempt);
        return sipPhoneShellState.dialPromise;
    }

    async function placeSIPPhoneCall(attempt) {
        forgetSIPPhoneLastCall();
        sipPhoneShellState.userEndedCallID = '';
        sipPhoneShellState.phase = 'preparing';
        sipPhoneShellState.error = '';
        sipPhoneEmit();
        try {
            await prepareSIPPhoneMedia();
            if (attempt.cancelled) return null;
            const call = await sipPhoneRequest('/api/desktop/integrations/sip/calls', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'X-SIP-Client-ID': sipPhoneClientID()
                },
                body: JSON.stringify({
                    target: attempt.target,
                    media_mode: 'browser',
                    browser_session_id: sipPhoneShellState.browserSessionID
                })
            });
            outdateSIPPhoneRefreshes();
            if (attempt.cancelled) {
                sipPhoneShellState.userEndedCallID = call.id;
                try {
                    await postSIPPhoneHangup(call.id);
                } catch (error) {
                    /* the call lives on: show it, so that it can be hung up again */
                    sipPhoneShellState.userEndedCallID = '';
                    forgetSIPPhoneLastCall();
                    await refreshSIPPhoneState();
                    sipPhoneShellState.error = error.message || String(error);
                    sipPhoneEmit();
                    return null;
                }
                await refreshSIPPhoneState();
                return null;
            }
            /* the events may have reported this call, or even its end, before the response arrived */
            const over = sipPhoneShellState.lastCall && sipPhoneShellState.lastCall.id === call.id;
            if (!over) {
                sipPhoneShellState.trackedCall = sipPhoneShellState.trackedCall || call;
                sipPhoneShellState.callID = call.id;
                sipPhoneShellState.phase = call.state || 'connecting';
            }
            await refreshSIPPhoneState();
            return call;
        } catch (error) {
            if (attempt.cancelled) return null;
            const message = error.message || String(error);
            if (sipPhoneShellState.dialing === attempt) {
                sipPhoneShellState.dialing = null;
                if (!error.superseded) sipPhoneShellState.lastCall = unplacedSIPPhoneCall(attempt, 'failed', message);
            }
            sipPhoneShellState.phase = 'idle';
            if (error.superseded) {
                sipPhoneEmit();
                return null;
            }
            sipPhoneShellState.error = message;
            teardownSIPPhoneMedia(true);
            sipPhoneEmit();
            throw error;
        }
    }

    /* hanging up before the PBX knows about the call */
    function cancelSIPPhoneDial() {
        const attempt = sipPhoneShellState.dialing;
        attempt.cancelled = true;
        sipPhoneShellState.dialing = null;
        sipPhoneShellState.lastCall = unplacedSIPPhoneCall(attempt, 'cancelled', '');
        sipPhoneShellState.phase = 'idle';
        sipPhoneShellState.error = '';
        teardownSIPPhoneMedia(true);
    }

    async function answerSIPPhone(callID) {
        const id = String(callID || (sipPhoneShellState.appState && sipPhoneShellState.appState.active_call && sipPhoneShellState.appState.active_call.id) || '');
        if (!id) throw new Error(sipPhoneText('error_call_missing', 'The incoming call is no longer available.'));
        return sipPhoneOnce('answer:' + id, () => takeSIPPhoneCall(id));
    }

    async function takeSIPPhoneCall(id) {
        sipPhoneShellState.answeringCallID = id;
        if (sipPhoneShellState.lastCall) forgetSIPPhoneLastCall();
        sipPhoneShellState.phase = 'preparing';
        sipPhoneShellState.error = '';
        stopSIPPhoneRinging();
        sipPhoneEmit();
        try {
            await prepareSIPPhoneMedia();
            await sipPhoneRequest('/api/desktop/integrations/sip/calls/' + encodeURIComponent(id) + '/answer', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'X-SIP-Client-ID': sipPhoneClientID()
                },
                body: JSON.stringify({ browser_session_id: sipPhoneShellState.browserSessionID })
            });
            outdateSIPPhoneRefreshes();
            sipPhoneShellState.callID = id;
            removeSIPPhoneIncomingNotice();
            openApp('sip-phone');
            await refreshSIPPhoneState();
        } catch (error) {
            /* overtaken by a hang-up, a rejection or the end of the call: there is nothing left to report */
            if (error.superseded || sipPhoneShellState.userEndedCallID === id) {
                await refreshSIPPhoneState();
                return;
            }
            const message = error.message || String(error);
            teardownSIPPhoneMedia(true);
            await refreshSIPPhoneState();
            const currentCall = sipPhoneShellState.appState && sipPhoneShellState.appState.active_call;
            if (currentCall && currentCall.id === id && currentCall.state === 'ringing') startSIPPhoneRinging();
            sipPhoneShellState.error = message;
            sipPhoneEmit();
            throw error;
        } finally {
            sipPhoneShellState.answeringCallID = '';
        }
    }

    async function rejectSIPPhone(callID) {
        const id = String(callID || (sipPhoneShellState.appState && sipPhoneShellState.appState.active_call && sipPhoneShellState.appState.active_call.id) || '');
        if (!id) return;
        return sipPhoneOnce('reject:' + id, async () => {
            const previous = sipPhoneShellState.userEndedCallID;
            const answering = sipPhoneShellState.answeringCallID === id;
            sipPhoneShellState.userEndedCallID = id;
            /* no microphone for a call that is not wanted any more */
            if (answering) teardownSIPPhoneMedia(true);
            try {
                await sipPhoneRequest('/api/desktop/integrations/sip/calls/' + encodeURIComponent(id) + '/reject', { method: 'POST' })
                    /* the answer was faster: the call that is up now is hung up */
                    .catch(error => {
                        if (!answering) throw error;
                        return postSIPPhoneHangup(id);
                    });
            } catch (error) {
                sipPhoneShellState.userEndedCallID = previous;
                throw error;
            }
            outdateSIPPhoneRefreshes();
            stopSIPPhoneRinging();
            removeSIPPhoneIncomingNotice();
            await refreshSIPPhoneState();
        });
    }

    function hangupSIPPhone() {
        return sipPhoneOnce('hangup', async () => {
            const id = sipPhoneShellState.callID || (sipPhoneShellState.appState && sipPhoneShellState.appState.active_call && sipPhoneShellState.appState.active_call.id);
            if (!id && sipPhoneShellState.dialing) {
                cancelSIPPhoneDial();
                return;
            }
            if (id) {
                const previous = sipPhoneShellState.userEndedCallID;
                sipPhoneShellState.userEndedCallID = id;
                try {
                    await postSIPPhoneHangup(id);
                } catch (error) {
                    sipPhoneShellState.userEndedCallID = previous;
                    throw error;
                }
                outdateSIPPhoneRefreshes();
            }
            teardownSIPPhoneMedia(true);
            await refreshSIPPhoneState();
        });
    }

    async function sendSIPPhoneDTMF(digit) {
        const id = sipPhoneShellState.callID || (sipPhoneShellState.appState && sipPhoneShellState.appState.active_call && sipPhoneShellState.appState.active_call.id);
        if (!id || !/^[0-9*#ABCD]$/.test(String(digit || ''))) return;
        await sipPhoneRequest('/api/desktop/integrations/sip/calls/' + encodeURIComponent(id) + '/dtmf', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ digit: String(digit) })
        });
    }

    function setSIPPhoneMuted(muted) {
        sipPhoneShellState.muted = !!muted;
        syncSIPPhoneMicrophoneTrack();
        sipPhoneEmit();
    }

    function syncSIPPhoneMicrophoneTrack() {
        const call = sipPhoneShellState.appState && sipPhoneShellState.appState.active_call;
        const microphoneEnabled = !!(
            sipPhoneShellState.peerConnection &&
            call &&
            call.id === sipPhoneShellState.callID &&
            call.state === 'active' &&
            !sipPhoneShellState.muted
        );
        if (sipPhoneShellState.localStream) {
            sipPhoneShellState.localStream.getAudioTracks().forEach(track => { track.enabled = microphoneEnabled; });
        }
    }

    async function setSIPPhoneInputDevice(deviceID) {
        const id = String(deviceID || '');
        if (!sipPhoneShellState.peerConnection || !sipPhoneShellState.localSender) {
            saveSIPPhonePreferences({ input_device: id });
            return;
        }
        const generation = sipPhoneShellState.mediaGeneration;
        let replacement = null;
        let replaced = false;
        try {
            replacement = await navigator.mediaDevices.getUserMedia(sipPhoneMicrophoneConstraints(id));
            const nextTrack = replacement.getAudioTracks()[0];
            if (!nextTrack) throw new Error(sipPhoneText('error_microphone', 'Microphone access was denied or no input device is available.'));
            nextTrack.enabled = false;
            /* the call ended while the device opened or took over: only the choice is kept */
            const overtaken = () => {
                if (sipPhoneShellState.mediaGeneration === generation) return false;
                replacement.getTracks().forEach(track => track.stop());
                saveSIPPhonePreferences({ input_device: id });
                return true;
            };
            if (overtaken()) return;
            const previous = sipPhoneShellState.localStream;
            await sipPhoneShellState.localSender.replaceTrack(nextTrack);
            if (overtaken()) return;
            replaced = true;
            sipPhoneShellState.localStream = replacement;
            syncSIPPhoneMicrophoneTrack();
            ensureSIPPhoneAnalysers();
            if (previous) previous.getTracks().forEach(track => track.stop());
            saveSIPPhonePreferences({ input_device: id });
            await refreshSIPPhoneDevices();
        } catch (error) {
            if (!replaced && replacement) replacement.getTracks().forEach(track => track.stop());
            throw sipPhoneMicrophoneError(error);
        }
    }

    async function setSIPPhoneOutputDevice(deviceID) {
        const id = String(deviceID || '');
        if (sipPhoneShellState.remoteAudio && typeof sipPhoneShellState.remoteAudio.setSinkId === 'function') {
            await sipPhoneShellState.remoteAudio.setSinkId(id);
        }
        saveSIPPhonePreferences({ output_device: id });
        await enableSIPPhoneAudio();
    }

    function setSIPPhoneVolume(value) {
        const volume = Math.max(0, Math.min(1, Number(value)));
        saveSIPPhonePreferences({ volume });
        if (sipPhoneShellState.remoteAudio) sipPhoneShellState.remoteAudio.volume = volume;
    }

    function startSIPPhoneRemoteAudio(audio) {
        if (!audio || typeof audio.play !== 'function') return Promise.resolve();
        return audio.play().then(() => {
            if (sipPhoneShellState.remoteAudioBlocked) {
                sipPhoneShellState.remoteAudioBlocked = false;
                sipPhoneEmit();
            }
        }).catch(error => {
            if (error && error.name !== 'AbortError') {
                sipPhoneShellState.remoteAudioBlocked = true;
                sipPhoneEmit();
            }
        });
    }

    async function enableSIPPhoneAudio() {
        const audio = sipPhoneShellState.remoteAudio;
        if (!audio) return;
        await startSIPPhoneRemoteAudio(audio);
    }

    function teardownSIPPhoneMedia(deleteSession) {
        const sessionID = sipPhoneShellState.browserSessionID;
        const peerConnection = sipPhoneShellState.peerConnection;
        const localStream = sipPhoneShellState.localStream;
        const remoteAudio = sipPhoneShellState.remoteAudio;
        sipPhoneShellState.mediaGeneration++;
        const waits = Array.from(sipPhoneShellState.mediaWaits);
        sipPhoneShellState.mediaWaits.clear();
        waits.forEach(give => give());
        if (deleteSession) deleteSIPPhoneMediaSession(sessionID);
        stopSIPPhoneMicTest();
        stopSIPPhoneTrace();
        sipPhoneShellState.browserSessionID = '';
        sipPhoneShellState.peerConnection = null;
        sipPhoneShellState.localStream = null;
        sipPhoneShellState.localSender = null;
        sipPhoneShellState.remoteAudio = null;
        sipPhoneShellState.remoteAudioBlocked = false;
        disposeSIPPhoneMediaResources(peerConnection, localStream, remoteAudio);
        releaseSIPPhoneAnalysers();
        sipPhoneShellState.muted = false;
        if (sipPhoneShellState.lease && window.AuraBrowserAudioLease) {
            window.AuraBrowserAudioLease.release(sipPhoneShellState.lease.token);
        }
        sipPhoneShellState.lease = null;
        sipPhoneEmit();
    }

    function disposeSIPPhoneMediaResources(peerConnection, localStream, remoteAudio) {
        if (peerConnection) {
            try { peerConnection.close(); } catch (_) {}
        }
        if (localStream) {
            localStream.getTracks().forEach(track => track.stop());
        }
        if (remoteAudio) {
            try { remoteAudio.pause(); } catch (_) {}
            remoteAudio.srcObject = null;
            try { remoteAudio.remove(); } catch (_) {}
        }
    }

    function handleSIPPhoneIncomingCall(call, route) {
        if (!call || !call.id) return;
        if (route !== 'manual') {
            if (sipPhoneShellState.informationalNoticeCallID !== call.id) {
                sipPhoneShellState.informationalNoticeCallID = call.id;
                showDesktopNotification({
                    title: sipPhoneText('incoming_title', 'Incoming call'),
                    message: sipPhoneText('managed_incoming', 'This call is handled by the configured SIP route.'),
                    duration: 7000
                });
            }
            return;
        }
        if (sipPhoneShellState.incomingNoticeCallID === call.id) return;
        sipPhoneShellState.incomingNoticeCallID = call.id;
        showSIPPhoneIncomingNotice(call);
        startSIPPhoneRinging();
    }

    function closeSIPPhoneShellRuntime() {
        stopSIPPhoneRinging();
        removeSIPPhoneIncomingNotice();
        const callID = sipPhoneShellState.callID || (sipPhoneShellState.appState && sipPhoneShellState.appState.active_call && sipPhoneShellState.appState.active_call.id);
        if (callID && sipPhoneShellState.peerConnection) {
            fetch('/api/desktop/integrations/sip/calls/' + encodeURIComponent(callID) + '/hangup', {
                method: 'POST',
                credentials: 'same-origin',
                keepalive: true,
                headers: { 'Content-Type': 'application/json' },
                body: '{}'
            }).catch(() => {});
        }
        teardownSIPPhoneMedia(true);
        stopSIPPhoneTestTone();
        removeSIPPhoneCallPill();
        clearTimeout(sipPhoneShellState.refreshTimer);
        closeSIPPhoneEvents();
    }

    function initSIPPhoneShellRuntime() {
        if (sipPhoneShellState.initialized) return;
        sipPhoneShellState.initialized = true;
        const modules = window.AuraDesktopModules;
        const translations = modules && typeof modules.loadAppI18nSections === 'function'
            ? modules.loadAppI18nSections('sip-phone')
            : Promise.resolve();
        translations.finally(() => {
            followSIPPhoneAccount(state.bootstrap);
            /* without an account the phone still asks once, to say that it is not set up */
            if (!sipPhoneShellState.accountEnabled) refreshSIPPhoneState();
            document.addEventListener('aurago:desktop-policy', event => followSIPPhoneAccount(event.detail));
        });
        if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) {
            navigator.mediaDevices.addEventListener('devicechange', refreshSIPPhoneDevices);
        }
    }

    window.SipPhoneRuntime = {
        initialize: initSIPPhoneShellRuntime,
        refresh: refreshSIPPhoneState,
        subscribe(listener) {
            if (typeof listener !== 'function') return function () {};
            sipPhoneShellState.listeners.add(listener);
            listener(sipPhoneSnapshot());
            return function () { sipPhoneShellState.listeners.delete(listener); };
        },
        getState: sipPhoneSnapshot,
        canonicalizeTarget: canonicalSIPPhoneTarget,
        describeEndReason: sipPhoneEndReasonMessage,
        dial: dialSIPPhone,
        answer: answerSIPPhone,
        reject: rejectSIPPhone,
        hangup: hangupSIPPhone,
        sendDTMF: sendSIPPhoneDTMF,
        setMuted: setSIPPhoneMuted,
        setInputDevice: setSIPPhoneInputDevice,
        setOutputDevice: setSIPPhoneOutputDevice,
        setVolume: setSIPPhoneVolume,
        enableAudio: enableSIPPhoneAudio,
        setPreferences: saveSIPPhonePreferences,
        refreshDevices: refreshSIPPhoneDevices,
        disposeMedia: teardownSIPPhoneMedia,
        getLevels: sipPhoneLevels,
        getTrace: getSIPPhoneTrace,
        silence: silenceSIPPhone,
        dismissLastCall: dismissSIPPhoneLastCall,
        startMicTest: startSIPPhoneMicTest,
        playTestTone: playSIPPhoneTestTone
    };
