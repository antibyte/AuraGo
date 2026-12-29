/* StarTrader view3d-fx-shaders: GLSL sources of the fx materials and generated fallback atlases. Needs no three. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};
    const parts = ST.view3dParts = ST.view3dParts || {};

    /* uSrgb is 1 on the direct (no post) path, where nothing converts linear output to the screen. */
    const NOISE = [
        'uniform float uSrgb;',
        'float hash12(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }',
        'float noise2(vec2 p) {',
        '  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);',
        '  float a = hash12(i); float b = hash12(i + vec2(1.0, 0.0));',
        '  float c = hash12(i + vec2(0.0, 1.0)); float d = hash12(i + vec2(1.0, 1.0));',
        '  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);',
        '}',
        'float fbm3(vec2 p) {',
        '  float v = 0.0; float a = 0.5;',
        '  for (int i = 0; i < 3; i++) { v += a * noise2(p); p = p * 2.03 + vec2(17.1, 9.2); a *= 0.5; }',
        '  return v;',
        '}',
        'vec3 stOut(vec3 c) { return uSrgb > 0.5 ? pow(max(c, vec3(0.0)), vec3(0.4545)) : c; }'
    ].join('\n');

    function lines(a) { return a.join('\n'); }

    /* Bolts and beams: a quad from iPos along iDir, turned about that axis to face the camera. */
    const axial = {
        vertex: lines([
            'attribute vec2 iPos; attribute vec2 iDir; attribute float iLen; attribute float iWid; attribute vec3 iCol;',
            'varying vec2 vQ; varying vec3 vCol;',
            'void main() {',
            '  vec3 ax = vec3(iDir.x, 0.0, iDir.y);',
            '  vec3 s0 = vec3(iPos.x, 0.0, iPos.y);',
            '  vec3 mid = s0 + ax * (iLen * 0.5);',
            '  vec3 side = cross(ax, cameraPosition - mid);',
            '  float sl = length(side);',
            '  side = sl > 0.0001 ? side / sl : vec3(0.0, 1.0, 0.0);',
            '  vec3 p = s0 + ax * (position.y * iLen) + side * (position.x * iWid * 0.5);',
            '  vQ = vec2(position.x, position.y);',
            '  vCol = iCol;',
            '  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);',
            '}'
        ]),
        fragment: lines([
            'uniform float uTime; uniform float uCore;',
            'varying vec2 vQ; varying vec3 vCol;',
            NOISE,
            'void main() {',
            '  float u = vQ.x; float v = vQ.y;',
            '  float prof = exp(-(4.0 * u) * (4.0 * u)) * uCore + exp(-(1.6 * u) * (1.6 * u));',
            '  float cap = smoothstep(0.0, 0.15, v) * (1.0 - smoothstep(0.85, 1.0, v));',
            '  float edge = 1.0 - smoothstep(0.7, 1.0, abs(u));',
            '  float k = prof * cap * edge;',
            '  #ifdef ST_BEAM',
            '  k *= 0.6 + 0.8 * fbm3(vec2(v * 12.0 - uTime * 9.0, u * 2.0));',
            '  #endif',
            '  gl_FragColor = vec4(stOut(vCol * k), 1.0);',
            '}'
        ])
    };

    /* Explosion flipbooks: camera-facing quads reading cell floor(iFrame) of a cols x rows sheet. */
    const flipbook = {
        vertex: lines([
            'attribute vec3 iPos; attribute float iSize; attribute float iFrame; attribute float iAlpha;',
            'varying vec2 vUv; varying float vFrame; varying float vA;',
            'void main() {',
            '  vec3 r = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);',
            '  vec3 u = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);',
            '  vec3 p = iPos + (r * position.x + u * position.y) * iSize;',
            '  vUv = uv; vFrame = iFrame; vA = iAlpha;',
            '  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);',
            '}'
        ]),
        fragment: lines([
            'uniform sampler2D map; uniform vec2 uGrid;',
            'varying vec2 vUv; varying float vFrame; varying float vA;',
            NOISE,
            'void main() {',
            '  float cell = clamp(floor(vFrame), 0.0, uGrid.x * uGrid.y - 1.0);',
            '  float col = mod(cell, uGrid.x); float row = floor(cell / uGrid.x);',
            '  vec2 uvc = vec2((col + vUv.x) / uGrid.x, (uGrid.y - 1.0 - row + vUv.y) / uGrid.y);',
            '  vec4 t = texture2D(map, uvc);',
            '  float a = t.a * vA;',
            '  gl_FragColor = vec4(stOut(t.rgb * a), a);',
            '}'
        ])
    };

    /* Shield shell: fresnel rim plus a ring that travels away from the hit direction. */
    const shell = {
        vertex: lines([
            'varying vec3 vN; varying vec3 vV; varying vec3 vP;',
            'void main() {',
            '  vP = position;',
            '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
            '  vN = normalize(normalMatrix * normal);',
            '  vV = normalize(-mv.xyz);',
            '  gl_Position = projectionMatrix * mv;',
            '}'
        ]),
        fragment: lines([
            'uniform vec3 uColor; uniform float uT; uniform vec3 uHitDir; uniform float uPulse;',
            'varying vec3 vN; varying vec3 vV; varying vec3 vP;',
            NOISE,
            'void main() {',
            '  float rim = 1.0 - abs(dot(normalize(vN), normalize(vV)));',
            '  float fr = pow(rim, 5.0) * 1.1 + 0.02;',
            '  float d = acos(clamp(dot(normalize(vP), uHitDir), -1.0, 1.0));',
            '  float wave = exp(-(d - 1.4 * uT) * (d - 1.4 * uT) / 0.015) * (0.2 + 0.8 * rim);',
            '  float a = (fr + wave * 0.9) * (1.0 - uT);',
            '  if (uPulse > 0.5) {',
            '    float band = abs(normalize(vP).y) - uT;',
            '    float front = exp(-band * band * 340.0);',
            '    float rings = smoothstep(0.91, 1.0, cos(band * 48.0));',
            '    a = (fr + front * 0.58 + rings * 0.16 + rim * 0.38) * (1.0 - uT * uT);',
            '  }',
            '  gl_FragColor = vec4(stOut(uColor * 1.6), clamp(a, 0.0, 1.0));',
            '}'
        ])
    };

    /* Shock ring: an instanced flat annulus in the XZ plane. */
    const ring = {
        vertex: lines([
            'attribute vec3 iPos; attribute float iRad; attribute float iT;',
            'varying vec2 vP; varying float vT;',
            'void main() {',
            '  vP = vec2(position.x, position.z); vT = iT;',
            '  vec3 p = iPos + vec3(position.x, 0.0, position.z) * iRad;',
            '  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);',
            '}'
        ]),
        fragment: lines([
            'uniform vec3 uColor;',
            'varying vec2 vP; varying float vT;',
            NOISE,
            'void main() {',
            '  float rr = length(vP);',
            '  float a = (1.0 - vT) * smoothstep(0.85, 0.93, rr) * (1.0 - smoothstep(0.97, 1.0, rr));',
            '  if (a < 0.002) discard;',
            '  gl_FragColor = vec4(stOut(uColor * 1.8), a);',
            '}'
        ])
    };

    /* Particles: points with a per-particle size in world units and one atlas cell. */
    const points = {
        vertex: lines([
            'attribute float aSize; attribute vec4 aCol; attribute float aFrame;',
            'uniform float uScale; uniform float uDpr;',
            'varying vec4 vC; varying float vF;',
            'void main() {',
            '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
            '  vC = aCol; vF = aFrame;',
            '  gl_PointSize = clamp(aSize * uScale * uDpr / max(-mv.z, 0.01), 1.0, 256.0);',
            '  gl_Position = projectionMatrix * mv;',
            '}'
        ]),
        fragment: lines([
            'uniform sampler2D map; uniform vec2 uGrid;',
            'varying vec4 vC; varying float vF;',
            NOISE,
            'void main() {',
            '  float cell = clamp(floor(vF + 0.5), 0.0, uGrid.x * uGrid.y - 1.0);',
            '  float col = mod(cell, uGrid.x); float row = floor(cell / uGrid.x);',
            '  vec2 pc = vec2(gl_PointCoord.x, 1.0 - gl_PointCoord.y);',
            '  vec4 t = texture2D(map, (vec2(col, uGrid.y - 1.0 - row) + pc) / uGrid);',
            '  float a = t.a * vC.a;',
            '  if (a < 0.003) discard;',
            '  gl_FragColor = vec4(stOut(t.rgb * vC.rgb), a);',
            '}'
        ])
    };

    // ---- generated fallbacks (deterministic, no random source) ---------------------------------------------
    function canvas(w, h) {
        const doc = root.document;
        if (!doc || typeof doc.createElement !== 'function') return null;
        const c = doc.createElement('canvas');
        c.width = w;
        c.height = h;
        return c;
    }

    function lcg(seed) {
        let s = (seed >>> 0) || 1;
        return function () {
            s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
            return s / 4294967296;
        };
    }

    function hexRgb(hex) {
        const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
        const n = m ? parseInt(m[1], 16) : 0xffffff;
        return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    }

    function rgba(c, a) {
        return 'rgba(' + Math.round(c[0]) + ',' + Math.round(c[1]) + ',' + Math.round(c[2]) + ',' + Math.max(0, Math.min(1, a)).toFixed(3) + ')';
    }

    function radial(g, cx, cy, r, c, stops) {
        const gr = g.createRadialGradient(cx, cy, 0, cx, cy, r);
        for (let i = 0; i < stops.length; i++) gr.addColorStop(stops[i][0], rgba(c, stops[i][1]));
        g.fillStyle = gr;
        g.fillRect(cx - r, cy - r, r * 2, r * 2);
    }

    function puff(g, cx, cy, seed) {
        const rnd = lcg(seed);
        for (let i = 0; i < 26; i++) {
            const a = rnd() * Math.PI * 2;
            const d = rnd() * 30;
            const r = 14 + rnd() * 22;
            const v = 120 + rnd() * 90;
            radial(g, cx + Math.cos(a) * d, cy + Math.sin(a) * d, r, [v, v, v * 0.97], [[0, 0.22], [0.6, 0.12], [1, 0]]);
        }
    }

    function ringStroke(g, cx, cy, r, w, c, a) {
        g.lineWidth = w;
        g.strokeStyle = rgba(c, a);
        g.beginPath();
        g.arc(cx, cy, r, 0, Math.PI * 2);
        g.stroke();
    }

    /* Frame order is ST.art.FX: spark, streak, glow, shieldArc, impact, smokeA, smokeB, warp, flare. */
    function fallbackParticles() {
        const cv = canvas(384, 384);
        const g = cv && cv.getContext && cv.getContext('2d');
        if (!g) return null;
        const W = [255, 255, 255];
        const cell = 128;
        for (let i = 0; i < 9; i++) {
            const cx = (i % 3) * cell + cell / 2;
            const cy = Math.floor(i / 3) * cell + cell / 2;
            g.save();
            g.beginPath();
            g.rect(cx - cell / 2, cy - cell / 2, cell, cell);
            g.clip();
            if (i === 0) {
                radial(g, cx, cy, 30, W, [[0, 1], [0.35, 0.9], [1, 0]]);
            } else if (i === 1) {
                g.save();
                g.translate(cx, cy);
                g.scale(1, 0.1);
                radial(g, 0, 0, 62, W, [[0, 1], [0.25, 0.7], [1, 0]]);
                g.restore();
            } else if (i === 2) {
                radial(g, cx, cy, 62, W, [[0, 0.95], [0.3, 0.45], [0.65, 0.12], [1, 0]]);
            } else if (i === 3) {
                ringStroke(g, cx, cy, 44, 5, W, 0.9);
                ringStroke(g, cx, cy, 44, 12, W, 0.25);
            } else if (i === 4) {
                g.fillStyle = rgba(W, 0.95);
                for (let k = 0; k < 4; k++) {
                    g.save();
                    g.translate(cx, cy);
                    g.rotate(k * Math.PI / 2);
                    g.beginPath();
                    g.moveTo(0, -60);
                    g.lineTo(5, -5);
                    g.lineTo(-5, -5);
                    g.closePath();
                    g.fill();
                    g.restore();
                }
                radial(g, cx, cy, 16, W, [[0, 1], [1, 0]]);
            } else if (i === 5) {
                puff(g, cx, cy, 2);
            } else if (i === 6) {
                puff(g, cx, cy, 3);
            } else if (i === 7) {
                radial(g, cx, cy, 62, W, [[0, 0.5], [0.4, 0.2], [1, 0]]);
                radial(g, cx, cy, 24, W, [[0, 1], [0.7, 0.95], [1, 0]]);
            } else {
                ringStroke(g, cx, cy, 40, 14, W, 0.85);
                ringStroke(g, cx, cy, 40, 30, W, 0.18);
            }
            g.restore();
        }
        return cv;
    }

    /* 16 frames, 4 x 4 cells of 128 px: white core, palette.c, smoke grey; alpha 1 - t^1.5. */
    function fallbackFlipbook(sheetId, palette) {
        const cv = canvas(512, 512);
        const g = cv && cv.getContext && cv.getContext('2d');
        if (!g) return null;
        const hot = [255, 255, 255];
        const mid = hexRgb(palette && palette.c);
        const smoke = [58, 54, 50];
        const second = sheetId === 'fx-explosion-b';
        for (let i = 0; i < 16; i++) {
            const t = i / 15;
            const cx = (i % 4) * 128 + 64;
            const cy = Math.floor(i / 4) * 128 + 64;
            const r = (0.15 + 0.8 * t) * 64;
            let col;
            if (t < 0.2) col = hot;
            else if (t < 0.6) col = [0, 1, 2].map(function (k) { return hot[k] + (mid[k] - hot[k]) * ((t - 0.2) / 0.4); });
            else col = [0, 1, 2].map(function (k) { return mid[k] + (smoke[k] - mid[k]) * ((t - 0.6) / 0.4); });
            const a = 1 - Math.pow(t, 1.5);
            g.save();
            g.beginPath();
            g.rect(cx - 64, cy - 64, 128, 128);
            g.clip();
            radial(g, cx, cy, r, col, [[0, a], [0.55, a * 0.65], [1, 0]]);
            if (second) {
                const t2 = Math.max(0, t - 0.12);
                const r2 = (0.15 + 0.8 * t2) * 64 * 0.7;
                ringStroke(g, cx, cy, r2, 4 + 6 * t2, col, a * 0.8);
            }
            g.restore();
        }
        return cv;
    }

    parts.fxShaders = {
        NOISE: NOISE, axial: axial, flipbook: flipbook, shell: shell, ring: ring, points: points,
        fallbackParticles: fallbackParticles, fallbackFlipbook: fallbackFlipbook
    };
})(typeof window !== 'undefined' ? window : globalThis);
