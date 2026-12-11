(function () {
    'use strict';

    const SAMPLE_RATE = 16000;
    const CHUNK_SAMPLES = 512;
    const PRE_ROLL_SAMPLES = 4800;
    const CONFIRM_SAMPLES = 1536;
    const TURN_SILENCE_SAMPLES = 10400;
    const WAKE_BUFFER_SAMPLES = 48000;
    // Rolling window kept only for local visualisation taps (Live Speech FX).
    // It never leaves the page: no samples are sent to a provider from here.
    const WAVEFORM_SAMPLES = 4096;

    function concatFrames(frames) {
        const length = frames.reduce((total, frame) => total + frame.length, 0);
        const output = new Float32Array(length);
        let offset = 0;
        frames.forEach(frame => {
            output.set(frame, offset);
            offset += frame.length;
        });
        return output;
    }

    function frameRMS(frame) {
        let sum = 0;
        for (let i = 0; i < frame.length; i += 1) sum += frame[i] * frame[i];
        return Math.sqrt(sum / frame.length);
    }

    class RealtimeAudioGate extends EventTarget {
        constructor(options) {
            super();
            this.options = Object.assign({ threshold: 0.5 }, options || {});
            this.vad = new window.AuraSileroVAD.SileroVAD({ threshold: this.options.threshold });
            this.context = null;
            this.stream = null;
            this.source = null;
            this.worklet = null;
            this.sink = null;
            this.queue = [];
            this.processing = false;
            this.preRoll = [];
            this.preRollSamples = 0;
            this.candidate = [];
            this.candidateSpeechSamples = 0;
            this.silenceSamples = 0;
            this.speaking = false;
            this.muted = false;
            this.started = false;
            this.inputMode = 'browser';
            this.inputAnalyser = null;
            this.inputAnalyserBins = null;
            this.waveform = new Float32Array(WAVEFORM_SAMPLES);
            this.waveformPos = 0;
            this.waveformCount = 0;
        }

        emit(type, detail) {
            this.dispatchEvent(new CustomEvent(type, { detail: detail || {} }));
        }

        // start loads the VAD and opens the input. With {input: 'external'}
        // no browser microphone is opened; frames arrive via pushExternalFrame
        // (the server headset bridge).
        async start(options) {
            if (this.started) return;
            await this.vad.load();
            this.started = true;
            try {
                if (options && options.input === 'external') this.inputMode = 'external';
                else await this.openBrowserInput();
            } catch (error) {
                this.started = false;
                throw error;
            }
            this.emit('ready', { sampleRate: SAMPLE_RATE, input: this.inputMode });
        }

        async openBrowserInput() {
            if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
                throw new Error('Microphone access is not supported by this browser');
            }
            this.inputMode = 'browser';
            this.stream = await navigator.mediaDevices.getUserMedia({
                audio: {
                    channelCount: 1,
                    echoCancellation: true,
                    noiseSuppression: true,
                    autoGainControl: true
                },
                video: false
            });
            const AudioContextClass = window.AudioContext || window.webkitAudioContext;
            this.context = new AudioContextClass({ latencyHint: 'interactive' });
            await this.context.audioWorklet.addModule('/js/realtime-speech/audio-worklet.js');
            this.source = this.context.createMediaStreamSource(this.stream);
            this.worklet = new AudioWorkletNode(this.context, 'aurago-realtime-speech', {
                numberOfInputs: 1,
                numberOfOutputs: 1,
                outputChannelCount: [1]
            });
            this.sink = this.context.createGain();
            this.sink.gain.value = 0;
            // Visualisation tap only: the analyser reads the microphone signal
            // for the Live Speech background FX. It feeds the silent sink like
            // the worklet path, so it stays inaudible, and a tap failure must
            // never break the microphone path itself.
            try {
                this.inputAnalyser = this.context.createAnalyser();
                this.inputAnalyser.fftSize = 2048;
                this.inputAnalyser.smoothingTimeConstant = 0.5;
                this.inputAnalyserBins = new Uint8Array(this.inputAnalyser.frequencyBinCount);
                this.source.connect(this.inputAnalyser);
                this.inputAnalyser.connect(this.sink);
            } catch (_) {
                this.inputAnalyser = null;
                this.inputAnalyserBins = null;
            }
            this.worklet.port.onmessage = event => {
                if (this.inputMode !== 'browser') return;
                const frame = event.data instanceof Float32Array ? event.data : new Float32Array(event.data);
                this.enqueue(frame);
            };
            this.source.connect(this.worklet);
            this.worklet.connect(this.sink);
            this.sink.connect(this.context.destination);
            if (this.context.state === 'suspended') await this.context.resume();
        }

        async closeBrowserInput() {
            if (this.inputAnalyser) {
                try { this.inputAnalyser.disconnect(); } catch (_) { }
                this.inputAnalyser = null;
                this.inputAnalyserBins = null;
            }
            if (this.worklet) {
                this.worklet.port.onmessage = null;
                try { this.worklet.disconnect(); } catch (_) { }
            }
            if (this.source) {
                try { this.source.disconnect(); } catch (_) { }
            }
            if (this.sink) {
                try { this.sink.disconnect(); } catch (_) { }
            }
            if (this.stream) this.stream.getTracks().forEach(track => track.stop());
            if (this.context && this.context.state !== 'closed') {
                try { await this.context.close(); } catch (_) { }
            }
            this.stream = null;
            this.context = null;
            this.source = null;
            this.worklet = null;
            this.sink = null;
        }

        // A source switch ends a running turn so no half utterance survives it.
        resetTurn() {
            this.queue = [];
            this.candidate = [];
            this.candidateSpeechSamples = 0;
            this.silenceSamples = 0;
            if (this.speaking) {
                this.speaking = false;
                this.emit('speechend', {});
            }
        }

        async useExternalInput() {
            if (!this.started || this.inputMode === 'external') return;
            this.resetTurn();
            this.inputMode = 'external';
            await this.closeBrowserInput();
            this.emit('inputchange', { input: 'external' });
        }

        async useBrowserInput() {
            if (!this.started || (this.inputMode === 'browser' && this.stream)) return;
            this.resetTurn();
            await this.openBrowserInput();
            this.emit('inputchange', { input: 'browser' });
        }

        // pushExternalFrame feeds one 512-sample 16 kHz frame from the server.
        pushExternalFrame(frame) {
            if (this.inputMode !== 'external') return;
            this.enqueue(frame);
        }

        enqueue(frame) {
            if (!this.started || !(frame instanceof Float32Array) || frame.length !== CHUNK_SAMPLES) return;
            this.queue.push(frame);
            if (!this.processing) void this.drain();
        }

        async drain() {
            this.processing = true;
            while (this.queue.length) {
                const frame = this.queue.shift();
                try {
                    await this.processFrame(frame);
                } catch (error) {
                    this.emit('error', { error });
                }
            }
            this.processing = false;
        }

        appendPreRoll(frame) {
            this.preRoll.push(frame.slice());
            this.preRollSamples += frame.length;
            while (this.preRollSamples > PRE_ROLL_SAMPLES && this.preRoll.length > 1) {
                const removed = this.preRoll.shift();
                this.preRollSamples -= removed.length;
            }
        }

        // appendWaveform keeps the most recent samples for local display taps.
        // Every input mode funnels through processFrame, so the browser
        // microphone and the server headset bridge share this path.
        appendWaveform(frame) {
            for (let i = 0; i < frame.length; i += 1) {
                this.waveform[this.waveformPos] = frame[i];
                this.waveformPos = (this.waveformPos + 1) % WAVEFORM_SAMPLES;
            }
            this.waveformCount = Math.min(WAVEFORM_SAMPLES, this.waveformCount + frame.length);
        }

        // getInputWaveform copies the most recent samples, oldest first, into
        // target and reports whether any audio has been seen. A longer target
        // is front-padded with silence so the newest samples stay at the end.
        getInputWaveform(target) {
            if (!target || !target.length || this.waveformCount === 0) return false;
            const available = Math.min(target.length, this.waveformCount);
            const offset = target.length - available;
            target.fill(0, 0, offset);
            const start = (this.waveformPos - available + WAVEFORM_SAMPLES) % WAVEFORM_SAMPLES;
            for (let i = 0; i < available; i += 1) {
                target[offset + i] = this.waveform[(start + i) % WAVEFORM_SAMPLES];
            }
            return true;
        }

        // getInputSpectrum fills target with byte frequency values (0..255),
        // log-spaced from 70 Hz to 8 kHz so speech formants spread across the
        // bars. Only the browser input has an analyser; the external headset
        // path returns false and callers fall back to the waveform tap.
        getInputSpectrum(target) {
            if (!target || !target.length || !this.inputAnalyser || !this.inputAnalyserBins || !this.context) return false;
            try {
                this.inputAnalyser.getByteFrequencyData(this.inputAnalyserBins);
            } catch (_) {
                return false;
            }
            const bins = this.inputAnalyserBins.length;
            const binHz = (this.context.sampleRate || 48000) / this.inputAnalyser.fftSize;
            const minHz = 70;
            const maxHz = Math.min(8000, (this.context.sampleRate || 48000) / 2);
            for (let i = 0; i < target.length; i += 1) {
                const fraction = target.length === 1 ? 0 : i / (target.length - 1);
                const frequency = minHz * Math.pow(maxHz / minHz, fraction);
                const bin = Math.max(0, Math.min(bins - 1, Math.round(frequency / binHz)));
                let value = this.inputAnalyserBins[bin];
                if (bin > 0) value = Math.max(value, this.inputAnalyserBins[bin - 1]);
                if (bin < bins - 1) value = Math.max(value, this.inputAnalyserBins[bin + 1]);
                target[i] = value;
            }
            return true;
        }

        async processFrame(frame) {
            this.appendWaveform(frame);
            const rms = frameRMS(frame);
            const speech = !this.muted && await this.vad.isSpeech(frame);
            if (!this.speaking) {
                if (!speech) {
                    this.candidate = [];
                    this.candidateSpeechSamples = 0;
                    this.appendPreRoll(frame);
                    this.emit('level', { speech: false, probability: 0, rms });
                    return;
                }
                if (this.candidate.length === 0) this.candidate = this.preRoll.map(item => item.slice());
                this.candidate.push(frame.slice());
                this.candidateSpeechSamples += frame.length;
                this.emit('level', { speech: true, probability: 1, rms });
                if (this.candidateSpeechSamples < CONFIRM_SAMPLES) return;

                this.speaking = true;
                this.silenceSamples = 0;
                const startAudio = concatFrames(this.candidate);
                this.candidate = [];
                this.candidateSpeechSamples = 0;
                this.preRoll = [];
                this.preRollSamples = 0;
                this.emit('speechstart', {
                    audio: startAudio,
                    preRollSamples: Math.min(PRE_ROLL_SAMPLES, Math.max(0, startAudio.length - CONFIRM_SAMPLES))
                });
                return;
            }

            this.emit('audio', { audio: frame.slice(), speech, rms });
            if (speech) {
                this.silenceSamples = 0;
                return;
            }
            this.silenceSamples += frame.length;
            if (this.silenceSamples < TURN_SILENCE_SAMPLES) return;
            this.speaking = false;
            this.silenceSamples = 0;
            this.preRoll = [frame.slice()];
            this.preRollSamples = frame.length;
            this.emit('speechend', {});
        }

        setMuted(muted) {
            this.muted = !!muted;
            if (this.muted && this.speaking) {
                this.speaking = false;
                this.silenceSamples = 0;
                this.emit('speechend', { muted: true });
            }
            this.emit('mutechange', { muted: this.muted });
        }

        async stop() {
            this.started = false;
            this.queue = [];
            this.processing = false;
            await this.closeBrowserInput();
            this.inputMode = 'browser';
            this.preRoll = [];
            this.candidate = [];
            this.preRollSamples = 0;
            this.candidateSpeechSamples = 0;
            this.silenceSamples = 0;
            this.speaking = false;
            this.vad.reset();
            this.emit('stopped', {});
        }
    }

    window.AuraRealtimeAudio = {
        RealtimeAudioGate,
        constants: {
            SAMPLE_RATE,
            CHUNK_SAMPLES,
            PRE_ROLL_SAMPLES,
            CONFIRM_SAMPLES,
            TURN_SILENCE_SAMPLES,
            WAKE_BUFFER_SAMPLES,
            WAVEFORM_SAMPLES
        },
        concatFrames
    };
})();
