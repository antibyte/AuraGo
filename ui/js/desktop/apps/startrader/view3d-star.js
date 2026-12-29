/* StarTrader view3d-star: the star's face and corona: boiling cells, spots by class, prominences on the rim, slow streamers; and the
   dust of the asteroid belt that it lights. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    function T3() { return root.AuraDriftThree || null; }

    /* The star's disc is a quad that always faces the camera (a sphere would stretch into an ellipse at the edge of a wide
       picture). The quad is DISC_Q times as wide as the disc, so the corona is drawn in the same shader. Every value stays below
       the bloom threshold of 1, or the bloom would wash the ships in front of the star white. */
    const DISC_Q = 3.4;
    /* Surface by class. deep: the colour of the lanes and the limb, hot: the hottest cells (linear). spot: share of spots.
       thread: glowing threads against cells (cool stars boil in big threads, hot ones in fine cells). gold: how much of the deep
       colour the whole face carries. rough: contrast of the pattern. */
    const FACE = {
        o: { deep: [0.09, 0.22, 0.95], hot: [0.86, 0.93, 1.0], spot: 0, thread: 0.12, gold: 0.35, rough: 0.9 },
        b: { deep: [0.14, 0.29, 0.97], hot: [0.90, 0.95, 1.0], spot: 0, thread: 0.10, gold: 0.35, rough: 0.9 },
        a: { deep: [0.32, 0.48, 0.98], hot: [0.95, 0.98, 1.0], spot: 0, thread: 0.12, gold: 0.35, rough: 0.9 },
        f: { deep: [0.92, 0.52, 0.13], hot: [1.0, 0.97, 0.80], spot: 0.4, thread: 0.10, gold: 0.62, rough: 1 },
        g: { deep: [0.90, 0.34, 0.022], hot: [1.0, 0.88, 0.46], spot: 0.7, thread: 0.12, gold: 0.76, rough: 1 },
        k: { deep: [0.74, 0.17, 0.02], hot: [1.0, 0.80, 0.42], spot: 0.8, thread: 0.55, gold: 0.35, rough: 1 },
        m: { deep: [0.40, 0.040, 0.007], hot: [1.0, 0.60, 0.22], spot: 1, thread: 0.85, gold: 0.35, rough: 1 },
        wd: { deep: [0.46, 0.62, 0.98], hot: [0.96, 0.98, 1.0], spot: 0, thread: 0.10, gold: 0.35, rough: 0.6 },
        ns: { deep: [0.12, 0.50, 0.95], hot: [0.86, 0.97, 1.0], spot: 0, thread: 0.10, gold: 0.35, rough: 0.7 }
    };

    /* Prominences: a few glowing loops of gas that stand on the rim, grow, sway and sink again (each has its own clock). */
    const ARCHES = [
        '  if (uOct > 0.5 && uSpot > 0.0 && x < 0.45 && r > 0.9) {',
        '    float wob = ((s2 - 0.5) * 0.10 + (s3 - 0.5) * 0.03) * smoothstep(0.0, 0.10, x); float rag = vn(vec3(p * 13.0, 0.12 * t) + uSeed);',
        '    for (int i = 0; i < 5; i++) {',
        '      float k = float(i) + uSeed.x; float cyc = t / (60.0 + 35.0 * hh(k + 3.0)) + hh(k + 9.0); float life = fract(cyc);',
        '      float at = hh(k * 1.7 + floor(cyc) * 5.3); float d = fract(ang - at + 0.5) - 0.5;',
        '      float grow = sin(3.1415927 * life); float hgt = (0.09 + 0.22 * hh(k + 5.0)) * grow; float wid = 0.06 + 0.10 * hh(k + 7.0);',
        '      vec2 e = vec2((d * 6.2831853 + wob) / wid, (r - 0.97 + 0.5 * wob) / max(hgt, 0.004));',
        '      float el = length(e); float w = 0.09 + 0.17 * rag; float foot = 1.0 - smoothstep(0.0, 0.75, e.y);',
        '      float offset = (el - 0.90) / w;',
        '      float ring = exp(-offset * offset) * (0.40 + 0.75 * rag + 0.45 * foot) + 0.30 * exp(-pow(el / 0.80, 2.0)) * (0.3 + rag);',
        '      ring *= grow * smoothstep(-0.02, 0.012, r - 1.0) * (0.5 + 0.5 * uSpot);',
        '      corCol = mix(corCol, mix(limb, uDeep, 0.30 + 0.45 * smoothstep(0.2, 1.0, e.y)), clamp(1.2 * ring, 0.0, 0.92)); cor = max(cor, 0.80 * ring);',
        '    }',
        '  }'
    ].join('\n');

    const DISC_VERT = 'varying vec2 vUv;\nvoid main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
    /* uCam turns the picture plane into world space, so the face stays put while the camera moves around the star. Two noise
       fields that nearly cancel leave a net of thin dark lanes between bright cells; slow big cells push the small ones about. */
    const DISC_FRAG = [
        'uniform vec3 uColor; uniform vec3 uDeep; uniform vec3 uHot; uniform vec3 uSeed; uniform float uDisc; uniform float uTime; uniform float uOct;',
        'uniform float uSpot; uniform float uThread; uniform float uGold; uniform float uRough; uniform mat3 uCam; varying vec2 vUv;',
        '//NOISE',
        'float hh(float n) { return fract(sin(n * 12.9898) * 43758.5453); }',
        'float pn(float x, float n) { float i = floor(x); float f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(hh(floor(mod(i + 0.5, n))), hh(floor(mod(i + 1.5, n))), f); }',
        'const mat3 rz = mat3(0.00, 0.80, 0.60, -0.80, 0.36, -0.48, -0.60, -0.48, 0.64);',
        'float cells(vec3 q) { return smoothstep(0.0, 0.34, abs(vn(q) - vn(q.yzx + 31.4))); }',
        // granules of a hot star: every cell has a bright middle that wanders on its own clock, dark lanes stay between them
        'float gran(vec3 q, float t) {',
        '  vec3 b = floor(q - 0.5); float a = 0.0;',
        '  for (int i = 0; i < 8; i++) {',
        '    vec3 c = floor(b + vec3(mod(float(i), 2.0), mod(floor(float(i) * 0.5), 2.0), floor(float(i) * 0.25)) + 0.5); float h = h31(c);',
        '    vec3 d = c + 0.5 + 0.33 * sin(6.2831853 * vec3(h, fract(h * 57.31), fract(h * 113.7)) + t * (0.7 + 0.6 * h)) - q; a += exp(-13.0 * dot(d, d)) * (0.55 + 0.9 * fract(h * 31.7));',
        '  }',
        '  return 1.0 - smoothstep(0.07, 0.36, -log(a + 0.0002) / 13.0);',
        '}',
        'void main() {',
        '  vec2 p = (vUv * 2.0 - 1.0) / uDisc;',
        '  float r = length(p);',
        '  float fw = length(fwidth(p));',
        '  if (r > 1.0 / uDisc) discard;',
        '  float t = uTime;',
        '  float mu = sqrt(max(0.0, 1.0 - r * r));',
        '  float lum = dot(uColor, vec3(0.2126, 0.7152, 0.0722));',
        '  float temp = clamp(1.0 - uColor.b, 0.0, 1.0);',
        '  vec3 limb = max(mix(vec3(lum), uColor, 1.0 + temp), vec3(0.0)) * vec3(1.0, 1.0 - 0.35 * temp, 1.0 - 0.5 * temp);',
        '  limb = mix(limb, uDeep, uGold);',
        '  float heat = 1.0 - temp;',
        '  vec3 disc = vec3(0.0);',
        '  if (r < 1.04) {',
        '    vec3 s = uCam * vec3(p, mu);',
        '    float ca = cos(0.012 * t); float sa = sin(0.012 * t);',
        '    s.xz = mat2(ca, sa, -sa, ca) * s.xz;',
        '    vec3 q = s * 2.7 + uSeed;',
        '    vec3 wv = vec3(vn(q + vec3(0.0, 0.031 * t, 0.0)), vn(q + vec3(17.3, 0.0, 0.026 * t)), vn(q + vec3(0.028 * t, 5.1, 9.7))) - 0.5;',
        '    vec3 wq = wv * mix(0.30, 1.0, smoothstep(0.1, 0.6, uThread)); float fz = mix(1.55, 1.0, smoothstep(0.1, 0.6, uThread));',
        '    float flow = vn(s * 4.3 + 1.8 * wv + uSeed.yzx - vec3(0.0, 0.03 * t, 0.0));',
        '    bool hotStar = uThread < 0.4;',
        '    vec3 q1 = s * 10.0 * fz + 3.4 * wq + uSeed.zxy + vec3(0.0, 0.085 * t, 0.0);',
        '    float g1 = hotStar ? gran(s * 12.0 + 3.2 * wv + 0.9 * flow + uSeed.zxy, 0.30 * t) : cells(q1);',
        '    float th = 1.0 - abs(2.0 * vn(s * 7.0 + 4.6 * wv + uSeed + vec3(0.06 * t, 0.0, 0.0)) - 1.0);',
        '    th = th * th * th;',
        '    float w2 = uOct > 0.5 ? 1.0 - smoothstep(0.3, 0.9, fw * 30.0 * fz) : 0.0;',
        '    float w3 = uOct > 1.5 ? 1.0 - smoothstep(0.3, 0.9, fw * 74.0 * fz) : 0.0;',
        '    float g2 = 0.62; float g3 = 0.5;',
        '    if (w2 > 0.0) g2 = mix(0.62, hotStar ? gran(rz * s * 29.0 + 5.0 * wv + 2.2 * flow + 0.5 * g1, 0.55 * t) : cells(rz * s * 27.0 * fz + 5.0 * wq + 1.4 * g1 - vec3(0.0, 0.0, 0.16 * t)), w2);',
        '    if (w3 > 0.0) g3 = mix(0.5, vn(rz * s * 74.0 * fz + (hotStar ? 0.8 : 6.0) * g2 + vec3(0.3 * t, 0.0, 0.0)), w3);',
        '    float cel = hotStar ? 0.16 + 0.42 * g1 + 0.40 * g2 : 0.55 * g1 + 0.45 * g2;',
        '    float v = mix(cel, 0.25 * cel + 0.95 * th + 0.12, uThread) + 0.55 * (flow - 0.5) + 0.26 * (g3 - 0.5);',
        '    v = mix(0.60, v, uRough);',
        '    float belt = 1.0 - smoothstep(0.34, 0.62, abs(s.y));',
        '    float sp = 0.68 * vn(s * 3.7 + 1.5 * wv + uSeed.zxy) + 0.32 * vn(rz * s * 9.1 + 2.2 * wv + uSeed) + 0.07 * (g2 - 0.62) + 0.05 * (th - 0.4);',
        '    float pen = smoothstep(0.63, 0.695, sp) * belt * uSpot; float umb = smoothstep(0.685, 0.745, sp) * belt * uSpot;',
        '    v += 0.30 * smoothstep(0.53, 0.63, sp) * (1.0 - pen) * belt * uSpot;',
        '    v = v * (1.0 - 0.35 * pen) - 0.55 * umb;',
        '    v = clamp(v * (0.62 + 0.46 * pow(mu, 0.6)), 0.0, 1.2);',
        '    disc = mix(uDeep, limb, smoothstep(0.02, 0.50, v)) * (0.74 + 0.26 * pow(mu, 0.7));',
        '    disc = mix(disc, uHot * 0.95, smoothstep(0.44, 1.22, v) * (0.30 + 0.70 * mu) * (1.0 - umb));',
        '    disc = mix(disc, vec3(1.0, 0.97, 0.9) * 0.96, heat * pow(mu, 2.0) * 0.22 * smoothstep(0.4, 1.0, v));',
        '    disc *= 1.0 - umb * (0.62 - 0.40 * g2);',
        '  }',
        '  vec2 dir = p / max(r, 0.0001);',
        '  float ang = atan(p.y, p.x) / 6.2831853 + 0.5;',
        '  float x = max(r - 1.0, 0.0);',
        '  float s1 = vn(vec3(dir * 2.1, 0.5 * x - 0.02 * t) + uSeed);',
        '  float s2 = vn(vec3(dir * 7.0, 0.9 * x - 0.05 * t) + uSeed.zxy);',
        '  float s3 = pn(ang * 83.0 + 0.6 * s2, 83.0);',
        '  float st = 0.50 * s1 + 0.32 * s2 + 0.18 * s3;',
        '  float ray = smoothstep(0.34, 0.82, st); ray *= ray;',
        '  float fine = 0.65 + 0.7 * pn(ang * 210.0 + 1.5 * s2 - 0.1 * t, 210.0);',
        '  float cor = 0.60 * exp(-x * 13.0 / fine) + 0.24 * exp(-x * 4.6) + 0.52 * exp(-x * 2.3) * ray;',
        '  cor *= 1.0 - smoothstep(0.35, 1.0, x / (1.0 / uDisc - 1.0));',
        '  vec3 corCol = mix(limb * 0.92, vec3(1.0, 0.95, 0.85), 0.25 * heat);',
        '  corCol = mix(corCol, limb, clamp(1.6 * x, 0.0, 1.0));',
        ARCHES,
        '  float edge = 1.0 - smoothstep(0.93, 1.03, r);',
        '  float glow = clamp(cor, 0.0, 1.0) * (1.0 - edge);',
        '  glow *= 1.0 + 0.05 * (hh(dot(gl_FragCoord.xy, vec2(0.7117, 0.3931))) - 0.5);',
        '  gl_FragColor = vec4(min(disc * edge + corCol * glow, vec3(0.97)), max(edge, 0.45 * glow));',
        '  #include <tonemapping_fragment>',
        '  #include <colorspace_fragment>',
        '}'
    ].join('\n');
    /* The noise is shared with the planets; it is read when a material is built, not when this file loads. */
    function withNoise(src) {
        return src.replace('//NOISE', ST.view3dPlanetShaders.NOISE);
    }

    /* The mesh of a star, without a system yet (see dress). It is kept from system to system: its program is linked once, behind
       the first loading card, and an arrival never waits for it. own() keeps geometry and material for the caller's dispose. */
    function body(own) {
        const t3 = T3();
        const v3 = function () { return { value: new t3.Vector3() }; };
        const mat = own(new t3.ShaderMaterial({
            uniforms: {
                uColor: v3(), uDeep: v3(), uHot: v3(), uSeed: v3(), uDisc: { value: 1 / DISC_Q }, uTime: { value: 0 }, uOct: { value: 1 },
                uSpot: { value: 0 }, uThread: { value: 0 }, uGold: { value: 0 }, uRough: { value: 1 }, uCam: { value: new t3.Matrix3() }
            },
            vertexShader: DISC_VERT, fragmentShader: withNoise(DISC_FRAG), depthWrite: false, transparent: true, premultipliedAlpha: true
        }));
        const m = new t3.Mesh(own(new t3.PlaneGeometry(2, 2)), mat);
        m.frustumCulled = false;
        m.userData.rot = new t3.Matrix4();
        m.userData.turn = 1;
        return m;
    }
    /* The star of a system: o = { radius, color: hex, cls, seed: [x, y, z], turn: +1 or -1 }. */
    function dress(mesh, o) {
        const u = mesh.material.uniforms, c = new (T3().Color)(o.color), f = FACE[String(o.cls || 'g').toLowerCase()] || FACE.g;
        u.uColor.value.set(c.r, c.g, c.b);
        u.uDeep.value.fromArray(f.deep);
        u.uHot.value.fromArray(f.hot);
        u.uSeed.value.fromArray(o.seed);
        u.uSpot.value = f.spot;
        u.uThread.value = f.thread;
        u.uGold.value = f.gold;
        u.uRough.value = f.rough;
        mesh.scale.setScalar(o.radius * DISC_Q);
        mesh.userData.turn = o.turn;
    }

    /* Once a frame, after the camera moved: the quad faces the camera; reduced motion holds the clock. */
    function tick(mesh, cam, time, oct, reduced) {
        const u = mesh.material.uniforms;
        mesh.quaternion.copy(cam.quaternion);
        u.uCam.value.setFromMatrix4(mesh.userData.rot.makeRotationFromQuaternion(cam.quaternion));
        u.uTime.value = reduced ? 40 : 40 + time * mesh.userData.turn;
        u.uOct.value = oct;
    }

    /* The belt: flat sheets of dust under the flight plane and soft upright curtains that give it body when it is seen edge on
       (far ones are drawn taller, or the other side of the ring would shrink to a line).
       The noise is stretched along the orbit; looking towards the star the dust lights up. vK.x: 0 sheet, 1 curtain; vK.y: layer. */
    const BELT_Y = [-230, -140, -330];
    const BELT_MID = -210, BELT_H = 640;
    const BELT_VERT = [
        'uniform vec3 uEye; attribute vec2 aKind; varying vec3 vW; varying vec2 vK; varying float vH;',
        'void main() {',
        '  vW = position; vK = aKind; vH = (position.y - (BELT_MID)) / BELT_H;',
        '  if (aKind.x > 0.5) vW.y = BELT_MID + vH * max(BELT_H, 0.11 * distance(position.xz, uEye.xz));',
        '  gl_Position = projectionMatrix * modelViewMatrix * vec4(vW, 1.0);',
        '}'
    ].join('\n').replace(/BELT_MID/g, BELT_MID + '.0').replace(/BELT_H/g, BELT_H + '.0');
    const BELT_FRAG = [
        'uniform vec3 uEye; uniform vec3 uDust; uniform vec3 uSunCol; uniform float uSunY; uniform float uR0; uniform float uR1; uniform float uOct;',
        'varying vec3 vW; varying vec2 vK; varying float vH;',
        '//NOISE',
        'void main() {',
        '  float rad = length(vW.xz); vec2 c = vW.xz / rad; float t = (rad - uR0) / (uR1 - uR0);',
        '  vec3 e = vW - uEye; float dist = length(e); vec3 v = e / dist;',
        '  float rr = rad + 420.0 * (vn(vec3(c * uR1 / 2300.0, vK.y * 3.7)) - 0.5); float across = mix(rr, vH * 900.0, vK.x);',
        '  vec2 o = c * uR1 / mix(1.0, max(1.0, uR1 / 3000.0), vK.x);',          // along the orbit; the tall far side is stretched both ways
        '  float d = 0.55 * vn(vec3(o.x / 1500.0, across / 360.0 + vK.y * 7.1, o.y / 1500.0));',
        '  d += 0.30 * vn(vec3(o.x / 540.0, across / 135.0 + vK.y * 3.3, o.y / 540.0) + 5.0);',
        '  d += 0.15 * (uOct > 0.5 ? vn(vec3(o.x / 190.0, across / 52.0, o.y / 190.0) + 11.0) : 0.5);',
        '  float big = vn(vec3(c.x * uR1 / 4200.0, vK.y * 2.3, c.y * uR1 / 4200.0) + 21.0);',
        '  float a;',
        '  if (vK.x < 0.5) {',
        '    float edge = smoothstep(0.0, 0.34, t) * smoothstep(0.0, 0.34, 1.0 - t);',
        '    a = 0.52 * edge * smoothstep(0.28, 0.72, d) * smoothstep(170.0, 1300.0, dist) * smoothstep(0.02, 0.16, abs(v.y));',
        '  } else {',
        '    float face = abs(dot(v.xz, c)); face *= face;',                       // 0 where the ring turns away: it thins out there, no blunt end
        '    float h = vH + 0.50 * (big - 0.5); float thick = mix(0.55, 1.0, vn(vec3(c.x * uR1 / 2600.0, vK.y, c.y * uR1 / 2600.0))) * mix(0.4, 1.0, face);',
        '    a = 0.14 * exp(-4.2 * h * h / (thick * thick)) * (1.0 - smoothstep(0.5, 0.95, abs(vH))) * smoothstep(0.22, 0.74, d) * smoothstep(1300.0, 6000.0, dist);',
        '    a *= smoothstep(0.0, 0.9, face) * face;',
        '  }',
        '  float back = pow(max(dot(v, normalize(vec3(0.0, uSunY, 0.0) - uEye)), 0.0), 7.0);',
        '  vec3 col = uDust * vec3(1.0, 0.92, 0.82) * (0.40 + 0.75 * d) + mix(uDust * 2.2, uSunCol, 0.35) * back * (0.08 + 0.30 * d);',
        '  a *= 0.35 + 1.1 * smoothstep(0.25, 0.75, big);',
        '  gl_FragColor = vec4(col, clamp(a * (1.0 + 0.8 * back), 0.0, 0.6));',
        '  #include <tonemapping_fragment>',
        '  #include <colorspace_fragment>',
        '}'
    ].join('\n');
    /* Grains near the camera: a box of points that wraps around the eye, seen only between the belt's edges; they fade long before
       they could line up into a row of dots. */
    const GRAIN_BOX = 4000;
    const GRAIN_VERT = [
        'uniform vec3 uEye; uniform float uR0; uniform float uR1; uniform float uDpr; attribute float aPhase; varying float vA;',
        'void main() {',
        '  vec3 p = position; p.xz = mod(position.xz * GRAIN_BOX - uEye.xz, GRAIN_BOX) - 0.5 * GRAIN_BOX + uEye.xz;',
        '  float t = (length(p.xz) - uR0) / (uR1 - uR0); float dist = distance(p, uEye);',
        '  vA = smoothstep(-0.12, 0.25, t) * smoothstep(-0.12, 0.25, 1.0 - t) * (1.0 - smoothstep(0.22, 0.48, dist / GRAIN_BOX)) * (0.45 + 0.55 * aPhase);',
        '  gl_PointSize = clamp((0.8 + 1.8 * aPhase * aPhase) * 1500.0 / dist, 1.2, 4.2) * uDpr;',
        '  gl_Position = vA > 0.01 ? projectionMatrix * modelViewMatrix * vec4(p, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);',
        '}'
    ].join('\n').replace(/GRAIN_BOX/g, GRAIN_BOX + '.0');
    const GRAIN_FRAG = [
        'uniform vec3 uDust; varying float vA;',
        'void main() {',
        '  float d = length(gl_PointCoord - 0.5) * 2.0;',
        '  gl_FragColor = vec4(min(uDust * 3.4, vec3(0.9)), vA * (1.0 - smoothstep(0.3, 1.0, d)));',
        '  #include <tonemapping_fragment>',
        '  #include <colorspace_fragment>',
        '}'
    ].join('\n');

    /* The materials of the belt; like the star's they are kept from system to system. */
    function beltMats(own) {
        const t3 = T3();
        const v3 = function () { return { value: new t3.Vector3() }; };
        const u = { uEye: v3(), uDust: v3(), uSunCol: v3(), uSunY: { value: 0 }, uR0: { value: 0 }, uR1: { value: 1 }, uOct: { value: 0 }, uDpr: { value: 1 } };
        return {
            u: u,
            sheets: own(new t3.ShaderMaterial({
                uniforms: u, vertexShader: BELT_VERT, fragmentShader: withNoise(BELT_FRAG), transparent: true, depthWrite: false, side: t3.DoubleSide
            })),
            grains: own(new t3.ShaderMaterial({ uniforms: u, vertexShader: GRAIN_VERT, fragmentShader: GRAIN_FRAG, transparent: true, depthWrite: false }))
        };
    }

    /* The dust of a belt in coordinates around the star: sheets and curtains in one mesh, the grains as points. mats: beltMats();
       o: { r0, r1, sheets, grains (how many), oct, dust, light (hex), sunY (height of the star), rng }. The caller adds both objects
       to its scene and frees their geometries. */
    function belt(own, mats, o) {
        const t3 = T3();
        const r0 = o.r0, r1 = o.r1, SEG = 160;
        const pos = [], kind = [], idx = [];
        const strip = function (at, k, layer) {          // two rings of points joined to a band: at(j) -> [radius, height]
            const first = pos.length / 3;
            for (let i = 0; i <= SEG; i++) {
                const a = i / SEG * Math.PI * 2;
                for (let j = 0; j < 2; j++) {
                    const p = at(j);
                    pos.push(Math.cos(a) * p[0], p[1], Math.sin(a) * p[0]);
                    kind.push(k, layer);
                }
                const n = first + i * 2;
                if (i < SEG) idx.push(n, n + 1, n + 2, n + 1, n + 3, n + 2);
            }
        };
        const sheets = Math.max(1, Math.min(BELT_Y.length, o.sheets));
        for (let i = 0; i < sheets; i++) strip(function (j) { return [j ? r1 : r0, BELT_Y[i]]; }, 0, i + 1);
        (sheets > 1 ? [0.28, 0.72] : [0.5]).forEach(function (f, i) {
            strip(function (j) { return [r0 + (r1 - r0) * f, BELT_MID + (j ? BELT_H : -BELT_H)]; }, 1, i + 4);
        });
        const u = mats.u, d = new t3.Color(o.dust), l = new t3.Color(o.light);
        u.uDust.value.set(d.r, d.g, d.b);
        u.uSunCol.value.set(l.r, l.g, l.b);
        u.uSunY.value = o.sunY;
        u.uR0.value = r0;
        u.uR1.value = r1;
        u.uOct.value = o.oct;
        const geo = own(new t3.BufferGeometry());
        geo.setAttribute('position', new t3.BufferAttribute(new Float32Array(pos), 3));
        geo.setAttribute('aKind', new t3.BufferAttribute(new Float32Array(kind), 2));
        geo.setIndex(idx);
        const mesh = new t3.Mesh(geo, mats.sheets);
        const n = Math.max(1, o.grains);
        const gp = new Float32Array(n * 3), ph = new Float32Array(n);
        for (let i = 0; i < n; i++) {
            gp[i * 3] = o.rng.next();
            gp[i * 3 + 1] = -30 - 400 * (0.5 * o.rng.next() + 0.5 * o.rng.next());
            gp[i * 3 + 2] = o.rng.next();
            ph[i] = o.rng.next();
        }
        const gg = own(new t3.BufferGeometry());
        gg.setAttribute('position', new t3.BufferAttribute(gp, 3));
        gg.setAttribute('aPhase', new t3.BufferAttribute(ph, 1));
        const grains = new t3.Points(gg, mats.grains);
        [mesh, grains].forEach(function (m) {
            m.frustumCulled = false;
            m.renderOrder = 2;           // over the star's disc and corona, which lie behind the near side of the belt
        });
        return { sheets: mesh, grains: grains, u: u, r0: r0, r1: r1 };
    }

    /* Once a frame, after the sheets were placed: the eye in the belt's own coordinates; no grains far away from the belt. */
    function beltTick(b, cam, dpr) {
        const eye = b.u.uEye.value.copy(cam.position).sub(b.sheets.position);
        const rad = Math.hypot(eye.x, eye.z);
        b.grains.position.copy(b.sheets.position);
        b.grains.visible = rad > b.r0 - GRAIN_BOX / 2 && rad < b.r1 + GRAIN_BOX / 2;
        b.u.uDpr.value = dpr;
    }

    ST.view3dStar = { DISC_Q: DISC_Q, FACE: FACE, body: body, dress: dress, tick: tick, beltMats: beltMats, belt: belt, beltTick: beltTick };
})(typeof window !== 'undefined' ? window : globalThis);
