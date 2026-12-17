import * as T from 'three';
import { subtract, windowBay } from './erosion.js';

// Keep the window order stable for the seeded mix of lit and unlit rooms.
// The three wall sections share one set of apertures, including over arches.
export function facadeWindows(w, i, axis, side, length, rows, damage, face) {
    const count = Math.floor(length / 3.15), bays = [], openings = [], frames = [];
    for (const { y, half } of rows) for (let j = 0; j < count; j++) {
        const bay = windowBay(w, i, axis, side, { y }, j, damage);
        if (!bay) continue;
        bays.push({ ...bay, y, half });
        if (!bay.poster && !bay.hit) {
            openings.push([bay.u - 0.565, y - half + 0.125, -1, bay.u + 0.565, y + half - 0.125, 1]);
            frames.push([bay.u - 0.67, y - half, -1, bay.u + 0.67, y + half, 1]);
        }
    }
    // The wall supports the jambs. Raised brickwork and plaster must also
    // clear the frame itself, even when individual bricks project past it.
    function clipped(holes) {
        return (u, y, v, width, height, depth, colour, glow, shade) => {
            let pieces = [[u - width / 2, y - height / 2, v - depth / 2,
                u + width / 2, y + height / 2, v + depth / 2]];
            for (const hole of holes) pieces = subtract(pieces, hole);
            for (const [x0, y0, z0, x1, y1, z1] of pieces)
                face((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, colour, glow, shade);
        };
    }
    return { bays, wall: clipped(openings), finish: clipped(frames) };
}

// The opaque room and its contents remain visible through the glass. Use
// the same grazing response in both renderers without a second scene pass.
export function glazing(site) {
    const m = new T.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.105, depthWrite: false });
    m.userData.windowGlass = true;
    m.onBeforeCompile = shader => {
        shader.uniforms.paneSky = { value: new T.Color(site.sky) };
        shader.uniforms.paneHorizon = { value: new T.Color(site.fog) };
        shader.uniforms.paneSun = { value: site.mood === 'night' ? 0.22 : 1 };
        const varying = 'varying vec3 panePoint, paneNormal;\n';
        shader.vertexShader = varying + shader.vertexShader.replace('#include <begin_vertex>', `
            #include <begin_vertex>
            panePoint = (modelMatrix * vec4(position,1.)).xyz;
            paneNormal = normalize(mat3(modelMatrix) * normal);
        `);
        shader.fragmentShader = varying + 'uniform vec3 paneSky, paneHorizon; uniform float paneSun;\n' +
            shader.fragmentShader.replace('#include <color_fragment>', `
            #include <color_fragment>
            vec3 eyeRay = normalize(panePoint - cameraPosition);
            vec3 reflected = reflect(eyeRay, paneNormal);
            float fresnel = pow(1. - clamp(dot(-eyeRay, paneNormal), 0., 1.), 4.);
            vec3 skyLight = mix(paneHorizon, paneSky, smoothstep(-.05,.71,reflected.y));
            float sun = max(0.,dot(reflected,normalize(vec3(.79,.42,-.33))));
            float sheen = pow(sun, 32.) * .45 + pow(sun, 460.) * 4.;
            vec3 reflection = skyLight * smoothstep(-.45,.12,reflected.y) + paneSun * sheen * vec3(1.,.88,.69);
            diffuseColor.rgb = diffuseColor.rgb * .54 + reflection * (1.25 + .8 * fresnel);
            diffuseColor.a += .42 * fresnel + .13 * min(1.,sheen * paneSun);
        `);
    };
    return m;
}
