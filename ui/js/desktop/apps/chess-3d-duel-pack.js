/* AuraGo chess - the duel pack: reading, retargeting and weapons.
 *
 * clips.bin holds clips authored once on a reference figure; they are built per
 * figure when first needed, and a duel may have variants per pair of figures.
 * The weapon sits under the right hand in a node the
 * clip's weapon tracks drive. Used by the director (chess-3d-duel.js).
 */
(function () {
  'use strict';

  /* ---- pack ------------------------------------------------------------- */

  /* clips.bin, little endian, row after row: int16 quaternions (x y z w) per joint,
     float32 hips positions, then for weapon clips int16 quaternions and float32 positions.
     A clip with reduced keys starts with `keys` uint16 frame numbers and has that many
     rows; without, it has one row per frame. */
  function readClip(buffer, info, joints) {
    const frames = Math.floor(info.frames);
    const pad = (n) => (n + 3) & ~3;
    let at = info.offset;
    const reduced = info.keys !== undefined;
    const rows = reduced ? Math.floor(info.keys) : frames;
    const size = (reduced ? pad(rows * 2) : 0) + pad(rows * joints * 8) + rows * 12 + (info.weapon ? pad(rows * 8) + rows * 12 : 0);
    if (!(frames > 0) || !(rows > 0) || !(at >= 0) || at % 4 || at + size > buffer.byteLength) return null;
    let keys = null;
    if (reduced) {
      keys = new Uint16Array(buffer, at, rows);
      if (keys[0] !== 0 || keys[rows - 1] !== frames - 1) return null;
      for (let i = 1; i < rows; i += 1) if (keys[i] <= keys[i - 1]) return null;
      at += pad(rows * 2);
    }
    const quats = (count) => {
      const raw = new Int16Array(buffer, at, count);
      const out = new Float32Array(count);
      for (let i = 0; i < count; i += 1) out[i] = raw[i] / 32767;
      at += pad(count * 2);
      return out;
    };
    const floats = (count) => {
      const out = new Float32Array(buffer.slice(at, at + count * 4));
      at += count * 4;
      return out;
    };
    const clip = { ref: info.ref, frames: frames, rows: rows, keys: keys, quats: quats(rows * joints * 4), hips: floats(rows * 3) };
    if (info.weapon) {
      clip.weaponQuat = quats(rows * 4);
      clip.weaponPos = floats(rows * 3);
    }
    return clip;
  }

  /* The rest pose of a figure as the joints of its loaded model hold it. */
  function restOf(model, joints) {
    const quat = {};
    joints.forEach((name) => { const node = model.getObjectByName(name); if (node) quat[name] = node.quaternion.clone(); });
    const hips = model.getObjectByName('Hips');
    if (!hips) return null;
    const root = model.getObjectByName('Root');
    return { quat: quat, hips: hips.position.clone(), height: (root ? root.position.y : 0) + hips.position.y };
  }

  /* One pack clip for one figure: rotations as they are (feet corrected by the
     rest poses), hips scaled by the leg length. */
  function buildClip(THREE, name, data, joints, fps, restS, restT, own) {
    const rows = data.rows;
    const times = new Float32Array(rows);
    for (let i = 0; i < rows; i += 1) times[i] = (data.keys ? data.keys[i] : i) / fps;
    const tracks = [];
    const q = new THREE.Quaternion();
    const fix = new THREE.Quaternion();
    joints.forEach((joint, j) => {
      if (!restT.quat[joint]) return;
      const values = new Float32Array(rows * 4);
      const foot = !own && (joint === 'LeftFoot' || joint === 'RightFoot') && restS.quat[joint];
      if (foot) fix.copy(restS.quat[joint]).invert();
      for (let i = 0; i < rows; i += 1) {
        q.fromArray(data.quats, (i * joints.length + j) * 4).normalize();
        if (foot) q.multiply(fix).multiply(restT.quat[joint]);
        q.toArray(values, i * 4);
      }
      tracks.push(new THREE.QuaternionKeyframeTrack(joint + '.quaternion', times, values));
    });
    const ratio = restS.height ? restT.height / restS.height : 1;
    const hips = new Float32Array(rows * 3);
    const at = [restT.hips.x, restT.hips.y, restT.hips.z];
    const zero = [restS.hips.x, restS.hips.y, restS.hips.z];
    for (let i = 0; i < rows * 3; i += 1) hips[i] = own ? data.hips[i] : at[i % 3] + (data.hips[i] - zero[i % 3]) * ratio;
    tracks.push(new THREE.VectorKeyframeTrack('Hips.position', times, hips));
    if (data.weaponQuat) {
      tracks.push(new THREE.QuaternionKeyframeTrack('DuelWeapon.quaternion', times, data.weaponQuat));
      tracks.push(new THREE.VectorKeyframeTrack('DuelWeapon.position', times, data.weaponPos));
    }
    return new THREE.AnimationClip(name, (data.frames - 1) / fps, tracks);
  }

  /* ---- weapon ------------------------------------------------------------ */

  /* `weapons` is the loaded weapons.glb scene (or null), `palms` the grip offsets per figure. */
  function attachWeapon(THREE, weapons, palms, fig, name, ref, accent) {
    const hand = fig.model.getObjectByName('RightHand');
    if (!hand) return null;
    const palm = new THREE.Group();
    palm.name = 'DuelPalm';
    if (palms && palms[fig.key] && palms[ref]) palm.position.fromArray(palms[fig.key]).sub(new THREE.Vector3().fromArray(palms[ref]));
    const node = new THREE.Object3D();
    node.name = 'DuelWeapon';
    hand.updateWorldMatrix(true, false);
    node.scale.setScalar(1 / (hand.getWorldScale(new THREE.Vector3()).x || 1));
    const source = weapons && name ? weapons.getObjectByName(name) : null;
    const mats = [];
    let model = null;
    if (source) {
      model = source.clone(true);
      model.position.set(0, 0, 0);
      model.traverse((n) => {
        if (!n.isMesh) return;
        const own = (m) => {
          const copy = m.clone();
          /* the side colour; a gem stays as it was authored */
          if (accent && m.name === 'accent') copy.color.set(accent);
          mats.push(copy);
          return copy;
        };
        n.material = Array.isArray(n.material) ? n.material.map(own) : own(n.material);
        n.castShadow = true;
        n.receiveShadow = true;
        n.frustumCulled = false;
      });
      node.add(model);
    }
    palm.add(node);
    hand.add(palm);
    const size = model ? model.scale.x : 1;
    return {
      node: model ? node : null,
      /* k 0..1 grows the weapon into the hand, alpha fades it out again */
      show(k) { if (model) model.scale.setScalar(size * Math.max(0.001, k)); },
      fade(alpha) {
        mats.forEach((m) => {
          if (!m.transparent) { m.transparent = true; m.needsUpdate = true; }
          m.opacity = alpha;
        });
        if (model) model.visible = alpha > 0.001;
      },
      remove() {
        hand.remove(palm);
        mats.forEach((m) => m.dispose());
      }
    };
  }

  /* ---- store ------------------------------------------------------------- */

  const matches = (list, key) => !list || !key || list.indexOf(key) >= 0;

  /* The loaded pack of one view: which duel a pair plays, and its clips per figure.
     opts: { base, onSounds(sounds, gain) } */
  function create(THREE, opts) {
    const base = opts.base;
    const rests = new Map();
    const clips = new Map();
    let pack = null;
    let loading = null;
    let fetched = false;
    let disposed = false;

    function load() {
      if (loading) return loading;
      if (!window.fetch) { fetched = true; return (loading = Promise.resolve(false)); }
      const get = (url, type) => window.fetch(base + url).then((r) => (r.ok ? r[type]() : null));
      loading = get('manifest.json', 'json').then((manifest) => {
        if (disposed || !manifest || !manifest.duels || !Array.isArray(manifest.joints)) return false;
        /* The sounds never delay a duel; the classic set only needs them. */
        if (opts.onSounds) opts.onSounds(manifest.sounds, manifest.sound_gain);
        return get(manifest.clips_file || 'clips.bin', 'arrayBuffer').then((buffer) => {
          if (disposed || !buffer) return false;
          const data = {};
          Object.keys(manifest.clips || {}).forEach((name) => {
            const clip = readClip(buffer, manifest.clips[name], manifest.joints.length);
            if (clip) data[name] = clip;
          });
          return new Promise((resolve) => {
            const done = (gltf) => {
              if (disposed) return resolve(false);
              pack = { manifest: manifest, data: data, fps: manifest.fps > 0 ? manifest.fps : 30, weapons: gltf ? gltf.scene : null };
              return resolve(true);
            };
            new THREE.GLTFLoader().load(base + (manifest.weapons_file || 'weapons.glb'), done, undefined, () => done(null));
          });
        });
      }).catch(() => false).then((ok) => { fetched = true; return ok; });
      return loading;
    }

    const playable = (d) => !!(d && pack.data[d.attacker] && pack.data[d.victim] && Array.isArray(d.travel) && d.travel.length);

    /* The duel of this pair: the first variant that names both figures, laid over the base. */
    function resolve(kind, attackerKey, victimKey) {
      const duel = pack && pack.manifest.duels[kind];
      if (!duel) return null;
      const variant = (duel.variants || []).find((v) => matches(v.attackers, attackerKey) && matches(v.victims, victimKey));
      const own = variant ? Object.assign({}, duel, variant) : duel;
      return playable(own) ? own : null;
    }

    /* Without figure keys: true when the base duel or any variant can be played. */
    function ready(kind, attackerKey, victimKey) {
      if (attackerKey) return !!resolve(kind, attackerKey, victimKey);
      const duel = pack && pack.manifest.duels[kind];
      return !!duel && (playable(duel) || (duel.variants || []).some((v) => playable(Object.assign({}, duel, v))));
    }

    /* Built when a figure first needs it. restFor(key) -> the loaded model of that figure. */
    function clip(name, figKey, restFor) {
      const id = name + '|' + figKey;
      if (clips.has(id)) return clips.get(id);
      const data = pack.data[name];
      const rest = (key) => {
        if (!rests.has(key)) {
          const model = restFor(key);
          rests.set(key, model ? restOf(model, pack.manifest.joints) : null);
        }
        return rests.get(key);
      };
      /* a clip authored for this very figure is used as it is */
      const own = data.ref === figKey;
      const target = rest(figKey);
      const source = own ? target : rest(data.ref);
      const made = source && target ? buildClip(THREE, 'duel-' + id, data, pack.manifest.joints, pack.fps, source, target, own) : null;
      clips.set(id, made);
      return made;
    }

    function dispose() {
      disposed = true;
      if (pack && pack.weapons && window.ChessFigures) window.ChessFigures.disposeTree(pack.weapons);
      pack = null;
    }

    return {
      load: load, resolve: resolve, ready: ready, clip: clip, dispose: dispose,
      pack: () => pack,
      fetched: () => fetched
    };
  }

  window.ChessDuelPack = { create: create, readClip: readClip, restOf: restOf, buildClip: buildClip, attachWeapon: attachWeapon };
})();
