/* StarTrader view3d-sky: baked nebula cube, star field, belt dust, the star body with corona and flare, scene lights. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};
    const parts = ST.view3dParts = ST.view3dParts || {};

    function T3() { return root.AuraDriftThree || null; }

    const TEMPS = [
        { c: '#9bb0ff', w: 1 }, { c: '#cad7ff', w: 2 }, { c: '#fff4ea', w: 4 }, { c: '#ffd2a1', w: 3 }, { c: '#ffad51', w: 2 }
    ];
    const STAR_R = 90000;
    const FLARE_T = [0.4, 0.7, 1.1, 1.5];
    const FLARE_S = [0.12, 0.06, 0.2, 0.09];
    const FLARE_D = 100;

    const NEB_VERT = 'varying vec3 vDir;\nvoid main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
    const NEB_FRAG = [
        'uniform vec3 uSky; uniform vec3 uA; uniform vec3 uB; uniform vec3 uC; uniform vec3 uOff; uniform vec3 uBand;',
        'varying vec3 vDir;',
        'float h3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }',
        'float n3(vec3 x) {',
        '  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);',
        '  return mix(mix(mix(h3(i), h3(i + vec3(1.0, 0.0, 0.0)), f.x), mix(h3(i + vec3(0.0, 1.0, 0.0)), h3(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),',
        '             mix(mix(h3(i + vec3(0.0, 0.0, 1.0)), h3(i + vec3(1.0, 0.0, 1.0)), f.x), mix(h3(i + vec3(0.0, 1.0, 1.0)), h3(i + vec3(1.0, 1.0, 1.0)), f.x), f.y), f.z);',
        '}',
        'float fbm5(vec3 p) {',
        '  float v = 0.0; float a = 0.5;',
        '  for (int i = 0; i < 5; i++) { v += a * n3(p); p = p * 2.02 + vec3(1.7, 9.2, 3.1); a *= 0.5; }',
        '  return v;',
        '}',
        'void main() {',
        '  vec3 d = normalize(vDir);',
        '  vec3 p = d * 2.4 + uOff;',
        '  vec3 w = vec3(fbm5(p), fbm5(p + vec3(5.2, 1.3, 2.8)), fbm5(p + vec3(9.1, 3.7, 7.3)));',
        '  float n1 = fbm5(p + 3.2 * (w - 0.5));',
        '  float n2 = fbm5(p * 1.7 + w * 2.0 + vec3(3.0, 1.0, 7.0));',
        '  float bd = dot(d, uBand) / 0.22;',
        '  float band = exp(-bd * bd);',
        '  float density = smoothstep(0.32, 0.82, n1) * mix(1.0, 2.2, band) + band * 0.12 * n2;',
        '  density = clamp(density, 0.0, 1.6);',
        '  vec3 col = uSky * 0.04 + mix(uA, uB, n2) * density * 0.28 + uC * pow(density, 3.0) * 0.35;',
        '  float l = dot(col, vec3(0.2126, 0.7152, 0.0722));',
        '  col *= min(1.0, 0.4 / max(l, 0.0001));',
        '  gl_FragColor = vec4(col, 1.0);',
        '}'
    ].join('\n');

    const STAR_VERT = [
        'attribute vec3 aColor; attribute float aSize; attribute float aPhase;',
        'uniform float uDpr; uniform float uTime; uniform float uTwink;',
        'varying vec3 vC;',
        'void main() {',
        '  float tw = uTwink > 0.5 ? 0.75 + 0.25 * sin(uTime * (1.3 + aPhase * 2.1) + aPhase * 6.28) : 1.0;',
        '  vC = aColor * tw;',
        '  gl_PointSize = aSize * uDpr;',
        '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
        '}'
    ].join('\n');
    const STAR_FRAG = [
        'uniform float uSrgb; varying vec3 vC;',
        'void main() {',
        '  float d = length(gl_PointCoord - 0.5) * 2.0;',
        '  float a = smoothstep(1.0, 0.15, d);',
        '  vec3 c = uSrgb > 0.5 ? pow(max(vC, vec3(0.0)), vec3(0.4545)) : vC;',
        '  gl_FragColor = vec4(c, a);',
        '}'
    ].join('\n');

    function stream(seed, a, b, c) {
        if (ST.rng && typeof ST.rng.stream === 'function') return ST.rng.stream(seed, a, b, c);
        let s = 1;
        const str = String(seed) + a + b + c;
        for (let i = 0; i < str.length; i++) s = (Math.imul(s, 31) + str.charCodeAt(i)) >>> 0;
        const next = function () { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
        return {
            next: next, range: function (lo, hi) { return lo + (hi - lo) * next(); },
            weighted: function (arr, fn) {
                let tot = 0;
                arr.forEach(function (x) { tot += fn(x); });
                let r = next() * tot;
                for (let i = 0; i < arr.length; i++) { r -= fn(arr[i]); if (r <= 0) return arr[i]; }
                return arr[arr.length - 1];
            }
        };
    }

    function glowCanvas(size, rays) {
        const doc = root.document;
        if (!doc || typeof doc.createElement !== 'function') return null;
        const cv = doc.createElement('canvas');
        cv.width = size;
        cv.height = size;
        const g = cv.getContext('2d');
        if (!g) return null;
        const h = size / 2;
        const gr = g.createRadialGradient(h, h, 0, h, h, h);
        gr.addColorStop(0, 'rgba(255,255,255,1)');
        gr.addColorStop(0.12, 'rgba(255,248,235,0.75)');
        gr.addColorStop(0.35, 'rgba(255,230,200,0.25)');
        gr.addColorStop(1, 'rgba(255,220,180,0)');
        g.fillStyle = gr;
        g.fillRect(0, 0, size, size);
        if (rays) {
            g.translate(h, h);
            for (let i = 0; i < 12; i++) {
                g.rotate(Math.PI / 6);
                const lg = g.createLinearGradient(0, 0, h, 0);
                lg.addColorStop(0, 'rgba(255,240,220,0.22)');
                lg.addColorStop(1, 'rgba(255,240,220,0)');
                g.fillStyle = lg;
                g.fillRect(0, -1.5 - (i % 3), h, 3 + (i % 3) * 2);
            }
        }
        return cv;
    }

    function ringCanvas(size) {
        const doc = root.document;
        if (!doc || typeof doc.createElement !== 'function') return null;
        const cv = doc.createElement('canvas');
        cv.width = size;
        cv.height = size;
        const g = cv.getContext('2d');
        if (!g) return null;
        const h = size / 2;
        const gr = g.createRadialGradient(h, h, h * 0.55, h, h, h);
        gr.addColorStop(0, 'rgba(255,230,200,0)');
        gr.addColorStop(0.7, 'rgba(255,230,200,0.5)');
        gr.addColorStop(1, 'rgba(255,230,200,0)');
        g.fillStyle = gr;
        g.fillRect(0, 0, size, size);
        return cv;
    }

    function create(K) {
        const mine = new Set();
        let q = K.q;
        let disposed = false;
        let spec = null;
        let cubeRT = null, cubeCam = null, nebScene = null, nebMesh = null, pmrem = null, envRT = null;
        let starPts = null, starKey = '';
        let dust = null;
        let star = null;                 // { mesh, corona, comp, compCorona, lights: [{near, far}], hemi: [near, far], R, sx, sy, color }
        let flash = [];
        let flare = [];
        let flareTex = null;
        let screen = null;
        let baked = false;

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
        function srgbFlag() { return q && q.post === false ? 1 : 0; }
        function mixHex(a, b, t) { return ST.util && ST.util.mixHex ? ST.util.mixHex(a, b, t) : a; }
        function shadeHex(h, a) { return ST.util && ST.util.shadeHex ? ST.util.shadeHex(h, a) : h; }
        function starColor(cls, fallback) {
            try {
                const c = ST.planetArt && ST.planetArt.starColor ? ST.planetArt.starColor(cls) : null;
                if (c) return c;
            } catch (e) { /* use the system colour */ }
            return fallback || '#fff4ea';
        }
        function lin(hex) {
            const c = new (T().Color)(hex);
            return [c.r, c.g, c.b];
        }
        function freeGeo(g) {
            if (!g) return;
            mine.delete(g);
            g.dispose();
            Object.keys(g.attributes).forEach(function (n) { g.deleteAttribute(n); });
        }
        function removeObj(o) {
            if (o && o.parent) o.parent.remove(o);
        }

        // ---- nebula bake ------------------------------------------------------------------------------------
        function bake() {
            const t3 = T();
            if (!t3 || !K.renderer || !spec) return;
            const sys = K.system || spec.system || {};
            const rng = stream(K.seed, 'sky', sys.id || 'sys');
            const pal = K.palette || { a: '#4a6fa5', b: '#c9783a', c: '#f4e3b8', sky: '#05060a' };
            const off = [rng.range(-40, 40), rng.range(-40, 40), rng.range(-40, 40)];
            const tilt = rng.range(-0.5, 0.5);
            const az = rng.range(0, Math.PI * 2);
            const band = new t3.Vector3(Math.sin(tilt) * Math.cos(az), Math.cos(tilt), Math.sin(tilt) * Math.sin(az)).normalize();
            const cap = K.renderer.capabilities && K.renderer.capabilities.maxCubemapSize ? K.renderer.capabilities.maxCubemapSize : 1024;
            const face = Math.max(64, Math.min(q.skyFace | 0 || 512, cap));
            if (!cubeRT || cubeRT.width !== face) {
                if (cubeRT) disown(cubeRT);
                cubeRT = own(new t3.WebGLCubeRenderTarget(face, { type: t3.HalfFloatType }));
                cubeCam = new t3.CubeCamera(1, 10, cubeRT);
            }
            if (!nebMesh) {
                nebScene = new t3.Scene();
                const mat = own(new t3.ShaderMaterial({
                    uniforms: {
                        uSky: { value: new t3.Vector3() }, uA: { value: new t3.Vector3() }, uB: { value: new t3.Vector3() },
                        uC: { value: new t3.Vector3() }, uOff: { value: new t3.Vector3() }, uBand: { value: new t3.Vector3() }
                    },
                    vertexShader: NEB_VERT, fragmentShader: NEB_FRAG, side: t3.BackSide, depthWrite: false, depthTest: false
                }));
                nebMesh = new t3.Mesh(own(new t3.SphereGeometry(5, 48, 32)), mat);
                nebMesh.frustumCulled = false;
                nebScene.add(nebMesh);
            }
            const u = nebMesh.material.uniforms;
            const sk = lin(pal.sky), a = lin(pal.a), b = lin(pal.b), c = lin(pal.c);
            u.uSky.value.set(sk[0], sk[1], sk[2]);
            u.uA.value.set(a[0], a[1], a[2]);
            u.uB.value.set(b[0], b[1], b[2]);
            u.uC.value.set(c[0], c[1], c[2]);
            u.uOff.value.set(off[0], off[1], off[2]);
            u.uBand.value.copy(band);
            try {
                cubeCam.update(K.renderer, nebScene);
                K.far.scene.background = cubeRT.texture;
                baked = true;
                if (q.env) {
                    if (!pmrem) pmrem = new t3.PMREMGenerator(K.renderer);
                    if (envRT) envRT.dispose();
                    envRT = pmrem.fromCubemap(cubeRT.texture);
                    K.near.scene.environment = envRT.texture;
                    if ('environmentIntensity' in K.near.scene) K.near.scene.environmentIntensity = 0.6;
                } else {
                    if (envRT) { envRT.dispose(); envRT = null; }
                    K.near.scene.environment = null;
                }
            } catch (e) {
                baked = false;
                K.far.scene.background = new t3.Color(pal.sky);
            }
        }

        // ---- stars ------------------------------------------------------------------------------------------
        function buildStars() {
            const t3 = T();
            const gal = K.galaxy || (spec && spec.galaxy) || {};
            const key = String(gal.g === undefined ? 0 : gal.g) + ':' + (q.stars | 0);
            if (starPts && starKey === key) {
                starPts.material.uniforms.uTwink.value = q.twinkle ? 1 : 0;
                return;
            }
            if (starPts) { removeObj(starPts); freeGeo(starPts.geometry); disown(starPts.material); starPts = null; }
            const n = Math.max(100, q.stars | 0);
            const rng = stream(K.seed, 'stars', gal.g === undefined ? 0 : gal.g);
            const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), size = new Float32Array(n), ph = new Float32Array(n);
            const cache = TEMPS.map(function (t) { return lin(t.c); });
            for (let i = 0; i < n; i++) {
                const z = rng.range(-1, 1);
                const a = rng.range(0, Math.PI * 2);
                const r = Math.sqrt(1 - z * z);
                pos[i * 3] = Math.cos(a) * r * STAR_R; pos[i * 3 + 1] = z * STAR_R; pos[i * 3 + 2] = Math.sin(a) * r * STAR_R;
                const tc = cache[TEMPS.indexOf(rng.weighted(TEMPS, function (t) { return t.w; }))];
                const k = rng.next();
                const bright = 0.35 + 0.9 * k * k * k;
                col[i * 3] = tc[0] * bright; col[i * 3 + 1] = tc[1] * bright; col[i * 3 + 2] = tc[2] * bright;
                size[i] = 1 + 2.2 * k * k;
                ph[i] = rng.next();
            }
            const geo = new t3.BufferGeometry();
            geo.setAttribute('position', new t3.BufferAttribute(pos, 3));
            geo.setAttribute('aColor', new t3.BufferAttribute(col, 3));
            geo.setAttribute('aSize', new t3.BufferAttribute(size, 1));
            geo.setAttribute('aPhase', new t3.BufferAttribute(ph, 1));
            const mat = new t3.ShaderMaterial({
                uniforms: { uDpr: { value: 1 }, uTime: { value: 0 }, uTwink: { value: q.twinkle ? 1 : 0 }, uSrgb: { value: srgbFlag() } },
                vertexShader: STAR_VERT, fragmentShader: STAR_FRAG, transparent: true, depthWrite: false,
                blending: t3.AdditiveBlending
            });
            starPts = new t3.Points(own(geo), own(mat));
            starPts.frustumCulled = false;
            starPts.renderOrder = -10;
            starKey = key;
            K.far.scene.add(starPts);
        }

        function buildDust() {
            const t3 = T();
            if (dust) { removeObj(dust); freeGeo(dust.geometry); disown(dust.material); dust = null; }
            const sys = K.system || (spec && spec.system);
            if (!sys || !sys.belt || !(q.beltDust > 0)) return;
            const rng = stream(K.seed, 'belt-dust', sys.id);
            const n = q.beltDust | 0;
            const r0 = sys.belt.r0, r1 = sys.belt.r1;
            const pos = new Float32Array(n * 3);
            for (let i = 0; i < n; i++) {
                const rad = Math.sqrt(r0 * r0 + (r1 * r1 - r0 * r0) * rng.next());
                const a = rng.range(0, Math.PI * 2);
                pos[i * 3] = Math.cos(a) * rad + (star ? star.sx : 0);
                pos[i * 3 + 1] = rng.range(-420, -40);
                pos[i * 3 + 2] = -(Math.sin(a) * rad + (star ? star.sy : 0));
            }
            const geo = new t3.BufferGeometry();
            geo.setAttribute('position', new t3.BufferAttribute(pos, 3));
            const pal = K.palette || { a: '#8a7a6a' };
            const mat = new t3.PointsMaterial({
                size: 1.6, sizeAttenuation: false, color: new t3.Color(mixHex('#8a7a6a', pal.a, 0.25)),
                opacity: 0.5, transparent: true, depthWrite: false
            });
            dust = new t3.Points(own(geo), own(mat));
            dust.frustumCulled = false;
            K.far.scene.add(dust);
        }

        // ---- star body, lights ------------------------------------------------------------------------------
        function disposeStar() {
            if (!star) return;
            [star.mesh, star.corona, star.comp, star.compCorona].forEach(function (o) {
                if (!o) return;
                removeObj(o);
                if (o.geometry) disown(o.geometry);
                if (o.material) disown(o.material);
            });
            star.lights.forEach(function (l) { removeObj(l.near); removeObj(l.far); });
            star.hemi.forEach(removeObj);
            if (star.coronaTex) disown(star.coronaTex);
            star = null;
        }

        function buildStar() {
            const t3 = T();
            disposeStar();
            const sys = K.system || (spec && spec.system);
            if (!sys || !sys.star) return;
            const info = sys.star;
            const R = Math.max(50, info.radius || 600);
            let sx = 0, sy = 0;
            const bodies = spec && spec.sim && spec.sim.bodies;
            if (bodies) {
                for (let i = 0; i < bodies.length; i++) {
                    if (bodies[i].kind === 'star') { sx = bodies[i].x; sy = bodies[i].y; break; }
                }
            }
            const colHex = starColor(info.cls, info.color);
            const pal = K.palette || { sky: '#05060a' };
            const cv = glowCanvas(256, true);
            const coronaTex = cv ? own(new t3.CanvasTexture(cv)) : null;
            if (coronaTex) coronaTex.colorSpace = t3.SRGBColorSpace;
            function body(rad, hex) {
                const c = new t3.Color(hex).multiplyScalar(8);
                const m = new t3.Mesh(own(new t3.SphereGeometry(1, 64, 32)), own(new t3.MeshBasicMaterial({ color: c })));
                m.scale.setScalar(rad);
                m.frustumCulled = false;
                K.far.scene.add(m);
                return m;
            }
            function halo(rad, hex, op) {
                if (!coronaTex) return null;
                const sp = new t3.Sprite(own(new t3.SpriteMaterial({
                    map: coronaTex, color: new t3.Color(hex), blending: t3.AdditiveBlending, transparent: true,
                    depthWrite: false, opacity: op
                })));
                sp.scale.setScalar(rad * 6);
                sp.frustumCulled = false;
                K.far.scene.add(sp);
                return sp;
            }
            star = { R: R, sx: sx, sy: sy, color: colHex, coronaTex: coronaTex, lights: [], hemi: [], comp: null, compCorona: null };
            star.mesh = body(R, colHex);
            star.corona = halo(R, colHex, 0.8);
            const lightHex = mixHex(colHex, '#ffffff', 0.7);
            function addLight(intensity) {
                const pair = { near: new t3.PointLight(new t3.Color(lightHex), intensity, 0, 0), far: new t3.PointLight(new t3.Color(lightHex), intensity, 0, 0) };
                K.near.scene.add(pair.near);
                K.far.scene.add(pair.far);
                star.lights.push(pair);
            }
            addLight(3.2);
            if (info.binary) {
                const cr = R * 0.6;
                const cc = typeof info.binary === 'object' ? starColor(info.binary.cls, shadeHex(colHex, -0.2)) : shadeHex(colHex, -0.2);
                star.comp = body(cr, cc);
                star.compCorona = halo(cr, cc, 0.7);
                star.compR = cr;
                addLight(1.6);
            }
            const ground = shadeHex((K.palette || { a: '#444444' }).a, -0.7);
            [K.near.scene, K.far.scene].forEach(function (sc) {
                const hl = new t3.HemisphereLight(new t3.Color(pal.sky), new t3.Color(ground), 0.25);
                sc.add(hl);
                star.hemi.push(hl);
            });
        }

        function buildFlash() {
            const t3 = T();
            flash.forEach(function (l) { removeObj(l); if (l.dispose) l.dispose(); });
            flash = [];
            const n = q.flashLights | 0;
            for (let i = 0; i < n; i++) {
                const l = new t3.PointLight(new t3.Color('#ffd8a0'), 0, 900, 2);
                K.near.scene.add(l);
                flash.push(l);
            }
        }

        function buildFlare() {
            const t3 = T();
            flare.forEach(function (s) { removeObj(s); s.material.dispose(); });
            flare = [];
            if (!q.flare) return;
            if (!flareTex) {
                const a = glowCanvas(128, false), b = ringCanvas(128);
                if (!a || !b) return;
                flareTex = { glow: own(new t3.CanvasTexture(a)), ring: own(new t3.CanvasTexture(b)) };
                flareTex.glow.colorSpace = t3.SRGBColorSpace;
                flareTex.ring.colorSpace = t3.SRGBColorSpace;
            }
            for (let i = 0; i < 4; i++) {
                const sp = new t3.Sprite(new t3.SpriteMaterial({
                    map: i % 2 ? flareTex.ring : flareTex.glow, blending: t3.AdditiveBlending, transparent: true,
                    depthTest: false, depthWrite: false, opacity: 0
                }));
                sp.renderOrder = 900;
                sp.visible = false;
                sp.frustumCulled = false;
                K.near.scene.add(sp);
                flare.push(sp);
            }
        }

        function setSystem(nspec) {
            spec = nspec || spec;
            q = K.q || q;
            if (disposed || !T()) return Promise.resolve();
            try {
                buildStar();
                bake();
                buildStars();
                buildDust();
                buildFlash();
                buildFlare();
            } catch (e) {
                if (root.console && root.console.warn) root.console.warn('view3d-sky: setSystem failed', e);
            }
            return Promise.resolve();
        }

        // ---- per frame --------------------------------------------------------------------------------------
        function starPos(out, x, y, h) {
            out.set(x - K.origin.x, h, -(y - K.origin.y));
            return out;
        }

        const posA = { v: null }, posB = { v: null };
        let qInv = null;

        function updateFlare(sx, sy, sz) {
            const cam = K.near.camera;
            const w = Math.max(1, K.size.w), h = Math.max(1, K.size.h);
            const t = Math.tan((cam.fov || 55) * Math.PI / 360);
            const aspect = w / h;
            const rel = posA.v.set(sx, sy, sz).sub(cam.position);
            const qi = qInv.copy(cam.quaternion).invert();
            rel.applyQuaternion(qi);
            if (rel.z >= -0.01) { screen = { x: 0, y: 0, visible: false }; flare.forEach(function (s) { s.visible = false; }); return; }
            const nx = rel.x / (-rel.z) / (t * aspect);
            const ny = rel.y / (-rel.z) / t;
            screen = { x: (nx * 0.5 + 0.5) * w, y: (0.5 - ny * 0.5) * h, visible: true };
            const dist = Math.hypot(nx, ny);
            const show = flare.length && dist < 1.2;
            const strength = 0.5 * (1 - Math.min(1, dist / 0.8));
            const worldH = 2 * FLARE_D * t;
            for (let i = 0; i < flare.length; i++) {
                const sp = flare[i];
                sp.visible = !!show && strength > 0.01;
                if (!sp.visible) continue;
                const px = nx * (1 - FLARE_T[i]), py = ny * (1 - FLARE_T[i]);
                const dir = posB.v.set(px * t * aspect, py * t, -1).normalize().applyQuaternion(cam.quaternion);
                sp.position.copy(cam.position).addScaledVector(dir, FLARE_D);
                sp.scale.setScalar(FLARE_S[i] * worldH);
                sp.material.opacity = strength;
                sp.material.color.set(star ? star.color : '#ffffff');
            }
        }

        function update(frame) {
            if (disposed || !star || !T()) return;
            if (!posA.v) { posA.v = new (T().Vector3)(); posB.v = new (T().Vector3)(); qInv = new (T().Quaternion)(); }
            const dt = K.dt || 0;
            const cam = K.far.camera;
            const R = star.R;
            starPos(star.mesh.position, star.sx, star.sy, -(R + 150));
            if (star.corona) {
                star.corona.position.copy(star.mesh.position);
                star.corona.material.rotation += 0.02 * dt;
            }
            if (star.comp) {
                const cr = star.compR;
                starPos(star.comp.position, star.sx + 2.5 * R, star.sy, -(cr + 150));
                if (star.compCorona) {
                    star.compCorona.position.copy(star.comp.position);
                    star.compCorona.material.rotation -= 0.015 * dt;
                }
            }
            star.lights[0].near.position.copy(star.mesh.position);
            star.lights[0].far.position.copy(star.mesh.position);
            if (star.comp && star.lights[1]) {
                star.lights[1].near.position.copy(star.comp.position);
                star.lights[1].far.position.copy(star.comp.position);
            }
            if (starPts) {
                starPts.position.copy(cam.position);
                const u = starPts.material.uniforms;
                u.uTime.value = K.time;
                u.uSrgb.value = srgbFlag();
                let dpr = K.size.dpr || 1;
                if (K.renderer && typeof K.renderer.getPixelRatio === 'function') dpr = K.renderer.getPixelRatio() || dpr;
                u.uDpr.value = dpr;
            }
            if (dust) dust.position.set(-K.origin.x, 0, K.origin.y);
            updateFlare(star.mesh.position.x, star.mesh.position.y, star.mesh.position.z);
        }

        function setTier(nq, rebake) {
            const prev = q;
            q = nq || q;
            if (disposed || !T() || !spec) return;
            if (prev && (prev.flashLights !== q.flashLights)) buildFlash();
            if (prev && prev.flare !== q.flare) buildFlare();
            if (prev && prev.stars !== q.stars) buildStars();
            else if (starPts) starPts.material.uniforms.uTwink.value = q.twinkle ? 1 : 0;
            if (prev && prev.beltDust !== q.beltDust) buildDust();
            if (rebake === true) bake();
        }

        function restore() {
            if (disposed || !T() || !spec) return;
            bake();
            if (star && star.coronaTex) star.coronaTex.needsUpdate = true;
            if (flareTex) { flareTex.glow.needsUpdate = true; flareTex.ring.needsUpdate = true; }
        }

        function dispose() {
            if (disposed) return;
            disposed = true;
            disposeStar();
            if (starPts) { removeObj(starPts); freeGeo(starPts.geometry); disown(starPts.material); starPts = null; }
            if (dust) { removeObj(dust); freeGeo(dust.geometry); disown(dust.material); dust = null; }
            flash.forEach(removeObj);
            flash = [];
            flare.forEach(function (s) { removeObj(s); s.material.dispose(); });
            flare = [];
            if (K.far.scene.background === (cubeRT && cubeRT.texture)) K.far.scene.background = null;
            if (K.near.scene.environment === (envRT && envRT.texture)) K.near.scene.environment = null;
            if (envRT) envRT.dispose();
            if (pmrem) pmrem.dispose();
            if (cubeRT) cubeRT.dispose();
            mine.forEach(function (o) { if (o && typeof o.dispose === 'function') o.dispose(); });
            mine.clear();
            cubeRT = null; envRT = null; pmrem = null; nebMesh = null; nebScene = null; flareTex = null;
        }

        return {
            setSystem: setSystem, update: update, setTier: setTier, restore: restore, dispose: dispose,
            rebake: function () { bake(); },
            stats: function () { return { baked: baked, face: cubeRT ? cubeRT.width : 0, stars: starPts ? starPts.geometry.getAttribute('position').count : 0 }; },
            starScreen: function () { return screen ? { x: screen.x, y: screen.y, visible: screen.visible } : null; },
            flashLights: function () { return flash.slice(); }
        };
    }

    parts.sky = { create: create };
})(typeof window !== 'undefined' ? window : globalThis);
