// WasBas 3D module wb_g3d (P6 Part 0 §5.1, §7.3). Classic script, loaded on demand after gfx3d-scene.js: the 83
// imports of module "wb_g3d", the asset kinds 'mesh' and 'texture' and their Node performers. A row with a
// statement id raises its errors at that statement; on a device without context() (the Canvas2D device) it raises
// 73. Model mode (host.g3dModel) validates and keeps the transforms exactly as the real mode does but makes no
// geometry, materials, picks, particles or animations (Part 0 §6.3). Real mode calls the Part C helpers
// R.g3dRender, R.g3dAssets and R.g3dFx (P6 Part B contract B.5). This file never reads WasBasThree: the scene
// helper (gfx3d-scene.js) makes every three object.
(function () {
  'use strict';

  const R = (globalThis.WasBasRuntime = globalThis.WasBasRuntime || {});
  R.modules = R.modules || {};

  const RGB_MASK = 0xffffff;
  const D2R = Math.PI / 180;
  const R2D = 180 / Math.PI;
  const NO_WEBGL2 = '3D graphics need WebGL2';
  const MESH_EXTS = ['glb', 'gltf', 'obj', 'stl'];
  const VERTS_MAX = 1000000;
  const TRIS_MAX = 2000000;
  const POINTS_MAX = 200000;
  const TEXTURE_SIDE_MAX = 4096;
  const LIGHT_DEFAULTS = new Map([['ambient', 0.4], ['hemisphere', 1], ['directional', 2.5], ['point', 30], ['spot', 60]]);
  const SLOTS = new Map([['color', 'map'], ['emissive', 'emissiveMap'], ['normal', 'normalMap'], ['roughness', 'roughnessMap'], ['bump', 'bumpMap']]);
  const SOFT_ALPHA = 0.004;
  const CAMERA = { camera: true };
  const LIGHT = { light: true };
  const BUILT = { built: true };
  const EMITTER = { emitter: true };
  const POINTS = { points: true };
  const COPYABLE = { pivot: true, mesh: true, built: true, model: true, child: true };
  const COPY_KIND = { pivot: 'pivot', mesh: 'mesh', built: 'mesh', model: 'model', child: 'model' };

  function fail(n, stmt) {
    throw new R.WasBasRuntimeError(n, stmt);
  }

  // cutout applies a colour map with transparent pixels: a solid entity cuts them out at half coverage, an entity
  // that EntityAlpha made see-through blends them softly and leaves the depth buffer alone (smoke, glows).
  function cutout(m, on) {
    const soft = on && m.opacity < 1;
    m.userData.wbCutout = on;
    m.alphaTest = soft ? SOFT_ALPHA : on ? 0.5 : 0;
    m.depthWrite = !soft;
  }

  // extOf is the lower-case extension of the last path segment without its dot, as Go's path.Ext gives it.
  function extOf(path) {
    const dot = path.lastIndexOf('.');
    return dot > path.lastIndexOf('/') ? path.slice(dot + 1).toLowerCase() : '';
  }

  function installG3d(host, options) {
    const opts = options || {};
    const dev = opts.gfxDevice || null;
    const no3d = !!dev && typeof dev.context !== 'function';
    host.g3d = null;
    host.g3dScene = function () {
      if (!host.g3d) host.g3d = R.createG3dScene(host, opts);
      return host.g3d;
    };
    const scene = host.g3dScene;

    // unavailable is every statement-id row on a device without WebGL2 (P6-12): error 73 with its detail.
    function unavailable() {
      throw new R.WasBasRuntimeError(73, arguments[arguments.length - 1], NO_WEBGL2);
    }
    const def = function (name, sig, fn) {
      R.defineImport(host, 'wb_g3d', name, sig, no3d && sig.indexOf('t') >= 0 ? unavailable : fn);
    };

    // entity returns the live record of handle h or raises 5 at stmt (5h); kinds, when given, limits the kinds.
    function entity(h, stmt, kinds) {
      const rec = scene().entities.get(h);
      if (!rec || (kinds && !kinds[rec.kind])) fail(5, stmt);
      return rec;
    }

    // moved tells the physics bridge that a transform setter changed rec (Part D moves its body).
    function moved(rec) {
      if (host.phys) host.phys.moved(rec);
    }

    // addTop registers obj as a new top-level entity and returns its handle.
    function addTop(kind, obj) {
      const g = scene();
      return g.register(kind, obj, g.scene).h;
    }

    // posOf is the world position of a live entity for the sound voices (contract B.7), else null.
    function posOf(h) {
      const g = host.g3d;
      const rec = g ? g.entities.get(h) : undefined;
      if (!rec) return null;
      const e = g.worldOf(rec.obj);
      return [e[12], e[13], e[14]];
    }

    // listenerPose is the pose of the SoundListener entity while it lives, else of the render camera.
    function listenerPose() {
      const g = host.g3d;
      const chosen = host.snd && host.snd.listener ? g.entities.get(host.snd.listener) : undefined;
      const rec = chosen || g.entities.get(g.renderCamera);
      return rec ? g.pose(rec.obj) : null;
    }

    // addModel registers a loaded mesh (in model mode an empty one) as a top-level 'model' entity.
    function addModel(decoded, stmt) {
      const g = scene();
      g.room(stmt);
      if (decoded) g.modelTextureRoom(decoded.root, stmt);
      const rec = g.register('model', decoded ? decoded.root : g.pivot(), g.scene);
      rec.clips = decoded ? decoded.clips : null;
      return rec.h;
    }

    // addTextureRGBA registers a decoded image as a texture: a side outside 1..4096 is 53, the cap 7.
    function addTextureRGBA(w, h, rgba, stmt) {
      const g = scene();
      if (!(w >= 1 && w <= TEXTURE_SIDE_MAX && h >= 1 && h <= TEXTURE_SIDE_MAX) || !rgba || rgba.length < w * h * 4) fail(53, stmt);
      g.textureRoom(stmt);
      const tex = g.model ? null : R.g3dAssets.textureFromRGBA(w, h, rgba);
      return g.addTexture(tex, w, h, g.hasAlpha(rgba));
    }

    // settle stores the handle that make returns for a Node asset request, or the error it raises.
    function settle(request, make) {
      try {
        host.result.i32 = make();
      } catch (err) {
        if (!(err instanceof R.WasBasRuntimeError)) throw err;
        host.result.error = { number: err.number, stmt: request.stmt, detail: err.detail };
      }
    }

    function assetBytes(request) {
      return typeof host.assetBytes === 'function' ? host.assetBytes(request.path) : null;
    }

    // The runner's decoders (Part A contract C-A3): a mesh parses in real mode; a texture decodes through the
    // canvas device.
    host.assetKinds = host.assetKinds || {};
    host.assetKinds.mesh = {
      decode: function (bytes) {
        const g = scene();
        return g.model ? Promise.resolve(null) : R.g3dAssets.parseMesh(bytes, g.pendingExt);
      },
      add: function (decoded, stmt) {
        return addModel(decoded, stmt);
      },
    };
    host.assetKinds.texture = {
      decode: function (bytes, env) {
        return new Promise(function (resolve) {
          if (!env || !env.gfxDevice) throw new Error('no canvas device');
          resolve(env.gfxDevice.decodeImage(bytes, TEXTURE_SIDE_MAX));
        });
      },
      add: function (decoded, stmt) {
        return addTextureRGBA(decoded.width, decoded.height, decoded.data, stmt);
      },
    };

    // The Node performers (Part 0 §6.3): a missing asset is 53; model mode adds an empty model or a texture
    // handle at once; real mode parses the mesh and returns a Promise that never rejects (Part A contract C-A2).
    host.assetPerformers.mesh = function (request) {
      const bytes = assetBytes(request);
      if (!bytes) {
        R.assetMissing(host, request);
        return undefined;
      }
      if (scene().model) {
        settle(request, function () {
          return addModel(null, request.stmt);
        });
        return undefined;
      }
      return R.g3dAssets.parseMesh(bytes, extOf(request.path)).then(function (decoded) {
        settle(request, function () {
          return addModel(decoded, request.stmt);
        });
      }, function (err) {
        const known = err instanceof R.WasBasRuntimeError;
        host.result.error = { number: known ? err.number : 53, stmt: request.stmt, detail: known ? err.detail : '' };
      });
    };
    host.assetPerformers.texture = function (request) {
      if (!assetBytes(request)) {
        R.assetMissing(host, request);
        return undefined;
      }
      settle(request, function () {
        const g = scene();
        g.textureRoom(request.stmt);
        return g.addTexture(null, 0, 0, false);
      });
      return undefined;
    };

    // World (rows 93-103).
    def('render_world', 'it', function (camera, stmt) {
      const g = scene();
      let h = camera;
      if (h === 0) {
        if (g.cameras.length === 0) fail(5, stmt);
        h = g.cameras[g.cameras.length - 1];
      }
      const cam = entity(h, stmt, CAMERA);
      if (host.gfx) host.gfx.open = true;
      g.renderCamera = cam.h;
      if (!g.model) {
        const dt = host.gfx ? host.gfx.dt : 1 / 60;
        g.flush();
        R.g3dAssets.advance(g, dt);
        R.g3dFx.advance(g, dt);
      }
      if (host.snd && typeof host.snd.spatial === 'function') host.snd.spatial(posOf, listenerPose());
      if (!host.effects) {
        if (!g.model && dev) R.g3dRender.frame(g, cam, dev);
        return;
      }
      try {
        host.effects.mount(g.scene);
        if (!g.model && dev) R.g3dRender.frame(g, cam, dev);
      } finally {
        host.effects.clear();
      }
    });
    def('clear_color', 'i', function (color) {
      scene().world.clearColor = color & RGB_MASK;
    });
    def('fog', 'iddt', function (color, near, far, stmt) {
      const g = scene();
      if (!(near >= 0) || far !== far || (far > 0 && far <= near)) fail(5, stmt);
      g.world.fog = { color: color & RGB_MASK, near: near, far: far > 0 ? far : 0, density: 0 };
      g.applyFog();
    });
    def('fog_density', 'idt', function (color, density, stmt) {
      const g = scene();
      if (!(density >= 0)) fail(5, stmt);
      g.world.fog = { color: color & RGB_MASK, near: 0, far: 0, density: density };
      g.applyFog();
    });
    def('sky', 'iii', function (top, horizon, ground) {
      const w = scene().world;
      w.sky = { top: top & RGB_MASK, horizon: horizon & RGB_MASK, ground: ground & RGB_MASK };
      w.sun = null;
      w.version++;
    });
    def('sun', 'dddt', function (elevation, azimuth, turbidity, stmt) {
      const w = scene().world;
      if (!(turbidity >= 1 && turbidity <= 20)) fail(5, stmt);
      w.sun = { elevation: elevation, azimuth: azimuth, turbidity: turbidity };
      w.sky = null;
      w.version++;
    });
    def('environment', 'dt', function (intensity, stmt) {
      const w = scene().world;
      if (!(intensity >= 0)) fail(5, stmt);
      w.environment = intensity;
    });
    def('shadows', 'i', function (on) {
      scene().world.shadows = on !== 0;
    });
    def('exposure', 'dt', function (exposure, stmt) {
      const w = scene().world;
      if (!(exposure > 0)) fail(5, stmt);
      w.exposure = exposure;
    });
    def('bloom', 'dddt', function (strength, radius, threshold, stmt) {
      const w = scene().world;
      if (!(strength >= 0 && radius >= 0 && radius <= 1 && threshold >= 0)) fail(5, stmt);
      w.bloom = { strength: strength, radius: radius, threshold: threshold };
    });
    def('clear_world', '', function () {
      if (host.effects) host.effects.clear();
      const g = scene();
      g.clear();
      if (!g.model) R.g3dRender.dispose(g);
    });

    // Cameras, picking and projection (rows 104-115).
    def('create_camera', 'dt', function (fov, stmt) {
      const g = scene();
      if (!(fov >= 1 && fov <= 179)) fail(5, stmt);
      g.room(stmt);
      return addTop('camera', g.camera(fov));
    });
    def('camera_fov', 'idt', function (h, fov, stmt) {
      const rec = entity(h, stmt, CAMERA);
      if (!(fov >= 1 && fov <= 179)) fail(5, stmt);
      if (rec.obj.isPerspectiveCamera) {
        rec.obj.fov = fov;
        rec.obj.updateProjectionMatrix();
      }
    });
    def('camera_range', 'iddt', function (h, near, far, stmt) {
      const rec = entity(h, stmt, CAMERA);
      if (!(near > 0 && far > near)) fail(5, stmt);
      if (rec.obj.isPerspectiveCamera) {
        rec.obj.near = near;
        rec.obj.far = far;
        rec.obj.updateProjectionMatrix();
      }
    });
    def('camera_ortho', 'idt', function (h, height, stmt) {
      const rec = entity(h, stmt, CAMERA);
      if (!(height >= 0)) fail(5, stmt);
      rec.ortho = height;
    });
    def('camera_pick', 'iddt', function (h, x, y, stmt) {
      const g = scene();
      const cam = entity(h, stmt, CAMERA);
      g.picked = { h: 0, x: 0, y: 0, z: 0 };
      if (g.model) return 0;
      const hit = R.g3dFx.pick(g, cam, x, y, host.gfx.width, host.gfx.height);
      let o = hit ? hit.obj : null;
      while (o && !g.handleOf.has(o)) o = o.parent;
      if (!o) return 0;
      g.picked = { h: g.handleOf.get(o), x: hit.point.x, y: hit.point.y, z: hit.point.z };
      return g.picked.h;
    });
    def('picked_entity', '', function () {
      return host.g3d ? host.g3d.picked.h : 0;
    });
    def('picked_x', '', function () {
      return host.g3d ? host.g3d.picked.x : 0;
    });
    def('picked_y', '', function () {
      return host.g3d ? host.g3d.picked.y : 0;
    });
    def('picked_z', '', function () {
      return host.g3d ? host.g3d.picked.z : 0;
    });
    def('camera_project', 'idddt', function (h, x, y, z, stmt) {
      const g = scene();
      const cam = entity(h, stmt, CAMERA);
      if (g.model) {
        g.projected = { x: 0, y: 0 };
        return;
      }
      const p = R.g3dFx.project(cam, x, y, z, host.gfx.width, host.gfx.height);
      g.projected = { x: p.x, y: p.y };
    });
    def('projected_x', '', function () {
      return host.g3d ? host.g3d.projected.x : 0;
    });
    def('projected_y', '', function () {
      return host.g3d ? host.g3d.projected.y : 0;
    });

    // Primitives and built meshes (rows 116-126).
    function primitive(shape, a, b, stmt) {
      const g = scene();
      g.room(stmt);
      return addTop('mesh', g.primitive(shape, a, b));
    }
    function segments(n, stmt) {
      if (!(n >= 3 && n <= 128)) fail(5, stmt);
    }
    def('create_pivot', 't', function (stmt) {
      const g = scene();
      g.room(stmt);
      return addTop('pivot', g.pivot());
    });
    def('create_cube', 't', function (stmt) {
      return primitive('cube', 0, 0, stmt);
    });
    def('create_sphere', 'it', function (n, stmt) {
      segments(n, stmt);
      return primitive('sphere', n, 0, stmt);
    });
    def('create_cylinder', 'it', function (n, stmt) {
      segments(n, stmt);
      return primitive('cylinder', n, 0, stmt);
    });
    def('create_cone', 'it', function (n, stmt) {
      segments(n, stmt);
      return primitive('cone', n, 0, stmt);
    });
    def('create_plane', 'it', function (n, stmt) {
      if (!(n >= 1 && n <= 256)) fail(5, stmt);
      return primitive('plane', n, 0, stmt);
    });
    def('create_torus', 'dit', function (thickness, n, stmt) {
      if (!(thickness > 0 && thickness < 1)) fail(5, stmt);
      segments(n, stmt);
      return primitive('torus', thickness, n, stmt);
    });
    def('create_mesh', 't', function (stmt) {
      const g = scene();
      g.room(stmt);
      const rec = g.register('built', g.builtMesh(), g.scene);
      rec.build = g.newBuild();
      return rec.h;
    });
    def('add_vertex', 'idddddt', function (h, x, y, z, u, v, stmt) {
      const rec = entity(h, stmt, BUILT);
      if (rec.build.verts >= VERTS_MAX) fail(7, stmt);
      return scene().addVertex(rec, x, y, z, u, v);
    });
    def('add_triangle', 'iiiit', function (h, a, b, c, stmt) {
      const rec = entity(h, stmt, BUILT);
      const n = rec.build.verts;
      if (!(a >= 0 && a < n && b >= 0 && b < n && c >= 0 && c < n)) fail(9, stmt);
      if (rec.build.tris >= TRIS_MAX) fail(7, stmt);
      scene().addTriangle(rec, a, b, c);
    });
    def('vertex_color', 'iiit', function (h, i, color, stmt) {
      const rec = entity(h, stmt, BUILT);
      if (!(i >= 0 && i < rec.build.verts)) fail(9, stmt);
      scene().vertexColor(rec, i, color);
    });

    // Models, children, copies (rows 127-130).
    def('load_mesh', 'st', function (path, stmt) {
      const ext = extOf(path);
      if (!R.validAssetPath(path) || MESH_EXTS.indexOf(ext) < 0) fail(52, stmt);
      scene().pendingExt = ext;
      host.pending = { kind: 'asset', type: 'mesh', path: path, stmt: stmt };
      return 1;
    });
    // FindChild (row 128): the node below h whose name matches, ignoring case, else an empty placeholder child under
    // h that a program can still move, so the result is never 0; model mode always makes the placeholder. Results are
    // memoised per (entity, lower-case name), and a new handle needs room under the entity cap.
    def('find_child', 'ist', function (h, name, stmt) {
      const g = scene();
      const rec = entity(h, stmt);
      const key = h + ':' + name.toLowerCase();
      const known = g.memo.get(key);
      if (known !== undefined && g.entities.has(known)) return known;
      const obj = g.model ? null : R.g3dAssets.findChild(rec, name);
      const had = obj ? g.handleOf.get(obj) : undefined;
      if (had !== undefined) {
        g.memo.set(key, had);
        return had;
      }
      g.room(stmt);
      const child = obj ? g.register('child', obj, null) : g.register('child', g.placeholder(name), rec.obj);
      g.memo.set(key, child.h);
      return child.h;
    });
    def('copy_entity', 'it', function (h, stmt) {
      const g = scene();
      const rec = entity(h, stmt, COPYABLE);
      g.room(stmt);
      const copy = g.register(COPY_KIND[rec.kind], g.copy(rec), g.scene);
      copy.clips = rec.clips;
      copy.pickable = rec.pickable;
      return copy.h;
    });
    def('free_entity', 'it', function (h, stmt) {
      scene().free(entity(h, stmt));
    });

    // Transforms (rows 131-148), the operations of Part 0 §6.1.
    def('position_entity', 'idddit', function (h, x, y, z, global, stmt) {
      const g = scene();
      const rec = entity(h, stmt);
      const obj = rec.obj;
      if (global !== 0 && obj.parent !== g.scene) obj.position.copy(g.toLocal(obj.parent, x, y, z));
      else obj.position.set(x, y, z);
      moved(rec);
    });
    def('move_entity', 'idddt', function (h, x, y, z, stmt) {
      const rec = entity(h, stmt);
      rec.obj.translateX(x);
      rec.obj.translateY(y);
      rec.obj.translateZ(z);
      moved(rec);
    });
    def('translate_entity', 'idddt', function (h, x, y, z, stmt) {
      const rec = entity(h, stmt);
      rec.obj.position.x += x;
      rec.obj.position.y += y;
      rec.obj.position.z += z;
      moved(rec);
    });
    def('rotate_entity', 'idddt', function (h, p, y, r, stmt) {
      const rec = entity(h, stmt);
      rec.obj.rotation.set(p * D2R, y * D2R, r * D2R);
      moved(rec);
    });
    def('turn_entity', 'idddt', function (h, p, y, r, stmt) {
      const rec = entity(h, stmt);
      scene().turn(rec.obj, p * D2R, y * D2R, r * D2R);
      moved(rec);
    });
    def('scale_entity', 'idddt', function (h, x, y, z, stmt) {
      const rec = entity(h, stmt);
      rec.obj.scale.set(x, y, z);
      moved(rec);
    });
    def('point_entity', 'iit', function (h, target, stmt) {
      const g = scene();
      const rec = entity(h, stmt);
      const e = g.worldOf(entity(target, stmt).obj);
      const x = e[12];
      const y = e[13];
      const z = e[14];
      g.lookAt(rec.obj, x, y, z);
      moved(rec);
    });
    def('look_at', 'idddt', function (h, x, y, z, stmt) {
      const rec = entity(h, stmt);
      scene().lookAt(rec.obj, x, y, z);
      moved(rec);
    });
    def('entity_parent', 'iiit', function (h, parent, keep, stmt) {
      const g = scene();
      const rec = entity(h, stmt);
      const p = parent === 0 ? null : entity(parent, stmt);
      if (p && g.contains(rec.obj, p.obj)) fail(5, stmt);
      const to = p ? p.obj : g.scene;
      if (keep !== 0) to.attach(rec.obj);
      else to.add(rec.obj);
      moved(rec);
    });
    def('show_entity', 'it', function (h, stmt) {
      entity(h, stmt).obj.visible = true;
    });
    def('hide_entity', 'it', function (h, stmt) {
      entity(h, stmt).obj.visible = false;
    });
    function coord(h, global, stmt, axis) {
      const rec = entity(h, stmt);
      if (global !== 0) return scene().worldOf(rec.obj)[12 + axis];
      const p = rec.obj.position;
      return axis === 0 ? p.x : axis === 1 ? p.y : p.z;
    }
    def('entity_x', 'iit', function (h, global, stmt) {
      return coord(h, global, stmt, 0);
    });
    def('entity_y', 'iit', function (h, global, stmt) {
      return coord(h, global, stmt, 1);
    });
    def('entity_z', 'iit', function (h, global, stmt) {
      return coord(h, global, stmt, 2);
    });
    def('entity_pitch', 'it', function (h, stmt) {
      return entity(h, stmt).obj.rotation.x * R2D;
    });
    def('entity_yaw', 'it', function (h, stmt) {
      return entity(h, stmt).obj.rotation.y * R2D;
    });
    def('entity_roll', 'it', function (h, stmt) {
      return entity(h, stmt).obj.rotation.z * R2D;
    });
    def('entity_distance', 'iit', function (a, b, stmt) {
      const g = scene();
      const ra = entity(a, stmt);
      const rb = entity(b, stmt);
      const ea = g.worldOf(ra.obj);
      const ax = ea[12];
      const ay = ea[13];
      const az = ea[14];
      const eb = g.worldOf(rb.obj);
      const dx = ax - eb[12];
      const dy = ay - eb[13];
      const dz = az - eb[14];
      return Math.sqrt(dx * dx + dy * dy + dz * dz);
    });

    // Look (rows 149-157): every mesh material below the entity, copied on first write (§5.1).
    def('entity_pickable', 'iit', function (h, on, stmt) {
      entity(h, stmt).pickable = on !== 0;
    });
    def('entity_color', 'iit', function (h, color, stmt) {
      scene().materials(entity(h, stmt), function (m) {
        if (m.color) m.color.setHex(color & RGB_MASK);
      });
    });
    def('entity_pbr', 'iddt', function (h, metalness, roughness, stmt) {
      const rec = entity(h, stmt);
      if (!(metalness >= 0 && metalness <= 1 && roughness >= 0 && roughness <= 1)) fail(5, stmt);
      scene().materials(rec, function (m) {
        if ('metalness' in m) {
          m.metalness = metalness;
          m.roughness = roughness;
        }
      });
    });
    def('entity_emissive', 'iidt', function (h, color, intensity, stmt) {
      const rec = entity(h, stmt);
      if (!(intensity >= 0)) fail(5, stmt);
      scene().materials(rec, function (m) {
        if (m.emissive) {
          m.emissive.setHex(color & RGB_MASK);
          m.emissiveIntensity = intensity;
        }
      });
    });
    def('entity_alpha', 'idt', function (h, alpha, stmt) {
      const rec = entity(h, stmt);
      if (!(alpha >= 0 && alpha <= 1)) fail(5, stmt);
      scene().materials(rec, function (m) {
        m.opacity = alpha;
        if (m.transparent !== alpha < 1) {
          m.transparent = alpha < 1;
          m.needsUpdate = true;
        }
        if (m.userData.wbCutout) cutout(m, true);
      });
    });
    def('entity_wireframe', 'iit', function (h, on, stmt) {
      scene().materials(entity(h, stmt), function (m) {
        m.wireframe = on !== 0;
      });
    });
    def('entity_flat', 'iit', function (h, on, stmt) {
      scene().materials(entity(h, stmt), function (m) {
        m.flatShading = on !== 0;
        m.needsUpdate = true;
      });
    });
    def('entity_shadow', 'iiit', function (h, cast, receive, stmt) {
      scene().meshes(entity(h, stmt), function (mesh) {
        mesh.castShadow = cast !== 0;
        mesh.receiveShadow = receive !== 0;
      });
    });
    def('entity_texture', 'iist', function (h, tex, slot, stmt) {
      const g = scene();
      const rec = entity(h, stmt);
      const prop = SLOTS.get(slot.toLowerCase());
      const t = tex === 0 ? null : g.textures.get(tex);
      if (prop === undefined || t === undefined) fail(5, stmt);
      g.materials(rec, function (m) {
        m[prop] = t ? t.tex : null;
        if (prop === 'map') cutout(m, !!(t && t.alpha));
        m.needsUpdate = true;
      });
    });

    // Textures (rows 158-161).
    def('load_texture', 'st', function (path, stmt) {
      if (!R.validAssetPath(path)) fail(52, stmt);
      host.pending = { kind: 'asset', type: 'texture', path: path, stmt: stmt };
      return 1;
    });
    def('create_texture', 'it', function (img, stmt) {
      const g = scene();
      const im = host.gfx ? host.gfx.images.get(img) : undefined;
      if (!im) fail(5, stmt);
      g.textureRoom(stmt);
      if (g.model) return g.addTexture(null, im.w, im.h, false);
      if (im.live && typeof document !== 'undefined') {
        // the live camera image keeps its texture current: cam.js redraws texCanvas on every frame
        if (!im.texCanvas) im.texCanvas = document.createElement('canvas');
        im.texCanvas.width = im.w;
        im.texCanvas.height = im.h;
        const cx = im.texCanvas.getContext('2d');
        if (im.bitmap) cx.drawImage(im.bitmap, 0, 0, im.w, im.h);
        const live = R.g3dAssets.textureFromCanvas(im.texCanvas);
        (im.textures = im.textures || []).push(live);
        return g.addTexture(live, im.w, im.h, false);
      }
      const px = g.imageRGBA(im);
      return g.addTexture(R.g3dAssets.textureFromRGBA(im.w, im.h, px.rgba), im.w, im.h, px.alpha);
    });
    def('texture_repeat', 'iddt', function (tex, u, v, stmt) {
      const g = scene();
      const t = g.textures.get(tex);
      if (!t || !(u > 0 && v > 0)) fail(5, stmt);
      g.repeat(t, u, v);
    });
    def('free_texture', 'it', function (tex, stmt) {
      const g = scene();
      const t = g.textures.get(tex);
      if (!t) fail(5, stmt);
      const liveImg = host.gfx && host.gfx.liveHandle ? host.gfx.images.get(host.gfx.liveHandle) : null;
      if (liveImg && liveImg.textures) liveImg.textures = liveImg.textures.filter((x) => x !== t.tex);
      g.freeTexture(t);
    });

    // Lights (rows 162-166).
    def('create_light', 'sidt', function (kind, color, intensity, stmt) {
      const g = scene();
      const k = kind.toLowerCase();
      const fallback = LIGHT_DEFAULTS.get(k);
      if (fallback === undefined || (!(intensity >= 0) && intensity !== -1)) fail(5, stmt);
      g.room(stmt);
      const rec = g.register('light', g.light(k, color, intensity === -1 ? fallback : intensity), g.scene);
      rec.light = k;
      return rec.h;
    });
    def('light_color', 'iidit', function (h, color, intensity, ground, stmt) {
      const rec = entity(h, stmt, LIGHT);
      if (!(intensity >= 0)) fail(5, stmt);
      if (!rec.obj.isLight) return;
      rec.obj.color.setHex(color & RGB_MASK);
      rec.obj.intensity = intensity;
      if (rec.light === 'hemisphere') rec.obj.groundColor.setHex(ground & RGB_MASK);
    });
    def('light_range', 'idt', function (h, distance, stmt) {
      const rec = entity(h, stmt, LIGHT);
      if ((rec.light !== 'point' && rec.light !== 'spot') || !(distance >= 0)) fail(5, stmt);
      if (rec.obj.isLight) rec.obj.distance = distance;
    });
    def('light_cone', 'iddt', function (h, angle, penumbra, stmt) {
      const rec = entity(h, stmt, LIGHT);
      if (rec.light !== 'spot' || !(angle > 0 && angle <= 90) || !(penumbra >= 0 && penumbra <= 1)) fail(5, stmt);
      if (!rec.obj.isLight) return;
      rec.obj.angle = angle * D2R;
      rec.obj.penumbra = penumbra;
    });
    def('light_shadow', 'iiidt', function (h, on, size, range, stmt) {
      const rec = entity(h, stmt, LIGHT);
      if (rec.light === 'ambient' || rec.light === 'hemisphere' || !(size >= 256 && size <= 4096 && (size & (size - 1)) === 0)) fail(5, stmt);
      scene().shadow(rec, on, size, range);
    });

    // Particles, points and animation (rows 167-175).
    def('create_emitter', 'iit', function (max, tex, stmt) {
      const g = scene();
      const t = tex === 0 ? null : g.textures.get(tex);
      if (!(max >= 1 && max <= 20000) || t === undefined) fail(5, stmt);
      g.room(stmt);
      const rec = g.register('emitter', g.model ? g.pivot() : R.g3dFx.createEmitter(max, t ? t.tex : null), g.scene);
      rec.emitter = { max: max, rate: 0, life: 1, speed: 1, spread: 0, gx: 0, gy: 0, gz: 0, startColor: 0xffffff, endColor: 0xffffff, startSize: 0.1, endSize: 0.1 };
      return rec.h;
    });
    def('emitter_rate', 'iddt', function (h, rate, life, stmt) {
      const rec = entity(h, stmt, EMITTER);
      if (!(rate >= 0 && life > 0)) fail(5, stmt);
      rec.emitter.rate = rate;
      rec.emitter.life = life;
      if (!scene().model) R.g3dFx.configure(rec, 'rate', [rate, life]);
    });
    def('emitter_motion', 'idddddt', function (h, speed, spread, gx, gy, gz, stmt) {
      const rec = entity(h, stmt, EMITTER);
      if (!(spread >= 0 && spread <= 180)) fail(5, stmt);
      const e = rec.emitter;
      e.speed = speed;
      e.spread = spread;
      e.gx = gx;
      e.gy = gy;
      e.gz = gz;
      if (!scene().model) R.g3dFx.configure(rec, 'motion', [speed, spread, gx, gy, gz]);
    });
    def('emitter_look', 'iiiddt', function (h, startColor, endColor, startSize, endSize, stmt) {
      const rec = entity(h, stmt, EMITTER);
      if (!(startSize >= 0 && endSize >= 0)) fail(5, stmt);
      const e = rec.emitter;
      e.startColor = startColor & RGB_MASK;
      e.endColor = endColor & RGB_MASK;
      e.startSize = startSize;
      e.endSize = endSize;
      if (!scene().model) R.g3dFx.configure(rec, 'look', [e.startColor, e.endColor, startSize, endSize]);
    });
    def('emit_burst', 'iit', function (h, count, stmt) {
      const rec = entity(h, stmt, EMITTER);
      if (count < 0) fail(5, stmt);
      if (!scene().model) R.g3dFx.burst(rec, count);
    });
    def('create_points', 'dt', function (size, stmt) {
      const g = scene();
      if (!(size > 0)) fail(5, stmt);
      g.room(stmt);
      return addTop('points', g.model ? g.pivot() : R.g3dFx.createPoints(size));
    });
    def('add_point', 'idddit', function (h, x, y, z, color, stmt) {
      const rec = entity(h, stmt, POINTS);
      if (rec.points >= POINTS_MAX) fail(7, stmt);
      if (!scene().model) R.g3dFx.addPoint(rec, x, y, z, color & RGB_MASK);
      rec.points++;
    });
    def('animate', 'iidt', function (h, clip, speed, stmt) {
      const rec = entity(h, stmt);
      if (clip < -1 || !Number.isFinite(speed)) fail(5, stmt);
      const g = scene();
      if (!g.model) R.g3dAssets.animate(g, rec, clip, speed);
    });
    def('animation_count', 'it', function (h, stmt) {
      const rec = entity(h, stmt);
      return scene().model ? 0 : R.g3dAssets.clipCount(rec);
    });
    def('animation_name', 'iit', function (h, clip, stmt) {
      return host.writeStr(entity(h, stmt).clips?.[clip]?.name || '');
    });
    def('play_animation', 'isdit', function (h, name, speed, looping, stmt) {
      const rec = entity(h, stmt);
      if (!Number.isFinite(speed)) fail(5, stmt);
      if (!rec.clips || !name) return;
      const key = name.toLowerCase();
      const index = rec.clips.findIndex(clip => clip.name.toLowerCase() === key);
      if (index >= 0) R.g3dAssets.animate(scene(), rec, index, speed, !!looping, true);
    });
    def('animation_playing', 'it', function (h, stmt) {
      const rec = entity(h, stmt);
      return !scene().model && R.g3dAssets.playing(scene(), rec) ? -1 : 0;
    });
  }

  R.modules.gfx3d = installG3d;
})();
