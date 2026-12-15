// A single owner serializes all radio commands and drains SPEC before changing mode.
(() => {
    'use strict';
    const { BurstSerialRadio } = globalThis.ESPReceiver;
    class Receiver {
        constructor(port, hooks) {
            this.port = port;
            this.hooks = hooks;
            this.radio = new BurstSerialRadio();
            this.radio.check = () => {
                if (this.aborted || hooks.denied()) throw new DOMException('Session ended', 'AbortError');
            };
            this.radio.onCaptureError = () => hooks.damage();
            this.epoch = 0;
            this.sequence = 0;
            this.lost = 0;
            this.pending = [];
        }

        async open() {
            const worker = new Worker(globalThis.AuraLazyAssets.versionedURL('/js/desktop/apps/espsdr/dsp-worker.js'));
            this.worker = worker;
            worker.onerror = () => this.failure(new Error('DSP'));
            worker.onmessage = ({ data }) => {
                const frame = this.pending.shift();
                if (data.bins && this.epoch === data.epoch && this.config) {
                    this.hooks.frame({ ...frame, ...data, config: this.config });
                }
            };
            await this.radio.connect({ port: this.port });
            this.radio.check();
            this.watchPort();
        }

        watchPort() {
            // A baud change replaces the pump. Observe the current one even while reception is paused.
            const pump = this.radio.pumping;
            pump?.then(() => {
                if (pump === this.radio.pumping && this.radio.port && !this.radio.changingBaud) this.failure(this.radio.failed);
            });
        }

        failure(error) {
            if (!this.closed && !this.aborted) this.hooks.failure(error);
        }

        configure(config) {
            this.epoch++;
            this.config = config;
            if (config && !this.closed && !this.loop) this.start();
        }

        start() {
            this.loop = this.receive().catch(error => this.failure(error)).finally(() => {
                this.loop = null;
                if (this.config && !this.closed) this.start();
            });
        }

        async receive() {
            const radio = this.radio;
            while (this.config && !this.closed) {
                const config = this.config;
                const epoch = this.epoch;
                const stale = () => epoch !== this.epoch || this.closed;
                const send = (bytes, n, header, stats) => {
                    if (stale()) return;
                    if (this.pending.length >= 24) { this.lost++; return; }
                    this.pending.push({
                        ...stats, drops: this.lost + radio.droppedCaptures + (header?.drops || 0),
                        errors: radio.spectrumCrcErrors, number: ++this.sequence
                    });
                    this.worker.postMessage({ epoch, config, bytes, n, header }, [bytes.buffer]);
                };
                if (config.spec) {
                    const continuous = radio.spectrumContinuous(config.rate, config.fft);
                    await radio.spec(config, (header, bytes, info) => {
                        const coverage = info.stats ? info.stats.coverage : 100 * header.ffts * config.fft / header.pairs;
                        send(bytes, header.n, header, {
                            elapsed: 1000 * header.pairs / config.rate, continuous,
                            coverage: continuous ? Math.min(100, coverage) : null,
                            ffts: header.ffts, hostDropped: info.hostDropped
                        });
                    }, stale);
                    if (!stale()) throw new Error('SPEC ended');
                } else {
                    while (!stale()) {
                        const frame = await radio.capture(config);
                        send(frame.bytes, frame.n, null, {
                            elapsed: frame.elapsed, throughput: frame.n / Math.max(0.01, frame.elapsed)
                        });
                    }
                }
            }
        }

        async pause() {
            this.configure(null);
            await this.loop;
        }

        close(force = false) {
            if (force) {
                this.aborted = true;
                this.radio.failed = new DOMException('Session ended', 'AbortError');
                this.radio.reader?.cancel().catch(() => {});
                this.radio.writer?.abort().catch(() => {});
                this.radio.wake?.();
            }
            if (!this.closing) {
                this.closed = true;
                this.worker?.terminate();
                this.closing = this.pause().then(() => this.radio.run(() => this.radio.close()));
            }
            return this.closing;
        }
    }
    globalThis.ESPDesktop.Receiver = Receiver;
})();
