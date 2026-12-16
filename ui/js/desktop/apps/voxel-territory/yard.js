// Yard buildings face the street. Width, pitch and every aperture are shared
// by collision, voxel failure and the renderer. The last two bays are privies.
const yards = [
    [[-47, -30], [27, 22], [29, -31], [-29, 22]],
    [[-43, -28], [26, 26], [35, -22], [-30, 22]],
    [[-18, -32], [30, 22], [29, -18], [-31, 22]],
    [[-27, -31], [25, 19], [32, -24], [-32, 23]],
    [[-15, -22], [24, 22], [29, -29], [-29, 28]],
    [[-38, -29], [29, 23], [31, -22], [-29, 24]],
    [[-38, 21], [34, 30], [29, -25], [-27, 19]],
];

export function yardPlan(index, box) {
    return yards[index].map(([x, z], i) => {
        const privy = i >= 2, face = z < 0 ? 1 : -1;
        const w = [5, 3.75, 1.875, 1.875][i], d = [3.75, 3, 2.5, 2.5][i];
        const eaves = privy ? 2.25 : 2.625, door = privy ? 1.125 : 1.5;
        const parts = [], sections = [];
        const hut = { x, z, w, d, face, eaves, door, privy, parts, sections, wood: true, style: index * 4 + i };
        function panel(type, u, base, v, width, height, depth) {
            const b = box(x + u, z + face * v, width, depth, height, type === 'roof' ? 'loft' : 'plank', base);
            hut.owner ??= b.serial;
            b.assembly = hut;
            sections.push(b.serial);
            parts.push({ type, u, base, v, width, height, depth });
        }
        const t = 0.125, end = d / 2 - t / 2, side = w / 2 - t / 2;
        panel('back', 0, 0, -end, w, eaves, t);
        const port = privy ? 0.625 : 1.25, sill = privy ? 1.875 : 1.125;
        for (const sign of [-1, 1]) {
            panel('front', sign * (w + door) / 4, 0, end, (w - door) / 2, eaves, t);
            const span = d - 2 * t;
            panel('side', sign * side, 0, 0, t, sill, span);
            const high = privy ? 0.25 : 0.875;
            panel('side', sign * side, sill + high, 0, t, eaves - sill - high, span);
            for (const k of [-1, 1])
                panel('side', sign * side, sill, k * (port + span) / 4, t, high, (span - port) / 2);
        }
        panel('front', 0, 2.125, end, door, eaves - 2.125, t);
        if (!privy) {
            for (const sign of [-1, 1]) panel('jamb', sign * (door / 2 + t), 0, end - t, 2 * t, 2.125, t);
            panel('beam', 0, 2.125, end - t, door + 4 * t, 2 * t, t);
        }
        panel(privy ? 'seat' : 'bench', 0, 0, -d / 2 + 0.4375, w - 0.25, privy ? 0.5 : 0.875, 0.625);
        // Overlapping board courses support one another up to the ridge.
        const courses = privy ? 3 : 5;
        for (let j = 0; j < courses; j++) {
            const width = (w + 0.5) * (1 - j / courses);
            const base = eaves + j * 0.125;
            panel('roof', 0, base, 0, width, 0.125, d + 0.5);
        }
        return hut;
    });
}
