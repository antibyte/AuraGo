/* Aura Drift - exhaust jets, nitro flames and light trails.
 *
 * Four fixed pools, one draw call each, nothing allocated per frame:
 *   shells  two nested cones of revolution per exhaust (outer flame, white core). Their silhouette is soft from every side.
 *   discs   camera facing sprites: nozzle glow, shock diamonds (Mach rings), ignition ring and flash. From the chase seat,
 *           which looks almost along the jet, the diamonds read as rings.
 *   pools   the light the flames throw on the road behind the car.
 *   trails  tapered light ribbons drawn from the tail lamps while boosting (high and ultra).
 * The FX layer calls begin(), car() for each car and end() once per simulated frame. Presentation only. */
(function () {
    'use strict';
    const AD = window.AuraDriftCore;
    const rnd = Math.random, TAU = Math.PI * 2;
    const rr = (a, b) => a + (b - a) * rnd();
    const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

    /* Sprites: kind 0 glow, 1 shock diamond (oriented along the jet on screen), 2 ignition ring, 3 flash star. */
    const DISC_VS = [
        'attribute vec4 iPos; attribute vec4 iCol; attribute vec4 iAxis;',
        'varying vec2 vQ; varying vec4 vCol; varying float vKind; varying float vSide;',
        'void main() {',
        '  vec4 mv = viewMatrix * vec4(iPos.xyz, 1.0);',
        '  vec3 ax = (viewMatrix * vec4(iAxis.xyz, 0.0)).xyz; float l = length(ax.xy);',
        '  vec2 d = l > 0.001 ? ax.xy / l : vec2(1.0, 0.0);',
        '  vec2 q = position.xy;',
        '  mv.xy += (d * q.x + vec2(-d.y, d.x) * q.y) * iPos.w;',
        /* Pulled a little towards the eye so the car body does not cut the nozzle glow in half. */
        '  mv.xyz *= 1.0 - min(0.12, iPos.w * 0.3) / max(length(mv.xyz), 0.5);',
        '  vQ = q; vCol = iCol; vKind = iAxis.w; vSide = smoothstep(0.25, 0.85, l);',
        '  gl_Position = projectionMatrix * mv;',
        '}'
    ].join('\n');
    const DISC_FS = [
        'varying vec2 vQ; varying vec4 vCol; varying float vKind; varying float vSide;',
        'float sq(float x) { return x * x; }',
        'void main() {',
        '  float r = length(vQ); float a; vec3 col = vCol.rgb;',
        '  if (vKind < 0.5) {',
        '    a = exp(-r * r * 5.5) * (1.0 - smoothstep(0.75, 1.0, r));',
        '    col = mix(col, vec3(1.6), exp(-r * r * 30.0) * 0.7);',
        '  } else if (vKind < 1.5) {',
        /* From the side a pointed diamond, end on a ring. */
        '    float dm = abs(vQ.x) * 1.25 + abs(vQ.y) * 1.9;',
        '    float dia = 1.0 - smoothstep(0.15, 1.0, dm);',
        '    float ring = exp(-sq((r - 0.66) * 8.0));',
        '    a = mix(ring * 0.8, dia, vSide);',
        '    col = mix(col, vec3(1.9, 1.95, 2.1), mix(0.2, dia * 0.65, vSide));',
        '  } else if (vKind < 2.5) {',
        '    a = exp(-sq((r - 0.8) * 10.0)) + 0.12 * (1.0 - smoothstep(0.0, 0.8, r));',
        '    a *= 1.0 - smoothstep(0.92, 1.0, r);',
        '  } else {',
        '    float ray = exp(-abs(vQ.x) * 22.0) + exp(-abs(vQ.y) * 22.0);',
        '    a = clamp(exp(-r * r * 12.0) + ray * 0.45 * (1.0 - smoothstep(0.1, 1.0, r)), 0.0, 1.0);',
        '    col = mix(col, vec3(2.0), exp(-r * r * 30.0));',
        '  }',
        '  a *= vCol.a;',
        '  if (a < 0.004) discard;',
        '  gl_FragColor = vec4(col, a);',
        '#include <tonemapping_fragment>',
        '#include <colorspace_fragment>',
        '}'
    ].join('\n');
    const POOL_VS = [
        'attribute vec4 iPos; attribute vec4 iDir; attribute vec4 iCol; varying vec2 vQ; varying vec4 vCol;',
        'void main() {',
        '  vec2 q = position.xy; vec2 f = iDir.xy; vec2 s = vec2(-f.y, f.x);',
        '  vec3 p = iPos.xyz; p.xz += f * (q.x * iPos.w) + s * (q.y * iDir.z); p.y += q.x * iPos.w * iDir.w;',
        '  vQ = q; vCol = iCol; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);',
        '}'
    ].join('\n');
    const POOL_FS = [
        'uniform sampler2D uNoise; uniform float uTime; varying vec2 vQ; varying vec4 vCol;',
        'void main() {',
        '  float r2 = dot(vQ, vQ);',
        '  float n = texture2D(uNoise, vQ * vec2(0.5, 0.35) + vec2(uTime * 1.7, 0.0)).r;',
        '  float a = max(0.0, 1.0 - r2); a = a * a * (0.7 + 0.6 * n) * vCol.a;',
        '  if (a < 0.004) discard;',
        '  gl_FragColor = vec4(vCol.rgb, a);',
        '#include <tonemapping_fragment>',
        '#include <colorspace_fragment>',
        '}'
    ].join('\n');
    const TRAIL_VS = [
        'attribute vec3 aTan; attribute vec4 aInfo; attribute vec3 aCol; varying vec3 vInfo; varying vec3 vCol; varying float vDist;',
        'void main() {',
        '  vec3 side = normalize(cross(aTan, cameraPosition - position) + vec3(0.000001, 0.0, 0.0));',
        '  vec3 p = position + side * aInfo.x * aInfo.y;',
        '  vInfo = vec3(aInfo.x, aInfo.z, aInfo.w); vCol = aCol; vDist = distance(cameraPosition, p);',
        '  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);',
        '}'
    ].join('\n');
    const TRAIL_FS = [
        'uniform sampler2D uNoise; varying vec3 vInfo; varying vec3 vCol; varying float vDist;',
        'void main() {',
        '  float y = abs(vInfo.x); float age = clamp(vInfo.y, 0.0, 1.0);',
        '  float core = exp(-y * y * 14.0); float glow = pow(max(0.0, 1.0 - y), 2.0) * 0.45;',
        /* The older half breaks up into single sparks. */
        '  float n = texture2D(uNoise, vec2(vInfo.z * 0.23, vInfo.x * 0.3 + 0.5)).r;',
        '  float grain = smoothstep(age * 1.25 - 0.45, age * 1.25 - 0.2, n);',
        '  float a = (core + glow) * grain * pow(1.0 - age, 1.1) * smoothstep(1.0, 4.0, vDist);',
        '  if (a < 0.004) discard;',
        '  gl_FragColor = vec4(mix(vCol * 1.7, vec3(dot(vCol, vec3(1.2))), core * (1.0 - age) * 0.35), a);',
        '#include <tonemapping_fragment>',
        '#include <colorspace_fragment>',
        '}'
    ].join('\n');

    /* Colours in linear light: flame body (a), its tip (b), the light it throws (l). `len` and `rad` size the jet, `shock` the diamonds. */
    const KINDS = {
        nitro: { a: [0.05, 0.26, 1.9], b: [0.42, 0.04, 1.25], l: [0.3, 0.55, 1], len: 1, rad: 1, shock: 1 },
        turbo1: { a: [0.01, 0.8, 1.35], b: [0.01, 0.12, 1.2], l: [0.25, 0.75, 1], len: 0.82, rad: 0.95, shock: 0.7 },
        turbo2: { a: [1.45, 0.34, 0.012], b: [0.95, 0.045, 0.003], l: [1, 0.55, 0.15], len: 1.02, rad: 1.08, shock: 0.7 },
        turbo3: { a: [1.3, 0.04, 1.65], b: [1.45, 0.015, 0.3], l: [1, 0.3, 0.85], len: 1.2, rad: 1.18, shock: 1 },
        over: { a: [1.45, 0.36, 0.01], b: [1.1, 0.03, 0.004], l: [1, 0.34, 0.05], len: 1.34, rad: 1.05, shock: 1 },
        fire: { a: [2.1, 0.55, 0.03], b: [1.1, 0.05, 0.004], l: [1, 0.5, 0.12], len: 1, rad: 1, shock: 0 }
    };
    AD.flameKinds = KINDS;

    const MAXCARS = 16, TRAIL_PTS = 22, TRAIL_LIFE = 0.5;

    /* One instanced quad or tube with its own fixed attribute buffers. */
    function instanced(T, root, base, index, attrs, cap, mat, name, order) {
        const geo = new T.InstancedBufferGeometry();
        geo.setAttribute('position', new T.BufferAttribute(base, 3));
        geo.setIndex(index);
        const list = [], out = { geo: geo, mat: mat, n: 0, cap: cap };
        for (const key in attrs) {
            const at = new T.InstancedBufferAttribute(new Float32Array(cap * attrs[key]), attrs[key]);
            at.setUsage(T.DynamicDrawUsage); geo.setAttribute(key, at);
            out[key] = at.array; list.push(at);
        }
        geo.instanceCount = 0;
        const mesh = new T.Mesh(geo, mat);
        mesh.frustumCulled = false; mesh.renderOrder = order; mesh.name = name;
        root.add(mesh);
        out.mesh = mesh;
        out.flush = keep => {
            geo.instanceCount = out.n;
            mesh.visible = out.n > 0 || !!keep;
            if (!out.n) return;
            for (let i = 0; i < list.length; i++) { const at = list[i]; at.clearUpdateRanges(); at.addUpdateRange(0, out.n * at.itemSize); at.needsUpdate = true; }
        };
        return out;
    }

    /* host: { spark, light, exhaust(i, v, g, k, cy) -> {x,y,z,dx,dy,dz}, lamps(i) -> {tail} | null } supplied by the FX layer. */
    AD.createFlames = function (T, root, uniforms, host) {
        const mk = (vs, fs, more) => new T.ShaderMaterial(Object.assign({
            uniforms: uniforms, vertexShader: vs, fragmentShader: fs, transparent: true, depthWrite: false, blending: T.AdditiveBlending, fog: false
        }, more || {}));
        /* Tube: x = angle around the axis, y = 0..1 along it. */
        const RAD = 22, SEG = 18, tube = new Float32Array((RAD + 1) * (SEG + 1) * 3), tubeIdx = [];
        for (let j = 0; j <= SEG; j++) for (let i = 0; i <= RAD; i++) tube.set([i / RAD * TAU, j / SEG, 0], (j * (RAD + 1) + i) * 3);
        for (let j = 0; j < SEG; j++) for (let i = 0; i < RAD; i++) {
            const a = j * (RAD + 1) + i, b = a + RAD + 1;
            tubeIdx.push(a, a + 1, b, a + 1, b + 1, b);
        }
        const quad = () => new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), QI = [0, 1, 2, 0, 2, 3];
        const shells = instanced(T, root, tube, tubeIdx, { iPos: 3, iDir: 4, iBend: 4, iCol: 4, iTip: 4, iPar: 4 }, 72,
            mk(AD.jetShaders.vs, AD.jetShaders.fs, { side: T.DoubleSide }), 'fx-jet', 7);
        const discs = instanced(T, root, quad(), QI, { iPos: 4, iCol: 4, iAxis: 4 }, 224, mk(DISC_VS, DISC_FS), 'fx-jet-discs', 8);
        const pools = instanced(T, root, quad(), QI, { iPos: 4, iDir: 4, iCol: 4 }, MAXCARS,
            mk(POOL_VS, POOL_FS, { polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5, side: T.DoubleSide }), 'fx-jet-pool', 3);

        /* ---- trails: a ring of points per tail lamp, rebuilt into one indexed strip buffer ---- */
        const strips = MAXCARS * 2, verts = strips * TRAIL_PTS * 2;
        const tGeo = new T.BufferGeometry();
        const tAttr = size => { const at = new T.BufferAttribute(new Float32Array(verts * size), size); at.setUsage(T.DynamicDrawUsage); return at; };
        const tPos = tAttr(3), tTan = tAttr(3), tInfo = tAttr(4), tCol = tAttr(3), tList = [tPos, tTan, tInfo, tCol];
        tGeo.setAttribute('position', tPos); tGeo.setAttribute('aTan', tTan); tGeo.setAttribute('aInfo', tInfo); tGeo.setAttribute('aCol', tCol);
        const tIdx = new Uint16Array(strips * (TRAIL_PTS - 1) * 6);
        const tIndex = new T.BufferAttribute(tIdx, 1); tIndex.setUsage(T.DynamicDrawUsage); tGeo.setIndex(tIndex);
        tGeo.setDrawRange(0, 0);
        const tMat = mk(TRAIL_VS, TRAIL_FS, { side: T.DoubleSide });
        const tMesh = new T.Mesh(tGeo, tMat);
        tMesh.frustumCulled = false; tMesh.renderOrder = 7; tMesh.name = 'fx-trails';
        root.add(tMesh);
        const trail = [];
        for (let i = 0; i < strips; i++) trail.push({ n: 0, head: 0, p: new Float32Array(TRAIL_PTS * 3), born: new Float32Array(TRAIL_PTS), dist: new Float32Array(TRAIL_PTS), col: [1, 1, 1] });
        let trailIdx = 0;
        const LAMP = [1.7, 0.1, 0.05], tint = [0, 0, 0];

        const st = [];
        for (let i = 0; i < MAXCARS; i++) st.push({
            power: 0, since: 9, kind: KINDS.nitro, level: 1, on: false, gear: 1, thr: 0, lick: 0, lickLife: 0.14, lickLen: 1, lickSide: 0, lickBx: 0, lickBy: 0, lickBz: 0, lat: 0, seed: rnd() * 10
        });
        let now = 0, dt = 0, maxJets = 16, jets = 0, trailsOn = true, reduced = false, nightTime = false;
        /* How solid the car of the current flames is (rig.fade: cloak, rivals close to the camera). */
        let dim = 1;

        function reset() {
            for (let i = 0; i < st.length; i++) { const s = st[i]; s.power = 0; s.since = 9; s.on = false; s.lick = 0; s.gear = 1; s.thr = 0; s.level = 1; }
            for (let i = 0; i < trail.length; i++) trail[i].n = 0;
        }

        function shell(x, y, z, dx, dy, dz, len, rad, bx, by, bz, c, tipC, alpha, layer, shock, ragged, seed, fan) {
            if (shells.n >= shells.cap) return;
            const o = shells.n * 4, o3 = shells.n * 3; shells.n++;
            shells.iPos[o3] = x; shells.iPos[o3 + 1] = y; shells.iPos[o3 + 2] = z;
            shells.iDir[o] = dx; shells.iDir[o + 1] = dy; shells.iDir[o + 2] = dz; shells.iDir[o + 3] = len;
            shells.iBend[o] = bx; shells.iBend[o + 1] = by; shells.iBend[o + 2] = bz; shells.iBend[o + 3] = rad;
            shells.iCol[o] = c[0]; shells.iCol[o + 1] = c[1]; shells.iCol[o + 2] = c[2]; shells.iCol[o + 3] = alpha * dim;
            shells.iTip[o] = tipC[0]; shells.iTip[o + 1] = tipC[1]; shells.iTip[o + 2] = tipC[2]; shells.iTip[o + 3] = seed;
            shells.iPar[o] = layer; shells.iPar[o + 1] = shock; shells.iPar[o + 2] = ragged; shells.iPar[o + 3] = fan || 0;
        }
        function disc(kind, x, y, z, size, c, k, alpha, ax, ay, az) {
            alpha *= dim;
            if (discs.n >= discs.cap || alpha <= 0.004) return;
            const o = discs.n * 4; discs.n++;
            discs.iPos[o] = x; discs.iPos[o + 1] = y; discs.iPos[o + 2] = z; discs.iPos[o + 3] = size;
            discs.iCol[o] = c[0] * k; discs.iCol[o + 1] = c[1] * k; discs.iCol[o + 2] = c[2] * k; discs.iCol[o + 3] = alpha;
            discs.iAxis[o] = ax; discs.iAxis[o + 1] = ay; discs.iAxis[o + 2] = az; discs.iAxis[o + 3] = kind;
        }
        function roadLight(x, y, z, fx, fz, hl, hw, slope, c, alpha) {
            alpha *= dim;
            if (pools.n >= pools.cap || alpha <= 0.004) return;
            const o = pools.n * 4; pools.n++;
            pools.iPos[o] = x; pools.iPos[o + 1] = y; pools.iPos[o + 2] = z; pools.iPos[o + 3] = hl;
            pools.iDir[o] = fx; pools.iDir[o + 1] = fz; pools.iDir[o + 2] = hw; pools.iDir[o + 3] = slope;
            pools.iCol[o] = c[0]; pools.iCol[o + 1] = c[1]; pools.iCol[o + 2] = c[2]; pools.iCol[o + 3] = alpha;
        }
        /* The newest point rides on the lamp; a new one is committed every 0.9 m. */
        function trailPoint(t, x, y, z, c) {
            if (t.n > 0 && (now < t.born[t.head] || now - t.born[t.head] > 0.1)) t.n = 0;
            if (t.n === 0) { t.head = 1; t.n = 2; t.p[0] = t.p[3] = x; t.p[1] = t.p[4] = y; t.p[2] = t.p[5] = z; t.born[0] = t.born[1] = now; t.dist[0] = t.dist[1] = 0; }
            let h = t.head;
            const q = (h + TRAIL_PTS - 1) % TRAIL_PTS, d = Math.hypot(x - t.p[q * 3], y - t.p[q * 3 + 1], z - t.p[q * 3 + 2]);
            if (d > 14) { t.n = 0; return; }
            if (d > 0.8) { h = t.head = (h + 1) % TRAIL_PTS; if (t.n < TRAIL_PTS) t.n++; }
            const prev = (h + TRAIL_PTS - 1) % TRAIL_PTS;
            t.p[h * 3] = x; t.p[h * 3 + 1] = y; t.p[h * 3 + 2] = z; t.born[h] = now;
            t.dist[h] = t.dist[prev] + Math.hypot(x - t.p[prev * 3], y - t.p[prev * 3 + 1], z - t.p[prev * 3 + 2]);
            t.col[0] = c[0]; t.col[1] = c[1]; t.col[2] = c[2];
        }
        function buildTrails() {
            const pa = tPos.array, ta = tTan.array, ia = tInfo.array, ca = tCol.array;
            let nv = 0, ni = 0;
            for (let s = 0; s < trail.length; s++) {
                const t = trail[s];
                if (t.n < 2) continue;
                if (now < t.born[t.head] || now - t.born[t.head] > TRAIL_LIFE) { t.n = 0; continue; }
                const first = nv;
                let used = 0;
                for (let k = 0; k < t.n; k++) {
                    const i = (t.head - k + TRAIL_PTS) % TRAIL_PTS, age = (now - t.born[i]) / TRAIL_LIFE;
                    const a = k === 0 ? i : (i + 1) % TRAIL_PTS, b = k === t.n - 1 ? i : (i + TRAIL_PTS - 1) % TRAIL_PTS;
                    let tx = t.p[a * 3] - t.p[b * 3], ty = t.p[a * 3 + 1] - t.p[b * 3 + 1], tz = t.p[a * 3 + 2] - t.p[b * 3 + 2];
                    const l = Math.hypot(tx, ty, tz) || 1;
                    tx /= l; ty /= l; tz /= l;
                    const width = 0.36 * (1 - 0.75 * Math.min(1, age)), life = Math.min(1, Math.max(age, k / (TRAIL_PTS - 1)));
                    for (let side = -1; side <= 1; side += 2) {
                        pa[nv * 3] = t.p[i * 3]; pa[nv * 3 + 1] = t.p[i * 3 + 1]; pa[nv * 3 + 2] = t.p[i * 3 + 2];
                        ta[nv * 3] = tx; ta[nv * 3 + 1] = ty; ta[nv * 3 + 2] = tz;
                        ia[nv * 4] = side; ia[nv * 4 + 1] = width; ia[nv * 4 + 2] = life; ia[nv * 4 + 3] = t.dist[i];
                        ca[nv * 3] = t.col[0]; ca[nv * 3 + 1] = t.col[1]; ca[nv * 3 + 2] = t.col[2];
                        nv++;
                    }
                    used++;
                    if (age >= 1) break;
                }
                for (let k = 0; k < used - 1; k++) {
                    const v = first + k * 2;
                    tIdx[ni++] = v; tIdx[ni++] = v + 1; tIdx[ni++] = v + 2; tIdx[ni++] = v + 1; tIdx[ni++] = v + 3; tIdx[ni++] = v + 2;
                }
            }
            trailIdx = ni;
            tGeo.setDrawRange(0, ni);
            tMesh.visible = ni > 0;
            if (!ni) return;
            for (let i = 0; i < 4; i++) { const at = tList[i]; at.clearUpdateRanges(); at.addUpdateRange(0, nv * at.itemSize); at.needsUpdate = true; }
            tIndex.clearUpdateRanges(); tIndex.addUpdateRange(0, ni); tIndex.needsUpdate = true;
        }

        /* One exhaust jet: outer flame, core, nozzle glow and the chain of shock diamonds. */
        function jet(e, k, len, rad, bx, bz, alpha, ragged, seed, rich) {
            if (jets >= maxJets) return;
            jets++;
            const ox = e.x + e.dx * 0.04, oy = e.y + e.dy * 0.04, oz = e.z + e.dz * 0.04;
            shell(ox, oy, oz, e.dx, e.dy, e.dz, len, rad, bx, -0.05 * len, bz, k.a, k.b, alpha, 0, 0, ragged, seed);
            shell(ox, oy, oz, e.dx, e.dy, e.dz, len * 0.62, rad * 0.46, bx * 0.4, -0.02 * len, bz * 0.4, k.a, k.b, alpha, 1, k.shock, ragged * 0.35, seed + 3.7);
            disc(0, ox + e.dx * 0.2, oy + e.dy * 0.2, oz + e.dz * 0.2, rad * 1.05, k.a, 0.55, 0.3 * alpha, e.dx, e.dy, e.dz);
            if (!rich || k.shock <= 0) return;
            for (let n = 0; n < 4; n++) {
                const u = 0.14 + n * 0.135 + (reduced ? 0 : Math.sin(now * 37 + seed * 5 + n * 2.1) * 0.008);
                disc(1, ox + e.dx * len * u + bx * u * u, oy + e.dy * len * u - 0.05 * len * u * u, oz + e.dz * len * u + bz * u * u,
                    rad * (0.95 - n * 0.16), k.a, 1.3, alpha * k.shock * (0.95 - n * 0.17), e.dx, e.dy, e.dz);
            }
        }

        const api = {
            begin(step, time, dark) {
                nightTime = !!dark;
                dt = step; now = time;
                shells.n = 0; discs.n = 0; pools.n = 0; jets = 0;
            },
            /* A boost that was earned by a drift burns in the colour of its tier. */
            level(i, level) { const s = st[i]; if (s) { s.level = clamp(level | 0, 1, 3); s.on = false; } },
            car(i, v, g, wvx, wvz, near) {
                const s = st[i];
                if (!s) return 0;
                const speed = Math.abs(v.vx), over = v.overdrive > 0, burst = v.burst > 0;
                const boosting = !!(v.boost || over || burst) && speed > 6 && !v.out;
                const cp = Math.cos(v.psi), sp = Math.sin(v.psi), rx = -sp, rz = cp, floor = v.roadZ || 0, cy = floor + (v.z || 0);
                const rich = i === 0 || near;
                const L = host.lamps(i);
                dim = L && L.fade !== undefined ? clamp(L.fade, 0, 1) : 1;
                let ignite = false;
                if (boosting) {
                    const kind = over ? KINDS.over : burst ? (s.level > 2 ? KINDS.turbo3 : s.level > 1 ? KINDS.turbo2 : KINDS.turbo1) : KINDS.nitro;
                    if (!s.on || kind !== s.kind) { ignite = true; s.since = 0; }
                    s.kind = kind;
                    s.power += (1 - s.power) * (1 - Math.exp(-22 * dt));
                } else {
                    s.power = Math.max(0, s.power - dt / 0.28);
                    if (!burst) s.level = 1;
                }
                s.on = boosting;
                s.since += dt;
                /* The gas lags behind a turning car. */
                s.lat += (clamp(speed * (v.r || 0) * 0.011, -0.55, 0.55) - s.lat) * (1 - Math.exp(-9 * dt));
                const pop = !boosting && ((v.gear !== s.gear && s.gear > 0 && speed > 14) || (s.thr > 0.65 && v.throttle < 0.15 && v.rpm > 4800 && speed > 18));
                s.gear = v.gear; s.thr = v.throttle;
                if (pop && near && dim > 0.5) {
                    s.lick = s.lickLife = rr(0.09, 0.17); s.lickLen = rr(0.6, 1.35);
                    s.lickSide = rnd() < 0.45 ? 2 : rnd() < 0.5 ? 0 : 1;
                    s.lickBx = rr(-0.3, 0.3); s.lickBy = rr(-0.1, 0.2); s.lickBz = rr(-0.3, 0.3);
                    for (let k = 0; k < 2; k++) {
                        if (s.lickSide !== 2 && s.lickSide !== k) continue;
                        const e = host.exhaust(i, v, g, k, cy);
                        for (let c = 3; c > 0; c--) { const sv = rr(5, 12); host.spark(e.x, e.y, e.z, wvx * 0.65 + e.dx * sv + rx * rr(-2, 2), rr(0.5, 3), wvz * 0.65 + e.dz * sv + rz * rr(-2, 2), rr(0.12, 0.3), 0.2, KINDS.over.a, KINDS.over.b); }
                    }
                    if (i === 0) host.light(v.x - cp * (g[1] + 1), cy + 0.7, v.y - sp * (g[1] + 1), KINDS.fire.l, 18, 0.14, 10);
                }
                if (s.lick > 0) {
                    s.lick -= dt;
                    const f = Math.max(0, s.lick / s.lickLife);
                    for (let k = 0; k < 2; k++) {
                        if (s.lickSide !== 2 && s.lickSide !== k) continue;
                        const e = host.exhaust(i, v, g, k, cy), jig = reduced ? 1 : 0.7 + 0.6 * rnd();
                        const len = s.lickLen * jig * (0.45 + 0.55 * f);
                        shell(e.x, e.y, e.z, e.dx, e.dy, e.dz, len, 0.17 * jig, s.lickBx * len, s.lickBy, s.lickBz * len, KINDS.fire.a, KINDS.fire.b, Math.min(1, f * 1.8), 0, 0, 1.6, s.seed + k * 4.3 + s.lickLen);
                        disc(0, e.x + e.dx * 0.15, e.y, e.z + e.dz * 0.15, 0.4 * jig, KINDS.fire.a, 0.9, f, e.dx, e.dy, e.dz);
                    }
                }
                if (s.power <= 0.01 || v.out) return 0;

                const k = s.kind, p = s.power, after = boosting ? 0 : 1 - p;
                const flick = reduced ? 1 : 0.9 + 0.1 * Math.sin(now * 61 + s.seed * 7) + 0.07 * Math.sin(now * 23 + s.seed);
                const kick = reduced ? 1 : 1 + 0.55 * Math.max(0, 1 - s.since / 0.22);
                const thrust = 0.55 + 0.45 * clamp(speed / 55, 0, 1);
                const len = (1.55 + 1.15 * thrust) * k.len * flick * (boosting ? kick : 0.35 + 0.65 * p) * (i === 0 ? 1 : 0.85);
                const rad = 0.235 * k.rad * (0.92 + 0.08 * flick) * (boosting ? 0.6 + 0.4 * kick : 0.5 + 0.5 * p);
                const bend = -s.lat * len * 0.55;
                for (let n = 0; n < 2; n++) {
                    const e = host.exhaust(i, v, g, n, cy);
                    jet(e, k, len, rad, rx * bend, rz * bend, 0.95 * Math.min(1, p * 1.3), 0.5 + after * 1.4 + (over ? 0.15 : 0), s.seed + n * 5.1, rich);
                    if (s.since < 0.24 && !reduced && boosting && rich) {
                        const u = s.since / 0.24, fade = (1 - u) * (1 - u);
                        disc(2, e.x + e.dx * (0.2 + u * 0.9), e.y, e.z + e.dz * (0.2 + u * 0.9), 0.3 + 0.9 * u, k.a, 1.1, 0.7 * fade, e.dx, e.dy, e.dz);
                        disc(3, e.x + e.dx * 0.35, e.y + 0.03, e.z + e.dz * 0.35, 0.9 - 0.35 * u, k.a, 0.9, 0.75 * fade * fade, 1, 0, 0);
                    }
                    if (ignite && rich && !reduced) {
                        for (let c = 6; c > 0; c--) { const sv = rr(8, 20); host.spark(e.x, e.y, e.z, wvx * 0.65 + e.dx * sv + rx * rr(-3, 3), rr(0, 3), wvz * 0.65 + e.dz * sv + rz * rr(-3, 3), rr(0.2, 0.45), 0.22, k.a, k.b); }
                    }
                    /* Loose embers torn off the tip. */
                    if (rich && boosting && !reduced && rnd() < 16 * dt) {
                        const sv = rr(4, 9);
                        host.spark(e.x + e.dx * len * 0.7, e.y, e.z + e.dz * len * 0.7, wvx * 0.7 + e.dx * sv + rx * rr(-2, 2), rr(-0.5, 2), wvz * 0.7 + e.dz * sv + rz * rr(-2, 2), rr(0.18, 0.4), 0.14, k.a, k.b);
                    }
                }
                if (!v.airborne) {
                    const d = g[1] + len * 0.45;
                    roadLight(v.x - cp * d, floor + 0.07, v.y - sp * d, cp, sp, 1.3 + len * 0.6, 1.5, v.pitch ? Math.tan(v.pitch) : 0, k.l, (over ? 0.12 : 0.2) * p * flick);
                }
                if (i === 0) {
                    host.light(v.x - cp * (g[1] + 2.4), cy + 0.35, v.y - sp * (g[1] + 2.4), k.l, (3 + 2 * flick) * p * (over ? 0.45 : 1), 0, 9);
                    if (ignite && !reduced) host.light(v.x - cp * (g[1] + 2.6), cy + 0.6, v.y - sp * (g[1] + 2.6), k.l, 16, 0.2, 14);
                }
                const drifting = v.driftLevel > 0 && v.slip > 1.5;
                if (trailsOn && rich && speed > 14 && dim > 0.5 && !v.out && (boosting || drifting || speed > 24)) {
                    /* Lamp red on its own, the flame's colour while boosting. */
                    const lamp = boosting ? k.a : LAMP, gain = boosting ? 1 : (nightTime ? 0.8 : 0.3) * (drifting ? 1.25 : 1);
                    for (let c = 0; c < 3; c++) tint[c] = lamp[c] * gain;
                    for (let n = 0; n < 2; n++) {
                        const side = n ? 1 : -1;
                        const q = L && L.tail ? L.tail[n] : null;
                        const x = q ? q.x : v.x - cp * g[1] + rx * g[2] * 0.75 * side, y = q ? q.y : cy + 0.75, z = q ? q.z : v.y - sp * g[1] + rz * g[2] * 0.75 * side;
                        trailPoint(trail[i * 2 + n], x - cp * 0.08, y, z - sp * 0.08, tint);
                    }
                }
                return p;
            },
            /* The flamethrower: a roaring fan from the nose, as wide as its damage cone. */
            torch(x, y, z, dx, dz, slope) {
                dim = 1;
                const flick = reduced ? 1 : 0.92 + 0.08 * Math.sin(now * 47);
                const len = 15 * flick, a = KINDS.fire.a, b = KINDS.fire.b;
                shell(x, y, z, dx, slope, dz, len, 2.1, 0, 1.1, 0, a, b, 1, 0, 0, 1.5, 2.1, 1);
                shell(x, y, z, dx, slope, dz, len * 0.7, 1.1, 0, 0.6, 0, KINDS.over.a, a, 0.9, 0, 0, 1.2, 6.7, 1);
                disc(0, x + dx * 0.4, y, z + dz * 0.4, 0.9 * flick, KINDS.over.a, 0.8, 0.9, dx, 0, dz);
                roadLight(x + dx * 8, y - 0.65, z + dz * 8, dx, dz, 9, 4, slope, KINDS.fire.l, 0.34 * flick);
            },
            end(keep) {
                shells.flush(keep); discs.flush(keep); pools.flush(keep);
                buildTrails();
                if (keep) tMesh.visible = true;
            },
            show(on) {
                shells.mesh.visible = on || shells.n > 0; discs.mesh.visible = on || discs.n > 0; pools.mesh.visible = on || pools.n > 0;
                tMesh.visible = on || trailIdx > 0;
            },
            setTier(particles) {
                maxJets = particles <= 300 ? 4 : particles <= 900 ? 6 : particles <= 2000 ? 12 : 16;
                trailsOn = particles > 900;
            },
            setReducedMotion(flag) { reduced = !!flag; },
            reset: reset,
            stats() { return { jets: jets, shells: shells.n, discs: discs.n, trail: trailIdx }; },
            dispose() {
                for (const p of [shells, discs, pools]) { p.mesh.removeFromParent(); p.geo.dispose(); p.mat.dispose(); }
                tMesh.removeFromParent(); tGeo.dispose(); tMat.dispose();
            }
        };
        return api;
    };
    AD.flamesReady = true;
})();
