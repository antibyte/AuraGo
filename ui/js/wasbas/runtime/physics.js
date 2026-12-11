// WasBas physics module wb_phys (P6 Part 0 §5.2). Classic script, loaded on demand after gfx3d.js: the 16 imports of
// module "wb_phys" and host.phys (P6 Part B contract B.6). Every mode records the bodies; the model mode
// (host.g3dModel, Part 0 §6.3) stores velocities and never simulates. Part D1 replaces the body of createSim with the
// Rapier world of Part 0 §8.1; until then the real mode records the bodies as the model does.
(function () {
  'use strict';

  const R = (globalThis.WasBasRuntime = globalThis.WasBasRuntime || {});
  R.modules = R.modules || {};

  const KINDS = new Set(['dynamic', 'static', 'kinematic']);
  const SHAPES = new Set(['box', 'sphere', 'capsule', 'cylinder', 'cone', 'hull', 'mesh']);
  // SHAPED are the entity kinds with geometry for a collider; a pivot, camera, light, emitter or point cloud has none.
  const SHAPED = new Set(['mesh', 'built', 'model']);

  function fail(n, stmt) {
    throw new R.WasBasRuntimeError(n, stmt);
  }

  // createSim returns the simulation of host.phys p (contract B.6), or null for none. D1 replaces this body.
  function createSim(host, p) {
    return null;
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
      if (bad || (k === 'dynamic' && s === 'mesh') || !(mass > 0) || !SHAPED.has(rec.kind)) fail(5, stmt);
      const b = { h: h, kind: k, shape: s, mass: mass, friction: 0.5, bounce: 0, linear: 0, angular: 0, vx: 0, vy: 0, vz: 0, handle: null };
      const w = sim();
      if (w) w.add(rec, b, stmt);
      p.bodies.set(h, b);
    });
    def('remove_body', 'it', function (h, stmt) {
      const b = body(h, stmt);
      const w = sim();
      if (w) w.remove(b);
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
  }

  R.modules.physics = installPhysics;
})();
