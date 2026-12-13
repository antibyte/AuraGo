import * as T from 'three';
import { clamp } from './maps.js';

// Closed shop windows burn throughout the scene. The short fires below are
// attached to newly exposed debris, including after an automatic tier change.
const limit = 5;
export function debrisFires(world, history, time, menu) {
    const state = (history.debris ??= { ids: [], fires: [], time: 0 });
    const ids = world.broken;
    if (menu || time < state.time || state.ids.some((id, i) => ids[i] !== id)) {
        state.ids = [];
        state.fires = [];
    }
    state.time = time;
    if (menu) return state.fires;
    for (let i = state.ids.length; i < ids.length; i++) {
        const part = world.fragile[ids[i]],
            panel = part.kind === 'panel';
        const side = part.id % 2 ? 1 : -1;
        state.fires.push({
            x: part.x + (panel ? 0 : part.w * 0.31 * side),
            z: part.z + (panel ? (part.d * 0.5 - 0.19) * side : 0),
            y: 0.075,
            nx: panel ? side : 0,
            nz: 0,
            size: panel ? 0.55 : 0.41,
            born: time,
            life: panel ? 13 : 8,
        });
    }
    if (state.ids.length !== ids.length) state.ids = ids.slice();
    while (state.fires.length > limit) state.fires.shift();
    for (let i = state.fires.length - 1; i >= 0; i--) {
        const f = state.fires[i];
        if (time - f.born >= f.life) state.fires.splice(i, 1);
    }
    return state.fires;
}

const vertex = `
varying vec2 coord;
varying vec3 variation;
void main(){
    coord=uv;
    variation=instanceColor;
    vec4 center=modelViewMatrix*instanceMatrix*vec4(0.,0.,0.,1.);
    center.xy+=position.xy*vec2(instanceMatrix[0].x,instanceMatrix[1].y);
    gl_Position=projectionMatrix*center;
}`;
const turbulence = `
varying vec2 coord;
varying vec3 variation;
uniform float time;
float rand2(vec2 p){
    vec3 n=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
    n+=dot(n,n.yzx+33.33);
    return fract((n.x+n.y)*n.z);
}
float noise(vec2 p){
    vec2 i=floor(p),f=fract(p);
    f=f*f*(3.-2.*f);
    return mix(mix(rand2(i),rand2(i+vec2(1.,0.)),f.x),
               mix(rand2(i+vec2(0.,1.)),rand2(i+1.),f.x),f.y);
}
float billow(vec2 p){
    return noise(p)*.54+noise(p*2.08+13.)*.28+noise(p*4.25)*.13+noise(p*9.12-2.)*.05;
}`;
const flame =
    turbulence +
    `
void main(){
    vec2 uv=(floor(coord*vec2(32.,42.))+.5)/vec2(32.,42.);
    float t=time*2.49+variation.x*27.;
    float bend=(noise(vec2(uv.y*2.-t*.56,t*.29))-.5)*uv.y*.43;
    vec2 p=vec2(uv.x-.5+bend,uv.y);
    float n=billow(p*vec2(6.7,3.8)-vec2(t*.28,t));
    float edge=abs(p.x)*1.78+uv.y*.78;
    float heat=(.62+n*.94-edge-uv.y*.48)*smoothstep(.0,.13,uv.y);
    float alpha=smoothstep(.22,.43,heat)*smoothstep(.0,.09,uv.y)*
                (1.-smoothstep(.90,1.,uv.y))*(1.-smoothstep(.34,.5,abs(uv.x-.5)));
    if(alpha<.003)discard;
    vec3 rgb=mix(vec3(.8,.044,.002),vec3(3.55,.47,.026),smoothstep(.22,.58,heat));
    rgb=mix(rgb,vec3(5.,2.74,.61),smoothstep(.55,.93,heat));
    rgb=mix(rgb,vec3(6.,4.8,2.4),smoothstep(.91,1.15,heat));
    #ifndef HDR
    rgb=vec3(.99,smoothstep(.19,1.08,heat),smoothstep(.6,1.09,heat));
    #endif
    gl_FragColor=vec4(rgb,alpha*variation.y);
    #include <colorspace_fragment>
}`;
const smoke =
    turbulence +
    `
void main(){
    vec2 p=coord-.5;
    float d=dot(p,p);
    if(d>.25)discard;
    float t=time*.36;
    vec2 uv=floor(p*96.)/96.;
    float n=billow(uv*3.8+variation.x*39.-vec2(t*.24,t));
    float mass=(1.-smoothstep(.02,.245,d))*smoothstep(.16,.71,n+.185-d*1.45);
    float base=variation.z;
    vec3 c=mix(vec3(.019,.016,.018),vec3(.164,.153,.143),n*n*1.47+.12*p.y);
    c+=vec3(.83,.191,.021)*pow(1.-base,5.)*max(0.,.77-p.y);
    gl_FragColor=vec4(c,mass*variation.y);
    #include <colorspace_fragment>
}`;

// Three draw calls for the entire district, regardless of the number of fires.
// Offsets are world-space so the smoke does not follow the camera.
export function conflagration(scene, world, openings, history, ultra) {
    const clock = { value: 0 },
        mat = new T.Matrix4(),
        tint = new T.Color();
    const available = openings.length + limit;
    const plumeCount = ultra ? 18 : 9,
        sparkCount = ultra ? 34 : 12;
    const sheet = (shader, count, order) => {
        const m = new T.InstancedMesh(
            new T.PlaneGeometry(),
            new T.ShaderMaterial({
                vertexShader: vertex,
                fragmentShader: shader,
                transparent: true,
                depthWrite: false,
                defines: ultra ? { HDR: 1 } : {},
                uniforms: { time: clock },
            }),
            count * available,
        );
        m.setColorAt(0, tint);
        m.renderOrder = order;
        return m;
    };
    const clouds = sheet(smoke, plumeCount, 1);
    const flames = sheet(flame, 5, 2);
    const sparks = new T.InstancedMesh(new T.BoxGeometry(), new T.MeshBasicMaterial(), sparkCount * available);
    const meshes = [clouds, flames, sparks];
    for (const m of meshes) {
        m.frustumCulled = false;
        m.instanceMatrix.setUsage(T.DynamicDrawUsage);
        scene.add(m);
    }
    const lamps = Array.from({ length: ultra ? 2 : 1 }, () => {
        const lamp = new T.PointLight(0xff7926, 0, 10, 1.61);
        scene.add(lamp);
        return lamp;
    });
    function emit(pool, x, y, z, w, h, r, g, b) {
        mat.makeScale(w, h, w).setPosition(x, y, z);
        pool.setMatrixAt(pool.count, mat);
        pool.setColorAt(pool.count++, tint.setRGB(r, g, b));
    }
    return (t, eye, menu, reduced) => {
        const extra = debrisFires(world, history, t, menu);
        const live = openings.concat(extra);
        const time = (clock.value = reduced ? 1.7 : t);
        for (const m of meshes) m.count = 0;
        for (const lamp of lamps) lamp.intensity = 0;
        for (const f of live) f.distance = (f.x - eye.x) ** 2 + (f.z - eye.z) ** 2 + (f.y - eye.y) ** 2;
        live.sort((a, b) => a.distance - b.distance);
        let lampIndex = 0;
        for (const f of live) {
            if (f.steam || lampIndex >= lamps.length || f.distance > 28 ** 2) continue;
            const lamp = lamps[lampIndex++];
            const fade = f.life ? clamp((f.life - t + f.born) / 3, 0, 1) : 1;
            // Fade window lights behind the facade. Closed masonry must not
            // turn orange when the player walks through the building.
            const facing = (eye.x - f.x) * f.nx + (eye.z - f.z) * f.nz;
            const exterior = f.life ? 1 : clamp((facing + 1.15) / 1.07, 0, 1);
            const reach = clamp((28 - Math.sqrt(f.distance)) / 9, 0, 1);
            const strength = 1 + 0.088 * Math.sin(9 * time + f.z) + 0.074 * Math.sin(13 * time + f.x);
            lamp.position.set(f.x + f.nx * 0.79, f.y + 0.87 * f.size, f.z + f.nz * 0.79);
            lamp.intensity = (ultra ? 47 : 23) * f.size ** 2 * strength * fade * exterior * reach;
        }
        for (let i = live.length - 1; i >= 0; i--) {
            const f = live[i],
                { x, y, z, nx, nz, size } = f;
            if (f.distance > (ultra ? 89 : 57) ** 2) continue;
            const age = f.life ? t - f.born : 100;
            const fade = f.life ? clamp((f.life - age) / 3, 0, 1) : 1;
            const seed = Math.abs(Math.sin(x * 14.77 + z * 2.19));
            const energy = size * (0.35 + 0.65 * fade);
            for (let j = plumeCount - 1; j >= 0; j--) {
                const q = (j + ((time * 0.93 + seed * 3) % 1)) / plumeCount;
                if (q * 3.1 > age) continue;
                const band = Math.floor(time * 0.93 + seed * 3) - j;
                const wiggle = Math.cos(band * 2.41 + q * 3.45);
                const reach = size * (1 + q * 3.65);
                const push = size * (0.49 + q * 1.45);
                const drift = world.index === 3 ? 4.7 : 2.8;
                emit(
                    clouds,
                    x + nx * push + (wiggle * 0.55 + drift * q * q) * size,
                    y + (f.steam ? 0.23 : 0.89) * size + q * 9.3 * size,
                    z + nz * push + (0.31 * Math.sin(band * 7.33) + q * q * 1.2) * size,
                    reach * 1.48,
                    reach * 1.53,
                    seed + 0.27 * Math.sin(band),
                    fade * (f.steam ? 0.53 : 0.73) * (1 - q * q) * smoothFade(q),
                    f.steam ? 1 : q,
                );
            }
            if (f.steam) continue;
            for (let j = 0; j < 5; j++) {
                const along = (j - 2) * 0.29 * energy;
                const high = energy * (2.18 + 0.36 * Math.sin(5.8 * time + j * 3.9 + seed) - 0.22 * Math.abs(j - 2));
                emit(
                    flames,
                    x + along * (nz || (!nx ? 1 : 0)) + nx * (0.035 + 0.13 * (j % 2)),
                    y + high * 0.37,
                    z + along * nx + nz * (0.035 + 0.13 * (j % 2)),
                    energy * (j === 2 ? 1.92 : 1.04),
                    high * 1.35,
                    seed + j * 0.17,
                    fade,
                    0,
                );
            }
            if (reduced) continue;
            for (let j = 0; j < sparkCount; j++) {
                const q = (j * 0.618 + time * (0.34 + 0.052 * (j % 5)) + seed) % 1;
                const s = (0.019 + 0.007 * (j % 4)) * (1 - q * 0.73) * energy;
                emit(
                    sparks,
                    x + nx * 0.36 + (0.69 * Math.sin(j * 39 + q * 4) + q * q * 1.52) * energy,
                    y + (0.52 + q * (2.7 + (j % 5))) * energy,
                    z + nz * 0.36 + 0.63 * Math.cos(j * 11 + q * 6) * energy,
                    s,
                    s * 2.5,
                    3.1,
                    1.4 - q,
                    0.08,
                );
            }
        }
        for (const m of meshes)
            if (m.count) {
                m.instanceMatrix.needsUpdate = true;
                m.instanceColor.needsUpdate = true;
            }
    };
}

function smoothFade(q) {
    return Math.min(1, q * 9) * (1 - q ** 3);
}
