import { Color, DataTexture, FloatType, RGBAFormat } from 'three';

// Two palettes, then 16 x 12 cells of 8 metres. Each cell indexes two contiguous
// lists of lamps whose radii touch it, above and below the vault respectively.
const width = 32, height = 48;
export const fixtureSlots = width * height;
const lighting = new WeakMap();

export function fixtureGrid() {
    const data = new Float32Array(fixtureSlots * 4);
    const texture = new DataTexture(data, width, height, RGBAFormat, FloatType);
    const uniforms = { bulbs: { value: texture }, vtLightTime: { value: 0 } };
    let street, count, below;
    function update(world, rich, time, renderer) {
        uniforms.vtLightTime.value = time;
        const lamps = world.lights, tunnel = world.tunnelLamps;
        // The view rebuilds the lamp list on map/quality changes. Damage only removes entries.
        if (street === lamps && count === lamps.length && below === tunnel?.length) return;
        street = lamps;
        count = lamps.length;
        below = tunnel?.length;
        if (renderer) lighting.set(renderer, uniforms);
        const night = world.index === 0 || world.index === 4;
        const power = rich ? (night ? 24 : 9.3) : (night ? 13 : 5.7);
        const radius = rich ? 10 : 8, crypt = world.tunnel?.ports[0].well;
        new Color(0xffaf58).toArray(data, 0);
        new Color(crypt ? 0xff963a : 0x9bdffc).toArray(data, 4);
        data[3] = data[7] = radius;
        let next = 2 + 16 * 12;
        for (let cell = 0; cell < 16 * 12; cell++) {
            const cx = (cell % 16) * 8 - 60, cz = (cell >> 4) * 8 - 44;
            function add(x, y, z, strength) {
                const dx = Math.max(0, Math.abs(x - cx) - 4), dz = Math.max(0, Math.abs(z - cz) - 4);
                if (dx * dx + dz * dz > radius * radius + 0.01) return;
                data.set([x, y, z, strength], next++ * 4);
            }
            const i = (2 + cell) * 4;
            data[i] = next;
            for (const [x, y, z] of lamps) add(x, y, z, power);
            data[i + 1] = next;
            // Negative power marks flickering torches. Only their phase changes each frame.
            if (tunnel) for (const { x, y, z } of tunnel) add(x, y, z, (crypt ? -6.7 : 6.4) * 1.46);
            data[i + 2] = next;
            data[i + 3] = tunnel ? -0.5 : -1000;
        }
        texture.needsUpdate = true;
    }
    return { texture, update, uniforms };
}

export const fixtureLookup = /* glsl */ `
uniform highp sampler2D bulbs;
uniform float vtLightTime;
vec4 vtRead(int i) {
    return texelFetch(bulbs,ivec2(i%32,i/32),0);
}
vec4 vtCell(vec3 p) {
    ivec2 tile=clamp(ivec2(floor(p.xz*.125)+vec2(8,6)),ivec2(0),ivec2(15,11));
    return vtRead(2+tile.x+tile.y*16);
}
float vtPower(vec4 source) {
    if(source.w>=0.)return source.w;
    return -source.w*(1.+.105*sin(vtLightTime*9.+source.x)+.069*cos(vtLightTime*17.+source.z));
}
`;

const direct = /* glsl */ `
#if NUM_DIR_LIGHTS == 1
{
    vec3 vtWorld=cameraPosition+geometryPosition*mat3(viewMatrix);
    vec3 vtNormal=geometryNormal*mat3(viewMatrix);
    vec4 lamps=vtCell(vtWorld);
    bool below=vtWorld.y<lamps.w;
    ivec2 span=ivec2(below?lamps.yz:lamps.xy);
    vec4 hue=vtRead(below?1:0);
    for(int i=span.x;i<span.y;i++) {
        vec4 source=vtRead(i);
        vec3 delta=source.xyz-vtWorld;
        float d2=dot(delta,delta);
        if(d2>=hue.a*hue.a || dot(vtNormal,delta)<=0.)continue;
        float d=sqrt(max(d2,1.e-6));
        IncidentLight light;
        light.visible=true;
        light.direction=mat3(viewMatrix)*(delta/d);
        light.color=hue.rgb*vtPower(source)*getDistanceAttenuation(d,hue.a,hue.a==10.?1.46:1.5);
        #ifdef VT_LAMP_VISIBILITY
            light.color*=vtVisibility(vtWorld,vtNormal,delta);
        #endif
        RE_Direct(light,geometryPosition,geometryNormal,geometryViewDir,geometryClearcoatNormal,material,reflectedLight);
    }
}
#endif
`;

export function applyFixtures(shader, renderer) {
    const uniforms = lighting.get(renderer);
    if (!uniforms) return;
    Object.assign(shader.uniforms, uniforms);
    shader.fragmentShader = fixtureLookup + shader.fragmentShader.replace('#include <lights_fragment_end>',
        direct + '\n#include <lights_fragment_end>');
}
