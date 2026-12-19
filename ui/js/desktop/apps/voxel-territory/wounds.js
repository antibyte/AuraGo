import * as T from 'three';
import { maxActors } from './maps.js';
import { applyFinish, bloodGeometry } from './surface-light.js';

// Figure parts are quads, with opposite corners at vertices 0 and 2.
// Project only on impact and when a trickle gains a new voxel. Looking
// for the nearest face also handles a contact just outside a moving sleeve.
function surface(mesh, target, limit = Infinity) {
    const geo = mesh.geometry;
    if (!geo.boundingBox) geo.computeBoundingBox();
    if (geo.boundingBox.distanceToPoint(target) > limit) return;
    const pos = geo.attributes.position.array, n = geo.attributes.normal.array;
    const point = new T.Vector3(), normal = new T.Vector3();
    let best = limit * limit, found = false;
    for (let i = 0; i < pos.length; i += 12) {
        const x = Math.max(pos[i], Math.min(pos[i + 6], target.x));
        const y = Math.max(pos[i + 1], Math.min(pos[i + 7], target.y));
        const z = Math.max(pos[i + 2], Math.min(pos[i + 8], target.z));
        const d = (x - target.x) ** 2 + (y - target.y) ** 2 + (z - target.z) ** 2;
        if (d >= best) continue;
        found = true;
        best = d;
        point.set(x, y, z);
        normal.fromArray(n, i);
    }
    if (found) return { point, normal, distance: Math.sqrt(best) };
}

// Hiding a rig branch also hides its children, even if a child's own
// visible flag is true. Do not leave a mark hanging in empty space.
function attached(mesh, root) {
    for (let node = mesh; node; node = node.parent) {
        if (!node.visible) return false;
        if (node === root) return true;
    }
    return false;
}

function anchor(model, contact) {
    model.root.updateWorldMatrix(true, true);
    let best, bone;
    for (const mesh of model.skin) {
        if (!attached(mesh, model.root)) continue;
        const hit = surface(mesh, mesh.worldToLocal(contact.clone()), best?.distance);
        if (!hit) continue;
        best = hit;
        bone = mesh;
    }
    if (best) return { bone, nodes: [best] };
}

const length = 12;
const interval = 0.21;
const spacing = 0.013;

// A bead follows gravity in the current pose. Already wet fabric stays
// wet in part space through a fall, crawl or turn. Stop at a free edge.
function flow(wound, age, down) {
    const { nodes, bone } = wound;
    down.set(0, -1, 0).transformDirection(wound.inverse.copy(bone.matrixWorld).invert());
    while (nodes.length < length && nodes.length * interval <= age) {
        const last = nodes.at(-1);
        const next = surface(bone, last.point.clone().addScaledVector(down, spacing), spacing * 0.94);
        if (!next || next.point.clone().sub(last.point).dot(down) < spacing * 0.25) break;
        nodes.push(next);
    }
}

export function woundEffects(parent) {
    const marks = new T.InstancedMesh(bloodGeometry(), new T.MeshLambertMaterial(), maxActors * 2 * (length + 1));
    marks.material.onBeforeCompile = applyFinish;
    marks.count = 0;
    marks.name = 'Wound trickles';
    marks.frustumCulled = false;
    parent.add(marks);
    const active = new Map(), pos = new T.Vector3(), down = new T.Vector3();
    const transform = new T.Matrix4(), tint = new T.Color(), up = new T.Vector3(0, 1, 0);
    const add = (size, color) => {
        transform.makeScale(size, size, size).setPosition(pos);
        marks.setMatrixAt(marks.count, transform);
        marks.setColorAt(marks.count++, tint.set(color));
    };
    let last = -1, leg;
    function draw(s, models, events, reduced) {
        marks.count = 0;
        if (!s || s.time < last || leg !== s.leg) active.clear();
        if (!s) return;
        last = s.time;
        leg = s.leg;
        for (const [id, state] of active) {
            const a = s.actors[id];
            if (!a || a.life !== state.life || a.hit < 0 || a.hp > state.hp || a.hp >= a.max ||
                (a.received?.hp > 0 && a.received.time >= state.at) || a.fall?.overrun ||
                (!a.hp && !a.down && s.time - state.at > 5)) active.delete(id);
            else state.hp = a.hp;
        }
        function hit(id, at, x, y, z) {
            const a = s.actors[id];
            if (!a || a.hit < 0 || a.hp >= a.max || a.fall?.overrun || (a.received?.hp > 0 && a.received.time >= at)) return;
            let state = active.get(id);
            if (!state) {
                state = { life: a.life, hp: a.hp, wounds: [] };
                active.set(id, state);
            }
            state.at = at;
            if (state.wounds.length === 2) state.wounds.shift();
            // The rig can be hidden for several seconds during first-person
            // observation. Retain the hit relative to the moving actor.
            const contact = new T.Vector3(x - a.x, y - a.y, z - a.z).applyAxisAngle(up, a.yaw);
            state.wounds.push({ at, contact, inverse: new T.Matrix4() });
        }
        for (const e of events) {
            if ((e.type === 'shot' || e.type === 'swing') && e.hit)
                hit(e.victim, e.time, e.tx, e.ty, e.tz);
            if (e.type === 'crush') hit(e.id, e.time, e.tx, e.ty, e.tz);
            if (e.type === 'blast') for (const b of e.strikes ?? []) hit(b.id, e.time, b.x, b.y, b.z);
        }
        for (const [id, state] of active) {
            const model = models[id];
            if (id === s.player || !model?.root.visible) continue;
            for (const w of state.wounds) {
                const age = s.time - w.at;
                if (age < 0) continue;
                if (!w.bone) {
                    const a = s.actors[id];
                    const contact = w.contact.clone().applyAxisAngle(up, -a.yaw).add(a);
                    const attachment = anchor(model, contact);
                    if (!attachment) continue;
                    Object.assign(w, attachment, { part: model.skin.indexOf(attachment.bone) });
                }
                // A uniform change replaces the rig, retaining the same anatomical order.
                const bone = w.bone = model.skin[w.part];
                if (!attached(bone, model.root)) continue;
                bone.updateWorldMatrix(true, false);
                if (!w.stopped && w.nodes.length < length && age >= interval * w.nodes.length) {
                    flow(w, age, down);
                    w.stopped = age >= interval * w.nodes.length;
                }
                const count = w.nodes.length;
                for (let i = 0; i < count; i++) {
                    const { point, normal } = w.nodes[i];
                    pos.copy(point).addScaledVector(normal, 0.006).applyMatrix4(bone.matrixWorld);
                    add(i === 0 ? 0.031 : i % 4 === 2 ? 0.019 : 0.015, !reduced && i === count - 1 ? 0xb71218 : 0x7d060d);
                }
                // A small rolling bead catches up with the darker trail.
                if (!reduced && count > 1 && age < 15) {
                    const u = Math.min(count - 1, age % 3 / interval), j = Math.floor(u);
                    const start = w.nodes[j], end = w.nodes[Math.min(count - 1, j + 1)];
                    pos.copy(start.point).lerp(end.point, u - j).addScaledVector(start.normal, 0.011)
                        .applyMatrix4(bone.matrixWorld);
                    add(0.018, 0xbc1318);
                }
            }
        }
        if (marks.count) {
            marks.instanceMatrix.needsUpdate = true;
            marks.instanceColor.needsUpdate = true;
        }
    }
    return { draw, dispose() {
        active.clear();
        marks.removeFromParent();
        marks.dispose();
        marks.geometry.dispose();
        marks.material.dispose();
    } };
}
