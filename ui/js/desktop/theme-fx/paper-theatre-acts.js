(function () {
    'use strict';

    // What the paper theatre does to the windows: a foot stamps a closed window flat, golden dentures bite it away or a hand
    // carries it off; the tongue of the taskbar pulls a minimised window in; a dragged window runs on chicken legs.
    // All of it is plain pictures in the effect layer, moved by Web Animations on transform and opacity. Nothing runs between two acts.

    const BASE = '/img/themes/paper-theatre/acts/', EXITS = ['stomp', 'bite', 'snatch'], CELLS = 16, PIECES = 46;
    // Measures of the pictures at 1:1, `pin` is the point that is put on the stage.
    const PARTS = { foot: [620, 1518, .5, .985], upper: [720, 320, .5, 1], lower: [720, 337, .5, 0], burst: [440, 450, .5, .5], tongue: [150, 1500, .5, .02], hand: [190, 427, .6, .985], spread: [330, 526, .5, .93], thigh: [88, 152, .5255, .0905], shank: [102, 159, .3396, .0905] };
    const SIGNS = [12, 13, 14, 15], BITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v)), between = (a, b) => a + Math.random() * (b - a);

    function create({ layer, size, floorAt, thump }) {
        const running = new Set(); let live = 0, paused = false, disposed = false, turn = 0, legs = null, played = [];
        const address = name => BASE + name + '.webp?v=' + encodeURIComponent(window.BUILD_VERSION || 'dev');
        const ready = {}; for (const name of Object.keys(PARTS).concat('scraps')) { const img = new Image(); img.decoding = 'async'; img.onload = () => { ready[name] = true; }; img.src = address(name); ready[name] = false; }
        const px = v => v.toFixed(1) + 'px', move = (x, y, r, sx, sy) => `translate3d(${px(x)},${px(y)},0) rotate(${(r || 0).toFixed(2)}deg) scale(${(sx === undefined ? 1 : sx).toFixed(3)},${(sy === undefined ? sx === undefined ? 1 : sx : sy).toFixed(3)})`;

        // A picture whose pin lies at 0,0 of the layer; every key frame moves the pin.
        function part(name, wide, parent) {
            const [w, h, ax, ay] = PARTS[name], k = wide / w, node = document.createElement('div');
            node.className = 'vd-fx-crazy-act'; node.dataset.act = name;
            node.style.cssText = `position:absolute;left:${px(-w * k * ax)};top:${px(-h * k * ay)};width:${px(w * k)};height:${px(h * k)};transform-origin:${ax * 100}% ${ay * 100}%;background:url("${address(name)}") 0 0/100% 100% no-repeat;pointer-events:none;`;
            (parent || layer).appendChild(node); live++;
            return node;
        }
        function scrap(cell, wide) {
            const node = document.createElement('div'), x = cell % 4, y = cell >> 2;
            node.className = 'vd-fx-crazy-act'; node.dataset.act = 'scrap';
            node.style.cssText = `position:absolute;left:${px(-wide / 2)};top:${px(-wide / 2)};width:${px(wide)};height:${px(wide)};background:url("${address('scraps')}") ${x * 100 / 3}% ${y * 100 / 3}%/400% 400% no-repeat;pointer-events:none;`;
            layer.appendChild(node); live++;
            return node;
        }
        function drop(node) { if (node.isConnected) { node.remove(); live--; } }
        function play(node, frames, options, keep) {
            const a = node.animate(frames, Object.assign({ fill: 'both', easing: 'linear' }, options)); running.add(a);
            const end = () => { running.delete(a); if (!keep) drop(node); };
            a.onfinish = end; a.oncancel = end; if (paused) a.pause();
            return a;
        }
        function later(ms, fn) { const node = document.createElement('i'); layer.appendChild(node); live++; const a = play(node, [{ opacity: 0 }, { opacity: 0 }], { duration: Math.max(1, ms) }); a.addEventListener('finish', () => { if (!disposed) fn(); }); }

        function burst(x, y, wide, sign) {
            if (disposed || live > PIECES) return;
            const tilt = between(-24, 24);
            play(part('burst', wide), [{ transform: move(x, y, tilt - 50, .1), opacity: 1, easing: 'cubic-bezier(.2,.9,.3,1.4)' }, { transform: move(x, y, tilt, 1.06), opacity: 1, offset: .42 }, { transform: move(x, y, tilt + 4, 1), opacity: 1, offset: .72, easing: 'ease-in' }, { transform: move(x, y, tilt + 30, .05), opacity: 1 }], { duration: 560 });
            if (sign !== false) play(scrap(SIGNS[Math.floor(Math.random() * SIGNS.length)], wide * .46), [{ transform: move(x, y, -30, .1), easing: 'cubic-bezier(.2,.9,.3,1.5)' }, { transform: move(x, y, 8, 1.1), offset: .5 }, { transform: move(x, y - 8, -4, 1), offset: .78, easing: 'ease-in' }, { transform: move(x, y - 16, 20, .05) }], { duration: 640 });
        }
        function scraps(x, y, spread, count) {                          // torn paper, springs and buttons fly out and fall
            const { height } = size();
            for (let i = 0; i < count && live < PIECES; i++) {
                const vx = between(-1, 1) * spread, rise = between(90, 250), fall = Math.min(height - y + 60, between(240, 460)), r = between(-540, 540);
                play(scrap(BITS[Math.floor(Math.random() * BITS.length)], between(28, 52)), [{ transform: move(x + vx * .15, y, 0, .5), easing: 'cubic-bezier(.15,.7,.4,1)' }, { transform: move(x + vx * .7, y - rise, r * .45, 1), offset: .4, easing: 'cubic-bezier(.5,0,.85,.6)' }, { transform: move(x + vx, y + fall, r, .9) }], { duration: between(720, 1050) });
            }
        }

        // ---- Closing: three ends, one after the other. The class of the shell carries the window itself (css/desktop-theme-crazy.css).
        function close(element, rect) {
            const kinds = EXITS.filter(kind => kind !== 'bite' || rect.width < 1000), kind = kinds[turn++ % kinds.length], cx = rect.x + rect.width / 2, bottom = rect.y + rect.height;
            if (element) element.dataset.crazyExit = kind;
            played.push(kind);
            if (kind === 'stomp') {
                const wide = clamp(Math.max(rect.width * .62, (bottom + 60) / 2.41), 170, 900), foot = part('foot', wide), up = -40;
                play(foot, [{ transform: move(cx, up, -3), easing: 'cubic-bezier(.6,0,.9,.4)' }, { transform: move(cx, bottom + 4, 0), offset: .14 }, { transform: move(cx, bottom + 4, 0, 1.07, .95), offset: .2 }, { transform: move(cx, bottom + 4, 0), offset: .27 }, { transform: move(cx, bottom + 4, 2.5), offset: .4 }, { transform: move(cx, bottom + 4, -1), offset: .56, easing: 'cubic-bezier(.6,0,.8,.5)' }, { transform: move(cx, up, 4) }], { duration: 1080 });
                later(150, () => { if (thump) thump(); scraps(cx, bottom - 20, rect.width * .62, 12); burst(cx + wide * .5, bottom - 60, clamp(rect.width * .3, 130, 240), false); });
            } else if (kind === 'bite') {
                const wide = clamp(rect.width * 1.12, 220, 980), cy = rect.y + rect.height / 2, off = rect.height / 2 + 26, shut = 'cubic-bezier(.7,0,.9,.5)', tall = wide * 337 / 720;
                const jaw = (name, s) => play(part(name, wide), [{ transform: move(cx, cy + s * (off + tall), s * -5), opacity: 1 }, { transform: move(cx, cy + s * off, 0), opacity: 1, offset: .16, easing: shut }, { transform: move(cx, cy - s * 4, 0), offset: .32 }, { transform: move(cx, cy + s * 30, s * 3), offset: .43 }, { transform: move(cx, cy - s * 4, 0), offset: .52 }, { transform: move(cx, cy + s * 24, s * -3), offset: .62 }, { transform: move(cx, cy - s * 4, 0), offset: .71, easing: 'cubic-bezier(.5,0,.8,.4)' }, { transform: move(cx, cy + 60, 14, .04), opacity: 1 }], { duration: 1050 });
                jaw('lower', 1); jaw('upper', -1); later(330, () => scraps(cx, cy, rect.width * .6, 9)); later(560, () => scraps(cx, cy, rect.width * .5, 5));
            } else {
                const wide = clamp(rect.width * .3, 120, 240), y = rect.y + 34, away = -bottom - 90;
                if (element) element.style.setProperty('--vd-theme-crazy-away', px(away));
                play(part('spread', wide), [{ transform: move(cx, -30, 8) }, { transform: move(cx, y, 0), offset: .335, easing: 'steps(1,end)' }, { transform: move(cx, -4000), offset: .34 }, { transform: move(cx, -4000) }], { duration: 430 });
                play(part('hand', wide * .62), [{ transform: move(cx, -4000), easing: 'steps(1,end)' }, { transform: move(cx, y, 0), offset: .335 }, { transform: move(cx, y + 10, -3), offset: .447, easing: 'cubic-bezier(.6,0,.9,.6)' }, { transform: move(cx, y + away, 6) }], { duration: 430 });
            }
            return kind;
        }
        function open(rect) {                                           // two fingers let the window down on its thread
            if (live > PIECES) return;
            const wide = clamp(rect.width * .16, 84, 132), cx = rect.x + rect.width / 2, y = rect.y - 4;
            play(part('hand', wide), [{ transform: move(cx, y - 74, 0), easing: 'cubic-bezier(.3,.7,.4,1)' }, { transform: move(cx, y + 6, 0), offset: .4 }, { transform: move(cx, y - 10, -6), offset: .56, easing: 'cubic-bezier(.5,0,.8,.5)' }, { transform: move(cx, -30, 10) }], { duration: 900 });
        }
        // ---- Tongue: runs from the button in the taskbar to the window and back. `out` = the window comes out of the mouth.
        function tongue(rect, from, out) {
            const to = [rect.x + rect.width / 2, rect.y + rect.height * .55], dx = to[0] - from[0], dy = to[1] - from[1], far = Math.max(60, Math.hypot(dx, dy)), r = Math.atan2(dx, -dy) * 180 / Math.PI, wide = clamp(far / 9, 64, 128), at = (k, w) => move(from[0] + dx * k, from[1] + dy * k, r + (w || 0));
            const node = part('tongue', wide);
            if (out) play(node, [{ transform: at(-.06), easing: 'cubic-bezier(.2,.8,.3,1)' }, { transform: at(1), offset: .46 }, { transform: at(.95, 4), offset: .6 }, { transform: at(-.1) }], { duration: 640 });
            else play(node, [{ transform: at(-.06), easing: 'cubic-bezier(.1,.9,.3,1)' }, { transform: at(1.04), offset: .3 }, { transform: at(1), offset: .42, easing: 'cubic-bezier(.6,0,.9,.6)' }, { transform: at(-.1) }], { duration: 460 });
        }
        function settleDown(rect) { const { width } = size(), wide = clamp(rect.width * .2, 110, 200); burst(clamp(rect.x + 20, 40, width - 40), Math.max(rect.y + 10, 40), wide, true); scraps(rect.x + rect.width / 2, rect.y + 30, rect.width * .5, 8); }

        // ---- Legs of a dragged window -----------------------------------------------------------------------------------------------------
        function run(rect) {
            if (!legs) {
                const box = document.createElement('div'), pairs = rect.width > 620 ? 2 : 1, wide = clamp(rect.width * .075, 40, 60); box.className = 'vd-fx-crazy-legs'; box.style.cssText = 'position:absolute;left:0;top:0;width:0;height:0;pointer-events:none;';
                layer.appendChild(box); live++; legs = { box, moves: [], x: rect.x, face: 1, speed: 0 };
                for (let i = 0; i < pairs * 2; i++) {
                    const hip = document.createElement('div'), place = pairs === 1 ? .5 : i < 2 ? .22 : .78, side = i % 2; hip.style.cssText = `position:absolute;left:${px(rect.width * place + (side ? 1 : -1) * wide * .55)};top:8px;`; hip.dataset.place = place;
                    box.appendChild(hip);
                    const thigh = part('thigh', wide, hip), knee = document.createElement('div'); knee.style.cssText = `position:absolute;left:52%;top:90%;`; thigh.appendChild(knee);
                    const shank = part('shank', wide * 1.16, knee), half = side ? -240 : 0;
                    legs.moves.push(play(thigh, [{ transform: 'rotate(-48deg)' }, { transform: 'rotate(38deg)', offset: .5 }, { transform: 'rotate(-48deg)' }], { duration: 480, iterations: Infinity, delay: half, easing: 'linear' }), play(shank, [{ transform: 'rotate(18deg)' }, { transform: 'rotate(10deg)', offset: .5 }, { transform: 'rotate(84deg)', offset: .75 }, { transform: 'rotate(18deg)' }], { duration: 480, iterations: Infinity, delay: half }));
                }
                box.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 90 });
            }
            const pace = Math.abs(rect.x - legs.x); if (pace > 1.5) legs.face = rect.x > legs.x ? 1 : -1;
            legs.speed = legs.speed * .8 + pace * .2; legs.x = rect.x;
            for (const a of legs.moves) a.playbackRate = clamp(.5 + legs.speed * .16, .5, 2.6);
            legs.box.style.transform = legs.face > 0 ? `translate3d(${px(rect.x)},${px(rect.y + rect.height)},0)` : `translate3d(${px(rect.x + rect.width)},${px(rect.y + rect.height)},0) scaleX(-1)`;
        }
        function halt() {                                               // the legs are pulled in
            if (!legs) return;
            const { box, moves } = legs, from = box.style.transform; legs = null;
            play(box, [{ transform: from }, { transform: from + ' scale(1,.02)' }], { duration: 170, easing: 'ease-in' }).addEventListener('finish', () => { live -= box.querySelectorAll('.vd-fx-crazy-act').length; moves.forEach(a => { a.onfinish = a.oncancel = null; running.delete(a); a.cancel(); }); });
        }

        return {
            close, open, tongue, settleDown, run, halt, burst, scraps,
            pause() { paused = true; running.forEach(a => a.pause()); },
            resume() { paused = false; running.forEach(a => a.play()); },
            next(kind) { const i = EXITS.indexOf(kind); if (i >= 0) turn = i; },
            inspect: () => ({ live: layer.querySelectorAll('.vd-fx-crazy-act').length, legs: !!legs, played: played.slice(-6), loaded: Object.values(ready).filter(Boolean).length, floor: floorAt() }),
            dispose() { disposed = true; running.forEach(a => { a.onfinish = a.oncancel = null; a.cancel(); }); running.clear(); legs = null; layer.replaceChildren(); live = 0; }
        };
    }

    window.AuraPaperTheatreActs = Object.freeze({ create, EXITS, CELLS });
})();
