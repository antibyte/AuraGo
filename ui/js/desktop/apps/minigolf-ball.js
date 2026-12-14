// Player ball surface, floating label and contact shadow.
import * as THREE from 'three';
import { MAX_NAME_LENGTH } from './minigolf-shared.js';

// Ball marking: a ring round the ball's own equator and a dot on one pole, both a darker
// shade of the player colour. They live in the ball's object space, so a rolling ball
// visibly turns; a plain tinted sphere hides its spin. The template mesh is untouched.
export function markBall(material) {
    material.onBeforeCompile = shader => {
        shader.vertexShader = shader.vertexShader
            .replace('#include <common>', '#include <common>\nvarying vec3 vGolfBall;')
            .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGolfBall = position;');
        shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', '#include <common>\nvarying vec3 vGolfBall;')
            .replace('#include <color_fragment>', `#include <color_fragment>
vec3 golfBallDir = normalize(vGolfBall);
float golfBallRing = 1.0 - smoothstep(0.11, 0.17, abs(golfBallDir.y));
float golfBallDot = smoothstep(0.86, 0.91, golfBallDir.y);
vec3 golfDimpleGrid = fract(golfBallDir * 7.5) - 0.5;
float golfBallDimple = smoothstep(0.36, 0.14, length(golfDimpleGrid));
diffuseColor.rgb *= (1.0 - 0.36 * max(golfBallRing, golfBallDot)) * (1.0 - 0.075 * golfBallDimple);`);
    };
    material.customProgramCacheKey = () => 'auragolf-ball';
    return material;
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
