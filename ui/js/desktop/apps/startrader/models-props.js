/* StarTrader models-props: prop table, stand-in builders and node templates for ST.models. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const ALIAS = { 'station-base': 'station-dock' };
    const ROCKS = ['rock_0', 'rock_1', 'rock_2'];
    /* Defaults for stand-ins and for a manifest that does not list a prop; the manifest wins wherever it has an entry. */
    const DEFAULTS = {
        'station-ring': { file: 'station-ring.glb', radius: 110, flat: true },
        'station-dock': { file: 'station-dock.glb', radius: 130, flat: false },
        'station-haven': { file: 'station-haven.glb', radius: 150, flat: false },
        'station-military': { file: 'station-military.glb', radius: 150, flat: true },
        'station-research': { file: 'station-research.glb', radius: 127, flat: false },
        'station-mining': { file: 'station-mining.glb', radius: 140, flat: false },
        'station-agri': { file: 'station-agri.glb', radius: 160, flat: true },
        gate: { file: 'gate.glb', radius: 160, flat: true },
        derelict: { file: 'derelict.glb', radius: 30, flat: false },
        pod: { file: 'props.glb', node: 'pod', radius: 2.2, flat: false },
        mine: { file: 'props.glb', node: 'mine', radius: 2.5, flat: false },
        missile: { file: 'props.glb', node: 'missile', radius: 2, flat: false },
        buoy: { file: 'props.glb', node: 'buoy', radius: 4.5, flat: false },
        'escape-pod': { file: 'props.glb', node: 'escape_pod', radius: 1.8, flat: false },
        asteroids: { file: 'props.glb', nodes: ROCKS, radius: 1, flat: false }
    };
    const STATION_PARTS = { 'station-haven': 7, 'station-military': 6, 'station-agri': 6, 'station-research': 4 };

    function T3() { return root.AuraDriftThree || null; }

    function entryOf(manifest, id) {
        const e = manifest && manifest.props ? manifest.props[id] : null;
        return e && typeof e === 'object' ? e : null;
    }
    /* Table row of a prop id: a built-in default (radius and flat overridden by the manifest entry), or one made from the manifest entry. Null for an unknown id. */
    function defOf(manifest, id) {
        const e = entryOf(manifest, id);
        if (DEFAULTS[id]) {
            if (!e) return DEFAULTS[id];
            const d = Object.assign({}, DEFAULTS[id]);
            if (Number(e.radius) > 0) d.radius = Number(e.radius);
            if (typeof e.flat === 'boolean') d.flat = e.flat;
            return d;
        }
        if (!e || typeof e.file !== 'string') return null;
        const r = Number(e.radius) > 0 ? Number(e.radius) : Math.max(Number(e.length) || 0, Number(e.width) || 0, Number(e.height) || 0) / 2;
        return { file: e.file, node: e.node, nodes: e.nodes, radius: r > 0 ? r : 1, flat: !!e.flat };
    }
    /* Every prop id the pack describes, then the built-in ones the manifest does not list. */
    function idsOf(manifest) {
        const out = manifest && manifest.props ? Object.keys(manifest.props).filter((k) => !!defOf(manifest, k)) : [];
        for (const k of Object.keys(DEFAULTS)) if (out.indexOf(k) < 0) out.push(k);
        return out;
    }
    function halfLongest(e, fallback) {
        const m = Math.max(Number(e && e.length) || 0, Number(e && e.width) || 0, Number(e && e.height) || 0);
        return m > 0 ? m / 2 : fallback;
    }
    function rockNames(entry) {
        const names = entry && Array.isArray(entry.nodes) ? entry.nodes.filter((n) => typeof n === 'string' && n) : [];
        return names.length ? names : ROCKS;
    }

    /* ---------------------------------------------------------------- geometry helpers */

    function taperedBox(T, W, H, L, nose, lift) {
        const g = new T.BoxGeometry(W, H, L, 1, 1, 1);
        const pos = g.attributes.position;
        for (let i = 0; i < pos.count; i++) {
            if (pos.getZ(i) > 0) {
                pos.setX(i, pos.getX(i) * nose);
                if (lift) pos.setY(i, pos.getY(i) * 0.55);
            }
        }
        g.computeVertexNormals();
        return g;
    }
    function merged(T, list) {
        const geoms = list.filter(Boolean);
        if (!geoms.length) return null;
        if (geoms.length === 1) return geoms[0];
        const out = T.mergeGeometries ? T.mergeGeometries(geoms, false) : geoms[0];
        if (out !== geoms[0]) geoms.forEach((g) => g.dispose());
        return out || geoms[0];
    }
    function stdMat(T, name, color, metal, rough, extra) {
        return new T.MeshStandardMaterial(Object.assign({ color, metalness: metal, roughness: rough, name }, extra || {}));
    }
    function glowMat(T, name, colour, intensity) {
        return new T.MeshStandardMaterial({ color: '#000000', emissive: colour, emissiveIntensity: intensity, name, toneMapped: true });
    }
    function addMesh(T, group, geom, mat, slot) {
        if (!geom) return null;
        const mesh = new T.Mesh(geom, mat);
        mesh.userData.slot = slot;
        group.add(mesh);
        return mesh;
    }
    function hash3(x, y, z, seed) {
        let h = (Math.round(x * 997) * 73856093) ^ (Math.round(y * 997) * 19349663) ^ (Math.round(z * 997) * 83492791) ^ (seed * 2654435761);
        h = Math.imul(h ^ (h >>> 13), 1274126177);
        return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
    }
    /* A copy of the geometry centred on its bounding sphere and scaled to a sphere of radius 1. */
    function normalised(T, geometry) {
        const g = geometry.clone();
        g.computeBoundingSphere();
        const s = g.boundingSphere;
        const r = s && s.radius > 0 ? s.radius : 1;
        g.translate(-s.center.x, -s.center.y, -s.center.z);
        g.scale(1 / r, 1 / r, 1 / r);
        g.computeBoundingSphere();
        return g;
    }
    function findNode(scene, name) {
        let hit = null;
        scene.traverse((o) => { if (!hit && (o.name === name || o.name.indexOf(name + '_') === 0)) hit = o; });
        return hit;
    }
    function firstMesh(obj) {
        let hit = null;
        obj.traverse((o) => { if (!hit && o.isMesh) hit = o; });
        return hit;
    }

    /* ---------------------------------------------------------------- stand-ins */

    function rockStand(T, entry, group, nodes, own) {
        const rock = stdMat(T, 'st_rock', '#5c504a', 0, 0.92);
        own.push(rock);
        rockNames(entry).forEach((name, i) => {
            const g = new T.IcosahedronGeometry(1, 1);
            const p = g.attributes.position;
            for (let k = 0; k < p.count; k++) {
                const j = 1 + (hash3(p.getX(k), p.getY(k), p.getZ(k), i + 1) - 0.5) * 0.5;
                p.setXYZ(k, p.getX(k) * j, p.getY(k) * j, p.getZ(k) * j);
            }
            g.computeVertexNormals();
            const n = normalised(T, g);
            g.dispose();
            nodes[name] = { geometry: n, material: rock, radius: 1 };
            own.push(n);
        });
        const first = nodes[Object.keys(nodes)[0]];
        addMesh(T, group, first.geometry, rock, 'other');
    }

    function smallStand(T, id, group, R, mats) {
        const { body, dark, lamp } = mats;
        if (id === 'pod') {
            addMesh(T, group, new T.BoxGeometry(3, 3, 4), body, 'other');
            addMesh(T, group, new T.BoxGeometry(3.1, 0.7, 2.4), lamp, 'other');
        } else if (id === 'mine') {
            addMesh(T, group, new T.IcosahedronGeometry(R * 0.8, 1), dark, 'other');
            const spikes = [];
            for (let i = 0; i < 6; i++) {
                const s = new T.ConeGeometry(R * 0.14, R * 0.4, 6);
                s.translate(0, R * 0.9, 0);
                if (i < 2) s.rotateZ(i === 0 ? 0 : Math.PI);
                else { s.rotateZ(Math.PI / 2); s.rotateY(((i - 2) * Math.PI) / 2); }
                spikes.push(s);
            }
            addMesh(T, group, merged(T, spikes), body, 'other');
            addMesh(T, group, new T.SphereGeometry(R * 0.18, 8, 6), lamp, 'other');
        } else if (id === 'missile') {
            const L = R * 2;
            const tube = new T.CylinderGeometry(L * 0.1, L * 0.1, L * 0.7, 10);
            tube.rotateX(Math.PI / 2);
            tube.translate(0, 0, -L * 0.1);
            const nose = new T.ConeGeometry(L * 0.1, L * 0.3, 10);
            nose.rotateX(Math.PI / 2);
            nose.translate(0, 0, L * 0.4);
            addMesh(T, group, merged(T, [tube, nose]), body, 'other');
            const fins = [];
            for (let i = 0; i < 4; i++) {
                const f = new T.BoxGeometry(L * 0.025, L * 0.22, L * 0.2);
                f.translate(0, L * 0.14, -L * 0.38);
                f.rotateZ((i * Math.PI) / 2);
                fins.push(f);
            }
            addMesh(T, group, merged(T, fins), dark, 'other');
        } else if (id === 'buoy') {
            const H = R * 2;
            const mast = new T.CylinderGeometry(H * 0.04, H * 0.07, H * 0.8, 8);
            const ring = new T.TorusGeometry(H * 0.4, H * 0.04, 6, 20);
            ring.rotateX(Math.PI / 2);
            ring.translate(0, -H * 0.1, 0);
            addMesh(T, group, merged(T, [mast, ring]), body, 'other');
            const cap = new T.SphereGeometry(H * 0.09, 8, 6);
            cap.translate(0, H * 0.45, 0);
            addMesh(T, group, cap, lamp, 'other');
        } else {
            const shell = new T.SphereGeometry(R, 12, 10);
            shell.scale(1, 1, 1.15);
            addMesh(T, group, shell, body, 'other');
            const band = new T.TorusGeometry(R * 0.98, R * 0.08, 6, 20);
            addMesh(T, group, band, lamp, 'other');
        }
    }

    function stationStand(T, id, group, R, mats) {
        const { body, lamp } = mats;
        const parts = [];
        if (id === 'gate') {
            const ring = new T.TorusGeometry(R * 0.94, R * 0.09, 12, 48);
            ring.rotateX(Math.PI / 2);
            addMesh(T, group, ring, body, 'other');
            const pads = [];
            for (let i = 0; i < 4; i++) {
                const a = (i * Math.PI) / 2 + Math.PI / 4;
                const pad = new T.BoxGeometry(R * 0.16, R * 0.16, R * 0.05);
                pad.rotateZ(a);
                pad.translate(Math.cos(a) * R * 0.94, Math.sin(a) * R * 0.94, 0);
                pad.rotateX(Math.PI / 2);
                pads.push(pad);
            }
            addMesh(T, group, merged(T, pads), lamp, 'other');
            return;
        }
        if (id === 'station-ring') {
            const ring = new T.TorusGeometry(R * 0.82, R * 0.11, 10, 40);
            ring.rotateX(Math.PI / 2);
            parts.push(ring, new T.CylinderGeometry(R * 0.2, R * 0.2, R * 0.5, 16));
            for (let i = 0; i < 4; i++) {
                const spoke = new T.BoxGeometry(R * 0.7, R * 0.05, R * 0.05);
                spoke.translate(R * 0.45, 0, 0);
                spoke.rotateY((i * Math.PI) / 2);
                parts.push(spoke);
            }
        } else if (id === 'derelict') {
            parts.push(taperedBox(T, R * 0.78, R * 0.76, R * 2, 0.5, false));
        } else {
            const count = STATION_PARTS[id] || 5;
            for (let i = 0; i < count; i++) {
                const a = (i / count) * Math.PI * 2;
                const s = R * (i === 0 ? 0.4 : 0.22 + 0.04 * (i % 3));
                const b = new T.BoxGeometry(s, s * 0.8, s * 1.1);
                b.translate(i === 0 ? 0 : Math.cos(a) * R * 0.55, ((i % 2) - 0.5) * R * 0.18, i === 0 ? 0 : Math.sin(a) * R * 0.55);
                parts.push(b);
            }
        }
        addMesh(T, group, merged(T, parts), body, 'other');
    }

    /* The primitive stand-in shown while a prop file loads. */
    function buildStand(id, manifest, gen) {
        const T = T3();
        const def = defOf(manifest, id) || DEFAULTS.pod;
        const entry = entryOf(manifest, id);
        const R = entry ? (def.node || def.nodes ? halfLongest(entry, def.radius) : Number(entry.radius) > 0 ? Number(entry.radius) : def.radius) : def.radius;
        if (!T) return { id, real: false, gen, root: null, radius: R, nodes: {} };
        const group = new T.Group();
        const body = stdMat(T, 'st_hull', '#b9b2a3', 0.35, 0.55);
        const dark = stdMat(T, 'st_dark', '#2a2c34', 0.5, 0.55);
        const lamp = glowMat(T, 'st_glow_light', '#ffd9a0', 1.5);
        const nodes = {};
        const own = [body, dark, lamp];
        if (id === 'asteroids') rockStand(T, entry, group, nodes, own);
        else if (def.node) smallStand(T, id, group, R, { body, dark, lamp });
        else stationStand(T, id, group, R, { body, lamp });
        return { id, real: false, gen, root: group, radius: R, nodes, flat: !!def.flat, own };
    }

    /* ---------------------------------------------------------------- real templates */

    /* Template of a prop that lives in a shared scene (props.glb): the rocks as normalised geometries, or one node
       cloned with a reset transform. Null when the nodes are missing; file props are built by ST.models itself. */
    function nodeTemplate(id, manifest, scene, gen) {
        const T = T3();
        const def = defOf(manifest, id);
        const entry = entryOf(manifest, id) || {};
        if (!T || !def) return null;
        if (id === 'asteroids') {
            const nodes = {};
            const group = new T.Group();
            for (const n of rockNames(entry)) {
                const src = findNode(scene, n);
                const mesh = src ? firstMesh(src) : null;
                if (!mesh) continue;
                nodes[n] = { geometry: normalised(T, mesh.geometry), material: Array.isArray(mesh.material) ? mesh.material[0] : mesh.material, radius: 1 };
            }
            const keys = Object.keys(nodes);
            if (!keys.length) return null;
            group.add(new T.Mesh(nodes[keys[0]].geometry, nodes[keys[0]].material));
            return { id, real: true, gen, root: group, radius: 1, nodes };
        }
        const node = def.node ? findNode(scene, entry.node || def.node) : null;
        if (!node) return null;
        const copy = node.clone(true);
        copy.position.set(0, 0, 0);
        copy.rotation.set(0, 0, 0);
        copy.scale.set(1, 1, 1);
        return { id, real: true, gen, root: copy, radius: halfLongest(entry, def.radius), nodes: {} };
    }

    ST.modelsProps = {
        ALIAS, DEFAULTS, entryOf, defOf, idsOf, halfLongest, rockNames, buildStand, nodeTemplate,
        taperedBox, merged, stdMat, glowMat, addMesh
    };
})(typeof window !== 'undefined' ? window : globalThis);
