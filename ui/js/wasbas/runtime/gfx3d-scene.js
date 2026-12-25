// WasBas 3D scene helper (P6 Part 0 §7.3, P6-3). Classic script, loaded on demand after the vendor bundle
// three-core.iife.js and before gfx3d.js. R.createG3dScene(host, options) builds host.g3d: the three scene, the
// entity and texture tables, the world settings and the helpers that gfx3d.js and physics.js share (P6 Part B
// contract B.2-B.4). It is the only runtime file that reads globalThis.WasBasThree. In model mode
// (host.g3dModel) every entity is a plain Object3D without geometry or material, so Node runs three's real
// transform math without WebGL; the Go interpreter ports the same operations (internal/wasbas/host/g3d.go).
(function () {
  'use strict';

  const R = (globalThis.WasBasRuntime = globalThis.WasBasRuntime || {});

  const ENTITIES_MAX = 50000;
  const TEXTURES_MAX = 1024;
  const RGB_MASK = 0xffffff;
  const SPOT_ANGLE = Math.PI / 6;
  const SPOT_PENUMBRA = 0.2;
  const SLOT_PROPS = ['map', 'emissiveMap', 'normalMap', 'roughnessMap', 'bumpMap'];

  // defaultWorld is the start state of the world settings (contract B.2).
  function defaultWorld() {
    return {
      clearColor: 0,
      fog: { color: 0, near: 0, far: 0, density: 0 },
      sky: null,
      sun: null,
      environment: 1,
      shadows: false,
      exposure: 1,
      bloom: { strength: 0, radius: 0, threshold: 0 },
      version: 0,
    };
  }

  function createG3dScene(host, options) {
    const THREE = globalThis.WasBasThree;
    if (!THREE || typeof THREE.Scene !== 'function') throw new Error('wasbas: WasBasThree is not loaded');
    const model = !!host.g3dModel;
    const tv = new THREE.Vector3();
    const tt = new THREE.Vector3();
    const ts = new THREE.Vector3();
    const tm = new THREE.Matrix4();
    const tq = new THREE.Quaternion();
    const te = new THREE.Euler(0, 0, 0, 'YXZ');
    const tc = new THREE.Color();
    const g = {
      three: THREE,
      scene: new THREE.Scene(),
      model: model,
      options: options || {},
      entities: new Map(),
      handleOf: new WeakMap(),
      textures: new Map(),
      world: defaultWorld(),
      nextEntity: 1,
      nextTexture: 1,
      cameras: [],
      memo: new Map(),
      dirty: new Set(),
      picked: { h: 0, x: 0, y: 0, z: 0 },
      projected: { x: 0, y: 0 },
      renderCamera: 0,
      pendingExt: '',
      owned: new Set(),
      retired: [],
      matOwner: new WeakMap(),
      modelTextures: new Set(),
      geoCache: new Map(),
    };
    const owned = g.owned;

    function release(res) {
      owned.delete(res);
      res.dispose();
    }

    // room raises 7 at stmt when 50,000 entities are live (Part 0 §5 common errors).
    g.room = function (stmt) {
      if (g.entities.size >= ENTITIES_MAX) throw new R.WasBasRuntimeError(7, stmt);
    };

    // register gives obj the next entity handle. parent (an Object3D) receives obj first when given.
    // reorder('YXZ') switches the Euler order and keeps the orientation (P6-9), so a loaded child keeps its pose.
    g.register = function (kind, obj, parent) {
      if (parent) parent.add(obj);
      obj.rotation.reorder('YXZ');
      const h = g.nextEntity++;
      const rec = { h: h, kind: kind, obj: obj, light: '', ortho: 0, pickable: true, build: null, points: 0, clips: null, emitter: null };
      g.entities.set(h, rec);
      g.handleOf.set(obj, h);
      if (kind === 'camera') g.cameras.push(h);
      return rec;
    };

    // forget drops one handle: its tables, its body, its looping voices and a built geometry.
    function forget(h) {
      const rec = g.entities.get(h);
      g.entities.delete(h);
      g.handleOf.delete(rec.obj);
      g.dirty.delete(rec);
      const i = g.cameras.indexOf(h);
      if (i >= 0) g.cameras.splice(i, 1);
      if (!model && rec.kind === 'built') release(rec.obj.geometry);
      if (!model && rec.obj.isLight && rec.obj.shadow && rec.obj.shadow.map) {
        rec.obj.shadow.map.dispose();
        rec.obj.shadow.map = null;
      }
      if (host.phys) host.phys.entityFreed(h);
      if (host.snd && typeof host.snd.freeEntity === 'function') host.snd.freeEntity(h);
    }

    // texturesOf lists the textures a material holds.
    function texturesOf(m) {
      const list = [];
      for (const key of Object.keys(m)) if (m[key] && m[key].isTexture) list.push(m[key]);
      return list;
    }

    // freeModelTextures disposes the loaded-model textures of the freed materials in gpu, unless a material still in
    // the scene (a CopyEntity copy that shares them, another entity) or a LoadTexture texture uses them.
    function freeModelTextures(gpu) {
      if (g.modelTextures.size === 0) return;
      const candidates = new Set();
      for (const res of gpu) {
        if (!res.isMaterial) continue;
        for (const t of texturesOf(res)) if (g.modelTextures.has(t)) candidates.add(t);
      }
      if (candidates.size === 0) return;
      for (const t of g.textures.values()) candidates.delete(t.tex);
      g.scene.traverse(function (o) {
        if (!o.material || candidates.size === 0) return;
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) for (const t of texturesOf(m)) candidates.delete(t);
      });
      for (const t of candidates) {
        g.modelTextures.delete(t);
        if (owned.has(t)) {
          if (t.image && typeof t.image.close === 'function') t.image.close();
          t.dispose();
        }
      }
    }

    // modelTextureRoom counts the textures of a loaded model against the 1,024 cap (7) and registers them.
    g.modelTextureRoom = function (root, stmt) {
      const fresh = new Set();
      root.traverse(function (o) {
        if (!o.material) return;
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
          for (const t of texturesOf(m)) if (!g.modelTextures.has(t)) fresh.add(t);
        }
      });
      if (g.textures.size + g.modelTextures.size + fresh.size > TEXTURES_MAX) throw new R.WasBasRuntimeError(7, stmt);
      for (const t of fresh) g.modelTextures.add(t);
    };

    // free removes rec's subtree from the scene and frees every handle in it (FreeEntity, §5.1). In real mode it also
    // disposes the subtree's geometries and materials that owned holds, except geoCache's shared primitive geometries;
    // LoadTexture textures stay, because an image may be shared; a loaded model's textures go too, unless a live entity still uses them. A built mesh's geometry and a material that only the
    // freed mesh used leave owned, so a program that rebuilds meshes every frame keeps none of the old ones. Any other
    // disposed resource stays in owned: a live copy that still shares it is uploaded again at its next draw, and the
    // run end disposes it once more. Materials wait in retired until the next frame is drawn: three deletes a shader
    // program with its last material, and a mesh built to replace the freed one needs that program again. Loaded
    // meshes, emitters and point clouds join owned at their first frame (R.g3dRender.own); one freed before that is
    // freed by that frame instead.
    g.free = function (rec) {
      const handles = [];
      const gpu = new Set();
      const sole = new Set();
      rec.obj.traverse(function (o) {
        const h = g.handleOf.get(o);
        if (h !== undefined) handles.push(h);
        if (model) return;
        if (o.isSkinnedMesh && o.skeleton && owned.has(o.skeleton)) release(o.skeleton);
        if (o.geometry) gpu.add(o.geometry);
        if (o.geometry && h !== undefined && g.entities.get(h).kind === 'built') sole.add(o.geometry);
        if (o.material) {
          for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
            gpu.add(m);
            if (g.matOwner.get(m) === o) sole.add(m);
          }
        }
      });
      rec.obj.removeFromParent();
      for (const h of handles) forget(h);
      if (gpu.size === 0) return;
      freeModelTextures(gpu);
      const primitives = new Set(g.geoCache.values());
      for (const res of gpu) {
        if (!owned.has(res) || primitives.has(res)) continue;
        if (res.isMaterial) g.retired.push(res);
        else res.dispose();
        if (sole.has(res)) owned.delete(res);
      }
    };

    // clear frees every entity and texture (ClearWorld); the handle counters and the world settings stay.
    g.clear = function () {
      for (const h of Array.from(g.entities.keys())) forget(h);
      g.scene.clear();
      g.memo.clear();
      for (const t of g.textures.values()) if (t.tex) release(t.tex);
      g.textures.clear();
      g.modelTextures.clear();
    };

    // contains reports whether a is b or one of b's ancestors (the EntityParent cycle check).
    g.contains = function (a, b) {
      for (let o = b; o; o = o.parent) if (o === a) return true;
      return false;
    };

    // lookAt is Object3D.lookAt (Object3D.js:694-734) with its camera and light branch for every kind, so the
    // entity's -Z axis faces x, y, z (Part 0 §6.1, P6-9).
    g.lookAt = function (obj, x, y, z) {
      tt.set(x, y, z);
      const parent = obj.parent;
      obj.updateWorldMatrix(true, false);
      tv.setFromMatrixPosition(obj.matrixWorld);
      tm.lookAt(tv, tt, obj.up);
      obj.quaternion.setFromRotationMatrix(tm);
      if (parent) {
        tm.extractRotation(parent.matrixWorld);
        tq.setFromRotationMatrix(tm);
        obj.quaternion.premultiply(tq.invert());
      }
    };

    // turn multiplies obj's quaternion by the YXZ rotation x, y, z in radians (TurnEntity, §6.1).
    g.turn = function (obj, x, y, z) {
      obj.quaternion.multiply(tq.setFromEuler(te.set(x, y, z)));
    };

    // worldOf returns obj's world matrix elements (column-major, live) after updating its parents.
    g.worldOf = function (obj) {
      obj.updateWorldMatrix(true, false);
      return obj.matrixWorld.elements;
    };

    // pose is obj's world position and orientation for the sound listener (contract B.7).
    g.pose = function (obj) {
      obj.updateWorldMatrix(true, false);
      obj.matrixWorld.decompose(tv, tq, ts);
      return { position: [tv.x, tv.y, tv.z], quaternion: [tq.x, tq.y, tq.z, tq.w] };
    };

    // toLocal converts the world point x, y, z into parent's space (Object3D.worldToLocal).
    g.toLocal = function (parent, x, y, z) {
      return parent.worldToLocal(tv.set(x, y, z));
    };

    g.pivot = function () {
      return new THREE.Object3D();
    };

    g.placeholder = function (name) {
      const o = new THREE.Object3D();
      o.name = name;
      return o;
    };

    function cached(key, make) {
      let geo = g.geoCache.get(key);
      if (!geo) {
        geo = make();
        g.geoCache.set(key, geo);
        owned.add(geo);
      }
      return geo;
    }

    function standard(geo, vertexColors) {
      const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, metalness: 0, vertexColors: vertexColors });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      g.matOwner.set(mat, mesh);
      owned.add(mat);
      return mesh;
    }

    // primitive is a new primitive mesh (§5.1): shape 'cube', 'sphere', 'cylinder', 'cone', 'plane' or 'torus'.
    // a is the segment count (the plane divisions; the thickness for a torus), b the torus segments. Sizes
    // are 1 m; the plane lies in XZ facing +Y; the torus has outer diameter 1 and tube diameter = thickness.
    g.primitive = function (shape, a, b) {
      if (model) return new THREE.Object3D();
      switch (shape) {
        case 'cube':
          return standard(cached('cube', function () {
            return new THREE.BoxGeometry(1, 1, 1);
          }), false);
        case 'sphere':
          return standard(cached('sphere:' + a, function () {
            return new THREE.SphereGeometry(0.5, a, Math.max(2, Math.round(a / 2)));
          }), false);
        case 'cylinder':
          return standard(cached('cylinder:' + a, function () {
            return new THREE.CylinderGeometry(0.5, 0.5, 1, a);
          }), false);
        case 'cone':
          return standard(cached('cone:' + a, function () {
            return new THREE.ConeGeometry(0.5, 1, a);
          }), false);
        case 'plane':
          return standard(cached('plane:' + a, function () {
            return new THREE.PlaneGeometry(1, 1, a, a).rotateX(-Math.PI / 2);
          }), false);
        default:
          return standard(cached('torus:' + a + ':' + b, function () {
            return new THREE.TorusGeometry(0.5 - a / 2, a / 2, Math.max(3, Math.round(b / 2)), b);
          }), false);
      }
    };

    // builtMesh is the object of CreateMesh: an empty geometry with vertex colours.
    g.builtMesh = function () {
      if (model) return new THREE.Object3D();
      const geo = new THREE.BufferGeometry();
      owned.add(geo);
      return standard(geo, true);
    };

    g.newBuild = function () {
      return { verts: 0, tris: 0, pos: model ? null : [], uv: model ? null : [], col: model ? null : [], idx: model ? null : [] };
    };

    // addVertex appends a white vertex and returns its index (AddVertex).
    g.addVertex = function (rec, x, y, z, u, v) {
      const b = rec.build;
      if (b.pos) {
        b.pos.push(x, y, z);
        b.uv.push(u, v);
        b.col.push(1, 1, 1);
        g.dirty.add(rec);
      }
      return b.verts++;
    };

    g.addTriangle = function (rec, a, b, c) {
      const build = rec.build;
      if (build.idx) {
        build.idx.push(a, b, c);
        g.dirty.add(rec);
      }
      build.tris++;
    };

    // vertexColor stores an sRGB colour as linear floats, as three's Color.setHex does.
    g.vertexColor = function (rec, i, color) {
      const b = rec.build;
      if (!b.col) return;
      tc.setHex(color & RGB_MASK);
      b.col[3 * i] = tc.r;
      b.col[3 * i + 1] = tc.g;
      b.col[3 * i + 2] = tc.b;
      g.dirty.add(rec);
    };

    // flush rebuilds the geometry of every changed built mesh (RenderWorld, CopyEntity; D1 calls it before a
    // collider is made).
    g.flush = function () {
      for (const rec of g.dirty) {
        const b = rec.build;
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
        geo.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3));
        geo.setIndex(b.idx);
        geo.computeVertexNormals();
        geo.computeBoundingBox();
        geo.computeBoundingSphere();
        release(rec.obj.geometry);
        rec.obj.geometry = geo;
        owned.add(geo);
      }
      g.dirty.clear();
    };

    g.camera = function (fov) {
      if (model) return new THREE.Object3D();
      const gfx = host.gfx;
      return new THREE.PerspectiveCamera(fov, gfx ? gfx.width / gfx.height : 16 / 9, 0.1, 1000);
    };

    // light makes a light object (contract B.3, change request 4): directional and spot lights sit at the origin
    // with an unregistered target child at (0, 0, -1), so they shine along their local -Z; a hemisphere light
    // keeps three's position (0, 1, 0), its sky direction. Model mode: an Object3D at the same position.
    g.light = function (kind, color, intensity) {
      if (model) {
        const o = new THREE.Object3D();
        if (kind === 'hemisphere') o.position.set(0, 1, 0);
        return o;
      }
      const c = new THREE.Color(color & RGB_MASK);
      let light;
      if (kind === 'ambient') light = new THREE.AmbientLight(c, intensity);
      else if (kind === 'hemisphere') light = new THREE.HemisphereLight(c, new THREE.Color(0), intensity);
      else if (kind === 'directional') light = new THREE.DirectionalLight(c, intensity);
      else if (kind === 'point') light = new THREE.PointLight(c, intensity, 0, 2);
      else light = new THREE.SpotLight(c, intensity, 0, SPOT_ANGLE, SPOT_PENUMBRA, 2);
      if (kind === 'directional' || kind === 'spot') {
        light.position.set(0, 0, 0);
        const target = new THREE.Object3D();
        target.position.set(0, 0, -1);
        light.add(target);
        light.target = target;
      }
      return light;
    };

    // shadow configures a light's shadow map (LightShadow, change request 5).
    g.shadow = function (rec, on, size, range) {
      if (model) return;
      const light = rec.obj;
      const r = range > 0 ? range : 20;
      light.castShadow = on !== 0;
      light.shadow.mapSize.set(size, size);
      // Depth bias of about 5 mm and a normal offset of 1.5 shadow texels for a directional light, whose box is 8r
      // deep; a PCF radius of 2 texels gives soft edges without acne (P6 Part C, CR-C3).
      const directional = rec.light === 'directional';
      light.shadow.bias = directional ? -0.005 / (8 * r) : -0.0005;
      light.shadow.normalBias = directional ? (3 * r) / size : 0.02;
      light.shadow.radius = 2;
      const cam = light.shadow.camera;
      if (rec.light === 'directional') {
        cam.left = -r;
        cam.right = r;
        cam.top = r;
        cam.bottom = -r;
        cam.near = -4 * r;
        cam.far = 4 * r;
      } else {
        cam.far = r;
      }
      cam.updateProjectionMatrix();
      if (light.shadow.map) {
        light.shadow.map.dispose();
        light.shadow.map = null;
      }
    };

    // copy clones rec's object for CopyEntity: children come along without handles, and a built mesh gets its own
    // geometry. The materials stay shared until their first write: the source gives up owning them, so that write,
    // from either side, copies the material first, and neither the copy nor the source shows the other's paint (§5.1).
    g.copy = function (rec) {
      if (rec.kind === 'built' && !model) g.flush();
      const obj = rec.obj.clone();
      if (model) return obj;
      // Three's normal clone retains a SkinnedMesh's original skeleton. Bind
      // each copied skin to the bones in its own subtree before either moves.
      if (rec.kind === 'model') {
        const nodes = new Map();
        function pair(source, copy) {
          nodes.set(source, copy);
          source.children.forEach((child, i) => pair(child, copy.children[i]));
        }
        pair(rec.obj, obj);
        for (const [source, copy] of nodes) {
          if (!source.isSkinnedMesh) continue;
          const skeleton = source.skeleton.clone();
          skeleton.bones = source.skeleton.bones.map(bone => nodes.get(bone) || bone);
          copy.bind(skeleton, source.bindMatrix);
          owned.add(skeleton);
        }
      }
      if (rec.kind === 'built') {
        obj.geometry = obj.geometry.clone();
        owned.add(obj.geometry);
      }
      rec.obj.traverse(function (o) {
        if (!o.isMesh || !o.material) return;
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) g.matOwner.delete(m);
      });
      return obj;
    };

    // materials calls fn(material) for every mesh material in rec's subtree. A material the mesh does not own (a
    // loaded one, or one that CopyEntity left shared) is copied first, so a copy and its source never repaint each
    // other (§5.1). Model mode keeps no materials.
    g.materials = function (rec, fn) {
      if (model) return;
      rec.obj.traverse(function (o) {
        if (!o.isMesh || !o.material) return;
        const many = Array.isArray(o.material);
        const list = many ? o.material.slice() : [o.material];
        for (let i = 0; i < list.length; i++) {
          if (g.matOwner.get(list[i]) !== o) {
            list[i] = list[i].clone();
            g.matOwner.set(list[i], o);
            owned.add(list[i]);
          }
          fn(list[i]);
        }
        o.material = many ? list : list[0];
      });
    };

    // meshes calls fn(mesh) for every mesh in rec's subtree (EntityShadow).
    g.meshes = function (rec, fn) {
      if (model) return;
      rec.obj.traverse(function (o) {
        if (o.isMesh) fn(o);
      });
    };

    // textureRoom raises 7 at stmt when 1,024 textures are live.
    g.textureRoom = function (stmt) {
      if (g.textures.size + g.modelTextures.size >= TEXTURES_MAX) throw new R.WasBasRuntimeError(7, stmt);
    };

    // addTexture registers a texture (tex null in model mode and for Node LoadTexture) and returns its handle.
    g.addTexture = function (tex, w, h, alpha) {
      const id = g.nextTexture++;
      g.textures.set(id, { h: id, tex: tex, width: w, height: h, alpha: alpha, repeatU: 1, repeatV: 1 });
      if (tex) owned.add(tex);
      return id;
    };

    // freeTexture drops a texture and clears every material slot that still shows it.
    g.freeTexture = function (trec) {
      g.textures.delete(trec.h);
      if (!trec.tex) return;
      g.scene.traverse(function (o) {
        if (!o.isMesh || !o.material) return;
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
          for (const prop of SLOT_PROPS) {
            if (m[prop] === trec.tex) {
              m[prop] = null;
              m.needsUpdate = true;
            }
          }
        }
      });
      release(trec.tex);
    };

    // repeat sets a texture's UV repeat (TextureRepeat).
    g.repeat = function (trec, u, v) {
      trec.repeatU = u;
      trec.repeatV = v;
      if (!trec.tex) return;
      trec.tex.wrapS = THREE.RepeatWrapping;
      trec.tex.wrapT = THREE.RepeatWrapping;
      trec.tex.repeat.set(u, v);
      trec.tex.needsUpdate = true;
    };

    // imageRGBA turns a 2D image of gfx2d.js (pixels 0xRRGGBB, -1 transparent, row 0 on top) into RGBA bytes
    // for CreateTexture; alpha is true when a pixel is transparent. Transparent pixels carry the colour of the
    // last opaque pixel before them, so that filtering does not blend black into the edges.
    g.imageRGBA = function (im) {
      const n = im.w * im.h;
      const rgba = new Uint8Array(n * 4);
      let alpha = false;
      let last = 0;
      for (let i = 0, j = 0; i < n; i++, j += 4) {
        const px = im.pixels[i];
        if (px < 0) alpha = true;
        else {
          last = px;
          rgba[j + 3] = 255;
        }
        rgba[j] = (last >> 16) & 255;
        rgba[j + 1] = (last >> 8) & 255;
        rgba[j + 2] = last & 255;
      }
      return { rgba: rgba, alpha: alpha };
    };

    g.hasAlpha = function (rgba) {
      for (let j = 3; j < rgba.length; j += 4) if (rgba[j] < 255) return true;
      return false;
    };

    // applyFog mirrors world.fog on the scene in real mode (WorldFog, WorldFogDensity).
    g.applyFog = function () {
      if (model) return;
      const f = g.world.fog;
      if (f.density > 0) g.scene.fog = new THREE.FogExp2(f.color, f.density);
      else if (f.far > 0) g.scene.fog = new THREE.Fog(f.color, f.near, f.far);
      else g.scene.fog = null;
    };

    return g;
  }

  R.createG3dScene = createG3dScene;
})();
