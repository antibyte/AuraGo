// WasBas real 3D render pipeline (P6 Part 0 §7.2, P6-7). Classic script, loaded on demand for the real runtime only,
// after three-core.iife.js, gfx3d-scene.js and gfx3d.js. It touches no DOM at load time. R.g3dRender:
//   - frame(g, camRec, device) draws one RenderWorld picture of the scene record g (host.g3d) through the camera
//     record camRec. One three WebGLRenderer per device works on the device's own WebGL2 context (gfx-webgl.js,
//     Part 0 §7.1) and is never resized. The scene goes into a 4x multisampled HalfFloat target (UnsignedByte
//     without EXT_color_buffer_float), bloom (UnrealBloomPass with a clamped, subtractive high pass) adds to that
//     target when its strength is above 0, and three's OutputShader (ACES filmic, exposure, sRGB) writes an RGBA8
//     target. The device draws that texture as one full-screen layer. renderer.resetState() runs before and after
//     the three work.
//   - The backdrop is a gradient dome (WorldSky) or three's Sky with the WorldSun direction and its radiance times
//     SKY_SCALE, on the far plane. A twin without the sun disc becomes the environment map through PMREMGenerator,
//     so PBR metals reflect the sky. The map is rebuilt when the sky changes or the context comes back.
//   - own(root, list) takes GPU resources made outside a frame (loaded meshes, emitters, point clouds). frame and
//     dispose move those whose root has a handle into g.owned and free the rest (P6 Part C, CR-C2).
//   - viewCamera(camRec, w, h) is the three camera a camera record draws with on a w x h screen: its perspective
//     camera, or an orthographic twin for CameraOrtho. Picking and projection (gfx3d-fx.js) use it too.
//   - dispose(g) frees the geometries, materials, textures, sky, environment and render targets of a run.
(function () {
  'use strict';

  const R = (globalThis.WasBasRuntime = globalThis.WasBasRuntime || {});

  const MSAA_SAMPLES = 4;
  const ENV_SIZE = 256;
  const ENV_NEAR = 0.1;
  const ENV_FAR = 100;
  const SKY_RAYLEIGH = 2;
  const D2R = Math.PI / 180;

  // three's Sky comes out about ten times too bright for WasBas lights: with the sun at 10 degrees it gives 3.6
  // overhead and 28 in the aureole, and its environment light outshines a directional light of 3 on the ground four
  // to eight times (P6 Part C, CR-C7). makeSun multiplies the Sky's output by SKY_SCALE by rewriting SKY_ANCHOR, the
  // colour line of three 0.186.1's Sky fragment shader.
  const SKY_SCALE = 0.1;
  const SKY_ANCHOR = 'gl_FragColor = vec4( texColor, 1.0 );';

  // Bloom's high pass (CR-C7): a texel of luminance v adds min(v - threshold, BLOOM_CLAMP) of light in its own hue,
  // so a sun disc or a metal glint glows like a bright emitter instead of flooding the frame. three's
  // LuminosityHighPassShader passes the whole texel once v is above the threshold. Half floats overflow to infinity
  // above 65504, so the texel is capped first. luminance() comes from three's ShaderMaterial prefix.
  const BLOOM_CLAMP = 8;
  const BLOOM_HIGH_PASS = [
    'uniform sampler2D tDiffuse;',
    'uniform float luminosityThreshold;',
    'varying vec2 vUv;',
    'void main() {',
    '  vec3 c = min(texture2D(tDiffuse, vUv).rgb, vec3(60000.0));',
    '  float v = luminance(c);',
    '  float excess = clamp(v - luminosityThreshold, 0.0, ' + BLOOM_CLAMP.toFixed(1) + ');',
    '  gl_FragColor = vec4(c * (excess / max(v, 1e-4)), 1.0);',
    '}',
  ].join('\n');

  // The dome is a box centred on the camera, so its local position is the view direction. z = w puts every fragment
  // on the far plane, behind all geometry, as three's Sky does.
  const DOME_VERTEX = [
    'varying vec3 vDir;',
    'void main() {',
    '  vDir = position;',
    '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
    '  gl_Position.z = gl_Position.w;',
    '}',
  ].join('\n');

  // The colours are linear; the horizon blends into the top above and into the ground below.
  const DOME_FRAGMENT = [
    'uniform vec3 topColor;',
    'uniform vec3 horizonColor;',
    'uniform vec3 groundColor;',
    'varying vec3 vDir;',
    'void main() {',
    '  float y = normalize(vDir).y;',
    '  vec3 c = y >= 0.0 ? mix(horizonColor, topColor, pow(y, 0.6)) : mix(horizonColor, groundColor, pow(-y, 0.4));',
    '  gl_FragColor = vec4(c, 1.0);',
    '}',
  ].join('\n');

  // devices maps a device to its renderer and targets, worlds a scene record to its sky and environment, orthos a
  // camera record to its orthographic twin. pending holds the resources of own() until a frame adopts them.
  const devices = new WeakMap();
  const worlds = new WeakMap();
  const orthos = new WeakMap();
  let pending = [];

  // viewCamera returns the camera of camRec for a w x h picture, with its world matrix current. A perspective camera
  // takes the picture's aspect; CameraOrtho (camRec.ortho > 0, the visible height in metres) uses an orthographic
  // twin at the same pose and range.
  function viewCamera(camRec, w, h) {
    const THREE = globalThis.WasBasThree;
    const cam = camRec.obj;
    const aspect = w / h;
    cam.updateWorldMatrix(true, false);
    if (!(camRec.ortho > 0)) {
      if (cam.isPerspectiveCamera && cam.aspect !== aspect) {
        cam.aspect = aspect;
        cam.updateProjectionMatrix();
      }
      return cam;
    }
    let ortho = orthos.get(camRec);
    if (!ortho) {
      ortho = new THREE.OrthographicCamera();
      orthos.set(camRec, ortho);
    }
    const half = camRec.ortho / 2;
    ortho.left = -half * aspect;
    ortho.right = half * aspect;
    ortho.top = half;
    ortho.bottom = -half;
    ortho.near = cam.near;
    ortho.far = cam.far;
    ortho.updateProjectionMatrix();
    cam.matrixWorld.decompose(ortho.position, ortho.quaternion, ortho.scale);
    ortho.updateMatrixWorld(true);
    return ortho;
  }

  // own queues the GPU resources (geometries, materials, textures) of an object made outside a frame.
  function own(root, list) {
    pending.push({ root: root, list: list });
  }

  // free disposes a resource; a texture also closes its ImageBitmap (GLTFLoader's browser images).
  function free(res) {
    if (res.isTexture && res.image && typeof res.image.close === 'function') res.image.close();
    res.dispose();
  }

  // adopt moves the queued resources whose root has a handle in g into g.owned. The others were never drawn (their
  // entity was freed, or their run ended) and are freed now.
  function adopt(g) {
    if (pending.length === 0) return;
    const queued = pending;
    pending = [];
    for (const item of queued) {
      const mine = g.handleOf.has(item.root);
      for (const res of item.list) {
        if (mine) g.owned.add(res);
        else free(res);
      }
    }
  }

  // deviceState returns the renderer and targets of device, made on its current context. The renderer is created
  // inside beginExternal, because its constructor changes GL state.
  function deviceState(THREE, device, gl) {
    let ds = devices.get(device);
    if (ds && ds.gl === gl) return ds;
    const renderer = new THREE.WebGLRenderer({ canvas: gl.canvas, context: gl, antialias: false });
    renderer.shadowMap.type = THREE.PCFShadowMap;
    ds = {
      gl: gl,
      renderer: renderer,
      half: renderer.extensions.has('EXT_color_buffer_float'),
      restored: 0,
      sceneRT: null,
      outRT: null,
      bloom: null,
      bloomW: 0,
      bloomH: 0,
      outQuad: null,
      pmrem: null,
    };
    const state = ds;
    gl.canvas.addEventListener('webglcontextrestored', function () {
      state.restored++;
    });
    devices.set(device, ds);
    return ds;
  }

  // sceneTarget makes the scene target: HalfFloat with 4x MSAA, else UnsignedByte with 4x, else UnsignedByte without
  // multisampling, whichever framebuffer is complete first on this GPU. Leaving HalfFloat turns bloom and the
  // environment off for the device.
  function sceneTarget(THREE, ds, w, h) {
    const gl = ds.gl;
    const configs = [[THREE.UnsignedByteType, MSAA_SAMPLES], [THREE.UnsignedByteType, 0]];
    if (ds.half) configs.unshift([THREE.HalfFloatType, MSAA_SAMPLES]);
    for (let i = 0; i < configs.length; i++) {
      const rt = new THREE.WebGLRenderTarget(w, h, { type: configs[i][0], samples: configs[i][1], resolveDepthBuffer: false });
      ds.renderer.setRenderTarget(rt);
      if (i === configs.length - 1 || gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE) {
        if (configs[i][0] !== THREE.HalfFloatType) ds.half = false;
        return rt;
      }
      rt.dispose();
    }
    return null;
  }

  // targets gives the scene and output targets the size w x h.
  function targets(THREE, ds, w, h) {
    if (!ds.sceneRT) {
      ds.sceneRT = sceneTarget(THREE, ds, w, h);
      ds.outRT = new THREE.WebGLRenderTarget(w, h, { type: THREE.UnsignedByteType, depthBuffer: false });
    } else if (ds.sceneRT.width !== w || ds.sceneRT.height !== h) {
      ds.sceneRT.setSize(w, h);
      ds.outRT.setSize(w, h);
    }
  }

  // worldState returns g's sky meshes and environment state.
  function worldState(THREE, g, device) {
    let gs = worlds.get(g);
    if (!gs) {
      gs = {
        device: device,
        start: device.now(),
        view: { sun: null, dome: null },
        env: { sun: null, dome: null },
        envScene: new THREE.Scene(),
        envRT: null,
        envKey: '',
        shadows: false,
      };
      worlds.set(g, gs);
    }
    gs.device = device;
    return gs;
  }

  // sunDirection writes the unit vector towards the sun: elevation above the horizon, azimuth clockwise from north
  // (-Z) towards east (+X), both in degrees (P6 Part C, CR-C5).
  function sunDirection(sun, out) {
    const el = sun.elevation * D2R;
    const az = sun.azimuth * D2R;
    return out.set(Math.cos(el) * Math.sin(az), Math.sin(el), -Math.cos(el) * Math.cos(az));
  }

  function makeDome(THREE, depthTest) {
    const material = new THREE.ShaderMaterial({
      name: 'WasBasSkyDome',
      uniforms: {
        topColor: { value: new THREE.Color() },
        horizonColor: { value: new THREE.Color() },
        groundColor: { value: new THREE.Color() },
      },
      vertexShader: DOME_VERTEX,
      fragmentShader: DOME_FRAGMENT,
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: depthTest,
    });
    const dome = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), material);
    dome.frustumCulled = false;
    return dome;
  }

  // makeSun returns three's Sky with its radiance times SKY_SCALE. The view sky and the environment twin both come
  // from here, so PMREM bakes the same scaled sky the camera sees. A three without the anchor fails the frame.
  function makeSun(THREE, depthTest) {
    const sky = new THREE.Sky();
    const src = sky.material.fragmentShader;
    if (src.indexOf(SKY_ANCHOR) < 0) {
      throw new Error('wasbas: three Sky shader has no "' + SKY_ANCHOR + '"; update SKY_ANCHOR in gfx3d-render.js');
    }
    const scaled = 'gl_FragColor = vec4( texColor * ' + SKY_SCALE.toFixed(6) + ', 1.0 );';
    sky.material.fragmentShader = src.replace(SKY_ANCHOR, scaled);
    sky.material.depthTest = depthTest;
    sky.material.uniforms.rayleigh.value = SKY_RAYLEIGH;
    sky.frustumCulled = false;
    return sky;
  }

  // skyMesh returns the backdrop for the world settings with its uniforms set, or null without a sky. The twin is
  // the environment copy: no sun disc and no depth test, because PMREMGenerator never clears its depth.
  function skyMesh(THREE, gs, world, twin) {
    const slot = twin ? gs.env : gs.view;
    if (world.sun) {
      if (!slot.sun) slot.sun = makeSun(THREE, !twin);
      const u = slot.sun.material.uniforms;
      sunDirection(world.sun, u.sunPosition.value);
      u.turbidity.value = world.sun.turbidity;
      u.showSunDisc.value = twin ? 0 : 1;
      return slot.sun;
    }
    if (world.sky) {
      if (!slot.dome) slot.dome = makeDome(THREE, !twin);
      const u = slot.dome.material.uniforms;
      u.topColor.value.setHex(world.sky.top);
      u.horizonColor.value.setHex(world.sky.horizon);
      u.groundColor.value.setHex(world.sky.ground);
      return slot.dome;
    }
    return null;
  }

  // environment rebuilds the PMREM of the sky twin when the sky settings change or the context came back, and sets
  // scene.environment and its intensity. Without a sky or half floats there is no environment.
  function environment(THREE, g, gs, ds) {
    const world = g.world;
    const key = ds.half && (world.sun || world.sky) ? world.version + ':' + ds.restored : '';
    if (key !== gs.envKey) {
      gs.envKey = key;
      if (gs.envRT) {
        gs.envRT.dispose();
        gs.envRT = null;
      }
      if (key) {
        if (!ds.pmrem) ds.pmrem = new THREE.PMREMGenerator(ds.renderer);
        gs.envScene.clear();
        gs.envScene.add(skyMesh(THREE, gs, world, true));
        gs.envRT = ds.pmrem.fromScene(gs.envScene, 0, ENV_NEAR, ENV_FAR, { size: ENV_SIZE });
      }
    }
    g.scene.environment = gs.envRT ? gs.envRT.texture : null;
    g.scene.environmentIntensity = world.environment;
  }

  // shadows switches the shadow map; a switch recompiles every material of the scene.
  function shadows(g, gs, renderer) {
    const on = !!g.world.shadows;
    renderer.shadowMap.enabled = on;
    if (gs.shadows === on) return;
    gs.shadows = on;
    g.scene.traverse(function (o) {
      if (!o.material) return;
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) m.needsUpdate = true;
    });
  }

  // bloom adds UnrealBloomPass's glow of the bright parts to the scene target itself. The pass gets the clamped high
  // pass (BLOOM_HIGH_PASS) once, when it is made; its render() sets the threshold uniform every frame.
  function bloom(THREE, ds, settings, w, h) {
    if (!ds.bloom) {
      ds.bloom = new THREE.UnrealBloomPass(new THREE.Vector2(w, h), settings.strength, settings.radius, settings.threshold);
      ds.bloom.materialHighPassFilter.fragmentShader = BLOOM_HIGH_PASS;
      ds.bloom.materialHighPassFilter.needsUpdate = true;
    } else if (ds.bloomW !== w || ds.bloomH !== h) {
      ds.bloom.setSize(w, h);
    }
    ds.bloomW = w;
    ds.bloomH = h;
    ds.bloom.strength = settings.strength;
    ds.bloom.radius = settings.radius;
    ds.bloom.threshold = settings.threshold;
    ds.bloom.render(ds.renderer, null, ds.sceneRT, 0, false);
  }

  // output tone maps the scene target (ACES filmic at the exposure) and encodes sRGB into the output target, as
  // three's OutputPass does.
  function output(THREE, ds, exposure) {
    if (!ds.outQuad) {
      const material = new THREE.RawShaderMaterial({
        name: 'WasBasOutput',
        uniforms: THREE.UniformsUtils.clone(THREE.OutputShader.uniforms),
        vertexShader: THREE.OutputShader.vertexShader,
        fragmentShader: THREE.OutputShader.fragmentShader,
        depthTest: false,
        depthWrite: false,
      });
      material.defines = { ACES_FILMIC_TONE_MAPPING: '', SRGB_TRANSFER: '' };
      ds.outQuad = new THREE.FullScreenQuad(material);
    }
    const u = ds.outQuad.material.uniforms;
    u.tDiffuse.value = ds.sceneRT.texture;
    u.toneMappingExposure.value = exposure;
    ds.renderer.toneMappingExposure = exposure;
    ds.renderer.setRenderTarget(ds.outRT);
    ds.outQuad.render(ds.renderer);
  }

  // frame draws g through camRec on device (Part 0 §7.2): nothing while the context is lost.
  function frame(g, camRec, device) {
    const gl = device.context();
    if (!gl) return;
    const THREE = g.three;
    const w = Math.max(1, gl.canvas.width | 0);
    const h = Math.max(1, gl.canvas.height | 0);
    let ds = null;
    device.beginExternal();
    try {
      ds = deviceState(THREE, device, gl);
      const renderer = ds.renderer;
      renderer.resetState();
      adopt(g);
      targets(THREE, ds, w, h);
      const gs = worldState(THREE, g, device);
      const world = g.world;
      const cam = viewCamera(camRec, w, h);
      renderer.setClearColor(world.clearColor, 1);
      shadows(g, gs, renderer);
      environment(THREE, g, gs, ds);
      const backdrop = skyMesh(THREE, gs, world, false);
      if (backdrop) {
        backdrop.position.setFromMatrixPosition(cam.matrixWorld);
        if (backdrop.isSky) backdrop.material.uniforms.time.value = (device.now() - gs.start) / 1000;
        g.scene.add(backdrop);
      }
      try {
        renderer.setRenderTarget(ds.sceneRT);
        renderer.render(g.scene, cam);
      } finally {
        if (backdrop) g.scene.remove(backdrop);
      }
      retire(g);
      if (ds.half && world.bloom.strength > 0) bloom(THREE, ds, world.bloom, w, h);
      output(THREE, ds, world.exposure);
    } finally {
      if (ds) ds.renderer.resetState();
      device.endExternal();
    }
    const tex = ds.renderer.properties.get(ds.outRT.texture).__webglTexture;
    if (tex) device.drawLayer(tex, w, h);
  }

  function freeSky(slot) {
    for (const key of ['sun', 'dome']) {
      const mesh = slot[key];
      if (!mesh) continue;
      mesh.geometry.dispose();
      mesh.material.dispose();
      slot[key] = null;
    }
  }

  // retire disposes the materials of the entities freed since the last frame (g.free).
  function retire(g) {
    for (const m of g.retired) m.dispose();
    g.retired.length = 0;
  }

  // dispose frees g's resources (ClearWorld, run end, drop). The shared primitive geometries stay owned: they are
  // uploaded again when a later primitive uses them. The device keeps its renderer, bloom pass and output quad.
  function dispose(g) {
    if (g.effects) g.effects.dispose();
    const gs = worlds.get(g) || null;
    const device = gs ? gs.device : null;
    const ds = device ? devices.get(device) || null : null;
    const live = !!(ds && device.context());
    if (live) {
      device.beginExternal();
      ds.renderer.resetState();
    }
    try {
      adopt(g);
      g.scene.traverse(function (o) {
        if (o.isLight && o.shadow && o.shadow.map) {
          o.shadow.map.dispose();
          o.shadow.map = null;
        }
      });
      retire(g);
      for (const res of g.owned) free(res);
      g.owned.clear();
      for (const geo of g.geoCache.values()) g.owned.add(geo);
      g.scene.environment = null;
      if (gs) {
        if (gs.envRT) gs.envRT.dispose();
        freeSky(gs.view);
        freeSky(gs.env);
        worlds.delete(g);
      }
      if (ds) {
        if (ds.sceneRT) ds.sceneRT.dispose();
        if (ds.outRT) ds.outRT.dispose();
        ds.sceneRT = null;
        ds.outRT = null;
        ds.renderer.renderLists.dispose();
      }
    } finally {
      if (live) {
        ds.renderer.resetState();
        device.endExternal();
      }
    }
  }

  R.g3dRender = { frame: frame, dispose: dispose, own: own, viewCamera: viewCamera };
})();
