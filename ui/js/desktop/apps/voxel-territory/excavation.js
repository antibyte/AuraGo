import * as T from 'three';
import { random } from './maps.js';
import { applyCut, fallParts, visibleCut, overlaps, subtract, RUBBLE, FALL, FRAME, TREE, CROWN, DECOR, PAVING, HILL, LADDER, FRACTURE } from './erosion.js';
import { rubbleMesh } from './collapse-view.js';
import { looseTrim } from './trim-support.js';

// Original static geometry stays resident. Remove the affected box's triangles
// from its index and remesh just its surviving pieces in a small local batch.
// This also updates shadow casters. No render-target mask is needed.
export function excavation(world, Batch, scene, material) {
    const crowns = new Map();
    const props = new Map(), checkProps = new Map();
    const cracks = new Map(), piles = new Map(), disturbed = new Map();
    const members = new Map(), wires = new Map(), inspect = new Map(), mounts = new Map();
    function attach(map, key, entry) {
        if (!map.has(key)) map.set(key, []);
        map.get(key).push(entry);
    }
    const tiles = new Map(),
        dirty = new Set();
    // Keep the search cells smaller than the draw batches. A single
    // airstrike can cut every window in the district at once.
    const tile = x => Math.floor(x / 2);
    function visit(box, fn, pad = 0) {
        const right = tile(box[3] + pad), far = tile(box[5] + pad);
        for (let i = tile(box[0] - pad); i <= right; i++)
            for (let j = tile(box[2] - pad); j <= far; j++) fn(i * 512 + j);
    }
    const bulbs = new Set(), radios = new Map(), circuits = new Map(), powerChecks = new Set();
    let visitId = 0;
    function register(mesh, boxes) {
        const groups = new Map();
        for (let i = 0; i < boxes.length; i++) {
            const box = boxes[i];
            if (!box.frame && (box[0] > 61 || box[3] < -61 || box[2] > 39 || box[5] < -39 || box[1] > 32)) continue;
            const key = Math.floor((box[0] + box[3]) / 12) * 512 + Math.floor((box[2] + box[5]) / 12);
            let group = groups.get(key);
            if (!group) {
                group = { mesh, changed: new Map(), patches: [] };
                groups.set(key, group);
            }
            const entry = { box, group, i, visited: 0 };
            if (box.bulb) bulbs.add(entry);
            if (box.frame && (box.bulb || box.warmPane || box.powerMask)) attach(circuits, box.frame, entry);
            if (box.radio) attach(radios, box.radio, entry);
            if (box.frame) attach(members, box.frame, entry);
            if (box.mount) {
                const id = tile(box.mount[0]) * 512 + tile(box.mount[2]);
                if (!mounts.has(id)) mounts.set(id, new Map());
                attach(mounts.get(id), box.mount, entry);
            }
            const pile = world.walls[box[8]];
            const prop = pile?.assembly || box.footing;
            if (prop) {
                entry.prop = prop;
                attach(props, prop, entry);
            }
            if (pile?.kind === 'rubble') {
                attach(piles, pile.serial, entry);
                if (world.paving) disturbed.set(pile.serial, null);
            }
            if (box.branches) box.branches.push(entry);
            if (box.cable) attach(wires, box.cable, entry);
            visit(box, (id) => {
                if (!tiles.has(id)) tiles.set(id, []);
                tiles.get(id).push(entry);
            }, 0.17); // Include projecting faces within the placement tolerance of a scar.
        }
    }
    function replace(e, pieces) {
        const group = e.group, { mesh, changed } = group;
        if (e.empty) return;
        const first = !changed.has(e);
        if (first) {
            const geometry = mesh.geometry, index = geometry.index;
            index.array.fill(0, e.i * 36, (e.i + 1) * 36);
            index.addUpdateRange(e.i * 36, 36);
            index.needsUpdate = true;
            // Keep stable per-box offsets for future cuts. Both renderers
            // can skip cleared prefixes, suffixes and fully spent heaps.
            let start = geometry.drawRange.start, end = Math.min(index.count, start + geometry.drawRange.count);
            while (start < end && !index.array[start + 2]) start += 36;
            while (end > start && !index.array[end - 1]) end -= 36;
            geometry.setDrawRange(start, end - start);
        }
        changed.set(e, pieces);
        // Scars and support checks need the empty records. They never
        // contribute to a replacement mesh or need a second upload.
        if (!pieces.length) {
            e.empty = true;
            if (first) return;
            group.live.delete(e);
        } else (group.live ??= new Set()).add(e);
        dirty.add(group);
    }
    function discard(e, masonry, loose) {
        if (e.empty) return;
        const kept = [];
        for (const p of e.group.changed.get(e) || [e.box]) {
            if (loose && !loose.has(p)) kept.push(p);
            else if (masonry && e.group.mesh.castShadow && (masonry.pieces ??= []).length < 4096)
                masonry.pieces.push([...p.slice(0, 6), e.box[6],
                    e.prop?.sections ? (e.prop.wood ? 'wood' : 'metal') : e.prop?.kind === 'crate' ? 'wood' : 'stone']);
        }
        replace(e, kept);
    }
    function sever(cable) {
        for (const e of wires.get(cable) || []) replace(e, []);
        wires.delete(cable);
    }
    function remove(cut, masonry) {
        const assembly = world.walls[cut[6]]?.assembly;
        const owner = assembly?.owner ?? cut[6];
        if (assembly) checkProps.set(assembly, masonry);
        const frame = cut[7] === FRAME ? world.frames[world.walls[owner].frame] : null;
        if (frame) {
            // Cornices, rigging and suspended fittings can project well past
            // the collision hull. Retire the entire owner across all batches.
            if (masonry && frame === world.gate.frame) world.gate.release?.(masonry);
            const entries = members.get(frame) || [];
            // Interior fittings and roof tiles often register before the walls.
            // Keep the structural silhouette at both debris budgets (capture
            // and subdivision), independent of the order the map was built in.
            if (masonry) {
                const volume = b => (b[3] - b[0]) * (b[4] - b[1]) * (b[5] - b[2]);
                entries.sort((a, b) => volume(b.box) - volume(a.box));
            }
            for (const e of entries) discard(e, masonry);
            for (const cable of wires.keys()) if (cable.includes(frame)) sever(cable);
            members.delete(frame);
            inspect.delete(frame);
            return;
        }
        const course = cut[7] === FALL && world.frames[cut[9]];
        // A support can be cut flush to a panel without intersecting the
        // panel itself. Queue the owner even if the spatial query misses it.
        const member = world.frames[world.walls[owner]?.member];
        if (member && (cut[7] === 0 || cut[7] === 2 || cut[7] === FALL)) inspect.set(member, masonry);
        const surface = visibleCut(world, cut);
        if (surface !== cut) {
            cut = surface;
            if (world.lights) for (let i = world.lights.length - 1; i >= 0; i--) {
                const [x, y, z] = world.lights[i];
                if (y >= cut[1] && y <= cut[4] && x >= cut[0] && x <= cut[3] && z >= cut[2] && z <= cut[5])
                    world.lights.splice(i, 1);
            }
        }
        // A cut may end at the wall face without touching the projecting
        // geometry. Drop the whole fitting when its actual pin is gone.
        if (cut[7] === 2 || cut[7] === FALL || cut[7] === 0) {
            visit(cut, id => {
                const pins = mounts.get(id);
                if (!pins) return;
                for (const [at, entries] of pins) {
                    if (course && entries[0].box.frame !== course) continue;
                    if (at[0] < cut[0] || at[0] > cut[3] || at[1] < cut[1] || at[1] > cut[4] ||
                        at[2] < cut[2] || at[2] > cut[5]) continue;
                    for (const e of entries) discard(e, masonry);
                    pins.delete(at);
                }
            });
        }
        const loose = cut[7] !== FALL && world.walls[cut[6]]?.kind === 'rubble';
        if (loose) {
            const a = world.walls[cut[6]];
            if (piles.has(owner)) disturbed.set(owner, masonry);
            // Clear loose chips and projecting beams with their last support.
            if (a.solids?.length === 0)
                cut = [a.x0 - 1.6, -0.1, a.z0 - 1.6, a.x1 + 1.6, a.h + 0.4, a.z1 + 1.6, a.serial, cut[7]];
        }
        visitId++;
        visit(cut, (id) => {
            const entries = tiles.get(id);
            if (!entries) return;
            let live = 0;
            for (const e of entries) {
                if (e.empty) continue;
                entries[live++] = e;
                if (e.visited === visitId) continue;
                e.visited = visitId;
                // A floor cut can touch a buried wall footing. Only its own
                // solid can lose backing, while surface trim follows any cut.
                if (course && e.box.frame !== course && !e.box.cable?.includes(course)) continue;
                if (cut[7] === DECOR && !e.box[9] && !e.box.underbrush) continue;
                if (cut[7] === PAVING && e.box[3] > cut[0] && e.box[0] < cut[3] &&
                    e.box[5] > cut[2] && e.box[2] < cut[5]) {
                    // A pavement slice ends at ankle height. Its support loss
                    // also matters to higher leaves and projecting stones.
                    if (e.prop) checkProps.set(e.prop, masonry);
                    if (e.box.branches) crowns.set(e.box.branches, masonry);
                    if (piles.has(e.box[8])) disturbed.set(e.box[8], masonry);
                    if (e.box.underbrush) {
                        if (e.group.changed.get(e)?.length !== 0) discard(e, masonry);
                        continue;
                    }
                }
                if (!course && (loose || assembly || cut[7] === LADDER || cut[7] === HILL || e.box[8] !== undefined) &&
                    e.box[8] !== owner) continue;
                if (!overlaps(e.box, cut)) continue;
                if (e.box.cable) {
                    sever(e.box.cable);
                    continue;
                }
                const { mesh, changed } = e.group;
                const current = changed.get(e);
                if (current && !current.some(piece => overlaps(piece, cut))) continue;
                if (e.box.branches) crowns.set(e.box.branches, masonry);
                if (e.box.frame && (cut[7] === FALL || cut[7] === 2 || cut[7] === 0)) inspect.set(e.box.frame, masonry);
                const pieces = current || [e.box.slice(0, 6)];
                // Only material actually present before this cut can shed fragments.
                // Keep position and colour local to the renderer, off the worker channel.
                if (masonry && (mesh.castShadow || mesh.material.userData.shedsDebris)) {
                    // Airstrike craters often exhaust the debris budget before
                    // the first wall is visited. Reserve a separate stream for
                    // solid building faces so they start falling at the cut.
                    const breach = masonry.air && e.box.frame?.kind === 'building' && cut[7] === 2;
                    const piecesRemoved = breach ? (masonry.breach ??= []) : (masonry.pieces ??= []);
                    for (const box of pieces) {
                        if (piecesRemoved.length >= (breach ? 1400 : 384)) break;
                        if (!overlaps(box, cut)) continue;
                        piecesRemoved.push([
                            Math.max(box[0], cut[0]),
                            Math.max(box[1], cut[1]),
                            Math.max(box[2], cut[2]),
                            Math.min(box[3], cut[3]),
                            Math.min(box[4], cut[4]),
                            Math.min(box[5], cut[5]),
                            e.box[6],
                            assembly ? (assembly.wood ? 'wood' : 'metal') : cut[7] === PAVING || cut[7] === HILL ? 'soil' : 'stone',
                        ]);
                    }
                }
                if (e.prop) checkProps.set(e.prop, masonry);
                replace(e, subtract(pieces, cut));
            }
            entries.length = live;
        });
    }
    function refresh({ mesh, changed, live, patches }) {
        const parent = mesh.parent;
        for (const m of patches) {
            parent.remove(m);
            m.geometry.dispose();
        }
        patches.length = 0;
        if (!live.size) return;
        let count = 0;
        for (const e of live) count += changed.get(e).length;
        const batch = new Batch(null, null, count);
        for (const e of live) {
            for (const b of changed.get(e)) {
                const soil = e.box[1] === -0.8 && e.box[4] === 0 && b[4] < 0;
                const color = soil ? (b[4] < -0.15 ? 0x47372e : 0x705543) : e.box[6];
                batch.cut(e.box, b, color, soil);
            }
        }
        const start = parent.children.length;
        batch.finish(parent, mesh.material, mesh.castShadow);
        patches.push(...parent.children.slice(start));
    }
    // Hairline fractures sit on the actual pane, even for an interior hit.
    function glass(c) {
        for (const [mesh, box] of cracks) {
            if (overlaps(box, c)) {
                scene.remove(mesh);
                mesh.geometry.dispose();
                mesh.material.dispose();
                cracks.delete(mesh);
            }
        }
        const b = c[8];
        if (!b) return;
        const wall = world.walls[c[6]],
            block = world.site.blocks[wall.block];
        const axis = wall.w < wall.d ? 0 : 2,
            u = 2 - axis;
        const centre = axis ? wall.z : wall.x;
        const side = wall.panes
            ? Math.sign((c[axis] + c[axis + 3]) / 2 - centre)
            : Math.sign(centre - block[axis ? 1 : 0]);
        const depth = centre + side * (wall.panes ? 0.232 : 0.329);
        const x = (c[u] + c[u + 3]) / 2,
            y = (c[1] + c[4]) / 2;
        const rnd = random(6637 + wall.serial * 113),
            lines = [];
        const point = (a, h) => lines.push(axis ? a : depth, h, axis ? depth : a);
        for (let i = 0; i < 11; i++) {
            const angle = i * 0.571 + rnd() * 0.4;
            let a = x,
                h = y;
            const size = 0.034 + rnd() * 0.035;
            for (let j = 0; j < 7; j++) {
                const turn = angle + (rnd() - 0.5) * 0.81;
                const end = a + Math.cos(turn) * size,
                    top = h + Math.sin(turn) * size;
                if (end <= b[u] + 0.02 || end >= b[u + 3] - 0.02 || top <= b[1] + 0.02 || top >= b[4] - 0.02) break;
                if (j > 0) {
                    point(a, h);
                    point(end, top);
                }
                a = end;
                h = top;
                if (j >= 3 && rnd() < 0.35) break;
            }
        }
        const geo = new T.BufferGeometry();
        geo.setAttribute('position', new T.Float32BufferAttribute(lines, 3));
        const shards = new T.LineSegments(
            geo,
            new T.LineBasicMaterial({ color: 0xb1d1d6, transparent: true, opacity: 0.81, depthWrite: false }),
        );
        cracks.set(shards, b);
        scene.add(shards);
    }
    function sync(log, events = []) {
        if (!log || world.cuts.length === log.length) return;
        // Replaying the edit log on a tier change must not replay old blasts.
        const impacts = events.filter((e) => e.masonry);
        let pile, pileRoot, parts, end = 0;
        for (let i = world.cuts.length; i < log.length; i++) {
            const kind = log[i][7];
            if (kind === FALL && log[i][9] === undefined && i >= end) {
                end = i + 1;
                while (end < log.length && log[end][7] === FALL && log[end][9] === undefined &&
                    log[end][6] === log[i][6]) end++;
                parts = fallParts(world, log, i, end);
            }
            applyCut(world, log[i], null, i < end ? parts : undefined);
            if (kind === TREE) continue;
            if (kind === CROWN) {
                world.landCrown?.(world.walls[log[i][6]]);
                continue;
            }
            if (kind === RUBBLE) {
                if (scene && material) {
                    // A single impact can also drop rubble from the building
                    // next to a tree. Only move logs belonging to that trunk.
                    const piece = world.rubble.at(-1);
                    const parent = piece.timber?.[2] > 0 && world.logRoot?.(world.walls[log[i][6]]) || scene;
                    if (pile && parent !== pileRoot) {
                        pile.finish(pileRoot, material);
                        pile = null;
                    }
                    pileRoot = parent;
                    pile ??= new Batch(null, world.carving);
                    rubbleMesh(pile, piece, world.site, log[i][6] === world.gate.frame.serial);
                    if (log[i + 1]?.[7] !== RUBBLE) {
                        pile.finish(pileRoot, material);
                        pile = null;
                    }
                }
                continue;
            }
            const hit = (kind === 2 || kind === FRAME || kind === DECOR || kind === FALL || kind === PAVING || kind === HILL || kind === LADDER || kind === FRACTURE) &&
                impacts.find((e) => e.masonry.first <= i && i < e.masonry.end);
            remove(log[i], hit?.masonry);
            if (scene && kind !== DECOR && kind !== LADDER && kind !== PAVING && kind !== HILL && (log[i][8] || kind)) glass(log[i]);
        }
        flush();
    }
    // Breakaway panels switch to a rubble mesh through the broken-ID list,
    // independently of the cut log. Retire both faces of their wall dressing.
    function detachPanels(panels) {
        const cuts = [];
        for (const a of panels) {
            if (world.frames[a.member]?.gone) continue;
            const cut = [a.x0 - 0.1, a.y, a.z0, a.x1 + 0.1, a.y + a.h, a.z1, a.serial, 2];
            cuts.push(cut);
            remove(cut);
        }
        if (cuts.length) {
            world.prints?.(cuts, 0);
            flush();
        }
    }
    function flush() {
        for (const [frame, hit] of inspect) {
            if (circuits.has(frame)) powerChecks.add(frame);
            for (const [e, loose] of looseTrim(frame, members.get(frame), world)) discard(e, hit, loose);
        }
        inspect.clear();
        // Mesh overhangs (fenders, rails, board ends) extend past the
        // collision hull. Follow their actual surviving faces across batches.
        for (const [prop, hit] of checkProps) {
            const entries = props.get(prop);
            if (!entries) continue;
            const gone = prop.sections ? prop.sections.every(id => world.walls[id].solids?.length === 0)
                : prop.solids?.length === 0;
            if (gone) {
                for (const e of entries) discard(e, hit);
                props.delete(prop);
            } else {
                for (const [e, loose] of looseTrim(null, entries, world, true)) discard(e, hit, loose);
            }
        }
        checkProps.clear();
        for (const [entries, hit] of crowns)
            for (const [e, loose] of looseTrim(null, entries, world)) discard(e, hit, loose);
        crowns.clear();
        // Recheck only heaps touched by this batch of cuts. Detached pieces
        // feed the same falling debris pool as the initial impact.
        for (const [serial, hit] of disturbed) {
            const pile = world.walls[serial];
            // A prior crater triggers this check on registration. An intact
            // core has no solids list yet. Only an explicit empty list means
            // the last support was removed, including projecting gate slats.
            if (pile.gone || pile.solids?.length === 0) {
                for (const e of piles.get(serial) || []) discard(e, hit);
                piles.delete(serial);
            } else {
                for (const [e, loose] of looseTrim(null, piles.get(serial), world)) discard(e, hit, loose);
            }
        }
        disturbed.clear();
        for (const group of dirty) refresh(group);
        dirty.clear();
    }
    // Resolve the visible top of paving and steps above the smooth walking
    // surface. Only query the local tile when a floor effect is created.
    function surface(x, z, y) {
        const entries = tiles.get(tile(x) * 512 + tile(z));
        let top = y;
        if (!entries) return top;
        function consider(b) {
            if (b[4] > top && b[4] <= y + 0.165 && x >= b[0] && x <= b[3] && z >= b[2] && z <= b[5]) top = b[4];
        }
        for (const e of entries) {
            const b = e.box;
            if (
                x < b[0] ||
                x > b[3] ||
                z < b[2] ||
                z > b[5] ||
                b[1] > y + 0.165 ||
                b[4] <= top ||
                !e.group.mesh.parent?.visible
            )
                continue;
            const pieces = e.group.changed.get(e);
            if (pieces) for (const piece of pieces) consider(piece);
            else consider(b);
        }
        return top;
    }
    // Project once on the current render mesh. Keep the entry so later
    // cuts can invalidate that exact face without scanning the tile again.
    function face(p, axis, sign, owner, tolerance) {
        const entries = tiles.get(tile(p[0]) * 512 + tile(p[2]));
        if (!entries) return;
        const u = (axis + 1) % 3, v = (axis + 2) % 3, n = axis + (sign > 0 ? 3 : 0);
        let best, depth = -Infinity;
        for (const entry of entries) {
            const { box, group } = entry;
            if ((box[8] !== undefined && owner !== box[8]) || p[u] < box[u] || p[u] > box[u + 3] ||
                p[v] < box[v] || p[v] > box[v + 3] || !group.mesh.parent?.visible) continue;
            const pieces = group.changed.get(entry);
            for (const b of pieces || [box]) {
                const d = sign * (b[n] - p[axis]);
                if (d <= depth || Math.abs(d) > tolerance || p[u] < b[u] || p[u] > b[u + 3] ||
                    p[v] < b[v] || p[v] > b[v + 3]) continue;
                best = { entry, pieces, b };
                depth = d;
            }
        }
        return best;
    }
    // Leave an asymmetric, blackened glass rim in the original fitting.
    // These fragments stay in its cut group and follow any later collapse.
    function shatter(entry) {
        const b = entry.box, pieces = [];
        const wide = b[3] - b[0] > b[5] - b[2] ? 0 : 2;
        for (const part of entry.group.changed.get(entry) || [b]) {
            for (const side of [0, 1]) {
                const stub = part.slice(0, 6);
                const length = part[wide + 3] - part[wide];
                if (side) stub[wide] += length * 0.73;
                else stub[wide + 3] -= length * 0.81;
                stub[4] -= (part[4] - part[1]) * (side ? 0.52 : 0.17);
                pieces.push(stub);
            }
        }
        b[6] = 0x282522;
        replace(entry, pieces);
    }
    // Keep an unpowered lens intact and targetable. A later cut inherits
    // the cold tint, even if this pane already consists of several patches.
    function darken(entry) {
        const { box, group, i } = entry;
        box[6] = box.warmPane ? 0x90b9cc : 0x323435;
        if (group.changed.has(entry)) {
            dirty.add(group);
            return;
        }
        const color = group.mesh.geometry.attributes.color, tint = new T.Color(box[6]);
        for (let j = i * 24; j < (i + 1) * 24; j++) color.setXYZ(j, tint.r, tint.g, tint.b);
        color.addUpdateRange(i * 72, 72);
        color.needsUpdate = true;
    }
    return { register, sync, surface, face, detachPanels, bulbs, radios, discard, shatter, flush,
        circuits, powerChecks, darken };
}
