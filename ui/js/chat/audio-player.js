// AuraGo Audio Player Component
// Handles inline audio playback with speed control

class ChatAudioPlayer {
    constructor(url, duration = 0) {
        this.url = url;
        this.duration = duration;
        this.currentTime = 0;
        this.isPlaying = false;
        this.playbackRate = 1.0;
        this.audio = new Audio(url);
        this.element = null;
        this.progressInterval = null;
        
        this.init();
    }

    init() {
        this.audio.addEventListener('loadedmetadata', () => {
            this.duration = Number.isFinite(this.audio.duration) ? this.audio.duration : 0;
            this.updateProgress();
            this.updateTimeDisplay();
        });

        this.audio.addEventListener('ended', () => {
            this.isPlaying = false;
            this.currentTime = 0;
            this.updatePlayButton();
            this.updateProgress();
            this.updateTimeDisplay();
            this.stopProgressUpdate();
        });

        this.audio.addEventListener('error', (e) => {
            console.error('Audio error:', e);
            this.showError();
        });

        // Ducks the chat soundscape while this reply or file is audible.
        const report = phase => window.AuraChatActivity?.audio(phase, 'player', this);
        ['play', 'playing'].forEach(name => this.audio.addEventListener(name, () => report('start')));
        ['pause', 'ended', 'error', 'emptied'].forEach(name => this.audio.addEventListener(name, () => report('end')));

        this.element = this.createElement();
        this.updateProgress();
    }

    createElement() {
        const container = document.createElement('div');
        container.className = 'chat-audio-player';
        
        container.innerHTML = `
            <button class="audio-play-btn" title="${t('chat.audio_play_pause')}">
                <span class="audio-emoji-icon play-icon" aria-hidden="true">▶️</span>
                <span class="audio-emoji-icon pause-icon is-hidden" aria-hidden="true">⏸️</span>
            </button>
            <div class="audio-progress-container">
                <div class="audio-progress-bar" role="slider" tabindex="0" aria-valuemin="0">
                    <div class="audio-progress-fill"></div>
                    <div class="audio-progress-handle"></div>
                </div>
            </div>
            <div class="audio-time">
                <span class="current">0:00</span>
                <span class="separator">/</span>
                <span class="total">${this.formatTime(this.duration)}</span>
            </div>
            <button class="audio-speed-btn" title="${t('chat.audio_speed')}">1.0x</button>
            <button class="audio-download-btn" title="${t('chat.audio_download')}">${window.chatUiIconMarkup ? window.chatUiIconMarkup('download') : ''}</button>
        `;

        // Event listeners
        const playBtn = container.querySelector('.audio-play-btn');
        playBtn.addEventListener('click', () => this.togglePlay());

        const progressBar = container.querySelector('.audio-progress-bar');
        progressBar.setAttribute('aria-label', t('chat.audio_seek'));
        progressBar.addEventListener('click', (e) => this.seek(e));

        const speedBtn = container.querySelector('.audio-speed-btn');
        speedBtn.addEventListener('click', () => this.cycleSpeed());

        const downloadBtn = container.querySelector('.audio-download-btn');
        downloadBtn.addEventListener('click', () => this.download());

        // Keyboard shortcuts
        container.addEventListener('keydown', (e) => {
            if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
            if (e.target === progressBar && ['Home', 'End', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
                e.preventDefault();
                e.stopPropagation();
                if (e.key === 'Home') this.seekTo(0);
                else if (e.key === 'End') this.seekTo(this.duration);
                else if (e.key === 'ArrowUp' || e.key === 'ArrowRight') this.seekForward(1);
                else this.seekBackward(1);
            } else if (e.code === 'Space' && !e.target.closest('button')) {
                e.preventDefault();
                this.togglePlay();
            } else if (e.code === 'ArrowLeft') {
                e.preventDefault();
                this.seekBackward();
            } else if (e.code === 'ArrowRight') {
                e.preventDefault();
                this.seekForward();
            }
        });

        container.tabIndex = 0;

        return container;
    }

    togglePlay() {
        if (this.isPlaying) {
            this.pause();
        } else {
            this.play();
        }
    }

    play() {
        this.audio.play().then(() => {
            this.isPlaying = true;
            this.updatePlayButton();
            this.startProgressUpdate();
        }).catch(err => {
            console.error('Play failed:', err);
        });
    }

    pause() {
        this.audio.pause();
        this.isPlaying = false;
        this.updatePlayButton();
        this.stopProgressUpdate();
    }

    seek(e) {
        const rect = e.currentTarget.getBoundingClientRect();
        if (rect.width > 0) this.seekTo((e.clientX - rect.left) / rect.width * this.duration);
    }

    seekTo(seconds) {
        if (!this.audio || !Number.isFinite(seconds) || !(this.duration > 0)) return;
        this.currentTime = Math.max(0, Math.min(this.duration, seconds));
        this.audio.currentTime = this.currentTime;
        this.updateProgress();
        this.updateTimeDisplay();
    }

    seekForward(seconds = 10) {
        this.seekTo(this.audio.currentTime + seconds);
    }

    seekBackward(seconds = 10) {
        this.seekTo(this.audio.currentTime - seconds);
    }

    cycleSpeed() {
        const speeds = [0.5, 0.75, 1.0, 1.25, 1.5, 2.0];
        const currentIndex = speeds.indexOf(this.playbackRate);
        const nextIndex = (currentIndex + 1) % speeds.length;
        
        this.playbackRate = speeds[nextIndex];
        this.audio.playbackRate = this.playbackRate;
        
        const speedBtn = this.element.querySelector('.audio-speed-btn');
        speedBtn.textContent = this.playbackRate.toFixed(2).replace('.00', '') + 'x';
    }

    startProgressUpdate() {
        this.stopProgressUpdate();
        this.progressInterval = setInterval(() => {
            this.currentTime = this.audio.currentTime;
            this.updateProgress();
            this.updateTimeDisplay();
        }, 100);
    }

    stopProgressUpdate() {
        if (this.progressInterval) {
            clearInterval(this.progressInterval);
            this.progressInterval = null;
        }
    }

    updateProgress() {
        const slider = this.element.querySelector('.audio-progress-bar');
        if (slider) {
            slider.setAttribute('aria-disabled', String(!(this.duration > 0)));
            slider.setAttribute('aria-valuemax', String(this.duration));
            slider.setAttribute('aria-valuenow', String(Math.min(this.duration, this.currentTime)));
            slider.setAttribute('aria-valuetext', t('chat.audio_position', {
                current: this.formatTime(this.currentTime), total: this.formatTime(this.duration)
            }));
        }
        const percent = this.duration > 0 ? (this.currentTime / this.duration) * 100 : 0;
        const fill = this.element.querySelector('.audio-progress-fill');
        const handle = this.element.querySelector('.audio-progress-handle');
        
        if (fill) fill.style.width = percent + '%';
        if (handle) handle.style.left = percent + '%';
    }

    updateTimeDisplay() {
        const currentEl = this.element.querySelector('.audio-time .current');
        const totalEl = this.element.querySelector('.audio-time .total');
        
        if (currentEl) currentEl.textContent = this.formatTime(this.currentTime);
        if (totalEl) totalEl.textContent = this.formatTime(this.duration);
    }

    updatePlayButton() {
        const playIcon = this.element.querySelector('.play-icon');
        const pauseIcon = this.element.querySelector('.pause-icon');
        if (!playIcon || !pauseIcon) return;
        
        if (this.isPlaying) {
            playIcon.classList.add('is-hidden');
            pauseIcon.classList.remove('is-hidden');
        } else {
            playIcon.classList.remove('is-hidden');
            pauseIcon.classList.add('is-hidden');
        }
    }

    formatTime(seconds) {
        if (isNaN(seconds)) return '0:00';
        const mins = Math.floor(seconds / 60);
        const secs = Math.floor(seconds % 60);
        return `${mins}:${secs.toString().padStart(2, '0')}`;
    }

    download() {
        const a = document.createElement('a');
        a.href = this.url;
        // Let the response filename or URL preserve the actual audio format.
        a.download = '';
        a.click();
    }

    showError() {
        this.element.innerHTML = `
            <div class="audio-error">
                ${window.chatUiIconMarkup ? window.chatUiIconMarkup('error') : ''} ${t('chat.audio_failed_load')}
                <button onclick="this.parentElement.parentElement.remove()">${t('chat.audio_dismiss')}</button>
            </div>
        `;
    }

    destroy() {
        this.stopProgressUpdate();
        this.pause();
        this.audio = null;
    }
}

// Factory function for easy integration
function createAudioPlayer(url, duration) {
    const player = new ChatAudioPlayer(url, duration);
    return player.element;
}

// Export for module usage if needed
if (typeof module !== 'undefined' && module.exports) {
    module.exports = { ChatAudioPlayer, createAudioPlayer };
}
