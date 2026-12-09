/* AuraSaga stage: the single canvas pipeline: crossfade, drift, layers, grade, card, hover label and frame loop. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const FRAME_MS = 33.3;          // at most 30 frames per second
    const IDLE_FRAME_MS = 100;      // 10 per second after 180 s without input
    const IDLE_AFTER_MS = 180000;
    const CAP_TOLERANCE_MS = 2;     // vsync jitter: a frame 31.3 ms after the last one may draw
    const FADE_MS = 450;
    const REDUCED_FADE_MS = 120;
    const GRADE_MS = 1200;
    const FX_FADE_S = 0.8;
    const DRIFT_PERIOD_MS = 40000;
    const MAX_W = 1920;
    const MAX_H = 1080;
    const MAX_TEXT = 60;
    const PASSES = ['back', 'front', 'post'];

    function clip(text) {
        return Array.from(typeof text === 'string' ? text : '').slice(0, MAX_TEXT).join('');
    }

    function smooth(k) {
        const x = Math.max(0, Math.min(1, k));
        return x * x * (3 - 2 * x);
    }

    function sameHit(a, b) {
        return a === b || (!!a && !!b && a.kind === b.kind && a.id === b.id);
    }

    // Used when the caller passes no art object: nothing loads and nothing draws from sheets.
    const NO_ART = Object.freeze({
        picture: function () { return Promise.resolve(null); },
        has: function () { return false; },
        ending: function () { return Promise.resolve(null); },
        sheet: function () { return Promise.resolve(false); },
        info: function () { return null; },
        frameAt: function () { return 0; },
        drawFrame: function () { return false; }
    });

    function create(parent, session, artApi) {
        const kit = SG.kit;
        const art = artApi || NO_ART;
        const sess = session || {};
        const signal = sess.signal;
        const wrap = kit.el('div', 'sg-stage-wrap');
        const canvas = kit.el('canvas', 'sg-stage');
        const label = kit.el('span', 'sg-hot-label');
        const card = kit.el('div', 'sg-card');
        const cardOrn = kit.el('canvas', 'sg-orn');
        const cardText = kit.el('span', 'sg-card-text');
        kit.attr(canvas, 'role', 'img');
        kit.attr(canvas, 'aria-label', textOf('saga.ui.a11y.stage'));
        kit.attr(label, 'hidden', true);
        kit.attr(card, 'hidden', true);
        kit.attr(cardOrn, 'width', 240);
        kit.attr(cardOrn, 'height', 22);
        card.appendChild(cardOrn);
        card.appendChild(cardText);
        wrap.appendChild(canvas);
        wrap.appendChild(label);
        wrap.appendChild(card);
        if (parent) parent.appendChild(wrap);
        const ctx = canvas.getContext('2d');

        let disposed = false;
        let active = true;
        let reduced = kit.reduced(sess.settings);
        let bw = canvas.width;
        let bh = canvas.height;
        let cur = null;                 // { scene, pic, phase, sx, sy, plate, plateKey, sheets, picDrawn }
        let layout = null;
        let layoutDirty = true;
        let dirty = true;
        let frameCancel = null;
        let lastDraw = null;
        let drawCount = 0;
        let lastInput = kit.clock.now();
        let sceneStart = lastInput;
        let fade = null;                // { start, ms, resolve, cancel }
        let snap = null;
        let grade = { from: null, to: null, start: 0, ms: 0 };
        const fxs = [];                 // { fx, id, key, a, target }
        const meters = Object.create(null);
        const loaded = Object.create(null);
        let loadedCount = 0;
        let drawnIds = [];              // sheet ids drawn in the last frame
        let pack = null;
        let hovered = null;
        let hoverBox = null;
        let onHitFn = null;
        let cardCancel = null;
        let dS = 1;
        let dX = 0;
        let dY = 0;
        const frameCtx = { t: 0, reduced: false, alpha: 1, meters: meters };
        const spriteOpts = { reduced: false, alpha: 1 };
        const offs = [];

        function textOf(key) {
            const T = sess.T;
            if (!T || typeof T.p !== 'function') return '';
            const s = T.p(key);
            return typeof s === 'string' ? s : '';
        }

        function titleOf(scene) {
            const T = sess.T;
            if (!T || typeof T.name !== 'function') return '';
            const s = T.name('place', scene.place);
            return typeof s === 'string' ? s : '';
        }

        // ---- frame loop -------------------------------------------------------------------

        function gradeMixing(now) {
            return grade.ms > 0 && now < grade.start + grade.ms;
        }

        function needsFrames(now) {
            if (fade || gradeMixing(now)) return true;
            for (let i = 0; i < fxs.length; i++) if (fxs[i].a !== fxs[i].target) return true;
            if (reduced) return false;
            if (cur && cur.pic && cur.scene.drift) return true;
            for (let i = 0; i < fxs.length; i++) if (fxs[i].fx.moving) return true;
            return !!layout && SG.stageSprites.animated(layout);
        }

        function schedule() {
            if (frameCancel || disposed || !active || !cur) return;
            if (!dirty && !needsFrames(kit.clock.now())) return;
            frameCancel = kit.clock.frame(tick);
        }

        function tick(now) {
            frameCancel = null;
            if (disposed || !active || !cur) return;
            const cap = now - lastInput > IDLE_AFTER_MS ? IDLE_FRAME_MS : FRAME_MS;
            if (lastDraw !== null && now - lastDraw < cap - CAP_TOLERANCE_MS) {
                frameCancel = kit.clock.frame(tick);
                return;
            }
            const dt = lastDraw === null ? 0 : Math.min(0.1, (now - lastDraw) / 1000);
            lastDraw = now;
            step(now, dt);
            render(now);
            drawCount += 1;
            dirty = false;
            schedule();
        }

        function markDirty() {
            dirty = true;
            schedule();
        }

        function input() {
            lastInput = kit.clock.now();
        }

        function step(now, dt) {
            for (let i = fxs.length - 1; i >= 0; i--) {
                const e = fxs[i];
                if (!reduced) e.fx.update(dt);
                if (e.a !== e.target) {
                    const d = dt / FX_FADE_S;
                    e.a = e.a < e.target ? Math.min(e.target, e.a + d) : Math.max(e.target, e.a - d);
                    if (reduced) e.a = e.target;
                }
                if (e.target === 0 && e.a === 0) dropFx(i);
            }
            if (grade.ms > 0 && now >= grade.start + grade.ms) {
                grade.from = grade.to;
                grade.ms = 0;
            }
        }

        // ---- drawing ----------------------------------------------------------------------

        function driftNow(now) {
            if (!cur.pic || !cur.scene.drift || reduced) {
                dS = 1;
                dX = 0;
                dY = 0;
                return;
            }
            const u = smooth(Math.abs(((now - sceneStart) / DRIFT_PERIOD_MS + cur.phase) % 1 * 2 - 1));
            dS = 1.04 + 0.04 * u;
            const amp = Math.min(0.03, (dS - 1) / 2 - 0.002);
            dX = bw * amp * cur.sx * (2 * u - 1);
            dY = bh * amp * cur.sy * (2 * u - 1);
        }

        function enterWorld() {
            ctx.save();
            if (dS !== 1) {
                ctx.translate(bw / 2 + dX, bh / 2 + dY);
                ctx.scale(dS, dS);
                ctx.translate(-bw / 2, -bh / 2);
            }
        }

        function drawFx(pass, now) {
            frameCtx.t = now - sceneStart;
            frameCtx.reduced = reduced;
            for (let i = 0; i < fxs.length; i++) {
                const e = fxs[i];
                if (e.fx.pass !== pass || e.a <= 0) continue;
                frameCtx.alpha = e.a;
                e.fx.draw(ctx, bw, bh, frameCtx);
            }
        }

        function drawPicture() {
            const pic = cur.pic;
            if (pic) {
                const iw = pic.naturalWidth || pic.width || 1600;
                const ih = pic.naturalHeight || pic.height || 900;
                const k = Math.max(bw / iw, bh / ih);
                ctx.drawImage(pic, (bw - iw * k) / 2, (bh - ih * k) / 2, iw * k, ih * k);
                cur.picDrawn = true;
                return;
            }
            const key = bw + 'x' + bh;
            if (!cur.plate || cur.plateKey !== key) {
                cur.plate = SG.stagePaint.plate(bw, bh, { look: cur.scene.look, seed: cur.scene.seed, title: titleOf(cur.scene) });
                cur.plateKey = key;
            }
            ctx.drawImage(cur.plate, 0, 0);
        }

        function currentGrade(now) {
            if (!gradeMixing(now)) return grade.to;
            return SG.stageGrade.mix(grade.from, grade.to, smooth((now - grade.start) / grade.ms));
        }

        function render(now) {
            const scene = cur.scene;
            const t = now - sceneStart;
            if (layoutDirty) {
                layout = SG.stageSprites.layout(scene, art, bw, bh);
                layoutDirty = false;
            }
            const sprites = layout.items.length > 0;
            spriteOpts.reduced = reduced;
            drawnIds = [];
            driftNow(now);
            enterWorld();
            drawPicture();
            if (sprites) drawnIds = drawnIds.concat(SG.stageSprites.draw(ctx, layout, 0, t, spriteOpts));
            ctx.restore();
            drawFx(PASSES[0], now);
            if (sprites) {
                enterWorld();
                drawnIds = drawnIds.concat(SG.stageSprites.draw(ctx, layout, 1, t, spriteOpts));
                ctx.restore();
            }
            drawFx(PASSES[1], now);
            if (sprites) {
                enterWorld();
                drawnIds = drawnIds.concat(SG.stageSprites.draw(ctx, layout, 2, t, spriteOpts));
                ctx.restore();
            }
            drawFx(PASSES[2], now);
            SG.stageGrade.apply(ctx, bw, bh, currentGrade(now), now);
            if (hoverBox) drawHover();
            if (fade) {
                const k = (now - fade.start) / fade.ms;
                if (snap && k < 1) {
                    ctx.save();
                    ctx.globalAlpha = 1 - smooth(k);
                    ctx.drawImage(snap, 0, 0, bw, bh);
                    ctx.restore();
                }
            }
        }

        function drawHover() {
            const glow = cur.scene.look && cur.scene.look.palette ? cur.scene.look.palette.glow : '#ffffff';
            enterWorld();
            ctx.strokeStyle = glow;
            ctx.shadowColor = glow;
            ctx.shadowBlur = 8;
            ctx.lineWidth = Math.max(1, bw / 1200);
            ctx.globalAlpha = 0.85;
            ctx.strokeRect(hoverBox[0], hoverBox[1], hoverBox[2], hoverBox[3]);
            ctx.restore();
        }

        // ---- scene changes ----------------------------------------------------------------

        function resolveGrade(id) {
            return id ? SG.stageGrade.resolve(pack, id) : null;
        }

        function fxKey(d) {
            return d.id + '|' + d.type + '|' + JSON.stringify(d.params);
        }

        const fxHooks = { wake: function () { if (!disposed) markDirty(); }, reduced: function () { return reduced; } };

        function dropFx(i) {
            const e = fxs.splice(i, 1)[0];
            if (e && e.fx.dispose) e.fx.dispose();
        }

        function syncFx(list, instant, seed) {
            for (let i = 0; i < fxs.length; i++) fxs[i].keep = false;
            for (let i = 0; i < list.length; i++) {
                const d = list[i];
                const key = fxKey(d);
                let found = null;
                for (let j = 0; j < fxs.length; j++) if (fxs[j].key === key) found = fxs[j];
                if (found) {
                    found.keep = true;
                    found.target = 1;
                    continue;
                }
                const fx = SG.stageFx.create(d, seed, fxHooks);
                if (fx) fxs.push({ fx: fx, id: d.id, key: key, a: instant ? 1 : 0, target: 1, keep: true });
            }
            for (let i = fxs.length - 1; i >= 0; i--) {
                if (fxs[i].keep) continue;
                if (instant) dropFx(i);
                else fxs[i].target = 0;
            }
        }

        function remember(id, img) {
            if (loadedCount >= 8) {
                Object.keys(loaded).forEach(function (k) { delete loaded[k]; });
                loadedCount = 0;
            }
            loaded[id] = img;
            loadedCount += 1;
        }

        function loadAssets(entry) {
            const scene = entry.scene;
            if (scene.image && !entry.pic) {
                art.picture(scene.image).then(function (img) {
                    if (disposed || !img) return;
                    remember(scene.image, img);
                    if (cur !== entry) return;
                    entry.pic = img;
                    markDirty();
                });
            }
            const seen = Object.create(null);
            scene.sprites.forEach(function (s) {
                if (seen[s.sheet]) return;
                seen[s.sheet] = true;
                art.sheet(s.sheet).then(function (ok) {
                    if (disposed || !ok || cur !== entry) return;
                    if (entry.sheets.indexOf(s.sheet) < 0) entry.sheets.push(s.sheet);
                    layoutDirty = true;
                    markDirty();
                });
            });
        }

        function finishFade() {
            if (!fade) return;
            const f = fade;
            fade = null;
            f.cancel();
            f.resolve();
            markDirty();
        }

        function enter(scene) {
            const rg = SG.rng.fromSeed(scene.seed, 'drift');
            cur = {
                scene: scene, pic: scene.image && loaded[scene.image] ? loaded[scene.image] : null,
                phase: rg.next(), sx: (rg.next() < 0.5 ? -1 : 1) * (0.5 + 0.5 * rg.next()), sy: (rg.next() < 0.5 ? -1 : 1) * (0.5 + 0.5 * rg.next()),
                plate: null, plateKey: '', sheets: [], picDrawn: false
            };
            sceneStart = kit.clock.now();
            layoutDirty = true;
            hovered = null;
            hoverBox = null;
            loadAssets(cur);
        }

        function takeSnap() {
            if (!snap || snap.width !== bw || snap.height !== bh) snap = kit.canvas(bw, bh);
            const c = snap.getContext('2d');
            if (!c) return false;
            c.clearRect(0, 0, bw, bh);
            c.drawImage(canvas, 0, 0, bw, bh);
            return true;
        }

        function sceneKey(scene) {
            return scene.seed + '|' + (scene.image || '');
        }

        function swap(scene, fadeMs) {
            input();
            finishFade();
            const ms = reduced ? Math.min(fadeMs, REDUCED_FADE_MS) : fadeMs;
            const had = !!cur && drawCount > 0 && ms > 0 && takeSnap();
            enter(scene);
            const g = resolveGrade(scene.grade);
            grade = { from: g, to: g, start: 0, ms: 0 };
            syncFx(scene.fx, true, scene.seed);
            let promise = Promise.resolve();
            if (had) {
                const start = kit.clock.now();
                promise = new Promise(function (resolve) {
                    fade = { start: start, ms: ms, resolve: resolve, cancel: kit.clock.after(ms + 20, finishFade) };
                });
            }
            markDirty();
            return promise;
        }

        function show(scene, opts) {
            if (disposed || !scene) return Promise.resolve();
            const wanted = opts && typeof opts.fadeMs === 'number' && Number.isFinite(opts.fadeMs) ? opts.fadeMs : FADE_MS;
            return swap(scene, Math.max(0, Math.min(5000, wanted)));
        }

        // The ending panel: true at once when the story lists the picture; the scene changes once it has loaded.
        // A failed load or a disposed stage keeps the current scene.
        function showEnding(id) {
            const name = 'ending_' + id;
            if (!art.has(name)) return false;
            art.ending(id).then(function (img) {
                if (disposed || !img || !cur) return;
                remember(name, img);
                const s = Object.assign({}, cur.scene, { image: name, sprites: [], hotspots: [], fx: [], grade: null, seed: 'ending:' + id });
                swap(s, 1500);
            });
            return true;
        }

        // Cue-driven changes of the same place: grade mix, effects in or out, sprites. A new place or picture fades.
        function update(scene) {
            if (disposed || !scene) return;
            if (!cur) {
                swap(scene, 0);
                return;
            }
            if (sceneKey(scene) !== sceneKey(cur.scene)) {
                swap(scene, FADE_MS);
                return;
            }
            input();
            const now = kit.clock.now();
            const next = resolveGrade(scene.grade);
            const from = currentGrade(now);
            cur.scene = scene;
            if (JSON.stringify(next) !== JSON.stringify(grade.to)) {
                grade = { from: from, to: next, start: now, ms: reduced ? REDUCED_FADE_MS : GRADE_MS };
            }
            syncFx(scene.fx, false, scene.seed);
            layoutDirty = true;
            loadAssets(cur);
            markDirty();
        }

        // ---- card, label, pointer ---------------------------------------------------------

        function showCard(text, ms) {
            if (disposed) return;
            input();
            if (cardCancel) cardCancel();
            const s = clip(text);
            if (!s) {
                kit.attr(card, 'hidden', true);
                return;
            }
            cardText.textContent = s;
            const look = cur && cur.scene.look ? cur.scene.look : null;
            SG.stagePaint.ornament(cardOrn, look ? look.ornament : 'rule', look);
            kit.attr(card, 'hidden', false);
            const wait = typeof ms === 'number' && Number.isFinite(ms) && ms > 0 ? Math.min(ms, 10000) : 1600;
            cardCancel = kit.clock.after(wait, function () {
                cardCancel = null;
                kit.attr(card, 'hidden', true);
            });
        }

        function setLabel(text) {
            const s = clip(text);
            if (!s) {
                kit.attr(label, 'hidden', true);
                return;
            }
            label.textContent = s;
            kit.attr(label, 'hidden', false);
        }

        function pointer(ev) {
            const rect = canvas.getBoundingClientRect();
            const cx = typeof ev.clientX === 'number' ? ev.clientX : 0;
            const cy = typeof ev.clientY === 'number' ? ev.clientY : 0;
            const out = { hit: null, cx: cx, cy: cy, lx: cx - rect.left, ly: cy - rect.top };
            if (!cur || !(rect.width > 0) || !(rect.height > 0)) return out;
            if (cur.scene.hotspots.length === 0 && cur.scene.sprites.length === 0) return out;
            if (layoutDirty) {
                layout = SG.stageSprites.layout(cur.scene, art, bw, bh);
                layoutDirty = false;
            }
            // undo the camera drift that the last frame applied, so hotspots follow the picture
            const px = (out.lx / rect.width * bw - bw / 2 - dX) / dS + bw / 2;
            const py = (out.ly / rect.height * bh - bh / 2 - dY) / dS + bh / 2;
            out.hit = SG.stageSprites.hit(layout, cur.scene.hotspots, px, py, bw, bh);
            return out;
        }

        function onMove(ev) {
            input();
            const p = pointer(ev);
            if (!sameHit(p.hit, hovered)) {
                hovered = p.hit;
                hoverBox = p.hit ? SG.stageSprites.boxOf(layout, cur.scene.hotspots, p.hit, bw, bh) : null;
                canvas.style.cursor = p.hit ? 'pointer' : '';
                markDirty();
                if (onHitFn) onHitFn(p.hit, -1, p.cx, p.cy);
            }
            label.style.left = p.lx + 'px';
            label.style.top = p.ly + 'px';
        }

        function onLeave() {
            if (!hovered) return;
            hovered = null;
            hoverBox = null;
            canvas.style.cursor = '';
            kit.attr(label, 'hidden', true);
            markDirty();
            if (onHitFn) onHitFn(null, -1, 0, 0);
        }

        function onClick(ev) {
            input();
            const p = pointer(ev);
            if (p.hit && onHitFn) onHitFn(p.hit, typeof ev.button === 'number' ? ev.button : 0, p.cx, p.cy);
        }

        // ---- size and state ---------------------------------------------------------------

        function applySize(cw, ch) {
            if (!(cw > 0) || !(ch > 0)) return;
            const dpr = Math.min(2, Number(kit.root.devicePixelRatio) || 1);
            const f = Math.min(1, MAX_W / (cw * dpr), MAX_H / (ch * dpr));
            const w = Math.max(1, Math.round(cw * dpr * f));
            const h = Math.max(1, Math.round(ch * dpr * f));
            if (w === bw && h === bh) return;
            canvas.width = w;
            canvas.height = h;
            bw = w;
            bh = h;
            layoutDirty = true;
            markDirty();
        }

        function resize() {
            applySize(canvas.clientWidth || wrap.clientWidth, canvas.clientHeight || wrap.clientHeight);
        }

        function setActive(b) {
            const on = b !== false;
            if (on === active) return;
            active = on;
            if (!on) {
                if (frameCancel) frameCancel();
                frameCancel = null;
                return;
            }
            lastDraw = null;
            markDirty();
        }

        function setReduced(b) {
            reduced = !!b;
            markDirty();
        }

        function setPack(p) {
            pack = p || null;
            if (cur) {
                const g = resolveGrade(cur.scene.grade);
                grade = { from: g, to: g, start: 0, ms: 0 };
                markDirty();
            }
        }

        function setMeter(id, value) {
            if (typeof id !== 'string' || typeof value !== 'number' || !Number.isFinite(value)) return;
            meters[id] = value;
            markDirty();
        }

        function dispose() {
            if (disposed) return;
            finishFade();
            disposed = true;
            if (frameCancel) frameCancel();
            frameCancel = null;
            if (cardCancel) cardCancel();
            cardCancel = null;
            while (fxs.length) dropFx(fxs.length - 1);
            while (offs.length) offs.pop()();
            if (wrap.parentNode) wrap.parentNode.removeChild(wrap);
            onHitFn = null;
            cur = null;
        }

        offs.push(kit.on(canvas, 'pointermove', onMove, signal));
        offs.push(kit.on(canvas, 'pointerleave', onLeave, signal));
        offs.push(kit.on(canvas, 'click', onClick, signal));
        offs.push(kit.observeSize(canvas, applySize, signal));
        offs.push(kit.onMotion(function () { setReduced(kit.reduced(sess.settings)); }, signal));
        offs.push(kit.watchActive(sess.shell, wrap, setActive, signal));
        resize();

        return {
            el: wrap,
            canvas: canvas,
            show: show,
            update: update,
            showEnding: showEnding,
            artState: function () {
                const id = cur && cur.scene.image ? cur.scene.image : null;
                return { picture: id, pictureDrawn: !!cur && cur.picDrawn, sheets: cur ? cur.sheets.slice() : [], drawn: drawnIds.slice() };
            },
            card: showCard,
            hover: setLabel,
            onHit: function (fn) { onHitFn = typeof fn === 'function' ? fn : null; },
            setActive: setActive,
            setReduced: setReduced,
            setPack: setPack,
            setMeter: setMeter,
            resize: resize,
            frames: function () { return drawCount; },
            dispose: dispose
        };
    }

    SG.stage = { create: create };
})(typeof window !== 'undefined' ? window : globalThis);
