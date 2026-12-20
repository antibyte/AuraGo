import * as T from 'three';

export function scopeGlass() {
    // One outward face per end, slightly recessed. A single shared mesh
    // keeps the blue coating and reflected sky out of the metal shader.
    const positions = [], colors = [], indices = [];
    for (const sign of [-1, 1]) {
        const z = sign < 0 ? -0.275 : -0.105;
        const base = positions.length / 3;
        for (const [x, y, color] of [
            [-1, -1, 0x498ab5], [1, -1, 0x67b7e5], [1, 1, 0x8ddafd], [-1, 1, 0xd7f6ff],
        ]) {
            positions.push(sign * x * 0.02, 0.08 + y * 0.02, z);
            colors.push(...new T.Color(color).toArray());
        }
        indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    const geometry = new T.BufferGeometry();
    geometry.setIndex(indices);
    geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
    geometry.computeVertexNormals();
    const lens = new T.Mesh(geometry, new T.MeshBasicMaterial({
        vertexColors: true, transparent: true, opacity: 0.58, depthWrite: false, toneMapped: false,
    }));
    lens.name = 'Scope glass';
    return lens;
}
