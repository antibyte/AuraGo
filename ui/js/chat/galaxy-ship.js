/* The research ship of the Galaxy theme: model, light, engines, position lights, scanner and the probes it launches.
   It has its own camera at the origin that looks along -Z. */
(() => {
    'use strict';

    const FOCAL = 1.6;              // picture height 1 at this distance
    const PROBE_S = 5.2;            // flight time of a probe
    const TRAIL = 72;

    const GLOW_VERTEX = `
        attribute float size; attribute vec3 tint; varying vec3 vTint;
        uniform float uPixels;
        void main() {
            vTint = tint; vec4 p = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * p;
            float s = size * uPixels / max(-p.z, 0.1);
            vTint *= min(1.0, s / 2.5); gl_PointSize = clamp(s, 2.5, 420.0);
        }`;
    const GLOW_FRAGMENT = `
        varying vec3 vTint;
        void main() { float r = length(gl_PointCoord - 0.5) * 2.0; float g = max(0.0, 1.0 - r); gl_FragColor = vec4(vTint * (g * g * 0.35 + exp(-r * r * 26.0)), 1.0); }`;

    const PLUME_VERTEX = 'varying vec2 vUv; varying vec3 vN, vP; void main() { vUv = uv; vec4 p = modelViewMatrix * vec4(position, 1.0); vP = p.xyz; vN = normalMatrix * normal; gl_Position = projectionMatrix * p; }';
    const PLUME_FRAGMENT = `
        varying vec2 vUv; varying vec3 vN, vP; uniform float uTime, uPower;
        void main() {
            // Edge samples can lie just outside the surface; a power of a negative number would be a black dot.
            float along = clamp(1.0 - vUv.y, 0.0, 1.0), facing = abs(dot(normalize(vN), normalize(-vP)));
            float streak = 0.72 + 0.28 * sin(vUv.x * 62.83 * 3.0 + sin(uTime * 3.0 + along * 5.0));
            float pulse = 0.9 + 0.1 * sin(uTime * 9.0 - along * 14.0);
            float a = pow(facing, 1.6) * pow(1.0 - along, 2.4) * streak * pulse * uPower;
            gl_FragColor = vec4(mix(vec3(0.10, 0.42, 1.0), vec3(0.55, 0.85, 1.0), pow(1.0 - along, 5.0)) * a, 1.0);
        }`;
    const BEAM_FRAGMENT = `
        varying vec2 vUv; varying vec3 vN, vP; uniform float uTime, uPower;
        void main() {
            // Edge samples can lie just outside the surface; a power of a negative number would be a black dot.
            float along = clamp(1.0 - vUv.y, 0.0, 1.0), facing = abs(dot(normalize(vN), normalize(-vP)));
            float bands = 0.55 + 0.45 * smoothstep(0.55, 1.0, fract(along * 5.0 - uTime * 0.7));
            float a = pow(facing, 1.3) * pow(1.0 - along, 1.5) * smoothstep(0.0, 0.03, along) * bands * uPower;
            gl_FragColor = vec4(vec3(0.20, 0.72, 1.0) * a, 1.0);
        }`;

    function additive(vertexShader, fragmentShader, uniforms, side) {
        return new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms, side: side || THREE.FrontSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
    }

    /* gltf: the loaded model, environment: prefiltered picture of the surroundings, launched and arrived: callbacks. */
    function create(gltf, environment) {
        const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(2 * Math.atan(0.5 / FOCAL) * 180 / Math.PI, 1, 0.1, 400);
        const ship = new THREE.Group(), body = gltf.scene, node = name => body.getObjectByName(name);
        const at = prefix => { const list = []; body.traverse(n => { if (n.name.replace(/[._]/g, '').startsWith(prefix) && /\d$/.test(n.name)) list.push(n); }); return list; };
        ship.add(body); scene.add(ship);
        scene.environment = environment;
        const ring = node('ring'), dish = node('dish'), probe = node('probe');
        const glowing = [], engineMaterials = [];
        body.traverse(n => {
            if (!n.isMesh) return;
            n.castShadow = n.receiveShadow = true;
            if (n.material.map) n.material.map.anisotropy = 8;
            if (n.material.emissiveMap && !glowing.includes(n.material)) glowing.push(n.material);
            if (n.material.name === 'engine' && !engineMaterials.includes(n.material)) engineMaterials.push(n.material);
        });
        glowing.forEach(m => { m.emissiveIntensity = 3.2; });
        engineMaterials.forEach(m => { m.emissive.set(0.16, 0.55, 1.0); m.emissiveIntensity = 7; });

        // The disk is a wide warm lamp far behind the bow; its light is what models the hull.
        const key = new THREE.DirectionalLight(0xffcaa0, 3.4), cool = new THREE.DirectionalLight(0x6d9dff, 0.75);
        key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0006; key.shadow.normalBias = 0.02;
        Object.assign(key.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 1, far: 40 });
        scene.add(key, key.target, cool, cool.target);

        const time = { value: 0 }, thrust = { value: 1 }, scan = { value: 0 }, pixels = { value: 1080 * FOCAL };
        const plumeGeometry = new THREE.CylinderGeometry(0.24, 0.10, 2.6, 40, 1, true);
        plumeGeometry.translate(0, -1.3, 0); plumeGeometry.rotateX(Math.PI / 2);
        const plumeMaterial = additive(PLUME_VERTEX, PLUME_FRAGMENT, { uTime: time, uPower: thrust }, THREE.DoubleSide);
        const engines = at('engine'), beacons = at('beacon');
        engines.forEach(e => { const plume = new THREE.Mesh(plumeGeometry, plumeMaterial); plume.castShadow = false; e.add(plume); });
        const beamGeometry = new THREE.CylinderGeometry(0.02, 1.5, 15, 48, 1, true);
        beamGeometry.translate(0, -7.5, 0); beamGeometry.rotateX(-Math.PI / 2);
        const beamMaterial = additive(PLUME_VERTEX, BEAM_FRAGMENT, { uTime: time, uPower: scan }, THREE.DoubleSide);
        const beam = new THREE.Mesh(beamGeometry, beamMaterial);
        (node('scanner') || ship).add(beam);

        // Every light point of ship, probes and trails sits in one draw call.
        const flights = [0, 1, 2].map(() => ({ active: false, t: 0, model: null, path: null, trail: new Float32Array(TRAIL * 3), done: null }));
        const count = engines.length + beacons.length + 1 + flights.length * (TRAIL + 1);
        const dots = new THREE.BufferGeometry();
        ['position', 'tint'].forEach(name => dots.setAttribute(name, new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage)));
        dots.setAttribute('size', new THREE.BufferAttribute(new Float32Array(count), 1).setUsage(THREE.DynamicDrawUsage));
        const dotMaterial = additive(GLOW_VERTEX, GLOW_FRAGMENT, { uPixels: pixels });
        const points = new THREE.Points(dots, dotMaterial);
        points.frustumCulled = false; scene.add(points);
        if (probe) {
            probe.removeFromParent(); probe.position.set(0, 0, 0); probe.quaternion.identity();
            flights.forEach((f, i) => { f.model = i ? probe.clone() : probe; f.model.visible = false; scene.add(f.model); });
        }

        const v = new THREE.Vector3(), w = new THREE.Vector3(), warm = new THREE.Color(0xffcaa0), ember = new THREE.Color(0xff3a16);
        const home = new THREE.Vector3(), base = new THREE.Quaternion(), turn = new THREE.Quaternion(), euler = new THREE.Euler();
        let cursor = 0;
        const dot = (p, size, r, g, b) => {
            dots.attributes.position.setXYZ(cursor, p.x, p.y, p.z); dots.attributes.tint.setXYZ(cursor, r, g, b); dots.attributes.size.setX(cursor, size); cursor++;
        };

        /* Pose: picture position of the ring in window heights from the centre, distance, direction of the bow, lean. */
        function place(x, y, distance, bow, lean) {
            home.set(x / FOCAL * distance, y / FOCAL * distance, -distance);
            const forward = v.fromArray(bow).normalize(), right = new THREE.Vector3(0, 1, 0).cross(forward).normalize();
            const m = new THREE.Matrix4().makeBasis(right, new THREE.Vector3().crossVectors(forward, right), forward);
            base.setFromRotationMatrix(m).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), lean));
        }
        function lightFrom(x, y, z) {
            key.position.copy(home).add(w.set(x, y, z).normalize().multiplyScalar(18)); key.target.position.copy(home);
            cool.position.copy(home).add(w.set(-0.7, 0.8, 0.9).multiplyScalar(10)); cool.target.position.copy(home);
        }
        function resize(width, height) {
            camera.aspect = width / height; camera.updateProjectionMatrix(); pixels.value = height * FOCAL;
        }
        /* Sends a probe to a place of the picture, in window heights from the centre. Returns its start in the same measure. */
        function launch(x, y, arrived) {
            const f = flights.find(one => !one.active);
            if (!f) return null;
            ship.updateMatrixWorld(true);
            const bay = node('probe_bay') || ship, from = bay.getWorldPosition(new THREE.Vector3());
            const bow = new THREE.Vector3(0, 0, 1).applyQuaternion(ship.quaternion), far = 120;
            const down = new THREE.Vector3(0, -1, 0).applyQuaternion(ship.quaternion);
            f.path = new THREE.CubicBezierCurve3(from, from.clone().addScaledVector(down, 1.5).addScaledVector(bow, 1.2), from.clone().addScaledVector(bow, 14).add(new THREE.Vector3(1, 1.2, 0)), new THREE.Vector3(x / FOCAL * far, y / FOCAL * far, -far));
            f.active = true; f.t = 0; f.done = arrived; for (let i = 0; i < TRAIL; i++) from.toArray(f.trail, i * 3);
            if (f.model) f.model.visible = true;
            return { x: from.x / -from.z * FOCAL, y: from.y / -from.z * FOCAL };
        }

        /* state: heat 0..1, ember 0..1, alarm 0..1, px and py: pointer -1..1 */
        function update(dt, now, state) {
            time.value = now;
            euler.set(Math.sin(now * 0.11) * 0.012 + state.py * 0.010, Math.sin(now * 0.083 + 1) * 0.014 + state.px * 0.016, Math.sin(now * 0.07 + 2) * 0.016);
            ship.quaternion.copy(base).premultiply(turn.setFromEuler(euler));
            ship.position.copy(home); ship.position.x += state.px * -0.10; ship.position.y += Math.sin(now * 0.13) * 0.05 + state.py * -0.06;
            if (ring) ring.rotation.z = now * 0.055;
            if (dish) dish.rotation.y = Math.sin(now * 0.21) * 0.7;
            const flicker = 1 + 0.035 * Math.sin(now * 2.3) + 0.025 * Math.sin(now * 5.1 + 1);
            key.color.copy(warm).lerp(ember, state.ember);
            key.intensity = 3.4 * flicker * (1 + 0.55 * state.heat) * (1 - 0.35 * state.ember);
            thrust.value = 0.55 + 0.35 * state.heat;
            scan.value += (state.heat * 0.16 - scan.value) * Math.min(1, dt * 1.5);
            beam.visible = scan.value > 0.004;
            beam.rotation.set(Math.sin(now * 0.7) * 0.10, Math.sin(now * 0.43) * 0.14, 0);
            ship.updateMatrixWorld(true);

            cursor = 0;
            engines.forEach(e => dot(e.getWorldPosition(v), 1.25, 0.10 * thrust.value, 0.36 * thrust.value, 0.95 * thrust.value));
            beacons.forEach((b, i) => {
                const beat = (now * (0.5 + state.alarm * 0.9) + i * 0.125) % 1, on = Math.exp(-beat * 9) * 2.6;
                b.getWorldPosition(v);
                if (state.alarm > 0.02 || i % 2) dot(v, 0.42, on, on * 0.10, on * 0.06); else dot(v, 0.36, on * 0.8, on * 0.9, on);
            });
            (node('scanner') || ship).getWorldPosition(v); dot(v, 0.5, scan.value * 2, scan.value * 7, scan.value * 10);
            flights.forEach(f => {
                if (!f.active) { for (let i = 0; i <= TRAIL; i++) dot(w.set(0, 0, 10), 0, 0, 0, 0); return; }
                f.t += dt / PROBE_S;
                const t = Math.min(1, f.t), s = t < 0.18 ? t * t * 0.9 : 0.02916 + (1 - 0.02916) * Math.pow((t - 0.18) / 0.82, 1.7) ;
                f.path.getPoint(s, v); f.path.getTangent(Math.min(0.999, s), w);
                const burn = Math.min(1, Math.max(0, (t - 0.14) * 9));
                if (f.model) { f.model.position.copy(v); f.model.lookAt(v.x + w.x, v.y + w.y, v.z + w.z); f.model.rotateZ(now * 0.8); }
                f.trail.copyWithin(3, 0, TRAIL * 3 - 3); v.toArray(f.trail, 0);
                const reach = -v.z;
                dot(v, 0.30 + reach * 0.016, burn * 1.8, burn * 2.8, burn * 4.2);
                for (let i = 0; i < TRAIL; i++) {
                    const fade = Math.pow(1 - i / TRAIL, 2.2) * burn * 1.3;
                    w.fromArray(f.trail, i * 3); dot(w, 0.08 + -w.z * 0.0060, fade * 0.30, fade * 0.75, fade * 1.5);
                }
                if (f.t >= 1) { f.active = false; if (f.model) f.model.visible = false; if (f.done) f.done(); }
            });
            ['position', 'tint', 'size'].forEach(name => { dots.attributes[name].needsUpdate = true; });
        }
        function dispose() {
            const seen = new Set();
            scene.traverse(n => { if (n.geometry) seen.add(n.geometry); [].concat(n.material || []).forEach(m => { Object.values(m).forEach(t => { if (t && t.isTexture) seen.add(t); }); seen.add(m); }); });
            seen.forEach(one => one.dispose()); key.dispose();
        }
        return { scene, camera, place, lightFrom, resize, launch, update, dispose, key };
    }

    window.AuraGalaxyShip = { create, FOCAL };
})();
