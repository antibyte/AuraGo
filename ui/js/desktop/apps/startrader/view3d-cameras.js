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
        let dead = null;   // the death shot: { x, y, ev, hd, a, t }
        // the port, gate, field or lair the captain flies to stays in the picture: how far the view is turned towards it and tilted down to it
        const follow = ST.propArt && typeof ST.propArt.follower === 'function' ? ST.propArt.follower() : null;
        let subject = null;
        let landYaw = 0, landTilt = 0, landSide = 0, landBack = 0;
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

        /* Turns the view towards the subject only as far as needed: its bearing stays within "room" of the middle of the picture. While the
           view is turned it stands still under a steering ship (turn: how far the view itself went round in this frame). A subject straight
           behind keeps the side it came from, so the view never swings from one side to the other. */
        function lean(dt, sx, sy, turn) {
            let f = subject && !subject.quiet && mode === 'chase' ? subject : null;
            const place = !!f && (f.kind === 'field' || f.kind === 'lair');
            if (f && !place && Math.hypot(f.x - sx, f.y - sy) < 0.8 * f.r) f = null;        // inside the ring of a gate there is no side to turn to
            let to = 0, down = 0, back = 0;
            if (f) {
                let off = wrap(Math.atan2(f.y - sy, f.x - sx) - yaw);
                if (landSide && Math.abs(off) > 2.4 && Math.sign(off) !== landSide) off += landSide * 2 * Math.PI;
                const cam = K.near.camera;
                const half = Math.atan(Math.tan(cam.fov * DEG / 2) * (cam.aspect || 1.6));
                const room = clamp(half * 0.55, 0.2, 0.5);
                if (Math.abs(off) > room) to = off - Math.sign(off) * room;
                landSide = Math.abs(off) > 0.3 ? Math.sign(off) : 0;
                if (f.r > 200 && !place) down = clamp(Math.atan2(f.r + 60, Math.hypot(f.x - sx, f.y - sy)) - 0.42, 0, 0.3);
                /* a gate stands upright and high: near by the camera steps back and lowers itself until the ring fits */
                if (f.kind === 'gate') { back = 0.5 * clamp(1.5 - (Math.hypot(f.x - sx, f.y - sy) - f.r) / 260, 0, 1); down = -0.2 * back; }
            } else landSide = 0;
            if (landYaw && to) landYaw -= turn;
            const k = !started ? 1 : 1 - Math.exp(-dt / (f ? 0.4 : 0.7));
            /* never faster than the boom can follow: it goes round the ship in an arc, not straight through it */
            const most = started ? 2.1 * dt : 9;
            landYaw = to + wrap(landYaw - to);      // the short way round
            landYaw += clamp((to - landYaw) * k, -most, most);
            landTilt += (down - landTilt) * k;
            landBack += (back - landBack) * k;
            if (Math.abs(landYaw) < 1e-4) landYaw = 0;
        }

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
            const before = yaw;
            if (free) yaw = freeYaw;
            else yaw += wrap(heading - yaw) * (1 - Math.exp(-dt / 0.18));
            lean(dt, sx, sy, wrap(yaw - before));
            const D = (3.3 * r + 22) * (cruise ? 1.25 : 1) * zoom * (1 + landBack);
            const H = 0.32 * D + 6;
            const dist = Math.hypot(D, H);
            const pitch = clamp(Math.atan2(H, D) + offPitch + landTilt, -0.35, 1.45);
            const az = yaw + offYaw + landYaw;
            const cp = Math.cos(pitch);
            // Spring only the boom. A rendered pose can repeat at high refresh rates or
            // while single-stepping. Integrating the stored hull velocity again on those
            // frames would move the camera through the ship even with no displacement.
            abs(-Math.cos(az) * cp * dist, -Math.sin(az) * cp * dist, Math.sin(pitch) * dist, tmp2);
            if (!started) { spPos.copy(tmp2); spVel.set(0, 0, 0); }
            const w = 6;
            let left = Math.min(dt, 0.1);
            while (left > 1e-6) {
                const h = Math.min(left, 1 / 120);
                spVel.x += (w * w * (tmp2.x - spPos.x) - 2 * w * spVel.x) * h;
                spVel.y += (w * w * (tmp2.y - spPos.y) - 2 * w * spVel.y) * h;
                spVel.z += (w * w * (tmp2.z - spPos.z) - 2 * w * spVel.z) * h;
                spPos.x += spVel.x * h; spPos.y += spVel.y * h; spPos.z += spVel.z * h;
                left -= h;
            }
            tgt.pos.set(sx + spPos.x, spPos.y, -sy + spPos.z);
            const ahead = free ? 0 : 2 * r + Math.min(220, 0.35 * speed);
            abs(sx + Math.cos(heading + landYaw) * ahead, sy + Math.sin(heading + landYaw) * ahead, 0, look);
            tgt.roll = reduced() || free ? 0 : -0.35 * (p ? p.bank : 0) * Math.max(0, Math.cos(landYaw));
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
                /* the camera circles the ship, never the body: a planet dock is thousands of units across */
                const a = s.a0 + (s.kind === 'launch' ? 45 * DEG * smooth(k) : 0.25 * s.t);
                const cr = Math.cos(s.elev);
                abs(px + Math.cos(a) * s.R * cr, py + Math.sin(a) * s.R * cr, Math.sin(s.elev) * s.R, tgt.pos);
                /* arriving, the view leans towards a station so ship and station stay in one picture */
                const b = bodyOf(s.body);
                const lean = b && b.r <= 400 ? (s.kind === 'launch' ? 0.2 : 0.4) : 0;
                abs(px + (b ? b.x - px : 0) * lean, py + (b ? b.y - py : 0) * lean, 0, look);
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

        /* The death shot looks at wreck and escape capsule from a three-quarter angle: ahead of the capsule and to its side,
           a little above, widening as the capsule pulls away (ST.propArt.capsule gives its path, the same for both views). */
        function deathPose(dt) {
            const d = dead;
            d.t += dt;
            const P = ST.propArt;
            const span = P && P.CAPSULE_SECONDS > 0 ? P.CAPSULE_SECONDS : 1.5;
            const k = clamp(d.t / span, 0, 1);
            let fx = d.x, fy = d.y;
            const c = P && typeof P.capsule === 'function' ? P.capsule(d.ev, Math.min(d.t, span)) : null;
            if (c) { fx = (d.x + c.x) / 2; fy = (d.y + c.y) / 2; }
            const az = d.a + 0.95 + (reduced() ? 0 : 0.1 * d.t);
            const el = 0.3;
            /* wreck and capsule stay in the picture together: the distance follows how far apart they are */
            const sep = c ? Math.hypot(c.x - d.x, c.y - d.y) : 0;
            const want = Math.max(34, 0.95 * sep + 22);
            d.D = d.D > 0 ? d.D + (want - d.D) * Math.min(1, 4 * dt) : want;
            const D = d.D;
            const ce = Math.cos(el);
            abs(fx + Math.cos(az) * ce * D, fy + Math.sin(az) * ce * D, Math.sin(el) * D, tgt.pos);
            abs(fx, fy, 0, look);
            tgt.roll = 0;
            aim(tgt.pos, look, 0, tgt.q);
        }
        function deathBegin(ev) {
            if (disposed || !ev || !(Number.isFinite(ev.x) && Number.isFinite(ev.y))) return;
            settle();
            shot = null;
            const vx = Number.isFinite(ev.vx) ? ev.vx : 0, vy = Number.isFinite(ev.vy) ? ev.vy : 0;
            /* the wreck's heading is the ship's own; without it the last velocity, then +x */
            const hd = Number.isFinite(ev.heading) ? ev.heading : Math.hypot(vx, vy) > 1e-6 ? Math.atan2(vy, vx) : 0;
            const cp = ST.propArt && typeof ST.propArt.capsule === 'function' ? ST.propArt.capsule(ev, 0) : null;
            dead = { x: ev.x, y: ev.y, ev: ev, hd: hd, a: cp ? cp.angle : hd, t: 0 };
            mode = 'death';
            beginTransition(0.9);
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
            dead = null;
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
                    const pr = p ? p.r : 12;
                    /* the ship in front, the station or planet looming behind it: the camera stands on the far side of the ship */
                    shot.R = clamp((m === 'launch' ? 7 : 8) * pr + 50, 100, 200);
                    /* arriving at a station: stand far enough back that ship and station fit in one picture */
                    if (m === 'dock' && b && b.r <= 400) shot.R = clamp(0.3 * Math.hypot(b.x - px, b.y - py) + 80, shot.R, 340);
                    shot.elev = (m === 'launch' ? 17 : 20) * DEG;
                    const away = b ? Math.atan2(py - b.y, px - b.x) : (p ? p.heading : 0) + Math.PI;
                    shot.a0 = away + (m === 'launch' ? 0.6 : 0.7);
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
            subject = follow ? follow(sim, frame && frame.world, K.time) : null;
            if (shot && shot.kind === 'launch' && sim && sim.janus && sim.janus.active && p) {
                // Let the pilot see the first gate before crossing it at full thrust.
                shot = trans = null;
                mode = 'chase';
                yaw = p.heading;
                started = false;
                settle();
            }
            if (waiter && !shot) { waiter.t += dt; if (waiter.t >= waiter.dur) settle(); }
            if (mode === 'chase' || mode === 'free') {
                idle += dt;
                if (mode === 'chase' && idle > 1.5 && dragId === null) {
                    const k = 1 - Math.exp(-dt / 0.27);
                    offYaw -= offYaw * k; offPitch -= offPitch * k;
                    zoom += (1 - zoom) * k;
                }
                chasePose(dt, p, mode === 'free');
            } else if (mode === 'death' && dead) {
                deathPose(dt);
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
            const pilot = sim && sim.ents && sim.ents[0];
            const boost = pilot && pilot.ctl && pilot.ctl.boost && pilot.ctl.thrust > 0;
            const speed = p && pilot && pilot.stats ? Math.hypot(p.vx, p.vy) / pilot.stats.speed : 0;
            const widen = cruise ? CRUISE_FOV - BASE_FOV : Math.min(7, 3 * speed * speed + (boost ? 3 : 0));
            const fovT = !reduced() && !shot && mode === 'chase' ? BASE_FOV + widen : BASE_FOV;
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
            started = false; trans = null; shot = null; dead = null; mode = 'chase';
            offYaw = 0; offPitch = 0; zoom = 1; idle = 0;
            landYaw = landTilt = landSide = landBack = 0; subject = null;
            settle();
        }
        function zoomBy(f) { zoom = clamp(zoom * f, 0.5, 3); idle = 0; }
        function resetOffsets() { offYaw = 0; offPitch = 0; zoom = 1; idle = 0; }

        return {
            set, update, attach, detach, setTier() {}, dispose, snap, zoomBy, resetOffsets, death: deathBegin,
            shake(amount) { if (!reduced()) shake = Math.min(8, shake + Math.max(0, Number(amount) || 0)); },
            port() { return follow ? follow.port : null; },      // what the landing prompt speaks of, for the marker at the edge
            state() { return { mode, fov, shot: shot ? shot.kind : null, turned: landYaw }; }
        };
    }

    ST.view3dParts.cameras = { create };
})(typeof window !== 'undefined' ? window : globalThis);
