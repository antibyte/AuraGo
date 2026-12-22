    /* SIP phone sound: the level meters and the call trace, the device tests and the ring tones. A fragment of the
       main bundle beside sip-phone-runtime.js, which owns the state (sipPhoneShellState) and calls these. */
    const sipPhoneTraceLimit = 36000;
    const sipPhoneLevelGate = 0.004;

    /* ---------- levels ---------- */
    function sipPhoneAudioContext() {
        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        if (!AudioContextClass) return null;
        try {
            return new AudioContextClass();
        } catch (_) {
            return null;
        }
    }

    function createSIPPhoneTap(context, stream) {
        try {
            const source = context.createMediaStreamSource(stream);
            const analyser = context.createAnalyser();
            analyser.fftSize = 512;
            analyser.smoothingTimeConstant = 0;
            source.connect(analyser);
            return { stream, source, analyser, data: new Float32Array(analyser.fftSize) };
        } catch (_) {
            return null;
        }
    }

    function retapSIPPhone(tap, stream) {
        if (tap && tap.stream === stream) return tap;
        if (tap) tap.source.disconnect();
        return stream ? createSIPPhoneTap(sipPhoneShellState.levelContext, stream) : null;
    }

    /* analysers for the streams of the running media; called again whenever one of them changes */
    function ensureSIPPhoneAnalysers() {
        if (!sipPhoneShellState.peerConnection) return;
        const localStream = sipPhoneShellState.localStream;
        const remoteStream = sipPhoneShellState.remoteAudio && sipPhoneShellState.remoteAudio.srcObject;
        if (!localStream && !remoteStream) return;
        if (!sipPhoneShellState.levelContext) sipPhoneShellState.levelContext = sipPhoneAudioContext();
        const context = sipPhoneShellState.levelContext;
        if (!context) return;
        sipPhoneShellState.levelMic = retapSIPPhone(sipPhoneShellState.levelMic, localStream);
        sipPhoneShellState.levelSpeaker = retapSIPPhone(sipPhoneShellState.levelSpeaker, remoteStream);
        if (context.state === 'suspended') context.resume().catch(() => {});
    }

    function releaseSIPPhoneAnalysers() {
        const context = sipPhoneShellState.levelContext;
        sipPhoneShellState.levelContext = null;
        sipPhoneShellState.levelMic = null;
        sipPhoneShellState.levelSpeaker = null;
        sipPhoneShellState.levelTheirs = 0;
        sipPhoneShellState.levelMine = 0;
        sipPhoneShellState.levelAt = 0;
        if (context) context.close().catch(() => {});
    }

    /* loudness of the last few milliseconds, mapped to 0..1; silence below the gate */
    function sipPhoneLoudness(tap) {
        if (!tap) return 0;
        tap.analyser.getFloatTimeDomainData(tap.data);
        let sum = 0;
        for (let i = 0; i < tap.data.length; i++) sum += tap.data[i] * tap.data[i];
        const rms = Math.sqrt(sum / tap.data.length);
        return rms < sipPhoneLevelGate ? 0 : window.SipPhoneLook.mapLevel(rms);
    }

    /* one computation per frame for all readers */
    function sipPhoneLevels() {
        const now = performance.now();
        const elapsed = now - sipPhoneShellState.levelAt;
        if (elapsed >= 8) {
            const dt = sipPhoneShellState.levelAt ? elapsed / 1000 : 1 / 60;
            sipPhoneShellState.levelAt = now;
            const smooth = window.SipPhoneLook.smooth;
            sipPhoneShellState.levelTheirs = smooth(sipPhoneShellState.levelTheirs, sipPhoneLoudness(sipPhoneShellState.levelSpeaker), dt);
            sipPhoneShellState.levelMine = smooth(sipPhoneShellState.levelMine, sipPhoneLoudness(sipPhoneShellState.levelMic), dt);
        }
        return { theirs: sipPhoneShellState.levelTheirs, mine: sipPhoneShellState.muted ? 0 : sipPhoneShellState.levelMine };
    }

    /* ---------- call trace: the whole call from the levels, kept in memory only ---------- */
    function syncSIPPhoneTrace() {
        const call = sipPhoneShellState.appState && sipPhoneShellState.appState.active_call;
        const running = !!(sipPhoneShellState.peerConnection && call && call.id === sipPhoneShellState.callID && call.state === 'active');
        if (!running) {
            stopSIPPhoneTrace();
            return;
        }
        if (sipPhoneShellState.traceTimer) return;
        sipPhoneShellState.traceAt = performance.now();
        sipPhoneShellState.traceTimer = setInterval(sampleSIPPhoneTrace, 100);
    }

    function stopSIPPhoneTrace() {
        if (sipPhoneShellState.traceTimer) clearInterval(sipPhoneShellState.traceTimer);
        sipPhoneShellState.traceTimer = null;
    }

    function sampleSIPPhoneTrace() {
        /* a delayed timer fills the slots it missed, so the trace keeps the true time axis */
        const slots = Math.min(600, Math.round((performance.now() - sipPhoneShellState.traceAt) / 100));
        if (slots < 1) return;
        sipPhoneShellState.traceAt += slots * 100;
        const levels = sipPhoneLevels();
        for (let i = 0; i < slots; i++) pushSIPPhoneTrace([levels.theirs, levels.mine, sipPhoneShellState.muted]);
    }

    function mergeSIPPhoneSamples(samples) {
        let theirs = 0;
        let mine = 0;
        samples.forEach(sample => {
            theirs += sample[0];
            mine += sample[1];
        });
        return [theirs / samples.length, mine / samples.length, samples.every(sample => sample[2])];
    }

    function pushSIPPhoneTrace(sample) {
        const trace = sipPhoneShellState.trace;
        const size = Math.round(trace.step * 10);
        sipPhoneShellState.traceBucket.push(sample);
        if (sipPhoneShellState.traceBucket.length < size) return;
        trace.samples.push(mergeSIPPhoneSamples(sipPhoneShellState.traceBucket));
        sipPhoneShellState.traceBucket = [];
        if (trace.samples.length <= sipPhoneTraceLimit) return;
        const merged = [];
        for (let i = 0; i + 1 < trace.samples.length; i += 2) merged.push(mergeSIPPhoneSamples([trace.samples[i], trace.samples[i + 1]]));
        /* an odd last sample is the first half of the next, twice as long one */
        if (trace.samples.length % 2) sipPhoneShellState.traceBucket = new Array(size).fill(trace.samples[trace.samples.length - 1]);
        trace.samples = merged;
        trace.step *= 2;
    }

    function getSIPPhoneTrace() {
        return { step: sipPhoneShellState.trace.step, samples: sipPhoneShellState.trace.samples.slice() };
    }

    /* ---------- device tests ---------- */

    /* resolves to { level(), running(), stop() }: the chosen microphone, listened to but never sent anywhere */
    function startSIPPhoneMicTest() {
        stopSIPPhoneMicTest();
        let audioLease;
        try {
            const state = sipPhoneShellState;
            if ((state.appState && state.appState.active_call) || state.dialing || state.answeringCallID || state.peerConnection) throw sipPhoneBusyError();
            audioLease = requireSIPPhoneMediaSupport(false);
        } catch (error) {
            return Promise.reject(error);
        }
        const test = { stopped: false, lease: null, stream: null, context: null, tap: null, level: 0, at: 0 };
        sipPhoneShellState.micTest = test;
        const handle = {
            level: () => {
                const now = performance.now();
                if (now - test.at >= 8) {
                    const dt = test.at ? (now - test.at) / 1000 : 1 / 60;
                    test.at = now;
                    test.level = window.SipPhoneLook.smooth(test.level, sipPhoneLoudness(test.tap), dt);
                }
                return test.level;
            },
            /* a call or a test in another phone ends this one */
            running: () => !test.stopped,
            stop: () => stopSIPPhoneMicTest(test)
        };
        const leasing = audioLease.acquire('sip-phone', 'sip-phone:' + sipPhoneClientID()).then(lease => {
            if (test.stopped) audioLease.release(lease.token);
            else test.lease = lease;
        }, error => {
            throw sipPhoneLeaseError(error);
        });
        /* a call waits for this before it asks for the lease itself */
        sipPhoneShellState.micTestLease = leasing.catch(() => {});
        const open = async () => {
            await leasing;
            if (test.stopped) return handle;
            let stream;
            try {
                stream = await openSIPPhoneMicrophone(sipPhonePreferences().input_device);
            } catch (error) {
                throw sipPhoneMicrophoneError(error);
            }
            if (test.stopped) {
                stream.getTracks().forEach(track => track.stop());
                return handle;
            }
            test.stream = stream;
            test.context = sipPhoneAudioContext();
            if (test.context) {
                test.tap = createSIPPhoneTap(test.context, stream);
                if (test.context.state === 'suspended') test.context.resume().catch(() => {});
            }
            await refreshSIPPhoneDevices();
            return handle;
        };
        return open().catch(error => {
            stopSIPPhoneMicTest(test);
            throw error;
        });
    }

    /* without an argument: whatever test is running */
    function stopSIPPhoneMicTest(only) {
        const test = sipPhoneShellState.micTest;
        if (!test || (only && only !== test)) return;
        sipPhoneShellState.micTest = null;
        test.stopped = true;
        test.tap = null;
        test.level = 0;
        if (test.stream) test.stream.getTracks().forEach(track => track.stop());
        if (test.context) test.context.close().catch(() => {});
        if (test.lease && window.AuraBrowserAudioLease) window.AuraBrowserAudioLease.release(test.lease.token);
        test.stream = null;
        test.context = null;
        test.lease = null;
    }

    function stopSIPPhoneTestTone() {
        if (sipPhoneShellState.toneTimer) clearTimeout(sipPhoneShellState.toneTimer);
        sipPhoneShellState.toneTimer = null;
        if (sipPhoneShellState.toneContext) sipPhoneShellState.toneContext.close().catch(() => {});
        sipPhoneShellState.toneContext = null;
    }

    /* two short tones on the chosen output at the chosen volume */
    async function playSIPPhoneTestTone() {
        stopSIPPhoneTestTone();
        const context = sipPhoneAudioContext();
        if (!context) return;
        sipPhoneShellState.toneContext = context;
        const preferences = sipPhonePreferences();
        if (preferences.output_device && typeof context.setSinkId === 'function') {
            await context.setSinkId(preferences.output_device).catch(() => {});
        }
        if (sipPhoneShellState.toneContext !== context) return;
        if (context.state === 'suspended') context.resume().catch(() => {});
        const level = Math.max(0, Math.min(0.08, Number(preferences.volume || 0) * 0.08));
        [[660, 0, 0.25], [880, 0.26, 0.35]].forEach(([frequency, delay, length]) => {
            const oscillator = context.createOscillator();
            const gain = context.createGain();
            oscillator.frequency.value = frequency;
            oscillator.connect(gain);
            gain.connect(context.destination);
            const at = context.currentTime + delay;
            scheduleSIPPhoneNote(gain.gain, at, length, level);
            oscillator.start(at);
            oscillator.stop(at + length + 0.02);
        });
        sipPhoneShellState.toneTimer = setTimeout(stopSIPPhoneTestTone, 900);
    }

    function scheduleSIPPhoneNote(param, at, length, level) {
        param.setValueAtTime(0, at);
        param.linearRampToValueAtTime(level, at + 0.01);
        param.setValueAtTime(level, at + length - 0.02);
        param.linearRampToValueAtTime(0, at + length);
    }

    /* ---------- ringing ---------- */
    function startSIPPhoneRinging() {
        startSIPPhoneCallTone('incoming');
    }

    function startSIPPhoneOutgoingRingback() {
        startSIPPhoneCallTone('outgoing');
    }

    /* one ring series per mode; its start time drives the ring waves even when no tone sounds */
    function startSIPPhoneCallTone(mode) {
        if (sipPhoneShellState.ringMode && sipPhoneShellState.ringMode !== mode) stopSIPPhoneRinging();
        if (!sipPhoneShellState.ringStartedAt) {
            sipPhoneShellState.ringMode = mode;
            sipPhoneShellState.ringStartedAt = performance.now();
        }
        soundSIPPhoneCallTone();
    }

    function sipPhoneSilenced() {
        const call = sipPhoneShellState.appState && sipPhoneShellState.appState.active_call;
        return !!call && sipPhoneShellState.silencedCallID === call.id;
    }

    function silenceSIPPhone(on) {
        const call = sipPhoneShellState.appState && sipPhoneShellState.appState.active_call;
        if (!call) return;
        sipPhoneShellState.silencedCallID = on ? call.id : '';
        if (sipPhoneShellState.ringMode === 'incoming') {
            if (on) hushSIPPhoneCallTone();
            else soundSIPPhoneCallTone();
        }
        sipPhoneEmit();
    }

    function soundSIPPhoneCallTone() {
        const mode = sipPhoneShellState.ringMode;
        if (!mode || sipPhoneShellState.ringTimer) return;
        const preferences = sipPhonePreferences();
        if (!preferences.ringtone_enabled || (mode === 'incoming' && sipPhoneSilenced())) return;
        const context = sipPhoneAudioContext();
        if (!context) return;
        try {
            const oscillator = context.createOscillator();
            const gain = context.createGain();
            oscillator.type = 'sine';
            oscillator.frequency.value = mode === 'outgoing' ? 425 : 660;
            gain.gain.value = 0;
            oscillator.connect(gain);
            gain.connect(context.destination);
            oscillator.start();
            if (preferences.output_device && typeof context.setSinkId === 'function') {
                context.setSinkId(preferences.output_device).catch(() => {});
            }
            if (context.state === 'suspended') context.resume().catch(() => {});
            sipPhoneShellState.ringContext = context;
            sipPhoneShellState.ringOscillator = oscillator;
            const pulse = () => {
                const now = context.currentTime;
                const level = Math.max(0, Math.min(0.06, Number(sipPhonePreferences().volume || 0) * 0.05));
                gain.gain.cancelScheduledValues(now);
                if (mode === 'outgoing') {
                    gain.gain.setValueAtTime(0, now);
                    gain.gain.linearRampToValueAtTime(level, now + 0.03);
                    gain.gain.setValueAtTime(level, now + 1);
                    gain.gain.linearRampToValueAtTime(0, now + 1.08);
                    return;
                }
                oscillator.frequency.cancelScheduledValues(now);
                oscillator.frequency.setValueAtTime(660, now);
                oscillator.frequency.setValueAtTime(880, now + 0.23);
                scheduleSIPPhoneNote(gain.gain, now, 0.22, level);
                scheduleSIPPhoneNote(gain.gain, now + 0.24, 0.3, level);
            };
            pulse();
            sipPhoneShellState.ringTimer = setInterval(pulse, mode === 'outgoing' ? 5000 : 1800);
        } catch (_) {
            context.close().catch(() => {});
        }
    }

    function hushSIPPhoneCallTone() {
        if (sipPhoneShellState.ringTimer) clearInterval(sipPhoneShellState.ringTimer);
        sipPhoneShellState.ringTimer = null;
        if (sipPhoneShellState.ringOscillator) {
            try { sipPhoneShellState.ringOscillator.stop(); } catch (_) {}
        }
        if (sipPhoneShellState.ringContext) sipPhoneShellState.ringContext.close().catch(() => {});
        sipPhoneShellState.ringOscillator = null;
        sipPhoneShellState.ringContext = null;
    }

    function stopSIPPhoneRinging() {
        hushSIPPhoneCallTone();
        sipPhoneShellState.ringMode = '';
        sipPhoneShellState.ringStartedAt = 0;
    }
