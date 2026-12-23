// ThreeDee stage: renderer, scene, camera and the render passes. The simulation (threedee-shader.js) puts its
// objects into `scene` and calls render(frame) once per picture. Sky, crystals, water, reflection, bloom and
// quality live in their own modules; this file only wires them.

import * as THREE from 'three';
import { createSky } from './sky.js';
import { createCrystals } from './crystals.js';
import { createWaterField } from './water-field.js';
import { createWater } from './water-material.js';
import { createReflection } from './reflection.js';
import { createPost } from './post.js';
import { createGovernor, createGpuTimer, LADDER } from './quality.js';

const SKY = 0x050816;
const PREPARE_MS = 6;
const HAZE = 0x112f48;      // the sky at the horizon: fog of another colour shows as a flat step

export function createStage(options) {
    const canvas = options.canvas;
    const grid = options.grid;
    let tier = Math.max(0, Math.min(LADDER.length - 1, options.tier === undefined ? 1 : options.tier));
    const fixed = options.tier !== undefined;
    let width = Math.max(1, options.width);
    let height = Math.max(1, options.height);
    let dpr = options.dpr || 1;

    const renderer = new THREE.WebGLRenderer({
        canvas,
        alpha: false,
        antialias: false,        // the post target is the multisampled one
        powerPreference: 'high-performance',
        failIfMajorPerformanceCaveat: !options.allowSoftware
    });
    let cap = LADDER[tier].dpr;          // pixel ratio limit of the current quality rung
    renderer.setPixelRatio(Math.min(dpr, cap));
    renderer.setSize(width, height, false);
    renderer.setClearColor(SKY, 1);
    if ('outputColorSpace' in renderer) renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.info.autoReset = false;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(SKY);
    scene.fog = new THREE.FogExp2(HAZE, 0.022);

    const camera = new THREE.PerspectiveCamera(44, width / height, 0.1, 1000);

    const sky = createSky(tier);
    const crystals = createCrystals(tier);
    const field = createWaterField(renderer, grid, tier);
    const water = createWater(grid, field);
    const reflection = createReflection(tier);
    const post = createPost(renderer, tier);
    const governor = createGovernor(tier);
    const timer = createGpuTimer(renderer.getContext());
    governor.setDeviceRatio(dpr);
    for (const part of [sky.object, crystals.object, water.skirt, water.mesh]) if (part) scene.add(part);
    water.setReflection(reflection.texture, reflection.matrix, reflection.depth);
    const waterParts = [water.mesh, water.skirt];

    const numbers = { calls: 0, triangles: 0, geometries: 0, textures: 0, programs: 0, frameMs: 0, gpuMs: null, tier };
    const uploads = new Set();
    const listed = new WeakSet();
    let disposed = false;

    function setSize(w, h, ratio) {
        width = Math.max(1, w);
        height = Math.max(1, h);
        dpr = ratio || dpr;
        governor.setDeviceRatio(dpr);
        renderer.setPixelRatio(Math.min(dpr, cap));
        renderer.setSize(width, height, false);
        post.setSize(width, height, renderer.getPixelRatio());
    }

    // ratio: pixel ratio cap of the rung; without it the cap of the tier counts
    function setTier(next, ratio) {
        const clamped = Math.max(0, Math.min(LADDER.length - 1, next | 0));
        const limit = ratio > 0 ? ratio : LADDER[clamped].dpr;
        if (clamped === tier && limit === cap) return;
        cap = limit;
        if (clamped !== tier) {
            tier = clamped;
            numbers.tier = tier;
            post.setTier(tier);
            reflection.setTier(tier);
        }
        setSize(width, height, dpr);
    }

    function show(objects, visible) {
        if (!objects) return;
        for (let i = 0; i < objects.length; i++) if (objects[i]) objects[i].visible = visible;
    }

    // frame: { t, dt, frameMs, hold, mood, water, planeY, reflectionHidden: [Object3D] }
    function render(frame) {
        if (disposed) return;
        const started = performance.now();
        renderer.info.reset();
        timer.begin();
        sky.update(frame.t, frame.mood);
        crystals.update(frame.t, frame.mood);
        if (frame.water) field.update(frame.water);

        show(frame.reflectionHidden, false);
        show(waterParts, false);
        reflection.render(renderer, scene, camera, frame.planeY);
        show(waterParts, true);
        show(frame.reflectionHidden, true);

        if (post.target) {
            renderer.setRenderTarget(post.target);
            renderer.render(scene, camera);
            renderer.setRenderTarget(null);
            post.render(frame.mood);
        } else {
            renderer.render(scene, camera);
        }

        timer.end();

        numbers.calls = renderer.info.render.calls;
        numbers.triangles = renderer.info.render.triangles;
        numbers.frameMs += (performance.now() - started - numbers.frameMs) * 0.05;
        const gpuMs = timer.read();
        if (gpuMs !== null) numbers.gpuMs = gpuMs;
        if (fixed) return;
        const next = governor.sample(gpuMs, frame.frameMs, frame.hold);
        if (next !== null && next !== undefined) setTier(next, governor.dpr);
    }

    // Builds the shaders of the passes and of everything in the scene, hidden objects too, without blocking where
    // the driver can. Called again after something new came into the scene; what is built already costs nothing.
    function compile() {
        if (disposed || !renderer.compileAsync) return Promise.resolve();
        const jobs = field.compile().concat(post.compile());
        if (post.target) renderer.setRenderTarget(post.target);
        jobs.push(renderer.compileAsync(scene, camera));
        renderer.setRenderTarget(null);
        scene.traverse(queueTextures);
        return Promise.all(jobs);
    }

    function queueTextures(object) {
        if (!object.material) return;
        for (const material of [].concat(object.material)) {
            for (const value of Object.values(material)) queueTexture(value);
            for (const uniform of Object.values(material.uniforms || {})) queueTexture(uniform && uniform.value);
        }
    }

    function queueTexture(texture) {
        if (texture && texture.isTexture && texture.image && !texture.isRenderTargetTexture && !texture.isDepthTexture) uploads.add(texture);
    }

    // What the first picture would otherwise do all at once, a few milliseconds for each call: textures to the GPU,
    // then the uniform lists of the finished shaders. Returns false when nothing is left to do right now.
    function prepare() {
        const until = performance.now() + PREPARE_MS;
        while (!disposed) {
            if (!prepareNext()) return false;
            if (performance.now() >= until) return true;
        }
        return false;
    }

    function prepareNext() {
        for (const texture of uploads) {
            uploads.delete(texture);
            renderer.initTexture(texture);
            return true;
        }
        // asking for one finished shader waits for all others that are still being built
        const programs = renderer.info.programs || [];
        if (!programs.every(program => program.isReady())) return false;
        for (const program of programs) {
            if (listed.has(program)) continue;
            listed.add(program);
            program.getUniforms();
            return true;
        }
        return false;
    }

    function stats() {
        numbers.geometries = renderer.info.memory.geometries;
        numbers.textures = renderer.info.memory.textures;
        numbers.programs = renderer.info.programs ? renderer.info.programs.length : 0;
        return numbers;
    }

    // Frees the passes and the stage objects. The renderer itself is released by the caller.
    function dispose(contextLost) {
        if (disposed) return;
        disposed = true;
        uploads.clear();
        timer.dispose(contextLost);
        governor.dispose();
        for (const part of [sky, crystals, water, field, reflection, post]) part.dispose(contextLost);
        if (renderer.renderLists) renderer.renderLists.dispose();
    }

    return {
        renderer, scene, camera, water, field, reflection, post,
        setSize, setTier, render, compile, prepare, stats, dispose,
        get tier() { return tier; }
    };
}
