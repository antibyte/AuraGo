import * as THREE from 'three';
import { FullScreenQuad, Pass } from 'three/addons/postprocessing/Pass.js';

// The miniature (tilt-shift) look of the far views: blur grows above and below a sharp
// band that always holds the ball, the lane and the cup. It fades out as the camera
// comes closer, so the close and follow views stay crisp all over.
const NEAR = 9, FAR = 20, MARGIN = .045, RAMP = .34;
// Largest blur radius as a share of the frame height.
const RADIUS = .0095;

const VERTEX = `varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const FRAGMENT = `uniform sampler2D tDiffuse; uniform vec2 uStep; uniform vec2 uBand; uniform float uRamp;
varying vec2 vUv;
void main() {
    float away = max(smoothstep(0.0, uRamp, vUv.y - uBand.y), smoothstep(0.0, uRamp, uBand.x - vUv.y));
    vec4 color = texture2D(tDiffuse, vUv);
    if (away < .02) { gl_FragColor = color; return; }
    vec2 s = uStep * away * .25;
    vec3 sum = color.rgb * .2
        + (texture2D(tDiffuse, vUv + s).rgb + texture2D(tDiffuse, vUv - s).rgb) * .17
        + (texture2D(tDiffuse, vUv + s * 2.0).rgb + texture2D(tDiffuse, vUv - s * 2.0).rgb) * .125
        + (texture2D(tDiffuse, vUv + s * 3.0).rgb + texture2D(tDiffuse, vUv - s * 3.0).rgb) * .07
        + (texture2D(tDiffuse, vUv + s * 4.0).rgb + texture2D(tDiffuse, vUv - s * 4.0).rgb) * .035;
    gl_FragColor = vec4(sum, color.a);
}`;

export class MiniaturePass extends Pass {
    constructor(camera) {
        super();
        this.camera = camera;
        this.points = [];
        this.strength = 0;
        this.allowed = false;
        this.enabled = false;
        this.target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
        this.material = new THREE.ShaderMaterial({
            uniforms: { tDiffuse: { value: null }, uStep: { value: new THREE.Vector2() }, uBand: { value: new THREE.Vector2(.2, .8) }, uRamp: { value: RAMP } },
            vertexShader: VERTEX, fragmentShader: FRAGMENT, depthTest: false, depthWrite: false
        });
        this.quad = new FullScreenQuad(this.material);
        this.size = new THREE.Vector2(1, 1);
        this.projected = new THREE.Vector3();
    }
    // Tee, lane and cup of the hole: [x, y, z] points that must stay sharp.
    setPoints(course) {
        this.points = [course?.tee, course?.cup, ...(course?.path || []), ...(course?.corridors || []).flat()]
            .filter(p => Array.isArray(p) && p.length >= 3 && p.every(Number.isFinite));
    }
    // Once per frame before rendering; `distance` is the camera's distance to what it looks at.
    frame(distance, ball) {
        const t = Math.max(0, Math.min(1, (distance - NEAR) / (FAR - NEAR)));
        this.strength = t * t * (3 - 2 * t);
        this.enabled = this.allowed && this.strength > .03;
        if (!this.enabled) return;
        this.camera.updateMatrixWorld();
        let low = 1, high = 0;
        for (let i = -1; i < this.points.length; i++) {
            const p = this.projected;
            if (i < 0) p.copy(ball); else p.set(this.points[i][0], this.points[i][1], this.points[i][2]);
            p.project(this.camera);
            if (p.z > 1) continue;
            const y = Math.max(0, Math.min(1, p.y * .5 + .5));
            if (y < low) low = y;
            if (y > high) high = y;
        }
        if (low > high) { low = .35; high = .65; }
        this.material.uniforms.uBand.value.set(low - MARGIN, high + MARGIN);
    }
    setSize(width, height) {
        this.size.set(width, height);
        this.target.setSize(width, height);
    }
    render(renderer, writeBuffer, readBuffer) {
        const u = this.material.uniforms, radius = RADIUS * this.size.y * this.strength;
        u.tDiffuse.value = readBuffer.texture; u.uStep.value.set(radius / this.size.x, 0);
        renderer.setRenderTarget(this.target);
        this.quad.render(renderer);
        u.tDiffuse.value = this.target.texture; u.uStep.value.set(0, radius / this.size.y);
        renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
        this.quad.render(renderer);
    }
    // Frees the render target while the pass is off; Three creates it again on the next use.
    release() { this.target.dispose(); }
    dispose() { this.release(); this.material.dispose(); this.quad.dispose(); }
}
