/* StarTrader view3d-planets: planets with clouds, atmosphere and rings, station and gate props, instanced belt rocks. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};
    const parts = ST.view3dParts = ST.view3dParts || {};

    function T3() { return root.AuraDriftThree || null; }

    const KINDS = {
        terran: ['#7fb8ff', 1.0, '#4f7a5a'], ocean: ['#6fa8ff', 1.1, '#2d5e8e'], desert: ['#ffc08a', 0.7, '#c89a60'],
        jungle: ['#9fe0a0', 0.9, '#3f7a3a'], ice: ['#cfe8ff', 0.8, '#c8dcea'], tundra: ['#b8d0e8', 0.7, '#8a9a90'],
        lava: ['#ff6a3a', 1.2, '#5a2a1a'], barren: [null, 0, '#7a756e'], toxic: ['#c8ff5a', 1.0, '#8a9a3a'],
        gasgiant: ['#ffd9a0', 0.6, '#c8a070'], city: ['#a0c8ff', 1.0, '#6a6a78']
    };
    const FAR_SWAP = 11000;
    const SWAP_HYST = 500;
    const REACH = 4200;
    const REFILL = 1000;
    const MAX_ROCK_KINDS = 8;
    const MAX_BUOYS = 24;
    const BUOY_HEIGHT = 9;
    const SPIN = Math.PI * 2 / 300;

    const SURF_VERT = [
        'varying vec2 vUv; varying vec3 vN; varying vec3 vVP;',
        'void main() {',
        '  vUv = uv; vN = normalize(normalMatrix * normal);',
        '  vec4 mv = modelViewMatrix * vec4(position, 1.0); vVP = mv.xyz;',
        '  gl_Position = projectionMatrix * mv;',
        '}'
    ].join('\n');
    const SURF_FRAG = [
        'uniform sampler2D map; uniform sampler2D emissiveMap; uniform vec3 lightPos; uniform float ambient;',
        'uniform vec3 uFlat; uniform float uHasMap; uniform float uHasEm; uniform float uSpec; uniform vec3 uLightCol; uniform float uSrgb;',
        'uniform vec2 uTexSize;',
        'varying vec2 vUv; varying vec3 vN; varying vec3 vVP;',
        /* close up the surface map is magnified: Catmull-Rom sampling turns the texel stair-steps of its edges into smooth curves */
        'vec3 catmull(sampler2D tex, vec2 uv, vec2 sz) {',
        '  vec2 pos = uv * sz; vec2 c = floor(pos - 0.5) + 0.5; vec2 f = pos - c;',
        '  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f)); vec2 w1 = 1.0 + f * f * (-2.5 + 1.5 * f);',
        '  vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f)); vec2 w3 = f * f * (-0.5 + 0.5 * f);',
        '  vec2 w12 = w1 + w2; vec2 t12 = (c + w2 / w12) / sz; vec2 t0 = (c - 1.0) / sz; vec2 t3 = (c + 2.0) / sz;',
        '  vec3 r = texture2D(tex, vec2(t12.x, t0.y)).rgb * (w12.x * w0.y) + texture2D(tex, vec2(t0.x, t12.y)).rgb * (w0.x * w12.y)',
        '         + texture2D(tex, t12).rgb * (w12.x * w12.y) + texture2D(tex, vec2(t3.x, t12.y)).rgb * (w3.x * w12.y)',
        '         + texture2D(tex, vec2(t12.x, t3.y)).rgb * (w12.x * w3.y);',
        '  return max(r, vec3(0.0));',
        '}',
        /* cubic B-spline through four bilinear taps: softer than Catmull-Rom, it dissolves one-texel stair-steps */
        'vec3 bspline(sampler2D tex, vec2 uv, vec2 sz) {',
        '  vec2 p = uv * sz - 0.5; vec2 i = floor(p); vec2 f = p - i; vec2 f2 = f * f; vec2 f3 = f2 * f;',
        '  vec2 w0 = (1.0 - f) * (1.0 - f) * (1.0 - f) / 6.0; vec2 w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0;',
        '  vec2 w2 = (1.0 + 3.0 * f + 3.0 * f2 - 3.0 * f3) / 6.0; vec2 w3 = f3 / 6.0;',
        '  vec2 g0 = w0 + w1; vec2 g1 = w2 + w3;',
        '  vec2 h0 = (i - 1.0 + w1 / g0 + 0.5) / sz; vec2 h1 = (i + 1.0 + w3 / g1 + 0.5) / sz;',
        '  return g0.y * (g0.x * texture2D(tex, vec2(h0.x, h0.y)).rgb + g1.x * texture2D(tex, vec2(h1.x, h0.y)).rgb)',
        '       + g1.y * (g0.x * texture2D(tex, vec2(h0.x, h1.y)).rgb + g1.x * texture2D(tex, vec2(h1.x, h1.y)).rgb);',
        '}',
        'void main() {',
        '  vec3 N = normalize(vN); vec3 L = normalize(lightPos - vVP); vec3 V = normalize(-vVP);',
        '  float ndl = dot(N, L);',
        '  float diff = smoothstep(-0.1, 0.42, ndl);',
        '  float mag = max(fwidth(vUv.x * uTexSize.x), fwidth(vUv.y * uTexSize.y));',
        '  vec3 base = uFlat;',
        '  if (uHasMap > 0.5) base = mix(mix(catmull(map, vUv, uTexSize), bspline(map, vUv, uTexSize), 0.6), texture2D(map, vUv).rgb, smoothstep(0.5, 1.0, mag));',
        '  vec3 col = base * (ambient + diff * uLightCol);',
        '  if (uHasEm > 0.5) col += texture2D(emissiveMap, vUv).rgb * (1.0 - smoothstep(-0.05, 0.2, ndl)) * 1.6;',
        '  if (uSpec > 0.5) {',
        '    float lum = pow(dot(base, vec3(0.2126, 0.7152, 0.0722)), 0.4545);',
        '    vec3 H = normalize(L + V);',
        '    col += vec3(1.0, 0.95, 0.85) * pow(max(dot(N, H), 0.0), 40.0) * 0.25 * diff * (1.0 - smoothstep(0.25, 0.4, lum));',
        '  }',
        '  gl_FragColor = vec4(uSrgb > 0.5 ? pow(max(col, vec3(0.0)), vec3(0.4545)) : col, 1.0);',
        '}'
    ].join('\n');
    const CLOUD_FRAG = [
        'uniform sampler2D map; uniform vec3 lightPos; uniform float ambient; uniform vec3 uLightCol; uniform float uSrgb;',
        'varying vec2 vUv; varying vec3 vN; varying vec3 vVP;',
        'void main() {',
        '  vec3 N = normalize(vN); vec3 L = normalize(lightPos - vVP);',
        '  float diff = smoothstep(-0.1, 0.42, dot(N, L));',
        '  vec4 t = texture2D(map, vUv);',
        '  vec3 col = t.rgb * (ambient + diff * uLightCol);',
        '  gl_FragColor = vec4(uSrgb > 0.5 ? pow(max(col, vec3(0.0)), vec3(0.4545)) : col, t.a);',
        '}'
    ].join('\n');
    const ATMO_FRAG = [
        'uniform vec3 lightPos; uniform vec3 uColor; uniform float uK; uniform float uSrgb;',
        'varying vec2 vUv; varying vec3 vN; varying vec3 vVP;',
        'void main() {',
        '  vec3 N = normalize(vN); vec3 L = normalize(lightPos - vVP); vec3 V = normalize(-vVP);',
        '  float nv = clamp(dot(N, V), 0.0, 1.0);',
        '  float b = 1.07 * sqrt(1.0 - nv * nv);',
        '  float h2 = max(1.1449 - b * b, 0.0);',
        '  float path = b < 1.0 ? sqrt(h2) - sqrt(max(1.0 - b * b, 0.0)) : 2.0 * sqrt(h2);',
        '  float a = pow(path / 0.76, 1.4) * smoothstep(-0.25, 0.45, dot(N, L)) * uK;',
        '  vec3 col = uColor * 1.4;',
        '  gl_FragColor = vec4(uSrgb > 0.5 ? pow(col, vec3(0.4545)) : col, clamp(a, 0.0, 1.0));',
        '}'
    ].join('\n');
    const RING_VERT = [
        'varying vec2 vL; varying vec3 vN; varying vec3 vVP;',
        'void main() {',
        '  vL = position.xy; vN = normalize(normalMatrix * vec3(0.0, 0.0, 1.0));',
        '  vec4 mv = modelViewMatrix * vec4(position, 1.0); vVP = mv.xyz;',
        '  gl_Position = projectionMatrix * mv;',
        '}'
    ].join('\n');
    const RING_FRAG = [
        'uniform sampler2D map; uniform vec3 lightPos; uniform float uRatio; uniform vec3 uLightCol; uniform float uSrgb;',
        'varying vec2 vL; varying vec3 vN; varying vec3 vVP;',
        'void main() {',
        '  float t = (length(vL) - 1.0) / max(uRatio - 1.0, 0.001);',
        '  vec4 s = texture2D(map, vec2(clamp(t, 0.0, 1.0), 0.5));',
        '  vec3 L = normalize(lightPos - vVP);',
        '  float lit = 0.3 + 0.7 * abs(dot(normalize(vN), L));',
        '  vec3 col = s.rgb * lit * (0.6 + 0.5 * uLightCol);',
        '  gl_FragColor = vec4(uSrgb > 0.5 ? pow(max(col, vec3(0.0)), vec3(0.4545)) : col, s.a);',
        '}'
    ].join('\n');

    function stream(seed) {
        const a = Array.prototype.slice.call(arguments, 1);
        if (ST.rng && typeof ST.rng.stream === 'function') return ST.rng.stream.apply(null, [seed].concat(a));
        let s = 7;
        const str = String(seed) + a.join('|');
        for (let i = 0; i < str.length; i++) s = (Math.imul(s, 31) + str.charCodeAt(i)) >>> 0;
        const next = function () { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
        return {
            next: next, range: function (lo, hi) { return lo + (hi - lo) * next(); },
            irange: function (lo, hi) { return lo + Math.floor(next() * (hi - lo + 1)); }
        };
    }

    function ringCanvas(rng, hex) {
        const doc = root.document;
        if (!doc || typeof doc.createElement !== 'function') return null;
        const cv = doc.createElement('canvas');
        cv.width = 512;
        cv.height = 4;
        const g = cv.getContext('2d');
        if (!g) return null;
        const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
        const n = m ? parseInt(m[1], 16) : 0xc8b48c;
        const base = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
        const bands = [];
        for (let i = 0; i < 16; i++) bands.push({ c: rng.range(0, 1), w: rng.range(0.012, 0.07), a: rng.range(0.3, 1), v: rng.range(0.7, 1.15) });
        const gap1 = rng.range(0.35, 0.5), gap2 = rng.range(0.72, 0.85);
        for (let x = 0; x < 512; x++) {
            const t = x / 511;
            let a = 0.18 + 0.12 * Math.sin(t * 61 + bands[0].c * 6);
            let v = 0.85;
            for (let i = 0; i < bands.length; i++) {
                const d = (t - bands[i].c) / bands[i].w;
                const f = Math.exp(-d * d);
                a += f * bands[i].a * 0.55;
                v += (bands[i].v - 0.9) * f * 0.8;
            }
            a *= Math.min(1, t * 14) * Math.min(1, (1 - t) * 10);
            a *= 1 - 0.95 * Math.exp(-Math.pow((t - gap1) / 0.018, 2)) - 0.7 * Math.exp(-Math.pow((t - gap2) / 0.012, 2));
            a = Math.max(0, Math.min(0.92, a));
            g.fillStyle = 'rgba(' + Math.min(255, Math.round(base[0] * v)) + ',' + Math.min(255, Math.round(base[1] * v)) + ',' +
                Math.min(255, Math.round(base[2] * v)) + ',' + a.toFixed(3) + ')';
            g.fillRect(x, 0, 1, 4);
        }
        return cv;
    }

    function create(K) {
        const mine = new Set();
        let q = K.q;
        let disposed = false;
        let spec = null;
        let sim = null;
        let sphere = null;
        let sphereKey = '';
        const entries = new Map();
        const queue = [];
        const shared = { lightPos: null, ambient: { value: 0.04 }, lightCol: null, srgb: { value: 0 } };
        const star = { x: 0, y: 0, R: 600 };
        const belt = { group: null, meshes: [], rocks: [], px: 1e9, py: 1e9, filled: false, cap: 0, n: 0, names: [], clock: 0 };
        let evalClock = 0;
        let nearIds = null;
        let unsub = null;
        let texturedCount = 0;
        let tmp = null;
        const beltCounts = new Int32Array(MAX_ROCK_KINDS);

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
        function lin(hex) {
            const c = new (T().Color)(hex);
            return [c.r, c.g, c.b];
        }
        function mixHex(a, b, t) { return ST.util && ST.util.mixHex ? ST.util.mixHex(a, b, t) : a; }
        function manifestProp(id) {
            try {
                const m = ST.models && ST.models.manifest ? ST.models.manifest() : null;
                return m && m.props ? m.props[id] || null : null;
            } catch (e) { return null; }
        }

        function ensureShared() {
            const t3 = T();
            if (!shared.lightPos) {
                shared.lightPos = { value: new t3.Vector3(1e6, 0, 0) };
                shared.lightCol = { value: new t3.Vector3(1.25, 1.2, 1.1) };
            }
            if (!tmp) tmp = { a: new t3.Vector3(), b: new t3.Vector3(), o: new t3.Object3D(), q: new t3.Quaternion() };
        }

        function ensureSphere() {
            const t3 = T();
            const seg = Math.max(8, q.planetSeg | 0);
            const key = String(seg);
            if (sphere && sphereKey === key) return;
            const old = sphere;
            sphere = own(new t3.SphereGeometry(1, seg, Math.max(4, seg >> 1)));
            sphereKey = key;
            entries.forEach(function (e) {
                if (e.type !== 'planet') return;
                [e.mesh, e.cloud, e.atmo].forEach(function (m) { if (m) m.geometry = sphere; });
            });
            if (old) disown(old);
        }

        function lightUniforms() {
            return { lightPos: shared.lightPos, ambient: shared.ambient, uLightCol: shared.lightCol, uSrgb: shared.srgb };
        }

        function starFromSim() {
            star.x = 0; star.y = 0;
            const sys = K.system || (spec && spec.system);
            star.R = sys && sys.star && sys.star.radius ? sys.star.radius : 600;
            const bodies = sim && sim.bodies;
            if (bodies) {
                for (let i = 0; i < bodies.length; i++) {
                    if (bodies[i].kind === 'star') { star.x = bodies[i].x; star.y = bodies[i].y; break; }
                }
            }
            try {
                const cls = sys && sys.star ? sys.star.cls : null;
                const c = ST.planetArt && ST.planetArt.starColor ? ST.planetArt.starColor(cls) : null;
                const l = lin(mixHex(c || (sys && sys.star && sys.star.color) || '#fff4ea', '#ffffff', 0.7));
                shared.lightCol.value.set(l[0] * 1.25, l[1] * 1.25, l[2] * 1.25);
            } catch (e) { /* keep the default light colour */ }
        }

        // ---- planets ----------------------------------------------------------------------------------------
        function bodyOf(id) {
            const sys = K.system || (spec && spec.system);
            const list = sys && sys.bodies;
            if (!list) return null;
            for (let i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
            return null;
        }

        function makePlanet(sb) {
            const t3 = T();
            const body = bodyOf(sb.id);
            const kd = KINDS[sb.kind] || KINDS.barren;
            const grp = new t3.Group();
            grp.rotation.x = stream(K.seed, 'tilt', sb.id).range(-0.35, 0.35);
            const u = lightUniforms();
            u.map = { value: null }; u.emissiveMap = { value: null }; u.uTexSize = { value: new t3.Vector2(1024, 512) };
            u.uFlat = { value: new t3.Vector3().fromArray(lin(kd[2])) };
            u.uHasMap = { value: 0 }; u.uHasEm = { value: 0 };
            u.uSpec = { value: sb.kind === 'ocean' || sb.kind === 'ice' ? 1 : 0 };
            const mat = own(new t3.ShaderMaterial({ uniforms: u, vertexShader: SURF_VERT, fragmentShader: SURF_FRAG }));
            const mesh = new t3.Mesh(sphere, mat);
            mesh.frustumCulled = false;
            grp.add(mesh);
            K.far.scene.add(grp);
            const e = {
                type: 'planet', id: sb.id, sb: sb, body: body, kind: sb.kind, grp: grp, mesh: mesh, mat: mat, cloud: null, atmo: null,
                ring: null, ringPivot: null, ringInner: 1, kd: kd, spin: 0, textured: false, tex: [], big: !!(body && body.dock), shells: true
            };
            if (kd[0] && kd[1] > 0) {
                const au = lightUniforms();
                au.uColor = { value: new t3.Vector3().fromArray(lin(kd[0])) };
                au.uK = { value: kd[1] };
                const am = own(new t3.ShaderMaterial({
                    uniforms: au, vertexShader: SURF_VERT, fragmentShader: ATMO_FRAG, transparent: true,
                    depthWrite: false, blending: t3.AdditiveBlending
                }));
                e.atmo = new t3.Mesh(sphere, am);
                e.atmo.scale.setScalar(1.07);
                e.atmo.frustumCulled = false;
                grp.add(e.atmo);
            }
            if (body && body.rings) {
                let rg = body.rings;
                let inner = 1.4, outer = 2.3, color = '#c8b48c';
                if (typeof rg === 'object') {
                    const rad = body.radius || sb.r || 1;
                    if (rg.r0 !== undefined) { inner = rg.r0 / rad; outer = rg.r1 / rad; } else if (rg.inner !== undefined) { inner = rg.inner; outer = rg.outer; }
                    if (rg.color) color = rg.color;
                }
                e.ringInner = inner;
                const cv = outer > inner ? ringCanvas(stream(K.seed, 'rings', sb.id), color) : null;
                if (cv) {
                    const rt = own(new t3.CanvasTexture(cv));
                    rt.colorSpace = t3.SRGBColorSpace;
                    rt.generateMipmaps = false;
                    rt.minFilter = t3.LinearFilter;
                    e.tex.push(rt);
                    const ru = lightUniforms();
                    ru.map = { value: rt }; ru.uRatio = { value: outer / inner };
                    const rm = own(new t3.ShaderMaterial({
                        uniforms: ru, vertexShader: RING_VERT, fragmentShader: RING_FRAG, transparent: true,
                        depthWrite: false, side: t3.DoubleSide
                    }));
                    const rgeo = own(new t3.RingGeometry(1, outer / inner, 128));
                    e.ring = new t3.Mesh(rgeo, rm);
                    e.ring.rotation.x = -Math.PI / 2;
                    e.ring.scale.setScalar(inner);
                    e.ring.frustumCulled = false;
                    e.ringPivot = new t3.Group();
                    e.ringPivot.rotation.z = 0.25;
                    e.ringPivot.add(e.ring);
                    grp.add(e.ringPivot);
                }
            }
            entries.set(sb.id, e);
            return e;
        }

        function applyTexture(e, tex) {
            const t3 = T();
            const maxA = K.renderer && K.renderer.capabilities && K.renderer.capabilities.getMaxAnisotropy ? K.renderer.capabilities.getMaxAnisotropy() : 1;
            /* a better texture replaces the first one: free the old surface textures (the ring texture stays) */
            if (e.surfTex && e.surfTex.length) {
                e.surfTex.forEach(function (t) {
                    const at = e.tex.indexOf(t);
                    if (at >= 0) e.tex.splice(at, 1);
                    disown(t);
                });
            }
            e.surfTex = [];
            function ct(cv, repeat) {
                const t = own(new t3.CanvasTexture(cv));
                t.colorSpace = t3.SRGBColorSpace;
                t.anisotropy = Math.min(4, maxA);
                if (repeat) t.wrapS = t3.RepeatWrapping;
                e.tex.push(t);
                e.surfTex.push(t);
                return t;
            }
            const u = e.mat.uniforms;
            u.map.value = ct(tex.map, true);
            u.uTexSize.value.set(tex.map.width || 1024, tex.map.height || 512);
            u.uHasMap.value = 1;
            if (tex.emissive) { u.emissiveMap.value = ct(tex.emissive, true); u.uHasEm.value = 1; }
            if (tex.atmo && e.atmo) e.atmo.material.uniforms.uColor.value.fromArray(lin(tex.atmo));
            if (tex.clouds && e.kind !== 'gasgiant') {
                if (e.cloud) e.cloud.material.uniforms.map.value = ct(tex.clouds, true);
                else {
                    const cu = lightUniforms();
                    cu.map = { value: ct(tex.clouds, true) };
                    const cm = own(new t3.ShaderMaterial({
                        uniforms: cu, vertexShader: SURF_VERT, fragmentShader: CLOUD_FRAG, transparent: true, depthWrite: false
                    }));
                    e.cloud = new t3.Mesh(sphere, cm);
                    e.cloud.scale.setScalar(1.025);
                    e.cloud.frustumCulled = false;
                    e.grp.add(e.cloud);
                }
            }
            /* upload now, in this turn, instead of in the middle of a drawn frame */
            if (K.renderer && typeof K.renderer.initTexture === 'function') {
                e.surfTex.forEach(function (t) { try { K.renderer.initTexture(t); } catch (err) { /* uploaded on first draw */ } });
            }
            if (!e.textured) texturedCount++;
            e.textured = true;
        }

        /* Textures come from the time-sliced generator of ST.planetArt (the page is never blocked for a whole texture): the first
           picture of every planet is small and quick, the full size follows one planet at a time. */
        let texAbort = null;
        let inflight = null;
        const upgrades = [];
        function texSizes(e) {
            const full = e.big ? q.planetTex : Math.max(256, (q.planetTex / 2) | 0);
            return { first: Math.min(512, full), full: full };
        }
        function generateOne() {
            if (inflight) return;
            let e = null, pass = 1;
            while (queue.length) {
                const c = queue.shift();
                if (c && entries.get(c.id) === c && c.body && !c.textured) { e = c; break; }
            }
            if (!e) {
                /* the full size is only worth its cost for a planet that is big in the picture (its radius in pixels) */
                for (let i = upgrades.length - 1; i >= 0; i--) if (!upgrades[i] || entries.get(upgrades[i].id) !== upgrades[i]) upgrades.splice(i, 1);
                for (let i = 0; i < upgrades.length; i++) {
                    if (!(upgrades[i].px >= 100)) continue;
                    e = upgrades.splice(i, 1)[0];
                    pass = 2;
                    break;
                }
            }
            if (!e) return;
            const sz = texSizes(e);
            if (!ST.planetArt || typeof ST.planetArt.request !== 'function') {
                let tex = null;
                try { tex = ST.planetArt && ST.planetArt.texture ? ST.planetArt.texture(e.body, sz.full) : null; } catch (err) { tex = null; }
                if (tex && tex.map) applyTexture(e, tex);
                return;
            }
            const job = { e: e, pass: pass };
            inflight = job;
            const done = function () { if (inflight === job) inflight = null; };
            let p = null;
            try { p = ST.planetArt.request(e.body, pass === 1 ? sz.first : sz.full, texAbort ? texAbort.signal : undefined); } catch (err) { p = null; }
            Promise.resolve(p).then(function (tex) {
                done();
                if (disposed || entries.get(e.id) !== e || !tex || !tex.map) return;
                applyTexture(e, tex);
                if (pass === 1 && sz.full > sz.first) upgrades.push(e);
            }, done);
        }
        /* planets that still show their flat colour although a first texture is on its way */
        function textureBusy() {
            let n = inflight && inflight.pass === 1 && inflight.e.big ? 1 : 0;
            /* only the three nearest planets (the ones flagged big) hold the loading card; the others follow while the player flies */
            for (let i = 0; i < queue.length; i++) if (entries.get(queue[i].id) === queue[i] && !queue[i].textured && queue[i].big) n++;
            return n;
        }

        // ---- props ------------------------------------------------------------------------------------------
        /* One rule for every view: ST.propArt.stationProp reads manifest.stations; without it the old three-way rule stands. */
        function propIdFor(sb, body) {
            if (sb.kind === 'gate') return 'gate';
            let id = null;
            if (body && ST.propArt && typeof ST.propArt.stationProp === 'function') {
                try { id = ST.propArt.stationProp(body); } catch (err) { id = null; }
            }
            if (typeof id === 'string' && id) return id;
            if (sb.kind === 'asteroid') return 'station-dock';
            return body && body.dock && body.dock.clan ? 'station-haven' : 'station-ring';
        }

        function buildProp(e) {
            const t3 = T();
            if (e.holder) { removeObj(e.holder); }
            if (e.inst) { try { e.inst.dispose(); } catch (err) { /* ignore */ } }
            e.inst = ST.models && ST.models.propInstance ? ST.models.propInstance(e.propId) : null;
            e.holder = new t3.Group();
            if (e.inst && e.inst.root) e.holder.add(e.inst.root);
            e.radius = e.inst && e.inst.radius > 0 ? e.inst.radius : 1;
            e.inNear = false;
            e.holder.visible = !!e.inst;
            K.far.scene.add(e.holder);
            if (e.rock) { removeObj(e.rock); e.rock = null; }
            /* A dock on an asteroid gets the big rock under it only as "station-dock"; the mining rig brings its own. */
            if (e.sb.kind === 'asteroid' && e.propId === 'station-dock') {
                const tpl = ST.models && ST.models.prop ? ST.models.prop('asteroids') : null;
                const nd = tpl && tpl.nodes ? tpl.nodes.rock_0 || tpl.nodes[Object.keys(tpl.nodes)[0]] : null;
                e.rock = nd && nd.geometry ? new t3.Mesh(nd.geometry, nd.material) : null;
                if (e.rock) { e.rock.frustumCulled = false; e.holder.add(e.rock); }
            }
        }

        function makeProp(sb) {
            const body = bodyOf(sb.id);
            const e = { type: 'prop', id: sb.id, sb: sb, body: body, propId: propIdFor(sb, body), spin: 0, holder: null, inst: null };
            buildProp(e);
            entries.set(sb.id, e);
            return e;
        }

        function placeProp(e, ox, oy, dt) {
            const sb = e.sb, h = e.holder;
            const cam = K.near.camera.position;
            if (sb.kind === 'gate') {
                const s = (sb.r || 160) / e.radius;
                h.scale.setScalar(s);
                h.position.set(sb.x - ox, 0, -(sb.y - oy));
                const a = Math.atan2(sb.x - star.x, -(sb.y - star.y));
                const mp = manifestProp('gate');
                h.rotation.set(!mp || mp.flat !== false ? Math.PI / 2 : 0, a, 0, 'YXZ');
            } else if (sb.kind === 'asteroid' && e.rock) {
                const r = sb.r || 150;
                h.position.set(sb.x - ox, 0, -(sb.y - oy));
                h.scale.setScalar(1);
                if (e.rock) { e.rock.scale.setScalar(r); e.rock.position.y = -0.6 * r; }
                if (e.inst && e.inst.root) {
                    const s = (0.75 * r) / e.radius;
                    e.inst.root.scale.setScalar(s);
                    e.inst.root.position.y = -0.05 * r;
                }
            } else {
                e.spin += dt * 0.05;
                h.scale.setScalar((sb.r || 100) / e.radius);
                h.position.set(sb.x - ox, -0.3 * (sb.r || 100), -(sb.y - oy));
                h.rotation.set(0, e.spin, 0);
            }
            const d = h.position.distanceTo(cam);
            const wantNear = e.inNear ? d < FAR_SWAP + SWAP_HYST : d < FAR_SWAP;
            if (wantNear !== e.inNear || !h.parent) {
                e.inNear = wantNear;
                (wantNear ? K.near.scene : K.far.scene).add(h);
            }
        }

        // ---- belt rocks -------------------------------------------------------------------------------------
        // Rocks per frame: the budget table shared with the 2D view (ST.propArt.beltBudget), the tier table as fallback.
        function beltCap() {
            const P = ST.propArt;
            return (P && typeof P.beltBudget === 'function' ? P.beltBudget(K.tier) : q.beltRocks) | 0;
        }

        function buildBelt() {
            const t3 = T();
            freeBelt();
            const sys = K.system || (spec && spec.system);
            if (!sys || !sys.belt || !(q.beltRocks > 0)) return;
            const tpl = ST.models && ST.models.prop ? ST.models.prop('asteroids') : null;
            const nodes = tpl && tpl.nodes ? tpl.nodes : null;
            if (!nodes) return;
            belt.group = new t3.Group();
            belt.cap = beltCap();
            const names = Object.keys(nodes).slice(0, MAX_ROCK_KINDS);
            belt.n = names.length;
            belt.names = names;
            for (let i = 0; i < names.length; i++) {
                const nd = nodes[names[i]];
                if (!nd || !nd.geometry) continue;
                const im = new t3.InstancedMesh(nd.geometry, nd.material, belt.cap);
                im.count = 0;
                im.frustumCulled = false;
                im.instanceMatrix.setUsage(t3.DynamicDrawUsage);
                belt.group.add(im);
                belt.meshes[i] = im;
            }
            if (!belt.meshes.some(Boolean)) { freeBelt(); return; }
            K.near.scene.add(belt.group);
            belt.px = 1e9; belt.py = 1e9; belt.filled = false;
        }

        function freeBelt() {
            if (belt.group) {
                removeObj(belt.group);
                belt.meshes.forEach(function (m) { if (m) m.dispose(); });
            }
            belt.group = null; belt.meshes = []; belt.rocks = []; belt.px = 1e9; belt.py = 1e9; belt.n = 0; belt.names = [];
        }

        // The belt's rocks come from the generator both views share (ST.propArt.belt): the same rocks in the same places.
        function beltGenerator() {
            const sys = K.system || (spec && spec.system);
            const P = ST.propArt;
            if (!sys || !sys.belt || !P || typeof P.belt !== 'function') return null;
            const g = isFinite(sys.g) ? sys.g : sim && sim.g;
            const s = isFinite(sys.s) ? sys.s : sim && sim.s;
            try { return P.belt(sys, { seed: spec && spec.seed !== undefined ? spec.seed : K.seed, g: g, s: s }); } catch (err) { return null; }
        }

        // Spin clock shared with the tactical view: the simulation's time.
        function spinClock() { return sim && isFinite(sim.t) ? sim.t : K.time; }

        function fillBelt(px, py) {
            const gen = beltGenerator();
            if (!gen) return;
            belt.px = px; belt.py = py;
            const share = ST.propArt.beltShare(K.tier);
            const rocks = [];
            // Collect REFILL beyond REACH: the camera may move up to REFILL before the next fill, REACH stays covered.
            const keys = gen.cellsNear(px, py, REACH + REFILL);
            for (let k = 0; k < keys.length; k++) {
                const list = gen.rocks(keys[k]);
                for (let i = 0; i < list.length; i++) {
                    const rk = list[i];
                    if (rk.keep >= share) continue;
                    const d = Math.hypot(rk.x - px, rk.y - py);
                    if (d > REACH + REFILL) continue;
                    const node = belt.names.indexOf(rk.node);
                    if (node < 0) continue;
                    rocks.push({ x: rk.x, y: rk.y, h: rk.z, sc: rk.r, yaw: rk.rot, spin: rk.spin, node: node, d: d, keep: rk.keep });
                }
            }
            // The 2D view applies the same budget and the same order: lowest keep rank first, then nearest to the camera.
            if (rocks.length > belt.cap) { rocks.sort(function (a, b) { return a.keep - b.keep || a.d - b.d; }); rocks.length = belt.cap; }
            belt.rocks = rocks;
            writeBelt();
        }

        function writeBelt() {
            const counts = beltCounts;
            counts.fill(0);
            const o = tmp.o;
            const clock = q.rockSpin && !(K.opts && K.opts.reducedMotion) ? spinClock() : 0;
            belt.clock = clock;
            for (let i = 0; i < belt.rocks.length; i++) {
                const r = belt.rocks[i];
                let mi = r.node;
                if (!belt.meshes[mi]) mi = belt.meshes.findIndex(Boolean);
                const im = belt.meshes[mi];
                if (!im) continue;
                o.position.set(r.x, r.h, -r.y);
                o.rotation.set(0, r.yaw + r.spin * clock, 0);
                o.scale.setScalar(r.sc);
                o.updateMatrix();
                im.setMatrixAt(counts[mi]++, o.matrix);
            }
            for (let i = 0; i < belt.meshes.length; i++) {
                const im = belt.meshes[i];
                if (!im) continue;
                im.count = counts[i];
                im.instanceMatrix.needsUpdate = true;
            }
        }

        // ---- navigation buoys: set dressing at the points ST.propArt.buoys(sim) names ---------------------------
        const buoys = [];
        let lampTex = null;
        function lampTexture() {
            if (lampTex) return lampTex;
            const t3 = T();
            const doc = root.document;
            if (!doc || !doc.createElement) return null;
            const cv = doc.createElement('canvas');
            cv.width = 64; cv.height = 64;
            const g = cv.getContext('2d');
            if (!g) return null;
            const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
            grad.addColorStop(0, 'rgba(255,255,255,1)');
            grad.addColorStop(0.25, 'rgba(120,190,255,0.9)');
            grad.addColorStop(1, 'rgba(40,110,255,0)');
            g.fillStyle = grad;
            g.fillRect(0, 0, 64, 64);
            lampTex = own(new t3.CanvasTexture(cv));
            if (t3.SRGBColorSpace) lampTex.colorSpace = t3.SRGBColorSpace;
            return lampTex;
        }

        function freeBuoys() {
            buoys.forEach(function (b) {
                removeObj(b.holder);
                if (b.inst) { try { b.inst.dispose(); } catch (err) { /* ignore */ } }
                if (b.lamp) disown(b.lamp.material);
            });
            buoys.length = 0;
        }

        function buildBuoys() {
            freeBuoys();
            if (disposed || !T() || !sim || !ST.propArt || typeof ST.propArt.buoys !== 'function') return;
            let list = null;
            try { list = ST.propArt.buoys(sim); } catch (err) { list = null; }
            if (!Array.isArray(list)) return;
            const t3 = T();
            const tex = lampTexture();
            for (let i = 0; i < list.length && buoys.length < MAX_BUOYS; i++) {
                const p = list[i];
                if (!p || !isFinite(p.x) || !isFinite(p.y)) continue;
                const inst = ST.models && ST.models.propInstance ? ST.models.propInstance('buoy') : null;
                const holder = new t3.Group();
                if (inst && inst.root) {
                    inst.root.scale.setScalar(BUOY_HEIGHT / (2 * (inst.radius > 0 ? inst.radius : BUOY_HEIGHT / 2)));
                    holder.add(inst.root);
                }
                let lamp = null;
                if (tex) {
                    lamp = new t3.Sprite(own(new t3.SpriteMaterial({ map: tex, color: '#8cc8ff', transparent: true, depthWrite: false, blending: t3.AdditiveBlending })));
                    lamp.scale.setScalar(4);
                    lamp.position.y = 0.5 * BUOY_HEIGHT + 0.4;
                    holder.add(lamp);
                }
                K.near.scene.add(holder);
                buoys.push({ x: p.x, y: p.y, holder: holder, inst: inst, lamp: lamp, phase: i * 0.37 });
            }
        }

        function updateBuoys(ox, oy, dt) {
            for (let i = 0; i < buoys.length; i++) {
                const b = buoys[i];
                b.holder.position.set(b.x - ox, 0, -(b.y - oy));
                if (b.inst && b.inst.root) b.inst.root.rotation.y += dt * 0.35;
                if (b.lamp) b.lamp.material.opacity = ((K.time + b.phase) % 1.8) < 0.25 ? 1 : 0.1;
            }
        }

        // ---- lifecycle --------------------------------------------------------------------------------------
        function clearEntries() {
            entries.forEach(function (e) {
                if (e.type === 'planet') {
                    removeObj(e.grp);
                    [e.mat, e.cloud && e.cloud.material, e.atmo && e.atmo.material, e.ring && e.ring.material].forEach(disown);
                    if (e.ring) disown(e.ring.geometry);
                    e.tex.forEach(disown);
                } else {
                    removeObj(e.holder);
                    if (e.inst) { try { e.inst.dispose(); } catch (err) { /* ignore */ } }
                }
            });
            entries.clear();
            queue.length = 0;
            upgrades.length = 0;
            inflight = null;
            if (texAbort) { try { texAbort.abort(); } catch (err) { /* already aborted */ } }
            texAbort = typeof AbortController === 'function' ? new AbortController() : null;
            texturedCount = 0;
        }

        function arrival() {
            if (!sim) return { x: 0, y: 0 };
            let p = null;
            try { p = ST.sim && ST.sim.player ? ST.sim.player(sim) : null; } catch (e) { p = null; }
            if (!p && sim.ents) {
                for (let i = 0; i < sim.ents.length; i++) if (sim.ents[i].id === sim.playerId) { p = sim.ents[i]; break; }
            }
            return p ? { x: p.x, y: p.y } : { x: K.origin.x, y: K.origin.y };
        }

        function syncOne(sb) {
            if (sb.kind === 'star') return;
            if (entries.has(sb.id)) { entries.get(sb.id).sb = sb; return; }
            if (sb.kind === 'gate' || sb.kind === 'station' || sb.kind === 'asteroid') makeProp(sb);
            else {
                const e = makePlanet(sb);
                if (e.body) queue.push(e);
            }
        }
        function finishBodies() {
            const pa = arrival();
            queue.sort(function (a, b) { return Math.hypot(a.sb.x - pa.x, a.sb.y - pa.y) - Math.hypot(b.sb.x - pa.x, b.sb.y - pa.y); });
            for (let i = 0; i < queue.length && i < 3; i++) queue[i].big = true;
        }
        function syncBodies() {
            if (!sim || !sim.bodies) return;
            for (let i = 0; i < sim.bodies.length; i++) syncOne(sim.bodies[i]);
            finishBodies();
        }

        let setToken = 0;
        let slicing = 0;
        const turnIds = new Set();
        function yieldTurn() {
            return new Promise(function (resolve) {
                if (typeof root.setTimeout !== 'function') { resolve(); return; }
                const id = root.setTimeout(function () { turnIds.delete(id); resolve(); }, 0);
                turnIds.add(id);
            });
        }
        /* The set-up runs in slices (bodies one by one, belt, buoys) with a turn between them, so the loading card keeps moving;
           a newer setSystem call supersedes a running one. */
        function setSystem(nspec) {
            spec = nspec || spec;
            q = K.q || q;
            if (disposed || !T() || !spec) return Promise.resolve();
            const my = ++setToken;
            ensureShared();
            sim = spec.sim || null;
            shared.srgb.value = srgbFlag();
            clearEntries();
            ensureSphere();
            starFromSim();
            nearIds = null;
            evalClock = 0;
            const list = sim && sim.bodies ? sim.bodies.slice() : [];
            slicing++;
            const stale = function () { return disposed || my !== setToken; };
            const bodiesFrom = function (i) {
                if (stale()) return Promise.resolve();
                const t0 = Date.now();
                let k = i;
                for (; k < list.length && Date.now() - t0 < 8; k++) syncOne(list[k]);
                if (k < list.length) return yieldTurn().then(function () { return bodiesFrom(k); });
                return Promise.resolve();
            };
            const done = function () { slicing--; };
            return yieldTurn().then(function () { return bodiesFrom(0); }).then(function () {
                if (stale()) return null;
                finishBodies();
                return yieldTurn();
            }).then(function () { if (!stale()) buildBelt(); return yieldTurn(); })
                .then(function () { if (!stale()) buildBuoys(); }).then(function () { done(); }, function (err) { done(); throw err; });
        }

        function pickShells() {
            const ids = [];
            entries.forEach(function (e) { if (e.type === 'planet') ids.push(e); });
            ids.sort(function (a, b) {
                return Math.hypot(a.sb.x - K.origin.x, a.sb.y - K.origin.y) - Math.hypot(b.sb.x - K.origin.x, b.sb.y - K.origin.y);
            });
            nearIds = new Set(ids.slice(0, 2).map(function (e) { return e.id; }));
        }

        function update(frame) {
            if (disposed || !T() || !spec) return;
            if (frame && frame.sim && frame.sim !== sim) { sim = frame.sim; syncBodies(); }
            const dt = K.dt || 0;
            const ox = K.origin.x, oy = K.origin.y;
            shared.srgb.value = srgbFlag();
            const cam = K.far.camera;
            cam.updateMatrixWorld(true);
            tmp.a.set(star.x - ox, -(star.R + 150), -(star.y - oy)).applyMatrix4(cam.matrixWorldInverse);
            shared.lightPos.value.copy(tmp.a);
            evalClock += dt;
            if (!nearIds || evalClock >= 2) { evalClock = 0; pickShells(); }
            const fov = (cam.fov || 55) * Math.PI / 180;
            const pxPer = Math.max(1, K.size.h) / (2 * Math.tan(fov / 2));
            if (sim && sim.bodies) {
                for (let i = 0; i < sim.bodies.length; i++) {
                    const sb = sim.bodies[i];
                    const e = entries.get(sb.id);
                    if (!e) continue;
                    e.sb = sb;
                    if (e.type === 'prop') { placeProp(e, ox, oy, dt); continue; }
                    const r = sb.r;
                    e.grp.position.set(sb.x - ox, -(r + 60), -(sb.y - oy));
                    e.mesh.scale.setScalar(r);
                    e.spin += dt * SPIN;
                    e.mesh.rotation.y = e.spin;
                    const dist = Math.max(1, e.grp.position.distanceTo(cam.position));
                    e.px = r * pxPer / dist;
                    const big = e.px >= 2;
                    /* the tier table says which shells every planet gets ('all') and which only the nearest two ('nearest') */
                    const isNear = !!(nearIds && nearIds.has(e.id));
                    const allowAtmo = big && (q.atmosphere === 'all' || isNear);
                    const allowCloud = big && (q.clouds === 'all' || isNear);
                    if (e.atmo) { e.atmo.visible = allowAtmo; e.atmo.scale.setScalar(1.07 * r); }
                    if (e.cloud) { e.cloud.visible = allowCloud; e.cloud.scale.setScalar(1.025 * r); e.cloud.rotation.y = e.spin * 1.15; }
                    if (e.ringPivot) { e.ringPivot.visible = big; e.ring.scale.setScalar(r * e.ringInner); }
                }
            }
            generateOne();
            updateBuoys(ox, oy, dt);
            if (belt.group) {
                const gx = Math.hypot(ox - belt.px, oy - belt.py);
                if (!belt.filled || gx > REFILL) { fillBelt(ox, oy); belt.filled = true; } else if (q.rockSpin || belt.clock !== 0) writeBelt();
                belt.group.position.set(-ox, 0, oy);
            }
        }

        function setTier(nq) {
            q = nq || q;
            if (disposed || !T() || !spec) return;
            shared.srgb.value = srgbFlag();
            ensureSphere();
            nearIds = null;
            if (belt.group && (belt.cap !== beltCap())) { buildBelt(); belt.filled = false; }
        }

        function restore() {
            if (disposed) return;
            entries.forEach(function (e) {
                if (e.type === 'planet') {
                    e.tex.forEach(function (t) { t.needsUpdate = true; });
                    [e.mat, e.cloud && e.cloud.material, e.atmo && e.atmo.material, e.ring && e.ring.material].forEach(function (m) { if (m) m.needsUpdate = true; });
                }
            });
        }

        function dispose() {
            if (disposed) return;
            disposed = true;
            turnIds.forEach(function (id) { root.clearTimeout(id); });
            turnIds.clear();
            if (unsub) { try { unsub(); } catch (e) { /* ignore */ } unsub = null; }
            clearEntries();
            if (texAbort) { try { texAbort.abort(); } catch (err) { /* already aborted */ } texAbort = null; }
            freeBelt();
            freeBuoys();
            mine.forEach(function (o) { if (o && typeof o.dispose === 'function') o.dispose(); });
            mine.clear();
            sphere = null;
        }

        if (ST.models && typeof ST.models.onChange === 'function') {
            try {
                unsub = ST.models.onChange(function (name) {
                    if (disposed) return;
                    if (name === '*manifest') {
                        /* the station rule reads manifest.stations: choose again once it is known */
                        entries.forEach(function (e) {
                            if (e.type !== 'prop') return;
                            const id = propIdFor(e.sb, e.body);
                            if (id !== e.propId) { e.propId = id; buildProp(e); }
                        });
                        return;
                    }
                    entries.forEach(function (e) { if (e.type === 'prop' && (e.propId === name || name === 'asteroids')) buildProp(e); });
                    if (name === 'buoy') buildBuoys();
                    if (name === 'asteroids' && belt.group) { buildBelt(); belt.filled = false; }
                });
            } catch (e) { unsub = null; }
        }

        return {
            setSystem: setSystem, update: update, setTier: setTier, restore: restore, dispose: dispose,
            busy: textureBusy,
            stats: function () {
                let rocks = 0, props = 0, standIns = 0;
                belt.meshes.forEach(function (m) { if (m) rocks += m.count; });
                entries.forEach(function (e) {
                    if (e.type !== 'prop') return;
                    props++;
                    if (!e.inst || !e.inst.real) standIns++;
                });
                return { bodies: entries.size, textured: texturedCount, rocks: rocks, props: props, standIns: standIns };
            },
            bodies: function () {
                const out = [];
                if (!sim || !sim.bodies) return out;
                for (let i = 0; i < sim.bodies.length; i++) {
                    const b = sim.bodies[i];
                    if (b.kind !== 'star') out.push({ id: b.id, x: b.x, y: b.y, r: b.r, kind: b.kind });
                }
                return out;
            }
        };
    }

    parts.planets = { create: create };
})(typeof window !== 'undefined' ? window : globalThis);
