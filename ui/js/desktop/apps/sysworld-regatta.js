// Regatta 88, the cabinet: pseudo-3D picture, sprite art, sound and controls around the pure rules in
// sysworld-regatta-sim.js. The picture is 640x480 logical pixels; water is painted pixel by pixel into
// an ImageData, everything else is drawImage on top of it.
(function () {
    'use strict';

    var P = window.SysWorldRegattaParts;

    var W = P.W, H = P.H, instances = P.instances, attracts = P.attracts, clamp = P.clamp, smooth = P.smooth;
    var RIVAL_HUES = P.RIVAL_HUES;
    var textWidth = P.textWidth, drawText = P.drawText, drawTitle = P.drawTitle, spriteLevels = P.spriteLevels, loadAssets = P.loadAssets;
    var buildWaves = P.buildWaves, createView = P.createView;

    // ---------------------------------------------------------------- words

    var TEXT = {
        leg_bay: 'Morning Bay', leg_atolls: 'Noon Atolls', leg_cliffs: 'Red Cliffs', leg_night: 'Night Harbour',
        leg_dawn: 'Dawn Finish', stage: 'Stage', start: 'Start', finish: 'Finish', loading: 'Loading',
        failed: 'Pictures could not be loaded', score: 'Score', time: 'Time', place: 'Place', turbo: 'Turbo', kmh: 'km/h',
        press: 'Press space or tap', best: 'Best', keys: 'Arrows or WASD steer and drive', keys2: 'Space: turbo · P: pause',
        hint: 'Drive through the flags to refill turbo', touch: 'Drag to steer, second finger: turbo', go: 'Go!',
        extended: 'Extended play', gate: 'Clean gate', jump: 'Big air', overtake: 'Overtake', crash: 'Crash!',
        refill: 'Turbo ready', paused: 'Pause', resume: 'P or tap to continue', timeup: 'Time is up', over: 'Game over',
        reached: 'You reached', finished: 'Finish!', you: 'You', time_bonus: 'Time bonus', place_bonus: 'Place bonus',
        record: 'New record!', again: 'Space: try again', next: 'Space: round 2, faster', round: 'Round', ride: 'Jump in!'
    };

    function words(ctx) {
        var say = function (key) { return ctx.t('sysworld.regatta.' + key, TEXT[key]); };
        var legs = [say('leg_bay'), say('leg_atolls'), say('leg_cliffs'), say('leg_night'), say('leg_dawn')];
        var stage = say('stage');
        return {
            legs: legs, legShort: legs.map(function (_, i) { return stage + ' ' + (i + 1); }), stage: stage,
            start: say('start'), finish: say('finish'), loading: say('loading'), failed: say('failed'),
            score: say('score'), time: say('time'), place: say('place'), turbo: say('turbo'), kmh: say('kmh'),
            press: say('press'), best: say('best'), keys: say('keys'),
            keys2: say('keys2'), hint: say('hint'),
            touch: say('touch'),
            go: say('go'), extended: say('extended'), gate: say('gate'), jump: say('jump'),
            overtake: say('overtake'), crash: say('crash'), refill: say('refill'),
            paused: say('paused'), resume: say('resume'), timeup: say('timeup'), over: say('over'),
            reached: say('reached'), finished: say('finished'), you: say('you'), timeBonus: say('time_bonus'),
            placeBonus: say('place_bonus'), record: say('record'), again: say('again'),
            next: say('next'), round: say('round'), ride: say('ride')
        };
    }

    var numberCache = new Map();
    function digits(n) {
        var v = Math.max(0, Math.floor(n));
        var s = numberCache.get(v);
        if (s === undefined) {
            s = String(v);
            if (numberCache.size > 2000) numberCache.clear();
            numberCache.set(v, s);
        }
        return s;
    }

    // ---------------------------------------------------------------- head-up display

    function drawHud(g, sim, L, time, compact) {
        var s = sim.state, p = s.player, course = sim.course;
        var k = compact ? 1 : 0;
        var label = 2 + k, big = 3 + k;
        drawText(g, L.score, 14, 12, label, '#ffd83a');
        drawText(g, digits(s.score), 14, 12 + label * 10, big, '#ffffff');
        drawText(g, L.place, W - 14, 12, label, '#ffd83a', 1);
        var total = drawText(g, '/8', W - 14, 12 + label * 10 + big * 2, label, '#8fe8ff', 1);
        drawText(g, digits(s.position), W - 18 - total, 12 + label * 10, big + 2, s.position === 1 ? '#ffe04a' : '#ffffff', 1);

        var low = s.phase === 'race' && s.time < 10;
        drawText(g, L.time, W / 2, 10, label, low ? '#ff6a5a' : '#8fe8ff', 0.5);
        var colour = low ? (Math.sin(time * 12) > 0 ? '#ff4a4a' : '#ffffff') : '#ffe04a';
        drawText(g, digits(Math.ceil(s.time)), W / 2, 10 + label * 10, (low ? 6 : 5) + k, colour, 0.5);

        // course strip: five stretches and every boat on them
        var sx = 14, sy = 12 + label * 10 + big * 10 + 4, sw = compact ? 190 : 150;
        var colours = ['#2fb4c8', '#38d8d0', '#ff8a5c', '#5a62c8', '#ffb46a'];
        g.fillStyle = '#14082e';
        g.fillRect(sx - 2, sy - 2, sw + 4, 9);
        for (var i = 0; i < 5; i++) {
            g.fillStyle = colours[i];
            var a = course.legStart[i] / course.finishZ, b = course.legStart[i + 1] / course.finishZ;
            g.fillRect(sx + a * sw, sy, (b - a) * sw - 2, 5);
        }
        for (i = 0; i < s.rivals.length; i++) {
            g.fillStyle = RIVAL_HUES[s.rivals[i].id];
            g.fillRect(sx + clamp(s.rivals[i].z / course.finishZ, 0, 1) * sw - 1, sy - 4, 3, 5);
        }
        var me = sx + clamp(p.z / course.finishZ, 0, 1) * sw;
        g.fillStyle = '#14082e';
        g.fillRect(me - 4, sy - 3, 9, 12);
        g.fillStyle = '#ff3344';
        g.fillRect(me - 2, sy - 1, 5, 8);
        g.fillStyle = '#ffffff';
        g.fillRect(me - 1, sy, 3, 3);
        drawText(g, L.stage + ' ' + (s.leg + 1) + '/5' + (s.round ? '  ' + L.round + ' ' + (s.round + 1) : ''), sx, sy + 13, 2, '#ffffff');

        // speed with its row of lamps
        var bottom = H - 14;
        var kmh = digits(p.v * 3.1);
        var unit = textWidth(L.kmh, label);
        drawText(g, L.kmh, W - 14, bottom - 7 * label - 16, label, '#8fe8ff', 1);
        drawText(g, kmh, W - 22 - unit, bottom - 7 * (big + 1) - 16, big + 1, '#ffffff', 1);
        var cells = 20;
        for (i = 0; i < cells; i++) {
            var on = i < Math.round(clamp(p.v / 105, 0, 1) * cells);
            var tall = 5 + i * 0.45;
            g.fillStyle = '#14082e';
            g.fillRect(W - 14 - (cells - i) * 8 - 1, bottom - tall - 1, 8, tall + 2);
            g.fillStyle = on ? (i < 12 ? '#44e06a' : i < 16 ? '#ffd83a' : '#ff4a4a') : '#3a3060';
            g.fillRect(W - 14 - (cells - i) * 8, bottom - tall, 6, tall);
        }

        drawText(g, L.turbo, 14, bottom - 26 - 7 * label, label, '#ff9a3a');
        for (i = 0; i < 3; i++) {
            var bx = 14 + i * 36, by = bottom - 18;
            var full = i < s.charges;
            g.fillStyle = '#14082e';
            g.fillRect(bx - 2, by - 2, 34, 22);
            g.fillStyle = full ? '#ff7a2a' : '#3a3060';
            g.fillRect(bx, by, 30, 18);
            if (full) {
                g.fillStyle = '#ffe04a';
                g.fillRect(bx, by, 30, 5);
                g.fillStyle = '#ffffff';
                g.fillRect(bx + 13, by + 4, 7, 3); g.fillRect(bx + 11, by + 7, 7, 3); g.fillRect(bx + 9, by + 10, 10, 2); g.fillRect(bx + 12, by + 12, 5, 3);
            } else if (i === s.charges && s.chargeProgress > 0) {
                g.fillStyle = '#c8601c';
                g.fillRect(bx, by + 18 * (1 - s.chargeProgress), 30, 18 * s.chargeProgress);
            }
        }
    }

    function panel(g, x, y, w, h, alpha) {
        g.fillStyle = 'rgba(20,8,46,' + (alpha == null ? 0.82 : alpha) + ')';
        g.fillRect(x, y, w, h);
        g.fillStyle = '#ff5a6c';
        g.fillRect(x, y, w, 3);
        g.fillRect(x, y + h - 3, w, 3);
        g.fillStyle = '#ffd83a';
        g.fillRect(x, y + 4, w, 1);
        g.fillRect(x, y + h - 5, w, 1);
    }

    // one line that shrinks, and if need be splits, to stay inside the picture
    function fitted(g, text, x, y, scale, colour, max) {
        while (scale > 1 && textWidth(text, scale) > max) scale--;
        if (textWidth(text, scale) > max) {
            var cut = text.lastIndexOf(' ', Math.ceil(text.length / 2) + 3);
            if (cut > 0) {
                drawText(g, text.slice(0, cut), x, y - 5 * scale, scale, colour, 0.5);
                drawText(g, text.slice(cut + 1), x, y + 6 * scale, scale, colour, 0.5);
                return;
            }
        }
        drawText(g, text, x, y, scale, colour, 0.5);
    }

    function drawMarquee(g, assets, x, y, width) {
        var height = width * assets.marquee.height / assets.marquee.width;
        g.fillStyle = '#14082e';
        g.fillRect(x - width / 2 - 8, y - 8, width + 16, height + 16);
        g.fillStyle = '#ffd83a';
        g.fillRect(x - width / 2 - 5, y - 5, width + 10, height + 10);
        g.fillStyle = '#c4142c';
        g.fillRect(x - width / 2 - 2, y - 2, width + 4, height + 4);
        g.drawImage(assets.marquee, x - width / 2, y, width, height);
        return height;
    }

    function drawTitleScreen(g, inst, time) {
        var L = inst.words, compact = inst.compact;
        var y = 26 + Math.sin(time * 1.6) * 3;
        var height = drawMarquee(g, inst.assets, W / 2, y, 500);
        var base = 26 + height + 46;
        drawTitle(g, L.press, W / 2, base, compact ? 4 : 3, '#ffffff', Math.sin(time * 5) > 0 ? '#ffd83a' : '#ff8a5a', W - 40);
        var best = inst.ctx.best.get() || 0;
        if (best) fitted(g, L.best + '  ' + digits(best), W / 2, base + 40, compact ? 3 : 2, '#8fe8ff', W - 40);
        panel(g, 40, H - 100, W - 80, 92, 0.8);
        fitted(g, inst.touching ? L.touch : L.keys, W / 2, H - 86, 2, '#ffffff', W - 100);
        if (!inst.touching) fitted(g, L.keys2, W / 2, H - 61, 2, '#ffffff', W - 100);
        fitted(g, L.hint, W / 2, H - 36, 2, '#ffd83a', W - 100);
    }

    function drawOver(g, inst, since, time) {
        var L = inst.words, s = inst.sim.state, c = inst.compact ? 1 : 0;
        g.fillStyle = 'rgba(20,8,46,' + clamp(since * 0.5, 0, 0.45) + ')';
        g.fillRect(0, 0, W, H);
        if (since < 1.6) {
            drawTitle(g, L.timeup, W / 2, 190, 7, '#ffe04a', '#ff5a4a');
            return;
        }
        drawTitle(g, L.over, W / 2, 96, 9, '#ffe04a', '#ff3a6a');
        panel(g, 100, 188, W - 200, 150);
        fitted(g, L.reached + ' ' + L.stage + ' ' + (s.leg + 1) + ': ' + L.legs[s.leg], W / 2, 206, 2 + c, '#8fe8ff', W - 220);
        fitted(g, L.score, W / 2, 242, 2 + c, '#ffd83a', W - 220);
        drawText(g, digits(s.score), W / 2, 266, 5, '#ffffff', 0.5);
        if (inst.record) {
            if (Math.sin(time * 9) > -0.3) fitted(g, L.record, W / 2, 312, 2 + c, '#ff8ad0', W - 220);
        } else fitted(g, L.best + '  ' + digits(inst.ctx.best.get() || 0), W / 2, 312, 2, '#b8a8e8', W - 220);
        if (since > 2.3 && Math.sin(time * 5) > -0.35) fitted(g, L.again, W / 2, 372, 3, '#ffffff', W - 40);
    }

    function drawFinish(g, inst, since, time) {
        var L = inst.words, s = inst.sim.state, res = s.result, c = inst.compact ? 1 : 0;
        if (since < 2) {
            drawTitle(g, L.finished, W / 2, 120, 9, '#ffffff', '#ffd83a');
            drawTitle(g, L.place + ' ' + res.place + '/8', W / 2, 220, 5, '#8fe8ff', '#4aa8ff');
            return;
        }
        g.fillStyle = 'rgba(20,8,46,0.35)';
        g.fillRect(0, 0, W, H);
        drawTitle(g, L.finished, W / 2, 24, 5, '#ffffff', '#ffd83a');
        // the ranking with every boat's own picture
        panel(g, 30, 72, 270, 318);
        var rows = res.table;
        var shown = Math.floor((since - 2) * 9);
        for (var i = 0; i < rows.length && i < shown; i++) {
            var y = 86 + i * 37;
            var id = rows[i];
            if (id < 0) {
                g.fillStyle = 'rgba(255,216,58,0.28)';
                g.fillRect(36, y - 4, 258, 35);
            }
            drawText(g, digits(i + 1), 62, y + 6, 3, i === 0 ? '#ffe04a' : '#ffffff', 1);
            var sprite = inst.assets.sprites[id < 0 ? 'boat-2' : 'crew-' + id];
            g.drawImage(spriteLevels(sprite, 0)[2], 76, y - 3, 33 * sprite.w / sprite.h, 33);
            drawText(g, id < 0 ? L.you : s.rivals[id].name, 122, y + 6, 3, id < 0 ? '#ffe04a' : '#8fe8ff');
        }
        panel(g, 320, 72, 290, 318);
        var count = clamp((since - 2.8) / 1.6, 0, 1);
        fitted(g, L.time, 465, 92, 2 + c, '#8fe8ff', 270);
        var mm = Math.floor(res.raceTime / 60), ss = res.raceTime - mm * 60;
        drawText(g, mm + ':' + (ss < 10 ? '0' : '') + ss.toFixed(1), 465, 114, 4, '#ffffff', 0.5);
        fitted(g, L.timeBonus, 465, 162, 2 + c, '#ffd83a', 270);
        drawText(g, '+' + digits(res.timeBonus * count), 465, 184, 3, '#ffffff', 0.5);
        fitted(g, L.placeBonus, 465, 222, 2 + c, '#ffd83a', 270);
        drawText(g, '+' + digits(res.placeBonus * count), 465, 244, 3, '#ffffff', 0.5);
        fitted(g, L.score, 465, 290, 2 + c, '#ff8ad0', 270);
        drawText(g, digits(s.score - (res.timeBonus + res.placeBonus) * (1 - count)), 465, 312, 5, '#ffffff', 0.5);
        if (inst.record && Math.sin(time * 9) > -0.3) fitted(g, L.record, 465, 362, 2 + c, '#ff8ad0', 270);
        if (since > 4.2 && Math.sin(time * 5) > -0.35) fitted(g, L.next, W / 2, 420, 3, '#ffffff', W - 40);
    }

    // ---------------------------------------------------------------- sound

    function createSound(ctx) {
        var synth = ctx.synth || null, audio = ctx.audio || null;
        var engine = null, loop = null, own = null, buffer = null, loading = false, wanted = false, dead = false, muted = false;

        function startLoop() {
            if (dead || !buffer || loop || own || !wanted) return;
            if (synth && synth.loop) loop = synth.loop(buffer, { gain: 0.5 });
            else if (audio && audio.context) {
                var source = audio.context.createBufferSource();
                var gain = audio.context.createGain();
                source.buffer = buffer;
                source.loop = true;
                gain.gain.value = 0.45;
                source.connect(gain);
                gain.connect(audio.out);
                source.start();
                own = { source: source, gain: gain };
            }
            // the music may arrive while the race is paused
            if (muted) level(false);
        }
        function level(on) {
            if (loop) loop.fade(on ? 0.5 : 0, 0.25);
            if (own) own.gain.gain.setTargetAtTime(on ? 0.45 : 0, audio.context.currentTime, 0.08);
        }
        function stopLoop(seconds) {
            if (loop) { loop.stop(seconds); loop = null; }
            if (own) {
                var at = audio.context.currentTime;
                own.gain.gain.setTargetAtTime(0, at, Math.max(0.01, seconds / 3));
                own.source.stop(at + seconds);
                var gone = own;
                own.source.onended = function () { gone.source.disconnect(); gone.gain.disconnect(); };
                own = null;
            }
        }
        var tone = function (o) { if (synth) synth.tone(o); };
        var noise = function (o) { if (synth) synth.noise(o); };
        var duck = function (amount, seconds) { if (synth && synth.duck) synth.duck(amount, seconds); };
        // the sound chip's voices: an FM lead, doubled a hair sharp for width; bells for pickups
        var chip = function (freq, time, delay, gain, type) {
            tone({ type: type || 'fm', from: freq, to: freq, time: time, gain: gain, attack: 0.004, release: time * 0.6, delay: delay });
            tone({ type: 'thin', from: freq * 1.006, to: freq * 1.006, time: time * 0.8, gain: gain * 0.35, attack: 0.002, release: time * 0.5, delay: delay });
        };
        var tune = function (notes, step, gain, type) {
            for (var i = 0; i < notes.length; i++) if (notes[i]) chip(notes[i], i === notes.length - 1 ? step * 3 : step * 1.1, i * step, gain, type);
        };

        return {
            unlock: function () {
                if (audio && audio.context && audio.context.state === 'suspended') {
                    // refused when the visitor gets up before the browser has allowed sound
                    var woken = audio.context.resume(); if (woken && woken.catch) woken.catch(function () { });
                }
            },
            music: function () {
                wanted = true;
                if (audio && audio.load && !buffer && !loading) {
                    loading = true;
                    audio.load('music-regatta').then(function (b) { loading = false; buffer = b; startLoop(); }, function () { loading = false; });
                }
                startLoop();
            },
            musicOff: function (seconds) { wanted = false; stopLoop(seconds == null ? 0.6 : seconds); },
            engine: function (speed, load, gain) {
                if (!synth) return;
                if (!engine) {
                    if (gain <= 0) return;
                    engine = synth.engine();
                }
                engine.set({ revs: speed, load: load, gain: gain });
            },
            quiet: function (on) {
                if (engine && on) engine.set({ revs: 0.1, load: 0, gain: 0 });
                if (on === muted) return;
                muted = on;
                level(!on);
            },
            event: function (type, value) {
                if (type === 'count') chip(440, 0.18, 0, 0.16);
                else if (type === 'go') {
                    chip(880, 0.5, 0, 0.18);
                    // the starter's horn
                    [196, 247, 294].forEach(function (f) { tone({ type: 'brass', from: f * 0.97, to: f, time: 1.1, gain: 0.09, attack: 0.03, release: 0.3 }); });
                } else if (type === 'gate') tune([988, 1319, 1976], 0.07, 0.11, 'bell');
                else if (type === 'refill') tune([659, 988], 0.06, 0.09, 'bell');
                else if (type === 'turbo') {
                    noise({ from: 400, to: 5200, q: 1.2, time: 0.9, gain: 0.3, attack: 0.02, release: 0.4 });
                    tone({ type: 'sawtooth', from: 110, to: 660, time: 0.7, gain: 0.12, attack: 0.01, release: 0.25 });
                } else if (type === 'lift') noise({ from: 900, to: 3000, q: 0.8, time: 0.35, gain: 0.1, attack: 0.05, release: 0.2 });
                else if (type === 'land') {
                    noise({ from: 700, to: 120, q: 0.6, time: 0.32, gain: 0.2 + value * 0.3, attack: 0.002, release: 0.25 });
                    tone({ type: 'sine', from: 90, to: 38, time: 0.22, gain: 0.25 + value * 0.2, attack: 0.002, release: 0.15 });
                } else if (type === 'jump') tune([784, 988, 1175, 1568], 0.05, 0.08);
                else if (type === 'crash') {
                    noise({ from: 2400, to: 140, q: 0.7, time: 0.75, gain: 0.5, attack: 0.002, release: 0.5 });
                    tone({ type: 'square', from: 220, to: 45, time: 0.5, gain: 0.18, attack: 0.002, release: 0.25, vibrato: 18 });
                    duck(0.5, 0.8);
                } else if (type === 'bump' || type === 'rub') {
                    noise({ from: 1200, to: 300, q: 1.4, time: 0.14, gain: 0.22, attack: 0.002, release: 0.1 });
                    tone({ type: 'triangle', from: 150, to: 70, time: 0.12, gain: 0.2, attack: 0.002, release: 0.08 });
                } else if (type === 'overtake') tune([1047, 1568], 0.05, 0.07);
                else if (type === 'leg') { duck(0.55, 1.4); tune([523, 659, 784, 0, 784, 1047], 0.11, 0.13, 'brass'); }
                else if (type === 'warn') chip(value <= 3 ? 1568 : 1175, 0.11, 0, 0.13);
                else if (type === 'over') tune([392, 370, 349, 262], 0.22, 0.14);
                else if (type === 'finish') { duck(0.3, 2.6); tune([523, 523, 523, 659, 784, 659, 784, 1047], 0.13, 0.15, 'brass'); }
                else if (type === 'start') tune([659, 880, 1319], 0.07, 0.13);
                else if (type === 'pause') tune([880, 660], 0.06, 0.09);
            },
            dispose: function () {
                dead = true;
                wanted = false;
                stopLoop(0.05);
                if (engine) { engine.stop(); engine = null; }
                buffer = null;
            }
        };
    }

    // ---------------------------------------------------------------- the running cabinet

    var KEYS = {
        ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'up', KeyW: 'up',
        ArrowDown: 'down', KeyS: 'down', Space: 'space', Enter: 'enter', NumpadEnter: 'enter', KeyP: 'pause'
    };

    function render(host, windowId, ctx) {
        dispose(windowId);
        var canvas = document.createElement('canvas');
        canvas.tabIndex = 0;
        canvas.className = 'sysworld-regatta';
        canvas.setAttribute('role', 'application');
        canvas.setAttribute('aria-label', 'Regatta 88');
        canvas.style.cssText = 'display:block;width:100%;height:100%;object-fit:contain;background:#14082e;touch-action:none;user-select:none;outline:none;cursor:pointer';
        host.appendChild(canvas);

        var inst = {
            host: host, canvas: canvas, ctx: ctx, g: canvas.getContext('2d', { alpha: false }),
            words: words(ctx), view: createView({ q: 1, depth: 230 }), sound: createSound(ctx),
            assets: loadAssets(ctx), sim: null, drive: null, mode: 'title', seed: (Date.now() % 100000) | 1,
            keys: { left: false, right: false, up: false, down: false, space: false, enter: false },
            tap: false, taps: 0, touching: false, pointers: new Map(), steerId: null, anchor: 0, touchSteer: 0,
            pad: { pause: false }, raf: 0, last: 0, time: 0, resume: 0, shake: 0, record: false,
            banner: null, bannerTime: 0, note: '', noteTime: 0, noteColour: '#fff', scale: 0, compact: false,
            info: null, observer: null, listeners: [], cap: 2, slow: 0, frames: 0, spent: 0,
            input: { steer: 0, throttle: false, brake: false, turbo: false, start: false },
            scene: { dt: 0, time: 0, reduced: !!ctx.reduced, shake: 0, info: null }
        };
        inst.info = inst.scene.info = { labels: inst.words, phase: 'ready', count: 0, assets: null };
        instances.set(windowId, inst);
        newDemo(inst);

        var listen = function (target, type, fn, options) {
            target.addEventListener(type, fn, options);
            inst.listeners.push([target, type, fn, options]);
        };

        listen(host, 'keydown', function (event) {
            var key = KEYS[event.code];
            if (!key || event.ctrlKey || event.metaKey || event.altKey) return;
            event.preventDefault();
            event.stopPropagation();
            inst.touching = false;
            inst.sound.unlock();
            if (key === 'pause') { if (!event.repeat) togglePause(inst); return; }
            if (!event.repeat && (key === 'space' || key === 'enter')) press(inst);
            inst.keys[key] = true;
        });
        listen(host, 'keyup', function (event) {
            var key = KEYS[event.code];
            if (!key || key === 'pause') return;
            event.preventDefault();
            event.stopPropagation();
            inst.keys[key] = false;
        });
        var release = function () {
            for (var k in inst.keys) inst.keys[k] = false;
            inst.pointers.clear();
            inst.steerId = null;
            inst.touchSteer = 0;
        };
        listen(host, 'focusout', function (event) { if (!host.contains(event.relatedTarget)) release(); });
        listen(host, 'pointerdown', function (event) {
            event.preventDefault();
            canvas.focus({ preventScroll: true });
            inst.sound.unlock();
            var touch = event.pointerType !== 'mouse';
            if (inst.mode === 'paused') { togglePause(inst); return; }
            if (touch) {
                inst.touching = true;
                inst.pointers.set(event.pointerId, event.clientX);
                try { canvas.setPointerCapture(event.pointerId); } catch (_) { /* the pointer is already gone */ }
                if (inst.steerId == null) { inst.steerId = event.pointerId; inst.anchor = event.clientX; inst.touchSteer = 0; }
                else inst.taps++;
            }
            press(inst);
        });
        listen(host, 'pointermove', function (event) {
            if (event.pointerId !== inst.steerId) return;
            var reach = Math.max(36, canvas.clientWidth * 0.14);
            var dx = event.clientX - inst.anchor;
            // the anchor trails a finger that goes further, so turning back answers at once
            if (dx > reach) inst.anchor = event.clientX - reach;
            else if (dx < -reach) inst.anchor = event.clientX + reach;
            inst.touchSteer = clamp((event.clientX - inst.anchor) / reach, -1, 1);
        });
        var lift = function (event) {
            inst.pointers.delete(event.pointerId);
            if (event.pointerId === inst.steerId) { inst.steerId = null; inst.touchSteer = 0; }
        };
        listen(host, 'pointerup', lift);
        listen(host, 'pointercancel', lift);
        listen(host, 'contextmenu', function (event) { event.preventDefault(); });

        var resize = function () {
            var css = canvas.clientWidth || host.clientWidth || W;
            var ratio = Math.min(2, window.devicePixelRatio || 1);
            var wide = Math.min(css, (canvas.clientHeight || css * 0.75) * 4 / 3);
            var scale = clamp(Math.ceil(wide * ratio / W * 4) / 4, 1, inst.cap);
            inst.compact = wide < 520;
            if (scale !== inst.scale) {
                inst.scale = scale;
                canvas.width = Math.round(W * scale);
                canvas.height = Math.round(H * scale);
            }
        };
        resize();
        if (window.ResizeObserver) {
            inst.observer = new ResizeObserver(resize);
            inst.observer.observe(host);
        }

        var frame = function (now) {
            if (instances.get(windowId) !== inst) return;
            inst.raf = requestAnimationFrame(frame);
            var dt = inst.last ? Math.min(0.1, Math.max(0, (now - inst.last) / 1000)) : 1 / 60;
            inst.last = now;
            // a machine that cannot fill the sharp picture in time gets the plain one, once and for good
            if (inst.scale > 1 && dt < 0.1 && inst.mode !== 'paused' && inst.assets.ready) {
                inst.spent += dt;
                if (++inst.frames === 90) {
                    inst.slow = inst.spent / 90 > 0.024 ? inst.slow + 1 : 0;
                    inst.frames = 0;
                    inst.spent = 0;
                    if (inst.slow >= 2) { inst.cap = 1; resize(); }
                }
            }
            advance(inst, dt);
        };
        inst.raf = requestAnimationFrame(frame);
        canvas.focus({ preventScroll: true });
        return inst;
    }

    function newDemo(inst) {
        var Sim = window.SysWorldRegattaSim;
        inst.sim = Sim.create(inst.seed);
        inst.drive = Sim.driver(inst.sim, 'ace');
        inst.sim.step(Sim.STEP, { start: true });
        inst.sim.warp(520 + (inst.seed % 5) * 260, 64);
        inst.view.reset();
    }

    function startRace(inst) {
        inst.sim = window.SysWorldRegattaSim.create(inst.seed++);
        inst.drive = null;
        inst.sim.step(window.SysWorldRegattaSim.STEP, { start: true });
        inst.sim.step(0, {});
        inst.mode = 'play';
        inst.record = false;
        inst.banner = null;
        inst.noteTime = 0;
        inst.view.reset();
        inst.sound.event('start');
        inst.sound.music();
    }

    // space, enter, click or tap: what it means depends on the screen
    function press(inst) {
        if (inst.mode === 'title') { if (inst.assets.ready) startRace(inst); return; }
        if (inst.mode === 'paused') { togglePause(inst); return; }
        inst.tap = true;
    }

    function togglePause(inst) {
        if (inst.mode === 'play') {
            var phase = inst.sim.state.phase;
            if (phase !== 'race' && phase !== 'count') return;
            inst.mode = 'paused';
            inst.sound.event('pause');
            inst.sound.quiet(true);
        } else if (inst.mode === 'paused') {
            inst.mode = 'play';
            inst.resume = 1.5;
            inst.sound.quiet(false);
        }
    }

    function readPad(inst, input) {
        var pads = navigator.getGamepads ? navigator.getGamepads() : null;
        if (!pads) return;
        for (var i = 0; i < pads.length; i++) {
            var pad = pads[i];
            if (!pad || !pad.connected) continue;
            var b = function (n) { return !!(pad.buttons[n] && pad.buttons[n].pressed); };
            var x = pad.axes[0] || 0;
            if (Math.abs(x) > 0.18) input.steer = clamp((x - Math.sign(x) * 0.18) / 0.72, -1, 1);
            if (b(14)) input.steer = -1;
            if (b(15)) input.steer = 1;
            if (b(7) || b(0)) input.throttle = true;
            if (b(6) || b(1)) input.brake = true;
            var turbo = b(2) || b(5) || b(3);
            var go = b(9) || b(0);
            if (turbo) input.turbo = true;
            if (go && !inst.pad.go) press(inst);
            if (b(9) && !inst.pad.pause && inst.mode !== 'title') togglePause(inst);
            inst.pad.go = go;
            inst.pad.pause = b(9);
            return;
        }
    }

    function note(inst, text, colour) {
        inst.note = text;
        inst.noteColour = colour;
        inst.noteTime = 1.3;
    }

    function handleEvents(inst) {
        var events = inst.sim.state.events, L = inst.words, s = inst.sim.state, view = inst.view;
        for (var i = 0; i < events.length; i++) {
            var e = events[i];
            if (e.type === 'land') view.burst(view.playerSpot.x, 420, 30 + e.value * 50, 120 + e.value * 130);
            else if (e.type === 'crash') view.burst(view.playerSpot.x, 400, 90, 260);
            else if (e.type === 'rub') view.burst(view.playerSpot.x - e.value * 80, 380, 18, 110);
            if (e.type === 'land') inst.shake = Math.max(inst.shake, 0.25 + e.value * 0.5);
            if (e.type === 'crash') inst.shake = 1;
            if (e.type === 'bump' || e.type === 'rub') inst.shake = Math.max(inst.shake, 0.3);
            if (inst.mode !== 'play') continue;
            inst.sound.event(e.type, e.value);
            if (e.type === 'go') { inst.banner = 'go'; inst.bannerTime = 1.2; }
            else if (e.type === 'leg') { inst.banner = 'leg'; inst.bannerTime = 3.2; inst.extra = e.value; }
            else if (e.type === 'gate') note(inst, L.gate + ' +' + e.value, '#ffe04a');
            else if (e.type === 'jump') note(inst, L.jump + ' +' + e.value, '#8fe8ff');
            else if (e.type === 'overtake') note(inst, L.overtake + ' +' + e.value, '#8fff9a');
            else if (e.type === 'crash') note(inst, L.crash, '#ff6a5a');
            else if (e.type === 'refill') note(inst, L.refill, '#ff9a3a');
            else if (e.type === 'over' || e.type === 'finish') {
                var score = Math.floor(s.score);
                inst.record = score > (inst.ctx.best.get() || 0);
                if (inst.record) inst.ctx.best.set(score);
                inst.sound.musicOff(e.type === 'finish' ? 2.5 : 1);
                inst.banner = null;
                inst.noteTime = 0;
            }
        }
        events.length = 0;
    }

    function advance(inst, dt) {
        var canvas = inst.canvas, g = inst.g;
        if (!canvas.isConnected) return;
        var active = !inst.ctx.isActive || inst.ctx.isActive();
        if (!active && inst.mode === 'play') togglePause(inst);
        if (!active && inst.wasIdle) return;        // one last picture, then rest
        inst.wasIdle = !active;
        inst.time += dt;
        g.setTransform(inst.scale, 0, 0, inst.scale, 0, 0);
        g.imageSmoothingEnabled = true;
        g.imageSmoothingQuality = 'high';

        if (!inst.assets.ready) {
            g.fillStyle = '#14082e';
            g.fillRect(0, 0, W, H);
            var message = inst.assets.failed ? inst.words.failed : inst.words.loading + '.'.repeat(1 + (Math.floor(inst.time * 3) % 3));
            fitted(g, message, W / 2, H / 2 - 10, 3, '#ffd83a', W - 40);
            return;
        }

        var sim = inst.sim, s = sim.state, input = inst.input, keys = inst.keys;
        input.steer = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
        input.throttle = keys.up;
        input.brake = keys.down;
        input.turbo = keys.space;
        if (inst.steerId != null) { input.steer = inst.touchSteer; }
        if (inst.touching) input.throttle = true;
        if (inst.taps > 0) { input.turbo = true; inst.taps = 0; }
        input.start = inst.tap;
        inst.tap = false;
        readPad(inst, input);
        sim = inst.sim;
        s = sim.state;

        var step = dt;
        if (inst.mode === 'title') {
            sim.step(dt, inst.drive(dt));
            if (s.phase !== 'race' || s.raceTime > 45) newDemo(inst);
        } else if (inst.mode === 'paused') {
            step = 0;
        } else if (inst.resume > 0) {
            inst.resume -= dt;
            step = 0;
        } else {
            var wasPhase = s.phase;
            sim.step(dt, input);
            // a new round from the result screens brings the music back
            if ((wasPhase === 'over' || wasPhase === 'finish') && s.phase === 'count') {
                inst.record = false;
                inst.view.reset();
                inst.sound.event('start');
                inst.sound.music();
            }
        }
        sim = inst.sim;
        s = sim.state;
        handleEvents(inst);

        inst.shake = Math.max(0, inst.shake - step * 2.2);
        inst.scene.dt = step;
        inst.scene.time = inst.time;
        inst.scene.shake = inst.shake + (s.player.off && !s.player.air ? clamp(s.player.v / 60, 0, 1) * 0.22 : 0);
        inst.view.render(g, sim, inst.assets, inst.scene);

        if (inst.mode === 'play' || inst.mode === 'paused') {
            var p = s.player;
            var gain = inst.mode === 'play' && active ? (s.phase === 'over' ? 0.06 : s.phase === 'finish' ? 0.11 : p.air ? 0.15 : 0.24) : 0;
            var revs = s.phase === 'count' ? 0.14 + (input.throttle ? 0.35 : 0) : clamp(p.v / 98 + (p.air ? 0.18 : 0), 0, 1.2);
            inst.sound.engine(revs, input.throttle || p.turbo > 0 ? 1 : 0.25, gain);
        }

        // with reduced motion every blinking line stands still and lit
        var blink = inst.scene.reduced ? 0.1 : inst.time;
        if (inst.mode === 'title') {
            drawTitleScreen(g, inst, blink);
            return;
        }
        var since = s.t - s.finishedAt;
        if (s.phase === 'over') { drawOver(g, inst, since, blink); return; }
        if (s.phase === 'finish') { drawFinish(g, inst, since, blink); return; }

        drawHud(g, sim, inst.words, blink, inst.compact);
        drawMessages(g, inst, dt, step);
        if (inst.mode === 'paused') {
            g.fillStyle = 'rgba(20,8,46,0.62)';
            g.fillRect(0, 0, W, H);
            g.fillStyle = 'rgba(0,0,0,0.22)';
            for (var y = 0; y < H; y += 4) g.fillRect(0, y, W, 2);
            panel(g, 120, 168, W - 240, 132, 0.95);
            drawTitle(g, inst.words.paused, W / 2, 190, 8, '#ffffff', '#8fe8ff', W - 270);
            fitted(g, inst.words.resume, W / 2, 268, 2, '#ffd83a', W - 270);
        } else if (inst.resume > 0) {
            drawTitle(g, digits(Math.ceil(inst.resume * 2)), W / 2, 180, 12, '#ffffff', '#ffd83a');
        }
    }

    function drawMessages(g, inst, dt, step) {
        var s = inst.sim.state, L = inst.words;
        if (s.phase === 'count') {
            var n = Math.ceil(s.count - 0.4);
            if (n >= 1 && n <= 3) drawTitle(g, digits(n), W / 2, 158, 10, '#ffffff', '#ff5a4a');
            var name = L.legShort[0] + ': ' + L.legs[0];
            var plate = Math.min(W - 40, textWidth(name, 2) + 28);
            panel(g, (W - plate) / 2, 114, plate, 28, 0.7);
            fitted(g, name, W / 2, 121, 2, '#ffffff', W - 60);
        }
        if (inst.banner) {
            inst.bannerTime -= step;
            if (inst.bannerTime <= 0) inst.banner = null;
            else if (inst.banner === 'go') drawTitle(g, L.go, W / 2, 142, 11, '#ffffff', '#4dff6a');
            else {
                var age = 3.2 - inst.bannerTime;
                var slide = (1 - smooth(age / 0.3)) * W;
                g.save();
                g.translate(slide, 0);
                panel(g, -10, 98, W + 20, 104, 0.6);
                fitted(g, L.legShort[s.leg] + ': ' + L.legs[s.leg], W / 2, 111, 2, '#8fe8ff', W - 40);
                drawTitle(g, L.extended, W / 2, 137, 5, '#ffe04a', '#ff6a3a');
                if (inst.scene.reduced || Math.sin(inst.time * 11) > -0.4) drawText(g, L.time + ' +' + inst.extra, W / 2, 178, 2, '#ffffff', 0.5);
                g.restore();
            }
        }
        if (inst.noteTime > 0 && !(inst.banner === 'leg')) {
            inst.noteTime -= step;
            var rise = (1.3 - inst.noteTime) * 16;
            fitted(g, inst.note, W / 2, 214 - rise, inst.compact ? 3 : 2, inst.noteColour, W - 60);
        }
    }

    function dispose(windowId) {
        var inst = instances.get(windowId);
        if (!inst) return;
        instances.delete(windowId);
        cancelAnimationFrame(inst.raf);
        inst.raf = 0;
        if (inst.observer) inst.observer.disconnect();
        inst.listeners.forEach(function (l) { l[0].removeEventListener(l[1], l[2], l[3]); });
        inst.listeners.length = 0;
        inst.sound.dispose();
        inst.pointers.clear();
        if (inst.canvas.parentNode) inst.canvas.parentNode.removeChild(inst.canvas);
        inst.canvas.width = inst.canvas.height = 1;
        inst.sim = inst.drive = inst.view = inst.assets = null;
        if (!instances.size) {
            P.releaseArt();
            numberCache.clear();
            P.releaseWaves();
        }
    }

    // ---------------------------------------------------------------- attract screen

    // The idle cabinet: the computer drives the real race. Half-resolution water and a shorter view keep
    // a frame cheap; no sound.
    function attract(canvas, dt, ctx) {
        var a = attracts.get(canvas);
        if (!a) {
            var Sim = window.SysWorldRegattaSim;
            a = {
                sim: Sim.create(88), drive: null, view: createView({ q: 0.45, depth: 110 }), assets: loadAssets(ctx),
                time: 0, words: words(ctx), g: canvas.getContext('2d'), spot: 0,
                scene: { dt: 0, time: 0, reduced: true, shake: 0, info: null }
            };
            a.scene.info = { labels: a.words, phase: 'race', count: 0, assets: null };
            a.drive = Sim.driver(a.sim, 'ace');
            a.sim.step(Sim.STEP, { start: true });
            a.sim.warp(520, 66);
            attracts.set(canvas, a);
        }
        a.wait = (a.wait || 0) + clamp(+dt || 0, 0, 0.1);
        // thirty pictures a second are plenty for a screen across the hall
        if (a.drawn && a.wait < 0.031) return;
        a.drawn = true;
        dt = Math.min(0.1, a.wait);
        a.wait = 0;
        a.time += dt;
        var g = a.g;
        var k = canvas.width / W;
        g.setTransform(k, 0, 0, canvas.height / H, 0, 0);
        if (!a.assets.ready) {
            a.drawn = false;
            g.fillStyle = '#14082e';
            g.fillRect(0, 0, W, H);
            buildWaves();
            drawTitle(g, 'REGATTA 88', W / 2, 200, 8, '#ffe04a', '#ff5a4a');
            return;
        }
        buildWaves();
        a.sim.step(dt, a.drive(dt));
        a.sim.state.events.length = 0;
        // every few seconds the show moves on to another place
        a.spot += dt;
        if (a.spot > 9 || a.sim.state.phase !== 'race') {
            a.spot = 0;
            var course = a.sim.course;
            a.next = ((a.next || 0) + 1) % 5;
            a.sim.state.time = 90;
            if (a.sim.state.phase === 'race') a.sim.warp(course.legStart[a.next] + 420, 66);
            else { a.sim = window.SysWorldRegattaSim.create(88); a.drive = window.SysWorldRegattaSim.driver(a.sim, 'ace'); a.sim.step(window.SysWorldRegattaSim.STEP, { start: true }); a.sim.warp(520, 66); }
            a.view.reset();
        }
        a.scene.dt = dt;
        a.scene.time = a.time;
        g.imageSmoothingEnabled = true;
        a.view.render(g, a.sim, a.assets, a.scene);
        drawMarquee(g, a.assets, W / 2, 18, 420);
        if (Math.sin(a.time * 4) > -0.3) drawTitle(g, a.words.ride, W / 2, 440, 3, '#ffffff', '#ffd83a');
    }

    window.SysWorldGames = window.SysWorldGames || {};
    window.SysWorldGames.regatta = {
        width: W,
        height: H,
        render: render,
        dispose: dispose,
        attract: attract
    };
})();
