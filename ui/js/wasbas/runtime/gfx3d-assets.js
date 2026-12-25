// WasBas real 3D assets (P6 Part 0 §7.3, §7.4). Classic script, loaded on demand for the real runtime only, after
// three-core.iife.js, three-loaders.iife.js and gfx3d-render.js. It touches no DOM at load time. R.g3dAssets:
//   - parseMesh(bytes, ext) parses a GLB, glTF, OBJ or STL file into {root, clips}. glTF goes through GLTFLoader with
//     the meshopt decoder after a check of its JSON: Draco, basisu, any other required extension GLTFLoader lacks,
//     and a buffer or image URI that is not data:, reject with 73. OBJ and STL meshes get the runtime's
//     MeshStandardMaterial (0xcccccc, roughness 0.6). Any other failure rejects with 53 and its reason. Meshes cast
//     and receive shadows, textures get 8x anisotropic filtering, and every GPU resource goes to R.g3dRender.own.
//   - textureFromRGBA(w, h, rgba) is a repeating, mipmapped sRGB texture of RGBA bytes whose row 0 is the image top
//     (v = 1).
//   - findChild(rec, name) is the first descendant, depth first, whose name matches name ignoring case, as given or
//     in the form GLTFLoader gives node names (P6 Part C, CR-C5).
//   - animate(g, rec, clip, speed), clipCount(rec) and advance(g, dt) play an entity's clips with one AnimationMixer
//     per entity: one clip at a time, looping or once. Clip -1 stops. Missing clips are ignored.
(function () {
  'use strict';

  const R = (globalThis.WasBasRuntime = globalThis.WasBasRuntime || {});

  const GLB_MAGIC = 0x46546c67;
  const CHUNK_JSON = 0x4e4f534a;
  const DRACO = 'KHR_draco_mesh_compression';
  const DETAIL_MAX = 200;
  const NAME_MAX = 80;
  const ANISOTROPY = 8;
  const TEXTURE_SIDE_MAX = 4096;
  const MESH_COLOR = 0xcccccc;
  const MESH_ROUGHNESS = 0.6;

  // SUPPORTED are the extensions GLTFLoader 0.186.1 implements (GLTFLoader.js:629-652) except Draco and basisu,
  // whose decoders the runtime does not ship.
  const SUPPORTED = new Set([
    'KHR_binary_glTF',
    'KHR_lights_punctual',
    'KHR_materials_clearcoat',
    'KHR_materials_dispersion',
    'KHR_materials_ior',
    'KHR_materials_sheen',
    'KHR_materials_specular',
    'KHR_materials_transmission',
    'KHR_materials_iridescence',
    'KHR_materials_anisotropy',
    'KHR_materials_unlit',
    'KHR_materials_volume',
    'KHR_texture_transform',
    'KHR_mesh_quantization',
    'KHR_materials_emissive_strength',
    'EXT_materials_bump',
    'EXT_texture_webp',
    'EXT_texture_avif',
    'EXT_meshopt_compression',
    'KHR_meshopt_compression',
    'EXT_mesh_gpu_instancing',
  ]);

  // mixers maps a scene record to the animation states of its entities: Map(Object3D -> {mixer, action, clip}).
  const mixers = new WeakMap();

  function unsupported(detail) {
    return new R.WasBasRuntimeError(73, -1, detail);
  }

  function broken(detail) {
    return new R.WasBasRuntimeError(53, -1, String(detail).slice(0, DETAIL_MAX));
  }

  // copyBytes returns the bytes as a Uint8Array that owns its whole buffer: the loaders read u8.buffer, and a Node
  // Buffer may share a larger one.
  function copyBytes(bytes) {
    const src = ArrayBuffer.isView(bytes) ? new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength) : new Uint8Array(bytes);
    const out = new Uint8Array(src.length);
    out.set(src);
    return out;
  }

  function parseJSON(u8, bad) {
    let json = null;
    try {
      json = JSON.parse(new TextDecoder().decode(u8));
    } catch (err) {
      json = null;
    }
    if (!json || typeof json !== 'object') throw broken(bad);
    return json;
  }

  // gltfJSON returns the JSON of a GLB (its first chunk) or of a glTF text file.
  function gltfJSON(u8) {
    const view = new DataView(u8.buffer);
    if (u8.length >= 4 && view.getUint32(0, true) === GLB_MAGIC) {
      const len = u8.length >= 20 ? view.getUint32(12, true) : 0;
      if (len === 0 || view.getUint32(16, true) !== CHUNK_JSON || 20 + len > u8.length) throw broken('not a valid GLB file');
      return parseJSON(u8.subarray(20, 20 + len), 'not a valid GLB file');
    }
    return parseJSON(u8, 'not a valid glTF file');
  }

  // dataBytes decodes a base64 data: URI, or returns null for any other form.
  function dataBytes(uri) {
    const m = /^data:[^,]*;base64,(.*)$/is.exec(uri);
    if (!m) return null;
    try {
      const bin = atob(m[1]);
      const out = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
      return out;
    } catch (err) {
      return null;
    }
  }

  // glbBin returns the BIN chunk of a GLB (the second chunk), or null.
  function glbBin(u8) {
    const view = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    if (u8.length < 28 || view.getUint32(0, true) !== GLB_MAGIC) return null;
    const jsonLen = view.getUint32(12, true);
    const at = 20 + jsonLen;
    if (at + 8 > u8.length) return null;
    const len = view.getUint32(at, true);
    return at + 8 + len <= u8.length ? u8.subarray(at + 8, at + 8 + len) : null;
  }

  // checkImageSizes refuses a glTF whose embedded image (bufferView or data: URI) declares a side over 4096, judged
  // from its header before anything decodes it (53, as LoadTexture gives for an oversize texture). An image whose
  // header is unknown or cut off is left to the loader.
  function checkImageSizes(json, u8) {
    if (!Array.isArray(json.images) || typeof R.imageHeaderSize !== 'function') return;
    const buffers = [];
    const bufferBytes = function (i) {
      if (!(i in buffers)) {
        const b = Array.isArray(json.buffers) ? json.buffers[i] : null;
        if (b && typeof b.uri === 'string') buffers[i] = dataBytes(b.uri);
        else buffers[i] = i === 0 && u8 ? glbBin(u8) : null;
      }
      return buffers[i];
    };
    for (const img of json.images) {
      if (!img || typeof img !== 'object') continue;
      let bytes = null;
      if (typeof img.uri === 'string') {
        bytes = dataBytes(img.uri);
      } else if (Number.isInteger(img.bufferView) && Array.isArray(json.bufferViews)) {
        const view = json.bufferViews[img.bufferView];
        const buf = view ? bufferBytes(view.buffer) : null;
        const off = view && Number.isInteger(view.byteOffset) ? view.byteOffset : 0;
        if (buf && view && off >= 0 && Number.isInteger(view.byteLength) && off + view.byteLength <= buf.length) bytes = buf.subarray(off, off + view.byteLength);
      }
      const size = bytes ? R.imageHeaderSize(bytes) : null;
      if (size && (size.width > TEXTURE_SIDE_MAX || size.height > TEXTURE_SIDE_MAX)) {
        throw broken('a glTF image is ' + size.width + 'x' + size.height + ' pixels, over the limit of ' + TEXTURE_SIDE_MAX);
      }
    }
  }

  // checkGltf raises 73 for what the runtime cannot load (Part 0 §7.4). GLTFLoader only warns about an unknown
  // required extension (GLTFLoader.js:535-537) and throws for Draco even when it is only used (:1951).
  function checkGltf(json, u8) {
    const required = Array.isArray(json.extensionsRequired) ? json.extensionsRequired : [];
    const used = Array.isArray(json.extensionsUsed) ? json.extensionsUsed : [];
    for (const name of required) {
      if (!SUPPORTED.has(name)) throw unsupported('glTF extension ' + String(name).slice(0, NAME_MAX) + ' is not supported');
    }
    if (used.indexOf(DRACO) >= 0) throw unsupported('glTF extension ' + DRACO + ' is not supported');
    checkImageSizes(json, u8);
    for (const list of [json.buffers, json.images]) {
      if (!Array.isArray(list)) continue;
      for (const item of list) {
        if (item && typeof item.uri === 'string' && !/^data:/i.test(item.uri)) throw unsupported('external glTF files are not supported');
      }
    }
  }

  function loadGltf(u8) {
    checkGltf(gltfJSON(u8), u8);
    const L = globalThis.WasBasThreeLoaders;
    const loader = new L.GLTFLoader();
    loader.setMeshoptDecoder(L.MeshoptDecoder);
    return new Promise(function (resolve, reject) {
      loader.parse(u8.buffer, '', function (gltf) {
        const root = gltf.scene || (gltf.scenes && gltf.scenes[0]);
        if (root) resolve({ root: root, clips: gltf.animations || [] });
        else reject(broken('the glTF file has no scene'));
      }, reject);
    });
  }

  // standardFor is the runtime's mesh material for OBJ and STL; it keeps from's name, flat shading and vertex colours.
  function standardFor(THREE, from) {
    const m = new THREE.MeshStandardMaterial({ color: MESH_COLOR, roughness: MESH_ROUGHNESS, metalness: 0 });
    if (from) {
      m.name = from.name;
      m.flatShading = !!from.flatShading;
      m.vertexColors = !!from.vertexColors;
    }
    return m;
  }

  // loadObj swaps OBJLoader's MeshPhongMaterial for the runtime's material; meshes that shared one keep sharing.
  function loadObj(u8) {
    const THREE = globalThis.WasBasThree;
    const root = new globalThis.WasBasThreeLoaders.OBJLoader().parse(new TextDecoder().decode(u8));
    const swapped = new Map();
    root.traverse(function (o) {
      if (!o.isMesh) return;
      const many = Array.isArray(o.material);
      const list = (many ? o.material : [o.material]).map(function (old) {
        if (!swapped.has(old)) swapped.set(old, standardFor(THREE, old));
        return swapped.get(old);
      });
      o.material = many ? list : list[0];
    });
    for (const old of swapped.keys()) old.dispose();
    return { root: root, clips: [] };
  }

  function loadStl(u8) {
    const THREE = globalThis.WasBasThree;
    const geo = new globalThis.WasBasThreeLoaders.STLLoader().parse(u8.buffer);
    const pos = geo.getAttribute('position');
    if (!pos || pos.count < 3) {
      geo.dispose();
      throw broken('the STL file holds no triangles');
    }
    const material = standardFor(THREE, null);
    material.vertexColors = !!geo.hasColors;
    const root = new THREE.Group();
    root.add(new THREE.Mesh(geo, material));
    return { root: root, clips: [] };
  }

  // prepare lets the meshes cast and receive shadows, sharpens textures at grazing angles and hands every GPU
  // resource below the root to R.g3dRender.own (P6 Part C, CR-C2).
  function prepare(loaded) {
    const list = new Set();
    loaded.root.traverse(function (o) {
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
      if (o.isSkinnedMesh && o.skeleton) list.add(o.skeleton);
      if (o.geometry) list.add(o.geometry);
      if (!o.material) return;
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        list.add(m);
        for (const key of Object.keys(m)) {
          const v = m[key];
          if (!v || !v.isTexture) continue;
          if (v.anisotropy < ANISOTROPY) v.anisotropy = ANISOTROPY;
          list.add(v);
        }
      }
    });
    R.g3dRender.own(loaded.root, Array.from(list));
    return loaded;
  }

  // parseMesh resolves with {root, clips} or rejects with WasBasRuntimeError 73 or 53 (Part 0 §7.3).
  function parseMesh(bytes, ext) {
    return new Promise(function (resolve) {
      const u8 = copyBytes(bytes);
      if (ext === 'obj') resolve(loadObj(u8));
      else if (ext === 'stl') resolve(loadStl(u8));
      else resolve(loadGltf(u8));
    }).then(prepare).catch(function (err) {
      if (err instanceof R.WasBasRuntimeError) throw err;
      throw broken(err && err.message ? err.message : String(err));
    });
  }

  // textureFromRGBA copies the rows bottom-up, so image row 0 lands at v = 1 (§5.1).
  function textureFromRGBA(w, h, rgba) {
    const THREE = globalThis.WasBasThree;
    const row = w * 4;
    const data = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) data.set(rgba.subarray((h - 1 - y) * row, (h - y) * row), y * row);
    const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.UnsignedByteType);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.anisotropy = ANISOTROPY;
    tex.needsUpdate = true;
    return tex;
  }

  // textureFromCanvas wraps a canvas that the caller keeps redrawing (the live camera image); the caller sets
  // needsUpdate after each draw. Row 0 of the canvas is the image top, like textureFromRGBA.
  function textureFromCanvas(canvas) {
    const THREE = globalThis.WasBasThree;
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.anisotropy = ANISOTROPY;
    tex.needsUpdate = true;
    return tex;
  }

  function findChild(rec, name) {
    const want = String(name).toLowerCase();
    if (!want) return null;
    const clean = globalThis.WasBasThree.PropertyBinding.sanitizeNodeName(String(name)).toLowerCase();
    let found = null;
    rec.obj.traverse(function (o) {
      if (found || o === rec.obj) return;
      const n = o.name.toLowerCase();
      if (n === want || n === clean) found = o;
    });
    return found;
  }

  function clipCount(rec) {
    return rec.clips ? rec.clips.length : 0;
  }

  function playing(g, rec) {
    const action = mixers.get(g)?.get(rec.obj)?.action;
    return !!action && action.isRunning();
  }

  // Numeric Animate adjusts a running clip. PlayAnimation explicitly restarts it.
  function animate(g, rec, clip, speed, looping = true, restart = false) {
    const THREE = globalThis.WasBasThree;
    let states = mixers.get(g);
    let state = states ? states.get(rec.obj) : undefined;
    if (clip === -1) {
      if (state && state.action) {
        state.mixer.stopAllAction();
        state.action = null;
        state.clip = -1;
      }
      return;
    }
    if (!(clip >= 0 && clip < clipCount(rec))) return;
    if (!states) {
      states = new Map();
      mixers.set(g, states);
    }
    if (!state) {
      state = { mixer: new THREE.AnimationMixer(rec.obj), action: null, clip: -1 };
      states.set(rec.obj, state);
    }
    if (restart || state.clip !== clip || state.looping !== looping) {
      if (state.action) state.action.stop();
      state.action = state.mixer.clipAction(rec.clips[clip]);
      state.action.reset();
      state.action.setLoop(looping ? THREE.LoopRepeat : THREE.LoopOnce, looping ? Infinity : 1);
      state.action.clampWhenFinished = !looping;
      if (speed < 0) state.action.time = rec.clips[clip].duration;
      state.action.play();
      state.clip = clip;
      state.looping = looping;
    }
    state.action.timeScale = speed;
  }

  // advance moves every playing clip of g by dt seconds and drops the states of freed entities.
  function advance(g, dt) {
    const states = mixers.get(g);
    if (!states) return;
    for (const [obj, state] of states) {
      if (!g.handleOf.has(obj)) {
        state.mixer.stopAllAction();
        state.mixer.uncacheRoot(obj);
        states.delete(obj);
      } else if (state.action) {
        state.mixer.update(dt);
      }
    }
  }

  R.g3dAssets = {
    parseMesh: parseMesh,
    textureFromRGBA: textureFromRGBA,
    textureFromCanvas: textureFromCanvas,
    findChild: findChild,
    animate: animate,
    playing: playing,
    clipCount: clipCount,
    advance: advance,
  };
})();
