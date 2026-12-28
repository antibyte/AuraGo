// Standalone kernels. The host fills bounded work areas and runs a whole
// query per call. No imports, allocator, threads or pointers from the host.
use std::ptr::addr_of_mut;

include!("voxel-territory-motion.rs");

const NODES: usize = 2 * 121 * 81;
const STRIDE: usize = 11;
const CELLS: usize = 16384;
const POINTS: usize = 32;
const LINKS: usize = 128;
const HINGES: usize = 16;

static mut GRAPH: [[u16; STRIDE]; NODES] = [[0; STRIDE]; NODES];
static mut COST: [u16; NODES] = [0; NODES];
static mut QUEUE: [u16; NODES] = [0; NODES];
static mut BOXES: [[f64; 7]; CELLS] = [[0.; 7]; CELLS];
static mut HELD: [u8; CELLS] = [0; CELLS];
static mut JOINTS: [[f64; 10]; POINTS] = [[0.; 10]; POINTS];
static mut BENDS: [[f64; 6]; HINGES] = [[0.; 6]; HINGES];
static mut BONDS: [[f64; 5]; LINKS] = [[0.; 5]; LINKS];

#[no_mangle]
pub extern "C" fn area(slot: u32) -> usize {
    match slot {
        0 => addr_of_mut!(GRAPH) as usize,
        1 => addr_of_mut!(COST) as usize,
        2 => addr_of_mut!(BOXES) as usize,
        3 => addr_of_mut!(HELD) as usize,
        4 => addr_of_mut!(JOINTS) as usize,
        5 => addr_of_mut!(BONDS) as usize,
        6 => addr_of_mut!(BENDS) as usize,
        7 => addr_of_mut!(MATERIAL) as usize,
        _ => 0,
    }
}

// Face-bonded voxels. 0 empty, 1 material, 2 bearing contact, 3 released.
// The host supplies a one-cell empty border, also checked here. The queue
// holds a distance-ordered load path, then doubles as the fracture flood.
const VOXELS: usize = 327680;
static mut MATERIAL: [u8; VOXELS] = [0; VOXELS];
static mut DEPTH: [u16; VOXELS] = [0; VOXELS];
static mut FORCE: [u32; VOXELS] = [0; VOXELS];
static mut MOMENT: [u32; VOXELS] = [0; VOXELS];
static mut ORDER: [u32; VOXELS] = [0; VOXELS];

#[no_mangle]
pub unsafe extern "C" fn lattice(
    n: usize,
    row: usize,
    layer: usize,
    compression: u32,
    bending: u32,
) -> u32 {
    if n > VOXELS || layer > n / 3 || row < 3 || row > layer / 3 {
        return 0;
    }
    let cells = &mut (&mut *addr_of_mut!(MATERIAL))[..n];
    let depth = &mut (&mut *addr_of_mut!(DEPTH))[..n];
    let force = &mut *addr_of_mut!(FORCE);
    let moments = &mut *addr_of_mut!(MOMENT);
    let order = &mut *addr_of_mut!(ORDER);
    let adjacent = |i: usize| [i - layer, i - 1, i + 1, i - row, i + row, i + layer];
    let mut broken = 0;
    for pass in 0..2 {
        depth.fill(0);
        let mut count = 0;
        for i in layer..n - layer {
            if cells[i] == 2 {
                depth[i] = 1;
                order[count] = i as u32;
                count += 1;
            }
        }
        let mut next = 0;
        while next < count {
            let i = order[next] as usize;
            next += 1;
            for j in adjacent(i) {
                if cells[j] == 1 && depth[j] == 0 && j >= layer && j < n - layer {
                    depth[j] = depth[i].saturating_add(1);
                    force[j] = 16;
                    moments[j] = 0;
                    order[count] = j as u32;
                    count += 1;
                }
            }
        }
        if pass == 1 {
            break;
        }
        for k in (0..count).rev() {
            let i = order[k] as usize;
            if depth[i] == 1 {
                break;
            }
            let step = depth[i] - 1;
            let load = force[i];
            let direct = depth[i - layer] == step;
            let torque = if direct { 0 } else { moments[i] + load };
            // Sever the first overloaded bond on a path. Released material
            // no longer loads its parent. A second flood finds new islands.
            if load > compression || torque > bending {
                cells[i] = 3;
                broken += 1;
                continue;
            }
            if step == 1 {
                continue;
            }
            if direct {
                force[i - layer] += load;
            } else {
                let neighbours = adjacent(i);
                let ways = neighbours.iter().filter(|&&j| depth[j] == step).count() as u32;
                if ways == 0 {
                    continue;
                }
                let mut rank = 0;
                for j in neighbours {
                    if depth[j] == step {
                        force[j] += (load + rank) / ways;
                        moments[j] += (torque + rank) / ways;
                        rank += 1;
                    }
                }
            }
        }
        if broken == 0 {
            break;
        }
    }
    for i in layer..n - layer {
        if cells[i] == 1 && depth[i] == 0 {
            cells[i] = 3;
            broken += 1;
        }
    }
    broken
}

// One cost map is shared by all agents travelling to the same destination.
#[no_mangle]
pub unsafe extern "C" fn routes(n: usize, goal: usize) {
    if n > NODES || goal >= n {
        return;
    }
    let costs = &mut (&mut *addr_of_mut!(COST))[..n];
    let queue = &mut *addr_of_mut!(QUEUE);
    costs.fill(0);
    queue[0] = goal as u16;
    costs[goal] = 1;
    let (mut read, mut write) = (0, 1);
    while read < write {
        let i = queue[read] as usize;
        read += 1;
        let row = &GRAPH[i];
        let value = costs[i] + 1;
        for &next in &row[1..=row[0] as usize] {
            let at = &mut costs[next as usize];
            if *at == 0 {
                *at = value;
                queue[write] = next;
                write += 1;
            }
        }
    }
}

// Sorted by lower face. A higher cell may only transmit sideways if the
// sides actually overlap. A piece of furniture never props up a wall.
fn supports(a: &[f64; 7], b: &[f64; 7], reverse: bool) -> bool {
    // Most candidates are on another storey or on the opposite wall.
    // Reject them before computing all three intersection lengths.
    if b[1] > a[4] + 0.02
        || b[4] + 0.02 < a[1]
        || b[0] > a[3] + 0.002
        || a[0] > b[3] + 0.002
        || b[2] > a[5] + 0.002
        || a[2] > b[5] + 0.002
    {
        return false;
    }
    if reverse && (a[6] != 0. || b[6] != 0.) {
        return false;
    }
    let y = a[4].min(b[4]) - a[1].max(b[1]);
    if reverse && y <= 0.008 {
        return false;
    }
    if b[6] != 0. {
        if (a[4] - b[1]).abs() > 0.02 || y < -0.02 {
            return false;
        }
    } else if a[6] != 0. || y < -0.001 {
        return false;
    }
    let x = a[3].min(b[3]) - a[0].max(b[0]);
    let z = a[5].min(b[5]) - a[2].max(b[2]);
    x >= -0.001 && z >= -0.001 && (x > 0.008) as u8 + (y > 0.008) as u8 + (z > 0.008) as u8 >= 2
}

// A damaged facade can fragment into thousands of boxes. Keep only the
// ungrounded pieces in a balanced spatial tree. A successful visit removes
// a piece from all subsequent searches without storing the contact graph.
const LEAF: usize = 8;
static mut PENDING: [u16; CELLS] = [0; CELLS];
static mut REGION: [[f64; 6]; 2 * CELLS / LEAF] = [[0.; 6]; 2 * CELLS / LEAF];
static mut LEFT: [u16; 2 * CELLS / LEAF] = [0; 2 * CELLS / LEAF];

unsafe fn partition(slot: usize, ids: &mut [u16]) {
    let mut bounds = [f64::INFINITY; 6];
    bounds[3..].fill(f64::NEG_INFINITY);
    for &id in ids.iter() {
        let b = &BOXES[id as usize];
        for i in 0..3 {
            bounds[i] = bounds[i].min(b[i]);
            bounds[i + 3] = bounds[i + 3].max(b[i + 3]);
        }
    }
    REGION[slot] = bounds;
    LEFT[slot] = ids.len() as u16;
    if ids.len() <= LEAF {
        return;
    }
    let mut axis = 0;
    for i in 1..3 {
        if bounds[i + 3] - bounds[i] > bounds[axis + 3] - bounds[axis] {
            axis = i;
        }
    }
    let mid = ids.len() / 2;
    let centre = |id: &u16| BOXES[*id as usize][axis] + BOXES[*id as usize][axis + 3];
    ids.select_nth_unstable_by(mid, |a, b| centre(a).total_cmp(&centre(b)));
    partition(2 * slot, &mut ids[..mid]);
    partition(2 * slot + 1, &mut ids[mid..]);
}

unsafe fn reach(i: usize, slot: usize, ids: &mut [u16], queue: &mut [u16], write: &mut usize) {
    if LEFT[slot] == 0 {
        return;
    }
    let a = &BOXES[i];
    let b = &REGION[slot];
    if a[4] + 0.02 < b[1]
        || b[4] + 0.02 < a[1]
        || a[3] + 0.002 < b[0]
        || b[3] + 0.002 < a[0]
        || a[5] + 0.002 < b[2]
        || b[5] + 0.002 < a[2]
    {
        return;
    }
    let before = *write;
    if ids.len() > LEAF {
        let mid = ids.len() / 2;
        reach(i, slot * 2, &mut ids[..mid], queue, write);
        reach(i, slot * 2 + 1, &mut ids[mid..], queue, write);
    } else {
        let mut j = 0;
        let mut left = LEFT[slot] as usize;
        while j < left {
            let k = ids[j] as usize;
            if supports(a, &BOXES[k], i > k) {
                HELD[k] = 1;
                queue[*write] = k as u16;
                *write += 1;
                left -= 1;
                ids[j] = ids[left];
            } else {
                j += 1;
            }
        }
    }
    LEFT[slot] -= (*write - before) as u16;
}

#[no_mangle]
pub unsafe extern "C" fn attached(n: usize) {
    if n > CELLS {
        return;
    }
    let queue = &mut *addr_of_mut!(QUEUE);
    let pending = &mut *addr_of_mut!(PENDING);
    let (mut read, mut write, mut left) = (0, 0, 0);
    for i in 0..n {
        HELD[i] = (BOXES[i][1] < 0.001) as u8;
        if HELD[i] == 1 {
            queue[write] = i as u16;
            write += 1;
        } else {
            pending[left] = i as u16;
            left += 1;
        }
    }
    if left > 192 {
        let ids = &mut pending[..left];
        partition(1, ids);
        while read < write && LEFT[1] > 0 {
            let i = queue[read] as usize;
            read += 1;
            reach(i, 1, ids, queue, &mut write);
        }
        return;
    }
    while read < write && left > 0 {
        let i = queue[read] as usize;
        read += 1;
        let mut j = 0;
        while j < left {
            let k = pending[j] as usize;
            if supports(&BOXES[i], &BOXES[k], i > k) {
                HELD[k] = 1;
                queue[write] = k as u16;
                write += 1;
                left -= 1;
                pending[j] = pending[left];
            } else {
                j += 1;
            }
        }
    }
}

// Project a signed bend cone about the moving transverse axis. Use the
// same operation order as the JavaScript solver, including fixed points.
unsafe fn hinge(link: [f64; 6]) {
    let [start, middle, end, left, right, cone] = link;
    let (a, b, c) = (start as usize, middle as usize, end as usize);
    let (l, r) = (JOINTS[left as usize], JOINTS[right as usize]);
    let (p, q, s) = (JOINTS[a], JOINTS[b], JOINTS[c]);
    let (ux, uy, uz) = (r[0] - l[0], r[1] - l[1], r[2] - l[2]);
    let (x, y, z) = (s[0] - p[0], s[1] - p[1], s[2] - p[2]);
    let (nx, ny, nz) = (uy * z - uz * y, uz * x - ux * z, ux * y - uy * x);
    let length = (nx * nx + ny * ny + nz * nz).sqrt();
    if length < 1e-6 {
        return;
    }
    let (hx, hy, hz) = (q[0] - p[0], q[1] - p[1], q[2] - p[2]);
    let t = ((hx * x + hy * y + hz * z) / (x * x + y * y + z * z)).clamp(0., 1.);
    let (dx, dy, dz) = (hx - t * x, hy - t * y, hz - t * z);
    let bend = (dx * nx + dy * ny + dz * nz) / length;
    let limit = 0.008 + cone * (dx * dx + dy * dy + dz * dz).sqrt();
    if bend >= limit {
        return;
    }
    let (u, v, w) = ((1. - t) * p[3], q[3], t * s[3]);
    let divisor = ((1. - t) * u + v + t * w) * length;
    if divisor < 1e-9 {
        return;
    }
    let scale = 0.52 * (limit - bend) / divisor;
    for (axis, component) in [nx, ny, nz].iter().enumerate() {
        let correction = component * scale;
        JOINTS[a][axis] -= correction * u;
        JOINTS[b][axis] += correction * v;
        JOINTS[c][axis] -= correction * w;
    }
}

// Position based dynamics. Each joint has an inverse mass, a lower contact
// plane and horizontal bounds. Distance intervals also serve as bend stops.
#[no_mangle]
pub unsafe extern "C" fn relax(n: usize, m: usize, iterations: usize, bends: usize) {
    if n > POINTS || m > LINKS || bends > HINGES || iterations > 32 {
        return;
    }
    for _ in 0..iterations {
        for k in 0..m {
            let [from, to, short, long, strength] = BONDS[k];
            let (i, j) = (from as usize, to as usize);
            let a = JOINTS[i];
            let b = JOINTS[j];
            let (x, y, z) = (b[0] - a[0], b[1] - a[1], b[2] - a[2]);
            let d = (x * x + y * y + z * z).sqrt();
            if (d >= short && d <= long) || d < 1e-8 || a[3] + b[3] == 0. {
                continue;
            }
            let scale = (d - if d < short { short } else { long }) * strength / (d * (a[3] + b[3]));
            for axis in 0..3 {
                let delta = (b[axis] - a[axis]) * scale;
                JOINTS[i][axis] += delta * a[3];
                JOINTS[j][axis] -= delta * b[3];
            }
        }
        for k in 0..bends {
            hinge(BENDS[k]);
        }
        for i in 0..n {
            let p = &mut JOINTS[i];
            p[0] = p[0].max(p[5]).min(p[6]);
            p[1] = p[1].max(p[4]).min(p[9]);
            p[2] = p[2].max(p[7]).min(p[8]);
        }
    }
}
