/* Aura Drift - the celebration behind the results page: fireworks and confetti for a podium
 * place, drifting light motes otherwise. A 2D canvas between the 3D view and the panels, so it
 * works in both renderers and never covers the text.
 *
 * AD.createCelebration(root) -> { start({ podium, reduced, onCue }), stop(), dispose() }
 * Reduced motion: one still picture, nothing moves or flashes. The particles live in fixed
 * arrays: a frame allocates nothing. */
(function () {
    'use strict';
    const AD = window.AuraDriftCore;

    const CONFETTI = 190, SPARKS = 420, PER_BURST = 70, MOTES = 46;
    const COLOURS = ['#ff5a4e', '#ffb020', '#d2eafb', '#ffd24a', '#7fd7ff', '#f472b6'];
    const SHOW_SECONDS = 9;          /* bursts after this time end; the confetti thins out */

    AD.createCelebration = function (root) {
        const canvas = document.createElement('canvas');
        canvas.className = 'agdrift-celebrate';
        canvas.setAttribute('aria-hidden', 'true');
        canvas.hidden = true;
        root.appendChild(canvas);
        const c = canvas.getContext('2d');
        /* x, y, vx, vy, turn, spin, size, life per particle */
        const conf = new Float32Array(CONFETTI * 8);
        const spark = new Float32Array(SPARKS * 8);
        const mote = new Float32Array(MOTES * 8);
        const sparkColour = new Uint8Array(SPARKS);
        let raf = 0, last = 0, time = 0, nextBurst = 0, bursts = 0, sparkAt = 0;
        let w = 1, h = 1, left = 0, podium = false, cue = null;

        function size() {
            const rect = root.getBoundingClientRect();
            const dpr = Math.min(1.5, window.devicePixelRatio || 1);
            const cw = Math.max(1, Math.round(rect.width * dpr)), ch = Math.max(1, Math.round(rect.height * dpr));
            if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
            w = rect.width || 1; h = rect.height || 1;
            /* the free stage right of the results panel */
            left = w > 760 ? Math.min(760, Math.max(520, w * 0.46)) : 0;
            c.setTransform(dpr, 0, 0, dpr, 0, 0);
        }

        function dropConfetti(i, anywhere) {
            const o = i * 8;
            conf[o] = left + Math.random() * (w - left);
            conf[o + 1] = anywhere ? Math.random() * h * 0.8 : -20 - Math.random() * h * 0.7;
            conf[o + 2] = (Math.random() - 0.5) * 40;
            conf[o + 3] = 60 + Math.random() * 90;
            conf[o + 4] = Math.random() * 6.3;
            conf[o + 5] = (Math.random() - 0.5) * 9;
            conf[o + 6] = 5 + Math.random() * 6;
            conf[o + 7] = 1;
        }

        function burst() {
            const x = left + (0.12 + Math.random() * 0.76) * (w - left);
            const y = h * (0.1 + Math.random() * 0.24);
            const colour = bursts % COLOURS.length;
            const speed = Math.min(w, h) * (0.2 + Math.random() * 0.12);
            for (let i = 0; i < PER_BURST; i++) {
                const n = sparkAt, o = n * 8;
                sparkAt = (sparkAt + 1) % SPARKS;
                const a = i / PER_BURST * 6.2832 + Math.random() * 0.12, r = speed * (0.45 + Math.random() * 0.6);
                spark[o] = x; spark[o + 1] = y;
                spark[o + 2] = Math.cos(a) * r; spark[o + 3] = Math.sin(a) * r;
                spark[o + 7] = 1 + Math.random() * 0.5;
                sparkColour[n] = i % 5 === 0 ? 2 : colour;
            }
            bursts++;
            if (cue) cue('firework.burst');
        }

        function drawConfetti(dt) {
            for (let i = 0; i < CONFETTI; i++) {
                const o = i * 8;
                if (conf[o + 7] <= 0) continue;
                conf[o + 4] += conf[o + 5] * dt;
                conf[o] += (conf[o + 2] + Math.sin(conf[o + 4] * 0.7) * 28) * dt;
                conf[o + 1] += conf[o + 3] * dt;
                if (conf[o + 1] > h + 20) {
                    if (time < SHOW_SECONDS || i % 6 === 0) dropConfetti(i, false);
                    else conf[o + 7] = 0;
                    continue;
                }
                const s = conf[o + 6], flip = Math.cos(conf[o + 4] * 1.7);
                c.save();
                c.translate(conf[o], conf[o + 1]);
                c.rotate(conf[o + 4]);
                c.fillStyle = COLOURS[i % COLOURS.length];
                c.globalAlpha = flip < 0 ? 0.55 : 0.95;
                c.fillRect(-s / 2, -s * 0.3 * Math.abs(flip), s, Math.max(1, s * 0.6 * Math.abs(flip)));
                c.restore();
            }
        }

        function drawSparks(dt) {
            c.globalCompositeOperation = 'lighter';
            c.lineCap = 'round';
            const drag = Math.exp(-1.5 * dt);
            for (let i = 0; i < SPARKS; i++) {
                const o = i * 8;
                if (spark[o + 7] <= 0) continue;
                spark[o + 7] -= dt * 0.72;
                if (spark[o + 7] <= 0) continue;
                spark[o + 2] *= drag;
                spark[o + 3] = spark[o + 3] * drag + 70 * dt;
                spark[o] += spark[o + 2] * dt;
                spark[o + 1] += spark[o + 3] * dt;
                const a = Math.min(1, spark[o + 7]);
                c.strokeStyle = COLOURS[sparkColour[i]];
                c.globalAlpha = a * a;
                c.lineWidth = 1 + 1.8 * a;
                c.beginPath();
                c.moveTo(spark[o], spark[o + 1]);
                c.lineTo(spark[o] - spark[o + 2] * 0.07, spark[o + 1] - spark[o + 3] * 0.07);
                c.stroke();
            }
            c.globalCompositeOperation = 'source-over';
            c.globalAlpha = 1;
        }

        function drawMotes(dt) {
            c.globalCompositeOperation = 'lighter';
            c.fillStyle = '#ffc978';
            for (let i = 0; i < MOTES; i++) {
                const o = i * 8;
                mote[o + 4] += mote[o + 5] * dt;
                mote[o + 1] -= mote[o + 3] * dt;
                mote[o] += Math.sin(mote[o + 4]) * 9 * dt;
                if (mote[o + 1] < -10) { mote[o + 1] = h + 10; mote[o] = left + Math.random() * (w - left); }
                c.globalAlpha = 0.16 + 0.14 * Math.sin(mote[o + 4] * 1.3);
                c.beginPath();
                c.arc(mote[o], mote[o + 1], mote[o + 6], 0, 6.2832);
                c.fill();
            }
            c.globalCompositeOperation = 'source-over';
            c.globalAlpha = 1;
        }

        function frame(now) {
            raf = requestAnimationFrame(frame);
            const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
            last = now;
            time += dt;
            size();
            c.clearRect(0, 0, w, h);
            if (!podium) { drawMotes(dt); return; }
            if (time < SHOW_SECONDS && time >= nextBurst) {
                burst();
                nextBurst = time + (bursts < 3 ? 0.32 : 0.6 + Math.random() * 0.7);
            }
            drawSparks(dt);
            drawConfetti(dt);
        }

        function stop() {
            if (raf) cancelAnimationFrame(raf);
            raf = 0;
            canvas.hidden = true;
        }

        return {
            start(o) {
                stop();
                canvas.hidden = false;
                size();
                podium = !!o.podium;
                cue = o.onCue || null;
                time = 0; bursts = 0; nextBurst = 0.35; sparkAt = 0;
                spark.fill(0); conf.fill(0);
                for (let i = 0; i < MOTES; i++) {
                    const k = i * 8;
                    mote[k] = left + Math.random() * (w - left); mote[k + 1] = Math.random() * h;
                    mote[k + 3] = 6 + Math.random() * 16; mote[k + 4] = Math.random() * 6.3;
                    mote[k + 5] = 0.4 + Math.random(); mote[k + 6] = 0.8 + Math.random() * 1.8;
                }
                if (podium) for (let i = 0; i < CONFETTI; i++) dropConfetti(i, !!o.reduced);
                if (o.reduced) {
                    c.clearRect(0, 0, w, h);
                    if (podium) drawConfetti(0); else drawMotes(0);
                    return;
                }
                if (podium && cue) cue('confetti.pop');
                last = performance.now();
                raf = requestAnimationFrame(frame);
            },
            stop: stop,
            dispose() { stop(); canvas.remove(); }
        };
    };

    AD.celebrateReady = true;
})();
