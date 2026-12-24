/* Shared stage. All coordinates below live in the 1536 by 1024 artboard. */
(function (BY) {
    'use strict';
    const packs = {
        incognito: ['theatres', 'coats', 'troupe', 'hosts', 'props', 'driving'],
        oracle: ['village', 'vfolk', 'curios', 'oracle'],
        stuhkreis: [
            'studio',
            'studio-table',
            'guests-a',
            'guests-b',
            'guests-c',
            'speaking-a',
            'speaking-b',
            'speaking-c'
        ]
    };
    const clamp = BY.core.clamp;
    const base = BY.art.BASE + 'scenes/';

    async function load(kind) {
        const response = await fetch(base + 'atlas.json', { credentials: 'same-origin' });
        if (!response.ok) throw new Error('atlas');
        const frames = await response.json();
        const art = {};
        await Promise.all(
            packs[kind].map(async function (name) {
                const img = new Image();
                img.src = base + name + '.webp';
                await img.decode();
                if (!frames[name]?.length) throw new Error('sheet');
                art[name] = { img, frames: frames[name] };
            })
        );
        return art;
    }

    function create(canvas, kind) {
        const ctx = canvas.getContext('2d', { alpha: false });
        const motion = !BY.core.reducedMotion();
        const manual = { x: 768, y: 512, zoom: 1 };
        const cam = { ...manual };
        let art,
            raf,
            disposed = false,
            paused = false,
            previous = 0,
            time = 0,
            stamp = 0,
            since = 0;
        let scene,
            prior,
            drag,
            speaking = '',
            showInside = false,
            follow = motion,
            speed = 1;
        let width,
            height,
            scale = 1,
            mood = 0;
        function sprite(name, index, x, y, w, h, angle = 0, flip = false) {
            const sheet = art[name],
                f = sheet.frames[index];
            if (!f) return;
            ctx.save();
            ctx.translate(x, y);
            if (angle) ctx.rotate(angle);
            if (flip) ctx.scale(-1, 1);
            ctx.drawImage(sheet.img, f[0], f[1], f[2], f[3], -w / 2, -h, w, h);
            ctx.restore();
        }
        function oval(x, y, rx, ry, fill) {
            ctx.beginPath();
            ctx.ellipse(x, y, Math.max(0, rx), Math.max(0, ry), 0, 0, Math.PI * 2);
            ctx.fillStyle = fill;
            ctx.fill();
        }
        function resize() {
            const ratio = Math.min(2, window.devicePixelRatio || 1, 2688 / Math.max(1, canvas.clientWidth));
            width = Math.max(1, Math.round(canvas.clientWidth * ratio));
            height = Math.max(1, Math.round(canvas.clientHeight * ratio));
            if (canvas.width !== width || canvas.height !== height) {
                canvas.width = width;
                canvas.height = height;
            }
        }
        function paint(now) {
            raf = 0;
            if (disposed || !art || !scene || document.hidden) return;
            const dt = paused ? 0 : Math.min(65, now - previous || 16);
            previous = now;
            time += dt * speed;
            const t = motion ? time / 1000 : 0;
            const age = motion ? (time - stamp) / 1000 : 10;
            const clock = { t, age, scene, prior, speaking, showInside, mood, motion, since: (time - since) / 1000 };
            const view = BY[kind + 'Stage'];
            const target = follow ? view.camera(clock) : manual;
            const blend = motion && !(paused && !follow) ? 1 - Math.exp(-dt / 225) : 1;
            for (const key of ['zoom', 'x', 'y']) cam[key] += (target[key] - cam[key]) * blend;
            // Keep the entire stage accessible. Paint the gutters with a dim
            // continuation of the setting so no element has to stretch.
            const ratio = Math.max(width / 1536, height / 1024);
            scale = Math.min(width / 1536, height / 1024) * cam.zoom;
            const fullW = width / scale,
                fullH = height / scale;
            const cx = fullW >= 1536 ? 768 : clamp(cam.x, fullW / 2, 1536 - fullW / 2);
            const cy = fullH >= 1024 ? 512 : clamp(cam.y, fullH / 2, 1024 - fullH / 2);
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            if (fullW > 1537 || fullH > 1025) {
                ctx.fillStyle = kind === 'oracle' ? '#192d2c' : '#23171b';
                ctx.fillRect(0, 0, width, height);
                ctx.globalAlpha = 0.16;
                ctx.setTransform(ratio, 0, 0, ratio, width / 2, height / 2);
                view.background({ ctx, sprite, scene, t }, 0, 512);
                ctx.globalAlpha = 1;
            }
            ctx.setTransform(scale, 0, 0, scale, width / 2 - cx * scale, height / 2 - cy * scale);
            ctx.save();
            ctx.beginPath();
            ctx.rect(0, 0, 1536, 1024);
            ctx.clip();
            view.paint({
                ...clock,
                ctx,
                sprite,
                oval,
                visible: {
                    left: Math.max(0, cx - fullW / 2),
                    top: Math.max(0, cy - fullH / 2),
                    right: Math.min(1536, cx + fullW / 2),
                    height: Math.min(1024, fullH)
                }
            });
            ctx.restore();
            if (motion && !paused) raf = requestAnimationFrame(paint);
        }
        function schedule() {
            if (!raf && !disposed && art && scene) raf = requestAnimationFrame(paint);
        }
        const observer = new ResizeObserver(function () {
            resize();
            schedule();
        });
        observer.observe(canvas);
        resize();
        const controller = new AbortController();
        const opts = { signal: controller.signal };
        document.addEventListener('visibilitychange', schedule, opts);
        function detach() {
            if (follow) Object.assign(manual, cam);
            follow = false;
            canvas.dispatchEvent(new Event('manualcamera'));
        }
        function zoom(factor) {
            detach();
            manual.zoom = clamp(manual.zoom * factor, 1, 3.8);
            schedule();
        }
        canvas.addEventListener(
            'wheel',
            function (e) {
                if (!e.deltaY) return;
                e.preventDefault();
                zoom(e.deltaY < 0 ? 1.18 : 1 / 1.18);
            },
            { ...opts, passive: false }
        );
        canvas.addEventListener(
            'pointerdown',
            function (e) {
                if (e.button !== 0) return;
                drag = { x: e.clientX, y: e.clientY, id: e.pointerId };
                canvas.setPointerCapture(e.pointerId);
            },
            opts
        );
        canvas.addEventListener(
            'pointermove',
            function (e) {
                if (!drag || drag.id !== e.pointerId) return;
                detach();
                const r = width / Math.max(1, canvas.clientWidth) / scale;
                manual.x = clamp(manual.x + (drag.x - e.clientX) * r, 0, 1536);
                manual.y = clamp(manual.y + (drag.y - e.clientY) * r, 0, 1024);
                drag.x = e.clientX;
                drag.y = e.clientY;
                schedule();
            },
            opts
        );
        canvas.addEventListener(
            'lostpointercapture',
            function () {
                drag = null;
            },
            opts
        );
        function overview() {
            detach();
            Object.assign(manual, { x: 768, y: 512, zoom: 1 });
            schedule();
        }
        canvas.addEventListener('dblclick', overview, opts);
        return {
            ready: load(kind).then(function (pack) {
                if (!disposed) {
                    art = pack;
                    schedule();
                }
            }),
            set: function (next, instant) {
                if (!next) return;
                prior = instant ? next : scene || next;
                scene = next;
                stamp = time - (instant ? 5000 : 0);
                if (kind === 'oracle') mood = next.goal.won ? 2 : next.turn === 16 ? 3 : next.pending ? 1 : 0;
                schedule();
            },
            speak: function (who) {
                speaking = who;
                since = time;
                schedule();
            },
            inside: function (value) {
                showInside = value;
                schedule();
            },
            auto: function (value) {
                if (!value) detach();
                else follow = true;
                schedule();
            },
            tempo: function (value) {
                speed = value;
            },
            pause(value) {
                paused = value;
                previous = performance.now();
                schedule();
            },
            zoom,
            focus: function (target) {
                detach();
                Object.assign(manual, target);
                schedule();
            },
            overview,
            dispose: function () {
                disposed = true;
                cancelAnimationFrame(raf);
                observer.disconnect();
                controller.abort();
                art = null;
            }
        };
    }
    const { el } = BY.core;
    function control(text, click, extra) {
        const b = el('button', 'by-btn ' + (extra || ''), text);
        b.type = 'button';
        b.addEventListener('click', click);
        return b;
    }
    function pressed(b, on) {
        b.setAttribute('aria-pressed', String(on));
        b.classList.toggle('is-selected', on);
    }

    // Every illustrated stage uses the same camera gestures.
    function controls(canvas, camera, sound, T, onVoice) {
        const label = (id) => T.pick('desktop.beyond_scene_', id);
        let auto = !BY.core.reducedMotion();
        const follow = control(
            label('director'),
            function () {
                auto = !auto;
                pressed(follow, auto);
                camera.auto(auto);
            },
            'by-btn-ghost by-director'
        );
        pressed(follow, auto);
        canvas.addEventListener('manualcamera', () => {
            auto = false;
            pressed(follow, false);
        });
        const minus = control('−', () => camera.zoom(1 / 1.25));
        const plus = control('+', () => camera.zoom(1.25));
        minus.setAttribute('aria-label', T.t('desktop.beyond_zoom_out'));
        plus.setAttribute('aria-label', T.t('desktop.beyond_zoom_in'));
        const overview = control('1:1', camera.overview);
        return { minus, overview, plus, follow, mix: mixer(sound, T, onVoice) };
    }

    // Robinson shares the mixer but has its own map camera.
    function mixer(sound, T, onVoice) {
        const label = (id) => T.pick('desktop.beyond_scene_', id);
        const mix = el('details', 'by-mix');
        const panel = el('div', 'by-mix-levels');
        mix.append(el('summary', '', label('sound')), panel);
        const levels = { ambient: 0.4, effects: 0.7, music: 0.25 };
        function apply() {
            sound.setLevels(levels.ambient, levels.effects, levels.music);
        }
        function slider(id, value, fn) {
            const row = el('label', '', label(id));
            const input = el('input');
            input.dataset.channel = id;
            input.type = 'range';
            input.min = '0';
            input.max = '1';
            input.step = '.05';
            input.value = String(value);
            input.addEventListener('input', () => fn(Number(input.value)));
            row.append(input);
            panel.append(row);
        }
        for (const id of Object.keys(levels)) {
            slider(id, levels[id], (value) => {
                levels[id] = value;
                apply();
            });
        }
        if (onVoice) {
            onVoice(0.85);
            slider('voice', 0.85, onVoice);
        }
        apply();
        return mix;
    }
    // One foreground line at a time. Leave the WAV at its current position
    // and suspend the remaining subtitle duration while the stage is paused.
    function playback() {
        let paused = false, channel = null;
        function wait(ms) {
            return new Promise((resolve) => {
                let start, timer;
                const done = () => {
                    clearTimeout(timer);
                    channel = null;
                    resolve();
                };
                channel = {
                    done,
                    hold() {
                        clearTimeout(timer);
                        ms = Math.max(0, ms - (performance.now() - start));
                    },
                    play() {
                        start = performance.now();
                        timer = setTimeout(done, ms);
                    }
                };
                if (!paused) channel.play();
            });
        }
        function voice(audio, signal) {
            return new Promise((resolve, reject) => {
                let attempt = 0;
                const done = () => {
                    ++attempt;
                    signal.removeEventListener('abort', done);
                    audio.onended = audio.onerror = null;
                    audio.pause();
                    channel = null;
                    resolve();
                };
                const failed = () => {
                    reject(new Error('Voice playback failed'));
                    done();
                };
                channel = {
                    done,
                    hold() {
                        ++attempt;
                        audio.pause();
                    },
                    play() {
                        const current = ++attempt;
                        audio.play().catch(() => { if (current === attempt) failed(); });
                    }
                };
                audio.onended = done;
                audio.onerror = failed;
                signal.addEventListener('abort', done, { once: true });
                if (signal.aborted) done();
                else if (!paused) channel.play();
            });
        }
        return {
            wait, voice,
            pause(value) {
                if (paused === value) return;
                paused = value;
                if (paused) channel?.hold();
                else channel?.play();
            },
            clear() { channel?.done(); }
        };
    }

    BY.cinema = { create, control, pressed, controls, mixer, playback };
})(window.Beyond);
