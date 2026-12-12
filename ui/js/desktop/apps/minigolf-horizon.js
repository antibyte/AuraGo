import * as THREE from 'three';
import { archipelago } from './minigolf-archipelago.js';
import { orbital } from './minigolf-orbital.js';

// Scenery outside the playable island. One untextured mesh owned by the course
// root, without shadow passes or new asset requests. Y is up throughout.
const TAU = Math.PI * 2;
const COLORS = {
    volcano: { haze: 0xb24e64, base: 0x311831, cliff: 0x3e2949, top: 0x674360, cap: 0x9f4257 },
    frost: { haze: 0xa2c8f4, base: 0x16497a, cliff: 0x318eae, top: 0x78dde4, cap: 0xf1fbff },
    mars: { haze: 0xf0a695, base: 0x552539, cliff: 0x8a3543, top: 0xcd5d3b, cap: 0xffab63 }
};

export function buildHorizon(course, state) {
    const world = course.world, palette = COLORS[world];
    if (course.island && (world === 'pirate' || world === 'temple')) return archipelago(course, state);
    if (course.island && world === 'moon') return orbital(course, state);
    if (!palette || !course.island) return null;
    const { center: [cx, cz], half: [hx, hz], power } = course.island;
    const extent = Math.max(hx, hz);
    const frost = world === 'frost', mars = world === 'mars';
    const level = mars ? -6.5 : -1.15;
    let seed = 0x125ae + course.number * 1999;
    const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
    const pos = [], colors = [], indices = [];
    const haze = new THREE.Color(palette.haze);
    const tint = new THREE.Color();
    function vertex(x, y, z, color, mist = 0, light = 1) {
        pos.push(x, y, z);
        tint.setHex(color).multiplyScalar(light).lerp(haze, mist);
        colors.push(tint.r, tint.g, tint.b);
        return pos.length / 3 - 1;
    }
    function join(a, b) {
        for (let k = 0; k < a.length; k++) {
            const j = (k + 1) % a.length;
            indices.push(a[k], b[k], a[j], a[j], b[k], b[j]);
        }
    }

    // Staggered skyline. Each peak has a shoulder, a snow line or a band
    // of exposed sandstone, then a smaller high crest. The base seals the
    // edge of the water even from a low orbit.
    for (let layer = 0; layer < 2; layer++) {
        const radius = extent * 1.65 + 17 + layer * 20;
        const peaks = [];
        for (let i = 0; i < 144; i++) {
            const a = i * TAU / 144;
            const wave = .48 + .22 * Math.sin(a * 7 + course.number) + .17 * Math.cos(a * 13 + layer * 5);
            const h = (frost ? 16 : 12) * (wave + random() * .28) + layer * 10;
            const shelf = Math.sin(a * 4 + course.number) * 3 + Math.cos(a * 7) * 1.8;
            peaks.push({ x: Math.cos(a), z: Math.sin(a), r: radius + shelf + random() * 4, h, light: .75 + random() * .4 });
        }
        let prev;
        for (const [rise, offset, paint] of [[0, -6, palette.base], [.4, -1, palette.cliff], [.66, 2, palette.top],
            [.72, 2.4, palette.cap], [1, mars ? 3 : 7, frost ? palette.cap : palette.top], [0, 17, palette.base]]) {
            const ring = peaks.map(p => vertex((p.r + offset) * p.x, rise ? level + rise * p.h : level - 2,
                (p.r + offset) * p.z, paint, .28 + layer * .38, p.light));
            if (prev) join(ring, prev);
            prev = ring;
        }
    }

    // Rings are wound clockwise in plan. Uneven profiles produce individual
    // fissures, bevels and broken ice shelves without a texture atlas.
    const mesas = [];
    function formation(x, z, radius, height, floe = false) {
        const n = frost || mars ? 8 : 6, outline = [], yaw = random() * TAU;
        const lean = (random() - .5) * radius * .5;
        for (let i = 0; i < n; i++) {
            const a = yaw + i * TAU / n, w = radius * (.76 + .31 * random());
            outline.push([Math.cos(a) * w, Math.sin(a) * w * (floe ? .72 : 1), .9 + .17 * random()]);
        }
        const layers = frost ? [[1.12, 0, 0x15699d], [.9, .18, 0x30a2be], [.8, .83, 0x7cebef], [.82, .9, 0xd5f8ff], [.65, 1, 0xf4fbff]]
            : mars ? [[1.28, 0, 0x54283a], [.86, .32, 0x803047], [.75, .7, 0xab4340], [.76, .77, 0xe1744a], [.69, .93, 0xa5423f], [.67, 1, 0xe6804b]]
            : [[1.13, 0, 0x842139], [.98, .21, 0x46203c], [.88, .91, 0x251e39], [.79, 1, 0x573558]];
        const light = .75 + .25 * random();
        const mist = floe ? .02 : .03 + .10 * Math.max(0, Math.hypot(x, z) - extent - 8) / 17;
        let prev;
        for (const [scale, t, paint] of layers) {
            const ring = outline.map(([dx, dz, dh]) => vertex(x + dx * scale + t * lean,
                level + (t ? t * height * dh : -.36), z + dz * scale, paint, mist, t ? light : .4));
            if (prev) join(prev, ring);
            prev = ring;
        }
        const top = vertex(x + lean, level + height * 1.02, z, layers.at(-1)[2], mist, light);
        for (let k = 0; k < n; k++) indices.push(top, prev[(k + 1) % n], prev[k]);
    }
    const rim = a => Math.pow(Math.pow(Math.abs(Math.cos(a)) / hx, power) + Math.pow(Math.abs(Math.sin(a)) / hz, power), -1 / power);
    for (let i = 0; i < 20; i++) {
        const a = TAU * (i + random()) / 20;
        const d = rim(a) + 11 + random() * 15;
        const x = d * Math.cos(a), z = d * Math.sin(a);
        const size = 1.2 + random() * (mars ? 3.8 : 2.5);
        const height = mars ? 2 + random() * 9.5 : size * (.68 + random() * (frost ? 1.15 : 1.6));
        if (mars) mesas.push({ x, z, size });
        formation(x, z, size, height);
        for (let j = 0; j < 4; j++) {
            const theta = a + 1.55 * j + .33 * random();
            formation(x + size * Math.cos(theta), z + size * Math.sin(theta), size * (.36 + .42 * random()), height * (.15 + .63 * random()));
        }
    }
    if (mars) {
        // The distant floor of the canyon stays well below the void trigger.
        const center = vertex(0, level, 0, palette.base);
        let last;
        const count = 96;
        for (let i = 1; i <= 30; i++) {
            const ring = [];
            for (let k = 0; k < count; k++) {
                const a = k * TAU / count;
                const d = i * 2.6 + Math.sin(a * 5 + i * .3) * .78 + random() * .62;
                const t = .5 + .32 * Math.sin(a * 8 + i * 1.8) + .18 * random();
                const x = d * Math.cos(a), z = d * Math.sin(a);
                let light = .45 + .62 * t;
                for (const m of mesas) {
                    const r2 = ((x - m.x) ** 2 + (z - m.z) ** 2) / (m.size * m.size);
                    light *= .46 + .54 * THREE.MathUtils.smoothstep(r2, 1, 5);
                }
                ring.push(vertex(x, level + .56 * t, z, d < rim(a) + 2 ? 0x48253e : 0x8b3c43, .09 * t, light));
            }
            if (last) join(ring, last);
            else for (let k = 0; k < count; k++) indices.push(center, ring[(k + 1) % count], ring[k]);
            last = ring;
        }
    } else {
        for (let i = 0; i < 56; i++) {
            const a = TAU * random(), d = rim(a) * 1.06 + 2.7 + 11 * random();
            const r = .28 + 1.49 * random() ** 2;
            formation(d * Math.cos(a), d * Math.sin(a), r, r * (frost ? .23 : .45), true);
        }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.setIndex(indices);
    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1 }));
    mesh.name = 'island-horizon';
    mesh.position.set(cx, 0, cz);
    return mesh;
}
