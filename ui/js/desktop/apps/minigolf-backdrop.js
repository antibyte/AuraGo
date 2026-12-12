import * as THREE from 'three';

// Small untextured models share one vertex-colour draw and the scene clock.
// All positions are relative to the island centre. Positive effects light
// windows, negative values select rippling falls or a boat's heave phase.
export const TAU = 2 * Math.PI;
export const point = (x, y, z, angle, r) => [x + Math.cos(angle) * r, y, z + Math.sin(angle) * r];

export function backdrop(course) {
    const pos = [], colors = [], indices = [], effects = [];
    let seed = 121 + course.number * 1777;
    const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    const tint = new THREE.Color();
    const [hx, hz] = course.island.half, power = course.island.power;
    const rim = a => (Math.abs(Math.cos(a) / hx) ** power + Math.abs(Math.sin(a) / hz) ** power) ** (-1 / power);
    function vertex(p, color, effect = 0, light = 1) {
        pos.push(...p);
        tint.setHex(color).multiplyScalar(light);
        colors.push(tint.r, tint.g, tint.b);
        effects.push(effect);
        return effects.length - 1;
    }
    function face(points, color, effect = 0) {
        const first = effects.length;
        for (const p of points) vertex(p, color, effect);
        for (let k = 2; k < points.length; k++) indices.push(first, first + k - 1, first + k);
    }
    function join(a, b) {
        for (let i = 0; i < a.length; i++) {
            const j = (i + 1) % a.length;
            indices.push(a[i], b[i], a[j], a[j], b[i], b[j]);
        }
    }
    // A profile is a stack of [height, radius, colour, optional light].
    // Retain the same irregular outline at each level to align rock strata.
    function stack(x, y, z, sides, profile, rough = 0, yaw = 0, aspect = 1) {
        const edge = [];
        for (let i = 0; i < sides; i++) {
            const a = yaw + TAU * i / sides, k = 1 + (random() - .5) * rough;
            edge.push([Math.cos(a) * k, Math.sin(a) * k * aspect, 1 + (random() - .5) * rough]);
        }
        let prev;
        for (const [h, r, color, effect] of profile) {
            const row = edge.map(([dx, dz, light]) => vertex([x + dx * r, y + h, z + dz * r], color, effect, light));
            if (prev) join(prev, row);
            else for (let i = 2; i < sides; i++) indices.push(row[0], row[i - 1], row[i]);
            prev = row;
        }
        for (let i = 2; i < sides; i++) indices.push(prev[0], prev[i], prev[i - 1]);
    }
    // Rotate local X/Z about the vertical. Positive Z is the facade.
    function frame(x, y, z, yaw, scale = 1) {
        const c = Math.cos(yaw) * scale, s = Math.sin(yaw) * scale;
        return (u, h, v) => [x + u * c - v * s, y + h * scale, z + u * s + v * c];
    }
    function box(at, x, y, z, width, height, depth, color, effect = 0) {
        const corners = [[-1,-1], [1,-1], [1,1], [-1,1]];
        const row = sign => corners.map(([u, v]) => vertex(at(x + u * width / 2, y + sign * height / 2, z + v * depth / 2), color, effect));
        const a = row(-1), b = row(1);
        join(a, b);
        indices.push(a[0], a[1], a[2], a[2], a[3], a[0], b[0], b[2], b[1], b[2], b[0], b[3]);
    }
    function finish(state) {
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
        geo.setAttribute('effect', new THREE.Float32BufferAttribute(effects, 1));
        geo.setIndex(indices);
        const mat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: .93, side: THREE.DoubleSide });
        mat.onBeforeCompile = shader => {
            Object.assign(shader.uniforms, { golfTime: state.golfTime, golfMotion: state.golfMotion });
            shader.vertexShader = 'attribute float effect; varying vec2 vLight; uniform float golfTime, golfMotion;\n' + shader.vertexShader
                .replace('#include <begin_vertex>', `#include <begin_vertex>
                    float t = golfTime * golfMotion;
                    if (effect < -2.) transformed.y += .065 * sin(t * 1.8 + effect);
                    vLight = vec2(effect, position.y * 1.65 + t * 1.6);`);
            shader.fragmentShader = 'varying vec2 vLight;\n' + shader.fragmentShader
                .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
                    float light = max(0., vLight.x);
                    if (vLight.x == -1.) light = .16 + .31 * smoothstep(.7, 1., sin(vLight.y));
                    totalEmissiveRadiance += light * vColor.rgb;`);
        };
        const mesh = new THREE.Mesh(geo, mat);
        mesh.name = 'island-horizon';
        mesh.position.set(course.island.center[0], 0, course.island.center[1]);
        return mesh;
    }
    return { random, rim, vertex, face, join, stack, frame, box, finish };
}
