// Swaps the drawn meshes of a placed island kit model for another level of the same design. Nodes and pivots stay,
// so named lookups, the mixer and its clips carry on. Meshes are matched by part and material; a coarse level lacks
// some materials, so meshes are added or hidden as the level needs.

// The nearest named node a mesh hangs on: the kit's part group, or the named node of an animated model.
function partOf(mesh, root) {
  let node = mesh;
  while (node !== root && !(node.userData.name || (node !== mesh && node.name && !/^mesh/.test(node.name)))) node = node.parent;
  return node === root ? '' : node.userData.name || node.name;
}

function meshes(root) {
  const found = new Map();
  root.traverse(n => {
    if (!n.isMesh || n.name === 'contact') return;
    const key = partOf(n, root) + '|' + n.userData.swName;
    if (!found.has(key)) found.set(key, []);
    found.get(key).push(n);
  });
  return found;
}

export function swapLevel(node, fresh, asset) {
  node.updateMatrixWorld(true);
  fresh.updateMatrixWorld(true);
  const old = meshes(node), next = meshes(fresh), parts = new Map([['', node]]);
  node.traverse(n => { const name = n.userData.name || n.name; if (name && !n.isMesh && !parts.has(name)) parts.set(name, n); });
  for (const key of new Set([...old.keys(), ...next.keys()])) {
    const have = old.get(key) || [], want = next.get(key) || [];
    for (let i = 0; i < Math.max(have.length, want.length); i++) {
      const to = want[i];
      let mesh = have[i];
      if (!to) { mesh.visible = false; continue; }
      const added = !mesh;
      if (added) {
        const part = partOf(to, fresh), parent = parts.get(part) || node;
        mesh = to.clone();
        // placed against its part as it stands in the new level
        let source = to.parent;
        while (source !== fresh && (source.userData.name || source.name) !== part) source = source.parent;
        source.matrixWorld.clone().invert().multiply(to.matrixWorld).decompose(mesh.position, mesh.quaternion, mesh.scale);
        parent.add(mesh);
      } else {
        // packed levels carry their own scale on the node
        mesh.position.copy(to.position); mesh.quaternion.copy(to.quaternion); mesh.scale.copy(to.scale);
      }
      mesh.geometry = to.geometry;
      mesh.material = to.material;
      mesh.customDepthMaterial = to.customDepthMaterial;
      mesh.customDistanceMaterial = to.customDistanceMaterial;
      mesh.visible = true;
      mesh.userData.worldAsset = asset;
      mesh.userData.worldPart = mesh.name;
    }
  }
}
