// The 2D world uses screen coordinates, 100 px per metre. No scene graph or WebGL required.
(function () {
  'use strict';
  const R = globalThis.WasBasRuntime;
  const RAD = Math.PI / 180, STEP = 1 / 120;
  const fail = (stmt, n = 5) => { throw new R.WasBasRuntimeError(n, stmt); };
  let live;

  // The outside pixels of each row suffice for a convex hull. Split warped
  // rows at the same diagonal used by Sprite2D.Draw and Sprite2D.Contains.
  function spriteCollider(D, gfx, im, frame, shape, q) {
    const [ax,ay,bx,by,cx,cy,dx,dy] = q;
    const left = Math.min(ax,bx,cx,dx), right = Math.max(ax,bx,cx,dx);
    const top = Math.min(ay,by,cy,dy), bottom = Math.max(ay,by,cy,dy);
    const w = (right-left)/2, h = (bottom-top)/2;
    if (shape) {
      const desc = shape === 1 ? D.cuboid(w,h) : D.ball(Math.max(w,h));
      return desc.setTranslation(left+w,top+h);
    }
    gfx.materialize(im);
    const points = [];
    function point(u,v) {
      if (u >= v) points.push(ax+(bx-ax)*u+(cx-bx)*v, ay+(by-ay)*u+(cy-by)*v);
      else points.push(ax+(cx-dx)*u+(dx-ax)*v, ay+(cy-dy)*u+(dy-ay)*v);
    }
    const start = (frame % im.cols)*im.fw + Math.floor(frame/im.cols)*im.fh*im.w;
    for (let row = 0; row < im.fh; row++) {
      const base = start + row*im.w;
      let a = 0, b = im.fw-1;
      while (a <= b && im.pixels[base+a] < 0) a++;
      if (a > b) continue;
      while (im.pixels[base+b] < 0) b--;
      const u0 = a/im.fw, u1 = (b+1)/im.fw;
      const v0 = row/im.fh, v1 = (row+1)/im.fh;
      point(u0,v0); point(u1,v0); point(u0,v1); point(u1,v1);
      const lo = Math.max(u0,v0), hi = Math.min(u1,v1);
      if (lo < hi) { point(lo,lo); point(hi,hi); }
    }
    return D.convexHull(new Float32Array(points.length ? points : q));
  }

  function createSim(p) {
    if (live) live.dispose();
    const engine = globalThis.WasBasRapier2D;
    const world = new engine.World({ x: 0, y: 981 });
    world.lengthUnit = 100;
    world.timestep = STEP;
    const events = new engine.EventQueue(true);
    const byCollider = new Map();
    let elapsed = 0, dead = false;
    function add(b, collider) {
      const D = engine.ColliderDesc;
      let desc;
      if (b.shape === 'sprite') desc = collider || fail(b.stmt);
      else if (b.shape === 'ball') desc = D.ball(b.w);
      else if (b.shape === 'capsule') desc = D.capsule(b.size / 2, b.w);
      else if (b.shape === 'polygon') desc = D.convexHull(new Float32Array(b.points.flat()));
      else desc = D.cuboid(b.w / 2, b.size / 2);
      const B = engine.RigidBodyDesc;
      const type = b.mass === 0 ? B.fixed() : b.mass < 0 ? B.kinematicPositionBased() : B.dynamic();
      if (b.mass > 0) desc.setMass(b.mass);
      desc.setFriction(0.5).setRestitution(0.25).setActiveEvents(engine.ActiveEvents.COLLISION_EVENTS);
      b.rb = world.createRigidBody(type.setTranslation(b.x, b.y).setRotation(b.angle * RAD));
      try {
        b.col = world.createCollider(desc, b.rb);
      } catch {
        world.removeRigidBody(b.rb);
        fail(b.stmt);
      }
      byCollider.set(b.col.handle, b);
    }
    function remove(b) {
      byCollider.delete(b.col.handle);
      world.removeRigidBody(b.rb);
    }
    function contact(a, b, started) {
      if (!started || p.collisions.length >= 256) return;
      const u = byCollider.get(a), v = byCollider.get(b);
      if (u && v) p.collisions.push({ a: u.h, b: v.h, speed: Math.hypot(u.vx - v.vx, u.vy - v.vy) });
    }
    function step(dt) {
      if (dead) return;
      elapsed += Math.min(Math.max(0, dt), 0.1);
      const count = Math.floor((elapsed + 1e-9) / STEP);
      elapsed -= count * STEP;
      for (let n = count; n > 0; --n) {
        for (const b of p.bodies.values()) {
          if (!b.mass) continue;
          const rb = b.rb;
          if (b.mass < 0) {
            // Spread a moving platform's displacement across this frame's substeps.
            const v = rb.translation(), angle = rb.rotation();
            rb.setNextKinematicTranslation({ x:v.x + (b.x-v.x)/n, y:v.y + (b.y-v.y)/n });
            rb.setNextKinematicRotation(angle + (b.angle * RAD - angle) / n);
          }
          const vel = rb.linvel();
          b.vx = vel.x;
          b.vy = vel.y;
        }
        world.step(events);
        events.drainCollisionEvents(contact);
      }
      if (!count) return;
      for (const b of p.bodies.values()) {
        if (b.mass <= 0) continue;
        const pos = b.rb.translation();
        b.x = pos.x;
        b.y = pos.y;
        b.angle = b.rb.rotation() / RAD;
      }
    }
    function dispose() {
      if (dead) return;
      dead = true;
      if (live === p.sim) live = null;
      p.sim = null;
      p.bodies.clear();
      p.collisions = [];
      p.clearTools();
      byCollider.clear();
      events.free();
      world.free();
    }
    live = { world, engine, byCollider, add, remove, step, dispose };
    return live;
  }

  // Draw through the current device so the camera, clip, alpha and draw order stay intact.
  function draw(dev, b) {
    if (b.shape === 'sprite') return; // DrawPhysics2D draws the live BASIC sprite.
    const { x, y, w, size, tint } = b;
    if (b.shape === 'ball') {
      dev.ellipse(x, y, w, w, tint, true);
      return;
    }
    const a = b.angle * RAD, c = Math.cos(a), s = Math.sin(a);
    if (b.shape === 'capsule') {
      for (const k of [-size/2, size/2]) dev.ellipse(x - s*k, y + c*k, w, w, tint, true);
    }
    const points = b.points;
    const x0 = x + points[0][0]*c - points[0][1]*s, y0 = y + points[0][0]*s + points[0][1]*c;
    let lastX, lastY;
    for (let i = 1; i < points.length; ++i) {
      const [u,v] = points[i];
      const px = x + u*c - v*s, py = y + u*s + v*c;
      if (i > 1) dev.triangle(x0, y0, lastX, lastY, px, py, tint, true);
      lastX = px;
      lastY = py;
    }
  }

  R.modules.physics2d = function (host, opts) {
    const p = host.phys2 = { bodies: new Map(), collisions: [], sim: null };
    host.imports.wb_phys2 = {};
    let last = 0;
    const def = R.physicsImport(host, 'wb_phys2');
    const sim = () => host.g3dModel ? null : (p.sim || (p.sim = createSim(p)));
    const body = (h, stmt) => p.bodies.get(h) || fail(stmt);
    function make(shape, stmt, x, y, w, size, mass, tint) {
      if (w <= 0 || (mass < 0 && mass !== -1) || (shape === 'capsule' ? size < 0 : size <= 0)) fail(stmt);
      if (p.bodies.size >= 8192) fail(stmt, 7);
      const b = { h: last + 1, shape, stmt, x, y, w, size, mass, tint: tint & 0xffffff, angle: 0, vx: 0, vy: 0 };
      if (shape === 'polygon') {
        if (size < 3 || size > 32) fail(stmt);
        b.points = Array.from({length:size}, (_,i) => {
          const a = i * Math.PI * 2 / size;
          return [w*Math.cos(a), w*Math.sin(a)];
        });
      } else if (shape !== 'ball') {
        const u = shape === 'capsule' ? w : w/2, v = size/2;
        b.points = [[-u,-v], [u,-v], [u,v], [-u,v]];
      }
      sim()?.add(b);
      p.bodies.set(++last, b);
      return last;
    }
    def('ball', 'ddddit', (t,x,y,r,m,c) => make('ball',t,x,y,r,r,m,c));
    def('box', 'dddddit', (t,...v) => make('box',t,...v));
    def('floor', 'ddddit', (t,x,y,w,h,c) => make('box',t,x,y,w,h,0,c));
    def('capsule', 'dddddit', (t,...v) => make('capsule',t,...v));
    def('polygon', 'dddidit', (t,...v) => make('polygon',t,...v));
    def('sprite', 'iiiddddddddddddt', (t,image,frame,shape,x,y,angle,mass,...q) => {
      const im = host.gfx.images.get(image);
      if (!im || frame < 0 || frame >= im.count || shape < 0 || shape > 2 || (mass < 0 && mass !== -1)) fail(t);
      const [ax,ay,bx,by,cx,cy,dx,dy] = q;
      if ((bx-ax)*(cy-ay) === (by-ay)*(cx-ax) && (dx-ax)*(cy-ay) === (dy-ay)*(cx-ax)) fail(t);
      if (p.bodies.size >= 8192) fail(t,7);
      const b = {h:last+1, shape:'sprite', stmt:t, x,y,angle,mass, vx:0, vy:0};
      const s = sim();
      if (s) s.add(b, spriteCollider(s.engine.ColliderDesc, host.gfx, im, frame, shape, q));
      p.bodies.set(++last, b);
      return last;
    });
    def('gravity', 'ddt', (t,x,y) => {
      const s = sim();
      if (!s) return;
      s.world.gravity = {x,y};
      for (const b of p.bodies.values()) if (b.mass > 0) b.rb.wakeUp();
    });
    def('step', 'dt', (t,dt) => {
      p.collisions = [];
      sim()?.step(dt < 0 ? (host.gfx?.dt ?? 1/60) : dt);
    });
    def('draw', 'it', (t,h) => {
      const b = h ? body(h,t) : null;
      if (host.gfx) host.gfx.open = true;
      if (!opts.gfxDevice) return;
      if (b) draw(opts.gfxDevice, b);
      else for (const item of p.bodies.values()) draw(opts.gfxDevice, item);
    });
    def('clear', 't', () => {
      p.sim?.dispose();
      p.clearTools();
      p.bodies.clear();
      p.collisions = [];
    });
    def('remove', 'it', (t,h) => {
      const b = body(h,t);
      p.forget(h);
      p.sim?.remove(b);
      p.bodies.delete(h);
    });
    def('color', 'iit', (t,h,c) => { body(h,t).tint = c & 0xffffff; });
    def('position', 'iddt', (t,h,x,y) => {
      const b = body(h,t);
      b.x = x;
      b.y = y;
      if (b.mass >= 0) b.rb?.setTranslation({x,y}, true);
    });
    def('rotate', 'idt', (t,h,angle) => {
      const b = body(h,t);
      b.angle = angle;
      if (b.mass >= 0) b.rb?.setRotation(angle*RAD, true);
    });
    def('x', 'it', (t,h) => body(h,t).x);
    def('y', 'it', (t,h) => body(h,t).y);
    def('angle', 'it', (t,h) => body(h,t).angle);
    def('material', 'iddt', (t,h,friction,bounce) => {
      const b = body(h,t);
      if (friction < 0 || bounce < 0) fail(t);
      b.col?.setFriction(friction);
      b.col?.setRestitution(bounce);
    });
    def('damping', 'iddt', (t,h,linear,angular) => {
      const b = body(h,t);
      if (linear < 0 || angular < 0) fail(t);
      b.rb?.setLinearDamping(linear);
      b.rb?.setAngularDamping(angular);
    });
    def('velocity', 'iddt', (t,h,x,y) => {
      const b = body(h,t);
      b.vx = x;
      b.vy = y;
      if (b.mass > 0) b.rb?.setLinvel({x,y}, true);
    });
    def('vx', 'it', (t,h) => { const b = body(h,t); return b.rb ? b.rb.linvel().x : b.vx; });
    def('vy', 'it', (t,h) => { const b = body(h,t); return b.rb ? b.rb.linvel().y : b.vy; });
    def('impulse', 'iddt', (t,h,x,y) => body(h,t).rb?.applyImpulse({x,y}, true));
    def('sleeping', 'it', (t,h) => {
      const b = body(h,t);
      return b.rb && (b.mass === 0 || b.rb.isSleeping()) ? -1 : 0;
    });
    const collision = (i,t) => p.collisions[i] || fail(t,9);
    def('count', 't', () => p.collisions.length);
    def('a', 'it', (t,i) => collision(i,t).a);
    def('b', 'it', (t,i) => collision(i,t).b);
    def('speed', 'it', (t,i) => collision(i,t).speed);
    def('pick', 'ddt', (t,x,y) => {
      const s = sim();
      let found = 0;
      if (s) s.world.intersectionsWithPoint({x,y}, col => {
        found = Math.max(found, s.byCollider.get(col.handle).h);
        return true;
      });
      return found;
    });
    const tools = R.physicsTools(p, true, body, sim);
    def('force', 'iddt', tools.force);
    def('impulse_at', 'iddddt', tools.impulse_at);
    def('torque', 'idt', tools.torque);
    def('clear_forces', 'it', tools.clear_forces);
    def('spin', 'idt', tools.spin);
    def('gravity_scale', 'idt', tools.gravity_scale);
    def('ccd', 'iit', tools.ccd);
    def('lock', 'iit', tools.lock);
    def('wake', 'it', tools.wake);
    def('sensor', 'iit', tools.sensor);
    def('groups', 'iiit', tools.groups);
    def('touching', 'iit', tools.touching);
    def('collided', 'iit', tools.collided);
    def('ray', 'ddddit', tools.ray);
    def('hit_x', 't', tools.hit_x);
    def('hit_y', 't', tools.hit_y);
    def('normal_x', 't', tools.normal_x);
    def('normal_y', 't', tools.normal_y);
    def('hinge', 'iiddt', tools.hinge);
    def('slider', 'iiddddt', tools.slider);
    def('weld', 'iit', tools.weld);
    def('spring', 'iidddt', tools.spring);
    def('rope', 'iidt', tools.rope);
    def('motor', 'iddt', tools.motor);
    def('limits', 'iddt', tools.limits);
    def('free_joint', 'it', tools.free_joint);
  };
})();
