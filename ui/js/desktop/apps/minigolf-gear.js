// Equipment built in code: the putter, the cloth pennant with its pole and the metal ring of the cup.
// Everything hangs in the course root or the putter group, so the scene's disposeTree frees it.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Height of the putter grip above its pivot; the swing in the scene compensates for exactly this shaft.
const PUTTER_LENGTH = .82;
const POLE_HEIGHT = 1.16, CLOTH_WIDTH = .56, CLOTH_HEIGHT = .36;
// Vertices of the baked pole this close to the hoist (metres, horizontal) are dropped.
const BAKED_POLE_RADIUS = .06;

function mesh(geometry, material, x = 0, y = 0, z = 0) {
    const item = new THREE.Mesh(geometry, material);
    item.position.set(x, y, z);
    item.castShadow = true; item.receiveShadow = true;
    return item;
}

// A flat outline (x, z) extruded upwards from y with rounded edges; the outer size includes the bevel.
function slab(shape, y, height, bevel) {
    const geometry = new THREE.ExtrudeGeometry(shape, { depth: height - bevel * 2, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 3, curveSegments: 16 });
    geometry.rotateX(Math.PI / 2);
    geometry.translate(0, y + height - bevel, 0);
    return geometry;
}

// Mallet outline: a flat face towards +z and a rounded back. Shape y becomes world z.
function mallet(halfWidth, face, back) {
    const shape = new THREE.Shape();
    shape.moveTo(-halfWidth, face - .016);
    shape.quadraticCurveTo(-halfWidth, face, -halfWidth + .016, face);
    shape.lineTo(halfWidth - .016, face);
    shape.quadraticCurveTo(halfWidth, face, halfWidth, face - .016);
    shape.bezierCurveTo(halfWidth, back * .7, halfWidth * .55, back, 0, back);
    shape.bezierCurveTo(-halfWidth * .55, back, -halfWidth, back * .7, -halfWidth, face - .016);
    return shape;
}

function buildPutter(accent) {
    const group = new THREE.Group();
    group.name = 'putter-template';
    const steel = new THREE.MeshStandardMaterial({ color: 0xc3ccd4, metalness: .82, roughness: .3 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x252b33, metalness: .65, roughness: .42 });
    const chrome = new THREE.MeshStandardMaterial({ color: 0xeef2f5, metalness: 1, roughness: .18 });
    const rubber = new THREE.MeshStandardMaterial({ color: 0x17181b, metalness: 0, roughness: .85 });
    group.add(mesh(slab(mallet(.19, .058, -.11), .012, .022, .007), dark));
    group.add(mesh(slab(mallet(.19, .058, -.11), .032, .062, .016), steel));
    // Face insert, sight lines and back weights in the player colour.
    group.add(mesh(new THREE.BoxGeometry(.25, .034, .006), accent, 0, .06, .0595));
    group.add(mesh(new THREE.BoxGeometry(.018, .006, .11), accent, 0, .096, -.02));
    for (const side of [-1, 1]) {
        group.add(mesh(new THREE.BoxGeometry(.008, .005, .075), dark, side * .045, .095, -.015));
        group.add(mesh(new THREE.CylinderGeometry(.027, .027, .012, 20), accent, side * .115, .096, -.012));
    }
    group.add(mesh(new THREE.CylinderGeometry(.022, .032, .055, 16), chrome, 0, .118, 0));
    group.add(mesh(new THREE.CylinderGeometry(.015, .018, .5, 12), chrome, 0, .39, 0));
    group.add(mesh(new THREE.CylinderGeometry(.034, .026, .2, 16), rubber, 0, PUTTER_LENGTH - .1, 0));
    for (const y of [PUTTER_LENGTH - .2, PUTTER_LENGTH - .012]) group.add(mesh(new THREE.CylinderGeometry(.036, .036, .022, 16), accent, 0, y, 0));
    group.add(mesh(new THREE.SphereGeometry(.034, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, .5, 1), rubber, 0, PUTTER_LENGTH, 0));
    return mergeByMaterial(group);
}

function mergeByMaterial(group) {
    const parts = new Map();
    for (const part of group.children) {
        const geometry = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry.clone();
        geometry.translate(part.position.x, part.position.y, part.position.z);
        part.geometry.dispose();
        if (!parts.has(part.material)) parts.set(part.material, []);
        parts.get(part.material).push(geometry);
    }
    const merged = new THREE.Group();
    merged.name = group.name;
    for (const [material, geometries] of parts) {
        merged.add(mesh(mergeGeometries(geometries), material));
        for (const geometry of geometries) geometry.dispose();
    }
    return merged;
}

function pennantTexture(color, number) {
    const surface = document.createElement('canvas');
    surface.width = 256; surface.height = 160;
    const context = surface.getContext('2d');
    context.fillStyle = color.getStyle();
    context.fillRect(0, 0, 256, 160);
    const sheen = context.createLinearGradient(0, 0, 0, 160);
    sheen.addColorStop(0, 'rgba(255,255,255,.16)');
    sheen.addColorStop(1, 'rgba(0,0,0,.2)');
    context.fillStyle = sheen;
    context.fillRect(0, 0, 256, 160);
    // Stitched hem and the white hoist sleeve.
    context.strokeStyle = 'rgba(255,248,230,.85)';
    context.lineWidth = 5;
    context.setLineDash([11, 7]);
    context.strokeRect(9, 9, 238, 142);
    context.setLineDash([]);
    context.fillStyle = '#fff6e2';
    context.fillRect(0, 0, 14, 160);
    if (number) {
        context.beginPath();
        context.arc(116, 80, 54, 0, Math.PI * 2);
        context.fill();
        context.fillStyle = '#1b2430';
        context.font = `800 ${number > 9 ? 70 : 84}px system-ui, sans-serif`;
        context.textAlign = 'center';
        context.textBaseline = 'middle';
        context.fillText(String(number), 116, 85);
    }
    const texture = new THREE.CanvasTexture(surface);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    return texture;
}

// The pennant extends along +x from its hoist at the origin and tapers to the fly.
function pennantGeometry() {
    const geometry = new THREE.PlaneGeometry(CLOTH_WIDTH, CLOTH_HEIGHT, 28, 8).translate(CLOTH_WIDTH / 2, 0, 0);
    const position = geometry.getAttribute('position'), uv = geometry.getAttribute('uv');
    for (let i = 0; i < position.count; i++) position.setY(i, position.getY(i) * (1 - .42 * uv.getX(i)));
    return geometry;
}

function pennantMaterial(map, uniforms) {
    const material = new THREE.MeshStandardMaterial({ map, roughness: .72, metalness: 0, side: THREE.DoubleSide, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: .12 });
    material.onBeforeCompile = shader => {
        Object.assign(shader.uniforms, uniforms);
        shader.vertexShader = shader.vertexShader
            .replace('#include <common>', `#include <common>
uniform float golfTime;
uniform float golfMotion;
uniform float golfKick;
// Depth of the cloth at (along 0..1, height); the hoist stays on the pole.
float golfWave(float along, float y) {
    return along * golfMotion * (0.045 * sin(along * 8.5 - golfTime * 5.6 + y * 5.0) + 0.018 * sin(along * 17.0 - golfTime * 9.3)
        + golfKick * 0.07 * sin(along * 12.0 - golfTime * 17.0 - y * 9.0));
}`)
            .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
float golfAlong = position.x / ${CLOTH_WIDTH.toFixed(3)};
float golfSlope = (golfWave(golfAlong + 0.01, position.y) - golfWave(golfAlong - 0.01, position.y)) / ${(CLOTH_WIDTH * .02).toFixed(5)};
objectNormal = normalize(vec3(-golfSlope, 0.0, 1.0));`)
            .replace('#include <begin_vertex>', `#include <begin_vertex>
transformed.z += golfWave(golfAlong, position.y);
transformed.y -= golfAlong * golfAlong * 0.035;`);
        // The number reads from both sides: the back face mirrors the texture around the number.
        shader.fragmentShader = shader.fragmentShader
            .replace('#include <map_fragment>', `vec2 golfUv = vMapUv;
if (!gl_FrontFacing) golfUv.x = clamp(0.906 - golfUv.x, 0.06, 1.0);
diffuseColor *= texture2D(map, golfUv);`)
            .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= texture2D(emissiveMap, golfUv).rgb;');
    };
    material.customProgramCacheKey = () => 'auragolf-pennant';
    return material;
}

// The course GLB bakes a thin pole and small glowing block digits beside the cup; both now live on the flag.
function stripBakedFlag(root, x, z) {
    const point = new THREE.Vector3();
    root.traverse(node => {
        if (!node.isMesh || !node.name.startsWith('scenery-') || !node.geometry.index) return;
        const position = node.geometry.getAttribute('position'), index = node.geometry.index;
        const near = new Uint8Array(position.count), high = new Uint8Array(position.count);
        const digit = new Uint8Array(position.count), glowing = node.material.userData?.aurago_kind === 'emissive';
        for (let i = 0; i < position.count; i++) {
            point.fromBufferAttribute(position, i).applyMatrix4(node.matrixWorld);
            near[i] = +(Math.hypot(point.x - x, point.z - z) < BAKED_POLE_RADIUS);
            high[i] = +(point.y > .4);
            digit[i] = +(glowing && point.y > .25 && point.y < .6 && Math.hypot(point.x - x, point.z - z) < .45);
        }
        const keep = [];
        for (let i = 0; i < index.count; i += 3) {
            const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2);
            const pole = near[a] && near[b] && near[c] && (high[a] || high[b] || high[c]);
            if (!pole && !(digit[a] && digit[b] && digit[c])) keep.push(a, b, c);
        }
        if (keep.length < index.count) node.geometry.setIndex(keep);
    });
}

function dressFlag(flag, course, state, kick) {
    const node = flag.node, template = node.geometry;
    const colors = template.getAttribute('color');
    const color = colors ? new THREE.Color(colors.getX(0), colors.getY(0), colors.getZ(0)) : new THREE.Color(0xd9483b);
    const cupY = course.cup?.[1] ?? 0, top = cupY + POLE_HEIGHT;
    // The pennant is built along +x (yaw pi/2). The yaw of the template cloth moves into the rest
    // rotation, so the wind turn of the scene keeps working.
    node.geometry = pennantGeometry();
    template.dispose();
    flag.base += flag.fly - Math.PI / 2;
    flag.fly = Math.PI / 2;
    node.rotation.y = flag.base;
    node.position.y = top - CLOTH_HEIGHT / 2 - .035;
    const uniforms = { golfTime: state.golfTime, golfMotion: state.golfMotion, golfKick: { value: 0 } };
    node.material = pennantMaterial(pennantTexture(color, course.number), uniforms);
    node.onBeforeRender = () => { uniforms.golfKick.value = Math.min(1, kick() / 1.6); };
    // The waves leave the flat bounding sphere.
    node.geometry.computeBoundingSphere();
    node.geometry.boundingSphere.radius += .12;
    return { x: node.position.x, z: node.position.z, cupY, top };
}

export function createGear(state, kick) {
    const accent = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: .25, roughness: .34 });
    let tint = null;
    return {
        // The player colour of the putter.
        setColor(hex) {
            tint = hex;
            accent.color.set(hex);
        },
        // Replaces the template putter of a freshly loaded course; same pivot, same shaft length.
        putter(root) {
            const template = root.getObjectByName('putter-template');
            if (!template) return null;
            template.removeFromParent();
            template.traverse(node => { node.geometry?.dispose(); });
            if (tint !== null) accent.color.set(tint);
            return buildPutter(accent);
        },
        // Call once per course, after the flags have their origin on the hoist.
        dress(root, course, flags) {
            root.updateMatrixWorld(true);
            const chrome = new THREE.MeshStandardMaterial({ color: 0xf1f4f6, metalness: .9, roughness: .24 });
            const enamel = new THREE.MeshStandardMaterial({ color: 0xf7f1e1, metalness: .2, roughness: .36 });
            const gold = new THREE.MeshStandardMaterial({ color: 0xffcc4d, metalness: .85, roughness: .22 });
            for (const flag of flags) {
                if (flag.node.name !== 'flag') continue;
                const { x, z, cupY, top } = dressFlag(flag, course, state, kick);
                stripBakedFlag(root, x, z);
                root.add(mesh(new THREE.CylinderGeometry(.013, .018, POLE_HEIGHT, 12), enamel, x, cupY + POLE_HEIGHT / 2, z));
                root.add(mesh(new THREE.SphereGeometry(.04, 20, 14), gold, x, top + .025, z));
            }
            if (course.cup) {
                const radius = Number.isFinite(course.cupRadius) ? course.cupRadius : .32;
                const ring = new THREE.TorusGeometry(radius + .012, .022, 10, 64).rotateX(Math.PI / 2).scale(1, .38, 1);
                const rim = mesh(ring, chrome, course.cup[0], course.cup[1] + .002, course.cup[2]);
                rim.name = 'cup-rim'; rim.castShadow = false;
                root.add(rim);
            }
        }
    };
}
