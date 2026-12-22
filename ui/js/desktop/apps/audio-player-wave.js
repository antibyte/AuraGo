(function (rootScope) {
    'use strict';

    // Seek bar drawn from the sound itself. Two pictures lie on top of each
    // other, a quiet one and a coloured one; progress only moves the clip edge
    // of the coloured one, so playing never repaints the waveform.

    const PITCH = 3;
    const BAR = 2;
    const BASELINE = 0.66;
    const GROW_MS = 520;
    const STEP = 5;
    const BIG_STEP = 30;

    // options: { host, engine, kit, calm(), colours() -> { low, high, idle }, label }
    function create(options) {
        const { host, engine, kit } = options;
        const state = { data: null, duration: 0, time: 0, grow: 1, frame: 0, width: 0, drag: false, loop: null, closed: false };

        host.classList.add('vd-player-seek');
        host.tabIndex = 0;
        host.setAttribute('role', 'slider');
        host.setAttribute('aria-label', options.label);
        host.setAttribute('aria-valuemin', '0');
        host.innerHTML = '<canvas class="vd-player-wave"></canvas><canvas class="vd-player-wave is-played"></canvas><span class="vd-player-loop" hidden></span><span class="vd-player-head-line"></span><span class="vd-player-hover" hidden><span></span></span>';
        const [idle, played] = host.querySelectorAll('canvas');
        const loop = host.querySelector('.vd-player-loop');
        const line = host.querySelector('.vd-player-head-line');
        const hover = host.querySelector('.vd-player-hover');
        const tip = hover.firstElementChild;

        function draw() {
            const width = host.clientWidth;
            const height = host.clientHeight;
            if (width < 4 || height < 4 || state.closed) return;
            const ratio = Math.min(2, Math.max(1, rootScope.devicePixelRatio || 1));
            const count = Math.max(1, Math.floor((width + PITCH - BAR) / PITCH));
            const colours = options.colours();
            const data = state.data;
            const values = new Float32Array(count);
            const tones = new Float32Array(count);
            for (let i = 0; i < count; i++) {
                if (!data) continue;
                const from = Math.floor(i * data.points / count);
                const to = Math.max(from + 1, Math.floor((i + 1) * data.points / count));
                let peak = 0;
                let low = 0;
                let high = 0;
                for (let k = from; k < to; k++) {
                    peak = Math.max(peak, data.shape[k * 4]);
                    low += data.shape[k * 4 + 1];
                    high += data.shape[k * 4 + 2] * 0.5 + data.shape[k * 4 + 3] * 0.8;
                }
                values[i] = Math.pow(peak / 255, 1.25);
                tones[i] = Math.max(0, Math.min(1, (high / (low + high + 1) - 0.28) / 0.44));
            }
            const base = Math.round(height * BASELINE);
            [idle, played].forEach((canvas, layer) => {
                if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
                    canvas.width = Math.round(width * ratio);
                    canvas.height = Math.round(height * ratio);
                }
                const ctx = canvas.getContext('2d');
                ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
                ctx.clearRect(0, 0, width, height);
                for (let i = 0; i < count; i++) {
                    // Bars rise from the left to the right when a song is known.
                    const rise = state.grow >= 1 ? 1 : Math.max(0, Math.min(1, state.grow * 1.6 - i / count * 0.6));
                    const eased = 1 - Math.pow(1 - rise, 3);
                    const up = Math.max(1.5, values[i] * eased * (base - 2));
                    const down = Math.max(0.5, values[i] * eased * (height - base - 3));
                    const x = i * PITCH;
                    if (layer) {
                        const t = tones[i];
                        const c = [0, 1, 2].map(k => Math.round(colours.low[k] + (colours.high[k] - colours.low[k]) * t));
                        ctx.fillStyle = `rgb(${c[0]},${c[1]},${c[2]})`;
                    } else ctx.fillStyle = colours.idle;
                    ctx.globalAlpha = 1;
                    ctx.fillRect(x, base - up, BAR, up);
                    ctx.globalAlpha = 0.42;
                    ctx.fillRect(x, base + 1.5, BAR, down);
                }
            });
            state.width = width;
            place();
        }

        function grow(start) {
            state.frame = 0;
            if (state.closed) return;
            const now = performance.now();
            state.grow = Math.min(1, (now - start) / GROW_MS);
            draw();
            if (state.grow < 1) state.frame = requestAnimationFrame(() => grow(start));
        }

        function place() {
            const ratio = state.duration > 0 ? Math.min(1, state.time / state.duration) : 0;
            played.style.clipPath = `inset(0 ${((1 - ratio) * 100).toFixed(3)}% 0 0)`;
            line.style.transform = `translateX(${(ratio * state.width).toFixed(1)}px)`;
            line.hidden = !state.duration;
        }

        function ratioAt(event) {
            const rect = host.getBoundingClientRect();
            return Math.max(0, Math.min(1, (event.clientX - rect.left) / Math.max(1, rect.width)));
        }

        function showHover(event) {
            const ratio = ratioAt(event);
            hover.hidden = !state.duration;
            hover.style.transform = `translateX(${(ratio * state.width).toFixed(1)}px)`;
            tip.textContent = kit.formatTime(ratio * state.duration);
            tip.style.setProperty('--shift', (-ratio * 100).toFixed(0) + '%');
        }

        host.addEventListener('pointerdown', event => {
            if (event.button !== 0 || !state.duration) return;
            state.drag = true;
            host.setPointerCapture(event.pointerId);
            engine.seek(ratioAt(event) * state.duration);
            showHover(event);
        });
        host.addEventListener('pointermove', event => {
            showHover(event);
            if (state.drag) engine.seek(ratioAt(event) * state.duration);
        });
        const release = () => { state.drag = false; };
        host.addEventListener('pointerup', release);
        host.addEventListener('pointercancel', release);
        host.addEventListener('pointerleave', () => { hover.hidden = true; });
        host.addEventListener('keydown', event => {
            const step = { ArrowRight: STEP, ArrowUp: STEP, ArrowLeft: -STEP, ArrowDown: -STEP, PageUp: BIG_STEP, PageDown: -BIG_STEP }[event.key];
            if (step) engine.seek(engine.time + step);
            else if (event.key === 'Home') engine.seek(0);
            else if (event.key === 'End') engine.seek(state.duration);
            else return;
            event.preventDefault();
            event.stopPropagation();
        });
        const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(() => { if (host.clientWidth !== state.width) draw(); }) : null;
        if (observer) observer.observe(host);
        draw();

        return {
            // null while the song has not been analysed: an even, flat line.
            setData(data) {
                if (state.data === data) return;
                state.data = data;
                cancelAnimationFrame(state.frame);
                if (data && !options.calm()) grow(performance.now());
                else { state.grow = 1; draw(); }
            },
            setTime(time, duration) {
                const length = Number.isFinite(duration) && duration > 0 ? duration : 0;
                if (length !== state.duration) { state.duration = length; host.setAttribute('aria-valuemax', String(Math.round(length))); this.setLoop(state.loop); }
                state.time = time || 0;
                place();
                host.setAttribute('aria-valuenow', String(Math.round(state.time)));
                host.setAttribute('aria-valuetext', kit.formatTime(state.time) + ' / ' + kit.formatTime(length));
            },
            setLoop(range) {
                state.loop = range;
                loop.hidden = !range || !state.duration;
                if (loop.hidden) return;
                const from = range.a / state.duration * 100;
                loop.style.left = from.toFixed(3) + '%';
                loop.style.width = range.b ? ((range.b - range.a) / state.duration * 100).toFixed(3) + '%' : '2px';
            },
            repaint: draw,
            close() { state.closed = true; cancelAnimationFrame(state.frame); if (observer) observer.disconnect(); }
        };
    }

    rootScope.AudioPlayerWave = Object.freeze({ create });
})(window);
