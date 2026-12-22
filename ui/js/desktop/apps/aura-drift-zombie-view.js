/* Aura Drift - renders the zombie (race.features.zombies). The model is the desktop pet Zombert
   (/3d/pets/zombert/model.glb) with the seven VARCO clips of /3d/aura-drift/zombie/zombert.json. Until both
   are loaded, or when one fails, a toppled road work barrier stands in its place. The simulation owns position,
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

    /* The stand-in while the model is on its way, or for good when it fails: a road work barrier that was pushed
       over, a warning triangle in front of it and an amber lamp. It faces +z, stands on y = 0 and keeps the zombie's
       collision place. Built from the rounded solids of aura-drift-pickups.js, sized before ZOMBIE.scale. */
    function standInParts(T) {
        const M = AD.pickupMath, lin = hex => new T.Color(hex);
        const out = { pos: [], nor: [], col: [] };
        const m = new T.Matrix4(), e = new T.Euler(), q = new T.Quaternion(), p = new T.Vector3(), one = new T.Vector3(1, 1, 1), v = new T.Vector3(), nm = new T.Matrix3();
        /* adds a solid, placed by a parent matrix and its own position and turn */
        const put = (soup, colour, parent, at, turn) => {
            e.set(turn ? turn[0] : 0, turn ? turn[1] : 0, turn ? turn[2] : 0); q.setFromEuler(e);
            m.compose(p.set(at[0], at[1], at[2]), q, one);
            if (parent) m.premultiply(parent);
            nm.getNormalMatrix(m);
            const c = lin(colour);
            for (let i = 0; i < soup.pos.length; i += 3) {
                v.set(soup.pos[i], soup.pos[i + 1], soup.pos[i + 2]).applyMatrix4(m); out.pos.push(v.x, v.y, v.z);
                v.set(soup.nor[i], soup.nor[i + 1], soup.nor[i + 2]).applyMatrix3(nm).normalize(); out.nor.push(v.x, v.y, v.z);
                out.col.push(c.r, c.g, c.b);
            }
        };
        const block = (x, y, z, r) => M.roundedBox(M.soup(), [x, y, z], r, 3, 0, false);
        const rod = (points, r) => M.tube(M.soup(), points, r, 8, 0, false);

        /* the barrier frame, tipped back and a little askew */
        const frame = new T.Matrix4().compose(new T.Vector3(0, 0.19, -0.12), new T.Quaternion().setFromEuler(new T.Euler(-0.62, 0.24, 0.19)), one);
        for (const side of [-1, 1]) {
            put(rod([[0, 0, 0], [0, 0.55, 0], [0, 1.1, 0]], 0.045), '#c9ced6', frame, [side * 0.78, 0, 0]);
            put(block(0.1, 0.06, 0.34, 0.05), '#23252b', frame, [side * 0.78, 0, 0]);
        }
        for (const [y, height] of [[0.92, 0.17], [0.46, 0.11]]) {
            put(block(0.98, height, 0.055, 0.045), '#f2efe6', frame, [0, y, 0.05]);
            /* red slanted stripes on both faces, as flat slats just proud of the board */
            const s = M.soup(), h = height - 0.035, lean = h * 0.9;
            for (let x = -0.9; x < 0.7; x += 0.36) for (const face of [1, -1]) {
                const c = [[x, -h], [x + 0.18, -h], [x + 0.18 + lean, h], [x + lean, h]];
                if (face < 0) c.reverse();
                for (const k of [0, 1, 2, 0, 2, 3]) { s.pos.push(c[k][0], c[k][1], face * 0.058); s.nor.push(0, 0, face); }
            }
            put(s, '#d3201c', frame, [0, y, 0.05]);
        }
        /* warning triangle on its own small stand, in front */
        const tri = new T.Matrix4().compose(new T.Vector3(-0.42, 0, 0.5), new T.Quaternion().setFromEuler(new T.Euler(-0.2, 0.22, 0)), one);
        const corners = [[-0.34, 0.1, 0], [0.34, 0.1, 0], [0, 0.69, 0]];
        const plate = M.soup();
        for (const [face, z] of [[1, 0.012], [-1, -0.012]]) {
            const c = face > 0 ? corners : [corners[1], corners[0], corners[2]];
            for (const k of c) { plate.pos.push(k[0], k[1], z); plate.nor.push(0, 0, face); }
        }
        put(plate, '#f4f1e8', tri, [0, 0, 0]);
        for (let i = 0; i < 3; i++) put(rod([corners[i], corners[(i + 1) % 3]], 0.042), '#d3201c', tri, [0, 0, 0]);
        put(rod([[0, 0.47, 0], [0, 0.31, 0]], 0.036), '#17181c', tri, [0, 0, 0.022]);
        put(M.ellipsoid(M.soup(), [0, 0, 0], 0.04, 0.04, 0.03, 0, false, 10), '#17181c', tri, [0, 0.215, 0.024]);
        put(block(0.3, 0.03, 0.08, 0.025), '#23252b', tri, [0, 0.035, -0.02]);
        /* lamp housing on the right post */
        put(block(0.1, 0.07, 0.08, 0.035), '#23252b', frame, [0.78, 1.16, 0.02]);
        const lamp = new T.Vector3(0.78, 1.27, 0.02).applyMatrix4(frame);
        return { soup: out, lamp: [lamp.x, lamp.y, lamp.z] };
    }
    function buildStandIn(T) {
        const parts = standInParts(T), geometry = new T.BufferGeometry();
        geometry.setAttribute('position', new T.Float32BufferAttribute(parts.soup.pos, 3));
        geometry.setAttribute('normal', new T.Float32BufferAttribute(parts.soup.nor, 3));
        geometry.setAttribute('color', new T.Float32BufferAttribute(parts.soup.col, 3));
        const mesh = new T.Mesh(geometry, new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.15 }));
        mesh.name = 'zombie-stand-in'; mesh.frustumCulled = false;
        const lampGeo = new T.SphereGeometry(0.12, 16, 10);
        const lampMat = new T.MeshStandardMaterial({ color: 0x8a4a00, emissive: 0xff9d12, emissiveIntensity: 1, roughness: 0.2 });
        const lamp = new T.Mesh(lampGeo, lampMat);
        lamp.position.set(parts.lamp[0], parts.lamp[1], parts.lamp[2]);
        mesh.add(lamp);
        mesh.userData.blink = (time, reduced) => { lampMat.emissiveIntensity = reduced ? 0.9 : (time * 1.4) % 1 < 0.45 ? 1.7 : 0.15; };
        mesh.userData.dispose = () => { geometry.dispose(); mesh.material.dispose(); lampGeo.dispose(); lampMat.dispose(); };
        return mesh;
    }

    AD.createZombieView = function (T, scene, track, quality) {
        if (!T.cloneSkeleton || !T.GLTFLoader || !AD.assets || !AD.assets.fetchBytes || !AD.assets.fetchJson || !AD.pickupMath) return null;
        const group = new T.Group(), holder = new T.Group(), pivot = new T.Group(), standIn = buildStandIn(T);
        group.name = 'zombie'; holder.name = 'zombie-holder'; holder.visible = false; holder.rotation.order = 'YXZ';
        pivot.position.y = PIVOT; standIn.position.y = -PIVOT; standIn.rotation.order = 'YXZ'; pivot.add(standIn); holder.add(pivot); group.add(holder); scene.add(group);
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
                holder.visible = Math.hypot(z.x - pose.eye[0], z.y - pose.eye[2]) < 250 && !AD.behindView(pose, z.x, z.y, 40);
                if (!holder.visible) return;
                holder.position.set(z.x, groundY(z) + z.z, z.y);
                /* the model faces +z; the sim heading psi runs from +x towards +y (three z) */
                holder.rotation.y = Math.PI / 2 - z.psi;
                pivot.rotation.x = -z.tumble;
                frozen = !!reduced;
                if (!hasModel) {
                    /* the barrier stands across the road, whatever way the simulated zombie heads */
                    const near = AD.sampleTrack(track, z.x, z.y);
                    standIn.rotation.y = Math.atan2(-near.tx, -near.ty) - holder.rotation.y;
                    standIn.userData.blink(race.time, frozen);
                    return;
                }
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
                standIn.userData.dispose();
                group.removeFromParent(); group.clear();
                template = model = mixer = actions = null;
            }
        };
    };
})();
