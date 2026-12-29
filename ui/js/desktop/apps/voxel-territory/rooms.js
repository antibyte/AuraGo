import { storey } from './landscape.js';
import { windowBay } from './erosion.js';

// Fit a wall hanging between the entrance, actual window reveals and corner.
// Reserve the trim as well as the glass. A billposting bay is solid masonry.
export function wallMount(world, block, axis, face, u, span) {
    if (world.homes.includes(block)) return [u, span];
    const length = world.site.blocks[block][axis ? 3 : 2];
    const count = Math.floor(length / 3.15), sign = Math.sign(u);
    let start = 1.65, best = 0, mid = u;
    function gap(end) {
        const size = Math.min(span, end - start);
        if (size <= best) return;
        best = size;
        mid = sign * Math.max(start + size / 2, Math.min(end - size / 2, Math.abs(u)));
    }
    for (let n = 0; n < count; n++) {
        const j = sign > 0 ? n : count - n - 1;
        const bay = windowBay(world, block, axis, -face, { y: 1.84 }, j);
        if (!bay || bay.poster || sign * bay.u < 0) continue;
        gap(Math.abs(bay.u) - 0.83);
        start = Math.abs(bay.u) + 0.83;
    }
    gap(length / 2 - 0.44);
    return [mid, best];
}

// Local X runs along the wall. Local Z points into the room.
// Keep the layout independent of detail level and the match's random stream.
const sizes = {
    desk: [1.68, 0.79, 0.74],
    chair: [0.46, 0.48, 0.48],
    settee: [1.94, 0.86, 0.77],
    cot: [2.08, 0.56, 0.94],
    sideboard: [1.48, 0.84, 0.54],
    shelves: [0.88, 2.12, 0.39],
    trunk: [1.04, 0.56, 0.6],
};
const settings = [
    ['desk', 'sideboard', 'trunk'],
    ['settee', 'trunk', 'desk'],
    ['cot', 'sideboard', 'trunk'],
    ['sideboard', 'desk', 'settee'],
    ['desk', 'trunk', 'cot'],
    ['settee', 'sideboard', 'trunk'],
];

export function* roomPlan(index, site, homes, box) {
    const rooms = [], world = { index, site, homes };
    for (const [i, [cx, cz, width, depth]] of site.blocks.entries()) {
        if (i === site.cathedral) continue;
        yield;
        const house = homes.includes(i);
        for (let floor = 0; floor <= (house ? 3 : 0); floor++) {
            const seed = i * 7 + index * 11 + floor * 5;
            const y = floor ? floor * storey + 0.018 : 0;
            const [main, second, third] = settings[seed % settings.length];
            const pieces = [],
                prints = [];
            // Front normal, tangent and offset are shared by the prop, its
            // collision volume, and any art above it.
            function anchor(axis, face, u, inset) {
                const v = -face * ((axis ? width : depth) * 0.5 - inset);
                return { x: cx + (axis ? v : u), z: cz + (axis ? u : v), axis, face };
            }
            function furnish(kind, axis, face, u, inset = 0.31) {
                const [w, h, d] = sizes[kind];
                const at = anchor(axis, face, u, inset + d / 2);
                pieces.push({ ...at, kind, w, h, d });
                const solid = (along, up, front, span, height, thick) => {
                    const x = at.x + (axis ? face * front : along);
                    const z = at.z + (axis ? along : face * front);
                    box(x, z, axis ? thick : span, axis ? span : thick, height, 'furniture', y + up);
                };
                if (kind === 'desk') {
                    solid(0, 0.7, 0, w, 0.09, d);
                    for (const k of [-1, 1]) solid(k * 0.608, 0, 0, 0.37, 0.7, 0.64);
                    furnish('chair', axis, face, 0.075 + u, inset + d + 0.065);
                } else if (kind === 'chair') {
                    solid(0, 0, 0, w, h, d);
                    solid(0, h, 0.205, w, 0.42, 0.07);
                } else if (kind === 'settee') {
                    solid(0, 0, 0, w, 0.47, d);
                    solid(0, 0.47, -0.29, w, 0.39, 0.19);
                    for (const k of [-1, 1]) solid(k * 0.88, 0.47, 0.095, 0.18, 0.19, 0.58);
                } else solid(0, 0, 0, w, h, d);
            }
            function print(painting, axis, face, u, span) {
                if (!floor) [u, span] = wallMount(world, i, axis, face, u, span);
                const at = anchor(axis, face, u, painting ? 0.276 : 0.229);
                prints.push({
                    ...at,
                    painting,
                    id: (seed + (painting ? index + Math.floor(i / 2) : 3)) % 6,
                    y: y + (painting ? 1.89 : 1.865),
                    w: span,
                    h: span * (painting ? 0.635 : 1.14),
                });
            }
            // The north-west bay of Regental's inn contains a supply rack.
            const sign = seed % 2 || (index === 3 && i === 7) ? 1 : -1;
            // Keep the crossing of the four doorways open. The south-east
            // corner belongs to the ladder on every level of a tall house.
            const axis = !house && seed % 4 < 2 ? 1 : 0;
            const front = !house && seed % 3 === 0 ? -1 : 1;
            const halfBay = ((axis ? depth : width) + 3) / 4;
            if (!floor) {
                furnish(main, axis, front, sign * halfBay);
                furnish(second, axis, front, -sign * halfBay);
                furnish('shelves', axis, -front, -halfBay);
                if (!house) furnish(third, axis, -front, third === 'trunk' ? halfBay - 0.34 : halfBay);
                else furnish(third, 1, 1, (depth + 3) / 4 - 0.29);
                print(true, axis, front, sign * halfBay, 1.62);
                print(false, axis, front, -sign * halfBay, 1.03);
            } else {
                // Upper openings span 32% of each facade. Hang art only
                // on the central pier and leave both window approaches free.
                furnish(main, 0, 1, 0);
                furnish('shelves', 1, 1, -depth / 2 + 0.77);
                furnish(second, 0, 1, width / 2 - 1.45);
                furnish(third, 0, -1, -width / 2 + 1.45);
                print(true, 0, 1, 0, Math.min(1.59, width * 0.12 - 0.22));
                print(false, 1, 1, 0, Math.min(1.01, depth * 0.12 - 0.17));
            }
            rooms.push({ block: i, floor, y, seed, pieces, prints });
        }
    }
    return rooms;
}
