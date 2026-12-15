import { kernel } from './physics.js';

// Padded x/z layers in ascending y order. The fallback uses the same
// integer force units and tie order as the import-free WASM solver.
let scratch;
export function materialGrid(n, k = kernel) {
    if (k && n <= k.cells.length) return k.cells.subarray(0, n).fill(0);
    if (!scratch || n > scratch.cells.length) {
        const size = Math.max(n, 65536);
        scratch = { cells: new Uint8Array(size), depth: new Uint16Array(size), order: new Uint32Array(size),
            force: new Uint32Array(size), moments: new Uint32Array(size) };
    }
    return scratch.cells.subarray(0, n).fill(0);
}

export function solveGrid(cells, row, layer, compression, bending, k = kernel) {
    const n = cells.length;
    if (k && cells.buffer === k.cells.buffer)
        return k.api.lattice(n, row, layer, compression, bending);
    const { depth, order, force, moments } = scratch;
    const offsets = [-layer, -1, 1, -row, row, layer];
    let broken = 0;
    for (let pass = 0; pass < 2; pass++) {
        depth.fill(0, 0, n);
        let count = 0;
        for (let i = layer; i < n - layer; i++) {
            if (cells[i] !== 2) continue;
            depth[i] = 1;
            order[count++] = i;
        }
        for (let next = 0; next < count; next++) {
            const i = order[next];
            for (let r = 0; r < 6; r++) {
                const j = i + offsets[r];
                if (cells[j] !== 1 || depth[j]) continue;
                depth[j] = Math.min(65535, depth[i] + 1);
                force[j] = 16;
                moments[j] = 0;
                order[count++] = j;
            }
        }
        if (pass) break;
        for (let t = count - 1; t >= 0; t--) {
            const i = order[t], step = depth[i] - 1;
            if (!step) break;
            const load = force[i];
            const direct = depth[i - layer] === step;
            const torque = direct ? 0 : moments[i] + load;
            if (load > compression || torque > bending) {
                cells[i] = 3;
                broken++;
                continue;
            }
            if (step === 1) continue;
            if (direct) {
                force[i - layer] += load;
                continue;
            }
            let ways = 0, rank = 0;
            for (const offset of offsets) if (depth[i + offset] === step) ways++;
            // The remainders go to distinct neighbours, conserving load.
            for (const offset of offsets) {
                const j = i + offset;
                if (depth[j] !== step) continue;
                force[j] += Math.floor((load + rank) / ways);
                moments[j] += Math.floor((torque + rank++) / ways);
            }
        }
        if (!broken) break;
    }
    for (let i = layer; i < n - layer; i++) {
        if (cells[i] === 1 && !depth[i]) {
            cells[i] = 3;
            broken++;
        }
    }
    return broken;
}
