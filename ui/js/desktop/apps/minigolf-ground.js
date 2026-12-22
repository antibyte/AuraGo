// Ground heights of the static course meshes without raycasting every triangle: the world triangles are
// sorted once into an XZ grid, so one lookup only tests the few triangles of its cell.
import * as THREE from 'three';

// Barycentric slack, so a point on a shared edge never falls between the two triangles.
const EDGE = 1e-7;

export function createGround(meshes, cell = .5) {
    const triangles = [], corner = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    for (const mesh of meshes) {
        const position = mesh.geometry.attributes.position, index = mesh.geometry.index, count = index ? index.count : position.count;
        const side = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material).side;
        // Like the raycaster, the side refers to the winding in the mesh, which a mirrored node turns around.
        const facing = (side === THREE.BackSide ? -1 : 1) * Math.sign(mesh.matrixWorld.determinant());
        for (let i = 0; i + 2 < count; i += 3) {
            for (let c = 0; c < 3; c++) corner[c].fromBufferAttribute(position, index ? index.getX(i + c) : i + c).applyMatrix4(mesh.matrixWorld);
            const [a, b, c] = corner;
            const up = (b.z - a.z) * (c.x - a.x) - (b.x - a.x) * (c.z - a.z);
            // Walls have no XZ area; a one-sided face is only hit from its front.
            if (Math.abs(up) < 1e-12 || (side !== THREE.DoubleSide && up * facing < 0)) continue;
            triangles.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
        }
    }
    const data = Float64Array.from(triangles), total = data.length / 9;
    let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
    for (let o = 0; o < data.length; o += 3) {
        minX = Math.min(minX, data[o]); maxX = Math.max(maxX, data[o]);
        minZ = Math.min(minZ, data[o + 2]); maxZ = Math.max(maxZ, data[o + 2]);
    }
    const columns = total ? Math.floor((maxX - minX) / cell) + 1 : 0, rows = total ? Math.floor((maxZ - minZ) / cell) + 1 : 0;
    // Compressed rows: the triangles of cell n are items[start[n] .. start[n + 1]].
    const start = new Uint32Array(columns * rows + 1);
    const visit = (t, use) => {
        const o = t * 9;
        const x0 = Math.floor((Math.min(data[o], data[o + 3], data[o + 6]) - minX) / cell), x1 = Math.floor((Math.max(data[o], data[o + 3], data[o + 6]) - minX) / cell);
        const z0 = Math.floor((Math.min(data[o + 2], data[o + 5], data[o + 8]) - minZ) / cell), z1 = Math.floor((Math.max(data[o + 2], data[o + 5], data[o + 8]) - minZ) / cell);
        for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) use(z * columns + x);
    };
    for (let t = 0; t < total; t++) visit(t, n => start[n + 1]++);
    for (let n = 1; n < start.length; n++) start[n] += start[n - 1];
    const items = new Uint32Array(start[start.length - 1]), filled = start.slice();
    for (let t = 0; t < total; t++) visit(t, n => { items[filled[n]++] = t; });
    return {
        // Highest surface point at or below y straight under (x, z), or null.
        heightAt(x, y, z) {
            const column = Math.floor((x - minX) / cell), row = Math.floor((z - minZ) / cell);
            if (!(column >= 0 && column < columns && row >= 0 && row < rows)) return null;
            const n = row * columns + column;
            let best = null;
            for (let i = start[n]; i < start[n + 1]; i++) {
                const o = items[i] * 9;
                const ux = data[o] - data[o + 6], uz = data[o + 2] - data[o + 8], vx = data[o + 3] - data[o + 6], vz = data[o + 5] - data[o + 8];
                const px = x - data[o + 6], pz = z - data[o + 8], d = ux * vz - uz * vx;
                const a = (px * vz - pz * vx) / d, b = (ux * pz - uz * px) / d;
                if (a < -EDGE || b < -EDGE || a + b > 1 + EDGE) continue;
                const height = data[o + 7] + a * (data[o + 1] - data[o + 7]) + b * (data[o + 4] - data[o + 7]);
                if (height <= y && (best === null || height > best)) best = height;
            }
            return best;
        }
    };
}
