(function () {
    'use strict';

    // ═══════════════════════════════════════════════════════════════
    //  DARK SUN — ECLIPSE OVER THE OBSIDIAN MIRROR SEA
    //
    //  Layers (back to front, see css/chat-themes.css):
    //    #dark-sun-sky       WebGL  nebula, stars, meteors, corona, prominences, the
    //                               dark disc, diamond-ring glint, eruption plume,
    //                               light wave and the mirror sea with the reflected
    //                               eclipse, its glitter path and pointer ripples
    //    #dark-sun-scene     2D     fallback only: eclipse, sea surface and drifting
    //                               ripple glints when WebGL is unavailable
    //    (chat content)
    //    #dark-sun-overlay   2D     embers, sparks, pointer heat and the light
    //                               wave over the chat (screen blend)
    //  Weather state for CSS: html[data-darksun="calm"|"flare"] while live,
    //  --darksun-flash on .app-header/.app-footer while the light wave passes.
    // ═══════════════════════════════════════════════════════════════

    const MAX_EMBERS = 160;
    const MAX_SPARKS = 240;
    const SUN_X = 0.78;                  // fraction of the canvas width
    const SUN_Y = 0.30;                  // fraction of the canvas height
    const SUN_RADIUS = 0.15;             // fraction of the canvas height
    const MIRROR_K = 0.62;               // vertical compression of the sky reflection
    const HORIZON_MAX = 0.62;            // horizon never sits below this fraction of the chat lane
    const HORIZON_CLEAR = 150;           // px of open water kept above the composer
    const FLARE_MIN = 20000;
    const FLARE_MAX = 35000;
    const FLARE_DURATION = 5000;
    const FLARE_RISE = 1200;
    const FLARE_HOLD_UNTIL = 2000;
    const WAVE_START = 1000;
    const WAVE_DURATION = 1700;
    const HEAT_RADIUS = 90;
    const SKY_MAX_W = 1280;
    const SKY_MAX_H = 720;
    const RIPPLE_COUNT = 96;

    const SKY_VERTEX = `
        attribute vec2 a_position;
        void main() {
            gl_Position = vec4(a_position, 0.0, 1.0);
        }
    `;

    const SKY_FRAGMENT = `
        #ifdef GL_FRAGMENT_PRECISION_HIGH
        precision highp float;
        #else
        precision mediump float;
        #endif
        uniform float u_time;
        uniform vec2 u_res;
        uniform vec2 u_sun;
        uniform float u_radius;
        uniform float u_flare;
        uniform float u_flareAngle;
        uniform float u_wave;
        uniform float u_glint;
        uniform float u_flash;
        uniform float u_glow;
        uniform float u_horizon;
        uniform vec3 u_ripple;

        const float MIRROR_K = 0.62;

        float hash(vec2 p) {
            vec3 h = fract(vec3(p.xyx) * 0.1031);
            h += dot(h, h.yzx + 33.33);
            return fract((h.x + h.y) * h.z);
        }

        float noise(vec2 p) {
            vec2 i = floor(p);
            vec2 f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            float a = hash(i);
            float b = hash(i + vec2(1.0, 0.0));
            float c = hash(i + vec2(0.0, 1.0));
            float d = hash(i + vec2(1.0, 1.0));
            return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
        }

        float fbm(vec2 p) {
            float v = 0.0;
            float a = 0.5;
            for (int i = 0; i < 4; i++) {
                v += a * noise(p);
                p = mat2(0.8, -0.6, 0.6, 0.8) * p * 2.03;
                a *= 0.5;
            }
            return v;
        }

        float wrapAngle(float a) {
            return atan(sin(a), cos(a));
        }

        float sq(float x) {
            return x * x;
        }

        // Premultiplied "over" compositing into the accumulator.
        void over(inout vec3 col, inout float a, vec3 c, float alpha) {
            alpha = clamp(alpha, 0.0, 1.0);
            col = col * (1.0 - alpha) + c * alpha;
            a = a * (1.0 - alpha) + alpha;
        }

        // ─── Sea surface ───
        // Fades one wave octave out before it can alias on the far, compressed water.
        float band(float depth, float freq) {
            float foot = freq * 0.085 / (depth * depth + 0.0004) / u_res.y;
            return 1.0 - smoothstep(0.16, 0.5, foot);
        }

        float waveH(vec2 w, float t, float depth) {
            float h = 0.0;
            h += sin(w.x * 0.9 + w.y * 2.6 + t * 0.8) * 0.30 * band(depth, 1.4);
            h += sin(w.x * -2.3 + w.y * 5.2 - t * 1.2) * 0.26 * band(depth, 3.2);
            h += (noise(w * vec2(3.4, 7.5) + vec2(t * 0.35, -t * 0.6)) - 0.5) * 0.70 * band(depth, 6.0);
            h += (noise(w * vec2(7.5, 17.0) - vec2(t * 0.5, t * 0.9)) - 0.5) * 0.50 * band(depth, 13.0);
            return h;
        }

        // Cheap sky for the mirror: no stars or nebula detail, the ripples blur them anyway.
        vec3 skyLite(vec2 p) {
            float R = u_radius;
            float s = clamp(p.y / u_horizon, 0.0, 1.0);
            vec3 col = mix(mix(vec3(0.018, 0.014, 0.046), vec3(0.050, 0.022, 0.066), smoothstep(0.0, 0.62, s)), vec3(0.170, 0.052, 0.050), smoothstep(0.58, 1.0, s));
            vec2 q = p - u_sun;
            float d = length(q);
            float ang = atan(q.y, q.x);
            col = mix(col, vec3(0.50, 0.17, 0.07), clamp(exp(-max(0.0, d - R) * 1.5) * 0.5, 0.0, 1.0));
            float streak = 0.72 + 0.28 * sin(ang * 9.0 + u_time * 0.12) * sin(ang * 4.0 - u_time * 0.07);
            float radial = exp(-max(0.0, d - R) * 4.6 * (1.0 + 0.25 * (1.0 - streak)));
            float inner = exp(-max(0.0, d - R) * 16.5);
            float outside = smoothstep(R - 0.008, R + 0.008, d);
            vec3 coronaCol = mix(mix(vec3(0.68, 0.16, 0.09), vec3(0.98, 0.46, 0.14), clamp(radial * 1.35, 0.0, 1.0)), vec3(1.0, 0.93, 0.78), clamp(inner * 1.15 + radial * radial * 0.45, 0.0, 1.0));
            float corona = (radial * (0.4 + 0.6 * streak) + inner * 0.62) * (1.0 + u_glow * 0.58 + u_flare * 0.52);
            col = mix(col, coronaCol, clamp(corona * 0.92, 0.0, 1.0) * outside);
            float disc = 1.0 - smoothstep(R - 0.004, R + 0.004, d);
            col = mix(col, vec3(0.012, 0.007, 0.016), disc);
            col += vec3(1.0, 0.91, 0.74) * exp(-abs(d - R) * 60.0) * 0.9;
            vec2 gp = u_sun + vec2(cos(u_glint), sin(u_glint)) * R;
            col += vec3(1.0, 0.94, 0.84) * exp(-length(p - gp) * 13.0) * 0.85;
            float fa = wrapAngle(ang - u_flareAngle);
            float reach = R * (0.3 + 2.35 * u_flare);
            float plume = exp(-sq(fa * (3.5 + 4.0 * (1.0 - u_flare)))) * smoothstep(R + reach, R + reach * 0.06, d) * outside * u_flare;
            col = mix(col, vec3(1.0, 0.56, 0.22), clamp(plume * 0.95, 0.0, 1.0));
            col += vec3(0.95, 0.34, 0.10) * exp(-(1.0 - s) * 7.0) * (0.6 + 0.6 * exp(-sq((p.x - u_sun.x) * 1.8))) * (0.34 + u_flare * 0.3);
            if (u_wave > 0.0) {
                float ring = exp(-sq((d - u_wave * 2.2) * 15.0)) * (1.0 - u_wave);
                col = mix(col, vec3(1.0, 0.82, 0.58), ring * 0.44);
            }
            return col;
        }

        // Obsidian mirror: perspective ripples, compressed sky reflection, glitter path.
        vec4 seaLayer(vec2 p, float aspect) {
            float t = u_time;
            float h = u_horizon;
            float depth = max(p.y - h, 0.0);
            float seaH = max(1.0 - h, 0.001);
            float dn = clamp(depth / seaH, 0.0, 1.0);
            float dist = 0.085 / max(depth, 0.002);
            vec2 w = vec2((p.x - aspect * 0.5) * dist, dist);

            float e = 0.05;
            float h0 = waveH(w, t, depth);
            vec2 grad = vec2(waveH(w + vec2(e, 0.0), t, depth) - h0, waveH(w + vec2(0.0, e), t, depth) - h0) / e;

            // Pointer ripples: concentric rings spreading from the last touch on the water.
            vec2 rq = (p - u_ripple.xy) * vec2(aspect, 1.0);
            float rd = length(rq);
            float ring = sin(rd * 92.0 - t * 8.0) * exp(-rd * 5.5) * u_ripple.z;

            vec2 nrm = grad * (0.5 + 0.8 * dn) + vec2(ring * 1.7, ring * 1.0);
            float ampX = 0.010 + 0.030 * dn;
            float ampY = 0.024 + 0.090 * dn;
            vec2 pr = vec2(p.x + nrm.x * ampX, h - depth * MIRROR_K + nrm.y * ampY);
            pr.y = min(pr.y, h - 0.002);

            vec3 refl = vec3(0.0);
            float smear = 0.016 + 0.05 * dn;
            for (int i = 0; i < 3; i++) {
                float fi = float(i) - 1.0;
                refl += skyLite(vec2(pr.x + nrm.x * ampX * fi, pr.y + fi * smear));
            }
            refl /= 3.0;

            float fres = 0.28 + 0.72 * pow(1.0 - dn, 2.2);
            vec3 body = mix(vec3(0.018, 0.011, 0.028), vec3(0.003, 0.002, 0.007), smoothstep(0.0, 0.85, dn));
            vec3 col = body + refl * fres * 0.86;

            // Glitter path: the corona's light scattered by wave facets beneath the eclipse.
            float pathW = 0.075 + 0.26 * dn;
            float path = exp(-sq((p.x - u_sun.x) / pathW));
            float sp = noise(w * vec2(6.0, 15.0) + vec2(t * 0.8, -t * 1.6));
            float sp2 = noise(w * vec2(11.0, 27.0) - vec2(t * 1.2, t * 2.0));
            float sparkle = smoothstep(0.34, 0.62, sp * sp2 * 2.3) * band(depth, 6.0);
            col += vec3(1.0, 0.80, 0.50) * sparkle * path * (0.25 + 0.75 * dn) * (0.75 + u_flare * 0.9 + u_glow * 0.3);
            // Away from the glitter path the facets only catch the stars.
            col += vec3(0.82, 0.80, 1.0) * sparkle * (1.0 - path) * 0.09 * (0.3 + 0.7 * dn);

            // Crest highlights give the near water its relief.
            float crest = smoothstep(0.16, 0.46, h0) * band(depth, 1.8);
            col += vec3(1.0, 0.60, 0.30) * crest * (0.035 + 0.07 * path);
            col += vec3(1.0, 0.72, 0.42) * max(ring, 0.0) * 0.2;

            // Horizon filament where the sea meets the sky.
            float hz = exp(-depth * 150.0);
            col += vec3(1.0, 0.56, 0.24) * hz * (0.12 + 0.24 * exp(-sq((p.x - u_sun.x) * 2.2)) + u_flare * 0.2);

            col *= 1.0 - 0.30 * smoothstep(0.55, 1.0, dn);
            return vec4(col * 0.97, 0.97);
        }

        // ─── Sky ───
        vec4 skyFull(vec2 p, float aspect) {
            float R = u_radius;
            float t = u_time;
            float s = clamp(p.y / u_horizon, 0.0, 1.0);
            vec2 q = p - u_sun;
            float d = length(q);
            float ang = atan(q.y, q.x);

            vec3 col = vec3(0.0);
            float a = 0.0;

            // Deep astronomical twilight: indigo-obsidian zenith warming toward the sea horizon.
            vec3 skyZenith = vec3(0.018, 0.014, 0.046);
            vec3 skyMid = vec3(0.050, 0.022, 0.066);
            vec3 skyLow = vec3(0.170, 0.052, 0.050);
            vec3 skyBase = mix(mix(skyZenith, skyMid, smoothstep(0.0, 0.62, s)), skyLow, smoothstep(0.58, 1.0, s));
            over(col, a, skyBase, 0.58);

            // Two-tone nebula: violet dust lanes far from the eclipse, ember-lit ash near it.
            float neb = fbm(p * 1.55 + vec2(t * 0.011, -t * 0.006));
            float nebDetail = fbm(p * 3.3 - vec2(t * 0.016, t * 0.008));
            float sunProx = exp(-max(0.0, d - R) * 1.5);
            vec3 nebWarm = mix(vec3(0.13, 0.04, 0.09), vec3(0.60, 0.20, 0.07), clamp(neb * 0.65 + sunProx * 0.55, 0.0, 1.0));
            vec3 nebCool = mix(vec3(0.05, 0.05, 0.17), vec3(0.22, 0.11, 0.36), nebDetail);
            vec3 nebCol = mix(nebCool, nebWarm, clamp(sunProx * 1.4 + 0.14, 0.0, 1.0));
            over(col, a, nebCol, (0.035 + neb * nebDetail * 0.17) * (0.5 + 0.95 * sunProx) * (1.0 - 0.5 * s));
            // Violet dust lanes on the far side of the sky, where the corona does not reach.
            over(col, a, nebCool, neb * (0.10 + 0.22 * nebDetail) * (1.0 - sunProx) * (1.0 - 0.6 * s));

            // Cool airglow ribbon on the far horizon, opposite the eclipse: the only cold light in the scene.
            float airglow = exp(-(1.0 - s) * 15.0) * (1.0 - smoothstep(0.1, 0.92, p.x / aspect));
            airglow *= 0.45 + 0.55 * noise(vec2(p.x * 2.6 + t * 0.05, s * 9.0));
            over(col, a, vec3(0.16, 0.32, 0.48), airglow * 0.24);

            // Corona glow rising from the horizon, strongest beneath the eclipse.
            float low = exp(-(1.0 - s) * 7.0);
            float sunColumn = 0.6 + 0.6 * exp(-sq((p.x - u_sun.x) * 1.8));
            over(col, a, vec3(0.95, 0.34, 0.10), low * sunColumn * (0.34 + u_flare * 0.3));

            // Stars: three scales wheeling slowly around the eclipse, veiled in the inner glare.
            float glareMask = smoothstep(R * 1.08, R * 2.6, d) * smoothstep(0.08, 0.6, 1.0 - s);
            float srot = t * 0.0045;
            vec2 ps = vec2(q.x * cos(srot) - q.y * sin(srot), q.x * sin(srot) + q.y * cos(srot)) + u_sun;
            vec2 sg = ps * 104.0;
            vec2 sc = floor(sg);
            vec2 sf = fract(sg) - 0.5;
            float sh = hash(sc);
            float star = smoothstep(0.985, 1.0, sh) * (1.0 - smoothstep(0.0, 0.065 + sh * 0.045, length(sf)));
            float twinkle = 0.74 + 0.26 * sin(t * (0.45 + sh * 0.75) + sh * 43.0);
            vec3 starTint = mix(vec3(0.86, 0.90, 1.0), vec3(1.0, 0.88, 0.74), fract(sh * 17.3));
            over(col, a, starTint, star * twinkle * glareMask * 0.88);

            vec2 sg2 = ps * 46.0 + vec2(13.7, 7.1);
            vec2 sc2 = floor(sg2);
            vec2 sf2 = fract(sg2) - 0.5;
            float sh2 = hash(sc2);
            float brightStar = smoothstep(0.992, 1.0, sh2) * exp(-length(sf2) * 26.0);
            over(col, a, vec3(1.0, 0.95, 0.88), brightStar * glareMask * 0.75);

            vec2 sg3 = ps * 21.0 + vec2(4.2, 19.4);
            vec2 sc3 = floor(sg3);
            vec2 sf3 = fract(sg3) - 0.5;
            float sh3 = hash(sc3);
            float giant = smoothstep(0.9965, 1.0, sh3) * exp(-length(sf3) * 15.0);
            vec3 giantTint = mix(vec3(0.72, 0.84, 1.0), vec3(1.0, 0.82, 0.62), fract(sh3 * 31.7));
            over(col, a, giantTint, giant * (0.7 + 0.3 * sin(t * 1.3 + sh3 * 60.0)) * glareMask * 0.9);

            // Shooting star: one meteor every few seconds streaking across the upper sky.
            float mPeriod = 13.0;
            float mt = floor(t / mPeriod);
            float mf = fract(t / mPeriod) / 0.13;
            if (mf < 1.0) {
                float mside = hash(vec2(mt, 3.3)) > 0.5 ? 1.0 : -1.0;
                vec2 m0 = vec2(hash(vec2(mt, 1.7)) * aspect, hash(vec2(mt, 5.3)) * 0.36 * u_horizon);
                vec2 mdir = normalize(vec2(mside, 0.32 + 0.34 * hash(vec2(mt, 9.1))));
                vec2 mr = p - (m0 + mdir * mf * 0.62);
                float along = dot(mr, mdir);
                float across = dot(mr, vec2(-mdir.y, mdir.x));
                float mstreak = exp(along * 9.5) * step(along, 0.004) * exp(-sq(across) * 5200.0);
                float mhead = exp(-dot(mr, mr) * 900.0);
                over(col, a, vec3(1.0, 0.93, 0.84), clamp((mstreak + mhead) * sin(mf * 3.14159) * 0.9, 0.0, 1.0));
            }

            // Magnetic K-corona: tilted dipole helmet streamers + fine polar plumes around the disc.
            // Sampled on the unit circle so there is never an atan seam at ±π.
            float axisAng = ang - 0.24;
            float eqWing = pow(abs(cos(axisAng)), 1.35);
            float polarPlume = pow(abs(sin(axisAng)), 1.8) * (0.55 + 0.45 * sin(axisAng * 18.0 + fbm(q * 9.0) * 3.0));
            float rot = t * 0.018;
            vec2 dir = q / max(d, 0.0001);
            vec2 dirA = vec2(dir.x * cos(rot) - dir.y * sin(rot), dir.x * sin(rot) + dir.y * cos(rot));
            float rotB = -rot * 1.55;
            vec2 dirB = vec2(dir.x * cos(rotB) - dir.y * sin(rotB), dir.x * sin(rotB) + dir.y * cos(rotB));
            float streak = fbm(dirA * 3.1 + vec2(d * 2.6 - t * 0.028));
            float streak2 = fbm(dirB * 6.8 + vec2(d * 5.4, 3.1));
            float breath = 0.92 + 0.08 * sin(t * 0.35);
            float wingFalloff = mix(6.8, 3.85, eqWing) / breath;
            float radial = exp(-max(0.0, d - R) * wingFalloff);
            float innerGlow = exp(-max(0.0, d - R) * 16.5);
            float filaments = (0.28 + 0.72 * pow(streak, 1.45)) * (0.62 + 0.38 * streak2) + polarPlume * 0.16;
            float corona = (radial * filaments + innerGlow * 0.62) * (1.0 + u_glow * 0.58 + u_flare * 0.52);
            float outside = smoothstep(R - 0.008, R + 0.008, d);
            vec3 outerCol = vec3(0.68, 0.16, 0.09);
            vec3 midCol = vec3(0.98, 0.46, 0.14);
            vec3 coreCol = vec3(1.0, 0.93, 0.78);
            vec3 coronaCol = mix(mix(outerCol, midCol, clamp(radial * 1.35, 0.0, 1.0)), coreCol, clamp(innerGlow * 1.15 + radial * radial * 0.45, 0.0, 1.0));
            over(col, a, coronaCol, clamp(corona * 0.92, 0.0, 1.0) * outside);

            // H-alpha prominence loops resting on the limb (coral-rose rim warming to incandescent gold).
            for (int i = 0; i < 3; i++) {
                float fi = float(i);
                float pa = 0.85 + fi * 2.12 + sin(t * 0.065 + fi) * 0.14;
                float da = wrapAngle(ang - pa);
                float loopH = R * (0.24 + 0.10 * sin(t * 0.28 + fi * 1.3));
                float arch = sin(clamp((d - R) / max(loopH, 0.001), 0.0, 1.0) * 3.14159);
                float prominence = exp(-sq(da * 8.5)) * smoothstep(R + loopH * 1.18, R + loopH * 0.12, d) * outside;
                prominence *= (0.52 + 0.48 * fbm(vec2(da * 22.0, d * 32.0 - t * 0.42))) * (0.65 + 0.35 * arch);
                vec3 promCol = mix(vec3(0.98, 0.34, 0.20), vec3(1.0, 0.78, 0.44), clamp(1.0 - (d - R) / max(loopH, 0.001), 0.0, 1.0));
                over(col, a, promCol, prominence * 0.76);
            }

            // Eruption plume at the flare angle.
            float fa = wrapAngle(ang - u_flareAngle);
            float reach = R * (0.3 + 2.35 * u_flare);
            float plumeShape = smoothstep(R + reach, R + reach * 0.06, d) * outside;
            float plume = exp(-sq(fa * (3.5 + 4.0 * (1.0 - u_flare)))) * plumeShape;
            plume *= (0.48 + 0.52 * fbm(vec2(fa * 14.0 + t * 0.8, d * 18.0 - t * 1.5))) * u_flare;
            float plumeCore = exp(-sq(fa * 11.5)) * plumeShape * u_flare;
            over(col, a, vec3(1.0, 0.56, 0.22), plume * 0.95);
            over(col, a, vec3(1.0, 0.93, 0.74), plumeCore * 0.84);

            // Light wave: an expanding shock ring launched by the eruption.
            if (u_wave > 0.0) {
                float wr = u_wave * 2.2;
                float ring = exp(-sq((d - wr) * 15.0)) * (1.0 - u_wave);
                over(col, a, vec3(1.0, 0.82, 0.58), ring * 0.44);
            }

            // The eclipsed lunar disc with subtle Earthshine Maria relief + razor-sharp chromosphere rim.
            float disc = 1.0 - smoothstep(R - 0.0032, R + 0.0032, d);
            vec2 moonUV = q / max(R, 0.001);
            float maria = fbm(moonUV * 2.6 + vec2(1.7, 3.1));
            float limbGlow = smoothstep(0.35, 1.0, length(moonUV));
            vec3 moonCol = vec3(0.010, 0.006, 0.015) + vec3(0.010, 0.007, 0.014) * maria + vec3(0.022, 0.010, 0.006) * limbGlow;
            over(col, a, moonCol, disc);

            float chromo = exp(-abs(d - R) * 68.0) * (0.78 + 0.22 * streak2);
            over(col, a, vec3(1.0, 0.91, 0.74), chromo * 0.94 * (1.0 - disc * 0.45));

            // Baily's beads + cinema anamorphic diamond-ring glint travelling along the lunar limb.
            float ga = wrapAngle(ang - u_glint);
            float beads = exp(-sq(ga * 9.5)) * exp(-abs(d - R) * 105.0) * smoothstep(0.42, 0.82, noise(vec2(ang * 28.0, 4.7)));
            float glintCore = exp(-sq(ga * 24.0)) * exp(-abs(d - R) * 95.0);
            vec2 gp = u_sun + vec2(cos(u_glint), sin(u_glint)) * R;
            vec2 gq = p - gp;
            // Tilted anamorphic lens flare (-7.5 deg) + soft secondary diffraction ray + warm iris halo.
            vec2 ar = vec2(gq.x * 0.991 - gq.y * 0.131, gq.x * 0.131 + gq.y * 0.991);
            float anamorphic = exp(-abs(ar.y) * 195.0) * exp(-abs(ar.x) * 6.2);
            float crossRay = exp(-abs(ar.x) * 220.0) * exp(-abs(ar.y) * 14.0) * 0.42;
            float glintHalo = exp(-length(gq) * 18.0) * 0.34;
            float glint = (glintCore * 1.28 + beads * 0.55 + (anamorphic * 0.62 + crossRay + glintHalo) * outside) * (0.78 + 0.22 * sin(t * 0.8));
            vec3 glintTint = mix(vec3(1.0, 0.82, 0.56), vec3(1.0, 0.98, 0.93), clamp(glintCore + beads, 0.0, 1.0));
            over(col, a, glintTint, clamp(glint, 0.0, 1.0));

            return vec4(col, min(a, 0.98));
        }

        void main() {
            vec2 uv = gl_FragCoord.xy / u_res;
            float aspect = u_res.x / u_res.y;
            vec2 p = vec2(uv.x * aspect, 1.0 - uv.y);
            vec4 c = p.y > u_horizon ? seaLayer(p, aspect) : skyFull(p, aspect);
            // Flash tint while the eruption wave passes.
            float flash = u_flash * 0.18;
            c.rgb = c.rgb * (1.0 - flash) + vec3(1.0, 0.85, 0.65) * flash;
            gl_FragColor = c;
        }
    `;

    // ─── Shared State ───
    let chatBox;
    let resizeObserver = null;
    let animationId = null;
    let active = false;
    let lastTime = 0;
    let sceneTime = 0;
    let headerEl = null, footerEl = null;
    let groundLine = 0;
    let horizonPx = 0;
    let viewHeight = 1;

    // ─── Canvases ───
    let canvas, ctx;              // overlay: embers, sparks, wave (above the chat)
    let sceneCanvas, sctx;        // scene: 2D eclipse + sea fallback (behind the chat)
    let skyCanvas, gl, skyProgram;
    let uTime, uRes, uSun, uRadius, uFlare, uFlareAngle, uWave, uGlint, uFlash, uGlow, uHorizon, uRipple;
    let skyPositionBuffer;
    let skyActive = false;

    // ─── Embers ───
    let ex, ey, evx, evy, es, el, ed, ep, eb;
    let emberCount = 0;
    let spawnCarry = 0;

    // ─── Sparks ───
    let sx, sy, svx, svy, sl, sd;
    let sparkCount = 0;

    // ─── Scene caches ───
    let plainCache = null;        // { image, top, height } — fallback sea surface
    let crackCache = null;        // glowing horizon + reflection column, breathes with the flare
    let crackPoints = [];         // ember spawn points along the horizon
    let ripples = [];             // drifting glints for the fallback sea
    let coronaCache = null;       // 2D fallback streamers
    let emberSprites = [];

    // ─── Bubble tracking ───
    let cachedBubbles = [];
    let lastBubbleQueryTime = 0;

    // ─── Eruption state ───
    let flareActive = false;
    let flareStart = 0;
    let nextFlareTime = 0;
    let flareIntensity = 0;
    let flareAngle = 0;
    let waveProgress = 0;
    let flash = 0;
    let flashApplied = false;
    let afterglow = 0;
    let glintAngle = -0.6;
    let flareCount = 0;

    // ─── Pointer heat and water ripples ───
    let heatX = 0, heatY = 0, heatVX = 0, heatStrength = 0, heatLastTime = 0;
    let rippleX = 0, rippleY = 0, rippleStrength = 0;

    // ═══════════════════════════════════════════════════════════════
    //  UTILITIES
    // ═══════════════════════════════════════════════════════════════

    function prefersReducedMotion() {
        return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    }

    function shouldRun() {
        return document.documentElement.getAttribute('data-theme') === 'dark-sun' &&
            !document.hidden &&
            !prefersReducedMotion() &&
            window.innerWidth >= 768;
    }

    function rand(min, max) {
        return min + Math.random() * (max - min);
    }

    function smooth(t) {
        t = Math.max(0, Math.min(1, t));
        return t * t * (3 - 2 * t);
    }

    function setSceneState(state) {
        const root = document.documentElement;
        if (!state) {
            root.removeAttribute('data-darksun');
        } else if (root.getAttribute('data-darksun') !== state) {
            root.setAttribute('data-darksun', state);
        }
    }

    function applyFlashVariable(value) {
        if (!headerEl) headerEl = document.querySelector('.app-header');
        if (!footerEl) footerEl = document.querySelector('.app-footer');
        const text = value > 0.01 ? value.toFixed(3) : '0';
        if (headerEl) headerEl.style.setProperty('--darksun-flash', text);
        if (footerEl) footerEl.style.setProperty('--darksun-flash', text);
        flashApplied = value > 0.01;
    }

    // ═══════════════════════════════════════════════════════════════
    //  CANVAS & WEBGL SETUP
    // ═══════════════════════════════════════════════════════════════

    function makeLayer(id, zIndex, blend) {
        const el = document.createElement('canvas');
        el.id = id;
        el.setAttribute('aria-hidden', 'true');
        Object.assign(el.style, {
            position: 'fixed', top: '0', left: '0', width: '0', height: '0',
            pointerEvents: 'none', zIndex: String(zIndex), opacity: '1',
            mixBlendMode: blend || 'normal', display: 'none'
        });
        return el;
    }

    function ensureCanvas() {
        if (canvas) return;
        sceneCanvas = makeLayer('dark-sun-scene', 0, 'normal');
        canvas = makeLayer('dark-sun-overlay', 2, 'screen');
        document.body.appendChild(sceneCanvas);
        document.body.appendChild(canvas);
        sctx = sceneCanvas.getContext('2d', { alpha: true, desynchronized: true });
        ctx = canvas.getContext('2d', { alpha: true, desynchronized: true });
    }

    function initSkyGL() {
        if (skyCanvas) return !!(gl && skyProgram && gl.getProgramParameter(skyProgram, gl.LINK_STATUS));

        skyCanvas = makeLayer('dark-sun-sky', 0, 'normal');
        document.body.insertBefore(skyCanvas, sceneCanvas || canvas);

        gl = skyCanvas.getContext('webgl', {
            alpha: true,
            premultipliedAlpha: true,
            antialias: false,
            preserveDrawingBuffer: false
        });
        if (!gl) {
            console.warn('[DarkSun] WebGL not available, sea falls back to 2D');
            return false;
        }

        const compile = (type, source) => {
            const shader = gl.createShader(type);
            gl.shaderSource(shader, source);
            gl.compileShader(shader);
            if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
                console.warn('[DarkSun] Shader compile error:', gl.getShaderInfoLog(shader));
                gl.deleteShader(shader);
                return null;
            }
            return shader;
        };
        const vs = compile(gl.VERTEX_SHADER, SKY_VERTEX);
        const fs = compile(gl.FRAGMENT_SHADER, SKY_FRAGMENT);
        if (!vs || !fs) return false;

        skyProgram = gl.createProgram();
        gl.attachShader(skyProgram, vs);
        gl.attachShader(skyProgram, fs);
        gl.linkProgram(skyProgram);
        if (!gl.getProgramParameter(skyProgram, gl.LINK_STATUS)) {
            console.warn('[DarkSun] Program link error:', gl.getProgramInfoLog(skyProgram));
            return false;
        }

        uTime = gl.getUniformLocation(skyProgram, 'u_time');
        uRes = gl.getUniformLocation(skyProgram, 'u_res');
        uSun = gl.getUniformLocation(skyProgram, 'u_sun');
        uRadius = gl.getUniformLocation(skyProgram, 'u_radius');
        uFlare = gl.getUniformLocation(skyProgram, 'u_flare');
        uFlareAngle = gl.getUniformLocation(skyProgram, 'u_flareAngle');
        uWave = gl.getUniformLocation(skyProgram, 'u_wave');
        uGlint = gl.getUniformLocation(skyProgram, 'u_glint');
        uFlash = gl.getUniformLocation(skyProgram, 'u_flash');
        uGlow = gl.getUniformLocation(skyProgram, 'u_glow');
        uHorizon = gl.getUniformLocation(skyProgram, 'u_horizon');
        uRipple = gl.getUniformLocation(skyProgram, 'u_ripple');
        gl.deleteShader(vs);
        gl.deleteShader(fs);

        const posLoc = gl.getAttribLocation(skyProgram, 'a_position');
        skyPositionBuffer = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, skyPositionBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
            -1, -1,  1, -1,  -1, 1,
            -1,  1,  1, -1,   1, 1
        ]), gl.STATIC_DRAW);
        gl.enableVertexAttribArray(posLoc);
        gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

        // The fullscreen pass writes premultiplied sky and sea; nothing to blend against.
        gl.disable(gl.BLEND);
        return true;
    }

    function updateBounds() {
        if (!chatBox) return false;
        const rect = chatBox.getBoundingClientRect();
        const footer = document.querySelector('.app-footer');
        let extraH = 0;
        if (footer) {
            const fr = footer.getBoundingClientRect();
            extraH = Math.max(0, fr.bottom - rect.bottom);
        }
        const layers = [canvas, sceneCanvas, skyCanvas];
        if (!rect.width || !rect.height) {
            for (let i = 0; i < layers.length; i++) {
                if (layers[i]) { layers[i].style.width = '0'; layers[i].style.height = '0'; }
            }
            return false;
        }
        const left = `${Math.round(rect.left)}px`;
        const top = `${Math.round(rect.top)}px`;
        const w = `${Math.round(rect.width)}px`;
        const h = `${Math.round(rect.height + extraH)}px`;
        groundLine = Math.round(rect.height);
        viewHeight = Math.max(1, Math.round(rect.height + extraH));
        for (let i = 0; i < layers.length; i++) {
            const el = layers[i];
            if (!el) continue;
            el.style.left = left; el.style.top = top;
            el.style.width = w; el.style.height = h;
        }
        return true;
    }

    function rebuildPools() {
        ex = new Float32Array(MAX_EMBERS); ey = new Float32Array(MAX_EMBERS);
        evx = new Float32Array(MAX_EMBERS); evy = new Float32Array(MAX_EMBERS);
        es = new Float32Array(MAX_EMBERS); el = new Float32Array(MAX_EMBERS);
        ed = new Float32Array(MAX_EMBERS); ep = new Float32Array(MAX_EMBERS);
        eb = new Float32Array(MAX_EMBERS);
        emberCount = 0;
        sx = new Float32Array(MAX_SPARKS); sy = new Float32Array(MAX_SPARKS);
        svx = new Float32Array(MAX_SPARKS); svy = new Float32Array(MAX_SPARKS);
        sl = new Float32Array(MAX_SPARKS); sd = new Float32Array(MAX_SPARKS);
        sparkCount = 0;
        spawnCarry = 0;
    }

    function resize() {
        ensureCanvas();
        if (!ctx || !updateBounds()) return;
        const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
        const rect = canvas.getBoundingClientRect();
        const w = Math.max(1, Math.round(rect.width));
        const h = Math.max(1, Math.round(rect.height));
        canvas.width = Math.floor(w * dpr);
        canvas.height = Math.floor(h * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        if (sctx) {
            sceneCanvas.width = canvas.width;
            sceneCanvas.height = canvas.height;
            sctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        }
        // The horizon sits in the chat lane, well above the composer, so the water stays visible.
        horizonPx = Math.max(90, Math.min(groundLine * HORIZON_MAX, groundLine - HORIZON_CLEAR));
        rebuildPools();
        buildEmberSprites(dpr);
        buildPlain(w, h, dpr);
        buildCorona(h, dpr);
        // Seed the sky with embers so the scene is alive immediately.
        for (let i = 0; i < Math.min(MAX_EMBERS, 70); i++) spawnEmber(w, h, true);

        if (skyActive && gl && skyCanvas) {
            const sRect = skyCanvas.getBoundingClientRect();
            const sw = Math.max(1, Math.round(sRect.width));
            const sh = Math.max(1, Math.round(sRect.height));
            // The corona and the ripples are soft; they do not need device-pixel resolution.
            const skyScale = Math.min(0.75, SKY_MAX_W / sw, SKY_MAX_H / sh);
            skyCanvas.width = Math.max(1, Math.floor(sw * skyScale));
            skyCanvas.height = Math.max(1, Math.floor(sh * skyScale));
            gl.viewport(0, 0, skyCanvas.width, skyCanvas.height);
        }
    }

    // ═══════════════════════════════════════════════════════════════
    //  FALLBACK SCENE: 2D ECLIPSE AND OBSIDIAN SEA (cached per resize)
    // ═══════════════════════════════════════════════════════════════

    function buildPlain(width, height, dpr) {
        plainCache = null;
        crackCache = null;
        crackPoints = [];
        ripples = [];
        if (!sctx) return;
        const hY = Math.max(0, Math.min(height - 1, horizonPx));
        const imgH = Math.max(1, Math.round(height - hY));
        const sunX = width * SUN_X;
        const R = height * SUN_RADIUS;
        const mirrorY = (hY - height * SUN_Y) * MIRROR_K;

        const image = document.createElement('canvas');
        image.width = Math.max(1, Math.floor(width * dpr));
        image.height = Math.max(1, Math.floor(imgH * dpr));
        const c = image.getContext('2d');
        if (!c) return;
        c.setTransform(dpr, 0, 0, dpr, 0, 0);

        // The glow cache carries the emissive layer; the static cache carries the water body.
        const glow = document.createElement('canvas');
        glow.width = image.width;
        glow.height = image.height;
        const g = glow.getContext('2d');
        if (g) g.setTransform(dpr, 0, 0, dpr, 0, 0);

        // Far water mirrors the horizon glow; near water sinks into obsidian.
        const base = c.createLinearGradient(0, 0, 0, imgH);
        base.addColorStop(0, 'rgba(34, 13, 18, 0.95)');
        base.addColorStop(0.16, 'rgba(15, 7, 16, 0.96)');
        base.addColorStop(0.55, 'rgba(7, 4, 10, 0.98)');
        base.addColorStop(1, 'rgba(3, 2, 5, 0.99)');
        c.fillStyle = base;
        c.fillRect(0, 0, width, imgH);

        // Mirrored eclipse disc, compressed below the horizon like the shader's reflection.
        c.save();
        c.beginPath();
        c.rect(0, 0, width, imgH);
        c.clip();
        c.beginPath();
        c.ellipse(sunX, mirrorY, R * 0.96, R * 0.96 * MIRROR_K, 0, 0, Math.PI * 2);
        c.fillStyle = 'rgba(4, 2, 7, 0.9)';
        c.fill();
        c.restore();

        if (g) {
            const hz = g.createLinearGradient(0, 0, width, 0);
            hz.addColorStop(0, 'rgba(255, 120, 50, 0.08)');
            hz.addColorStop(Math.max(0.05, Math.min(0.95, SUN_X)), 'rgba(255, 206, 140, 0.7)');
            hz.addColorStop(1, 'rgba(255, 120, 50, 0.14)');
            g.fillStyle = hz;
            g.fillRect(0, 0, width, 2);

            // Corona reflection column beneath the eclipse: a wide swell plus the bright glitter core.
            g.save();
            g.translate(sunX, 0);
            g.save();
            g.scale(0.78, 1);
            const column = g.createRadialGradient(0, 0, 2, 0, 0, imgH * 1.05);
            column.addColorStop(0, 'rgba(255, 190, 112, 0.5)');
            column.addColorStop(0.32, 'rgba(246, 112, 48, 0.26)');
            column.addColorStop(0.7, 'rgba(190, 56, 22, 0.1)');
            column.addColorStop(1, 'rgba(160, 40, 16, 0)');
            g.fillStyle = column;
            g.fillRect(-width, 0, width * 2, imgH);
            g.restore();
            g.save();
            g.scale(0.22, 1);
            const core = g.createRadialGradient(0, 0, 2, 0, 0, imgH * 0.95);
            core.addColorStop(0, 'rgba(255, 236, 196, 0.42)');
            core.addColorStop(0.4, 'rgba(255, 168, 84, 0.2)');
            core.addColorStop(1, 'rgba(244, 102, 44, 0)');
            g.fillStyle = core;
            g.fillRect(-width, 0, width * 2, imgH);
            g.restore();
            g.restore();

            g.save();
            g.beginPath();
            g.rect(0, 0, width, imgH);
            g.clip();
            // The mirrored disc occludes the column, then catches the corona on its rim.
            g.beginPath();
            g.ellipse(sunX, mirrorY, R * 0.96, R * 0.96 * MIRROR_K, 0, 0, Math.PI * 2);
            g.fillStyle = 'rgba(4, 2, 7, 0.94)';
            g.fill();
            g.strokeStyle = 'rgba(255, 214, 150, 0.62)';
            g.lineWidth = 1.8;
            g.shadowBlur = 14;
            g.shadowColor = 'rgba(255, 150, 62, 0.8)';
            g.stroke();
            g.restore();
            g.shadowBlur = 0;

            // The swell in front of the mirrored disc carries the light path down to the viewer.
            g.save();
            g.translate(sunX, imgH * 0.6);
            g.scale(0.9, 1);
            const swell = g.createRadialGradient(0, 0, 2, 0, 0, imgH * 0.6);
            swell.addColorStop(0, 'rgba(255, 172, 96, 0.28)');
            swell.addColorStop(0.5, 'rgba(232, 92, 40, 0.12)');
            swell.addColorStop(1, 'rgba(160, 40, 16, 0)');
            g.fillStyle = swell;
            g.fillRect(-width, -imgH, width * 2, imgH * 2);
            g.restore();
        }

        // Ripple glints: denser, longer and brighter toward the viewer, strongest in the glitter path.
        for (let i = 0; i < RIPPLE_COUNT; i++) {
            const depth = Math.pow(Math.random(), 1.6);
            const x = Math.random();
            const near = Math.exp(-Math.pow((x - SUN_X) / 0.26, 2));
            ripples.push({
                x: x,
                y: 0.03 + depth * 0.95,
                len: rand(14, 46) * (0.35 + depth) * (0.8 + near * 0.9),
                alpha: rand(0.05, 0.2) * (0.45 + 1.35 * near),
                speed: rand(-0.012, 0.012),
                freq: rand(0.6, 1.8),
                phase: rand(0, Math.PI * 2)
            });
        }
        // The glitter path itself: short bright dashes that stay under the eclipse.
        for (let i = 0; i < 44; i++) {
            const depth = Math.pow(Math.random(), 1.3);
            const spread = (Math.random() + Math.random() - 1) * 0.17;
            ripples.push({
                x: Math.max(0, Math.min(1, SUN_X + spread * (0.45 + depth))),
                y: 0.04 + depth * 0.92,
                len: rand(18, 64) * (0.5 + depth),
                alpha: rand(0.16, 0.42) * (1 - depth * 0.45),
                speed: rand(-0.008, 0.008),
                freq: rand(0.9, 2.4),
                phase: rand(0, Math.PI * 2)
            });
        }

        // Ember spawn points along the horizon, densest beneath the eclipse.
        for (let i = 0; i < 72; i++) {
            const x = Math.random() > 0.3 ? sunX + rand(-width * 0.34, width * 0.34) : rand(0, width);
            crackPoints.push([x, hY + rand(-2, 3)]);
        }

        plainCache = { image: image, top: hY, height: imgH };
        crackCache = g ? glow : null;
    }

    function buildCorona(height, dpr) {
        const radius = Math.max(150, height * 0.58);
        const size = radius * 2;
        coronaCache = document.createElement('canvas');
        coronaCache.width = Math.max(1, Math.floor(size * dpr));
        coronaCache.height = Math.max(1, Math.floor(size * dpr));
        const c = coronaCache.getContext('2d');
        if (!c) { coronaCache = null; return; }
        c.setTransform(dpr, 0, 0, dpr, 0, 0);
        c.translate(radius, radius);
        const g = c.createRadialGradient(0, 0, 0, 0, 0, radius);
        g.addColorStop(0, 'rgba(255, 240, 204, 0.82)');
        g.addColorStop(0.24, 'rgba(255, 162, 68, 0.36)');
        g.addColorStop(0.62, 'rgba(224, 78, 32, 0.11)');
        g.addColorStop(1, 'rgba(180, 48, 24, 0)');
        c.fillStyle = g;
        for (let i = 0; i < 42; i++) {
            const a = (i / 42) * Math.PI * 2 + rand(-0.035, 0.035);
            const eq = Math.pow(Math.abs(Math.cos(a - 0.24)), 1.35);
            const w = rand(0.018, 0.052) * (0.75 + eq * 0.5);
            const len = radius * rand(0.46, 0.74 + eq * 0.26);
            c.beginPath();
            c.moveTo(0, 0);
            c.lineTo(Math.cos(a - w) * len, Math.sin(a - w) * len);
            c.lineTo(Math.cos(a + w) * len, Math.sin(a + w) * len);
            c.closePath();
            c.globalAlpha = rand(0.28, 0.82);
            c.fill();
        }
        c.globalAlpha = 1;
    }

    function buildEmberSprites(dpr) {
        emberSprites = [];
        const specs = [
            { size: 8, core: '255, 250, 236', mid: '255, 212, 134', outer: '255, 124, 44' },
            { size: 14, core: '255, 242, 214', mid: '255, 180, 92', outer: '244, 92, 32' },
            { size: 22, core: '255, 226, 184', mid: '255, 142, 58', outer: '214, 58, 22' }
        ];
        for (let i = 0; i < specs.length; i++) {
            const spec = specs[i];
            const s = spec.size;
            const sprite = document.createElement('canvas');
            sprite.width = Math.max(1, Math.floor(s * dpr));
            sprite.height = sprite.width;
            const c = sprite.getContext('2d');
            if (!c) continue;
            c.setTransform(dpr, 0, 0, dpr, 0, 0);
            const g = c.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
            g.addColorStop(0, `rgba(${spec.core}, 1)`);
            g.addColorStop(0.22, `rgba(${spec.mid}, 0.9)`);
            g.addColorStop(0.52, `rgba(${spec.outer}, 0.42)`);
            g.addColorStop(1, 'rgba(180, 42, 16, 0)');
            c.fillStyle = g;
            c.fillRect(0, 0, s, s);
            emberSprites.push({ image: sprite, size: s });
        }
    }

    function drawPlain(width, height) {
        if (!sctx || !plainCache) return;
        sctx.drawImage(plainCache.image, 0, plainCache.top, width, plainCache.height);
        // Horizon filament, reflection column and disc rim breathe with the corona.
        if (crackCache) {
            sctx.globalAlpha = Math.min(1, 0.62 + 0.14 * Math.sin(sceneTime * 0.45) + flareIntensity * 0.4 + afterglow * 0.12);
            sctx.drawImage(crackCache, 0, plainCache.top, width, plainCache.height);
            sctx.globalAlpha = 1;
        }
        // Drifting ripple glints: the water is never still.
        sctx.save();
        sctx.globalCompositeOperation = 'lighter';
        sctx.lineCap = 'round';
        for (let i = 0; i < ripples.length; i++) {
            const r = ripples[i];
            const y = plainCache.top + r.y * plainCache.height;
            const x = ((((r.x + sceneTime * r.speed) % 1) + 1) % 1) * width;
            const alpha = r.alpha * (0.5 + 0.5 * Math.sin(sceneTime * r.freq + r.phase)) * (1 + flareIntensity * 0.8);
            if (alpha < 0.01) continue;
            sctx.strokeStyle = `rgba(255, 178, 108, ${Math.min(0.6, alpha)})`;
            sctx.lineWidth = 0.7 + r.y * 1.5;
            sctx.beginPath();
            sctx.moveTo(x - r.len / 2, y);
            sctx.lineTo(x + r.len / 2, y);
            sctx.stroke();
        }
        sctx.restore();
    }

    function drawEclipse2D(width, height) {
        // Without WebGL the scene canvas paints the eclipse itself.
        const cxp = width * SUN_X, cyp = height * SUN_Y, R = height * SUN_RADIUS;
        const breath = 0.92 + 0.08 * Math.sin(sceneTime * 0.35);
        if (coronaCache) {
            sctx.save();
            sctx.translate(cxp, cyp);
            sctx.rotate(sceneTime * 0.018);
            sctx.globalAlpha = (0.62 + afterglow * 0.28 + flareIntensity * 0.3) * breath;
            const r = coronaCache.width / (Math.min(window.devicePixelRatio || 1, 1.75) * 2);
            sctx.drawImage(coronaCache, -r, -r, r * 2, r * 2);
            sctx.restore();
        }
        const halo = sctx.createRadialGradient(cxp, cyp, R * 0.98, cxp, cyp, R * 2.8 * breath);
        halo.addColorStop(0, 'rgba(255, 232, 184, 0.62)');
        halo.addColorStop(0.24, 'rgba(255, 138, 52, 0.3)');
        halo.addColorStop(0.65, 'rgba(196, 60, 26, 0.09)');
        halo.addColorStop(1, 'rgba(140, 36, 18, 0)');
        sctx.fillStyle = halo;
        sctx.fillRect(cxp - R * 3, cyp - R * 3, R * 6, R * 6);
        if (flareIntensity > 0.01) {
            sctx.save();
            sctx.translate(cxp, cyp);
            sctx.rotate(flareAngle);
            const reach = R * (0.3 + 1.85 * flareIntensity);
            const plume = sctx.createLinearGradient(R, 0, R + reach, 0);
            plume.addColorStop(0, `rgba(255, 224, 152, ${0.88 * flareIntensity})`);
            plume.addColorStop(0.45, `rgba(255, 132, 46, ${0.55 * flareIntensity})`);
            plume.addColorStop(1, 'rgba(210, 62, 24, 0)');
            sctx.fillStyle = plume;
            sctx.beginPath();
            sctx.moveTo(R * 0.95, -R * 0.22);
            sctx.lineTo(R + reach, -R * 0.07);
            sctx.lineTo(R + reach, R * 0.07);
            sctx.lineTo(R * 0.95, R * 0.22);
            sctx.closePath();
            sctx.fill();
            sctx.restore();
        }
        if (waveProgress > 0 && waveProgress < 1) {
            const wr = waveProgress * 2.2 * height;
            const ring = sctx.createRadialGradient(cxp, cyp, Math.max(0, wr - 60), cxp, cyp, wr + 60);
            const ra = (1 - waveProgress) * 0.4;
            ring.addColorStop(0, 'rgba(255, 200, 140, 0)');
            ring.addColorStop(0.5, `rgba(255, 200, 140, ${ra})`);
            ring.addColorStop(1, 'rgba(255, 200, 140, 0)');
            sctx.fillStyle = ring;
            sctx.fillRect(0, 0, width, height);
        }
        const gx = cxp + Math.cos(glintAngle) * R, gy = cyp + Math.sin(glintAngle) * R;

        // Tilted anamorphic diamond-ring streak matching the WebGL sky shader; the disc occludes it.
        sctx.save();
        sctx.translate(gx, gy);
        sctx.rotate(-0.13);
        const streak = sctx.createLinearGradient(-R * 2.2, 0, R * 2.2, 0);
        streak.addColorStop(0, 'rgba(255, 210, 150, 0)');
        streak.addColorStop(0.42, 'rgba(255, 234, 196, 0.34)');
        streak.addColorStop(0.5, 'rgba(255, 252, 242, 0.72)');
        streak.addColorStop(0.58, 'rgba(255, 234, 196, 0.34)');
        streak.addColorStop(1, 'rgba(255, 210, 150, 0)');
        sctx.fillStyle = streak;
        sctx.fillRect(-R * 2.2, -1.6, R * 4.4, 3.2);
        sctx.restore();

        const moonGrad = sctx.createRadialGradient(cxp - R * 0.25, cyp - R * 0.2, R * 0.1, cxp, cyp, R);
        moonGrad.addColorStop(0, '#040208');
        moonGrad.addColorStop(0.82, '#07040a');
        moonGrad.addColorStop(1, '#120809');
        sctx.beginPath();
        sctx.arc(cxp, cyp, R, 0, Math.PI * 2);
        sctx.fillStyle = moonGrad;
        sctx.fill();
        sctx.lineWidth = 1.8;
        sctx.strokeStyle = 'rgba(255, 236, 194, 0.94)';
        sctx.shadowBlur = 18;
        sctx.shadowColor = 'rgba(255, 176, 84, 0.9)';
        sctx.stroke();
        sctx.shadowBlur = 0;

        const glint = sctx.createRadialGradient(gx, gy, 0, gx, gy, R * 0.55);
        glint.addColorStop(0, 'rgba(255, 253, 244, 0.98)');
        glint.addColorStop(0.18, 'rgba(255, 228, 174, 0.54)');
        glint.addColorStop(1, 'rgba(255, 186, 104, 0)');
        sctx.fillStyle = glint;
        sctx.fillRect(gx - R, gy - R, R * 2, R * 2);

        if (flash > 0.01) {
            sctx.fillStyle = `rgba(255, 210, 160, ${0.12 * flash})`;
            sctx.fillRect(0, 0, width, height);
        }
    }

    // ═══════════════════════════════════════════════════════════════
    //  EMBERS, SPARKS AND BUBBLE CONTACT
    // ═══════════════════════════════════════════════════════════════

    function updateBubbleBounds(time) {
        if (!chatBox || time - lastBubbleQueryTime < 150) return;
        lastBubbleQueryTime = time;
        const bubbleElements = chatBox.querySelectorAll('.bubble');
        const chatBoxRect = chatBox.getBoundingClientRect();
        cachedBubbles = [];
        for (let i = 0; i < bubbleElements.length; i++) {
            const rect = bubbleElements[i].getBoundingClientRect();
            const top = rect.top - chatBoxRect.top;
            const bottom = rect.bottom - chatBoxRect.top;
            if (bottom < -20 || top > chatBoxRect.height + 20 || rect.width < 20) continue;
            cachedBubbles.push({
                left: rect.left - chatBoxRect.left,
                right: rect.right - chatBoxRect.left,
                top: top,
                bottom: bottom
            });
        }
    }

    function spawnEmber(width, height, scatter) {
        if (emberCount >= MAX_EMBERS) return false;
        const i = emberCount++;
        // Embers are born on the horizon, as if the sea itself were smouldering.
        if (crackPoints.length && Math.random() > 0.2) {
            const p = crackPoints[Math.floor(rand(0, crackPoints.length))];
            ex[i] = p[0] + rand(-7, 7);
            ey[i] = p[1] + rand(-3, 2);
        } else {
            ex[i] = rand(0, width);
            ey[i] = horizonPx + rand(-2, 4);
        }
        if (scatter) ey[i] = rand(height * 0.16, Math.max(height * 0.2, horizonPx));
        ed[i] = rand(0.55, 1.45);
        es[i] = rand(1.2, 3.4) * (0.7 + ed[i] * 0.3);
        evx[i] = rand(-0.25, 0.25);
        evy[i] = -rand(0.45, 1.3) * ed[i];
        el[i] = scatter ? rand(0.2, 0.8) : 0;
        ep[i] = rand(0, Math.PI * 2);
        eb[i] = rand(0.55, 1);
        return true;
    }

    function killEmber(i) {
        emberCount--;
        if (i !== emberCount) {
            ex[i] = ex[emberCount]; ey[i] = ey[emberCount];
            evx[i] = evx[emberCount]; evy[i] = evy[emberCount];
            es[i] = es[emberCount]; el[i] = el[emberCount];
            ed[i] = ed[emberCount]; ep[i] = ep[emberCount];
            eb[i] = eb[emberCount];
        }
    }

    function spawnSparks(x, y, count) {
        for (let k = 0; k < count; k++) {
            if (sparkCount >= MAX_SPARKS) return;
            const i = sparkCount++;
            sx[i] = x;
            sy[i] = y;
            svx[i] = rand(-1.6, 1.6);
            svy[i] = rand(-2.2, 0.4);
            sl[i] = 1;
            sd[i] = rand(0.6, 1.1);
        }
    }

    function updateEmbers(dt, width, height) {
        const rate = 0.32 + flareIntensity * 0.75 + afterglow * 0.15;
        spawnCarry += dt * rate;
        while (spawnCarry >= 1) {
            spawnCarry -= 1;
            spawnEmber(width, height, false);
        }
        const lifeRate = 1 / (60 * 7);
        const wind = Math.sin(sceneTime * 0.18) * 0.22;
        for (let i = 0; i < emberCount; i++) {
            el[i] += dt * lifeRate * ed[i];
            // Buoyancy, a soft wind field and turbulence.
            const turb = Math.sin(ey[i] * 0.012 + sceneTime * 0.9 + ep[i]) * 0.14;
            evx[i] += (wind + turb - evx[i]) * 0.04 * dt;
            evy[i] += (-(0.55 + 0.9 * (1 - ed[i] * 0.3)) * (1 + flareIntensity * 0.6) - evy[i]) * 0.03 * dt;
            if (heatStrength > 0.01) {
                const hx = ex[i] - heatX, hy = ey[i] - heatY;
                const d2 = hx * hx + hy * hy;
                const r2 = HEAT_RADIUS * HEAT_RADIUS;
                if (d2 < r2) {
                    const f = (1 - d2 / r2) * heatStrength;
                    evx[i] += (hx / HEAT_RADIUS) * f * 1.4 + heatVX * f * 0.3;
                    evy[i] -= f * 1.1;
                }
            }
            ex[i] += evx[i] * dt * 1.6;
            ey[i] += evy[i] * dt * 1.6;

            let burst = false;
            for (let b = 0; b < cachedBubbles.length; b++) {
                const bb = cachedBubbles[b];
                if (ex[i] >= bb.left && ex[i] <= bb.right && ey[i] >= bb.top && ey[i] <= bb.bottom) {
                    spawnSparks(ex[i], Math.min(bb.bottom + 2, ey[i] + 3), 4 + Math.floor(rand(0, 3)));
                    burst = true;
                    break;
                }
            }
            if (burst || el[i] >= 1 || ey[i] < -20 || ex[i] < -40 || ex[i] > width + 40) {
                killEmber(i);
                i--;
            }
        }
    }

    function drawEmbers() {
        if (!emberSprites.length) return;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (let i = 0; i < emberCount; i++) {
            const life = el[i];
            const fade = Math.sin(Math.min(1, Math.max(0, life)) * Math.PI);
            const glow = eb[i] * (0.82 + 0.18 * Math.sin(sceneTime * 2.2 + ep[i]));
            const alpha = fade * glow * (0.76 + flareIntensity * 0.24);
            if (alpha <= 0.01) continue;
            // Newborn embers leave the horizon white-hot, cooling into amber and ruby cinders aloft.
            const tier = life < 0.24 ? 0 : (es[i] < 2.2 && life < 0.62 ? 1 : 2);
            const sprite = emberSprites[Math.min(emberSprites.length - 1, tier)];
            const size = sprite.size * (0.42 + es[i] * 0.15);
            ctx.globalAlpha = Math.min(1, alpha);
            ctx.drawImage(sprite.image, ex[i] - size / 2, ey[i] - size / 2, size, size);
        }
        ctx.restore();
    }

    function updateAndDrawSparks(dt) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.lineCap = 'round';
        for (let i = 0; i < sparkCount; i++) {
            sl[i] -= dt * 0.06 * sd[i];
            svy[i] += 0.08 * dt;
            svx[i] *= 1 - 0.03 * dt;
            sx[i] += svx[i] * dt * 1.5;
            sy[i] += svy[i] * dt * 1.5;
            if (sl[i] <= 0) {
                sparkCount--;
                if (i !== sparkCount) {
                    sx[i] = sx[sparkCount]; sy[i] = sy[sparkCount];
                    svx[i] = svx[sparkCount]; svy[i] = svy[sparkCount];
                    sl[i] = sl[sparkCount]; sd[i] = sd[sparkCount];
                }
                i--;
                continue;
            }
            ctx.strokeStyle = `rgba(255, ${Math.round(190 + 60 * sl[i])}, ${Math.round(120 * sl[i])}, ${0.9 * sl[i]})`;
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            ctx.moveTo(sx[i], sy[i]);
            ctx.lineTo(sx[i] - svx[i] * 2.2, sy[i] - svy[i] * 2.2);
            ctx.stroke();
        }
        ctx.restore();
    }

    function drawWaveOverlay(width, height) {
        if (!(waveProgress > 0 && waveProgress < 1)) return;
        const cxp = width * SUN_X, cyp = height * SUN_Y;
        const wr = waveProgress * 1.4 * Math.max(width, height);
        const ring = ctx.createRadialGradient(cxp, cyp, Math.max(0, wr - 110), cxp, cyp, wr + 110);
        const ra = (1 - waveProgress) * 0.34;
        ring.addColorStop(0, 'rgba(255, 190, 120, 0)');
        ring.addColorStop(0.5, `rgba(255, 190, 120, ${ra})`);
        ring.addColorStop(1, 'rgba(255, 190, 120, 0)');
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = ring;
        ctx.fillRect(0, 0, width, height);
        ctx.restore();
    }

    // ═══════════════════════════════════════════════════════════════
    //  ERUPTION CYCLE
    // ═══════════════════════════════════════════════════════════════

    function updateFlare(dt, time) {
        if (time >= nextFlareTime && !flareActive) {
            flareActive = true;
            flareStart = time;
            nextFlareTime = time + FLARE_DURATION + rand(FLARE_MIN, FLARE_MAX);
            // Erupt toward the open sky, away from the bottom right corner.
            flareAngle = rand(Math.PI * 0.55, Math.PI * 1.9);
            flareCount++;
            setSceneState('flare');
        }
        const elapsed = time - flareStart;
        if (flareActive && elapsed >= FLARE_DURATION) {
            flareActive = false;
            afterglow = 1;
            setSceneState('calm');
        }
        if (flareActive) {
            const rise = smooth(elapsed / FLARE_RISE);
            const decay = 1 - smooth((elapsed - FLARE_HOLD_UNTIL) / (FLARE_DURATION - FLARE_HOLD_UNTIL));
            flareIntensity = rise * decay;
            waveProgress = elapsed >= WAVE_START ? Math.min(1, (elapsed - WAVE_START) / WAVE_DURATION) : 0;
        } else {
            flareIntensity = 0;
            waveProgress = 0;
        }
        flash = waveProgress > 0 && waveProgress < 1 ? (1 - waveProgress) * 0.9 : 0;
        if (flash > 0.01 || flashApplied) applyFlashVariable(flash);
        afterglow *= Math.exp(-dt / 60 * 0.25);
        if (afterglow < 0.005) afterglow = 0;
        sceneTime += dt / 60;
        glintAngle += dt / 60 * 0.06;
        heatStrength *= Math.exp(-dt * 0.1);
        rippleStrength *= Math.exp(-dt * 0.005);
        if (rippleStrength < 0.004) rippleStrength = 0;
    }

    // ═══════════════════════════════════════════════════════════════
    //  WEBGL SKY AND SEA RENDER
    // ═══════════════════════════════════════════════════════════════

    function renderSky() {
        if (!skyActive || !gl) return;
        const aspect = skyCanvas.width / Math.max(1, skyCanvas.height);
        gl.useProgram(skyProgram);
        gl.uniform1f(uTime, sceneTime);
        gl.uniform2f(uRes, skyCanvas.width, skyCanvas.height);
        gl.uniform2f(uSun, aspect * SUN_X, SUN_Y);
        gl.uniform1f(uRadius, SUN_RADIUS);
        gl.uniform1f(uFlare, flareIntensity);
        gl.uniform1f(uFlareAngle, flareAngle);
        gl.uniform1f(uWave, waveProgress);
        gl.uniform1f(uGlint, glintAngle);
        gl.uniform1f(uFlash, flash);
        gl.uniform1f(uGlow, afterglow);
        gl.uniform1f(uHorizon, Math.max(0.05, Math.min(0.95, horizonPx / viewHeight)));
        gl.uniform3f(uRipple, rippleX / viewHeight, rippleY / viewHeight, rippleStrength);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
    }

    // ═══════════════════════════════════════════════════════════════
    //  MAIN LOOP
    // ═══════════════════════════════════════════════════════════════

    function render(time) {
        if (!active || !ctx) return;
        const rect = canvas.getBoundingClientRect();
        const width = Math.max(1, Math.round(rect.width));
        const height = Math.max(1, Math.round(rect.height));
        const dt = lastTime ? Math.max(0, Math.min(2.5, (time - lastTime) / (1000 / 60))) : 1;
        lastTime = time;

        updateFlare(dt, time);
        updateBubbleBounds(time);

        renderSky();

        if (sctx) {
            sctx.clearRect(0, 0, width, height);
            // The WebGL pass already paints sky and sea; the 2D layers only stand in for it.
            if (!skyActive) {
                drawEclipse2D(width, height);
                drawPlain(width, height);
            }
        }

        ctx.clearRect(0, 0, width, height);
        updateEmbers(dt, width, height);
        drawEmbers();
        updateAndDrawSparks(dt);
        drawWaveOverlay(width, height);

        animationId = window.requestAnimationFrame(render);
    }

    function onPointerMove(event) {
        if (!active || !canvas) return;
        const rect = canvas.getBoundingClientRect();
        const x = event.clientX - rect.left;
        const y = event.clientY - rect.top;
        const now = performance.now();
        const elapsed = Math.max(8, now - heatLastTime);
        if (heatLastTime) {
            const vx = (x - heatX) / elapsed * 16;
            const vy = (y - heatY) / elapsed * 16;
            heatVX = vx;
            heatStrength = Math.min(1, heatStrength + Math.hypot(vx, vy) * 0.05);
            // Touching the water rings it: the faster the stroke, the stronger the ripples.
            if (y > horizonPx) {
                rippleX = x;
                rippleY = y;
                rippleStrength = Math.min(1, rippleStrength + Math.hypot(vx, vy) * 0.07 + 0.06);
            }
        }
        heatX = x;
        heatY = y;
        heatLastTime = now;
    }

    function onPointerLeave() {
        heatStrength = 0;
        heatLastTime = 0;
    }

    function start() {
        if (active || !shouldRun()) return;
        ensureCanvas();
        if (!ctx) return;

        if (initSkyGL()) {
            skyActive = true;
        }

        active = true;
        canvas.style.display = 'block';
        if (sceneCanvas) sceneCanvas.style.display = 'block';
        if (skyCanvas) skyCanvas.style.display = 'block';
        flareActive = false;
        flareIntensity = 0;
        waveProgress = 0;
        flash = 0;
        afterglow = 0;
        heatStrength = 0;
        heatLastTime = 0;
        rippleStrength = 0;
        glintAngle = rand(-1.2, 0.2);
        resize();
        nextFlareTime = performance.now() + rand(6000, 11000);
        lastTime = 0;
        setSceneState('calm');
        animationId = window.requestAnimationFrame(render);
    }

    function stop() {
        active = false;
        if (animationId) {
            window.cancelAnimationFrame(animationId);
            animationId = null;
        }
        if (canvas) canvas.style.display = 'none';
        if (sceneCanvas) sceneCanvas.style.display = 'none';
        if (skyCanvas) skyCanvas.style.display = 'none';
        flash = 0;
        if (flashApplied) applyFlashVariable(0);
        setSceneState(null);
    }

    function sync() {
        if (shouldRun()) {
            start();
        } else {
            stop();
        }
    }

    function init() {
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', init, { once: true });
            return;
        }

        chatBox = document.getElementById('chat-box');

        if (typeof ResizeObserver !== 'undefined' && chatBox) {
            resizeObserver = new ResizeObserver(() => {
                if (active) resize();
            });
            resizeObserver.observe(chatBox);
        }

        const footer = document.querySelector('.app-footer');
        if (footer && typeof ResizeObserver !== 'undefined') {
            new ResizeObserver(() => { if (active) resize(); }).observe(footer);
        }

        if (chatBox) {
            chatBox.addEventListener('pointermove', onPointerMove, { passive: true });
            chatBox.addEventListener('pointerleave', onPointerLeave, { passive: true });
        }

        window.addEventListener('aurago:themechange', sync);
        window.addEventListener('resize', () => {
            if (active) resize();
            sync();
        });

        document.addEventListener('visibilitychange', () => {
            if (document.hidden) stop(); else sync();
        });

        if (window.matchMedia) {
            const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
            if (mq.addEventListener) mq.addEventListener('change', sync);
            else if (mq.addListener) mq.addListener(sync);
        }

        if (typeof MutationObserver !== 'undefined') {
            new MutationObserver(sync).observe(document.documentElement, {
                attributes: true, attributeFilter: ['data-theme']
            });
        }

        sync();
    }

    window.AuraGoDarkSun = { start, stop, sync };
    init();
})();
