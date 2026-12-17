// The plans stay outside transport corridors, doors, supply racks and ladder landings.
// A quarter-turn rotates the visual model and each collision box together.
const plans = [
    [
        [-42, 4, 1],
        [40, -11, 0],
        [1, 14, 0],
        [19, -21, 0],
        [-20, -24, 0],
        [-5, -12, 0],
        [26, 14, 0],
        [-30, 16, 0],
        [6, 7, 1],
        [-22, 2, 0],
        [28, -2, 0],
    ],
    [
        [-39, 7, 1],
        [46, -18, 0],
        [-1, 8, 1],
        [10, -15, 0],
        [-21, -20, 1],
        [-10, -12, 0],
        [28, 15, 0],
        [-35, 14, 0],
        [13, 21, 0],
        [-23, 3, 0],
        [18, 9, 0],
    ],
    [
        [-44, 6, 0],
        [40, -7, 1],
        [5, 12, 1],
        [19, -19, 1],
        [-23, -22, 0],
        [-4, -13, 0],
        [35, 12, 0],
        [-31, 16, 1],
        [10, 17, 0],
        [-22, 3, 0],
        [21, 6, 0],
    ],
    [
        [-42, 6, 0],
        [37, -19, 0],
        [-3, 7, 0],
        [19, -19, 1],
        [-22, -12, 0],
        [-5, -17, 0],
        [32, 12, 0],
        [-26, 16, 0],
        [-1, 24, 0],
        [-17, 0, 0],
        [22, 4, 0],
    ],
    [
        [-41, 18, 0],
        [46, -13, 0],
        [6, 13, 0],
        [18, -19, 0],
        [-19, -16, 1],
        [-5, -9, 0],
        [31, 13, 0],
        [-35, 18, 1],
        [12, 14, 1],
        [-23, 0, 0],
        [23, 1, 1],
    ],
    [
        [-41, 7, 0],
        [41, -7, 1],
        [5, 3, 1],
        [19, -19, 1],
        [-20, -8, 0],
        [-5, -12, 0],
        [33, 3, 0],
        [-30, 19, 0],
        [9, 13, 0],
        [-23, 1, 0],
        [13, 6, 1],
    ],
    [
        [-48, 13, 0], [52, -13, 1], [32, -12, 1], [39, 10, 0], [-40, -6, 1],
        [-29, -10, 0], [40, -5, 0], [-40, 30, 0], [28, 31, 0], [-48, -7, 0], [14, -14, 1],
    ],
];
const models = ['lorry', 'tank', 'tank', 'car', 'car', 'drums', 'drums', 'stall', 'stall', 'cart', 'cart'];
// Two singles beside cargo and masonry complement the two storage yards.
// Keep them outside street furniture so each drum can disappear independently.
const singles = [
    [[-23, -21.31], [7, 12.31]],
    [[11.8, -19], [-20.2, 10]],
    [[15.6, 14.31], [-4.7, 18.7]],
    [[21.2, 11], [-33.2, -6]],
    [[-20.4, -8.69], [19.3, 16.7]],
    [[-12.2, 6], [14.35, -6.31]],
    [[-30, 4], [34, -2]],
];
export function streetPlan(index, box) {
    function drum(x, z, i) {
        const part = box(x, z, 0.756, 0.756, 1.04, 'prop');
        part.fuel = true;
        part.decor = { x, z, i, model: 'fuel', sign: 1, turn: i % 2 };
    }
    for (const [i, [x, z]] of singles[index].entries()) drum(x, z, i);
    if (index === 6) {
        const part = box(-48, 32, 0.94, 0.94, 2.12, 'prop');
        part.decor = { x: part.x, z: part.z, model: 'snowman', turn: 0, sign: 1 };
    }
    return plans[index].map(([x, z, turn], i) => {
        const model = models[i],
            sign = (i + index) % 2 ? -1 : 1;
        const parts = [];
        const section = (...args) => {
            const b = box(...args);
            parts.push(b);
            return b;
        };
        const body = (u, length, width, h, kind = 'vehicle', y = 0) =>
            section(
                x + (turn ? 0 : u * sign),
                z + (turn ? u * sign : 0),
                turn ? width : length,
                turn ? length : width,
                h,
                kind,
                y,
            );
        let part;
        switch (model) {
            case 'tank':
                body(0, 5.25, 2.77, 1.48);
                body(-0.23, 2.59, 2.08, 0.84, 'vehicle', 1.48);
                body(-0.77, 0.82, 0.81, 0.14, 'vehicle', 2.32);
                break;
            case 'lorry':
                body(0, 5.55, 2.32, 1.41);
                body(-0.55, 4.32, 2.23, 1.26, 'vehicle', 1.41);
                body(2.06, 1.15, 1.59, 0.22, 'vehicle', 1.41);
                break;
            case 'car':
                body(0, 3.8, 1.91, 1.04);
                body(-0.05, 2.24, 1.61, 0.86, 'vehicle', 1.04);
                body(1.48, 0.82, 1.14, 0.14, 'vehicle', 1.04);
                break;
            case 'drums':
                drum(x - 0.43, z + 0.33, i);
                drum(x + 0.43, z + 0.33, i + 1);
                drum(x, z - 0.45, i + 2);
                break;
            case 'cart':
                part = body(0, 2.12, 1.44, 1.12, 'prop');
                break;
            case 'stall':
                part = body(0, 2.95, 1.77, 1.07, 'prop');
                // The produce and canvas disappear with the stall. Preserve
                // the open sight line between the counter and the awning.
                body(0, 2.68, 1.14, 0.33, 'awning', 1.07).parent = part;
                body(0, 3.33, 2.24, 0.42, 'awning', 2.55).parent = part;
                for (const k of [-1, 1])
                    for (const s of [-1, 1]) {
                        section(
                            x + k * (turn ? 0.74 : 1.4),
                            z + s * (turn ? 1.4 : 0.74),
                            0.09,
                            0.09,
                            1.8,
                            'awning',
                            1,
                        ).parent = part;
                    }
                break;
        }
        const obj = { model, turn, x, z, sign, i };
        if (parts.length) {
            obj.owner = parts[0].serial;
            obj.sections = parts.map(b => b.serial);
            obj.wood = !!part;
            for (const b of parts) b.assembly = obj;
        }
        if (part) part.decor = obj;
        return obj;
    });
}
