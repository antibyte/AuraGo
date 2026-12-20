// Native ESPSDR window. Each window owns its transport, worker, plots and authorization lifetime.
(() => {
    'use strict';
    const E = globalThis.ESPDesktop;
    const TF = globalThis.AuraTurboFlash;
    function render(host, id, context) {
        const t = key => context.t('espsdr.' + key);
        const tf = key => context.t('turboflash.' + key);
        const events = new AbortController();
        const { signal } = events;
        const ui = E.panel(host, t, tf);
        const scope = E.scope(ui, tune, signal);
        let rx, session = 0, busy = false, ended = false, paused = false, spec = false, agc = true;
        let message = '', offsetHint = '', upgrade = false, flash, readyToConnect = false, confirm;
        let lastPrint = 0, count = 0, start = 0;
        const listen = (element, type, fn) => element.addEventListener(type, fn, { signal });
        const within = (promise, ms) => new Promise((resolve, reject) => {
            const timer = setTimeout(() => reject(new Error('Command timed out')), ms);
            promise.then(resolve, reject).finally(() => clearTimeout(timer));
        });
        const reason = transport => ended || signal.aborted ? 'unavailable'
            : TF.availability({ transport }, context.getBootstrap());
        const denied = () => reason(ui.api.value);
        const radio = () => rx?.radio;
        // DC avoidance shifts the LO by one channel step; only offer it where the shifted frequency is valid.
        const offsetFor = (tuned, rate) => {
            const r = radio();
            if (!r) return null;
            const delta = rate >= 40000000 ? 5 : 2;
            return [tuned - delta, tuned + delta].find(f => r.validFrequency(f)) ?? null;
        };
        const errorText = code => ['integrity','small','crystal','readonly','unsupported'].includes(code)
            ? t(code) : tf('error.' + code);
        const preferred = /Android/i.test(navigator.userAgent) ? 'usb' : 'serial';
        const other = preferred === 'usb' ? 'serial' : 'usb';
        ui.api.value = !reason(preferred) || reason(other) ? preferred : other;

        function config() {
            const tuned = +ui.frequency.value || 2412, rate = +ui.rate.value;
            const frequency = ui.dc.value === 'offset' ? offsetFor(tuned, rate) ?? tuned : tuned;
            return {
                tuned, frequency, rate, c5: radio()?.family === 'C5',
                dc: ui.dc.value, fft: +ui.fft.value, bits: +ui.bits.value,
                gain: +ui.gain.value, gainMode: agc ? 'HARDWARE' : 'MANUAL',
                bandwidth: +ui.band.value, spec, maxHold: ui.detector.value === 'max', rowMs: +ui.row.value
            };
        }
        function configure(preserve = false) {
            if (rx && (busy || denied())) return;
            // On-chip spectra keep their DC bins; browser-side I/Q spectra are always DC-free.
            if (!spec && ui.dc.value === 'fill') ui.dc.value = 'raw';
            const r = radio();
            const offsetOk = !!r && offsetFor(+ui.frequency.value || 2412, +ui.rate.value) !== null;
            ui.dc.querySelector('option[value="offset"]').disabled = !!r && !offsetOk;
            if (r && ui.dc.value === 'offset' && !offsetOk) {
                ui.dc.value = 'raw';
                message = offsetHint = t('offsetUnavailable');
                state();
            } else if (offsetHint && message === offsetHint) {
                message = offsetHint = '';
                state();
            }
            const c = config();
            ui.gainText.textContent = c.gain;
            ui.center.textContent = c.tuned.toFixed(3) + ' MHz';
            ui.offband.hidden = !radio()?.frequencyWarning(c.tuned);
            ui.gain.disabled = agc || !radio()?.hasGain;
            ui.agc.setAttribute('aria-pressed', agc);
            ui.manual.setAttribute('aria-pressed', !agc);
            ui.clip.hidden = true;
            ui.emptyText.textContent = t(rx ? (paused ? 'paused' : 'receiving') : 'empty');
            scope.reset(c, preserve);
            start = performance.now();
            count = lastPrint = 0;
            ui.fps.textContent = '— FPS';
            ui.speed.textContent = spec ? '— FFT' : '— kS/s';
            ui.time.textContent = '— ms';
            ui.peak.textContent = '— MHz';
            ui.crc.textContent = 'CRC —';
            ui.tips.textContent = t('tips');
            rx?.configure(paused ? null : c);
        }
        function state() {
            const r = radio(), policy = denied();
            const locked = busy || !!policy || !ui.overlay.hidden;
            ui.root.classList.toggle('is-online', !!r && !paused && !busy);
            // A command that cannot finish must never lock the window: Disconnect stays available while busy.
            ui.connect.disabled = !!policy || !ui.overlay.hidden || (busy && !r);
            ui.clear.disabled = busy || !ui.overlay.hidden;
            ui.firmware.disabled = locked;
            ui.api.disabled = busy || !!r || !ui.overlay.hidden;
            ui.controls.disabled = !r || locked;
            ui.connect.textContent = t(rx ? 'disconnect' : 'connect');
            ui.status.textContent = t(busy ? 'busy' : !r ? 'idle' : paused ? 'paused' : 'receiving');
            ui.chip.textContent = r?.deviceName || '';
            ui.chip.title = r?.firmwareVersion?.status === 'known'
                ? r.firmwareVersion.build_date + ' · ' + r.firmwareVersion.revision : '';
            ui.baud.textContent = r?.transport === 'UART' ? r.baudRate / 1e6 + ' MBaud' : r?.transport || '';
            ui.slow.hidden = !(r?.supportsBaudChange && r.baudRate > 1000000);
            ui.slow.disabled = ui.pause.disabled = !r || locked;
            ui.pause.textContent = t(paused ? 'resume' : 'pause');
            ui.gpio.hidden = !r?.gpioPins.length || !r.hasGpio;
            ui.enablePins.disabled = locked;
            for (const button of ui.pins.querySelectorAll('button')) {
                const pin = r?.gpioPins.find(p => p.pin === +button.dataset.pin);
                button.disabled = !pin || locked || !ui.enablePins.checked;
                button.setAttribute('aria-pressed', pin?.state === button.textContent);
            }
            ui.notice.textContent = policy ? errorText(policy) : message || (upgrade ? t('upgrade') : '');
            ui.notice.hidden = !ui.notice.textContent;
        }

        function frame(f) {
            scope.feed(f);
            const now = performance.now();
            count++;
            if (now - lastPrint < 175 && lastPrint) return;
            lastPrint = now;
            if (now - start > 400) {
                ui.fps.textContent = (count * 1000 / (now - start)).toFixed(1) + ' FPS';
                count = 0;
                start = now;
            }
            const c = f.config;
            const bin = globalThis.ESPReceiver.argmax(f.bins);
            const peak = c.frequency + (bin / c.fft - 0.5) * c.rate / 1e6;
            ui.peak.textContent = '▲ ' + peak.toFixed(4) + ' MHz';
            ui.time.textContent = f.elapsed.toFixed(3) + ' ms';
            ui.speed.textContent = c.spec ? f.ffts + ' FFT' : f.throughput.toFixed(1) + ' kS/s';
            ui.crc.textContent = 'CRC ' + (f.errors ? '×' + f.errors : 'OK') + ' · #' + f.number;
            ui.crc.classList.toggle('es-warn', !!(f.errors || f.drops || f.hostDropped));
            ui.tips.textContent = (f.continuous ? t('continuous') + ' · FFT ' + f.coverage.toFixed(2) + ' %' : t('gaps')) +
                (f.drops ? ' · ' + t('lost') + ' ' + f.drops : '') +
                (f.hostDropped ? ' · ' + t('lost') + ' ' + Math.round(f.hostDropped / 1024) + ' KiB' : '');
            ui.clip.hidden = !f.clipped;
        }

        async function disconnect(force, info = '') {
            const old = rx, token = ++session;
            rx = null;
            busy = !!old;
            paused = upgrade = spec = false;
            ui.enablePins.checked = false;
            ui.pins.replaceChildren();
            message = info;
            state();
            if (old) {
                const timeout = setTimeout(() => old.close(true), 6500);
                try { await old.close(force); } catch { /* The connection may already have disappeared. */ }
                finally { clearTimeout(timeout); }
            }
            if (token !== session || signal.aborted) return;
            busy = false;
            configure();
            state();
        }

        async function connect() {
            if (denied() || !ui.overlay.hidden) return;
            // Release a receiver whose command or handshake is still pending instead of waiting for it.
            if (busy) return rx ? disconnect(true) : undefined;
            if (rx) return disconnect(false);
            const token = ++session;
            busy = true;
            message = '';
            state();
            try {
                const port = await E.choose(ui.api.value);
                if (token !== session || denied()) return;
                const current = new E.Receiver(port, {
                    denied, frame: data => { if (rx === current) frame(data); },
                    damage: () => { if (rx === current) { message = t('damage'); state(); } },
                    failure: () => { if (rx === current) disconnect(true, t('failed')); }
                });
                rx = current;
                await current.open();
                if (token !== session || denied()) return;
                const r = current.radio;
                if (!r.hasGain) return disconnect(false, t('nogain'));
                agc = r.hasHardwareAgc;
                spec = !!r.canStreamSpectrum;
                E.profile(ui, r, t);
                E.limits(ui, r, spec);
                busy = false;
                configure();
                state();
                E.catalog(signal).then(manifest => {
                    if (rx !== current) return;
                    upgrade = globalThis.ESPReceiver.firmwareUpdateStatus(r.firmwareVersion, manifest).status === 'outdated';
                    state();
                }).catch(() => { if (rx === current) { message = t('integrity'); state(); } });
            } catch (error) {
                if (token !== session) return;
                const code = TF.normalizeError(error).code;
                await disconnect(true, code === 'communication' ? t('failed') : errorText(code));
            }
        }

        function tune(mhz) {
            if (!rx || busy || denied() || !Number.isFinite(mhz)) return;
            const next = radio().nearestFrequency(mhz);
            if (!radio().validFrequency(next)) return;
            ui.frequency.value = next;
            configure(true);
        }
        async function command(action) {
            if (!rx || busy || denied()) return;
            const current = rx;
            busy = true;
            state();
            try {
                await within(current.pause(), 10000);
                if (current !== rx || denied()) return;
                await action(current.radio);
                if (current !== rx) return;
                message = '';
                busy = false;
                configure(true);
                state();
            } catch {
                if (current === rx) await disconnect(true, t('failed'));
            }
        }
        listen(ui.connect, 'click', connect);
        listen(ui.api, 'change', () => { message = ''; state(); });
        listen(ui.settings, 'click', () => {
            const open = ui.root.classList.toggle('is-expanded');
            ui.settings.setAttribute('aria-expanded', open);
        });
        listen(ui.pause, 'click', () => {
            if (!rx || busy || denied()) return;
            paused = !paused;
            rx.configure(paused ? null : config());
            ui.emptyText.textContent = t(paused ? 'paused' : 'receiving');
            state();
        });
        listen(ui.clear, 'click', () => configure());
        listen(ui.low, 'click', () => tune(2442));
        listen(ui.high, 'click', () => tune(5500));
        listen(ui.frequency, 'change', () => {
            if (!rx) return;
            if (!ui.frequency.value || !radio().validFrequency(+ui.frequency.value)) {
                ui.frequency.value = radio().nearestFrequency(+ui.frequency.value || 2412);
            }
            configure();
        });
        for (const key of ['dc','gain','band','rate','fft','row','detector','bits']) {
            listen(ui[key], 'change', () => {
                if (!rx || busy) return;
                if (key === 'rate') E.limits(ui, radio(), spec);
                configure();
            });
        }
        listen(ui.gain, 'input', () => { ui.gainText.textContent = ui.gain.value; });
        for (const key of ['spec','iq','manual','agc']) {
            listen(ui[key], 'click', () => {
                if (!rx || busy) return;
                if (key === 'spec' || key === 'iq') {
                    spec = key === 'spec' && radio().canStreamSpectrum;
                    E.limits(ui, radio(), spec);
                } else agc = key === 'agc';
                configure();
            });
        }
        for (const key of ['floor','range','channels','hold','auto']) {
            listen(ui[key], 'input', () => {
                if (key === 'floor' || key === 'range') ui.auto.checked = false;
                scope.draw(true);
            });
        }
        listen(ui.enablePins, 'change', state);
        listen(ui.pins, 'click', event => {
            const button = event.target.closest('button[data-pin]');
            if (!button || button.disabled || !ui.enablePins.checked) return;
            command(r => r.setGpio(+button.dataset.pin, button.textContent));
        });
        listen(ui.slow, 'click', () => command(async r => {
            await r.setBaudRate(1000000);
            if (r !== radio() || denied()) return;
            rx.watchPort();
            ui.enablePins.checked = false;
            spec &&= !!r.canStreamSpectrum;
            E.limits(ui, r, spec);
        }));

        function dismiss() {
            ui.overlay.hidden = true;
            ui.root.querySelector('.es-body').inert = ui.root.querySelector('.es-bar').inert = false;
            confirm = null;
            readyToConnect = false;
            state();
            ui.firmware.focus();
        }
        listen(ui.firmware, 'click', async () => {
            if (busy || denied()) return;
            await disconnect(false);
            if (signal.aborted || denied() || busy || rx) return;
            ui.overlay.hidden = false;
            ui.root.querySelector('.es-body').inert = ui.root.querySelector('.es-bar').inert = true;
            ui.version.textContent = ui.api.selectedOptions[0].textContent;
            ui.review.hidden = ui.progress.hidden = true;
            ui.next.disabled = false;
            ui.next.textContent = tf('choose');
            ui.cancel.textContent = tf('cancel');
            ui.cancel.disabled = false;
            ui.flashStatus.textContent = '';
            state();
            ui.next.focus();
        });
        function cancel() {
            // Stopping a write in flight can leave an incomplete image; only offer cancellation before it starts.
            if (flash && ui.cancel.disabled) return;
            if (flash) flash.abort(new TF.FlashError('cancelled'));
            else dismiss();
        }
        listen(ui.cancel, 'click', cancel);
        listen(ui.overlay, 'keydown', event => {
            if (event.key === 'Escape') { event.stopPropagation(); cancel(); }
            if (event.key === 'Tab') {
                event.preventDefault();
                const buttons = [ui.consent, ui.cancel, ui.next].filter(el => !el.disabled && el.getClientRects().length);
                const index = buttons.indexOf(document.activeElement);
                const next = index < 0 ? (event.shiftKey ? buttons.length - 1 : 0)
                    : (index + (event.shiftKey ? -1 : 1) + buttons.length) % buttons.length;
                buttons[next]?.focus();
            }
        });
        listen(ui.consent, 'change', () => { ui.next.disabled = !ui.consent.checked; });
        listen(ui.next, 'click', async () => {
            if (denied()) return;
            if (confirm && ui.consent.checked) {
                ui.next.disabled = ui.consent.disabled = true;
                const accept = confirm;
                confirm = null;
                accept(true);
                return;
            }
            if (flash) return;
            if (readyToConnect) { dismiss(); return connect(); }
            const controller = new AbortController();
            flash = controller;
            const stop = code => controller.abort(new TF.FlashError(code));
            const abort = controller.signal;
            ui.next.disabled = true;
            ui.review.hidden = ui.progress.hidden = true;
            ui.flashStatus.textContent = tf('choose');
            try {
                const port = await TF.bounded(() => E.choose(ui.api.value), abort, 90000);
                TF.check(abort);
                await E.install(port, ui.api.value, {
                    signal: abort, stop, authorize: denied,
                    progress(stage, done, total) {
                        ui.flashStatus.textContent = tf('stage.' + stage);
                        ui.progress.hidden = !total;
                        if (total) ui.progress.value = done / total;
                        if (stage === 'write') ui.cancel.disabled = true;
                    },
                    consent(variant, size) {
                        ui.review.hidden = false;
                        ui.version.textContent = variant.chip + ' · ' + size + ' MB · ' + variant.build_date + ' · ' + variant.version.slice(0, 9);
                        ui.images.replaceChildren(...variant.parts.map(part => {
                            const li = document.createElement('li');
                            li.textContent = part.name + ' · 0x' + part.offset.toString(16) + ' · ' + Math.ceil(part.size / 1024) + ' KiB';
                            return li;
                        }));
                        ui.consent.checked = ui.consent.disabled = false;
                        ui.consent.focus();
                        ui.next.textContent = tf('start');
                        ui.flashStatus.textContent = t('review');
                        return new Promise(resolve => { confirm = resolve; });
                    }
                });
                readyToConnect = true;
                ui.flashStatus.textContent = tf('result.ok');
            } catch (error) {
                readyToConnect = !!error.verified;
                ui.flashStatus.textContent = error.verified ? tf('result.reset') : error.modified ? tf('result.interrupted')
                    : errorText(TF.normalizeError(error).code);
            } finally {
                controller.abort();
                flash = confirm = null;
                ui.review.hidden = ui.progress.hidden = true;
                ui.next.textContent = readyToConnect ? t('connect') : tf('choose');
                ui.cancel.textContent = t('close');
                ui.cancel.disabled = false;
                ui.next.disabled = !!denied();
                if (!ui.overlay.hidden) ui.cancel.focus();
            }
        });

        function revoke() {
            flash?.abort(new TF.FlashError('cancelled'));
            // Keep the result visible after revocation if a write may have been interrupted.
            if (!ui.overlay.hidden && (!flash || ended || signal.aborted)) dismiss();
            disconnect(true);
        }
        listen(document, 'aurago:desktop-policy', () => {
            if (denied()) revoke();
            state();
        });
        listen(document, 'aurago:auth-ended', () => { ended = true; revoke(); });
        listen(window, 'pagehide', revoke);
        for (const api of [navigator.usb, navigator.serial]) if (api) {
            listen(api, 'disconnect', event => {
                if (rx && (event.device || event.port || event.target) === (rx.port.device || rx.port)) {
                    disconnect(true, tf('error.disconnected'));
                }
            });
        }
        context.registerWindowCleanup(id, () => {
            events.abort();
            revoke();
        });
        configure();
        state();
    }
    globalThis.ESPSDRApp = { render };
})();
