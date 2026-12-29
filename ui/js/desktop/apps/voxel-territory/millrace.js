import * as T from 'three';

// The wheel turns counterclockwise from +Z. Feed the paddles from -X,
// then let the wake drain through the downstream grating.
export function millrace(root, wheel) {
    const channel = new T.Group();
    channel.name = 'Millrace';
    channel.position.set(wheel.x, 0, wheel.z - 0.62);
    root.add(channel);
    const cube = new T.BoxGeometry();
    const stone = new T.MeshLambertMaterial({ vertexColors: false, color: 0x526160 });
    const wet = new T.MeshBasicMaterial({ color: 0x2b5556, transparent: true, opacity: 0.78, depthWrite: false });
    const base = new T.InstancedMesh(cube, stone, 52);
    const flow = new T.InstancedMesh(cube, wet, 7);
    const foam = new T.InstancedMesh(cube, new T.MeshBasicMaterial({
        transparent: true, opacity: 0.84, depthWrite: false,
    }), 144);
    // The ray-traced level mirrors its surroundings in the current and lights
    // the foam.
    wet.userData.liquid = true;
    foam.material.userData.foam = true;
    const dummy = new T.Object3D(), color = new T.Color();
    const place = (mesh, i, x, y, z, w, h, d, angle = 0) => {
        dummy.position.set(x, y, z);
        dummy.scale.set(w, h, d);
        dummy.rotation.z = angle;
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
    };
    channel.add(base, flow, foam);
    let n = 0;
    place(base, n++, 0, 0.025, 0, 7.32, 0.06, 2.26);
    for (const sign of [-1, 1]) {
        for (let k = -4; k <= 4; k++) {
            place(base, n, k * 0.804, 0.152, sign * 1.116, 0.797, 0.298, 0.186);
            base.setColorAt(n++, color.setScalar(0.7 + 0.25 * Math.sin(k * 14)));
        }
        place(base, n++, sign * 3.58, 0.135, 0, 0.4, 0.27, 2.08);
        for (let k = -5; k <= 5; k++) {
            place(base, n, sign * 3.36, 0.158, k * 0.184, 0.23, 0.294, 0.046);
            base.setColorAt(n++, color.setScalar(0.32));
        }
    }
    // A flume brings the current out from under the inlet cover. Water arcs
    // down onto the lower paddles, then passes through the downstream grate.
    place(base, n++, -3.48, 0.508, 0, 0.56, 0.12, 1.93);
    for (const side of [-1, 1]) place(base, n++, -3.45, 0.35, side * 0.92, 0.6, 0.4, 0.17);
    place(base, n, -3.61, 0.364, 0, 0.08, 0.22, 1.77);
    base.setColorAt(n++, color.setScalar(0.08));
    for (let k = 0; k < 6; k++) {
        const u = (k + 0.5) / 6;
        place(flow, k + 1, -3.43 + u * 0.92, 0.402 - u * u * 0.176, 0, 0.174, 0.08, 1.65, -0.37 * u);
    }
    base.count = n;
    place(flow, 0, 0, 0.152, 0, 6.85, 0.198, 2.08);
    // Enclose the whole flume and splash arc, including between animation samples.
    foam.boundingSphere = new T.Sphere(new T.Vector3(0, 0.5, 0), 3.8);
    foam.renderOrder = 2;
    foam.instanceMatrix.setUsage(T.DynamicDrawUsage);
    for (let i = 0; i < foam.count; i++) {
        foam.setColorAt(i, color.setHex(i < 74 ? [0x70a7a5, 0x4e8484, 0x325c60][i % 3] : i % 4 ? 0xbddece : 0x83ada9));
    }
    const fract = x => x - Math.floor(x);
    return (time, running, visible) => {
        channel.visible = visible;
        if (!visible) return;
        const t = time * (running ? 1.28 : 0.85);
        for (let i = 0; i < foam.count; i++) {
            const seed = fract(i * 0.618034), v = fract(i * 0.7351);
            const age = fract(t * (i < 74 ? 0.23 + v * 0.17 : 1.9 + v) + seed);
            if (i < 19) {
                const u = fract(t * 2.43 + seed);
                place(foam, i, -3.32 + u * 0.83, 0.449 - (u + 0.1) ** 2 * 0.156, 1.56 * (v - 0.5),
                    0.11, 0.02, 0.05, -0.38 * u);
            } else if (i < 74) {
                place(foam, i, (age - 0.5) * 6.42, 0.255 + 0.012 * Math.sin(t * 7 + i), 1.94 * (fract(i * 0.4833) - 0.5),
                    0.09 + v * 0.33, 0.019, 0.03 + v * 0.066);
            } else {
                const spray = (running ? 1.46 : 1) * (0.25 + 1.8 * seed ** 3);
                const x = (i % 5 === 0 ? -2.72 : i % 3 ? 0.58 : -1.32) + 0.76 * v + age * 0.88;
                const z = 0.55 - 1.32 * fract(i * 0.3579) - 0.2 * age;
                const r = 0.022 + 0.04 * v;
                place(foam, i, x, 0.235 + spray * age * (1 - age), z, r * (1.8 - age), r, r, age * 4);
            }
        }
        foam.instanceMatrix.needsUpdate = true;
    };
}
