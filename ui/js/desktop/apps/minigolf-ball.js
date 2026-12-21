// Player ball surface, floating label and contact shadow.
import * as THREE from 'three';
import { MAX_NAME_LENGTH } from './minigolf-shared.js';

const BALL_RADIUS = .16;
// Drawn a little larger than the physics ball; the shader lifts it so it still rests on the lane.
const BALL_SCALE = 1.11;
const DIMPLES = 132;

// A white ball with real dimples and a band and two pole dots in the player colour, which the scene
// writes into material.color. All of it lives in object space, so a rolling ball visibly turns.
function injectBall(shader, detail) {
    shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vGolfBall;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGolfBall = position;')
        .replace('#include <project_vertex>', `#include <project_vertex>
mvPosition.xyz += (viewMatrix * vec4(0.0, ${(BALL_RADIUS * (BALL_SCALE - 1)).toFixed(4)} * length(modelMatrix[1].xyz) / ${BALL_SCALE.toFixed(3)}, 0.0, 0.0)).xyz;
gl_Position = projectionMatrix * mvPosition;`);
    shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
varying vec3 vGolfBall;
uniform mat3 normalMatrix;
vec3 golfTilt = vec3(0.0);
float golfPit = 0.0;`)
        .replace('#include <color_fragment>', `#include <color_fragment>
vec3 golfDir = normalize(vGolfBall);
float golfEdge = fwidth(golfDir.y) * 1.2 + 0.004;
float golfBand = 1.0 - smoothstep(0.21 - golfEdge, 0.21 + golfEdge, abs(golfDir.y));
float golfDot = smoothstep(0.9 - golfEdge, 0.9 + golfEdge, abs(golfDir.y));
diffuseColor.rgb = mix(vec3(0.86, 0.85, 0.81), diffuse * 0.82, max(golfBand, golfDot));
${detail ? `float golfSmooth = 1.0 - smoothstep(0.05, 0.13, length(fwidth(golfDir)));
for (int i = 0; i < ${DIMPLES}; i++) {
    float y = 1.0 - (2.0 * float(i) + 1.0) / ${DIMPLES}.0;
    if (abs(golfDir.y - y) > 0.16) continue;
    float ring = sqrt(1.0 - y * y), turn = float(i) * 2.3999632;
    vec3 offset = vec3(cos(turn) * ring, y, sin(turn) * ring) - golfDir;
    float d = length(offset) / 0.128;
    if (d >= 1.0) continue;
    // A spherical cup: the slope grows towards its rim and drops off over the lip.
    golfTilt = (offset - golfDir * dot(offset, golfDir)) / 0.128 * (1.0 - smoothstep(0.72, 1.0, d)) * 0.85 * golfSmooth;
    golfPit = (1.0 - smoothstep(0.25, 1.0, d)) * golfSmooth;
    break;
}
diffuseColor.rgb *= 1.0 - golfPit * 0.13;` : ''}`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
normal = normalize(normal + normalMatrix * golfTilt);`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
// Lifted in the shade and edged in the player colour, so the ball separates from every ground.
float golfFresnel = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 2.5);
totalEmissiveRadiance += diffuseColor.rgb * 0.16 + mix(diffuse, vec3(1.0), 0.45) * golfFresnel * 0.2;`);
}

// Turns the low-poly template of a course into the player's ball. surfaces.hook drops the dimples on the low tier.
export function dressBall(template, surfaces) {
    template.traverse(node => {
        if (!node.isMesh) return;
        node.geometry.dispose();
        node.geometry = new THREE.SphereGeometry(BALL_RADIUS, 48, 32);
        node.scale.setScalar(BALL_SCALE);
        node.material.dispose();
        node.material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .26, metalness: 0, envMapIntensity: .7 });
        surfaces.hook(node.material, 'ball', injectBall, {});
    });
}

export function nameTag(text) {
    const label = Array.from(String(text || '').trim()).slice(0, MAX_NAME_LENGTH).join('') || 'Player';
    const surface = document.createElement('canvas');
    let context = surface.getContext('2d');
    let size = 30;
    context.font = `700 ${size}px system-ui, sans-serif`;
    let width = Math.ceil(context.measureText(label).width) + 26;
    if (width > 460) {
        size = Math.max(14, Math.floor(size * 460 / width));
        context.font = `700 ${size}px system-ui, sans-serif`;
        width = Math.min(460, Math.ceil(context.measureText(label).width) + 20);
    }
    surface.width = width;
    surface.height = size + 20;
    context = surface.getContext('2d');
    context.font = `700 ${size}px system-ui, sans-serif`;
    context.fillStyle = 'rgba(11, 24, 19, .78)';
    context.beginPath();
    context.roundRect(1, 1, surface.width - 2, surface.height - 2, 9);
    context.fill();
    context.fillStyle = '#fff9ec';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(label, surface.width / 2, surface.height / 2);
    const texture = new THREE.CanvasTexture(surface);
    texture.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }));
    sprite.scale.set((surface.width / surface.height) * .34, .34, 1);
    sprite.userData.aspect = surface.width / surface.height;
    return sprite;
}

export function createBallShadow() {
    const surface = document.createElement('canvas');
    surface.width = surface.height = 64;
    const context = surface.getContext('2d');
    const gradient = context.createRadialGradient(32, 32, 2, 32, 32, 32);
    gradient.addColorStop(0, 'rgba(255,255,255,.34)');
    gradient.addColorStop(.45, 'rgba(255,255,255,.16)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    context.fillStyle = gradient;
    context.fillRect(0, 0, 64, 64);
    const texture = new THREE.CanvasTexture(surface);
    texture.colorSpace = THREE.SRGBColorSpace;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(.6, .6), new THREE.MeshBasicMaterial({
        color: 0x07130e, map: texture, transparent: true, opacity: .75, depthWrite: false, toneMapped: false
    }));
    mesh.rotation.x = -Math.PI / 2;
    mesh.visible = false;
    return mesh;
}
