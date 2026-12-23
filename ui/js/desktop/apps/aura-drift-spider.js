/* Aura Drift - renders the giant spider that crosses the road (race.features.spiders). The GLB comes
   from the optional pack /3d/aura-drift/landmarks-v1/; until it is ready, or when it fails, a
   procedural stand-in (one merged mesh, eight two-segment legs) is drawn instead. The simulation owns
   the position and state; this module only follows them. */
(function () {
    'use strict';
    const AD = window.AuraDriftCore;
    const PACK = '/3d/aura-drift/landmarks-v1/';
    const REAR_TIME = 2.0;
    const smooth = k => k * k * (3 - 2 * k);

    function mergeParts(T, parts) {
        const pos = [], nor = [], idx = [], v = new T.Vector3(), nm = new T.Matrix3();
        let base = 0;
        for (const part of parts) {
            const p = part.geo.attributes.position, n = part.geo.attributes.normal, ix = part.geo.index;
            nm.getNormalMatrix(part.m);
            for (let i = 0; i < p.count; i++) {
                v.fromBufferAttribute(p, i).applyMatrix4(part.m); pos.push(v.x, v.y, v.z);
                v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize(); nor.push(v.x, v.y, v.z);
            }
            for (let i = 0; i < ix.count; i++) idx.push(ix.getX(i) + base);
            base += p.count;
            part.geo.dispose();
        }
        const g = new T.BufferGeometry();
        g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
        g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
        g.setIndex(idx);
        return g;
    }
    AD.mergeGeometryParts = mergeParts;

    /* The stand-in: a merged body plus eight two-segment legs that are posed every frame onto the simulated feet,
       so a build without the pack still stands its legs where the pillars are. Rig left is model -z. */
    function buildStandIn(T) {
        const group = new T.Group(), parts = [];
        group.name = 'spider-stand-in';
        const ball = (r, sx, sy, sz, x, y, z) => parts.push({
            geo: new T.SphereGeometry(r, 14, 10),
            m: new T.Matrix4().makeTranslation(x, y, z).multiply(new T.Matrix4().makeScale(sx, sy, sz))
        });
        ball(1, 4.5, 2.6, 2.9, -3.4, 5.4, 0);
        ball(1, 3.7, 2.2, 2.6, 4.2, 5.2, 0);
        ball(1, 0.5, 0.5, 0.5, 7.4, 5.8, 1.0);
        ball(1, 0.5, 0.5, 0.5, 7.4, 5.8, -1.0);
        const material = new T.MeshStandardMaterial({ color: 0x2b1d1b, roughness: 0.78, metalness: 0.05 });
        group.add(new T.Mesh(mergeParts(T, parts), material));
        const rod = new T.CylinderGeometry(0.34, 0.26, 1, 6, 1), legs = [];
        const feet = AD.SPIDER_LEGS && AD.SPIDER_LEGS.feet;
        for (let i = 0; i < 8; i++) {
            const f = feet ? feet[i] : { x: [3.5, 1.5, -1.5, -3.5][i >> 1], y: (i % 2 ? -1 : 1) * 10.2 };
            const hip = new T.Vector3(f.x * 0.45, 5.0, -f.y * 0.3), knee = new T.Vector3(f.x * 0.72, 7.6, -f.y * 0.62);
            const upper = new T.Mesh(rod, material), lower = new T.Mesh(rod, material);
            upper.frustumCulled = lower.frustumCulled = false;
            group.add(upper); group.add(lower);
            legs.push({ hip: hip, knee: knee, upper: upper, lower: lower, rest: new T.Vector3(f.x, 0, -f.y) });
        }
        group.userData.legs = legs;
        return group;
    }

    /* Top-down glyph for the 2D fallback renderer: two body ellipses and eight legs on the simulated feet, front
       along +x. Rig left is canvas -y. */
    const scratch2d = [];
    AD.drawSpider2D = function (c, k, sp, t) {
        const local = sp && typeof t === 'number' && typeof AD.spiderFeetLocal === 'function' ? AD.spiderFeetLocal(sp, t, scratch2d) : null;
        c.strokeStyle = '#3b2a26'; c.lineWidth = Math.max(1.2, 0.45 * k); c.lineCap = 'round';
        c.beginPath();
        if (local) {
            for (let i = 0; i < local.length; i++) {
                /* A foot that is up (mid-step, or a front leg while the spider rears) is drawn pulled in. */
                const f = local[i], s = (1 - Math.min(0.45, f.z / 14)) * k;
                c.moveTo(f.x * 0.45 * k, -f.y * 0.3 * k); c.lineTo(f.x * 0.72 * s, -f.y * 0.62 * s); c.lineTo(f.x * s, -f.y * s);
            }
        } else {
            for (const side of [1, -1]) {
                [3.5, 1.5, -1.5, -3.5].forEach((fan, i) => {
                    const hx = (2.2 - i * 1.4) * k;
                    c.moveTo(hx, side * 1.2 * k); c.lineTo(hx + fan * 0.45 * k, side * 5.2 * k); c.lineTo(hx + fan * k, side * 10.2 * k);
                });
            }
        }
        c.stroke();
        c.fillStyle = '#2b1d1b';
        c.beginPath(); c.ellipse(-3.4 * k, 0, 4.5 * k, 2.9 * k, 0, 0, Math.PI * 2); c.fill();
        c.beginPath(); c.ellipse(4.2 * k, 0, 3.7 * k, 2.6 * k, 0, 0, Math.PI * 2); c.fill();
        c.fillStyle = '#ef4444';
        c.beginPath(); c.arc(7.4 * k, 1.0 * k, 0.35 * k, 0, Math.PI * 2); c.arc(7.4 * k, -1.0 * k, 0.35 * k, 0, Math.PI * 2); c.fill();
    };

    AD.createSpider = function (T, scene, track, quality, ground) {
        if (!T.cloneSkeleton || !T.GLTFLoader || !AD.assets || !AD.assets.fetchBytes || !AD.assets.fetchJson) return null;
        const group = new T.Group(), holder = new T.Group(), standIn = buildStandIn(T);
        group.name = 'spider'; holder.name = 'spider-holder'; holder.visible = false;
        holder.add(standIn); group.add(holder); scene.add(group);
        let disposed = false, failed = 0, loaded = 0, glq = quality, clock = 0, mixerTime = 0, frozen = false;
        let template = null, model = null, mixer = null, actions = null, current = '', clipInfo = null, hasModel = false, last = null;

        const ready = (async () => {
            try {
                const manifest = await AD.assets.fetchJson(PACK + 'manifest.json');
                const entry = manifest && manifest.version === 1 && manifest.spider;
                if (!entry || !/^[a-z_]+\.glb$/.test(entry.file) || !entry.clips) throw new Error('Invalid spider manifest');
                const bytes = await AD.assets.fetchBytes(PACK + entry.file);
                if (disposed) return;
                const gltf = await new T.GLTFLoader().parseAsync(bytes, '');
                template = gltf.scene;
                if (disposed) { AD.disposeGltfTemplate(template); template = null; return; }
                const named = {};
                for (const clip of gltf.animations || []) named[clip.name] = clip;
                for (const name of ['walk', 'idle', 'rear']) if (!named[name] || !(named[name].duration > 0)) throw new Error('Missing clip ' + name);
                let skinned = false;
                template.traverse(o => { if (o.isSkinnedMesh) skinned = true; });
                if (!skinned) throw new Error('Spider has no skin');
                model = T.cloneSkeleton(template);
                model.traverse(o => { if (o.isMesh) { o.frustumCulled = false; o.receiveShadow = false; o.castShadow = !!(glq && glq.casters >= 1); } });
                mixer = new T.AnimationMixer(model);
                actions = { walk: mixer.clipAction(named.walk), idle: mixer.clipAction(named.idle), rear: mixer.clipAction(named.rear) };
                actions.rear.setLoop(T.LoopOnce, 1); actions.rear.clampWhenFinished = true;
                clipInfo = entry.clips;
                actions.idle.play(); current = 'idle'; mixer.update(0.01);
                holder.add(model); standIn.visible = false; hasModel = true; loaded++;
            } catch (_) {
                failed++;
                if (template && !hasModel) { AD.disposeGltfTemplate(template); template = null; }
                model = null; mixer = null; actions = null;
            }
        })();

        function height(sp) {
            const near = AD.sampleTrack(track, sp.x, sp.y);
            const roadZ = track.maxZ ? AD.roadHeight(track, sp.x, sp.y) : 0;
            if (typeof AD.groundHeight !== 'function') return roadZ;
            const k = Math.min(1, Math.max(0, (Math.abs(near.offset) - near.halfWidth) / 4));
            return roadZ + (AD.groundHeight(track, track.biomeId, sp.x, sp.y) - roadZ) * smooth(k);
        }
        function switchTo(name, fade) {
            if (name === current) return;
            const next = actions[name];
            next.enabled = true; next.reset().fadeIn(fade).play();
            actions[current].fadeOut(fade);
            current = name;
        }
        /* Stand-in legs: two rods per leg, from hip to knee to the simulated foot. */
        const UP = new T.Vector3(0, 1, 0), foot = new T.Vector3(), dir = new T.Vector3(), standFeet = [];
        function setRod(mesh, from, to) {
            dir.subVectors(to, from);
            const len = Math.max(1e-3, dir.length());
            mesh.position.addVectors(from, to).multiplyScalar(0.5);
            mesh.quaternion.setFromUnitVectors(UP, dir.multiplyScalar(1 / len));
            mesh.scale.set(1, len, 1);
        }
        function poseStandIn(sp, t) {
            const legs = standIn.userData.legs;
            if (!legs) return;
            const local = typeof AD.spiderFeetLocal === 'function' ? AD.spiderFeetLocal(sp, t, standFeet) : null;
            for (let i = 0; i < legs.length; i++) {
                const leg = legs[i];
                if (local) foot.set(local[i].x, local[i].z, -local[i].y); else foot.copy(leg.rest);
                setRod(leg.upper, leg.hip, leg.knee);
                setRod(leg.lower, leg.knee, foot);
            }
        }

        return {
            ready,
            update(pose, race, dt, reduced) {
                if (disposed) return;
                const sp = race && race.features && race.features.spiders && race.features.spiders[0];
                last = sp || null;
                if (!sp) { holder.visible = false; return; }
                const dx = sp.x - pose.eye[0], dz = sp.y - pose.eye[2];
                holder.visible = Math.hypot(dx, dz) < 700 && !AD.behindView(pose, sp.x, sp.y, 60);
                if (!holder.visible) return;
                holder.position.set(sp.x, height(sp), sp.y);
                holder.rotation.y = -sp.psi;
                frozen = !!reduced;
                const step = !reduced && dt > 0 ? Math.min(dt, 0.05) : 0;
                clock += step;
                if (!hasModel) { poseStandIn(sp, race.time); return; }
                const rearTime = AD.SPIDER_LEGS && AD.SPIDER_LEGS.leg ? AD.SPIDER_LEGS.leg.rear : REAR_TIME;
                const rearing = sp.hitAt >= 0 && race.time - sp.hitAt < rearTime;
                const want = rearing ? 'rear' : sp.state === 'idle' ? 'idle' : 'walk';
                switchTo(want, want === 'rear' ? 0.15 : 0.3);
                if (reduced) {
                    /* No fades under reduced motion: the wanted clip is posed at the simulated instant. */
                    for (const name of ['walk', 'idle', 'rear']) actions[name].setEffectiveWeight(name === want ? 1 : 0);
                    actions[want].play();
                    if (want === 'rear') actions.rear.time = Math.min(1, (race.time - sp.hitAt) / rearTime) * actions.rear.getClip().duration;
                }
                if (want === 'walk') {
                    if (typeof AD.spiderGaitPhase === 'function') {
                        /* The simulation's gait phase drives the clip, so the drawn legs stand where the pillars are. */
                        actions.walk.timeScale = 0;
                        actions.walk.time = AD.spiderGaitPhase(sp, race.time) * actions.walk.getClip().duration;
                    } else {
                        const speed = clipInfo.walk && clipInfo.walk.speed > 0 ? clipInfo.walk.speed : 3;
                        actions.walk.timeScale = sp.state === 'turn' ? 0.5 : Math.max(0.25, sp.speed / speed);
                    }
                }
                if (step > 0) { mixer.update(step); mixerTime += step; } else mixer.update(0);
            },
            setQuality(next) {
                glq = next;
                if (model) model.traverse(o => { if (o.isMesh) o.castShadow = !!(glq && glq.casters >= 1); });
            },
            stats() {
                return { loaded, failed, standIn: !hasModel, clips: actions ? Object.keys(actions).length : 0,
                    state: last ? last.state : 'none', action: current, mixerTime, reduced: frozen };
            },
            dispose() {
                if (disposed) return;
                disposed = true;
                if (mixer) { mixer.stopAllAction(); mixer.uncacheRoot(model); }
                if (model) model.traverse(o => { if (o.isSkinnedMesh) o.skeleton.dispose(); });
                if (template) AD.disposeGltfTemplate(template);
                standIn.traverse(o => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
                group.removeFromParent(); group.clear();
                template = model = mixer = actions = null;
            }
        };
    };
})();
