import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

// Static scene-linear grading. This runs after bloom and before OutputPass,
// so contrast and saturation do not alter the tone-mapped display image.
const GradeShader = {
    name: 'AuraGolfGrade',
    uniforms: {
        tDiffuse: { value: null },
        uContrast: { value: 1 },
        uSaturation: { value: 1 },
        uVignette: { value: 0 }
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
        varying vec2 vUv;
        void main() {
            vec4 source = texture2D(tDiffuse, vUv);
            vec3 color = source.rgb;
            float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
            color = mix(vec3(luma), color, uSaturation);
            color = max(vec3(0.0), (color - 0.18) * uContrast + 0.18);
            float falloff = 1.0 - smoothstep(0.25, 0.72, length(vUv - vec2(0.5)));
            color *= mix(1.0, falloff, uVignette);
            gl_FragColor = vec4(max(color, vec3(0.0)), source.a);
        }
    `
};

export function createGradePass() {
    const pass = new ShaderPass(GradeShader);
    pass.material.toneMapped = false;
    pass.setLook = look => {
        const grade = look?.grade || {};
        const finite = (value, fallback) => Number.isFinite(value) ? value : fallback;
        pass.uniforms.uContrast.value = finite(grade.contrast, 1);
        pass.uniforms.uSaturation.value = finite(grade.saturation, 1);
        pass.uniforms.uVignette.value = finite(grade.vignette, 0);
    };
    return pass;
}
