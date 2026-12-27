// Shared Rapier extensions. All units are world coordinates except angles (BASIC degrees).
(function () {
  'use strict';
  const R = globalThis.WasBasRuntime;
  const RAD = Math.PI / 180;
  const fail = (stmt, n = 5) => { throw new R.WasBasRuntimeError(n, stmt); };

  // Reject invalid inputs before converting doubles to Rapier's f32 vectors.
  R.physicsImport = (host, module) => (name, signature, fn) => {
    R.defineImport(host, module, name, signature, function (...args) {
      const stmt = args.pop();
      if (args.some(v => !(Math.abs(v) <= 1e12))) fail(stmt);
      return fn(stmt, ...args);
    });
  };

  R.physicsTools = function (p, flat, body, sim) {
    const dim = flat ? 2 : 3;
    const tools = {};
    const vec = (v, i = 0) => flat ? { x: v[i], y: v[i+1] } : { x: v[i], y: v[i+1], z: v[i+2] };
    const zero = vec([0, 0, 0]);
    const joints = new Map();
    let next = 0, hit = null;
    p.forget = function (h) {
      // Removing the Rapier rigid body also frees its impulse joints.
      for (const [id, j] of joints) if (j.a === h || j.b === h) joints.delete(id);
    };
    p.clearTools = () => { joints.clear(); hit = null; };

    function action(name, apply) {
      tools[name] = (stmt, h, ...values) => {
        const b = body(h, stmt);
        if (!b.rb) return;
        apply(b, values);
        b.rested = false;
      };
    }
    const angular = v => flat ? v[0] : vec(v);
    action('force', (b, v) => b.rb.addForce(vec(v), true));
    action('impulse_at', (b, v) => b.rb.applyImpulseAtPoint(vec(v), vec(v, dim), true));
    action('torque', (b, v) => b.rb.addTorque(angular(v), true));
    action('clear_forces', b => { b.rb.resetForces(true); b.rb.resetTorques(true); });
    action('spin', (b, v) => b.rb.setAngvel(angular(v.map(x => x * RAD)), true));
    action('gravity_scale', (b, v) => b.rb.setGravityScale(v[0], true));
    action('ccd', (b, v) => b.rb.enableCcd(!!v[0]));
    action('lock', (b, v) => b.rb.lockRotations(!!v[0], true));
    action('wake', b => b.rb.wakeUp());
    action('sensor', (b, v) => {
      b.col.setSensor(!!v[0]);
      b.col.setActiveCollisionTypes(v[0] ? sim().engine.ActiveCollisionTypes.ALL : sim().engine.ActiveCollisionTypes.DEFAULT);
      b.rb.wakeUp();
    });
    tools.groups = (stmt, h, groups, mask) => {
      const b = body(h, stmt);
      if (groups < 0 || groups > 65535 || mask < 0 || mask > 65535) fail(stmt);
      if (b.col) { b.col.setCollisionGroups(((groups << 16) | mask) >>> 0); b.rb.wakeUp(); }
    };
    tools.touching = (stmt, h, other) => {
      const a = body(h, stmt), b = body(other, stmt);
      if (!a.col || a === b) return 0;
      const w = sim().world;
      if (a.col.isSensor() || b.col.isSensor()) return w.intersectionPair(a.col, b.col) ? -1 : 0;
      let touch = false;
      w.contactPair(a.col, b.col, m => { if (m.numSolverContacts() > 0) touch = true; });
      return touch ? -1 : 0;
    };
    tools.collided = (stmt, h, other) => {
      body(h, stmt);
      if (other) body(other, stmt);
      return p.collisions.some(c => (c.a === h && (!other || c.b === other)) ||
        (c.b === h && (!other || c.a === other))) ? -1 : 0;
    };

    tools.ray = (stmt, ...v) => {
      const ignore = v.pop();
      const exclude = ignore ? body(ignore, stmt).rb : undefined;
      const s = sim();
      hit = null;
      const dir = v.slice(dim).map((end, i) => end - v[i]);
      if (!s || Math.hypot(...dir) < 1e-8) return 0;
      const ray = new s.engine.Ray(vec(v), vec(dir));
      const result = s.world.castRayAndGetNormal(ray, 1, true, undefined, undefined, undefined, exclude);
      if (!result) return 0;
      hit = { point: ray.pointAt(result.timeOfImpact), normal: result.normal };
      return s.byCollider.get(result.collider.handle).h;
    };
    for (const axis of flat ? 'xy' : 'xyz') {
      tools['hit_' + axis] = () => hit ? hit.point[axis] : 0;
      tools['normal_' + axis] = () => hit ? hit.normal[axis] : 0;
    }

    // The BASIC caller picks one pivot in world space. Convert it to each
    // body's local frame, including rotation, before handing it to Rapier.
    function inverse(rb) {
      if (flat) return -rb.rotation();
      const q = rb.rotation();
      return { x: -q.x, y: -q.y, z: -q.z, w: q.w };
    }
    function rotate(q, v) {
      if (flat) return { x: v.x * Math.cos(q) - v.y * Math.sin(q), y: v.x * Math.sin(q) + v.y * Math.cos(q) };
      const a = 2 * (q.y*v.z - q.z*v.y), b = 2 * (q.z*v.x - q.x*v.z), c = 2 * (q.x*v.y - q.y*v.x);
      return { x: v.x + q.w*a + q.y*c - q.z*b, y: v.y + q.w*b + q.z*a - q.x*c, z: v.z + q.w*c + q.x*b - q.y*a };
    }
    function anchor(rb, v) {
      const t = rb.translation();
      return rotate(inverse(rb), vec([v.x - t.x, v.y - t.y, flat ? 0 : v.z - t.z]));
    }
    function connect(s, kind, a, b, v, axis) {
      const D = s.engine.JointData;
      let data;
      if (kind === 'spring') data = D.spring(v[0], v[1], v[2], zero, zero);
      else if (kind === 'rope') data = D.rope(v[0], zero, zero);
      else {
        const pivot = kind === 'weld' ? a.translation() : vec(v);
        const x = anchor(a, pivot), y = anchor(b, pivot);
        if (kind === 'weld') data = D.fixed(x, inverse(a), y, inverse(b));
        else if (kind === 'ball_joint') data = D.spherical(x, y);
        else if (kind === 'slider') data = D.prismatic(x, y, rotate(inverse(a), axis));
        else if (flat) data = D.revolute(x, y);
        else data = D.revoluteWithAxes(x, y, rotate(inverse(a), axis), rotate(inverse(b), axis));
      }
      const joint = s.world.createImpulseJoint(data, a, b, true);
      joint.setContactsEnabled(false);
      return joint;
    }

    for (const kind of ['hinge', 'slider', 'weld', 'spring', 'rope', 'ball_joint']) {
      tools[kind] = (stmt, h, other, ...v) => {
        const a = body(h, stmt), b = body(other, stmt);
        if (h === other || (kind === 'spring' && v.some(x => x < 0)) || (kind === 'rope' && v[0] <= 0)) fail(stmt);
        let axis;
        if (kind === 'slider' || (kind === 'hinge' && !flat)) {
          const values = v.slice(dim), norm = Math.hypot(...values);
          if (norm < 1e-8) fail(stmt);
          axis = vec(values.map(x => x / norm));
        }
        if (joints.size >= 8192) fail(stmt, 7);
        const handle = a.rb ? connect(sim(), kind, a.rb, b.rb, v, axis) : null;
        joints.set(++next, { a: h, b: other, kind, handle });
        return next;
      };
    }
    for (const name of ['motor', 'limits']) tools[name] = (stmt, id, x, y) => {
      const j = joints.get(id);
      if (!j || !['slider', 'hinge'].includes(j.kind) || (name === 'motor' ? y < 0 : y < x)) fail(stmt);
      if (!j.handle) return;
      const scale = j.kind === 'hinge' ? RAD : 1;
      if (name === 'motor') j.handle.configureMotorVelocity(x * scale, y);
      else j.handle.setLimits(x * scale, y * scale);
      body(j.a, stmt).rb.wakeUp();
      body(j.b, stmt).rb.wakeUp();
    };
    tools.free_joint = (stmt, id) => {
      const j = joints.get(id);
      if (!j) fail(stmt);
      if (j.handle) sim().world.removeImpulseJoint(j.handle, true);
      joints.delete(id);
    };
    return tools;
  };
})();
