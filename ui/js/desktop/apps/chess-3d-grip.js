/* AuraGo chess - closed hands for the duels.
 *
 * The figures are modelled with open hands and have no finger joints. For a
 * duel the fingers are bent around the shaft and the thumb folded over, by
 * moving the hand vertices in the bind space of the hand joint (the same
 * curve the duels were authored with). Each figure key gets one copy of its
 * geometry that shares everything but the positions; the fighter wears it for
 * the length of the duel, the loaded model is never touched.
 */
(function () {
  'use strict';

  const BLEND_S = 0.12;
  const MIN_WEIGHT = 0.5;
  /* all in figure units, in the space of the hand joint (y runs along the hand) */
  const KNUCKLE_Y = 0.058;
  const RADIUS = 0.0165;
  const MAX_ANGLE = 2.75;
  const THUMB_RADIUS = 0.021;
  const SIDES = [{ name: 'left', bone: 'LeftHand', sx: -1 }, { name: 'right', bone: 'RightHand', sx: 1 }];

  const clamp01 = (v) => Math.max(0, Math.min(1, v));

  /* Bends one point (right-hand orientation) of the open hand; writes into p. */
  function curl(THREE, p, t) {
    const x = p.x;
    const y = p.y;
    const z = p.z;
    const thumb = clamp01((-x - 0.016) / 0.010) * clamp01((y - 0.008) / 0.012) * (y < 0.075 ? 1 : 0);
    if (thumb > 0 && x < -0.016 && y < 0.072) {
      const d = t.d.set(-0.55, 0.83, 0);
      const base = t.base.set(-0.018, 0.020, -0.004);
      const q = t.q.copy(p).sub(base);
      const along = q.dot(d);
      const n = t.n.set(0.30, 0.10, -0.95).normalize();
      n.addScaledVector(d, -n.dot(d)).normalize();
      const bi = t.bi.crossVectors(d, n);
      const hn = q.dot(n);
      const hb = q.dot(bi);
      const a = Math.min(Math.max(0, along) / THUMB_RADIUS, 1.75);
      const r = THUMB_RADIUS - hn;
      const bent = t.bent.copy(base)
        .addScaledVector(d, Math.sin(a) * r + (along < 0 ? along : 0))
        .addScaledVector(n, THUMB_RADIUS - Math.cos(a) * r)
        .addScaledVector(bi, hb);
      p.lerp(bent, thumb);
    } else if (y > KNUCKLE_Y - 0.012) {
      const from = KNUCKLE_Y - 0.012;
      const s = y - from;
      const a = Math.min(s / RADIUS, MAX_ANGLE);
      const rest = s - a * RADIUS;
      p.y = from + Math.sin(a) * (RADIUS + z) + Math.cos(a) * rest;
      p.z = -RADIUS + Math.cos(a) * (RADIUS + z) - Math.sin(a) * rest;
    }
  }

  /* The vertices of both hands of a skinned mesh, open and curled, or null. */
  function handsOf(THREE, mesh) {
    const geometry = mesh.geometry;
    const position = geometry.getAttribute('position');
    const skinIndex = geometry.getAttribute('skinIndex');
    const skinWeight = geometry.getAttribute('skinWeight');
    if (!position || !skinIndex || !skinWeight || !mesh.skeleton) return null;
    const scratch = { d: new THREE.Vector3(), base: new THREE.Vector3(), q: new THREE.Vector3(), n: new THREE.Vector3(), bi: new THREE.Vector3(), bent: new THREE.Vector3() };
    const p = new THREE.Vector3();
    const result = {};
    let found = false;
    SIDES.forEach((side) => {
      const joint = mesh.skeleton.bones.findIndex((bone) => bone.name === side.bone);
      if (joint < 0) return;
      const toHand = new THREE.Matrix4().multiplyMatrices(mesh.skeleton.boneInverses[joint], mesh.bindMatrix);
      const back = toHand.clone().invert();
      const index = [];
      const open = [];
      const closed = [];
      for (let i = 0; i < position.count; i += 1) {
        let weight = 0;
        for (let k = 0; k < 4; k += 1) if (skinIndex.getComponent(i, k) === joint) weight += skinWeight.getComponent(i, k);
        if (weight < MIN_WEIGHT) continue;
        p.fromBufferAttribute(position, i);
        index.push(i);
        open.push(p.x, p.y, p.z);
        p.applyMatrix4(toHand);
        p.x *= side.sx;
        curl(THREE, p, scratch);
        p.x *= side.sx;
        p.applyMatrix4(back);
        closed.push(p.x, p.y, p.z);
      }
      if (!index.length) return;
      found = true;
      result[side.name] = { index: index, open: Float32Array.from(open), closed: Float32Array.from(closed) };
    });
    return found ? result : null;
  }

  /* A geometry that shares every attribute of `source` but the positions. */
  function copyOf(THREE, source) {
    const copy = new THREE.BufferGeometry();
    Object.keys(source.attributes).forEach((name) => {
      copy.setAttribute(name, name === 'position' ? source.attributes[name].clone() : source.attributes[name]);
    });
    copy.setIndex(source.index);
    source.groups.forEach((g) => copy.addGroup(g.start, g.count, g.materialIndex));
    copy.morphAttributes = source.morphAttributes;
    if (!source.boundingBox) source.computeBoundingBox();
    copy.boundingBox = source.boundingBox.clone();
    if (source.boundingSphere) copy.boundingSphere = source.boundingSphere.clone();
    return copy;
  }

  function create(THREE) {
    const cache = new Map();

    function release(entry) {
      /* only the positions are its own; dispose must not free the shared buffers */
      Object.keys(entry.geometry.attributes).forEach((name) => { if (name !== 'position') entry.geometry.deleteAttribute(name); });
      entry.geometry.setIndex(null);
      entry.geometry.dispose();
    }

    function entryFor(id, mesh) {
      let entry = cache.get(id);
      if (entry && entry.source === mesh.geometry) return entry;
      if (entry) release(entry);
      const hands = handsOf(THREE, mesh);
      entry = hands ? { source: mesh.geometry, geometry: copyOf(THREE, mesh.geometry), hands: hands } : null;
      if (entry) cache.set(id, entry); else cache.delete(id);
      return entry;
    }

    function write(part, side, k) {
      const hand = part.entry.hands[side];
      if (!hand) return;
      const array = part.entry.geometry.attributes.position;
      const e = k * k * (3 - 2 * k);
      for (let i = 0; i < hand.index.length; i += 1) {
        const o = i * 3;
        array.setXYZ(hand.index[i],
          hand.open[o] + (hand.closed[o] - hand.open[o]) * e,
          hand.open[o + 1] + (hand.closed[o + 1] - hand.open[o + 1]) * e,
          hand.open[o + 2] + (hand.closed[o + 2] - hand.open[o + 2]) * e);
      }
      array.needsUpdate = true;
    }

    /* The hands of one fighter: set() says which close, update() moves them there, remove() gives the model back. */
    function attach(fig) {
      const parts = [];
      let n = 0;
      fig.model.traverse((node) => {
        if (!node.isSkinnedMesh) return;
        const entry = entryFor(fig.key + '|' + n, node);
        n += 1;
        if (entry) parts.push({ mesh: node, entry: entry });
      });
      const goal = { left: 0, right: 0 };
      const now = { left: 0, right: 0 };

      function update(dt) {
        for (let i = 0; i < SIDES.length; i += 1) {
          const side = SIDES[i].name;
          if (now[side] === goal[side]) continue;
          now[side] = goal[side] > now[side] ? Math.min(goal[side], now[side] + dt / BLEND_S) : Math.max(goal[side], now[side] - dt / BLEND_S);
          for (let j = 0; j < parts.length; j += 1) {
            parts[j].mesh.geometry = parts[j].entry.geometry;
            write(parts[j], side, now[side]);
          }
        }
      }

      return {
        set(hands) {
          goal.left = hands === 'both' || hands === 'left' ? 1 : 0;
          goal.right = hands === 'both' || hands === 'right' ? 1 : 0;
        },
        update: update,
        remove() {
          goal.left = goal.right = 0;
          update(BLEND_S);
          parts.forEach((part) => { part.mesh.geometry = part.entry.source; });
        }
      };
    }

    return {
      attach: attach,
      dispose() {
        cache.forEach(release);
        cache.clear();
      }
    };
  }

  window.ChessGrip = { create: create, handsOf: handsOf };
})();
