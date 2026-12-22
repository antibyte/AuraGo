(function () {
    'use strict';
    // One animation-frame loop per Synth Studio window, plus the two read-outs of the console: the scope in the glass
    // display and the stereo meter. Feedback only; nothing here touches audio.
    const SCOPE_KEY = 'aura:synth-studio:scope', SCOPE_MODES = ['spectrum', 'scope', 'mirror'];
    const FLOOR_DB = -48, FALL = 20 / 48, PEAK_HOLD = 1200, PEAK_FALL = 20 / 48; // 20 dB per second, as in the mixer

    // add(fn, { root }) -> remove. fn({ time, dt }) runs every frame; with `root` only while that element is shown.
    // The loop stops while the document is hidden, the app is not rendered (minimised window) or nothing is registered.
    function create({ root, signal }) {
        const jobs = new Map();
        let frame = 0, last = 0, shown = true, disposed = false, observer = null;
        const idle = () => disposed || !jobs.size || !shown || document.hidden;
        const visible = el => !el || (el.isConnected && !!el.offsetParent);
        function run(time) {
            frame = 0;
            if (idle()) return;
            const tick = { time, dt: last ? Math.min(0.1, (time - last) / 1000) : 1 / 60 };
            last = time;
            for (const [fn, el] of jobs) {
                if (!visible(el)) continue;
                try { fn(tick); } catch (error) { jobs.delete(fn); console.warn('Synth Studio: a display stopped', error); }
            }
            schedule();
        }
        function schedule() { if (!frame && !idle()) frame = requestAnimationFrame(run); }
        function halt() { cancelAnimationFrame(frame); frame = 0; last = 0; }
        function dispose() { disposed = true; halt(); jobs.clear(); observer?.disconnect(); }
        if (typeof IntersectionObserver === 'function' && root) {
            observer = new IntersectionObserver(entries => {
                shown = entries[entries.length - 1].isIntersecting;
                if (shown) schedule(); else halt();
            });
            observer.observe(root);
        }
        document.addEventListener('visibilitychange', () => { if (document.hidden) halt(); else schedule(); }, { signal });
        signal?.addEventListener('abort', dispose, { once: true });
        return {
            add(fn, options) {
                jobs.set(fn, options?.root || null); schedule();
                return () => { jobs.delete(fn); if (!jobs.size) halt(); };
            },
            running: () => !!frame,
            dispose
        };
    }

    // Token colours for canvas drawings; read again after a finish change (and not in every frame).
    function colours(element) {
        const style = getComputedStyle(element), read = (name, fallback) => style.getPropertyValue(name).trim() || fallback;
        return { line: read('--ss-lcd', '#8ff5e2'), amber: read('--ss-amber', '#ffb454'), red: read('--ss-red', '#ff6355') };
    }

    // The scope of the main display. Click, Enter or Space cycle spectrum -> scope -> mirror (kept in localStorage).
    function scope(ctx, canvas) {
        let mode = 'spectrum', paint = null, width = 0, height = 0;
        try { const saved = localStorage.getItem(SCOPE_KEY); if (SCOPE_MODES.includes(saved)) mode = saved; } catch (_) {}
        const peaks = [];
        const describe = () => {
            const name = ctx.tr('analyser') + ' · ' + ctx.tr(mode === 'scope' ? 'scope_waveform' : mode === 'mirror' ? 'scope_mirror' : 'scope_spectrum');
            canvas.dataset.scopeMode = mode;
            canvas.setAttribute('aria-label', name);
            canvas.title = name + ' · ' + ctx.tr('scope_hint');
        };
        // The size comes from the observer, so no frame reads layout.
        const sizes = typeof ResizeObserver === 'function' ? new ResizeObserver(entries => {
            const box = entries[entries.length - 1].contentRect;
            width = box.width; height = box.height;
        }) : null;
        sizes?.observe(canvas);
        ctx.signal?.addEventListener('abort', () => sizes?.disconnect(), { once: true });
        function draw() {
            const g = canvas.getContext?.('2d');
            if (!g || !width || !height) return;
            const dpr = window.devicePixelRatio || 1, pixelsW = Math.round(width * dpr), pixelsH = Math.round(height * dpr);
            if (canvas.width !== pixelsW || canvas.height !== pixelsH) { canvas.width = pixelsW; canvas.height = pixelsH; }
            paint ||= colours(canvas);
            g.setTransform(dpr, 0, 0, dpr, 0, 0);
            g.clearRect(0, 0, width, height);
            g.fillStyle = g.strokeStyle = paint.line;
            if (mode === 'scope') trace(g, ctx.audio.waveform?.(160));
            else bars(g, mode === 'mirror');
            g.globalAlpha = 1;
        }
        function trace(g, wave) {
            g.globalAlpha = 0.16;
            g.fillRect(0, Math.round(height / 2), width, 1);
            const path = () => {
                g.beginPath();
                if (wave?.length) wave.forEach((v, i) => g[i ? 'lineTo' : 'moveTo'](i / (wave.length - 1) * width, height / 2 - Math.max(-1, Math.min(1, v)) * height * 0.44));
                else { g.moveTo(0, height / 2); g.lineTo(width, height / 2); }
                g.stroke();
            };
            g.lineJoin = g.lineCap = 'round';
            g.globalAlpha = 0.2; g.lineWidth = 4; path();
            g.globalAlpha = 0.95; g.lineWidth = 1.4; path();
        }
        function bars(g, mirror) {
            const count = Math.max(8, Math.floor(width / 4)), step = width / count, bar = Math.max(1, step - 1.5);
            const data = ctx.audio.spectrum?.(count), mid = Math.round(height / 2), span = mirror ? mid - 1 : height - 2;
            for (let i = 0; i < count; i++) {
                const value = data ? data[i] / 255 : 0, x = i * step, tall = Math.max(1, value * span);
                g.fillStyle = paint.line;
                g.globalAlpha = data ? 0.45 + value * 0.5 : 0.35;
                if (mirror) { g.fillRect(x, mid - tall, bar, tall * 2); continue; }
                g.fillRect(x, height - tall, bar, tall);
                peaks[i] = value >= (peaks[i] || 0) ? value : Math.max(0, peaks[i] - 0.012);
                if (peaks[i] <= 0.04) continue;
                g.globalAlpha = 0.95;
                g.fillStyle = peaks[i] > 0.86 ? paint.red : peaks[i] > 0.68 ? paint.amber : paint.line;
                g.fillRect(x, height - Math.max(2, peaks[i] * span) - 1, bar, 1);
            }
        }
        describe();
        return {
            draw,
            mode: () => mode,
            repaint() { paint = null; },
            cycle() {
                mode = SCOPE_MODES[(SCOPE_MODES.indexOf(mode) + 1) % SCOPE_MODES.length];
                try { localStorage.setItem(SCOPE_KEY, mode); } catch (_) {}
                describe();
            }
        };
    }

    // Linear peak -> 0..1 over FLOOR_DB..0 dB.
    function level(peak) {
        if (!(peak > 0)) return 0;
        return Math.max(0, Math.min(1, 1 - 20 * Math.log10(peak) / FLOOR_DB));
    }
    // Rises at once, falls FALL per second; the peak mark holds, then falls.
    function ballistics() {
        let shown = 0, peak = 0, since = 0;
        return (target, time, dt) => {
            shown = target >= shown ? target : Math.max(target, shown - FALL * dt);
            if (target >= peak) { peak = target; since = time; }
            else if (time - since > PEAK_HOLD) peak = Math.max(shown, peak - PEAK_FALL * dt);
            return [shown, peak];
        };
    }

    // The console meter: `host` holds [data-channel=left] and [data-channel=right] (class ss-meter).
    // audio.stereo() feeds it when the audio engine has it, else the mono master peak feeds both.
    function meter(ctx, host) {
        const channels = ['left', 'right'].map(name => ({ name, element: host.querySelector('[data-channel=' + name + ']'), follow: ballistics(), written: '' }));
        return ({ time, dt }) => {
            const stereo = ctx.audio.stereo?.(), mono = stereo ? 0 : ctx.audio.meter?.() || 0;
            for (const channel of channels) {
                if (!channel.element) continue;
                const [shown, peak] = channel.follow(level(stereo ? stereo[channel.name] : mono), time, dt);
                const written = shown.toFixed(3) + '/' + peak.toFixed(3);
                if (written === channel.written) continue;
                channel.written = written;
                channel.element.style.setProperty('--ss-level', shown.toFixed(3));
                channel.element.style.setProperty('--ss-peak', peak.toFixed(3));
            }
        };
    }

    window.SynthStudioTicker = { create, scope, meter, level, ballistics, SCOPE_MODES };
})();
