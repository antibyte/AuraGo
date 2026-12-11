/* Live Speech FX - audio-reactive background canvas for the desktop Live Speech
 * app. Everything is drawn on one transparent canvas behind the (glass) panel:
 * drifting aurora blobs tinted by session state, a rotating radial voice halo
 * with a pulsing orb, an oscilloscope ribbon built from the real microphone
 * waveform, and a full-width spectrum equalizer along the bottom edge with
 * peak-hold caps. Speech onset sends out a ripple and a few particles.
 *
 * Data sources, all local-only visualisation taps that never feed audio
 * anywhere:
 * - microphone spectrum/waveform through the runtime taps
 *   `getInputSpectrum(target)` / `getInputWaveform(target)` (audio gate
 *   analyser for the browser mic, rolling frame buffer for every input);
 * - microphone RMS through the runtime `level` event as a fallback shape
 *   when no tap has data yet (idle window, external headset spectrum);
 * - assistant output through the adapter taps `getOutputLevel()` /
 *   `getOutputSpectrum()`.
 * The FX stay decorative: they never drive the persona avatar (its mouth is
 * fed by the output taps in avatar.js only). */
(function () {
    'use strict';

    const TAU = Math.PI * 2;
    const BARS = 64;
    const RING_SEGMENTS = 72;
    const WAVE_SAMPLES = 1024;
    const WAVE_COLUMNS = 96;
    const MAX_PARTICLES = 120;
    const MAX_RIPPLES = 6;
    const DPR_CAP = 1.5;

    // State hue overrides; -1 means "use the desktop accent hue".
    const STATE_HUES = {
        idle: -1,
        connecting: 38,
        listening: -1,
        speaking: 222,
        executing: 26,
        parked: 212,
        reconnecting: 38,
        error: 4
    };

    function clamp01(value) {
        return value < 0 ? 0 : value > 1 ? 1 : value;
    }

    function lerp(a, b, t) {
        return a + (b - a) * t;
    }

    function rgbHue(r, g, b) {
        const max = Math.max(r, g, b);
        const min = Math.min(r, g, b);
        if (max === min) return 168;
        const d = max - min;
        let hue;
        if (max === r) hue = ((g - b) / d) % 6;
        else if (max === g) hue = (b - r) / d + 2;
        else hue = (r - g) / d + 4;
        hue *= 60;
        return hue < 0 ? hue + 360 : hue;
    }

    function parseColor(raw) {
        const text = String(raw || '').trim();
        const hex = /^#([0-9a-f]{6})$/i.exec(text);
        if (hex) {
            const value = parseInt(hex[1], 16);
            return { r: (value >> 16) & 255, g: (value >> 8) & 255, b: value & 255 };
        }
        const rgb = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(text);
        if (rgb) return { r: Number(rgb[1]), g: Number(rgb[2]), b: Number(rgb[3]) };
        return null;
    }

    function luminance(color) {
        return (0.2126 * color.r + 0.7152 * color.g + 0.0722 * color.b) / 255;
    }

    function accentHueFor(el) {
        try {
            const color = parseColor(getComputedStyle(el).getPropertyValue('--vd-accent'));
            if (color) return Math.round(rgbHue(color.r, color.g, color.b));
        } catch (_) { }
        return 168;
    }

    // lightSurface tells the painter whether the window surface is a light
    // theme surface, so glow colours stay visible there instead of washing
    // out additively. The canvas itself stays transparent; the themed app
    // background from CSS shows through.
    function surfaceIsLight(el) {
        try {
            const styles = getComputedStyle(el);
            const color = parseColor(styles.getPropertyValue('--vd-mat-canvas')) ||
                parseColor(styles.getPropertyValue('--vd-theme-app-bg')) ||
                parseColor(styles.getPropertyValue('--vd-surface'));
            if (color) return luminance(color) > 0.55;
        } catch (_) { }
        return false;
    }

    function create(options) {
        const canvas = options && options.canvas;
        const runtime = options && options.runtime;
        const ctx = canvas && canvas.getContext ? canvas.getContext('2d') : null;
        if (!canvas || !ctx || !runtime) {
            return { setEnabled: function () { }, dispose: function () { } };
        }

        const reducedMotion = typeof window.matchMedia === 'function' &&
            window.matchMedia('(prefers-reduced-motion: reduce)').matches;

        let accentHue = accentHueFor(canvas);
        let lightSurface = surfaceIsLight(canvas);

        let disposed = false;
        let enabled = options.enabled !== false;
        let raf = 0;
        let running = false;
        let inView = true;
        let width = 0;
        let height = 0;
        let lastTime = 0;
        let clock = 0;

        let state = runtime.state || 'idle';
        let muted = !!runtime.muted;
        let speechNow = false;
        let prevSpeech = false;
        let inTarget = 0;
        let inLevel = 0;
        let outTargetLevel = 0;
        let outLevel = 0;
        let errorFlash = 0;
        let hueCur = accentHue;
        let speakingWeight = 0;
        let ringAngle = 0;
        let hasMicSpectrum = false;
        let hasMicWave = false;
        let hasOutSpectrum = false;

        const micSpecIn = new Uint8Array(BARS);
        const micSpec = new Float32Array(BARS);
        const outSpecIn = new Uint8Array(BARS);
        const outSpec = new Float32Array(BARS);
        const bars = new Float32Array(BARS);
        const barPeaks = new Float32Array(BARS);
        const barPeakHold = new Float32Array(BARS);
        const segLevels = new Float32Array(RING_SEGMENTS);
        const waveBuf = new Float32Array(WAVE_SAMPLES);
        const waveMids = new Float32Array(WAVE_COLUMNS);
        const particles = [];
        for (let i = 0; i < MAX_PARTICLES; i += 1) {
            particles.push({ x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 1, size: 1, hue: 168 });
        }
        const ripples = [];
        for (let i = 0; i < MAX_RIPPLES; i += 1) ripples.push({ radius: 0, alpha: 0 });
        const blobs = [
            { ang: 0.4, dist: 0.30, speed: 0.11, size: 0.52, hueShift: 0, phase: 0.0 },
            { ang: 2.5, dist: 0.38, speed: -0.08, size: 0.62, hueShift: 24, phase: 1.7 },
            { ang: 4.2, dist: 0.26, speed: 0.14, size: 0.45, hueShift: -18, phase: 3.1 },
            { ang: 5.6, dist: 0.44, speed: -0.05, size: 0.70, hueShift: 40, phase: 4.6 },
            { ang: 1.4, dist: 0.52, speed: 0.06, size: 0.38, hueShift: -34, phase: 5.9 }
        ];

        function hueFor(current) {
            const mapped = STATE_HUES[current];
            return mapped == null || mapped === -1 ? accentHue : mapped;
        }

        function stepHue(dt) {
            const target = hueFor(state);
            let delta = ((target - hueCur) % 360 + 540) % 360 - 180;
            hueCur = (hueCur + delta * Math.min(1, dt * 3.2) + 360) % 360;
        }

        function readOutputLevel() {
            const adapter = runtime.adapter;
            if (!adapter) return null;
            if (typeof adapter.getOutputLevel === 'function') return clamp01(adapter.getOutputLevel());
            const player = adapter.player;
            if (player && typeof player.getOutputLevel === 'function') return clamp01(player.getOutputLevel());
            return null;
        }

        function readOutputSpectrum() {
            const adapter = runtime.adapter;
            if (!adapter) return false;
            try {
                if (typeof adapter.getOutputSpectrum === 'function') return adapter.getOutputSpectrum(outSpecIn) === true;
                const player = adapter.player;
                if (player && typeof player.getOutputSpectrum === 'function') return player.getOutputSpectrum(outSpecIn) === true;
            } catch (_) { }
            return false;
        }

        function readInputSpectrum() {
            if (muted) return false;
            try {
                if (typeof runtime.getInputSpectrum === 'function') return runtime.getInputSpectrum(micSpecIn) === true;
                const gate = runtime.audioGate;
                if (gate && typeof gate.getInputSpectrum === 'function') return gate.getInputSpectrum(micSpecIn) === true;
            } catch (_) { }
            return false;
        }

        function readInputWaveform() {
            if (muted) return false;
            try {
                if (typeof runtime.getInputWaveform === 'function') return runtime.getInputWaveform(waveBuf) === true;
                const gate = runtime.audioGate;
                if (gate && typeof gate.getInputWaveform === 'function') return gate.getInputWaveform(waveBuf) === true;
            } catch (_) { }
            return false;
        }

        function spawnParticle(cx, cy, radius, hue) {
            for (let i = 0; i < particles.length; i += 1) {
                const p = particles[i];
                if (p.life > 0) continue;
                const ang = Math.random() * TAU;
                const speed = 24 + Math.random() * 60;
                p.x = cx + Math.cos(ang) * radius;
                p.y = cy + Math.sin(ang) * radius;
                p.vx = Math.cos(ang) * speed;
                p.vy = Math.sin(ang) * speed - 12;
                p.maxLife = 0.6 + Math.random() * 0.6;
                p.life = p.maxLife;
                p.size = 1 + Math.random() * 1.8;
                p.hue = hue;
                return;
            }
        }

        function spawnRipple(cx, cy) {
            for (let i = 0; i < ripples.length; i += 1) {
                if (ripples[i].alpha > 0) continue;
                ripples[i].radius = Math.min(width, height) * 0.12;
                ripples[i].alpha = 0.55;
                ripples[i].x = cx;
                ripples[i].y = cy;
                return;
            }
        }

        function resize() {
            const rect = canvas.getBoundingClientRect();
            const dpr = Math.min(DPR_CAP, window.devicePixelRatio || 1);
            width = Math.max(1, rect.width);
            height = Math.max(1, rect.height);
            canvas.width = Math.round(width * dpr);
            canvas.height = Math.round(height * dpr);
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            if (reducedMotion) drawStatic();
        }

        function refreshSurface() {
            accentHue = accentHueFor(canvas);
            lightSurface = surfaceIsLight(canvas);
            if (reducedMotion) drawStatic();
        }

        function blobLightness() {
            return lightSurface ? 50 : 56;
        }

        function drawBlobs(hue, energy) {
            const cx = width / 2;
            const cy = height * 0.44;
            const base = Math.min(width, height);
            for (let i = 0; i < blobs.length; i += 1) {
                const blob = blobs[i];
                const bx = cx + Math.cos(blob.ang + blob.phase) * blob.dist * width * 0.5;
                const by = cy + Math.sin(blob.ang * 0.9 + blob.phase) * blob.dist * height * 0.5;
                const radius = Math.max(20, blob.size * base * 0.8);
                const alpha = 0.1 + energy * 0.2;
                const gradient = ctx.createRadialGradient(bx, by, 0, bx, by, radius);
                gradient.addColorStop(0, 'hsla(' + (hue + blob.hueShift) + ',72%,' + blobLightness() + '%,' + alpha + ')');
                gradient.addColorStop(1, 'hsla(' + (hue + blob.hueShift) + ',72%,' + blobLightness() + '%,0)');
                ctx.fillStyle = gradient;
                ctx.fillRect(bx - radius, by - radius, radius * 2, radius * 2);
            }
        }

        function drawHalo(cx, cy, base, hue) {
            const ringRadius = base * 0.36;
            const pulse = state === 'speaking'
                ? outLevel
                : clamp01(inLevel * 0.9 + (speechNow ? 0.18 : 0));
            const breathe = state === 'idle' ? 0.02 * Math.sin(clock * 1.4) : 0;

            ctx.lineWidth = 1;
            ctx.strokeStyle = 'hsla(' + hue + ',70%,' + (lightSurface ? 42 : 62) + '%,0.20)';
            ctx.beginPath();
            ctx.arc(cx, cy, ringRadius, 0, TAU);
            ctx.stroke();

            ctx.setLineDash([2, 7]);
            ctx.lineDashOffset = clock * 6;
            ctx.strokeStyle = 'hsla(' + hue + ',70%,' + (lightSurface ? 45 : 64) + '%,0.16)';
            ctx.beginPath();
            ctx.arc(cx, cy, ringRadius * 1.16, 0, TAU);
            ctx.stroke();
            ctx.setLineDash([]);

            ctx.lineCap = 'round';
            ctx.lineWidth = Math.max(2, ringRadius * 0.026);
            for (let i = 0; i < RING_SEGMENTS; i += 1) {
                const level = segLevels[i];
                if (level < 0.015) continue;
                const ang = ringAngle + (i / RING_SEGMENTS) * TAU - Math.PI / 2;
                const inner = ringRadius * 0.98;
                const outer = inner + 3 + level * ringRadius * 0.5;
                const cos = Math.cos(ang);
                const sin = Math.sin(ang);
                ctx.strokeStyle = 'hsla(' + hue + ',82%,' + (lightSurface ? 46 : 66) + '%,' + (0.3 + level * 0.65) + ')';
                ctx.beginPath();
                ctx.moveTo(cx + cos * inner, cy + sin * inner);
                ctx.lineTo(cx + cos * outer, cy + sin * outer);
                ctx.stroke();
            }

            for (let i = 0; i < ripples.length; i += 1) {
                const ripple = ripples[i];
                if (ripple.alpha <= 0) continue;
                ctx.lineWidth = 1.6;
                ctx.strokeStyle = 'hsla(' + hue + ',82%,' + (lightSurface ? 48 : 66) + '%,' + (ripple.alpha * 0.5) + ')';
                ctx.beginPath();
                ctx.arc(ripple.x || cx, ripple.y || cy, ripple.radius, 0, TAU);
                ctx.stroke();
            }

            const orbRadius = base * 0.105 * (1 + breathe + pulse * 0.5);
            if (orbRadius >= 2) {
                const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, orbRadius * 2.6);
                const sat = lightSurface ? 72 : 82;
                const lit = lightSurface ? 54 : 60;
                glow.addColorStop(0, 'hsla(' + hue + ',' + sat + '%,' + (lit + 16) + '%,' + (0.62 + pulse * 0.38) + ')');
                glow.addColorStop(0.45, 'hsla(' + hue + ',' + sat + '%,' + lit + '%,' + (0.28 + pulse * 0.32) + ')');
                glow.addColorStop(1, 'hsla(' + hue + ',' + sat + '%,' + lit + '%,0)');
                ctx.fillStyle = glow;
                ctx.beginPath();
                ctx.arc(cx, cy, orbRadius * 2.6, 0, TAU);
                ctx.fill();
                ctx.fillStyle = 'hsla(' + hue + ',' + Math.min(90, sat + 8) + '%,' + (lit + 18) + '%,' + (0.45 + pulse * 0.45) + ')';
                ctx.beginPath();
                ctx.arc(cx, cy, orbRadius, 0, TAU);
                ctx.fill();
            }

            if (speakingWeight > 0.04) {
                const ticks = 48;
                ctx.lineWidth = Math.max(1.4, base * 0.012);
                for (let i = 0; i < ticks; i += 1) {
                    const value = outSpec[Math.floor(i * BARS / ticks)];
                    if (value < 0.03) continue;
                    const ang = (i / ticks) * TAU - Math.PI / 2;
                    const inner = orbRadius + 10;
                    const outer = inner + 3 + value * base * 0.14;
                    const cos = Math.cos(ang);
                    const sin = Math.sin(ang);
                    ctx.strokeStyle = 'hsla(' + hueFor('speaking') + ',80%,' + (lightSurface ? 50 : 66) + '%,' + ((0.14 + value * 0.7) * speakingWeight) + ')';
                    ctx.beginPath();
                    ctx.moveTo(cx + cos * inner, cy + sin * inner);
                    ctx.lineTo(cx + cos * outer, cy + sin * outer);
                    ctx.stroke();
                }
            }

            if (state === 'executing' || state === 'connecting' || state === 'reconnecting') {
                ctx.lineWidth = Math.max(2, base * 0.014);
                ctx.lineCap = 'round';
                ctx.strokeStyle = 'hsla(' + hue + ',84%,' + (lightSurface ? 48 : 64) + '%,0.7)';
                ctx.setLineDash([base * 0.32, base * 0.2]);
                ctx.lineDashOffset = -clock * base * 0.5;
                ctx.beginPath();
                ctx.arc(cx, cy, orbRadius + base * 0.07, 0, TAU);
                ctx.stroke();
                ctx.setLineDash([]);
            }
        }

        // The oscilloscope ribbon near the bottom edge. With real samples it
        // draws a min/max envelope per column, which reads like a sound wave;
        // without a tap it falls back to a gentle sine shaped by mic RMS so
        // the idle window still breathes.
        function drawWaveRibbon(hue, energy) {
            const y = height * 0.8;
            const amplitude = Math.max(14, Math.min(height * 0.12, 84));
            const left = width * 0.04;
            const span = width * 0.92;
            const gradient = ctx.createLinearGradient(left, 0, left + span, 0);
            gradient.addColorStop(0, 'hsla(' + hue + ',80%,' + (lightSurface ? 46 : 64) + '%,0.85)');
            gradient.addColorStop(0.5, 'hsla(' + ((hue + 26) % 360) + ',84%,' + (lightSurface ? 50 : 68) + '%,0.95)');
            gradient.addColorStop(1, 'hsla(' + ((hue + 52) % 360) + ',80%,' + (lightSurface ? 46 : 64) + '%,0.85)');

            ctx.lineCap = 'round';
            const passes = [
                { w: Math.max(4, amplitude * 0.09), a: 0.10 + energy * 0.10 },
                { w: 2, a: 0.45 + energy * 0.4 }
            ];
            for (let p = 0; p < passes.length; p += 1) {
                ctx.lineWidth = passes[p].w;
                ctx.strokeStyle = gradient;
                ctx.globalAlpha = passes[p].a;
                ctx.beginPath();
                if (hasMicWave && !muted) {
                    for (let c = 0; c < WAVE_COLUMNS; c += 1) {
                        const start = Math.floor(c * WAVE_SAMPLES / WAVE_COLUMNS);
                        const end = Math.max(start + 1, Math.floor((c + 1) * WAVE_SAMPLES / WAVE_COLUMNS));
                        let lo = 1;
                        let hi = -1;
                        for (let s = start; s < end && s < WAVE_SAMPLES; s += 1) {
                            const v = waveBuf[s];
                            if (v < lo) lo = v;
                            if (v > hi) hi = v;
                        }
                        if (hi < lo) { lo = 0; hi = 0; }
                        waveMids[c] = (hi + lo) / 2;
                        const x = left + span * c / (WAVE_COLUMNS - 1);
                        const scale = amplitude * (0.55 + energy * 0.65);
                        ctx.moveTo(x, y - hi * scale);
                        ctx.lineTo(x, y - lo * scale);
                    }
                } else {
                    for (let c = 0; c <= WAVE_COLUMNS; c += 1) {
                        const x = left + span * c / WAVE_COLUMNS;
                        const phase = c / WAVE_COLUMNS * Math.PI * 6 - clock * 2.2;
                        const idle = 0.05 * Math.sin(phase * 0.7 + clock * 0.9);
                        const shaped = inLevel * (0.4 + 0.6 * Math.sin(c * 0.55 + clock * 6) * Math.sin(c * 0.13 - clock * 3));
                        const v = (idle + shaped) * amplitude * 2.2;
                        if (c === 0) ctx.moveTo(x, y - v);
                        else ctx.lineTo(x, y - v);
                    }
                }
                ctx.stroke();
            }
            if (hasMicWave && !muted) {
                // Bright core line through the envelope midpoints, so the
                // actual waveform shape stays readable over the soft passes.
                const scale = amplitude * (0.55 + energy * 0.65);
                ctx.lineWidth = 1.6;
                ctx.strokeStyle = gradient;
                ctx.globalAlpha = 0.95;
                ctx.beginPath();
                for (let c = 0; c < WAVE_COLUMNS; c += 1) {
                    const x = left + span * c / (WAVE_COLUMNS - 1);
                    const yy = y - waveMids[c] * scale;
                    if (c === 0) ctx.moveTo(x, yy);
                    else ctx.lineTo(x, yy);
                }
                ctx.stroke();
            }
            ctx.globalAlpha = 1;
        }

        // Full-width spectrum equalizer growing from the bottom edge, with a
        // glowing baseline and peak-hold caps. The bars blend microphone and
        // assistant-output spectra by speakingWeight.
        function drawBottomBars(hue) {
            const inset = Math.max(8, width * 0.02);
            const span = width - inset * 2;
            const gap = Math.max(2, span * 0.004);
            const barW = (span - gap * (BARS - 1)) / BARS;
            const maxH = height * 0.3;
            const gradient = ctx.createLinearGradient(0, height - maxH, 0, height);
            gradient.addColorStop(0, 'hsla(' + ((hue + 40) % 360) + ',82%,' + (lightSurface ? 54 : 68) + '%,0.05)');
            gradient.addColorStop(0.65, 'hsla(' + hue + ',82%,' + (lightSurface ? 50 : 62) + '%,0.52)');
            gradient.addColorStop(1, 'hsla(' + hue + ',86%,' + (lightSurface ? 44 : 56) + '%,0.85)');

            ctx.fillStyle = gradient;
            for (let i = 0; i < BARS; i += 1) {
                const h = 2 + bars[i] * maxH;
                const x = inset + i * (barW + gap);
                if (typeof ctx.roundRect === 'function') {
                    ctx.beginPath();
                    ctx.roundRect(x, height - h, barW, h, Math.min(barW / 2, 3));
                    ctx.fill();
                } else {
                    ctx.fillRect(x, height - h, barW, h);
                }
            }

            ctx.fillStyle = 'hsla(' + hue + ',88%,' + (lightSurface ? 42 : 68) + '%,0.9)';
            for (let i = 0; i < BARS; i += 1) {
                if (barPeaks[i] < 0.04) continue;
                const x = inset + i * (barW + gap);
                ctx.fillRect(x, height - 2 - barPeaks[i] * maxH, barW, 2);
            }

            ctx.fillStyle = 'hsla(' + hue + ',84%,' + (lightSurface ? 44 : 64) + '%,0.55)';
            ctx.fillRect(inset, height - 1.5, span, 1.5);
        }

        function updateParticles(dt) {
            for (let i = 0; i < particles.length; i += 1) {
                const p = particles[i];
                if (p.life <= 0) continue;
                p.life -= dt;
                p.x += p.vx * dt;
                p.y += p.vy * dt;
                p.vy -= dt * 14;
            }
        }

        function drawParticles() {
            if (!lightSurface) ctx.globalCompositeOperation = 'lighter';
            for (let i = 0; i < particles.length; i += 1) {
                const p = particles[i];
                if (p.life <= 0) continue;
                const fade = p.life / p.maxLife;
                ctx.fillStyle = 'hsla(' + p.hue + ',82%,' + (lightSurface ? 48 : 68) + '%,' + (fade * 0.8) + ')';
                ctx.beginPath();
                ctx.arc(p.x, p.y, p.size * (0.6 + fade * 0.6), 0, TAU);
                ctx.fill();
            }
            ctx.globalCompositeOperation = 'source-over';
        }

        function smoothSpectrum(current, target, dt) {
            const base = target > current ? dt * 30 : dt * 7;
            return current + (target - current) * Math.min(1, base);
        }

        function update(dt) {
            clock += dt;
            stepHue(dt);
            for (let i = 0; i < blobs.length; i += 1) blobs[i].ang += blobs[i].speed * dt;

            if (state === 'idle' || state === 'error') inTarget = 0;
            inLevel += (inTarget - inLevel) * Math.min(1, dt * 20);
            if (inLevel < 0.004 && inTarget === 0) inLevel = 0;

            let nextOut = readOutputLevel();
            if (nextOut == null) {
                // No provider tap available: gentle synthetic pulse while speaking.
                nextOut = state === 'speaking' ? 0.4 + 0.28 * Math.sin(clock * 7) : 0;
            }
            outTargetLevel = nextOut;
            outLevel += (nextOut - outLevel) * Math.min(1, dt * 16);
            if (outLevel < 0.004 && nextOut === 0) outLevel = 0;

            const speakingGoal = state === 'speaking' && outLevel > 0.015 ? 1 : 0;
            speakingWeight += (speakingGoal - speakingWeight) * Math.min(1, dt * 5);
            if (Math.abs(speakingWeight - speakingGoal) < 0.01) speakingWeight = speakingGoal;

            hasMicSpectrum = readInputSpectrum();
            hasOutSpectrum = readOutputSpectrum();
            hasMicWave = readInputWaveform();

            for (let i = 0; i < BARS; i += 1) {
                let micTarget;
                if (hasMicSpectrum) {
                    micTarget = micSpecIn[i] / 255;
                } else if (muted || state === 'idle' || state === 'error') {
                    micTarget = 0;
                } else {
                    const noise = 0.5 + 0.5 * Math.sin(i * 0.7 + clock * 5.2) * Math.sin(i * 0.23 - clock * 3.1);
                    micTarget = inLevel * (0.3 + 0.7 * noise);
                }
                micSpec[i] = smoothSpectrum(micSpec[i], micTarget, dt);

                let outTarget;
                if (hasOutSpectrum) outTarget = outSpecIn[i] / 255;
                else if (state === 'speaking') outTarget = clamp01(outTargetLevel * (0.55 + 0.45 * Math.sin(i * 0.6 + clock * 7)));
                else outTarget = 0;
                outSpec[i] = smoothSpectrum(outSpec[i], outTarget, dt);

                bars[i] = clamp01(micSpec[i] * (1 - speakingWeight) + outSpec[i] * speakingWeight);
                if (bars[i] > barPeaks[i]) {
                    barPeaks[i] = bars[i];
                    barPeakHold[i] = 0.35;
                } else if (barPeakHold[i] > 0) {
                    barPeakHold[i] -= dt;
                } else {
                    barPeaks[i] = Math.max(bars[i], barPeaks[i] - dt * 0.45);
                }
            }

            const energy = clamp01(Math.max(inLevel, outLevel));
            ringAngle += dt * (0.04 + energy * 0.25);
            for (let i = 0; i < RING_SEGMENTS; i += 1) {
                const barValue = bars[Math.floor(i * BARS / RING_SEGMENTS)];
                const noise = 0.75 + 0.25 * Math.sin(i * 0.9 + clock * 4);
                const target = (hasMicSpectrum || hasOutSpectrum)
                    ? barValue * noise
                    : Math.max(barValue * noise, (state === 'idle' ? 0.02 : 0) * (0.5 + 0.5 * Math.sin(i * 0.4 + clock * 1.6)));
                segLevels[i] += (target - segLevels[i]) * Math.min(1, dt * 18);
            }

            const cx = width / 2;
            const cy = height * 0.44;
            if (speechNow && !prevSpeech) {
                spawnRipple(cx, cy);
                for (let i = 0; i < 8; i += 1) {
                    spawnParticle(cx, cy, Math.min(width, height) * 0.3, hueCur);
                }
            }
            prevSpeech = speechNow;
            if (outLevel > 0.45 && Math.random() < dt * 7) {
                spawnParticle(cx, cy, Math.min(width, height) * 0.2, hueFor('speaking'));
            }
            if (inLevel > 0.5 && Math.random() < dt * 10) {
                spawnParticle(cx, cy, Math.min(width, height) * 0.26, accentHue);
            }

            for (let i = 0; i < ripples.length; i += 1) {
                const ripple = ripples[i];
                if (ripple.alpha <= 0) continue;
                ripple.radius += dt * Math.min(width, height) * 0.55;
                ripple.alpha -= dt * 0.85;
                if (ripple.alpha < 0) ripple.alpha = 0;
            }

            if (errorFlash > 0) errorFlash = Math.max(0, errorFlash - dt * 1.4);
            updateParticles(dt);
        }

        function draw() {
            ctx.clearRect(0, 0, width, height);
            const energy = clamp01(Math.max(inLevel, outLevel));
            const hue = Math.round(hueCur);
            const cx = width / 2;
            const cy = height * 0.44;
            const base = Math.min(width, height);

            drawBlobs(hue, energy);
            drawHalo(cx, cy, base, hue);
            drawWaveRibbon(hue, energy);
            drawBottomBars(hue);
            drawParticles();

            if (state === 'parked') {
                ctx.fillStyle = lightSurface ? 'rgba(255,255,255,0.28)' : 'rgba(6,10,14,0.42)';
                ctx.fillRect(0, 0, width, height);
            }
            if (errorFlash > 0) {
                const flash = ctx.createRadialGradient(cx, cy, 0, cx, cy, base * 0.8);
                flash.addColorStop(0, 'hsla(4,84%,' + (lightSurface ? 50 : 58) + '%,' + (errorFlash * 0.3) + ')');
                flash.addColorStop(1, 'hsla(4,84%,58%,0)');
                ctx.fillStyle = flash;
                ctx.fillRect(0, 0, width, height);
            }
        }

        function frame(now) {
            raf = 0;
            if (!running || disposed) return;
            const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
            lastTime = now;
            update(dt);
            draw();
            if (shouldAnimate()) raf = window.requestAnimationFrame(frame);
            else running = false;
        }

        function shouldAnimate() {
            return !disposed && enabled && !reducedMotion && inView && !document.hidden;
        }

        function start() {
            if (!shouldAnimate() || running) return;
            running = true;
            lastTime = performance.now();
            raf = window.requestAnimationFrame(frame);
        }

        function stop() {
            running = false;
            if (raf) window.cancelAnimationFrame(raf);
            raf = 0;
        }

        // Reduced-motion poster: one calm still frame (dim blobs, orbit ring,
        // low idle bars and a flat ribbon line). No movement, no flashing.
        function drawStatic() {
            if (!width || !height) return;
            ctx.clearRect(0, 0, width, height);
            const hue = hueFor(state);
            const cx = width / 2;
            const cy = height * 0.44;
            const base = Math.min(width, height);
            for (let i = 0; i < 3; i += 1) {
                const blob = blobs[i];
                const bx = cx + Math.cos(blob.ang + blob.phase) * blob.dist * width * 0.5;
                const by = cy + Math.sin(blob.ang * 0.9 + blob.phase) * blob.dist * height * 0.5;
                const radius = Math.max(20, blob.size * base * 0.8);
                const gradient = ctx.createRadialGradient(bx, by, 0, bx, by, radius);
                gradient.addColorStop(0, 'hsla(' + (hue + blob.hueShift) + ',66%,' + blobLightness() + '%,0.12)');
                gradient.addColorStop(1, 'hsla(' + (hue + blob.hueShift) + ',66%,' + blobLightness() + '%,0)');
                ctx.fillStyle = gradient;
                ctx.fillRect(bx - radius, by - radius, radius * 2, radius * 2);
            }
            ctx.strokeStyle = 'hsla(' + accentHue + ',64%,' + (lightSurface ? 44 : 62) + '%,0.3)';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.arc(cx, cy, base * 0.36, 0, TAU);
            ctx.stroke();
            const inset = Math.max(8, width * 0.02);
            const span = width - inset * 2;
            const maxH = height * 0.18;
            ctx.fillStyle = 'hsla(' + hue + ',76%,' + (lightSurface ? 48 : 60) + '%,0.35)';
            for (let i = 0; i < BARS; i += 1) {
                const h = 2 + maxH * (0.18 + 0.14 * Math.sin(i * 0.55) * Math.sin(i * 0.17));
                const barW = span / BARS;
                ctx.fillRect(inset + i * barW, height - h, Math.max(1, barW - 2), h);
            }
            ctx.strokeStyle = 'hsla(' + hue + ',76%,' + (lightSurface ? 46 : 64) + '%,0.4)';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.moveTo(inset, height * 0.8);
            ctx.lineTo(width - inset, height * 0.8);
            ctx.stroke();
        }

        function clear() {
            ctx.clearRect(0, 0, width, height);
        }

        const onLevel = event => {
            const detail = event.detail || {};
            if (typeof detail.rms === 'number') {
                inTarget = muted ? 0 : clamp01(detail.rms * 3.2);
            }
            if (!muted) speechNow = detail.speech === true;
            else speechNow = false;
        };
        const onState = event => {
            const next = (event.detail && event.detail.state) || runtime.state || 'idle';
            if (next === 'error' && state !== 'error') errorFlash = 1;
            state = next;
            if (state === 'idle') {
                inTarget = 0;
                speechNow = false;
            }
            if (reducedMotion) drawStatic();
            else start();
        };
        const onMute = event => {
            muted = !!(event.detail && event.detail.muted);
            if (muted) {
                inTarget = 0;
                speechNow = false;
            }
        };
        const onVisibility = () => {
            if (document.hidden) stop();
            else start();
        };

        runtime.addEventListener('level', onLevel);
        runtime.addEventListener('state', onState);
        runtime.addEventListener('mute', onMute);
        document.addEventListener('visibilitychange', onVisibility);

        let resizeObserver = null;
        if (typeof window.ResizeObserver === 'function') {
            resizeObserver = new ResizeObserver(() => resize());
            resizeObserver.observe(canvas);
        }
        let intersectionObserver = null;
        if (typeof window.IntersectionObserver === 'function') {
            intersectionObserver = new IntersectionObserver(entries => {
                inView = entries.some(entry => entry.isIntersecting);
                if (inView) start();
                else stop();
            });
            intersectionObserver.observe(canvas);
        }
        // Theme/scheme/accent switches change the accent hue and whether the
        // surface counts as light; repaint with the fresh values.
        let surfaceObserver = null;
        if (typeof window.MutationObserver === 'function' && document.body) {
            surfaceObserver = new MutationObserver(() => refreshSurface());
            surfaceObserver.observe(document.body, { attributes: true, attributeFilter: ['data-theme', 'data-scheme', 'data-accent'] });
        }

        resize();
        if (reducedMotion) drawStatic();
        else start();

        return {
            setEnabled(next) {
                enabled = !!next;
                if (!enabled) {
                    stop();
                    clear();
                } else if (reducedMotion) {
                    drawStatic();
                } else {
                    start();
                }
            },
            dispose() {
                disposed = true;
                stop();
                runtime.removeEventListener('level', onLevel);
                runtime.removeEventListener('state', onState);
                runtime.removeEventListener('mute', onMute);
                document.removeEventListener('visibilitychange', onVisibility);
                if (resizeObserver) resizeObserver.disconnect();
                if (intersectionObserver) intersectionObserver.disconnect();
                if (surfaceObserver) surfaceObserver.disconnect();
                particles.length = 0;
                ripples.length = 0;
                clear();
            }
        };
    }

    window.LiveSpeechFX = { create };
})();
