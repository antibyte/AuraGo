/* StarTrader view3d-cameras: chase, free look, orbit and cinematic shots with smooth transitions and shake. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};
    ST.view3dParts = ST.view3dParts || {};

    const SHOT_SECONDS = { launch: 4.0, dock: 3.0, jumpout: 2.0, jumpin: 2.0 };
    const BASE_FOV = 55;
    const CRUISE_FOV = 63;
    const DEG = Math.PI / 180;

    function T3() { return root.AuraDriftThree || null; }

    function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
    function smooth(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }
    function wrap(a) {
        while (a > Math.PI) a -= Math.PI * 2;
        while (a <= -Math.PI) a += Math.PI * 2;
        return a;
    }
    function wobble(t, k) {
        return (Math.sin(t + k) + 0.5 * Math.sin(t * 2.3 + k * 1.7) + 0.25 * Math.sin(t * 4.1 + k * 2.9)) / 1.75;
    }

    function create(K) {
        const T = K.T || T3();
        const eye = new T.Vector3();
        const look = new T.Vector3();
        const up = new T.Vector3(0, 1, 0);
        const lookM = new T.Matrix4();
        const rollQ = new T.Quaternion();
        const Z_AXIS = new T.Vector3(0, 0, 1);
        const cur = { pos: new T.Vector3(0, 40, 90), q: new T.Quaternion() };
        const out = { pos: new T.Vector3(), q: new T.Quaternion() };
        const tgt = { pos: new T.Vector3(), q: new T.Quaternion(), roll: 0 };
        const keep = { pos: new T.Vector3(), q: new T.Quaternion() };
        const playerScratch = { id: 0, x: 0, y: 0, heading: 0, r: 0, bank: 0, vx: 0, vy: 0, cruise: false };
        const from = { pos: new T.Vector3(), q: new T.Quaternion() };
        const spPos = new T.Vector3();
        const spVel = new T.Vector3();
        const tmp = new T.Vector3();
        const tmp2 = new T.Vector3();

        let mode = 'chase';
        let shot = null;
        let trans = null;
        let waiter = null;
        let started = false;
        let disposed = false;
        let canvas = null;
        let abort = null;
        let yaw = 0;
        let freeYaw = 0;
        let offYaw = 0;
        let offPitch = 0;
        let zoom = 1;
        let idle = 0;
        let fov = BASE_FOV;
        let nearR = -1;
        let shake = 0;
        let orbit = { id: null, angle: 0, radius: 120, elev: 18 * DEG };
        let dragId = null;
        let lastX = 0, lastY = 0;

        function reduced() { return !!K.opts.reducedMotion; }

        /* ---- subjects ---- */
        function playerOf(sim) {
            if (!sim) return null;
            const id = sim.playerId || 1;
            const p = K.entPos(id);
            if (!p) return null;
            let ent = null;
            if (sim.ents) for (const e of sim.ents) if (e.id === id) { ent = e; break; }
            const o = playerScratch;
            o.id = id; o.x = p.x; o.y = p.y; o.heading = p.heading; o.r = p.r; o.bank = p.bank || 0;
            o.vx = ent ? ent.vx || 0 : 0; o.vy = ent ? ent.vy || 0 : 0; o.cruise = !!sim.cruise;
            return o;
        }
        function bodyOf(id) {
            if (id === undefined || id === null) return null;
            if (K.bodyPos) return K.bodyPos(id);
            return null;
        }
        function nearestBody(sim, x, y) {
            let best = null, bd = Infinity;
            for (const b of sim && sim.bodies ? sim.bodies : []) {
                if (b.kind === 'star') continue;
                const d = Math.hypot(b.x - x, b.y - y);
                if (d < bd) { bd = d; best = b; }
            }
            return best;
        }
        function abs(x, y, h, v) { return v.set(x, h, -y); }

        /* ---- poses ---- */
        function aim(pos, target, roll, q) {
            tmp.copy(target).sub(pos);
            if (tmp.lengthSq() < 1e-6) tmp.set(0, 0, -1);
            lookM.lookAt(eye.set(0, 0, 0), tmp, up);
            q.setFromRotationMatrix(lookM);
            if (roll) q.multiply(rollQ.setFromAxisAngle(Z_AXIS, roll));
        }
        function chasePose(dt, p, free) {
            const r = p ? p.r : 12;
            const sx = p ? p.x : K.origin.x, sy = p ? p.y : K.origin.y;
            const heading = p ? p.heading : 0;
            const speed = p ? Math.hypot(p.vx, p.vy) : 0;
            const cruise = p ? p.cruise : false;
            if (free) yaw = freeYaw;
            else yaw += wrap(heading - yaw) * (1 - Math.exp(-dt / 0.18));
            const D = (4.5 * r + 32) * (cruise ? 1.25 : 1) * zoom;
            const H = 0.32 * D + 6;
            const dist = Math.hypot(D, H);
            const pitch = clamp(Math.atan2(H, D) + offPitch, -0.35, 1.45);
            const az = yaw + offYaw;
            const cp = Math.cos(pitch);
            abs(sx - Math.cos(az) * cp * dist, sy - Math.sin(az) * cp * dist, Math.sin(pitch) * dist, tmp2);
            if (!started || spPos.distanceTo(tmp2) > 3000) { spPos.copy(tmp2); spVel.set(0, 0, 0); }
            const tvx = p ? p.vx : 0, tvz = p ? -p.vy : 0;
            const w = 6;
            let left = Math.min(dt, 0.1);
            while (left > 1e-6) {
                const h = Math.min(left, 1 / 120);
                spVel.x += (w * w * (tmp2.x - spPos.x) + 2 * w * (tvx - spVel.x)) * h;
                spVel.y += (w * w * (tmp2.y - spPos.y) + 2 * w * (0 - spVel.y)) * h;
                spVel.z += (w * w * (tmp2.z - spPos.z) + 2 * w * (tvz - spVel.z)) * h;
                spPos.x += spVel.x * h; spPos.y += spVel.y * h; spPos.z += spVel.z * h;
                left -= h;
            }
            tgt.pos.copy(spPos);
            const ahead = free ? 0 : 2 * r + Math.min(220, 0.35 * speed);
            abs(sx + Math.cos(heading) * ahead, sy + Math.sin(heading) * ahead, 0, look);
            tgt.roll = reduced() || free ? 0 : -0.35 * (p ? p.bank : 0);
            aim(tgt.pos, look, tgt.roll, tgt.q);
        }
        function orbitPose(dt, target) {
            const t = target;
            orbit.angle += 0.25 * dt;
            const cr = Math.cos(orbit.elev);
            abs(t.x + Math.cos(orbit.angle) * orbit.radius * cr, t.y + Math.sin(orbit.angle) * orbit.radius * cr, Math.sin(orbit.elev) * orbit.radius, tgt.pos);
            abs(t.x, t.y, 0, look);
            tgt.roll = 0;
            aim(tgt.pos, look, 0, tgt.q);
        }
        function orbitTarget(frame) {
            if (orbit.kind === 'ent') { const p = K.entPos(orbit.id); return p ? { x: p.x, y: p.y, r: p.r } : null; }
            const b = bodyOf(orbit.id);
            return b ? { x: b.x, y: b.y, r: b.r } : null;
        }
        function shotPose(dt, p) {
            const s = shot;
            s.t += dt;
            const k = clamp(s.t / s.dur, 0, 1);
            const px = p ? p.x : K.origin.x, py = p ? p.y : K.origin.y;
            tgt.roll = 0;
            if (s.kind === 'launch' || s.kind === 'dock') {
                const b = bodyOf(s.body);
                if (!b) { abs(px + s.fx, py + s.fy, s.fh, tgt.pos); }
                else {
                    const a = s.a0 + (s.kind === 'launch' ? 80 * DEG * smooth(k) : 0.25 * s.t);
                    const cr = Math.cos(s.elev);
                    abs(b.x + Math.cos(a) * s.R * cr, b.y + Math.sin(a) * s.R * cr, Math.sin(s.elev) * s.R, tgt.pos);
                }
                abs(px, py, 0, look);
            } else if (s.kind === 'jumpout') {
                abs(s.fx, s.fy, s.fh, tgt.pos);
                abs(px, py, 0, look);
            } else {
                const h0 = p ? p.heading : s.heading;
                const r = p ? p.r : 12;
                const side = 30 * DEG;
                const dx = Math.cos(h0) * Math.cos(side) - Math.sin(h0) * Math.sin(side);
                const dy = Math.sin(h0) * Math.cos(side) + Math.cos(h0) * Math.sin(side);
                abs(px + dx * 10 * r, py + dy * 10 * r, 0.9 * r, tgt.pos);
                abs(px, py, 0, look);
            }
            aim(tgt.pos, look, 0, tgt.q);
            return k >= 1;
        }

        /* ---- control ---- */
        function settle() {
            if (waiter) { const w = waiter; waiter = null; w.res(); }
        }
        function beginTransition(dur) {
            from.pos.copy(cur.pos); from.q.copy(cur.q);
            trans = { t: 0, dur: reduced() ? Math.min(dur, 0.35) : dur };
        }
        function wait(dur) {
            return new Promise((res) => { waiter = { res, t: 0, dur }; });
        }

        function set(m, o) {
            if (disposed) return Promise.resolve();
            o = o || {};
            settle();
            const sim = K.sim || null;
            const p = playerOf(sim);
            shot = null;
            if (SHOT_SECONDS[m]) {
                if (reduced()) {
                    mode = 'chase';
                    beginTransition(0.35);
                    return wait(0.35);
                }
                const dur = o.duration > 0 ? o.duration : SHOT_SECONDS[m];
                const px = p ? p.x : K.origin.x, py = p ? p.y : K.origin.y;
                shot = { kind: m, t: 0, dur, body: o.target, a0: 0, R: 200, elev: 14 * DEG, fx: 0, fy: 0, fh: 0, heading: p ? p.heading : 0 };
                if (m === 'launch' || m === 'dock') {
                    let b = bodyOf(o.target);
                    if (!b && sim) { b = nearestBody(sim, px, py); if (b) shot.body = b.id; }
                    if (b) {
                        const ang = Math.atan2(py - b.y, px - b.x);
                        const d = Math.hypot(px - b.x, py - b.y);
                        shot.a0 = m === 'launch' ? ang + 150 * DEG : ang + 0.6;
                        shot.R = m === 'launch' ? Math.max(1.8 * b.r, d * 1.6, 160) : 1.6 * b.r;
                        shot.elev = (m === 'launch' ? 14 : 18) * DEG;
                    }
                    shot.fx = -80; shot.fy = 40; shot.fh = 60;
                } else if (m === 'jumpout') {
                    shot.fx = cur.pos.x; shot.fy = -cur.pos.z; shot.fh = cur.pos.y;
                }
                mode = m;
                beginTransition(1.2);
                return wait(dur);
            }
            if (m === 'orbit') {
                const id = o.target;
                const isEnt = typeof id === 'number';
                orbit = { id, kind: isEnt ? 'ent' : 'body', angle: 0, radius: 120, elev: 18 * DEG };
                const t = orbitTarget();
                if (t) {
                    orbit.radius = isEnt ? Math.max(8 * t.r, 120) : 2.4 * t.r;
                    orbit.angle = Math.atan2(-cur.pos.z - t.y, cur.pos.x - t.x);
                } else if (p) {
                    orbit = { id: p.id, kind: 'ent', angle: 0, radius: Math.max(8 * p.r, 120), elev: 18 * DEG };
                }
                mode = 'orbit';
                beginTransition(1.2);
                return o.duration > 0 ? wait(o.duration) : Promise.resolve();
            }
            if (m === 'free') {
                if (mode !== 'free') { freeYaw = yaw; }
                mode = 'free';
                beginTransition(0.6);
                return Promise.resolve();
            }
            mode = 'chase';
            if (!started) return Promise.resolve();
            beginTransition(1.2);
            return wait(trans.dur);
        }

        function update(frame) {
            if (disposed) return;
            const dt = K.dt;
            const sim = frame && frame.sim ? frame.sim : K.sim;
            const p = playerOf(sim);
            if (waiter && !shot) { waiter.t += dt; if (waiter.t >= waiter.dur) settle(); }
            if (mode === 'chase' || mode === 'free') {
                idle += dt;
                if (mode === 'chase' && idle > 1.5 && dragId === null) {
                    const k = 1 - Math.exp(-dt / 0.27);
                    offYaw -= offYaw * k; offPitch -= offPitch * k;
                    zoom += (1 - zoom) * k;
                }
                chasePose(dt, p, mode === 'free');
            } else if (mode === 'orbit') {
                const t = orbitTarget();
                if (t) orbitPose(dt, t); else chasePose(dt, p, false);
            } else if (shot) {
                chasePose(dt, p, false);
                keep.pos.copy(tgt.pos); keep.q.copy(tgt.q);
                const done = shotPose(dt, p);
                if (waiter) waiter.t = shot.t;
                if (done) {
                    mode = 'chase';
                    shot = null;
                    from.pos.copy(cur.pos); from.q.copy(cur.q);
                    trans = { t: 0, dur: reduced() ? 0.35 : 1.2 };
                    tgt.pos.copy(keep.pos); tgt.q.copy(keep.q);
                    settle();
                }
            }
            started = true;
            if (trans) {
                trans.t += dt;
                const e = smooth(trans.t / trans.dur);
                out.pos.copy(from.pos).lerp(tgt.pos, e);
                out.q.copy(from.q).slerp(tgt.q, e);
                if (trans.t >= trans.dur) trans = null;
            } else {
                out.pos.copy(tgt.pos); out.q.copy(tgt.q);
            }
            cur.pos.copy(out.pos); cur.q.copy(out.q);

            /* shake */
            let sx = 0, sy = 0, sz = 0;
            if (shake > 0.01 && !reduced()) {
                const t = K.time * 25;
                sx = shake * wobble(t, 0); sy = shake * wobble(t, 11); sz = shake * wobble(t, 23);
            }
            shake *= Math.exp(-dt / 0.4);
            if (reduced()) shake = 0;

            /* fov */
            const cruise = !!(p && p.cruise);
            const fovT = cruise && !reduced() && !shot ? CRUISE_FOV : BASE_FOV;
            fov += (fovT - fov) * (1 - Math.exp(-dt / 0.4));
            if (reduced()) fov = BASE_FOV;
            const r = p ? p.r : 12;
            const near = clamp(0.05 * r, 0.3, 3);

            const near3 = K.near.camera, far3 = K.far.camera;
            near3.position.set(cur.pos.x - K.origin.x + sx, cur.pos.y + sy, cur.pos.z + K.origin.y + sz);
            far3.position.copy(near3.position);
            near3.quaternion.copy(cur.q);
            far3.quaternion.copy(cur.q);
            let dirty = false;
            if (Math.abs(near3.fov - fov) > 1e-3 || Math.abs(far3.fov - fov) > 1e-3) { near3.fov = fov; far3.fov = fov; dirty = true; }
            if (near !== nearR) { nearR = near; near3.near = near; dirty = true; }
            if (dirty) { near3.updateProjectionMatrix(); far3.updateProjectionMatrix(); }
            near3.updateMatrixWorld(true);
            far3.updateMatrixWorld(true);
        }

        /* ---- pointer ---- */
        function attach(el) {
            detach();
            if (!el || typeof el.addEventListener !== 'function') return;
            canvas = el;
            abort = typeof AbortController === 'function' ? new AbortController() : null;
            const opt = abort ? { signal: abort.signal } : undefined;
            el.addEventListener('contextmenu', (ev) => ev.preventDefault(), opt);
            el.addEventListener('pointerdown', (ev) => {
                const free = mode === 'free';
                if (!(ev.button === 2 || (ev.button === 0 && free)) || (mode !== 'chase' && !free)) return;
                dragId = ev.pointerId; lastX = ev.clientX; lastY = ev.clientY; idle = 0;
                try { el.setPointerCapture(ev.pointerId); } catch (_) { /* synthetic pointers have no capture */ }
                ev.preventDefault();
            }, opt);
            el.addEventListener('pointermove', (ev) => {
                if (dragId === null || ev.pointerId !== dragId) return;
                offYaw -= (ev.clientX - lastX) * 0.005;
                offPitch = clamp(offPitch + (ev.clientY - lastY) * 0.005, -0.35, 1.2);
                lastX = ev.clientX; lastY = ev.clientY; idle = 0;
            }, opt);
            const end = (ev) => {
                if (dragId === null || ev.pointerId !== dragId) return;
                dragId = null; idle = 0;
                try { el.releasePointerCapture(ev.pointerId); } catch (_) { /* already released */ }
            };
            el.addEventListener('pointerup', end, opt);
            el.addEventListener('pointercancel', end, opt);
            el.addEventListener('wheel', (ev) => {
                if (mode !== 'chase' && mode !== 'free') return;
                zoom = clamp(zoom * (ev.deltaY > 0 ? 1.1 : 1 / 1.1), 0.5, 3);
                idle = 0;
                ev.preventDefault();
            }, abort ? { signal: abort.signal, passive: false } : { passive: false });
        }
        function detach() {
            if (abort) abort.abort();
            abort = null;
            dragId = null;
            canvas = null;
        }
        function dispose() {
            if (disposed) return;
            disposed = true;
            detach();
            settle();
        }

        function snap() {
            started = false; trans = null; shot = null; mode = 'chase';
            offYaw = 0; offPitch = 0; zoom = 1; idle = 0;
            settle();
        }
        function zoomBy(f) { zoom = clamp(zoom * f, 0.5, 3); idle = 0; }
        function resetOffsets() { offYaw = 0; offPitch = 0; zoom = 1; idle = 0; }

        return {
            set, update, attach, detach, setTier() {}, dispose, snap, zoomBy, resetOffsets,
            shake(amount) { if (!reduced()) shake = Math.min(8, shake + Math.max(0, Number(amount) || 0)); },
            state() { return { mode, fov, shot: shot ? shot.kind : null }; }
        };
    }

    ST.view3dParts.cameras = { create };
})(typeof window !== 'undefined' ? window : globalThis);
