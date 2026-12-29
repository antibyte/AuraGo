/* StarTrader view3d-fx: bolts, beams, missiles, mines, impacts, shield shells, explosions, warp flashes and cargo pods. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};
    const parts = ST.view3dParts = ST.view3dParts || {};

    function T3() { return root.AuraDriftThree || null; }

    const STEP = 1 / 60;
    const SHELL_LIFE = 0.5;
    const FX_DEFAULT = { spark: 0, streak: 1, glow: 2, shieldArc: 3, impact: 4, smokeA: 5, smokeB: 6, warp: 7, flare: 8 };
    const MAX_MISSILES = 64;
    const MAX_FLIP = 40;
    const MAX_RINGS = 8;
    const MAX_PODS = 64;
    const TORPEDO_SCALE = 1.6;

    const linCache = new Map();
    function lin(hex) {
        let v = linCache.get(hex);
        if (v) return v;
        const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
        const n = m ? parseInt(m[1], 16) : 0xffffff;
        v = [Math.pow(((n >> 16) & 255) / 255, 2.2), Math.pow(((n >> 8) & 255) / 255, 2.2), Math.pow((n & 255) / 255, 2.2)];
        if (linCache.size > 200) linCache.clear();
        linCache.set(hex, v);
        return v;
    }

    function readyImage(id) {
        try {
            if (!ST.art || typeof ST.art.image !== 'function') return null;
            const img = ST.art.image(id);
            if (img && img.complete !== false && (img.naturalWidth || img.width)) return img;
        } catch (e) { /* art not ready */ }
        return null;
    }

    function hullOf(id) {
        try { return ST.hulls && ST.hulls.get ? ST.hulls.get(id) : null; } catch (e) { return null; }
    }

    function create(K) {
        const mine = new Set();
        let q = K.q;
        let disposed = false;
        let sim = null;
        let alpha = 0;
        let links = { sky: null, particles: null };
        let ownPart = null;
        let lastShotId = 0;
        const fxc = (ST.art && ST.art.FX) || FX_DEFAULT;
        const entMap = new Map();
        const blasts = [];
        const rings = [];
        const shells = [];
        const flashes = [];
        const warps = [];
        const smokeAcc = new Map();
        const podAcc = new Map();
        let shellGeo = null;
        const liveSet = new Set();
        let bolts = null, beams = null, flipA = null, flipB = null, ringL = null, missiles = null, mines = null, pods = null;
        let podSrc = null;
        let death = null;            // { ev, t0 }: the player's death event, for the escape capsule
        let cap = null;              // { inst, holder }: the capsule model, built on first use
        const shotSrc = {};
        let counts = { bolts: 0, beams: 0, missiles: 0, mines: 0, shells: 0, blasts: 0, pods: 0 };
        let unsubArt = null;
        let texDirty = true;
        const flipTex = {};
        let tmp = null;

        function T() { return K.T || T3(); }
        function own(x) {
            if (x) mine.add(x);
            return x;
        }
        function disown(x) {
            if (!x) return;
            mine.delete(x);
            if (typeof x.dispose === 'function') x.dispose();
        }
        function removeObj(o) { if (o && o.parent) o.parent.remove(o); }
        /* 1 while the picture is drawn without the composer (tier without post, or the composer failed): the shaders encode sRGB themselves */
        function srgbFlag() { return typeof K.srgb === 'function' ? K.srgb() : (q && q.post === false ? 1 : 0); }
        function rnd() { return Math.random(); }
        function sky() { return links.sky || (K.parts && K.parts.sky) || K.sky || null; }
        function ptl() { return links.particles || (K.parts && K.parts.particles) || K.particles || ownPart; }
        function scale() { return q && q.fxScale ? q.fxScale : 1; }
        function interp(v, vv) { return v - vv * STEP * (1 - alpha); }

        function ensureTmp() {
            if (!tmp) {
                const t3 = T();
                tmp = { o: new t3.Object3D(), v: new t3.Vector3(), c: new t3.Color() };
            }
        }

        // ---- layers -----------------------------------------------------------------------------------------
        function addAttr(geo, name, size, cap) {
            const t3 = T();
            const a = new t3.InstancedBufferAttribute(new Float32Array(cap * size), size);
            a.setUsage(t3.DynamicDrawUsage);
            geo.setAttribute(name, a);
            return a;
        }

        function baseGeo(plane) {
            const t3 = T();
            const g = new t3.InstancedBufferGeometry();
            if (plane) g.copy(plane);
            return g;
        }

        function makeAxial(cap, beam) {
            const t3 = T();
            const S = parts.fxShaders;
            const g = baseGeo(null);
            g.setAttribute('position', new t3.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3));
            g.setIndex([0, 1, 2, 0, 2, 3]);
            const L = { cap: cap, n: 0, geo: g };
            L.pos = addAttr(g, 'iPos', 2, cap); L.dir = addAttr(g, 'iDir', 2, cap); L.len = addAttr(g, 'iLen', 1, cap);
            L.wid = addAttr(g, 'iWid', 1, cap); L.col = addAttr(g, 'iCol', 3, cap);
            g.instanceCount = 0;
            const pre = beam ? '#define ST_BEAM 1\n' : '';
            L.mat = new t3.ShaderMaterial({
                uniforms: { uTime: { value: 0 }, uCore: { value: 3.5 }, uSrgb: { value: srgbFlag() } },
                vertexShader: pre + S.axial.vertex, fragmentShader: pre + S.axial.fragment,
                transparent: true, depthWrite: false, blending: t3.AdditiveBlending, side: t3.DoubleSide
            });
            L.mesh = new t3.Mesh(g, L.mat);
            L.mesh.frustumCulled = false;
            L.mesh.renderOrder = beam ? 13 : 12;
            K.near.scene.add(L.mesh);
            own(g); own(L.mat);
            return L;
        }

        function putAxial(L, sx, sz, dx, dz, len, wid, c) {
            const i = L.n++;
            L.pos.array[i * 2] = sx; L.pos.array[i * 2 + 1] = sz;
            L.dir.array[i * 2] = dx; L.dir.array[i * 2 + 1] = dz;
            L.len.array[i] = len; L.wid.array[i] = wid;
            L.col.array[i * 3] = c[0]; L.col.array[i * 3 + 1] = c[1]; L.col.array[i * 3 + 2] = c[2];
        }

        function flushAxial(L) {
            L.geo.instanceCount = L.n;
            L.pos.needsUpdate = true; L.dir.needsUpdate = true; L.len.needsUpdate = true; L.wid.needsUpdate = true; L.col.needsUpdate = true;
            L.mesh.visible = L.n > 0;
        }

        function makeFlip(cap, id) {
            const t3 = T();
            const S = parts.fxShaders;
            const g = baseGeo(new t3.PlaneGeometry(1, 1));
            const L = { cap: cap, n: 0, geo: g, id: id };
            L.pos = addAttr(g, 'iPos', 3, cap); L.size = addAttr(g, 'iSize', 1, cap);
            L.frame = addAttr(g, 'iFrame', 1, cap); L.alpha = addAttr(g, 'iAlpha', 1, cap);
            g.instanceCount = 0;
            L.mat = new t3.ShaderMaterial({
                uniforms: { map: { value: null }, uGrid: { value: new t3.Vector2(4, 4) }, uSrgb: { value: srgbFlag() } },
                vertexShader: S.flipbook.vertex, fragmentShader: S.flipbook.fragment,
                transparent: true, depthWrite: false, depthTest: false, blending: t3.AdditiveBlending, premultipliedAlpha: true, side: t3.DoubleSide
            });
            L.mesh = new t3.Mesh(g, L.mat);
            L.mesh.frustumCulled = false;
            L.mesh.renderOrder = 14;
            L.mesh.visible = false;
            K.near.scene.add(L.mesh);
            own(g); own(L.mat);
            return L;
        }

        function makeRings() {
            const t3 = T();
            const S = parts.fxShaders;
            const plane = new t3.PlaneGeometry(2, 2);
            plane.rotateX(-Math.PI / 2);
            const g = baseGeo(plane);
            plane.dispose();
            const L = { cap: MAX_RINGS, n: 0, geo: g };
            L.pos = addAttr(g, 'iPos', 3, MAX_RINGS); L.rad = addAttr(g, 'iRad', 1, MAX_RINGS); L.t = addAttr(g, 'iT', 1, MAX_RINGS);
            g.instanceCount = 0;
            const c = lin('#ffd9a0');
            L.mat = new t3.ShaderMaterial({
                uniforms: { uColor: { value: new t3.Vector3(c[0], c[1], c[2]) }, uSrgb: { value: srgbFlag() } },
                vertexShader: S.ring.vertex, fragmentShader: S.ring.fragment,
                transparent: true, depthWrite: false, blending: t3.AdditiveBlending, side: t3.DoubleSide
            });
            L.mesh = new t3.Mesh(g, L.mat);
            L.mesh.frustumCulled = false;
            L.mesh.renderOrder = 11;
            L.mesh.visible = false;
            K.near.scene.add(L.mesh);
            own(g); own(L.mat);
            return L;
        }

        function makeInstanced(geometry, material, cap) {
            const t3 = T();
            const m = new t3.InstancedMesh(geometry, material, cap);
            m.count = 0;
            m.frustumCulled = false;
            m.instanceMatrix.setUsage(t3.DynamicDrawUsage);
            K.near.scene.add(m);
            return m;
        }

        function makeShells() {
            const t3 = T();
            const S = parts.fxShaders;
            shells.forEach(function (s) { removeObj(s.mesh); s.mat.dispose(); });
            shells.length = 0;
            if (!shellGeo) shellGeo = own(new t3.IcosahedronGeometry(1, 3));
            const geo = shellGeo;
            for (let i = 0; i < Math.max(0, q.shields | 0); i++) {
                const mat = new t3.ShaderMaterial({
                    uniforms: { uColor: { value: new t3.Vector3(0.14, 0.6, 1) }, uT: { value: 1 }, uHitDir: { value: new t3.Vector3(0, 0, 1) },
                        uPulse: { value: 0 }, uSrgb: { value: srgbFlag() } },
                    vertexShader: S.shell.vertex, fragmentShader: S.shell.fragment,
                    transparent: true, depthWrite: false, blending: t3.AdditiveBlending
                });
                const mesh = new t3.Mesh(geo, mat);
                mesh.visible = false;
                mesh.frustumCulled = false;
                mesh.renderOrder = 15;
                K.near.scene.add(mesh);
                shells.push({ mesh: mesh, mat: mat, target: 0, age: SHELL_LIFE + 1, r: 10 });
            }
        }

        function buildLayers() {
            const t3 = T();
            ensureTmp();
            [bolts, beams].forEach(function (L) { if (L) { removeObj(L.mesh); disown(L.geo); disown(L.mat); } });
            bolts = makeAxial(Math.max(8, q.bolts | 0), false);
            beams = makeAxial(Math.max(16, (q.bolts | 0) >> 2), true);
            makeShells();
            if (!flipA) {
                flipA = makeFlip(MAX_FLIP, 'fx-explosion-a');
                flipB = makeFlip(MAX_FLIP, 'fx-explosion-b');
                ringL = makeRings();
                const cone = own(new t3.ConeGeometry(0.7, 6, 8));
                cone.rotateX(Math.PI / 2);
                missiles = makeInstanced(cone, own(new t3.MeshStandardMaterial({ color: '#d8d4c8', metalness: 0.4, roughness: 0.5, emissive: '#3a1c08' })), MAX_MISSILES);
                mines = makeInstanced(own(new t3.IcosahedronGeometry(3, 0)),
                    own(new t3.MeshStandardMaterial({ color: '#4a4a52', metalness: 0.5, roughness: 0.6, emissive: '#ff2010', emissiveIntensity: 0.2 })), MAX_MISSILES);
            }
        }

        function palKey() {
            const p = K.palette;
            return p ? String(p.a) + String(p.b) + String(p.c) + String(p.sky) : '';
        }

        // ---- flipbook textures ------------------------------------------------------------------------------
        function resolveFlip(L) {
            const t3 = T();
            const id = L.id;
            let rec = flipTex[id];
            const img = readyImage(id);
            if (img) {
                if (!rec || rec.src !== img) {
                    if (rec && rec.tex) disown(rec.tex);
                    const tex = own(new t3.Texture(img));
                    tex.colorSpace = t3.SRGBColorSpace;
                    tex.generateMipmaps = false;
                    tex.minFilter = t3.LinearFilter;
                    tex.needsUpdate = true;
                    rec = flipTex[id] = { tex: tex, src: img, key: '' };
                }
            } else if (!rec || rec.src || rec.key !== palKey()) {
                /* a fire is a fire in every galaxy: the palette only tints the warm middle a little */
                const pc = K.palette && K.palette.c ? K.palette.c : '#ffcc66';
                const warm = ST.util && ST.util.mixHex ? ST.util.mixHex(pc, '#ff9a4a', 0.8) : '#ff9a4a';
                const cv = parts.fxShaders.fallbackFlipbook(id, { a: '#000000', b: '#000000', c: warm, sky: '#000000' });
                if (rec && rec.tex) disown(rec.tex);
                if (!cv) { flipTex[id] = null; return; }
                const tex = own(new t3.CanvasTexture(cv));
                tex.colorSpace = t3.SRGBColorSpace;
                tex.generateMipmaps = false;
                tex.minFilter = t3.LinearFilter;
                rec = flipTex[id] = { tex: tex, src: null, key: palKey() };
            }
            if (!rec) return;
            L.mat.uniforms.map.value = rec.tex;
            let cols = 4, rows = 4;
            try {
                const sh = ST.art && ST.art.sheet ? ST.art.sheet(id) : null;
                if (sh && rec.src && sh.cols && sh.rows) { cols = sh.cols; rows = sh.rows; }
            } catch (e) { /* default grid */ }
            L.mat.uniforms.uGrid.value.set(cols, rows);
        }

        // ---- effect spawning --------------------------------------------------------------------------------
        function emit(p) { const pt = ptl(); if (pt) pt.emit(p); }
        function burst(kind, x, y, n, o) { const pt = ptl(); if (pt) pt.burst(kind, x, y, n, o); }

        function addBlast(x, y, size, sheet, dur, delay) {
            if (blasts.length >= MAX_FLIP * 2) blasts.shift();
            blasts.push({ x: x, y: y, size: size, sheet: sheet, dur: dur, age: -(delay || 0) });
        }

        function addRing(x, y, rad, dur) {
            if (rings.length >= MAX_RINGS) rings.shift();
            rings.push({ x: x, y: y, rad: rad, dur: dur, age: 0 });
        }

        function addFlash(x, y, cls) {
            const s = sky();
            const lights = s && s.flashLights ? s.flashLights() : [];
            for (let i = 0; i < lights.length; i++) {
                if (lights[i].intensity < 0.05 && !lights[i].userData.stFlash) {
                    lights[i].userData.stFlash = true;
                    K.toScene(x, y, lights[i].position, 20);
                    flashes.push({ light: lights[i], age: 0, peak: 30 * cls, x: x, y: y });
                    return;
                }
            }
        }

        function explosion(ev) {
            const hull = hullOf(ev.hull);
            const cls = ev.size || (hull && hull.size) || 1;
            const r = hull && hull.radius ? hull.radius : 12;
            /* one class rule and one size factor for both views (G7): ship-art.js decides by the hull radius */
            let blast = { big: r >= 20, scale: r >= 20 ? 4.5 : 3.5 };
            try {
                const b = ST.shipArt && typeof ST.shipArt.blastOf === 'function' ? ST.shipArt.blastOf(r) : null;
                if (b && b.scale > 0) blast = b;
            } catch (e) { /* the numbers above */ }
            const cap = !!blast.big;
            const size = r * blast.scale;
            const dur = cap ? 1.6 : 0.9;
            const sc = scale();
            addBlast(ev.x, ev.y, size, cap ? 'b' : 'a', dur, 0);
            if (cap) {
                [0.25, 0.55, 0.9].forEach(function (d) {
                    const a = rnd() * Math.PI * 2, rr = rnd() * 0.8 * r;
                    addBlast(ev.x + Math.cos(a) * rr, ev.y + Math.sin(a) * rr, size * 0.6, 'b', dur * 0.8, d);
                });
            }
            burst('sparks', ev.x, ev.y, (cap ? 160 : 40) * sc, { r: r * 0.3, speed: 160 + r * 3 });
            burst('debris', ev.x, ev.y, (cap ? 40 : 12) * sc, { r: r * 0.3, speed: 90 + r * 2 });
            burst('smoke', ev.x, ev.y, (cap ? 30 : 8) * sc, { r: r * 0.5, size: 1 + r * 0.08 });
            addFlash(ev.x, ev.y, cls);
            addRing(ev.x, ev.y, 6 * r, 0.6);
            const dist = Math.hypot(ev.x - K.origin.x, ev.y - K.origin.y);
            if (K.shake) K.shake(Math.min(6, 40 * cls / Math.max(1, dist / 100)));
        }

        function warp(x, y, r, heading) {
            for (let i = warps.length - 1; i >= 0; i--) if (K.time - warps[i].t > 0.2) warps.splice(i, 1);
            for (let i = 0; i < warps.length; i++) if (Math.hypot(warps[i].x - x, warps[i].y - y) < 60) return;
            warps.push({ x: x, y: y, t: K.time });
            const rr = r || 12;
            const c = (K.palette && K.palette.c) || '#f4e3b8';
            emit({ x: x, y: y, life: 0.4, size: rr * 4, color: c, frame: fxc.warp, add: true, bright: 2.5, drag: 0 });
            const h = heading === undefined ? rnd() * Math.PI * 2 : heading;
            for (let i = 0; i < 6; i++) {
                const sp = 140 + rnd() * 220;
                const a = h + (rnd() - 0.5) * 0.3;
                emit({ x: x, y: y, vx: Math.cos(a) * sp * (i % 2 ? 1 : -1), vy: Math.sin(a) * sp * (i % 2 ? 1 : -1), life: 0.35,
                    size: rr * (1.2 + rnd()), color: c, frame: fxc.streak, add: true, drag: 1.5 });
            }
        }

        function impact(x, y, dmg, color) {
            emit({ x: x, y: y, life: 0.18, size: 3 + (dmg || 0) * 0.2, color: color || '#fff0c0', frame: fxc.impact, add: true, drag: 0 });
            burst('sparks', x, y, Math.round(8 * scale()), {});
        }

        function entOf(id) { return entMap.get(id) || null; }

        function hitShield(id, x, y, pulse) {
            if (!shells.length) return;
            const ent = entOf(id);
            const ep = K.entPos ? K.entPos(id) : null;
            const px = ep ? ep.x : ent ? ent.x : x, py = ep ? ep.y : ent ? ent.y : y;
            const hd = ep ? ep.heading : ent ? ent.heading : 0;
            const hull = ent ? hullOf(ent.hull) : null;
            const r = (ep && ep.r) || (hull && hull.radius) || 12;
            let sh = null;
            for (let i = 0; i < shells.length; i++) if (shells[i].target === id && shells[i].age < SHELL_LIFE) { sh = shells[i]; break; }
            if (!sh) for (let i = 0; i < shells.length; i++) if (shells[i].age >= SHELL_LIFE) { sh = shells[i]; break; }
            if (!sh) { sh = shells[0]; for (let i = 1; i < shells.length; i++) if (shells[i].age > sh.age) sh = shells[i]; }
            const th = hd + Math.PI / 2;
            const dx = typeof x === 'number' ? x - px : 0, dz = typeof y === 'number' ? -(y - py) : 0;
            let ox = Math.cos(th) * dx - Math.sin(th) * dz, oz = Math.sin(th) * dx + Math.cos(th) * dz;
            const l = Math.hypot(ox, oz);
            if (l < 1e-4) { ox = 0; oz = 1; } else { ox /= l; oz /= l; }
            sh.target = id; sh.age = 0; sh.r = pulse ? r * 1.65 : r;
            sh.mat.uniforms.uPulse.value = pulse ? 1 : 0;
            sh.mat.uniforms.uHitDir.value.set(ox, 0, oz);
            const glow = ent && ent.livery && ent.livery.glow ? ent.livery.glow : '#6ad0ff';
            const col = ST.util && ST.util.mixHex ? ST.util.mixHex('#6ad0ff', glow, 0.3) : '#6ad0ff';
            const c = lin(pulse ? '#43ffeb' : col);
            sh.mat.uniforms.uColor.value.set(c[0], c[1], c[2]);
            sh.mesh.visible = true;
        }

        function onEvent(ev) {
            if (disposed || !ev || !T()) return;
            const pid = sim ? sim.playerId : 1;
            switch (ev.type) {
                case 'pulse':
                    if (ev.state === 'start') hitShield(ev.id, ev.x, ev.y, true);
                    else impact(ev.x, ev.y, ev.perfect ? 55 : 25, '#68fff4');
                    break;
                case 'hit':
                    if (ev.shield === true) hitShield(ev.target, ev.x, ev.y);
                    else {
                        impact(ev.x, ev.y, ev.dmg);
                        if (ev.target === pid && K.shake) K.shake(Math.min(3, (ev.dmg || 0) * 0.05));
                    }
                    break;
                case 'shield':
                    // registry shape { id, state, x, y }; the older { target } shape is read too
                    hitShield(ev.id !== undefined ? ev.id : ev.target, ev.x, ev.y);
                    break;
                case 'explode': explosion(ev); break;
                case 'death': death = { ev: ev, t0: K.time }; break;
                case 'blast':
                    addBlast(ev.x, ev.y, Math.max(8, (ev.r || 6) * 1.6), 'a', 0.6, 0);
                    burst('sparks', ev.x, ev.y, 10 * scale(), { r: (ev.r || 6) * 0.4 });
                    break;
                case 'collide': impact(ev.x, ev.y, (ev.impact || 4) * 0.5, '#ffd9a0'); break;
                case 'disabled': burst('sparks', ev.x, ev.y, 10 * scale(), { color: '#7fd0ff', r: 6 }); break;
                case 'jumpin':
                case 'jumpout': {
                    const ep = K.entPos ? K.entPos(ev.id) : null;
                    const ent = entOf(ev.id);
                    const hull = ent ? hullOf(ent.hull) : null;
                    warp(ev.x, ev.y, (ep && ep.r) || (hull && hull.radius) || 12, ev.heading);
                    break;
                }
                case 'scoop':
                    emit({ x: ev.x, y: ev.y, life: 0.35, size: 12, color: '#ffd070', frame: fxc.glow, add: true, drag: 0 });
                    burst('sparks', ev.x, ev.y, 6 * scale(), { color: '#ffe8a0', r: 3, speed: 60 });
                    break;
                default: break;
            }
        }

        function spawn(kind, p) {
            if (disposed || !T() || !p) return;
            const r = p.r || 8;
            if (kind === 'smoke') burst('smoke', p.x, p.y, 1, { r: r * 0.4, h: p.h, color: p.color });
            else if (kind === 'sparks') burst('sparks', p.x, p.y, Math.max(1, Math.round(4 * scale())), { r: r * 0.4, h: p.h, color: p.color });
            else if (kind === 'warp') warp(p.x, p.y, p.r, p.heading);
            else if (kind === 'impact') impact(p.x, p.y, p.dmg || 4, p.color);
            else if (kind === 'blast') addBlast(p.x, p.y, (p.r || 10) * 3.5, 'a', 0.7, 0);
        }

        /* Missiles and mines from the model pack once it is loaded (a mine gets its own material for the blink);
           null while only the stand-in exists, so the cone and the icosahedron stay in use. */
        function dropShotSrc(id) {
            const src = shotSrc[id];
            if (!src) return;
            removeObj(src.mesh);
            src.mesh.dispose();
            if (src.mat) src.mat.dispose();
            delete shotSrc[id];
        }
        function shotModel(id) {
            const tpl = ST.models && ST.models.prop ? ST.models.prop(id) : null;
            if (!tpl || !tpl.real || !tpl.root) return null;
            const have = shotSrc[id];
            if (have && have.root === tpl.root) return have;
            let found = null;
            tpl.root.traverse(function (o) { if (!found && o.isMesh && o.geometry) found = o; });
            if (!found) return null;
            dropShotSrc(id);
            const base = Array.isArray(found.material) ? found.material[0] : found.material;
            const mat = id === 'mine' && base ? base.clone() : null;
            if (mat && mat.emissive) { mat.emissive.set('#ff2010'); mat.emissiveIntensity = 0.1; }
            shotSrc[id] = { root: tpl.root, mat: mat, mesh: makeInstanced(found.geometry, mat || base, MAX_MISSILES) };
            return shotSrc[id];
        }

        // ---- per frame --------------------------------------------------------------------------------------
        function updateShots(ox, oy, dt) {
            bolts.n = 0; missiles.count = 0; mines.count = 0;
            Object.keys(shotSrc).forEach(function (k) { shotSrc[k].mesh.count = 0; });
            let msrc, nsrc;
            const shots = sim ? sim.shots : null;
            counts.bolts = 0; counts.missiles = 0; counts.mines = 0;
            if (!shots) {
                flushAxial(bolts); missiles.visible = false; mines.visible = false;
                Object.keys(shotSrc).forEach(function (k) { shotSrc[k].mesh.visible = false; });
                return;
            }
            const o = tmp.o;
            let maxId = lastShotId;
            const live = liveSet;
            live.clear();
            for (let i = shots.length - 1; i >= 0; i--) {
                const s = shots[i];
                if (s.id > lastShotId) {
                    if (s.kind !== 'mine') emit({ x: s.x, y: s.y, life: 0.06, size: 10, color: s.color || '#ffcc66', frame: fxc.glow, add: true, drag: 0 });
                    if (s.id > maxId) maxId = s.id;
                }
                const px = interp(s.x, s.vx || 0), py = interp(s.y, s.vy || 0);
                if (s.kind === 'bolt') {
                    if (bolts.n >= bolts.cap) continue;
                    const sp = Math.hypot(s.vx || 0, s.vy || 0);
                    const dx = sp > 1e-3 ? s.vx / sp : Math.cos(s.heading || 0), dy = sp > 1e-3 ? s.vy / sp : Math.sin(s.heading || 0);
                    const len = Math.max(14, sp * 0.035);
                    putAxial(bolts, px - ox - dx * len, -(py - oy) + dy * len, dx, -dy, len, 2.8, lin(s.color || '#ffcc66'));
                } else if (s.kind === 'missile') {
                    if (msrc === undefined) msrc = shotModel('missile');
                    const mm = msrc ? msrc.mesh : missiles;
                    if (mm.count >= MAX_MISSILES) continue;
                    o.position.set(px - ox, 0, -(py - oy));
                    o.rotation.set(0, (Math.hypot(s.vx || 0, s.vy || 0) > 1 ? Math.atan2(s.vy, s.vx) : s.heading || 0) + Math.PI / 2, 0);
                    o.scale.setScalar((s.item === 'torpedo' ? TORPEDO_SCALE : 1));
                    o.updateMatrix();
                    mm.setMatrixAt(mm.count++, o.matrix);
                    live.add(s.id);
                    emit({ x: px, y: py, life: 0.15, size: 5, color: '#ffb060', frame: fxc.glow, add: true, drag: 0 });
                    if (dt > 0) {
                        const rate = K.tier === 'low' ? 12 : 30;
                        let acc = (smokeAcc.get(s.id) || 0) + rate * dt;
                        while (acc >= 1) {
                            acc -= 1;
                            emit({ x: px, y: py, vx: (rnd() - 0.5) * 8, vy: (rnd() - 0.5) * 8, life: 1.2, size: 2.5, grow: 6, color: '#9a9a9a',
                                frame: rnd() < 0.5 ? fxc.smokeA : fxc.smokeB, add: false, drag: 1.5 });
                        }
                        smokeAcc.set(s.id, acc);
                    }
                } else if (s.kind === 'mine') {
                    if (nsrc === undefined) nsrc = shotModel('mine');
                    const nm = nsrc ? nsrc.mesh : mines;
                    if (nm.count >= MAX_MISSILES) continue;
                    o.position.set(px - ox, 0, -(py - oy));
                    o.rotation.set(0, nsrc ? K.time * 0.35 + s.id : 0, 0);
                    o.scale.setScalar(1);
                    o.updateMatrix();
                    nm.setMatrixAt(nm.count++, o.matrix);
                }
            }
            lastShotId = maxId;
            if (smokeAcc.size) {
                for (const k of smokeAcc.keys()) if (!live.has(k)) smokeAcc.delete(k);
            }
            const mc = missiles.count + (shotSrc.missile ? shotSrc.missile.mesh.count : 0);
            const nc = mines.count + (shotSrc.mine ? shotSrc.mine.mesh.count : 0);
            counts.bolts = bolts.n; counts.missiles = mc; counts.mines = nc;
            flushAxial(bolts);
            missiles.instanceMatrix.needsUpdate = true; mines.instanceMatrix.needsUpdate = true;
            missiles.visible = missiles.count > 0; mines.visible = mines.count > 0;
            const blink = Math.sin(K.time * Math.PI * 4) > 0;
            mines.material.emissiveIntensity = blink ? 2.2 : 0.15;
            Object.keys(shotSrc).forEach(function (k) {
                const src = shotSrc[k];
                src.mesh.instanceMatrix.needsUpdate = true;
                src.mesh.visible = src.mesh.count > 0;
                if (src.mat) src.mat.emissiveIntensity = blink ? 0.7 : 0.05;
            });
        }

        function updateBeams(ox, oy, dt) {
            beams.n = 0;
            const ents = sim ? sim.ents : null;
            if (ents) {
                for (let i = 0; i < ents.length && beams.n < beams.cap; i++) {
                    const e = ents[i];
                    const ms = e.mounts;
                    if (!ms) continue;
                    for (let j = 0; j < ms.length && beams.n < beams.cap; j++) {
                        const m = ms[j];
                        const b = m.beam;
                        const len = typeof b === 'number' ? b : (b && b.len) || 0;
                        if (!(len > 0)) continue;
                        const ep = (K.entPos && K.entPos(e.id)) || { x: e.x, y: e.y, heading: e.heading };
                        const hp = m.hp || [0, 0];
                        const ch = Math.cos(ep.heading), sh = Math.sin(ep.heading);
                        const sx = ep.x + ch * hp[0] - sh * hp[1], sy = ep.y + sh * hp[0] + ch * hp[1];
                        let dir = typeof m.beamDir === 'number' ? m.beamDir : (b && typeof b.heading === 'number' ? b.heading : ep.heading);
                        let col = '#7fe0ff';
                        try {
                            const it = ST.equipment && ST.equipment.get ? ST.equipment.get(m.item) : null;
                            if (it && it.weapon && it.weapon.color) col = it.weapon.color;
                        } catch (err) { /* default colour */ }
                        const dx = Math.cos(dir), dy = Math.sin(dir);
                        putAxial(beams, sx - ox, -(sy - oy), dx, -dy, len, 3 + Math.sin(K.time * 40), lin(col));
                        const ex = sx + dx * len, ey = sy + dy * len;
                        emit({ x: ex, y: ey, life: 0.06, size: 8, color: col, frame: fxc.glow, add: true, drag: 0 });
                        if (dt > 0 && rnd() < 3 * dt) spawn('sparks', { x: ex, y: ey, color: col });
                    }
                }
            }
            counts.beams = beams.n;
            beams.mat.uniforms.uTime.value = K.time;
            flushAxial(beams);
        }

        function updateBlasts(ox, oy, dt) {
            flipA.n = 0; flipB.n = 0;
            for (let i = blasts.length - 1; i >= 0; i--) {
                const b = blasts[i];
                b.age += dt;
                if (b.age >= b.dur) { blasts.splice(i, 1); continue; }
                if (b.age < 0) continue;
                const L = b.sheet === 'b' ? flipB : flipA;
                if (L.n >= L.cap) continue;
                const k = L.n++;
                const t = b.age / b.dur;
                L.pos.array[k * 3] = b.x - ox; L.pos.array[k * 3 + 1] = 6; L.pos.array[k * 3 + 2] = -(b.y - oy);
                L.size.array[k] = b.size;
                L.frame.array[k] = Math.min(15, Math.floor(t * 16));
                L.alpha.array[k] = t > 0.9 ? (1 - t) * 10 : 1;
            }
            [flipA, flipB].forEach(function (L) {
                L.geo.instanceCount = L.n;
                L.pos.needsUpdate = true; L.size.needsUpdate = true; L.frame.needsUpdate = true; L.alpha.needsUpdate = true;
                L.mesh.visible = L.n > 0 && !!L.mat.uniforms.map.value;
            });
            counts.blasts = flipA.n + flipB.n;
            ringL.n = 0;
            for (let i = rings.length - 1; i >= 0; i--) {
                const g = rings[i];
                g.age += dt;
                if (g.age >= g.dur) { rings.splice(i, 1); continue; }
                const t = g.age / g.dur;
                const k = ringL.n++;
                ringL.pos.array[k * 3] = g.x - ox; ringL.pos.array[k * 3 + 1] = 2; ringL.pos.array[k * 3 + 2] = -(g.y - oy);
                ringL.rad.array[k] = g.rad * (1 - (1 - t) * (1 - t));
                ringL.t.array[k] = t;
            }
            ringL.geo.instanceCount = ringL.n;
            ringL.pos.needsUpdate = true; ringL.rad.needsUpdate = true; ringL.t.needsUpdate = true;
            ringL.mesh.visible = ringL.n > 0;
            for (let i = flashes.length - 1; i >= 0; i--) {
                const f = flashes[i];
                f.age += dt;
                const k = Math.max(0, 1 - f.age / 0.25);
                f.light.intensity = f.peak * k * k;
                K.toScene(f.x, f.y, f.light.position, 20);
                if (f.age >= 0.25) { f.light.intensity = 0; f.light.userData.stFlash = false; flashes.splice(i, 1); }
            }
        }

        function updateShells(ox, oy, dt) {
            let n = 0;
            for (let i = 0; i < shells.length; i++) {
                const s = shells[i];
                if (s.age >= SHELL_LIFE) { s.mesh.visible = false; continue; }
                s.age += dt;
                if (s.age >= SHELL_LIFE) { s.mesh.visible = false; continue; }
                const ep = K.entPos ? K.entPos(s.target) : null;
                const ent = entOf(s.target);
                if (!ep && !ent) { s.age = SHELL_LIFE; s.mesh.visible = false; continue; }
                const x = ep ? ep.x : ent.x, y = ep ? ep.y : ent.y, h = ep ? ep.heading : ent.heading;
                s.mesh.position.set(x - ox, 0, -(y - oy));
                s.mesh.scale.set(1.2 * s.r, 0.95 * s.r, 1.2 * s.r);
                s.mesh.rotation.y = h + Math.PI / 2;
                s.mat.uniforms.uT.value = s.age / SHELL_LIFE;
                s.mat.uniforms.uSrgb.value = srgbFlag();
                n++;
            }
            counts.shells = n;
        }

        function podGeometry() {
            const tpl = ST.models && ST.models.prop ? ST.models.prop('pod') : null;
            if (!tpl || !tpl.root) return null;
            if (podSrc && podSrc.root === tpl.root) return podSrc;
            let found = null;
            tpl.root.traverse(function (o) { if (!found && o.isMesh && o.geometry) found = o; });
            if (!found) return null;
            if (podSrc && podSrc.mesh) { removeObj(podSrc.mesh); podSrc.mesh.dispose(); }
            podSrc = { root: tpl.root, mesh: makeInstanced(found.geometry, found.material, MAX_PODS) };
            return podSrc;
        }

        /* The escape capsule of a death with a fitted pod: ST.propArt.capsule(ev, t) gives the place and the heading (the 2D
           view reads the same rule); with no helper or no pod nothing is shown. The model is drawn at least 9 units long so
           it stays readable in the chase camera. */
        function hideCap() { if (cap && cap.holder.visible) cap.holder.visible = false; }
        function buildCap() {
            const t3 = T();
            const inst = ST.models && ST.models.propInstance ? ST.models.propInstance('escape-pod') : null;
            if (!inst || !inst.root) return;
            const holder = new t3.Group();
            const info = ST.propArt && typeof ST.propArt.info === 'function' ? ST.propArt.info('escape-pod') : null;
            const len = Math.max(9, info && info.length > 0 ? info.length : 0);
            inst.root.scale.setScalar(len / (2 * (inst.radius > 0 ? inst.radius : 1.8)));
            holder.add(inst.root);
            holder.visible = false;
            K.near.scene.add(holder);
            cap = { inst: inst, holder: holder, len: len };
        }
        function freeCap() {
            if (!cap) return;
            removeObj(cap.holder);
            try { cap.inst.dispose(); } catch (e) { /* ignore */ }
            cap = null;
        }
        function updateCapsule(ox, oy) {
            const P = ST.propArt;
            if (!death || !P || typeof P.capsule !== 'function') { hideCap(); return; }
            const t = K.time - death.t0;
            const c = P.capsule(death.ev, t);
            if (!c) { hideCap(); if (t > 0) death = null; return; }
            if (!cap) buildCap();
            if (!cap) return;
            const fade = Math.min(1, Math.max(0.01, ((P.CAPSULE_SECONDS || 1.5) - t) / 0.3));
            cap.holder.visible = true;
            cap.holder.position.set(c.x - ox, 0, -(c.y - oy));
            cap.holder.rotation.y = c.angle + Math.PI / 2;
            /* the nose leads (the model's narrow nose is +Z, its wide base the tail); a slow roll about that axis shows its shape */
            cap.inst.root.rotation.set(0, 0, K.opts.reducedMotion ? 0 : t * 1.1);
            cap.holder.scale.setScalar(fade);
            const dx = Math.cos(c.angle), dy = Math.sin(c.angle);
            /* the thruster burns at the middle of the tail: a hot core on the tail itself and a short flame behind it */
            const tail = cap.len * 0.5;
            emit({ x: c.x - dx * tail, y: c.y - dy * tail, h: 0, life: 0.08, size: cap.len * 0.3, color: '#ffe2b0', frame: fxc.glow, add: true, drag: 0 });
            emit({ x: c.x - dx * (tail + cap.len * 0.18), y: c.y - dy * (tail + cap.len * 0.18), h: 0, life: 0.1, size: cap.len * 0.4, color: '#ff8a3a', frame: fxc.glow, add: true, drag: 0 });
        }

        function updatePods(ox, oy, dt) {
            counts.pods = 0;
            const list = sim ? sim.pods : null;
            const src = list && list.length ? podGeometry() : (podSrc || null);
            if (!src) return;
            const o = tmp.o;
            let n = 0;
            for (let i = 0; list && i < list.length && n < MAX_PODS; i++) {
                const p = list[i];
                const px = interp(p.x, p.vx || 0), py = interp(p.y, p.vy || 0);
                o.position.set(px - ox, 0, -(py - oy));
                o.rotation.set(0, K.time * 0.8 + p.id, 0);
                o.scale.setScalar(1);
                o.updateMatrix();
                src.mesh.setMatrixAt(n++, o.matrix);
                if (dt > 0) {
                    const ph = (K.time + p.id * 0.37) % 1.0;
                    if (ph < dt) emit({ x: px, y: py, h: 3, life: 0.25, size: 6, color: '#ffb040', frame: fxc.glow, add: true, drag: 0 });
                }
            }
            src.mesh.count = n;
            src.mesh.instanceMatrix.needsUpdate = true;
            src.mesh.visible = n > 0;
            counts.pods = n;
        }

        function update(frame) {
            if (disposed || !T() || !bolts) return;
            if (frame && frame.sim) sim = frame.sim;
            alpha = frame && typeof frame.alpha === 'number' ? frame.alpha : 0;
            const dt = K.dt || 0;
            const ox = K.origin.x, oy = K.origin.y;
            entMap.clear();
            if (sim && sim.ents) for (let i = 0; i < sim.ents.length; i++) entMap.set(sim.ents[i].id, sim.ents[i]);
            if (texDirty) { texDirty = false; resolveFlip(flipA); resolveFlip(flipB); }
            bolts.mat.uniforms.uSrgb.value = srgbFlag();
            beams.mat.uniforms.uSrgb.value = srgbFlag();
            flipA.mat.uniforms.uSrgb.value = srgbFlag(); flipB.mat.uniforms.uSrgb.value = srgbFlag();
            ringL.mat.uniforms.uSrgb.value = srgbFlag();
            updateShots(ox, oy, dt);
            updateBeams(ox, oy, dt);
            updateBlasts(ox, oy, dt);
            updateShells(ox, oy, dt);
            updatePods(ox, oy, dt);
            updateCapsule(ox, oy);
            if (ownPart) ownPart.update(frame);
        }

        function setSystem(spec) {
            if (disposed || !T()) return;
            sim = (spec && spec.sim) || sim;
            blasts.length = 0; rings.length = 0; warps.length = 0; smokeAcc.clear(); entMap.clear();
            flashes.forEach(function (f) { f.light.intensity = 0; f.light.userData.stFlash = false; });
            flashes.length = 0;
            shells.forEach(function (s) { s.age = SHELL_LIFE + 1; s.mesh.visible = false; });
            lastShotId = 0;
            death = null; hideCap();
            if (sim && sim.shots) sim.shots.forEach(function (s) { if (s.id > lastShotId) lastShotId = s.id; });
            texDirty = true;
        }

        function setTier(nq) {
            q = nq || q;
            if (disposed || !T()) return;
            buildLayers();
            if (ownPart) ownPart.setTier(q);
            texDirty = true;
        }

        function restore() {
            if (disposed) return;
            Object.keys(flipTex).forEach(function (k) { if (flipTex[k] && flipTex[k].tex) flipTex[k].tex.needsUpdate = true; });
            [bolts, beams, flipA, flipB, ringL].forEach(function (L) { if (L) L.mat.needsUpdate = true; });
            shells.forEach(function (s) { s.mat.needsUpdate = true; });
            if (ownPart) ownPart.restore();
        }

        function dispose() {
            if (disposed) return;
            disposed = true;
            if (unsubArt) { try { unsubArt(); } catch (e) { /* ignore */ } unsubArt = null; }
            [bolts, beams, flipA, flipB, ringL].forEach(function (L) { if (L) removeObj(L.mesh); });
            [missiles, mines, podSrc && podSrc.mesh].forEach(function (m) { if (m) { removeObj(m); m.dispose(); } });
            Object.keys(shotSrc).forEach(dropShotSrc);
            freeCap();
            shells.forEach(function (s) { removeObj(s.mesh); s.mat.dispose(); });
            shells.length = 0;
            flashes.forEach(function (f) { f.light.intensity = 0; f.light.userData.stFlash = false; });
            flashes.length = 0;
            Object.keys(flipTex).forEach(function (k) { if (flipTex[k] && flipTex[k].tex) flipTex[k].tex.dispose(); });
            mine.forEach(function (o) { if (o && typeof o.dispose === 'function') o.dispose(); });
            mine.clear();
            if (ownPart) { ownPart.dispose(); ownPart = null; }
        }

        if (T()) {
            if (!links.particles && !(K.parts && K.parts.particles) && !K.particles && parts.particles) ownPart = parts.particles.create(K);
            buildLayers();
            if (ST.art && typeof ST.art.onChange === 'function') {
                try {
                    unsubArt = ST.art.onChange(function (id) {
                        if (id === 'fx-explosion-a' || id === 'fx-explosion-b' || id === '*atlas') texDirty = true;
                    });
                } catch (e) { unsubArt = null; }
            }
        }

        return {
            setSystem: setSystem, update: update, onEvent: onEvent, spawn: spawn, setTier: setTier, restore: restore, dispose: dispose,
            link: function (o) {
                if (!o) return;
                if (o.sky) links.sky = o.sky;
                if (o.particles) {
                    links.particles = o.particles;
                    if (ownPart) { ownPart.dispose(); ownPart = null; }
                }
            },
            stats: function () {
                const pt = ptl();
                const ps = pt && pt.stats ? pt.stats() : { live: 0 };
                return {
                    bolts: counts.bolts, beams: counts.beams, missiles: counts.missiles, mines: counts.mines, shells: counts.shells,
                    blasts: counts.blasts, pods: counts.pods, particles: ps.live
                };
            }
        };
    }

    parts.fx = { create: create };
})(typeof window !== 'undefined' ? window : globalThis);
