/* Aura Drift - the rigged animals that cross the road (optional pack ui/3d/aura-drift/animals-v1/).
 *
 * The pack holds one skinned model per kind with its own clips (idle, walk, trot, flail). The templates
 * are loaded and owned by AD.assets (AD.assets.animalRig); this module turns one into an actor: a clone
 * of the skeleton with its own mixer, shaped like the node models of animals.glb (group > tumble >
 * model), so the actors drive both the same way. Without the pack nothing changes.
 */
(function () {
    'use strict';
    const AD = window.AuraDriftCore;
    const MODES = { idle: 'idle', walk: 'walk', trot: 'trot', fly: 'flail' };
    const FADE = 0.18, MIN_RATE = 0.6, MAX_RATE = 2.4, SMOOTH = 8;

    /* Pure: how fast a gait clip plays so that the feet match a ground speed in m/s. */
    AD.animalClipRate = function (speed, clipSpeed) {
        if (!(speed > 0) || !(clipSpeed > 0)) return 1;
        return Math.min(MAX_RATE, Math.max(MIN_RATE, speed / clipSpeed));
    };

    AD.createAnimalRig = function (T, kind, seed) {
        const tpl = AD.assets && typeof AD.assets.animalRig === 'function' ? AD.assets.animalRig(kind) : null;
        if (!tpl || !T || !T.cloneSkeleton || !T.AnimationMixer) return null;
        const height = (tpl.meta && tpl.meta.height) || 1.6;
        const model = T.cloneSkeleton(tpl.scene), tumble = new T.Group();
        tumble.position.y = height / 2;
        model.position.y = -height / 2;
        tumble.add(model);
        /* The skinned bounds follow the bones, so the mesh is never culled by its rest box. */
        model.traverse(o => { if (o.isMesh) { o.frustumCulled = false; o.receiveShadow = false; } });
        const mixer = new T.AnimationMixer(model), actions = {};
        for (const clip of tpl.clips) actions[clip.name] = mixer.clipAction(clip);
        const rig = {
            tumble: tumble, model: model, parts: {}, base: {}, meta: { height: height }, kind: kind, phase: seed * 1.7, seed: seed,
            mixer: mixer, mode: '', speed: 0
        };
        /* mode: idle | walk | trot | fly (the flail clip). `speed` is the ground speed in m/s. */
        rig.pose = function (mode, dt, speed) {
            const name = MODES[mode] || 'idle', next = actions[name];
            if (!next) return;
            if (rig.mode !== name) {
                if (actions[rig.mode]) actions[rig.mode].fadeOut(FADE);
                next.reset().fadeIn(FADE).play();
                /* A speed measured while the animal stood or flew must not set the rate of the next gait. */
                if (rig.mode !== 'walk' && rig.mode !== 'trot') rig.speed = 0;
                rig.mode = name;
            }
            /* The simulation steps at a fixed rate, so the measured speed is smoothed before it sets the rate. */
            if (speed > 0 && dt > 0) rig.speed += (speed - rig.speed) * Math.min(1, dt * SMOOTH);
            const clip = tpl.meta && tpl.meta.clips ? tpl.meta.clips[name] : null;
            next.timeScale = name === 'walk' || name === 'trot' ? AD.animalClipRate(rig.speed, clip && clip.speed) : 1;
            if (dt > 0) mixer.update(dt);
        };
        rig.dispose = function () {
            mixer.stopAllAction();
            mixer.uncacheRoot(model);
            model.traverse(o => { if (o.isSkinnedMesh && o.skeleton) o.skeleton.dispose(); });
        };
        return rig;
    };
})();
