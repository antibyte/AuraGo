// A box (or a quad in the centimetre kit) carries one stable byte. Select
// the response per vertex, before rasterisation. No texture or material binds.
export const Finish = Object.freeze({
    plain: 0, timberX: 1, timberY: 2, timberZ: 3, walnutX: 4, walnutY: 5, walnutZ: 6,
    sandstone: 7, limestone: 8, granite: 9, brick: 10, slate: 11,
    leather: 12, blued: 13, steel: 14, brass: 15, enamel: 16, iron: 17, basalt: 18,
    blade: 19, blood: 20,
});
const F = Finish;
export const Gunmetal = Object.freeze({ receiver: 0x171b1f, barrel: 0x0d1013, edge: 0x262b30 });

// Perceptual roughness, metallic fraction, specular weight, grain pattern.
// A negative pattern selects a wet film instead of pigment relief.
// Zero leaves existing paint, cloth, skin, rubber, terrain and FX alone.
const profiles = [
    [1, 0, 0, 0],
    ...[1, 2, 3].map(axis => [0.81, 0, 0.53, axis]),
    ...[4, 5, 6].map(axis => [0.48, 0, 0.78, axis]),
    [0.94, 0, 0.27, 7], [0.76, 0, 0.47, 8], [0.57, 0.06, 0.67, 9],
    [0.89, 0, 0.34, 10], [0.63, 0.04, 0.59, 11],
    [0.44, 0, 0.96, 0], [0.29, 0.72, 0.30, 0], [0.24, 0.88, 1.05, 0],
    [0.30, 0.81, 0.82, 0], [0.54, 0.14, 0.70, 0], [0.61, 0.56, 0.68, 0], [0.71, 0.05, 0.48, 12],
    [0.20, 1, 1.29, 0], [0.22, 0, 1.85, -1],
];

export function finishLookup(wgsl) {
    const vec = wgsl ? 'vec4f' : 'vec4';
    const signature = wgsl ? 'fn vtProfile(id: i32) -> vec4f' : 'vec4 vtProfile(int id)';
    const value = row => vec + '(' + row.map(v => v.toFixed(2)).join(',') + ')';
    const cases = profiles.slice(1).map((row, i) => 'case ' + (i + 1) + ': { return ' + value(row) + '; }');
    return signature + ' { switch(id){\n' + cases.join('\n') + '\ndefault: { return ' + value(profiles[0]) + '; } } }\n';
}

// Analytic reflections shared by the hand pass and wet particles. Project
// the view ray onto a narrow bright sky band with a softer shoulder. The
// sun-relative rim moves it during turns, even on a flat receiver. No clock,
// added light, texture lookup or screen reflection ray is needed.
export function finishHighlights(wgsl) {
    const v = wgsl ? 'vec3f' : 'vec3', f = wgsl ? 'let' : 'float';
    const noise = wgsl ? 'noise' : 'vtNoise';
    const signature = (name, args) => wgsl
        ? `fn ${name}(${args.map(a => a + ': vec3f').join(', ')}) -> vec3f`
        : `vec3 ${name}(${args.map(a => 'vec3 ' + a).join(', ')})`;
    return `
${signature('vtPolish', ['r', 'rim', 'finish'])} {
    ${f} shift=.25*(rim.x+.35)-.14*(rim.z+.64);
    if(finish.y==1.) {
        ${f} d=(dot(r,${v}(-.64,.62,-.46))-.78-.72*shift)/.033;
        ${f} band=1./(1.+d*d);
        return ${v}(.78,.93,1.)*(1.55*band+5.4*band*band*band);
    }
    ${f} d=(abs(r.y+.29*r.x)-.32-shift)/(.012+.085*finish.x);
    ${f} band=1./(1.+d*d);
    ${f} sky=smoothstep(-.2,.2,r.y);
    return ${v}(.68,.86,1.)*(.54+sky)*(.67*band+1.68*band*band*band);
}
// Use continuous world coordinates so neighbouring stain tiles share a
// reflection, including at the boundary between two terrain cells.
${signature('vtFilm', ['r', 'p', 'f0'])} {
    ${f} ripple=.14*(${noise}(p.xz*7.3)-.5)+.058*(${noise}(p.zx*19.7)-.5);
    ${f} edge=(r.y+.14*r.x-.36+ripple)/.022;
    ${f} high=(.35*r.x+.47*r.z+.65*r.y-.74+ripple)/.024;
    ${f} band=max(1./(1.+edge*edge),.86/(1.+high*high));
    return f0*(${v}(1.,.51,.44)*(.09+.56*band)+3.6*band*band*band);
}
`;
}

// Explicit swatches from the scenery, joinery and equipment palettes. No
// brightness heuristics: an unlisted pigment always stays matte. A builder
// can override a swatch, including with plain, for any individual box.
const swatches = new Map();
function register(finish, ...colors) {
    for (const color of colors) swatches.set(color, finish);
}
register(F.timberX, 0x805136, 0x9c6c47, 0x594538, 0x426b73, 0x807146, 0x685544, 0x39464a, 0x67452e,
    0x603e2b, 0x49332b, 0x835434, 0xad7945, 0x825137, 0xd8bc8d, 0x6d442d, 0xb18457, 0x996840, 0x543b2d,
    0xa4754d, 0xaa713f, 0xb4804b, 0x9e5941, 0x844635, 0xa9644c, 0xb08050, 0x93633b, 0xac7549,
    0x53756b, 0x4d6354, 0x667f70, 0x647581, 0x596573, 0x72828c,
    0x355d6a, 0x445848, 0x826145, 0x785039, 0x97643e, 0x885631, 0x321f18, 0xad7442, 0x754427, 0xbb8652,
    0x61422a, 0x39271f, 0x956039, 0x71442b, 0x75452c, 0x97683f, 0x785139);
register(F.walnutX, 0x70381f, 0xa06032, 0x805034, 0xb77843, 0x432a20, 0x925439, 0x50342b, 0x563925);
register(F.sandstone, 0xdec197, 0xba9570, 0xb7865c, 0xd4ac84, 0xf3cb84, 0xe1bf8c, 0xefd4a3, 0xf1d6a5, 0xd4b288, 0xc1976a);
register(F.limestone, 0xe9cd9f, 0xffe6b9, 0x998672, 0xbeb9a3, 0xa6a098, 0xc0ad8e, 0x948979, 0x867b6e,
    0x9c9081, 0xb7ab95, 0x675342, 0x837764, 0x978370, 0x655b4e);
register(F.granite, 0x93806d, 0x82766a, 0x76655a, 0x69625b, 0x57616a, 0x746e64, 0x847d72, 0x77766b);
register(F.brick, 0x88503a, 0xaa674d, 0x85533d, 0x76513e, 0x784735, 0x87513d, 0x804d3f, 0x975748, 0x986952,
    0x945440, 0x855140, 0x8c5141, 0xb5684a, 0x9c5e40, 0x9b4835);
register(F.slate, 0x57443b, 0x505c5c, 0x384353, 0x4a5562, 0x727274, 0x52463d, 0x555952, 0x756859, 0x6d7069);
register(F.basalt, 0x494647, 0x313d4b);
register(F.iron, 0x47565a, 0x344040, 0x343838, 0x40525c, 0x444749, 0x475354, 0x343b3c, 0x3c3935);
register(F.brass, 0xcb934b, 0xc89248, 0xc38d49, 0xc49953, 0xd79c49, 0xd79c4f, 0xc9974e, 0x98603a,
    0xb38a51, 0x9a7848, 0xffbb4a, 0xd1a34b, 0x955121);
register(F.steel, 0x899490, 0x707877);
register(F.blade, 0x899899, 0xe4eeed, 0xaab8b8, 0xf6f7ed);
register(F.blued, ...Object.values(Gunmetal), 0x353c3d, 0x1c2221, 0x323837, 0x536060, 0x252f2c, 0x526266, 0x303934, 0x46514b);
register(F.leather, 0x784934, 0x432d24);
register(F.enamel, 0x687467, 0x85805b, 0x897d48, 0xb6a066, 0xba9e66, 0x626044);

export function boxFinish(color, w, h, d) {
    const id = swatches.get(color) ?? F.plain;
    if (id !== F.timberX && id !== F.walnutX) return id;
    return id + (h > w && h > d ? 1 : d > w ? 2 : 0);
}

// A cut through a painted or oxidised casing exposes steel only on the
// newly uncovered planes. The six runs match Batch's -X,+X,-Y,+Y,-Z,+Z.
export function patchFinish(tags, offset, id, source, piece) {
    if (id !== F.enamel && id !== F.iron && id !== F.blued) return;
    for (let face = 0; face < 6; face++) {
        const k = (face >> 1) + (face & 1) * 3;
        if (Math.abs(source[k] - piece[k]) > 0.0001) tags.fill(F.steel, offset + face * 4, offset + face * 4 + 4);
    }
}

// The same colour slot has different meanings in a face, a sole and a rifle.
export function kitFinish(part, slot) {
    if (part === 'boot' || part === 'leg') return slot === 5 ? F.leather : F.plain;
    if (part.startsWith('prop')) {
        if (slot === 15) return F.walnutZ;
        if (slot === 4) return F.brass;
        if (slot === 13) return F.enamel;
        return F.blued;
    }
    if (part.startsWith('helmet') && slot === 9) return F.enamel;
    if (part === 'torso' && slot === 4) return F.brass;
    return F.plain;
}
