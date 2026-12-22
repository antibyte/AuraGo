/* Aura Drift - wet road: wetness, puddles, rain ripples, neon reflections and the per biome road dressing.
 *
 * AD.createWetRoad(three, track, look, q) -> { patch(mat, kind), update(race, reduced), setQuality(q),
 *                                              setWetness(w), puddleCanvas(), dispose() }
 *   patch() hooks a road material (it must carry map, the detail layer of AD.groundDetail and the attributes
 *   aRd = (lateral m, distance along the track m, half width m) and aRn = road normal x, z).
 *   All noise is one tileable texture; the shader allocates nothing and update() writes into fixed arrays.
 *   The mirror strength m goes into the alpha of the beauty target as 1 - m (read by the SSR pass in
 *   aura-drift-post.js). Lamp streaks and the reflected neon lines of the walls are analytic, so medium and low
 *   (no SSR) still get a wet street; with SSR they only fill what the screen cannot show. */
(function () {
    'use strict';
    const AD = window.AuraDriftCore;
    const clamp = AD.clamp;
    const SIZE = 512, LAMPS = 6;

    /* ---- tileable noise: r broad, g medium, b fine grain, a distance to the nearest crack --------------- */
    let pixels = null;
    function noisePixels() {
        if (pixels) return pixels;
        const rng = AD.rng(0x57e7);
        const lattice = n => Float32Array.from({ length: n * n }, () => rng());
        const value = (lat, n, x, y) => {
            const gx = x * n / SIZE, gy = y * n / SIZE;
            let fx = gx - Math.floor(gx), fy = gy - Math.floor(gy);
            const ix = (Math.floor(gx) % n + n) % n, iy = (Math.floor(gy) % n + n) % n, x1 = (ix + 1) % n, y1 = (iy + 1) % n;
            fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
            const a = lat[iy * n + ix], b = lat[iy * n + x1], c = lat[y1 * n + ix], d = lat[y1 * n + x1];
            return a + (b - a) * fx + (c - a + (a - b - c + d) * fx) * fy;
        };
        const l4 = lattice(4), l8 = lattice(8), l16 = lattice(16), l32 = lattice(32), l64 = lattice(64), l128 = lattice(128);
        const CELLS = 9, pts = Float32Array.from({ length: CELLS * CELLS * 2 }, () => rng()), cs = SIZE / CELLS;
        const wrap = i => (i % CELLS + CELLS) % CELLS;
        const out = new Uint8Array(SIZE * SIZE * 4);
        for (let y = 0; y < SIZE; y++) {
            for (let x = 0; x < SIZE; x++) {
                const q = (y * SIZE + x) * 4;
                const lo = value(l4, 4, x, y) * .55 + value(l8, 8, x, y) * .28 + value(l16, 16, x, y) * .17;
                const mid = value(l16, 16, x, y) * .2 + value(l32, 32, x, y) * .45 + value(l64, 64, x, y) * .35;
                const fine = value(l128, 128, x, y) * .55 + rng() * .45;
                /* warped voronoi: F2 - F1 is zero on the cell borders */
                const wx = x + (value(l32, 32, x, y) - .5) * 26, wy = y + (value(l64, 64, y, x) - .5) * 26;
                const cx = Math.floor(wx / cs), cy = Math.floor(wy / cs);
                let f1 = 1e9, f2 = 1e9;
                for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
                    const k = (wrap(cy + j) * CELLS + wrap(cx + i)) * 2;
                    const d = Math.hypot((cx + i + pts[k]) * cs - wx, (cy + j + pts[k + 1]) * cs - wy);
                    if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d;
                }
                out[q] = clamp((lo - .5) * 1.7 + .5, 0, 1) * 255;
                out[q + 1] = clamp((mid - .5) * 1.7 + .5, 0, 1) * 255;
                out[q + 2] = fine * 255;
                out[q + 3] = clamp((f2 - f1) / 12, 0, 1) * 255;
            }
        }
        pixels = out;
        return out;
    }
    AD.wetNoise = function (T) {
        const t = new T.DataTexture(noisePixels(), SIZE, SIZE, T.RGBAFormat, T.UnsignedByteType);
        t.wrapS = t.wrapT = T.RepeatWrapping;
        t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true;
        t.anisotropy = 4; t.needsUpdate = true;
        return t;
    };

    /* ---- shader ------------------------------------------------------------------------------------------ */
    const VERT_DECL = 'attribute vec3 aRd; attribute vec2 aRn; varying vec3 vAwRd; varying vec2 vAwRn;\n';
    const VERT_SET = 'vAwRd = aRd; vAwRn = aRn;\n';
    const DECL = `
uniform sampler2D uAwTex;
uniform float uAwWet, uAwRain, uAwTime, uAwFall, uAwPaint, uAwPeak, uAwRoom;
uniform vec3 uAwAccent;
uniform vec3 uAwLampP[${LAMPS}], uAwLampC[${LAMPS}];
varying vec3 vAwRd; varying vec2 vAwRn;
float awWet = 0., awPud = 0., awPaint = 0., awGrain = .5, awSheen = 0., awOil = 0.;
vec2 awHash(vec2 p){ vec3 q = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
/* gradient of one layer of expanding rings, one drop per cell */
vec2 awRings(vec2 p, float t, float salt){
  vec2 cell = floor(p), f = fract(p) - .5;
  float clock = t + awHash(cell + salt).x * 7.3, age = fract(clock);
  vec2 d = f - (awHash(cell + salt + floor(clock)) - .5) * .5;
  float r = length(d), x = clamp((r - age * .42) * 34., -3.14159, 3.14159);
  return d / max(r, .02) * sin(x) * (1. - age) * (1. - age);
}
`;
    const ALBEDO = `
{
  vec2 w = vAgW.xz;
  float lat = vAwRd.x, s = vAwRd.y, hw = max(vAwRd.z, 1.);
  float across = abs(lat) / hw;
  vec4 n1 = texture2D(uAwTex, w / 31.), n2 = texture2D(uAwTex, w / 7.3 + .37);
  float grain = texture2D(uAwTex, w / 2.3 + .71).b;
  awGrain = grain;
  float rutD = (across - .46) / .085, rut = exp(-rutD * rutD);
  float edge = smoothstep(.66, .97, across);
  awPaint = smoothstep(.16, .34, agLum(diffuseColor.rgb));
  /* dry asphalt: aggregate, worn lanes, repair patches, cracks */
  diffuseColor.rgb *= 1. + (smoothstep(.72, .9, grain) * .55 - smoothstep(.3, .12, grain) * .3) * (1. - awPaint);
  diffuseColor.rgb *= 1. - .14 * rut * (.6 + .8 * n2.g) * (1. - awPaint);
  float patchM = 0., crack = 0.;
  #ifndef AW_LITE
  float cellS = floor(s / 23.);
  vec2 h1 = awHash(vec2(cellS, 3.)), h2 = awHash(vec2(cellS, 11.));
  float seam = 0.;
  if (h1.x > .45) {
    vec2 ext = vec2(.7 + h2.x * 1.5, 1.2 + h2.y * 3.);
    vec2 d = abs(vec2(lat - (h1.y - .5) * hw * 1.5, s - (cellS + .5) * 23.)) - ext;
    float box = max(d.x, d.y) + (n2.g - .5) * .05;
    patchM = 1. - smoothstep(-.02, .02, box);
    seam = 1. - smoothstep(.02, .06, abs(box));
  }
  diffuseColor.rgb *= 1. - .2 * patchM * (1. - awPaint) - .3 * seam;
  crack = (1. - smoothstep(.02, .1, texture2D(uAwTex, w / 9.7 + .13).a)) * smoothstep(.55, .72, n1.g) * (1. - patchM);
  diffuseColor.rgb *= 1. - .45 * crack;
  #endif
  /* wetness: film, damp, puddle. Water collects in the ruts and at the edges. */
  float h = n1.r * .7 + n2.g * .3 + edge * .13 + rut * .08 - patchM * .05;
  float t = mix(1.08, .7, uAwWet);
  float on = smoothstep(.12, .35, uAwWet);
  awPud = smoothstep(t - .05, t + .09, h) * on;
  float damp = smoothstep(t - .24, t + .02, h) * on;
  float film = clamp(uAwWet * 1.25 * (.72 + .56 * n2.g), 0., 1.);
  awWet = max(film, damp);
  #ifdef AW_SHADE
  awWet = max(awWet, smoothstep(.62, .76, n1.r + edge * .14 + (n2.g - .5) * .2) * .75);
  #endif
  #if defined(AW_OIL) && !defined(AW_LITE)
  awOil = smoothstep(.66, .86, texture2D(uAwTex, w / 17. + .5).r + (n2.g - .5) * .12) * smoothstep(.1, .5, 1. - across);
  diffuseColor.rgb *= 1. - .5 * awOil * (1. - .6 * awPaint);
  #endif
  diffuseColor.rgb *= mix(1., mix(.56, .88, awPaint), awWet) * mix(1., mix(.45, .85, awPaint), awPud);
  #ifdef AW_ICE
  float ice = smoothstep(.35, .62, n1.r + (n2.g - .5) * .35);
  float white = (1. - smoothstep(0., .09, texture2D(uAwTex, w / 5.9).a)) * smoothstep(.4, .6, n2.r)
    + (1. - smoothstep(0., .06, texture2D(uAwTex, w / 17. + .4).a));
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(.72, .9, 1.12), ice * .7);
  diffuseColor.rgb += vec3(.12, .17, .22) * min(white, 1.) * ice;
  float tread = .75 + .25 * step(.5, fract(s * 2.6 + abs(across - .46) * 9.));
  float snow = smoothstep(.56, .8, n2.g * .55 + n1.g * .35 + edge * .55 - rut * .5 + .08);
  float packed = rut * smoothstep(.45, .7, n1.g) * .55 * tread;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.42, .5, .62) * (.82 + .36 * grain), max(snow * .85, packed));
  awSheen = ice * (1. - snow) * (1. - packed);
  awWet *= 1. - snow;
  #endif
  #ifdef AW_SAND
  float drift = smoothstep(.6, .9, across + (n1.r - .5) * .6 + (n2.g - .5) * .35);
  float tongue = smoothstep(.58, .76, texture2D(uAwTex, vec2(s / 19., lat / 4.5)).g) * smoothstep(.3, .8, across);
  drift = max(drift, tongue * .65);
  float ripple = .9 + .1 * sin((lat + n2.g * 1.7) * 14.);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.66, .36, .15) * ripple * (.8 + .4 * grain), drift * .95);
  awPaint *= 1. - drift;
  awSheen = -drift;
  #endif
}
#include <alphamap_fragment>`;
    const ROUGH = `
{
  roughnessFactor = mix(roughnessFactor, mix(.2, .46, awGrain), awWet);
  roughnessFactor = mix(roughnessFactor, .075, awPud);
  roughnessFactor = mix(roughnessFactor, .22, awOil * .8);
  #ifdef AW_ICE
  roughnessFactor = mix(roughnessFactor, .14 + .12 * awGrain, awSheen * .85);
  #endif
  #ifdef AW_SAND
  roughnessFactor = mix(roughnessFactor, .97, -awSheen);
  #endif
}
#include <metalnessmap_fragment>`;
    const NORMAL = `
normal = normalize(mix(normal, nonPerturbedNormal, max(awPud, awWet * .45)));
#ifndef AW_LITE
if (uAwRain > .01) {
  float rk = uAwRain * (1. - smoothstep(22., 48., length(vViewPosition))) * (awPud + .12 * awWet);
  if (rk > .004) {
    vec2 g = awRings(vAgW.xz * 1.9, uAwTime * 1.5, 0.) + awRings(vAgW.xz * 2.7 + 7.7, uAwTime * 1.9, 41.);
    normal = normalize(normal + mat3(viewMatrix) * vec3(g.x, 0., g.y) * rk * .42);
  }
}
#endif
#include <clearcoat_normal_fragment_begin>`;
    const COAT = `#include <lights_physical_fragment>
#ifdef USE_CLEARCOAT
material.clearcoat *= max(awPud, awWet * .12);
#endif`;
    const OUTPUT = `
{
  vec3 Vw = normalize(vAgW - cameraPosition);
  vec3 Nw = inverseTransformDirection(normal, viewMatrix);
  float nv = clamp(dot(-Vw, Nw), 0., 1.);
  float F = .045 + .955 * pow(1. - nv, 4.);
  float mirror = max(awPud, awWet * .5);
  #ifdef AW_ICE
  mirror = max(mirror, awSheen * .55);
  outgoingLight += vec3(.1, .2, .32) * awSheen * F;
  #endif
  #if defined(AW_LAMPS) || defined(AW_WALLS)
  if (mirror > .02) {
    vec3 R = reflect(Vw, Nw); R.y = abs(R.y) + .001;
    float rl = max(length(R.xz), .05), rough = roughnessFactor;
    vec2 az = R.xz / rl;
    float spark = mix(1., .25 + 1.5 * awGrain, clamp(rough * 2.2, 0., 1.));
    vec3 sum = vec3(0.);
    #ifdef AW_LAMPS
    for (int i = 0; i < AW_LAMPN; i++) {
      vec3 d = uAwLampP[i] - vAgW;
      float dl = max(length(d.xz), 1.);
      vec2 dn = d.xz / dl;
      if (dot(dn, az) < .5) continue;
      float side = (az.x * dn.y - az.y * dn.x) * dl / (.22 + rough * 1.5);
      float up = (R.y / rl - d.y / dl) / (.05 + rough * .75);
      sum += uAwLampC[i] * exp(-side * side - up * up) / (1. + dl * .022);
    }
    #endif
    #ifdef AW_WALLS
    /* the neon cap lines of both walls, mirrored: intersect the reflected ray with the wall plane */
    float rn = dot(R.xz, vAwRn);
    if (abs(rn) > .03) {
      float tw = ((rn > 0. ? 1. : -1.) * (vAwRd.z - .1) - vAwRd.x) / rn;
      if (tw > 0.) {
        float y = (R.y * tw - 1.07) / (.07 + rough * (.5 + tw * .16));
        sum += uAwAccent * exp(-y * y) / (1. + tw * .035);
      }
    }
    #endif
    outgoingLight += sum * spark * mirror * (.2 + .8 * F) * uAwFall;
  }
  #endif
  #ifdef AW_OIL
  outgoingLight += (.5 + .5 * cos(6.2832 * (texture2D(uAwTex, vAgW.xz / 4.1).g * 2.6 + nv * 1.7 + vec3(0., .33, .67)))) * awOil * .045 * (.3 + F);
  #endif
  /* road paint is retroreflective: it has to stay readable on a black night road */
  outgoingLight += diffuseColor.rgb * awPaint * uAwPaint;
  float peak = max(max(outgoingLight.r, outgoingLight.g), outgoingLight.b);
  /* a low sun or moon on a wet road: the highlight rises to a ceiling instead of burning out */
  if (peak > uAwPeak) outgoingLight *= (uAwPeak + uAwRoom * (1. - exp((uAwPeak - peak) * .2 / uAwRoom))) / peak;
}
#include <opaque_fragment>`;
    const ALPHA = `
{
  float m = max(awPud * .97, awWet * mix(.52, .3, awGrain));
  #ifdef AW_ICE
  m = max(m, awSheen * .42);
  #endif
  m = max(m, awOil * .35) * (1. - awPaint * .7);
  gl_FragColor.a = 1. - clamp(m, 0., .97);
}
#include <tonemapping_fragment>`;

    /* Lamp rows as aura-drift-props.js places them: start, spacing, distance from the road edge, head height. */
    const LAMP_ROWS = { metro: [26, 34, 5.6, 6.2], harbour: [30, 42, 6.4, 4.6] };
    const LAMP_COLOURS = { metro: ['#ffd9a8', '#ff58c8', '#9fc8ff', '#58e8ff'], harbour: ['#ffc27a', '#ffc27a', '#58d8ff', '#ff6aa8'] };

    AD.createWetRoad = function (T, track, look, q) {
        const biome = track.biomeId, night = !!look.night;
        const tex = AD.wetNoise(T);
        const rows = LAMP_ROWS[biome];
        const walls = biome === 'metro' || biome === 'harbour';
        const lamps = [];
        if (rows) {
            const colours = LAMP_COLOURS[biome].map(c => new T.Color(c).multiplyScalar(3.2));
            let n = 0;
            for (let s = rows[0]; s < track.length - 16; s += rows[1], n++) {
                const p = AD.pointAt(track, s);
                for (const sd of [-1, 1]) {
                    const off = sd * (p.halfWidth + rows[2]);
                    lamps.push({ pos: new T.Vector3(p.x + p.nx * off, (p.z || 0) + rows[3], p.y + p.ny * off), col: colours[(n * 2 + (sd > 0 ? 1 : 0)) % colours.length] });
                }
            }
        }
        const near = new Array(LAMPS).fill(null), dist = new Float32Array(LAMPS);
        const vecs = () => Array.from({ length: LAMPS }, () => new T.Vector3(0, -100, 0));
        const U = {
            uAwTex: { value: tex }, uAwWet: { value: 0 }, uAwRain: { value: 0 }, uAwTime: { value: 0 },
            uAwFall: { value: 1 }, uAwPaint: { value: night ? 0.16 : 0 }, uAwPeak: { value: night ? 0.8 : 1.5 }, uAwRoom: { value: night ? 0.5 : 2.2 }, uAwAccent: { value: new T.Color(track.biome.accent).multiplyScalar(1.15) },
            uAwLampP: { value: vecs() }, uAwLampC: { value: vecs() }
        };
        const defs = (biome === 'desert' ? '#define AW_SAND\n' : '') + (biome === 'industry' ? '#define AW_OIL\n' : '') +
            (biome === 'glacier' ? '#define AW_ICE\n' : '') + (biome === 'forest' || biome === 'alpine' ? '#define AW_SHADE\n' : '') +
            (walls ? '#define AW_WALLS\n' : '') + (lamps.length ? '#define AW_LAMPS\n' : '');
        /* medium and low keep the cheap version: no patches, cracks or ripples, half the lamps */
        const mats = [];
        let lite = !(q && q.casters >= 2);
        U.uAwFall.value = q && q.ssr ? 0.55 : 1;
        function setQuality(next) {
            U.uAwFall.value = next && next.ssr ? 0.55 : 1;
            const want = !(next && next.casters >= 2);
            if (want === lite) return;
            lite = want;
            for (const m of mats) m.needsUpdate = true;
        }

        function lampsAround(x, z) {
            if (!lamps.length) return;
            dist.fill(1e12); near.fill(null);
            for (let i = 0; i < lamps.length; i++) {
                const p = lamps[i].pos, d = (p.x - x) * (p.x - x) + (p.z - z) * (p.z - z);
                if (d >= dist[LAMPS - 1]) continue;
                let k = LAMPS - 1;
                while (k > 0 && dist[k - 1] > d) { dist[k] = dist[k - 1]; near[k] = near[k - 1]; k--; }
                dist[k] = d; near[k] = lamps[i];
            }
            for (let k = 0; k < LAMPS; k++) {
                if (!near[k]) continue;
                U.uAwLampP.value[k].copy(near[k].pos);
                U.uAwLampC.value[k].set(near[k].col.r, near[k].col.g, near[k].col.b);
            }
        }
        if (track.samples[0]) lampsAround(track.samples[0].x, track.samples[0].y);

        return {
            /* mat: a road material that already has the detail layer; loose surfaces stay matte. */
            patch(mat, kind) {
                if (kind === 'gravel' || kind === 'sand' || kind === 'snow') return;
                const prev = mat.onBeforeCompile, key = mat.customProgramCacheKey.bind(mat);
                mat.onBeforeCompile = function (shader, renderer) {
                    if (prev) prev.call(this, shader, renderer);
                    Object.assign(shader.uniforms, U);
                    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\n' + VERT_DECL)
                        .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + VERT_SET);
                    /* the declarations go after those of the detail layer (agLum) */
                    shader.fragmentShader = defs + (lite ? '#define AW_LITE\n#define AW_LAMPN 3\n' : '#define AW_LAMPN ' + LAMPS + '\n') + shader.fragmentShader.replace('void main() {', DECL + 'void main() {')
                        .replace('#include <alphamap_fragment>', ALBEDO)
                        .replace('#include <metalnessmap_fragment>', ROUGH)
                        .replace('#include <clearcoat_normal_fragment_begin>', NORMAL)
                        .replace('#include <lights_physical_fragment>', COAT)
                        .replace('#include <opaque_fragment>', OUTPUT)
                        .replace('#include <tonemapping_fragment>', ALPHA);
                };
                mat.customProgramCacheKey = () => key() + '|wet:' + biome + (lite ? ':lite' : '');
                mats.push(mat);
            },
            setWetness(w) { U.uAwWet.value = w; },
            update(race, reduced) {
                const st = race && race.conditions && race.conditions.state;
                const rain = st && /rain|storm|drizzle/.test(st.kind || '') ? clamp(st.intensity || 0, 0, 1) * (st.blend === undefined ? 1 : clamp(st.blend, 0, 1)) : 0;
                U.uAwRain.value = reduced ? 0 : rain;
                U.uAwTime.value = reduced || !race ? 0 : (race.time || 0) % 600;
                const v = race && race.cars && race.cars[0] && race.cars[0].v;
                if (v) lampsAround(v.x + Math.cos(v.psi || 0) * 34, v.y + Math.sin(v.psi || 0) * 34);
            },
            setQuality: setQuality,
            /* Standing water: a soft irregular pool, same footprint as the physics ellipse. */
            puddleCanvas() {
                const w = 256, h = 96, c = document.createElement('canvas');
                c.width = w; c.height = h;
                const g = c.getContext('2d'), img = g.createImageData(w, h), d = img.data, n = noisePixels();
                for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
                    const nx = x / (w - 1) * 2 - 1, ny = y / (h - 1) * 2 - 1;
                    const k = ((y * 4 + 37) % SIZE * SIZE + (x * 2) % SIZE) * 4;
                    const r = Math.hypot(nx, ny) + (n[k] / 255 - .5) * .55 + (n[k + 1] / 255 - .5) * .25;
                    const a = clamp((1.02 - r) / .34, 0, 1), o = (y * w + x) * 4;
                    d[o] = 9; d[o + 1] = 13; d[o + 2] = 19; d[o + 3] = a * a * (3 - 2 * a) * 255;
                }
                g.putImageData(img, 0, 0);
                return c;
            },
            dispose() { tex.dispose(); }
        };
    };

    AD.wetReady = true;
})();
