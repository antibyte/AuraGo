// Planar reflection of the ThreeDee water: a true mirror camera with an oblique near plane on the water level
// renders the scene (without the water, which the stage hides) into a mip-mapped HDR target with depth. The
// water shader uses the depth to spread the picture only where the mirrored thing is far from the surface.

import * as THREE from 'three';

// share of the drawing buffer per tier (high, medium, low)
const SCALE = [0.5, 0.33, 0.25];
const SAMPLES = [4, 0, 0];
const CLIP_BIAS = 0.0005;

export function createReflection(tier) {
    let level = clampTier(tier);
    const depth = new THREE.DepthTexture(16, 16, THREE.UnsignedIntType);
    const target = new THREE.WebGLRenderTarget(16, 16, {
        type: THREE.HalfFloatType,
        format: THREE.RGBAFormat,
        minFilter: THREE.LinearMipmapLinearFilter,
        magFilter: THREE.LinearFilter,
        generateMipmaps: true,
        samples: SAMPLES[level],
        depthTexture: depth
    });
    const camera = new THREE.PerspectiveCamera();
    const matrix = new THREE.Matrix4();     // world to texture (uv, depth)
    const inverse = new THREE.Matrix4();
    const size = new THREE.Vector2();
    const eye = new THREE.Vector3();
    const mirrored = new THREE.Vector3();
    const aim = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    const rotation = new THREE.Matrix4();
    const plane = new THREE.Plane();
    const clip = new THREE.Vector4();
    const q = new THREE.Vector4();
    let disposed = false;
    let checked = false;

    function clampTier(n) { return Math.max(0, Math.min(SCALE.length - 1, n | 0)); }

    function setTier(next) {
        const value = clampTier(next);
        if (disposed || value === level) return;
        level = value;
        target.samples = SAMPLES[level];
        target.dispose();   // rebuilt with the new sample count on the next render
    }

    function place(source, planeY) {
        eye.setFromMatrixPosition(source.matrixWorld);
        rotation.extractRotation(source.matrixWorld);
        mirrored.copy(eye);
        mirrored.y = 2 * planeY - eye.y;
        aim.set(0, 0, -1).applyMatrix4(rotation).add(eye);
        aim.y = 2 * planeY - aim.y;
        camera.position.copy(mirrored);
        camera.up.set(0, 1, 0).applyMatrix4(rotation);
        camera.up.y = -camera.up.y;
        camera.lookAt(aim);
        camera.near = source.near;
        camera.far = source.far;
        camera.updateMatrixWorld();
        camera.projectionMatrix.copy(source.projectionMatrix);

        // oblique near plane (Lengyel): nothing under the water gets into the picture
        plane.setFromNormalAndCoplanarPoint(up, aim.set(0, planeY, 0));
        plane.applyMatrix4(camera.matrixWorldInverse);
        clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
        const p = camera.projectionMatrix.elements;
        q.x = (Math.sign(clip.x) + p[8]) / p[0];
        q.y = (Math.sign(clip.y) + p[9]) / p[5];
        q.z = -1;
        q.w = (1 + p[10]) / p[14];
        clip.multiplyScalar(2 / clip.dot(q));
        p[2] = clip.x;
        p[6] = clip.y;
        p[10] = clip.z + 1 - CLIP_BIAS;
        p[14] = clip.w;
        camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    }

    function render(renderer, scene, source, planeY) {
        if (disposed) return;
        if (!checked) {
            checked = true;
            const extensions = renderer.extensions;
            if (!extensions.has('EXT_color_buffer_float') && !extensions.has('EXT_color_buffer_half_float')) {
                target.texture.type = THREE.UnsignedByteType;
                target.dispose();
            }
        }
        source.updateMatrixWorld();
        if (source.matrixWorld.elements[13] <= planeY) return;
        renderer.getDrawingBufferSize(size);
        const width = Math.max(2, Math.round(size.x * SCALE[level]));
        const height = Math.max(2, Math.round(size.y * SCALE[level]));
        if (target.width !== width || target.height !== height) target.setSize(width, height);
        place(source, planeY);

        matrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
        matrix.multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse);
        inverse.copy(matrix).invert();

        const previous = renderer.getRenderTarget();
        const shadows = renderer.shadowMap.autoUpdate;
        renderer.shadowMap.autoUpdate = false;
        renderer.setRenderTarget(target);
        renderer.render(scene, camera);
        renderer.setRenderTarget(previous);
        renderer.shadowMap.autoUpdate = shadows;
    }

    function dispose() {
        if (disposed) return;
        disposed = true;
        target.dispose();
        depth.dispose();
    }

    return {
        texture: target.texture, depth, matrix, inverse, target, camera,
        setTier, render, dispose
    };
}
