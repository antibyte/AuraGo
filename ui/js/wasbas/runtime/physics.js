// WasBas physics module wb_phys (P6 Part 0 §5.2). Loaded after gfx3d.js and physics-tools.js: the original imports of
// module "wb_phys", the 3D extensions and host.phys. Every mode records the bodies. The model mode
// (host.g3dModel, Part 0 §6.3) stores velocities and never simulates. The real mode runs the Rapier world of Part 0
// §8.1 (createSim, globalThis.WasBasRapier): colliders from the entity geometry, a fixed 1/60 s step, the dynamic
// poses copied to their entities and the contact starts of the last PhysicsStep.
(function () {
  'use strict';

  const R = (globalThis.WasBasRuntime = globalThis.WasBasRuntime || {});
  R.modules = R.modules || {};

  const KINDS = new Set(['dynamic', 'static', 'kinematic']);
  const SHAPES = new Set(['auto', 'box', 'sphere', 'capsule', 'cylinder', 'cone', 'hull', 'mesh']);
  const SHAPED = new Set(['mesh', 'built', 'model']);

  function hasBodyGeometry(g, rec) {
    if (rec.kind !== 'pivot') return SHAPED.has(rec.kind);
    return rec.obj.children.some(o => {
      const child = g.entities.get(g.handleOf.get(o));
      return child && hasBodyGeometry(g, child);
    });
  }

  function fail(n, stmt) {
    throw new R.WasBasRuntimeError(n, stmt);
  }

  // Rapier bridge (Part 0 §8.1, Part D1). The comments cite node_modules/@dimforge/rapier3d-compat 0.21.0:
  // dist/pipeline/world.d.ts, dist/pipeline/event_queue.d.ts, dist/dynamics/rigid_body.d.ts and
  // dist/geometry/collider.d.ts. STEP is the fixed step; a PhysicsStep runs at most STEPS_MAX of them and drops a
  // larger backlog (change request D5). MIN_HALF keeps a flat entity such as CreatePlane a 1 cm slab.
  const STEP = 1 / 60;
  const STEP_EPS = 1e-9;
  const STEPS_MAX = 5;
  const COLLISIONS_MAX = 64;
  const MIN_HALF = 0.005;

  // live is the simulation of the current run. A page or a Node process runs one program at a time, so a new
  // simulation first frees the world of the previous run (change request D2).
  let live = null;

  // Auto and pivot bodies include attached parts. Explicit shapes on meshes
  // retain the original boundary between the model and program-added children.
  function shapeMeshes(g, rec, group) {
    if (!group && rec.kind !== 'model') return rec.obj.isMesh ? [rec.obj] : [];
    const out = [];
    const walk = function (o) {
      const h = g.handleOf.get(o);
      const other = o !== rec.obj && h !== undefined ? g.entities.get(h) : undefined;
      if (other && other.kind !== 'child' && !(group && (SHAPED.has(other.kind) || other.kind === 'pivot'))) return;
      if (o.isMesh) out.push(o);
      for (const c of o.children) walk(c);
    };
    walk(rec.obj);
    return out;
  }

  // bodyGeometry returns rec's vertices in its body's frame as {pos: [x, y, z, ...], idx: [i, j, k, ...]}, or null
  // without any: each mesh's vertices through the local matrices below the entity, times the entity's scale. A body
  // belongs to a top-level entity (add_body), so that scale is its world scale (Part 0 §8.1). g.flush() first
  // rebuilds a dirty built mesh (contract B.2).
  function bodyGeometry(g, rec, shape) {
    const THREE = g.three;
    const root = rec.obj;
    g.flush();
    root.updateWorldMatrix(false, true);
    const m = new THREE.Matrix4();
    const v = new THREE.Vector3();
    const s = root.scale;
    const pos = [];
    const idx = [];
    for (const mesh of shapeMeshes(g, rec, shape === 'auto' || rec.kind === 'pivot')) {
      const attr = mesh.geometry ? mesh.geometry.getAttribute('position') : undefined;
      if (!attr || attr.count === 0) continue;
      m.identity();
      for (let o = mesh; o !== root; o = o.parent) m.premultiply(o.matrix);
      const base = pos.length / 3;
      for (let i = 0; i < attr.count; i++) {
        v.fromBufferAttribute(attr, i).applyMatrix4(m);
        pos.push(v.x * s.x, v.y * s.y, v.z * s.z);
      }
      if (shape !== 'mesh') continue;
      const index = mesh.geometry.index;
      const n = index ? index.count : attr.count;
      for (let k = 0; k < n; k++) idx.push(base + (index ? index.getX(k) : k));
    }
    return pos.length > 0 ? { pos: pos, idx: idx } : null;
  }

  // colliderDesc returns the ColliderDesc of shape for geo (Part 0 §8.1), or null when geo cannot make one. The
  // primitive shapes use the bounding box and sit at its centre; a capsule whose Y half extent is not above its radius
  // becomes a ball of that radius.
  function colliderDesc(RAPIER, shape, geo) {
    const p = geo.pos;
    if (shape === 'hull') return p.length >= 12 ? RAPIER.ColliderDesc.convexHull(new Float32Array(p)) : null; // collider.d.ts:824
    if (shape === 'mesh') {
      const n = geo.idx.length - (geo.idx.length % 3);
      return n >= 3 ? RAPIER.ColliderDesc.trimesh(new Float32Array(p), Uint32Array.from(geo.idx.slice(0, n))) : null; // collider.d.ts:760
    }
    let x0 = Infinity;
    let y0 = Infinity;
    let z0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    let z1 = -Infinity;
    for (let i = 0; i < p.length; i += 3) {
      x0 = Math.min(x0, p[i]);
      x1 = Math.max(x1, p[i]);
      y0 = Math.min(y0, p[i + 1]);
      y1 = Math.max(y1, p[i + 1]);
      z0 = Math.min(z0, p[i + 2]);
      z1 = Math.max(z1, p[i + 2]);
    }
    if (!Number.isFinite(x0 + x1 + y0 + y1 + z0 + z1)) return null;
    if (shape === 'auto') {
      if (Math.min(x1-x0,y1-y0,z1-z0) > 2*MIN_HALF && p.length >= 12) {
        const hull = RAPIER.ColliderDesc.convexHull(new Float32Array(p));
        if (hull) return hull;
      }
      shape = 'box';
    }
    const hx = Math.max((x1 - x0) / 2, MIN_HALF);
    const hy = Math.max((y1 - y0) / 2, MIN_HALF);
    const hz = Math.max((z1 - z0) / 2, MIN_HALF);
    const r = Math.max(hx, hz);
    let desc;
    if (shape === 'box') desc = RAPIER.ColliderDesc.cuboid(hx, hy, hz); // collider.d.ts:768
    else if (shape === 'sphere') desc = RAPIER.ColliderDesc.ball(Math.max(hx, hy, hz)); // collider.d.ts:700
    else if (shape === 'capsule') desc = hy > r ? RAPIER.ColliderDesc.capsule(hy - r, r) : RAPIER.ColliderDesc.ball(r); // collider.d.ts:707
    else if (shape === 'cylinder') desc = RAPIER.ColliderDesc.cylinder(hy, r); // collider.d.ts:794
    else desc = RAPIER.ColliderDesc.cone(hy, r); // collider.d.ts:809
    return desc.setTranslation((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); // collider.d.ts:875
  }

  // createSim returns the Rapier simulation of host.phys p (contract B.6, Part 0 §8.1): one World per run with p's
  // gravity, a rigid body and one collider per AddBody, a fixed 1/60 s step, the dynamic poses copied to their
  // entities and the contact starts of the last PhysicsStep in p.collisions. installPhysics never calls it in the
  // model mode.
  function createSim(host, p) {
    const RAPIER = globalThis.WasBasRapier;
    if (!RAPIER || typeof RAPIER.World !== 'function') throw new Error('wasbas: WasBasRapier is not loaded');
    if (live) live.dispose();
    const pg = p.gravity;
    const start = Number.isFinite(pg.x + pg.y + pg.z) ? { x: pg.x, y: pg.y, z: pg.z } : { x: 0, y: -9.81, z: 0 };
    const world = new RAPIER.World(start); // world.d.ts:44
    world.timestep = STEP; // world.d.ts:106
    const queue = new RAPIER.EventQueue(true); // event_queue.d.ts:75
    const byCollider = new Map(); // collider handle (collider.d.ts:117) -> body
    const byRigid = new Map(); // rigid-body handle (rigid_body.d.ts:52) -> body
    const dynamic = new Set();
    const kinematic = new Set();
    const tv = { x: 0, y: 0, z: 0 };
    const tq = { x: 0, y: 0, z: 0, w: 1 };
    let acc = 0;
    let stamp = 0;
    let dead = false;

    // pose reads obj's world position and orientation into tv and tq: a top-level entity's own fields, else its
    // decomposed world matrix (g.pose). It returns false when a value is not finite.
    function pose(obj) {
      const g = host.g3d;
      if (obj.parent === g.scene) {
        tv.x = obj.position.x;
        tv.y = obj.position.y;
        tv.z = obj.position.z;
        tq.x = obj.quaternion.x;
        tq.y = obj.quaternion.y;
        tq.z = obj.quaternion.z;
        tq.w = obj.quaternion.w;
      } else {
        const w = g.pose(obj);
        tv.x = w.position[0];
        tv.y = w.position[1];
        tv.z = w.position[2];
        tq.x = w.quaternion[0];
        tq.y = w.quaternion[1];
        tq.z = w.quaternion[2];
        tq.w = w.quaternion[3];
      }
      return Number.isFinite(tv.x + tv.y + tv.z + tq.x + tq.y + tq.z + tq.w);
    }

    // keep stores b's linear velocity before the coming world step, for CollisionSpeed (change request D1).
    function keep(b) {
      const v = b.rb.linvel(tv); // rigid_body.d.ts:299
      b.pvx = v.x;
      b.pvy = v.y;
      b.pvz = v.z;
      b.pstamp = stamp;
    }

    function keepActive(rb) {
      const b = byRigid.get(rb.handle);
      if (b) keep(b);
    }

    // closing is |v_a - v_b| before the step that reported the contact; a body not kept for that step (fixed, or
    // asleep before it) was at rest.
    function closing(a, b) {
      const dx = (a.pstamp === stamp ? a.pvx : 0) - (b.pstamp === stamp ? b.pvx : 0);
      const dy = (a.pstamp === stamp ? a.pvy : 0) - (b.pstamp === stamp ? b.pvy : 0);
      const dz = (a.pstamp === stamp ? a.pvz : 0) - (b.pstamp === stamp ? b.pvz : 0);
      return Math.sqrt(dx * dx + dy * dy + dz * dz);
    }

    // onCollision keeps the first COLLISIONS_MAX contact starts in Rapier's drain order; contact stops are dropped.
    function onCollision(h1, h2, started) {
      if (!started || p.collisions.length >= COLLISIONS_MAX) return;
      const a = byCollider.get(h1);
      const b = byCollider.get(h2);
      if (a && b) p.collisions.push({ a: a.h, b: b.h, speed: closing(a, b) });
    }

    // copyPose writes a dynamic body's pose to its entity while the entity is top-level; a body that stays asleep is
    // written once.
    function copyPose(b) {
      const obj = b.rec.obj;
      if (obj.parent !== host.g3d.scene) return;
      const asleep = b.rb.isSleeping(); // rigid_body.d.ts:438
      if (asleep && b.rested) return;
      b.rested = asleep;
      const t = b.rb.translation(tv); // rigid_body.d.ts:193
      obj.position.set(t.x, t.y, t.z);
      const q = b.rb.rotation(tq); // rigid_body.d.ts:200
      obj.quaternion.set(q.x, q.y, q.z, q.w);
    }

    const sim = {
      world, byCollider, engine: RAPIER,
      // add makes b's rigid body and collider from rec at its current pose. An entity without usable geometry raises
      // 5 (Part 0 §5.2 row 177, real-only).
      add: function (rec, b, stmt) {
        if (dead) return;
        const geo = bodyGeometry(host.g3d, rec, b.shape);
        let shape = b.shape;
        if (shape === 'auto' && rec.kind === 'mesh' && !rec.obj.children.length) {
          const primitive = rec.obj.geometry.type;
          if (primitive === 'BoxGeometry' || primitive === 'PlaneGeometry') shape = 'box';
          const scale = rec.obj.scale;
          if (Math.abs(scale.x) === Math.abs(scale.z)) {
            if (primitive === 'SphereGeometry' && Math.abs(scale.x) === Math.abs(scale.y)) shape = 'sphere';
            if (primitive === 'CylinderGeometry') shape = 'cylinder';
            if (primitive === 'ConeGeometry' && scale.y > 0) shape = 'cone';
          }
        }
        const desc = geo ? colliderDesc(RAPIER, shape, geo) : null;
        if (!desc) fail(5, stmt);
        desc.setFriction(b.friction).setRestitution(b.bounce); // collider.d.ts:954, :946
        desc.setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS); // collider.d.ts:1003, event_queue.d.ts:13
        if (b.kind === 'dynamic') desc.setMass(b.mass); // collider.d.ts:924
        let bodyDesc;
        if (b.kind === 'dynamic') bodyDesc = RAPIER.RigidBodyDesc.dynamic(); // rigid_body.d.ts:622
        else if (b.kind === 'kinematic') bodyDesc = RAPIER.RigidBodyDesc.kinematicPositionBased(); // rigid_body.d.ts:626
        else bodyDesc = RAPIER.RigidBodyDesc.fixed(); // rigid_body.d.ts:634
        if (pose(rec.obj)) bodyDesc.setTranslation(tv.x, tv.y, tv.z).setRotation(tq); // rigid_body.d.ts:689, :695
        bodyDesc.setLinearDamping(b.linear).setAngularDamping(b.angular); // rigid_body.d.ts:792, :801
        const rb = world.createRigidBody(bodyDesc); // world.d.ts:175
        let col;
        try {
          col = world.createCollider(desc, rb); // world.d.ts:230
        } catch (err) {
          // A hull or triangle mesh that Rapier rejects has no shape; rapier.mjs throws before entering the wasm.
          world.removeRigidBody(rb); // world.d.ts:336
          if (shape === 'auto' || shape === 'hull' || shape === 'mesh') fail(5, stmt);
          throw err;
        }
        b.rb = rb;
        b.col = col;
        b.handle = rb.handle;
        b.rec = rec;
        b.rested = false;
        b.pvx = 0;
        b.pvy = 0;
        b.pvz = 0;
        b.pstamp = -1;
        byRigid.set(rb.handle, b);
        byCollider.set(col.handle, b);
        if (b.kind === 'dynamic') dynamic.add(b);
        else if (b.kind === 'kinematic') kinematic.add(b);
      },
      // remove deletes b's rigid body with its collider (RemoveBody, FreeEntity, ClearWorld).
      remove: function (b) {
        if (!b.rb) return;
        byRigid.delete(b.rb.handle);
        byCollider.delete(b.col.handle);
        dynamic.delete(b);
        kinematic.delete(b);
        if (!dead) world.removeRigidBody(b.rb); // world.d.ts:336
        b.rb = null;
        b.col = null;
        b.handle = null;
      },
      material: function (b) {
        if (dead || !b.col) return;
        b.col.setFriction(b.friction); // collider.d.ts:213
        b.col.setRestitution(b.bounce); // collider.d.ts:205
      },
      damping: function (b) {
        if (dead || !b.rb) return;
        b.rb.setLinearDamping(b.linear); // rigid_body.d.ts:468
        b.rb.setAngularDamping(b.angular); // rigid_body.d.ts:515
      },
      // impulse and velocity act on a dynamic body only and wake it.
      impulse: function (b, x, y, z) {
        if (dead || !b.rb || b.kind !== 'dynamic' || !Number.isFinite(x + y + z)) return;
        b.rb.applyImpulse({ x: x, y: y, z: z }, true); // rigid_body.d.ts:541
        b.rested = false;
      },
      velocity: function (b, x, y, z) {
        if (dead || !b.rb || b.kind !== 'dynamic' || !Number.isFinite(x + y + z)) return;
        b.rb.setLinvel({ x: x, y: y, z: z }, true); // rigid_body.d.ts:237
        b.rested = false;
      },
      readVelocity: function (b) {
        if (dead || !b.rb) return { x: b.vx, y: b.vy, z: b.vz };
        const v = b.rb.linvel(tv); // rigid_body.d.ts:299
        return { x: v.x, y: v.y, z: v.z };
      },
      // sleeping: a static body always rests.
      sleeping: function (b) {
        if (dead || !b.rb) return false;
        return b.kind === 'static' || b.rb.isSleeping(); // rigid_body.d.ts:438
      },
      gravity: function (x, y, z) {
        if (dead || !Number.isFinite(x + y + z)) return;
        world.gravity = { x: x, y: y, z: z }; // world.d.ts:20
        for (const b of dynamic) {
          b.rb.wakeUp(); // rigid_body.d.ts:401
          b.rested = false;
        }
      },
      // moved: a transform setter changed rec. A dynamic or static body jumps there and wakes (Part 0 §8.1); a
      // kinematic body follows its entity at the next step.
      moved: function (rec, b) {
        if (dead || !b.rb || b.kind === 'kinematic' || !pose(rec.obj)) return;
        b.rb.setTranslation(tv, true); // rigid_body.d.ts:230
        b.rb.setRotation(tq, true); // rigid_body.d.ts:261
        b.rested = false;
      },
      // step is PhysicsStep dt (Part 0 §8.1, change requests D1 and D5).
      step: function (dt) {
        p.collisions = [];
        if (dead) return;
        if (dt > 0 && dt < Infinity) acc += dt;
        for (const b of kinematic) {
          if (!pose(b.rec.obj)) continue;
          b.rb.setNextKinematicTranslation(tv); // rigid_body.d.ts:280
          b.rb.setNextKinematicRotation(tq); // rigid_body.d.ts:292
        }
        let n = 0;
        while (acc + STEP_EPS >= STEP && n < STEPS_MAX) {
          stamp++;
          world.forEachActiveRigidBody(keepActive); // world.d.ts:386
          for (const b of kinematic) keep(b);
          world.step(queue); // world.d.ts:75
          queue.drainCollisionEvents(onCollision); // event_queue.d.ts:89
          acc -= STEP;
          n++;
        }
        if (acc + STEP_EPS >= STEP) acc = 0;
        for (const b of dynamic) copyPose(b);
      },
      // dispose frees the world and its event queue; the simulation then ignores every call (change request D2).
      dispose: function () {
        if (dead) return;
        dead = true;
        if (live === sim) live = null;
        for (const b of byRigid.values()) {
          b.rb = null;
          b.col = null;
          b.handle = null;
        }
        p.clearTools();
        byRigid.clear();
        byCollider.clear();
        dynamic.clear();
        kinematic.clear();
        p.collisions = [];
        queue.free(); // event_queue.d.ts:79
        world.free(); // world.d.ts:43
      },
    };
    live = sim;
    return sim;
  }

  function installPhysics(host) {
    const p = {
      gravity: { x: 0, y: -9.81, z: 0 },
      bodies: new Map(),
      collisions: [],
      sim: null,
      // moved: a transform setter of gfx3d.js changed rec; the simulation moves its body.
      moved: function (rec) {
        const b = p.bodies.get(rec.h);
        if (b && p.sim) p.sim.moved(rec, b);
      },
      // entityFreed: the scene freed handle h, so its body goes too.
      entityFreed: function (h) {
        const b = p.bodies.get(h);
        if (!b) return;
        if (p.sim) p.sim.remove(b);
        p.forget(h);
        p.bodies.delete(h);
      },
    };
    host.phys = p;
    const def = function (name, sig, fn) {
      R.defineImport(host, 'wb_phys', name, sig, fn);
    };

    // sim is the simulation, created on the first call that needs it (Part 0 §8.1); null in model mode.
    function sim() {
      if (host.g3dModel) return null;
      if (!p.sim) p.sim = createSim(host, p);
      return p.sim;
    }

    // body returns the body of the live entity h, or raises 5 at stmt (5h or no body). host.g3d is never created here.
    function body(h, stmt) {
      const b = host.g3d && host.g3d.entities.has(h) ? p.bodies.get(h) : undefined;
      if (!b) fail(5, stmt);
      return b;
    }

    // collision returns contact i of the last PhysicsStep, or raises 9 (the model has none).
    function collision(i, stmt) {
      if (!(i >= 0 && i < p.collisions.length)) fail(9, stmt);
      return p.collisions[i];
    }

    function velocity(h, stmt, axis) {
      const b = body(h, stmt);
      const w = sim();
      const v = w ? w.readVelocity(b) : { x: b.vx, y: b.vy, z: b.vz };
      return axis === 0 ? v.x : axis === 1 ? v.y : v.z;
    }

    def('gravity', 'ddd', function (x, y, z) {
      p.gravity = { x: x, y: y, z: z };
      const w = sim();
      if (w) w.gravity(x, y, z);
    });
    def('add_body', 'issdt', function (h, kind, shape, mass, stmt) {
      const g = host.g3d;
      const rec = g ? g.entities.get(h) : undefined;
      const k = kind.toLowerCase();
      const s = shape.toLowerCase();
      const bad = !rec || !KINDS.has(k) || !SHAPES.has(s) || p.bodies.has(h) || rec.obj.parent !== g.scene;
      if (bad || (k === 'dynamic' && s === 'mesh') || !(mass > 0) || !hasBodyGeometry(g, rec)) fail(5, stmt);
      const b = { h: h, kind: k, shape: s, mass: mass, friction: 0.5, bounce: 0, linear: 0, angular: 0, vx: 0, vy: 0, vz: 0, handle: null };
      const w = sim();
      if (w) w.add(rec, b, stmt);
      p.bodies.set(h, b);
    });
    def('remove_body', 'it', function (h, stmt) {
      const b = body(h, stmt);
      const w = sim();
      if (w) w.remove(b);
      p.forget(h);
      p.bodies.delete(h);
    });
    def('body_material', 'iddt', function (h, friction, bounce, stmt) {
      const b = body(h, stmt);
      if (!(friction >= 0 && bounce >= 0)) fail(5, stmt);
      b.friction = friction;
      b.bounce = bounce;
      const w = sim();
      if (w) w.material(b);
    });
    def('body_damping', 'iddt', function (h, linear, angular, stmt) {
      const b = body(h, stmt);
      if (!(linear >= 0 && angular >= 0)) fail(5, stmt);
      b.linear = linear;
      b.angular = angular;
      const w = sim();
      if (w) w.damping(b);
    });
    def('apply_impulse', 'idddt', function (h, x, y, z, stmt) {
      const b = body(h, stmt);
      const w = sim();
      if (w) w.impulse(b, x, y, z);
    });
    def('set_velocity', 'idddt', function (h, x, y, z, stmt) {
      const b = body(h, stmt);
      b.vx = x;
      b.vy = y;
      b.vz = z;
      const w = sim();
      if (w) w.velocity(b, x, y, z);
    });
    def('velocity_x', 'it', function (h, stmt) {
      return velocity(h, stmt, 0);
    });
    def('velocity_y', 'it', function (h, stmt) {
      return velocity(h, stmt, 1);
    });
    def('velocity_z', 'it', function (h, stmt) {
      return velocity(h, stmt, 2);
    });
    def('body_sleeping', 'it', function (h, stmt) {
      const b = body(h, stmt);
      const w = sim();
      return w && w.sleeping(b) ? -1 : 0;
    });
    def('step', 'd', function (dt) {
      const w = sim();
      if (w) w.step(dt < 0 ? (host.gfx ? host.gfx.dt : 1 / 60) : dt);
    });
    def('collision_count', '', function () {
      return p.collisions.length;
    });
    def('collision_a', 'it', function (i, stmt) {
      return collision(i, stmt).a;
    });
    def('collision_b', 'it', function (i, stmt) {
      return collision(i, stmt).b;
    });
    def('collision_speed', 'it', function (i, stmt) {
      return collision(i, stmt).speed;
    });
    registerTools(host, p, body, sim);
  }

  function registerTools(host, p, body, sim) {
    const tools = R.physicsTools(p, false, body, sim);
    const def = R.physicsImport(host, 'wb_phys');
    def('force', 'idddt', tools.force);
    def('impulse_at', 'iddddddt', tools.impulse_at);
    def('torque', 'idddt', tools.torque);
    def('clear_forces', 'it', tools.clear_forces);
    def('spin', 'idddt', tools.spin);
    def('gravity_scale', 'idt', tools.gravity_scale);
    def('ccd', 'iit', tools.ccd);
    def('lock', 'iit', tools.lock);
    def('wake', 'it', tools.wake);
    def('sensor', 'iit', tools.sensor);
    def('groups', 'iiit', tools.groups);
    def('touching', 'iit', tools.touching);
    def('collided', 'iit', tools.collided);
    def('ray', 'ddddddit', tools.ray);
    def('hit_x', 't', tools.hit_x);
    def('hit_y', 't', tools.hit_y);
    def('normal_x', 't', tools.normal_x);
    def('normal_y', 't', tools.normal_y);
    def('hit_z', 't', tools.hit_z);
    def('normal_z', 't', tools.normal_z);
    def('ball_joint', 'iidddt', tools.ball_joint);
    def('hinge', 'iiddddddt', tools.hinge);
    def('slider', 'iiddddddt', tools.slider);
    def('weld', 'iit', tools.weld);
    def('spring', 'iidddt', tools.spring);
    def('rope', 'iidt', tools.rope);
    def('motor', 'iddt', tools.motor);
    def('limits', 'iddt', tools.limits);
    def('free_joint', 'it', tools.free_joint);
  }

  R.modules.physics = installPhysics;
})();
