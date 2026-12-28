// Both the embedded server and the browser import this schema. The separate
// reliable stream owns lifecycle, damage, inventories, chat and shot receipts.
export const protocol = 3;
export const held = ['up', 'down', 'left', 'right', 'duck', 'sprint', 'shoot', 'use', 'zoom', 'leanLeft', 'leanRight'];
export const pressed = ['jump', 'prone', 'toggleDuck', 'skill', 'shove', 'reload', 'usePressed'];
export const buttons = [...held, ...pressed];
export function sample(n, controls) {
    const mask = buttons.reduce((bits, name, i) => controls[name] ? bits | (1 << i) : bits, 0);
    return [n, mask, controls.slot || 0, Math.round((controls.lookX || 0) * 32768),
        Math.round((controls.lookY || 0) * 32768)];
}
export function unpack(row) {
    if (!Array.isArray(row) || row.length !== 5 || !row.every(Number.isSafeInteger)) return;
    const [n, mask, slot, x, y] = row;
    if (n < 1 || n > 0x7fffffff || mask < 0 || mask >= 2 ** buttons.length ||
        slot < 0 || slot > 10 || Math.abs(x) > 411775 || Math.abs(y) > 103000) return;
    const controls = { slot, lookX: x / 32768, lookY: y / 32768 };
    for (let i = 0; i < buttons.length; i++) controls[buttons[i]] = !!(mask & (1 << i));
    return controls;
}

// Hash the authored, ordered collision volumes and mission data before the
// first mutation. A compatibility fingerprint, separate from authentication.
export function mapVersion(world) {
    let h = 2166136261;
    const hash = s => {
        for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
    };
    hash(JSON.stringify(world.site));
    for (const a of world.walls) {
        hash(a.kind);
        for (const v of [a.x0, a.x1, a.z0, a.z1, a.y, a.h])
            h = Math.imul(h ^ Math.round(v * 10000), 16777619);
    }
    return (h >>> 0).toString(16).padStart(8, '0');
}

const header = 24, size = 24;
export const liveKeys = new Set(['id', 'x', 'y', 'z', 'yaw', 'pitch', 'pace', 'speed',
    'lean', 'height', 'energy', 'charge', 'reload', 'hp', 'vy']);
const u8 = n => Math.min(255, Math.max(0, Math.round(n) || 0));
export function encodeActors(actors) {
    const bytes = new Uint8Array(actors.length * size);
    const d = new DataView(bytes.buffer);
    for (const a of actors) {
        const i = size * a.id;
        d.setInt16(i, Math.round(a.x * 256), true);
        d.setInt16(i + 2, Math.round(a.y * 256), true);
        d.setInt16(i + 4, Math.round(a.z * 256), true);
        d.setInt16(i + 6, Math.round(a.yaw * (32768 / Math.PI)), true);
        d.setInt16(i + 8, Math.round(a.pitch * 16000), true);
        d.setFloat32(i + 10, a.pace, true);
        d.setUint16(i + 14, Math.round(a.reload * 1000), true);
        d.setInt16(i + 16, Math.round(a.vy * 128), true);
        d.setInt8(i + 18, Math.round(a.lean * 120));
        bytes[i + 19] = u8(a.height * 100);
        bytes[i + 20] = u8(a.energy * 255);
        bytes[i + 21] = u8(a.charge * 255);
        bytes[i + 22] = u8(a.speed * 16);
        bytes[i + 23] = u8(a.hp);
    }
    return bytes;
}

// One self-contained datagram even for the full 32-player keyframe.
// Reuse a record only if the receiver has acknowledged this exact base.
export function posePacket(serial, tick, sequence, visible, bytes, base) {
    const out = new Uint8Array(header + bytes.length);
    const d = new DataView(out.buffer);
    let at = header, changed = 0;
    for (let i = 0, bit = 1; i < bytes.length; i += size, bit <<= 1) {
        if (!(visible & bit)) continue;
        if (base?.visible & bit) {
            let j = i;
            while (j < i + size && bytes[j] === base.bytes[j]) j++;
            if (j === i + size) continue;
        }
        changed |= bit;
        out.set(bytes.subarray(i, i + size), at);
        at += size;
    }
    d.setUint32(0, serial, true);
    d.setUint32(4, tick, true);
    d.setUint32(8, sequence, true);
    d.setUint32(12, base?.tick || 0, true);
    d.setInt32(16, visible, true);
    d.setInt32(20, changed, true);
    return out.subarray(0, at);
}

export function readPose(bytes, bases, serial, count) {
    if (bytes.length < header || (bytes.length - header) % size) return;
    const d = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (d.getUint32(0, true) !== serial) return;
    const tick = d.getUint32(4, true), ack = d.getUint32(8, true);
    const from = d.getUint32(12, true), visible = d.getInt32(16, true), changed = d.getInt32(20, true);
    const base = bases.get(from);
    if ((from && (!base || from >= tick)) || (changed & ~visible)) return;
    const rows = new Array(count);
    let i = header;
    for (let id = 0; id < count; id++) {
        if (!(visible & (1 << id))) continue;
        if (!(changed & (1 << id))) {
            if (!(rows[id] = base?.rows[id])) return;
            continue;
        }
        if (i + size > bytes.length) return;
        rows[id] = {
            x: d.getInt16(i, true) / 256, y: d.getInt16(i + 2, true) / 256, z: d.getInt16(i + 4, true) / 256,
            yaw: d.getInt16(i + 6, true) * (Math.PI / 32768), pitch: d.getInt16(i + 8, true) / 16000,
            pace: d.getFloat32(i + 10, true), reload: d.getUint16(i + 14, true) / 1000,
            vy: d.getInt16(i + 16, true) / 128, lean: d.getInt8(i + 18) / 120, height: bytes[i + 19] / 100,
            energy: bytes[i + 20] / 255, charge: bytes[i + 21] / 255, speed: bytes[i + 22] / 16, hp: bytes[i + 23],
        };
        i += size;
    }
    if (i !== bytes.length) return;
    const state = { tick, ack, rows };
    bases.set(tick, state);
    if (bases.size > 32) bases.delete(bases.keys().next().value);
    return state;
}

// A map stream may overtake control messages or arrive later. Hold only
// updates that reference missing geometry. Poses, pings and chat stay live.
export function orderedUpdates(deliver, request) {
    let world, serial, applied = 0, missing = 0;
    const pending = [];
    return msg => {
        if (msg.k === 'welcome') {
            world = msg.world;
            applied = missing = pending.length = 0;
        } else if (msg.world != null && msg.world !== world) return;
        if (msg.k === 'seat' && msg.serial !== serial) {
            serial = msg.serial;
            pending.length = 0;
        }
        if (msg.k === 'region') {
            if (msg.n <= applied) return;
            if (msg.n !== applied + 1) {
                if (missing !== applied + 1) request({ k: 'regionMiss', world, n: missing = applied + 1 });
                return;
            }
            deliver(msg);
            applied = msg.n;
            missing = 0;
            while (pending.length && pending[0].n <= applied) deliver(pending.shift());
        } else if ((msg.k === 'sync' || msg.k === 'info') && msg.n > applied) {
            if (pending.length >= 90) throw Error('sync');
            pending.push(msg);
        } else deliver(msg);
    };
}
