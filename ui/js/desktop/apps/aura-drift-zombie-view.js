/* Aura Drift - renders the zombie (race.features.zombies). The model is the desktop pet Zombert
   (/3d/pets/zombert/model.glb) with the seven VARCO clips of /3d/aura-drift/zombie/zombert.json. Until both
   are loaded, or when one fails, a procedural stand-in figure is drawn. The simulation owns position,
   phase and clip; this module only follows them. */
(function () {
    'use strict';
    const AD = window.AuraDriftCore;
    const MODEL = '/3d/pets/zombert/model.glb', PACK = '/3d/aura-drift/zombie/zombert.json';
    const CLIPS = ['zombie-idle', 'zombie-walk', 'zombie-slow-walk', 'zombie-twitch-walk', 'zombie-drag-run', 'zombie-fall', 'zombie-get-up'];
    const ONCE = { 'zombie-fall': true, 'zombie-get-up': true };
    const smooth = k => k * k * (3 - 2 * k);
    const PIVOT = 0.9;                       /* model height (m) of the tumble pivot */

    /* Top-down marker for the 2D fallback renderer: a small figure with arms forward, facing +x. */
    AD.drawZombie2D = function (c, k) {
        k *= 1.25;                           /* the marker grew with the body (2.6 m -> 3.25 m) */
        c.fillStyle = '#6f8f5a'; c.strokeStyle = '#2f3d27'; c.lineWidth = Math.max(1, 0.2 * k);
        c.beginPath(); c.ellipse(0, 0, 0.5 * k, 0.9 * k, 0, 0, Math.PI * 2); c.fill(); c.stroke();
        c.beginPath(); c.arc(0.1 * k, 0, 0.45 * k, 0, Math.PI * 2); c.fill();
        c.beginPath(); c.moveTo(0.3 * k, -0.7 * k); c.lineTo(1.5 * k, -0.6 * k); c.moveTo(0.3 * k, 0.7 * k); c.lineTo(1.5 * k, 0.6 * k); c.stroke();
    };

    function buildStandIn(T) {
        const parts = [], up = new T.Vector3(0, 1, 0);
        const box = (sx, sy, sz, x, y, z, rx) => parts.push({ geo: new T.BoxGeometry(sx, sy, sz), m: new T.Matrix4().makeTranslation(x, y, z).multiply(new T.Matrix4().makeRotationZ(rx || 0)) });
        const rod = (a, b, r) => {
            const d = new T.Vector3().subVectors(b, a), len = d.length();
            parts.push({ geo: new T.CylinderGeometry(r, r, len, 6, 1), m: new T.Matrix4().compose(new T.Vector3().addVectors(a, b).multiplyScalar(0.5), new T.Quaternion().setFromUnitVectors(up, d.normalize()), new T.Vector3(1, 1, 1)) });
        };
        box(0.5, 0.75, 0.3, 0, 1.15, 0, 0.12);                 /* torso, leaning forward (the model faces +z) */
        box(0.3, 0.3, 0.3, 0.02, 1.7, 0.08);                   /* head */
        rod(new T.Vector3(-0.12, 0.75, 0), new T.Vector3(-0.12, 0, 0.08), 0.09);
        rod(new T.Vector3(0.12, 0.75, 0), new T.Vector3(0.12, 0, -0.05), 0.09);
        rod(new T.Vector3(-0.28, 1.4, 0.05), new T.Vector3(-0.28, 1.25, 0.75), 0.07);
        rod(new T.Vector3(0.28, 1.4, 0.05), new T.Vector3(0.28, 1.25, 0.75), 0.07);
        /* faces +z in model space; the rods above are already built that way, the torso boxes are symmetric */
        const geometry = AD.mergeGeometryParts(T, parts.map(p => ({ geo: p.geo, m: p.m })));
        const mesh = new T.Mesh(geometry, new T.MeshStandardMaterial({ color: 0x6f8f5a, roughness: 0.85 }));
        mesh.name = 'zombie-stand-in'; mesh.frustumCulled = false;
        return mesh;
    }

    AD.createZombieView = function (T, scene, track, quality) {
        if (!T.cloneSkeleton || !T.GLTFLoader || !AD.assets || !AD.assets.fetchBytes || !AD.assets.fetchJson || !AD.mergeGeometryParts) return null;
        const group = new T.Group(), holder = new T.Group(), pivot = new T.Group(), standIn = buildStandIn(T);
        group.name = 'zombie'; holder.name = 'zombie-holder'; holder.visible = false; holder.rotation.order = 'YXZ';
        pivot.position.y = PIVOT; standIn.position.y = -PIVOT; pivot.add(standIn); holder.add(pivot); group.add(holder); scene.add(group);
        holder.scale.setScalar(AD.ZOMBIE.scale);
        let disposed = false, failed = 0, loaded = 0, glq = quality, mixerTime = 0, frozen = false, hasModel = false;
        let template = null, model = null, mixer = null, actions = null, current = '', last = null;

        const ready = (async () => {
            try {
                const [bytes, pack] = await Promise.all([AD.assets.fetchBytes(MODEL), AD.assets.fetchJson(PACK)]);
                if (disposed) return;
                if (pack.version !== 1 || pack.folder !== 'zombert' || !Array.isArray(pack.clips)) throw new Error('Invalid zombie pack');
                const gltf = await new T.GLTFLoader().parseAsync(bytes, '');
                template = gltf.scene;
                if (disposed) { AD.disposeGltfTemplate(template); template = null; return; }
                template.updateMatrixWorld(true);
                const box = new T.Box3().setFromObject(template), size = box.getSize(new T.Vector3());
                if (!(size.y > 0.5 && size.y < 5)) throw new Error('Invalid zombie height');
                const clips = {};
                for (const item of pack.clips) clips[item.id] = T.AnimationClip.parse(item.clip);
                for (const id of CLIPS) if (!clips[id] || !(clips[id].duration > 0)) throw new Error('Missing clip ' + id);
                model = T.cloneSkeleton(template);
                model.traverse(o => { if (o.isMesh) { o.frustumCulled = false; o.receiveShadow = false; o.castShadow = !!(glq && glq.casters >= 1); } });
                model.position.set(-(box.min.x + box.max.x) / 2, -box.min.y - PIVOT, -(box.min.z + box.max.z) / 2);
                mixer = new T.AnimationMixer(model); actions = {};
                for (const id of CLIPS) {
                    actions[id] = mixer.clipAction(clips[id]);
                    if (ONCE[id]) { actions[id].setLoop(T.LoopOnce, 1); actions[id].clampWhenFinished = true; }
                }
                actions['zombie-idle'].play(); current = 'zombie-idle'; mixer.update(0.01);
                pivot.add(model); standIn.visible = false; hasModel = true; loaded++;
            } catch (_) {
                failed++;
                if (template && !hasModel) { AD.disposeGltfTemplate(template); template = null; }
                model = null; mixer = null; actions = null;
            }
        })();

        function groundY(z) {
            const near = AD.sampleTrack(track, z.x, z.y);
            const roadZ = track.maxZ ? AD.roadHeight(track, z.x, z.y) : 0;
            if (typeof AD.groundHeight !== 'function') return roadZ;
            const k = Math.min(1, Math.max(0, (Math.abs(near.offset) - near.halfWidth) / 4));
            return roadZ + (AD.groundHeight(track, track.biomeId, z.x, z.y) - roadZ) * smooth(k);
        }
        function play(id, rate) {
            const next = actions[id];
            if (id !== current) {
                next.reset(); next.enabled = true; next.play();
                actions[current].fadeOut(0.3); next.fadeIn(0.3);
                current = id;
            }
            next.timeScale = rate;
        }

        return {
            ready,
            update(pose, race, dt, reduced) {
                if (disposed) return;
                const z = race && race.features && race.features.zombies && race.features.zombies[0];
                last = z || null;
                if (!z) { holder.visible = false; return; }
                holder.visible = Math.hypot(z.x - pose.eye[0], z.y - pose.eye[2]) < 250;
                if (!holder.visible) return;
                holder.position.set(z.x, groundY(z) + z.z, z.y);
                /* the model faces +z; the sim heading psi runs from +x towards +y (three z) */
                holder.rotation.y = Math.PI / 2 - z.psi;
                pivot.rotation.x = -z.tumble;
                frozen = !!reduced;
                if (!hasModel) return;
                play(z.clip, z.clipSpeed);
                if (!reduced && dt > 0) { const step = Math.min(dt, 0.05); mixer.update(step); mixerTime += step; }
            },
            setQuality(next) {
                glq = next;
                if (model) model.traverse(o => { if (o.isMesh) o.castShadow = !!(glq && glq.casters >= 1); });
            },
            stats() {
                return { loaded, failed, standIn: !hasModel, clips: actions ? Object.keys(actions).length : 0, phase: last ? last.phase : 'none',
                    clip: current, mixerTime, reduced: frozen, visible: holder.visible };
            },
            dispose() {
                if (disposed) return;
                disposed = true;
                if (mixer) { mixer.stopAllAction(); mixer.uncacheRoot(model); }
                if (model) model.traverse(o => { if (o.isSkinnedMesh) o.skeleton.dispose(); });
                if (template) AD.disposeGltfTemplate(template);
                standIn.geometry.dispose(); standIn.material.dispose();
                group.removeFromParent(); group.clear();
                template = model = mixer = actions = null;
            }
        };
    };
})();
