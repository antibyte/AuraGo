/* The bronze armillary sphere of the Dark Sun chat theme. Built here from hoops and turned parts, no model file.
   Unit: radius of the outer ring. The ring that the titan holds stands still, everything inside turns. */
(() => {
    'use strict';

    // Rows of bronze.webp from top to bottom, see ROWS in assets/chat-dark-sun/maps.py.
    const ROWS = { band0: [0.00781, 0.17969], band1: [0.19531, 0.36719], scale0: [0.38281, 0.53125], scale1: [0.54688, 0.69531], plain: [0.71094, 0.85156], rim: [0.86719, 0.92969] };
    const TAU = Math.PI * 2;

    class Builder {
        constructor() { this.p = []; this.n = []; this.t = []; this.uv = []; this.index = []; }
        /* A sheet between two rows of points. at(i, j) gives position, normal, tangent and place on the sheet of metal. */
        grid(rows, columns, at) {
            const base = this.p.length / 3;
            for (let j = 0; j <= rows; j++) for (let i = 0; i <= columns; i++) {
                const q = at(i / columns, j / rows);
                this.p.push(...q.p); this.n.push(...q.n); this.t.push(...q.t, q.hand || 1); this.uv.push(q.u, q.v);
            }
            for (let j = 0; j < rows; j++) for (let i = 0; i < columns; i++) {
                const a = base + j * (columns + 1) + i, b = a + 1, c = a + columns + 1, d = c + 1;
                this.index.push(a, b, d, a, d, c);
            }
        }
        geometry() {
            const g = new THREE.BufferGeometry();
            g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
            g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
            g.setAttribute('tangent', new THREE.Float32BufferAttribute(this.t, 4));
            g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
            g.setIndex(this.index);
            return g;
        }
    }

    /* A hoop around the Y axis with a rectangular section and worn edges.
       r0, r1: inner and outer radius, h: height. faces: rows of the sheet for each side; sectors: how often a row goes round. */
    function hoop(to, { r0, r1, h, faces = {}, sectors = {}, steps = 180, bevel = 0.012 }) {
        const w = r1 - r0, b = Math.min(bevel, w * 0.3, h * 0.3), y = h / 2;
        const sides = [
            { name: 'outer', from: [r1, -y + b], to: [r1, y - b], n: [1, 0] },
            { name: 'top', from: [r1 - b, y], to: [r0 + b, y], n: [0, 1] },
            { name: 'inner', from: [r0, y - b], to: [r0, -y + b], n: [-1, 0] },
            { name: 'bottom', from: [r0 + b, -y], to: [r1 - b, -y], n: [0, -1] }
        ];
        sides.forEach((side, k) => {
            const row = faces[side.name] || 'plain', many = sectors[side.name] || Math.max(1, Math.round(3 * r1)), pair = row === 'band' || row === 'scale';
            const next = sides[(k + 1) % 4], part = Math.max(3, Math.round(steps / many));
            for (let s = 0; s < many; s++) {
                const [v0, v1] = ROWS[pair ? row + (s % 2) : row], a0 = s / many * TAU, a1 = (s + 1) / many * TAU, thin = pair || row === 'rim' ? 1 : Math.min(1, Math.hypot(side.to[0] - side.from[0], side.to[1] - side.from[1]) / 0.13);
                // From the front the writing runs to the right, so the angle runs backwards on the outer side.
                to.grid(1, part, (i, j) => {
                    const a = a0 + (a1 - a0) * i, c = Math.cos(a), z = Math.sin(a), r = side.from[0] + (side.to[0] - side.from[0]) * j, up = side.from[1] + (side.to[1] - side.from[1]) * j;
                    const flip = side.name === 'outer' || side.name === 'top';
                    return { p: [c * r, up, -z * r], n: [c * side.n[0], side.n[1], -z * side.n[0]], t: [-z, 0, -c], hand: 1, u: flip ? i : 1 - i,
                        v: 1 - (side.name === 'outer' || side.name === 'bottom' ? v1 + (v0 - v1) * (0.5 + (j - 0.5) * thin) : v0 + (v1 - v0) * (0.5 + (j - 0.5) * thin)) };
                });
                // Worn edge to the next side: bright metal from the rim of the plain row.
                to.grid(2, part, (i, j) => {
                    const a = a0 + (a1 - a0) * i, c = Math.cos(a), z = Math.sin(a), q = j * Math.PI / 2;
                    const nr = side.n[0] * Math.cos(q) + next.n[0] * Math.sin(q), ny = side.n[1] * Math.cos(q) + next.n[1] * Math.sin(q);
                    const cr = side.to[0] - side.n[0] * b, cy = side.to[1] - side.n[1] * b;
                    return { p: [c * (cr + nr * b), cy + ny * b, -z * (cr + nr * b)], n: [c * nr, ny, -z * nr], t: [-z, 0, -c], u: i * 2, v: 1 - ROWS.plain[0] - 0.0015 - j * 0.002 };
                });
            }
        });
    }

    /* A turned part around the Y axis: profile of [radius, height], smooth. */
    function turned(to, profile, place, steps = 32, wrap = 2) {
        const m = place || new THREE.Matrix4(), nm = new THREE.Matrix3().getNormalMatrix(m), p = new THREE.Vector3(), n = new THREE.Vector3(), t = new THREE.Vector3(), way = [0];
        for (let i = 1; i < profile.length; i++) way.push(way[i - 1] + Math.hypot(profile[i][0] - profile[i - 1][0], profile[i][1] - profile[i - 1][1]));
        const [v0, v1] = ROWS.plain, long = way[way.length - 1] || 1;
        to.grid(profile.length - 1, steps, (i, j) => {
            const k = Math.round(j * (profile.length - 1)), a = i * TAU, c = Math.cos(a), s = Math.sin(a), before = profile[Math.max(0, k - 1)], after = profile[Math.min(profile.length - 1, k + 1)];
            let nr = after[1] - before[1], ny = before[0] - after[0]; const l = Math.hypot(nr, ny) || 1; nr /= l; ny /= l;
            p.set(c * profile[k][0], profile[k][1], -s * profile[k][0]).applyMatrix4(m); n.set(c * nr, ny, -s * nr).applyMatrix3(nm).normalize(); t.set(-s, 0, -c).applyMatrix3(nm).normalize();
            const near = way[k] / long;
            return { p: p.toArray(), n: n.toArray(), t: t.toArray(), u: i * wrap * 0.25 + near * 0.13, v: 1 - (v0 + (v1 - v0) * (0.08 + 0.84 * near)) };
        });
    }
    const curve = (points, n) => new THREE.CatmullRomCurve3(points.map(([x, y]) => new THREE.Vector3(x, y, 0)), false, 'catmullrom', 0.5).getPoints(n).map(q => [Math.max(0, q.x), q.y]);
    const place = (x, y, z, axis, scale = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis), new THREE.Vector3(scale, scale, scale));
    const KNOB = curve([[0, 0.092], [0.022, 0.086], [0.034, 0.066], [0.030, 0.046], [0.015, 0.034], [0.020, 0.024], [0.034, 0.016], [0.036, 0.004], [0.030, -0.012]], 22);

    const parts = {
        /* Fixed: the big graduated ring (its axis points to the viewer) and the pins of the pole axis. */
        frame(b) {
            hoop(b, { r0: 0.895, r1: 1.0, h: 0.062, faces: { top: 'scale', bottom: 'scale', outer: 'rim', inner: 'plain' }, sectors: { top: 4, bottom: 4, outer: 8 }, steps: 256, bevel: 0.010 });
            for (let i = 0; i < 8; i++) {
                const a = (i + 0.5) / 8 * TAU, out = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
                if (i % 2 === 0) turned(b, KNOB, place(out.x * 0.995, 0, out.z * 0.995, out, 0.85), 24);
            }
        },
        /* The broad band with the twelve signs. */
        band(b) {
            hoop(b, { r0: 0.822, r1: 0.868, h: 0.235, faces: { outer: 'band', inner: 'band', top: 'rim', bottom: 'rim' }, sectors: { outer: 2, inner: 2, top: 10, bottom: 10 }, steps: 256, bevel: 0.010 });
        },
        /* Two meridians, equator, tropics and polar circles: a cage that turns about the pole axis. */
        cage(b) {
            const tilt = new Builder(), turn = (from, to, m) => {
                const base = to.p.length / 3, v = new THREE.Vector3(), nm = new THREE.Matrix3().getNormalMatrix(m);
                for (let i = 0; i < from.p.length; i += 3) {
                    to.p.push(...v.fromArray(from.p, i).applyMatrix4(m).toArray()); to.n.push(...v.fromArray(from.n, i).applyMatrix3(nm).normalize().toArray());
                    const k = i / 3 * 4; to.t.push(...v.fromArray(from.t, k).applyMatrix3(nm).normalize().toArray(), from.t[k + 3]);
                }
                to.uv.push(...from.uv); from.index.forEach(i => to.index.push(i + base));
            };
            const R = 0.775;
            hoop(tilt, { r0: R - 0.040, r1: R, h: 0.030, steps: 192, bevel: 0.007 });
            for (const a of [0, Math.PI / 2]) turn(tilt, b, new THREE.Matrix4().makeRotationY(a).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2)));
            hoop(b, { r0: R - 0.034, r1: R + 0.008, h: 0.052, faces: { outer: 'rim', inner: 'plain' }, sectors: { outer: 8 }, steps: 192, bevel: 0.008 });
            for (const angle of [23.4, -23.4, 66.6, -66.6]) {
                const s = Math.sin(angle * Math.PI / 180) * (R - 0.012), r = Math.cos(angle * Math.PI / 180) * (R - 0.012), ring1 = new Builder();
                hoop(ring1, { r0: r - 0.026, r1: r + 0.006, h: 0.020, steps: 160, bevel: 0.006 });
                turn(ring1, b, new THREE.Matrix4().makeTranslation(0, s, 0));
            }
            const rod = curve([[0.0, 0.93], [0.012, 0.925], [0.014, 0.80], [0.040, 0.785], [0.042, 0.765], [0.016, 0.75], [0.012, 0.50], [0.022, 0.47], [0.012, 0.44], [0.012, 0.30]], 40);
            turned(b, rod.map(([r, y]) => [r, y]), place(0, 0, 0, new THREE.Vector3(0, 1, 0)), 20);
            turned(b, rod, new THREE.Matrix4().makeRotationX(Math.PI), 20);
        },
        /* Fork with the sighting tube; it follows the sun. The tube lies along +Z of its own axes. */
        gimbal(b) {
            hoop(b, { r0: 0.655, r1: 0.700, h: 0.040, faces: { outer: 'rim' }, sectors: { outer: 7 }, steps: 176, bevel: 0.008 });
        },
        tube(b) {
            const line = curve([[0.0, -0.98], [0.034, -0.98], [0.048, -0.965], [0.050, -0.93], [0.036, -0.90], [0.036, -0.60], [0.046, -0.585], [0.046, -0.555], [0.038, -0.54], [0.040, 0.30], [0.052, 0.32], [0.052, 0.37], [0.043, 0.39],
                [0.046, 0.92], [0.058, 0.94], [0.060, 1.00], [0.050, 1.02], [0.050, 1.42], [0.066, 1.45], [0.070, 1.54], [0.060, 1.56], [0.050, 1.55], [0.044, 1.50], [0.0, 1.49]], 150);
            turned(b, line, new THREE.Matrix4().makeRotationX(Math.PI / 2), 36, 1);
        }
    };

    const CORE_VERTEX = 'out vec3 vN, vAt; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vAt = w.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }';
    /* A ball of black glass with a small sun asleep in it. */
    const CORE_FRAGMENT = `
        in vec3 vN, vAt; out vec4 color; uniform float uHeat, uTime;
        void main() {
            vec3 n = normalize(vN), v = normalize(cameraPosition - vAt); float edge = dot(n, v), nv = max(edge, 0.10);
            vec3 r = reflect(-v, n), c = mix(vec3(0.075, 0.016, 0.004), dome(vec3(r.x, max(r.y, 0.0), r.z)) * 1.25, smoothstep(-0.22, 0.16, r.y));
            c += sunLight(r, 420.0) * 3.2 + sunLight(r, 40.0) * 0.10;
            float f = 0.05 + 0.95 * pow(1.0 - nv, 5.0); c *= f * 1.8 + 0.05;
            // Two windows of light on the polished glass.
            c += (uRim * 0.5 + vec3(0.30, 0.26, 0.22)) * (pow(max(dot(r, normalize(vec3(0.42, 0.70, 0.58))), 0.0), 90.0) * 0.9 + pow(max(dot(r, normalize(vec3(-0.72, 0.30, 0.62))), 0.0), 34.0) * 0.10);
            // Swirling fire below the surface; two shells move against each other.
            vec3 i = refract(-v, n, 0.72); vec2 a = i.xy * 2.6 + n.xy * 1.2, b = i.xy * 5.2 - n.xy * 0.8;
            float t = uTime * (0.10 + uHeat * 0.35);
            vec2 w = vec2(noise(a + t), noise(a.yx - t * 0.8 + 4.0)) - 0.5;
            float s = noise(a * 1.4 + w * 2.6 + t * 0.6) * 0.6 + noise(b + w * 3.6 - t) * 0.4;
            float s2 = noise(a * 3.1 - w * 3.0 - t * 0.9), vein = pow(1.0 - abs(s * 2.0 - 1.0), 11.0) + 0.6 * pow(1.0 - abs(s2 * 2.0 - 1.0), 14.0), mid = pow(nv, 1.6);
            // Awake, it is a small sun: dark red cells, orange fire between them, bright seams, a darker rim.
            float cell = smoothstep(0.30, 0.74, s) * smoothstep(0.12, 0.72, s2), glow = uHeat * uHeat, seam = pow(1.0 - abs(s * 2.0 - 1.0), 7.0) + 0.7 * pow(1.0 - abs(s2 * 2.0 - 1.0), 9.0);
            c = c * (1.0 - 0.6 * uHeat) + mix(vec3(0.42, 0.012, 0.0), vec3(1.0, 0.16, 0.010), cell) * (0.09 + 0.75 * cell) * uHeat * mid;
            c += mix(vec3(1.0, 0.16, 0.02), vec3(1.0, 0.62, 0.22), min(vein, 1.0)) * vein * 0.05 * mid + mix(vec3(1.0, 0.13, 0.008), vec3(1.0, 0.60, 0.16), smoothstep(0.1, 0.9, seam)) * seam * seam * glow * 4.6 * mid;
            c += vec3(1.0, 0.34, 0.07) * exp(-(1.0 - nv) * 5.0) * glow * 0.10 + vec3(1.0, 0.14, 0.01) * pow(1.0 - nv, 3.0) * glow * 0.7;
            color = vec4(c * smoothstep(-0.10, 0.22, edge), 1.0);
        }`;

    /* maps: { base, relief, surface, glow }; uniforms: those of the sky. */
    function create({ maps, environment, sky, time, at, radius }) {
        const { SKY, NOISE } = window.AuraDarkSunSky, root = new THREE.Group(), trash = [], heat = { value: 0 }, script = { value: 0 };
        const metal = new THREE.MeshStandardMaterial({ map: maps.base, normalMap: maps.relief, roughnessMap: maps.surface, metalnessMap: maps.surface, aoMap: maps.surface, emissiveMap: maps.glow, emissive: new THREE.Color(1.0, 0.34, 0.06),
            emissiveIntensity: 0, roughness: 1, metalness: 1, envMap: environment, envMapIntensity: 1, toneMapped: false });
        metal.normalScale.set(0.85, 0.85); metal.color.setRGB(1.28, 1.18, 0.98);
        // The channels lie as: red shade, green roughness, blue metal, as the renderer expects them. The glow runs round as a wave.
        metal.onBeforeCompile = shader => {
            shader.uniforms.uScript = script; shader.uniforms.uSphereTime = time;
            shader.fragmentShader = 'uniform float uScript, uSphereTime;\n' + shader.fragmentShader.replace('#include <emissivemap_fragment>',
                `#include <emissivemap_fragment>
                 totalEmissiveRadiance *= uScript * (0.55 + 0.45 * sin(vEmissiveMapUv.x * 12.566 - uSphereTime * 3.1));`)
                // At a grazing angle even dark bronze mirrors the sky, one picture point wide: darkened there. And the worn edges always catch some light: pressed together before the samples of a pixel are averaged, or they would stay jagged.
                .replace('#include <opaque_fragment>', `outgoingLight *= mix(0.30, 1.0, smoothstep(0.02, 0.34, dot(normal, normalize(vViewPosition))));
                    outgoingLight /= 1.0 + max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b)) * 0.42;
                    #include <opaque_fragment>`);
        };
        metal.emissiveIntensity = 1;
        trash.push(metal);
        const group = (name, parent) => {
            const b = new Builder(); parts[name](b);
            const g = b.geometry(), mesh = new THREE.Mesh(g, metal), holder = new THREE.Group();
            mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; holder.add(mesh); (parent || root).add(holder); trash.push(g);
            return holder;
        };
        const frame = group('frame'), band = group('band'), pole = new THREE.Group(), cage = group('cage', pole), gimbal = group('gimbal'), tube = group('tube');
        root.add(pole);
        frame.rotation.set(Math.PI / 2, 0, 0);
        const ball = new THREE.SphereGeometry(0.33, 64, 40);
        const glass = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: CORE_VERTEX, fragmentShader: NOISE + SKY + CORE_FRAGMENT, uniforms: { ...sky, uHeat: heat, uTime: time }, toneMapped: false });
        const core = new THREE.Mesh(ball, glass); core.castShadow = true; root.add(core); trash.push(ball, glass);
        root.position.set(...at); root.scale.setScalar(radius); root.rotation.y = 0.42;

        const state = { spin: 0, speed: 0.05, band: 0, swing: 0, swingSpeed: 0, line: 0 }, aim = new THREE.Vector3(), local = new THREE.Vector3(), now = new THREE.Vector3(0.6, 0.35, -0.7).normalize(), q = new THREE.Quaternion(), forward = new THREE.Vector3(0, 0, 1);
        const axis = new THREE.Vector3(-0.30, 0.94, 0.16).normalize();
        pole.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis);
        /* target: direction the tube looks to. busy, align: 0 to 1. */
        function update(dt, clock, { target, busy, align, warmth, jolt }) {
            if (jolt) state.swingSpeed += jolt;
            state.swingSpeed += (-state.swing * 9 - state.swingSpeed * 0.9) * dt; state.swing += state.swingSpeed * dt;
            const wish = 0.05 + busy * 1.55;
            state.speed += (wish * (1 - align) - state.speed) * Math.min(1, dt * (align > 0.2 ? 2.4 : 0.8));
            state.spin += state.speed * dt; state.band += state.speed * dt * 0.42;
            // When the answer is there all rings swing into one plane.
            const even = value => { const turn = Math.round(value / Math.PI) * Math.PI; return value + (turn - value) * align; };
            cage.rotation.y = even(state.spin);
            band.rotation.set(-0.20 + Math.sin(clock * 0.21) * 0.015 + state.swing * 0.30, 0, 0.27 + state.swing * 0.45); band.children[0].rotation.y = -state.band;
            gimbal.rotation.set(even(state.spin * 0.74 + 0.9), 0.5 * (1 - align), 0.35 + state.spin * 0.31 * (1 - align) + state.swing * 0.5);
            aim.copy(target).normalize(); now.lerp(aim, Math.min(1, dt * 1.7)).normalize();
            local.copy(now).applyQuaternion(q.copy(root.quaternion).invert()); tube.quaternion.setFromUnitVectors(forward, local);
            root.rotation.z = state.swing * 0.035;
            heat.value += ((0.10 + busy * 0.80 + align * 0.55 + warmth * 0.2) - heat.value) * Math.min(1, dt * 1.6);
            script.value += ((0.015 + busy * 1.9 + align * 2.6 + warmth * 0.5) - script.value) * Math.min(1, dt * 1.8);
        }
        const tip = new THREE.Vector3();
        return {
            root, core, metal, update, state, heat,
            /* End of the sighting tube in the world. */
            tip() { root.updateMatrixWorld(); return tip.set(0, 0, 1.55).applyMatrix4(tube.matrixWorld); },
            dispose() { trash.forEach(one => one.dispose()); }
        };
    }

    window.AuraDarkSunSphere = { create };
})();
