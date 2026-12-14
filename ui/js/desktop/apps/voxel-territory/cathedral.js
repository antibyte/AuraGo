// The nave and belfry share one ground plan in the renderer and the worker.
// Local +Z points towards the twin towers. All solid heights start at the foot.
export function cathedralPlan(site, terrain, box) {
    if (site.cathedral === undefined) return null;
    const [x, z, width, depth, eaves] = site.blocks[site.cathedral];
    const half = width / 2,
        end = depth / 2,
        top = 15.6,
        span = 3.8;
    const stone = [],
        windows = [],
        piers = [],
        pews = [],
        roofs = [];
    function part(u, v, w, d, y, h, kind = 'wall') {
        return box(x + u, z + v, w, d, h, kind, y);
    }
    function masonry(...args) {
        const b = part(...args);
        stone.push(b);
        return b;
    }
    // A continuous clerestory avoids seams through the rose windows. The
    // three-metre crossing on each axis stays aligned with the town grid.
    for (const sign of [-1, 1]) {
        for (const k of [-1, 1]) {
            masonry(sign * half, (k * (depth + 3)) / 4, 0.42, (depth - 3) / 2, 0, 3.2);
            masonry((k * (width + 3)) / 4, sign * end, (width - 3) / 2, 0.42, 0, 3.2);
        }
        const side = masonry(sign * half, 0, 0.42, depth + 0.42, 3.2, eaves - 3.2, 'arch');
        const face = masonry(0, sign * end, width, 0.42, 3.2, eaves - 3.2, 'arch');
        function glass(wall, axis, u, v, y, w, h, id) {
            const pane = { axis, x: x + u, z: z + v, y, w, h, id };
            windows.push(pane);
            (wall.panes ??= []).push(pane);
        }
        glass(face, 0, 0, sign * end, 7.12, sign < 0 ? 4.36 : 3.42, sign < 0 ? 4.36 : 3.42, 0);
        for (let i = -2; i <= 2; i++) {
            // Reserve a strip of masonry for the ladder anchors.
            const shaft = sign > 0 && i === 2;
            glass(side, 1, sign * half, shaft ? 6.76 : i * 3.72, 6.05, shaft ? 1.48 : 2.08, 4.94, i % 2 ? 1 : 2);
        }
        for (const k of [-1, 1]) glass(face, 0, k * 3.65, sign * end, 6.05, 1.65, 4.94, 1);
        for (const v of [-6.4, -2.13, 2.13, 6.4]) {
            const u = sign * 3.12;
            piers.push(part(u, v, 0.69, 0.69, 0, 6.36, 'pillar'));
        }
        for (const v of [-5.57, -4.11, -2.65, 2.65, 4.11, 5.57]) {
            const u = sign * 1.87;
            pews.push(part(u, v, 1.81, 0.52, 0, 0.5, 'furniture'));
            part(u, v + 0.21, 1.81, 0.1, 0.49, 0.51, 'furniture');
        }
    }
    const altar = part(-3.42, -8.13, 2.38, 1.05, 0, 1.12, 'furniture');
    const organ = part(3.41, -8.46, 2.64, 1.43, 0, 2.26, 'furniture');
    part(3.41, -8.9, 2.51, 0.5, 2.26, 2.01, 'furniture');

    const tx = half - span / 2,
        tz = end - span / 2,
        start = end - span;
    // Leave both tower footprints out of the pitched roof. Each roof course
    // has a solid underside, so the nave has no invisible low ceiling.
    for (const sign of [-1, 1]) {
        for (let i = 0; i < 16; i++) {
            const u = (half * (i + 0.5)) / 16;
            const edge = i < 5 ? end : start;
            const h = (16 - i) * 0.197;
            roofs.push(part(sign * u, (edge - end) / 2, half / 16, edge + end, eaves + h - 0.51, 0.51, 'loft'));
            for (const v of [-end, edge]) masonry(sign * u, v, half / 16, 0.42, eaves, h, 'arch');
        }
        const u = sign * tx;
        for (const k of [-1, 1]) {
            masonry(u + (k * span) / 2, tz, 0.42, span, eaves, top - eaves);
            masonry(u, tz + (k * span) / 2, span, 0.42, eaves, top - eaves);
            masonry(u + (k * span) / 2, tz, 0.22, span, top, 0.83, 'rail');
            masonry(u, tz + (k * span) / 2, span, 0.22, top, 0.83, 'rail');
            for (const j of [-1, 1]) masonry(u + k * 1.76, tz + j * 1.76, 0.43, 0.43, top + 0.83, 3.18, 'pillar');
        }
        masonry(u, tz, span + 0.42, span + 0.42, top + 4, 0.26, 'loft');
        part(u - 0.22, tz - 0.22, 1.21, 1.21, top + 2.33, 1.65, 'trim');
    }
    // The west tower is closed at the bell. The east belfry is
    // open to the player through the same offset hatch as the town houses.
    masonry(-tx, tz, span, span, top - 0.22, 0.22, 'loft');
    const levels = [top];
    const lift = { x: x + half - 1.09, z: z + end - 1.09, levels, tower: true };
    const tower = { x: x + tx, z: z + tz, w: span, d: span, lift, levels, tower: true, parts: [] };
    const hatch = 1.76;
    part(tx - hatch / 2, tz, span - hatch, span, top - 0.18, 0.18, 'landing');
    part(half - hatch / 2, tz - hatch / 2, hatch, span - hatch, top - 0.18, 0.18, 'landing');
    terrain.structures.push(tower);
    terrain.access.push(lift);
    return { x, z, half, end, eaves, top, tower, stone, windows, piers, pews, roofs, organ, altar };
}
