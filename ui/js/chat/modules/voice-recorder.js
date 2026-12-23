/**
 * Voice Recorder Module
 * Records audio with mobile-friendly UI
 */

(function() {
    'use strict';

    const VoiceRecorder = {
        isRecording: false,
        isPaused: false,
        mediaRecorder: null,
        audioChunks: [],
        startTime: 0,
        pauseTime: 0,
        totalPausedDuration: 0,
        stream: null,
        timerInterval: null,
        maxDuration: 5 * 60 * 1000, // 5 minutes
        
        // Callbacks
        onTranscription: null,
        onError: null,

        init(options = {}) {
            this.onTranscription = options.onTranscription || (() => {});
            this.onError = options.onError || (() => {});
            this.createUI();
        },

        _t(key, fallback) {
            if (typeof I18N !== 'undefined' && I18N['chat.' + key]) {
                return I18N['chat.' + key];
            }
            return fallback || key;
        },

        createUI() {
            // Create overlay for recording UI
            this.overlay = document.createElement('div');
            this.overlay.className = 'voice-recorder-overlay';
            this.overlay.style.display = 'none';
            
            this.overlay.innerHTML = `
                <div class="voice-recorder-panel">
                    <div class="vr-header">
                        <div class="vr-pulse"></div>
                        <span class="vr-status">${this._t('voice_recording', 'Recording...')}</span>
                        <span class="vr-timer">00:00</span>
                    </div>
                    <div class="vr-waveform">
                        <canvas width="300" height="60"></canvas>
                    </div>
                    <div class="vr-controls">
                        <button class="vr-btn vr-cancel" title="${this._t('voice_cancel', 'Cancel')}">
                            ${window.chatUiIconMarkup ? window.chatUiIconMarkup('close') : ''}
                        </button>
                        <button class="vr-btn vr-send" title="${this._t('voice_send', 'Send')}">
                            ${window.chatUiIconMarkup ? window.chatUiIconMarkup('send') : ''}
                        </button>
                    </div>
                </div>
            `;
            
            document.body.appendChild(this.overlay);
            
            // Bind events
            this.overlay.querySelector('.vr-cancel').addEventListener('click', () => this.cancel());
            this.overlay.querySelector('.vr-send').addEventListener('click', () => this.send());
            
            // Close on backdrop click
            this.overlay.addEventListener('click', (e) => {
                if (e.target === this.overlay) this.cancel();
            });
            
            this.canvas = this.overlay.querySelector('canvas');
            this.ctx = this.canvas.getContext('2d');
            this.timerEl = this.overlay.querySelector('.vr-timer');
            this.statusEl = this.overlay.querySelector('.vr-status');
        },

        async inputMode() {
            const response = await fetch('/api/voice/input', { cache: 'no-store' });
            if (!response.ok) throw new Error('voice_policy');
            const { mode } = await response.json();
            if (!['browser', 'speech_lab', 'cohere_nano'].includes(mode)) throw new Error('voice_policy');
            return mode;
        },

        async start() {
            this.recordingMode = this.nextMode || 'browser';
            this.nextMode = '';
            // Check for browser support
            if (!window.MediaRecorder || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
                this.onError(this._t('voice_recording_error', 'Voice recording not supported in this browser'));
                return;
            }

            window.AuraChatActivity?.audio('start', 'record', 'voice');
            try {
                this.stream = await navigator.mediaDevices.getUserMedia({
                    audio: {
                        echoCancellation: true,
                        noiseSuppression: true,
                        sampleRate: 44100
                    }
                });

                this.setupRecorder();
                this.isRecording = true;
                this.isPaused = false;
                this.startTime = Date.now();
                this.totalPausedDuration = 0;
                this.audioChunks = [];
                
                this.mediaRecorder.start(100);
                this.showUI();
                this.startTimer();
                
                // Auto-stop after max duration
                this.maxDurationTimer = setTimeout(() => {
                    if (this.isRecording) this.send();
                }, this.maxDuration);
                
            } catch (err) {
                console.error('[VoiceRecorder] Start failed:', err);
                this.stopStream();
                this.onError(err.name === 'NotAllowedError' 
                    ? this._t('voice_mic_denied', 'Microphone access denied. Please allow microphone permissions.')
                    : this._t('voice_recording_error', 'Could not access microphone'));
            }
        },

        setupRecorder() {
            const mimeType = this.getSupportedMimeType();
            
            this.mediaRecorder = new MediaRecorder(this.stream, {
                mimeType: mimeType,
                audioBitsPerSecond: 128000
            });

            this.mediaRecorder.ondataavailable = (e) => {
                if (e.data.size > 0) {
                    this.audioChunks.push(e.data);
                }
            };

            this.mediaRecorder.onstop = () => {
                this.stopStream();
            };

            this.mediaRecorder.onerror = (e) => {
                console.error('[VoiceRecorder] Error:', e);
                this.onError(this._t('voice_recording_error', 'Recording error'));
            };
        },

        getSupportedMimeType() {
            const types = [
                'audio/webm;codecs=opus',
                'audio/webm',
                'audio/ogg;codecs=opus',
                'audio/ogg',
                'audio/mp4'
            ];
            
            for (const type of types) {
                if (MediaRecorder.isTypeSupported(type)) {
                    return type;
                }
            }
            return '';
        },

        startTimer() {
            this.timerInterval = setInterval(() => {
                if (!this.isPaused) {
                    const elapsed = Date.now() - this.startTime - this.totalPausedDuration;
                    this.timerEl.textContent = this.formatTime(elapsed);
                }
            }, 1000);
        },

        stopTimer() {
            if (this.timerInterval) {
                clearInterval(this.timerInterval);
                this.timerInterval = null;
            }
            if (this.maxDurationTimer) {
                clearTimeout(this.maxDurationTimer);
                this.maxDurationTimer = null;
            }
        },

        showUI() {
            this.overlay.style.display = 'flex';
            document.body.style.overflow = 'hidden'; // Prevent background scroll on mobile
        },

        hideUI() {
            this.overlay.style.display = 'none';
            document.body.style.overflow = '';
        },

        async send() {
            if (!this.isRecording) return;
            
            this.stopTimer();
            
            return new Promise((resolve) => {
                this.mediaRecorder.onstop = () => {
                    this.stopStream();
                    
                    const mimeType = this.mediaRecorder.mimeType || 'audio/webm';
                    const blob = new Blob(this.audioChunks, { type: mimeType });
                    
                    // Upload for transcription
                    this.upload(blob, this.recordingMode);
                    
                    this.reset();
                    resolve();
                };
                
                this.mediaRecorder.stop();
            });
        },

        // Browser-held audio can be decoded locally without requiring FFmpeg
        // on the server. Keep the original media as a server-decoding fallback.
        async localWAV(blob) {
            const decoder = new OfflineAudioContext(1, 1, 16000);
            const audio = await decoder.decodeAudioData(await blob.arrayBuffer());
            if (!audio.length || audio.duration > 305) throw new Error('invalid_duration');
            const buffer = new ArrayBuffer(44 + audio.length * 2);
            const view = new DataView(buffer);
            // RIFF/WAVE PCM, 16 kHz, mono, signed little-endian 16 bit.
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
        },

        async upload(blob, mode) {
            if (mode === 'cohere_nano' && window.OfflineAudioContext) {
                try { blob = await this.localWAV(blob); } catch (_) { /* use server decoder */ }
            }
            const formData = new FormData();
            formData.append('audio', blob, blob.type === 'audio/wav' ? 'recording.wav' : 'recording.webm');
            
            try {
                const res = await fetch('/api/upload-voice', {
                    method: 'POST',
                    headers: mode === 'cohere_nano' ? { 'X-AuraGo-ASR': mode } : {},
                    body: formData
                });
                
                if (!res.ok) {
                    const failure = await res.json().catch(() => ({}));
                    if (failure.error === 'gpu_reserved') throw new Error(this._t('nano_busy', 'SVG Magic · GPU'));
                    throw new Error(this._t('voice_recording_error', 'Upload failed'));
                }
                
                const data = await res.json();
                this.onTranscription(data.transcription);
                
            } catch (err) {
                console.error('[VoiceRecorder] Upload failed:', err);
                this.onError(err.message || this._t('voice_recording_error', 'Transcription failed'));
            }
        },

        cancel() {
            if (!this.isRecording) return;
            
            this.stopTimer();
            this.stopStream();
            
            if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
                this.mediaRecorder.stop();
            }
            
            this.reset();
        },

        reset() {
            this.isRecording = false;
            this.isPaused = false;
            this.audioChunks = [];
            this.hideUI();
        },

        stopStream() {
            if (this.stream) {
                this.stream.getTracks().forEach(track => track.stop());
                this.stream = null;
            }
            window.AuraChatActivity?.audio('end', 'record', 'voice');
        },

        formatTime(ms) {
            const totalSeconds = Math.floor(ms / 1000);
            const mins = Math.floor(totalSeconds / 60);
            const secs = totalSeconds % 60;
            return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
        }
    };

    window.VoiceRecorder = VoiceRecorder;
})();
