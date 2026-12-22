import * as THREE from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { MiniaturePass } from './minigolf-miniature.js';
import { OcclusionPass } from './minigolf-occlusion.js';

// Static scene-linear grading. This runs after bloom and before OutputPass,
// so contrast and saturation do not alter the tone-mapped display image.
const GradeShader = {
    name: 'AuraGolfGrade',
    uniforms: {
        tDiffuse: { value: null },
        uContrast: { value: 1 },
        uSaturation: { value: 1 },
        uVignette: { value: 0 },
        uLift: { value: 0 },
        uShadow: { value: null },
        uLight: { value: null }
    },
    vertexShader: /* glsl */`
        varying vec2 vUv;
        void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
    `,
    fragmentShader: /* glsl */`
        uniform sampler2D tDiffuse;
        uniform float uContrast;
        uniform float uSaturation;
        uniform float uVignette;
        uniform float uLift;
        uniform vec3 uShadow;
        uniform vec3 uLight;
        varying vec2 vUv;
        void main() {
            vec4 source = texture2D(tDiffuse, vUv);
            vec3 color = source.rgb;
            float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
            color = mix(vec3(luma), color, uSaturation);
            color = max(vec3(0.0), (color - 0.18) * uContrast + 0.18);
            // Lift the dark midtones, fill the deepest shade with the world's colour and warm the lights.
            float level = dot(color, vec3(0.2126, 0.7152, 0.0722));
            color *= 1.0 + uLift * (1.0 - smoothstep(0.03, 0.55, level));
            color += uShadow * (1.0 - smoothstep(0.0, 0.2, level));
            color *= mix(vec3(1.0), uLight, smoothstep(0.12, 0.7, level));
            float falloff = 1.0 - smoothstep(0.25, 0.72, length(vUv - vec2(0.5)));
            color *= mix(1.0, falloff, uVignette);
            gl_FragColor = vec4(max(color, vec3(0.0)), source.a);
        }
    `
};

export function createGradePass() {
    const pass = new ShaderPass(GradeShader);
    pass.material.toneMapped = false;
    // ShaderPass clones plain values only; the colours are created here.
    pass.uniforms.uShadow.value = new THREE.Color(0, 0, 0);
    pass.uniforms.uLight.value = new THREE.Color(1, 1, 1);
    pass.setLook = look => {
        const grade = look?.grade || {};
        const finite = (value, fallback) => Number.isFinite(value) ? value : fallback;
        pass.uniforms.uContrast.value = finite(grade.contrast, 1);
        pass.uniforms.uSaturation.value = finite(grade.saturation, 1);
        pass.uniforms.uVignette.value = finite(grade.vignette, 0);
        pass.uniforms.uLift.value = finite(grade.lift, 0);
        pass.uniforms.uShadow.value.set(grade.shadow ?? 0).multiplyScalar(finite(grade.shadowAmount, 0));
        pass.uniforms.uLight.value.set(grade.light ?? 0xffffff);
    };
    return pass;
}

// The picture passes of the high tier: contact shading right after the scene render
// (it reads that render's depth) and the miniature blur after the bloom.
export function createPictureFx(composer, camera) {
    const occlusion = new OcclusionPass(camera), miniature = new MiniaturePass(camera);
    // The composer swaps its two buffers, so both carry a depth texture.
    for (const target of [composer.renderTarget1, composer.renderTarget2]) {
        target.dispose();
        target.depthTexture = new THREE.DepthTexture(target.width, target.height);
    }
    occlusion.enabled = false;
    composer.insertPass(occlusion, 1);
    composer.insertPass(miniature, 3);
    return {
        setTier(level) {
            occlusion.enabled = miniature.allowed = level === 'high';
            if (level === 'high') return;
            miniature.enabled = false;
            occlusion.release(); miniature.release();
        },
        setLook(look) { occlusion.setFloor(look?.water && look.water.mode !== 'void' ? look.water.level + .06 : -1000); },
        setCourse(course) { miniature.setPoints(course); },
        frame(target, ball) { miniature.frame(camera.position.distanceTo(target), ball); },
        stats() { return { occlusion: occlusion.enabled, miniature: miniature.enabled ? +miniature.strength.toFixed(2) : 0 }; },
        dispose() { occlusion.dispose(); miniature.dispose(); }
    };
}
