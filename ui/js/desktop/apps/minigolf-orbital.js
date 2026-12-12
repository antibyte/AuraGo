import { backdrop, point, TAU } from './minigolf-backdrop.js';

const HULL = 0xc9d9f1, SHADE = 0x455679, STEEL = 0x1f2c56;
const CORAL = 0xff6a37, LIGHT = 0x62dbff;

// A solar wing has two banks of cells on an insulated gold support.
function wing(b, at, sign) {
    b.box(at, sign*2.35, 0, 0, 4.7, .14, .16, 0xffb949);
    for (let i = 0; i < 5; i++) {
        const x = sign*(1.44+i*.66);
        b.box(at, x, 0, 0, .63, .075, 2.67, SHADE);
        for (const z of [-.68, .68]) {
            b.box(at, x, .065, z, .57, .045, 1.21, i%2 ? 0x284691 : 0x335bb1);
            b.box(at, x, .092, z, .56, .016, .037, 0x74bcff, .43);
        }
    }
}

function satellite(b, centre, yaw, size) {
    const at = b.frame(...centre, yaw, size);
    for (const sign of [-1, 1]) wing(b, at, sign);
    b.box(at, 0, 0, 0, 1.55, 1.3, 1.51, HULL);
    b.box(at, 0, .67, 0, 1.63, .27, 1.59, CORAL);
    b.box(at, 0, .08, .78, 1.23, .62, .08, STEEL);
    b.box(at, 0, .08, .84, .83, .14, .06, LIGHT, 1.6);
    b.box(at, -.36, 1.33, 0, .07, 1.08, .07, SHADE);
    b.box(at, -.36, 1.87, 0, .11, .13, .11, CORAL, 4);
}

function station(b, [x, y, z], radius, yaw, pods) {
    const scale = radius/4;
    const hub = b.frame(x, y, z, yaw, scale);
    b.stack(x, y, z, 12, [
        [-2.4*scale, .29*scale, STEEL], [-1.4*scale, .63*scale, SHADE],
        [-.94*scale, .85*scale, HULL], [.72*scale, .85*scale, HULL],
        [.76*scale, .86*scale, STEEL], [1.12*scale, .86*scale, STEEL],
        [1.18*scale, .94*scale, CORAL], [1.53*scale, .87*scale, HULL],
        [1.84*scale, .46*scale, LIGHT, 1.4]
    ]);
    const segments = 32;
    for (let i = 0; i < segments; i++) {
        const a = i * TAU / segments;
        const at = b.frame(...hub(4*Math.sin(a), 0, 4*Math.cos(a)), yaw-a, scale);
        b.box(at, 0, 0, 0, .82, .46, .71, SHADE);
        b.box(at, 0, .31, 0, .812, .24, .81, i%8 === 0 ? CORAL : HULL);
        b.box(at, 0, -.26, 0, .84, .17, .77, HULL);
        b.box(at, 0, 0, .36, .708, .12, .06, LIGHT, 1.7);
        b.box(at, 0, .26, -.394, .69, .08, .08, LIGHT, 1.8);
        if (i % (segments/pods) === 0) {
            b.box(at, 0, 0, -2.05, .34, .27, 3.28, HULL);
            b.box(at, 0, .18, -2.05, .13, .13, 3.28, SHADE);
            b.box(at, 0, .04, 0, .96, 1.04, 1.24, CORAL);
            b.box(at, 0, .61, 0, .82, .18, 1.11, HULL);
            b.box(at, 0, 0, .66, .52, .33, .13, 0xffb759, 1.4);
        }
    }
    for (const sign of [-1, 1]) {
        const at = b.frame(...hub(sign*3.93, 0, 0), yaw, scale*.69);
        wing(b, at, sign);
    }
    b.box(hub, 0, 2.58, 0, .1, 1.58, .1, HULL);
    b.box(hub, 0, 3.39, 0, .17, .15, .17, CORAL, 4.6);
}

export function orbital(course, state) {
    const b = backdrop(course), i = course.number - 13;
    const span = Math.max(...course.island.half);
    // Stagger the rotary habitats, communications satellites and nearby
    // debris below and beyond the lane. The western sky stays open to Earth.
    const bearing = [-1.24, -1.32, -1.18, -1.23, -1.26, -1.25][i];
    station(b, point(0, .4, 0, bearing, span + 9.5), 3.55 + .26*(i%3), -.53 + i*.27, i%2 ? 8 : 4);
    station(b, point(0, 1.7, 0, .18, span + 20), 4.13, .43-i*.18, 4);
    for (const a of [2.26, -.34, -2.1]) {
        satellite(b, point(0, -4+b.random()*3, 0, a+.18*b.random(), b.rim(a)+6+b.random()*6), a+.91, .39+.28*b.random());
    }
    for (let j = 0; j < 80; j++) {
        const a = j * 2.4 + i*.32;
        const d = b.rim(a) + 5.2 + 23*b.random();
        const y = -7 - b.random()*14 + Math.cos(a*2 + i)*4;
        const r = .22 + 1.42*b.random()**3;
        const [x, , z] = point(0, 0, 0, a, d);
        // Leave the line of sight to Earth open from the overview.
        if (x < 0 && z < -x*.65) continue;
        b.stack(x, y, z, 6, [[-r*.87, r*.4, 0x131936], [-r*.23, r, 0x25244a],
            [.46*r, r*.89, 0x554775], [.85*r, r*.47, j%4 ? 0x7584b8 : 0xa9778f]], .84, a, .65+.5*b.random());
    }
    return b.finish(state);
}
