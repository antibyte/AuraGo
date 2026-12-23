// Frame-cost instruments of the survey page (system-world-survey.mjs --inventory / --timing / scene.glide):
// draw calls and triangles per owner and pass, CPU submission time per frame, shadow share.

export function createProbe(sw) {
  const renderer = sw.renderer, gl = renderer.getContext();
  const sun = sw.scene.getObjectByName('sysworld-sun');
  let tally = null, shadowMs = 0, draws = 0, shadowDraws = 0;

  const passOf = camera => {
    if (camera === sw.viewCamera) return 'main';
    const cascade = sun?.shadow._cameras.indexOf(camera) ?? -1;
    return cascade >= 0 ? 'cascade' + cascade : 'other:' + camera.type;
  };
  // the nearest names that say whose a mesh is: kit design, level and material; plant bucket; ground piece
  function ownerOf(object, material) {
    const names = [];
    for (let n = object; n && n !== sw.scene && names.length < 3; n = n.parent) if (n.name) names.unshift(n.name);
    const level = object.userData.level ?? object.parent?.userData.level;
    const kind = object.isBatchedMesh ? 'batched' : object.isInstancedMesh ? 'instanced' : object.geometry.isInstancedBufferGeometry ? 'instanced-geometry' : 'mesh';
    return [names.join('/') || '(unnamed)', level === undefined ? '' : 'L' + level, material.name || object.material?.name || material.type, kind].join(' | ');
  }

  const draw = renderer.renderBufferDirect;
  renderer.renderBufferDirect = function (camera, scene, geometry, material, object, group) {
    const info = renderer.info.render, calls = info.calls, triangles = info.triangles;
    draw.apply(this, arguments);
    const pass = passOf(camera), n = info.calls - calls;
    draws += n;
    if (pass.startsWith('cascade')) shadowDraws += n;
    if (!tally) return;
    const key = pass + ' || ' + ownerOf(object, material);
    const row = tally.get(key) || tally.set(key, [0, 0]).get(key);
    row[0] += n; row[1] += info.triangles - triangles;
  };
  const shadows = renderer.shadowMap.render;
  renderer.shadowMap.render = function () {
    const start = performance.now();
    shadows.apply(this, arguments);
    shadowMs += performance.now() - start;
  };

  const pixel = new Uint8Array(4);
  // gl.finish() only flushes in Chrome; reading a pixel waits for the GPU, so that no frame queues behind the last one.
  const wait = () => { renderer.setRenderTarget(null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel); };
  // One frame: what `step` submits (main thread), then the wait for the GPU (total).
  function frame(step) {
    draws = shadowDraws = shadowMs = 0;
    const start = performance.now();
    step();
    const submit = performance.now() - start;
    wait();
    return { submit, total: performance.now() - start, shadow: shadowMs, draws, shadowDraws, refreshed: sun?.shadow.refresh ?? 0 };
  }

  const sorted = (rows, key) => rows.map(r => r[key]).sort((a, b) => a - b);
  const quantile = (values, q) => +values[Math.min(values.length - 1, Math.ceil(values.length * q) - 1)].toFixed(2);
  const mean = values => +(values.reduce((a, b) => a + b, 0) / values.length).toFixed(2);
  function summary(rows) {
    const submit = sorted(rows, 'submit'), total = sorted(rows, 'total'), shadow = sorted(rows, 'shadow');
    const far = rows.filter(r => r.refreshed > 2), near = rows.filter(r => r.refreshed <= 2);
    return {
      frames: rows.length,
      submit: { mean: mean(submit), median: quantile(submit, .5), p95: quantile(submit, .95), max: quantile(submit, 1) },
      total: { mean: mean(total), median: quantile(total, .5), p95: quantile(total, .95), max: quantile(total, 1) },
      shadow: { mean: mean(shadow), p95: quantile(shadow, .95) },
      draws: { mean: mean(rows.map(r => r.draws)), max: Math.max(...rows.map(r => r.draws)), shadowMean: mean(rows.map(r => r.shadowDraws)),
        nearMax: near.length ? Math.max(...near.map(r => r.draws)) : null, farMax: far.length ? Math.max(...far.map(r => r.draws)) : null },
    };
  }

  // Draws and triangles per pass and owner, averaged over `count` frames (the far cascades take turns).
  function inventory(step, count = 24) {
    tally = new Map();
    for (let i = 0; i < count; i++) frame(() => step(i));
    const rows = [...tally].map(([key, [calls, triangles]]) => {
      const [pass, owner] = key.split(' || ');
      return { pass, owner, draws: +(calls / count).toFixed(2), triangles: Math.round(triangles / count) };
    }).sort((a, b) => b.draws - a.draws || b.triangles - a.triangles);
    tally = null;
    return rows;
  }

  return { frame, summary, inventory };
}
