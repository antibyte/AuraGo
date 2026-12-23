import { bulb } from './lamp-damage.js';
import * as T from 'three';
import { random } from './maps.js';
import { bed, opening, vaultBottom } from './passages.js';
import { finishDetail, finishVertex } from './surface-light.js';
import { sootShader } from './soot.js';
import { ladderLayout } from './rungs.js';

const iron = 0x444749,
    brass = 0xc89248,
    basalt = 0x494647,
    limestone = 0x998672;
const ivory = 0xe7d8b2,
    socket = 0x1e1411;
const signs = [-1, 1];

// A wall-local frame for the recesses. Positive depth always faces the aisle.
function face(B, { x, z, dx, dz }) {
    return (u, h, v, w, d, l, c, s) =>
        B(x + u * dz - v * dx, bed + h, z - u * dx - v * dz, dx ? l : w, d, dx ? w : l, c, s);
}

function skull(b, u, h, v) {
    b(u, h + 0.025, v, 0.258, 0.21, 0.23, ivory);
    b(u, h + 0.142, v - 0.01, 0.198, 0.046, 0.183, ivory);
    b(u, h - 0.081, v + 0.029, 0.191, 0.076, 0.174, ivory);
    b(u, h - 0.138, v + 0.043, 0.17, 0.041, 0.14, ivory, 0.82);
    for (const s of signs) {
        b(u + 0.066 * s, h + 0.022, v + 0.118, 0.073, 0.075, 0.016, socket);
        b(u + 0.069 * s, h + 0.068, v + 0.129, 0.107, 0.026, 0.046, ivory);
        b(u + 0.096 * s, h - 0.034, v + 0.112, 0.05, 0.034, 0.049, ivory, 0.8);
    }
    b(u, h - 0.035, v + 0.12, 0.034, 0.049, 0.016, socket);
    for (let i = -2; i <= 2; i++) b(u + i * 0.03, h - 0.095, v + 0.124, 0.022, 0.041, 0.024, ivory);
}

function remains(b, seated, lean) {
    const hips = seated ? 0.34 : 0.86;
    const h = hips + 0.79;
    // Slipped jaw, paired eye sockets, exposed spine, ribs and pelvis.
    skull(b, lean, h, 0.34);
    b(lean / 2, hips + 0.39, 0.25, 0.071, 0.71, 0.086, ivory, 0.86);
    b(0, hips + 0.1, 0.29, 0.26, 0.064, 0.11, ivory);
    for (const s of signs) {
        b(s * 0.118, hips, 0.285, 0.1, 0.155, 0.132, ivory);
        b(s * 0.109, hips + 0.59, 0.28, 0.238, 0.052, 0.09, ivory);
        for (let i = 0; i < 5; i++) {
            const wide = 0.13 + 0.021 * Math.min(i, 3);
            b(s * 0.5 * wide, hips + 0.246 + i * 0.062, 0.345, wide, 0.031, 0.072, ivory);
            b(s * wide, hips + 0.266 + i * 0.062, 0.298, 0.04, 0.034, 0.14, ivory, 0.8);
        }
        b(s * 0.244, hips + 0.435, 0.285, 0.064, 0.35, 0.075, ivory);
        b(s * 0.247, hips + 0.26, 0.298, 0.085, 0.081, 0.088, ivory, 0.89);
        b(s * 0.262, hips + 0.116, 0.355, 0.049, 0.248, 0.055, ivory);
        b(s * 0.267, hips - 0.021, 0.373, 0.083, 0.093, 0.05, ivory);
        const knee = seated ? 0.23 : 0.437;
        b(s * 0.119, (hips + knee) / 2, 0.29, 0.075, hips - knee, seated ? 0.44 : 0.077, ivory);
        const foot = seated ? 0.47 : 0.31;
        b(s * 0.117, knee, foot, 0.09, 0.092, 0.102, ivory);
        b(s * 0.117, knee / 2, foot, 0.054, knee, 0.064, ivory, 0.92);
        b(s * 0.117, 0.047, foot + 0.048, 0.083, 0.058, 0.17, ivory);
    }
}

// Finite light pools below the pavement. The street's irradiance volume
// starts at y=0, so leaking its sky term into the vault would erase shadows.
function stoneMaterial(crypt, lamps, mouths, soot) {
    return new T.ShaderMaterial({
        vertexColors: true,
        uniforms: {
            vtSoot: { value: soot },
            bulbs: { value: lamps },
            shafts: { value: mouths },
            fire: { value: crypt ? 1 : 0 },
            drift: { value: 0 },
        },
        vertexShader: `
            ${finishVertex}
            varying vec3 tint,wn,wp;
            void main(){
                vtInitFinish();
                tint=color;
                wp=position;
                wn=normal;
                gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
            }
        `,
        fragmentShader: `
            ${sootShader}
            ${finishDetail}
            varying vec3 tint,wn,wp;
            uniform vec4 bulbs[6];
            uniform vec2 shafts[2];
            uniform float fire,drift;
            float hash(vec3 p){
                p=fract(p*.1031);p+=dot(p,p.yzx+33.33);
                return fract((p.x+p.y)*p.z);
            }
            void main(){
                vec3 n=normalize(wn), view=normalize(cameraPosition-wp);
                vec3 fill=mix(vec3(.15,.23,.27),vec3(.096,.126,.19),fire);
                vec3 key=mix(vec3(.46,.86,1.),vec3(1.,.345,.081),fire);
                vec3 diff=fill*(.86+.25*n.y),gloss=vec3(0.);
                float grit=hash(floor(wp*16.));
                float veins=hash(floor(wp*4.));
                float damp=smoothstep(.35,.76,grit*.33+veins*.67)*max(0.,n.y);
                vec3 size=fwidth(vtLocal);
                vec2 relief=vtRelief(vtLocal,vtFinish.w,max(size.x,max(size.y,size.z)));
                float rough=clamp(vtFinish.x+relief.y-.25*damp,.2,1.);
                float exponent=vtFinish.z>0.?mix(87.,11.,rough):27.;
                for(int i=0;i<6;i++) {
                    vec3 l=bulbs[i].xyz-wp;
                    float r=dot(l,l);
                    l*=inversesqrt(max(.002,r));
                    float power=bulbs[i].w*(1.-smoothstep(10.,35.,r))/(.64+r);
                    vec3 lit=key*power;
                    diff+=lit*(.175+.825*max(0.,dot(n,l)));
                    gloss+=lit*pow(max(0.,dot(n,normalize(l+view))),exponent)*(.018+.041*vtFinish.z+damp*.26);
                }
                for(int i=0;i<2;i++){
                    vec2 offset=(wp.xz-shafts[i])*vec2(.52+fire*.48,1.);
                    diff+=vec3(.28,.45,.65)*exp(-dot(offset,offset)*.18)*(.84+n.y*.55);
                }
                vec3 c=tint*diff*relief.x*(.69+.38*grit+.29*veins)+gloss;
                c*=.74+.26*smoothstep(-4.81,-4.43,wp.y+max(n.y,0.));
                c=mix(c,vtStain(c,wp,n,grit,veins),.86);
                float range=length(cameraPosition-wp);
                float fog=1.-exp(-range*range*.0021);
                c=mix(c,mix(vec3(.041,.085,.096),vec3(.025,.032,.048),fire),fog);
                // Low wisps stay in world space as the camera passes them.
                if (fire>.5 && wp.y<-3.76 && cameraPosition.y>-4.55) {
                    vec2 fogPoint=wp.xz+view.xz*max(0.,-4.43-wp.y)/max(.08,view.y);
                    float wave=sin(fogPoint.x*1.72+fogPoint.y*.62+drift)*.24+
                        sin(fogPoint.y*2.7-drift*.81)*.24+.52;
                    float low=1.-smoothstep(-4.64,-4.41+.36*wave,wp.y);
                    c+=vec3(.043,.056,.073)*wave*low*smoothstep(.35,6.,range);
                }
                gl_FragColor=vec4(c,1.);
                #include <tonemapping_fragment>
                #include <colorspace_fragment>
            }
        `,
    });
}

function entrance(p, B, L) {
    const { x, z, side, half, well } = p;
    const stone = well ? limestone : 0x746e64;
    const line = well ? 3 : 8;
    for (const s of signs) {
        for (let i = 0; i < line; i++) {
            const u = x - half + 0.5 + i;
            for (let j = 0; j < 3; j++)
                B(u, 0.13 + j * 0.26, z + s * 1.63, 0.992, 0.253, 0.28, stone, 0.68 + ((i * 3 + j) % 5) * 0.084);
            B(u, 0.817, z + s * 1.63, 0.989, 0.105, 0.38, well ? 0xb7ab95 : iron);
        }
        if (well) {
            for (let j = 0; j < 3; j++)
                B(x + side * 1.62, 0.13 + j * 0.26, z + s * 1.19, 0.28, 0.254, 0.97, stone, 0.91 - j * 0.09);
            B(x + side * 1.62, 0.817, z + s * 1.19, 0.35, 0.106, 0.98, 0xb7ab95);
            // Timber windlass and iron-bound pillars with a hanging pail.
            B(x, 1.66, z + s * 1.61, 0.22, 2.1, 0.22, 0x71442b);
            for (const h of [0.94, 1.08, 2.33, 2.55]) B(x, h, z + s * 1.61, 0.267, 0.094, 0.267, iron);
            B(x + side * 1.33, -1.89, z + s * 0.425, 0.079, 5.82, 0.076, 0x514539);
            B(x + side * 1.33, 0.81, z + s * 0.425, 0.093, 0.42, 0.092, brass);
            L(x + side * 1.33, 1.015, z + s * 0.425, 0.1, 0.047, 0.1, 0xffc767);
        } else {
            // Oxidised safety rails with paired strip lights at the stair head.
            for (let i = 0; i < 5; i++) B(x - 3.9 + i * 1.95, 1, z + s * 1.63, 0.09, 0.54, 0.09, iron);
            B(x, 1.29, z + s * 1.63, 8, 0.068, 0.084, 0xd78d29);
            B(x + side * 3.82, 1.32, z + s * 1.63, 0.22, 0.91, 0.2, iron);
            bulb(L(x + side * 3.82, 1.63, z + s * 1.63, 0.228, 0.226, 0.208, 0x9deffd));
            for (let i = 0; i < 8; i++) {
                B(x - 3.5 + i, 0.49, z + s * 1.45, 0.84, 0.121, 0.07, 0xecc362);
                B(x - 3.5 + i, 0.28, z + s * 1.45, 0.122, 0.18, 0.07, 0x353432);
            }
        }
    }
    for (let i = 0; i < 3; i++) {
        const u = x - side * (half + 0.13);
        B(u, 0.38, z - 1 + i, 0.26, 0.75, 0.99, stone, 0.79);
        B(u, 0.82, z - 1 + i, 0.36, 0.115, 0.99, well ? 0xb7ab95 : iron);
    }
    if (well) {
        const ladder = ladderLayout(p);
        for (let i = 0; i < ladder.count; i++)
            B(ladder.x, ladder.first + i * ladder.pitch, z, 0.088, 0.054, 0.92, i % 4 ? 0x948468 : brass);
        for (const k of signs) {
            const edge = z + k * ladder.rail, end = ladder.x + ladder.facing * ladder.returnLength;
            B(ladder.x, (bed + 1) / 2, edge, 0.091, 1 - bed, 0.094, iron);
            B((ladder.x + end) / 2, 0.94, edge, ladder.returnLength + 0.09, 0.1, 0.094, brass);
            B(end, 0.47, edge, 0.091, 0.94, 0.094, iron);
        }
        B(x, 2.34, z, 0.131, 0.13, 3.98, iron);
        B(x, 2.34, z, 0.32, 0.32, 1.39, 0x75452c);
        B(x, 2.16, z + 1.94, 0.094, 0.44, 0.096, brass);
        B(x, 1.963, z + 2.05, 0.076, 0.081, 0.31, 0x97683f);
        for (let i = 0; i < 8; i++) B(x, 2.34, z - 0.29 + i * 0.083, 0.35, 0.36, 0.066, 0xb99156);
        B(x, 1.68, z, 0.042, 1.22, 0.04, 0xc79a61);
        B(x, 1.1, z, 0.382, 0.37, 0.38, 0x785139);
        for (const y of [0.975, 1.23]) B(x, y, z, 0.404, 0.051, 0.403, iron);
        B(x, 1.292, z, 0.32, 0.012, 0.32, 0x2a2923);
    } else {
        for (let i = 0; i < 24; i++) {
            const cx = x + side * (4 - (i + 0.5) / 3),
                y = -0.2 * (i + 1);
            const height = y - bed + 0.22;
            B(cx, y - height / 2, z, 1 / 3, height, 3, 0x847d72, i % 2 ? 0.89 : 1);
            B(cx - side * 0.13, y + 0.004, z, 0.052, 0.012, 2.87, i % 3 ? 0x4b4945 : 0xffc14c);
            if (i % 4 === 0) for (const s of signs) bulb(L(cx, y + 0.16, z + s * 1.385, 0.27, 0.078, 0.07, 0x93d2dc));
        }
    }
}

// Geometry is shared by all flames. Only their tips and little rising cinders move.
function lights(root, lamps, crypt) {
    const geometry = new T.BufferGeometry();
    geometry.setAttribute(
        'position',
        new T.Float32BufferAttribute(
            lamps.flatMap((l) => [l.x, l.y, l.z]),
            3,
        ),
    );
    const haze = new T.Points(
        geometry,
        new T.ShaderMaterial({
            transparent: true,
            blending: T.AdditiveBlending,
            depthWrite: false,
            vertexShader: `void main(){
            vec4 p=modelViewMatrix*vec4(position,1.);
            gl_Position=projectionMatrix*p;
            gl_PointSize=clamp(780./-p.z,3.,256.);
        }`,
            fragmentShader: `void main(){
            float d=max(0.,1.-2.*length(gl_PointCoord-.5));
            gl_FragColor=vec4(${crypt ? '1.,.34,.056' : '0.37,.78,1.'},.43*d*d*d);
        }`,
        }),
    );
    root.add(haze);
    function refresh() {
        const points = geometry.attributes.position;
        lamps.forEach((p, i) => points.setXYZ(i, p.x, p.y, p.z));
        points.needsUpdate = true;
        geometry.setDrawRange(0, lamps.length);
    }
    if (!crypt) return { refresh };
    const flames = new T.InstancedMesh(new T.BoxGeometry(1, 1, 1), new T.MeshBasicMaterial(), lamps.length * 7);
    const color = new T.Color(),
        matrix = new T.Matrix4();
    for (let i = 0; i < flames.count; i++) {
        color.setHex([0xff6821, 0xffac20, 0xff470d, 0xffc42d, 0xffffa7, 0xffb52b, 0xffc46a][i % 7]);
        flames.setColorAt(i, color.multiplyScalar(2.5));
    }
    flames.frustumCulled = false;
    // Ray tracing burns real flames in place of these blocks.
    flames.userData.torches = lamps;
    root.add(flames);
    function animate(time) {
        let i = 0;
        for (const p of lamps) {
            for (let j = 0; j < 7; j++) {
                const v = time * 10.4 + i * 21.6;
                const f = Math.sin(v) + 0.37 * Math.sin(v * 1.72);
                const w = [0.16, 0.11, 0.08, 0.096, 0.132, 0.029, 0.021][j];
                const h = j > 4 ? w : j === 4 ? 0.18 : 0.235 + f * 0.08;
                const offset =
                    j > 4
                        ? ((((time * 0.89 + 0.47 * j + p.x) % 1) + 1) % 1) * 0.6 + 0.18
                        : j === 4
                          ? -0.075
                          : 0.024 + j * 0.045;
                matrix.makeScale(w, h, w);
                matrix.setPosition(p.x + f * 0.05, p.y + offset, p.z + 0.05 * Math.cos(v * 0.78));
                flames.setMatrixAt(i++, matrix);
            }
        }
        flames.count = i;
        flames.instanceMatrix.needsUpdate = true;
    }
    return { refresh, animate };
}

function vault(b, crypt) {
    if (crypt) {
        b(0, 1.22, 0.13, 0.34, 2.44, 0.27, limestone, 0.74);
        for (const h of [0.11, 0.28, 2.21, 2.44]) b(0, h, 0.17, 0.43, 0.134, 0.3, limestone);
        for (let i = 0; i < 6; i++) {
            const h = 2.57 + i * 0.2;
            b(0, h, 0.125 + i * i * 0.044, 0.37, 0.242, 0.4 + i * 0.06, limestone, 1 - i * 0.061);
        }
    } else {
        b(0, 1.88, 0.18, 0.23, 3.76, 0.18, iron);
        b(0, 0.66, 0.247, 0.25, 1.03, 0.095, 0xb47629);
        for (let i = 0; i < 4; i++) b(0, 0.29 + i * 0.247, 0.3, 0.25, 0.109, 0.03, 0x35312d);
        b(0, 3.61, 0.39, 0.39, 0.25, 0.72, iron);
    }
}

function pipes(t, B, L) {
    for (const path of t.paths) {
        for (let i = 1; i < path.length; i++) {
            const [x, z] = path[i - 1],
                [u, v] = path[i];
            const along = z === v;
            for (const s of signs) {
                let a = (x + u) / 2,
                    b = (z + v) / 2;
                let length = Math.hypot(u - x, v - z);
                // Stop both pipe runs at the underside of the stair lintels.
                for (const p of t.ports)
                    if (along && z === p.z && Math.abs(a - p.x) <= length / 2) {
                        length -= 8;
                        a -= p.side * 4;
                    }
                const r = s < 0 ? 0.218 : 0.126;
                const px = a + (along ? 0 : s * 0.77),
                    pz = b + (along ? s * 0.77 : 0);
                B(px, -1.276, pz, along ? length : r, r, along ? r : length, s < 0 ? 0xba5a32 : 0x42928c);
                for (let j = -length / 2 + 0.24; j < length / 2; j += 2.6) {
                    const cx = px + (along ? j : 0),
                        cz = pz + (along ? 0 : j);
                    B(cx, -1.276, cz, along ? 0.103 : r + 0.08, r + 0.066, along ? r + 0.08 : 0.103, iron);
                    B(cx, -1.032, cz, 0.064, 0.43, 0.07, iron);
                }
            }
            if (Math.hypot(u - x, v - z) > 4 && !opening(t, u, v)) {
                B(u, -1.159, v, 0.96, 0.23, 0.412, iron);
                for (const s of signs) bulb(L(u, -1.287, v + s * 0.089, 0.86, 0.077, 0.063, 0xa6e6ff));
            }
        }
    }
}

export function undergroundView(world, scene, masonry, light, spots, Batch, soot) {
    const t = world.tunnel;
    const crypt = t.ports[0].well;
    const randomValue = random(crypt ? 1867 : 5721);
    const surface = new Batch(null, crypt ? null : world.carving),
        vaults = new Batch(null, world.carving),
        luminous = new Batch(null, world.carving);
    const B = vaults.box.bind(vaults),
        L = luminous.box.bind(luminous);
    const root = new T.Group();
    scene.add(root);
    for (const p of t.ports) entrance(p, surface.box.bind(surface), L);
    surface.finish(scene, masonry);
    const lamps = [];
    for (const { x, z } of t.tiles) {
        B(x, bed - 0.253, z, 1, 0.494, 1, basalt);
        const shade = 0.77 + randomValue() * 0.32;
        B(x, bed - 0.036, z, 0.985, 0.072, 0.984, crypt ? 0x756859 : 0x6d7069, shade);
        if (!opening(t, x, z)) B(x, vaultBottom + 0.24, z, 1, 0.48, 1, crypt ? 0x52463d : 0x555952, shade);
        if (crypt) {
            if (randomValue() < 0.36) {
                for (let j = 0; j < 5; j++) {
                    const d = 0.048 + randomValue() * 0.084;
                    B(
                        x + randomValue() * 0.8 - 0.4,
                        bed + 0.018,
                        z + randomValue() * 0.8 - 0.4,
                        d,
                        0.04,
                        d * 0.79,
                        limestone,
                        shade * 0.7,
                    );
                }
            }
        } else if ((x + z) % 8 === 0 && !opening(t, x, z)) {
            B(x, bed + 0.008, z, 0.56, 0.018, 0.82, 0x232524);
            for (let i = -3; i <= 3; i++) B(x, bed + 0.021, z + i * 0.108, 0.521, 0.02, 0.039, 0x818082);
        }
    }
    if (!crypt) pipes(t, B, L);
    let count = 0;
    for (const wall of t.walls) {
        const { x, z, dx, dz } = wall;
        const b = face(B, wall),
            lit = face(L, wall);
        const a = wall.body;
        // Continue the backing into the footings so even a low corner hit
        // exposes stone at the base of the recess.
        B(a.x, bed + 1.8, a.z, a.w, 4.4, a.d, crypt ? 0x675342 : 0x77766b, 1, a.serial);
        if (crypt) {
            for (let j = 0; j < 10; j++) {
                const color = randomValue() < 0.21 ? 0x837764 : 0x978370;
                const w = j % 2 ? 0.28 : 0.65;
                for (const s of signs)
                    b(
                        s > 0 ? w / 2 : (w - 1) / 2,
                        0.2 + j * 0.4,
                        0.088,
                        s > 0 ? 0.988 - w : w - 0.012,
                        0.379,
                        0.066 + randomValue() * 0.053,
                        color,
                        0.63 + randomValue() * 0.45,
                    );
            }
        } else {
            b(0, 1, 0.09, 0.99, 1.98, 0.039, 0x456863);
            b(0, 2.18, 0.09, 0.99, 0.132, 0.049, 0xb97831);
            b(0, 3.02, 0.087, 0.99, 1.41, 0.039, 0x969185);
        }
        b(0, 0.107, 0.116, 1, 0.206, 0.113, crypt ? basalt : iron);
        if (t.ports.some((p) => Math.abs(p.x - x) < p.half + 0.14 && Math.abs(p.z - z) < 1.9)) continue;
        const rhythm = Math.abs(Math.round(dx ? z : x));
        if (rhythm % (crypt ? 5 : 6) === 0) {
            vault(b, crypt);
            if (crypt && randomValue() < 0.63) {
                // A few uneven rootlets hanging through joints in the vault.
                for (let i = 0; i < 6; i++) {
                    const u = randomValue() - 0.5,
                        v = 0.27 + randomValue() * 0.62;
                    const h = 0.14 + randomValue() * 0.85;
                    b(u, 3.913 - h * 0.5, v, 0.033, h, 0.035, 0x413526);
                    b(u + 0.019, 3.88 - h, v, 0.02, 0.094, 0.023, 0x624a32);
                }
            }
            continue;
        }
        const fixture = lamps.every((l) => (l.x - x) ** 2 + (l.z - z) ** 2 > (crypt ? 4.7 : 5.7) ** 2);
        if (fixture) {
            const h = crypt ? 2.16 : 2.73;
            lamps.push({ x: x - 0.45 * dx, y: bed + h, z: z - 0.45 * dz });
            if (crypt) {
                b(0, 1.74, 0.19, 0.231, 0.39, 0.068, iron);
                b(0, 1.71, 0.31, 0.095, 0.075, 0.29, iron);
                b(0, 1.79, 0.435, 0.099, 0.472, 0.093, 0x6a3821);
                b(0, 1.965, 0.435, 0.21, 0.091, 0.216, brass);
                b(0, 2.032, 0.435, 0.27, 0.078, 0.264, iron);
                lit(0, 2.09, 0.435, 0.16, 0.104, 0.168, 0xffc63a);
            } else {
                b(0, h, 0.19, 0.89, 0.316, 0.171, iron);
                bulb(lit(0, h, 0.302, 0.777, 0.173, 0.084, 0xafe6eb), lamps.at(-1));
                for (let j = -2; j <= 2; j++) b(j * 0.155, h, 0.352, 0.026, 0.267, 0.026, iron);
            }
        } else if (crypt) {
            count++;
            if (count % 4 === 0) {
                for (const h of [0.42, 1.14, 1.86]) {
                    b(0, h, 0.186, 0.994, 0.116, 0.37, basalt);
                    b(0, h + 0.317, 0.138, 0.91, 0.53, 0.069, 0x322c2b);
                    for (let i = -1; i <= 1; i++) if (randomValue() > 0.28) skull(b, i * 0.299, h + 0.235, 0.271);
                }
            } else if (count % 3 === 0 || count % 5 === 1) {
                b(0, 1.162, 0.138, 0.818, 2.31, 0.064, 0x3c3531);
                b(0, 2.367, 0.137, 0.61, 0.094, 0.1, basalt);
                remains(b, count % 3 !== 0, (randomValue() - 0.5) * 0.11);
                if (count % 5 === 1) {
                    skull(b, -0.29, 0.19, 0.56);
                    for (let i = 0; i < 3; i++) {
                        const u = randomValue() * 0.46 - 0.08;
                        b(u, 0.05, 0.54 + i * 0.082, 0.28, 0.046, 0.048, ivory, 0.72);
                        for (const s of signs)
                            b(u + 0.132 * s, 0.05, 0.54 + i * 0.082, 0.055, 0.073, 0.065, ivory, 0.85);
                    }
                }
            } else if (count % 2 === 0) {
                b(0, 1.23, 0.155, 0.65, 1.92, 0.109, 0x655b4e);
                b(0, 1.639, 0.226, 0.083, 0.706, 0.064, basalt);
                b(0, 1.76, 0.226, 0.426, 0.093, 0.064, basalt);
                for (let j = 0; j < 4; j++) b(0, 1.12 - 0.104 * j, 0.218, 0.44 - 0.071 * j, 0.044, 0.027, 0x393025);
                for (let j = 0; j < 3; j++) {
                    const h = 0.13 + randomValue() * 0.13;
                    b(j * 0.126 - 0.281, h / 2, 0.364, 0.074, h, 0.077, ivory);
                    lit(j * 0.126 - 0.281, h + 0.059, 0.364, 0.036, 0.105, 0.04, 0xffc05c);
                }
            }
        } else if (rhythm % 7 === 1) {
            // Painted sector markers change colour past the central interchange.
            const warm = x < 0;
            b(0, 1.5, 0.127, 0.796, 0.824, 0.022, warm ? 0xb65327 : 0x15577b);
            const bars = warm ? 1 : x < 14 ? 2 : 3;
            for (let i = 0; i < bars; i++) b((i - (bars - 1) / 2) * 0.173, 1.5, 0.143, 0.097, 0.526, 0.014, 0xffe6ad);
            for (const h of [1.223, 1.777]) b(0, h, 0.144, 0.146 * bars + 0.117, 0.056, 0.015, 0xffe6ad);
        } else if (rhythm % 5 === 2) {
            b(0, 1.63, 0.151, 0.575, 0.548, 0.084, iron);
            for (let j = -1; j <= 1; j++) b(0, 1.63 + j * 0.125, 0.206, 0.458, 0.046, 0.039, 0x252928);
            lit(0.189, 1.848, 0.205, 0.065, 0.05, 0.031, 0xff7037);
        }
    }
    const bulbs = Array.from({ length: 6 }, () => new T.Vector4());
    const stone = stoneMaterial(
        crypt,
        bulbs,
        t.ports.map((p) => new T.Vector2(p.x, p.z)),
        soot,
    );
    stone.userData.shedsDebris = true;
    vaults.finish(root, stone, false);
    const closest = lamps.slice();
    luminous.finish(scene, light, false);
    const fixtures = lights(root, lamps, crypt);
    // Rays light the vault from every working lamp and see it while it is hidden.
    world.tunnelLamps = lamps;
    root.userData.traced = true;
    let seen = 0;
    const streetPower = spots[0].intensity;
    let submerged = false;
    return (eye, time, reduced) => {
        root.visible = eye.y < 0 || t.ports.some((p) => Math.hypot(eye.x - p.x, eye.z - p.z) < 15 + eye.y * 2);
        if (root.visible) {
            // Replay newly removed fixtures even when the camera was above ground.
            for (; seen < world.cuts.length; seen++) {
                const c = world.cuts[seen];
                if (c[1] >= 0) continue;
                for (let i = lamps.length - 1; i >= 0; i--) {
                    const p = lamps[i];
                    if (p.x < c[0] || p.x >= c[3] || p.y < c[1] || p.y >= c[4] || p.z < c[2] || p.z >= c[5]) continue;
                    lamps.splice(i, 1);
                    closest.splice(closest.indexOf(p), 1);
                }
            }
            for (let i = lamps.length - 1; i >= 0; i--) {
                if (!lamps[i].broken) continue;
                closest.splice(closest.indexOf(lamps[i]), 1);
                lamps.splice(i, 1);
            }
            if (lamps.length !== fixtures.count) {
                fixtures.refresh();
                fixtures.count = lamps.length;
            }
            const tick = reduced ? 0 : time;
            fixtures.animate?.(tick);
            stone.uniforms.drift.value = tick * 0.31;
            for (const p of lamps) p.d = (p.x - eye.x) ** 2 + (p.z - eye.z) ** 2;
            closest.sort((a, b) => a.d - b.d);
            for (let i = 0; i < bulbs.length; i++) {
                const p = closest[i];
                if (!p) {
                    bulbs[i].set(0, 0, 0, 0);
                    continue;
                }
                const f = crypt ? 1 + 0.105 * Math.sin(tick * 9 + p.x) + 0.069 * Math.cos(tick * 17 + p.z) : 1;
                bulbs[i].set(p.x, p.y, p.z, f * (crypt ? 6.7 : 6.4));
            }
        }
        if (eye.y < -0.32) {
            submerged = true;
            spots.forEach((v, i) => {
                const b = bulbs[i];
                v.position.set(b.x, b.y, b.z);
                v.color.setHex(crypt ? 0xff963a : 0x9bdffc);
                v.intensity = b.w * 1.46;
            });
            return true;
        }
        if (submerged) {
            for (const v of spots) {
                v.color.setHex(0xffaf58);
                v.intensity = streetPower;
            }
            submerged = false;
        }
        return false;
    };
}
