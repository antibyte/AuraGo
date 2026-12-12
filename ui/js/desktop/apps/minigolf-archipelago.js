import { backdrop, point, TAU } from './minigolf-backdrop.js';

const SEA = -1.15;
const ROOFS = [0xc23332, 0x16778e, 0xe87529, 0x355187];

// A few irregular fronds arch away from the crown. Fold each leaf along
// its length so that the sun picks out a different side on every tree.
function palm(b, x, y, z, h) {
    b.stack(x, y, z, 6, [[0, .057*h, 0x583028], [h, .032*h, 0xb37641]]);
    for (let i = 0; i < 8; i++) {
        const a = i * 2.4, at = b.frame(x, y + h, z, a, h * (.77 + .46*b.random()));
        const tip = at(.55, -.17 + .2*b.random(), 0), root = at(0, 0, 0), spine = at(.29, .15, 0);
        for (const sign of [-1, 1]) {
            const edge = at(.25, .085, sign*.105);
            b.face([root, spine, edge], i % 2 ? 0x449a38 : 0x138253);
            b.face([spine, tip, edge], i % 2 ? 0xa2d441 : 0x67b938);
        }
    }
}

function harbour(b, x, y, z, rotation, roof) {
    const at = b.frame(x, y, z, rotation);
    const box = (...args) => b.box(at, ...args);
    for (const s of [-1, 1]) {
        for (const v of [-1, 1.4]) box(1.23*s, -.7, v, .19, 2.8, .19, 0x6a3724);
        box(s*.73, 1, 1.04, .46, .62, .08, 0x334768);
        box(s*.73, 1, 1.09, .34, .47, .04, 0xffc15f, 1.1);
        box(s*.73, 1, 1.13, .045, .48, .03, 0x673c33);
        b.face([at(-1.5, 1.59, 1.25*s), at(0, 2.65, 1.25*s), at(1.5, 1.59, 1.25*s)], 0xffcc79);
        b.face([at(1.78*s, 1.54, -1.46), at(1.78*s, 1.54, 1.46), at(0, 2.76, 1.46), at(0, 2.76, -1.46)], roof);
        box(1.78*s, 1.52, 0, .14, .16, 2.94, 0x703239);
    }
    box(0, .15, .16, 3.46, .3, 3.34, 0x995538);
    box(0, .95, 0, 2.64, 1.4, 2, 0xffdf9a);
    box(0, .85, 1.05, .56, 1.12, .09, 0x663638);
    box(0, 2.76, 0, .18, .16, 3.05, 0xffac45);
    box(.87, 2.14, -.67, .39, 1.15, .37, 0xac6550);
}

function lightHouse(b, x, y, z) {
    const white = 0xffedc1, red = 0xd33935, iron = 0x263e58;
    b.stack(x, y, z, 12, [
        [0, 1.26, 0x8e6049], [.4, 1.26, white], [.48, 1.09, white], [1.73, .98, white],
        [1.74, .99, red], [2.78, .87, red], [2.79, .86, white], [3.84, .74, white],
        [3.85, .75, red], [4.67, .65, red], [4.8, 1.02, iron], [5, 1.02, iron],
        [5.06, .62, iron], [5.08, .61, 0xffd26a, 2.7], [6.02, .61, 0xffde81, 3],
        [6.06, .88, iron], [6.16, .91, red], [6.81, .09, red], [7.6, .042, iron]
    ]);
    for (let k = 0; k < 6; k++) {
        const at = b.frame(x, y, z, TAU*k/6);
        b.box(at, 0, 5.57, .61, .082, 1.05, .08, iron);
        b.box(at, 0, 3.34, .78, .25, .49, .1, iron);
        b.box(at, 0, 1.04, 1.01, .33, .58, .08, iron);
    }
    b.face([[x,y+7.13,z], [x,y+7.6,z], [x+1.57,y+7.43,z-.58]], 0xff5030);
}

function sloop(b, x, z, yaw, size, stripe) {
    const at = b.frame(x, SEA, z, yaw, size);
    const phase = -3 - b.random()*TAU;
    b.box(at, 0, 1.67, 0, .09, 3.52, .09, 0x5d352d, phase);
    for (const s of [-1, 1]) {
        b.face([at(-1.75, .57, 0), at(-.91, .35, s*.55), at(.93, .35, s*.55), at(1.75, .57, 0),
            at(1, -.17, 0), at(-1, -.17, 0)], 0x94432b, phase);
        const sail = (f, u) => at(s * (.09 + f*u*(s > 0 ? 1.16 : .85)), 3.15 - f*2.39, .31*Math.sin(f*Math.PI));
        for (let j = 0; j < 5; j++) {
            const lo = j/5, hi = lo+.2;
            b.face([sail(lo,0), sail(lo,1), sail(hi,1), sail(hi,0)], j === 3 ? stripe : 0xfff2d5, phase);
        }
    }
    b.face([at(0, 3.57, 0), at(-1, 3.35, .1), at(0, 3.12, 0)], stripe, phase);
}

function shrine(b, x, y, z, yaw) {
    const at = b.frame(x, y, z, yaw);
    for (let i = 0; i < 5; i++) {
        const width = 6.4 - i*.94;
        b.box(at, 0, i*.7+.34, 0, width, .72, width, 0x857448);
        b.box(at, 0, i*.7+.65, 0, width+.24, .14, width+.24, i === 4 ? 0xecac36 : 0x415c36);
    }
    for (let i = 0; i < 13; i++) b.box(at, 0, i*.265+.14, 3.82-i*.24, 1.4, .3, .46, 0xd19a58);
    for (const sign of [-1, 1]) {
        b.box(at, sign*.91, 4.29, 0, .62, 1.6, 2.17, 0xce9459);
        b.box(at, sign*.91, 4.35, 1.1, .32, .78, .12, 0xff8e27, 1.8);
    }
    b.box(at, 0, 4.39, 0, 1.3, 1.5, 1.53, 0x251936);
    b.box(at, 0, 5.17, 0, 3.12, .4, 2.87, 0xe8a23c);
    b.box(at, 0, 5.53, 0, 2.46, .4, 2.12, 0x7f5235);
    b.box(at, 0, 5.84, 0, 1.67, .32, 1.25, 0xffc552);
}

function falls(b, x, z, h, radius, yaw) {
    const at = b.frame(x, SEA, z, yaw);
    const lip = radius*.84;
    for (let i = 0; i < 13; i++) {
        const u = (i-6)*.24, lift = b.random()*.32;
        const line = d => [at(d,h+.04,-.35), at(d,h+.06,lip), at(d,h-.36,lip+.66),
            at(d*1.05,.43,radius*1.15+lift), at(d*1.14,.02,radius*1.28+lift)];
        const a = line(u), c = line(u+.25);
        for (let j = 0; j < 4; j++) {
            b.face([a[j], c[j], c[j+1], a[j+1]], j === 3 || i % 5 === 1 ? 0xb4ffff : (i%2 ? 0x27949e : 0x40b8b2), -1);
        }
        const [fx, , fz] = a[4];
        b.stack(fx, SEA, fz, 6, [[.02,.8,0x39b6ba], [.2,.58,0xbffff8], [.25+lift,.19,0xf5ffff]], .44);
    }
}

function canopy(b, x, y, z, height) {
    b.stack(x, y, z, 5, [[0, height*.13, 0x493436], [height, height*.07, 0x875137]]);
    for (let j = 0; j < 4; j++) {
        const [tx, , tz] = point(x, 0, z, j*2.4, j ? height*.27 : 0);
        const h = height*(j ? .88 : 1.18), r = height*(.34+.16*b.random());
        b.stack(tx, y+h, tz, 6, [[-r*.57, .56*r, 0x0b4139], [0, r, 0x1c7341],
            [r*.46, .84*r, j%2 ? 0x51a93a : 0x229458], [r*.72, .4*r, 0x98c948]], .39, j);
    }
}

// The two landmarks flank the overview. The third is across the water
// from the tee, with a different bearing on the two diagonal approaches.
export function archipelago(course, state) {
    const b = backdrop(course), jungle = course.world === 'temple';
    const index = (course.number - 1) % 6;
    const forest = jungle ? 0x12614a : 0x499541;
    const stone = jungle ? 0x456152 : 0xb87954;
    const bank = jungle ? 0x263e43 : 0x824740;
    const broad = Math.max(...course.island.half);
    // Layered horizon behind the open disc, including at a low orbit angle.
    const edge = [];
    for (let i = 0; i < 128; i++) {
        const a = i * TAU / 128;
        edge.push([a, 44 + broad*.6 + 4*b.random(), 3 + (jungle ? 13 : 7) *
            (.36 + .28*Math.sin(9*a + index) + .21*Math.cos(17*a) + .53*b.random())]);
    }
    let prev;
    for (const [rise, offset, color] of [[0,-4,0x245669], [.54,0,0x28646a], [.82,2,0x408981], [1,3,0x73aaa0], [0,6,0x539290]]) {
        const row = edge.map(([a,r,h]) => b.vertex(point(0, rise ? SEA + rise*h : -1.65, 0, a, r+offset), color));
        if (prev) b.join(prev, row);
        prev = row;
    }
    for (let k = 0; k < 23; k++) {
        const a = k * TAU/23 + .08*b.random();
        const [x, , z] = point(0, 0, 0, a, 34 + .4*broad + b.random()*6);
        const h = (jungle ? 11 : 6) * (.18+.92*b.random()), r = 2.4 + b.random()*4.6;
        b.stack(x, SEA, z, 8, [[-.55, r*1.35, 0x295666], [h*.12, r*1.16, 0x52847a],
            [h*.23,r,0x40746d], [h*.65, r*.72, 0x3f7666], [h*.73, r*.76, forest],
            [h*.87, r*.47, 0x468d53], [h, r*.19, 0x81b44a]], .81, a);
        for (let j = 0; j < 3; j++) {
            const [px, , pz] = point(x, 0, z, a+j*2.15, r*.98);
            const size = r*(.24+.32*b.random());
            b.stack(px, SEA, pz, 6, [[-.2,size*1.18,bank], [size*.78,size*.86,stone],
                [size*1.04,size*.72,forest], [size*1.21,size*.39,0x73a954]], .52, j);
        }
    }
    const tee = Math.atan2(course.path[1][2]-course.path[0][2], course.path[1][0]-course.path[0][0]);
    const sights = jungle ? [['falls','shrine'], ['shrine','falls'], ['falls','trees'], ['shrine','falls'], ['trees','shrine'], ['falls','shrine']]
        : [['port','light'], ['light','palms'], ['port','palms'], ['palms','port'], ['light','port'], ['port','light']];
    const sites = [[-3.14-.11*b.random(), sights[index][0]], [-1.27+.11*b.random(), sights[index][1]]];
    const approach = jungle ? ['shrine','falls','trees','trees','falls','shrine'] : ['port','palms','light','palms','port','light'];
    for (const [azimuth, kind] of [[tee, approach[index]], [1.41, jungle ? 'trees' : 'light'],
        [2.28, jungle ? 'trees' : 'palms']]) {
        if (sites.every(([a]) => Math.cos(a-azimuth) < .82)) sites.push([azimuth, kind]);
    }
    for (const [a, kind] of sites) {
        const radius = kind === 'shrine' ? 5.9 : 4.1 + b.random()*1.23;
        const foreground = Math.cos(a-.95) > .17;
        const d = b.rim(a) + radius + (jungle ? 6.1 : 8.6) + (foreground ? 8 : 0);
        const [x, , z] = point(0, 0, 0, a, d), yaw = a+Math.PI/2;
        const h = kind === 'falls' ? 4.6 + 2.3*b.random() : kind === 'trees' ? 1.3 + 2.6*b.random() :
            kind === 'shrine' ? .85 : kind === 'light' ? .84 : .69;
        const top = SEA+h;
        b.stack(x, SEA, z, 17, [[-.57,radius*1.29,bank], [.018,radius*1.18,0x31958f],
            [.028,radius*1.13,0x96dad8], [.036,radius*1.105,0xc0ebe1], [.075,radius*1.06,bank],
            [h*.27,radius,stone], [h*.65, radius*.79, jungle ? 0x39584e : 0xe9a46b],
            [h*.82, radius*.82, jungle ? 0x325d42 : 0xffd686],
            [h*.94,radius*.84,jungle ? forest : 0xffd984], [h,radius*.68,jungle ? 0x4c8839 : 0xd4a667]], .3, a);
        const at = b.frame(x, top, z, yaw);
        if (kind === 'shrine') shrine(b, x, top, z, yaw);
        if (kind === 'falls') falls(b, x, z, h, radius, yaw);
        if (kind === 'light') lightHouse(b, ...at(-.59, -.16, 1.15));
        if (kind === 'port') {
            harbour(b, ...at(-1.6, -.1, 1.69), yaw-.19, ROOFS[index%4]);
            harbour(b, ...at(1.71, .35, .49), yaw+.26, ROOFS[(index+1)%4]);
            b.box(at, -.45, .05, 3.15, 6.7, .27, .88, 0x945234);
        }
        for (let j = 0; j < (kind === 'port' ? 2 : 4); j++) {
            const side = j%2 ? 1 : -1;
            const location = at(side*(.33 + .23*b.random())*radius, -.14, j < 2 ? -radius*.43 : .62);
            if (jungle) {
                if (kind !== 'shrine') canopy(b, ...location, 1.33+2.7*b.random());
            } else palm(b, ...location, 2.29 + b.random()*2.2);
        }
        for (let j = 0; j < 12; j++) {
            const angle = j*2.4, r = .18+b.random()**2*1.26;
            const [px, , pz] = point(x, 0, z, a+angle, radius*(.88+.48*b.random()));
            b.stack(px, SEA, pz, 6, [[-.22,r,bank], [r*.47,r*.89,stone], [r*.74,r*.47,jungle ? forest : 0xe9a362]], .68, j);
            if (kind === 'falls' && Math.cos(angle) < -.63) continue;
            const [bx, , bz] = point(x, 0, z, a+angle, radius*(.48+.31*b.random()));
            const size = .42+.8*b.random();
            b.stack(bx, top, bz, 6, [[-size*.55,size,0x1e5348], [size*.32,size*.83,forest],
                [size*.68,size*.41,j%2 ? 0x79b832 : 0x30a466]], .57, j);
            if (jungle && h > 3) {
                b.stack(bx, top, bz, 6, [[-h-.34,size*1.91,bank], [-h*.28,size*1.48,stone],
                    [-.62,size*1.41,0x355e45], [-.3,size*.89,0x568b3c]], .36, angle);
            }
        }
    }
    if (!jungle) {
        // Shallow-draft boats sit above the submerged animal paths.
        for (const a of [2.53+.25*b.random(), -.76+.16*b.random(), tee+.27]) {
            const [x, , z] = point(0, 0, 0, a, b.rim(a)+4.8+3*b.random());
            sloop(b, x, z, a > 2.4 ? -.41 : a+.93, .53+.27*b.random(), ROOFS[Math.floor(b.random()*4)]);
        }
    }
    return b.finish(state);
}
