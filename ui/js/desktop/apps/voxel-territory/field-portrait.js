// The profile and the field model share palette indices and the centimetre kit.
// Face mesh (moustache, clean-shaven or beard), skin and hair.
const faces = [
    [0, 0xd09b77, 0x453123],
    [1, 0x935e46, 0x372520],
    [2, 0xe0b28a, 0x805034],
    [1, 0xdfb394, 0x856445],
    [1, 0xc48e69, 0x3c2b21],
    [0, 0x87513b, 0x291e1a],
    [2, 0xb77b55, 0x372720],
];
export const facePart = variation => 'face' + faces[variation][0];

export function uniformColors(team, role, variation) {
    const [, skin, hair] = faces[variation];
    return [
        team ? 0x667984 : 0xaa9965,
        team ? 0x354249 : 0x5e6449,
        0x353931,
        0x815938,
        0xd3a34b,
        0x503329,
        skin,
        hair,
        0x171d1e,
        team ? 0x43535c : 0x636e46,
        team ? 0x859e9f : 0xc2aa74,
        0x898061,
        0xf5ebca,
        [0xe3ab4f, 0xb9342a, 0xe4873d, 0x8dd3be, 0xaab282][role],
        0x384043,
        0x91512f,
    ];
}

function shade(rgb, amount) {
    const channel = shift => Math.min(255, Math.round(((rgb >> shift) & 255) * amount));
    return 'rgb(' + channel(16) + ',' + channel(8) + ',' + channel(0) + ')';
}

// Rasterize just the front faces of the kit on a 39-cell grid. The depth
// differences give the brim, nose, jaw and cheekbones their edge lighting.
export function paintHead(ink, kit, a, frame) {
    const variation = a.appearance ?? 0, colors = uniformColors(a.team, a.role, variation);
    const hurt = frame % 4, blink = frame & 4;
    const depth = new Int16Array(39 * 39).fill(100);
    const material = new Int8Array(depth.length);
    function layer(part, lift) {
        const data = kit.parts[part];
        for (let i = 0; i < data.length; i += 8) {
            if (data[i] !== 2 || data[i + 1] !== -1) continue;
            const [, , z, left, bottom, w, h, color] = data.slice(i, i + 8);
            for (let x = left; x < left + w; x++) for (let y = bottom; y < bottom + h; y++) {
                const k = (32 - y - lift) * 39 + 19 + x;
                if (z > depth[k]) continue;
                depth[k] = z;
                material[k] = color;
            }
        }
    }
    layer(facePart(variation), 0);
    if (a.helmet) layer('helmet' + a.team, a.team ? 2 : 0);
    const block = (x, y, w, h, color) => {
        ink.fillStyle = color;
        ink.fillRect(8 * (x + 19), 8 * (33 - y - h), 8 * w, 8 * h);
    };
    for (let i = 0; i < 6; i++) {
        const width = 17 - i * 2;
        block(-width, i - 6, 2 * width, 1, shade(colors[1], 0.7 + 0.07 * i));
        block(-6, i - 6, 12, 1, shade(colors[7], 0.75));
        block(-width, i - 6, width - i - 1, 1, shade(colors[0], 0.92));
        block(i + 1, i - 6, width - i - 1, 1, shade(colors[0], 0.64));
    }
    for (let k = 0; k < depth.length; k++) {
        const z = depth[k];
        if (z === 100) continue;
        const x = k % 39 - 19, y = 32 - Math.floor(k / 39);
        let id = material[k];
        if (id === 8 && blink && y !== 14) id = 6;
        let light = 1.04 - 0.018 * x + 0.012 * Math.min(y - 16, 5);
        if (depth[k - 39] < z || depth[k - 1] < z) light *= 0.77;
        if (depth[k + 1] > z || depth[k - 39] > z) light += 0.09;
        if (a.helmet && y >= 14 && y <= 17) light *= 0.82;
        if (id === 6) light *= 1 - 0.056 * hurt;
        block(x, y, 1, 1, shade(colors[id], light));
    }
    if (!blink) for (const x of [-5, 3]) {
        block(x - 1, 14, 1, 1, '#e3ceb0');
        block(x, 15, 1, 1, '#8a9b91');
    }
    if (hurt) {
        block(5, 10, 3, 1, '#984431');
        block(4, 9, 2, 1, '#77372b');
    }
    if (hurt >= 2) {
        block(-7, 12, 4, 1, '#743a37');
        block(-7, 8, 1, 4, '#a02f24');
        block(-6, 10, 1, 2, '#c35536');
    }
    if (hurt === 3) {
        block(4, 15, 4, 2, '#6d3224');
        block(6, 6, 1, 10, '#8c241a');
        block(-6, 5, 1, 4, '#771d17');
    }
}
