/* Aura Drift - 3D environmental spectacle, optical highlights and instanced ground contact shadows.
 *
 * AD.createEnvFx(T, scene, track, look, q, placements) -> {
 *   update(dt, pose, race, wetness), rebuild(placements), setQuality(q), setReduced(on), stats(), dispose()
 * }.
 * Purely visual; zero external assets, zero ad-filter words, zero GLSL hash noise.
 * Every mesh sets transparent:true, depthWrite:false so GTAO normal pass ignores it automatically. */
(function () {
    'use strict';
    const AD = window.AuraDriftCore;
    const clamp = AD.clamp;
    const WATER_Y = typeof AD.HARBOUR_WATER_Y === 'number' ? AD.HARBOUR_WATER_Y : -2.2;
    const SHADOW_CAPS = { low: 140, medium: 300, high: 560, ultra: 720 };
    const NO_SHADOW = new Set(['gantry', 'inflatable_arch', 'road_sign', 'windsock', 'tugboat', 'fishing_boat', 'buoy_cluster', 'harbour_cargo_ship', 'flower_meadow', 'fern_glade', 'geyser_pool']);
    const BEAM_VERT = [
        'varying vec2 vUv; varying vec3 vNrm; varying vec3 vView;',
        'void main() {',
        '  vUv = uv;',
        '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
        '  vNrm = normalize(normalMatrix * normal);',
        '  vView = normalize(-mv.xyz);',
        '  gl_Position = projectionMatrix * mv;',
        '}'
    ].join('\n');
    const BEAM_FRAG = [
        'uniform vec3 uColor; uniform float uAlpha, uEdgePow;',
        'varying vec2 vUv; varying vec3 vNrm; varying vec3 vView;',
        'void main() {',
        '  float edge = pow(abs(dot(normalize(vNrm), normalize(vView))), uEdgePow);',
        '  float endFade = smoothstep(0.0, 0.24, vUv.y) * smoothstep(1.0, 0.14, vUv.y);',
        '  gl_FragColor = vec4(uColor, edge * endFade * uAlpha);',
        '}'
    ].join('\n');

    function tierOf(q) {
        for (const k in AD.QUALITY) if (AD.QUALITY[k] && AD.QUALITY[k].gl === q) return k;
        return 'high';
    }
    function seeded(seed) {
        let s = (seed >>> 0) || 1;
        return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
    }

    function radialTex(T, size, stops) {
        const c = document.createElement('canvas'); c.width = c.height = size;
        const g = c.getContext('2d'), h = size / 2;
        const gr = g.createRadialGradient(h, h, 0, h, h, h);
        for (const [stop, col] of stops) gr.addColorStop(stop, col);
        g.fillStyle = gr; g.fillRect(0, 0, size, size);
        const t = new T.CanvasTexture(c);
        t.colorSpace = T.SRGBColorSpace;
        return t;
    }

    function wakeTex(T) {
        const size = 96, c = document.createElement('canvas'); c.width = c.height = size;
        const g = c.getContext('2d'), h = size / 2;
        for (const [r, w, a] of [[h * 0.82, 3.2, 0.55], [h * 0.54, 2.2, 0.36]]) {
            g.strokeStyle = 'rgba(205,244,255,' + a + ')';
            g.lineWidth = w;
            g.beginPath(); g.arc(h, h, r, 0, Math.PI * 2); g.stroke();
        }
        const t = new T.CanvasTexture(c);
        t.colorSpace = T.SRGBColorSpace;
        return t;
    }

    function smokeTex(T) {
        /* Noise-eroded billow: a soft disc broken up by four octaves of value noise, shaded from its own height. */
        const size = 128, c = document.createElement('canvas'); c.width = c.height = size;
        const g = c.getContext('2d'), rnd = seeded(7711), img = g.createImageData(size, size), d = img.data;
        const L = 32, lat = new Float32Array(L * L);
        for (let i = 0; i < lat.length; i++) lat[i] = rnd();
        const vn = (x, y, f) => {
            const u = x * f, v = y * f, xi = Math.floor(u), yi = Math.floor(v), fx = u - xi, fy = v - yi;
            const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
            const a = lat[(yi % L) * L + (xi % L)], b = lat[(yi % L) * L + ((xi + 1) % L)], c2 = lat[((yi + 1) % L) * L + (xi % L)], e = lat[((yi + 1) % L) * L + ((xi + 1) % L)];
            return a + (b - a) * sx + (c2 - a) * sy + (a - b - c2 + e) * sx * sy;
        };
        for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
            const x = i / size, y = j / size, r = Math.hypot(x - 0.5, y - 0.5) * 2;
            const n = vn(x, y, 4) * 0.5 + vn(x, y, 8) * 0.28 + vn(x, y, 16) * 0.14 + vn(x, y, 30) * 0.08;
            const m = Math.max(0, 1 - r), a = Math.min(1, Math.max(0, m * 1.35 * (0.3 + n * 1.25) - 0.06 + (n - 0.5) * 0.25 * m));
            const o = (j * size + i) * 4, lum = 205 + 50 * n;
            d[o] = lum; d[o + 1] = lum; d[o + 2] = Math.min(255, lum + 8); d[o + 3] = Math.round(a * a * 0.9 * 255 + a * 0.2 * 255);
        }
        g.putImageData(img, 0, 0);
        const t = new T.CanvasTexture(c);
        t.colorSpace = T.SRGBColorSpace;
        return t;
    }

    function catenaryPoints(T, a, b, sag, steps) {
        const pts = [];
        for (let i = 0; i <= steps; i++) {
            const u = i / steps, p = new T.Vector3().lerpVectors(a, b, u);
            p.y -= sag * 4 * u * (1 - u);
            pts.push(p);
        }
        return pts;
    }

    AD.createEnvFx = function (T, scene, track, look, q, initialPlacements) {
        const biomeId = (track && track.biomeId) || 'alpine';
        const night = !!(look && look.night);
        let glq = q || (AD.QUALITY && AD.QUALITY.high.gl);
        let tier = tierOf(glq);
        let reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
        let placements = initialPlacements || [];
        const root = new T.Group();
        root.name = 'env-fx';
        scene.add(root);

        const own = [], mats = [], geos = [];
        const ownTex = t => { own.push(t); return t; };
        const ownMat = m => { mats.push(m); return m; };
        const ownGeo = g => { geos.push(g); return g; };

        const shadowMap = ownTex(radialTex(T, 64, [[0, 'rgba(6,8,14,0.75)'], [0.45, 'rgba(8,10,16,0.42)'], [1, 'rgba(8,10,16,0)']]));
        const glowMap = ownTex(radialTex(T, 64, [[0, 'rgba(255,255,255,1)'], [0.28, 'rgba(255,255,255,0.55)'], [0.65, 'rgba(255,255,255,0.14)'], [1, 'rgba(255,255,255,0)']]));
        const smokeMap = ownTex(smokeTex(T));
        const wakeMap = ownTex(wakeTex(T));

        function mkBeamMat(color, alpha, edgePow) {
            return ownMat(new T.ShaderMaterial({
                uniforms: { uColor: { value: new T.Color(color) }, uAlpha: { value: alpha }, uEdgePow: { value: edgePow || 1.6 } },
                vertexShader: BEAM_VERT, fragmentShader: BEAM_FRAG,
                transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide
            }));
        }

        const UP = new T.Vector3(0, 1, 0), tmpV = new T.Vector3(), tmpQ = new T.Quaternion(), tmpS = new T.Vector3(), tmpM = new T.Matrix4(), tmpC = new T.Color();
        const camQ = new T.Quaternion(), eyeV = new T.Vector3(), tgV = new T.Vector3(), tmpE = new T.Euler(0, 0, 0, 'YXZ');
        let shadowMesh = null, shadowList = [], lastShadowView = null;
        let beacons = null, plumes = [], wakes = null, sparks = null, lampPools = null, lampCones = null, birds = null, mists = null, hovers = null;
        const rotators = [], gondolas = [], skyBeams = [], ringWaves = [];
        let fxCount = 0;

        function clearFx() {
            for (const c of root.children.slice()) root.remove(c);
            for (const m of mats) m.dispose();
            for (const g of geos) g.dispose();
            mats.length = 0; geos.length = 0;
            shadowMesh = null; shadowList = []; lastShadowView = null;
            beacons = wakes = sparks = lampPools = lampCones = birds = mists = hovers = null; plumes = [];
            rotators.length = 0; gondolas.length = 0; skyBeams.length = 0; ringWaves.length = 0;
            fxCount = 0;
        }

        function propY(p) { return (p.gy || 0) + (p.footSink || 0); }

        /* A point given in the model's own frame (front +X, up +Y, metres) in world space. */
        function local(p, lx, ly, lz) {
            const c = Math.cos(p.yaw || 0), s = Math.sin(p.yaw || 0), k = p.sy || 1;
            return { x: p.x + (lx * c + lz * s) * k, y: (p.gy || 0) + (p.groundOffset || 0) + ly * k, z: p.y + (-lx * s + lz * c) * k };
        }

        function buildShadows() {
            const cap = SHADOW_CAPS[tier] || 480;
            shadowList = placements.filter(p => !NO_SHADOW.has(p.name) && !(p.back && p.dist > 340) && (p.r || 0) >= 0.9);
            if (!shadowList.length) return;
            const geo = ownGeo(new T.PlaneGeometry(2, 2).rotateX(-Math.PI / 2));
            const mat = ownMat(new T.MeshBasicMaterial({
                map: shadowMap, transparent: true, opacity: night ? 0.34 : 0.46,
                depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1
            }));
            shadowMesh = new T.InstancedMesh(geo, mat, Math.min(cap, shadowList.length));
            shadowMesh.count = 0; shadowMesh.frustumCulled = false; shadowMesh.renderOrder = -1;
            shadowMesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
            root.add(shadowMesh);
        }

        function updateShadows(eye, dir) {
            if (!shadowMesh || !shadowList.length) return;
            if (lastShadowView && Math.hypot(eye[0] - lastShadowView.x, eye[2] - lastShadowView.y) < 12) return;
            lastShadowView = { x: eye[0], y: eye[2] };
            const cap = shadowMesh.instanceMatrix.count, hits = [];
            for (let i = 0; i < shadowList.length; i++) {
                const p = shadowList[i], dx = p.x - eye[0], dz = p.y - eye[2], d = Math.hypot(dx, dz);
                if (d > 260) continue;
                if (d > 55 && (dx * dir[0] + dz * dir[1]) / d < 0.2) continue;
                hits.push([d, p]);
            }
            hits.sort((a, b) => a[0] - b[0]);
            const n = Math.min(cap, hits.length);
            for (let i = 0; i < n; i++) {
                const p = hits[i][1], r = clamp((p.r || 2.2) * 1.15, 1.3, 15.5);
                tmpV.set(p.x, propY(p) + 0.05, p.y);
                tmpQ.setFromAxisAngle(UP, p.yaw || 0);
                tmpS.set(r, 1, r * (p.name === 'camper_van' || p.name === 'container_stack' ? 1.3 : 1));
                tmpM.compose(tmpV, tmpQ, tmpS);
                shadowMesh.setMatrixAt(i, tmpM);
            }
            shadowMesh.count = n;
            shadowMesh.instanceMatrix.needsUpdate = true;
            shadowMesh.visible = n > 0;
        }

        function addSunShafts(color, count, alpha) {
            if (tier === 'low' || !track || !track.length) return;
            const sd = AD.sunDirection(look, AD.SUN_MIN_EL);
            const sunV = new T.Vector3(sd[0], sd[1], sd[2]).normalize();
            const n = tier === 'medium' ? Math.max(3, count >> 1) : count;
            const shaftGeo = ownGeo(new T.CylinderGeometry(14, 42, 150, 14, 1, true));
            const mat = mkBeamMat(color, alpha * 0.58, 2.1);
            const qAlign = new T.Quaternion().setFromUnitVectors(UP, sunV);
            for (let i = 0; i < n; i++) {
                const s = track.length * ((i + 0.35) / n), p = AD.pointAt(track, s);
                const side = i % 2 ? 1 : -1, lat = side * (p.halfWidth + 32 + (i % 3) * 20);
                const x = p.x + p.nx * lat, z = p.y + p.ny * lat;
                const y0 = AD.groundHeight ? AD.groundHeight(track, biomeId, x, z) : 0;
                const m = new T.Mesh(shaftGeo, mat);
                m.position.set(x, y0 + 18, z).addScaledVector(sunV, 26);
                m.quaternion.copy(qAlign);
                m.renderOrder = 14; m.frustumCulled = false;
                root.add(m); fxCount++;
            }
        }

        function mkBeaconPool(list) {
            if (!list.length) return;
            const geo = ownGeo(new T.PlaneGeometry(1, 1));
            const mat = ownMat(new T.MeshBasicMaterial({ map: glowMap, color: 0xffffff, transparent: true, depthWrite: false, blending: T.AdditiveBlending }));
            const im = new T.InstancedMesh(geo, mat, list.length);
            im.frustumCulled = false; im.renderOrder = 18;
            im.instanceMatrix.setUsage(T.DynamicDrawUsage);
            root.add(im);
            beacons = { mesh: im, list: list };
            fxCount += list.length;
        }

        function mkPlumePool(emitters, perEmit, opts) {
            if (!emitters.length || tier === 'low') return;
            const nEach = tier === 'medium' ? Math.max(3, perEmit >> 1) : perEmit;
            const items = [];
            const rnd = seeded(AD.hashString('plume/' + biomeId));
            for (const e of emitters) for (let i = 0; i < nEach; i++) items.push({ x: e.x, y: e.y, z: e.z, ph: (i / nEach + rnd() * 0.15) % 1, drift: (rnd() - 0.5) * 2.5, r0: e.r0 || opts.r0 });
            const geo = ownGeo(new T.PlaneGeometry(1, 1));
            const mat = ownMat(new T.MeshBasicMaterial({ map: smokeMap, color: opts.color, transparent: true, opacity: opts.opacity, depthWrite: false, blending: opts.add ? T.AdditiveBlending : T.NormalBlending }));
            const im = new T.InstancedMesh(geo, mat, items.length);
            im.frustumCulled = false; im.renderOrder = 15;
            im.instanceMatrix.setUsage(T.DynamicDrawUsage);
            root.add(im);
            plumes.push({ mesh: im, items: items, opts: opts });
            fxCount += items.length;
        }

        function mkSparkPool(points, color, count, radius, speed) {
            if (!points.length || tier === 'low') return;
            const n = tier === 'medium' ? Math.max(12, count >> 1) : count;
            const rnd = seeded(AD.hashString('spark/' + biomeId)), items = [];
            for (let i = 0; i < n; i++) {
                const src = points[i % points.length];
                items.push({ x: src.x + (rnd() - 0.5) * radius, y: src.y + 0.8 + rnd() * 5.2, z: src.z + (rnd() - 0.5) * radius, ph: rnd() * 6.28, sp: speed * (0.7 + rnd() * 0.6), sz: 0.45 + rnd() * 0.55 });
            }
            const geo = ownGeo(new T.PlaneGeometry(1, 1));
            const mat = ownMat(new T.MeshBasicMaterial({ map: glowMap, color: color, transparent: true, opacity: 0.9, depthWrite: false, blending: T.AdditiveBlending }));
            const im = new T.InstancedMesh(geo, mat, items.length);
            im.frustumCulled = false; im.renderOrder = 17;
            im.instanceMatrix.setUsage(T.DynamicDrawUsage);
            root.add(im);
            sparks = { mesh: im, items: items };
            fxCount += items.length;
        }

        function buildChains(pName, hOff, sag, cableColor, withGondolas) {
            const chains = new Map();
            for (const p of placements) {
                if (p.name !== pName || p.chain === undefined) continue;
                (chains.get(p.chain) || chains.set(p.chain, []).get(p.chain)).push(p);
            }
            const cableMat = ownMat(new T.LineBasicMaterial({ color: cableColor, transparent: true, opacity: 0.72, depthWrite: false }));
            const bodyGeo = withGondolas ? ownGeo(new T.BoxGeometry(2.3, 2.1, 3.2)) : null;
            const glassGeo = withGondolas ? ownGeo(new T.BoxGeometry(2.45, 0.85, 2.6)) : null;
            const hangerGeo = withGondolas ? ownGeo(new T.CylinderGeometry(0.08, 0.08, 2.2, 6)) : null;
            const bodyMat = withGondolas ? ownMat(new T.MeshStandardMaterial({ color: 0xd9362b, roughness: 0.4, metalness: 0.2 })) : null;
            const glassMat = withGondolas ? ownMat(new T.MeshStandardMaterial({ color: 0xffe49e, emissive: 0xffb84a, emissiveIntensity: 0.6, roughness: 0.2 })) : null;
            const steelMat = withGondolas ? ownMat(new T.MeshStandardMaterial({ color: 0x454d58, metalness: 0.8, roughness: 0.35 })) : null;

            for (const list of chains.values()) {
                list.sort((a, b) => a.chainIdx - b.chainIdx);
                if (list.length < 2) continue;
                for (const offset of (withGondolas ? [-1.6, 1.6] : [-2.8, 0, 2.8])) {
                    const linePts = [];
                    for (let i = 0; i < list.length - 1; i++) {
                        const a = list[i], b = list[i + 1];
                        const dx = b.x - a.x, dz = b.y - a.y, l = Math.hypot(dx, dz) || 1, nx = -dz / l * offset, nz = dx / l * offset;
                        const pa = new T.Vector3(a.x + nx, propY(a) + hOff, a.y + nz), pb = new T.Vector3(b.x + nx, propY(b) + hOff, b.y + nz);
                        const segs = catenaryPoints(T, pa, pb, sag, 14);
                        for (let j = 0; j < segs.length - 1; j++) linePts.push(segs[j], segs[j + 1]);
                    }
                    const lgeo = ownGeo(new T.BufferGeometry().setFromPoints(linePts));
                    const line = new T.LineSegments(lgeo, cableMat);
                    line.frustumCulled = false; root.add(line); fxCount++;
                }
                if (withGondolas && list.length >= 2) {
                    const a = list[0], b = list[list.length - 1];
                    const dx = b.x - a.x, dz = b.y - a.y, l = Math.hypot(dx, dz) || 1, yaw = Math.atan2(dx, dz);
                    for (let g = 0; g < 2; g++) {
                        const grp = new T.Group();
                        const cab = new T.Mesh(bodyGeo, bodyMat), win = new T.Mesh(glassGeo, glassMat), bar = new T.Mesh(hangerGeo, steelMat);
                        win.position.y = 0.25; bar.position.y = 1.9; grp.add(cab, win, bar); grp.rotation.y = yaw;
                        root.add(grp);
                        gondolas.push({ grp, ax: a.x, ay: propY(a) + hOff - 3.0, az: a.y, bx: b.x, by: propY(b) + hOff - 3.0, bz: b.y, nx: -dz / l * (g === 0 ? -1.6 : 1.6), nz: dx / l * (g === 0 ? -1.6 : 1.6), phase: g * 0.5, sag: sag });
                        fxCount++;
                    }
                }
            }
        }

        function mkBirdPool() {
            if (tier === 'low' || !track || !track.length) return;
            const n = tier === 'medium' ? 8 : 14, rnd = seeded(AD.hashString('birds/' + biomeId)), items = [];
            const geo = ownGeo(new T.BufferGeometry());
            geo.setAttribute('position', new T.BufferAttribute(new Float32Array([0, 0, -0.5, -1.35, 0.32, 0.25, 0, -0.05, 0.2, 0, 0, -0.5, 0, -0.05, 0.2, 1.35, 0.32, 0.25]), 3));
            const col = new T.Color(look.fog || '#2b3440').lerp(new T.Color(0x161a24), 0.55);
            const mat = ownMat(new T.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.72, depthWrite: false, side: T.DoubleSide }));
            const im = new T.InstancedMesh(geo, mat, n);
            im.frustumCulled = false; im.renderOrder = 16; im.instanceMatrix.setUsage(T.DynamicDrawUsage);
            for (let i = 0; i < n; i++) {
                const p = AD.pointAt(track, track.length * ((i + 0.5) / n)), lat = (i % 2 ? 1 : -1) * (p.halfWidth + 24 + rnd() * 55);
                items.push({ cx: p.x + p.nx * lat, cy: (p.z || 0) + 34 + rnd() * 28, cz: p.y + p.ny * lat, r: 16 + rnd() * 26, sp: (0.28 + rnd() * 0.22) * (i % 2 ? 1 : -1), ph: rnd() * 6.28, sc: 0.75 + rnd() * 0.55 });
            }
            root.add(im); birds = { mesh: im, items: items }; fxCount += n;
        }

        function mkMistPool(color, opacity) {
            if (tier === 'low' || !track || !track.length) return;
            const n = tier === 'medium' ? 14 : 26, rnd = seeded(AD.hashString('mist/' + biomeId)), items = [];
            const geo = ownGeo(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2));
            const mat = ownMat(new T.MeshBasicMaterial({ map: smokeMap, color: color, transparent: true, opacity: opacity, depthWrite: false, side: T.DoubleSide }));
            const im = new T.InstancedMesh(geo, mat, n);
            im.frustumCulled = false; im.renderOrder = 11; im.instanceMatrix.setUsage(T.DynamicDrawUsage);
            for (let i = 0; i < n; i++) {
                const p = AD.pointAt(track, track.length * ((i + rnd() * 0.6) / n)), side = i % 2 ? 1 : -1;
                const x = p.x + p.nx * side * (p.halfWidth + 22 + rnd() * 44), z = p.y + p.ny * side * (p.halfWidth + 22 + rnd() * 44);
                const y0 = AD.groundHeight ? AD.groundHeight(track, biomeId, x, z) : 0;
                items.push({ x: x, y: y0 + 2.2 + rnd() * 3.0, z: z, ph: rnd() * 6.28, sx: 28 + rnd() * 26, sz: 18 + rnd() * 18, baseY: y0, yaw: rnd() * Math.PI });
            }
            root.add(im); mists = { mesh: im, items: items, baseOpacity: opacity }; fxCount += n;
        }

        function mkHoverTraffic() {
            /* Big city: light streaks of hover craft cruising above the avenue in both directions. */
            if (tier === 'low' || !track || !track.length) return;
            const n = tier === 'medium' ? 8 : 16, rnd = seeded(AD.hashString('hover/' + biomeId)), items = [];
            const geo = ownGeo(new T.BoxGeometry(1, 1, 1));
            const mat = ownMat(new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false, blending: T.AdditiveBlending }));
            const im = new T.InstancedMesh(geo, mat, n);
            im.frustumCulled = false; im.renderOrder = 16; im.instanceMatrix.setUsage(T.DynamicDrawUsage);
            for (let i = 0; i < n; i++) {
                /* Two lanes above the roadway; each craft keeps to the right of its own direction. */
                items.push({ s: track.length * rnd(), dir: i % 2 ? -1 : 1, lane: 2.5 + rnd() * 5, up: 13 + rnd() * 22, sp: 24 + rnd() * 22, ph: rnd() * 6.28, sc: 1.8 + rnd() * 1.6 });
                im.setColorAt(i, tmpC.set(i % 3 === 0 ? '#ff7ad0' : (i % 3 === 1 ? '#7cf4ff' : '#fff2c0')));
            }
            root.add(im); hovers = { mesh: im, items: items }; fxCount += n;
        }

        function buildBiomeFx() {
            const beaconList = [], sparkPts = [];
            mkBirdPool();
            if (biomeId === 'alpine') {
                addSunShafts('#ffd594', 7, 0.085);
                buildChains('cablecar_pylon', 19.5, 4.2, '#4a525e', true);
                mkMistPool('#fff3df', 0.14);
                /* Campfires: a thin smoke column, embers and a flickering glow on the stones. */
                const fires = placements.filter(p => p.name === 'alpine_campfire').map(p => local(p, 1.8, 1.1, 0.0));
                mkPlumePool(fires, 5, { color: '#d9d4cc', opacity: 0.3, r0: 0.8, rise: 9, spread: 2.0, add: false, speed: 0.3 });
                mkSparkPool(fires, '#ff8a2a', 42, 1.4, 3.4);
                fires.forEach((f, i) => beaconList.push({ x: f.x, y: f.y + 0.2, z: f.z, col: '#ff9a3c', sz: 5.5, speed: 7.5, ph: i * 2.1 }));
            } else if (biomeId === 'desert') {
                addSunShafts('#ffb970', 7, 0.09);
                const dustPts = placements.filter(p => p.name === 'mesa_rock' || p.name === 'palm_oasis' || p.name === 'sunshade').slice(0, 10).map(p => ({ x: p.x, y: propY(p) + 0.5, z: p.y, r0: 4.5 }));
                mkPlumePool(dustPts, 5, { color: '#dfb27a', opacity: 0.22, r0: 4.5, rise: 24, spread: 11, add: false, speed: 0.14 });
                /* Noria: spray where the stream falls into the stone basin. */
                const basins = placements.filter(p => p.name === 'desert_noria').map(p => local(p, 0.95, 0.75, -0.2));
                mkPlumePool(basins, 4, { color: '#e4f6ff', opacity: 0.34, r0: 0.6, rise: 2.4, spread: 1.1, add: false, speed: 0.6 });
            } else if (biomeId === 'harbour') {
                mkMistPool('#8ca8d4', 0.15);
                const lanterns = placements.filter(p => p.name === 'storm_lantern'), funnels = [];
                if (lanterns.length) {
                    const cGeo = ownGeo(new T.CylinderGeometry(0.24, 3.8, 6.2, 10, 1, true));
                    const cMat = mkBeamMat('#ffb85c', 0.12, 1.5);
                    lampCones = { mesh: new T.InstancedMesh(cGeo, cMat, lanterns.length), list: lanterns };
                    lampCones.mesh.frustumCulled = false; lampCones.mesh.renderOrder = 14;
                    const pGeo = ownGeo(new T.PlaneGeometry(10, 10).rotateX(-Math.PI / 2));
                    const pMat = ownMat(new T.MeshBasicMaterial({ map: glowMap, color: 0xffb458, transparent: true, opacity: 0.22, depthWrite: false, blending: T.AdditiveBlending }));
                    lampPools = { mesh: new T.InstancedMesh(pGeo, pMat, lanterns.length), list: lanterns, baseOp: 0.22 };
                    lampPools.mesh.frustumCulled = false; lampPools.mesh.renderOrder = 2;
                    lanterns.forEach((p, i) => {
                        const y0 = propY(p);
                        tmpV.set(p.x, y0 + 3.1, p.y); tmpQ.identity(); tmpS.set(1, 1, 1);
                        tmpM.compose(tmpV, tmpQ, tmpS); lampCones.mesh.setMatrixAt(i, tmpM);
                        tmpV.set(p.x, y0 + 0.06, p.y);
                        tmpM.compose(tmpV, tmpQ, tmpS); lampPools.mesh.setMatrixAt(i, tmpM);
                    });
                    lampCones.mesh.instanceMatrix.needsUpdate = true; lampPools.mesh.instanceMatrix.needsUpdate = true;
                    root.add(lampCones.mesh, lampPools.mesh); fxCount += lanterns.length * 2;
                }
                const beamGeo = ownGeo(new T.CylinderGeometry(1.0, 22, 320, 14, 1, true).translate(0, -160, 0).rotateX(Math.PI / 2));
                const beamMat = mkBeamMat('#ffe4a8', 0.20, 1.7);
                for (const p of placements) {
                    const yBase = (p.gy || 0) + (p.groundOffset || 0);
                    if (p.name === 'lighthouse') {
                        const rig = new T.Group(), ly = (p.gy || 0) + 21.5 * p.sy;
                        rig.position.set(p.x, ly, p.y);
                        const b1 = new T.Mesh(beamGeo, beamMat), b2 = new T.Mesh(beamGeo, beamMat);
                        b1.rotation.x = 0.09; b2.rotation.y = Math.PI; b2.rotation.x = -0.09;
                        rig.add(b1, b2); rig.rotation.y = 0.6;
                        root.add(rig); rotators.push(rig);
                        beaconList.push({ x: p.x, y: ly, z: p.y, col: '#ffdf8e', sz: 12, speed: 1.8, ph: p.x * 0.1 });
                    } else if (p.name === 'crane') beaconList.push({ x: p.x, y: yBase + 22 * p.sy, z: p.y, col: '#ff5278', sz: 4.5, speed: 2.6, ph: p.x });
                    else if (p.name === 'signal_mast') beaconList.push({ x: p.x, y: yBase + 9.5 * p.sy, z: p.y, col: '#48f2ff', sz: 3.4, speed: 3.2, ph: p.y });
                    else if (p.name === 'storm_lantern') beaconList.push({ x: p.x, y: yBase + 5.2 * p.sy, z: p.y, col: '#ffcf7a', sz: 3.8, speed: 0.8, ph: p.x });
                    else if (p.name === 'harbour_cargo_ship') {
                        /* Funnel smoke, the pink masthead light and the green foremast light. */
                        const funnel = local(p, 0.0, 11.9, -15.3), mast = local(p, 0.0, 13.2, -12.2), fore = local(p, 0.0, 10.4, 13.2);
                        funnels.push({ x: funnel.x, y: funnel.y, z: funnel.z, r0: 1.5 * p.sy });
                        beaconList.push({ x: mast.x, y: mast.y, z: mast.z, col: '#ff6fd0', sz: 4.2, speed: 2.2, ph: p.x });
                        beaconList.push({ x: fore.x, y: fore.y, z: fore.z, col: '#5dff9a', sz: 3.2, speed: 1.4, ph: p.y });
                    }
                }
                mkPlumePool(funnels.slice(0, 16), 5, { color: '#c9ced8', opacity: 0.3, r0: 1.5, rise: 16, spread: 4.5, add: false, speed: 0.22 });
                const boatList = placements.filter(p => p.name === 'tugboat' || p.name === 'fishing_boat' || p.name === 'buoy_cluster' || p.name === 'harbour_cargo_ship').slice(0, 64);
                if (boatList.length) {
                    const wgeo = ownGeo(new T.PlaneGeometry(2, 2).rotateX(-Math.PI / 2));
                    const wmat = ownMat(new T.MeshBasicMaterial({ map: wakeMap, transparent: true, opacity: 0.42, depthWrite: false }));
                    wakes = { mesh: new T.InstancedMesh(wgeo, wmat, boatList.length), list: boatList };
                    wakes.mesh.frustumCulled = false; wakes.mesh.renderOrder = -2; root.add(wakes.mesh);
                    fxCount += boatList.length;
                }
            } else if (biomeId === 'salt') {
                let sp = null;
                try { if (typeof AD.createFeatures === 'function') sp = AD.createFeatures(track, track.seed, { crates: false }).setpieces?.[0]; } catch (_) { sp = null; }
                if (sp) {
                    const beam = new T.Mesh(ownGeo(new T.CylinderGeometry(4.5, 21, 56, 20, 1, true)), mkBeamMat('#5effb6', 0.17, 1.5));
                    beam.position.set(sp.x, 28, sp.y); beam.renderOrder = 16; beam.frustumCulled = false; root.add(beam); fxCount++;
                    const rGeo = ownGeo(new T.TorusGeometry(1, 0.08, 8, 32).rotateX(Math.PI / 2));
                    const rMat = ownMat(new T.MeshBasicMaterial({ color: 0x7effc8, transparent: true, opacity: 0.52, depthWrite: false, blending: T.AdditiveBlending }));
                    for (let i = 0; i < 3; i++) {
                        const rm = new T.Mesh(rGeo, rMat);
                        rm.position.set(sp.x, 6 + i * 16, sp.y); rm.frustumCulled = false; root.add(rm);
                        ringWaves.push({ mesh: rm, x: sp.x, z: sp.y, ph: i / 3 });
                    }
                }
                const geysers = placements.filter(p => p.name === 'geyser_pool').map(p => ({ x: p.x, y: propY(p) + 0.4, z: p.y, r0: 2.2 * p.sy }));
                mkPlumePool(geysers, 7, { color: '#f2fafc', opacity: 0.36, r0: 2.4, rise: 22, spread: 3.5, add: false, speed: 0.32 });
                for (const p of placements) if (p.name === 'salt_crystal' && sparkPts.length < 40) sparkPts.push({ x: p.x, y: propY(p) + 1.4, z: p.y });
                mkSparkPool(sparkPts, '#ffffff', 42, 4, 2.2);
            } else if (biomeId === 'forest') {
                addSunShafts('#e8ffad', 9, 0.095);
                mkMistPool('#e2f0cf', 0.17);
                for (const p of placements) if ((p.name === 'fern_glade' || p.name === 'mushroom_cluster' || p.name === 'watermill') && sparkPts.length < 60) sparkPts.push({ x: p.x, y: propY(p) + 0.6, z: p.y });
                mkSparkPool(sparkPts, '#d8ff66', 72, 5.5, 1.5);
                /* Sawmills: sawdust hanging over the blade. */
                const blades = placements.filter(p => p.name === 'forest_sawmill').map(p => local(p, 0.7, 2.3, 0.5));
                mkPlumePool(blades, 4, { color: '#ead9b8', opacity: 0.3, r0: 0.7, rise: 6, spread: 2.2, add: false, speed: 0.32 });
            } else if (biomeId === 'industry') {
                buildChains('pylon', 24.5, 3.8, '#8a95a5', false);
                const steam = [];
                for (const p of placements) {
                    const y0 = (p.gy || 0) + (p.groundOffset || 0);
                    if (p.name === 'cooling_tower') {
                        steam.push({ x: p.x, y: y0 + 21 * p.sy, z: p.y, r0: 5.5 * p.sy });
                        beaconList.push({ x: p.x, y: y0 + 20 * p.sy, z: p.y, col: '#ff4228', sz: 4.5, speed: 2.8, ph: p.x });
                    } else if (p.name === 'smokestack') {
                        steam.push({ x: p.x, y: y0 + 24 * p.sy, z: p.y, r0: 2.8 * p.sy });
                        beaconList.push({ x: p.x, y: y0 + 25 * p.sy, z: p.y, col: '#ff5228', sz: 4.2, speed: 2.4, ph: p.y });
                    } else if (p.name === 'silo' && sparkPts.length < 24) {
                        sparkPts.push({ x: p.x, y: y0 + 1.5, z: p.y });
                    }
                }
                mkPlumePool(steam.slice(0, 22), 7, { color: '#ffd4b0', opacity: 0.28, r0: 4.5, rise: 38, spread: 8, add: false, speed: 0.2 });
                mkSparkPool(sparkPts, '#ff7d2a', 36, 7, 1.8);
                /* Mixers: cement dust drifting off the discharge chute. */
                const chutes = placements.filter(p => p.name === 'industry_mixer').map(p => local(p, 2.7, 1.9, 0.0));
                mkPlumePool(chutes, 4, { color: '#d8d2c6', opacity: 0.32, r0: 0.8, rise: 6, spread: 2.4, add: false, speed: 0.36 });
            } else if (biomeId === 'glacier') {
                mkMistPool('#c8e6ff', 0.16);
                const camps = placements.filter(p => p.name === 'research_station' || p.name === 'igloo' || p.name === 'snow_cat').slice(0, 14);
                if (camps.length) {
                    const coneGeo = ownGeo(new T.CylinderGeometry(0.8, 7.5, 10, 12, 1, true));
                    const coneMat = mkBeamMat('#ffcf84', 0.16, 1.5);
                    const poolGeo = ownGeo(new T.PlaneGeometry(16, 16).rotateX(-Math.PI / 2));
                    const poolMat = ownMat(new T.MeshBasicMaterial({ map: glowMap, color: 0xffc670, transparent: true, opacity: 0.28, depthWrite: false, blending: T.AdditiveBlending }));
                    for (const p of camps) {
                        const y0 = propY(p);
                        const cone = new T.Mesh(coneGeo, coneMat); cone.position.set(p.x, y0 + 5, p.y); cone.renderOrder = 15; root.add(cone);
                        const pool = new T.Mesh(poolGeo, poolMat); pool.position.set(p.x, y0 + 0.08, p.y); pool.renderOrder = 2; root.add(pool);
                        fxCount += 2;
                    }
                }
                const spinPts = placements.filter(p => p.name === 'ice_spire' || p.name === 'ice_arch').slice(0, 16).map(p => ({ x: p.x, y: propY(p) + 1.2, z: p.y, r0: 4.8 }));
                mkPlumePool(spinPts, 4, { color: '#b8e4ff', opacity: 0.24, r0: 4.8, rise: 10, spread: 14, add: true, speed: 0.18 });
                /* Hot springs: steam curling off the turquoise water. */
                const springs = placements.filter(p => p.name === 'glacier_hot_spring').map(p => local(p, 0.0, 0.4, 0.0));
                mkPlumePool(springs, 6, { color: '#ffffff', opacity: 0.34, r0: 2.0, rise: 7, spread: 3.0, add: false, speed: 0.26 });
                for (const p of placements) if (p.name === 'ice_spire' && sparkPts.length < 40) sparkPts.push({ x: p.x, y: propY(p) + 3.0, z: p.y });
                mkSparkPool(sparkPts, '#9ef4ff', 48, 5, 2.0);
            } else if (biomeId === 'metro') {
                const lamps = placements.filter(p => p.name === 'street_lamp');
                if (lamps.length) {
                    const cGeo = ownGeo(new T.CylinderGeometry(0.28, 4.4, 7.8, 10, 1, true));
                    const cMat = mkBeamMat('#7cf4ff', 0.13, 1.5);
                    lampCones = { mesh: new T.InstancedMesh(cGeo, cMat, lamps.length), list: lamps };
                    lampCones.mesh.frustumCulled = false; lampCones.mesh.renderOrder = 14;
                    const pGeo = ownGeo(new T.PlaneGeometry(11, 11).rotateX(-Math.PI / 2));
                    const pMat = ownMat(new T.MeshBasicMaterial({ map: glowMap, color: 0x5ae8ff, transparent: true, opacity: 0.24, depthWrite: false, blending: T.AdditiveBlending }));
                    lampPools = { mesh: new T.InstancedMesh(pGeo, pMat, lamps.length), list: lamps, baseOp: 0.24 };
                    lampPools.mesh.frustumCulled = false; lampPools.mesh.renderOrder = 2;
                    lamps.forEach((p, i) => {
                        const y0 = propY(p);
                        tmpV.set(p.x, y0 + 3.9, p.y); tmpQ.identity(); tmpS.set(1, 1, 1);
                        tmpM.compose(tmpV, tmpQ, tmpS); lampCones.mesh.setMatrixAt(i, tmpM);
                        tmpV.set(p.x, y0 + 0.06, p.y);
                        tmpM.compose(tmpV, tmpQ, tmpS); lampPools.mesh.setMatrixAt(i, tmpM);
                    });
                    lampCones.mesh.instanceMatrix.needsUpdate = true; lampPools.mesh.instanceMatrix.needsUpdate = true;
                    root.add(lampCones.mesh, lampPools.mesh); fxCount += lamps.length * 2;
                }
                const roofs = placements.filter(p => p.name === 'skyscraper_c').slice(0, 6);
                if (roofs.length) {
                    const sGeo = ownGeo(new T.CylinderGeometry(14, 1.4, 190, 12, 1, true).translate(0, 95, 0));
                    roofs.forEach((p, i) => {
                        const col = i % 2 ? '#ff3cc8' : '#3eeeff';
                        const m = new T.Mesh(sGeo, mkBeamMat(col, 0.14, 1.6));
                        m.position.set(p.x, propY(p) + (p.h || 42) * 0.92, p.y);
                        m.frustumCulled = false; m.renderOrder = 15; root.add(m);
                        skyBeams.push({ mesh: m, baseTilt: 0.28 + (i % 3) * 0.08, ph: i * 1.3 });
                        fxCount++;
                    });
                }
                for (const p of placements) {
                    if (p.name === 'metro_entrance' || p.name === 'arcade_kiosk' || p.name === 'holo_arrow') {
                        beaconList.push({ x: p.x, y: propY(p) + 4.4, z: p.y, col: p.name === 'metro_entrance' ? '#ff58c6' : '#44f2ff', sz: 6.2, speed: 1.9, ph: p.x });
                    } else if (p.name === 'metro_bus_stop') {
                        /* The amber route display of the stop sign. */
                        const d = local(p, 0.9, 2.45, 2.6);
                        beaconList.push({ x: d.x, y: d.y, z: d.z, col: '#ffb23c', sz: 3.4, speed: 1.2, ph: p.y });
                    }
                }
                /* Street steam: the striped stack and the low vent pipe of every steam vent. */
                const vents = [];
                for (const p of placements) if (p.name === 'metro_steam_vent') vents.push(local(p, 0.0, 3.3, 0.0), local(p, 1.25, 1.05, 0.55));
                mkPlumePool(vents, 6, { color: '#e6f0ff', opacity: 0.62, r0: 0.85, rise: 8, spread: 1.8, add: false, speed: 0.42 });
                mkHoverTraffic();
            }
            mkBeaconPool(beaconList);
        }

        function buildAll() {
            clearFx();
            buildShadows();
            buildBiomeFx();
        }

        let clock = 0;
        buildAll();

        const api = {
            rebuild(nextPlacements) {
                if (nextPlacements) placements = nextPlacements;
                buildAll();
            },
            setQuality(next) {
                if (!next) return;
                const nt = tierOf(next);
                glq = next;
                if (nt !== tier) { tier = nt; buildAll(); }
            },
            setReduced(on) { reduced = !!on; },
            stats() { return { fx: fxCount, shadows: shadowMesh ? shadowMesh.count : 0 }; },
            update(dt, pose, race, wetness) {
                if (!pose || !pose.eye) return;
                if (!reduced) clock += clamp(dt || 0, 0, 0.1);
                const eye = pose.eye, tg = pose.target || eye;
                const dx = tg[0] - eye[0], dz = tg[2] - eye[2], dl = Math.hypot(dx, dz) || 1;
                updateShadows(eye, [dx / dl, dz / dl]);

                const t = reduced ? 1.2 : clock;
                const gust = race && race.conditions && race.conditions.state ? race.conditions.state.gust : 0.35;
                const wet = clamp(wetness || 0, 0, 1);
                if (lampPools) lampPools.mesh.material.opacity = (lampPools.baseOp || 0.24) * (0.8 + 0.65 * wet);
                for (let i = 0; i < rotators.length; i++) rotators[i].rotation.y = 0.6 + t * 0.55 + i * 1.4;
                for (const g of gondolas) {
                    const u = 0.5 + 0.44 * Math.sin(t * 0.16 + g.phase * Math.PI * 2);
                    const ySag = g.sag * 4 * u * (1 - u);
                    g.grp.position.set(g.ax + (g.bx - g.ax) * u + g.nx, g.ay + (g.by - g.ay) * u - ySag, g.az + (g.bz - g.az) * u + g.nz);
                }
                for (const sb of skyBeams) sb.mesh.rotation.set(Math.cos(t * 0.45 + sb.ph) * sb.baseTilt, 0, Math.sin(t * 0.37 + sb.ph) * sb.baseTilt);
                for (const rw of ringWaves) {
                    const u = (t * 0.35 + rw.ph) % 1;
                    rw.mesh.position.set(rw.x, 6 + u * 46, rw.z);
                    const rad = 4.5 + u * 16; rw.mesh.scale.set(rad, 1, rad);
                }
                if (wakes) {
                    for (let i = 0; i < wakes.list.length; i++) {
                        const p = wakes.list[i], u = (t * 0.45 + i * 0.27) % 1, s = Math.min(p.r || 3, 12) * (0.9 + 1.3 * u);
                        tmpV.set(p.x, WATER_Y + 0.05, p.y); tmpQ.identity(); tmpS.set(s, 1, s);
                        tmpM.compose(tmpV, tmpQ, tmpS); wakes.mesh.setMatrixAt(i, tmpM);
                    }
                    wakes.mesh.instanceMatrix.needsUpdate = true;
                }
                if (birds) {
                    birds.mesh.visible = !reduced;
                    if (!reduced) {
                        for (let i = 0; i < birds.items.length; i++) {
                            const b = birds.items[i], a = t * b.sp + b.ph;
                            tmpV.set(b.cx + Math.cos(a) * b.r, b.cy + Math.sin(t * 0.9 + b.ph) * 2.2, b.cz + Math.sin(a) * b.r);
                            tmpE.set(0, -a + (b.sp > 0 ? 0 : Math.PI), Math.sin(t * 2.2 + b.ph) * 0.14);
                            tmpQ.setFromEuler(tmpE); tmpS.setScalar(b.sc);
                            tmpM.compose(tmpV, tmpQ, tmpS); birds.mesh.setMatrixAt(i, tmpM);
                        }
                        birds.mesh.instanceMatrix.needsUpdate = true;
                    }
                }
                if (hovers) {
                    hovers.mesh.visible = !reduced;
                    if (!reduced) {
                        const L = track.length;
                        for (let i = 0; i < hovers.items.length; i++) {
                            const h = hovers.items[i], s = (((h.s + h.dir * t * h.sp) % L) + L) % L, p = AD.pointAt(track, s);
                            const fx = p.tx * h.dir, fz = p.ty * h.dir;
                            tmpV.set(p.x - fz * h.lane, (p.z || 0) + h.up + Math.sin(t * 0.6 + h.ph) * 0.8, p.y + fx * h.lane);
                            tmpE.set(0, Math.atan2(-fz, fx), 0);
                            tmpQ.setFromEuler(tmpE); tmpS.set(h.sc * 3.4, h.sc * 0.55, h.sc * 0.8);
                            tmpM.compose(tmpV, tmpQ, tmpS); hovers.mesh.setMatrixAt(i, tmpM);
                        }
                        hovers.mesh.instanceMatrix.needsUpdate = true;
                    }
                }
                if (mists) {
                    const gk = 1 + gust * 1.1;
                    for (let i = 0; i < mists.items.length; i++) {
                        const m = mists.items[i];
                        tmpV.set(m.x + Math.sin(t * 0.12 * gk + m.ph) * 9, m.y + Math.sin(t * 0.22 + m.ph) * 0.6, m.z + Math.cos(t * 0.1 * gk + m.ph) * 7);
                        tmpQ.setFromAxisAngle(UP, m.yaw + Math.sin(t * 0.06 + m.ph) * 0.25);
                        tmpS.set(m.sx, 1, m.sz);
                        tmpM.compose(tmpV, tmpQ, tmpS); mists.mesh.setMatrixAt(i, tmpM);
                    }
                    mists.mesh.instanceMatrix.needsUpdate = true;
                }
                camQ.setFromRotationMatrix(tmpM.lookAt(eyeV.set(eye[0], eye[1], eye[2]), tgV.set(tg[0], tg[1], tg[2]), UP));
                if (beacons) {
                    for (let i = 0; i < beacons.list.length; i++) {
                        const b = beacons.list[i], pulse = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(t * b.speed + b.ph));
                        const s = b.sz * pulse;
                        tmpV.set(b.x, b.y, b.z); tmpS.set(s, s, 1); tmpM.compose(tmpV, camQ, tmpS);
                        beacons.mesh.setMatrixAt(i, tmpM);
                        beacons.mesh.setColorAt(i, tmpC.set(b.col).multiplyScalar(pulse));
                    }
                    beacons.mesh.instanceMatrix.needsUpdate = true;
                    if (beacons.mesh.instanceColor) beacons.mesh.instanceColor.needsUpdate = true;
                }
                for (const pl of plumes) {
                    const o = pl.opts, gk = 1 + gust * 1.25;
                    for (let i = 0; i < pl.items.length; i++) {
                        const it = pl.items[i], u = (it.ph + t * o.speed) % 1;
                        const s = it.r0 * (1 + u * 2.4);
                        tmpV.set(it.x + it.drift * u * o.spread * gk, it.y + u * o.rise, it.z + o.spread * 0.4 * u * gk);
                        tmpS.set(s, s * 0.9, 1); tmpM.compose(tmpV, camQ, tmpS);
                        pl.mesh.setMatrixAt(i, tmpM);
                    }
                    pl.mesh.instanceMatrix.needsUpdate = true;
                }
                if (sparks) {
                    for (let i = 0; i < sparks.items.length; i++) {
                        const it = sparks.items[i], pulse = 0.35 + 0.65 * Math.abs(Math.sin(t * it.sp + it.ph));
                        const s = it.sz * pulse;
                        tmpV.set(it.x + Math.sin(t * 0.7 + it.ph) * 0.8, it.y + Math.sin(t * 1.1 + it.ph) * 0.6, it.z + Math.cos(t * 0.6 + it.ph) * 0.8);
                        tmpS.set(s, s, 1); tmpM.compose(tmpV, camQ, tmpS);
                        sparks.mesh.setMatrixAt(i, tmpM);
                    }
                    sparks.mesh.instanceMatrix.needsUpdate = true;
                }
            },
            dispose() {
                clearFx();
                for (const t of own) t.dispose();
                own.length = 0;
                root.removeFromParent();
            }
        };
        return api;
    };
})();
