import * as THREE from 'three';

// A top-down field of "how far is the nearest rail, and how high does it reach", baked from
// the rail meshes of a course. The surface shader darkens the floor along the rails with it,
// so lanes sit in their frames on every detail tier, with or without the occlusion pass.
const CELL = .06, REACH = .34, MAX_SIDE = 512;

// Distance from (x, z) to the segment a-b seen from above, and the segment's height there.
function toEdge(x, z, a, b, out) {
    const dx = b.x - a.x, dz = b.z - a.z, length = dx * dx + dz * dz;
    const t = length > 1e-10 ? Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / length)) : 0;
    const distance = Math.hypot(x - a.x - dx * t, z - a.z - dz * t);
    // An upright edge is a point from above: it reaches as high as its upper end.
    const y = length > 1e-10 ? a.y + (b.y - a.y) * t : Math.max(a.y, b.y);
    if (distance < out.distance - .02) { out.distance = distance; out.y = y; }
    else if (distance <= out.distance + .02) { out.distance = Math.min(out.distance, distance); out.y = Math.max(out.y, y); }
}

const inside = (x, z, a, b, c) => {
    const s = (b.x - a.x) * (z - a.z) - (b.z - a.z) * (x - a.x);
    const t = (c.x - b.x) * (z - b.z) - (c.z - b.z) * (x - b.x);
    const u = (a.x - c.x) * (z - c.z) - (a.z - c.z) * (x - c.x);
    return (s > 1e-9 && t > 1e-9 && u > 1e-9) || (s < -1e-9 && t < -1e-9 && u < -1e-9);
};

// Returns { texture, box: [minX, minZ, 1 / width, 1 / depth] } for the rail meshes, or null.
export function bakeRailField(meshes) {
    const triangles = [];
    const bounds = new THREE.Box3();
    for (const mesh of meshes) {
        const position = mesh.geometry.getAttribute('position'), index = mesh.geometry.getIndex();
        const count = index ? index.count : position.count;
        for (let i = 0; i + 2 < count; i += 3) {
            const triangle = [0, 1, 2].map(c => new THREE.Vector3().fromBufferAttribute(position, index ? index.getX(i + c) : i + c).applyMatrix4(mesh.matrixWorld));
            for (const point of triangle) bounds.expandByPoint(point);
            triangles.push(triangle);
        }
    }
    if (!triangles.length) return null;
    const minX = bounds.min.x - REACH, minZ = bounds.min.z - REACH;
    const spanX = bounds.max.x + REACH - minX, spanZ = bounds.max.z + REACH - minZ;
    const cell = Math.max(CELL, spanX / MAX_SIDE, spanZ / MAX_SIDE);
    const width = Math.ceil(spanX / cell), height = Math.ceil(spanZ / cell);
    const distances = new Float32Array(width * height).fill(REACH), tops = new Float32Array(width * height).fill(bounds.min.y);
    const out = { distance: 0, y: 0 };
    for (const [a, b, c] of triangles) {
        const x0 = Math.max(0, Math.floor((Math.min(a.x, b.x, c.x) - REACH - minX) / cell));
        const x1 = Math.min(width - 1, Math.ceil((Math.max(a.x, b.x, c.x) + REACH - minX) / cell));
        const z0 = Math.max(0, Math.floor((Math.min(a.z, b.z, c.z) - REACH - minZ) / cell));
        const z1 = Math.min(height - 1, Math.ceil((Math.max(a.z, b.z, c.z) + REACH - minZ) / cell));
        for (let row = z0; row <= z1; row++) for (let column = x0; column <= x1; column++) {
            const at = row * width + column, x = minX + (column + .5) * cell, z = minZ + (row + .5) * cell;
            out.distance = distances[at]; out.y = tops[at];
            if (inside(x, z, a, b, c)) {
                out.y = out.distance > 0 ? Math.max(a.y, b.y, c.y) : Math.max(out.y, a.y, b.y, c.y);
                out.distance = 0;
            } else { toEdge(x, z, a, b, out); toEdge(x, z, b, c, out); toEdge(x, z, c, a, out); }
            distances[at] = out.distance; tops[at] = out.y;
        }
    }
    const data = new Uint16Array(width * height * 2);
    for (let i = 0; i < width * height; i++) {
        data[i * 2] = THREE.DataUtils.toHalfFloat(distances[i]);
        data[i * 2 + 1] = THREE.DataUtils.toHalfFloat(tops[i]);
    }
    const texture = new THREE.DataTexture(data, width, height, THREE.RGFormat, THREE.HalfFloatType);
    texture.magFilter = texture.minFilter = THREE.LinearFilter;
    texture.needsUpdate = true;
    return { texture, box: [minX, minZ, 1 / (width * cell), 1 / (height * cell)] };
}
